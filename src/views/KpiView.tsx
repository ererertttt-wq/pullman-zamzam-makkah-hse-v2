import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  HeartPulse,
  Mail,
  Printer,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { getRoleLabel } from '../i18n';
import type {
  FloorRoomMapDoc,
  HseReport,
  HseTask,
  Language,
  MedicalCase,
  ShiftAttendanceRecord,
  SupervisorDailyReport,
  UserAccount,
  UserRole,
} from '../types';
import { loadAllRoomMapChecksFromFirestore } from '../services/firestoreSync';
import {
  collectAvailableMonths,
  computeKpiSummary,
  formatMonthLabel,
  getCurrentMonthKey,
  type EmployeeKpiRow,
  type KpiScopeFilter,
  type KpiSummary,
} from '../utils/kpiMetrics';
import { downloadKpiCsv, downloadKpiHtmlReport } from '../utils/kpiExport';

interface KpiViewProps {
  lang: Language;
  reports: HseReport[];
  tasks: HseTask[];
  medicalCases?: MedicalCase[];
  supervisorDailyReports?: SupervisorDailyReport[];
  shiftAttendances?: ShiftAttendanceRecord[];
  floors: string[];
  users: UserAccount[];
  onPrintKpi: (summary: KpiSummary) => void;
  onShareKpi: (summary: KpiSummary) => void;
  onEmailKpi: (summary: KpiSummary) => void;
  onToast?: (msg: string, variant: 'success' | 'info' | 'warning') => void;
}

function getSemanticColor(pct: number): string {
  if (pct >= 80) return '#16A34A';
  if (pct >= 60) return '#EA580C';
  return '#DC2626';
}

function getGaugeStrokeColor(pct: number): string {
  if (pct >= 80) return '#4ADE80';
  if (pct >= 60) return '#F59E0B';
  return '#DC2626';
}

function getTierTextAndDot(
  tier: EmployeeKpiRow['statusTier'],
  lang: Language
): { label: string; dotClass: string; textClass: string } {
  if (tier === 'excellent') {
    return {
      label: lang === 'ar' ? 'أداء متميز' : 'Exemplary',
      dotClass: 'bg-[#16A34A]',
      textClass: 'text-[#16A34A]',
    };
  }
  if (tier === 'good') {
    return {
      label: lang === 'ar' ? 'مستقر' : 'On Track',
      dotClass: 'bg-[#F59E0B]',
      textClass: 'text-[#EA580C]',
    };
  }
  if (tier === 'attention') {
    return {
      label: lang === 'ar' ? 'يتطلب متابعة' : 'Needs Follow-up',
      dotClass: 'bg-[#DC2626]',
      textClass: 'text-[#DC2626]',
    };
  }
  return {
    label: lang === 'ar' ? 'لا يوجد نشاط' : 'No Activity',
    dotClass: 'bg-slate-400',
    textClass: 'text-slate-500',
  };
}

function RadialGaugeSvg({
  pct,
  title,
  subtitle,
}: {
  pct: number;
  title: string;
  subtitle: string;
}) {
  const safe = Math.max(0, Math.min(100, pct));
  const r = 44;
  const c = 2 * Math.PI * r;
  const offset = c - (safe / 100) * c;

  return (
    <div className="flex flex-col items-center text-center p-4 rounded-2xl bg-[#FFFFFF] border border-[#D8DFD8] shadow-2xs">
      <svg
        width="116"
        height="116"
        viewBox="0 0 116 116"
        aria-label={`${title}: ${safe}%`}
      >
        <circle
          cx="58"
          cy="58"
          r={r}
          fill="none"
          stroke="#E6ECE7"
          strokeWidth="10"
        />
        <circle
          cx="58"
          cy="58"
          r={r}
          fill="none"
          stroke={getGaugeStrokeColor(safe)}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform="rotate(-90 58 58)"
        />
        <text
          x="58"
          y="64"
          textAnchor="middle"
          className="font-mono-tabular"
          fontSize="22"
          fontWeight="800"
          fill={getSemanticColor(safe)}
        >
          {safe}%
        </text>
      </svg>
      <p className="text-xs sm:text-sm font-extrabold text-[#3B443B] mt-2">
        {title}
      </p>
      <p className="text-[11px] text-[#4B5563] font-mono-tabular mt-0.5">
        {subtitle}
      </p>
    </div>
  );
}

export function KpiView({
  lang,
  reports,
  tasks,
  medicalCases = [],
  supervisorDailyReports = [],
  shiftAttendances = [],
  floors,
  users,
  onPrintKpi,
  onShareKpi,
  onEmailKpi,
  onToast,
}: KpiViewProps) {
  const isAr = lang === 'ar';
  const [currentMonthKey, setCurrentMonthKey] = useState<string>(() =>
    getCurrentMonthKey()
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getCurrentMonthKey()
  );
  const [scope, setScope] = useState<KpiScopeFilter>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | Exclude<UserRole, 'manager'>>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [roomMapChecks, setRoomMapChecks] = useState<
    Record<string, FloorRoomMapDoc>
  >({});

  // Lazy-load evacuation map checks only when KPI view opens (uses 60s TTL cache — zero startup reads)
  useEffect(() => {
    let active = true;
    loadAllRoomMapChecksFromFirestore()
      .then((res) => {
        if (active && res?.docs) {
          setRoomMapChecks(res.docs);
        }
      })
      .catch(() => {
        // Fallback silently to cached/empty map checks
      });
    return () => {
      active = false;
    };
  }, []);

  // Automatic monthly reset at end of every month (Makkah timezone):
  // Checks every minute so an open dashboard automatically rolls over to 0 on the 1st of the new month.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const latestMonth = getCurrentMonthKey();
      setCurrentMonthKey((prevActive) => {
        if (latestMonth !== prevActive) {
          setSelectedMonth((prevSel) =>
            prevSel === prevActive ? latestMonth : prevSel
          );
          return latestMonth;
        }
        return prevActive;
      });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const availableMonths = useMemo(
    () =>
      collectAvailableMonths(
        reports,
        tasks,
        medicalCases,
        supervisorDailyReports,
        roomMapChecks
      ),
    [reports, tasks, medicalCases, supervisorDailyReports, roomMapChecks]
  );

  const latestArchivedMonthWithData = useMemo(
    () =>
      availableMonths.find(
        (m) => m.monthKey !== selectedMonth && m.count > 0
      )?.monthKey || null,
    [availableMonths, selectedMonth]
  );

  const summary = useMemo(
    () =>
      computeKpiSummary({
        reports,
        tasks,
        medicalCases,
        supervisorDailyReports,
        shiftAttendances,
        roomMapChecks,
        floors,
        users,
        lang,
        scope,
        selectedMonth,
      }),
    [
      reports,
      tasks,
      medicalCases,
      supervisorDailyReports,
      shiftAttendances,
      roomMapChecks,
      floors,
      users,
      lang,
      scope,
      selectedMonth,
    ]
  );

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summary.employees.filter((emp) => {
      if (roleFilter !== 'all' && emp.role !== roleFilter) return false;
      if (!q) return true;
      return (
        emp.localizedName.toLowerCase().includes(q) ||
        emp.loginId.toLowerCase().includes(q) ||
        emp.department.toLowerCase().includes(q)
      );
    });
  }, [summary.employees, roleFilter, searchQuery]);

  const totalSeverity =
    summary.severityCounts.high +
    summary.severityCounts.medium +
    summary.severityCounts.low;

  const totalWorkflowReports = Math.max(1, summary.totalReports);
  const totalWorkflowTasks = Math.max(1, summary.totalTasks);

  const handleSaveHtml = () => {
    downloadKpiHtmlReport(summary, lang);
    onToast?.(
      isAr
        ? 'تم تنزيل تقرير مؤشر الأداء بصيغة HTML للطباعة والعرض دون اتصال.'
        : 'Printable offline HTML KPI report downloaded.',
      'success'
    );
  };

  const handleExportCsv = () => {
    downloadKpiCsv(summary, lang);
    onToast?.(
      isAr
        ? 'تم تصدير جدول مؤشر الأداء والموظفين بصيغة CSV.'
        : 'Performance KPI & employee table exported to CSV.',
      'success'
    );
  };

  const scopeOptions: Array<{ id: KpiScopeFilter; label: string }> =
    selectedMonth === 'all'
      ? [
          { id: 'all', label: isAr ? 'كامل السجل' : 'All Records' },
          { id: '30d', label: isAr ? 'آخر 30 يوماً' : 'Last 30 Days' },
          { id: '7d', label: isAr ? 'آخر 7 أيام' : 'Last 7 Days' },
          { id: 'high_risk', label: isAr ? 'خطورة عالية' : 'High-Risk Focus' },
        ]
      : [
          { id: 'all', label: isAr ? 'جميع عمليات الشهر' : 'All Month Records' },
          { id: 'high_risk', label: isAr ? 'خطورة عالية' : 'High-Risk Focus' },
        ];

  return (
    <div className="space-y-6">
      {/* Executive Header & Export Toolbar */}
      <section className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E] space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
              {isAr
                ? 'مركز مؤشرات الأداء والامتثال · فندق بولمان زمزم مكة'
                : 'HSE Analytics & Compliance Center · Pullman Zamzam Makkah'}
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white">
              {isAr
                ? 'مؤشر الأداء والامتثال'
                : 'Performance KPI, Hotel Compliance & Staff Analytics'}
            </h2>
            <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed">
              {isAr
                ? 'تحليل رسومي احترافي لنسبة امتثال الفندق، إنجاز الموظفين بناءً على تاريخ اعتماد البلاغات خلال الشهر، تغطية الطوابق الـ 38، مع تصفير العداد تلقائياً بنهاية كل شهر.'
                : 'Executive visual breakdown of hotel compliance, employee achievement calculated by report approval date within the active month, and automatic end-of-month KPI reset.'}
            </p>
            <div className="inline-flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#4ADE80]/15 border border-[#4ADE80]/40 text-[#86EFAC] text-[11px] font-extrabold">
                <Calendar className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>
                  {isAr
                    ? `دورة احتساب الإنجاز (تاريخ الاعتماد): ${formatMonthLabel(selectedMonth, 'ar')}`
                    : `Approval-Date Cycle: ${formatMonthLabel(selectedMonth, 'en')}`}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 border border-white/15 text-[#E8F1EA] text-[11px] font-bold">
                <RotateCcw className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>
                  {isAr
                    ? summary.monthlyResetMeta.isCurrentCycle
                      ? `يتصفّر العداد تلقائياً في ${summary.monthlyResetMeta.nextResetDateStr} (متبقي ${summary.monthlyResetMeta.daysRemainingInMonth} يوم)`
                      : `عرض أرشيف شهري · الدورة النشطة الحالية: ${summary.monthlyResetMeta.activeMonthLabelAr}`
                    : summary.monthlyResetMeta.isCurrentCycle
                      ? `Auto-resets on ${summary.monthlyResetMeta.nextResetDateStr} (${summary.monthlyResetMeta.daysRemainingInMonth}d left)`
                      : `Archived month view · Active cycle: ${summary.monthlyResetMeta.activeMonthLabelEn}`}
                </span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onPrintKpi(summary)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] font-extrabold text-xs sm:text-sm shadow-sm cursor-pointer whitespace-nowrap transition"
            >
              <Printer className="w-4 h-4 text-[#1A241A]" />
              <span>{isAr ? 'طباعة / حفظ PDF' : 'Print / Save PDF'}</span>
            </button>

            <button
              type="button"
              onClick={() => onShareKpi(summary)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 text-white border border-[#4ADE80]/40 font-extrabold text-xs sm:text-sm cursor-pointer whitespace-nowrap transition"
            >
              <Share2 className="w-4 h-4 text-[#4ADE80]" />
              <span>{isAr ? 'مشاركة احترافية' : 'Share KPI Card'}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveHtml}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 font-bold text-xs transition cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-[#4ADE80]" />
              <span>{isAr ? 'حفظ HTML' : 'Save HTML'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 font-bold text-xs transition cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#4ADE80]" />
              <span>{isAr ? 'تصدير CSV' : 'Export CSV'}</span>
            </button>

            <button
              type="button"
              onClick={() => onEmailKpi(summary)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 font-bold text-xs transition cursor-pointer whitespace-nowrap"
            >
              <Mail className="w-4 h-4 text-[#4ADE80]" />
              <span>{isAr ? 'إرسال بالبريد' : 'Email Gmail'}</span>
            </button>
          </div>
        </div>

        {/* Monthly Archive & Scope Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Gregorian Monthly Archive Picker */}
            <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 rounded-xl px-3 py-1.5">
              <Calendar className="w-4 h-4 text-[#4ADE80] shrink-0" />
              <label
                htmlFor="kpi-month-archive"
                className="text-xs font-bold text-[#DCE5DD] whitespace-nowrap"
              >
                {isAr ? 'الأرشيف الشهري:' : 'Monthly Archive:'}
              </label>
              <select
                id="kpi-month-archive"
                value={selectedMonth}
                onChange={(e) => {
                  const nextMonth = e.target.value;
                  setSelectedMonth(nextMonth);
                  if (nextMonth !== 'all' && (scope === '7d' || scope === '30d')) {
                    setScope('all');
                  }
                }}
                className="bg-[#2B322B] text-white text-xs font-extrabold rounded-lg px-2.5 py-1 border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#4ADE80] cursor-pointer"
              >
                {availableMonths.map((item) => {
                  const isCurrent = item.monthKey === currentMonthKey;
                  const label = formatMonthLabel(item.monthKey, lang);
                  return (
                    <option key={item.monthKey} value={item.monthKey}>
                      {label}
                      {isCurrent
                        ? isAr
                          ? ' (الشهر الحالي)'
                          : ' (Current)'
                        : ''}
                      {` · ${item.count}`}
                    </option>
                  );
                })}
                <option value="all">
                  {isAr
                    ? 'الأرشيف الكامل (جميع الأشهر)'
                    : 'Full Archive (All Months)'}
                </option>
              </select>
            </div>

            {selectedMonth !== currentMonthKey && (
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth(currentMonthKey);
                  setScope('all');
                }}
                className="px-3 py-1.5 rounded-lg bg-[#4ADE80]/20 hover:bg-[#4ADE80]/30 border border-[#4ADE80]/45 text-[#4ADE80] text-xs font-extrabold cursor-pointer whitespace-nowrap"
              >
                {isAr ? 'العودة للشهر الحالي' : 'Current Month'}
              </button>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {scopeOptions.map((opt) => {
                const active = scope === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setScope(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#4ADE80] text-[#1A241A] font-extrabold'
                        : 'bg-white/10 text-[#DCE5DD] hover:bg-white/15'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-xs text-[#DCE5DD] font-mono-tabular">
            {isAr
              ? `${summary.totalOperations} عملية (${summary.totalReports} تقرير · ${summary.totalTasks} مهمة · ${summary.medicalTotal} حالة إسعافية)`
              : `${summary.totalOperations} operations (${summary.totalReports} reports · ${summary.totalTasks} tasks · ${summary.medicalTotal} medical)`}
          </p>
        </div>
      </section>

      {summary.totalOperations === 0 && summary.medicalTotal === 0 ? (
        <section className="bg-white rounded-2xl border border-[#D8DFD8] p-8 sm:p-10 text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#F4F6F4] text-[#3B443B] border border-[#D8DFD8] text-xs font-extrabold">
            <Calendar className="w-3.5 h-3.5 text-[#3B443B]" />
            <span>{formatMonthLabel(selectedMonth, lang)}</span>
          </div>
          <p className="text-base font-extrabold text-slate-900">
            {selectedMonth === currentMonthKey
              ? isAr
                ? `مؤشرات شهر ${formatMonthLabel(selectedMonth, lang)} تبدأ من 0% (لا توجد سجلات بعد هذا الشهر)`
                : `${formatMonthLabel(selectedMonth, lang)} KPIs start fresh at 0% (no records yet this month)`
              : isAr
                ? `لا توجد سجلات عمليات مسجلة في ${formatMonthLabel(selectedMonth, lang)}`
                : `No operational records found for ${formatMonthLabel(selectedMonth, lang)}`}
          </p>
          <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto leading-relaxed">
            {isAr
              ? 'يُعاد تصفير مؤشرات كل شهر ميلادي تلقائياً مع بداية الشهر، مع الاحتفاظ بأرشيف الأشهر السابقة كاملاً للاستعراض والطباعة.'
              : 'Each Gregorian calendar month starts fresh automatically at 0%, while all prior months remain archived and printable.'}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl mx-auto pt-2">
            {[
              { lbl: isAr ? 'امتثال الفندق' : 'Compliance', val: '0%' },
              { lbl: isAr ? 'نسبة الإنجاز' : 'Completion', val: '0%' },
              { lbl: isAr ? 'تغطية الطوابق' : 'Floor Coverage', val: '0%' },
              { lbl: isAr ? 'الحالات الإسعافية' : 'Medical Cases', val: '0' },
            ].map((item) => (
              <div
                key={item.lbl}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200"
              >
                <p className="text-[11px] font-bold text-slate-500">{item.lbl}</p>
                <p className="text-xl font-extrabold text-slate-900 font-mono-tabular mt-1">
                  {item.val}
                </p>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            {latestArchivedMonthWithData && (
              <button
                type="button"
                onClick={() => {
                  setSelectedMonth(latestArchivedMonthWithData);
                  setScope('all');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl gold-action text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? `استعراض أرشيف ${formatMonthLabel(latestArchivedMonthWithData, lang)}`
                    : `View ${formatMonthLabel(latestArchivedMonthWithData, lang)} Archive`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedMonth('all');
                setScope('all');
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#4ADE80]" />
              <span>
                {isAr ? 'عرض الأرشيف الكامل (جميع الأشهر)' : 'View All Months Archive'}
              </span>
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Top 5 Executive KPI Cards (including dedicated Medical Cases KPI) */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
            <div className="bg-white rounded-2xl p-5 border border-[#D8DFD8] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#4B5563]">
                  {isAr ? 'نسبة امتثال الفندق' : 'Hotel Compliance Rate'}
                </span>
                <ShieldCheck className="w-4 h-4 text-[#16A34A]" />
              </div>
              <p
                className="text-3xl font-extrabold font-mono-tabular"
                style={{ color: getSemanticColor(summary.hotelComplianceRate) }}
              >
                {summary.hotelComplianceRate}%
              </p>
              <p className="text-[11px] text-[#4B5563] leading-snug">
                {isAr
                  ? 'مؤشر مركّب: الإغلاق (35%) · المخاطر (25%) · المدير (20%) · الطوابق (20%)'
                  : 'Composite: Closure 35% · Risk 25% · Seal 20% · Floors 20%'}
              </p>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-[#D8DFD8] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#4B5563]">
                  {isAr ? 'نسبة الإنجاز الكلية' : 'Overall Completion Rate'}
                </span>
                <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
              </div>
              <p
                className="text-3xl font-extrabold font-mono-tabular"
                style={{ color: getSemanticColor(summary.overallCompletionRate) }}
              >
                {summary.overallCompletionRate}%
              </p>
              <p className="text-[11px] text-[#4B5563] font-mono-tabular">
                {isAr
                  ? `منجز: ${summary.approvedReports + summary.completedTasks} من أصل ${summary.totalOperations}`
                  : `Closed: ${summary.approvedReports + summary.completedTasks} of ${summary.totalOperations}`}
              </p>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-[#D8DFD8] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#4B5563]">
                  {isAr ? 'تغطية طوابق الفندق (38)' : 'Hotel Floor Coverage (38)'}
                </span>
                <Building2 className="w-4 h-4 text-[#3B443B]" />
              </div>
              <p
                className="text-3xl font-extrabold font-mono-tabular"
                style={{ color: getSemanticColor(summary.floorCoverageRate) }}
              >
                {summary.floorCoverageRate}%
              </p>
              <p className="text-[11px] text-[#4B5563] font-mono-tabular">
                {isAr
                  ? `${summary.coveredFloorsCount} طابق نشط من ${summary.totalFloorsCount}`
                  : `${summary.coveredFloorsCount} of ${summary.totalFloorsCount} floors covered`}
              </p>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">
                  {isAr ? 'معالجة المخاطر والاعتماد' : 'Risk Closure & Final Seal'}
                </span>
                <FileText className="w-4 h-4 text-slate-700" />
              </div>
              <p
                className="text-3xl font-extrabold font-mono-tabular"
                style={{ color: getSemanticColor(summary.highRiskResolutionRate) }}
              >
                {summary.highRiskResolutionRate}%
              </p>
              <p className="text-[11px] text-slate-500 font-mono-tabular">
                {isAr
                  ? `مخاطر عالية مغلقة: ${summary.highRiskClosed}/${summary.highRiskTotal} · انضباط الورديات: ${summary.shiftAttendanceComplianceRate}%`
                  : `High-risk closed: ${summary.highRiskClosed}/${summary.highRiskTotal} · Shift discipline: ${summary.shiftAttendanceComplianceRate}%`}
              </p>
            </div>

            {/* Dedicated Medical & Emergency Cases KPI Card */}
            <div className="bg-rose-50/70 rounded-2xl p-5 border border-rose-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-rose-900">
                  {isAr ? 'الحالات الإسعافية والطبية' : 'Medical & Emergency Cases'}
                </span>
                <HeartPulse className="w-4 h-4 text-rose-600" />
              </div>
              <p className="text-3xl font-extrabold text-rose-900 font-mono-tabular">
                {summary.medicalTotal}
              </p>
              <p className="text-[11px] text-rose-800 font-mono-tabular leading-snug">
                {isAr
                  ? `نقل: ${summary.medicalTransfers} · إسعافات أولية: ${summary.medicalFirstAid} · خدمة طبية: ${summary.medicalServiceCount}`
                  : `Transfer: ${summary.medicalTransfers} · Aid: ${summary.medicalFirstAid} · Service: ${summary.medicalServiceCount}`}
              </p>
            </div>
          </section>

          {/* Visual Charts Row 1: Radial Gauges + Workflow & Severity SVG Charts */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Radial Gauges Card */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {isAr
                      ? 'الرسوم الدائرية لمؤشرات الامتثال والإنجاز'
                      : 'Compliance & Completion Radial Indicators'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isAr
                      ? 'قراءة بصرية فورية لأعمدة الامتثال الأربعة للفندق'
                      : 'Visual breakdown of the four hotel compliance pillars'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <RadialGaugeSvg
                  pct={summary.hotelComplianceRate}
                  title="امتثال الفندق"
                  subtitle={`${summary.totalOperations} عملية`}
                />
                <RadialGaugeSvg
                  pct={summary.reportClosureRate}
                  title="إغلاق التقارير"
                  subtitle={`${summary.approvedReports}/${summary.totalReports}`}
                />
                <RadialGaugeSvg
                  pct={summary.shiftAttendanceComplianceRate}
                  title="انضباط الورديات"
                  subtitle={`${summary.shiftAttendancePresentCount}/${summary.shiftAttendanceScheduledCount}`}
                />
                <RadialGaugeSvg
                  pct={summary.taskCompletionRate}
                  title="إنجاز المهام"
                  subtitle={`${summary.completedTasks}/${summary.totalTasks}`}
                />
              </div>
            </div>

            {/* Workflow Status & Severity Breakdown SVG Chart */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#D8DFD8] p-5 sm:p-6 space-y-4">
              <div className="border-b border-[#E6ECE7] pb-3">
                <h3 className="text-base font-extrabold text-[#3B443B]">
                  {isAr
                    ? 'توزيع حالات سير العمل والخطورة'
                    : 'Workflow Status & Severity Distribution'}
                </h3>
                <p className="text-xs text-[#4B5563] mt-0.5">
                  {isAr
                    ? 'نسب الاعتماد والمراجعة والمهام المفتوحة وتصنيف المخاطر'
                    : 'Approval stages across reports/tasks and risk severity mix'}
                </p>
              </div>

              {/* Stacked SVG Bars */}
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#3B443B]">
                      {isAr ? 'حالة التقارير والبلاغات' : 'Reports & Inspections'}
                    </span>
                    <span className="font-mono-tabular text-[#4B5563]">
                      {summary.totalReports}
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 360 22"
                    className="w-full h-5 rounded-lg overflow-hidden bg-[#F4F6F4]"
                    role="img"
                    aria-label="Reports status distribution"
                  >
                    {summary.totalReports > 0 && (
                      <>
                        <rect
                          x="0"
                          y="0"
                          width={(summary.approvedReports / totalWorkflowReports) * 360}
                          height="22"
                          fill="#16A34A"
                        />
                        <rect
                          x={(summary.approvedReports / totalWorkflowReports) * 360}
                          y="0"
                          width={
                            (summary.pendingSupervisorReports / totalWorkflowReports) *
                            360
                          }
                          height="22"
                          fill="#3B443B"
                        />
                        <rect
                          x={
                            ((summary.approvedReports +
                              summary.pendingSupervisorReports) /
                              totalWorkflowReports) *
                            360
                          }
                          y="0"
                          width={(summary.openReports / totalWorkflowReports) * 360}
                          height="22"
                          fill="#94A3B8"
                        />
                      </>
                    )}
                  </svg>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#4B5563] font-mono-tabular">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                      {isAr ? 'معتمد' : 'Approved'}: {summary.approvedReports}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#3B443B]" />
                      {isAr ? 'مراجعة المشرف' : 'Supervisor'}: {summary.pendingSupervisorReports}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-slate-400" />
                      {isAr ? 'مفتوح/معاد' : 'Open'}: {summary.openReports}
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#3B443B]">
                      {isAr ? 'حالة المهام الميدانية' : 'Field Tasks Workflow'}
                    </span>
                    <span className="font-mono-tabular text-[#4B5563]">
                      {summary.totalTasks}
                    </span>
                  </div>
                  <svg
                    viewBox="0 0 360 22"
                    className="w-full h-5 rounded-lg overflow-hidden bg-[#F4F6F4]"
                    role="img"
                    aria-label="Tasks status distribution"
                  >
                    {summary.totalTasks > 0 && (
                      <>
                        <rect
                          x="0"
                          y="0"
                          width={(summary.completedTasks / totalWorkflowTasks) * 360}
                          height="22"
                          fill="#16A34A"
                        />
                        <rect
                          x={(summary.completedTasks / totalWorkflowTasks) * 360}
                          y="0"
                          width={
                            (summary.pendingSupervisorTasks / totalWorkflowTasks) * 360
                          }
                          height="22"
                          fill="#3B443B"
                        />
                        <rect
                          x={
                            ((summary.completedTasks + summary.pendingSupervisorTasks) /
                              totalWorkflowTasks) *
                            360
                          }
                          y="0"
                          width={(summary.openTasks / totalWorkflowTasks) * 360}
                          height="22"
                          fill="#94A3B8"
                        />
                      </>
                    )}
                  </svg>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#4B5563] font-mono-tabular">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                      {isAr ? 'منجز' : 'Done'}: {summary.completedTasks}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#3B443B]" />
                      {isAr ? 'بانتظار المشرف' : 'Review'}: {summary.pendingSupervisorTasks}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-slate-400" />
                      {isAr ? 'قيد التنفيذ' : 'Open'}: {summary.openTasks}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#E6ECE7] space-y-2">
                  <p className="text-xs font-bold text-[#3B443B]">
                    {isAr ? 'توزيع مستويات الخطورة' : 'Risk Severity Breakdown'}
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {[
                      {
                        lbl: isAr ? 'مرتفع' : 'High',
                        count: summary.severityCounts.high,
                        cls: 'text-[#3B443B] border-[#3B443B]/35 bg-[#EEF2EE]',
                      },
                      {
                        lbl: isAr ? 'متوسط' : 'Medium',
                        count: summary.severityCounts.medium,
                        cls: 'text-[#4B5563] border-[#D8DFD8] bg-[#F4F6F4]',
                      },
                      {
                        lbl: isAr ? 'منخفض' : 'Low',
                        count: summary.severityCounts.low,
                        cls: 'text-[#16A34A] border-[#4ADE80]/45 bg-[#EEFBF2]',
                      },
                    ].map((s) => (
                      <div
                        key={s.lbl}
                        className={`p-2 rounded-xl border ${s.cls}`}
                      >
                        <p className="text-[11px] font-bold">{s.lbl}</p>
                        <p className="text-base font-extrabold font-mono-tabular mt-0.5">
                          {s.count}
                          <span className="text-[10px] font-semibold opacity-75 ms-1">
                            ({totalSeverity > 0 ? Math.round((s.count / totalSeverity) * 100) : 0}%)
                          </span>
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Visual Charts Row 2: Hotel Zones Chart (4 Unified Zones) + Employee Performance Bar Chart */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Hotel Floor Zones Bar Chart */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-base font-extrabold text-slate-900">
                  {isAr
                    ? 'مؤشر الامتثال حسب مناطق الفندق'
                    : 'Compliance by Hotel Zone (38 Floors)'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isAr
                    ? 'مقارنة تغطية التفتيش ونسبة الامتثال عبر نطاقات المبنى الأربعة'
                    : 'Inspection coverage and closure compliance across 4 unified hotel zones'}
                </p>
              </div>

              <div className="space-y-3.5">
                {summary.zones.map((zone) => {
                  const color = getSemanticColor(zone.compliancePct);
                  return (
                    <div key={zone.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-800 truncate">
                          {isAr ? zone.nameAr : zone.nameEn}{' '}
                          <span dir="ltr" className="inline-block font-mono-tabular text-slate-600">
                            ({zone.rangeLtr})
                          </span>
                        </span>
                        <span
                          className="font-mono-tabular font-extrabold shrink-0"
                          style={{ color }}
                        >
                          {zone.compliancePct}%
                        </span>
                      </div>
                      <svg
                        viewBox="0 0 360 12"
                        className="w-full h-3 rounded-full overflow-hidden bg-slate-100"
                        aria-hidden="true"
                      >
                        <rect
                          x="0"
                          y="0"
                          width={(zone.compliancePct / 100) * 360}
                          height="12"
                          rx="6"
                          fill={color}
                        />
                      </svg>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono-tabular">
                        <span>
                          {isAr ? 'طوابق مغطاة:' : 'Floors:'} {zone.coveredFloors}/{zone.totalFloors} ({zone.coveragePct}%)
                        </span>
                        <span>
                          {isAr ? 'مغلق:' : 'Closed:'} {zone.closedItems}/{zone.totalItems}
                          {zone.openHighRisk > 0 && (
                            <span className="text-rose-700 font-bold ms-1.5">
                              · {zone.openHighRisk} {isAr ? 'عالي' : 'high'}
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Employee Completion & Compliance Comparison Chart */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {isAr
                      ? 'الرسم البياني المقارن لأداء الموظفين'
                      : 'Staff Completion vs. Compliance Chart'}
                  </h3>
                  <p className="text-xs text-[#4B5563] mt-0.5">
                    {isAr
                      ? 'مقارنة نسبة الإنجاز (شريط علوي) ومؤشر الامتثال والتوثيق (داكن)'
                      : 'Comparing completion rate (top bar) against documented compliance (olive-slate)'}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-bold text-[#4B5563] shrink-0">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#16A34A]" />
                    {isAr ? 'الإنجاز %' : 'Completion %'}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#3B443B]" />
                    {isAr ? 'الامتثال %' : 'Compliance %'}
                  </span>
                </div>
              </div>

              {filteredEmployees.length === 0 ? (
                <p className="text-sm text-[#4B5563] py-10 text-center">
                  {isAr
                    ? 'لا يوجد موظفون مطابقون لخيارات التصفية الحالية.'
                    : 'No employees match the current filter.'}
                </p>
              ) : (
                <div className="space-y-3.5 max-h-80 overflow-y-auto pe-1">
                  {filteredEmployees.map((emp) => (
                    <div key={emp.user.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#3B443B] truncate">
                          {emp.localizedName}
                          <span className="text-[#4B5563] font-normal ms-1.5">
                            · {getRoleLabel(lang, emp.role)}
                          </span>
                        </span>
                        <span className="font-mono-tabular font-bold text-[#3B443B] shrink-0">
                          {emp.completionPct}% / {emp.complianceScore}%
                        </span>
                      </div>
                      <svg
                        viewBox="0 0 420 18"
                        className="w-full h-4.5"
                        aria-label={`${emp.localizedName}: ${emp.completionPct}% completion`}
                      >
                        <rect
                          x="0"
                          y="0"
                          width="420"
                          height="7"
                          rx="3.5"
                          fill="#F4F6F4"
                        />
                        <rect
                          x="0"
                          y="0"
                          width={(emp.completionPct / 100) * 420}
                          height="7"
                          rx="3.5"
                          fill={getSemanticColor(emp.completionPct)}
                        />
                        <rect
                          x="0"
                          y="10"
                          width="420"
                          height="7"
                          rx="3.5"
                          fill="#F4F6F4"
                        />
                        <rect
                          x="0"
                          y="10"
                          width={(emp.complianceScore / 100) * 420}
                          height="7"
                          rx="3.5"
                          fill="#3B443B"
                        />
                      </svg>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Detailed Employee Performance Data Grid */}
          <section className="bg-white rounded-2xl border border-[#D8DFD8] overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-[#D8DFD8] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Users className="w-5 h-5 text-[#3B443B] shrink-0" />
                <div>
                  <h3 className="text-base font-extrabold text-[#3B443B]">
                    {isAr
                      ? 'بيانات وأداء موظفي السلامة المهنية'
                      : 'Detailed Safety Staff Performance Table'}
                  </h3>
                  <p className="text-xs text-[#4B5563] mt-0.5">
                    {isAr
                      ? 'عدد التقارير، المهام المنجزة، الاعتمادات، ونسب الإنجاز والامتثال لكل موظف'
                      : 'Reports, task completion, supervisor reviews, and individual compliance rates'}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isAr
                        ? 'بحث بالاسم أو الرقم الوظيفي...'
                        : 'Search name or ID...'
                    }
                    className="w-full sm:w-56 ps-9 pe-3 py-2 rounded-xl border border-[#D8DFD8] text-xs text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  />
                </div>

                <div className="inline-flex rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] p-1 gap-1">
                  {(
                    [
                      { id: 'all', label: isAr ? 'الكل' : 'All' },
                      { id: 'supervisor', label: isAr ? 'المشرفون' : 'Supervisors' },
                      { id: 'officer', label: isAr ? 'الموظفون' : 'Officers' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRoleFilter(tab.id)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        roleFilter === tab.id
                          ? 'bg-[#3B443B] text-white'
                          : 'bg-white text-[#3B443B] border border-[#D8DFD8] hover:bg-[#F4F6F4]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredEmployees.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-sm font-bold text-[#3B443B]">
                  {isAr
                    ? 'لا توجد نتائج مطابقة لبحث الموظفين.'
                    : 'No matching staff members found.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setRoleFilter('all');
                  }}
                  className="text-xs font-bold text-[#3B443B] hover:text-[#16A34A] hover:underline cursor-pointer"
                >
                  {isAr ? 'إعادة ضبط البحث' : 'Reset Staff Filter'}
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                      <th className="py-3 px-4 text-start font-extrabold">
                        {isAr ? 'الموظف' : 'Employee'}
                      </th>
                      <th className="py-3 px-3 text-start font-extrabold">
                        {isAr ? 'الدور / القسم' : 'Role / Dept'}
                      </th>
                      <th className="py-3 px-3 text-end font-extrabold">
                        {isAr ? 'التقارير (معتمد)' : 'Reports (Closed)'}
                      </th>
                      <th className="py-3 px-3 text-end font-extrabold">
                        {isAr ? 'المهام المنجزة' : 'Tasks Done'}
                      </th>
                      <th className="py-3 px-3 text-end font-extrabold">
                        {isAr ? 'الاعتمادات' : 'Reviews'}
                      </th>
                      <th className="py-3 px-3 text-start font-extrabold min-w-36">
                        {isAr ? 'نسبة الإنجاز' : 'Completion %'}
                      </th>
                      <th className="py-3 px-3 text-end font-extrabold">
                        {isAr ? 'الامتثال' : 'Compliance'}
                      </th>
                      <th className="py-3 px-4 text-start font-extrabold">
                        {isAr ? 'التقييم' : 'Status'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEmployees.map((emp) => {
                      const tier = getTierTextAndDot(emp.statusTier, lang);
                      return (
                        <tr
                          key={emp.user.id}
                          className="hover:bg-slate-50/80 transition"
                        >
                          <td className="py-3 px-4">
                            <p className="font-bold text-slate-900">
                              {emp.localizedName}
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono-tabular">
                              {emp.loginId}
                            </p>
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-slate-800">
                              {getRoleLabel(lang, emp.role)}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate max-w-44">
                              {emp.department}
                            </p>
                          </td>
                          <td className="py-3 px-3 text-end font-mono-tabular text-slate-800 font-semibold">
                            {emp.reportsCount}{' '}
                            <span className="text-slate-400">
                              ({emp.approvedReportsCount})
                            </span>
                          </td>
                          <td className="py-3 px-3 text-end font-mono-tabular text-slate-800 font-semibold">
                            {emp.tasksCompletedCount} / {emp.tasksAssignedCount}
                          </td>
                          <td className="py-3 px-3 text-end font-mono-tabular text-slate-800 font-semibold">
                            {emp.reviewsCompletedCount}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${emp.completionPct}%`,
                                    backgroundColor: getSemanticColor(
                                      emp.completionPct
                                    ),
                                  }}
                                />
                              </div>
                              <span
                                className="font-mono-tabular font-extrabold w-10 text-end"
                                style={{ color: getSemanticColor(emp.completionPct) }}
                              >
                                {emp.completionPct}%
                              </span>
                            </div>
                          </td>
                          <td
                            className="py-3 px-3 text-end font-mono-tabular font-extrabold"
                            style={{ color: getSemanticColor(emp.complianceScore) }}
                          >
                            {emp.complianceScore}%
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap ${tier.textClass}`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${tier.dotClass}`}
                              />
                              {tier.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
