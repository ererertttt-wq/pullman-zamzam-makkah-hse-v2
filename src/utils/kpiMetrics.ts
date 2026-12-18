import { getLocalizedUserName } from '../i18n';
import { isTaskAssignedToUser } from '../storage';
import type {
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
import { isOffOrLeaveEntry, isPresentEntry } from './attendanceHelpers';
import { hasUserConfirmedTask } from './taskConfirmations';
import { getMakkahDateParts } from './makkahTime';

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

  for (const rec of records) {
    for (const entry of rec.entries || []) {
      const uid = String(entry.userId || '').trim().toLowerCase();
      const loginId = String(entry.loginId || '').trim().toLowerCase();
      // Exclude Technical Support (0000) & Safety Manager (3569 / manager) from field shift discipline
      if (
        uid === '0000' ||
        uid === 'core-sup-0000' ||
        loginId === '0000' ||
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

      if (isPresentEntry(entry)) {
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

function inferShiftFromTimestamp(iso?: string): ShiftType {
  if (!iso) return 'morning';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'morning';
  const { hour } = getMakkahDateParts(parsed);
  if (hour >= 7 && hour < 15) return 'morning';
  if (hour >= 15 && hour < 23) return 'evening';
  return 'night';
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

export function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function extractMonthKey(dateOrIso?: string): string {
  if (!dateOrIso) return '';
  const match = /^(\d{4})-(\d{2})/.exec(dateOrIso.trim());
  if (match) return `${match[1]}-${match[2]}`;
  const parsed = new Date(dateOrIso);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
  }
  return '';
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
  supervisorDailyReports: SupervisorDailyReport[] = []
): Array<{ monthKey: string; count: number }> {
  const counts = new Map<string, number>();

  // Always seed current month + previous 11 Gregorian months so monthly archive is always browsable
  const now = new Date();
  for (let offset = 0; offset < 12; offset += 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (!counts.has(key)) counts.set(key, 0);
  }

  for (const r of reports) {
    const key = extractMonthKey(r.createdAt);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const tk of tasks) {
    const key = extractMonthKey(tk.createdAt);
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
    floors,
    users,
    lang,
    scope = 'all',
    selectedMonth = 'all',
  } = params;

  const isMonthFiltered = Boolean(selectedMonth && selectedMonth !== 'all');
  const cutoffMs = isMonthFiltered ? null : getScopeCutoffMs(scope);

  const filteredReports = reports.filter((r) => {
    if (r.status === 'cancelled' || Boolean(r.cancelledAt)) return false;
    if (isMonthFiltered && extractMonthKey(r.createdAt) !== selectedMonth) {
      return false;
    }
    if (scope === 'high_risk' && r.severity !== 'high') return false;
    if (cutoffMs !== null) {
      const ts = Date.parse(r.createdAt);
      if (Number.isFinite(ts) && ts < cutoffMs) return false;
    }
    return true;
  });

  const filteredTasks = tasks.filter((tk) => {
    if (tk.status === 'cancelled') return false;
    if (isMonthFiltered && extractMonthKey(tk.createdAt) !== selectedMonth) {
      return false;
    }
    if (scope === 'high_risk' && tk.priority !== 'high') return false;
    if (cutoffMs !== null) {
      const ts = Date.parse(tk.createdAt);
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

  const totalReports = filteredReports.length;
  const totalTasks = filteredTasks.length;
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

  const completedTasks = filteredTasks.filter((tk) =>
    isClosedWorkflowStatus(tk.status)
  ).length;
  const pendingSupervisorTasks = filteredTasks.filter(
    (tk) => tk.status === 'pending_supervisor'
  ).length;
  const openTasks = filteredTasks.filter(
    (tk) => tk.status === 'open' || tk.status === 'returned'
  ).length;

  const highRiskReports = filteredReports.filter((r) => r.severity === 'high');
  const highRiskTasks = filteredTasks.filter((tk) => tk.priority === 'high');
  const highRiskTotal = highRiskReports.length + highRiskTasks.length;
  const highRiskClosed =
    highRiskReports.filter((r) => isClosedWorkflowStatus(r.status)).length +
    highRiskTasks.filter((tk) => isClosedWorkflowStatus(tk.status)).length;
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
      filteredReports.filter((r) => r.severity === 'high').length +
      filteredTasks.filter((tk) => tk.priority === 'high').length,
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

    const totalItems = zoneReports.length + zoneTasks.length;
    const closedItems =
      zoneReports.filter((r) => isClosedWorkflowStatus(r.status)).length +
      zoneTasks.filter((tk) => isClosedWorkflowStatus(tk.status)).length;
    const openHigh =
      zoneReports.filter(
        (r) => r.severity === 'high' && !isClosedWorkflowStatus(r.status)
      ).length +
      zoneTasks.filter(
        (tk) => tk.priority === 'high' && !isClosedWorkflowStatus(tk.status)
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

  // Three-Shift Operational Summary (Morning 07:00-16:00, Evening 15:00-00:00, Night 22:00-07:00)
  const shifts: ShiftKpiSummary[] = SHIFT_DEFINITIONS.map((def) => {
    const shiftReports = filteredReports.filter(
      (r) => inferShiftFromTimestamp(r.createdAt) === def.shift
    );
    const closedShiftReports = shiftReports.filter((r) =>
      isClosedWorkflowStatus(r.status)
    ).length;

    const shiftTasks = filteredTasks.filter(
      (tk) => (tk.shift || inferShiftFromTimestamp(tk.createdAt)) === def.shift
    );
    const completedShiftTasks = shiftTasks.filter((tk) =>
      isClosedWorkflowStatus(tk.status)
    ).length;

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

    const opsTotal = shiftReports.length + shiftTasks.length;
    const opsClosed = closedShiftReports + completedShiftTasks;
    const totalItems = opsTotal + dailyReportsCount;

    let compliancePct = 0;
    if (opsTotal > 0 && dailyAxesTotal > 0) {
      const opsRate = opsClosed / opsTotal;
      const dailyRate = dailyAxesCompliant / dailyAxesTotal;
      compliancePct = Math.round((opsRate * 0.65 + dailyRate * 0.35) * 100);
    } else if (opsTotal > 0) {
      compliancePct = Math.round((opsClosed / opsTotal) * 100);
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
      tasksCount: shiftTasks.length,
      completedTasksCount: completedShiftTasks,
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
        isClosedWorkflowStatus(r.status)
      ).length;

      const memberTasks = filteredTasks.filter((tk) =>
        isTaskAssignedToUser(tk, member)
      );
      const memberCompletedTasks = memberTasks.filter(
        (tk) =>
          isClosedWorkflowStatus(tk.status) || hasUserConfirmedTask(tk, member)
      ).length;
      const memberPendingReviewTasks = memberTasks.filter(
        (tk) =>
          (tk.status === 'pending_supervisor' ||
            tk.status === 'completed_by_staff') &&
          !isClosedWorkflowStatus(tk.status)
      ).length;

      const reportReviews = filteredReports.filter(
        (r) =>
          r.reviewedByName &&
          nameAliases.has(r.reviewedByName.trim().toLowerCase())
      ).length;
      const taskReviews = filteredTasks.filter(
        (tk) =>
          tk.reviewedByName &&
          nameAliases.has(tk.reviewedByName.trim().toLowerCase())
      ).length;
      const reviewsCompletedCount = reportReviews + taskReviews;

      const totalHandled =
        memberReports.length + memberTasks.length + reviewsCompletedCount;

      let completionPct = 0;
      if (member.role === 'supervisor' || member.role === 'lead_supervisor') {
        const denom = reviewsCompletedCount + pendingQueueTotal;
        completionPct =
          denom > 0
            ? Math.round((reviewsCompletedCount / denom) * 100)
            : memberTasks.length > 0
              ? Math.round((memberCompletedTasks / memberTasks.length) * 100)
              : memberReports.length > 0
                ? Math.round((approvedMemberReports / memberReports.length) * 100)
                : 0;
      } else {
        const ownTotal = memberReports.length + memberTasks.length;
        const ownClosed = approvedMemberReports + memberCompletedTasks;
        completionPct =
          ownTotal > 0 ? Math.round((ownClosed / ownTotal) * 100) : 0;
      }

      const photoDocs =
        memberReports.filter((r) => r.photos.length > 0).length +
        memberTasks.filter((tk) => tk.photos.length > 0).length;
      const docRate =
        memberReports.length + memberTasks.length > 0
          ? Math.round(
              (photoDocs / (memberReports.length + memberTasks.length)) * 100
            )
          : completionPct;

      const complianceScore =
        totalHandled === 0
          ? 0
          : Math.min(100, Math.round(completionPct * 0.78 + docRate * 0.22));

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
        tasksAssignedCount: memberTasks.length,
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
  };
}
