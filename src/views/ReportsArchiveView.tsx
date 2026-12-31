import {
  Ban,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileWarning,
  FolderSearch,
  Lock,
  MessageCircle,
  Pencil,
  Printer,
  Search,
  Send,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { DeliveryChannelBadge } from '../components/DeliveryChannelField';
import { MonthScopeToggle } from '../components/MonthScopeToggle';
import {
  PullmanLogTablePrintPortal,
  type PrintLogRow,
} from '../components/PullmanLogTablePrintPortal';
import { SeverityIndicator } from '../components/StatusIndicator';
import { normalizeInput } from '../storage';
import {
  type HseReport,
  type Language,
  type UnifiedActionStatus,
  type UnifiedWorkflowTrack,
  type UserAccount,
} from '../types';
import { downloadReportsCsv } from '../utils/csvExport';
import {
  getCurrentRiyadhMonthKey,
  matchesReportMonthScope,
  type MonthScopeMode,
} from '../utils/monthScope';
import {
  canUnlockApprovedRecord,
  hasSupervisorRole,
  isRecordLockedAfterApproval,
  isSystemAdmin,
  isTechSupport,
} from '../utils/permissions';
import { downloadReportCardPng } from '../utils/reportExport';
import { isDirectSupervisorApprovedRoutineReport } from '../utils/supervisorReview';
import {
  getActionStatusLabel,
  getExecutingPartyLabel,
  getWorkflowTrackLabel,
} from '../utils/unifiedWorkflow';

export interface ReportsArchiveViewProps {
  lang: Language;
  user: UserAccount;
  reports: HseReport[];
  onResubmitReport: (
    reportId: string,
    payload: { title: string; notes: string; photos: string[] }
  ) => void;
  onCloseMaintenanceReport?: (report: HseReport) => void;
  onInspectReport: (reportId: string) => void;
  onPrintReport: (reportId: string) => void;
  onShareWhatsApp: (report: HseReport) => void;
  onViewAutomatedDispatch?: (report: HseReport) => void;
  onNavigateToSubmitFieldReport?: () => void;
  onNavigateToAdminMinutes?: () => void;
  onRequestVoidReport?: (report: HseReport) => void;
  onAdminEditReport?: (report: HseReport) => void;
  onAdminDeleteReport?: (report: HseReport) => void;
  initialStatusFilter?: ArchiveStatusFilter | null;
  onConsumeInitialStatusFilter?: () => void;
  initialCriticalOpenOnly?: boolean;
  onConsumeInitialCriticalOpenOnly?: () => void;
}

export type ArchiveStatusFilter =
  | 'all'
  | 'open'
  | 'pending_supervisor'
  | 'in_progress'
  | 'pending_manager'
  | 'supervisor_approved'
  | 'final_approved'
  | 'closed'
  | 'cancelled';

function stripEnglishKeepAllowed(text: string): string {
  return text
    .replace(
      /\s*\((?!EXIT\))(?!MessageBox\))(?!FACP\))(?!PPE\))(?!FCC\))[A-Za-z0-9\s/&_-]+\)/g,
      ''
    )
    .replace(/\s*\|\s*[A-Za-z][^|]*$/g, '')
    .trim();
}

function cleanArabicReporterName(rawName?: string): string {
  const raw = (rawName || '').trim();
  if (!raw) return 'موظف السلامة';
  const beforePipe = raw.split('|')[0]?.trim() || raw;
  const cleaned = beforePipe
    .replace(/\s*\([A-Za-z0-9\s/&_-]+\)/g, '')
    .trim();
  return cleaned || 'موظف السلامة';
}

function getActionStatusBadgeClasses(status?: UnifiedActionStatus): string {
  if (status === 'resolved') {
    return 'bg-[#EEFBF2] text-[#166534] border-[#BBF7D0]';
  }
  if (status === 'in_progress' || status === 'follow_up' || status === 'repair') {
    return 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]';
  }
  return 'bg-rose-50 text-rose-700 border-rose-200';
}

function isReportCancelled(r: HseReport): boolean {
  return r.status === 'cancelled' || Boolean(r.cancelledAt);
}

function isReportFinalApproved(r: HseReport): boolean {
  if (isReportCancelled(r)) return false;
  return Boolean(r.managerApprovedAt);
}

function isReportSupervisorApproved(r: HseReport): boolean {
  if (isReportCancelled(r) || isReportFinalApproved(r)) return false;
  return isDirectSupervisorApprovedRoutineReport(r) || r.status === 'approved';
}

function isReportClosed(r: HseReport): boolean {
  if (isReportCancelled(r)) return false;
  return r.actionStatus === 'resolved';
}

function isReportPendingManager(r: HseReport): boolean {
  if (
    isReportCancelled(r) ||
    isReportFinalApproved(r) ||
    isReportSupervisorApproved(r)
  ) {
    return false;
  }
  return (
    r.status === 'pending_manager' ||
    (r.status === 'approved_by_supervisor' && !r.managerApprovedAt)
  );
}

function isReportPendingSupervisor(r: HseReport): boolean {
  if (
    isReportCancelled(r) ||
    isReportFinalApproved(r) ||
    isReportSupervisorApproved(r) ||
    isReportPendingManager(r)
  ) {
    return false;
  }
  return r.status === 'pending_supervisor';
}

function isReportReturned(r: HseReport): boolean {
  if (
    isReportCancelled(r) ||
    isReportFinalApproved(r) ||
    isReportSupervisorApproved(r) ||
    isReportPendingManager(r) ||
    isReportPendingSupervisor(r)
  ) {
    return false;
  }
  return r.status === 'returned' || r.status === 'open';
}

function isReportInProgress(r: HseReport): boolean {
  if (
    isReportCancelled(r) ||
    isReportFinalApproved(r) ||
    isReportSupervisorApproved(r) ||
    isReportPendingManager(r) ||
    isReportPendingSupervisor(r) ||
    isReportReturned(r) ||
    isReportClosed(r)
  ) {
    return false;
  }
  return (
    r.actionStatus === 'in_progress' ||
    r.actionStatus === 'follow_up' ||
    r.actionStatus === 'repair'
  );
}

function isReportOpen(r: HseReport): boolean {
  if (
    isReportCancelled(r) ||
    isReportFinalApproved(r) ||
    isReportSupervisorApproved(r) ||
    isReportPendingManager(r) ||
    isReportPendingSupervisor(r) ||
    isReportInProgress(r) ||
    isReportClosed(r)
  ) {
    return false;
  }
  return (
    r.status === 'returned' ||
    r.status === 'open' ||
    r.actionStatus === 'open'
  );
}

function getArchiveLifecycleBadge(r: HseReport): {
  label: string;
  className: string;
  locked?: boolean;
  cancelled?: boolean;
} {
  if (isReportCancelled(r)) {
    return {
      label: 'سجل ملغى',
      className: 'bg-slate-200 text-slate-700 border-slate-300 line-through',
      locked: true,
      cancelled: true,
    };
  }
  if (isReportFinalApproved(r)) {
    return {
      label: 'معتمد نهائياً',
      className: 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]',
      locked: true,
    };
  }
  if (isReportSupervisorApproved(r)) {
    return {
      label: 'معتمد من المشرف',
      className: 'bg-[#EEFBF2] text-[#166534] border-[#BBF7D0]',
    };
  }
  if (isReportPendingManager(r)) {
    return {
      label: 'بانتظار اعتماد المدير',
      className: 'bg-[#EEFBF2] text-[#166534] border-[#86EFAC]',
    };
  }
  if (isReportPendingSupervisor(r)) {
    return {
      label: 'بانتظار مراجعة المشرف',
      className: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (r.status === 'returned' || r.status === 'open') {
    return {
      label: 'مفتوح (مُعاد للتعديل)',
      className: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (isReportClosed(r)) {
    return {
      label: 'مغلق',
      className: 'bg-[#EEFBF2] text-[#166534] border-[#BBF7D0]',
    };
  }
  if (isReportInProgress(r)) {
    return {
      label: 'قيد المتابعة',
      className: 'bg-[#F4F6F4] text-[#3B443B] border-[#C6D2C6]',
    };
  }
  return {
    label: 'مفتوح',
    className: 'bg-rose-50 text-rose-700 border-rose-200',
  };
}

export function ReportsArchiveView({
  lang,
  user,
  reports,
  onResubmitReport,
  onCloseMaintenanceReport,
  onInspectReport,
  onPrintReport,
  onShareWhatsApp,
  onViewAutomatedDispatch,
  onNavigateToSubmitFieldReport,
  onNavigateToAdminMinutes,
  onRequestVoidReport,
  onAdminEditReport,
  onAdminDeleteReport,
  initialStatusFilter,
  onConsumeInitialStatusFilter,
  initialCriticalOpenOnly,
  onConsumeInitialCriticalOpenOnly,
}: ReportsArchiveViewProps) {
  // Strictly Technical Support (`0000` / `الدعم الفني`) ONLY for inline edit/delete controls
  const isSupportUser = isTechSupport(user);
  const canVoidApprovedReports = canUnlockApprovedRecord(user);
  const canSeeAllReports =
    isSupportUser || isSystemAdmin(user) || hasSupervisorRole(user);

  const [searchQuery, setSearchQuery] = useState('');
  const [trackFilter, setTrackFilter] = useState<'all' | UnifiedWorkflowTrack>(
    'all'
  );
  const [statusFilter, setStatusFilter] = useState<ArchiveStatusFilter>(
    initialStatusFilter || 'all'
  );
  const [criticalOpenOnly, setCriticalOpenOnly] = useState<boolean>(
    Boolean(initialCriticalOpenOnly)
  );
  const [isPrintingLog, setIsPrintingLog] = useState(false);

  useEffect(() => {
    if (!initialStatusFilter) return;
    setStatusFilter(initialStatusFilter);
    setCriticalOpenOnly(false);
    onConsumeInitialStatusFilter?.();
  }, [initialStatusFilter, onConsumeInitialStatusFilter]);

  useEffect(() => {
    if (!initialCriticalOpenOnly) return;
    setStatusFilter('all');
    setCriticalOpenOnly(true);
    onConsumeInitialCriticalOpenOnly?.();
  }, [initialCriticalOpenOnly, onConsumeInitialCriticalOpenOnly]);

  // Resubmit Modal for Returned Reports
  const [editingReport, setEditingReport] = useState<HseReport | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const [monthScope, setMonthScope] = useState<MonthScopeMode>('current_month');
  const currentRiyadhMonth = getCurrentRiyadhMonthKey();

  // Exclude pure floor inspection checklists so this archive focuses purely on field reports & maintenance follow-up.
  // Always sort newest-to-oldest by submission timestamp so newly submitted reports appear at the top immediately.
  const allAccessibleFieldReports = useMemo(() => {
    const fieldOnly = reports.filter(
      (r) => r.category !== 'inspection' || Boolean(r.workflowTrack)
    );
    const scoped = canSeeAllReports
      ? fieldOnly
      : fieldOnly.filter((r) => r.createdById === user.id);
    return [...scoped].sort((a, b) => {
      const ta = new Date(a.createdAt || a.updatedAt || 0).getTime();
      const tb = new Date(b.createdAt || b.updatedAt || 0).getTime();
      return tb - ta;
    });
  }, [reports, canSeeAllReports, user.id]);

  const currentMonthFieldReportsCount = useMemo(
    () =>
      allAccessibleFieldReports.filter((r) =>
        matchesReportMonthScope(r, 'current_month', currentRiyadhMonth)
      ).length,
    [allAccessibleFieldReports, currentRiyadhMonth]
  );

  const visibleBase = useMemo(
    () =>
      allAccessibleFieldReports.filter((r) =>
        matchesReportMonthScope(r, monthScope, currentRiyadhMonth)
      ),
    [allAccessibleFieldReports, monthScope, currentRiyadhMonth]
  );

  const statusCounts = useMemo(() => {
    let open = 0;
    let pendingSupervisor = 0;
    let inProgress = 0;
    let pendingManager = 0;
    let supervisorApproved = 0;
    let finalApproved = 0;
    let closed = 0;
    let cancelled = 0;
    for (const r of visibleBase) {
      if (isReportCancelled(r)) {
        cancelled += 1;
        continue;
      }
      if (isReportClosed(r)) closed += 1;
      // Mutually exclusive lifecycle stage buckets
      if (isReportFinalApproved(r)) {
        finalApproved += 1;
      } else if (isReportSupervisorApproved(r)) {
        supervisorApproved += 1;
      } else if (isReportPendingManager(r)) {
        pendingManager += 1;
      } else if (isReportPendingSupervisor(r)) {
        pendingSupervisor += 1;
      } else if (isReportReturned(r) || isReportOpen(r)) {
        open += 1;
      } else if (isReportInProgress(r)) {
        inProgress += 1;
      }
    }
    return {
      all: visibleBase.length,
      open,
      pending_supervisor: pendingSupervisor,
      in_progress: inProgress,
      pending_manager: pendingManager,
      supervisor_approved: supervisorApproved,
      final_approved: finalApproved,
      closed,
      cancelled,
    };
  }, [visibleBase]);

  const filtered = useMemo(() => {
    return visibleBase.filter((r) => {
      if (criticalOpenOnly) {
        if (
          isReportCancelled(r) ||
          isReportFinalApproved(r) ||
          isReportSupervisorApproved(r) ||
          (r.severity !== 'high' && r.severity !== 'critical')
        ) {
          return false;
        }
      }
      if (statusFilter === 'cancelled' && !isReportCancelled(r)) return false;
      if (statusFilter === 'open' && !isReportOpen(r)) return false;
      if (
        statusFilter === 'pending_supervisor' &&
        !isReportPendingSupervisor(r)
      ) {
        return false;
      }
      if (statusFilter === 'in_progress' && !isReportInProgress(r)) return false;
      if (statusFilter === 'pending_manager' && !isReportPendingManager(r)) {
        return false;
      }
      if (
        statusFilter === 'supervisor_approved' &&
        !isReportSupervisorApproved(r)
      ) {
        return false;
      }
      if (statusFilter === 'final_approved' && !isReportFinalApproved(r)) {
        return false;
      }
      if (statusFilter === 'closed' && !isReportClosed(r)) return false;
      if (trackFilter !== 'all' && r.workflowTrack !== trackFilter) {
        return false;
      }
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        (r.title || '').toLowerCase().includes(q) ||
        (r.id || '').toLowerCase().includes(q) ||
        (r.floor || '').toLowerCase().includes(q) ||
        (r.area || '').toLowerCase().includes(q) ||
        (r.createdByName || '').toLowerCase().includes(q) ||
        (r.notes || '').toLowerCase().includes(q) ||
        (r.cancellationReason || '').toLowerCase().includes(q)
      );
    });
  }, [visibleBase, statusFilter, trackFilter, searchQuery, criticalOpenOnly]);

  const handleOpenResubmit = (r: HseReport) => {
    setEditingReport(r);
    setEditTitle(r.title);
    setEditNotes(r.notes);
    setEditError(null);
  };

  const handleSaveResubmit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!editingReport) return;
    const cleanTitle = normalizeInput(editTitle);
    const cleanNotes = normalizeInput(editNotes);
    if (!cleanTitle || !cleanNotes) {
      setEditError('يرجى إدخال عنوان البلاغ وتفاصيله قبل إعادة الإرسال.');
      return;
    }
    onResubmitReport(editingReport.id, {
      title: cleanTitle,
      notes: cleanNotes,
      photos: editingReport.photos || [],
    });
    setEditingReport(null);
  };

  const FILTER_TABS: Array<{
    key: ArchiveStatusFilter;
    label: string;
    count: number;
  }> = [
    { key: 'all', label: 'الكل', count: statusCounts.all },
    { key: 'open', label: 'مفتوح', count: statusCounts.open },
    {
      key: 'pending_supervisor',
      label: 'بانتظار المشرف',
      count: statusCounts.pending_supervisor,
    },
    { key: 'in_progress', label: 'قيد المتابعة', count: statusCounts.in_progress },
    {
      key: 'pending_manager',
      label: 'بانتظار اعتماد المدير',
      count: statusCounts.pending_manager,
    },
    {
      key: 'supervisor_approved',
      label: 'معتمد من المشرف',
      count: statusCounts.supervisor_approved,
    },
    {
      key: 'final_approved',
      label: 'معتمد نهائياً',
      count: statusCounts.final_approved,
    },
    { key: 'closed', label: 'مغلق', count: statusCounts.closed },
    { key: 'cancelled', label: 'سجل ملغى', count: statusCounts.cancelled },
  ];

  return (
    <div dir="rtl" className="space-y-5 max-w-full overflow-x-hidden">
      {/* Executive Pullman Zamzam Makkah Header */}
      <header className="bg-[#3B443B] rounded-2xl px-4 py-4 sm:px-6 sm:py-5 text-white border border-[#2E362E]">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3.5">
          <div className="min-w-0 space-y-1">
            <h2 className="text-lg sm:text-xl font-extrabold text-white flex items-center gap-2 leading-snug">
              <FolderSearch className="w-5 h-5 text-[#4ADE80] shrink-0" />
              <span className="truncate">التقارير وسجل المتابعة</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed">
              استعراض وتصفية ومتابعة جميع البلاغات الميدانية وطلبات الصيانة والسجلات الملغاة، وإدارة المحاضر الإدارية.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onNavigateToAdminMinutes && (
              <button
                type="button"
                onClick={onNavigateToAdminMinutes}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-[#4ADE80]/40 text-white text-xs sm:text-sm font-extrabold transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileWarning className="w-4 h-4 text-[#4ADE80] shrink-0" />
                <span>المحاضر الإدارية</span>
              </button>
            )}
            {onNavigateToSubmitFieldReport && (
              <button
                type="button"
                onClick={onNavigateToSubmitFieldReport}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs sm:text-sm font-extrabold transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4 shrink-0" />
                <span>بلاغ ميداني جديد</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Status Filter Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {FILTER_TABS.map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setStatusFilter(tab.key);
                setCriticalOpenOnly(false);
              }}
              className={`rounded-xl px-3 py-2.5 border text-start transition cursor-pointer flex items-center justify-between gap-2 ${
                active
                  ? 'bg-[#3B443B] text-white border-[#3B443B] shadow-xs'
                  : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
              }`}
            >
              <span className="text-xs font-extrabold truncate">{tab.label}</span>
              <span
                className={`px-2 py-0.5 rounded-md font-mono-tabular text-[11px] font-black shrink-0 ${
                  active
                    ? 'bg-[#4ADE80] text-[#1A241A]'
                    : 'bg-[#F4F6F4] text-[#3B443B]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search, Track Filter & Export Controls */}
      <section className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <h3 className="text-sm sm:text-base font-extrabold text-[#3B443B] flex items-center gap-2">
            <span>سجل التقارير والبلاغات</span>
            <span className="font-mono-tabular text-xs font-bold text-[#5A655A]">
              ({filtered.length})
            </span>
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <MonthScopeToggle
              value={monthScope}
              onChange={setMonthScope}
              currentMonthCount={currentMonthFieldReportsCount}
              allCount={allAccessibleFieldReports.length}
            />
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-[#5A655A] absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث برقم البلاغ أو الموقع أو التفاصيل..."
                className="w-full sm:w-64 ps-9 pe-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-semibold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              />
            </div>

            <select
              value={trackFilter}
              onChange={(e) =>
                setTrackFilter(
                  e.target.value as 'all' | UnifiedWorkflowTrack
                )
              }
              className="px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
            >
              <option value="all">الكل — جميع المسارات</option>
              <option value="report_issue">بلاغ عطل / مخالفة ميدانية</option>
              <option value="fire_maintenance">متابعة وصيانة</option>
              <option value="inspection_status">حالة جولة تفتيشية</option>
            </select>

            {filtered.length > 0 && (
              <button
                type="button"
                onClick={() => downloadReportsCsv(filtered, 'ar')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#3B443B]" />
                <span>تصدير CSV</span>
              </button>
            )}
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={() => setIsPrintingLog(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>طباعة السجل / PDF</span>
              </button>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-[#DCE3DC] text-center space-y-3">
            <p className="text-sm font-semibold text-[#5A655A]">
              لا توجد تقارير أو بلاغات مسجلة مطابقة لخيارات التصفية الحالية.
            </p>
            {onNavigateToSubmitFieldReport && (
              <button
                type="button"
                onClick={onNavigateToSubmitFieldReport}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>تسجيل بلاغ ميداني جديد</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* عرض الجدول التنفيذي المنظم للشاشات المتوسطة والكبيرة */}
            <div className="hidden lg:block bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#3B443B] text-white">
                      <th className="px-3.5 py-3 text-start font-extrabold whitespace-nowrap">
                        المرجع والتاريخ
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold">
                        البلاغ والموقع
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold min-w-[140px]">
                        المسار والجهة المسؤولة
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold">
                        المُعد
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold whitespace-nowrap">
                        حالة السجل
                      </th>
                      <th className="px-3.5 py-3 text-center font-extrabold whitespace-nowrap min-w-[150px]">
                        الإجراءات
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EEE9]">
                    {filtered.map((r, idx) => {
                      const locked = isRecordLockedAfterApproval(r);
                      const isReturned = r.status === 'open';
                      const canResubmit =
                        isReturned &&
                        r.createdById === user.id &&
                        (!locked || canUnlockApprovedRecord(user));
                      const canCloseMaintenance =
                        Boolean(onCloseMaintenanceReport) &&
                        !isReportClosed(r) &&
                        (!locked ||
                          isSupportUser ||
                          canUnlockApprovedRecord(user)) &&
                        (canSeeAllReports || r.createdById === user.id);

                      const cleanTitle = stripEnglishKeepAllowed(
                        r.title || 'بلاغ سلامة'
                      );
                      const reporterNameAr = cleanArabicReporterName(
                        r.createdByName
                      );
                      const trackLabel = r.workflowTrack
                        ? getWorkflowTrackLabel(r.workflowTrack, 'ar')
                        : r.category === 'incident'
                          ? 'بلاغ ميداني'
                          : 'تقرير سلامة';
                      const executorLabel = r.executingParty
                        ? getExecutingPartyLabel(r.executingParty, 'ar')
                        : '';
                      const actionLabel = r.actionStatus
                        ? getActionStatusLabel(r.actionStatus, 'ar')
                        : '';
                      const lifecycleBadge = getArchiveLifecycleBadge(r);

                      return (
                        <tr
                          key={r.id}
                          onClick={() => onInspectReport(r.id)}
                          className={`hover:bg-[#F4F8F4] transition cursor-pointer ${
                            idx % 2 === 1 ? 'bg-[#FAFCFA]' : 'bg-white'
                          }`}
                        >
                          <td className="px-3.5 py-3 align-top whitespace-nowrap">
                            <p className="font-mono-tabular font-extrabold text-[#3B443B]">
                              {r.id}
                            </p>
                            {r.createdAt && (
                              <p className="font-mono-tabular text-[11px] font-semibold text-[#5A655A] mt-0.5">
                                {r.createdAt.slice(0, 10)}
                              </p>
                            )}
                          </td>

                          <td className="px-3.5 py-3 align-top">
                            <p
                              title={cleanTitle}
                              className="font-extrabold text-[#1E251E] text-[13px] leading-snug"
                            >
                              {cleanTitle}
                            </p>
                            {(r.floor || r.area) && (
                              <p className="text-[11px] font-semibold text-[#5A655A] mt-0.5">
                                {r.floor ? `الطابق ${r.floor}` : ''}
                                {r.floor && r.area ? ' · ' : ''}
                                {r.area ? stripEnglishKeepAllowed(r.area) : ''}
                              </p>
                            )}
                          </td>

                          <td className="px-3.5 py-3 align-top min-w-[140px]">
                            <p className="font-extrabold text-[#3B443B]">
                              {trackLabel}
                            </p>
                            {executorLabel && (
                              <p className="text-[11px] font-semibold text-[#5A655A] mt-0.5">
                                {executorLabel}
                              </p>
                            )}
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {actionLabel && (
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-extrabold ${getActionStatusBadgeClasses(r.actionStatus)}`}
                                >
                                  {actionLabel}
                                </span>
                              )}
                              <SeverityIndicator level={r.severity} lang={lang} />
                            </div>
                          </td>

                          <td className="px-3.5 py-3 align-top">
                            <p className="font-bold text-[#1F261F]">
                              {reporterNameAr}
                            </p>
                            <div className="mt-1">
                              <DeliveryChannelBadge
                                channel={r.deliveryChannel}
                              />
                            </div>
                          </td>

                          <td className="px-3.5 py-3 align-top whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-extrabold ${lifecycleBadge.className}`}
                            >
                              {lifecycleBadge.locked ? (
                                <Lock className="w-3 h-3 shrink-0" />
                              ) : isReportSupervisorApproved(r) ||
                                isReportClosed(r) ? (
                                <Check className="w-3 h-3 shrink-0" />
                              ) : null}
                              <span>{lifecycleBadge.label}</span>
                            </span>
                          </td>

                          <td
                            className="px-3.5 py-3 align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex flex-wrap items-center justify-center gap-1.5 min-w-[150px] max-w-[190px] mx-auto">
                              {canCloseMaintenance &&
                                onCloseMaintenanceReport && (
                                  <button
                                    type="button"
                                    onClick={() => onCloseMaintenanceReport(r)}
                                    title="إغلاق البلاغ بعد إتمام المعالجة / الصيانة"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-[11px] font-black transition cursor-pointer whitespace-nowrap"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    <span>إغلاق</span>
                                  </button>
                                )}

                              <button
                                type="button"
                                onClick={() => onShareWhatsApp(r)}
                                title="مشاركة واتساب"
                                aria-label="مشاركة واتساب"
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#EEFBF2] hover:bg-[#4ADE80] text-[#166534] hover:text-[#1A241A] transition cursor-pointer"
                              >
                                <MessageCircle className="w-4 h-4" />
                              </button>

                              {r.automatedDispatchMessage &&
                                onViewAutomatedDispatch && (
                                  <button
                                    type="button"
                                    onClick={() => onViewAutomatedDispatch(r)}
                                    title="خطاب التوجيه الرسمي"
                                    aria-label="خطاب التوجيه الرسمي"
                                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#F4F6F4] hover:bg-[#3B443B] text-[#3B443B] hover:text-[#4ADE80] transition cursor-pointer"
                                  >
                                    <Send className="w-3.5 h-3.5" />
                                  </button>
                                )}

                              <button
                                type="button"
                                onClick={() =>
                                  void downloadReportCardPng(r, 'ar')
                                }
                                title="حفظ كصورة للواتساب (PNG)"
                                aria-label="حفظ كصورة للواتساب (PNG)"
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#4ADE80]/25 hover:bg-[#4ADE80] text-[#1F261F] transition cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => onPrintReport(r.id)}
                                title="طباعة / PDF"
                                aria-label="طباعة / PDF"
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#F4F6F4] hover:bg-[#3B443B] text-[#3B443B] hover:text-[#4ADE80] transition cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => onInspectReport(r.id)}
                                title="عرض التفاصيل"
                                aria-label="عرض التفاصيل"
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#F4F6F4] hover:bg-[#3B443B] text-[#3B443B] hover:text-[#4ADE80] transition cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              {canResubmit && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenResubmit(r)}
                                  title="تعديل وإعادة إرسال"
                                  aria-label="تعديل وإعادة إرسال"
                                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] transition cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {!isReportCancelled(r) &&
                                !locked &&
                                isSupportUser &&
                                onAdminEditReport && (
                                  <button
                                    type="button"
                                    onClick={() => onAdminEditReport(r)}
                                    title="تعديل السجل (الدعم الفني)"
                                    aria-label="تعديل"
                                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#F4F6F4] hover:bg-[#3B443B] text-[#3B443B] hover:text-[#4ADE80] text-[11px] font-extrabold transition cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                    <span>تعديل</span>
                                  </button>
                                )}

                              {!isReportCancelled(r) &&
                                (isReportFinalApproved(r) ||
                                  isReportSupervisorApproved(r)) &&
                                canVoidApprovedReports &&
                                onRequestVoidReport && (
                                  <button
                                    type="button"
                                    onClick={() => onRequestVoidReport(r)}
                                    title="إلغاء السجل المعتمد (سجل ملغى)"
                                    aria-label="إلغاء السجل"
                                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white text-[11px] font-extrabold transition cursor-pointer"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>سجل ملغى</span>
                                  </button>
                                )}

                              {!isReportCancelled(r) &&
                                !isReportFinalApproved(r) &&
                                !isReportSupervisorApproved(r) &&
                                isSupportUser &&
                                onAdminDeleteReport && (
                                  <button
                                    type="button"
                                    onClick={() => onAdminDeleteReport(r)}
                                    title="حذف السجل (الدعم الفني)"
                                    aria-label="حذف"
                                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white text-[11px] font-extrabold transition cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>حذف</span>
                                  </button>
                                )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* عرض البطاقات المنظمة للجوال والأجهزة اللوحية */}
            <div className="grid grid-cols-1 gap-3 lg:hidden">
              {filtered.map((r) => {
                const locked = isRecordLockedAfterApproval(r);
                const isReturned = r.status === 'open';
                const canResubmit =
                  isReturned &&
                  r.createdById === user.id &&
                  (!locked || canUnlockApprovedRecord(user));
                const canCloseMaintenance =
                  Boolean(onCloseMaintenanceReport) &&
                  !isReportClosed(r) &&
                  (!locked ||
                    isSupportUser ||
                    canUnlockApprovedRecord(user)) &&
                  (canSeeAllReports || r.createdById === user.id);

                const cleanTitle = stripEnglishKeepAllowed(
                  r.title || 'بلاغ سلامة'
                );
                const reporterNameAr = cleanArabicReporterName(r.createdByName);
                const trackLabel = r.workflowTrack
                  ? getWorkflowTrackLabel(r.workflowTrack, 'ar')
                  : r.category === 'incident'
                    ? 'بلاغ ميداني'
                    : 'تقرير سلامة';
                const executorLabel = r.executingParty
                  ? getExecutingPartyLabel(r.executingParty, 'ar')
                  : '';
                const actionLabel = r.actionStatus
                  ? getActionStatusLabel(r.actionStatus, 'ar')
                  : '';
                const lifecycleBadge = getArchiveLifecycleBadge(r);

                return (
                  <article
                    key={r.id}
                    onClick={() => onInspectReport(r.id)}
                    className="bg-white rounded-2xl p-4 border border-[#DCE3DC] space-y-2.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E8EEE9]">
                      <div className="flex items-center gap-2 text-xs font-mono-tabular">
                        <span className="font-extrabold text-[#3B443B]">
                          {r.id}
                        </span>
                        {r.createdAt && (
                          <>
                            <span className="text-[#CBD5CC]">·</span>
                            <span className="text-[#5A655A]">
                              {r.createdAt.slice(0, 10)}
                            </span>
                          </>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${lifecycleBadge.className}`}
                      >
                        {lifecycleBadge.locked ? (
                          <Lock className="w-3 h-3 shrink-0" />
                        ) : isReportSupervisorApproved(r) ||
                          isReportClosed(r) ? (
                          <Check className="w-3 h-3 shrink-0" />
                        ) : null}
                        <span>{lifecycleBadge.label}</span>
                      </span>
                    </div>

                    <p className="font-extrabold text-sm text-[#1E251E] leading-snug">
                      {cleanTitle}
                    </p>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-[#F8FAF8] rounded-xl p-2.5 border border-[#E6ECE7]">
                      <div>
                        <span className="text-[10.5px] font-bold text-[#5A655A] block">
                          المسار والجهة
                        </span>
                        <span className="font-bold text-[#3B443B]">
                          {trackLabel}
                          {executorLabel ? ` · ${executorLabel}` : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10.5px] font-bold text-[#5A655A] block">
                          المُعد
                        </span>
                        <span className="font-bold text-[#1F261F]">
                          {reporterNameAr}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {actionLabel && (
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${getActionStatusBadgeClasses(r.actionStatus)}`}
                        >
                          {actionLabel}
                        </span>
                      )}
                      <SeverityIndicator level={r.severity} lang={lang} />
                      <DeliveryChannelBadge channel={r.deliveryChannel} />
                    </div>

                    <div
                      className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-[#E8EEE9]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canCloseMaintenance && onCloseMaintenanceReport && (
                        <button
                          type="button"
                          onClick={() => onCloseMaintenanceReport(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#4ADE80] text-[#1A241A] text-[11px] font-black cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>إغلاق البلاغ</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onShareWhatsApp(r)}
                        title="مشاركة واتساب"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#EEFBF2] text-[#166534] cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadReportCardPng(r, 'ar')}
                        title="حفظ كصورة للواتساب (PNG)"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#4ADE80]/25 text-[#1F261F] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPrintReport(r.id)}
                        title="طباعة / PDF"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#F4F6F4] text-[#3B443B] cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onInspectReport(r.id)}
                        title="عرض التفاصيل"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#F4F6F4] text-[#3B443B] cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {canResubmit && (
                        <button
                          type="button"
                          onClick={() => handleOpenResubmit(r)}
                          title="تعديل وإعادة إرسال"
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#3B443B] text-[#4ADE80] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {!isReportCancelled(r) &&
                        !locked &&
                        isSupportUser &&
                        onAdminEditReport && (
                          <button
                            type="button"
                            onClick={() => onAdminEditReport(r)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#F4F6F4] text-[#3B443B] text-[11px] font-extrabold cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>تعديل</span>
                          </button>
                        )}
                      {!isReportCancelled(r) &&
                        (isReportFinalApproved(r) ||
                          isReportSupervisorApproved(r)) &&
                        canVoidApprovedReports &&
                        onRequestVoidReport && (
                          <button
                            type="button"
                            onClick={() => onRequestVoidReport(r)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-extrabold cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>سجل ملغى</span>
                          </button>
                        )}
                      {!isReportCancelled(r) &&
                        !isReportFinalApproved(r) &&
                        !isReportSupervisorApproved(r) &&
                        isSupportUser &&
                        onAdminDeleteReport && (
                          <button
                            type="button"
                            onClick={() => onAdminDeleteReport(r)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-rose-50 text-rose-600 text-[11px] font-extrabold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {/* بوابة طباعة سجل التقارير والبلاغات بتنسيق A4 الرسمي */}
        <PullmanLogTablePrintPortal
          open={isPrintingLog}
          onClose={() => setIsPrintingLog(false)}
          titleAr="التقارير وسجل المتابعة الميدانية"
          subtitleAr="كشف رسمي للبلاغات الميدانية وأعطال أنظمة الحريق وحالة الصيانة والاعتماد — فندق بولمان زمزم مكة"
          preparedByName={user.name}
          stats={[
            { label: 'إجمالي السجلات', value: statusCounts.all },
            {
              label: 'بانتظار المراجعة والاعتماد',
              value:
                statusCounts.pending_supervisor + statusCounts.pending_manager,
              tone: 'amber',
            },
            {
              label: 'معتمد من المشرف',
              value: statusCounts.supervisor_approved,
            },
            {
              label: 'معتمد نهائياً',
              value: statusCounts.final_approved,
              tone: 'green',
            },
          ]}
          columns={[
            { key: 'ref', label: 'المرجع والتاريخ', mono: true },
            { key: 'title', label: 'البلاغ والموقع' },
            { key: 'track', label: 'المسار والجهة المسؤولة' },
            { key: 'reporter', label: 'المُعد' },
            { key: 'status', label: 'حالة السجل', align: 'center' },
          ]}
          rows={filtered.map<PrintLogRow>((r) => {
            const trackLabel = r.workflowTrack
              ? getWorkflowTrackLabel(r.workflowTrack, 'ar')
              : r.category === 'incident'
                ? 'بلاغ ميداني'
                : 'تقرير سلامة';
            const executorLabel = r.executingParty
              ? getExecutingPartyLabel(r.executingParty, 'ar')
              : '';
            const lifecycleBadge = getArchiveLifecycleBadge(r);
            return {
              id: r.id,
              cells: {
                ref: `${r.id}${r.createdAt ? ` · ${r.createdAt.slice(0, 10)}` : ''}`,
                title: `${stripEnglishKeepAllowed(r.title || 'بلاغ سلامة')}${r.floor ? ` (الطابق ${r.floor})` : ''}`,
                track: `${trackLabel}${executorLabel ? ` — ${executorLabel}` : ''}`,
                reporter: cleanArabicReporterName(r.createdByName),
                status: lifecycleBadge.label,
              },
            };
          })}
        />
      </section>

      {/* Resubmit Returned Report Modal */}
      {editingReport && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveResubmit}
            className="bg-white rounded-2xl border border-[#DCE3DC] shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 bg-[#3B443B] text-white">
              <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                <Wrench className="w-4 h-4 text-[#4ADE80]" />
                <span>تعديل وإعادة إرسال البلاغ ({editingReport.id})</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingReport(null)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {editError && (
                <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                  {editError}
                </p>
              )}

              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                  عنوان البلاغ *
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#CBD5CC] text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                  التفاصيل والملاحظات *
                </label>
                <textarea
                  rows={4}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#CBD5CC] text-sm font-semibold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAF8] border-t border-[#EEF2EE] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingReport(null)}
                className="px-4 py-2 rounded-xl border border-[#CBD5CC] bg-white text-xs font-bold text-[#3B443B] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
              >
                حفظ وإعادة الإرسال
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
