import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileDown,
  Lock,
  MessageCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Stamp,
  Unlock,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  DailyOperationalDigestCards,
  StructuredNotesKeyValueCard,
} from '../components/DailyOperationalDigestCards';
import {
  ManagerBatchActionBar,
  ManagerBatchConfirmModal,
  ManagerBatchSelectionHeader,
  ManagerRowCheckbox,
  ManagerSealedBadge,
  ReportUpdateHistorySection,
} from '../components/ManagerBatchApprovalControls';
import { MonthlyArchivePurgeCard } from '../components/MonthlyArchivePurgeCard';
import { MonthScopeToggle } from '../components/MonthScopeToggle';
import {
  buildOfficialStamp,
  OfficialApprovalStampsRow,
  OfficialDigitalStampControl,
  synthesizeLegacyStamp,
} from '../components/OfficialDigitalStamp';
import { SeverityIndicator, StatusIndicator } from '../components/StatusIndicator';
import { SuperAdminRecordActions } from '../components/SuperAdminRecordActions';
import { DEFAULT_DAILY_INSPECTION_AXES } from '../constants';
import { getShiftLabel, localizeAreaLabel, localizeZoneLabel } from '../i18n';
import {
  isManagerTier,
  type AdminViolationMinute,
  type DailyInspectionAxis,
  type HseReport,
  type HseTask,
  type Language,
  type MedicalCase,
  type OfficialApprovalStamp,
  type PerformanceAlert,
  type ReportUpdateLogEntry,
  type ShiftAttendanceRecord,
  type ShiftHandoverRecord,
  type SupervisorDailyReport,
  type UserAccount,
  type UserRole,
} from '../types';
import { downloadReportsCsv } from '../utils/csvExport';
import type { MonthlyArchiveDataset } from '../utils/monthlyArchiveExport';
import {
  getCurrentRiyadhMonthKey,
  matchesReportMonthScope,
  type MonthScopeMode,
} from '../utils/monthScope';
import {
  canUnlockApprovedRecord,
  isRecordLockedAfterApproval,
  isSystemAdmin,
} from '../utils/permissions';
import {
  isReportAwaitingManagerFinalSeal,
  isReportInManagerFinalQueue,
} from '../utils/supervisorReview';
import {
  getDailyReportEffectiveStage,
  isSupervisorReviewedDailyReport,
} from './SupervisorDailyReportView';

export type FinalReportApprovalFilter =
  | 'all'
  | 'awaiting_manager'
  | 'manager_approved';

interface FinalReportsViewProps {
  lang: Language;
  userRole: UserRole;
  currentUser?: UserAccount;
  reports: HseReport[];
  tasks?: HseTask[];
  dailyReports?: SupervisorDailyReport[];
  inspectionAxes?: DailyInspectionAxis[];
  initialApprovalFilter?: FinalReportApprovalFilter | null;
  onConsumeInitialApprovalFilter?: () => void;
  onInspectReport: (reportId: string) => void;
  onPrintReport: (reportId: string) => void;
  onSaveReportFile: (report: HseReport) => void;
  onShareWhatsApp: (report: HseReport) => void;
  onManagerApproveReport: (
    reportId: string,
    managerNotes: string,
    signatureDataUrl: string,
    managerStamp?: OfficialApprovalStamp
  ) => void;
  onManagerReturnToSupervisor: (reportId: string, managerNotes: string) => void;
  onManagerApproveTask?: (taskId: string, managerNotes: string) => void | Promise<void>;
  onManagerReturnTask?: (taskId: string, managerNotes: string) => void | Promise<void>;
  onManagerApproveDailyReport?: (
    reportId: string,
    managerNotes: string,
    signatureDataUrl?: string,
    managerStamp?: OfficialApprovalStamp
  ) => void;
  onManagerReturnDailyReport?: (reportId: string, returnNotes: string) => void;
  onUnlockReport?: (reportId: string) => void;
  onUnlockDailyReport?: (reportId: string) => void;
  onRecompileDailyReport?: (rep: SupervisorDailyReport) => Promise<void> | void;
  onPrintDailyReport?: (rep: SupervisorDailyReport) => void;
  onPreviewPhoto?: (src: string) => void;
  canBatchApprove?: boolean;
  onBatchApproveReports?: (payload: {
    reportIds: string[];
    dailyReportIds?: string[];
  }) => Promise<boolean>;
  canManageRecords?: boolean;
  onAdminEditReport?: (report: HseReport) => void;
  onAdminDeleteReport?: (report: HseReport) => void;
  onAdminEditDailyReport?: (rep: SupervisorDailyReport) => void;
  onAdminDeleteDailyReport?: (rep: SupervisorDailyReport) => void;
  canAccessMonthlyArchive?: boolean;
  medicalCases?: MedicalCase[];
  shiftAttendances?: ShiftAttendanceRecord[];
  shiftHandovers?: ShiftHandoverRecord[];
  adminMinutes?: AdminViolationMinute[];
  performanceAlerts?: PerformanceAlert[];
  users?: UserAccount[];
  onExecuteMonthlySafePurge?: (
    dataset: MonthlyArchiveDataset
  ) => Promise<{
    ok: boolean;
    deletedDocsCount: number;
    deletedMediaCount: number;
    updatedLogs?: ReportUpdateLogEntry[];
  }>;
}

export function FinalReportsView({
  lang,
  userRole,
  currentUser,
  reports,
  tasks = [],
  dailyReports = [],
  inspectionAxes = DEFAULT_DAILY_INSPECTION_AXES,
  initialApprovalFilter,
  onConsumeInitialApprovalFilter,
  onInspectReport,
  onPrintReport,
  onSaveReportFile,
  onShareWhatsApp,
  onManagerApproveReport,
  onManagerReturnToSupervisor,
  onManagerApproveTask,
  onManagerReturnTask,
  onManagerApproveDailyReport,
  onManagerReturnDailyReport,
  onUnlockReport,
  onUnlockDailyReport,
  onRecompileDailyReport,
  onPrintDailyReport,
  canBatchApprove = false,
  onBatchApproveReports,
  canManageRecords = false,
  onAdminEditReport,
  onAdminDeleteReport,
  onAdminEditDailyReport,
  onAdminDeleteDailyReport,
  canAccessMonthlyArchive = false,
  medicalCases = [],
  shiftAttendances = [],
  shiftHandovers = [],
  adminMinutes = [],
  performanceAlerts = [],
  users = [],
  onExecuteMonthlySafePurge,
}: FinalReportsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [approvalFilter, setApprovalFilter] =
    useState<FinalReportApprovalFilter>(initialApprovalFilter || 'all');
  const [signingReport, setSigningReport] = useState<HseReport | null>(null);
  const [managerNotesDraft, setManagerNotesDraft] = useState('');
  const [managerStampDraft, setManagerStampDraft] =
    useState<OfficialApprovalStamp | null>(null);

  const [returningReport, setReturningReport] = useState<HseReport | null>(null);
  const [returnReason, setReturnReason] = useState('');

  const [signingDailyReport, setSigningDailyReport] =
    useState<SupervisorDailyReport | null>(null);
  const [dailyManagerNotesDraft, setDailyManagerNotesDraft] = useState('');
  const [dailyManagerStampDraft, setDailyManagerStampDraft] =
    useState<OfficialApprovalStamp | null>(null);

  const [returningDailyReport, setReturningDailyReport] =
    useState<SupervisorDailyReport | null>(null);
  const [dailyReturnReason, setDailyReturnReason] = useState('');

  useEffect(() => {
    if (initialApprovalFilter) {
      setApprovalFilter(initialApprovalFilter);
      setSearchQuery('');
      onConsumeInitialApprovalFilter?.();
    }
  }, [initialApprovalFilter, onConsumeInitialApprovalFilter]);

  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [selectedDailyIds, setSelectedDailyIds] = useState<string[]>([]);
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [recompilingDailyId, setRecompilingDailyId] = useState<string | null>(
    null
  );

  const [taskManagerNotesMap, setTaskManagerNotesMap] = useState<
    Record<string, string>
  >({});

  const [monthScope, setMonthScope] = useState<MonthScopeMode>('current_month');
  const currentRiyadhMonth = getCurrentRiyadhMonthKey();

  // Include ALL records awaiting Manager approval/stamp/signature (emergencies, entrapments,
  // incident investigations, escalated/high-risk/pending-manager field reports & inspections)
  // as well as records stamped/approved by the Safety Manager.
  const allConfirmedList = [...reports]
    .filter((r) => isReportInManagerFinalQueue(r))
    .sort((a, b) => {
      const ta = new Date(a.createdAt || a.updatedAt || 0).getTime();
      const tb = new Date(b.createdAt || b.updatedAt || 0).getTime();
      return tb - ta;
    });

  const currentMonthConfirmedCount = allConfirmedList.filter((r) =>
    matchesReportMonthScope(r, 'current_month', currentRiyadhMonth)
  ).length;

  const confirmedList = allConfirmedList.filter((r) =>
    matchesReportMonthScope(r, monthScope, currentRiyadhMonth)
  );

  const filtered = confirmedList.filter((r) => {
    const isAwaitingManager = isReportAwaitingManagerFinalSeal(r);
    const isManagerApproved =
      !isAwaitingManager &&
      (r.status === 'approved' || Boolean(r.managerApprovedAt));
    if (approvalFilter === 'awaiting_manager' && !isAwaitingManager)
      return false;
    if (approvalFilter === 'manager_approved' && !isManagerApproved)
      return false;

    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      r.title.toLowerCase().includes(q) ||
      r.id.toLowerCase().includes(q) ||
      r.floor.toLowerCase().includes(q) ||
      r.createdByName.toLowerCase().includes(q)
    );
  });

  // Routine field tasks are approved directly by the Supervisor and NEVER appear in Safety Manager Final Approval.
  void tasks;
  const filteredTasks: HseTask[] = [];

  // Consolidated Daily Reports are managed in their own dedicated "التقارير اليومية الموحدة" view,
  // keeping Safety Manager Final Approval strictly limited to emergencies, entrapments, and investigations.
  void dailyReports;
  const filteredDaily: SupervisorDailyReport[] = [];

  const totalMatchingCount = filtered.length;

  const isManager = isSystemAdmin(currentUser) || isManagerTier(userRole);
  // Exclusive Safety Manager official approval & batch stamping guard (blocked for 0000, 9999, preview mode, supervisors, officers)
  const canOfficialManagerStamp = Boolean(canBatchApprove);
  const canUseBatch = Boolean(canBatchApprove && onBatchApproveReports);
  const canUnlock = canUnlockApprovedRecord(currentUser);

  const selectableReports = useMemo(
    () =>
      filtered.filter((r) => r.status !== 'approved' && !r.managerApprovedAt),
    [filtered]
  );
  const selectableDaily = useMemo(
    () =>
      filteredDaily.filter(
        (d) =>
          getDailyReportEffectiveStage(d) !== 'approved' && !d.managerApprovedAt
      ),
    [filteredDaily]
  );

  const selectableReportIdSet = useMemo(
    () => new Set(selectableReports.map((r) => r.id)),
    [selectableReports]
  );
  const selectableDailyIdSet = useMemo(
    () => new Set(selectableDaily.map((d) => d.id)),
    [selectableDaily]
  );

  const activeSelectedReportIds = useMemo(
    () => selectedReportIds.filter((id) => selectableReportIdSet.has(id)),
    [selectedReportIds, selectableReportIdSet]
  );
  const activeSelectedDailyIds = useMemo(
    () => selectedDailyIds.filter((id) => selectableDailyIdSet.has(id)),
    [selectedDailyIds, selectableDailyIdSet]
  );

  const activeSelectedReportSet = useMemo(
    () => new Set(activeSelectedReportIds),
    [activeSelectedReportIds]
  );
  const activeSelectedDailySet = useMemo(
    () => new Set(activeSelectedDailyIds),
    [activeSelectedDailyIds]
  );

  const totalSelectableCount = selectableReports.length + selectableDaily.length;
  const totalSelectedCount =
    activeSelectedReportIds.length + activeSelectedDailyIds.length;
  const allSelectableSelected =
    totalSelectableCount > 0 && totalSelectedCount === totalSelectableCount;

  const toggleReportSelection = (id: string) => {
    setSelectedReportIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleDailySelection = (id: string) => {
    setSelectedDailyIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (allSelectableSelected) {
      setSelectedReportIds([]);
      setSelectedDailyIds([]);
    } else {
      setSelectedReportIds(selectableReports.map((r) => r.id));
      setSelectedDailyIds(selectableDaily.map((d) => d.id));
    }
  };

  const handleClearSelection = () => {
    setSelectedReportIds([]);
    setSelectedDailyIds([]);
  };

  const handleConfirmBatchApprove = async () => {
    if (!onBatchApproveReports || totalSelectedCount === 0) return;
    setBatchSubmitting(true);
    try {
      const ok = await onBatchApproveReports({
        reportIds: activeSelectedReportIds,
        dailyReportIds: activeSelectedDailyIds,
      });
      if (ok) {
        handleClearSelection();
        setConfirmBatchOpen(false);
      }
    } finally {
      setBatchSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-full overflow-x-hidden">
      <section className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E] space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
              {lang === 'ar'
                ? 'مركز الاعتماد التنفيذي · فندق بولمان زمزم مكة'
                : 'Executive Sign-Off Center · Pullman Zamzam Makkah'}
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white">
              {isManager
                ? 'الاعتماد النهائي لمدير السلامة والتقارير المعتمدة'
                : 'التقارير المرفوعة لمدير السلامة'}
            </h2>
            <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed">
              {isManager
                ? 'مراجعة بلاغات الطوارئ والاحتجاز وتقارير التحقيق في الحوادث، إضافة الاعتماد والختم الإلكتروني الرسمي لمدير السلامة، أو إعادتها للتعديل، وطباعة النسخة المعتمدة.'
                : 'سجل بلاغات الطوارئ والاحتجاز وتقارير التحقيق المرفوعة لمدير السلامة مع متابعة حالة الاعتماد والختم النهائي.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadReportsCsv(filtered, lang, 'pullman-final-hse-reports')
                }
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs sm:text-sm font-extrabold cursor-pointer whitespace-nowrap shadow-sm transition"
              >
                <Download className="w-4 h-4 text-[#1A241A]" />
                <span>{lang === 'ar' ? 'تصدير CSV' : 'Export CSV'}</span>
              </button>
            )}
            <span className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-white font-extrabold text-xs font-mono-tabular whitespace-nowrap">
              {lang === 'ar'
                ? `الإجمالي: ${totalMatchingCount}`
                : `Total: ${totalMatchingCount}`}
            </span>
          </div>
        </div>
      </section>

      {canAccessMonthlyArchive && onExecuteMonthlySafePurge && (
        <MonthlyArchivePurgeCard
          canAccess={canAccessMonthlyArchive}
          currentUser={currentUser}
          reports={reports}
          medicalCases={medicalCases}
          shiftAttendances={shiftAttendances}
          shiftHandovers={shiftHandovers}
          tasks={tasks}
          dailyReports={dailyReports}
          adminMinutes={adminMinutes}
          performanceAlerts={performanceAlerts}
          users={users}
          inspectionAxes={inspectionAxes}
          onExecuteSafePurge={onExecuteMonthlySafePurge}
        />
      )}

      <section className="bg-white rounded-2xl p-4 border border-[#D8DFD8] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              {
                id: 'all',
                ar: 'جميع المرفوعة',
                en: 'All Escalated',
              },
              {
                id: 'awaiting_manager',
                ar: 'بانتظار اعتماد المدير',
                en: 'Awaiting Manager Sign-off',
              },
              {
                id: 'manager_approved',
                ar: 'معتمدة نهائياً من المدير',
                en: 'Manager Approved',
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setApprovalFilter(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer whitespace-nowrap ${
                approvalFilter === tab.id
                  ? 'bg-[#3B443B] text-white border-[#3B443B] shadow-xs'
                  : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:bg-[#F4F6F4]'
              }`}
            >
              {lang === 'ar' ? tab.ar : tab.en}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <MonthScopeToggle
            value={monthScope}
            onChange={setMonthScope}
            currentMonthCount={currentMonthConfirmedCount}
            allCount={allConfirmedList.length}
          />
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث...' : 'Search...'}
              className="ps-9 pe-3 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-xs font-semibold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
            />
          </div>

          {approvalFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setApprovalFilter('all')}
              className="px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-extrabold cursor-pointer"
            >
              {lang === 'ar' ? 'عرض كافة التقارير' : 'Show All Reports'}
            </button>
          )}
        </div>
      </section>

      <ManagerBatchActionBar
        canBatchApprove={canUseBatch}
        selectedCount={totalSelectedCount}
        isSubmitting={batchSubmitting}
        onOpenConfirm={() => setConfirmBatchOpen(true)}
        onClearSelection={handleClearSelection}
        lang={lang}
      />

      <ManagerBatchSelectionHeader
        canBatchApprove={canUseBatch}
        selectableCount={totalSelectableCount}
        selectedCount={totalSelectedCount}
        allSelected={allSelectableSelected}
        onToggleSelectAll={handleToggleSelectAll}
        onClearSelection={handleClearSelection}
        lang={lang}
      />

      {filteredDaily.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-[#3B443B] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#3B443B]" />
              <span>
                {`التقارير اليومية الموحدة لمدير السلامة (${filteredDaily.length})`}
              </span>
            </h3>
          </div>

          <div className="space-y-4">
            {filteredDaily.map((dr) => {
              const stage = getDailyReportEffectiveStage(dr);
              const isApproved = stage === 'approved';
              const isDailyLocked = isRecordLockedAfterApproval(dr);
              const axesForReport =
                dr.axesSnapshot && dr.axesSnapshot.length > 0
                  ? dr.axesSnapshot
                  : inspectionAxes;
              const obsCount = axesForReport.filter(
                (ax) => dr.sections?.[ax.key]?.status === 'non_compliant'
              ).length;
              const compCount = axesForReport.filter(
                (ax) =>
                  !dr.sections?.[ax.key] ||
                  dr.sections[ax.key].status === 'compliant'
              ).length;

              const isDailySelected = activeSelectedDailySet.has(dr.id);

              return (
                <article
                  key={dr.id}
                  className={`rounded-2xl p-5 sm:p-6 border space-y-4 transition ${
                    isDailySelected
                      ? 'bg-[#F4FBF6] border-[#4ADE80] ring-1 ring-[#4ADE80]/50'
                      : isApproved
                        ? 'bg-white border-[#4ADE80]/60'
                        : 'bg-white border-[#D8DFD8]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
                      {canUseBatch && !isApproved && (
                        <ManagerRowCheckbox
                          checked={isDailySelected}
                          onToggle={() => toggleDailySelection(dr.id)}
                          ariaLabel={`تحديد التقرير اليومي ${dr.reportNumber || dr.id}`}
                        />
                      )}
                      <span className="font-mono-tabular font-extrabold text-[#3B443B]">
                        {dr.reportNumber || dr.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-bold text-[#3B443B]">
                        <Calendar className="w-3.5 h-3.5 text-[#3B443B]" />
                        {dr.date}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F4F6F4] text-[#3B443B] border border-[#D8DFD8] font-bold">
                        <Clock className="w-3 h-3 text-[#3B443B]" />
                        {dr.isConsolidatedFullDay
                          ? lang === 'ar'
                            ? `تقرير يومي موحد (${dr.completedShifts?.length || 1}/3 ورديات)`
                            : `Consolidated Full Day (${dr.completedShifts?.length || 1}/3)`
                          : getShiftLabel(lang, dr.shift)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <StatusIndicator
                        status={isApproved ? 'approved' : 'pending_manager'}
                        lang={lang}
                      />
                      {isApproved && <ManagerSealedBadge lang={lang} compact />}
                      {isSupervisorReviewedDailyReport(dr) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEFBF2] text-[#1F4D2F] border border-[#4ADE80]/60 text-[11px] font-extrabold">
                          <CheckCircle2 className="w-3 h-3 text-[#16A34A] shrink-0" />
                          <span>مراجع من المشرف</span>
                        </span>
                      ) : !isApproved ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F4F6F4] text-[#3B443B] border border-[#D8DFD8] text-[11px] font-extrabold">
                          <Clock className="w-3 h-3 text-[#3B443B] shrink-0" />
                          <span>بانتظار مراجعة المشرف</span>
                        </span>
                      ) : null}
                      {isDailyLocked && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] border border-[#FECACA] text-[11px] font-extrabold">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>مقفل بعد الاعتماد النهائي</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canOfficialManagerStamp &&
                        onManagerApproveDailyReport &&
                        (!isDailyLocked || canUnlock) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSigningDailyReport(dr);
                            setDailyManagerNotesDraft(dr.managerNotes || '');
                            setDailyManagerStampDraft(dr.managerStamp || null);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold cursor-pointer"
                        >
                          <Stamp className="w-3.5 h-3.5 text-[#1A241A] shrink-0" />
                          <span>
                            {isApproved
                              ? lang === 'ar'
                                ? 'تحديث ختم الاعتماد'
                                : 'Update Executive Stamp'
                              : lang === 'ar'
                                ? 'الاعتماد والختم الرسمي'
                                : 'Approve & Stamp'}
                          </span>
                        </button>
                      )}

                      {isDailyLocked && canUnlock && onUnlockDailyReport && (
                        <button
                          type="button"
                          onClick={() => onUnlockDailyReport(dr.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer"
                        >
                          <Unlock className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                          <span>
                            {lang === 'ar' ? 'فتح القفل للتعديل' : 'Unlock'}
                          </span>
                        </button>
                      )}

                      {isManager &&
                        onManagerReturnDailyReport &&
                        !isApproved &&
                        (!isDailyLocked || canUnlock) && (
                        <button
                          type="button"
                          onClick={() => {
                            setReturningDailyReport(dr);
                            setDailyReturnReason('');
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] hover:bg-[#E6ECE7] text-[#3B443B] text-xs font-bold cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {lang === 'ar' ? 'إعادة للتعديل' : 'Return'}
                          </span>
                        </button>
                      )}

                      {onRecompileDailyReport &&
                        !isApproved &&
                        !isDailyLocked && (
                        <button
                          type="button"
                          disabled={recompilingDailyId === dr.id}
                          onClick={async () => {
                            setRecompilingDailyId(dr.id);
                            try {
                              await onRecompileDailyReport(dr);
                            } finally {
                              setRecompilingDailyId(null);
                            }
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#C6D4C8] bg-[#F4F8F4] hover:bg-[#E6EFE7] text-[#3B443B] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 text-[#166534] shrink-0 ${
                              recompilingDailyId === dr.id ? 'animate-spin' : ''
                            }`}
                          />
                          <span>
                            {recompilingDailyId === dr.id
                              ? lang === 'ar'
                                ? 'جاري التحديث...'
                                : 'Refreshing...'
                              : lang === 'ar'
                                ? 'تحديث الإحصائيات'
                                : 'Refresh Stats'}
                          </span>
                        </button>
                      )}

                      {onPrintDailyReport && (
                        <button
                          type="button"
                          onClick={() => onPrintDailyReport(dr)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer"
                        >
                          <Printer className="w-4 h-4 text-[#4ADE80] shrink-0" />
                          <span>طباعة التقرير</span>
                        </button>
                      )}

                      {canManageRecords && (
                        <SuperAdminRecordActions
                          lang={lang}
                          canManage={canManageRecords}
                          onEdit={
                            onAdminEditDailyReport
                              ? () => onAdminEditDailyReport(dr)
                              : undefined
                          }
                          onDelete={
                            onAdminDeleteDailyReport
                              ? () => onAdminDeleteDailyReport(dr)
                              : undefined
                          }
                          compact
                        />
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 font-bold text-emerald-900">
                      {lang === 'ar'
                        ? `محاور مطابقة: ${compCount} / ${axesForReport.length}`
                        : `Compliant: ${compCount} / ${axesForReport.length}`}
                    </div>
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 font-bold text-rose-900">
                      {lang === 'ar'
                        ? `ملاحظات مرصودة: ${obsCount}`
                        : `Observations: ${obsCount}`}
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 font-bold text-slate-800">
                      {lang === 'ar'
                        ? `صور مرفقة: ${(dr.photos || []).length}`
                        : `Photos: ${(dr.photos || []).length}`}
                    </div>
                  </div>

                  {dr.generalNotes && (
                    <DailyOperationalDigestCards
                      generalNotes={dr.generalNotes}
                    />
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950">
                    <div>
                      <span className="font-bold text-emerald-800">
                        {lang === 'ar' ? 'مُعد التقرير: ' : 'Prepared By: '}
                      </span>
                      {dr.supervisorName}
                    </div>
                    <div>
                      <span className="font-bold text-emerald-800">
                        {lang === 'ar'
                          ? 'تأكيد المشرف: '
                          : 'Confirmed By Supervisor: '}
                      </span>
                      {dr.supervisorReviewedByName || '—'}
                    </div>
                    {dr.supervisorReviewNotes && (
                      <div className="sm:col-span-2">
                        <span className="font-bold text-emerald-800">
                          {lang === 'ar'
                            ? 'ملاحظة المشرف: '
                            : 'Supervisor Note: '}
                        </span>
                        {dr.supervisorReviewNotes}
                      </div>
                    )}
                    {(dr.managerNotes || dr.managerApprovedAt) && (
                      <div className="sm:col-span-2 pt-2 border-t border-emerald-200/80 text-[#3B443B]">
                        <span className="font-bold text-[#3B443B]">
                          {lang === 'ar'
                            ? 'اعتماد مدير السلامة: '
                            : 'Safety Manager Approval: '}
                        </span>
                        {dr.managerNotes ||
                          (lang === 'ar'
                            ? 'تم الاعتماد النهائي للتقرير اليومي.'
                            : 'Final approval stamped.')}
                        {dr.managerApprovedBy && (
                          <span className="text-slate-600 ms-2">
                            ({dr.managerApprovedBy})
                          </span>
                        )}
                      </div>
                    )}
                    <div className="sm:col-span-2 pt-2 border-t border-emerald-200/80">
                      <OfficialApprovalStampsRow
                        preparerStamp={
                          dr.preparerStamp ||
                          synthesizeLegacyStamp({
                            variant: 'preparer',
                            name: dr.signature || dr.supervisorName,
                            timestamp: dr.submittedAt,
                          })
                        }
                        supervisorStamp={
                          dr.supervisorStamp ||
                          (dr.supervisorReviewedByName
                            ? synthesizeLegacyStamp({
                                variant: 'supervisor',
                                name: dr.supervisorReviewedByName,
                                timestamp: dr.supervisorReviewedAt,
                              })
                            : null)
                        }
                        executiveStamp={
                          dr.managerStamp ||
                          (dr.managerApprovedAt || isApproved
                            ? synthesizeLegacyStamp({
                                variant: 'executive',
                                name:
                                  dr.managerApprovedBy ||
                                  'مدير السلامة والصحة المهنية',
                                timestamp: dr.managerApprovedAt,
                              })
                            : null)
                        }
                        lang={lang}
                        compact
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {filteredTasks.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-base font-extrabold text-[#1E251E] flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[#3B443B]" />
            <span>
              {lang === 'ar'
                ? `المهام الميدانية المؤكدة من المشرف للاعتماد النهائي (${filteredTasks.length})`
                : `Supervisor-Confirmed Tasks for Manager Sign-Off (${filteredTasks.length})`}
            </span>
          </h3>
          <div className="space-y-3">
            {filteredTasks.map((tk) => {
              const isTaskFinalApproved = isRecordLockedAfterApproval(tk);
              const noteDraft = taskManagerNotesMap[tk.id] || '';
              return (
                <article
                  key={tk.id}
                  className={`rounded-2xl p-5 border space-y-3 ${
                    isTaskFinalApproved
                      ? 'bg-white border-[#4ADE80]/60'
                      : 'bg-white border-[#D8DFD8]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B5563]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-extrabold text-[#3B443B]">
                        {tk.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-bold text-[#3B443B]">
                        {lang === 'ar' ? `الطابق ${tk.floor}` : `Floor ${tk.floor}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <StatusIndicator
                        status={isTaskFinalApproved ? 'approved' : 'pending_manager'}
                        lang={lang}
                      />
                      {isTaskFinalApproved && <ManagerSealedBadge lang={lang} compact />}
                    </div>
                    <span>
                      {lang === 'ar' ? 'المكلفون: ' : 'Assignees: '}
                      <strong className="text-[#1E251E]">
                        {Array.isArray(tk.assignedToNames) && tk.assignedToNames.length > 0
                          ? tk.assignedToNames.join('، ')
                          : tk.assignedToName}
                      </strong>
                    </span>
                  </div>

                  <div>
                    <h4 className="font-extrabold text-base text-[#1E251E]">
                      {tk.title}
                    </h4>
                    {tk.completionNotes && (
                      <p className="text-xs sm:text-sm text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100 mt-2 whitespace-pre-line">
                        {tk.completionNotes}
                      </p>
                    )}
                    {tk.supervisorNotes && (
                      <p className="text-xs text-emerald-900 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200 mt-2">
                        <strong>
                          {lang === 'ar' ? 'ملاحظة المشرف: ' : 'Supervisor Note: '}
                        </strong>
                        {tk.supervisorNotes}
                        {tk.reviewedByName ? ` (${tk.reviewedByName})` : ''}
                      </p>
                    )}
                  </div>

                  {(tk.supervisorStamp || tk.managerStamp) && (
                    <OfficialApprovalStampsRow
                      supervisorStamp={tk.supervisorStamp || null}
                      executiveStamp={tk.managerStamp || null}
                      lang={lang}
                      compact
                    />
                  )}

                  {!isTaskFinalApproved && canOfficialManagerStamp && onManagerApproveTask && (
                    <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        value={noteDraft}
                        onChange={(e) =>
                          setTaskManagerNotesMap((prev) => ({
                            ...prev,
                            [tk.id]: e.target.value,
                          }))
                        }
                        placeholder={
                          lang === 'ar'
                            ? 'ملاحظة اعتماد مدير السلامة (اختياري)...'
                            : 'Safety Manager approval note (optional)...'
                        }
                        className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                      />
                      {onManagerReturnTask && (
                        <button
                          type="button"
                          onClick={() => {
                            void onManagerReturnTask(
                              tk.id,
                              noteDraft ||
                                (lang === 'ar'
                                  ? 'أُعيدت المهمة من مدير السلامة لاستكمال التنفيذ.'
                                  : 'Returned by Safety Manager for follow-up.')
                            );
                            setTaskManagerNotesMap((prev) => ({
                              ...prev,
                              [tk.id]: '',
                            }));
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-[#EEF2EE] hover:bg-[#E2EAE3] text-[#3B443B] text-xs font-extrabold cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'إعادة' : 'Return'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void onManagerApproveTask(tk.id, noteDraft);
                          setTaskManagerNotesMap((prev) => ({
                            ...prev,
                            [tk.id]: '',
                          }));
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold cursor-pointer whitespace-nowrap"
                      >
                        <Stamp className="w-3.5 h-3.5" />
                        <span>
                          {lang === 'ar'
                            ? 'اعتماد وختم مدير السلامة'
                            : 'Approve & Stamp Task'}
                        </span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {totalMatchingCount === 0 ? (
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
          {lang === 'ar'
            ? 'لا توجد تقارير نهائية مطابقة للبحث.'
            : 'No final reports match your filter.'}
        </div>
      ) : filtered.length === 0 ? null : (
        <div className="space-y-4">
          {filtered.map((r) => {
            const isReportLocked = isRecordLockedAfterApproval(r);
            const isManagerFinal =
              r.status === 'approved' || Boolean(r.managerApprovedAt);
            const isReportSelected = activeSelectedReportSet.has(r.id);
            return (
            <article
              key={r.id}
              className={`rounded-2xl p-5 sm:p-6 border space-y-4 transition ${
                isReportSelected
                  ? 'bg-[#F4FBF6] border-[#4ADE80] ring-1 ring-[#4ADE80]/50'
                  : isManagerFinal
                    ? 'bg-white border-[#4ADE80]/60'
                    : 'bg-white border-[#D8DFD8]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
                  {canUseBatch && !isManagerFinal && (
                    <ManagerRowCheckbox
                      checked={isReportSelected}
                      onToggle={() => toggleReportSelection(r.id)}
                      ariaLabel={`تحديد التقرير ${r.id}`}
                    />
                  )}
                  <span className="font-mono-tabular font-extrabold text-[#3B443B]">
                    {r.id}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-[#3B443B]">
                    {lang === 'ar' ? `الطابق ${r.floor}` : `Floor ${r.floor}`}
                  </span>
                  {r.locationZone && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-bold text-[#3B443B]">
                        {localizeZoneLabel(lang, r.locationZone)}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <SeverityIndicator level={r.severity} lang={lang} />
                  <span aria-hidden="true">·</span>
                  <StatusIndicator
                    status={isManagerFinal ? 'approved' : r.status}
                    lang={lang}
                  />
                  <span aria-hidden="true">·</span>
                  {isManagerFinal ? (
                    <ManagerSealedBadge lang={lang} compact />
                  ) : (
                    <span className="font-extrabold text-[#3B443B]">
                      {lang === 'ar'
                        ? 'بانتظار توقيع واعتماد المدير'
                        : 'Awaiting Manager Sign-off'}
                    </span>
                  )}
                  {isReportLocked && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] border border-[#FECACA] text-[11px] font-extrabold">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>
                        {lang === 'ar'
                          ? 'مقفل بعد الاعتماد النهائي'
                          : 'Locked After Approval'}
                      </span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:flex-wrap sm:items-center sm:w-auto">
                  {canOfficialManagerStamp && (!isReportLocked || canUnlock) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSigningReport(r);
                        setManagerNotesDraft(r.managerNotes || '');
                        setManagerStampDraft(r.managerStamp || null);
                      }}
                      className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold cursor-pointer"
                    >
                      <Stamp className="w-3.5 h-3.5 text-[#1A241A] shrink-0" />
                      <span>
                        {isManagerFinal
                          ? lang === 'ar'
                            ? 'تحديث ختم المدير'
                            : 'Update Executive Stamp'
                          : lang === 'ar'
                            ? 'الاعتماد والختم الرسمي'
                            : 'Approve & Stamp'}
                      </span>
                    </button>
                  )}

                  {isReportLocked && canUnlock && onUnlockReport && (
                    <button
                      type="button"
                      onClick={() => onUnlockReport(r.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                      <span className="truncate">
                        {lang === 'ar' ? 'فتح القفل للتعديل' : 'Unlock'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onInspectReport(r.id)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8DFD8] hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-bold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {lang === 'ar' ? 'معاينة التقرير' : 'Preview'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSaveReportFile(r)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-bold cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5 text-[#3B443B] shrink-0" />
                    <span className="truncate">
                      {lang === 'ar' ? 'حفظ التقرير' : 'Save File'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onShareWhatsApp(r)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {lang === 'ar' ? 'مشاركة واتساب' : 'Share WhatsApp'}
                    </span>
                  </button>

                  {isManager && (!isReportLocked || canUnlock) && (
                    <button
                      type="button"
                      onClick={() => {
                        setReturningReport(r);
                        setReturnReason('');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] hover:bg-[#E6ECE7] text-[#3B443B] text-xs font-bold cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {lang === 'ar' ? 'إعادة للمشرف' : 'Return'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onPrintReport(r.id)}
                    className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-[#4ADE80] shrink-0" />
                    <span>
                      {lang === 'ar' ? 'طباعة / حفظ PDF' : 'Print / Save PDF'}
                    </span>
                  </button>

                  {canManageRecords && (
                    <div className="col-span-2 sm:col-span-1 flex justify-end">
                      <SuperAdminRecordActions
                        lang={lang}
                        canManage={canManageRecords}
                        onEdit={() => onAdminEditReport?.(r)}
                        onDelete={() => onAdminDeleteReport?.(r)}
                        compact
                      />
                    </div>
                  )}
                </div>
              </div>

              <div>
                <h4 className="font-extrabold text-slate-900 text-base sm:text-lg">
                  {r.title}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {localizeAreaLabel(lang, r.area)}
                </p>
              </div>

              <StructuredNotesKeyValueCard notes={r.notes} />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950">
                <div>
                  <span className="font-bold text-emerald-800">
                    {lang === 'ar' ? 'مُعد التقرير: ' : 'Prepared By: '}
                  </span>
                  {r.createdByName}
                </div>
                <div>
                  <span className="font-bold text-emerald-800">
                    {lang === 'ar'
                      ? 'مُعتمد من المشرف: '
                      : 'Confirmed By Supervisor: '}
                  </span>
                  {r.reviewedByName || '—'}
                </div>
                <div className="sm:col-span-2">
                  <span className="font-bold text-emerald-800">
                    {lang === 'ar' ? 'ملاحظة المشرف: ' : 'Supervisor Note: '}
                  </span>
                  {r.supervisorNotes || '—'}
                </div>
                {(r.managerNotes || r.managerApprovedAt) && (
                  <div className="sm:col-span-2 pt-2 border-t border-emerald-200/80 text-[#3B443B]">
                    <span className="font-bold text-[#3B443B]">
                      {lang === 'ar'
                        ? 'اعتماد مدير السلامة: '
                        : 'Safety Manager Approval: '}
                    </span>
                    {r.managerNotes ||
                      (lang === 'ar'
                        ? 'تم الاعتماد النهائي للتقرير.'
                        : 'Final approval stamped.')}
                    {r.managerApprovedBy && (
                      <span className="text-slate-600 ms-2">
                        ({r.managerApprovedBy})
                      </span>
                    )}
                  </div>
                )}
                <div className="sm:col-span-2 pt-2 border-t border-emerald-200/80">
                  <OfficialApprovalStampsRow
                    preparerStamp={
                      r.preparerStamp ||
                      synthesizeLegacyStamp({
                        variant: 'preparer',
                        name: r.createdByName,
                        timestamp: r.createdAt,
                      })
                    }
                    supervisorStamp={
                      r.supervisorStamp ||
                      (r.reviewedByName
                        ? synthesizeLegacyStamp({
                            variant: 'supervisor',
                            name: r.reviewedByName,
                            timestamp: r.reviewedAt,
                          })
                        : null)
                    }
                    executiveStamp={
                      r.managerStamp ||
                      (r.managerApprovedAt
                        ? synthesizeLegacyStamp({
                            variant: 'executive',
                            name:
                              r.managerApprovedBy ||
                              'مدير السلامة والصحة المهنية',
                            timestamp: r.managerApprovedAt,
                          })
                        : null)
                    }
                    lang={lang}
                    compact
                  />
                </div>
                {Array.isArray(r.updateHistory) && r.updateHistory.length > 0 && (
                  <div className="sm:col-span-2 pt-2 border-t border-emerald-200/80">
                    <ReportUpdateHistorySection
                      entries={r.updateHistory}
                      lang={lang}
                    />
                  </div>
                )}
              </div>
            </article>
            );
          })}
        </div>
      )}

      <ManagerBatchConfirmModal
        open={confirmBatchOpen && canUseBatch}
        selectedCount={totalSelectedCount}
        isSubmitting={batchSubmitting}
        onCancel={() => setConfirmBatchOpen(false)}
        onConfirm={() => void handleConfirmBatchApprove()}
        lang={lang}
      />

      {signingReport && canOfficialManagerStamp && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h3 className="text-base font-extrabold text-slate-900">
                {lang === 'ar'
                  ? `الاعتماد النهائي وتوقيع المدير (${signingReport.id})`
                  : `Safety Manager Final Approval (${signingReport.id})`}
              </h3>
              <button
                type="button"
                onClick={() => setSigningReport(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {lang === 'ar'
                    ? 'ملاحظات وتوجيهات مدير السلامة:'
                    : 'Safety Manager Final Notes:'}
                </label>
                <textarea
                  rows={2}
                  value={managerNotesDraft}
                  onChange={(e) => setManagerNotesDraft(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] text-sm focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  placeholder={
                    lang === 'ar'
                      ? 'اكتب التوجيه أو ملاحظة الاعتماد النهائي...'
                      : 'Enter final approval note or directive...'
                  }
                />
              </div>

              <OfficialDigitalStampControl
                user={currentUser}
                variant="executive"
                value={managerStampDraft}
                onChange={setManagerStampDraft}
                lang={lang}
              />
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setSigningReport(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const finalStamp =
                    managerStampDraft ||
                    (currentUser
                      ? buildOfficialStamp(currentUser, 'executive')
                      : undefined);
                  onManagerApproveReport(
                    signingReport.id,
                    managerNotesDraft,
                    '',
                    finalStamp
                  );
                  setSigningReport(null);
                }}
                className="px-5 py-2 rounded-xl navy-surface text-white text-xs font-extrabold cursor-pointer"
              >
                {lang === 'ar' ? 'اعتماد وتثبيت الختم الرسمي' : 'Approve & Apply Stamp'}
              </button>
            </div>
          </div>
        </div>
      )}

      {returningReport && isManager && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h3 className="text-base font-extrabold text-slate-900">
                {lang === 'ar'
                  ? `إعادة التقرير للمشرف (${returningReport.id})`
                  : `Return Report to Supervisor (${returningReport.id})`}
              </h3>
              <button
                type="button"
                onClick={() => setReturningReport(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-xs text-slate-600">
                {lang === 'ar'
                  ? 'سيُعاد هذا التقرير إلى قائمة المشرف مع إشعار فوري لاستكمال الملاحظات المطلوبة.'
                  : 'This report will return to the Supervisor review queue with a notification.'}
              </p>
              <textarea
                rows={3}
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] text-sm focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                placeholder={
                  lang === 'ar'
                    ? 'سبب الإعادة أو التعديل المطلوب من المشرف...'
                    : 'Reason for returning to Supervisor...'
                }
              />
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setReturningReport(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onManagerReturnToSupervisor(returningReport.id, returnReason);
                  setReturningReport(null);
                }}
                className="px-5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold cursor-pointer"
              >
                {lang === 'ar' ? 'تأكيد الإعادة للمشرف' : 'Return to Supervisor'}
              </button>
            </div>
          </div>
        </div>
      )}

      {signingDailyReport && canOfficialManagerStamp && onManagerApproveDailyReport && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h3 className="text-base font-extrabold text-slate-900">
                {lang === 'ar'
                  ? `الاعتماد النهائي للتقرير اليومي (${signingDailyReport.reportNumber || signingDailyReport.id})`
                  : `Final Manager Approval (${signingDailyReport.reportNumber || signingDailyReport.id})`}
              </h3>
              <button
                type="button"
                onClick={() => setSigningDailyReport(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {lang === 'ar'
                    ? 'ملاحظات وتوجيهات مدير السلامة:'
                    : 'Safety Manager Final Notes:'}
                </label>
                <textarea
                  rows={2}
                  value={dailyManagerNotesDraft}
                  onChange={(e) => setDailyManagerNotesDraft(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] text-sm focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  placeholder={
                    lang === 'ar'
                      ? 'اكتب التوجيه أو ملاحظة الاعتماد النهائي...'
                      : 'Enter final approval note or directive...'
                  }
                />
              </div>

              <OfficialDigitalStampControl
                user={currentUser}
                variant="executive"
                value={dailyManagerStampDraft}
                onChange={setDailyManagerStampDraft}
                lang={lang}
              />
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setSigningDailyReport(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const finalStamp =
                    dailyManagerStampDraft ||
                    (currentUser
                      ? buildOfficialStamp(currentUser, 'executive')
                      : undefined);
                  onManagerApproveDailyReport(
                    signingDailyReport.id,
                    dailyManagerNotesDraft,
                    undefined,
                    finalStamp
                  );
                  setSigningDailyReport(null);
                }}
                className="px-5 py-2 rounded-xl navy-surface text-white text-xs font-extrabold cursor-pointer"
              >
                {lang === 'ar' ? 'اعتماد وتثبيت الختم الرسمي' : 'Approve & Apply Stamp'}
              </button>
            </div>
          </div>
        </div>
      )}

      {returningDailyReport && isManager && onManagerReturnDailyReport && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h3 className="text-base font-extrabold text-slate-900">
                {lang === 'ar'
                  ? `إعادة التقرير اليومي للتعديل (${returningDailyReport.reportNumber || returningDailyReport.id})`
                  : `Return Daily Report (${returningDailyReport.reportNumber || returningDailyReport.id})`}
              </h3>
              <button
                type="button"
                onClick={() => setReturningDailyReport(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-xs text-slate-600">
                {lang === 'ar'
                  ? 'سيُعاد هذا التقرير اليومي إلى مُعدّ التقرير مع إشعار فوري لاستكمال الملاحظات المطلوبة.'
                  : 'This daily report will return to the preparer with an instant notification for edits.'}
              </p>
              <textarea
                rows={3}
                value={dailyReturnReason}
                onChange={(e) => setDailyReturnReason(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] text-sm focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                placeholder={
                  lang === 'ar'
                    ? 'سبب الإعادة أو التعديل المطلوب...'
                    : 'Reason for returning for edits...'
                }
              />
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setReturningDailyReport(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onManagerReturnDailyReport(
                    returningDailyReport.id,
                    dailyReturnReason
                  );
                  setReturningDailyReport(null);
                }}
                className="px-5 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold cursor-pointer"
              >
                {lang === 'ar' ? 'تأكيد الإعادة' : 'Confirm Return'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
