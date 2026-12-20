import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Eye,
  FileDown,
  FileText,
  ListPlus,
  Lock,
  MessageCircle,
  Printer,
  Search,
  ShieldCheck,
  Sparkles,
  Stamp,
  User,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ManagerBatchActionBar,
  ManagerBatchConfirmModal,
  ManagerBatchSelectionHeader,
  ManagerRowCheckbox,
  ManagerSealedBadge,
  ReportUpdateHistorySection,
} from '../components/ManagerBatchApprovalControls';
import {
  buildOfficialStamp,
  OfficialApprovalStampsRow,
  OfficialDigitalStampControl,
  synthesizeLegacyStamp,
} from '../components/OfficialDigitalStamp';
import { SeverityIndicator, StatusIndicator } from '../components/StatusIndicator';
import { SuperAdminRecordActions } from '../components/SuperAdminRecordActions';
import { localizeAreaLabel, localizeZoneLabel } from '../i18n';
import type {
  HseReport,
  Language,
  OfficialApprovalStamp,
  ReportCategory,
  SeverityLevel,
  UserAccount,
  WorkflowStatus,
} from '../types';
import { downloadReportsCsv } from '../utils/csvExport';
import { formatMakkahTimestamp } from '../utils/makkahTime';

interface OversightViewProps {
  lang: Language;
  currentUser?: UserAccount;
  reports: HseReport[];
  onInspectReport: (reportId: string) => void;
  onPrintReport: (reportId: string) => void;
  onSaveReportFile: (report: HseReport) => void;
  onShareWhatsApp: (report: HseReport) => void;
  onPreviewPhoto: (src: string) => void;
  onIssueDirectiveFromReport: (report: HseReport) => void;
  onManagerApproveReport?: (
    reportId: string,
    managerNotes: string,
    signatureDataUrl: string,
    managerStamp?: OfficialApprovalStamp
  ) => void;
  canBatchApprove?: boolean;
  onBatchApproveReports?: (payload: {
    reportIds: string[];
    dailyReportIds?: string[];
  }) => Promise<boolean>;
  canManageRecords?: boolean;
  onAdminEditReport?: (report: HseReport) => void;
  onAdminDeleteReport?: (report: HseReport) => void;
}

interface ParsedReportSections {
  narrativeLines: string[];
  recommendations: string[];
  nonCompliantItems: string[];
  compliantItems: string[];
}

/**
 * Strips bilingual pipe suffixes / English parenthetical translations so inspector names stay Arabic-only.
 */
function formatArabicOnlyName(rawName?: string): string {
  const clean = String(rawName ?? '').trim();
  if (!clean) return 'موظف السلامة';
  const pipeParts = clean
    .split(/[|/]/)
    .map((p) => p.trim())
    .filter(Boolean);
  const arabicPart = pipeParts.find((p) => /[\u0600-\u06FF]/.test(p));
  if (arabicPart) {
    return arabicPart.replace(/\s*\([A-Za-z0-9\s._-]+\)\s*/g, '').trim() || arabicPart;
  }
  const stripped = clean.replace(/[A-Za-z]+/g, '').replace(/\s{2,}/g, ' ').trim();
  return stripped || clean;
}

/**
 * Builds a clean single-line title + location string without duplicating the floor number.
 */
function buildCompactTitleAndLocation(report: HseReport): string {
  const cleanTitle = String(report.title ?? '').trim() || localizeAreaLabel('ar', report.area);
  const floorVal = String(report.floor ?? '').trim();
  if (!floorVal) return cleanTitle;
  const floorMentioned =
    cleanTitle.includes(`الدور ${floorVal}`) ||
    cleanTitle.includes(`الطابق ${floorVal}`) ||
    cleanTitle.includes(`طابق ${floorVal}`);
  return floorMentioned ? cleanTitle : `${cleanTitle} — الدور ${floorVal}`;
}

function getCategoryLabelAr(category: ReportCategory): string {
  if (category === 'inspection') return 'جولة تفتيش';
  if (category === 'incident') return 'بلاغ / ملاحظة';
  return 'تقرير سلامة';
}

/**
 * Splits structured inspection/report notes into narrative summary, automated recommendations,
 * non-compliant checklist items, and compliant checklist items for the expandable Details Modal.
 */
function parseStructuredReportNotes(rawNotes: string): ParsedReportSections {
  const text = String(rawNotes ?? '').trim();
  if (!text) {
    return {
      narrativeLines: [],
      recommendations: [],
      nonCompliantItems: [],
      compliantItems: [],
    };
  }

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const narrativeLines: string[] = [];
  const recommendations: string[] = [];
  const nonCompliantItems: string[] = [];
  const compliantItems: string[] = [];

  let mode: 'narrative' | 'compliant' | 'non_compliant' = 'narrative';

  for (const line of lines) {
    if (
      line.startsWith('بنود الفحص المطابقة') ||
      line.startsWith('البنود المطابقة')
    ) {
      mode = 'compliant';
      continue;
    }
    if (
      line.startsWith('بنود الفحص غير المطابقة') ||
      line.startsWith('البنود غير المطابقة')
    ) {
      mode = 'non_compliant';
      continue;
    }
    if (
      line.startsWith('التوصية الآلية') ||
      line.startsWith('التوصيات الآلية') ||
      line.startsWith('التوصية المعتمدة') ||
      line.startsWith('التوصيات:')
    ) {
      recommendations.push(
        line.replace(/^التوصي(?:ة|ات)(?:\s+الآلية)?(?:\s+المعتمدة)?\s*:\s*/, '').trim() ||
          line
      );
      continue;
    }

    if (mode === 'compliant') {
      compliantItems.push(line.replace(/^[✓✅•\-*]\s*/, '').trim());
    } else if (mode === 'non_compliant') {
      nonCompliantItems.push(line.replace(/^[✗❌⚠️•\-*]\s*/, '').trim());
    } else {
      narrativeLines.push(line);
    }
  }

  return {
    narrativeLines,
    recommendations,
    nonCompliantItems,
    compliantItems,
  };
}

export function OversightView({
  lang,
  currentUser,
  reports,
  onPrintReport,
  onSaveReportFile,
  onShareWhatsApp,
  onPreviewPhoto,
  onIssueDirectiveFromReport,
  onManagerApproveReport,
  canBatchApprove = false,
  onBatchApproveReports,
  canManageRecords,
  onAdminEditReport,
  onAdminDeleteReport,
}: OversightViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | WorkflowStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ReportCategory>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | SeverityLevel>('all');
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [managerSealNote, setManagerSealNote] = useState('');
  const [managerSealStamp, setManagerSealStamp] =
    useState<OfficialApprovalStamp | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);
  const [batchSubmitting, setBatchSubmitting] = useState(false);

  const canManagerSeal = Boolean(
    canBatchApprove && currentUser && onManagerApproveReport
  );
  const canUseBatch = Boolean(canBatchApprove && onBatchApproveReports);

  const filtered = useMemo(() => {
    const matched = reports.filter((r) => {
      if (statusFilter !== 'all') {
        if (statusFilter === 'approved') {
          if (r.status !== 'approved' && !r.managerApprovedAt) return false;
        } else if (statusFilter === 'approved_by_supervisor') {
          if (
            (r.status !== 'approved_by_supervisor' &&
              r.status !== 'pending_manager') ||
            Boolean(r.managerApprovedAt)
          )
            return false;
        } else if (r.status !== statusFilter) {
          return false;
        }
      }
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (severityFilter !== 'all' && r.severity !== severityFilter) return false;

      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q) ||
        r.floor.toLowerCase().includes(q) ||
        r.createdByName.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q)
      );
    });
    return [...matched].sort((a, b) => {
      const ta = new Date(a.createdAt || a.updatedAt || 0).getTime();
      const tb = new Date(b.createdAt || b.updatedAt || 0).getTime();
      return tb - ta;
    });
  }, [reports, statusFilter, categoryFilter, severityFilter, searchQuery]);

  const selectableReports = useMemo(
    () =>
      filtered.filter((r) => r.status !== 'approved' && !r.managerApprovedAt),
    [filtered]
  );

  const selectableIdSet = useMemo(
    () => new Set(selectableReports.map((r) => r.id)),
    [selectableReports]
  );

  const activeSelectedIds = useMemo(
    () => selectedIds.filter((id) => selectableIdSet.has(id)),
    [selectedIds, selectableIdSet]
  );

  const activeSelectedSet = useMemo(
    () => new Set(activeSelectedIds),
    [activeSelectedIds]
  );

  const allSelectableSelected =
    selectableReports.length > 0 &&
    activeSelectedIds.length === selectableReports.length;

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = () => {
    if (allSelectableSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableReports.map((r) => r.id));
    }
  };

  const handleConfirmBatchApprove = async () => {
    if (!onBatchApproveReports || activeSelectedIds.length === 0) return;
    setBatchSubmitting(true);
    try {
      const ok = await onBatchApproveReports({ reportIds: activeSelectedIds });
      if (ok) {
        setSelectedIds([]);
        setConfirmBatchOpen(false);
      }
    } finally {
      setBatchSubmitting(false);
    }
  };

  const activeDetailReport = useMemo(
    () =>
      selectedReportId
        ? reports.find((r) => r.id === selectedReportId) || null
        : null,
    [reports, selectedReportId]
  );

  const parsedDetail = useMemo(
    () =>
      activeDetailReport
        ? parseStructuredReportNotes(activeDetailReport.notes)
        : null,
    [activeDetailReport]
  );

  const handleOpenDetails = (report: HseReport) => {
    setSelectedReportId(report.id);
    setManagerSealNote('');
    setManagerSealStamp(null);
  };

  const handleApplyManagerSeal = () => {
    if (!activeDetailReport || !onManagerApproveReport || !currentUser) return;
    const stampToApply =
      managerSealStamp || buildOfficialStamp(currentUser, 'executive');
    onManagerApproveReport(
      activeDetailReport.id,
      managerSealNote.trim() ||
        'تمت المراجعة والاعتماد النهائي للسجل من مدير السلامة والصحة المهنية.',
      '',
      stampToApply
    );
    setManagerSealNote('');
    setManagerSealStamp(null);
  };

  return (
    <div className="space-y-4">
      {/* Executive Header Banner */}
      <section className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
            الرقابة التنفيذية والامتثال · فندق بولمان زمزم مكة
          </p>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white">
            الرقابة الشاملة وسجل عمليات الفندق
          </h2>
          <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed max-w-2xl">
            عرض موجز ومنظم لجميع جولات التفتيش والتقارير والبلاغات الميدانية عبر الفندق، مع إمكانية استعراض التفاصيل الكاملة والاعتماد وإصدار توجيهات المتابعة.
          </p>
        </div>

        {filtered.length > 0 && (
          <button
            type="button"
            onClick={() =>
              downloadReportsCsv(filtered, lang, 'pullman-hse-oversight-log')
            }
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold cursor-pointer self-start md:self-auto shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>تصدير السجل</span>
          </button>
        )}
      </section>

      {/* Filter Bar */}
      <section className="bg-white rounded-2xl p-3.5 sm:p-4 border border-[#D8DFD8]">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث برقم السجل، العنوان، الدور، الموظف..."
              className="w-full ps-9 pe-3 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-xs font-semibold text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | WorkflowStatus)}
            className="px-3 py-2 rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] text-xs font-bold text-[#3B443B]"
          >
            <option value="all">جميع الحالات</option>
            <option value="pending_supervisor">بانتظار مراجعة المشرف</option>
            <option value="approved_by_supervisor">معتمد من المشرف — بانتظار اعتماد المدير</option>
            <option value="approved">معتمد نهائياً من مدير السلامة</option>
            <option value="open">معادة للموظف / مفتوحة</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'all' | ReportCategory)
            }
            className="px-3 py-2 rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] text-xs font-bold text-[#3B443B]"
          >
            <option value="all">جميع الأنواع</option>
            <option value="inspection">جولات التفتيش</option>
            <option value="report">تقارير السلامة</option>
            <option value="incident">البلاغات والملاحظات</option>
          </select>

          <select
            value={severityFilter}
            onChange={(e) =>
              setSeverityFilter(e.target.value as 'all' | SeverityLevel)
            }
            className="px-3 py-2 rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] text-xs font-bold text-[#3B443B]"
          >
            <option value="all">جميع مستويات الخطورة</option>
            <option value="high">مرتفع / عاجل</option>
            <option value="medium">متوسط</option>
            <option value="low">منخفض</option>
          </select>
        </div>
      </section>

      {/* Compact Single-Row Audit Log */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-sm sm:text-base font-extrabold text-[#3B443B]">
            السجلات المطابقة ({filtered.length})
          </h3>
          <span className="text-[11px] font-bold text-[#5C675E]">
            اضغط «التفاصيل» لعرض التقرير الكامل وبنود الفحص
          </span>
        </div>

        <ManagerBatchActionBar
          canBatchApprove={canUseBatch}
          selectedCount={activeSelectedIds.length}
          isSubmitting={batchSubmitting}
          onOpenConfirm={() => setConfirmBatchOpen(true)}
          onClearSelection={() => setSelectedIds([])}
          lang={lang}
        />

        <ManagerBatchSelectionHeader
          canBatchApprove={canUseBatch}
          selectableCount={selectableReports.length}
          selectedCount={activeSelectedIds.length}
          allSelected={allSelectableSelected}
          onToggleSelectAll={handleToggleSelectAll}
          onClearSelection={() => setSelectedIds([])}
          lang={lang}
        />

        {filtered.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-[#D8DFD8] text-center text-sm text-[#5C675E]">
            لا توجد سجلات مطابقة لمعايير التصفية الحالية.
          </div>
        ) : (
          <div className="space-y-1.5">
            {filtered.map((r) => {
              const titleAndLocation = buildCompactTitleAndLocation(r);
              const inspectorNameAr = formatArabicOnlyName(r.createdByName);
              const formattedDate = formatMakkahTimestamp(r.createdAt, true);
              const isManagerFinalApproved =
                r.status === 'approved' || Boolean(r.managerApprovedAt);
              const isSelected = activeSelectedSet.has(r.id);

              return (
                <article
                  key={r.id}
                  className={`rounded-xl px-3.5 py-2.5 border transition flex flex-col md:flex-row md:items-center justify-between gap-2.5 ${
                    isSelected
                      ? 'bg-[#F4FBF6] border-[#4ADE80] ring-1 ring-[#4ADE80]/50'
                      : 'bg-white border-[#D8DFD8] hover:border-[#3B443B]/45 hover:bg-[#FAFBF9]'
                  }`}
                >
                  {/* Main Compact 2-Line Info */}
                  <div className="min-w-0 flex-1 flex items-start gap-2.5">
                    {canUseBatch && (
                      <div className="pt-0.5 shrink-0">
                        {!isManagerFinalApproved ? (
                          <ManagerRowCheckbox
                            checked={isSelected}
                            onToggle={() => toggleSelectOne(r.id)}
                            ariaLabel={`تحديد السجل ${r.id}`}
                          />
                        ) : (
                          <span className="w-5 h-5 inline-flex items-center justify-center text-emerald-600">
                            <CheckCircle2 className="w-4 h-4" />
                          </span>
                        )}
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      {/* Line 1: Record ID + Type Badge + Title & Location */}
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-mono-tabular text-[11px] font-extrabold text-[#3B443B] bg-[#EEF2EE] border border-[#D8DFD8] px-2 py-0.5 rounded-md shrink-0">
                          {r.id}
                        </span>
                        <span className="text-[11px] font-extrabold text-[#166534] bg-[#DCFCE7] border border-[#BBF7D0] px-2 py-0.5 rounded-md shrink-0">
                          {getCategoryLabelAr(r.category)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleOpenDetails(r)}
                          className="text-xs sm:text-sm font-extrabold text-[#1F2937] hover:text-[#166534] truncate text-start cursor-pointer"
                          title={titleAndLocation}
                        >
                          {titleAndLocation}
                        </button>
                      </div>

                      {/* Line 2: Severity + Approval/Seal Status + Arabic Inspector Name + Date/Time */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#4B5563]">
                        <SeverityIndicator level={r.severity} lang="ar" />
                        <span aria-hidden="true" className="text-[#CBD5CE]">
                          ·
                        </span>
                        <StatusIndicator
                          status={isManagerFinalApproved ? 'approved' : r.status}
                          lang="ar"
                        />
                        {isManagerFinalApproved && (
                          <>
                            <span aria-hidden="true" className="text-[#CBD5CE]">
                              ·
                            </span>
                            <ManagerSealedBadge lang="ar" compact />
                          </>
                        )}
                        <span aria-hidden="true" className="text-[#CBD5CE]">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 font-bold text-[#3B443B]">
                          <User className="w-3 h-3 text-[#5C675E] shrink-0" />
                          <span>{inspectorNameAr}</span>
                        </span>
                        <span aria-hidden="true" className="text-[#CBD5CE]">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono-tabular text-[#5C675E]">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>{formattedDate}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Compact Right-Aligned Actions */}
                  <div className="flex items-center gap-1.5 shrink-0 self-end md:self-center">
                    <button
                      type="button"
                      onClick={() => handleOpenDetails(r)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold cursor-pointer transition"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#4ADE80]" />
                      <span>التفاصيل</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onShareWhatsApp(r)}
                      title="مشاركة عبر واتساب"
                      aria-label="مشاركة عبر واتساب"
                      className="p-1.5 rounded-lg bg-[#DCFCE7] hover:bg-[#BBF7D0] text-[#14532D] border border-[#86EFAC] cursor-pointer transition"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onIssueDirectiveFromReport(r)}
                      title="إصدار توجيه / مهمة متابعة"
                      aria-label="إصدار توجيه / مهمة متابعة"
                      className="p-1.5 rounded-lg bg-[#EEF2EE] hover:bg-[#DCE4DD] text-[#3B443B] border border-[#D8DFD8] cursor-pointer transition"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                    </button>

                    {(r.status === 'approved_by_supervisor' ||
                      isManagerFinalApproved) && (
                      <button
                        type="button"
                        onClick={() => onPrintReport(r.id)}
                        title="طباعة التقرير"
                        aria-label="طباعة التقرير"
                        className="p-1.5 rounded-lg bg-white hover:bg-[#F4F6F4] text-[#3B443B] border border-[#D8DFD8] cursor-pointer transition"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <SuperAdminRecordActions
                      canManage={canManageRecords}
                      lang="ar"
                      compact
                      onEdit={
                        onAdminEditReport ? () => onAdminEditReport(r) : undefined
                      }
                      onDelete={
                        onAdminDeleteReport
                          ? () => onAdminDeleteReport(r)
                          : undefined
                      }
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Expandable Full Details Modal (عرض التفاصيل) */}
      {activeDetailReport && parsedDetail && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="bg-[#3B443B] text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-tabular text-xs font-extrabold text-[#4ADE80]">
                    {activeDetailReport.id}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-white/10 text-white text-[11px] font-bold">
                    {getCategoryLabelAr(activeDetailReport.category)}
                  </span>
                  {activeDetailReport.managerApprovedAt && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#4ADE80] text-[#1A241A] text-[11px] font-black">
                      <Lock className="w-3 h-3" />
                      <span>مختوم ومعتمد نهائياً</span>
                    </span>
                  )}
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-white leading-snug">
                  {buildCompactTitleAndLocation(activeDetailReport)}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedReportId(null)}
                aria-label="إغلاق نافذة التفاصيل"
                className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {/* Metadata Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-[#F8FAF8] p-3.5 rounded-xl border border-[#D8DFD8] text-xs">
                <div>
                  <span className="block text-[10px] font-bold text-[#5C675E]">
                    الموقع والمنطقة
                  </span>
                  <strong className="text-[#3B443B]">
                    الدور {activeDetailReport.floor}
                    {activeDetailReport.area
                      ? ` — ${localizeAreaLabel('ar', activeDetailReport.area)}`
                      : ''}
                    {activeDetailReport.locationZone
                      ? ` (${localizeZoneLabel('ar', activeDetailReport.locationZone)})`
                      : ''}
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-[#5C675E]">
                    مُعد السجل / المفتش
                  </span>
                  <strong className="text-[#3B443B]">
                    {formatArabicOnlyName(activeDetailReport.createdByName)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[10px] font-bold text-[#5C675E]">
                    التاريخ والوقت
                  </span>
                  <strong className="font-mono-tabular text-[#3B443B]">
                    {formatMakkahTimestamp(activeDetailReport.createdAt, true)}
                  </strong>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                  <SeverityIndicator level={activeDetailReport.severity} lang="ar" />
                  <StatusIndicator status={activeDetailReport.status} lang="ar" />
                </div>
              </div>

              {/* Full Narrative Report */}
              {parsedDetail.narrativeLines.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-extrabold text-[#3B443B] flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[#3B443B]" />
                    <span>تفاصيل التقرير والملخص الميداني</span>
                  </h4>
                  <div className="p-4 rounded-xl bg-white border border-[#D8DFD8] text-xs sm:text-sm text-[#1F2937] whitespace-pre-line leading-relaxed">
                    {parsedDetail.narrativeLines.join('\n')}
                  </div>
                </div>
              )}

              {/* Automated Recommendations */}
              {parsedDetail.recommendations.length > 0 && (
                <div className="p-4 rounded-xl bg-[#F4FBF6] border border-[#86EFAC] space-y-1.5">
                  <h4 className="text-xs font-extrabold text-[#14532D] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#16A34A]" />
                    <span>التوصية الآلية المعتمدة</span>
                  </h4>
                  <ul className="space-y-1 text-xs sm:text-sm text-[#14532D] leading-relaxed">
                    {parsedDetail.recommendations.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Non-Compliant Checklist Items */}
              {parsedDetail.nonCompliantItems.length > 0 && (
                <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2">
                  <h4 className="text-xs font-extrabold text-rose-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    <span>
                      بنود الفحص غير المطابقة ({parsedDetail.nonCompliantItems.length})
                    </span>
                  </h4>
                  <ul className="space-y-1.5 text-xs text-rose-950">
                    {parsedDetail.nonCompliantItems.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 bg-white/80 rounded-lg px-3 py-2 border border-rose-200/70"
                      >
                        <span className="text-rose-600 font-black shrink-0">✗</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Compliant Checklist Items */}
              {parsedDetail.compliantItems.length > 0 && (
                <div className="p-4 rounded-xl bg-[#F8FAF8] border border-[#D8DFD8] space-y-2">
                  <h4 className="text-xs font-extrabold text-[#3B443B] flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 text-[#16A34A]" />
                    <span>
                      بنود الفحص المطابقة ({parsedDetail.compliantItems.length})
                    </span>
                  </h4>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-[#1F2937]">
                    {parsedDetail.compliantItems.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-1.5 bg-white rounded-lg px-2.5 py-2 border border-[#E4EAE4]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Attached Photos */}
              {Array.isArray(activeDetailReport.photos) &&
                activeDetailReport.photos.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-extrabold text-[#3B443B]">
                      الصور المرفقة ({activeDetailReport.photos.length})
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {activeDetailReport.photos.map((src, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onPreviewPhoto(src)}
                          className="rounded-xl overflow-hidden border border-[#D8DFD8] hover:border-[#3B443B] transition cursor-pointer"
                        >
                          <img
                            src={src}
                            alt={`صورة مرفقة ${idx + 1}`}
                            className="w-full h-28 object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              {/* Supervisor Review Notes */}
              {activeDetailReport.supervisorNotes && (
                <div className="p-3.5 rounded-xl bg-[#F4FBF6] border border-[#BBF7D0] text-xs text-[#14532D] space-y-1">
                  <strong className="block text-[#14532D]">
                    مراجعة المشرف (
                    {formatArabicOnlyName(activeDetailReport.reviewedByName)}):
                  </strong>
                  <p className="leading-relaxed">
                    {activeDetailReport.supervisorNotes}
                  </p>
                </div>
              )}

              {/* Existing Manager Approval Summary */}
              {(activeDetailReport.managerApprovedAt ||
                activeDetailReport.managerNotes) && (
                <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] text-xs text-[#1F2937] space-y-1">
                  <strong className="block text-[#3B443B]">
                    اعتماد وختم مدير السلامة:
                  </strong>
                  <p>
                    {activeDetailReport.managerNotes ||
                      'تم الاعتماد النهائي للتقرير.'}
                  </p>
                  {activeDetailReport.managerApprovedAt && (
                    <p className="text-[11px] text-[#5C675E] font-mono-tabular">
                      {activeDetailReport.managerApprovedBy
                        ? `${formatArabicOnlyName(activeDetailReport.managerApprovedBy)} · `
                        : ''}
                      {formatMakkahTimestamp(
                        activeDetailReport.managerApprovedAt,
                        true
                      )}
                    </p>
                  )}
                </div>
              )}

              {/* Official Approval Stamps Row */}
              <div className="space-y-2 pt-2 border-t border-[#E6ECE7]">
                <h4 className="text-xs font-extrabold text-[#3B443B] flex items-center gap-1.5">
                  <Stamp className="w-4 h-4 text-[#3B443B]" />
                  <span>الأختام الإلكترونية الرسمية للاعتماد</span>
                </h4>
                <OfficialApprovalStampsRow
                  preparerStamp={
                    activeDetailReport.preparerStamp ||
                    synthesizeLegacyStamp({
                      variant: 'preparer',
                      name: formatArabicOnlyName(activeDetailReport.createdByName),
                      timestamp: activeDetailReport.createdAt,
                    })
                  }
                  supervisorStamp={
                    activeDetailReport.supervisorStamp ||
                    (activeDetailReport.reviewedByName
                      ? synthesizeLegacyStamp({
                          variant: 'supervisor',
                          name: formatArabicOnlyName(
                            activeDetailReport.reviewedByName
                          ),
                          timestamp: activeDetailReport.reviewedAt,
                        })
                      : null)
                  }
                  executiveStamp={
                    activeDetailReport.managerStamp ||
                    (activeDetailReport.managerApprovedAt
                      ? synthesizeLegacyStamp({
                          variant: 'executive',
                          name: formatArabicOnlyName(
                            activeDetailReport.managerApprovedBy ||
                              'مدير السلامة والصحة المهنية'
                          ),
                          timestamp: activeDetailReport.managerApprovedAt,
                        })
                      : null)
                  }
                  lang="ar"
                />
              </div>

              {/* Update & Approval History */}
              <ReportUpdateHistorySection
                entries={activeDetailReport.updateHistory}
                lang="ar"
              />

              {/* Safety Manager Direct Seal Action inside Modal (if not yet sealed) */}
              {canManagerSeal &&
                activeDetailReport.status !== 'approved' &&
                !activeDetailReport.managerApprovedAt &&
                currentUser && (
                <div className="p-4 rounded-xl bg-[#F4F6F4] border-2 border-[#3B443B]/25 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[#3B443B]">
                    <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
                    <span>اعتماد وختم مدير السلامة مباشرة</span>
                  </div>
                  <input
                    type="text"
                    value={managerSealNote}
                    onChange={(e) => setManagerSealNote(e.target.value)}
                    placeholder="ملاحظة مدير السلامة (اختياري)..."
                    className="w-full px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  />
                  <OfficialDigitalStampControl
                    variant="executive"
                    user={currentUser}
                    lang="ar"
                    value={managerSealStamp}
                    onChange={setManagerSealStamp}
                  />
                  <button
                    type="button"
                    onClick={handleApplyManagerSeal}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-xs font-black cursor-pointer transition"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>تطبيق ختم المدير واعتماد السجل نهائياً</span>
                  </button>
                </div>
              )}
            </div>

            {/* Modal Action Footer */}
            <div className="px-5 py-3.5 border-t border-[#E6ECE7] bg-[#F8FAF8] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const target = activeDetailReport;
                  setSelectedReportId(null);
                  onIssueDirectiveFromReport(target);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-black cursor-pointer transition"
              >
                <ListPlus className="w-4 h-4" />
                <span>إصدار توجيه / مهمة متابعة</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSaveReportFile(activeDetailReport)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#EEF2EE] text-[#3B443B] text-xs font-bold cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>حفظ الملف</span>
                </button>
                <button
                  type="button"
                  onClick={() => onShareWhatsApp(activeDetailReport)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>واتساب</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPrintReport(activeDetailReport.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                  <span>طباعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedReportId(null)}
                  className="px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#EEF2EE] text-[#3B443B] text-xs font-bold cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ManagerBatchConfirmModal
        open={confirmBatchOpen && canUseBatch}
        selectedCount={activeSelectedIds.length}
        isSubmitting={batchSubmitting}
        onCancel={() => setConfirmBatchOpen(false)}
        onConfirm={() => void handleConfirmBatchApprove()}
        lang={lang}
      />
    </div>
  );
}
