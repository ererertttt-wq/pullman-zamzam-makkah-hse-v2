import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FilePlus2,
  FileWarning,
  ListTodo,
  PhoneMissed,
  Printer,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  getInspectionFrequencyLabel,
  inferTaskInspectionFrequency,
} from '../constants';
import { getUserRoleLabel, localizeAreaLabel } from '../i18n';
import { isTaskAssignedToUser } from '../storage';
import type {
  AdminViolationMinute,
  HseReport,
  HseTask,
  Language,
  PerformanceAlert,
  RouteId,
  SeverityLevel,
  ShiftAttendanceRecord,
  UserAccount,
} from '../types';
import {
  isAutoPresentEntry,
  matchesAttendanceEntryUser,
} from '../utils/attendanceHelpers';
import {
  extractMonthKey,
  formatMonthLabel,
  getCurrentMonthKey,
  getMonthlyKpiResetMeta,
  getReportApprovalDateIso,
  getTaskApprovalDateIso,
} from '../utils/kpiMetrics';
import {
  SHIFT_SCHEDULE_BY_TYPE,
  formatMakkahTimestamp,
  getEmployeeAssignedShift,
  getMakkahTodayDateStr,
  getOperationalDateForShift,
  getOperationalShiftDate,
} from '../utils/makkahTime';
import {
  isIncidentInvestigationReport,
  matchesEmployeeIdentifier,
} from '../utils/permissions';
import {
  hasUserConfirmedTask,
  isTaskOpenForUser,
} from '../utils/taskConfirmations';
import {
  SeverityIndicator,
  StatusIndicator,
} from '../components/StatusIndicator';
import type { TaskStatusFilter } from './TasksView';

type PeriodKey = 'today' | 'week' | 'month';

export interface EmployeeDashboardViewProps {
  lang: Language;
  user: UserAccount;
  users: UserAccount[];
  reports: HseReport[];
  tasks: HseTask[];
  adminMinutes: AdminViolationMinute[];
  performanceAlerts: PerformanceAlert[];
  shiftAttendances?: ShiftAttendanceRecord[];
  onNavigate: (route: RouteId) => void;
  onOpenFilteredTasks?: (filter: TaskStatusFilter) => void;
  onInspectReport: (reportId: string) => void;
  onPrintReport: (reportId: string) => void;
}

const PRIORITY_WEIGHT: Record<SeverityLevel, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function getDateRangeStartStr(period: PeriodKey, todayStr: string): string {
  if (period === 'today') return todayStr;
  const parts = todayStr.split('-').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return todayStr;
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (period === 'week') {
    dt.setUTCDate(dt.getUTCDate() - 6);
  } else {
    dt.setUTCDate(1);
  }
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getRecordDateStr(isoOrDate?: string): string {
  if (!isoOrDate) return '';
  const trimmed = isoOrDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getMakkahTodayDateStr(parsed);
  }
  return trimmed.slice(0, 10);
}

function getRemainingDueLabel(
  dueDate: string | undefined,
  todayStr: string,
  lang: Language
): { text: string; isOverdue: boolean; isToday: boolean } {
  const cleanDue = getRecordDateStr(dueDate);
  if (!cleanDue) {
    return {
      text: lang === 'ar' ? 'بدون موعد محدد' : 'No due date',
      isOverdue: false,
      isToday: false,
    };
  }
  const parseUtc = (s: string) => {
    const [y, m, d] = s.split('-').map((n) => Number.parseInt(n, 10));
    return Date.UTC(y, (m || 1) - 1, d || 1);
  };
  const diffDays = Math.round(
    (parseUtc(cleanDue) - parseUtc(todayStr)) / 86_400_000
  );
  if (diffDays < 0) {
    const abs = Math.abs(diffDays);
    return {
      text:
        lang === 'ar'
          ? `متأخرة منذ ${abs} ${abs === 1 ? 'يوم' : 'أيام'}`
          : `Overdue by ${abs}d`,
      isOverdue: true,
      isToday: false,
    };
  }
  if (diffDays === 0) {
    return {
      text: lang === 'ar' ? 'مستحقة اليوم' : 'Due today',
      isOverdue: false,
      isToday: true,
    };
  }
  return {
    text:
      lang === 'ar'
        ? `متبقي ${diffDays} ${diffDays === 1 ? 'يوم' : 'أيام'}`
        : `${diffDays}d remaining`,
    isOverdue: false,
    isToday: false,
  };
}

interface DevelopmentPoint {
  id: string;
  source: 'returned' | 'violation' | 'target_gap';
  severity: 'high' | 'medium' | 'info';
  title: string;
  detail: string;
  recommendation: string;
  meta?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmployeeDashboardView({
  lang,
  user,
  users,
  reports,
  tasks,
  adminMinutes,
  performanceAlerts,
  shiftAttendances = [],
  onNavigate,
  onOpenFilteredTasks,
  onInspectReport,
  onPrintReport,
}: EmployeeDashboardViewProps) {
  const isAr = lang === 'ar';
  const [period, setPeriod] = useState<PeriodKey>('month');
  const todayStr = getMakkahTodayDateStr();
  const rangeStartStr = useMemo(
    () => getDateRangeStartStr(period, todayStr),
    [period, todayStr]
  );

  // Strict defense-in-depth isolation: NEVER render any record not owned/assigned to `user`
  const myTasks = useMemo(
    () =>
      tasks.filter(
        (tk) =>
          tk.status !== 'cancelled' && isTaskAssignedToUser(tk, user)
      ),
    [tasks, user]
  );

  const myReports = useMemo(
    () =>
      reports.filter(
        (r) =>
          r.status !== 'cancelled' &&
          !r.cancelledAt &&
          !isIncidentInvestigationReport(r) &&
          matchesEmployeeIdentifier([r.createdById], user)
      ),
    [reports, user]
  );

  const myInspections = useMemo(
    () => myReports.filter((r) => r.category === 'inspection' && !r.workflowTrack),
    [myReports]
  );

  const myAdminMinutes = useMemo(
    () =>
      adminMinutes.filter(
        (m) =>
          m.status !== 'cancelled' &&
          m.approvalStage !== 'cancelled' &&
          !m.cancelledAt &&
          matchesEmployeeIdentifier([m.employeeId, m.employeeLoginId], user)
      ),
    [adminMinutes, user]
  );

  const myAlerts = useMemo(
    () =>
      performanceAlerts.filter((a) =>
        matchesEmployeeIdentifier([a.targetUserId, a.targetLoginId], user)
      ),
    [performanceAlerts, user]
  );

  // Locate today's automatic shift attendance confirmation for THIS employee only
  const autoAttendanceBannerInfo = useMemo(() => {
    if (!shiftAttendances || shiftAttendances.length === 0) return null;
    const hasExplicitShift = Boolean(user.assignedShift || user.defaultShift);
    const assignedShift = hasExplicitShift ? getEmployeeAssignedShift(user) : null;
    const validDates = new Set(
      [
        assignedShift ? getOperationalDateForShift(assignedShift) : '',
        getOperationalShiftDate(),
        todayStr,
      ].filter(Boolean)
    );

    for (const rec of shiftAttendances) {
      const recDate = String(rec?.date || '').trim();
      if (!validDates.has(recDate)) continue;
      if (assignedShift && rec.shift !== assignedShift) continue;

      const matchedEntry = (rec.entries || []).find(
        (entry) =>
          matchesAttendanceEntryUser(entry, user) && isAutoPresentEntry(entry)
      );
      if (!matchedEntry) continue;

      const schedule = SHIFT_SCHEDULE_BY_TYPE[rec.shift];
      const rawLabel = (matchedEntry.checkInTimeLabel || '').trim();
      const timeHHMM = /^\d{1,2}:\d{2}$/.test(rawLabel)
        ? rawLabel
        : matchedEntry.checkInAt
          ? formatMakkahTimestamp(matchedEntry.checkInAt, false)
          : matchedEntry.shiftFrom || schedule.from;

      return {
        shiftName: schedule.name,
        shiftNameEn: schedule.nameEn,
        timeHHMM,
      };
    }
    return null;
  }, [shiftAttendances, todayStr, user]);

  // ---------------------------------------------------------------------------
  // 1. INDIVIDUAL COMPLETION PERCENTAGE (Approval-Date Monthly Cycle + Auto Reset)
  // Employee report achievement is strictly calculated from APPROVAL DATE within
  // the selected period/active Makkah month, resetting automatically every month.
  // ---------------------------------------------------------------------------
  const activeMonthKey = getCurrentMonthKey();
  const monthlyResetMeta = useMemo(
    () => getMonthlyKpiResetMeta(activeMonthKey),
    [activeMonthKey]
  );

  const periodMetrics = useMemo(() => {
    const inPeriod = (dateStr: string) =>
      Boolean(dateStr) && dateStr >= rangeStartStr && dateStr <= todayStr;

    const inPeriodByApproval = (isoOrDate: string) => {
      if (!isoOrDate) return false;
      if (period === 'month') {
        return extractMonthKey(isoOrDate) === activeMonthKey;
      }
      return inPeriod(getRecordDateStr(isoOrDate));
    };

    const periodTasks = myTasks.filter((tk) => {
      const approvalIso = getTaskApprovalDateIso(tk);
      if (approvalIso) {
        return inPeriodByApproval(approvalIso);
      }
      const createdD = getRecordDateStr(tk.createdAt);
      const dueD = getRecordDateStr(tk.dueDate);
      return period === 'month'
        ? extractMonthKey(tk.createdAt) === activeMonthKey ||
            extractMonthKey(tk.dueDate) === activeMonthKey
        : inPeriod(createdD) || inPeriod(dueD);
    });

    const isApprovedTask = (tk: HseTask) =>
      Boolean(getTaskApprovalDateIso(tk));

    const isPendingReviewTask = (tk: HseTask) =>
      (tk.status === 'completed_by_staff' || tk.status === 'pending_supervisor') &&
      hasUserConfirmedTask(tk, user);

    // All employee reports (field reports + inspections) anchored to APPROVAL DATE when approved
    const periodAllReports = myReports.filter((r) => {
      const approvalIso = getReportApprovalDateIso(r);
      if (approvalIso) {
        return inPeriodByApproval(approvalIso);
      }
      return period === 'month'
        ? extractMonthKey(r.createdAt) === activeMonthKey
        : inPeriod(getRecordDateStr(r.createdAt));
    });

    const approvedReportsByDateCount = periodAllReports.filter((r) =>
      Boolean(getReportApprovalDateIso(r))
    ).length;

    const periodInspections = myInspections.filter((r) => {
      const approvalIso = getReportApprovalDateIso(r);
      if (approvalIso) {
        return inPeriodByApproval(approvalIso);
      }
      return period === 'month'
        ? extractMonthKey(r.createdAt) === activeMonthKey
        : inPeriod(getRecordDateStr(r.createdAt));
    });

    const isApprovedReport = (r: HseReport) =>
      Boolean(getReportApprovalDateIso(r));

    const approvedTasksCount = periodTasks.filter(isApprovedTask).length;
    const pendingReviewTasksCount = periodTasks.filter(isPendingReviewTask).length;
    const remainingTasksCount = Math.max(
      0,
      periodTasks.length - approvedTasksCount - pendingReviewTasksCount
    );

    const approvedInspectionsCount =
      periodInspections.filter(isApprovedReport).length;
    const pendingReviewReportsCount = periodAllReports.filter(
      (r) =>
        r.status === 'pending_supervisor' || r.status === 'pending_manager'
    ).length;
    const returnedReportsCount = periodAllReports.filter(
      (r) => r.status === 'open' || r.status === 'returned'
    ).length;

    const totalWorkItems = periodTasks.length + periodAllReports.length;
    const approvedWorkItems = approvedTasksCount + approvedReportsByDateCount;
    const pendingReviewWorkItems =
      pendingReviewTasksCount + pendingReviewReportsCount;
    const remainingWorkItems = remainingTasksCount + returnedReportsCount;

    const completionPct =
      totalWorkItems > 0
        ? Math.round((approvedWorkItems / totalWorkItems) * 100)
        : 0;

    return {
      totalWorkItems,
      approvedWorkItems,
      pendingReviewWorkItems,
      remainingWorkItems,
      completionPct,
      periodTasksCount: periodTasks.length,
      approvedTasksCount,
      periodInspectionsCount: periodInspections.length,
      approvedInspectionsCount,
      periodReportsCount: periodAllReports.length,
      approvedReportsByDateCount,
    };
  }, [
    activeMonthKey,
    myInspections,
    myReports,
    myTasks,
    period,
    rangeStartStr,
    todayStr,
    user,
  ]);

  // ---------------------------------------------------------------------------
  // 2. REMAINING TASKS & RETURNED ROUNDS (Sorted by Priority + Remaining Time)
  // ---------------------------------------------------------------------------
  const remainingWorkQueue = useMemo(() => {
    type QueueItem =
      | {
          kind: 'task';
          id: string;
          title: string;
          location: string;
          priority: SeverityLevel;
          dueDate: string;
          isReturned: boolean;
          returnNote: string;
          frequencyLabel: string;
          task: HseTask;
        }
      | {
          kind: 'report';
          id: string;
          title: string;
          location: string;
          priority: SeverityLevel;
          dueDate: string;
          isReturned: boolean;
          returnNote: string;
          category: HseReport['category'];
          report: HseReport;
        };

    const openTasks: QueueItem[] = myTasks
      .filter((tk) => isTaskOpenForUser(tk, user, users))
      .map((tk) => ({
        kind: 'task',
        id: tk.id,
        title: tk.title,
        location: `${isAr ? 'الطابق' : 'Floor'} ${tk.floor}${
          tk.area ? ` · ${localizeAreaLabel(lang, tk.area)}` : ''
        }`,
        priority: tk.priority,
        dueDate: tk.dueDate || getRecordDateStr(tk.createdAt),
        isReturned: tk.status === 'returned',
        returnNote: tk.supervisorNotes || '',
        frequencyLabel: getInspectionFrequencyLabel(
          inferTaskInspectionFrequency(tk)
        ),
        task: tk,
      }));

    const returnedReports: QueueItem[] = myReports
      .filter((r) => r.status === 'open' || r.status === 'returned')
      .map((r) => ({
        kind: 'report',
        id: r.id,
        title: r.title,
        location: `${isAr ? 'الطابق' : 'Floor'} ${r.floor}${
          r.area ? ` · ${localizeAreaLabel(lang, r.area)}` : ''
        }`,
        priority: r.severity,
        dueDate: getRecordDateStr(r.updatedAt || r.createdAt),
        isReturned: true,
        returnNote: r.supervisorNotes || '',
        category: r.category,
        report: r,
      }));

    const combined = [...openTasks, ...returnedReports];
    combined.sort((a, b) => {
      // Returned items requiring correction first, then priority, then soonest dueDate
      if (a.isReturned !== b.isReturned) return a.isReturned ? -1 : 1;
      const pDiff =
        (PRIORITY_WEIGHT[b.priority] || 1) - (PRIORITY_WEIGHT[a.priority] || 1);
      if (pDiff !== 0) return pDiff;
      return (a.dueDate || '9999-12-31').localeCompare(
        b.dueDate || '9999-12-31'
      );
    });
    return combined;
  }, [isAr, lang, myReports, myTasks, user, users]);

  // ---------------------------------------------------------------------------
  // 3. DISCIPLINE INDEX & INDIVIDUAL DEVELOPMENT / IMPROVEMENT POINTS
  // ---------------------------------------------------------------------------
  const totalDeductionPoints = useMemo(
    () =>
      myAdminMinutes.reduce(
        (sum, m) => sum + (Number.isFinite(m.deductionPoints) ? m.deductionPoints : 0),
        0
      ),
    [myAdminMinutes]
  );

  const disciplineIndex = Math.max(0, 100 - totalDeductionPoints);
  const pendingAckMinutesCount = myAdminMinutes.filter(
    (m) => m.approvalStage === 'pending_employee'
  ).length;

  const developmentPoints = useMemo<DevelopmentPoint[]>(() => {
    const items: DevelopmentPoint[] = [];

    // (أ) Returned Tasks & Inspections/Reports from Supervisor
    const returnedTasks = myTasks.filter((tk) => tk.status === 'returned');
    returnedTasks.slice(0, 3).forEach((tk) => {
      items.push({
        id: `ret-tk-${tk.id}`,
        source: 'returned',
        severity: 'high',
        title: isAr
          ? `مهمة معادة للتصحيح: ${tk.title}`
          : `Returned Task: ${tk.title}`,
        detail: tk.supervisorNotes?.trim()
          ? isAr
            ? `ملاحظة المشرف: «${tk.supervisorNotes.trim()}»`
            : `Supervisor note: "${tk.supervisorNotes.trim()}"`
          : isAr
            ? 'أُعيدت المهمة من المشرف لاستكمال التوثيق وإعادة الرفع.'
            : 'Task was returned by supervisor for completion and resubmission.',
        recommendation: isAr
          ? 'استوفِ ملاحظة المشرف بدقة وأرفق صورة واضحة للموقع قبل إعادة التأكيد.'
          : 'Address the supervisor note thoroughly and attach clear photo evidence before resubmitting.',
        meta: `${isAr ? 'الطابق' : 'Floor'} ${tk.floor}`,
        actionLabel: isAr ? 'تصحيح وإعادة رفع' : 'Fix & Resubmit',
        onAction: () =>
          onOpenFilteredTasks
            ? onOpenFilteredTasks('open')
            : onNavigate('tasks'),
      });
    });

    const returnedReports = myReports.filter(
      (r) => r.status === 'open' || r.status === 'returned'
    );
    returnedReports.slice(0, 3).forEach((r) => {
      items.push({
        id: `ret-rep-${r.id}`,
        source: 'returned',
        severity: 'high',
        title: isAr
          ? `تقرير/جولة معادة للمراجعة: ${r.title}`
          : `Returned Report/Round: ${r.title}`,
        detail: r.supervisorNotes?.trim()
          ? isAr
            ? `سبب الإعادة من المشرف: «${r.supervisorNotes.trim()}»`
            : `Supervisor return reason: "${r.supervisorNotes.trim()}"`
          : isAr
            ? 'أُعيد التقرير من مشرف الوردية لاستكمال البيانات المطلوبة.'
            : 'Report returned by shift supervisor for missing details.',
        recommendation: isAr
          ? 'راجع تفاصيل الموقع والإجراء الفوري المتخذ وأعد إرسال التقرير للاعتماد.'
          : 'Update location details and immediate action taken, then resubmit for approval.',
        meta: `${r.id} · ${isAr ? 'الطابق' : 'Floor'} ${r.floor}`,
        actionLabel: isAr ? 'فتح وتعديل التقرير' : 'Open & Edit',
        onAction: () => onNavigate('reports_archive'),
      });
    });

    // (ب) Administrative Violation Minutes & Call Center #13 No-Answer / Performance Alerts
    myAdminMinutes.slice(0, 4).forEach((m) => {
      const isCallCenterMissed =
        m.callCenterStatus === 'no_answer' ||
        m.violationType === 'call_center_no_response';
      items.push({
        id: `min-${m.id}`,
        source: 'violation',
        severity: m.deductionPoints >= 5 || isCallCenterMissed ? 'high' : 'medium',
        title: isAr
          ? `محضر إداري (${m.violationTypeLabelAr || 'مخالفة انضباطية'})`
          : `Administrative Minute (${m.violationTypeLabelAr})`,
        detail: isCallCenterMissed
          ? isAr
            ? `عدم الرد على كول سنتر السلامة (تحويلة 13) بتاريخ ${m.violationDate} — خصم ${m.deductionPoints} نقطة من مؤشر الانضباط.${m.summary ? ` (${m.summary})` : ''}`
            : `No answer to Safety Call Center (Ext. 13) on ${m.violationDate} — -${m.deductionPoints} discipline points.`
          : isAr
            ? `${m.summary || m.violationTypeLabelAr} — بتاريخ ${m.violationDate} (خصم ${m.deductionPoints} نقطة).`
            : `${m.summary || m.violationTypeLabelAr} — ${m.violationDate} (-${m.deductionPoints} pts).`,
        recommendation: isCallCenterMissed
          ? isAr
            ? 'احرص على بقاء جهاز الاتصال اللاسلكي وجوال القسم في وضع التنبيه الصوتي والرد الفوري على تحويلة السلامة (13) خلال الوردية.'
            : 'Keep radio and duty phone audible at all times and answer Safety Call Center (Ext. 13) promptly.'
          : isAr
            ? 'الالتزام الكامل بإجراءات السلامة المهنية ومعايير التوثيق الميداني لتفادي تكرار الخصم ورفع مؤشر الانضباط.'
            : 'Adhere strictly to HSE SOPs and field documentation standards to prevent recurrence and restore your discipline index.',
        meta:
          m.approvalStage === 'pending_employee'
            ? isAr
              ? 'بانتظار إقرارك وتوقيعك الإلكتروني'
              : 'Awaiting your acknowledgment'
            : `${m.id} · -${m.deductionPoints} ${isAr ? 'نقطة' : 'pts'}`,
        actionLabel:
          m.approvalStage === 'pending_employee'
            ? isAr
              ? 'مراجعة وإقرار المحضر'
              : 'Review & Acknowledge'
            : isAr
              ? 'عرض المحاضر'
              : 'View Minutes',
        onAction: () => onNavigate('admin_minutes'),
      });
    });

    myAlerts.slice(0, 2).forEach((al) => {
      items.push({
        id: `alt-${al.id}`,
        source: 'violation',
        severity: al.severity === 'formal_warning' ? 'high' : 'medium',
        title: isAr ? al.titleAr : al.titleEn,
        detail: al.description,
        recommendation: isAr
          ? 'راجع ملاحظات التنبيه وطبّق خطة التحسين المطلوبة خلال الورديات القادمة لرفع التقييم الشهري.'
          : 'Review the alert notes and apply the improvement steps in upcoming shifts.',
        meta: al.incidentDate,
      });
    });

    // (ج) Weakest Performance Areas vs. Individual Target
    const overdueTasksCount = myTasks.filter((tk) => {
      if (!isTaskOpenForUser(tk, user, users)) return false;
      return getRemainingDueLabel(tk.dueDate, todayStr, lang).isOverdue;
    }).length;

    if (overdueTasksCount > 0) {
      items.push({
        id: 'gap-overdue',
        source: 'target_gap',
        severity: 'high',
        title: isAr
          ? `تأخر في إغلاق (${overdueTasksCount}) مهمة عن موعدها المحدد`
          : `${overdueTasksCount} Overdue Task(s) Past Due Date`,
        detail: isAr
          ? 'تجاوز الموعد المستهدف للمهام المسندة يؤثر مباشرة على مؤشر سرعة الاستجابة ونسبة الإنجاز الفردي.'
          : 'Tasks past their due date directly impact your response speed and completion percentage.',
        recommendation: isAr
          ? 'ابدأ بالمهام المتأخرة ذات الأولوية العالية فور بدء الوردية وأرفق التوثيق المطلوب لإغلاقها اليوم.'
          : 'Prioritize overdue high-severity tasks at the start of your shift and submit evidence today.',
        actionLabel: isAr ? 'فتح المهام المتأخرة' : 'Open Overdue Tasks',
        onAction: () =>
          onOpenFilteredTasks
            ? onOpenFilteredTasks('open')
            : onNavigate('tasks'),
      });
    }

    const reportsMissingPhotos = myReports.filter(
      (r) => !Array.isArray(r.photos) || r.photos.length === 0
    ).length;
    if (myReports.length >= 2 && reportsMissingPhotos > 0) {
      const photoCoveragePct = Math.round(
        ((myReports.length - reportsMissingPhotos) / myReports.length) * 100
      );
      if (photoCoveragePct < 85) {
        items.push({
          id: 'gap-photos',
          source: 'target_gap',
          severity: 'medium',
          title: isAr
            ? `اكتمال التوثيق المصوّر (${photoCoveragePct}% — أقل من المستهدف 85%)`
            : `Photo Documentation Rate (${photoCoveragePct}% vs. 85% target)`,
          detail: isAr
            ? `يوجد (${reportsMissingPhotos}) بلاغ أو جولة مرفوعة بدون صور ميدانية داعمة.`
            : `${reportsMissingPhotos} submitted report(s)/round(s) have no supporting field photos.`,
          recommendation: isAr
            ? 'احرص على التقاط صورة واضحة لكل ملاحظة أو إجراء فوري عند رفع البلاغات والجولات لتسريع اعتماد المشرف.'
            : 'Attach clear photos for every finding and corrective action to speed up supervisor approval.',
          actionLabel: isAr ? 'رفع جولة موثّقة' : 'Start Documented Round',
          onAction: () => onNavigate('inspections'),
        });
      }
    }

    if (
      periodMetrics.totalWorkItems > 0 &&
      periodMetrics.completionPct < 85
    ) {
      items.push({
        id: 'gap-completion',
        source: 'target_gap',
        severity: periodMetrics.completionPct < 60 ? 'high' : 'medium',
        title: isAr
          ? `نسبة الإنجاز الفردي (${periodMetrics.completionPct}%) أقل من المستهدف (85%)`
          : `Individual Completion (${periodMetrics.completionPct}%) Below 85% Target`,
        detail: isAr
          ? `تم اعتماد ${periodMetrics.approvedWorkItems} من أصل ${periodMetrics.totalWorkItems} مهمة وجولة في الفترة المحددة.`
          : `${periodMetrics.approvedWorkItems} of ${periodMetrics.totalWorkItems} assigned items approved in the selected period.`,
        recommendation: isAr
          ? 'استكمل المهام المتبقية في القائمة أعلاه وتابع اعتماد المهام المرفوعة مع مشرف الوردية.'
          : 'Complete the remaining items in your queue and follow up on pending supervisor reviews.',
        actionLabel: isAr ? 'استعراض المهام المتبقية' : 'View Remaining Tasks',
        onAction: () =>
          onOpenFilteredTasks
            ? onOpenFilteredTasks('open')
            : onNavigate('tasks'),
      });
    }

    return items;
  }, [
    isAr,
    lang,
    myAdminMinutes,
    myAlerts,
    myReports,
    myTasks,
    onNavigate,
    onOpenFilteredTasks,
    periodMetrics.approvedWorkItems,
    periodMetrics.completionPct,
    periodMetrics.totalWorkItems,
    todayStr,
    user,
    users,
  ]);

  const periodLabels: Record<PeriodKey, { ar: string; en: string }> = {
    today: { ar: 'اليوم', en: 'Today' },
    week: { ar: 'الأسبوع', en: 'This Week' },
    month: { ar: 'الشهر', en: 'This Month' },
  };

  const progressBarColor =
    periodMetrics.completionPct >= 85
      ? 'bg-[#16A34A]'
      : periodMetrics.completionPct >= 60
        ? 'bg-amber-500'
        : 'bg-rose-600';

  return (
    <div className="space-y-6">
      {/* Automatic Attendance Banner */}
      {autoAttendanceBannerInfo && (
        <div
          role="status"
          aria-live="polite"
          className="bg-[#EEFBF2] border border-[#4ADE80] rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 flex items-center gap-3 text-[#14532D]"
        >
          <div className="w-8 h-8 rounded-xl bg-[#16A34A] text-white flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <p className="text-xs sm:text-sm font-extrabold leading-relaxed">
            {isAr ? (
              <>
                <span>
                  تم تسجيل حضورك آلياً في {autoAttendanceBannerInfo.shiftName} —
                  الساعة{' '}
                </span>
                <span
                  dir="ltr"
                  className="inline-block font-mono-tabular font-black"
                >
                  {autoAttendanceBannerInfo.timeHHMM}
                </span>
              </>
            ) : (
              <>
                <span>
                  Your attendance was automatically recorded in{' '}
                  {autoAttendanceBannerInfo.shiftNameEn} —{' '}
                </span>
                <span
                  dir="ltr"
                  className="inline-block font-mono-tabular font-black"
                >
                  {autoAttendanceBannerInfo.timeHHMM}
                </span>
              </>
            )}
          </p>
        </div>
      )}

      {/* Personal Workspace Header Banner (Strict Individual Track) */}
      <div className="bg-[#3B443B] text-white rounded-2xl p-5 sm:p-6 border border-[#2E362E]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-[#4ADE80] text-xs font-extrabold tracking-wide">
              {getUserRoleLabel(lang, user)} ·{' '}
              <span dir="ltr" className="font-mono-tabular">
                #{user.loginId}
              </span>
            </p>
            <h1 className="text-xl sm:text-2xl font-black mt-1 tracking-tight">
              {isAr ? `أهلاً بك، ${user.name}` : `Welcome, ${user.name}`}
            </h1>
            <p className="text-white/75 text-xs sm:text-sm mt-1">
              {isAr
                ? 'مساحتك الشخصية المعزولة لمتابعة إنجازك الفردي، مهامك المتبقية، ونقاط التطوير اليومية.'
                : 'Your private workspace for personal completion metrics, assigned tasks, and development points.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('inspections')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs sm:text-sm font-black transition cursor-pointer"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>{isAr ? 'بدء جولة تفتيش' : 'Start Inspection'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>{isAr ? 'رفع بلاغ ميداني' : 'Submit Report'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tasks')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs sm:text-sm font-bold transition cursor-pointer"
            >
              <ListTodo className="w-4 h-4" />
              <span>
                {isAr
                  ? `مهامي (${remainingWorkQueue.length})`
                  : `My Tasks (${remainingWorkQueue.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Pending Admin Minute Employee Acknowledgment Callout */}
      {pendingAckMinutesCount > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <FileWarning className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-black text-amber-950">
                {isAr
                  ? `لديك (${pendingAckMinutesCount}) محضر إداري بانتظار إقرارك وتوقيعك الإلكتروني`
                  : `You have ${pendingAckMinutesCount} administrative minute(s) awaiting your signature`}
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                {isAr
                  ? 'يرجى الاطلاع على التفاصيل وإضافة تعليقك والتوقيع لاستكمال المسار الإداري.'
                  : 'Please review details, add your response note, and sign to complete the workflow.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('admin_minutes')}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold transition shrink-0 cursor-pointer"
          >
            {isAr ? 'مراجعة وإقرار الآن' : 'Review Now'}
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION: أدائي وإنجازي الفردي (MY INDIVIDUAL PERFORMANCE)               */}
      {/* ===================================================================== */}
      <section className="space-y-5" aria-labelledby="my-performance-heading">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2
              id="my-performance-heading"
              className="text-lg font-black text-[#1E251E] flex items-center gap-2"
            >
              <Target className="w-5 h-5 text-[#16A34A]" />
              <span>
                {isAr ? 'أدائي وإنجازي الفردي' : 'My Individual Performance'}
              </span>
            </h2>
            <p className="text-xs text-[#6B766B] mt-0.5">
              {isAr
                ? `يُحتسب إنجازك بناءً على تاريخ اعتماد البلاغات والمهام خلال ${formatMonthLabel(activeMonthKey, 'ar')} · يتصفّر العداد تلقائياً في ${monthlyResetMeta.nextResetDateStr}`
                : `Calculated by report & task approval date in ${formatMonthLabel(activeMonthKey, 'en')} · Auto-resets on ${monthlyResetMeta.nextResetDateStr}`}
            </p>
          </div>

          {/* Period Switcher: Today / Week / Month */}
          <div
            role="tablist"
            aria-label={isAr ? 'الفترة الزمنية للإنجاز' : 'Performance period'}
            className="inline-flex items-center bg-[#EEF2EE] p-1 rounded-xl border border-[#D8DFD8] self-start sm:self-auto"
          >
            {(['today', 'week', 'month'] as PeriodKey[]).map((key) => {
              const active = period === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPeriod(key)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    active
                      ? 'bg-[#3B443B] text-white'
                      : 'text-[#4B554B] hover:text-[#1E251E]'
                  }`}
                >
                  {isAr ? periodLabels[key].ar : periodLabels[key].en}
                </button>
              );
            })}
          </div>
        </div>

        {/* UNIT 1: Accurate Individual Completion % + Discipline Index */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 bg-white rounded-2xl border border-[#DCE3DC] p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-extrabold text-[#5E6A5E]">
                  {isAr
                    ? `مؤشر نسبة الإنجاز الفردي (${periodLabels[period].ar})`
                    : `Individual Completion Rate (${periodLabels[period].en})`}
                </p>
                <div className="flex items-baseline gap-3 mt-2">
                  <span className="text-4xl font-black text-[#1E251E] font-mono-tabular">
                    {periodMetrics.completionPct}%
                  </span>
                  <span className="text-sm font-bold text-[#4B554B]">
                    {periodMetrics.totalWorkItems > 0
                      ? isAr
                        ? `أُنجز واعتُمد ${periodMetrics.approvedWorkItems} من أصل ${periodMetrics.totalWorkItems} مهمة/جولة`
                        : `${periodMetrics.approvedWorkItems} of ${periodMetrics.totalWorkItems} tasks/rounds approved`
                      : isAr
                        ? 'لا توجد مهام أو جولات مجدولة خلال هذه الفترة'
                        : 'No tasks or rounds recorded in this period'}
                  </span>
                </div>
              </div>

              <div className="text-xs font-bold text-[#4B554B] bg-[#F4F7F4] border border-[#DCE3DC] rounded-xl px-3.5 py-2">
                {isAr ? 'المستهدف الفردي: ' : 'Target: '}
                <span className="font-mono-tabular font-black text-[#16A34A]">
                  85%
                </span>
              </div>
            </div>

            {/* Crisp Visual Progress Bar */}
            <div className="mt-4">
              <div className="h-3 w-full rounded-full bg-[#E8EFE8] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${progressBarColor}`}
                  style={{ width: `${Math.min(100, Math.max(0, periodMetrics.completionPct))}%` }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#4B554B]">
                <span className="font-bold">
                  <strong className="text-[#16A34A] font-mono-tabular">
                    {periodMetrics.approvedWorkItems}
                  </strong>{' '}
                  {isAr ? 'معتمدة ومنجزة' : 'Approved'}
                </span>
                <span className="text-[#CBD5CB]">·</span>
                <span className="font-bold">
                  <strong className="text-amber-600 font-mono-tabular">
                    {periodMetrics.pendingReviewWorkItems}
                  </strong>{' '}
                  {isAr ? 'بانتظار اعتماد المشرف' : 'Pending Review'}
                </span>
                <span className="text-[#CBD5CB]">·</span>
                <span className="font-bold">
                  <strong className="text-rose-600 font-mono-tabular">
                    {periodMetrics.remainingWorkItems}
                  </strong>{' '}
                  {isAr ? 'متبقية أو معادة للتصحيح' : 'Remaining / Returned'}
                </span>
              </div>
            </div>

            {/* Sub-breakdown: Tasks vs Inspections */}
            <div className="mt-4 pt-4 border-t border-[#E6ECE6] grid grid-cols-2 gap-3">
              <div className="bg-[#F8FAF8] rounded-xl p-3 border border-[#E6ECE6]">
                <p className="text-[11px] font-bold text-[#5E6A5E]">
                  {isAr ? 'المهام المسندة المعتمدة' : 'Approved Assigned Tasks'}
                </p>
                <p className="text-lg font-black text-[#1E251E] font-mono-tabular mt-0.5">
                  {periodMetrics.approvedTasksCount}
                  <span className="text-xs font-bold text-[#6B766B]">
                    {' '}
                    / {periodMetrics.periodTasksCount}
                  </span>
                </p>
              </div>
              <div className="bg-[#F8FAF8] rounded-xl p-3 border border-[#E6ECE6]">
                <p className="text-[11px] font-bold text-[#5E6A5E]">
                  {isAr ? 'جولات التفتيش المعتمدة' : 'Approved Inspections'}
                </p>
                <p className="text-lg font-black text-[#1E251E] font-mono-tabular mt-0.5">
                  {periodMetrics.approvedInspectionsCount}
                  <span className="text-xs font-bold text-[#6B766B]">
                    {' '}
                    / {periodMetrics.periodInspectionsCount}
                  </span>
                </p>
              </div>
            </div>
          </div>

          {/* Discipline Index & Personal Status Card */}
          <div className="lg:col-span-4 bg-white rounded-2xl border border-[#DCE3DC] p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-[#5E6A5E]">
                  {isAr ? 'مؤشر الانضباط الفردي' : 'Personal Discipline Index'}
                </p>
                <ShieldCheck
                  className={`w-5 h-5 ${
                    disciplineIndex >= 90
                      ? 'text-[#16A34A]'
                      : disciplineIndex >= 75
                        ? 'text-amber-600'
                        : 'text-rose-600'
                  }`}
                />
              </div>
              <div className="flex items-baseline gap-2 mt-2">
                <span className="text-4xl font-black text-[#1E251E] font-mono-tabular">
                  {disciplineIndex}
                </span>
                <span className="text-sm font-bold text-[#6B766B] font-mono-tabular">
                  / 100
                </span>
              </div>
              <p className="text-xs text-[#5E6A5E] mt-1.5 leading-relaxed">
                {myAdminMinutes.length === 0
                  ? isAr
                    ? 'سجلّك الانضباطي نظيف تماماً — لا توجد محاضر مخالفات مسجّلة.'
                    : 'Clean discipline record — zero administrative minutes.'
                  : isAr
                    ? `إجمالي المحاضر: ${myAdminMinutes.length} · إجمالي الخصم: -${totalDeductionPoints} نقطة`
                    : `Total minutes: ${myAdminMinutes.length} · Deductions: -${totalDeductionPoints} pts`}
              </p>
            </div>

            <div className="pt-3 border-t border-[#E6ECE6] flex items-center justify-between text-xs">
              <span className="font-bold text-[#4B554B]">
                {isAr ? 'إجمالي بلاغاتي وجولاتي' : 'My Total Submissions'}
              </span>
              <span className="font-mono-tabular font-black text-[#1E251E]">
                {myReports.length}
              </span>
            </div>
          </div>
        </div>

        {/* UNIT 2 & UNIT 3 SIDE-BY-SIDE ON LARGE SCREENS */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* UNIT 2: Remaining Tasks & Rounds Queue */}
          <div className="xl:col-span-7 bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#E6ECE6] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-[#1E251E] flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#16A34A]" />
                  <span>
                    {isAr
                      ? 'قائمة المهام والجولات المتبقية'
                      : 'Remaining Tasks & Rounds'}
                  </span>
                </h3>
                <p className="text-[11px] text-[#6B766B] mt-0.5">
                  {isAr
                    ? 'مرتبة تلقائياً حسب الأولوية، المعادة للتصحيح، والوقت المتبقي'
                    : 'Ordered by supervisor returns, priority, and remaining time'}
                </p>
              </div>
              <span className="text-xs font-mono-tabular font-black text-[#1E251E] bg-[#EEF2EE] px-2.5 py-1 rounded-lg">
                {remainingWorkQueue.length}
              </span>
            </div>

            {remainingWorkQueue.length === 0 ? (
              <div className="p-8 text-center flex-1 flex flex-col items-center justify-center">
                <CheckCircle2 className="w-10 h-10 text-[#16A34A] mb-2" />
                <p className="text-sm font-black text-[#1E251E]">
                  {isAr
                    ? 'أحسنت! جميع مهامك وجولاتك الحالية مكتملة'
                    : 'Great job! All your current tasks and rounds are complete'}
                </p>
                <p className="text-xs text-[#6B766B] mt-1">
                  {isAr
                    ? 'يمكنك البدء بجولة تفتيش وقائية جديدة أو توثيق بلاغ ميداني.'
                    : 'You can start a proactive inspection round or submit a field report.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E6ECE6]">
                {remainingWorkQueue.map((item) => {
                  const dueInfo = getRemainingDueLabel(
                    item.dueDate,
                    todayStr,
                    lang
                  );
                  return (
                    <div
                      key={`${item.kind}-${item.id}`}
                      className={`p-4 sm:px-5 transition ${
                        item.isReturned
                          ? 'bg-amber-50/60'
                          : 'hover:bg-[#F8FAF8]'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono-tabular font-bold text-[#5E6A5E]">
                              {item.id}
                            </span>
                            <span className="text-[#CBD5CB]">·</span>
                            <SeverityIndicator
                              lang={lang}
                              level={item.priority}
                            />
                            {item.isReturned && (
                              <>
                                <span className="text-[#CBD5CB]">·</span>
                                <span className="inline-flex items-center gap-1 text-amber-800 font-black">
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  {isAr
                                    ? 'معاد من المشرف للتصحيح'
                                    : 'Returned for Correction'}
                                </span>
                              </>
                            )}
                          </div>

                          <p className="text-sm font-black text-[#1E251E] leading-snug">
                            {item.title}
                          </p>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5E6A5E]">
                            <span>{item.location}</span>
                            {item.kind === 'task' && item.frequencyLabel && (
                              <>
                                <span className="text-[#CBD5CB]">·</span>
                                <span>{item.frequencyLabel}</span>
                              </>
                            )}
                            <span className="text-[#CBD5CB]">·</span>
                            <span
                              className={`inline-flex items-center gap-1 font-bold ${
                                dueInfo.isOverdue
                                  ? 'text-rose-600'
                                  : dueInfo.isToday
                                    ? 'text-amber-700'
                                    : 'text-[#4B554B]'
                              }`}
                            >
                              <Clock className="w-3.5 h-3.5" />
                              {dueInfo.text}
                            </span>
                          </div>

                          {item.isReturned && item.returnNote.trim() && (
                            <div className="mt-2 rounded-xl bg-amber-100/80 border border-amber-300 px-3 py-2 text-xs text-amber-950 font-semibold">
                              <span className="font-black">
                                {isAr ? 'ملاحظة المشرف: ' : 'Supervisor Note: '}
                              </span>
                              {item.returnNote.trim()}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (item.kind === 'task') {
                              if (onOpenFilteredTasks) {
                                onOpenFilteredTasks('open');
                              } else {
                                onNavigate('tasks');
                              }
                            } else {
                              onNavigate('reports_archive');
                            }
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold transition shrink-0 cursor-pointer"
                        >
                          <span>
                            {item.isReturned
                              ? isAr
                                ? 'تصحيح وإعادة الرفع'
                                : 'Fix & Resubmit'
                              : isAr
                                ? 'بدء التنفيذ / رفع التقرير'
                                : 'Start / Submit Report'}
                          </span>
                          <ArrowUpLeft className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* UNIT 3: Individual Development & Improvement Points */}
          <div className="xl:col-span-5 bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-[#E6ECE6] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-[#1E251E] flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#16A34A]" />
                  <span>
                    {isAr
                      ? 'نقاط التطوير والتحسين الفردية'
                      : 'Individual Development Points'}
                  </span>
                </h3>
                <p className="text-[11px] text-[#6B766B] mt-0.5">
                  {isAr
                    ? 'مستخلصة تلقائياً من الملاحظات المعادة، المحاضر الإدارية، والمستهدف الفردي'
                    : 'Auto-generated from returned items, admin minutes, and target gaps'}
                </p>
              </div>
              <span className="text-xs font-mono-tabular font-black text-[#1E251E] bg-[#EEF2EE] px-2.5 py-1 rounded-lg">
                {developmentPoints.length}
              </span>
            </div>

            {developmentPoints.length === 0 ? (
              <div className="p-8 text-center flex-1 flex flex-col items-center justify-center">
                <Sparkles className="w-10 h-10 text-[#16A34A] mb-2" />
                <p className="text-sm font-black text-[#1E251E]">
                  {isAr
                    ? 'أداء منضبط ومطابق للمستهدف!'
                    : 'Consistent performance meeting all targets!'}
                </p>
                <p className="text-xs text-[#6B766B] mt-1 max-w-xs">
                  {isAr
                    ? 'لا توجد مهام معادة أو محاضر مخالفات أو فجوات أداء مسجلة بحقك حالياً. استمر على هذا المستوى.'
                    : 'No returned tasks, administrative minutes, or target gaps recorded.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E6ECE6]">
                {developmentPoints.map((pt) => {
                  const IconComp =
                    pt.source === 'returned'
                      ? RotateCcw
                      : pt.source === 'violation'
                        ? PhoneMissed
                        : AlertTriangle;
                  const iconTone =
                    pt.severity === 'high'
                      ? 'text-rose-600 bg-rose-50'
                      : 'text-amber-700 bg-amber-50';
                  return (
                    <div key={pt.id} className="p-4 sm:px-5 space-y-2">
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${iconTone}`}
                        >
                          <IconComp className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs sm:text-sm font-black text-[#1E251E]">
                              {pt.title}
                            </p>
                            {pt.meta && (
                              <span className="text-[11px] font-bold text-[#5E6A5E]">
                                {pt.meta}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#4B554B] mt-1 leading-relaxed">
                            {pt.detail}
                          </p>
                          <div className="mt-2 rounded-xl bg-[#F4F8F4] border border-[#DCE5DC] px-3 py-2 text-xs text-[#1E3A1E]">
                            <span className="font-black">
                              {isAr ? 'التوصية العملية: ' : 'Actionable Tip: '}
                            </span>
                            {pt.recommendation}
                          </div>
                          {pt.actionLabel && pt.onAction && (
                            <button
                              type="button"
                              onClick={pt.onAction}
                              className="mt-2 text-xs font-extrabold text-[#15803D] hover:text-[#166534] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>{pt.actionLabel}</span>
                              <ArrowUpLeft className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Personal Recent Submissions Table (Strictly Own Reports & Inspections) */}
      <section className="bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6ECE6] flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-black text-[#1E251E] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#3B443B]" />
              <span>
                {isAr
                  ? 'أحدث بلاغاتي وجولاتي الشخصية'
                  : 'My Recent Reports & Inspections'}
              </span>
            </h3>
            <p className="text-[11px] text-[#6B766B] mt-0.5">
              {isAr
                ? 'تعرض هذه القائمة السجلات المرفوعة من حسابك فقط'
                : 'Strictly scoped to records submitted by your account'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports_archive')}
            className="text-xs font-extrabold text-[#3B443B] hover:text-[#16A34A] transition cursor-pointer"
          >
            {isAr ? 'فتح سجلي الكامل' : 'View All My Records'}
          </button>
        </div>

        {myReports.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#6B766B]">
            {isAr
              ? 'لم تقم برفع أي بلاغات أو جولات تفتيش بعد.'
              : 'No reports or inspections submitted yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-[#F6F8F6] text-[#4B554B] border-b border-[#E6ECE6]">
                <tr>
                  <th className="text-start font-extrabold px-4 py-3">
                    {isAr ? 'المرجع والعنوان' : 'ID & Title'}
                  </th>
                  <th className="text-start font-extrabold px-4 py-3">
                    {isAr ? 'الموقع' : 'Location'}
                  </th>
                  <th className="text-start font-extrabold px-4 py-3">
                    {isAr ? 'الخطورة' : 'Severity'}
                  </th>
                  <th className="text-start font-extrabold px-4 py-3">
                    {isAr ? 'الحالة' : 'Status'}
                  </th>
                  <th className="text-end font-extrabold px-4 py-3">
                    {isAr ? 'إجراء' : 'Action'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1ED]">
                {myReports.slice(0, 6).map((r) => (
                  <tr key={r.id} className="hover:bg-[#F9FBF9]">
                    <td className="px-4 py-3">
                      <p className="font-bold text-[#1E251E] line-clamp-1">
                        {r.title}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-[#6B766B]">
                        {r.id} · {getRecordDateStr(r.createdAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4B554B]">
                      {isAr ? 'طابق' : 'Fl.'} {r.floor}
                      {r.area ? ` · ${localizeAreaLabel(lang, r.area)}` : ''}
                    </td>
                    <td className="px-4 py-3">
                      <SeverityIndicator lang={lang} level={r.severity} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator lang={lang} status={r.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectReport(r.id)}
                          className="p-1.5 rounded-lg border border-[#D8DFD8] hover:bg-[#EEF2EE] text-[#3B443B] cursor-pointer"
                          title={isAr ? 'معاينة' : 'Preview'}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintReport(r.id)}
                          className="p-1.5 rounded-lg border border-[#D8DFD8] hover:bg-[#EEF2EE] text-[#3B443B] cursor-pointer"
                          title={isAr ? 'طباعة' : 'Print'}
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
