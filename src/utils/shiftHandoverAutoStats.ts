import type {
  HseReport,
  MedicalCase,
  ShiftAttendanceRecord as AppShiftAttendanceRecord,
  ShiftType,
  UserAccount,
} from '../types';
import {
  isAutoPresentEntry,
  isManualPresentEntry,
  isOnDutyAttendanceEntry,
  resolveCanonicalAttendanceStatus,
} from './attendanceHelpers';
import { getMakkahDateParts } from './makkahTime';
import {
  getHospitalLabel,
  getMedicalActionLabel,
  getMedicalCaseTypeLabel,
} from './whatsappTemplates';

export interface AttendanceEntry {
  employeeId: string;
  employeeName: string;
  status:
    | 'auto_present'
    | 'manual_present'
    | 'substitute'
    | 'present'
    | 'absent'
    | 'unmarked'
    | 'official_leave'
    | 'sick_leave'
    | 'day_off';
  verificationMethod?: 'auto_login' | 'manual';
  startTime?: string; // e.g. "07:00"
  endTime?: string; // e.g. "15:00"
}

export interface ShiftAttendanceRecord {
  id: string;
  date: string; // "YYYY-MM-DD"
  shiftType: 'morning' | 'evening' | 'night'; // صباحي، مسائي، ليلي
  entries: AttendanceEntry[];
}

export interface MedicalCaseRecord {
  id: string;
  date: string;
  time: string;
  createdAt?: string;
  floorOrRoom: string;
  caseType: string;
  actionTaken: string;
  handledById: string;
  handledByName: string;
}

export interface InspectionRecord {
  id: string;
  date: string;
  time?: string;
  createdAt?: string;
  floor: string;
  zone?: string;
  title: string;
  status: string;
  compliantItemsCount?: number;
  totalInspectedItemsCount?: number;
  complianceRate?: number; // نسبة المطابقة إن وجدت
  createdById: string;
  createdByName: string;
}

export interface ShiftHandoverStats {
  presentStaffCount: number;
  autoPresentStaffCount: number;
  manualPresentStaffCount: number;
  presentStaffIds: string[];
  medicalCasesCount: number;
  medicalCasesSummaryText: string;
  completedInspectionsCount: number;
  compliantChecklistItemsCount: number;
  totalInspectedChecklistItemsCount: number;
  shiftComplianceRate: number; // نسبة إنجاز الشفت للامتثال %
  isFutureShift: boolean;
  handledEventsSummaryText: string;
  followUpNotesCount: number;
  followUpNotesLines: string[];
  followUpNotesText: string;
}

interface ShiftWindowBounds {
  startUtcMs: number;
  endUtcMs: number;
  operationalDate: string;
  nextCalendarDate: string;
}

/**
 * Computes exact UTC millisecond bounds for a shift on `dateIso` (`YYYY-MM-DD`)
 * strictly in Makkah (`Asia/Riyadh`, fixed UTC+3 with no DST):
 * - Morning (`08:00 - 17:00`): `08:00` to `16:59:59.999` Makkah (`05:00` to `14:00` UTC)
 * - Evening (`15:00 - 00:00`): `15:00` to `23:59:59.999` Makkah (`12:00` to `21:00` UTC)
 * - Night   (`23:00 - 08:00`): `23:00` of `dateIso` to `07:59:59.999` of `dateIso + 1`
 *                              (`20:00` UTC of `dateIso` to `05:00` UTC of `dateIso + 1`)
 */
export function getMakkahShiftWindowBounds(
  dateIso: string,
  shiftType: ShiftType
): ShiftWindowBounds | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateIso || '').trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);

  const nextDayUtc = new Date(Date.UTC(y, m - 1, d + 1, 12, 0, 0));
  const nextCalendarDate = `${nextDayUtc.getUTCFullYear()}-${String(
    nextDayUtc.getUTCMonth() + 1
  ).padStart(2, '0')}-${String(nextDayUtc.getUTCDate()).padStart(2, '0')}`;

  if (shiftType === 'morning') {
    return {
      startUtcMs: Date.UTC(y, m - 1, d, 5, 0, 0, 0),
      endUtcMs: Date.UTC(y, m - 1, d, 14, 0, 0, 0),
      operationalDate: dateIso,
      nextCalendarDate,
    };
  }
  if (shiftType === 'evening') {
    return {
      startUtcMs: Date.UTC(y, m - 1, d, 12, 0, 0, 0),
      endUtcMs: Date.UTC(y, m - 1, d, 21, 0, 0, 0),
      operationalDate: dateIso,
      nextCalendarDate,
    };
  }
  return {
    startUtcMs: Date.UTC(y, m - 1, d, 20, 0, 0, 0),
    endUtcMs: Date.UTC(y, m - 1, d + 1, 5, 0, 0, 0),
    operationalDate: dateIso,
    nextCalendarDate,
  };
}

function parseHourMinute(
  timeStr?: string
): { hour: number; minute: number } | null {
  if (!timeStr) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim());
  if (!match) return null;
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (
    !Number.isFinite(hour) ||
    !Number.isFinite(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return { hour, minute };
}

function makkahDateTimeToUtcMs(
  dateIso: string,
  hour: number,
  minute: number
): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateIso || '').trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  // Asia/Riyadh is fixed UTC+3
  return Date.UTC(y, m - 1, d, hour - 3, minute, 0, 0);
}

/**
 * Checks whether an ISO timestamp falls strictly inside `[bounds.startUtcMs, bounds.endUtcMs)`.
 */
function isIsoTimestampInShiftWindow(
  iso: string | undefined,
  bounds: ShiftWindowBounds
): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return false;
  return ms >= bounds.startUtcMs && ms < bounds.endUtcMs;
}

/**
 * Checks whether a medical case falls strictly inside the selected shift's exact
 * `Asia/Riyadh` time window on the selected date.
 */
function isMedicalCaseInShiftWindow(
  mc: Pick<MedicalCaseRecord, 'date' | 'time' | 'createdAt'>,
  shiftType: ShiftType,
  bounds: ShiftWindowBounds
): boolean {
  const hm = parseHourMinute(mc.time);
  const dateClean = (mc.date || '').trim();

  if (hm && /^\d{4}-\d{2}-\d{2}$/.test(dateClean)) {
    if (shiftType === 'morning') {
      return dateClean === bounds.operationalDate && hm.hour >= 8 && hm.hour < 17;
    }
    if (shiftType === 'evening') {
      return (
        dateClean === bounds.operationalDate && hm.hour >= 15 && hm.hour < 24
      );
    }
    // Night shift (23:00 of selected date through 07:59 of next calendar day):
    if (dateClean === bounds.operationalDate && hm.hour >= 23) {
      return true;
    }
    if (dateClean === bounds.nextCalendarDate && hm.hour < 8) {
      return true;
    }
    // Also support operational-date-tagged night cases (00:00 - 07:59 saved with operational shift date)
    if (dateClean === bounds.operationalDate && hm.hour < 8) {
      if (mc.createdAt) {
        return isIsoTimestampInShiftWindow(mc.createdAt, bounds);
      }
      return true;
    }
    return false;
  }

  // Fallback strictly to ISO createdAt in Asia/Riyadh shift window
  return isIsoTimestampInShiftWindow(mc.createdAt, bounds);
}

/**
 * Checks whether an inspection record falls strictly inside the selected shift's exact
 * `Asia/Riyadh` time window on the selected date.
 */
function isInspectionInShiftWindow(
  insp: Pick<InspectionRecord, 'date' | 'time' | 'createdAt'>,
  bounds: ShiftWindowBounds
): boolean {
  if (insp.createdAt) {
    return isIsoTimestampInShiftWindow(insp.createdAt, bounds);
  }
  const hm = parseHourMinute(insp.time);
  if (hm && insp.date) {
    const utcMs = makkahDateTimeToUtcMs(insp.date, hm.hour, hm.minute);
    if (utcMs !== null) {
      return utcMs >= bounds.startUtcMs && utcMs < bounds.endUtcMs;
    }
  }
  return false;
}

/**
 * Extracts exact compliant vs. total inspected checklist item counts from an inspection report's
 * structured Arabic/bilingual checklist lines (e.g., `✓ [مطابق]: ...` and `✗ [غير مطابق]: ...`).
 */
export function extractInspectionChecklistCounts(
  report: Pick<HseReport, 'notes' | 'severity' | 'status'>
): { compliant: number; total: number } {
  const lines = (report.notes || '').split(/\r?\n/);
  let compliant = 0;
  let nonCompliant = 0;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (
      /^(?:✓|✔|✅)\s*\[/.test(line) ||
      line.includes('[مطابق]') ||
      /\[OK\b/i.test(line)
    ) {
      compliant += 1;
    } else if (
      /^(?:✗|✘|×|❌)\s*\[/.test(line) ||
      line.includes('[غير مطابق]') ||
      /\[Fail\b/i.test(line)
    ) {
      nonCompliant += 1;
    }
  }

  const total = compliant + nonCompliant;
  if (total > 0) {
    return { compliant, total };
  }

  // Fallback for legacy inspections without itemized checklist lines: treat as 1 inspected item
  const isCompliantFallback =
    report.severity === 'low' ||
    report.status === 'approved' ||
    report.status === 'approved_by_supervisor';
  return {
    compliant: isCompliantFallback ? 1 : 0,
    total: 1,
  };
}

// الدالة الرئيسية لحساب إحصائيات الشفت تلقائياً أثناء إعداد تقرير تسليم العهدة
export function calculateShiftHandoverStats(params: {
  date: string;
  shiftType: 'morning' | 'evening' | 'night';
  attendanceRecords: ShiftAttendanceRecord[];
  medicalCases: MedicalCaseRecord[];
  inspections: InspectionRecord[];
  assignedShiftByEmployeeId?: Record<string, ShiftType>;
  now?: Date;
}): ShiftHandoverStats {
  const {
    date,
    shiftType,
    attendanceRecords,
    medicalCases,
    inspections,
    assignedShiftByEmployeeId = {},
    now = new Date(),
  } = params;

  const bounds = getMakkahShiftWindowBounds(date, shiftType);
  const nowMs = now.getTime();
  const isFutureShift = Boolean(bounds && nowMs < bounds.startUtcMs);

  // 0. إذا كانت الوردية المحددة في المستقبل (لم تبدأ بعد بتوقيت مكة): تصفير كامل لكافة الإحصائيات
  if (!bounds || isFutureShift) {
    return {
      presentStaffCount: 0,
      autoPresentStaffCount: 0,
      manualPresentStaffCount: 0,
      presentStaffIds: [],
      medicalCasesCount: 0,
      medicalCasesSummaryText: 'لا توجد حالات إسعافية مسجلة خلال هذه الوردية.',
      completedInspectionsCount: 0,
      compliantChecklistItemsCount: 0,
      totalInspectedChecklistItemsCount: 0,
      shiftComplianceRate: 0,
      isFutureShift: true,
      handledEventsSummaryText:
        'إحصائية الشفت التلقائية (0 موظف حاضر): لم تبدأ الوردية بعد — تم إنجاز (0) جولة تفتيشية ميدانية بنسبة إنجاز وامتثال للشفت (0%).',
      followUpNotesCount: 0,
      followUpNotesLines: [],
      followUpNotesText: '',
    };
  }

  const normStaffToken = (val?: string): string =>
    String(val || '').trim().toLowerCase();

  // 1. جلب الموظفين المباشرين ("حاضر آلي" + "حاضر يدوي" + "بديل") في تحضير نفس التاريخ والوردية فقط (مع دمج التكرار واستبعاد الدعم 0000)
  const matchingAttendances = attendanceRecords.filter(
    (rec) => rec.date === date && rec.shiftType === shiftType
  );

  const dedupedEntryMap = new Map<string, AttendanceEntry>();
  for (const rec of matchingAttendances) {
    for (const entry of rec.entries || []) {
      const cleanId = normStaffToken(entry.employeeId);
      if (
        !cleanId ||
        cleanId === '0000' ||
        cleanId === 'core-sup-0000' ||
        cleanId === 'support' ||
        cleanId === '9999' ||
        cleanId === 'core-qa-9999' ||
        cleanId === 'qa.tester'
      ) {
        continue;
      }
      const existing = dedupedEntryMap.get(cleanId);
      if (
        !existing ||
        (existing.status === 'unmarked' && entry.status !== 'unmarked') ||
        isOnDutyAttendanceEntry({
          status: entry.status,
          verificationMethod: entry.verificationMethod,
        })
      ) {
        dedupedEntryMap.set(cleanId, entry);
      }
    }
  }

  const presentEntries = Array.from(dedupedEntryMap.values()).filter((entry) =>
    isOnDutyAttendanceEntry({
      status: entry.status,
      verificationMethod: entry.verificationMethod,
    })
  );
  const autoPresentStaffCount = presentEntries.filter((entry) =>
    isAutoPresentEntry({
      status: entry.status,
      verificationMethod: entry.verificationMethod,
    })
  ).length;
  const manualPresentStaffCount = presentEntries.filter((entry) =>
    isManualPresentEntry({
      status: entry.status,
      verificationMethod: entry.verificationMethod,
    })
  ).length;
  const presentStaffIds = presentEntries.map((e) => e.employeeId);
  const presentStaffSet = new Set<string>();
  for (const entry of presentEntries) {
    const rawId = normStaffToken(entry.employeeId);
    if (rawId) presentStaffSet.add(rawId);
    if (entry.employeeId) presentStaffSet.add(entry.employeeId);
  }

  // Collect staff strictly belonging to OTHER shifts (either on-duty in another shift today
  // or assigned to another primary shift and NOT marked on-duty in this shift)
  const otherShiftOnlyStaff = new Set<string>();
  for (const rec of attendanceRecords) {
    if (rec.date !== date || rec.shiftType === shiftType) continue;
    for (const ent of rec.entries || []) {
      const tok = normStaffToken(ent.employeeId);
      if (
        isOnDutyAttendanceEntry({
          status: ent.status,
          verificationMethod: ent.verificationMethod,
        }) &&
        tok &&
        !presentStaffSet.has(tok)
      ) {
        otherShiftOnlyStaff.add(tok);
        otherShiftOnlyStaff.add(ent.employeeId);
      }
    }
  }
  for (const [empId, assignedShift] of Object.entries(assignedShiftByEmployeeId)) {
    const tok = normStaffToken(empId);
    if (
      assignedShift &&
      assignedShift !== shiftType &&
      tok &&
      !presentStaffSet.has(tok)
    ) {
      otherShiftOnlyStaff.add(tok);
      otherShiftOnlyStaff.add(empId);
    }
  }

  // Extended window (±90 min) for present shift staff working 10-hour / 22:00-07:00 shifts crossing midnight
  const extendedBounds: ShiftWindowBounds = {
    ...bounds,
    startUtcMs: bounds.startUtcMs - 90 * 60 * 1000,
    endUtcMs: bounds.endUtcMs + 90 * 60 * 1000,
  };

  // 2. حصر الحالات الإسعافية وفق كشف الموظفين المتواجدين في الوردية + النطاق الزمني الدقيق للوردية (Asia/Riyadh)
  const shiftMedicalCases = medicalCases.filter((mc) => {
    const inExactWindow = isMedicalCaseInShiftWindow(mc, shiftType, bounds);
    const handlerTok = normStaffToken(mc.handledById);
    if (handlerTok && presentStaffSet.has(handlerTok)) {
      if (inExactWindow) return true;
      return isIsoTimestampInShiftWindow(mc.createdAt, extendedBounds);
    }
    if (handlerTok && otherShiftOnlyStaff.has(handlerTok)) {
      return false;
    }
    return inExactWindow;
  });

  const medicalCasesCount = shiftMedicalCases.length;
  const medicalCasesSummaryText =
    medicalCasesCount === 0
      ? 'لا توجد حالات إسعافية مسجلة خلال هذه الوردية.'
      : shiftMedicalCases
          .map(
            (c, idx) =>
              `${idx + 1}. ${c.caseType} (${c.floorOrRoom}) — ${c.actionTaken}`
          )
          .join(' | ');

  // 3. حصر الجولات التفتيشية المنفذة وفق كشف الموظفين المتواجدين في الوردية + النطاق الزمني للوردية (Asia/Riyadh)
  const shiftInspections = inspections.filter((insp) => {
    const inExactWindow = isInspectionInShiftWindow(insp, bounds);
    const creatorTok = normStaffToken(insp.createdById);
    if (creatorTok && presentStaffSet.has(creatorTok)) {
      if (inExactWindow) return true;
      return isInspectionInShiftWindow(insp, extendedBounds);
    }
    if (creatorTok && otherShiftOnlyStaff.has(creatorTok)) {
      return false;
    }
    return inExactWindow;
  });

  const completedInspectionsCount = shiftInspections.length;

  // 4. حساب نسبة امتثال وإنجاز الشفت الفعلية = (إجمالي البنود المطابقة ÷ إجمالي البنود المفحوصة في هذه الوردية)
  // ولا يُفترض أبداً 95% أو 100% عند عدم وجود جولات في الشفت
  let compliantChecklistItemsCount = 0;
  let totalInspectedChecklistItemsCount = 0;

  for (const insp of shiftInspections) {
    if (
      typeof insp.totalInspectedItemsCount === 'number' &&
      insp.totalInspectedItemsCount > 0
    ) {
      compliantChecklistItemsCount += Math.max(
        0,
        insp.compliantItemsCount ?? 0
      );
      totalInspectedChecklistItemsCount += insp.totalInspectedItemsCount;
    } else if (typeof insp.complianceRate === 'number') {
      compliantChecklistItemsCount += Math.max(
        0,
        Math.min(100, insp.complianceRate)
      );
      totalInspectedChecklistItemsCount += 100;
    }
  }

  const shiftComplianceRate =
    completedInspectionsCount === 0 || totalInspectedChecklistItemsCount === 0
      ? 0
      : Math.round(
          (compliantChecklistItemsCount / totalInspectedChecklistItemsCount) *
            100
        );

  const breakdownNote =
    presentEntries.length > 0
      ? ` — آلي: ${autoPresentStaffCount} | يدوي: ${manualPresentStaffCount}`
      : '';
  const handledEventsSummaryText =
    `إحصائية الشفت التلقائية (${presentEntries.length} موظف حاضر${breakdownNote}): ` +
    `تم إنجاز (${completedInspectionsCount}) جولة تفتيشية ميدانية بنسبة إنجاز وامتثال للشفت (${shiftComplianceRate}%).`;

  return {
    presentStaffCount: presentEntries.length,
    autoPresentStaffCount,
    manualPresentStaffCount,
    presentStaffIds,
    medicalCasesCount,
    medicalCasesSummaryText,
    completedInspectionsCount,
    compliantChecklistItemsCount,
    totalInspectedChecklistItemsCount,
    shiftComplianceRate,
    isFutureShift: false,
    handledEventsSummaryText,
    followUpNotesCount: 0,
    followUpNotesLines: [],
    followUpNotesText: '',
  };
}

export const AUTO_FOLLOWUP_NOTES_HEADER =
  'متابعات الصيانة والملاحظات المفتوحة خلال الوردية:';

function extractStructuredNoteField(notes: string, prefixes: string[]): string {
  const lines = (notes || '').split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    for (const prefix of prefixes) {
      if (trimmed.startsWith(prefix)) {
        return trimmed.slice(prefix.length).replace(/^[:：\-\s]+/, '').trim();
      }
    }
  }
  return '';
}

function resolveArabicResponsibleParty(report: HseReport): string {
  const fromNotes = extractStructuredNoteField(report.notes || '', [
    'الجهة المسؤولة',
    'الجهة المعنية',
  ]);
  if (fromNotes) return fromNotes;

  if (report.reportReceiver === 'fire_department') return 'الدفاع المدني';
  switch (report.executingParty) {
    case 'hotel_maintenance':
      return 'الصيانة الهندسية';
    case 'al_burj_company':
      return 'شركة البرج';
    case 'housekeeping':
      return 'الإشراف الداخلي';
    case 'saudi_services':
      return 'الخدمات السعودية';
    case 'fire_department':
      return 'الأمن والسلامة';
    default:
      break;
  }
  switch (report.reportReceiver) {
    case 'maintenance':
      return 'الصيانة الهندسية';
    case 'al_burj':
      return 'شركة البرج';
    case 'housekeeping':
      return 'الإشراف الداخلي';
    case 'safety':
      return 'الأمن والسلامة';
    default:
      return 'الأمن والسلامة';
  }
}

function resolveArabicActionTaken(report: HseReport): string {
  const fromNotes = extractStructuredNoteField(report.notes || '', [
    'الإجراء الفوري المتخذ',
    'الإجراء المتخذ',
  ]);
  if (fromNotes) return fromNotes;

  switch (report.actionStatus) {
    case 'open':
      return 'تم الإبلاغ والمتابعة لحين الإصلاح';
    case 'in_progress':
      return 'قيد المتابعة والمعالجة';
    case 'repair':
      return 'جاري الإصلاح والمتابعة';
    case 'follow_up':
      return 'تحت المتابعة';
    case 'resolved':
      return 'تمت المعالجة وتأمين الموقع';
    default:
      return 'قيد المتابعة';
  }
}

function resolveArabicLocation(report: HseReport): string {
  const fromNotes = extractStructuredNoteField(report.notes || '', ['الموقع']);
  if (fromNotes) {
    // Normalize `الطابق 30 · المنطقة: مخزن التشغيل اليومي` -> `الطابق 30 / مخزن التشغيل اليومي`
    const parts = fromNotes
      .split('·')
      .map((p) => p.replace(/^المنطقة\s*[:：]\s*/, '').trim())
      .filter(Boolean);
    const deduped: string[] = [];
    for (const part of parts) {
      if (!deduped.some((existing) => existing.includes(part) || part.includes(existing))) {
        deduped.push(part);
      } else if (deduped.length > 0 && part.length > deduped[deduped.length - 1].length) {
        deduped[deduped.length - 1] = part;
      }
    }
    if (deduped.length > 0) {
      return deduped.join(' / ');
    }
  }

  const floorLabel = report.floor?.trim()
    ? report.floor.trim().startsWith('الدور') || report.floor.trim().startsWith('الطابق')
      ? report.floor.trim()
      : `الدور ${report.floor.trim()}`
    : '';
  const areaLabel = (report.area || '')
    .replace(/\s*\([A-Za-z0-9\s/&_-]+\)/g, '')
    .trim();

  return [floorLabel, areaLabel].filter(Boolean).join(' / ') || 'موقع غير محدد';
}

function resolveArabicObservationSummary(report: HseReport): string {
  const notes = report.notes || '';
  const typeLabel = extractStructuredNoteField(notes, ['نوع التقرير', 'نوع السجل']);
  const obsLabel = extractStructuredNoteField(notes, ['الملاحظة / الواقعة']);
  const fireComp = extractStructuredNoteField(notes, ['القطعة / النظام']);
  const fireFault = extractStructuredNoteField(notes, ['طبيعة العطل']);

  if (typeLabel && fireComp && fireFault) {
    return `${typeLabel}: ${fireComp} (${fireFault})`;
  }
  if (typeLabel && obsLabel) {
    return `${typeLabel}: ${obsLabel}`;
  }
  if (obsLabel) return obsLabel;

  const rawTitle = (report.title || '').trim();
  if (rawTitle) {
    const dashIndex = rawTitle.lastIndexOf(' — ');
    return dashIndex > 0 ? rawTitle.slice(0, dashIndex).trim() : rawTitle;
  }
  return typeLabel || 'متابعة ميدانية';
}

function isReportInShiftWindow(
  report: HseReport,
  bounds: ShiftWindowBounds
): boolean {
  if (report.createdAt && isIsoTimestampInShiftWindow(report.createdAt, bounds)) {
    return true;
  }
  const dateTimeLine = extractStructuredNoteField(report.notes || '', [
    'التاريخ والوقت',
  ]);
  const dtMatch = /(\d{4}-\d{2}-\d{2})\s*[·\-]\s*(\d{1,2}:\d{2})/.exec(dateTimeLine);
  if (dtMatch) {
    const hm = parseHourMinute(dtMatch[2]);
    if (hm) {
      const utcMs = makkahDateTimeToUtcMs(dtMatch[1], hm.hour, hm.minute);
      if (utcMs !== null) {
        return utcMs >= bounds.startUtcMs && utcMs < bounds.endUtcMs;
      }
    }
  }
  return false;
}

function isMaintenanceOrOpenFollowUpReport(report: HseReport): boolean {
  const titleStr = (report.title || '').trim();
  const notesStr = (report.notes || '').trim();
  const statusStr = String(report.status || '').trim().toLowerCase();
  const actionStatusStr = String(report.actionStatus || '').trim().toLowerCase();

  const isClosed = statusStr === 'closed';
  if (isClosed) return false;

  const isMaintenanceFollowUp =
    report.workflowTrack === 'fire_maintenance' ||
    titleStr.includes('متابعة أعمال صيانة') ||
    notesStr.includes('نوع التقرير: متابعة أعمال صيانة');

  if (isMaintenanceFollowUp) return true;

  const hasFollowUpActionPhrase =
    notesStr.includes('تم الإبلاغ والمتابعة لحين الإصلاح') ||
    notesStr.includes('تم الإبلاغ والمتابعة') ||
    notesStr.includes('لحين الإصلاح');

  if (hasFollowUpActionPhrase) return true;

  const isPureRoutineInspection =
    report.category === 'inspection' ||
    report.workflowTrack === 'inspection_status';

  if (isPureRoutineInspection) {
    return (
      actionStatusStr === 'open' ||
      actionStatusStr === 'in_progress' ||
      actionStatusStr === 'repair' ||
      actionStatusStr === 'follow_up'
    );
  }

  // Open / under-follow-up observations and field reports (exclude immediately resolved items)
  return actionStatusStr !== 'resolved';
}

export function buildShiftFollowUpNotesFromReports(
  reports: HseReport[],
  dateIso: string,
  shiftType: ShiftType,
  isFutureShift: boolean,
  teamFilter?: {
    presentStaffTokens?: Set<string>;
    otherShiftOnlyTokens?: Set<string>;
  }
): { count: number; lines: string[]; text: string } {
  if (isFutureShift) {
    return { count: 0, lines: [], text: '' };
  }
  const bounds = getMakkahShiftWindowBounds(dateIso, shiftType);
  if (!bounds) {
    return { count: 0, lines: [], text: '' };
  }
  const extendedBounds: ShiftWindowBounds = {
    ...bounds,
    startUtcMs: bounds.startUtcMs - 90 * 60 * 1000,
    endUtcMs: bounds.endUtcMs + 90 * 60 * 1000,
  };
  const presentTokens = teamFilter?.presentStaffTokens;
  const otherShiftTokens = teamFilter?.otherShiftOnlyTokens;

  const matching = (reports || [])
    .filter((r) => {
      if (!isMaintenanceOrOpenFollowUpReport(r)) return false;
      const inExactWindow = isReportInShiftWindow(r, bounds);
      const creatorTokens = [r.createdById, r.createdByLoginId]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean);
      if (
        presentTokens &&
        presentTokens.size > 0 &&
        creatorTokens.some((tok) => presentTokens.has(tok))
      ) {
        return inExactWindow || isReportInShiftWindow(r, extendedBounds);
      }
      if (
        otherShiftTokens &&
        otherShiftTokens.size > 0 &&
        creatorTokens.some((tok) => otherShiftTokens.has(tok))
      ) {
        return false;
      }
      return inExactWindow;
    })
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));

  if (matching.length === 0) {
    return { count: 0, lines: [], text: '' };
  }

  const lines = matching.map((r) => {
    const obsSummary = resolveArabicObservationSummary(r);
    const location = resolveArabicLocation(r).replace(/^الموقع\s*[:：]\s*/, '').trim();
    const party = resolveArabicResponsibleParty(r);
    const action = resolveArabicActionTaken(r);
    return `• ${obsSummary} — الموقع: ${location} — الجهة: ${party} (${action})`;
  });

  return {
    count: lines.length,
    lines,
    text: `${AUTO_FOLLOWUP_NOTES_HEADER}\n${lines.join('\n')}`,
  };
}

/**
 * Normalizes any ISO timestamp or YYYY-MM-DD date string to Makkah (`Asia/Riyadh`) YYYY-MM-DD.
 */
function extractMakkahDateKey(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getMakkahDateParts(parsed).isoDate;
  }
  return trimmed.slice(0, 10);
}

/**
 * Maps Pullman Zamzam Makkah HSE app state (Shift Attendance, Medical Cases,
 * Field Inspections) into `calculateShiftHandoverStats` while excluding Support `0000`
 * and Safety Manager `3569`, and isolating records strictly by `Asia/Riyadh` shift window.
 */
export function computeShiftHandoverStatsFromAppState(params: {
  date: string;
  shiftType: ShiftType;
  shiftAttendances: AppShiftAttendanceRecord[];
  medicalCases: MedicalCase[];
  reports: HseReport[];
  users?: UserAccount[];
  now?: Date;
}): ShiftHandoverStats {
  const {
    date,
    shiftType,
    shiftAttendances,
    medicalCases,
    reports,
    users = [],
    now,
  } = params;

  const excludedUserIds = new Set<string>([
    '0000',
    'core-sup-0000',
    'support',
    '9999',
    'core-qa-9999',
    'qa.tester',
    '3569',
    'core-mgr-3569',
  ]);
  for (const u of users) {
    const login = u.loginId?.trim();
    const uname = u.username?.trim().toLowerCase();
    if (
      login === '0000' ||
      login === '9999' ||
      login === '3569' ||
      uname === 'support' ||
      uname === 'qa.tester' ||
      u.role === 'manager'
    ) {
      excludedUserIds.add(u.id);
    }
  }

  // Canonicalize employee IDs across userId / loginId / username so team reports and cases
  // always resolve to their shift roster regardless of which ID format was saved or who created the sheet.
  const canonicalUserIdByToken = new Map<string, string>();
  const allTokensByCanonicalId = new Map<string, string[]>();
  for (const u of users) {
    const canonical = String(u.id || u.loginId || '').trim();
    if (!canonical) continue;
    const tokens = Array.from(
      new Set(
        [u.id, u.loginId, u.username]
          .map((v) => String(v || '').trim().toLowerCase())
          .filter(Boolean)
      )
    );
    allTokensByCanonicalId.set(canonical.toLowerCase(), tokens);
    for (const tok of tokens) {
      canonicalUserIdByToken.set(tok, canonical);
    }
  }
  const resolveCanonicalEmpId = (rawId?: string, altId?: string): string => {
    const t1 = String(rawId || '').trim().toLowerCase();
    if (t1 && canonicalUserIdByToken.has(t1)) {
      return canonicalUserIdByToken.get(t1)!;
    }
    const t2 = String(altId || '').trim().toLowerCase();
    if (t2 && canonicalUserIdByToken.has(t2)) {
      return canonicalUserIdByToken.get(t2)!;
    }
    return String(rawId || altId || '').trim();
  };

  const normalizedDateKey = extractMakkahDateKey(date);
  const attendanceRecords: ShiftAttendanceRecord[] = [...shiftAttendances]
    .sort((a, b) => {
      const tsA = Date.parse(a.updatedAt || a.submittedAt || '') || 0;
      const tsB = Date.parse(b.updatedAt || b.submittedAt || '') || 0;
      return tsA - tsB;
    })
    .map((rec) => ({
      id: rec.id,
      date: extractMakkahDateKey(rec.date),
      shiftType: rec.shift,
      entries: (rec.entries || [])
        .filter(
          (ent) =>
            !excludedUserIds.has(ent.userId) &&
            !(ent.loginId && excludedUserIds.has(ent.loginId))
        )
        .map((ent) => ({
          employeeId: resolveCanonicalEmpId(ent.userId, ent.loginId),
          employeeName: ent.userName,
          status: resolveCanonicalAttendanceStatus(ent),
          verificationMethod: ent.verificationMethod,
          startTime: ent.shiftFrom,
          endTime: ent.shiftTo,
        })),
    }));

  const mappedMedicalCases: MedicalCaseRecord[] = medicalCases.map((mc) => {
    const floorOrRoom =
      [mc.floor ? `الطابق ${mc.floor}` : '', mc.roomOrLocation?.trim() || '']
        .filter(Boolean)
        .join(' - ') || 'غير محدد';

    const caseType = getMedicalCaseTypeLabel(
      mc.medicalCaseType,
      mc.medicalCaseTypeOther,
      'ar',
      mc.medicalCaseLabel
    );

    const baseAction = getMedicalActionLabel(mc.actionTaken, 'ar');
    const hospitalLabel =
      mc.actionTaken === 'transfer'
        ? getHospitalLabel(mc.transferDestination, mc.otherHospitalName, 'ar')
        : '';
    const actionTaken = hospitalLabel
      ? `${baseAction} (${hospitalLabel})`
      : baseAction;

    return {
      id: mc.id,
      date: extractMakkahDateKey(mc.date),
      time: mc.time || '',
      createdAt: mc.createdAt,
      floorOrRoom,
      caseType,
      actionTaken,
      handledById: resolveCanonicalEmpId(mc.createdById),
      handledByName: mc.createdByName,
    };
  });

  const mappedInspections: InspectionRecord[] = reports
    .filter((r) => r.category === 'inspection')
    .map((r) => {
      const counts = extractInspectionChecklistCounts(r);
      const createdParts = r.createdAt
        ? getMakkahDateParts(new Date(r.createdAt))
        : null;

      return {
        id: r.id,
        date: createdParts ? createdParts.isoDate : extractMakkahDateKey(r.createdAt),
        time: createdParts ? createdParts.hhmm : undefined,
        createdAt: r.createdAt,
        floor: r.floor,
        zone: r.locationZone,
        title: r.title,
        status: r.status,
        compliantItemsCount: counts.compliant,
        totalInspectedItemsCount: counts.total,
        complianceRate:
          counts.total > 0
            ? Math.round((counts.compliant / counts.total) * 100)
            : 0,
        createdById: resolveCanonicalEmpId(r.createdById, r.createdByLoginId),
        createdByName: r.createdByName,
      };
    });

  const assignedShiftByEmployeeId: Record<string, ShiftType> = {};
  for (const u of users) {
    if (u.assignedShift) {
      assignedShiftByEmployeeId[u.id] = u.assignedShift;
      if (u.loginId) {
        assignedShiftByEmployeeId[u.loginId] = u.assignedShift;
      }
    }
  }

  const baseStats = calculateShiftHandoverStats({
    date: normalizedDateKey,
    shiftType,
    attendanceRecords,
    medicalCases: mappedMedicalCases,
    inspections: mappedInspections,
    assignedShiftByEmployeeId,
    now,
  });

  // Build normalized roster token sets so follow-up notes in overlapping shift hours
  // stay cleanly linked to the active shift's roster team.
  const presentStaffTokens = new Set<string>();
  for (const empId of baseStats.presentStaffIds) {
    const low = String(empId || '').trim().toLowerCase();
    if (!low) continue;
    presentStaffTokens.add(low);
    const expanded = allTokensByCanonicalId.get(low);
    if (expanded) {
      for (const tok of expanded) presentStaffTokens.add(tok);
    }
  }
  const otherShiftOnlyTokens = new Set<string>();
  for (const rec of attendanceRecords) {
    if (rec.date !== normalizedDateKey || rec.shiftType === shiftType) continue;
    for (const ent of rec.entries || []) {
      if (
        !isOnDutyAttendanceEntry({
          status: ent.status,
          verificationMethod: ent.verificationMethod,
        })
      ) {
        continue;
      }
      const low = String(ent.employeeId || '').trim().toLowerCase();
      if (!low || presentStaffTokens.has(low)) continue;
      otherShiftOnlyTokens.add(low);
      const expanded = allTokensByCanonicalId.get(low);
      if (expanded) {
        for (const tok of expanded) {
          if (!presentStaffTokens.has(tok)) otherShiftOnlyTokens.add(tok);
        }
      }
    }
  }
  for (const u of users) {
    if (!u.assignedShift || u.assignedShift === shiftType) continue;
    const lowId = String(u.id || '').trim().toLowerCase();
    const lowLogin = String(u.loginId || '').trim().toLowerCase();
    if (presentStaffTokens.has(lowId) || (lowLogin && presentStaffTokens.has(lowLogin))) {
      continue;
    }
    if (lowId) otherShiftOnlyTokens.add(lowId);
    if (lowLogin) otherShiftOnlyTokens.add(lowLogin);
  }

  const followUps = buildShiftFollowUpNotesFromReports(
    reports,
    normalizedDateKey,
    shiftType,
    baseStats.isFutureShift,
    {
      presentStaffTokens,
      otherShiftOnlyTokens,
    }
  );

  return {
    ...baseStats,
    followUpNotesCount: followUps.count,
    followUpNotesLines: followUps.lines,
    followUpNotesText: followUps.text,
  };
}

/**
 * Prepends or updates the automatic shift summary prefix line in the editable
 * `handledEvents` textarea while preserving any extra notes entered by the user.
 */
export function mergeHandledEventsWithAutoSummary(
  currentValue: string,
  newAutoSummary: string,
  previousAutoSummary?: string
): string {
  const trimmedCurrent = currentValue.trim();
  if (!trimmedCurrent) {
    return newAutoSummary;
  }

  let customRemainder = trimmedCurrent;
  if (previousAutoSummary && trimmedCurrent.startsWith(previousAutoSummary)) {
    customRemainder = trimmedCurrent.slice(previousAutoSummary.length).trim();
  } else if (trimmedCurrent.startsWith('إحصائية الشفت التلقائية')) {
    const firstNewline = trimmedCurrent.indexOf('\n');
    customRemainder =
      firstNewline === -1 ? '' : trimmedCurrent.slice(firstNewline + 1).trim();
  }

  return customRemainder
    ? `${newAutoSummary}\n${customRemainder}`
    : newAutoSummary;
}

/**
 * Merges auto-populated maintenance follow-ups & open observations into the editable
 * `generalNotes` ("ملاحظات عامة للوردية القادمة") textarea while strictly preserving
 * any manual additions or edits typed by the officer.
 */
export function mergeGeneralNotesWithAutoFollowUps(
  currentValue: string,
  newAutoBlock: string,
  previousAutoBlock?: string,
  forceRefresh = false
): string {
  const trimmedCurrent = (currentValue || '').trim();
  const trimmedNew = (newAutoBlock || '').trim();
  const trimmedPrev = (previousAutoBlock || '').trim();

  if (!trimmedCurrent) {
    return trimmedNew;
  }

  // Case 1: The previous auto-populated block is intact inside `currentValue` —
  // swap ONLY that block cleanly and preserve all manual text before/after it.
  if (trimmedPrev && trimmedCurrent.includes(trimmedPrev)) {
    const idx = trimmedCurrent.indexOf(trimmedPrev);
    const before = trimmedCurrent.slice(0, idx).trim();
    const after = trimmedCurrent.slice(idx + trimmedPrev.length).trim();
    const manualParts = [before, after].filter(Boolean).join('\n');
    if (!trimmedNew) return manualParts;
    return manualParts ? `${trimmedNew}\n\n${manualParts}` : trimmedNew;
  }

  // Case 2: User already has an auto header section and edited inside it
  if (trimmedCurrent.includes(AUTO_FOLLOWUP_NOTES_HEADER)) {
    if (!forceRefresh) {
      // Passive live update: preserve the officer's manual edits and only append brand-new bullets
      if (!trimmedNew) return trimmedCurrent;
      const newBullets = trimmedNew
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.startsWith('• '));
      const missingBullets = newBullets.filter(
        (bullet) => !trimmedCurrent.includes(bullet)
      );
      if (missingBullets.length === 0) return trimmedCurrent;
      return `${trimmedCurrent}\n${missingBullets.join('\n')}`;
    }

    // Explicit Refresh Auto-Fill click: refresh auto block while preserving all manual lines
    const prevAutoLines = new Set(
      trimmedPrev
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
    );
    const newAutoLines = new Set(
      trimmedNew
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
    );
    const manualLines = trimmedCurrent
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(
        (l) =>
          l.length > 0 &&
          l !== AUTO_FOLLOWUP_NOTES_HEADER &&
          !prevAutoLines.has(l) &&
          !newAutoLines.has(l)
      );
    const manualText = manualLines.join('\n');
    if (!trimmedNew) return manualText;
    return manualText ? `${trimmedNew}\n\n${manualText}` : trimmedNew;
  }

  // Case 3: Purely manual notes typed by the officer — prepend auto bullets without touching manual text
  if (!trimmedNew) {
    return trimmedCurrent;
  }
  return `${trimmedNew}\n\n${trimmedCurrent}`;
}
