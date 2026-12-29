import { getLocalizedUserName } from '../i18n';
import {
  isSupervisorTier,
  type AdminViolationMinute,
  type HseReport,
  type HseTask,
  type Language,
  type PerformanceAlert,
  type PerformanceAlertCategory,
  type PerformanceAlertMetricsSnapshot,
  type PerformanceAlertSeverity,
  type PerformanceAlertSource,
  type ShiftAttendanceEntry,
  type ShiftAttendanceRecord,
  type ShiftHandoverRecord,
  type ShiftType,
  type SupervisorDailyReport,
  type UserAccount,
} from '../types';
import { isTaskAssignedToUser } from '../storage';
import {
  getDeduplicatedShiftEntries,
  isAutoPresentEntry,
  isAbsentEntry,
  isManualPresentEntry,
  isOffOrLeaveEntry,
  matchesAttendanceEntryUser,
} from './attendanceHelpers';
import { isConfirmedOnDutyEntry } from './autoTaskDistributor';
import { SHIFT_SCHEDULE_BY_TYPE } from './makkahTime';
import {
  isQaTestAccount,
  isSafetyManagerAccount,
  isSupportAccount,
  matchesEmployeeIdentifier,
} from './permissions';
import {
  extractMonthKey,
  getCurrentMonthKey,
  getReportApprovalDateIso,
  getTaskApprovalDateIso,
} from './kpiMetrics';

export const PERFORMANCE_ALERT_CATEGORIES: Array<{
  id: PerformanceAlertCategory;
  ar: string;
  en: string;
}> = [
  {
    id: 'task_followup',
    ar: 'عدم متابعة العمل',
    en: 'Task & Shift Follow-up Failure',
  },
  {
    id: 'safety_violation',
    ar: 'مخالفة معايير السلامة',
    en: 'Safety Standard Violation',
  },
  {
    id: 'attendance_punctuality',
    ar: 'تأخر / انضباط',
    en: 'Attendance & Punctuality',
  },
  {
    id: 'reporting_handover',
    ar: 'تقصير في التقارير والمتابعة',
    en: 'Reporting & Follow-up Negligence',
  },
  {
    id: 'custom',
    ar: 'أخرى',
    en: 'Custom',
  },
];

export function getPerformanceAlertCategoryLabel(
  category: PerformanceAlertCategory,
  lang: Language,
  customLabel?: string
): string {
  if (category === 'custom' && customLabel?.trim()) {
    return customLabel.trim();
  }
  const found = PERFORMANCE_ALERT_CATEGORIES.find((c) => c.id === category);
  if (!found) return lang === 'ar' ? 'أخرى' : 'Custom';
  return lang === 'ar' ? found.ar : found.en;
}

export function getPerformanceAlertSeverityLabel(
  severity: PerformanceAlertSeverity,
  lang: Language
): string {
  if (severity === 'formal_warning') {
    return lang === 'ar' ? 'إنذار رسمي' : 'Formal Warning';
  }
  return lang === 'ar' ? 'تنبيه أول' : 'First Notice';
}

export function getPerformanceAlertSourceLabel(
  source: PerformanceAlertSource,
  lang: Language
): string {
  if (source === 'system_auto') {
    return lang === 'ar' ? 'تنبيه آلي من النظام' : 'Automated System Alert';
  }
  return lang === 'ar' ? 'مدير السلامة' : 'Safety Manager';
}

export interface AutoNonComplianceCandidate {
  targetUser: UserAccount;
  roleTrack: 'officer' | 'supervisor';
  evaluationMonth: string;
  category: PerformanceAlertCategory;
  severity: PerformanceAlertSeverity;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  reasonsAr: string[];
  reasonsEn: string[];
  metricsSnapshot: PerformanceAlertMetricsSnapshot;
  alreadyIssuedInMonth: boolean;
}

export interface EmployeeMonthlyEvaluation {
  user: UserAccount;
  localizedName: string;
  roleTrack: 'officer' | 'supervisor';
  evaluationMonth: string;
  // Officer Field Execution Metrics
  tasksAssigned: number;
  tasksCompleted: number;
  taskCompletionRate: number;
  inspectionsConducted: number;
  incidentReportsSubmitted: number;
  autoPresentDays: number;
  manualPresentDays: number;
  presentDays: number;
  offLeaveDays: number;
  unexcusedAbsences: number;
  lateArrivalsCount: number;
  // Supervisor Oversight Metrics (Strictly Operational — Excludes Attendance & Shift Handover)
  dailyReportsSubmitted: number;
  shiftHandoversCompleted: number;
  shiftAttendanceRollCalls: number;
  reviewedReportsCount: number;
  reviewedTasksCount: number;
  supervisorReviewsCompleted: number;
  overdueShiftReportsCount: number;
  supervisoryComplianceRate: number;
  // Scores & Non-Compliance Flags
  hasAttendanceData: boolean;
  baseComplianceScore: number;
  alertPenaltyPoints: number;
  adminMinutePenaltyPoints: number;
  disciplineIndex: number;
  finalComplianceScore: number;
  isNonCompliant: boolean;
  nonComplianceReasonsAr: string[];
  nonComplianceReasonsEn: string[];
  alertsInMonth: PerformanceAlert[];
  adminMinutesInMonth: AdminViolationMinute[];
  unacknowledgedAlertsCount: number;
  autoCandidate: AutoNonComplianceCandidate | null;
}

function isDateInMonth(dateOrIso: string | undefined, monthKey: string): boolean {
  if (!dateOrIso) return false;
  return extractMonthKey(dateOrIso) === monthKey;
}

function isClosedStatus(status: string): boolean {
  return status === 'approved' || status === 'approved_by_supervisor';
}

export function getDefaultEvaluationMonth(): string {
  return getCurrentMonthKey();
}

const LATE_GRACE_MINUTES = 15;

function normalizeDigitsToAscii(raw: string): string {
  return raw
    .replace(/[٠١٢٣٤٥٦٧٨٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)))
    .replace(/[۰۱۲۳۴۵۶۷۸۹]/g, (ch) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)));
}

function parseClockTimeToMinutes(raw?: string | null): number | null {
  if (!raw) return null;
  const clean = normalizeDigitsToAscii(String(raw)).trim();
  const match = clean.match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }
  const hasPm = /(?:\bpm\b|مساء|م\b|م$)/i.test(clean);
  const hasAm = /(?:\bam\b|صباح|ص\b|ص$)/i.test(clean);
  if (hasPm && hours >= 1 && hours < 12) {
    hours += 12;
  } else if (hasAm && hours === 12) {
    hours = 0;
  }
  if (hours < 0 || hours > 23) return null;
  return hours * 60 + minutes;
}

function getMakkahMinutesFromIso(iso?: string | null): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Riyadh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(parsed));
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? NaN);
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? NaN);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return (h % 24) * 60 + m;
  } catch {
    return null;
  }
}

function isExplicitlyExcusedAbsence(entry: ShiftAttendanceEntry): boolean {
  const combined = `${entry.reason || ''} ${entry.notes || ''}`.trim().toLowerCase();
  if (!combined) return false;
  if (/بدون\s*عذر|unexcused/i.test(combined)) return false;
  return /بعذر|excused|مهمة\s*خارجية|تكليف|external\s*duty|إجازة|مرضية|sick|official_leave|day_off|\boff\b|راحة/i.test(
    combined
  );
}

function isRawLateStatus(entry: ShiftAttendanceEntry): boolean {
  const raw = String(entry.status || '').trim().toLowerCase();
  return raw === 'late' || raw === 'متأخر';
}

function isLateAttendanceEntry(
  entry: ShiftAttendanceEntry,
  shiftType: ShiftType
): boolean {
  // Strictly exclude approved leave, sick leave, weekly OFF, and absent records
  if (isOffOrLeaveEntry(entry)) return false;
  if (isRawLateStatus(entry)) return true;
  if (isAbsentEntry(entry)) return false;

  const noteText = `${entry.reason || ''} ${entry.notes || ''}`.trim();
  if (
    noteText &&
    /تأخر|متأخر|تأخير|\blate\b/i.test(noteText) &&
    !/بدون\s*تأخر|لا\s*يوجد\s*تأخر|no\s*late/i.test(noteText)
  ) {
    return true;
  }

  // Only compare timestamp against shift start for self-verified auto check-in entries
  // so manual supervisor roll-call filing times never create false lateness counts.
  if (!isAutoPresentEntry(entry)) return false;

  const scheduleFrom =
    entry.shiftFrom || SHIFT_SCHEDULE_BY_TYPE[shiftType]?.from || '08:00';
  const shiftStartMinutes = parseClockTimeToMinutes(scheduleFrom);
  if (shiftStartMinutes === null) return false;

  const checkInMinutes =
    parseClockTimeToMinutes(entry.checkInTimeLabel) ??
    getMakkahMinutesFromIso(entry.checkInAt);
  if (checkInMinutes === null) return false;

  let deltaMinutes = checkInMinutes - shiftStartMinutes;
  if (deltaMinutes < -360) deltaMinutes += 1440;
  if (deltaMinutes > 720) deltaMinutes -= 1440;

  return deltaMinutes > LATE_GRACE_MINUTES && deltaMinutes <= 480;
}

export function getEvaluableStaffUsers(users: UserAccount[]): UserAccount[] {
  return users.filter(
    (u) =>
      !isSupportAccount(u) &&
      !isQaTestAccount(u) &&
      String(u.loginId || '').trim() !== '9999' &&
      String(u.id || '').trim().toLowerCase() !== 'core-qa-9999' &&
      String(u.username || '').trim().toLowerCase() !== 'qa.tester' &&
      !isSafetyManagerAccount(u) &&
      u.role !== 'manager'
  );
}

export function evaluateEmployeeMonthlyPerformance(params: {
  user: UserAccount;
  monthKey: string;
  lang: Language;
  reports: HseReport[];
  adminMinutes?: AdminViolationMinute[];
  tasks: HseTask[];
  shiftAttendances: ShiftAttendanceRecord[];
  shiftHandovers: ShiftHandoverRecord[];
  supervisorDailyReports: SupervisorDailyReport[];
  performanceAlerts: PerformanceAlert[];
}): EmployeeMonthlyEvaluation {
  const {
    user,
    monthKey,
    lang,
    reports,
    adminMinutes = [],
    tasks,
    shiftAttendances,
    shiftHandovers,
    supervisorDailyReports,
    performanceAlerts,
  } = params;

  const localizedName = getLocalizedUserName(user, lang);
  const roleTrack: 'officer' | 'supervisor' = isSupervisorTier(user.role)
    ? 'supervisor'
    : 'officer';

  // Filter operational period records — strictly EXCLUDE voided ('cancelled') records so they never impact performance
  const monthReports = reports.filter(
    (r) =>
      r.status !== 'cancelled' &&
      !r.cancelledAt &&
      isDateInMonth(r.createdAt, monthKey)
  );
  const monthTasks = tasks.filter((t) => {
    if (t.status === 'cancelled') return false;
    const approvalIso = getTaskApprovalDateIso(t);
    if (approvalIso) {
      return isDateInMonth(approvalIso, monthKey);
    }
    return isDateInMonth(t.createdAt, monthKey) || isDateInMonth(t.dueDate, monthKey);
  });
  const monthDailyReports = supervisorDailyReports.filter(
    (d) =>
      d.status !== 'cancelled' &&
      !d.cancelledAt &&
      isDateInMonth(d.date || d.submittedAt, monthKey)
  );
  const monthAttendances = (shiftAttendances || []).filter((a) =>
    isDateInMonth(a.date, monthKey)
  );
  void shiftHandovers;

  // Compute exact Present Shifts in `monthKey` strictly from deduplicated shared shift rosters
  // (`date__shift`) so attendance/compliance KPIs stay anchored to the shift team even when
  // multiple sheets exist or the original creator is absent.
  let autoPresentDays = 0;
  let manualPresentDays = 0;
  let offLeaveDays = 0;
  let unexcusedAbsences = 0;
  let lateArrivalsCount = 0;
  const shiftPairs = new Map<
    string,
    { date: string; shift: ShiftAttendanceRecord['shift'] }
  >();

  for (const sheet of monthAttendances) {
    const dateKey = String(sheet.date || '').trim().slice(0, 10);
    if (!dateKey || !sheet.shift) continue;
    const shiftKey = `${dateKey}__${sheet.shift}`;
    if (!shiftPairs.has(shiftKey)) {
      shiftPairs.set(shiftKey, { date: dateKey, shift: sheet.shift });
    }
  }

  for (const { date: dateKey, shift: shiftType } of shiftPairs.values()) {
    const dedupedEntries = getDeduplicatedShiftEntries(
      monthAttendances,
      dateKey,
      shiftType
    );
    const matchedEntry = dedupedEntries.find((entry) =>
      matchesAttendanceEntryUser(entry, user)
    );
    if (!matchedEntry) continue;

    // Strictly exclude approved leave (`official_leave`), sick leave (`sick_leave`), and weekly rest (`day_off`)
    if (isOffOrLeaveEntry(matchedEntry)) {
      offLeaveDays += 1;
      continue;
    }

    if (isRawLateStatus(matchedEntry)) {
      manualPresentDays += 1;
      lateArrivalsCount += 1;
      continue;
    }

    if (isAutoPresentEntry(matchedEntry)) {
      autoPresentDays += 1;
      if (isLateAttendanceEntry(matchedEntry, shiftType)) {
        lateArrivalsCount += 1;
      }
    } else if (
      isManualPresentEntry(matchedEntry) ||
      isConfirmedOnDutyEntry(matchedEntry)
    ) {
      manualPresentDays += 1;
      if (isLateAttendanceEntry(matchedEntry, shiftType)) {
        lateArrivalsCount += 1;
      }
    } else if (isAbsentEntry(matchedEntry)) {
      if (!isExplicitlyExcusedAbsence(matchedEntry)) {
        unexcusedAbsences += 1;
      }
    }
  }
  const presentDays = autoPresentDays + manualPresentDays;
  const hasAttendanceData = presentDays > 0;

  // Officer Field Execution metrics
  const assignedTasks = monthTasks.filter((tk) => isTaskAssignedToUser(tk, user));
  const tasksAssigned = assignedTasks.length;
  const tasksCompleted = assignedTasks.filter((tk) =>
    Boolean(getTaskApprovalDateIso(tk))
  ).length;
  const taskCompletionRate =
    tasksAssigned > 0 ? Math.round((tasksCompleted / tasksAssigned) * 100) : 0;

  // Count approved reports strictly by their APPROVAL DATE in `monthKey` (auto-resets every month)
  const myApprovedMonthReports = reports.filter(
    (r) =>
      r.status !== 'cancelled' &&
      !r.cancelledAt &&
      matchesEmployeeIdentifier([r.createdById, r.createdByLoginId], user) &&
      isDateInMonth(getReportApprovalDateIso(r), monthKey)
  );
  const inspectionsConducted = myApprovedMonthReports.filter(
    (r) => r.category === 'inspection'
  ).length;
  const incidentReportsSubmitted = myApprovedMonthReports.filter(
    (r) => r.category === 'incident' || r.category === 'report'
  ).length;

  // Supervisor Oversight metrics
  const userNameTokens = new Set(
    [user.name, user.nameAr, user.nameEn]
      .filter(Boolean)
      .map((n) => String(n).trim().toLowerCase())
  );

  const dailyReportsSubmitted = monthDailyReports.filter((d) => {
    if (matchesEmployeeIdentifier([d.supervisorId, d.supervisorReviewedById], user)) {
      return true;
    }
    if (d.shiftContributions) {
      return Object.values(d.shiftContributions).some(
        (c) => c && matchesEmployeeIdentifier([c.submittedById], user)
      );
    }
    return false;
  }).length;

  // Shift handover & shift attendance roll-calls are excluded from supervisory evaluation
  const shiftHandoversCompleted = 0;
  const shiftAttendanceRollCalls = 0;

  const reviewedReportsCount = monthReports.filter(
    (r) =>
      Boolean(r.reviewedAt) &&
      (matchesEmployeeIdentifier([r.supervisorStamp?.approverId], user) ||
        (r.reviewedByName &&
          userNameTokens.has(r.reviewedByName.trim().toLowerCase())))
  ).length;

  const reviewedTasksCount = monthTasks.filter(
    (t) =>
      Boolean(t.reviewedAt || t.approvedAt || t.reviewedByName) &&
      (matchesEmployeeIdentifier(
        [t.reviewedById, t.reviewedByLoginId, t.supervisorStamp?.approverId],
        user
      ) ||
        (t.reviewedByName &&
          userNameTokens.has(t.reviewedByName.trim().toLowerCase()))) &&
      isDateInMonth(
        t.reviewedAt || t.approvedAt || t.updatedAt || t.createdAt,
        monthKey
      )
  ).length;

  const supervisorReviewsCompleted = reviewedReportsCount + reviewedTasksCount;

  // Overdue unresolved incident/safety reports (>48h open or pending supervisor in month)
  const nowMs = Date.now();
  const overdueCutoffMs = 48 * 60 * 60 * 1000;
  const overdueShiftReportsCount = monthReports.filter((r) => {
    if (isClosedStatus(r.status)) return false;
    const createdMs = Date.parse(r.createdAt);
    if (!Number.isFinite(createdMs)) return false;
    return nowMs - createdMs > overdueCutoffMs;
  }).length;

  // Calculate Supervisory Compliance Rate (0–100) tied strictly to actual Present Shifts and supervisory activity
  const totalSupervisorActivity =
    dailyReportsSubmitted +
    supervisorReviewsCompleted +
    inspectionsConducted +
    incidentReportsSubmitted +
    tasksCompleted;

  let supervisoryComplianceRate = 0;
  if (roleTrack === 'supervisor' && hasAttendanceData) {
    if (totalSupervisorActivity === 0) {
      // Attended shifts with zero supervisory/field activity must NEVER default to 100%
      supervisoryComplianceRate = 0;
    } else {
      const expectedDailyTarget = Math.max(1, presentDays);
      const dailyRatio = Math.min(1, dailyReportsSubmitted / expectedDailyTarget);
      const reviewPool = monthReports.length + monthTasks.length;
      const expectedReviewsTarget = Math.max(
        1,
        Math.min(presentDays, Math.ceil(reviewPool * 0.25))
      );
      const reviewRatio =
        reviewPool > 0
          ? Math.min(1, supervisorReviewsCompleted / expectedReviewsTarget)
          : Math.min(
              1,
              (inspectionsConducted + incidentReportsSubmitted + tasksCompleted) /
                Math.max(1, presentDays)
            );
      const closureRatio =
        monthReports.length > 0
          ? Math.max(
              0,
              1 - overdueShiftReportsCount / Math.max(1, monthReports.length)
            )
          : 1;

      supervisoryComplianceRate = Math.round(
        (dailyRatio * 0.4 + reviewRatio * 0.35 + closureRatio * 0.25) * 100
      );
    }
  }

  // Alerts within evaluation month
  const alertsInMonth = performanceAlerts
    .filter((al) => {
      const matchesUser = matchesEmployeeIdentifier(
        [al.targetUserId, al.targetLoginId],
        user
      );
      if (!matchesUser) return false;
      return (
        al.evaluationMonth === monthKey ||
        isDateInMonth(al.incidentDate, monthKey) ||
        isDateInMonth(al.issuedAt, monthKey)
      );
    })
    .sort((a, b) => Date.parse(b.issuedAt) - Date.parse(a.issuedAt));

  const unacknowledgedAlertsCount = alertsInMonth.filter(
    (al) => !al.acknowledgedAt
  ).length;

  // Penalty from issued alerts
  const alertPenaltyPoints = alertsInMonth.reduce(
    (sum, al) => sum + (al.severity === 'formal_warning' ? 12 : 5),
    0
  );

  // Approved, non-voided Administrative Violation Minutes for this employee in evaluation month
  // Strictly EXCLUDES voided ('cancelled') minutes so they have ZERO effect on employee performance!
  const adminMinutesInMonth = (adminMinutes || [])
    .filter((m) => {
      if (
        m.status === 'cancelled' ||
        m.approvalStage === 'cancelled' ||
        Boolean(m.cancelledAt)
      ) {
        return false;
      }
      if (m.status !== 'approved' && m.approvalStage !== 'approved') {
        return false;
      }
      const matchesUser = matchesEmployeeIdentifier(
        [m.employeeId, m.employeeLoginId],
        user
      );
      if (!matchesUser) return false;
      return (
        isDateInMonth(m.violationDate, monthKey) ||
        isDateInMonth(m.managerApprovedAt || m.createdAt, monthKey)
      );
    })
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const adminMinutePenaltyPoints = adminMinutesInMonth.reduce(
    (sum, m) => sum + Math.max(0, Number(m.deductionPoints) || 0),
    0
  );

  // Discipline index (مؤشر الانضباط): starts at 100 and automatically deducts approved administrative minute points + alerts
  const disciplineIndex = Math.max(
    0,
    Math.min(100, 100 - adminMinutePenaltyPoints - alertPenaltyPoints)
  );

  // Compute Fair Base Compliance Score strictly from Present Shifts, Completed Tasks, and Field Inspections/Reports
  const nonComplianceReasonsAr: string[] = [];
  const nonComplianceReasonsEn: string[] = [];
  let baseComplianceScore = 0;

  if (!hasAttendanceData) {
    // Present Shifts = 0 -> Display "لا يوجد دوام مسجل" and do not penalize or default to 100%
    baseComplianceScore = 0;
  } else if (roleTrack === 'officer') {
    const totalFieldActivities =
      tasksCompleted + inspectionsConducted + incidentReportsSubmitted;

    if (totalFieldActivities === 0) {
      // Attended shifts with 0 inspections, 0 tasks, and 0 reports MUST be 0% (never 100%)
      baseComplianceScore = 0;
      nonComplianceReasonsAr.push(
        `حضر (${presentDays}) وردية دون تنفيذ أي جولة تفتيشية أو مهمة ميدانية مسجلة`
      );
      nonComplianceReasonsEn.push(
        `Attended ${presentDays} shift(s) with 0 recorded inspections or completed tasks`
      );
    } else {
      // Ad-hoc field/incident reports count positively toward shift activity coverage without consuming task quota
      const shiftActivityCoverage = Math.min(
        100,
        Math.round((totalFieldActivities / Math.max(1, presentDays)) * 100)
      );

      baseComplianceScore =
        tasksAssigned > 0
          ? Math.round(taskCompletionRate * 0.6 + shiftActivityCoverage * 0.4)
          : shiftActivityCoverage;

      if (tasksAssigned > 0 && taskCompletionRate < 80) {
        nonComplianceReasonsAr.push(
          `انخفاض نسبة إنجاز المهام الشهرية إلى ${taskCompletionRate}% (${tasksCompleted}/${tasksAssigned}) — الحد المطلوب 80%`
        );
        nonComplianceReasonsEn.push(
          `Monthly task completion dropped to ${taskCompletionRate}% (${tasksCompleted}/${tasksAssigned}, below 80%)`
        );
      } else if (baseComplianceScore < 80) {
        nonComplianceReasonsAr.push(
          `انخفاض مؤشر النشاط والامتثال الميداني إلى ${baseComplianceScore}% مقارنة بعدد الورديات الحاضرة (${presentDays})`
        );
        nonComplianceReasonsEn.push(
          `Field activity & compliance index dropped to ${baseComplianceScore}% across ${presentDays} present shift(s)`
        );
      }
    }
  } else {
    baseComplianceScore = Math.max(
      0,
      Math.min(100, Math.round(supervisoryComplianceRate))
    );

    if (totalSupervisorActivity === 0) {
      nonComplianceReasonsAr.push(
        `حضر (${presentDays}) وردية دون تسجيل أي تقارير يومية أو مراجعات إشرافية أو جولات`
      );
      nonComplianceReasonsEn.push(
        `Attended ${presentDays} shift(s) with 0 daily reports, reviews, or inspections`
      );
    } else if (supervisoryComplianceRate < 85) {
      nonComplianceReasonsAr.push(
        `انخفاض نسبة الامتثال الإشرافي (التقارير اليومية ومراجعة الجولات والمهام ومتابعة البلاغات) إلى ${supervisoryComplianceRate}% (الحد المطلوب 85%)`
      );
      nonComplianceReasonsEn.push(
        `Supervisory operational compliance dropped to ${supervisoryComplianceRate}% (below 85% threshold)`
      );
    }
    if (overdueShiftReportsCount > 0) {
      nonComplianceReasonsAr.push(
        `وجود (${overdueShiftReportsCount}) بلاغ/تقرير متأخر ولم يُغلق خلال 48 ساعة`
      );
      nonComplianceReasonsEn.push(
        `${overdueShiftReportsCount} safety/incident report(s) remain overdue/unresolved (>48h)`
      );
    }
  }

  // Trigger automated non-compliance alert whenever unexcused absence(s) occur in the month
  // (strictly excludes official leave, sick leave, and weekly OFF days)
  if (unexcusedAbsences > 0) {
    nonComplianceReasonsAr.unshift(
      `تسجيل (${unexcusedAbsences}) حالة غياب عن الوردية بدون عذر خلال شهر ${monthKey}`
    );
    nonComplianceReasonsEn.unshift(
      `Recorded ${unexcusedAbsences} unexcused shift absence(s) during ${monthKey}`
    );
  }

  const finalComplianceScore = hasAttendanceData
    ? Math.max(
        0,
        Math.min(
          100,
          baseComplianceScore - alertPenaltyPoints - adminMinutePenaltyPoints
        )
      )
    : 0;

  const isNonCompliant =
    (hasAttendanceData || unexcusedAbsences > 0) &&
    nonComplianceReasonsAr.length > 0;
  const alreadyIssuedInMonth = alertsInMonth.some(
    (al) => al.source === 'system_auto'
  );

  const autoCandidate: AutoNonComplianceCandidate | null = isNonCompliant
    ? {
        targetUser: user,
        roleTrack,
        evaluationMonth: monthKey,
        category:
          unexcusedAbsences > 0
            ? 'attendance_punctuality'
            : roleTrack === 'supervisor'
              ? 'reporting_handover'
              : 'task_followup',
        severity:
          unexcusedAbsences >= 2 ||
          (hasAttendanceData && finalComplianceScore < 65)
            ? 'formal_warning'
            : 'first_notice',
        titleAr:
          unexcusedAbsences > 0 && !hasAttendanceData
            ? 'تنبيه غياب عن الوردية بدون عذر'
            : 'تنبيه عدم امتثال للأداء الشهري',
        titleEn:
          unexcusedAbsences > 0 && !hasAttendanceData
            ? 'Unexcused Shift Absence Alert'
            : 'Automated Monthly Non-Compliance Alert',
        descriptionAr: `رصد نظام تقييم الأداء الشهري (${monthKey}) عدم امتثال للمعايير المعتمدة في إدارة السلامة:\n• ${nonComplianceReasonsAr.join('\n• ')}\nيرجى الاطلاع والالتزام برفع مؤشر الامتثال فوراً.`,
        descriptionEn: `Monthly HSE Compliance Check (${monthKey}) flagged performance non-compliance:\n• ${nonComplianceReasonsEn.join('\n• ')}\nPlease acknowledge and take immediate corrective action.`,
        reasonsAr: nonComplianceReasonsAr,
        reasonsEn: nonComplianceReasonsEn,
        metricsSnapshot: {
          roleTrack,
          complianceScore: finalComplianceScore,
          taskCompletionRate: roleTrack === 'officer' ? taskCompletionRate : undefined,
          unexcusedAbsences,
          lateArrivalsCount,
          supervisoryComplianceRate:
            roleTrack === 'supervisor' ? supervisoryComplianceRate : undefined,
          overdueReportsCount:
            roleTrack === 'supervisor' ? overdueShiftReportsCount : undefined,
          inspectionsCount: inspectionsConducted,
        },
        alreadyIssuedInMonth,
      }
    : null;

  return {
    user,
    localizedName,
    roleTrack,
    evaluationMonth: monthKey,
    tasksAssigned,
    tasksCompleted,
    taskCompletionRate,
    inspectionsConducted,
    incidentReportsSubmitted,
    autoPresentDays,
    manualPresentDays,
    presentDays,
    offLeaveDays,
    unexcusedAbsences,
    lateArrivalsCount,
    dailyReportsSubmitted,
    shiftHandoversCompleted,
    shiftAttendanceRollCalls,
    reviewedReportsCount,
    reviewedTasksCount,
    supervisorReviewsCompleted,
    overdueShiftReportsCount,
    supervisoryComplianceRate,
    hasAttendanceData,
    baseComplianceScore,
    alertPenaltyPoints,
    adminMinutePenaltyPoints,
    disciplineIndex,
    finalComplianceScore,
    isNonCompliant,
    nonComplianceReasonsAr,
    nonComplianceReasonsEn,
    alertsInMonth,
    adminMinutesInMonth,
    unacknowledgedAlertsCount,
    autoCandidate,
  };
}

export function evaluateAllEmployeesMonthlyPerformance(params: {
  users: UserAccount[];
  monthKey: string;
  lang: Language;
  reports: HseReport[];
  adminMinutes?: AdminViolationMinute[];
  tasks: HseTask[];
  shiftAttendances: ShiftAttendanceRecord[];
  shiftHandovers: ShiftHandoverRecord[];
  supervisorDailyReports: SupervisorDailyReport[];
  performanceAlerts: PerformanceAlert[];
}): EmployeeMonthlyEvaluation[] {
  const evaluable = getEvaluableStaffUsers(params.users);
  return evaluable
    .map((user) =>
      evaluateEmployeeMonthlyPerformance({
        ...params,
        user,
      })
    )
    .sort((a, b) => {
      if (a.isNonCompliant !== b.isNonCompliant) {
        return a.isNonCompliant ? -1 : 1;
      }
      return a.finalComplianceScore - b.finalComplianceScore;
    });
}
