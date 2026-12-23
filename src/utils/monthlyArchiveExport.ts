import {
  getRoleLabel,
  getSeverityLabel,
  getShiftLabel,
  getStatusLabel,
  localizeAreaLabel,
  localizeZoneLabel,
} from '../i18n';
import type {
  AttendanceStatus,
  DailyInspectionAxis,
  HseReport,
  MedicalCase,
  ShiftAttendanceRecord,
  SupervisorDailyReport,
  UnifiedActionStatus,
  UserAccount,
} from '../types';
import { formatMakkahTimestamp, getMakkahDateParts } from './makkahTime';
import {
  isHiddenSystemAccount,
  isQaTestAccount,
  isSupportAccount,
} from './permissions';
import {
  escapeHtml,
  sanitizeCsvCell,
  sanitizeImageDataUrl,
} from './security';

export interface MonthlyArchiveFileItem {
  key:
    | 'field_reports'
    | 'inspections'
    | 'medical_cases'
    | 'shift_attendances'
    | 'daily_reports'
    | 'summary_html';
  filename: string;
  labelAr: string;
  mimeType: string;
  content: string;
  rowCount: number;
}

export interface MonthlyArchiveDataset {
  month: string; // YYYY-MM
  fieldReports: HseReport[];
  inspections: HseReport[];
  medicalCases: MedicalCase[];
  shiftAttendances: ShiftAttendanceRecord[];
  dailyReports: SupervisorDailyReport[];
  // Strictly finalized/closed records eligible for Step-2 safe purge
  purgeableFieldReports: HseReport[];
  purgeableInspections: HseReport[];
  purgeableMedicalCases: MedicalCase[];
  purgeableShiftAttendances: ShiftAttendanceRecord[];
  purgeableDailyReports: SupervisorDailyReport[];
  // Open / pending records strictly protected from purge
  protectedOpenCount: number;
  totalMonthRecordsCount: number;
  totalPurgeableCount: number;
  purgeableStorageMediaUrls: string[];
}

/**
 * Defaults to the current calendar month (`YYYY-MM`) in Riyadh (`Asia/Riyadh`) time.
 */
export function getDefaultCurrentArchiveMonth(now: Date = new Date()): string {
  const parts = getMakkahDateParts(now);
  const y = Number(parts.year);
  const m = Number(parts.month);
  if (!Number.isFinite(y) || !Number.isFinite(m)) {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

/**
 * Defaults to the previous completed calendar month (`YYYY-MM`) in Riyadh (`Asia/Riyadh`) time.
 */
export function getDefaultPreviousArchiveMonth(now: Date = new Date()): string {
  const parts = getMakkahDateParts(now);
  const y = Number(parts.year);
  const m = Number(parts.month);
  if (!Number.isFinite(y) || !Number.isFinite(m)) {
    const fallback = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return `${fallback.getFullYear()}-${String(fallback.getMonth() + 1).padStart(2, '0')}`;
  }
  if (m <= 1) {
    return `${y - 1}-12`;
  }
  return `${y}-${String(m - 1).padStart(2, '0')}`;
}

export function getArabicMonthDisplay(monthKey: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec((monthKey || '').trim());
  if (!match) return monthKey;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const arabicMonths = [
    'يناير',
    'فبراير',
    'مارس',
    'أبريل',
    'مايو',
    'يونيو',
    'يوليو',
    'أغسطس',
    'سبتمبر',
    'أكتوبر',
    'نوفمبر',
    'ديسمبر',
  ];
  const monthName = arabicMonths[monthIdx] || match[2];
  return `${monthName} ${year} (${monthKey})`;
}

/**
 * Extracts `YYYY-MM` in Riyadh timezone from an ISO date (`YYYY-MM-DD`) or ISO timestamp.
 */
export function getRecordMonthKey(
  dateStr?: string | null,
  isoTimestamp?: string | null
): string {
  const cleanDate = typeof dateStr === 'string' ? dateStr.trim() : '';
  if (/^\d{4}-\d{2}/.test(cleanDate)) {
    return cleanDate.slice(0, 7);
  }
  const cleanIso = typeof isoTimestamp === 'string' ? isoTimestamp.trim() : '';
  if (!cleanIso) return '';
  const parsed = new Date(cleanIso);
  if (!Number.isNaN(parsed.getTime())) {
    return getMakkahDateParts(parsed).isoDate.slice(0, 7);
  }
  if (/^\d{4}-\d{2}/.test(cleanIso)) {
    return cleanIso.slice(0, 7);
  }
  return '';
}

function isHiddenActor(
  userId?: string,
  userName?: string,
  users: UserAccount[] = []
): boolean {
  if (
    isSupportAccount({ id: userId || '', loginId: userId || '' }) ||
    isQaTestAccount({ id: userId || '', loginId: userId || '' })
  ) {
    return true;
  }
  const cleanName = (userName || '').trim().toLowerCase();
  if (
    cleanName.includes('تجربة مشرف سلامة') ||
    cleanName.includes('الدعم الفني') ||
    cleanName === 'technical support' ||
    cleanName === 'qa.tester'
  ) {
    return true;
  }
  if (userId) {
    const matched = users.find((u) => u.id === userId || u.loginId === userId);
    if (matched && isHiddenSystemAccount(matched)) {
      return true;
    }
  }
  return false;
}

/**
 * Strict safe-purge eligibility for Field Reports (`INC-...` / `category !== 'inspection'`):
 * ONLY finalized (`معتمد نهائياً`) or reviewed-and-closed (`مغلق`) records.
 * Strictly preserves open, in-progress, returned, and awaiting-supervisor records untouched.
 */
export function isFieldReportPurgeable(r: HseReport): boolean {
  if (
    r.status === 'open' ||
    r.status === 'pending_supervisor' ||
    r.status === 'returned' ||
    r.status === 'completed_by_staff'
  ) {
    return false;
  }
  if (r.status === 'approved' || Boolean(r.managerApprovedAt)) {
    return true;
  }
  if (
    r.actionStatus === 'resolved' &&
    r.status === 'approved_by_supervisor'
  ) {
    return true;
  }
  return false;
}

/**
 * Strict safe-purge eligibility for Floor Inspections (`INSP-...` / `category === 'inspection'`):
 * ONLY records finally approved by Safety Manager (`معتمد نهائياً`).
 */
export function isInspectionPurgeable(r: HseReport): boolean {
  if (
    r.status === 'open' ||
    r.status === 'pending_supervisor' ||
    r.status === 'returned' ||
    r.status === 'approved_by_supervisor' ||
    r.status === 'pending_manager'
  ) {
    return false;
  }
  return r.status === 'approved' || Boolean(r.managerApprovedAt);
}

/**
 * Strict safe-purge eligibility for Medical Cases (`MED-...`):
 * ONLY cases finalized/confirmed by the Duty Manager.
 */
export function isMedicalCasePurgeable(mc: MedicalCase): boolean {
  return Boolean(mc.dutyManagerConfirmed || mc.dutyManagerApprovedAt);
}

/**
 * Strict safe-purge eligibility for Shift Attendances:
 * ONLY attendance sheets finally approved/locked by Safety Manager.
 */
export function isShiftAttendancePurgeable(sa: ShiftAttendanceRecord): boolean {
  return Boolean(sa.managerApprovedAt || sa.locked === true);
}

/**
 * Strict safe-purge eligibility for Daily Reports (`DLY-...`):
 * ONLY daily reports finally approved by Safety Manager (`معتمد نهائياً`).
 */
export function isDailyReportPurgeable(dr: SupervisorDailyReport): boolean {
  if (
    dr.status === 'open' ||
    dr.status === 'pending_supervisor' ||
    dr.status === 'pending_manager' ||
    dr.status === 'returned' ||
    dr.status === 'approved_by_supervisor'
  ) {
    return false;
  }
  return dr.status === 'approved' || Boolean(dr.managerApprovedAt);
}

function collectStorageUrls(urls: Array<string | undefined | null>): string[] {
  const out: string[] = [];
  for (const raw of urls) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (
      /^https:\/\/(?:firebasestorage\.googleapis\.com|storage\.googleapis\.com)\//i.test(
        trimmed
      )
    ) {
      out.push(trimmed);
    }
  }
  return out;
}

export function buildMonthlyArchiveDataset(params: {
  month: string;
  reports: HseReport[];
  medicalCases: MedicalCase[];
  shiftAttendances: ShiftAttendanceRecord[];
  dailyReports: SupervisorDailyReport[];
  users: UserAccount[];
}): MonthlyArchiveDataset {
  const { month, reports, medicalCases, shiftAttendances, dailyReports, users } =
    params;

  // Exclude hidden test/support accounts (`0000` and `9999`) from operational archive records
  const monthFieldReports = reports.filter(
    (r) =>
      r.category !== 'inspection' &&
      getRecordMonthKey(undefined, r.createdAt) === month &&
      !isHiddenActor(r.createdById, r.createdByName, users)
  );

  const monthInspections = reports.filter(
    (r) =>
      r.category === 'inspection' &&
      getRecordMonthKey(undefined, r.createdAt) === month &&
      !isHiddenActor(r.createdById, r.createdByName, users)
  );

  const monthMedicalCases = medicalCases.filter(
    (mc) =>
      getRecordMonthKey(mc.date, mc.createdAt) === month &&
      !isHiddenActor(mc.createdById, mc.createdByName, users)
  );

  const monthShiftAttendances = shiftAttendances
    .filter((sa) => getRecordMonthKey(sa.date, sa.submittedAt) === month)
    .map((sa) => ({
      ...sa,
      entries: (sa.entries || []).filter(
        (e) =>
          !isHiddenActor(e.userId, e.userName, users) &&
          !isHiddenActor(e.loginId, e.userName, users)
      ),
    }));

  const monthDailyReports = dailyReports.filter(
    (dr) =>
      getRecordMonthKey(dr.date, dr.submittedAt) === month &&
      !isHiddenActor(dr.supervisorId, dr.supervisorName, users)
  );

  const purgeableFieldReports = monthFieldReports.filter(isFieldReportPurgeable);
  const purgeableInspections = monthInspections.filter(isInspectionPurgeable);
  const purgeableMedicalCases = monthMedicalCases.filter(isMedicalCasePurgeable);
  const purgeableShiftAttendances = monthShiftAttendances.filter(
    isShiftAttendancePurgeable
  );
  const purgeableDailyReports = monthDailyReports.filter(isDailyReportPurgeable);

  const totalMonthRecordsCount =
    monthFieldReports.length +
    monthInspections.length +
    monthMedicalCases.length +
    monthShiftAttendances.length +
    monthDailyReports.length;

  const totalPurgeableCount =
    purgeableFieldReports.length +
    purgeableInspections.length +
    purgeableMedicalCases.length +
    purgeableShiftAttendances.length +
    purgeableDailyReports.length;

  const protectedOpenCount = Math.max(
    0,
    totalMonthRecordsCount - totalPurgeableCount
  );

  const mediaUrlSet = new Set<string>();
  for (const r of [...purgeableFieldReports, ...purgeableInspections]) {
    for (const url of collectStorageUrls([
      ...(r.photos || []),
      r.supervisorSignature,
      r.managerSignature,
    ])) {
      mediaUrlSet.add(url);
    }
  }
  for (const mc of purgeableMedicalCases) {
    for (const url of collectStorageUrls([
      ...(mc.photos || []),
      mc.dutyManagerSignature,
    ])) {
      mediaUrlSet.add(url);
    }
  }
  for (const dr of purgeableDailyReports) {
    for (const url of collectStorageUrls([
      ...(dr.photos || []),
      dr.signature,
      dr.supervisorSignature,
      dr.managerSignature,
    ])) {
      mediaUrlSet.add(url);
    }
  }

  return {
    month,
    fieldReports: monthFieldReports,
    inspections: monthInspections,
    medicalCases: monthMedicalCases,
    shiftAttendances: monthShiftAttendances,
    dailyReports: monthDailyReports,
    purgeableFieldReports,
    purgeableInspections,
    purgeableMedicalCases,
    purgeableShiftAttendances,
    purgeableDailyReports,
    protectedOpenCount,
    totalMonthRecordsCount,
    totalPurgeableCount,
    purgeableStorageMediaUrls: Array.from(mediaUrlSet),
  };
}

function getActionStatusAr(status?: UnifiedActionStatus): string {
  switch (status) {
    case 'resolved':
      return 'تم الإصلاح / مغلق';
    case 'in_progress':
      return 'قيد التنفيذ';
    case 'repair':
      return 'قيد الإصلاح';
    case 'follow_up':
      return 'قيد المتابعة';
    case 'open':
      return 'مفتوح';
    default:
      return '—';
  }
}

function getAttendanceStatusAr(status?: AttendanceStatus): string {
  switch (status) {
    case 'auto_present':
      return 'حاضر (تحضير آلي)';
    case 'manual_present':
    case 'present':
      return 'حاضر';
    case 'absent':
      return 'غائب';
    case 'official_leave':
      return 'إجازة رسمية';
    case 'sick_leave':
      return 'إجازة مرضية';
    case 'day_off':
      return 'راحة أسبوعية';
    default:
      return 'غير محدد';
  }
}

function getPatientTypeAr(type: MedicalCase['patientType']): string {
  if (type === 'guest') return 'نزيل';
  if (type === 'staff') return 'موظف';
  return 'زائر';
}

function getMedicalActionAr(action: MedicalCase['actionTaken']): string {
  if (action === 'transfer') return 'تحويل للمستشفى / إسعاف';
  if (action === 'first_aid') return 'إسعافات أولية بالموقع';
  return 'خدمة طبية / عيادة';
}

function getMedicalHospitalAr(
  key?: MedicalCase['transferDestination'],
  otherName?: string
): string {
  switch (key) {
    case 'hospital_ajyad':
      return 'مستشفى أجياد الطوارئ';
    case 'hospital_jiwar':
      return 'مركز جوار الطبي';
    case 'hospital_king_faisal':
      return 'مستشفى الملك فيصل';
    case 'hospital_al_noor':
      return 'مستشفى النور التخصصي';
    case 'hospital_al_bait':
      return 'المركز الطبي لأبراج البيت';
    case 'hospital_other':
      return otherName || 'مستشفى آخر';
    case 'none':
    default:
      return 'لا يوجد تحويل';
  }
}

function formatPhotoLinksForCsv(photos?: string[]): string {
  if (!Array.isArray(photos) || photos.length === 0) return '—';
  const httpLinks = photos
    .map((p) => sanitizeImageDataUrl(p))
    .filter((p): p is string => Boolean(p))
    .map((p, idx) =>
      p.startsWith('https://') ? p : `[صورة مضمنة #${idx + 1}]`
    );
  return httpLinks.length > 0 ? httpLinks.join(' | ') : '—';
}

function toUtf8BomCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

function buildFieldReportsCsv(reports: HseReport[]): string {
  const headers = [
    'رقم البلاغ',
    'التصنيف',
    'العنوان',
    'الطابق',
    'الموقع',
    'المنطقة',
    'مستوى الخطورة',
    'حالة الاعتماد',
    'حالة المعالجة',
    'مُعد البلاغ',
    'تاريخ الإنشاء (الرياض)',
    'المشرف المراجع',
    'تاريخ المراجعة',
    'اعتماد مدير السلامة',
    'تاريخ اعتماد المدير',
    'التفاصيل والملاحظات',
    'ملاحظات المشرف',
    'ملاحظات المدير',
    'روابط الصور',
  ];

  const rows = reports.map((r) => [
    r.id,
    r.category === 'incident' ? 'حادث / بلاغ عاجل' : 'بلاغ ميداني',
    r.title,
    r.floor || '—',
    r.locationZone ? localizeZoneLabel('ar', r.locationZone) : '—',
    localizeAreaLabel('ar', r.area),
    getSeverityLabel('ar', r.severity),
    getStatusLabel('ar', r.status),
    getActionStatusAr(r.actionStatus),
    r.createdByName || '—',
    formatMakkahTimestamp(r.createdAt),
    r.reviewedByName || '—',
    r.reviewedAt ? formatMakkahTimestamp(r.reviewedAt) : '—',
    r.managerApprovedBy || '—',
    r.managerApprovedAt ? formatMakkahTimestamp(r.managerApprovedAt) : '—',
    r.notes || '—',
    r.supervisorNotes || '—',
    r.managerNotes || '—',
    formatPhotoLinksForCsv(r.photos),
  ]);

  return toUtf8BomCsv(headers, rows);
}

function buildInspectionsCsv(inspections: HseReport[]): string {
  const headers = [
    'رقم الجولة',
    'نوع التفتيش',
    'العنوان',
    'الطابق',
    'الموقع',
    'المنطقة',
    'مستوى الخطورة',
    'حالة الاعتماد',
    'مُنفذ الجولة',
    'تاريخ الجولة (الرياض)',
    'المشرف المراجع',
    'تاريخ المراجعة',
    'اعتماد مدير السلامة',
    'تاريخ اعتماد المدير',
    'نتائج وملاحظات الجولة',
    'ملاحظات المشرف',
    'ملاحظات المدير',
    'روابط الصور',
  ];

  const rows = inspections.map((r) => [
    r.id,
    r.inspectionTemplate || 'جولة تفتيش طابق',
    r.title,
    r.floor || '—',
    r.locationZone ? localizeZoneLabel('ar', r.locationZone) : '—',
    localizeAreaLabel('ar', r.area),
    getSeverityLabel('ar', r.severity),
    getStatusLabel('ar', r.status),
    r.createdByName || '—',
    formatMakkahTimestamp(r.createdAt),
    r.reviewedByName || '—',
    r.reviewedAt ? formatMakkahTimestamp(r.reviewedAt) : '—',
    r.managerApprovedBy || '—',
    r.managerApprovedAt ? formatMakkahTimestamp(r.managerApprovedAt) : '—',
    r.notes || '—',
    r.supervisorNotes || '—',
    r.managerNotes || '—',
    formatPhotoLinksForCsv(r.photos),
  ]);

  return toUtf8BomCsv(headers, rows);
}

function buildMedicalCasesCsv(cases: MedicalCase[]): string {
  const headers = [
    'رقم الحالة',
    'التاريخ',
    'الوقت',
    'اسم المصاب',
    'الصفة',
    'الجنس',
    'العمر',
    'الجنسية',
    'نوع الحالة الطبية',
    'موضع الإصابة',
    'الطابق',
    'الغرفة / الموقع',
    'مستوى الخطورة',
    'الإجراء المتخذ',
    'الإجراءات الفرعية',
    'جهة التحويل / المستشفى',
    'إبلاغ الهلال الأحمر',
    'مُسجل الحالة',
    'المدير المناوب',
    'حالة الاعتماد',
    'تاريخ الاعتماد',
    'التفاصيل',
    'روابط الصور',
  ];

  const rows = cases.map((mc) => [
    mc.id,
    mc.date || '—',
    mc.time || '—',
    mc.patientName || '—',
    getPatientTypeAr(mc.patientType),
    mc.patientGender === 'male'
      ? 'ذكر'
      : mc.patientGender === 'female'
      ? 'أنثى'
      : '—',
    mc.patientAge || '—',
    mc.patientNationality || '—',
    mc.medicalCaseLabel || mc.medicalCaseTypeOther || mc.medicalCaseType || '—',
    mc.injuryBodySite || '—',
    mc.floor || '—',
    mc.roomOrLocation || '—',
    getSeverityLabel('ar', mc.caseClassification),
    getMedicalActionAr(mc.actionTaken),
    (mc.subActions || []).join('، ') || '—',
    getMedicalHospitalAr(mc.transferDestination, mc.otherHospitalName),
    mc.redCrescentNotified ? 'نعم' : 'لا',
    mc.createdByName || '—',
    mc.dutyManagerName || '—',
    mc.dutyManagerConfirmed || mc.dutyManagerApprovedAt
      ? 'معتمد ومغلق'
      : 'قيد المتابعة',
    mc.dutyManagerApprovedAt
      ? formatMakkahTimestamp(mc.dutyManagerApprovedAt)
      : '—',
    mc.details || '—',
    formatPhotoLinksForCsv(mc.photos),
  ]);

  return toUtf8BomCsv(headers, rows);
}

function buildShiftAttendancesCsv(records: ShiftAttendanceRecord[]): string {
  const headers = [
    'رقم الكشف',
    'التاريخ',
    'الوردية',
    'الرقم الوظيفي',
    'اسم الموظف',
    'المسمى الوظيفي',
    'حالة الحضور',
    'وقت الدخول',
    'طريقة التحضير',
    'بداية الوردية',
    'نهاية الوردية',
    'ملاحظة الموظف',
    'المشرف المسؤول',
    'اعتماد مدير السلامة',
    'تاريخ اعتماد المدير',
    'ملاحظات الكشف',
  ];

  const rows: Array<Array<unknown>> = [];
  for (const rec of records) {
    const shiftLabel = getShiftLabel('ar', rec.shift);
    const approvalLabel =
      rec.managerApprovedAt || rec.locked
        ? rec.managerApprovedBy || 'معتمد نهائياً'
        : 'غير معتمد نهائياً';
    const approvedAtLabel = rec.managerApprovedAt
      ? formatMakkahTimestamp(rec.managerApprovedAt)
      : '—';

    if (!rec.entries || rec.entries.length === 0) {
      rows.push([
        rec.id,
        rec.date,
        shiftLabel,
        '—',
        '—',
        '—',
        '—',
        '—',
        '—',
        '—',
        '—',
        '—',
        rec.supervisorName || '—',
        approvalLabel,
        approvedAtLabel,
        rec.notes || '—',
      ]);
      continue;
    }

    for (const entry of rec.entries) {
      rows.push([
        rec.id,
        rec.date,
        shiftLabel,
        entry.loginId || entry.userId || '—',
        entry.userName || '—',
        getRoleLabel('ar', entry.userRole),
        getAttendanceStatusAr(entry.status),
        entry.checkInTimeLabel ||
          (entry.checkInAt ? formatMakkahTimestamp(entry.checkInAt, false) : '—'),
        entry.verificationMethod === 'auto_login' ? 'دخول تلقائي' : 'تحضير يدوي',
        entry.shiftFrom || '—',
        entry.shiftTo || '—',
        entry.reason || entry.notes || '—',
        rec.supervisorName || '—',
        approvalLabel,
        approvedAtLabel,
        rec.notes || '—',
      ]);
    }
  }

  return toUtf8BomCsv(headers, rows);
}

function buildDailyReportsCsv(
  dailyReports: SupervisorDailyReport[],
  defaultAxes: DailyInspectionAxis[]
): string {
  const headers = [
    'رقم التقرير',
    'الرقم المرجعي',
    'التاريخ',
    'الوردية',
    'تقرير يوم كامل موحد',
    'الورديات المكتملة',
    'المُعد',
    'الحالة',
    'المحاور المطابقة',
    'المحاور غير المطابقة',
    'المشرف المراجع',
    'تاريخ المراجعة',
    'اعتماد مدير السلامة',
    'تاريخ اعتماد المدير',
    'الملاحظات العامة',
    'ملاحظات المدير',
    'روابط الصور',
  ];

  const rows = dailyReports.map((dr) => {
    const axes =
      dr.axesSnapshot && dr.axesSnapshot.length > 0
        ? dr.axesSnapshot
        : defaultAxes;
    const nonCompliant = axes.filter(
      (ax) => dr.sections?.[ax.key]?.status === 'non_compliant'
    ).length;
    const compliant = Math.max(0, axes.length - nonCompliant);
    const completedShiftsLabel = (dr.completedShifts || [dr.shift])
      .map((s) => getShiftLabel('ar', s))
      .join(' + ');

    return [
      dr.id,
      dr.reportNumber || dr.id,
      dr.date,
      getShiftLabel('ar', dr.shift),
      dr.isConsolidatedFullDay ? 'نعم' : 'لا',
      completedShiftsLabel,
      dr.supervisorName || '—',
      getStatusLabel('ar', dr.status),
      compliant,
      nonCompliant,
      dr.supervisorReviewedByName || '—',
      dr.supervisorReviewedAt
        ? formatMakkahTimestamp(dr.supervisorReviewedAt)
        : '—',
      dr.managerApprovedBy || '—',
      dr.managerApprovedAt ? formatMakkahTimestamp(dr.managerApprovedAt) : '—',
      dr.generalNotes || '—',
      dr.managerNotes || '—',
      formatPhotoLinksForCsv(dr.photos),
    ];
  });

  return toUtf8BomCsv(headers, rows);
}

function renderHtmlPhotoLinks(photos?: string[]): string {
  if (!Array.isArray(photos) || photos.length === 0) {
    return '<span class="muted">لا توجد صور</span>';
  }
  const safeUrls = photos
    .map((src) => sanitizeImageDataUrl(src))
    .filter((src): src is string => Boolean(src));
  if (safeUrls.length === 0) {
    return '<span class="muted">لا توجد صور</span>';
  }

  return `<div class="photo-links">${safeUrls
    .map((url, idx) => {
      const safeHref = escapeHtml(url);
      if (url.startsWith('https://')) {
        return `<a class="photo-chip" href="${safeHref}" target="_blank" rel="noopener noreferrer">
          <img src="${safeHref}" alt="مرفق ${idx + 1}" loading="lazy" />
          <span>رابط الصورة #${idx + 1}</span>
        </a>`;
      }
      return `<div class="photo-chip">
        <img src="${safeHref}" alt="مرفق ${idx + 1}" />
        <span>صورة مضمنة #${idx + 1}</span>
      </div>`;
    })
    .join('')}</div>`;
}

function buildMonthlySummaryHtml(
  dataset: MonthlyArchiveDataset,
  exportedByName: string,
  exportedAtRiyadh: string,
  defaultAxes: DailyInspectionAxis[]
): string {
  const monthLabel = getArabicMonthDisplay(dataset.month);

  const totalAttendanceEntries = dataset.shiftAttendances.reduce(
    (acc, s) => acc + (s.entries?.length || 0),
    0
  );
  const totalPresentEntries = dataset.shiftAttendances.reduce(
    (acc, s) =>
      acc +
      (s.entries || []).filter(
        (e) =>
          e.status === 'auto_present' ||
          e.status === 'manual_present' ||
          e.status === 'present'
      ).length,
    0
  );

  const fieldReportRows =
    dataset.fieldReports.length === 0
      ? `<tr><td colspan="8" class="empty">لا توجد بلاغات ميدانية مسجلة خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.fieldReports
          .map(
            (r) => `<tr>
              <td class="mono">${escapeHtml(r.id)}</td>
              <td><strong>${escapeHtml(r.title)}</strong><div class="sub">${escapeHtml((r.notes || '').slice(0, 220))}</div></td>
              <td>${escapeHtml(r.floor || '—')} — ${escapeHtml(localizeAreaLabel('ar', r.area))}</td>
              <td>${escapeHtml(getSeverityLabel('ar', r.severity))}</td>
              <td><span class="badge ${r.status === 'approved' || r.managerApprovedAt ? 'badge-green' : 'badge-amber'}">${escapeHtml(getStatusLabel('ar', r.status))}</span></td>
              <td>${escapeHtml(r.createdByName || '—')}<div class="sub mono">${escapeHtml(formatMakkahTimestamp(r.createdAt))}</div></td>
              <td>${escapeHtml(r.managerApprovedBy || r.reviewedByName || '—')}</td>
              <td>${renderHtmlPhotoLinks(r.photos)}</td>
            </tr>`
          )
          .join('');

  const inspectionRows =
    dataset.inspections.length === 0
      ? `<tr><td colspan="7" class="empty">لا توجد جولات تفتيش طوابق مسجلة خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.inspections
          .map(
            (r) => `<tr>
              <td class="mono">${escapeHtml(r.id)}</td>
              <td><strong>${escapeHtml(r.title)}</strong><div class="sub">${escapeHtml((r.notes || '').slice(0, 220))}</div></td>
              <td>${escapeHtml(r.floor || '—')} — ${escapeHtml(localizeAreaLabel('ar', r.area))}</td>
              <td><span class="badge ${r.status === 'approved' || r.managerApprovedAt ? 'badge-green' : 'badge-amber'}">${escapeHtml(getStatusLabel('ar', r.status))}</span></td>
              <td>${escapeHtml(r.createdByName || '—')}<div class="sub mono">${escapeHtml(formatMakkahTimestamp(r.createdAt))}</div></td>
              <td>${escapeHtml(r.managerApprovedBy || r.reviewedByName || '—')}</td>
              <td>${renderHtmlPhotoLinks(r.photos)}</td>
            </tr>`
          )
          .join('');

  const medicalRows =
    dataset.medicalCases.length === 0
      ? `<tr><td colspan="8" class="empty">لا توجد حالات إسعافية أو طبية مسجلة خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.medicalCases
          .map(
            (mc) => `<tr>
              <td class="mono">${escapeHtml(mc.id)}</td>
              <td class="mono">${escapeHtml(mc.date)} ${escapeHtml(mc.time || '')}</td>
              <td><strong>${escapeHtml(mc.patientName)}</strong><div class="sub">${escapeHtml(getPatientTypeAr(mc.patientType))}${mc.patientGender ? ` · ${mc.patientGender === 'male' ? 'ذكر' : 'أنثى'}` : ''}</div></td>
              <td>${escapeHtml(mc.medicalCaseLabel || mc.medicalCaseTypeOther || mc.medicalCaseType || '—')}${mc.injuryBodySite ? `<div class="sub">موضع الإصابة: ${escapeHtml(mc.injuryBodySite)}</div>` : ''}</td>
              <td>${escapeHtml(mc.floor || '—')} / ${escapeHtml(mc.roomOrLocation || '—')}</td>
              <td>${escapeHtml(getMedicalActionAr(mc.actionTaken))}<div class="sub">${escapeHtml(getMedicalHospitalAr(mc.transferDestination, mc.otherHospitalName))}</div></td>
              <td><span class="badge ${mc.dutyManagerConfirmed || mc.dutyManagerApprovedAt ? 'badge-green' : 'badge-amber'}">${mc.dutyManagerConfirmed || mc.dutyManagerApprovedAt ? 'معتمد ومغلق' : 'قيد المتابعة'}</span></td>
              <td>${renderHtmlPhotoLinks(mc.photos)}</td>
            </tr>`
          )
          .join('');

  const attendanceRows =
    dataset.shiftAttendances.length === 0
      ? `<tr><td colspan="7" class="empty">لا توجد كشوفات تحضير ورديات مسجلة خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.shiftAttendances
          .map((sa) => {
            const entries = sa.entries || [];
            const present = entries.filter(
              (e) =>
                e.status === 'auto_present' ||
                e.status === 'manual_present' ||
                e.status === 'present'
            ).length;
            const absent = entries.filter((e) => e.status === 'absent').length;
            const leave = entries.filter(
              (e) => e.status === 'official_leave' || e.status === 'sick_leave'
            ).length;
            const rest = entries.filter((e) => e.status === 'day_off').length;
            return `<tr>
              <td class="mono">${escapeHtml(sa.id)}</td>
              <td class="mono">${escapeHtml(sa.date)}</td>
              <td>${escapeHtml(getShiftLabel('ar', sa.shift))}</td>
              <td>${escapeHtml(sa.supervisorName || '—')}</td>
              <td class="mono">حاضر: ${present} | غائب: ${absent} | إجازة: ${leave} | راحة: ${rest} (الإجمالي: ${entries.length})</td>
              <td><span class="badge ${sa.managerApprovedAt || sa.locked ? 'badge-green' : 'badge-amber'}">${sa.managerApprovedAt || sa.locked ? 'معتمد ومقفل' : 'مفتوح'}</span></td>
              <td>${escapeHtml(sa.notes || '—')}</td>
            </tr>`;
          })
          .join('');

  const dailyRows =
    dataset.dailyReports.length === 0
      ? `<tr><td colspan="7" class="empty">لا توجد تقارير يومية موحدة مسجلة خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.dailyReports
          .map((dr) => {
            const axes =
              dr.axesSnapshot && dr.axesSnapshot.length > 0
                ? dr.axesSnapshot
                : defaultAxes;
            const nonCompliant = axes.filter(
              (ax) => dr.sections?.[ax.key]?.status === 'non_compliant'
            ).length;
            const compliant = Math.max(0, axes.length - nonCompliant);
            return `<tr>
              <td class="mono">${escapeHtml(dr.reportNumber || dr.id)}</td>
              <td class="mono">${escapeHtml(dr.date)}</td>
              <td>${escapeHtml(dr.isConsolidatedFullDay ? 'تقرير يوم كامل (3 ورديات)' : getShiftLabel('ar', dr.shift))}</td>
              <td class="mono">مطابق: ${compliant} | ملاحظات: ${nonCompliant}</td>
              <td><span class="badge ${dr.status === 'approved' || dr.managerApprovedAt ? 'badge-green' : 'badge-amber'}">${escapeHtml(getStatusLabel('ar', dr.status))}</span></td>
              <td>${escapeHtml(dr.managerApprovedBy || dr.supervisorReviewedByName || dr.supervisorName || '—')}</td>
              <td>${renderHtmlPhotoLinks(dr.photos)}</td>
            </tr>`;
          })
          .join('');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>التقرير الشهري المجمع — ${escapeHtml(dataset.month)} | بولمان زمزم مكة</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
      background: #F4F6F4;
      color: #1F2937;
      line-height: 1.6;
    }
    .container {
      max-width: 1180px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #D8DFD8;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 6px 24px rgba(59, 68, 59, 0.08);
    }
    .header {
      background: #3B443B;
      color: #FFFFFF;
      padding: 24px 28px;
      border-bottom: 4px solid #4ADE80;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
    }
    .header-eyebrow {
      color: #4ADE80;
      font-size: 12px;
      font-weight: 800;
      margin: 0 0 4px 0;
    }
    .header h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 800;
    }
    .header-meta {
      font-size: 12px;
      color: #DCE5DD;
      margin-top: 6px;
    }
    .print-btn {
      background: #4ADE80;
      color: #1A241A;
      border: none;
      padding: 10px 18px;
      border-radius: 10px;
      font-weight: 800;
      font-size: 13px;
      cursor: pointer;
    }
    .body {
      padding: 24px 28px;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 12px;
      margin-bottom: 24px;
    }
    .kpi-card {
      background: #F8FAF8;
      border: 1px solid #D8DFD8;
      border-radius: 12px;
      padding: 14px 16px;
    }
    .kpi-label {
      font-size: 12px;
      color: #4B5563;
      font-weight: 700;
    }
    .kpi-value {
      font-size: 24px;
      font-weight: 800;
      color: #3B443B;
      margin-top: 4px;
    }
    .section {
      margin-top: 26px;
    }
    .section-title {
      font-size: 16px;
      font-weight: 800;
      color: #3B443B;
      border-right: 4px solid #4ADE80;
      padding-right: 10px;
      margin: 0 0 12px 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      background: #FFFFFF;
    }
    th {
      background: #3B443B;
      color: #FFFFFF;
      text-align: right;
      padding: 10px 8px;
      font-weight: 700;
      border: 1px solid #2E362E;
    }
    td {
      padding: 8px;
      border: 1px solid #D8DFD8;
      vertical-align: top;
    }
    tr:nth-child(even) td {
      background: #FAFBF9;
    }
    .empty {
      text-align: center;
      color: #6B7280;
      padding: 16px;
      font-weight: 600;
    }
    .mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 11px;
    }
    .sub {
      color: #4B5563;
      font-size: 11px;
      margin-top: 3px;
    }
    .muted {
      color: #9CA3AF;
      font-size: 11px;
    }
    .badge {
      display: inline-block;
      padding: 3px 8px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }
    .badge-green {
      background: #DCFCE7;
      color: #166534;
      border: 1px solid #86EFAC;
    }
    .badge-amber {
      background: #FEF3C7;
      color: #92400E;
      border: 1px solid #FDE68A;
    }
    .photo-links {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .photo-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 6px;
      border: 1px solid #D8DFD8;
      border-radius: 8px;
      background: #F8FAF8;
      color: #166534;
      text-decoration: none;
      font-size: 11px;
      font-weight: 700;
    }
    .photo-chip img {
      width: 34px;
      height: 34px;
      object-fit: cover;
      border-radius: 4px;
      border: 1px solid #D8DFD8;
    }
    .footer {
      margin-top: 28px;
      padding-top: 16px;
      border-top: 1px solid #D8DFD8;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      font-size: 12px;
      color: #4B5563;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .container { box-shadow: none; border: none; }
      .print-btn { display: none; }
      .section { page-break-inside: avoid; }
      tr { page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <p class="header-eyebrow">إدارة الصحة والسلامة والبيئة · فندق بولمان زمزم مكة</p>
        <h1>التقرير الشهري المجمع — أرشيف شهر ${escapeHtml(monthLabel)}</h1>
        <div class="header-meta">
          تاريخ التصدير (بتوقيت الرياض): ${escapeHtml(exportedAtRiyadh)} · بواسطة: ${escapeHtml(exportedByName)} · نسخة أرشفة محلية رسمية
        </div>
      </div>
      <button type="button" class="print-btn" onclick="window.print()">طباعة / حفظ كـ PDF</button>
    </div>

    <div class="body">
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">البلاغات الميدانية</div>
          <div class="kpi-value">${dataset.fieldReports.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">جولات تفتيش الطوابق</div>
          <div class="kpi-value">${dataset.inspections.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">الحالات الإسعافية والطبية</div>
          <div class="kpi-value">${dataset.medicalCases.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">كشوفات تحضير الورديات</div>
          <div class="kpi-value">${dataset.shiftAttendances.length}</div>
          <div class="sub">حاضر: ${totalPresentEntries} / ${totalAttendanceEntries} سجل</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">التقارير اليومية الموحدة</div>
          <div class="kpi-value">${dataset.dailyReports.length}</div>
        </div>
      </div>

      <div class="section">
        <h2 class="section-title">1. البلاغات الميدانية وصيانة أنظمة الحريق (${dataset.fieldReports.length})</h2>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>العنوان والتفاصيل</th>
              <th>الطابق والمنطقة</th>
              <th>الخطورة</th>
              <th>الحالة</th>
              <th>مُعد البلاغ</th>
              <th>الاعتماد</th>
              <th>الصور المرفقة</th>
            </tr>
          </thead>
          <tbody>${fieldReportRows}</tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">2. جولات تفتيش الطوابق (${dataset.inspections.length})</h2>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>العنوان والملاحظات</th>
              <th>الطابق والمنطقة</th>
              <th>الحالة</th>
              <th>المفتش</th>
              <th>الاعتماد</th>
              <th>الصور المرفقة</th>
            </tr>
          </thead>
          <tbody>${inspectionRows}</tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">3. الحالات الإسعافية والطبية (${dataset.medicalCases.length})</h2>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>التاريخ والوقت</th>
              <th>المصاب</th>
              <th>الحالة وموضع الإصابة</th>
              <th>الموقع</th>
              <th>الإجراء والتحويل</th>
              <th>الحالة</th>
              <th>الصور المرفقة</th>
            </tr>
          </thead>
          <tbody>${medicalRows}</tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">4. تحضير الشفت والورديات (${dataset.shiftAttendances.length})</h2>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>التاريخ</th>
              <th>الوردية</th>
              <th>المشرف</th>
              <th>ملخص الحضور</th>
              <th>الاعتماد</th>
              <th>ملاحظات</th>
            </tr>
          </thead>
          <tbody>${attendanceRows}</tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">5. التقارير اليومية الموحدة (${dataset.dailyReports.length})</h2>
        <table>
          <thead>
            <tr>
              <th>المرجع</th>
              <th>التاريخ</th>
              <th>النطاق / الوردية</th>
              <th>المحاور</th>
              <th>الحالة</th>
              <th>الاعتماد</th>
              <th>الصور المرفقة</th>
            </tr>
          </thead>
          <tbody>${dailyRows}</tbody>
        </table>
      </div>

      <div class="footer">
        <div>فندق بولمان زمزم مكة — نظام إدارة الصحة والسلامة والبيئة (HSE)</div>
        <div>تم توليد هذا الأرشيف محلياً 100% داخل المتصفح دون نقل سحابي خارجي</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function buildMonthlyArchiveFiles(params: {
  dataset: MonthlyArchiveDataset;
  exportedByName: string;
  defaultAxes: DailyInspectionAxis[];
}): MonthlyArchiveFileItem[] {
  const { dataset, exportedByName, defaultAxes } = params;
  const month = dataset.month;
  const exportedAtRiyadh = formatMakkahTimestamp(new Date().toISOString());

  const attendanceRowCount = dataset.shiftAttendances.reduce(
    (sum, r) => sum + Math.max(1, r.entries?.length || 0),
    0
  );

  return [
    {
      key: 'field_reports',
      filename: `أرشيف_البلاغات_الميدانية_${month}.csv`,
      labelAr: 'أرشيف البلاغات الميدانية (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildFieldReportsCsv(dataset.fieldReports),
      rowCount: dataset.fieldReports.length,
    },
    {
      key: 'inspections',
      filename: `أرشيف_جولات_التفتيش_${month}.csv`,
      labelAr: 'أرشيف جولات التفتيش (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildInspectionsCsv(dataset.inspections),
      rowCount: dataset.inspections.length,
    },
    {
      key: 'medical_cases',
      filename: `أرشيف_الحالات_الإسعافية_${month}.csv`,
      labelAr: 'أرشيف الحالات الإسعافية (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildMedicalCasesCsv(dataset.medicalCases),
      rowCount: dataset.medicalCases.length,
    },
    {
      key: 'shift_attendances',
      filename: `أرشيف_تحضير_الورديات_${month}.csv`,
      labelAr: 'أرشيف تحضير الورديات (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildShiftAttendancesCsv(dataset.shiftAttendances),
      rowCount: attendanceRowCount,
    },
    {
      key: 'daily_reports',
      filename: `أرشيف_التقارير_اليومية_${month}.csv`,
      labelAr: 'أرشيف التقارير اليومية (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildDailyReportsCsv(dataset.dailyReports, defaultAxes),
      rowCount: dataset.dailyReports.length,
    },
    {
      key: 'summary_html',
      filename: `التقرير_الشهري_المجمع_${month}.html`,
      labelAr: 'التقرير الشهري المجمع القابل للطباعة (HTML)',
      mimeType: 'text/html;charset=utf-8;',
      content: buildMonthlySummaryHtml(
        dataset,
        exportedByName,
        exportedAtRiyadh,
        defaultAxes
      ),
      rowCount: dataset.totalMonthRecordsCount,
    },
  ];
}

export function triggerLocalBlobDownload(file: MonthlyArchiveFileItem): void {
  const blob = new Blob([file.content], { type: file.mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 6000);
}

/**
 * Triggers 100% local browser downloads for all 6 monthly archive files sequentially
 * with a short delay between files so browsers never throttle or drop downloads.
 */
export async function downloadAllMonthlyArchiveFiles(
  files: MonthlyArchiveFileItem[],
  onProgress?: (completedCount: number, totalCount: number, currentFile: MonthlyArchiveFileItem) => void
): Promise<void> {
  for (let idx = 0; idx < files.length; idx += 1) {
    const file = files[idx];
    triggerLocalBlobDownload(file);
    onProgress?.(idx + 1, files.length, file);
    if (idx < files.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 260));
    }
  }
}
