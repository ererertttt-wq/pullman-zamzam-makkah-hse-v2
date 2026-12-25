import { getLocalizedUserName } from '../i18n';
import { isTaskAssignedToUser } from '../storage';
import type {
  FloorRoomMapDoc,
  HseReport,
  HseTask,
  Language,
  MedicalCase,
  ShiftAttendanceRecord,
  ShiftType,
  SupervisorDailyReport,
  UserAccount,
  UserRole,
  WorkflowStatus,
} from '../types';
import {
  getDeduplicatedShiftEntries,
  isOffOrLeaveEntry,
  isOnDutyAttendanceEntry,
} from './attendanceHelpers';
import {
  detectActiveShift,
  getMakkahDateParts,
} from './makkahTime';
import {
  extractEvacuationMapCheckTasks,
  type EvacuationMapCheckTaskEntry,
} from './shiftHandoverAutoStats';

export type KpiScopeFilter = 'all' | '7d' | '30d' | 'high_risk';

export interface HotelZoneKpi {
  id: string;
  labelAr: string;
  labelEn: string;
  nameAr: string;
  nameEn: string;
  rangeLtr: string;
  floors: string[];
  totalFloors: number;
  coveredFloors: number;
  coveragePct: number;
  totalItems: number;
  closedItems: number;
  openHighRisk: number;
  compliancePct: number;
}

export interface ShiftKpiSummary {
  shift: ShiftType;
  labelAr: string;
  labelEn: string;
  hoursLtr: string;
  reportsCount: number;
  closedReportsCount: number;
  tasksCount: number;
  completedTasksCount: number;
  mapChecksCount: number;
  dailyReportsCount: number;
  totalItems: number;
  compliancePct: number;
}

export interface EmployeeKpiRow {
  user: UserAccount;
  localizedName: string;
  role: UserRole;
  department: string;
  loginId: string;
  reportsCount: number;
  approvedReportsCount: number;
  tasksAssignedCount: number;
  tasksCompletedCount: number;
  tasksPendingReviewCount: number;
  reviewsCompletedCount: number;
  totalHandled: number;
  completionPct: number;
  complianceScore: number;
  statusTier: 'excellent' | 'good' | 'attention' | 'idle';
}

export interface KpiSummary {
  generatedAt: string;
  monthKey: string;
  scope: KpiScopeFilter;
  scopeLabelAr: string;
  scopeLabelEn: string;
  totalReports: number;
  totalTasks: number;
  totalOperations: number;
  approvedReports: number;
  managerApprovedReports: number;
  pendingSupervisorReports: number;
  openReports: number;
  completedTasks: number;
  completedMapChecks: number;
  pendingSupervisorTasks: number;
  openTasks: number;
  highRiskTotal: number;
  highRiskClosed: number;
  highRiskOpen: number;
  highRiskResolutionRate: number;
  overallCompletionRate: number;
  taskCompletionRate: number;
  reportClosureRate: number;
  managerSealRate: number;
  shiftAttendanceComplianceRate: number;
  shiftAttendancePresentCount: number;
  shiftAttendanceScheduledCount: number;
  totalFloorsCount: number;
  coveredFloorsCount: number;
  floorCoverageRate: number;
  hotelComplianceRate: number;
  medicalTotal: number;
  medicalTransfers: number;
  medicalFirstAid: number;
  medicalServiceCount: number;
  medicalSignedCount: number;
  medicalRedCrescentCount: number;
  medicalSignOffRate: number;
  severityCounts: {
    high: number;
    medium: number;
    low: number;
  };
  categoryCounts: {
    inspection: number;
    report: number;
    incident: number;
  };
  zones: HotelZoneKpi[];
  shifts: ShiftKpiSummary[];
  employees: EmployeeKpiRow[];
  monthlyResetMeta: MonthlyKpiResetMeta;
}

export interface MonthlyKpiResetMeta {
  activeMonthKey: string;
  selectedMonthKey: string;
  isCurrentCycle: boolean;
  daysRemainingInMonth: number;
  nextResetDateStr: string;
  activeMonthLabelAr: string;
  activeMonthLabelEn: string;
}

const ZONE_DEFINITIONS: Array<{
  id: string;
  nameAr: string;
  nameEn: string;
  rangeLtr: string;
  labelAr: string;
  labelEn: string;
  match: (floor: string) => boolean;
}> = [
  {
    id: 'services',
    nameAr: 'أدوار الخدمات',
    nameEn: 'Service Floors',
    rangeLtr: 'P11 - P13 & M1 - M2',
    labelAr: 'أدوار الخدمات (P11 - P13 & M1 - M2)',
    labelEn: 'Service Floors (P11 - P13 & M1 - M2)',
    match: (f) => f.startsWith('P') || f.startsWith('M'),
  },
  {
    id: 'lower',
    nameAr: 'طوابق النزلاء السفلى',
    nameEn: 'Lower Guest Floors',
    rangeLtr: '01 - 11',
    labelAr: 'طوابق النزلاء السفلى (01 - 11)',
    labelEn: 'Lower Guest Floors (01 - 11)',
    match: (f) => {
      const n = Number.parseInt(f, 10);
      return Number.isFinite(n) && n >= 1 && n <= 11;
    },
  },
  {
    id: 'mid',
    nameAr: 'طوابق البرج الوسطى',
    nameEn: 'Mid Tower Floors',
    rangeLtr: '12 - 22',
    labelAr: 'طوابق البرج الوسطى (12 - 22)',
    labelEn: 'Mid Tower Floors (12 - 22)',
    match: (f) => {
      const n = Number.parseInt(f, 10);
      return Number.isFinite(n) && n >= 12 && n <= 22;
    },
  },
  {
    id: 'upper',
    nameAr: 'طوابق البرج العليا',
    nameEn: 'Upper Tower Floors',
    rangeLtr: '23 - 33',
    labelAr: 'طوابق البرج العليا (23 - 33)',
    labelEn: 'Upper Tower Floors (23 - 33)',
    match: (f) => {
      const n = Number.parseInt(f, 10);
      return Number.isFinite(n) && n >= 23 && n <= 33;
    },
  },
];

const SHIFT_DEFINITIONS: Array<{
  shift: ShiftType;
  labelAr: string;
  labelEn: string;
  hoursLtr: string;
}> = [
  {
    shift: 'morning',
    labelAr: 'شفت صباحي',
    labelEn: 'Morning Shift',
    hoursLtr: '08:00 - 17:00',
  },
  {
    shift: 'evening',
    labelAr: 'شفت مسائي',
    labelEn: 'Evening Shift',
    hoursLtr: '15:00 - 00:00',
  },
  {
    shift: 'night',
    labelAr: 'شفت ليلي',
    labelEn: 'Night Shift',
    hoursLtr: '23:00 - 08:00',
  },
];

export function computeShiftAttendanceCompliance(
  records: ShiftAttendanceRecord[] = []
): {
  presentCount: number;
  scheduledCount: number;
  complianceRate: number;
} {
  let presentCount = 0;
  let scheduledCount = 0;

  // Deduplicate by shared shift identifier (`date__shift`) so multiple saves or legacy docs
  // for the same shift never double-count and compliance is anchored to the shift team, not creator.
  const shiftPairs = new Map<string, { date: string; shift: ShiftType }>();
  for (const rec of records) {
    const cleanDate = String(rec?.date || '').trim().slice(0, 10);
    if (!cleanDate || !rec?.shift) continue;
    const key = `${cleanDate}__${rec.shift}`;
    if (!shiftPairs.has(key)) {
      shiftPairs.set(key, { date: cleanDate, shift: rec.shift });
    }
  }

  for (const { date, shift } of shiftPairs.values()) {
    const entries = getDeduplicatedShiftEntries(records, date, shift);
    for (const entry of entries) {
      const uid = String(entry.userId || '').trim().toLowerCase();
      const loginId = String(entry.loginId || '').trim().toLowerCase();
      // Exclude Technical Support (0000), QA Test (9999), & Safety Manager (3569 / manager) from field shift discipline
      if (
        uid === '0000' ||
        uid === 'core-sup-0000' ||
        loginId === '0000' ||
        uid === '9999' ||
        uid === 'core-qa-9999' ||
        loginId === '9999' ||
        uid === '3569' ||
        uid === 'core-mgr-3569' ||
        loginId === '3569' ||
        entry.userRole === 'manager'
      ) {
        continue;
      }

      // Exclude scheduled rest ('day_off' / راحة) and leave ('official_leave', 'sick_leave' / إجازة)
      if (isOffOrLeaveEntry(entry)) {
        continue;
      }

      if (isOnDutyAttendanceEntry(entry)) {
        presentCount += 1;
        scheduledCount += 1;
      } else {
        // 'absent' or 'unmarked' counts as a scheduled slot that did not check in
        scheduledCount += 1;
      }
    }
  }

  return {
    presentCount,
    scheduledCount,
    complianceRate:
      scheduledCount > 0 ? Math.round((presentCount / scheduledCount) * 100) : 0,
  };
}

function isClosedWorkflowStatus(status: WorkflowStatus): boolean {
  return status === 'approved_by_supervisor' || status === 'approved';
}

function isCompletedTaskForKpi(tk: HseTask): boolean {
  if (isClosedWorkflowStatus(tk.status)) return true;
  // Completed floor evacuation map check tasks count directly as completed task entries once submitted
  if (
    tk.roomMapCheckTask &&
    (tk.status === 'pending_supervisor' || tk.status === 'completed_by_staff')
  ) {
    return true;
  }
  return false;
}

function inferShiftFromTimestamp(iso?: string): ShiftType {
  if (!iso) return 'morning';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'morning';
  return detectActiveShift(parsed);
}

function getTaskFloors(task: HseTask, validFloors: Set<string>): string[] {
  if (Array.isArray(task.floors) && task.floors.length > 0) {
    return task.floors.filter((fl) => validFloors.has(fl));
  }
  const split = (task.floor || '')
    .split(/[،,]/)
    .map((s) => s.trim())
    .filter((fl) => validFloors.has(fl));
  return split;
}

function getScopeCutoffMs(scope: KpiScopeFilter): number | null {
  const now = Date.now();
  if (scope === '7d') return now - 7 * 24 * 60 * 60 * 1000;
  if (scope === '30d') return now - 30 * 24 * 60 * 60 * 1000;
  return null;
}

const GREGORIAN_MONTHS_AR = [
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

const GREGORIAN_MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function getCurrentMonthKey(now: Date = new Date()): string {
  const parts = getMakkahDateParts(now);
  return `${parts.year}-${parts.month}`;
}

export function extractMonthKey(dateOrIso?: string): string {
  if (!dateOrIso) return '';
  const trimmed = dateOrIso.trim();
  if (/^\d{4}-\d{2}(-\d{2})?$/.test(trimmed)) {
    return trimmed.slice(0, 7);
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const parts = getMakkahDateParts(parsed);
    return `${parts.year}-${parts.month}`;
  }
  const match = /^(\d{4})-(\d{2})/.exec(trimmed);
  if (match) return `${match[1]}-${match[2]}`;
  return '';
}

/**
 * Returns the canonical approval timestamp ISO for an approved report.
 * Returns empty string if the report is NOT yet approved.
 */
export function getReportApprovalDateIso(report?: HseReport | null): string {
  if (
    !report ||
    report.status === 'cancelled' ||
    Boolean(report.cancelledAt) ||
    report.status === 'open' ||
    report.status === 'returned' ||
    report.status === 'pending_supervisor' ||
    report.status === 'pending_manager'
  ) {
    return '';
  }
  const isApproved =
    report.status === 'approved' ||
    Boolean(report.approvedAt) ||
    Boolean(report.managerApprovedAt);
  if (!isApproved) return '';
  return (
    report.approvedAt ||
    report.supervisorApprovedAt ||
    report.managerApprovedAt ||
    report.reviewedAt ||
    report.updatedAt ||
    report.createdAt ||
    ''
  );
}

/**
 * Returns the canonical approval timestamp ISO for an approved field task.
 * Anchors immediately to the Supervisor's approval timestamp so monthly KPIs
 * reflect supervisor-approved tasks right away and reset cleanly each month.
 * Returns empty string if the task is NOT yet approved.
 */
export function getTaskApprovalDateIso(task?: HseTask | null): string {
  if (
    !task ||
    task.status === 'cancelled' ||
    task.status === 'open' ||
    task.status === 'returned' ||
    task.status === 'completed_by_staff' ||
    task.status === 'pending_supervisor'
  ) {
    return '';
  }
  const isApproved =
    task.status === 'approved' ||
    task.status === 'approved_by_supervisor' ||
    Boolean(task.approvedAt) ||
    Boolean(task.reviewedAt) ||
    Boolean(task.managerApprovedAt);
  if (!isApproved) return '';
  return (
    task.approvedAt ||
    task.reviewedAt ||
    task.supervisorStamp?.isoTimestamp ||
    task.managerApprovedAt ||
    task.updatedAt ||
    task.createdAt ||
    ''
  );
}

/**
 * Computes metadata for the automatic monthly KPI cycle (resets at 00:00 on the 1st of every Gregorian month in Makkah time).
 */
export function getMonthlyKpiResetMeta(
  selectedMonth?: string,
  now: Date = new Date()
): MonthlyKpiResetMeta {
  const parts = getMakkahDateParts(now);
  const yearNum = Number.parseInt(parts.year, 10);
  const monthNum = Number.parseInt(parts.month, 10); // 1..12
  const dayNum = Number.parseInt(parts.day, 10);
  const activeMonthKey = `${parts.year}-${parts.month}`;
  const daysInMonth = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
  const daysRemainingInMonth = Math.max(0, daysInMonth - dayNum);
  const nextYear = monthNum === 12 ? yearNum + 1 : yearNum;
  const nextMonth = monthNum === 12 ? 1 : monthNum + 1;
  const nextResetDateStr = `${nextYear}-${String(nextMonth).padStart(2, '0')}-01`;

  return {
    activeMonthKey,
    selectedMonthKey: selectedMonth || activeMonthKey,
    isCurrentCycle: !selectedMonth || selectedMonth === activeMonthKey,
    daysRemainingInMonth,
    nextResetDateStr,
    activeMonthLabelAr: formatMonthLabel(activeMonthKey, 'ar'),
    activeMonthLabelEn: formatMonthLabel(activeMonthKey, 'en'),
  };
}

export function formatMonthLabel(monthKey: string, lang: Language): string {
  if (!monthKey || monthKey === 'all') {
    return lang === 'ar'
      ? 'الأرشيف الكامل (جميع الأشهر)'
      : 'Full Archive (All Months)';
  }
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return monthKey;
  const year = Number.parseInt(match[1], 10);
  const monthIdx = Number.parseInt(match[2], 10) - 1;
  if (monthIdx < 0 || monthIdx > 11) return monthKey;
  return lang === 'ar'
    ? `${GREGORIAN_MONTHS_AR[monthIdx]} ${year}`
    : `${GREGORIAN_MONTHS_EN[monthIdx]} ${year}`;
}

export function collectAvailableMonths(
  reports: HseReport[],
  tasks: HseTask[],
  medicalCases: MedicalCase[] = [],
  supervisorDailyReports: SupervisorDailyReport[] = [],
  roomMapChecks?: Record<string, FloorRoomMapDoc> | null
): Array<{ monthKey: string; count: number }> {
  const counts = new Map<string, number>();

  // Always seed current Makkah month + previous 11 Gregorian months so monthly archive is always browsable
  const parts = getMakkahDateParts(new Date());
  const baseYear = Number.parseInt(parts.year, 10);
  const baseMonthIdx = Number.parseInt(parts.month, 10) - 1;
  for (let offset = 0; offset < 12; offset += 1) {
    const d = new Date(Date.UTC(baseYear, baseMonthIdx - offset, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (!counts.has(key)) counts.set(key, 0);
  }

  for (const r of reports) {
    if (r.status === 'cancelled' || Boolean(r.cancelledAt)) continue;
    const approvalKey = extractMonthKey(getReportApprovalDateIso(r));
    const createdKey = extractMonthKey(r.createdAt);
    const key = approvalKey || createdKey;
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const tk of tasks) {
    if (tk.status === 'cancelled') continue;
    const approvalKey = extractMonthKey(getTaskApprovalDateIso(tk));
    const createdKey = extractMonthKey(tk.createdAt);
    const key = approvalKey || createdKey;
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const mc of medicalCases) {
    const key = extractMonthKey(mc.date || mc.createdAt);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const dr of supervisorDailyReports) {
    const key = extractMonthKey(dr.date || dr.submittedAt);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const mapCheck of extractEvacuationMapCheckTasks(roomMapChecks, tasks)) {
    const key = extractMonthKey(mapCheck.operationalDate || mapCheck.checkedAt);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([monthKey, count]) => ({ monthKey, count }));
}

export function getScopeLabels(
  scope: KpiScopeFilter,
  selectedMonth?: string
): {
  ar: string;
  en: string;
} {
  if (selectedMonth && selectedMonth !== 'all') {
    const monthAr = formatMonthLabel(selectedMonth, 'ar');
    const monthEn = formatMonthLabel(selectedMonth, 'en');
    if (scope === 'high_risk') {
      return {
        ar: `شهر ${monthAr} · خطورة عالية`,
        en: `${monthEn} · High-Risk Focus`,
      };
    }
    return {
      ar: `أرشيف شهر ${monthAr}`,
      en: `${monthEn} Archive`,
    };
  }
  if (scope === '7d') {
    return { ar: 'آخر 7 أيام', en: 'Last 7 Days' };
  }
  if (scope === '30d') {
    return { ar: 'آخر 30 يوماً', en: 'Last 30 Days' };
  }
  if (scope === 'high_risk') {
    return { ar: 'الحالات عالية الخطورة فقط', en: 'High-Severity Focus' };
  }
  return { ar: 'كامل السجل التشغيلي', en: 'Full Operational Record' };
}

export function computeKpiSummary(params: {
  reports: HseReport[];
  tasks: HseTask[];
  medicalCases?: MedicalCase[];
  supervisorDailyReports?: SupervisorDailyReport[];
  shiftAttendances?: ShiftAttendanceRecord[];
  roomMapChecks?: Record<string, FloorRoomMapDoc> | null;
  floors: string[];
  users: UserAccount[];
  lang: Language;
  scope?: KpiScopeFilter;
  selectedMonth?: string;
}): KpiSummary {
  const {
    reports,
    tasks,
    medicalCases = [],
    supervisorDailyReports = [],
    shiftAttendances = [],
    roomMapChecks,
    floors,
    users,
    lang,
    scope = 'all',
    selectedMonth = 'all',
  } = params;

  const isMonthFiltered = Boolean(selectedMonth && selectedMonth !== 'all');
  const cutoffMs = isMonthFiltered ? null : getScopeCutoffMs(scope);
  const monthlyResetMeta = getMonthlyKpiResetMeta(selectedMonth);

  // Reports filtered by APPROVAL DATE when approved (so monthly KPI achievement strictly tracks report approval date and resets automatically every month)
  const matchesReportPeriodByApproval = (r: HseReport): boolean => {
    if (r.status === 'cancelled' || Boolean(r.cancelledAt)) return false;
    if (scope === 'high_risk' && r.severity !== 'high' && r.severity !== 'critical') return false;
    const approvalIso = getReportApprovalDateIso(r);
    if (!approvalIso) return false;
    if (isMonthFiltered) {
      return extractMonthKey(approvalIso) === selectedMonth;
    }
    if (cutoffMs !== null) {
      const ts = Date.parse(approvalIso);
      if (Number.isFinite(ts) && ts < cutoffMs) return false;
    }
    return true;
  };

  const approvedByDateReports = reports.filter(matchesReportPeriodByApproval);
  const approvedByDateIdSet = new Set(approvedByDateReports.map((r) => r.id));

  const filteredReports = reports.filter((r) => {
    if (r.status === 'cancelled' || Boolean(r.cancelledAt)) return false;
    if (scope === 'high_risk' && r.severity !== 'high' && r.severity !== 'critical') return false;
    // If approved, anchor strictly to approval date so cross-month approvals count in the month they were approved!
    const approvalIso = getReportApprovalDateIso(r);
    const effectiveDateIso = approvalIso || r.createdAt;
    if (isMonthFiltered) {
      return extractMonthKey(effectiveDateIso) === selectedMonth;
    }
    if (cutoffMs !== null) {
      const ts = Date.parse(effectiveDateIso);
      if (Number.isFinite(ts) && ts < cutoffMs) return false;
    }
    return true;
  });

  // Tasks filtered by SUPERVISOR APPROVAL DATE when approved (so monthly KPI achievement tracks task approval date immediately and resets automatically every month)
  const matchesTaskPeriodByApproval = (tk: HseTask): boolean => {
    if (tk.status === 'cancelled') return false;
    if (scope === 'high_risk' && tk.priority !== 'high') return false;
    const approvalIso = getTaskApprovalDateIso(tk);
    if (!approvalIso) return false;
    if (isMonthFiltered) {
      return extractMonthKey(approvalIso) === selectedMonth;
    }
    if (cutoffMs !== null) {
      const ts = Date.parse(approvalIso);
      if (Number.isFinite(ts) && ts < cutoffMs) return false;
    }
    return true;
  };

  const approvedByDateTasks = tasks.filter(matchesTaskPeriodByApproval);
  const approvedByDateTaskIdSet = new Set(approvedByDateTasks.map((tk) => tk.id));

  const filteredTasks = tasks.filter((tk) => {
    if (tk.status === 'cancelled') return false;
    if (scope === 'high_risk' && tk.priority !== 'high') return false;
    const approvalIso = getTaskApprovalDateIso(tk);
    const effectiveDateIso = approvalIso || tk.createdAt;
    if (isMonthFiltered) {
      return extractMonthKey(effectiveDateIso) === selectedMonth;
    }
    if (cutoffMs !== null) {
      const ts = Date.parse(effectiveDateIso);
      if (Number.isFinite(ts) && ts < cutoffMs) return false;
    }
    return true;
  });

  // Completed standalone floor evacuation map checks treated as valid completed task entries
  // (deduplicated against existing HseTasks via entry.taskId so no task-linked check is double-counted)
  const filteredMapCheckTasks: EvacuationMapCheckTaskEntry[] =
    extractEvacuationMapCheckTasks(roomMapChecks, tasks).filter((mc) => {
      if (scope === 'high_risk' && mc.issueRoomsCount === 0) return false;
      if (isMonthFiltered) {
        return (
          extractMonthKey(mc.operationalDate || mc.checkedAt) === selectedMonth
        );
      }
      if (cutoffMs !== null) {
        const ts = Date.parse(mc.checkedAt);
        if (Number.isFinite(ts) && ts < cutoffMs) return false;
      }
      return true;
    });

  const filteredMedical = medicalCases.filter((mc) => {
    if (
      isMonthFiltered &&
      extractMonthKey(mc.date || mc.createdAt) !== selectedMonth
    ) {
      return false;
    }
    if (scope === 'high_risk' && mc.caseClassification !== 'high') return false;
    if (cutoffMs !== null) {
      const ts = Date.parse(mc.createdAt);
      if (Number.isFinite(ts) && ts < cutoffMs) return false;
    }
    return true;
  });

  const filteredDailyReports = supervisorDailyReports.filter((dr) => {
    if (dr.status === 'cancelled' || Boolean(dr.cancelledAt)) return false;
    if (
      isMonthFiltered &&
      extractMonthKey(dr.date || dr.submittedAt) !== selectedMonth
    ) {
      return false;
    }
    if (cutoffMs !== null) {
      const ts = Date.parse(dr.submittedAt || dr.date);
      if (Number.isFinite(ts) && ts < cutoffMs) return false;
    }
    return true;
  });

  const filteredShiftAttendances = shiftAttendances.filter((rec) => {
    if (
      isMonthFiltered &&
      extractMonthKey(rec.date || rec.submittedAt) !== selectedMonth
    ) {
      return false;
    }
    if (cutoffMs !== null) {
      const ts = Date.parse(rec.submittedAt || rec.date);
      if (Number.isFinite(ts) && ts < cutoffMs) return false;
    }
    return true;
  });

  const {
    presentCount: shiftAttendancePresentCount,
    scheduledCount: shiftAttendanceScheduledCount,
    complianceRate: shiftAttendanceComplianceRate,
  } = computeShiftAttendanceCompliance(filteredShiftAttendances);

  const medicalTotal = filteredMedical.length;
  const medicalTransfers = filteredMedical.filter(
    (c) => c.actionTaken === 'transfer'
  ).length;
  const medicalFirstAid = filteredMedical.filter(
    (c) => c.actionTaken === 'first_aid'
  ).length;
  const medicalServiceCount = filteredMedical.filter(
    (c) => c.actionTaken === 'medical_service'
  ).length;
  const medicalSignedCount = filteredMedical.filter((c) =>
    Boolean(c.dutyManagerSignature)
  ).length;
  const medicalRedCrescentCount = filteredMedical.filter(
    (c) => c.redCrescentNotified
  ).length;
  const medicalSignOffRate =
    medicalTotal > 0 ? Math.round((medicalSignedCount / medicalTotal) * 100) : 0;

  const completedMapChecks = filteredMapCheckTasks.length;
  const totalReports = filteredReports.length;
  const totalTasks = filteredTasks.length + completedMapChecks;
  const totalOperations = totalReports + totalTasks;

  const approvedReports = filteredReports.filter((r) =>
    isClosedWorkflowStatus(r.status)
  ).length;
  const managerApprovedReports = filteredReports.filter(
    (r) =>
      isClosedWorkflowStatus(r.status) &&
      (Boolean(r.managerApprovedAt) || Boolean(r.managerStamp))
  ).length;
  const pendingSupervisorReports = filteredReports.filter(
    (r) => r.status === 'pending_supervisor'
  ).length;
  const openReports = filteredReports.filter(
    (r) => r.status === 'open' || r.status === 'returned'
  ).length;

  const completedTasks =
    filteredTasks.filter((tk) => isCompletedTaskForKpi(tk)).length +
    completedMapChecks;
  const pendingSupervisorTasks = filteredTasks.filter(
    (tk) => tk.status === 'pending_supervisor' && !isCompletedTaskForKpi(tk)
  ).length;
  const openTasks = filteredTasks.filter(
    (tk) => tk.status === 'open' || tk.status === 'returned'
  ).length;

  const highRiskReports = filteredReports.filter(
    (r) => r.severity === 'high' || r.severity === 'critical'
  );
  const highRiskTasks = filteredTasks.filter(
    (tk) => tk.priority === 'high' || tk.priority === 'critical'
  );
  const highRiskTotal = highRiskReports.length + highRiskTasks.length;
  const highRiskClosed =
    highRiskReports.filter((r) => isClosedWorkflowStatus(r.status)).length +
    highRiskTasks.filter((tk) => isCompletedTaskForKpi(tk)).length;
  const highRiskOpen = highRiskTotal - highRiskClosed;
  const highRiskResolutionRate =
    highRiskTotal > 0
      ? Math.round((highRiskClosed / highRiskTotal) * 100)
      : totalOperations > 0
        ? 100
        : 0;

  const closedOperations = approvedReports + completedTasks;
  const overallCompletionRate =
    totalOperations > 0
      ? Math.round((closedOperations / totalOperations) * 100)
      : 0;
  const taskCompletionRate =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const reportClosureRate =
    totalReports > 0 ? Math.round((approvedReports / totalReports) * 100) : 0;
  const managerSealRate =
    approvedReports > 0
      ? Math.round((managerApprovedReports / approvedReports) * 100)
      : 0;

  const validFloorSet = new Set(floors);
  const coveredFloorSet = new Set<string>();

  for (const r of filteredReports) {
    if (validFloorSet.has(r.floor)) {
      coveredFloorSet.add(r.floor);
    }
  }
  for (const tk of filteredTasks) {
    for (const fl of getTaskFloors(tk, validFloorSet)) {
      coveredFloorSet.add(fl);
    }
  }
  for (const mc of filteredMapCheckTasks) {
    if (validFloorSet.has(mc.floor)) {
      coveredFloorSet.add(mc.floor);
    }
  }

  const totalFloorsCount = floors.length;
  const coveredFloorsCount = coveredFloorSet.size;
  const floorCoverageRate =
    totalFloorsCount > 0
      ? Math.round((coveredFloorsCount / totalFloorsCount) * 100)
      : 0;

  // Weighted composite Hotel Compliance Rate:
  // 35% Operations Closure & Completion + 25% High-Risk Resolution + 20% Manager Sign-off + 20% Floor Coverage
  const hotelComplianceRate =
    totalOperations === 0
      ? 0
      : Math.round(
          overallCompletionRate * 0.35 +
            highRiskResolutionRate * 0.25 +
            (approvedReports > 0 ? managerSealRate : overallCompletionRate) *
              0.2 +
            floorCoverageRate * 0.2
        );

  const severityCounts = {
    high:
      filteredReports.filter(
        (r) => r.severity === 'high' || r.severity === 'critical'
      ).length +
      filteredTasks.filter(
        (tk) => tk.priority === 'high' || tk.priority === 'critical'
      ).length,
    medium:
      filteredReports.filter((r) => r.severity === 'medium').length +
      filteredTasks.filter((tk) => tk.priority === 'medium').length,
    low:
      filteredReports.filter((r) => r.severity === 'low').length +
      filteredTasks.filter((tk) => tk.priority === 'low').length,
  };

  const categoryCounts = {
    inspection: filteredReports.filter((r) => r.category === 'inspection').length,
    report: filteredReports.filter((r) => r.category === 'report').length,
    incident: filteredReports.filter((r) => r.category === 'incident').length,
  };

  // Unified 4 Hotel Zones (Service Floors P11-P13 & M1-M2 merged into 1 zone of 5 floors)
  const zones: HotelZoneKpi[] = ZONE_DEFINITIONS.map((def) => {
    const zoneFloors = floors.filter(def.match);
    const zoneFloorSet = new Set(zoneFloors);
    const coveredInZone = zoneFloors.filter((fl) => coveredFloorSet.has(fl));
    const zoneReports = filteredReports.filter((r) => zoneFloorSet.has(r.floor));
    const zoneTasks = filteredTasks.filter((tk) =>
      getTaskFloors(tk, zoneFloorSet).length > 0
    );
    const zoneMapChecks = filteredMapCheckTasks.filter((mc) =>
      zoneFloorSet.has(mc.floor)
    );

    const totalItems =
      zoneReports.length + zoneTasks.length + zoneMapChecks.length;
    const closedItems =
      zoneReports.filter((r) => isClosedWorkflowStatus(r.status)).length +
      zoneTasks.filter((tk) => isCompletedTaskForKpi(tk)).length +
      zoneMapChecks.length;
    const openHigh =
      zoneReports.filter(
        (r) => r.severity === 'high' && !isClosedWorkflowStatus(r.status)
      ).length +
      zoneTasks.filter(
        (tk) => tk.priority === 'high' && !isCompletedTaskForKpi(tk)
      ).length;

    const coveragePct =
      zoneFloors.length > 0
        ? Math.round((coveredInZone.length / zoneFloors.length) * 100)
        : 0;
    const closurePct =
      totalItems > 0 ? Math.round((closedItems / totalItems) * 100) : 0;
    const compliancePct =
      totalItems > 0
        ? Math.max(
            0,
            Math.round(closurePct * 0.65 + coveragePct * 0.35 - openHigh * 6)
          )
        : coveragePct;

    return {
      id: def.id,
      labelAr: def.labelAr,
      labelEn: def.labelEn,
      nameAr: def.nameAr,
      nameEn: def.nameEn,
      rangeLtr: def.rangeLtr,
      floors: zoneFloors,
      totalFloors: zoneFloors.length,
      coveredFloors: coveredInZone.length,
      coveragePct,
      totalItems,
      closedItems,
      openHighRisk: openHigh,
      compliancePct,
    };
  });

  // Strict Shift-Window Attribution `(operationalDate, shiftType)` — NEVER tied to individual officers.
  // Any round, report, task, or evacuation map/phone check submitted during a shift window
  // automatically increments that shift's net task KPI counts and compliance.
  const resolveReportShift = (r: HseReport): ShiftType =>
    inferShiftFromTimestamp(r.createdAt);

  const resolveTaskShift = (tk: HseTask): ShiftType => {
    if (tk.shift) return tk.shift;
    return inferShiftFromTimestamp(
      tk.approvedAt || tk.reviewedAt || tk.createdAt
    );
  };

  // Three-Shift Operational Summary (Morning 08:00-17:00, Evening 15:00-00:00, Night 23:00-08:00)
  const shifts: ShiftKpiSummary[] = SHIFT_DEFINITIONS.map((def) => {
    const shiftReports = filteredReports.filter(
      (r) => resolveReportShift(r) === def.shift
    );
    const closedShiftReports = shiftReports.filter((r) =>
      isClosedWorkflowStatus(r.status)
    ).length;
    const submittedShiftReports = shiftReports.filter(
      (r) => r.status !== 'returned' && r.status !== 'cancelled'
    ).length;

    const shiftTasks = filteredTasks.filter(
      (tk) => resolveTaskShift(tk) === def.shift
    );
    const completedShiftTasks = shiftTasks.filter((tk) =>
      isCompletedTaskForKpi(tk)
    ).length;

    const shiftMapChecks = filteredMapCheckTasks.filter(
      (mc) => mc.shiftType === def.shift
    );

    let dailyReportsCount = 0;
    let dailyAxesTotal = 0;
    let dailyAxesCompliant = 0;

    for (const dr of filteredDailyReports) {
      if (dr.isConsolidatedFullDay && dr.shiftContributions) {
        const contrib = dr.shiftContributions[def.shift];
        if (contrib && contrib.completed) {
          dailyReportsCount += 1;
          const entries = Object.values(contrib.sections || {});
          if (entries.length > 0) {
            dailyAxesTotal += entries.length;
            dailyAxesCompliant += entries.filter(
              (item) => item?.status !== 'non_compliant'
            ).length;
          }
        }
      } else if (dr.shift === def.shift) {
        dailyReportsCount += 1;
        const entries = Object.values(dr.sections || {});
        if (entries.length > 0) {
          dailyAxesTotal += entries.length;
          dailyAxesCompliant += entries.filter(
            (item) => item?.status !== 'non_compliant'
          ).length;
        }
      }
    }

    // Net shift task KPI counts include every round, report, task, and evacuation map/phone check in the shift window
    const netShiftTasksTotal =
      shiftTasks.length + shiftMapChecks.length + shiftReports.length;
    const netShiftTasksCompleted =
      completedShiftTasks + shiftMapChecks.length + submittedShiftReports;
    const totalItems = netShiftTasksTotal + dailyReportsCount;

    let compliancePct = 0;
    if (netShiftTasksTotal > 0 && dailyAxesTotal > 0) {
      const opsRate = netShiftTasksCompleted / netShiftTasksTotal;
      const dailyRate = dailyAxesCompliant / dailyAxesTotal;
      compliancePct = Math.round((opsRate * 0.65 + dailyRate * 0.35) * 100);
    } else if (netShiftTasksTotal > 0) {
      compliancePct = Math.round(
        (netShiftTasksCompleted / netShiftTasksTotal) * 100
      );
    } else if (dailyAxesTotal > 0) {
      compliancePct = Math.round((dailyAxesCompliant / dailyAxesTotal) * 100);
    }

    return {
      shift: def.shift,
      labelAr: def.labelAr,
      labelEn: def.labelEn,
      hoursLtr: def.hoursLtr,
      reportsCount: shiftReports.length + dailyReportsCount,
      closedReportsCount: closedShiftReports,
      tasksCount: netShiftTasksTotal,
      completedTasksCount: netShiftTasksCompleted,
      mapChecksCount: shiftMapChecks.length,
      dailyReportsCount,
      totalItems,
      compliancePct,
    };
  });

  const pendingQueueTotal = pendingSupervisorReports + pendingSupervisorTasks;

  const employees: EmployeeKpiRow[] = users
    .filter((u) => u.role !== 'manager' && u.loginId !== '0000' && u.id !== '0000')
    .map((member) => {
      const nameAliases = new Set(
        [
          member.name,
          member.nameAr,
          member.nameEn,
          getLocalizedUserName(member, 'ar'),
          getLocalizedUserName(member, 'en'),
        ]
          .map((v) => (v || '').trim().toLowerCase())
          .filter(Boolean)
      );

      const memberReports = filteredReports.filter(
        (r) => r.createdById === member.id
      );
      const approvedMemberReports = memberReports.filter((r) =>
        approvedByDateIdSet.has(r.id)
      ).length;

      const memberTasks = filteredTasks.filter((tk) =>
        isTaskAssignedToUser(tk, member)
      );
      const memberIdTokens = new Set(
        [member.id, member.loginId, member.username]
          .map((v) => String(v || '').trim().toLowerCase())
          .filter(Boolean)
      );
      const memberMapChecksCount = filteredMapCheckTasks.filter((mc) => {
        const cid = String(mc.checkedById || '').trim().toLowerCase();
        const cname = String(mc.checkedByName || '').trim().toLowerCase();
        return (
          (cid && memberIdTokens.has(cid)) ||
          (cname && nameAliases.has(cname))
        );
      }).length;
      const memberCompletedTasks =
        memberTasks.filter(
          (tk) => approvedByDateTaskIdSet.has(tk.id) || isCompletedTaskForKpi(tk)
        ).length + memberMapChecksCount;
      const memberAssignedTasksCount =
        memberTasks.length + memberMapChecksCount;
      const memberPendingReviewTasks = memberTasks.filter(
        (tk) =>
          (tk.status === 'pending_supervisor' ||
            tk.status === 'completed_by_staff') &&
          !isCompletedTaskForKpi(tk)
      ).length;

      const reportReviews = filteredReports.filter(
        (r) =>
          (r.reviewedById === member.id ||
            (r.reviewedByName &&
              nameAliases.has(r.reviewedByName.trim().toLowerCase()))) &&
          (!isMonthFiltered ||
            extractMonthKey(r.reviewedAt || r.approvedAt || r.createdAt) ===
              selectedMonth)
      ).length;
      const taskReviews = filteredTasks.filter(
        (tk) =>
          (tk.reviewedById === member.id ||
            (tk.reviewedByLoginId && tk.reviewedByLoginId === member.loginId) ||
            (tk.supervisorStamp?.approverId &&
              (tk.supervisorStamp.approverId === member.id ||
                tk.supervisorStamp.approverId === member.loginId)) ||
            (tk.reviewedByName &&
              nameAliases.has(tk.reviewedByName.trim().toLowerCase()))) &&
          (!isMonthFiltered ||
            extractMonthKey(
              tk.reviewedAt || tk.approvedAt || tk.updatedAt || tk.createdAt
            ) === selectedMonth)
      ).length;
      const reviewsCompletedCount = reportReviews + taskReviews;

      const totalHandled =
        memberReports.length +
        memberAssignedTasksCount +
        reviewsCompletedCount;

      let completionPct = 0;
      if (member.role === 'supervisor' || member.role === 'lead_supervisor') {
        const denom = reviewsCompletedCount + pendingQueueTotal;
        completionPct =
          denom > 0
            ? Math.round((reviewsCompletedCount / denom) * 100)
            : memberAssignedTasksCount > 0
              ? Math.round(
                  (memberCompletedTasks / memberAssignedTasksCount) * 100
                )
              : memberReports.length > 0
                ? Math.round((approvedMemberReports / memberReports.length) * 100)
                : 0;
      } else {
        const ownTotal = memberReports.length + memberAssignedTasksCount;
        const ownClosed = approvedMemberReports + memberCompletedTasks;
        completionPct =
          ownTotal > 0 ? Math.round((ownClosed / ownTotal) * 100) : 0;
      }

      const complianceScore =
        totalHandled === 0 ? 0 : Math.min(100, completionPct);

      let statusTier: EmployeeKpiRow['statusTier'] = 'idle';
      if (totalHandled > 0) {
        if (completionPct >= 80) statusTier = 'excellent';
        else if (completionPct >= 55) statusTier = 'good';
        else statusTier = 'attention';
      }

      return {
        user: member,
        localizedName: getLocalizedUserName(member, lang),
        role: member.role,
        department: member.department || 'HSE',
        loginId: member.loginId,
        reportsCount: memberReports.length,
        approvedReportsCount: approvedMemberReports,
        tasksAssignedCount: memberAssignedTasksCount,
        tasksCompletedCount: memberCompletedTasks,
        tasksPendingReviewCount: memberPendingReviewTasks,
        reviewsCompletedCount,
        totalHandled,
        completionPct,
        complianceScore,
        statusTier,
      };
    })
    .sort((a, b) => {
      if (b.completionPct !== a.completionPct) {
        return b.completionPct - a.completionPct;
      }
      return b.totalHandled - a.totalHandled;
    });

  const scopeLabels = getScopeLabels(scope, selectedMonth);

  return {
    generatedAt: new Date().toISOString(),
    monthKey: selectedMonth,
    scope,
    scopeLabelAr: scopeLabels.ar,
    scopeLabelEn: scopeLabels.en,
    totalReports,
    totalTasks,
    totalOperations,
    approvedReports,
    managerApprovedReports,
    pendingSupervisorReports,
    openReports,
    completedTasks,
    completedMapChecks,
    pendingSupervisorTasks,
    openTasks,
    highRiskTotal,
    highRiskClosed,
    highRiskOpen,
    highRiskResolutionRate,
    overallCompletionRate,
    taskCompletionRate,
    reportClosureRate,
    managerSealRate,
    shiftAttendanceComplianceRate,
    shiftAttendancePresentCount,
    shiftAttendanceScheduledCount,
    totalFloorsCount,
    coveredFloorsCount,
    floorCoverageRate,
    hotelComplianceRate,
    medicalTotal,
    medicalTransfers,
    medicalFirstAid,
    medicalServiceCount,
    medicalSignedCount,
    medicalRedCrescentCount,
    medicalSignOffRate,
    severityCounts,
    categoryCounts,
    zones,
    shifts,
    employees,
    monthlyResetMeta,
  };
}
