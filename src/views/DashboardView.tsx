import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileCheck2,
  FilePlus2,
  HeartPulse,
  ListTodo,
  PenTool,
  Printer,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  getInspectionFrequencyLabel,
  inferTaskInspectionFrequency,
} from '../constants';
import { getUserRoleLabel, localizeAreaLabel } from '../i18n';
import { isTaskAssignedToUser } from '../storage';
import {
  isSupervisorTier,
  type HseReport,
  type HseTask,
  type Language,
  type MedicalCase,
  type RouteId,
  type ShiftAttendanceRecord,
  type SupervisorDailyReport,
  type UserAccount,
} from '../types';
import {
  isAutoPresentEntry,
  matchesAttendanceEntryUser,
} from '../utils/attendanceHelpers';
import { computeShiftAttendanceCompliance } from '../utils/kpiMetrics';
import {
  SHIFT_SCHEDULE_BY_TYPE,
  formatMakkahTimestamp,
  getEmployeeAssignedShift,
  getMakkahTodayDateStr,
  getOperationalDateForShift,
  getOperationalShiftDate,
} from '../utils/makkahTime';
import { isSystemAdmin } from '../utils/permissions';
import {
  getTaskConfirmationProgress,
  hasUserConfirmedTask,
  isTaskOpenForUser,
} from '../utils/taskConfirmations';
import { SeverityIndicator, StatusIndicator } from '../components/StatusIndicator';
import type { FinalReportApprovalFilter } from './FinalReportsView';
import { getDailyReportEffectiveStage } from './SupervisorDailyReportView';
import type { TaskStatusFilter } from './TasksView';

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
  onNavigate: (route: RouteId) => void;
  onOpenFilteredTasks?: (filter: TaskStatusFilter) => void;
  onOpenFinalReports?: (filter: FinalReportApprovalFilter) => void;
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
  onNavigate,
  onOpenFilteredTasks,
  onOpenFinalReports,
  onInspectReport,
  onPrintReport,
}: DashboardViewProps) {
  const medicalTransfers = medicalCases.filter((m) => m.actionTaken === 'transfer').length;
  const medicalFirstAid = medicalCases.filter((m) => m.actionTaken === 'first_aid').length;
  const medicalServiceCount = medicalCases.filter((m) => m.actionTaken === 'medical_service').length;
  const medicalSignedCount = medicalCases.filter((m) => Boolean(m.dutyManagerSignature)).length;
  const medicalSignOffPct =
    medicalCases.length > 0
      ? Math.round((medicalSignedCount / medicalCases.length) * 100)
      : 100;

  // Locate today's automatic shift attendance confirmation for the logged-in employee
  const autoAttendanceBannerInfo = (() => {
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
  })();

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

  // -------------------------------------------------------------------------
  // 1. SAFETY MANAGER & SUPER-ADMIN EXECUTIVE COMMAND CENTER
  // -------------------------------------------------------------------------
  if (isSystemAdmin(user)) {
    const pendingManagerDailyCount = dailyReports.filter(
      (dr) => getDailyReportEffectiveStage(dr) === 'pending_manager'
    ).length;
    const pendingSupervisorDailyCount = dailyReports.filter(
      (dr) => getDailyReportEffectiveStage(dr) === 'pending_supervisor'
    ).length;
    const supervisorConfirmed = reports.filter(
      (r) =>
        r.status === 'approved_by_supervisor' ||
        r.status === 'approved' ||
        Boolean(r.managerApprovedAt)
    );
    const awaitingManagerApproval = supervisorConfirmed.filter(
      (r) => r.status !== 'approved' && !r.managerApprovedAt
    );
    const totalAwaitingManagerCount =
      awaitingManagerApproval.length + pendingManagerDailyCount;
    const managerSealed = supervisorConfirmed.filter(
      (r) => r.status === 'approved' || Boolean(r.managerApprovedAt)
    );
    const openAndPendingTasksCount = tasks.filter(
      (tk) =>
        tk.status === 'open' ||
        tk.status === 'completed_by_staff' ||
        tk.status === 'pending_supervisor'
    ).length;
    const pendingSupervisorBacklog =
      reports.filter((r) => r.status === 'pending_supervisor').length +
      tasks.filter(
        (tk) =>
          tk.status === 'pending_supervisor' || tk.status === 'completed_by_staff'
      ).length +
      pendingSupervisorDailyCount;
    const highRiskOpen = reports.filter(
      (r) => r.severity === 'high' && !r.managerApprovedAt
    ).length;

    const coveredFloorsCount = new Set(reports.map((r) => r.floor)).size;
    const totalOperations = reports.length + tasks.length;
    const closedOperations =
      supervisorConfirmed.length +
      tasks.filter((tk) => tk.status === 'approved_by_supervisor').length;
    const departmentClosureRate =
      totalOperations > 0
        ? Math.round((closedOperations / totalOperations) * 100)
        : 100;
    const tasksDoneCount = tasks.filter(
      (tk) => tk.status === 'approved_by_supervisor'
    ).length;
    const taskCompletionRate =
      tasks.length > 0 ? Math.round((tasksDoneCount / tasks.length) * 100) : 0;
    const reportClosureRate =
      reports.length > 0
        ? Math.round((supervisorConfirmed.length / reports.length) * 100)
        : 0;
    const shiftDiscipline = computeShiftAttendanceCompliance(shiftAttendances);
    const floorCoverageRate =
      floors.length > 0
        ? Math.round((coveredFloorsCount / floors.length) * 100)
        : 0;
    const hotelComplianceRate =
      totalOperations > 0
        ? Math.round(
            departmentClosureRate * 0.55 +
              floorCoverageRate * 0.25 +
              (shiftDiscipline.scheduledCount > 0
                ? shiftDiscipline.complianceRate
                : departmentClosureRate) *
                0.2
          )
        : 0;

    const staffStats = users
      .filter((u) => !isSystemAdmin(u))
      .map((member) => {
        const memberReports = reports.filter((r) => r.createdById === member.id);
        const memberReportReviews = reports.filter(
          (r) => r.reviewedByName && r.reviewedByName === member.name
        );
        const memberTaskReviews = tasks.filter(
          (tk) => tk.reviewedByName && tk.reviewedByName === member.name
        );
        const totalReviewsCount =
          memberReportReviews.length + memberTaskReviews.length;
        const memberTasks = tasks.filter((tk) =>
          isTaskAssignedToUser(tk, member)
        );
        const memberOpenTasks = memberTasks.filter((tk) =>
          isTaskOpenForUser(tk, member, users)
        );
        const memberDoneTasks = memberTasks.filter(
          (tk) =>
            tk.status === 'approved_by_supervisor' ||
            tk.status === 'approved' ||
            hasUserConfirmedTask(tk, member, users)
        );
        const memberScore =
          isSupervisorTier(member.role)
            ? totalReviewsCount > 0 || pendingSupervisorBacklog === 0
              ? Math.round(
                  (totalReviewsCount /
                    Math.max(1, totalReviewsCount + pendingSupervisorBacklog)) *
                    100
                )
              : 0
            : memberTasks.length > 0
              ? Math.round((memberDoneTasks.length / memberTasks.length) * 100)
              : memberReports.length > 0
                ? Math.round(
                    (memberReports.filter(
                      (r) =>
                        r.status === 'approved_by_supervisor' ||
                        r.status === 'approved' ||
                        Boolean(r.managerApprovedAt)
                    ).length /
                      memberReports.length) *
                      100
                  )
                : 0;

        return {
          member,
          reportsCount: memberReports.length,
          reviewsCount: totalReviewsCount,
          openTasksCount: memberOpenTasks.length,
          doneTasksCount: memberDoneTasks.length,
          memberScore,
        };
      });

    return (
      <div className="space-y-6">
        <section className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E]">
          <div className="flex flex-col gap-5">
            <div className="space-y-2 w-full">
              <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
                {getUserRoleLabel(lang, user)} · Pullman Zamzam Makkah
              </p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-white leading-snug">
                {lang === 'ar'
                  ? `لوحة القيادة التنفيذية — ${user.name}`
                  : `Executive Safety Command — ${user.name}`}
              </h2>
              <p className="text-[#DCE5DD] text-xs sm:text-sm leading-relaxed">
                {lang === 'ar'
                  ? 'مراقبة مؤشر الأداء للقسم، متابعة الحالات الإسعافية والطبية، اعتماد التقارير النهائية، إصدار التوجيهات القيادية، وإدارة صلاحيات فريق السلامة.'
                  : 'Track HSE department KPIs, monitor medical cases, sign off final reports, issue executive directives, and manage staff accounts.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() =>
                  onOpenFinalReports
                    ? onOpenFinalReports('awaiting_manager')
                    : onNavigate('final_reports')
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] font-extrabold text-xs sm:text-sm shadow-sm cursor-pointer whitespace-nowrap transition"
              >
                <PenTool className="w-4 h-4 text-[#1A241A] shrink-0" />
                <span>
                  {lang === 'ar'
                    ? `الاعتماد النهائي (${totalAwaitingManagerCount})`
                    : `Final Approvals (${totalAwaitingManagerCount})`}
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
                  {lang === 'ar' ? 'إصدار توجيه / مهمة' : 'Issue Directive'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('users')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 font-bold text-xs sm:text-sm transition cursor-pointer whitespace-nowrap"
              >
                <Users className="w-4 h-4 text-[#4ADE80] shrink-0" />
                <span>
                  {lang === 'ar' ? 'إدارة المستخدمين' : 'Manage Users'}
                </span>
              </button>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() =>
              onOpenFinalReports
                ? onOpenFinalReports('awaiting_manager')
                : onNavigate('final_reports')
            }
            className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#3B443B] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
          >
            <p className="text-xs font-bold text-[#4B5563]">
              {lang === 'ar'
                ? 'بانتظار اعتماد وتوقيع المدير'
                : 'Awaiting Manager Sign-off'}
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#3B443B] font-mono-tabular mt-2">
              {totalAwaitingManagerCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenFinalReports
                ? onOpenFinalReports('manager_approved')
                : onNavigate('final_reports')
            }
            className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#4ADE80] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
          >
            <p className="text-xs font-bold text-[#3B443B]">
              {lang === 'ar'
                ? 'تقارير معتمدة نهائياً'
                : 'Final Sealed Reports'}
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#16A34A] font-mono-tabular mt-2">
              {managerSealed.length}
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenFilteredTasks
                ? onOpenFilteredTasks('open_pending')
                : onNavigate('tasks')
            }
            className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#3B443B] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
          >
            <p className="text-xs font-bold text-[#4B5563]">
              {lang === 'ar' ? 'متأخرات لدى المشرف' : 'Open & Pending Tasks'}
              {highRiskOpen > 0 && (
                <span className="text-[#3B443B] font-extrabold ms-1.5">
                  ({highRiskOpen} {lang === 'ar' ? 'خطر مرتفع' : 'high risk'})
                </span>
              )}
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#3B443B] font-mono-tabular mt-2">
              {openAndPendingTasksCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('floors')}
            className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#3B443B] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
          >
            <p className="text-xs font-bold text-[#4B5563]">
              {lang === 'ar' ? 'تغطية الطوابق النشطة' : 'Floor Coverage'}
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold text-[#3B443B] font-mono-tabular mt-2">
              {coveredFloorsCount}
              <span className="text-sm text-[#4B5563] font-bold">
                /{floors.length}
              </span>
            </p>
          </button>
        </section>

        {/* مؤشرات الأداء الدائرية الأربعة لقسم السلامة */}
        <section className="bg-white rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E6ECE7] pb-3">
            <div>
              <h3 className="text-base font-extrabold text-[#3B443B]">
                مؤشرات الأداء والامتثال لقسم السلامة والصحة المهنية
              </h3>
              <p className="text-xs text-[#4B5563] mt-0.5">
                قياس فوري لمعدلات امتثال الفندق، إغلاق التقارير، انضباط الورديات، وإنجاز المهام الميدانية.
              </p>
            </div>
            <span className="px-3.5 py-1.5 rounded-xl bg-[#3B443B] text-[#4ADE80] font-extrabold text-xs font-mono-tabular self-start sm:self-auto">
              امتثال الفندق: {hotelComplianceRate}%
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {(
              [
                {
                  route: 'kpi' as RouteId,
                  label: 'امتثال الفندق',
                  pct: hotelComplianceRate,
                  detail: `${coveredFloorsCount} / ${floors.length} طابق`,
                },
                {
                  route: 'oversight' as RouteId,
                  label: 'إغلاق التقارير',
                  pct: reportClosureRate,
                  detail: `${supervisorConfirmed.length} / ${reports.length}`,
                },
                {
                  route: 'shift_attendance' as RouteId,
                  label: 'انضباط الورديات',
                  pct: shiftDiscipline.complianceRate,
                  detail: `${shiftDiscipline.presentCount} / ${shiftDiscipline.scheduledCount}`,
                },
                {
                  route: 'tasks' as RouteId,
                  label: 'إنجاز المهام',
                  pct: taskCompletionRate,
                  detail: `${tasksDoneCount} / ${tasks.length}`,
                },
              ]
            ).map((kpi) => {
              const safePct = Math.max(0, Math.min(100, kpi.pct));
              const radius = 42;
              const circumference = 2 * Math.PI * radius;
              const dashOffset =
                circumference - (safePct / 100) * circumference;

              return (
                <button
                  key={kpi.label}
                  type="button"
                  onClick={() => onNavigate(kpi.route)}
                  className="bg-[#FFFFFF] rounded-2xl p-4 sm:p-5 border border-[#D8DFD8] hover:border-[#3B443B] hover:shadow-md hover:-translate-y-0.5 transition-all flex flex-col items-center text-center cursor-pointer"
                >
                  <svg
                    width="112"
                    height="112"
                    viewBox="0 0 112 112"
                    aria-label={`${kpi.label}: ${safePct}%`}
                  >
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="#E6ECE7"
                      strokeWidth="10"
                    />
                    <circle
                      cx="56"
                      cy="56"
                      r={radius}
                      fill="none"
                      stroke="#4ADE80"
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={dashOffset}
                      transform="rotate(-90 56 56)"
                    />
                    <text
                      x="56"
                      y="62"
                      textAnchor="middle"
                      className="font-mono-tabular"
                      fontSize="22"
                      fontWeight="800"
                      fill="#3B443B"
                    >
                      {safePct}%
                    </text>
                  </svg>
                  <span className="text-xs sm:text-sm font-extrabold text-[#3B443B] mt-2">
                    {kpi.label}
                  </span>
                  <span className="text-[11px] text-[#4B5563] font-mono-tabular mt-0.5">
                    {kpi.detail}
                  </span>
                </button>
              );
            })}
          </div>

          {/* شريط الحالات الإسعافية والطبية السريع */}
          <button
            type="button"
            onClick={() => onNavigate('medical_cases')}
            className="w-full p-4 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] hover:border-[#3B443B] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-start cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#3B443B] text-[#4ADE80] flex items-center justify-center shrink-0">
                <HeartPulse className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
                  الحالات الإسعافية والطبية ({medicalCases.length})
                </p>
                <p className="text-[11px] text-[#4B5563] font-mono-tabular">
                  نقل للمستشفى: {medicalTransfers} · إسعافات أولية: {medicalFirstAid} · خدمة طبية: {medicalServiceCount}
                </p>
              </div>
            </div>
            <span className="text-xs font-extrabold text-[#3B443B] font-mono-tabular shrink-0">
              اعتماد المدير المناوب: {medicalSignOffPct}%
            </span>
          </button>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <section className="lg:col-span-2 bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-slate-900">
                {lang === 'ar'
                  ? 'التقارير المرفوعة من المشرفين للاعتماد النهائي'
                  : 'Reports Escalated for Manager Final Approval'}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('final_reports')}
                className="text-xs font-bold text-[#3B443B] hover:text-[#16A34A] hover:underline cursor-pointer"
              >
                {lang === 'ar' ? 'فتح شاشة الاعتماد' : 'Open Approvals'}
              </button>
            </div>

            {supervisorConfirmed.length === 0 ? (
              <p className="text-sm text-[#4B5563] py-6 text-center">
                {lang === 'ar'
                  ? 'لا توجد تقارير مرفوعة من المشرفين حتى الآن.'
                  : 'No supervisor-confirmed reports yet.'}
              </p>
            ) : (
              <div className="divide-y divide-[#E6ECE7]">
                {supervisorConfirmed.slice(0, 5).map((r) => (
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
                        {r.managerApprovedAt ? (
                          <span className="font-bold text-[#16A34A]">
                            {lang === 'ar'
                              ? 'معتمد نهائياً من المدير'
                              : 'Manager Approved'}
                          </span>
                        ) : (
                          <span className="font-bold text-[#3B443B]">
                            {lang === 'ar'
                              ? 'بانتظار توقيع المدير'
                              : 'Awaiting Manager Seal'}
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-[#3B443B] text-sm truncate">
                        {r.title}
                      </h4>
                      <p className="text-xs text-[#4B5563]">
                        {lang === 'ar' ? 'اعتماد المشرف: ' : 'Supervisor: '}
                        {r.reviewedByName || '—'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onInspectReport(r.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D8DFD8] hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-bold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'معاينة' : 'Preview'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintReport(r.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                        <span>طباعة</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6ECE7] pb-3">
              <h3 className="text-base font-extrabold text-[#3B443B]">
                {lang === 'ar' ? 'ملخص أداء الفريق' : 'Team Activity Overview'}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('oversight')}
                className="text-xs font-bold text-[#3B443B] hover:text-[#16A34A] hover:underline cursor-pointer"
              >
                {lang === 'ar' ? 'سجل العمليات' : 'Audit Log'}
              </button>
            </div>

            <div className="space-y-3">
              {staffStats.map(
                ({
                  member,
                  reportsCount,
                  reviewsCount,
                  openTasksCount,
                  doneTasksCount,
                  memberScore,
                }) => (
                  <div
                    key={member.id}
                    className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#3B443B] truncate">
                          {member.name}
                        </p>
                        {member.department && (
                          <p className="text-[10px] text-[#4B5563] truncate">
                            {member.department}
                          </p>
                        )}
                      </div>
                      <span className="text-[11px] font-bold text-[#3B443B] shrink-0">
                        {getUserRoleLabel(lang, member)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-[#D8DFD8] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#3B443B]"
                          style={{
                            width: `${Math.min(100, Math.max(0, memberScore))}%`,
                          }}
                        />
                      </div>
                      <span className="text-[11px] font-extrabold font-mono-tabular text-[#3B443B]">
                        {memberScore}%
                      </span>
                    </div>
                    <p className="text-[11px] text-[#4B5563] font-mono-tabular">
                      {isSupervisorTier(member.role)
                        ? lang === 'ar'
                          ? `مراجعات مؤكدة: ${reviewsCount} · بانتظار المراجعة: ${pendingSupervisorBacklog}`
                          : `Confirmed: ${reviewsCount} · Queue: ${pendingSupervisorBacklog}`
                        : lang === 'ar'
                          ? `تقارير مرفوعة: ${reportsCount} · مهام منجزة: ${doneTasksCount} · مفتوحة: ${openTasksCount}`
                          : `Reports: ${reportsCount} · Done Tasks: ${doneTasksCount} · Open: ${openTasksCount}`}
                    </p>
                  </div>
                )
              )}
            </div>
          </section>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 2. SAFETY SUPERVISOR DASHBOARD
  // -------------------------------------------------------------------------
  if (isSupervisorTier(user.role)) {
    const pendingReportsCount = reports.filter(
      (r) => r.status === 'pending_supervisor'
    ).length;
    const pendingTasksCount = tasks.filter(
      (tk) =>
        tk.status === 'pending_supervisor' ||
        tk.status === 'completed_by_staff' ||
        (tk.status === 'open' &&
          getTaskConfirmationProgress(tk, users).hasAnyConfirmed)
    ).length;
    const openFieldTasks = tasks.filter((tk) => tk.status === 'open').length;
    const mySupervisorOpenTasks = tasks.filter((tk) =>
      isTaskOpenForUser(tk, user, users)
    );
    const escalatedReports = reports.filter(
      (r) =>
        r.status === 'approved_by_supervisor' ||
        r.status === 'approved' ||
        Boolean(r.managerApprovedAt)
    ).length;
    const pendingQueue = reports.filter((r) => r.status === 'pending_supervisor');

    return (
      <div className="space-y-6">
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
                    ? `اعتماد المشرف (${pendingReportsCount + pendingTasksCount})`
                    : `Review Queue (${pendingReportsCount + pendingTasksCount})`}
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
              {pendingReportsCount}
            </p>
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
                      <StatusIndicator status={r.status} lang={lang} />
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
  // 3. SAFETY OFFICER FIELD DASHBOARD
  // -------------------------------------------------------------------------
  const myReports = reports.filter((r) => r.createdById === user.id);
  const myReturned = myReports.filter((r) => r.status === 'open');
  const myPending = myReports.filter((r) => r.status === 'pending_supervisor');
  const myConfirmed = myReports.filter(
    (r) =>
      r.status === 'approved_by_supervisor' ||
      r.status === 'approved' ||
      Boolean(r.managerApprovedAt)
  );
  const myOpenTasks = tasks.filter((tk) =>
    isTaskOpenForUser(tk, user, users)
  );

  return (
    <div className="space-y-6">
      {renderAutoAttendanceBanner()}
      <section className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E]">
        <div className="flex flex-col gap-5">
          <div className="space-y-2 w-full">
            <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
              {getUserRoleLabel(lang, user)} · Pullman Zamzam Makkah
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white leading-snug">
              {lang === 'ar'
                ? `مرحباً بك، ${user.name}`
                : `Welcome, ${user.name}`}
            </h2>
            <p className="text-[#DCE5DD] text-xs sm:text-sm leading-relaxed">
              {lang === 'ar'
                ? 'تنفيذ الجولات التفتيشية على طوابق الفندق، توثيق الحالات الإسعافية، إنجاز المهام الميدانية، وكتابة التقارير والبلاغات.'
                : 'Conduct hotel floor safety inspections, log medical cases, complete assigned field tasks, and submit safety reports.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] font-extrabold text-xs sm:text-sm shadow-sm cursor-pointer whitespace-nowrap transition"
            >
              <FilePlus2 className="w-4 h-4 text-[#1A241A] shrink-0" />
              <span>
                {lang === 'ar' ? 'كتابة تقرير / بلاغ' : 'Write Report / Incident'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('medical_cases')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-xs sm:text-sm transition cursor-pointer whitespace-nowrap"
            >
              <HeartPulse className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'ar' ? 'بلاغ حالة إسعافية' : 'Medical Case'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('inspections')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 font-bold text-xs sm:text-sm transition cursor-pointer whitespace-nowrap"
            >
              <ClipboardCheck className="w-4 h-4 text-[#4ADE80] shrink-0" />
              <span>
                {lang === 'ar' ? 'جولة تفتيش طابق' : 'Floor Inspection'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {myReturned.length > 0 && (
        <section className="bg-[#F4F6F4] border border-[#3B443B]/35 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[#3B443B] text-xs sm:text-sm font-bold">
            <ShieldAlert className="w-5 h-5 text-[#3B443B] shrink-0" />
            <span>
              {lang === 'ar'
                ? `لديك (${myReturned.length}) تقرير/ملاحظة معادة من المشرف وتحتاج استكمال وإعادة إرسال.`
                : `You have (${myReturned.length}) report(s) returned by the Supervisor requiring revision.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer self-start sm:self-auto"
          >
            {lang === 'ar' ? 'مراجعة التقارير المعادة' : 'Review Returned'}
          </button>
        </section>
      )}

      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#3B443B] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
        >
          <p className="text-xs font-bold text-[#4B5563]">
            {lang === 'ar' ? 'إجمالي تقاريري وجولاتي' : 'My Reports & Rounds'}
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#3B443B] font-mono-tabular mt-2">
            {myReports.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#3B443B] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
        >
          <p className="text-xs font-bold text-[#4B5563]">
            {lang === 'ar' ? 'بانتظار المشرف' : 'Pending Supervisor'}
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#3B443B] font-mono-tabular mt-2">
            {myPending.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#4ADE80] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
        >
          <p className="text-xs font-bold text-[#3B443B]">
            {lang === 'ar' ? 'تقارير معتمدة' : 'Confirmed Reports'}
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#16A34A] font-mono-tabular mt-2">
            {myConfirmed.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tasks')}
          className="bg-white rounded-2xl p-5 border border-[#D8DFD8] hover:border-[#3B443B] hover:shadow-md hover:-translate-y-0.5 transition-all text-start cursor-pointer"
        >
          <p className="text-xs font-bold text-[#4B5563]">
            {lang === 'ar' ? 'مهامي المفتوحة' : 'My Open Tasks'}
          </p>
          <p className="text-2xl sm:text-3xl font-extrabold text-[#3B443B] font-mono-tabular mt-2">
            {myOpenTasks.length}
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

      <section className="bg-white rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-4">
        <div className="flex items-center justify-between border-b border-[#E6ECE7] pb-3">
          <h3 className="text-base sm:text-lg font-extrabold text-[#3B443B] flex items-center gap-2">
            <ListTodo className="w-5 h-5 text-[#3B443B]" />
            <span>
              {lang === 'ar'
                ? `مهامي المسندة حالياً (${myOpenTasks.length})`
                : `My Assigned Tasks (${myOpenTasks.length})`}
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

        {myOpenTasks.length === 0 ? (
          <div className="py-6 text-center text-sm text-[#4B5563]">
            {lang === 'ar'
              ? 'لا توجد مهام مفتوحة مسندة إليك حالياً.'
              : 'No open tasks are currently assigned to you.'}
          </div>
        ) : (
          <div className="divide-y divide-[#E6ECE7]">
            {myOpenTasks.slice(0, 6).map((tk) => {
              const progress = getTaskConfirmationProgress(tk, users);
              const freqLabel = getInspectionFrequencyLabel(
                inferTaskInspectionFrequency(tk)
              );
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
                    {freqLabel && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold whitespace-nowrap">
                        <ClipboardCheck className="w-3 h-3 shrink-0" />
                        <span>{freqLabel}</span>
                      </span>
                    )}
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
                    {progress.hasAnyConfirmed && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC] text-[11px] font-extrabold">
                        {lang === 'ar'
                          ? 'بانتظار تأكيدك الشخصي'
                          : 'Awaiting Your Confirmation'}
                      </span>
                    )}
                    {tk.dueDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{tk.dueDate}</span>
                      </>
                    )}
                  </div>
                  <h4 className="font-bold text-[#3B443B] text-sm sm:text-base truncate">
                    {tk.title}
                  </h4>
                  {tk.instructions && tk.instructions !== tk.title && (
                    <p className="text-xs text-[#4B5563] line-clamp-1">
                      {tk.instructions}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80]" />
                    <span>{lang === 'ar' ? 'استعراض / إنجاز' : 'View / Complete'}</span>
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="bg-white rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-4">
        <div className="flex items-center justify-between border-b border-[#E6ECE7] pb-3">
          <h3 className="text-base sm:text-lg font-extrabold text-[#3B443B]">
            {lang === 'ar'
              ? 'أحدث تقاريري وجولاتي الميدانية'
              : 'My Recent Reports & Inspections'}
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-xs font-bold text-[#3B443B] hover:text-[#16A34A] hover:underline cursor-pointer"
          >
            {lang === 'ar' ? 'عرض السجل الكامل' : 'View All'}
          </button>
        </div>

        {myReports.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-sm text-[#4B5563]">
              {lang === 'ar' ? 'لم تقم برفع تقارير بعد.' : 'No reports submitted yet.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="px-4 py-2 rounded-xl bg-[#3B443B] text-white text-xs font-bold cursor-pointer"
            >
              {lang === 'ar' ? 'إنشاء أول تقرير' : 'Create First Report'}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E6ECE7]">
            {myReports.slice(0, 6).map((r) => (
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
                    <StatusIndicator status={r.status} lang={lang} />
                  </div>
                  <h4 className="font-bold text-[#3B443B] text-sm sm:text-base truncate">
                    {r.title}
                  </h4>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onInspectReport(r.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8DFD8] hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'التفاصيل' : 'Details'}</span>
                  </button>
                  {(r.status === 'approved_by_supervisor' ||
                    r.status === 'approved' ||
                    Boolean(r.managerApprovedAt)) && (
                    <button
                      type="button"
                      onClick={() => onPrintReport(r.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                      <span>{lang === 'ar' ? 'طباعة / PDF' : 'Print / PDF'}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
