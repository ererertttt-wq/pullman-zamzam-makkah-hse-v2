import { getPullmanBrandSvgMarkup } from '../components/PullmanBrand';
import {
  getRoleLabel,
  getSeverityLabel,
  getShiftLabel,
  getStatusLabel,
  localizeAreaLabel,
  localizeZoneLabel,
} from '../i18n';
import type {
  ActiveWorkRecord,
  AdminViolationMinute,
  AttendanceStatus,
  DailyInspectionAxis,
  EquipmentCustodyStatus,
  HseReport,
  HseTask,
  MedicalCase,
  PerformanceAlert,
  RiskAssessmentRecord,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
  SupervisorDailyReport,
  UnifiedActionStatus,
  UserAccount,
} from '../types';
import { formatMakkahTimestamp, getMakkahDateParts } from './makkahTime';
import {
  isHiddenSystemAccount,
  isIncidentInvestigationReport,
  isQaTestAccount,
  isSupportAccount,
} from './permissions';
import {
  escapeHtml,
  sanitizeCsvCell,
  sanitizeImageDataUrl,
} from './security';
import { buildUncompressedZipBlob } from './simpleZip';

export interface MonthlyArchiveFileItem {
  key:
    | 'field_reports'
    | 'inspections'
    | 'medical_cases'
    | 'shift_attendances'
    | 'daily_reports'
    | 'admin_minutes'
    | 'performance_alerts'
    | 'risk_assessments'
    | 'incident_investigations'
    | 'shift_handovers'
    | 'tasks'
    | 'active_works'
    | 'team_performance_summary'
    | 'summary_html';
  filename: string;
  labelAr: string;
  mimeType: string;
  content: string;
  rowCount: number;
}

export const MONTHLY_ARCHIVE_EXPORT_FILE_COUNT = 14;

export interface MonthlyTeamPerformanceRow {
  userId: string;
  loginId: string;
  name: string;
  roleAr: string;
  assignedTasks: number;
  completedTasks: number;
  remainingTasks: number;
  completionPct: number | null;
  fieldReportsCount: number;
  inspectionsCount: number;
  approvedInspectionsCount: number;
  attendancePresentDays: number;
  attendanceAbsentDays: number;
  adminMinutesCount: number;
  totalDeductions: number;
  disciplineIndex: number;
  performanceAlertsCount: number;
}

export interface MonthlyArchiveDataset {
  month: string; // YYYY-MM
  fieldReports: HseReport[];
  inspections: HseReport[];
  medicalCases: MedicalCase[];
  shiftAttendances: ShiftAttendanceRecord[];
  dailyReports: SupervisorDailyReport[];
  // Export-ONLY modules (strictly protected from purge/cleanup)
  adminMinutes: AdminViolationMinute[];
  performanceAlerts: PerformanceAlert[];
  riskAssessments: RiskAssessmentRecord[];
  incidentInvestigations: HseReport[];
  shiftHandovers: ShiftHandoverRecord[];
  tasks: HseTask[];
  activeWorks: ActiveWorkRecord[];
  teamPerformanceSummary: MonthlyTeamPerformanceRow[];
  // Strictly finalized/closed records eligible for Step-2 safe purge (ONLY the 5 original modules; NEVER includes export-only modules)
  purgeableFieldReports: HseReport[];
  purgeableInspections: HseReport[];
  purgeableMedicalCases: MedicalCase[];
  purgeableShiftAttendances: ShiftAttendanceRecord[];
  purgeableDailyReports: SupervisorDailyReport[];
  // Open / pending / export-only records strictly protected from purge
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

function normalizeArabicDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

function parseValueToRiyadhDateStr(value: unknown): string {
  if (!value) return '';
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : getMakkahDateParts(value).isoDate;
  }
  if (typeof value === 'object') {
    const maybeTs = value as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      const dt = maybeTs.toDate();
      return Number.isNaN(dt.getTime()) ? '' : getMakkahDateParts(dt).isoDate;
    }
    if (typeof maybeTs.seconds === 'number' && Number.isFinite(maybeTs.seconds)) {
      const dt = new Date(maybeTs.seconds * 1000);
      return Number.isNaN(dt.getTime()) ? '' : getMakkahDateParts(dt).isoDate;
    }
    return '';
  }
  if (typeof value !== 'string') return '';
  const clean = normalizeArabicDigits(value.trim());
  if (!clean) return '';

  // Direct ISO date `YYYY-MM-DD` or `YYYY/MM/DD` (without time component)
  const ymdMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(clean);
  if (ymdMatch) {
    const y = ymdMatch[1];
    const m = ymdMatch[2].padStart(2, '0');
    const d = ymdMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Day-first `DD/MM/YYYY` or `DD-MM-YYYY`
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(clean);
  if (dmyMatch) {
    const d = dmyMatch[1].padStart(2, '0');
    const m = dmyMatch[2].padStart(2, '0');
    const y = dmyMatch[3];
    return `${y}-${m}-${d}`;
  }

  // Full ISO timestamp -> convert strictly in Asia/Riyadh timezone
  const parsed = new Date(clean);
  if (!Number.isNaN(parsed.getTime())) {
    return getMakkahDateParts(parsed).isoDate;
  }

  // Partial `YYYY-MM`
  const ymMatch = /^(\d{4})[-/](\d{1,2})/.exec(clean);
  if (ymMatch) {
    return `${ymMatch[1]}-${ymMatch[2].padStart(2, '0')}-01`;
  }
  return '';
}

/**
 * Canonical Asia/Riyadh `YYYY-MM-DD` extractor shared by Manager Dashboard and Monthly Archive.
 * Falls back cleanly to `isoTimestamp` whenever `dateStr` is empty or unparseable.
 */
export function getRecordRiyadhDateStr(
  dateStr?: unknown,
  isoTimestamp?: unknown
): string {
  const fromDate = parseValueToRiyadhDateStr(dateStr);
  if (fromDate) return fromDate;
  return parseValueToRiyadhDateStr(isoTimestamp);
}

/**
 * Extracts `YYYY-MM` in Riyadh (`Asia/Riyadh`) timezone from an operational date or ISO timestamp.
 */
export function getRecordMonthKey(
  dateStr?: unknown,
  isoTimestamp?: unknown
): string {
  const riyadhDate = getRecordRiyadhDateStr(dateStr, isoTimestamp);
  return riyadhDate.length >= 7 ? riyadhDate.slice(0, 7) : '';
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
  adminMinutes?: AdminViolationMinute[];
  performanceAlerts?: PerformanceAlert[];
  riskAssessments?: RiskAssessmentRecord[];
  shiftHandovers?: ShiftHandoverRecord[];
  tasks?: HseTask[];
  activeWorks?: ActiveWorkRecord[];
}): MonthlyArchiveDataset {
  const {
    month,
    reports,
    medicalCases,
    shiftAttendances,
    dailyReports,
    users,
    adminMinutes = [],
    performanceAlerts = [],
    riskAssessments = [],
    shiftHandovers = [],
    tasks = [],
    activeWorks = [],
  } = params;

  // Exclude hidden test/support accounts (`0000` and `9999`) from operational archive records
  // Incident Investigations (`INV-`) are separated into their own export-only module and strictly protected from purge.
  // Elevator & entrapment reports (`elevator_reports`) are stored in `reports` and included inside `fieldReports`.
  const monthFieldReports = reports.filter(
    (r) =>
      r.category !== 'inspection' &&
      !isIncidentInvestigationReport(r) &&
      getRecordMonthKey(undefined, r.createdAt) === month &&
      !isHiddenActor(r.createdById, r.createdByName, users)
  );

  const monthInspections = reports.filter(
    (r) =>
      r.category === 'inspection' &&
      !isIncidentInvestigationReport(r) &&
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

  // EXPORT-ONLY MODULES (strictly protected from purge/cleanup)
  const monthAdminMinutes = adminMinutes.filter(
    (m) =>
      getRecordMonthKey(m.violationDate, m.createdAt) === month &&
      !isHiddenActor(m.employeeId || m.employeeLoginId, m.employeeName, users)
  );

  const monthPerformanceAlerts = performanceAlerts.filter(
    (a) =>
      getRecordMonthKey(
        a.incidentDate || (a.evaluationMonth ? `${a.evaluationMonth}-01` : undefined),
        a.issuedAt
      ) === month &&
      !isHiddenActor(a.targetUserId || a.targetLoginId, a.targetUserName, users)
  );

  const monthRiskAssessments = riskAssessments.filter(
    (ra) =>
      getRecordMonthKey(ra.executionDate, ra.createdAt) === month &&
      !isHiddenActor(
        ra.assessorId || ra.createdById,
        ra.assessorName || ra.createdByName,
        users
      )
  );

  const monthIncidentInvestigations = reports.filter(
    (r) =>
      isIncidentInvestigationReport(r) &&
      getRecordMonthKey(r.investigationData?.incidentDate, r.createdAt) === month &&
      !isHiddenActor(r.createdById, r.createdByName, users)
  );

  const monthShiftHandovers = shiftHandovers.filter(
    (h) =>
      getRecordMonthKey(h.date, h.createdAt) === month &&
      !isHiddenActor(h.senderUserId || h.senderId, h.senderName, users)
  );

  const monthTasks = tasks.filter(
    (tk) =>
      (getRecordMonthKey(tk.dueDate, tk.createdAt) === month ||
        getRecordMonthKey(undefined, tk.createdAt) === month ||
        (Boolean(tk.updatedAt) && getRecordMonthKey(undefined, tk.updatedAt) === month)) &&
      !isHiddenActor(tk.assignedToId, tk.assignedToName, users)
  );

  const monthActiveWorks = activeWorks.filter(
    (w) =>
      (getRecordMonthKey(undefined, w.createdAt) === month ||
        getRecordMonthKey(undefined, w.updatedAt) === month ||
        (Boolean(w.completedAt) && getRecordMonthKey(undefined, w.completedAt) === month)) &&
      !isHiddenActor(w.createdById, w.createdByName, users)
  );

  const matchesMemberId = (
    candidates: Array<string | undefined | null>,
    member: UserAccount
  ): boolean => {
    const targetIds = new Set(
      [member.id, member.loginId]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean)
    );
    return candidates.some((c) => {
      const n = String(c || '').trim().toLowerCase();
      return Boolean(n) && targetIds.has(n);
    });
  };

  const isTaskForMember = (tk: HseTask, member: UserAccount): boolean => {
    const allIds = [
      tk.assignedToId,
      ...(Array.isArray(tk.assignedToIds) ? tk.assignedToIds : []),
    ];
    return matchesMemberId(allIds, member);
  };

  const activeMonthTasks = monthTasks.filter((tk) => tk.status !== 'cancelled');
  const activeMonthFieldReports = monthFieldReports.filter(
    (r) => r.status !== 'cancelled' && !r.cancelledAt
  );
  const activeMonthInspections = monthInspections.filter(
    (r) => r.status !== 'cancelled' && !r.cancelledAt
  );
  const activeMonthMinutes = monthAdminMinutes.filter(
    (m) =>
      m.status !== 'cancelled' &&
      m.approvalStage !== 'cancelled' &&
      !m.cancelledAt
  );

  const operationalMembers = users.filter(
    (u) =>
      (u.role === 'officer' ||
        u.role === 'safety_monitor' ||
        u.role === 'supervisor' ||
        u.role === 'lead_supervisor') &&
      !isHiddenSystemAccount(u) &&
      !isSupportAccount(u) &&
      !isQaTestAccount(u)
  );

  const teamPerformanceSummary: MonthlyTeamPerformanceRow[] = operationalMembers
    .map((member) => {
      const memberTasks = activeMonthTasks.filter((tk) =>
        isTaskForMember(tk, member)
      );
      const completedTasks = memberTasks.filter(
        (tk) =>
          tk.status === 'approved' ||
          tk.status === 'approved_by_supervisor' ||
          tk.status === 'pending_manager'
      ).length;
      const remainingTasks = Math.max(0, memberTasks.length - completedTasks);

      const fieldReportsCount = activeMonthFieldReports.filter((r) =>
        matchesMemberId([r.createdById], member)
      ).length;
      const memberInspections = activeMonthInspections.filter((r) =>
        matchesMemberId([r.createdById], member)
      );
      const approvedInspectionsCount = memberInspections.filter(
        (r) =>
          r.status === 'approved_by_supervisor' ||
          r.status === 'approved' ||
          r.status === 'pending_manager' ||
          Boolean(r.managerApprovedAt)
      ).length;

      const denom = memberTasks.length + memberInspections.length;
      const numer = completedTasks + approvedInspectionsCount;
      const completionPct =
        memberTasks.length > 0 && denom > 0
          ? Math.round((numer / denom) * 100)
          : null;

      let attendancePresentDays = 0;
      let attendanceAbsentDays = 0;
      for (const sa of monthShiftAttendances) {
        const entry = (sa.entries || []).find((e) =>
          matchesMemberId([e.userId, e.loginId], member)
        );
        if (!entry) continue;
        if (
          entry.status === 'auto_present' ||
          entry.status === 'manual_present' ||
          entry.status === 'present' ||
          entry.status === 'substitute'
        ) {
          attendancePresentDays += 1;
        } else if (entry.status === 'absent') {
          attendanceAbsentDays += 1;
        }
      }

      const memberMinutes = activeMonthMinutes.filter((m) =>
        matchesMemberId([m.employeeId, m.employeeLoginId], member)
      );
      const totalDeductions = memberMinutes.reduce(
        (sum, m) =>
          sum + (Number.isFinite(m.deductionPoints) ? m.deductionPoints : 0),
        0
      );
      const disciplineIndex = Math.max(0, 100 - totalDeductions);
      const performanceAlertsCount = monthPerformanceAlerts.filter((a) =>
        matchesMemberId([a.targetUserId, a.targetLoginId], member)
      ).length;

      return {
        userId: member.id,
        loginId: member.loginId || member.id,
        name: member.nameAr || member.name,
        roleAr: getRoleLabel('ar', member.role),
        assignedTasks: memberTasks.length,
        completedTasks,
        remainingTasks,
        completionPct,
        fieldReportsCount,
        inspectionsCount: memberInspections.length,
        approvedInspectionsCount,
        attendancePresentDays,
        attendanceAbsentDays,
        adminMinutesCount: memberMinutes.length,
        totalDeductions,
        disciplineIndex,
        performanceAlertsCount,
      };
    })
    .sort((a, b) => {
      if (a.roleAr !== b.roleAr) {
        return a.roleAr.includes('مشرف') ? -1 : 1;
      }
      return (b.completionPct ?? -1) - (a.completionPct ?? -1);
    });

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
    monthDailyReports.length +
    monthAdminMinutes.length +
    monthPerformanceAlerts.length +
    monthRiskAssessments.length +
    monthIncidentInvestigations.length +
    monthShiftHandovers.length +
    monthTasks.length +
    monthActiveWorks.length;

  // CRITICAL SAFETY: Only the 5 original purgeable lists count here.
  // Export-only modules (admin_minutes, performance_alerts, risk_assessments, incident_investigations,
  // shift_handovers, tasks, active_works, team_performance_summary) are STRICTLY protected from purge.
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
    adminMinutes: monthAdminMinutes,
    performanceAlerts: monthPerformanceAlerts,
    riskAssessments: monthRiskAssessments,
    incidentInvestigations: monthIncidentInvestigations,
    shiftHandovers: monthShiftHandovers,
    tasks: monthTasks,
    activeWorks: monthActiveWorks,
    teamPerformanceSummary,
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

/**
 * Shared RFC-4180 CSV cell formatter:
 * - Replaces embedded newlines (`\r\n`, `\r`, `\n`) with ` | ` (zero broken rows)
 * - Neutralizes spreadsheet formula injection and wraps in RFC-4180 double quotes
 */
export function csvCell(value: unknown): string {
  const flat = String(value ?? '').replace(/\r\n|\r|\n/g, ' | ');
  return sanitizeCsvCell(flat);
}

function toUtf8BomCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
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

function getAdminMinuteStageAr(stage: AdminViolationMinute['approvalStage']): string {
  switch (stage) {
    case 'approved':
      return 'معتمد نهائياً';
    case 'pending_manager':
      return 'بانتظار اعتماد المدير';
    case 'pending_supervisor':
      return 'بانتظار مراجعة المشرف';
    case 'pending_employee':
      return 'بانتظار توقيع الموظف';
    case 'cancelled':
      return 'ملغى';
    default:
      return stage || '—';
  }
}

function getPerformanceAlertCategoryAr(
  category: PerformanceAlert['category'],
  customLabel?: string
): string {
  switch (category) {
    case 'task_followup':
      return 'متابعة المهام';
    case 'safety_violation':
      return 'مخالفة سلامة';
    case 'attendance_punctuality':
      return 'الحضور والانضباط';
    case 'reporting_handover':
      return 'التقارير وتسليم الوردية';
    case 'custom':
      return customLabel || 'أخرى';
    default:
      return category || '—';
  }
}

function getRiskLevelAr(level?: RiskAssessmentRecord['overallRiskLevel']): string {
  switch (level) {
    case 'extreme':
      return 'شديد الخطورة (حرج)';
    case 'high':
      return 'مرتفع';
    case 'medium':
      return 'متوسط';
    case 'low':
    default:
      return 'منخفض';
  }
}

function getRiskStatusAr(status?: RiskAssessmentRecord['status']): string {
  switch (status) {
    case 'approved_by_manager':
      return 'معتمد من مدير السلامة';
    case 'pending_manager':
      return 'بانتظار اعتماد المدير';
    case 'approved_by_supervisor':
      return 'معتمد من المشرف';
    case 'pending_supervisor':
    default:
      return 'بانتظار مراجعة المشرف';
  }
}

function buildAdminMinutesCsv(minutes: AdminViolationMinute[]): string {
  const headers = [
    'رقم المحضر',
    'تاريخ المخالفة',
    'الوقت',
    'الوردية',
    'اسم الموظف',
    'الرقم الوظيفي',
    'القسم',
    'نوع المخالفة',
    'الموقع',
    'نقاط الخصم',
    'حالة الكول سنتر (13)',
    'مرحلة الاعتماد',
    'مُصدر المحضر',
    'تاريخ الإصدار (الرياض)',
    'توقيع الموظف',
    'اعتماد المشرف',
    'اعتماد مدير السلامة',
    'ملخص المحضر',
  ];

  const rows = minutes.map((m) => [
    m.id,
    m.violationDate || '—',
    m.violationTime || '—',
    getShiftLabel('ar', m.shift),
    m.employeeName || '—',
    m.employeeLoginId || m.employeeId || '—',
    m.employeeDepartment || '—',
    m.violationTypeLabelAr || m.violationType || '—',
    m.location || '—',
    m.deductionPoints ?? 0,
    m.callCenterStatus === 'no_answer' ? 'لم يرد' : 'تم الرد',
    getAdminMinuteStageAr(m.approvalStage),
    m.createdByName || '—',
    formatMakkahTimestamp(m.createdAt),
    m.employeeAcknowledgedAt ? formatMakkahTimestamp(m.employeeAcknowledgedAt) : '—',
    m.supervisorReviewedByName || '—',
    m.managerApprovedByName || '—',
    m.summary || '—',
  ]);

  return toUtf8BomCsv(headers, rows);
}

function buildPerformanceAlertsCsv(alerts: PerformanceAlert[]): string {
  const headers = [
    'رقم التنبيه',
    'تاريخ الواقعة',
    'شهر التقييم',
    'اسم الموظف',
    'الرقم الوظيفي',
    'التصنيف',
    'درجة التنبيه',
    'المصدر',
    'العنوان',
    'التفاصيل',
    'نسبة الالتزام عند الإصدار',
    'مُصدر التنبيه',
    'تاريخ الإصدار (الرياض)',
    'حالة الاطلاع',
    'تاريخ الاطلاع',
  ];

  const rows = alerts.map((a) => [
    a.id,
    a.incidentDate || '—',
    a.evaluationMonth || '—',
    a.targetUserName || '—',
    a.targetLoginId || a.targetUserId || '—',
    getPerformanceAlertCategoryAr(a.category, a.customCategoryLabel),
    a.severity === 'formal_warning' ? 'إنذار رسمي' : 'تنبيه أول',
    a.source === 'system_auto' ? 'آلي من النظام' : 'يدوي من الإدارة',
    a.titleAr || a.titleEn || '—',
    a.description || '—',
    typeof a.complianceScoreAtIssue === 'number' ? `${a.complianceScoreAtIssue}%` : '—',
    a.issuedByName || '—',
    formatMakkahTimestamp(a.issuedAt),
    a.acknowledgedAt ? 'تم الاطلاع' : 'بانتظار الاطلاع',
    a.acknowledgedAt ? formatMakkahTimestamp(a.acknowledgedAt) : '—',
  ]);

  return toUtf8BomCsv(headers, rows);
}

function buildRiskAssessmentsCsv(records: RiskAssessmentRecord[]): string {
  const headers = [
    'رقم التقييم',
    'تاريخ التنفيذ',
    'تاريخ المراجعة القادمة',
    'القسم',
    'الطابق',
    'الموقع التفصيلي',
    'النشاط / العمل',
    'المُقيّم',
    'عدد المخاطر المرصودة',
    'مستوى الخطورة الأولي',
    'مستوى الخطورة المتبقي',
    'التصنيف العام',
    'حالة الاعتماد',
    'اعتماد المشرف',
    'اعتماد مدير السلامة',
    'تاريخ الإنشاء (الرياض)',
  ];

  const rows = records.map((ra) => [
    ra.id,
    ra.executionDate || '—',
    ra.nextReviewDate || '—',
    ra.department || '—',
    ra.floor || '—',
    ra.areaDetail || '—',
    ra.activityDescription || '—',
    ra.assessorName || ra.createdByName || '—',
    Array.isArray(ra.hazardRows) ? ra.hazardRows.length : 0,
    getRiskLevelAr(ra.highestInitialLevel),
    getRiskLevelAr(ra.highestResidualLevel),
    getRiskLevelAr(ra.overallRiskLevel),
    getRiskStatusAr(ra.status),
    ra.supervisorApprovedByName || '—',
    ra.managerApprovedByName || '—',
    formatMakkahTimestamp(ra.createdAt),
  ]);

  return toUtf8BomCsv(headers, rows);
}

function buildIncidentInvestigationsCsv(investigations: HseReport[]): string {
  const headers = [
    'رقم التحقيق',
    'تاريخ الحادث',
    'وقت الحادث',
    'العنوان',
    'الطابق',
    'الموقع / المنطقة',
    'مستوى الخطورة',
    'حالة الاعتماد',
    'مُعد التقرير',
    'تاريخ الإنشاء (الرياض)',
    'المشرف المراجع',
    'اعتماد مدير السلامة',
    'تاريخ اعتماد المدير',
    'ملخص الحادث والنتائج',
    'ملاحظات المدير',
    'روابط الصور',
  ];

  const rows = investigations.map((r) => [
    r.id,
    r.investigationData?.incidentDate || getRecordRiyadhDateStr(undefined, r.createdAt) || '—',
    r.investigationData?.incidentTime || '—',
    r.title || '—',
    r.floor || '—',
    localizeAreaLabel('ar', r.area),
    getSeverityLabel('ar', r.severity),
    getStatusLabel('ar', r.status),
    r.createdByName || '—',
    formatMakkahTimestamp(r.createdAt),
    r.reviewedByName || '—',
    r.managerApprovedBy || '—',
    r.managerApprovedAt ? formatMakkahTimestamp(r.managerApprovedAt) : '—',
    r.investigationData?.detailedDescription ||
      r.investigationData?.propertyDamageSummary ||
      r.notes ||
      '—',
    r.managerNotes || '—',
    formatPhotoLinksForCsv(r.photos),
  ]);

  return toUtf8BomCsv(headers, rows);
}

function getEquipmentCustodyStatusAr(status?: EquipmentCustodyStatus): string {
  if (status === 'operational') return 'سليم وجاهز';
  if (status === 'issue') return 'يوجد عطل / ملاحظة';
  if (status === 'missing') return 'مفقود / غير متوفر';
  return '—';
}

function getHandoverStatusAr(status?: ShiftHandoverRecord['status']): string {
  if (status === 'confirmed') return 'تم الاستلام والتأكيد';
  if (status === 'pending_receiver') return 'بانتظار تأكيد المستلم';
  return status || '—';
}

function getActiveWorkStatusAr(
  status?: ActiveWorkRecord['status'],
  isCancelled?: boolean
): string {
  if (isCancelled) return 'ملغي';
  if (status === 'completed') return 'مكتمل';
  if (status === 'paused') return 'متوقف مؤقتاً';
  if (status === 'in_progress') return 'قيد التنفيذ';
  return '—';
}

function buildShiftHandoversCsv(handovers: ShiftHandoverRecord[]): string {
  const headers = [
    'رقم السجل',
    'التاريخ',
    'الوقت',
    'الوردية المُسلِّمة',
    'الوردية المُستلِمة',
    'المُسلِّم',
    'رقم المُسلِّم',
    'المُستلِم المحدد',
    'تأكيد الاستلام بواسطة',
    'حالة الجوال الرسمي',
    'حالة جهاز اللاسلكي',
    'ملاحظات العهدة الأخرى',
    'عدد الحالات الإسعافية',
    'عدد المهام المكتملة',
    'نسبة التزام الوردية %',
    'ملخص الأعمال الجارية',
    'الأحداث المعالجة',
    'ملاحظات عامة',
    'الحالة',
    'وقت توقيع التسليم (الرياض)',
    'وقت تأكيد الاستلام (الرياض)',
  ];

  const rows = handovers.map((h) => [
    h.id,
    h.date || getRecordRiyadhDateStr(undefined, h.createdAt) || '—',
    h.time || '—',
    getShiftLabel('ar', h.shift),
    h.receivingShift ? getShiftLabel('ar', h.receivingShift) : '—',
    h.senderName || '—',
    h.senderId || '—',
    h.receiverName || '—',
    h.confirmedByName || (h.receiverConfirmedAt ? h.receiverName : '—'),
    getEquipmentCustodyStatusAr(h.departmentMobileStatus),
    getEquipmentCustodyStatusAr(h.radioDeviceStatus),
    h.otherEquipmentNotes || '—',
    h.medicalCasesCount ?? 0,
    h.completedTasksCount ?? 0,
    h.shiftComplianceRate != null ? `${h.shiftComplianceRate}%` : '—',
    h.hotelOngoingWorkSummary || h.p11OngoingSummary || '—',
    h.handledEvents || '—',
    h.generalNotes || '—',
    getHandoverStatusAr(h.status),
    h.senderSignedAt ? formatMakkahTimestamp(h.senderSignedAt) : '—',
    h.receiverConfirmedAt ? formatMakkahTimestamp(h.receiverConfirmedAt) : '—',
  ]);

  return toUtf8BomCsv(headers, rows);
}

function buildTasksCsv(tasks: HseTask[]): string {
  const headers = [
    'رقم المهمة',
    'العنوان',
    'الدورية',
    'الطابق / الطوابق',
    'الموقع / المنطقة',
    'الأولوية',
    'الوردية',
    'تاريخ الاستحقاق',
    'المُكلَّف / المُكلَّفون',
    'الحالة',
    'التعليمات والتوجيهات',
    'ملاحظات الإنجاز',
    'المشرف المراجع',
    'ملاحظات المشرف',
    'اعتماد مدير السلامة',
    'ملاحظات المدير',
    'تاريخ الإنشاء (الرياض)',
    'آخر تحديث (الرياض)',
    'روابط الصور',
  ];

  const freqLabel = (f?: HseTask['inspectionFrequency']) => {
    if (f === 'daily') return 'يومي';
    if (f === 'weekly') return 'أسبوعي';
    if (f === 'monthly') return 'شهري';
    return '—';
  };

  const rows = tasks.map((tk) => [
    tk.id,
    tk.title || '—',
    freqLabel(tk.inspectionFrequency),
    Array.isArray(tk.floors) && tk.floors.length > 0
      ? tk.floors.join(' ، ')
      : tk.floor || '—',
    localizeAreaLabel('ar', tk.area),
    getSeverityLabel('ar', tk.priority),
    tk.shift ? getShiftLabel('ar', tk.shift) : '—',
    tk.dueDate || '—',
    Array.isArray(tk.assignedToNames) && tk.assignedToNames.length > 0
      ? tk.assignedToNames.join(' ، ')
      : tk.assignedToName || '—',
    getStatusLabel('ar', tk.status),
    tk.instructions || '—',
    tk.completionNotes || '—',
    tk.reviewedByName || '—',
    tk.supervisorNotes || '—',
    tk.managerApprovedBy || '—',
    tk.managerNotes || '—',
    formatMakkahTimestamp(tk.createdAt),
    tk.updatedAt ? formatMakkahTimestamp(tk.updatedAt) : '—',
    formatPhotoLinksForCsv(tk.photos),
  ]);

  return toUtf8BomCsv(headers, rows);
}

function buildActiveWorksCsv(records: ActiveWorkRecord[]): string {
  const headers = [
    'رقم العمل',
    'الطابق',
    'المنطقة / الموقع',
    'نوع العمل',
    'التفاصيل',
    'الحالة',
    'أُنشئ بواسطة',
    'تاريخ الإنشاء (الرياض)',
    'آخر تحديث بواسطة',
    'تاريخ آخر تحديث (الرياض)',
    'تاريخ الإغلاق / الإنجاز (الرياض)',
    'سبب الإلغاء (إن وجد)',
    'عدد التحديثات في السجل',
  ];

  const rows = records.map((w) => [
    w.id,
    w.floor || '—',
    w.zone ? localizeZoneLabel('ar', w.zone) : '—',
    w.workType || '—',
    w.workDetail || '—',
    getActiveWorkStatusAr(w.status, w.isCancelled),
    w.createdByName || '—',
    formatMakkahTimestamp(w.createdAt),
    w.lastUpdatedByName || '—',
    formatMakkahTimestamp(w.updatedAt),
    w.completedAt ? formatMakkahTimestamp(w.completedAt) : '—',
    w.cancelReason || '—',
    Array.isArray(w.timeline) ? w.timeline.length : 0,
  ]);

  return toUtf8BomCsv(headers, rows);
}

function buildTeamPerformanceSummaryCsv(
  rows: MonthlyTeamPerformanceRow[],
  month: string
): string {
  const headers = [
    'الشهر',
    'الرقم الوظيفي',
    'الاسم',
    'الدور',
    'المهام المسندة',
    'المهام المكتملة',
    'المهام المتبقية',
    'نسبة الإنجاز %',
    'البلاغات الميدانية',
    'جولات التفتيش',
    'الجولات المعتمدة',
    'أيام الحضور المسجلة',
    'أيام الغياب المسجلة',
    'عدد المحاضر الإدارية',
    'إجمالي نقاط الخصم',
    'مؤشر الانضباط %',
    'عدد تنبيهات الأداء',
  ];

  const dataRows = rows.map((r) => [
    month,
    r.loginId,
    r.name,
    r.roleAr,
    r.assignedTasks,
    r.completedTasks,
    r.remainingTasks,
    r.completionPct != null ? `${r.completionPct}%` : '—',
    r.fieldReportsCount,
    r.inspectionsCount,
    r.approvedInspectionsCount,
    r.attendancePresentDays,
    r.attendanceAbsentDays,
    r.adminMinutesCount,
    r.totalDeductions,
    `${r.disciplineIndex}%`,
    r.performanceAlertsCount,
  ]);

  return toUtf8BomCsv(headers, dataRows);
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

  const adminMinuteRows =
    dataset.adminMinutes.length === 0
      ? `<tr><td colspan="7" class="empty">لا توجد محاضر إدارية مسجلة خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.adminMinutes
          .map(
            (m) => `<tr>
              <td class="mono">${escapeHtml(m.id)}</td>
              <td class="mono">${escapeHtml(m.violationDate || '—')}</td>
              <td><strong>${escapeHtml(m.employeeName || '—')}</strong><div class="sub mono">#${escapeHtml(m.employeeLoginId || m.employeeId || '—')}</div></td>
              <td>${escapeHtml(m.violationTypeLabelAr || m.violationType || '—')}<div class="sub">${escapeHtml((m.summary || '').slice(0, 180))}</div></td>
              <td class="mono">${escapeHtml(String(m.deductionPoints ?? 0))}</td>
              <td><span class="badge ${m.approvalStage === 'approved' ? 'badge-green' : 'badge-amber'}">${escapeHtml(getAdminMinuteStageAr(m.approvalStage))}</span></td>
              <td>${escapeHtml(m.managerApprovedByName || m.supervisorReviewedByName || m.createdByName || '—')}</td>
            </tr>`
          )
          .join('');

  const performanceAlertRows =
    dataset.performanceAlerts.length === 0
      ? `<tr><td colspan="6" class="empty">لا توجد مخالفات أو تنبيهات أداء مسجلة خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.performanceAlerts
          .map(
            (a) => `<tr>
              <td class="mono">${escapeHtml(a.id)}</td>
              <td class="mono">${escapeHtml(a.incidentDate || a.evaluationMonth || '—')}</td>
              <td><strong>${escapeHtml(a.targetUserName || '—')}</strong><div class="sub mono">#${escapeHtml(a.targetLoginId || a.targetUserId || '—')}</div></td>
              <td><strong>${escapeHtml(a.titleAr || a.titleEn || '—')}</strong><div class="sub">${escapeHtml((a.description || '').slice(0, 180))}</div></td>
              <td><span class="badge ${a.severity === 'formal_warning' ? 'badge-amber' : 'badge-green'}">${a.severity === 'formal_warning' ? 'إنذار رسمي' : 'تنبيه أول'}</span></td>
              <td>${escapeHtml(a.issuedByName || '—')}<div class="sub">${a.acknowledgedAt ? 'تم الاطلاع' : 'بانتظار الاطلاع'}</div></td>
            </tr>`
          )
          .join('');

  const riskAssessmentRows =
    dataset.riskAssessments.length === 0
      ? `<tr><td colspan="7" class="empty">لا توجد تقييمات مخاطر (HSE) مسجلة خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.riskAssessments
          .map(
            (ra) => `<tr>
              <td class="mono">${escapeHtml(ra.id)}</td>
              <td class="mono">${escapeHtml(ra.executionDate || '—')}</td>
              <td><strong>${escapeHtml(ra.activityDescription || '—')}</strong><div class="sub">${escapeHtml(ra.department || '—')}</div></td>
              <td>${escapeHtml(ra.floor || '—')}${ra.areaDetail ? ` — ${escapeHtml(ra.areaDetail)}` : ''}</td>
              <td><span class="badge ${ra.overallRiskLevel === 'low' || ra.overallRiskLevel === 'medium' ? 'badge-green' : 'badge-amber'}">${escapeHtml(getRiskLevelAr(ra.overallRiskLevel))}</span></td>
              <td><span class="badge ${ra.status === 'approved_by_manager' ? 'badge-green' : 'badge-amber'}">${escapeHtml(getRiskStatusAr(ra.status))}</span></td>
              <td>${escapeHtml(ra.assessorName || ra.createdByName || '—')}</td>
            </tr>`
          )
          .join('');

  const investigationRows =
    dataset.incidentInvestigations.length === 0
      ? `<tr><td colspan="7" class="empty">لا توجد تقارير تحقيق في حوادث مسجلة خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.incidentInvestigations
          .map(
            (r) => `<tr>
              <td class="mono">${escapeHtml(r.id)}</td>
              <td class="mono">${escapeHtml(r.investigationData?.incidentDate || getRecordRiyadhDateStr(undefined, r.createdAt) || '—')}</td>
              <td><strong>${escapeHtml(r.title || '—')}</strong><div class="sub">${escapeHtml((r.investigationData?.detailedDescription || r.investigationData?.propertyDamageSummary || r.notes || '').slice(0, 200))}</div></td>
              <td>${escapeHtml(r.floor || '—')} — ${escapeHtml(localizeAreaLabel('ar', r.area))}</td>
              <td><span class="badge ${r.status === 'approved' || r.managerApprovedAt ? 'badge-green' : 'badge-amber'}">${escapeHtml(getStatusLabel('ar', r.status))}</span></td>
              <td>${escapeHtml(r.managerApprovedBy || r.reviewedByName || r.createdByName || '—')}</td>
              <td>${renderHtmlPhotoLinks(r.photos)}</td>
            </tr>`
          )
          .join('');

  const handoverRows =
    dataset.shiftHandovers.length === 0
      ? `<tr><td colspan="6" class="empty">لا توجد سجلات تسليم عهدة ووردية خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.shiftHandovers
          .map(
            (h) => `<tr>
              <td class="mono">${escapeHtml(h.id)}</td>
              <td class="mono">${escapeHtml(h.date || getRecordRiyadhDateStr(undefined, h.createdAt) || '—')}</td>
              <td>${escapeHtml(getShiftLabel('ar', h.shift))}</td>
              <td><strong>${escapeHtml(h.senderName || '—')}</strong><div class="sub">إلى: ${escapeHtml(h.receiverName || '—')}</div></td>
              <td>${escapeHtml((h.handledEvents || h.generalNotes || '—').slice(0, 180))}</td>
              <td><span class="badge ${h.status === 'confirmed' ? 'badge-green' : 'badge-amber'}">${escapeHtml(getHandoverStatusAr(h.status))}</span></td>
            </tr>`
          )
          .join('');

  const taskRows =
    dataset.tasks.length === 0
      ? `<tr><td colspan="6" class="empty">لا توجد مهام أو توجيهات مسجلة خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.tasks
          .map(
            (tk) => `<tr>
              <td class="mono">${escapeHtml(tk.id)}</td>
              <td><strong>${escapeHtml(tk.title || '—')}</strong><div class="sub">${escapeHtml((tk.instructions || '').slice(0, 160))}</div></td>
              <td>${escapeHtml(Array.isArray(tk.floors) && tk.floors.length > 0 ? tk.floors.join(' ، ') : tk.floor || '—')} — ${escapeHtml(localizeAreaLabel('ar', tk.area))}</td>
              <td>${escapeHtml(Array.isArray(tk.assignedToNames) && tk.assignedToNames.length > 0 ? tk.assignedToNames.join(' ، ') : tk.assignedToName || '—')}</td>
              <td class="mono">${escapeHtml(tk.dueDate || '—')}</td>
              <td><span class="badge ${tk.status === 'approved' || tk.status === 'approved_by_supervisor' ? 'badge-green' : 'badge-amber'}">${escapeHtml(getStatusLabel('ar', tk.status))}</span></td>
            </tr>`
          )
          .join('');

  const activeWorkRows =
    dataset.activeWorks.length === 0
      ? `<tr><td colspan="6" class="empty">لا توجد أعمال جارية مسجلة خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.activeWorks
          .map(
            (w) => `<tr>
              <td class="mono">${escapeHtml(w.id)}</td>
              <td>${escapeHtml(w.floor || '—')}${w.zone ? ` — ${escapeHtml(localizeZoneLabel('ar', w.zone))}` : ''}</td>
              <td><strong>${escapeHtml(w.workType || '—')}</strong><div class="sub">${escapeHtml((w.workDetail || '').slice(0, 180))}</div></td>
              <td><span class="badge ${w.status === 'completed' ? 'badge-green' : 'badge-amber'}">${escapeHtml(getActiveWorkStatusAr(w.status, w.isCancelled))}</span></td>
              <td>${escapeHtml(w.createdByName || '—')}</td>
              <td class="mono">${escapeHtml(formatMakkahTimestamp(w.updatedAt))}</td>
            </tr>`
          )
          .join('');

  const teamPerfRows =
    dataset.teamPerformanceSummary.length === 0
      ? `<tr><td colspan="8" class="empty">لا توجد بيانات أداء للفريق خلال شهر ${escapeHtml(dataset.month)}.</td></tr>`
      : dataset.teamPerformanceSummary
          .map(
            (row) => `<tr>
              <td><strong>${escapeHtml(row.name)}</strong><div class="sub mono">#${escapeHtml(row.loginId)}</div></td>
              <td>${escapeHtml(row.roleAr)}</td>
              <td class="mono">${row.completedTasks} / ${row.assignedTasks}</td>
              <td class="mono">${row.completionPct != null ? `${row.completionPct}%` : '—'}</td>
              <td class="mono">${row.fieldReportsCount} بلاغ / ${row.inspectionsCount} جولة</td>
              <td class="mono">حضور: ${row.attendancePresentDays} | غياب: ${row.attendanceAbsentDays}</td>
              <td class="mono">${row.adminMinutesCount} (-${row.totalDeductions})</td>
              <td><span class="badge ${row.disciplineIndex >= 90 ? 'badge-green' : 'badge-amber'}">${row.disciplineIndex}%</span></td>
            </tr>`
          )
          .join('');

  const totalRecordsCount = dataset.totalMonthRecordsCount;
  const pullmanMarkSvg = getPullmanBrandSvgMarkup(40);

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
      font-family: 'Cairo', 'Plus Jakarta Sans', 'Segoe UI', Tahoma, Arial, sans-serif;
      background: #F4F6F4;
      color: #1F261F;
      line-height: 1.6;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .toolbar {
      max-width: 1180px;
      margin: 0 auto 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #FFFFFF;
      border: 1px solid #D5DDD6;
      border-radius: 10px;
      padding: 10px 16px;
      font-size: 12px;
      color: #47524A;
    }
    .container {
      max-width: 1180px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #D5DDD6;
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 6px 24px rgba(71, 82, 74, 0.08);
    }
    .header {
      background: #47524A;
      color: #FFFFFF;
      padding: 20px 26px;
      border-bottom: 4px solid #15803D;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
    }
    .header-right {
      text-align: right;
      min-width: 0;
    }
    .header-eyebrow {
      color: #BBF7D0;
      font-size: 12px;
      font-weight: 800;
      margin: 0 0 4px 0;
    }
    .header h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 800;
      color: #FFFFFF;
    }
    .header-sub {
      font-size: 11.5px;
      color: #DCE5DD;
      margin-top: 4px;
      font-weight: 600;
    }
    .header-brand {
      direction: ltr;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      flex-shrink: 0;
    }
    .brand-top {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .wordmark {
      font-size: 28px;
      font-weight: 400;
      letter-spacing: 0.06em;
      line-height: 1;
      color: #FFFFFF;
      text-transform: lowercase;
      font-family: 'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif;
    }
    .subbrand {
      margin-top: 6px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.1em;
      color: #E6EFEA;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .subbrand .sep { color: #4ADE80; font-weight: 400; }
    .subbrand .ar { direction: rtl; letter-spacing: 0; }
    .meta-strip {
      background: #F4F6F4;
      border-bottom: 1px solid #D5DDD6;
      padding: 10px 26px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      font-size: 12px;
    }
    .meta-lbl { color: #47524A; font-weight: 700; }
    .meta-val { color: #1F261F; font-weight: 800; }
    .meta-count { color: #15803D; font-weight: 800; }
    .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .print-btn {
      background: #15803D;
      color: #FFFFFF;
      border: none;
      padding: 8px 16px;
      border-radius: 8px;
      font-weight: 800;
      font-size: 12.5px;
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
      font-size: 15px;
      font-weight: 800;
      color: #47524A;
      border-right: 4px solid #15803D;
      padding-right: 10px;
      margin: 0 0 10px 0;
      break-after: avoid;
      page-break-after: avoid;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11.5px;
      background: #FFFFFF;
    }
    thead {
      display: table-header-group;
    }
    th {
      background: #47524A;
      color: #FFFFFF;
      text-align: right;
      padding: 9px 8px;
      font-weight: 800;
      border: 1px solid #3B443E;
      border-bottom: 2px solid #15803D;
    }
    td {
      padding: 8px;
      border: 1px solid #D5DDD6;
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
      @page { size: A4; margin: 10mm; }
      body { background: #FFFFFF; padding: 0; font-family: 'Cairo', 'Plus Jakarta Sans', 'Segoe UI', Tahoma, Arial, sans-serif; }
      .toolbar, .print-btn { display: none !important; }
      .container { box-shadow: none; border: none; border-radius: 0; overflow: visible; }
      .kpi-grid, .footer { break-inside: avoid; page-break-inside: avoid; }
      thead { display: table-header-group; }
      tr { break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <span>نسخة أرشفة رسمية قابلة للطباعة والحفظ كـ PDF — فندق بولمان زمزم مكة</span>
    <button type="button" class="print-btn" onclick="window.print()">طباعة السجل / PDF</button>
  </div>
  <div class="container">
    <div class="header">
      <div class="header-right">
        <p class="header-eyebrow">إدارة السلامة والصحة المهنية (HSE)</p>
        <h1>التقرير الشهري المجمع — أرشيف شهر <span class="ltr">${escapeHtml(monthLabel)}</span></h1>
        <div class="header-sub">نسخة أرشفة رسمية شاملة لكافة سجلات السلامة والامتثال — فندق بولمان زمزم مكة</div>
      </div>
      <div class="header-brand">
        <div class="brand-top">
          <span class="wordmark">pullman</span>
          ${pullmanMarkSvg}
        </div>
        <div class="subbrand">
          <span>ZAMZAM MAKKAH</span>
          <span class="sep">|</span>
          <span class="ar">زمزم مكة</span>
        </div>
      </div>
    </div>
    <div class="meta-strip">
      <div><span class="meta-lbl">تاريخ ووقت الطباعة: </span><span class="meta-val ltr">${escapeHtml(exportedAtRiyadh)}</span> <span class="sub">(توقيت الرياض)</span></div>
      <div><span class="meta-lbl">المصدّر: </span><span class="meta-val">${escapeHtml(exportedByName)}</span></div>
      <div><span class="meta-lbl">عدد السجلات: </span><span class="meta-count ltr">${totalRecordsCount}</span></div>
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
        <div class="kpi-card">
          <div class="kpi-label">المحاضر الإدارية</div>
          <div class="kpi-value">${dataset.adminMinutes.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">المخالفات وتنبيهات الأداء</div>
          <div class="kpi-value">${dataset.performanceAlerts.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">تقييم المخاطر (HSE)</div>
          <div class="kpi-value">${dataset.riskAssessments.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">تقارير التحقيق في الحوادث</div>
          <div class="kpi-value">${dataset.incidentInvestigations.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">تسليم العهدة والوردية</div>
          <div class="kpi-value">${dataset.shiftHandovers.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">المهام والتوجيهات</div>
          <div class="kpi-value">${dataset.tasks.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">الأعمال الجارية</div>
          <div class="kpi-value">${dataset.activeWorks.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">ملخص أداء الفريق الشهري</div>
          <div class="kpi-value">${dataset.teamPerformanceSummary.length}</div>
          <div class="sub">عضو فريق تشغيلي</div>
        </div>
      </div>

      <div class="section">
        <h2 class="section-title">1. البلاغات الميدانية وصيانة أنظمة الحريق والمصاعد (${dataset.fieldReports.length})</h2>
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

      <div class="section">
        <h2 class="section-title">6. المحاضر الإدارية (${dataset.adminMinutes.length}) — تصدير فقط</h2>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>التاريخ</th>
              <th>الموظف</th>
              <th>المخالفة والتفاصيل</th>
              <th>الخصم</th>
              <th>الحالة</th>
              <th>الاعتماد</th>
            </tr>
          </thead>
          <tbody>${adminMinuteRows}</tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">7. المخالفات وتنبيهات الأداء (${dataset.performanceAlerts.length}) — تصدير فقط</h2>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>التاريخ</th>
              <th>الموظف</th>
              <th>العنوان والتفاصيل</th>
              <th>الدرجة</th>
              <th>المُصدر والحالة</th>
            </tr>
          </thead>
          <tbody>${performanceAlertRows}</tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">8. تقييم المخاطر (HSE) (${dataset.riskAssessments.length}) — تصدير فقط</h2>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>تاريخ التنفيذ</th>
              <th>النشاط والقسم</th>
              <th>الموقع</th>
              <th>مستوى الخطورة</th>
              <th>الحالة</th>
              <th>المُقيّم</th>
            </tr>
          </thead>
          <tbody>${riskAssessmentRows}</tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">9. تقارير التحقيق في الحوادث (${dataset.incidentInvestigations.length}) — تصدير فقط</h2>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>تاريخ الحادث</th>
              <th>العنوان والملخص</th>
              <th>الموقع</th>
              <th>الحالة</th>
              <th>الاعتماد</th>
              <th>الصور المرفقة</th>
            </tr>
          </thead>
          <tbody>${investigationRows}</tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">10. تسليم العهدة والوردية (${dataset.shiftHandovers.length}) — تصدير فقط</h2>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>التاريخ</th>
              <th>الوردية</th>
              <th>المُسلِّم والمُستلِم</th>
              <th>الأحداث والملاحظات</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>${handoverRows}</tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">11. المهام والتوجيهات (${dataset.tasks.length}) — تصدير فقط</h2>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>العنوان والتوجيهات</th>
              <th>الطابق والمنطقة</th>
              <th>المُكلَّف</th>
              <th>الاستحقاق</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>${taskRows}</tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">12. الأعمال الجارية (${dataset.activeWorks.length}) — تصدير فقط</h2>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>الطابق والمنطقة</th>
              <th>نوع العمل والتفاصيل</th>
              <th>الحالة</th>
              <th>أُنشئ بواسطة</th>
              <th>آخر تحديث</th>
            </tr>
          </thead>
          <tbody>${activeWorkRows}</tbody>
        </table>
      </div>

      <div class="section">
        <h2 class="section-title">13. ملخص أداء الفريق الشهري (${dataset.teamPerformanceSummary.length}) — تصدير فقط</h2>
        <table>
          <thead>
            <tr>
              <th>الموظف</th>
              <th>الدور</th>
              <th>المهام (مكتمل/مسند)</th>
              <th>الإنجاز</th>
              <th>البلاغات والجولات</th>
              <th>التحضير</th>
              <th>المحاضر (الخصم)</th>
              <th>الانضباط</th>
            </tr>
          </thead>
          <tbody>${teamPerfRows}</tbody>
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
      key: 'admin_minutes',
      filename: `أرشيف_المحاضر_الإدارية_${month}.csv`,
      labelAr: 'أرشيف المحاضر الإدارية (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildAdminMinutesCsv(dataset.adminMinutes),
      rowCount: dataset.adminMinutes.length,
    },
    {
      key: 'performance_alerts',
      filename: `أرشيف_المخالفات_وتنبيهات_الأداء_${month}.csv`,
      labelAr: 'أرشيف المخالفات وتنبيهات الأداء (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildPerformanceAlertsCsv(dataset.performanceAlerts),
      rowCount: dataset.performanceAlerts.length,
    },
    {
      key: 'risk_assessments',
      filename: `أرشيف_تقييم_المخاطر_HSE_${month}.csv`,
      labelAr: 'أرشيف تقييم المخاطر HSE (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildRiskAssessmentsCsv(dataset.riskAssessments),
      rowCount: dataset.riskAssessments.length,
    },
    {
      key: 'incident_investigations',
      filename: `أرشيف_تقارير_التحقيق_في_الحوادث_${month}.csv`,
      labelAr: 'أرشيف تقارير التحقيق في الحوادث (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildIncidentInvestigationsCsv(dataset.incidentInvestigations),
      rowCount: dataset.incidentInvestigations.length,
    },
    {
      key: 'shift_handovers',
      filename: `أرشيف_تسليم_العهدة_والوردية_${month}.csv`,
      labelAr: 'أرشيف تسليم العهدة والوردية (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildShiftHandoversCsv(dataset.shiftHandovers),
      rowCount: dataset.shiftHandovers.length,
    },
    {
      key: 'tasks',
      filename: `أرشيف_المهام_والتوجيهات_${month}.csv`,
      labelAr: 'أرشيف المهام والتوجيهات (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildTasksCsv(dataset.tasks),
      rowCount: dataset.tasks.length,
    },
    {
      key: 'active_works',
      filename: `أرشيف_الأعمال_الجارية_${month}.csv`,
      labelAr: 'أرشيف الأعمال الجارية (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildActiveWorksCsv(dataset.activeWorks),
      rowCount: dataset.activeWorks.length,
    },
    {
      key: 'team_performance_summary',
      filename: `ملخص_أداء_الفريق_الشهري_${month}.csv`,
      labelAr: 'ملخص أداء الفريق الشهري (CSV)',
      mimeType: 'text/csv;charset=utf-8;',
      content: buildTeamPerformanceSummaryCsv(
        dataset.teamPerformanceSummary,
        month
      ),
      rowCount: dataset.teamPerformanceSummary.length,
    },
    {
      key: 'summary_html',
      filename: `التقرير_الشهري_المجمع_${month}.html`,
      labelAr: 'التقرير الشهري المصوّر القابل للطباعة (HTML)',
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

export function getMonthlyArchiveZipFilename(month: string): string {
  return `Pullman_HSE_Archive_${month}.zip`;
}

/**
 * Bundles all monthly archive CSVs and printable HTML summary into a single
 * uncompressed ZIP file (`Pullman_HSE_Archive_YYYY-MM.zip`) and triggers ONE
 * single browser download so iPad Safari never blocks or drops files.
 */
export function downloadMonthlyArchiveZip(
  month: string,
  files: MonthlyArchiveFileItem[]
): string {
  const zipFilename = getMonthlyArchiveZipFilename(month);
  const blob = buildUncompressedZipBlob(
    files.map((file) => ({
      filename: file.filename,
      content: file.content,
    }))
  );
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = zipFilename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 8000);
  return zipFilename;
}

/**
 * Legacy helper retained for compatibility: triggers sequential downloads.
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
