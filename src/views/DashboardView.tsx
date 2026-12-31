import { Suspense, lazy, useMemo } from 'react';
import {
  CheckCircle2,
  Eye,
  FileCheck2,
  HardHat,
  HeartPulse,
  ListTodo,
} from 'lucide-react';
import { getUserRoleLabel, localizeAreaLabel } from '../i18n';
import {
  type ActiveWorkRecord,
  type AdminViolationMinute,
  type HseReport,
  type HseTask,
  type Language,
  type MedicalCase,
  type PerformanceAlert,
  type RouteId,
  type ShiftAttendanceRecord,
  type SupervisorDailyReport,
  type UserAccount,
} from '../types';
import {
  isAutoPresentEntry,
  matchesAttendanceEntryUser,
} from '../utils/attendanceHelpers';
import {
  SHIFT_SCHEDULE_BY_TYPE,
  formatMakkahTimestamp,
  getEmployeeAssignedShift,
  getMakkahTodayDateStr,
  getOperationalDateForShift,
  getOperationalShiftDate,
} from '../utils/makkahTime';
import { hasSupervisorRole, isSystemAdmin } from '../utils/permissions';
import {
  countReportsAwaitingManagerApproval,
  getSupervisorPendingReviewSummary,
  isDirectSupervisorApprovedRoutineReport,
} from '../utils/supervisorReview';
import {
  getTaskConfirmationProgress,
  isTaskOpenForUser,
} from '../utils/taskConfirmations';
import { SeverityIndicator, StatusIndicator } from '../components/StatusIndicator';
import type { FinalReportApprovalFilter } from './FinalReportsView';
import type { TaskStatusFilter } from './TasksView';

const EmployeeDashboardView = lazy(() =>
  import('./EmployeeDashboardView').then((m) => ({
    default: m.EmployeeDashboardView,
  }))
);
const ManagerSupervisionDashboard = lazy(() =>
  import('./ManagerSupervisionDashboard').then((m) => ({
    default: m.ManagerSupervisionDashboard,
  }))
);

function DashboardChunkFallback() {
  return (
    <div className="min-h-[240px] flex items-center justify-center">
      <div className="w-7 h-7 rounded-full border-2 border-[#D8DFD8] border-t-[#3B443B] animate-spin" />
    </div>
  );
}

interface DashboardViewProps {
  lang: Language;
  user: UserAccount;
  users: UserAccount[];
  floors: string[];
  reports: HseReport[];
  tasks: HseTask[];
  medicalCases?: MedicalCase[];
  dailyReports?: SupervisorDailyReport[];
  shiftAttendances?: ShiftAttendanceRecord[];
  adminMinutes?: AdminViolationMinute[];
  performanceAlerts?: PerformanceAlert[];
  openActiveWorks?: ActiveWorkRecord[];
  onNavigate: (route: RouteId) => void;
  onOpenFilteredTasks?: (filter: TaskStatusFilter) => void;
  onOpenFinalReports?: (filter: FinalReportApprovalFilter) => void;
  onOpenAdminMinutes?: () => void;
  onOpenCriticalReports?: () => void;
  onAssignFloorTask?: (floor: string, zoneLabel?: string) => void;
  onInspectReport: (reportId: string) => void;
  onPrintReport: (reportId: string) => void;
}

export function DashboardView({
  lang,
  user,
  users,
  floors,
  reports,
  tasks,
  medicalCases = [],
  dailyReports = [],
  shiftAttendances = [],
  adminMinutes = [],
  performanceAlerts = [],
  openActiveWorks = [],
  onNavigate,
  onOpenFilteredTasks,
  onOpenFinalReports,
  onOpenAdminMinutes,
  onOpenCriticalReports,
  onAssignFloorTask,
  onInspectReport,
  onPrintReport,
}: DashboardViewProps) {
  const isAdmin = isSystemAdmin(user);
  const isSupervisor = !isAdmin && hasSupervisorRole(user);

  // Locate today's automatic shift attendance confirmation for the logged-in employee
  const autoAttendanceBannerInfo = useMemo(() => {
    if (!isSupervisor) return null;
    if (!shiftAttendances || shiftAttendances.length === 0) return null;
    const hasExplicitShift = Boolean(user.assignedShift || user.defaultShift);
    const assignedShift = hasExplicitShift ? getEmployeeAssignedShift(user) : null;
    const validDates = new Set(
      [
        assignedShift ? getOperationalDateForShift(assignedShift) : '',
        getOperationalShiftDate(),
        getMakkahTodayDateStr(),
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
  }, [isSupervisor, shiftAttendances, user]);

  const supervisorMetrics = useMemo(() => {
    if (!isSupervisor) return null;
    const supervisorPending = getSupervisorPendingReviewSummary({
      reports,
      tasks,
      dailyReports,
      users,
    });
    const pendingQueue = supervisorPending.pendingReports;
    const pendingReportsAndDailyCount =
      supervisorPending.pendingReportsCount +
      supervisorPending.pendingDailyReportsCount;
    const pendingTasksCount = supervisorPending.pendingTasksCount;
    const totalPendingReviewCount = supervisorPending.totalPendingCount;
    const openFieldTasks = tasks.filter((tk) => tk.status === 'open').length;
    const mySupervisorOpenTasks = tasks.filter((tk) =>
      isTaskOpenForUser(tk, user, users)
    );
    const escalatedReports = countReportsAwaitingManagerApproval(reports);

    return {
      supervisorPending,
      pendingQueue,
      pendingReportsAndDailyCount,
      pendingTasksCount,
      totalPendingReviewCount,
      openFieldTasks,
      mySupervisorOpenTasks,
      escalatedReports,
    };
  }, [isSupervisor, reports, tasks, dailyReports, users, user]);

  const renderAutoAttendanceBanner = () => {
    if (!autoAttendanceBannerInfo) return null;
    return (
      <div
        role="status"
        aria-live="polite"
        className="bg-[#EEFBF2] border border-[#4ADE80] rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 shadow-xs flex items-center gap-3 text-[#14532D]"
      >
        <div className="w-8 h-8 rounded-xl bg-[#16A34A] text-white flex items-center justify-center shrink-0 shadow-xs">
          <CheckCircle2 className="w-5 h-5" />
        </div>
        <p className="text-xs sm:text-sm font-extrabold leading-relaxed">
          {lang === 'ar' ? (
            <>
              <span>
                تم تسجيل حضورك آلياً في {autoAttendanceBannerInfo.shiftName} — الساعة{' '}
              </span>
              <span dir="ltr" className="inline-block font-mono-tabular font-black">
                {autoAttendanceBannerInfo.timeHHMM}
              </span>
            </>
          ) : (
            <>
              <span>
                Your attendance was automatically recorded in{' '}
                {autoAttendanceBannerInfo.shiftNameEn} —{' '}
              </span>
              <span dir="ltr" className="inline-block font-mono-tabular font-black">
                {autoAttendanceBannerInfo.timeHHMM}
              </span>
            </>
          )}
        </p>
      </div>
    );
  };

  const renderActiveWorksAlertBanner = () => {
    if (!openActiveWorks || openActiveWorks.length === 0) return null;
    return (
      <div
        role="status"
        className="rounded-2xl bg-[#EEFBF2] border border-[#86EFAC] px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#15803D] text-white flex items-center justify-center shrink-0">
            <HardHat className="w-5 h-5" />
          </div>
          <p className="text-xs sm:text-sm font-extrabold text-[#1B241D] leading-snug">
            تنبيه للوردية القادمة: يوجد ({openActiveWorks.length}) عمل قائم تحت المتابعة
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('active_works')}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#47524A] hover:bg-[#364038] text-white text-xs font-extrabold transition cursor-pointer shrink-0"
        >
          <span>فتح الأعمال الجارية</span>
        </button>
      </div>
    );
  };

  // -------------------------------------------------------------------------
  // 1. SAFETY MANAGER & DEPUTY MANAGER — FULL HOTEL SUPERVISION DASHBOARD
  // -------------------------------------------------------------------------
  if (isAdmin) {
    return (
      <div className="space-y-5">
        {renderActiveWorksAlertBanner()}
        <Suspense fallback={<DashboardChunkFallback />}>
          <ManagerSupervisionDashboard
            lang={lang}
            user={user}
            users={users}
            floors={floors}
            reports={reports}
            tasks={tasks}
            medicalCases={medicalCases}
            dailyReports={dailyReports}
            shiftAttendances={shiftAttendances}
            adminMinutes={adminMinutes}
            performanceAlerts={performanceAlerts}
            onNavigate={onNavigate}
            onOpenFilteredTasks={onOpenFilteredTasks}
            onOpenFinalReports={onOpenFinalReports}
            onOpenAdminMinutes={onOpenAdminMinutes}
            onOpenCriticalReports={onOpenCriticalReports}
            onAssignFloorTask={onAssignFloorTask}
            onInspectReport={onInspectReport}
            onPrintReport={onPrintReport}
          />
        </Suspense>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 2. SAFETY SUPERVISOR DASHBOARD
  // -------------------------------------------------------------------------
  if (isSupervisor && supervisorMetrics) {
    const {
      supervisorPending,
      pendingQueue,
      pendingReportsAndDailyCount,
      pendingTasksCount,
      totalPendingReviewCount,
      openFieldTasks,
      mySupervisorOpenTasks,
      escalatedReports,
    } = supervisorMetrics;

    return (
      <div className="space-y-6">
        {renderActiveWorksAlertBanner()}
        {renderAutoAttendanceBanner()}
        <section className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E]">
          <div className="flex flex-col gap-5">
            <div className="space-y-2 w-full">
              <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
                {getUserRoleLabel(lang, user)} · Pullman Zamzam Makkah
              </p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-white leading-snug">
                {lang === 'ar'
                  ? `لوحة الإشراف الميداني — ${user.name}`
                  : `Field Supervision Desk — ${user.name}`}
              </h2>
              <p className="text-[#DCE5DD] text-xs sm:text-sm leading-relaxed">
                {lang === 'ar'
                  ? 'مراجعة واعتماد جولات وتقارير موظفي السلامة، توثيق الحالات الإسعافية، توزيع المهام الميدانية، ورفع التقارير لمدير السلامة.'
                  : 'Review and confirm officer inspections and reports, log medical cases, assign field tasks, and escalate reports to the Safety Manager.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => onNavigate('supervisor_review')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] font-extrabold text-xs sm:text-sm shadow-sm cursor-pointer whitespace-nowrap transition"
              >
                <CheckCircle2 className="w-4 h-4 text-[#1A241A] shrink-0" />
                <span>
                  {lang === 'ar'
                    ? `اعتماد المشرف (${totalPendingReviewCount})`
                    : `Review Queue (${totalPendingReviewCount})`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('medical_cases')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-xs sm:text-sm transition cursor-pointer whitespace-nowrap"
              >
                <HeartPulse className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'ar'
                    ? `الحالات الإسعافية (${medicalCases.length})`
                    : `Medical Cases (${medicalCases.length})`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 font-bold text-xs sm:text-sm transition cursor-pointer whitespace-nowrap"
              >
                <ListTodo className="w-4 h-4 text-[#4ADE80] shrink-0" />
                <span>
                  {lang === 'ar' ? 'إسناد مهمة لموظف' : 'Assign Officer Task'}
                </span>
              </button>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('supervisor_review')}
            className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#3B443B] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
          >
            <p className="text-xs font-bold text-[#4B5563]">
              {lang === 'ar' ? 'تقارير بانتظار الاعتماد' : 'Pending Reports'}
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#3B443B] font-mono-tabular mt-2">
              {pendingReportsAndDailyCount}
            </p>
            {supervisorPending.pendingDailyReportsCount > 0 && (
              <p className="text-[11px] font-semibold text-[#5A655A] mt-1">
                {lang === 'ar'
                  ? `منها ${supervisorPending.pendingDailyReportsCount} تقرير يومي`
                  : `Incl. ${supervisorPending.pendingDailyReportsCount} daily report(s)`}
              </p>
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('supervisor_review')}
            className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#3B443B] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
          >
            <p className="text-xs font-bold text-[#4B5563]">
              {lang === 'ar' ? 'مهام منجزة للمراجعة' : 'Tasks to Confirm'}
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#3B443B] font-mono-tabular mt-2">
              {pendingTasksCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenFilteredTasks
                ? onOpenFilteredTasks('open')
                : onNavigate('tasks')
            }
            className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#3B443B] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
          >
            <p className="text-xs font-bold text-[#4B5563]">
              {lang === 'ar' ? 'مهام مفتوحة لدى الموظفين' : 'Open Field Tasks'}
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#3B443B] font-mono-tabular mt-2">
              {openFieldTasks}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('final_reports')}
            className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#4ADE80] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
          >
            <p className="text-xs font-bold text-[#3B443B]">
              {lang === 'ar' ? 'مرفوعة لمدير السلامة' : 'Escalated to Manager'}
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#16A34A] font-mono-tabular mt-2">
              {escalatedReports}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('medical_cases')}
            className="bg-rose-50/70 hover:bg-rose-50 rounded-2xl p-5 border border-rose-200 hover:border-rose-400 hover:shadow-md hover:-translate-y-0.5 text-start cursor-pointer transition-all"
          >
            <p className="text-xs font-extrabold text-rose-900 flex items-center gap-1.5">
              <HeartPulse className="w-3.5 h-3.5 text-rose-600" />
              <span>{lang === 'ar' ? 'الحالات الإسعافية' : 'Medical Cases'}</span>
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-rose-800 font-mono-tabular mt-2">
              {medicalCases.length}
            </p>
          </button>
        </section>

        {mySupervisorOpenTasks.length > 0 && (
          <section className="bg-white rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6ECE7] pb-3">
              <h3 className="text-base sm:text-lg font-extrabold text-[#3B443B] flex items-center gap-2">
                <ListTodo className="w-5 h-5 text-[#3B443B]" />
                <span>
                  {lang === 'ar'
                    ? `مهامي المسندة حالياً (${mySupervisorOpenTasks.length})`
                    : `My Assigned Tasks (${mySupervisorOpenTasks.length})`}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="text-xs font-bold text-[#3B443B] hover:text-[#16A34A] hover:underline cursor-pointer"
              >
                {lang === 'ar' ? 'فتح صفحة المهام' : 'Open Tasks'}
              </button>
            </div>

            <div className="divide-y divide-[#E6ECE7]">
              {mySupervisorOpenTasks.slice(0, 6).map((tk) => {
                const progress = getTaskConfirmationProgress(tk, users);
                return (
                  <div
                    key={tk.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
                        <span className="font-mono-tabular font-bold text-[#3B443B]">
                          {tk.id}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {lang === 'ar' ? `الطابق ${tk.floor}` : `Floor ${tk.floor}`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{localizeAreaLabel(lang, tk.area)}</span>
                        <span aria-hidden="true">·</span>
                        <SeverityIndicator level={tk.priority} lang={lang} />
                        {progress.total > 1 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2EE] text-[#3B443B] border border-[#D8DFD8] text-[11px] font-extrabold font-mono-tabular">
                            {lang === 'ar'
                              ? `تأكيد المكلفين: ${progress.confirmedCount}/${progress.total}`
                              : `Confirmed: ${progress.confirmedCount}/${progress.total}`}
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-[#3B443B] text-sm sm:text-base truncate">
                        {tk.title}
                      </h4>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('tasks')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer whitespace-nowrap self-start sm:self-auto"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80]" />
                      <span>
                        {lang === 'ar' ? 'استعراض / تأكيد الإنجاز' : 'View / Confirm'}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className="bg-white rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-4">
          <div className="flex items-center justify-between border-b border-[#E6ECE7] pb-3">
            <h3 className="text-base sm:text-lg font-extrabold text-[#3B443B]">
              {lang === 'ar'
                ? 'التقارير والبلاغات بانتظار تأكيد المشرف'
                : 'Reports & Inspections Awaiting Supervisor Confirmation'}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('supervisor_review')}
              className="text-xs font-bold text-[#3B443B] hover:text-[#16A34A] hover:underline cursor-pointer"
            >
              {lang === 'ar' ? 'فتح شاشة الاعتماد' : 'Open Review Queue'}
            </button>
          </div>

          {pendingQueue.length === 0 ? (
            <p className="text-sm text-[#4B5563] py-6 text-center">
              {lang === 'ar'
                ? 'تمت مراجعة جميع التقارير المرسلة.'
                : 'All submitted reports have been reviewed.'}
            </p>
          ) : (
            <div className="divide-y divide-[#E6ECE7]">
              {pendingQueue.slice(0, 6).map((r) => (
                <div
                  key={r.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
                      <span className="font-mono-tabular font-bold text-[#3B443B]">
                        {r.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {lang === 'ar' ? `الطابق ${r.floor}` : `Floor ${r.floor}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{localizeAreaLabel(lang, r.area)}</span>
                      <span aria-hidden="true">·</span>
                      <StatusIndicator
                        status={r.status}
                        lang={lang}
                        isSupervisorDirect={
                          !r.managerApprovedAt &&
                          (isDirectSupervisorApprovedRoutineReport(r) ||
                            r.status === 'approved')
                        }
                      />
                    </div>
                    <h4 className="font-bold text-[#3B443B] text-sm sm:text-base truncate">
                      {r.title}
                    </h4>
                    <p className="text-xs text-[#4B5563]">
                      {lang === 'ar' ? 'المُعد: ' : 'By: '}
                      {r.createdByName}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onInspectReport(r.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8DFD8] hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-bold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'التفاصيل' : 'Details'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('supervisor_review')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer"
                    >
                      <FileCheck2 className="w-3.5 h-3.5 text-[#4ADE80]" />
                      <span>{lang === 'ar' ? 'مراجعة واعتماد' : 'Review'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 3. ISOLATED SAFETY OFFICER / MONITOR INDIVIDUAL WORKSPACE
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      {renderActiveWorksAlertBanner()}
      <Suspense fallback={<DashboardChunkFallback />}>
        <EmployeeDashboardView
          lang={lang}
          user={user}
          users={users}
          reports={reports}
          tasks={tasks}
          adminMinutes={adminMinutes}
          performanceAlerts={performanceAlerts}
          shiftAttendances={shiftAttendances}
          onNavigate={onNavigate}
          onOpenFilteredTasks={onOpenFilteredTasks}
          onInspectReport={onInspectReport}
          onPrintReport={onPrintReport}
        />
      </Suspense>
    </div>
  );
}
