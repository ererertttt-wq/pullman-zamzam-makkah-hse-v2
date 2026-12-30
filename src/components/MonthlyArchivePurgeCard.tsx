import {
  AlertTriangle,
  Archive,
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Loader2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DEFAULT_DAILY_INSPECTION_AXES } from '../constants';
import {
  loadCachedMonthlyArchivePurgeLogs,
  loadMonthlyArchivePurgeLogsFromFirestore,
  loadRiskAssessmentsFromFirestore,
} from '../services/firestoreSync';
import type {
  AdminViolationMinute,
  DailyInspectionAxis,
  HseReport,
  MedicalCase,
  PerformanceAlert,
  ReportUpdateLogEntry,
  RiskAssessmentRecord,
  ShiftAttendanceRecord,
  SupervisorDailyReport,
  UserAccount,
} from '../types';
import {
  MONTHLY_ARCHIVE_EXPORT_FILE_COUNT,
  buildMonthlyArchiveDataset,
  buildMonthlyArchiveFiles,
  downloadAllMonthlyArchiveFiles,
  getArabicMonthDisplay,
  getDefaultCurrentArchiveMonth,
  triggerLocalBlobDownload,
  type MonthlyArchiveDataset,
  type MonthlyArchiveFileItem,
} from '../utils/monthlyArchiveExport';
import { ReportUpdateHistorySection } from './ManagerBatchApprovalControls';

interface MonthlyArchivePurgeCardProps {
  canAccess: boolean;
  currentUser?: UserAccount;
  reports: HseReport[];
  medicalCases: MedicalCase[];
  shiftAttendances: ShiftAttendanceRecord[];
  dailyReports: SupervisorDailyReport[];
  adminMinutes?: AdminViolationMinute[];
  performanceAlerts?: PerformanceAlert[];
  users: UserAccount[];
  inspectionAxes?: DailyInspectionAxis[];
  onExecuteSafePurge: (
    dataset: MonthlyArchiveDataset
  ) => Promise<{
    ok: boolean;
    deletedDocsCount: number;
    deletedMediaCount: number;
    updatedLogs?: ReportUpdateLogEntry[];
  }>;
}

export function MonthlyArchivePurgeCard({
  canAccess,
  currentUser,
  reports,
  medicalCases,
  shiftAttendances,
  dailyReports,
  adminMinutes = [],
  performanceAlerts = [],
  users,
  inspectionAxes = DEFAULT_DAILY_INSPECTION_AXES,
  onExecuteSafePurge,
}: MonthlyArchivePurgeCardProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getDefaultCurrentArchiveMonth()
  );
  const [isExporting, setIsExporting] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{
    done: number;
    total: number;
    filename: string;
  } | null>(null);
  const [downloadedMonth, setDownloadedMonth] = useState<string | null>(null);
  const [lastExportedFiles, setLastExportedFiles] = useState<
    MonthlyArchiveFileItem[]
  >([]);
  const [showPurgeModal, setShowPurgeModal] = useState(false);
  const [isPurging, setIsPurging] = useState(false);
  const [purgeBanner, setPurgeBanner] = useState<{
    variant: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);
  const [purgeLogs, setPurgeLogs] = useState<ReportUpdateLogEntry[]>(() =>
    loadCachedMonthlyArchivePurgeLogs()
  );
  const [riskAssessments, setRiskAssessments] = useState<RiskAssessmentRecord[]>([]);

  useEffect(() => {
    if (!canAccess) return;
    let active = true;
    loadMonthlyArchivePurgeLogsFromFirestore().then((logs) => {
      if (active) setPurgeLogs(logs);
    });
    loadRiskAssessmentsFromFirestore()
      .then((res) => {
        if (active && Array.isArray(res?.records)) {
          setRiskAssessments(res.records);
        }
      })
      .catch(() => {
        // Non-fatal: keep cached/empty list without blocking export
      });
    return () => {
      active = false;
    };
  }, [canAccess]);

  const dataset = useMemo(
    () =>
      buildMonthlyArchiveDataset({
        month: selectedMonth,
        reports,
        medicalCases,
        shiftAttendances,
        dailyReports,
        adminMinutes,
        performanceAlerts,
        riskAssessments,
        users,
      }),
    [
      selectedMonth,
      reports,
      medicalCases,
      shiftAttendances,
      dailyReports,
      adminMinutes,
      performanceAlerts,
      riskAssessments,
      users,
    ]
  );

  if (!canAccess) return null;

  const exportedByName =
    currentUser?.nameAr || currentUser?.name || 'مدير السلامة';

  const handleMonthChange = (nextMonth: string) => {
    setSelectedMonth(nextMonth);
    setPurgeBanner(null);
    if (downloadedMonth !== nextMonth) {
      setShowPurgeModal(false);
      setLastExportedFiles([]);
    }
  };

  const handleExportLocalArchive = async () => {
    if (!/^\d{4}-\d{2}$/.test(selectedMonth) || isExporting || isPurging) return;
    setIsExporting(true);
    setPurgeBanner(null);

    try {
      let exportDataset = dataset;
      if (riskAssessments.length === 0) {
        try {
          const freshRisk = await loadRiskAssessmentsFromFirestore();
          if (Array.isArray(freshRisk?.records) && freshRisk.records.length > 0) {
            setRiskAssessments(freshRisk.records);
            exportDataset = buildMonthlyArchiveDataset({
              month: selectedMonth,
              reports,
              medicalCases,
              shiftAttendances,
              dailyReports,
              adminMinutes,
              performanceAlerts,
              riskAssessments: freshRisk.records,
              users,
            });
          }
        } catch {
          // Non-fatal: continue exporting all loaded modules
        }
      }

      const files = buildMonthlyArchiveFiles({
        dataset: exportDataset,
        exportedByName,
        defaultAxes: inspectionAxes,
      });
      setLastExportedFiles(files);

      await downloadAllMonthlyArchiveFiles(files, (done, total, file) => {
        setDownloadProgress({ done, total, filename: file.filename });
      });

      setDownloadedMonth(selectedMonth);
      setDownloadProgress(null);

      // Step 2: NEVER delete automatically. Only after local browser downloads complete,
      // prompt for explicit confirmation if there are finalized/closed records eligible for purge.
      if (exportDataset.totalPurgeableCount > 0) {
        setShowPurgeModal(true);
      } else {
        setPurgeBanner({
          variant: 'info',
          text: `تم حفظ ملفات أرشيف شهر (${selectedMonth}) على جهازك بنجاح (${files.length} ملفات). لا توجد سجلات معتمدة نهائياً أو مغلقة قابلة للتصفية في هذا الشهر.`,
        });
      }
    } finally {
      setIsExporting(false);
      setDownloadProgress(null);
    }
  };

  const handleConfirmSafePurge = async () => {
    if (
      isPurging ||
      downloadedMonth !== selectedMonth ||
      dataset.totalPurgeableCount === 0
    ) {
      return;
    }
    setIsPurging(true);
    try {
      const result = await onExecuteSafePurge(dataset);
      if (result.updatedLogs) {
        setPurgeLogs(result.updatedLogs);
      }
      if (result.ok) {
        setShowPurgeModal(false);
        setPurgeBanner({
          variant: 'success',
          text: `تمت تصفية وحذف (${result.deletedDocsCount}) سجل معتمد نهائياً لشهر ${selectedMonth}${
            result.deletedMediaCount > 0
              ? ` وحذف (${result.deletedMediaCount}) صورة مرتبطة من التخزين`
              : ''
          } مع الإبقاء التام على السجلات المفتوحة وقيد المتابعة، وتم توثيق العملية في سجل التحديثات.`,
        });
      } else {
        setShowPurgeModal(false);
        setPurgeBanner({
          variant: 'warning',
          text: 'تعذر إتمام التصفية السحابية في الوقت الحالي. لم يتم حذف السجلات — يرجى المحاولة مجدداً لاحقاً.',
        });
      }
    } finally {
      setIsPurging(false);
    }
  };

  const monthDisplay = getArabicMonthDisplay(selectedMonth);
  const canOpenPurgeModal =
    downloadedMonth === selectedMonth && dataset.totalPurgeableCount > 0;

  return (
    <>
      <section
        dir="rtl"
        className="bg-white rounded-2xl border border-[#D8DFD8] shadow-xs overflow-hidden"
      >
        <div className="bg-[#3B443B] px-5 py-4 border-b border-[#2E362E] flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-white">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#4ADE80]/15 border border-[#4ADE80]/30 text-[#4ADE80]">
                <Archive className="w-4 h-4" />
              </span>
              <h3 className="text-base sm:text-lg font-extrabold text-white">
                الأرشفة الشهرية وتصفية السجل
              </h3>
              <span className="px-2.5 py-0.5 rounded-lg bg-[#4ADE80]/15 border border-[#4ADE80]/30 text-[#4ADE80] text-[11px] font-extrabold">
                محلي 100% داخل المتصفح
              </span>
            </div>
            <p className="text-xs text-[#DCE5DD] leading-relaxed">
              تصدير وتنزيل نسخة الأرشيف الشهرية الكاملة ({MONTHLY_ARCHIVE_EXPORT_FILE_COUNT - 1} ملفات CSV + تقرير HTML مجمع جاهز للطباعة) مباشرة على جهازك دون أي خدمات سحابية خارجية، تليها خطوة اختيارية ومؤكدة لتصفية السجلات المعتمدة نهائياً لتوفير مساحة قاعدة البيانات.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-extrabold text-white">
              <Calendar className="w-4 h-4 text-[#4ADE80]" />
              <span>شهر الأرشفة:</span>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => handleMonthChange(e.target.value)}
                disabled={isExporting || isPurging}
                className="bg-[#2E362E] text-white border border-white/20 rounded-lg px-2.5 py-1 text-xs font-mono-tabular font-bold focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
              />
            </label>

            <button
              type="button"
              onClick={handleExportLocalArchive}
              disabled={isExporting || isPurging || !selectedMonth}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] disabled:opacity-60 text-[#1A241A] text-xs sm:text-sm font-extrabold cursor-pointer transition shadow-sm whitespace-nowrap"
            >
              {isExporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {isExporting && downloadProgress
                  ? `جاري تنزيل (${downloadProgress.done}/${downloadProgress.total})...`
                  : `تصدير وتنزيل الأرشيف الشهري (${MONTHLY_ARCHIVE_EXPORT_FILE_COUNT} ملفات)`}
              </span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <div className="rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] p-3">
              <p className="text-[11px] font-bold text-[#526052]">
                البلاغات الميدانية
              </p>
              <p className="text-lg font-extrabold text-[#3B443B] font-mono-tabular mt-0.5">
                {dataset.fieldReports.length}
              </p>
              <p className="text-[10px] font-bold text-emerald-700">
                معتمد/مغلق: {dataset.purgeableFieldReports.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] p-3">
              <p className="text-[11px] font-bold text-[#526052]">
                جولات التفتيش
              </p>
              <p className="text-lg font-extrabold text-[#3B443B] font-mono-tabular mt-0.5">
                {dataset.inspections.length}
              </p>
              <p className="text-[10px] font-bold text-emerald-700">
                معتمد نهائياً: {dataset.purgeableInspections.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] p-3">
              <p className="text-[11px] font-bold text-[#526052]">
                الحالات الإسعافية
              </p>
              <p className="text-lg font-extrabold text-[#3B443B] font-mono-tabular mt-0.5">
                {dataset.medicalCases.length}
              </p>
              <p className="text-[10px] font-bold text-emerald-700">
                معتمد ومغلق: {dataset.purgeableMedicalCases.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] p-3">
              <p className="text-[11px] font-bold text-[#526052]">
                تحضير الورديات
              </p>
              <p className="text-lg font-extrabold text-[#3B443B] font-mono-tabular mt-0.5">
                {dataset.shiftAttendances.length}
              </p>
              <p className="text-[10px] font-bold text-emerald-700">
                معتمد ومقفل: {dataset.purgeableShiftAttendances.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] p-3 col-span-2 sm:col-span-1">
              <p className="text-[11px] font-bold text-[#526052]">
                التقارير اليومية
              </p>
              <p className="text-lg font-extrabold text-[#3B443B] font-mono-tabular mt-0.5">
                {dataset.dailyReports.length}
              </p>
              <p className="text-[10px] font-bold text-emerald-700">
                معتمد نهائياً: {dataset.purgeableDailyReports.length}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] p-3">
              <p className="text-[11px] font-bold text-[#526052]">
                المحاضر الإدارية
              </p>
              <p className="text-lg font-extrabold text-[#3B443B] font-mono-tabular mt-0.5">
                {dataset.adminMinutes.length}
              </p>
              <p className="text-[10px] font-bold text-[#526052]">
                تصدير فقط · محمي من الحذف
              </p>
            </div>
            <div className="rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] p-3">
              <p className="text-[11px] font-bold text-[#526052]">
                المخالفات وتنبيهات الأداء
              </p>
              <p className="text-lg font-extrabold text-[#3B443B] font-mono-tabular mt-0.5">
                {dataset.performanceAlerts.length}
              </p>
              <p className="text-[10px] font-bold text-[#526052]">
                تصدير فقط · محمي من الحذف
              </p>
            </div>
            <div className="rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] p-3">
              <p className="text-[11px] font-bold text-[#526052]">
                تقييم المخاطر (HSE)
              </p>
              <p className="text-lg font-extrabold text-[#3B443B] font-mono-tabular mt-0.5">
                {dataset.riskAssessments.length}
              </p>
              <p className="text-[10px] font-bold text-[#526052]">
                تصدير فقط · محمي من الحذف
              </p>
            </div>
            <div className="rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] p-3">
              <p className="text-[11px] font-bold text-[#526052]">
                تقارير التحقيق في الحوادث
              </p>
              <p className="text-lg font-extrabold text-[#3B443B] font-mono-tabular mt-0.5">
                {dataset.incidentInvestigations.length}
              </p>
              <p className="text-[10px] font-bold text-[#526052]">
                تصدير فقط · محمي من الحذف
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 font-bold text-[#3B443B]">
              <span className="inline-flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-[#3B443B]" />
                <span>شهر {monthDisplay}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  سجلات معتمدة/مغلقة قابلة للتصفية:{' '}
                  <strong className="font-mono-tabular">
                    {dataset.totalPurgeableCount}
                  </strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-amber-800">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  سجلات مفتوحة/قيد المتابعة (محمية من الحذف):{' '}
                  <strong className="font-mono-tabular">
                    {dataset.protectedOpenCount}
                  </strong>
                </span>
              </span>
              {dataset.purgeableStorageMediaUrls.length > 0 && (
                <span className="text-[#526052]">
                  صور ومرفقات التخزين المرتبطة:{' '}
                  <strong className="font-mono-tabular">
                    {dataset.purgeableStorageMediaUrls.length}
                  </strong>
                </span>
              )}
            </div>

            {canOpenPurgeModal && (
              <button
                type="button"
                onClick={() => setShowPurgeModal(true)}
                disabled={isPurging}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-extrabold cursor-pointer transition whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  تصفية السجلات المعتمدة لشهر {selectedMonth} (
                  {dataset.totalPurgeableCount})
                </span>
              </button>
            )}
          </div>

          {purgeBanner && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold flex items-start gap-2 ${
                purgeBanner.variant === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : purgeBanner.variant === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-[#F4F6F4] border-[#D8DFD8] text-[#3B443B]'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{purgeBanner.text}</span>
            </div>
          )}

          {lastExportedFiles.length > 0 && downloadedMonth === selectedMonth && (
            <div className="rounded-xl border border-[#D8DFD8] bg-white p-3 space-y-2">
              <p className="text-xs font-extrabold text-[#3B443B]">
                الملفات المحفوظة محلياً لشهر {selectedMonth} (يمكنك إعادة تنزيل أي ملف منفرداً):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {lastExportedFiles.map((file) => (
                  <button
                    key={file.key}
                    type="button"
                    onClick={() => triggerLocalBlobDownload(file)}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#D8DFD8] bg-[#F8FAF8] hover:bg-[#EEF2EE] text-right transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {file.key === 'summary_html' ? (
                        <FileText className="w-4 h-4 text-[#3B443B] shrink-0" />
                      ) : (
                        <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                      )}
                      <span className="text-[11px] font-bold text-[#3B443B] truncate">
                        {file.filename}
                      </span>
                    </span>
                    <Download className="w-3.5 h-3.5 text-[#526052] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {purgeLogs.length > 0 && (
            <ReportUpdateHistorySection
              entries={purgeLogs}
              lang="ar"
            />
          )}
        </div>
      </section>

      {showPurgeModal && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          dir="rtl"
        >
          <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="bg-[#3B443B] px-5 py-4 flex items-center justify-between text-white border-b border-[#2E362E]">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#4ADE80]" />
                <h3 className="text-sm sm:text-base font-extrabold">
                  تأكيد تصفية السجلات المعتمدة نهائياً — شهر {selectedMonth}
                </h3>
              </div>
              <button
                type="button"
                disabled={isPurging}
                onClick={() => setShowPurgeModal(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white/80 hover:text-white cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-sm font-extrabold text-[#3B443B] leading-relaxed">
                {`تم حفظ ملفات أرشيف شهر (${selectedMonth}) على جهازك بنجاح. هل تريد الآن تصفية وحذف السجلات المعتمدة نهائياً لهذا الشهر لتوفير مساحة القاعدة؟`}
              </p>

              <div className="rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] p-3.5 space-y-2 text-xs">
                <p className="font-extrabold text-[#3B443B]">
                  السجلات التي سيتم تصفيتها (معتمد نهائياً / مغلق فقط):
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[#3B443B] font-bold">
                  <li>
                    • البلاغات الميدانية:{' '}
                    <span className="font-mono-tabular">
                      {dataset.purgeableFieldReports.length}
                    </span>
                  </li>
                  <li>
                    • جولات التفتيش:{' '}
                    <span className="font-mono-tabular">
                      {dataset.purgeableInspections.length}
                    </span>
                  </li>
                  <li>
                    • الحالات الإسعافية:{' '}
                    <span className="font-mono-tabular">
                      {dataset.purgeableMedicalCases.length}
                    </span>
                  </li>
                  <li>
                    • كشوفات تحضير الورديات:{' '}
                    <span className="font-mono-tabular">
                      {dataset.purgeableShiftAttendances.length}
                    </span>
                  </li>
                  <li>
                    • التقارير اليومية:{' '}
                    <span className="font-mono-tabular">
                      {dataset.purgeableDailyReports.length}
                    </span>
                  </li>
                  <li>
                    • الصور المرتبطة بالتخزين:{' '}
                    <span className="font-mono-tabular">
                      {dataset.purgeableStorageMediaUrls.length}
                    </span>
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  حماية تلقائية: لن يتم المساس بأي بلاغ أو جولة أو تقرير مفتوح أو «قيد المتابعة» أو «بانتظار مراجعة المشرف» ({dataset.protectedOpenCount} سجل محمي)، وسيتم توثيق التصفية في «سجل التحديثات».
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-[#E6EBE6]">
                <button
                  type="button"
                  disabled={isPurging}
                  onClick={() => setShowPurgeModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-xs sm:text-sm font-extrabold cursor-pointer transition"
                >
                  إلغاء (الإبقاء على السجلات)
                </button>
                <button
                  type="button"
                  disabled={isPurging}
                  onClick={handleConfirmSafePurge}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold cursor-pointer transition shadow-sm"
                >
                  {isPurging ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                  <span>
                    {isPurging
                      ? 'جاري التصفية الآمنة...'
                      : 'نعم، صفِّ السجلات المعتمدة لهذا الشهر'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
