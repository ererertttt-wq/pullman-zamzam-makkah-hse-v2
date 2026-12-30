import { formatMakkahTimestamp } from '../utils/makkahTime';
import {
  AlertTriangle,
  Award,
  BellRing,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileWarning,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  PullmanLogTablePrintPortal,
  type PrintLogRow,
} from '../components/PullmanLogTablePrintPortal';
import { getRoleLabel } from '../i18n';
import type {
  AdminViolationMinute,
  HseReport,
  HseTask,
  Language,
  PerformanceAlert,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
  SupervisorDailyReport,
  UserAccount,
} from '../types';
import {
  type AutoNonComplianceCandidate,
  type EmployeeMonthlyEvaluation,
  evaluateAllEmployeesMonthlyPerformance,
  getDefaultEvaluationMonth,
  getPerformanceAlertCategoryLabel,
  getPerformanceAlertSeverityLabel,
  getPerformanceAlertSourceLabel,
} from '../utils/employeePerformanceMetrics';
import {
  canManagePerformanceAlerts,
  matchesEmployeeIdentifier,
} from '../utils/permissions';

interface EmployeePerformanceViewProps {
  lang: Language;
  currentUser: UserAccount;
  users: UserAccount[];
  reports: HseReport[];
  tasks: HseTask[];
  shiftAttendances: ShiftAttendanceRecord[];
  shiftHandovers: ShiftHandoverRecord[];
  supervisorDailyReports: SupervisorDailyReport[];
  performanceAlerts: PerformanceAlert[];
  adminMinutes?: AdminViolationMinute[];
  onOpenIssueAlertModal: (opts?: {
    targetUserId?: string;
    evaluationMonth?: string;
    autoCandidate?: AutoNonComplianceCandidate | null;
  }) => void;
  onAcknowledgeAlert: (alertId: string) => Promise<void> | void;
  onDeleteAlert?: (alertId: string) => Promise<void> | void;
  onPrintEvaluation: (evaluation: EmployeeMonthlyEvaluation) => void;
  onDraftAdminMinute?: (user: UserAccount) => void;
}

type TrackFilter = 'all' | 'supervisor' | 'officer';

export function EmployeePerformanceView({
  lang,
  currentUser,
  users,
  reports,
  tasks,
  shiftAttendances,
  shiftHandovers,
  supervisorDailyReports,
  performanceAlerts,
  adminMinutes = [],
  onOpenIssueAlertModal,
  onAcknowledgeAlert,
  onDeleteAlert,
  onPrintEvaluation,
  onDraftAdminMinute,
}: EmployeePerformanceViewProps) {
  const isAr = lang === 'ar';
  const isSafetyManager = canManagePerformanceAlerts(currentUser);
  const [monthKey, setMonthKey] = useState<string>(getDefaultEvaluationMonth);
  const [trackFilter, setTrackFilter] = useState<TrackFilter>('all');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);
  const [confirmingDeleteAlertId, setConfirmingDeleteAlertId] = useState<
    string | null
  >(null);
  const [deletingAlertId, setDeletingAlertId] = useState<string | null>(null);
  const [highlightAlertsLog, setHighlightAlertsLog] = useState(false);
  const [isPrintingLog, setIsPrintingLog] = useState(false);
  const alertsLogSectionRef = useRef<HTMLDivElement | null>(null);

  const allEvaluations = useMemo(
    () =>
      evaluateAllEmployeesMonthlyPerformance({
        users,
        monthKey,
        lang,
        reports,
        tasks,
        shiftAttendances,
        shiftHandovers,
        supervisorDailyReports,
        performanceAlerts,
        adminMinutes,
      }),
    [
      users,
      monthKey,
      lang,
      reports,
      tasks,
      shiftAttendances,
      shiftHandovers,
      supervisorDailyReports,
      performanceAlerts,
      adminMinutes,
    ]
  );

  // Safety Manager sees all staff; employees/supervisors see their own evaluation
  const visibleEvaluations = useMemo(() => {
    const scoped = isSafetyManager
      ? allEvaluations
      : allEvaluations.filter((ev) =>
          matchesEmployeeIdentifier([ev.user.id, ev.user.loginId], currentUser)
        );
    if (trackFilter === 'all') return scoped;
    return scoped.filter((ev) => ev.roleTrack === trackFilter);
  }, [allEvaluations, isSafetyManager, currentUser, trackFilter]);

  const activeEvaluation = useMemo(() => {
    if (visibleEvaluations.length === 0) return null;
    if (selectedUserId) {
      const found = visibleEvaluations.find(
        (ev) => ev.user.id === selectedUserId
      );
      if (found) return found;
    }
    return visibleEvaluations[0];
  }, [visibleEvaluations, selectedUserId]);

  // Automated monthly non-compliance candidates (Safety Manager only)
  const autoCandidates = useMemo(() => {
    if (!isSafetyManager) return [];
    return allEvaluations
      .map((ev) => ev.autoCandidate)
      .filter((c): c is AutoNonComplianceCandidate => Boolean(c));
  }, [allEvaluations, isSafetyManager]);

  const pendingAutoCandidatesCount = autoCandidates.filter(
    (c) => !c.alreadyIssuedInMonth
  ).length;

  const avgCompliance = useMemo(() => {
    const withAttendance = visibleEvaluations.filter(
      (ev) => ev.hasAttendanceData
    );
    if (withAttendance.length === 0) return null;
    const sum = withAttendance.reduce(
      (acc, ev) => acc + ev.finalComplianceScore,
      0
    );
    return Math.round(sum / withAttendance.length);
  }, [visibleEvaluations]);

  const totalAlertsInMonth = useMemo(
    () =>
      visibleEvaluations.reduce((acc, ev) => acc + ev.alertsInMonth.length, 0),
    [visibleEvaluations]
  );

  const handleAckClick = async (alertId: string) => {
    setAcknowledgingId(alertId);
    try {
      await onAcknowledgeAlert(alertId);
    } finally {
      setAcknowledgingId(null);
    }
  };

  const handleOpenEmployeeAlertsLog = (userId: string) => {
    setSelectedUserId(userId);
    setConfirmingDeleteAlertId(null);
    setHighlightAlertsLog(true);
    setTimeout(() => {
      alertsLogSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
    setTimeout(() => {
      setHighlightAlertsLog(false);
    }, 1800);
  };

  const handleConfirmDeleteAlert = async (alertId: string) => {
    if (!isSafetyManager || !onDeleteAlert) return;
    setDeletingAlertId(alertId);
    try {
      await onDeleteAlert(alertId);
      setConfirmingDeleteAlertId(null);
    } finally {
      setDeletingAlertId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Executive Hero Banner (#3B443B) */}
      <div className="rounded-2xl bg-[#3B443B] text-white p-5 sm:p-6 shadow-sm border border-[#2F372F]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[11px] font-extrabold text-[#4ADE80] tracking-wide">
              <Award className="w-4 h-4" />
              <span>
                Pullman Zamzam Makkah — Safety Department | إدارة السلامة
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white">
              {isAr
                ? 'تقييم الأداء والامتثال وسجل التنبيهات'
                : 'Employee Performance, Compliance & Alerts'}
            </h1>
            <p className="text-xs sm:text-sm text-[#D6DFD7] max-w-2xl leading-relaxed">
              {isAr
                ? 'فحص شهري ذكي يميز بين مؤشرات الإشراف لمشرفي الورديات ومؤشرات التنفيذ الميداني لموظفي السلامة، مع نظام تنبيهات ومخالفات حصري لمدير السلامة ومرتبط مباشرة بكشف الموارد البشرية.'
                : 'Role-aware monthly compliance tracking distinguishing Shift Supervisor oversight from Officer field execution, integrated with Manager-exclusive disciplinary notices and HR evaluation sheets.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="rounded-xl bg-white/10 border border-white/20 text-white px-3 py-2 text-xs font-mono-tabular font-extrabold focus:outline-none focus:border-[#4ADE80]"
            />

            {isSafetyManager && (
              <button
                type="button"
                onClick={() =>
                  onOpenIssueAlertModal({
                    targetUserId: activeEvaluation?.user.id,
                    evaluationMonth: monthKey,
                    autoCandidate: null,
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs sm:text-sm font-black shadow-sm transition cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>
                  {isAr ? 'إصدار تنبيه / مخالفة' : 'Issue Performance Notice'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-[#D8DFD8] p-4">
          <div className="text-[11px] font-extrabold text-[#4B5563]">
            {isAr ? 'متوسط الامتثال الشهري' : 'Avg Monthly Compliance'}
          </div>
          <div className="mt-1.5 text-2xl font-black font-mono-tabular text-[#3B443B]">
            {avgCompliance === null ? (
              <span className="text-sm font-extrabold text-[#4B5563]">
                لا يوجد دوام مسجل
              </span>
            ) : (
              `${avgCompliance}%`
            )}
          </div>
          <div className="text-[10px] text-[#4B5563] font-semibold mt-0.5">
            {isAr ? `الفترة: ${monthKey}` : `Period: ${monthKey}`}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D8DFD8] p-4">
          <div className="text-[11px] font-extrabold text-[#4B5563]">
            {isAr ? 'الكوادر ضمن التقييم' : 'Evaluated Staff'}
          </div>
          <div className="mt-1.5 text-2xl font-black font-mono-tabular text-[#3B443B]">
            {visibleEvaluations.length}
          </div>
          <div className="text-[10px] text-[#4B5563] font-semibold mt-0.5">
            {isAr ? 'مشرفون وموظفو سلامة' : 'Supervisors & Officers'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D8DFD8] p-4">
          <div className="text-[11px] font-extrabold text-[#991B1B]">
            {isAr ? 'حالات عدم امتثال مرصودة' : 'Flagged Non-Compliance'}
          </div>
          <div className="mt-1.5 text-2xl font-black font-mono-tabular text-[#991B1B]">
            {visibleEvaluations.filter((e) => e.isNonCompliant).length}
          </div>
          <div className="text-[10px] text-[#991B1B]/80 font-semibold mt-0.5">
            {isAr
              ? 'مهام <80% أو امتثال إشرافي <85% أو غياب بدون عذر'
              : 'Tasks <80% / Supervisory <85% / Unexcused Absences'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#D8DFD8] p-4">
          <div className="text-[11px] font-extrabold text-[#3B443B]">
            {isAr ? 'التنبيهات والمخالفات الموثقة' : 'Documented Alerts'}
          </div>
          <div className="mt-1.5 text-2xl font-black font-mono-tabular text-[#3B443B]">
            {totalAlertsInMonth}
          </div>
          <div className="text-[10px] text-[#4B5563] font-semibold mt-0.5">
            {isAr ? 'يدوية وآلية خلال الشهر' : 'Manual & automated this month'}
          </div>
        </div>
      </div>

      {/* Automated Monthly Non-Compliance Alerts Candidate Panel (Safety Manager Only) */}
      {isSafetyManager && autoCandidates.length > 0 && (
        <div className="bg-white rounded-2xl border-2 border-[#FCA5A5] shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 bg-[#FEE2E2] border-b border-[#FCA5A5] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#991B1B]">
              <BellRing className="w-4 h-4 shrink-0" />
              <h2 className="text-xs sm:text-sm font-black">
                {isAr
                  ? `تنبيهات عدم الامتثال الشهرية الآلية المقترحة (${monthKey})`
                  : `Automated Monthly Non-Compliance Alert Candidates (${monthKey})`}
              </h2>
            </div>
            <span className="px-2.5 py-0.5 rounded-lg bg-[#991B1B] text-white text-[11px] font-extrabold font-mono-tabular">
              {pendingAutoCandidatesCount}{' '}
              {isAr ? 'بانتظار مراجعة المدير' : 'awaiting manager review'}
            </span>
          </div>

          <div className="divide-y divide-[#E4E9E4]">
            {autoCandidates.map((cand) => (
              <div
                key={cand.targetUser.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-black text-[#3B443B]">
                      {getRoleLabel(lang, cand.targetUser.role)} —{' '}
                      {cand.targetUser.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] text-[10px] font-extrabold font-mono-tabular">
                      {isAr ? 'الامتثال:' : 'Score:'}{' '}
                      {cand.metricsSnapshot.complianceScore}%
                    </span>
                    {(cand.metricsSnapshot.unexcusedAbsences ?? 0) > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] text-[10px] font-extrabold font-mono-tabular">
                        {isAr
                          ? `غياب بدون عذر: ${cand.metricsSnapshot.unexcusedAbsences}`
                          : `Unexcused Absences: ${cand.metricsSnapshot.unexcusedAbsences}`}
                      </span>
                    )}
                    {(cand.metricsSnapshot.lateArrivalsCount ?? 0) > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-extrabold font-mono-tabular">
                        {isAr
                          ? `تأخر: ${cand.metricsSnapshot.lateArrivalsCount}`
                          : `Late: ${cand.metricsSnapshot.lateArrivalsCount}`}
                      </span>
                    )}
                    {cand.alreadyIssuedInMonth && (
                      <span className="px-2 py-0.5 rounded-md bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] text-[10px] font-extrabold">
                        {isAr ? 'تم إرسال التنبيه الآلي' : 'Auto Alert Sent'}
                      </span>
                    )}
                  </div>
                  <ul className="text-xs text-[#991B1B] space-y-0.5 font-semibold">
                    {(isAr ? cand.reasonsAr : cand.reasonsEn).map((r, i) => (
                      <li key={i}>• {r}</li>
                    ))}
                  </ul>
                </div>

                <div className="shrink-0 flex flex-wrap items-center gap-2">
                  {onDraftAdminMinute && (
                    <button
                      type="button"
                      onClick={() => onDraftAdminMinute(cand.targetUser)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FEE2E2] hover:bg-[#FCA5A5]/60 text-[#991B1B] border border-[#FCA5A5] text-xs font-extrabold transition cursor-pointer"
                    >
                      <FileWarning className="w-3.5 h-3.5" />
                      <span>
                        {isAr ? 'تحرير محضر إداري' : 'Draft Admin Minute'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onOpenIssueAlertModal({
                        targetUserId: cand.targetUser.id,
                        evaluationMonth: monthKey,
                        autoCandidate: cand,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-xs font-extrabold transition cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>
                      {cand.alreadyIssuedInMonth
                        ? isAr
                          ? 'إرسال متابعة إضافية'
                          : 'Send Follow-up Alert'
                        : isAr
                          ? 'مراجعة وإرسال التنبيه'
                          : 'Review & Send Alert'}
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Role Filter & Staff Evaluation Table (Safety Manager) */}
      {isSafetyManager && (
        <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-sm overflow-hidden">
          <div className="p-4 border-b border-[#D8DFD8] bg-[#F8FAF8] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#3B443B]" />
              <h2 className="text-sm font-black text-[#3B443B]">
                {isAr
                  ? 'مؤشر الامتثال الشهري للمشرفين والموظفين'
                  : 'Monthly Compliance Directory (Supervisors & Officers)'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', ar: 'الكل', en: 'All' },
                  { id: 'supervisor', ar: 'مشرفو الورديات', en: 'Supervisors' },
                  { id: 'officer', ar: 'موظفو السلامة', en: 'Safety Officers' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTrackFilter(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    trackFilter === t.id
                      ? 'bg-[#3B443B] text-[#4ADE80]'
                      : 'bg-white text-[#4B5563] border border-[#D8DFD8]'
                  }`}
                >
                  {isAr ? t.ar : t.en}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setIsPrintingLog(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#47524A] hover:bg-[#3A433C] text-white text-xs font-extrabold transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>طباعة السجل / PDF</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead>
                <tr className="bg-[#3B443B] text-white">
                  <th className="py-2.5 px-4 text-start font-extrabold">
                    {isAr ? 'الموظف / المشرف' : 'Staff Member'}
                  </th>
                  <th className="py-2.5 px-3 text-start font-extrabold">
                    {isAr ? 'المسار التقييمي' : 'Evaluation Track'}
                  </th>
                  <th className="py-2.5 px-3 text-start font-extrabold">
                    {isAr ? 'المؤشر الرئيسي' : 'Primary KPI'}
                  </th>
                  <th className="py-2.5 px-3 text-center font-extrabold">
                    {isAr ? 'غياب بدون عذر / تأخر' : 'Absence / Late'}
                  </th>
                  <th className="py-2.5 px-3 text-center font-extrabold">
                    {isAr ? 'التنبيهات' : 'Alerts'}
                  </th>
                  <th className="py-2.5 px-3 text-center font-extrabold">
                    {isAr ? 'الامتثال النهائي' : 'Final Score'}
                  </th>
                  <th className="py-2.5 px-4 text-end font-extrabold">
                    {isAr ? 'إجراءات' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E9E4]">
                {visibleEvaluations.map((ev) => {
                  const isSelected = activeEvaluation?.user.id === ev.user.id;
                  return (
                    <tr
                      key={ev.user.id}
                      onClick={() => setSelectedUserId(ev.user.id)}
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-[#4ADE80]/12' : 'hover:bg-[#F8FAF8]'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-extrabold text-[#3B443B]">
                          {ev.localizedName}
                        </div>
                        <div className="text-[11px] text-[#4B5563]">
                          {getRoleLabel(lang, ev.user.role)} · #{ev.user.loginId}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#EEF2EE] text-[#3B443B] text-[11px] font-bold">
                          {ev.roleTrack === 'supervisor'
                            ? isAr
                              ? 'إشراف وردية'
                              : 'Supervisor'
                            : isAr
                              ? 'تنفيذ ميداني'
                              : 'Field Officer'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-[#3B443B] font-semibold">
                        {!ev.hasAttendanceData ? (
                          <span className="text-[#4B5563] font-bold">
                            لا يوجد دوام مسجل خلال {monthKey}
                          </span>
                        ) : ev.roleTrack === 'supervisor' ? (
                          isAr ? (
                            `ورديات ${ev.presentDays} · إشراف ${ev.supervisoryComplianceRate}% · تقارير يومية ${ev.dailyReportsSubmitted} · مراجعات ${ev.supervisorReviewsCompleted}`
                          ) : (
                            `Shifts ${ev.presentDays} · Sup ${ev.supervisoryComplianceRate}% · Daily ${ev.dailyReportsSubmitted} · Reviews ${ev.supervisorReviewsCompleted}`
                          )
                        ) : isAr ? (
                          `ورديات ${ev.presentDays} · مهام ${ev.tasksCompleted}/${ev.tasksAssigned} · جولات ${ev.inspectionsConducted} · بلاغات ${ev.incidentReportsSubmitted}`
                        ) : (
                          `Shifts ${ev.presentDays} · Tasks ${ev.tasksCompleted}/${ev.tasksAssigned} · Insp ${ev.inspectionsConducted}`
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="inline-flex flex-wrap items-center justify-center gap-1">
                          <span
                            title={
                              isAr
                                ? 'غياب بدون عذر (مستثنى الإجازات والراحة OFF)'
                                : 'Unexcused absences (excludes approved/sick leave & OFF)'
                            }
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-extrabold border whitespace-nowrap ${
                              ev.unexcusedAbsences > 0
                                ? 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]'
                                : 'bg-[#F4F6F4] text-[#4B5563] border-[#D8DFD8]'
                            }`}
                          >
                            {isAr ? 'غياب:' : 'Abs:'} {ev.unexcusedAbsences}
                          </span>
                          <span
                            title={
                              isAr
                                ? 'حالات التأخر عن بداية الوردية (مستثنى الإجازات والراحة OFF)'
                                : 'Late arrivals (excludes approved/sick leave & OFF)'
                            }
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono-tabular font-extrabold border whitespace-nowrap ${
                              ev.lateArrivalsCount > 0
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-[#F4F6F4] text-[#4B5563] border-[#D8DFD8]'
                            }`}
                          >
                            {isAr ? 'تأخر:' : 'Late:'} {ev.lateArrivalsCount}
                          </span>
                        </div>
                      </td>
                      <td
                        className="py-3 px-3 text-center font-mono-tabular font-extrabold"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenEmployeeAlertsLog(ev.user.id);
                        }}
                      >
                        <button
                          type="button"
                          title={
                            isAr
                              ? 'فتح سجل التنبيهات لهذا الموظف'
                              : 'Open performance alerts log for this staff member'
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition cursor-pointer ${
                            ev.alertsInMonth.length > 0
                              ? 'bg-[#FEE2E2] hover:bg-[#FCA5A5]/60 text-[#991B1B] border border-[#FCA5A5]'
                              : 'bg-[#F4F6F4] hover:bg-[#E4EAE4] text-[#166534] border border-[#D8DFD8]'
                          }`}
                        >
                          <span>{ev.alertsInMonth.length}</span>
                        </button>
                      </td>
                      <td className="py-3 px-3 text-center">
                        {!ev.hasAttendanceData ? (
                          ev.unexcusedAbsences > 0 ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] text-[11px] font-extrabold whitespace-nowrap">
                              {isAr ? 'غياب بدون عذر' : 'Unexcused Absence'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-[#F4F6F4] text-[#4B5563] border border-[#D8DFD8] text-[11px] font-extrabold whitespace-nowrap">
                              لا يوجد دوام مسجل
                            </span>
                          )
                        ) : (
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-lg font-mono-tabular font-black ${
                              ev.isNonCompliant || ev.finalComplianceScore < 80
                                ? 'bg-[#FEE2E2] text-[#991B1B]'
                                : 'bg-[#DCFCE7] text-[#166534]'
                            }`}
                          >
                            {ev.finalComplianceScore}%
                          </span>
                        )}
                      </td>
                      <td
                        className="py-3 px-4 text-end"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPrintEvaluation(ev)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F4F6F4] hover:bg-[#E4EAE4] text-[#3B443B] text-[11px] font-extrabold cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>{isAr ? 'كشف HR' : 'HR Print'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenIssueAlertModal({
                                targetUserId: ev.user.id,
                                evaluationMonth: monthKey,
                                autoCandidate: null,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>{isAr ? 'تنبيه' : 'Notice'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Selected Employee Detailed Evaluation Card + Alerts Log */}
      {activeEvaluation && (
        <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-sm overflow-hidden">
          <div className="p-5 border-b border-[#D8DFD8] bg-[#F8FAF8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-[#3B443B]">
                  {activeEvaluation.localizedName}
                </h2>
                <span className="px-2.5 py-0.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold">
                  {getRoleLabel(lang, activeEvaluation.user.role)}
                </span>
                {!activeEvaluation.hasAttendanceData ? (
                  <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-black bg-[#F4F6F4] text-[#4B5563] border border-[#D8DFD8]">
                    لا يوجد دوام مسجل
                  </span>
                ) : (
                  <span
                    className={`px-2.5 py-0.5 rounded-lg text-[11px] font-black font-mono-tabular ${
                      activeEvaluation.isNonCompliant ||
                      activeEvaluation.finalComplianceScore < 80
                        ? 'bg-[#FEE2E2] text-[#991B1B]'
                        : 'bg-[#DCFCE7] text-[#166534]'
                    }`}
                  >
                    {isAr ? 'الامتثال النهائي:' : 'Final Score:'}{' '}
                    {activeEvaluation.finalComplianceScore}%
                  </span>
                )}
                <span className="px-2.5 py-0.5 rounded-lg bg-[#EEF2EE] text-[#3B443B] text-[11px] font-extrabold font-mono-tabular">
                  الورديات الحاضرة: {activeEvaluation.presentDays}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold font-mono-tabular border ${
                    activeEvaluation.unexcusedAbsences > 0
                      ? 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]'
                      : 'bg-[#F4F6F4] text-[#4B5563] border-[#D8DFD8]'
                  }`}
                >
                  {isAr ? 'غياب بدون عذر:' : 'Unexcused Absence:'}{' '}
                  {activeEvaluation.unexcusedAbsences}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold font-mono-tabular border ${
                    activeEvaluation.lateArrivalsCount > 0
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-[#F4F6F4] text-[#4B5563] border-[#D8DFD8]'
                  }`}
                >
                  {isAr ? 'تأخر:' : 'Late:'}{' '}
                  {activeEvaluation.lateArrivalsCount}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-black font-mono-tabular border ${
                    activeEvaluation.disciplineIndex >= 85
                      ? 'bg-[#DCFCE7] text-[#166534] border-[#86EFAC]'
                      : activeEvaluation.disciplineIndex >= 70
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]'
                  }`}
                >
                  {isAr ? 'مؤشر الانضباط:' : 'Discipline:'}{' '}
                  {activeEvaluation.disciplineIndex}%
                  {activeEvaluation.adminMinutePenaltyPoints > 0
                    ? ` (خصم محاضر -${activeEvaluation.adminMinutePenaltyPoints})`
                    : ''}
                </span>
              </div>
              <p className="text-xs text-[#4B5563] mt-1">
                {activeEvaluation.roleTrack === 'supervisor'
                  ? isAr
                    ? 'معايير التقييم الإشرافي (التقارير اليومية، مراجعة واعتماد الجولات والمهام، متابعة وإغلاق البلاغات)'
                    : 'Supervisory Oversight Metrics (Daily Reports, Inspection & Task Approvals, Incident Follow-up)'
                  : isAr
                    ? 'معايير التنفيذ الميداني (إنجاز المهام، الجولات التفتيشية الميدانية، البلاغات والتقارير)'
                    : 'Field Execution Metrics (Task Completion, Field Inspections, Incident Reports)'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onPrintEvaluation(activeEvaluation)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold transition cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#4ADE80]" />
                <span>
                  {isAr
                    ? 'طباعة تقييم الموارد البشرية (HR)'
                    : 'Print HR Evaluation Sheet'}
                </span>
              </button>
              {isSafetyManager && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenIssueAlertModal({
                      targetUserId: activeEvaluation.user.id,
                      evaluationMonth: monthKey,
                      autoCandidate: null,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black transition cursor-pointer"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>{isAr ? 'إصدار تنبيه' : 'Issue Notice'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Role-Specific Metric Tiles */}
          <div className="p-5 grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-[#E4E9E4]">
            {activeEvaluation.roleTrack === 'supervisor' ? (
              <>
                <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8]">
                  <div className="text-[11px] font-bold text-[#4B5563]">
                    {isAr ? 'الامتثال الإشرافي' : 'Supervisory Compliance'}
                  </div>
                  <div className="text-xl font-black font-mono-tabular text-[#3B443B] mt-1">
                    {activeEvaluation.supervisoryComplianceRate}%
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8]">
                  <div className="text-[11px] font-bold text-[#4B5563]">
                    {isAr ? 'التقارير اليومية للسلامة' : 'Daily Safety Reports'}
                  </div>
                  <div className="text-xl font-black font-mono-tabular text-[#3B443B] mt-1">
                    {activeEvaluation.dailyReportsSubmitted}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8]">
                  <div className="text-[11px] font-bold text-[#4B5563]">
                    {isAr ? 'مراجعات الجولات والمهام' : 'Inspections & Task Reviews'}
                  </div>
                  <div className="text-xl font-black font-mono-tabular text-[#3B443B] mt-1">
                    {activeEvaluation.supervisorReviewsCompleted}{' '}
                    <span className="text-xs font-bold text-[#4B5563]">
                      ({activeEvaluation.reviewedReportsCount}/
                      {activeEvaluation.reviewedTasksCount})
                    </span>
                  </div>
                </div>
                <div
                  className={`p-3.5 rounded-xl border ${
                    activeEvaluation.overdueShiftReportsCount > 0
                      ? 'bg-[#FEE2E2] border-[#FCA5A5]'
                      : 'bg-[#DCFCE7] border-[#86EFAC]'
                  }`}
                >
                  <div className="text-[11px] font-bold text-[#3B443B]">
                    {isAr ? 'بلاغات متأخرة (>48س)' : 'Overdue Reports (>48h)'}
                  </div>
                  <div
                    className={`text-xl font-black font-mono-tabular mt-1 ${
                      activeEvaluation.overdueShiftReportsCount > 0
                        ? 'text-[#991B1B]'
                        : 'text-[#166534]'
                    }`}
                  >
                    {activeEvaluation.overdueShiftReportsCount}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div
                  className={`p-3.5 rounded-xl border ${
                    activeEvaluation.hasAttendanceData &&
                    activeEvaluation.tasksAssigned > 0 &&
                    activeEvaluation.taskCompletionRate < 80
                      ? 'bg-[#FEE2E2] border-[#FCA5A5]'
                      : 'bg-[#F4F6F4] border-[#D8DFD8]'
                  }`}
                >
                  <div className="text-[11px] font-bold text-[#4B5563]">
                    {isAr ? 'الورديات الحاضرة / إنجاز المهام' : 'Present Shifts / Tasks'}
                  </div>
                  <div className="text-xl font-black font-mono-tabular text-[#3B443B] mt-1">
                    {activeEvaluation.presentDays}{' '}
                    <span className="text-xs font-bold text-[#4B5563]">
                      وردية · مهام {activeEvaluation.tasksCompleted}/
                      {activeEvaluation.tasksAssigned}
                    </span>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8]">
                  <div className="text-[11px] font-bold text-[#4B5563]">
                    {isAr ? 'الجولات التفتيشية' : 'Field Inspections'}
                  </div>
                  <div className="text-xl font-black font-mono-tabular text-[#3B443B] mt-1">
                    {activeEvaluation.inspectionsConducted}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8]">
                  <div className="text-[11px] font-bold text-[#4B5563]">
                    {isAr ? 'البلاغات والتقارير المرفوعة' : 'Incident & Safety Reports'}
                  </div>
                  <div className="text-xl font-black font-mono-tabular text-[#3B443B] mt-1">
                    {activeEvaluation.incidentReportsSubmitted}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#DCFCE7] border border-[#86EFAC]">
                  <div className="text-[11px] font-bold text-[#3B443B]">
                    {isAr ? 'إجمالي الأنشطة الميدانية' : 'Total Field Activities'}
                  </div>
                  <div className="text-xl font-black font-mono-tabular text-[#166534] mt-1">
                    {activeEvaluation.tasksCompleted +
                      activeEvaluation.inspectionsConducted +
                      activeEvaluation.incidentReportsSubmitted}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Monthly Attendance Discipline Row (Absence & Lateness — Excludes Approved Leave, Sick Leave & Weekly OFF) */}
          <div className="px-5 py-3.5 bg-[#F8FAF8] border-b border-[#E4E9E4] grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div
              className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                activeEvaluation.unexcusedAbsences > 0
                  ? 'bg-[#FEE2E2]/60 border-[#FCA5A5]'
                  : 'bg-white border-[#D8DFD8]'
              }`}
            >
              <div>
                <div className="text-xs font-black text-[#3B443B]">
                  {isAr ? 'غياب بدون عذر' : 'Unexcused Absences'}
                </div>
                <div className="text-[10px] font-semibold text-[#4B5563] mt-0.5">
                  {isAr
                    ? 'من كشف التحضير الشهري (تُستثنى الإجازات الرسمية والمرضية و OFF)'
                    : 'From shift attendance (excludes approved/sick leave & OFF)'}
                </div>
              </div>
              <div
                className={`text-xl font-black font-mono-tabular shrink-0 ${
                  activeEvaluation.unexcusedAbsences > 0
                    ? 'text-[#991B1B]'
                    : 'text-[#166534]'
                }`}
              >
                {activeEvaluation.unexcusedAbsences}
              </div>
            </div>

            <div
              className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                activeEvaluation.lateArrivalsCount > 0
                  ? 'bg-amber-50 border-amber-200'
                  : 'bg-white border-[#D8DFD8]'
              }`}
            >
              <div>
                <div className="text-xs font-black text-[#3B443B]">
                  {isAr ? 'تأخر عن الوردية' : 'Late Arrivals'}
                </div>
                <div className="text-[10px] font-semibold text-[#4B5563] mt-0.5">
                  {isAr
                    ? 'مرصود من توقيت التحضير للورديات الحاضرة (تُستثنى الإجازات و OFF)'
                    : 'Tracked from on-duty check-ins (excludes leave & OFF)'}
                </div>
              </div>
              <div
                className={`text-xl font-black font-mono-tabular shrink-0 ${
                  activeEvaluation.lateArrivalsCount > 0
                    ? 'text-amber-800'
                    : 'text-[#166534]'
                }`}
              >
                {activeEvaluation.lateArrivalsCount}
              </div>
            </div>
          </div>

          {/* Performance & Compliance Alerts Log Section */}
          <div
            ref={alertsLogSectionRef}
            className={`p-5 space-y-3 transition-colors ${
              highlightAlertsLog ? 'bg-[#DCFCE7]/25' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-[#3B443B] flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-[#3B443B]" />
                <span>
                  {isAr
                    ? 'سجل التنبيهات ومخالفات الامتثال | Performance Alerts Log'
                    : 'Performance & Compliance Alerts Log'}
                </span>
              </h3>
              <span className="text-xs font-mono-tabular font-bold text-[#4B5563]">
                {activeEvaluation.alertsInMonth.length}{' '}
                {isAr ? 'سجل' : 'record(s)'}
              </span>
            </div>

            {activeEvaluation.alertsInMonth.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#DCFCE7] border border-[#86EFAC] text-[#166534] text-xs font-extrabold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {isAr
                    ? 'لا توجد تنبيهات أداء أو مخالفات امتثال مسجلة خلال هذه الفترة.'
                    : 'No performance notices or compliance alerts recorded for this period.'}
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeEvaluation.alertsInMonth.map((al) => {
                  const isTargetCurrentUser = matchesEmployeeIdentifier(
                    [al.targetUserId, al.targetLoginId],
                    currentUser
                  );
                  const isConfirmingDelete = confirmingDeleteAlertId === al.id;
                  const isDeletingThis = deletingAlertId === al.id;
                  return (
                    <div
                      key={al.id}
                      className={`p-4 rounded-xl border space-y-2 ${
                        al.severity === 'formal_warning'
                          ? 'bg-[#FEE2E2]/40 border-[#FCA5A5]'
                          : 'bg-[#F8FAF8] border-[#D8DFD8]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold ${
                              al.severity === 'formal_warning'
                                ? 'bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5]'
                                : 'bg-[#3B443B] text-[#4ADE80]'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3" />
                            {getPerformanceAlertSeverityLabel(al.severity, lang)}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-white border border-[#D8DFD8] text-[11px] font-bold text-[#3B443B]">
                            {getPerformanceAlertSourceLabel(al.source, lang)}
                          </span>
                          <span className="text-xs font-extrabold text-[#3B443B]">
                            {getPerformanceAlertCategoryLabel(
                              al.category,
                              lang,
                              al.customCategoryLabel
                            )}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-mono-tabular font-bold text-[#4B5563]">
                            {al.incidentDate}
                          </span>
                          {isSafetyManager && onDraftAdminMinute && (
                            <button
                              type="button"
                              onClick={() =>
                                onDraftAdminMinute(activeEvaluation.user)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-[11px] font-extrabold transition cursor-pointer"
                            >
                              <FileWarning className="w-3.5 h-3.5" />
                              <span>
                                {isAr
                                  ? 'تحرير محضر إداري'
                                  : 'Draft Admin Minute'}
                              </span>
                            </button>
                          )}
                          {isSafetyManager && onDeleteAlert && (
                            isConfirmingDelete ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isDeletingThis}
                                  onClick={() =>
                                    void handleConfirmDeleteAlert(al.id)
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>
                                    {isDeletingThis
                                      ? isAr
                                        ? 'جارٍ الحذف...'
                                        : 'Deleting...'
                                      : isAr
                                        ? 'تأكيد الحذف'
                                        : 'Confirm Delete'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeletingThis}
                                  onClick={() =>
                                    setConfirmingDeleteAlertId(null)
                                  }
                                  className="px-2 py-1 rounded-lg bg-white border border-[#D8DFD8] text-[#3B443B] text-[11px] font-bold cursor-pointer"
                                >
                                  {isAr ? 'إلغاء' : 'Cancel'}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmingDeleteAlertId(al.id)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEE2E2] hover:bg-[#FCA5A5]/70 text-[#991B1B] border border-[#FCA5A5] text-[11px] font-extrabold transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>
                                  {isAr
                                    ? 'حذف التنبيه | Delete Notice'
                                    : 'Delete Notice | حذف التنبيه'}
                                </span>
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm text-[#3B443B] whitespace-pre-line leading-relaxed">
                        {al.description}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E4E9E4] text-[11px]">
                        <span className="text-[#4B5563] font-semibold">
                          {isAr ? 'أصدره:' : 'Issued by:'}{' '}
                          <strong className="text-[#3B443B]">
                            {al.issuedByName}
                          </strong>
                        </span>

                        {al.acknowledgedAt ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] font-extrabold font-mono-tabular">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {isAr ? 'تم تأكيد الاطلاع:' : 'Acknowledged:'}{' '}
                              {formatMakkahTimestamp(al.acknowledgedAt)}
                            </span>
                          </span>
                        ) : isTargetCurrentUser ? (
                          <button
                            type="button"
                            disabled={acknowledgingId === al.id}
                            onClick={() => handleAckClick(al.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black shadow-sm transition cursor-pointer disabled:opacity-50"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>
                              {acknowledgingId === al.id
                                ? isAr
                                  ? 'جارٍ التوثيق...'
                                  : 'Saving...'
                                : isAr
                                  ? 'تأكيد الاطلاع'
                                  : 'Acknowledge Notice'}
                            </span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEE2E2] text-[#991B1B] font-extrabold">
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                              {isAr
                                ? 'بانتظار اطلاع الموظف'
                                : 'Pending Acknowledgement'}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <PullmanLogTablePrintPortal
        open={isPrintingLog}
        onClose={() => setIsPrintingLog(false)}
        titleAr={`كشف تقييم الأداء والامتثال الشهري (${monthKey})`}
        subtitleAr="تقرير شامل لمؤشر الامتثال الشهري للمشرفين وموظفي السلامة — فندق بولمان زمزم مكة"
        preparedByName={currentUser.name}
        stats={(() => {
          const withAtt = visibleEvaluations.filter((e) => e.hasAttendanceData);
          const avgScore =
            withAtt.length > 0
              ? Math.round(
                  withAtt.reduce((s, e) => s + e.finalComplianceScore, 0) /
                    withAtt.length
                )
              : 0;
          const nonCompliant = withAtt.filter(
            (e) => e.isNonCompliant || e.finalComplianceScore < 80
          ).length;
          const totalAlerts = visibleEvaluations.reduce(
            (s, e) => s + e.alertsInMonth.length,
            0
          );
          return [
            { label: 'إجمالي الكادر', value: visibleEvaluations.length },
            {
              label: 'متوسط الامتثال الشهري',
              value: withAtt.length > 0 ? `${avgScore}%` : '—',
              tone: 'green' as const,
            },
            {
              label: 'دون حد الامتثال (80%)',
              value: nonCompliant,
              tone: nonCompliant > 0 ? ('red' as const) : ('default' as const),
            },
            {
              label: 'إجمالي التنبيهات',
              value: totalAlerts,
              tone: totalAlerts > 0 ? ('amber' as const) : ('default' as const),
            },
          ];
        })()}
        columns={[
          { key: 'staff', label: 'الموظف / المشرف' },
          { key: 'badge', label: 'الرقم الوظيفي', mono: true, align: 'center' },
          { key: 'track', label: 'المسار التقييمي', align: 'center' },
          { key: 'kpi', label: 'المؤشر الرئيسي' },
          { key: 'attendance', label: 'غياب / تأخر', align: 'center' },
          { key: 'alerts', label: 'التنبيهات', mono: true, align: 'center' },
          { key: 'score', label: 'الامتثال النهائي', align: 'center' },
        ]}
        rows={visibleEvaluations.map<PrintLogRow>((ev) => ({
          id: ev.user.id,
          cells: {
            staff: ev.localizedName,
            badge: `#${ev.user.loginId}`,
            track:
              ev.roleTrack === 'supervisor' ? 'إشراف وردية' : 'تنفيذ ميداني',
            kpi: !ev.hasAttendanceData
              ? `لا يوجد دوام مسجل خلال ${monthKey}`
              : ev.roleTrack === 'supervisor'
                ? `ورديات ${ev.presentDays} · إشراف ${ev.supervisoryComplianceRate}% · تقارير يومية ${ev.dailyReportsSubmitted} · مراجعات ${ev.supervisorReviewsCompleted}`
                : `ورديات ${ev.presentDays} · مهام ${ev.tasksCompleted}/${ev.tasksAssigned} · جولات ${ev.inspectionsConducted} · بلاغات ${ev.incidentReportsSubmitted}`,
            attendance: `غياب: ${ev.unexcusedAbsences} · تأخر: ${ev.lateArrivalsCount}`,
            alerts: String(ev.alertsInMonth.length),
            score: !ev.hasAttendanceData
              ? ev.unexcusedAbsences > 0
                ? 'غياب بدون عذر'
                : 'لا يوجد دوام'
              : `${ev.finalComplianceScore}%`,
          },
        }))}
      />
    </div>
  );
}
