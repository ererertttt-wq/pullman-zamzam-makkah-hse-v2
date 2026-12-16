import { getRoleLabel } from '../i18n';
import type { Language } from '../types';
import type { KpiSummary } from '../utils/kpiMetrics';
import { formatMakkahTimestamp } from '../utils/makkahTime';
import { PullmanLogoMark } from './PullmanLogo';

interface PrintKpiSheetProps {
  summary: KpiSummary | null;
  lang: Language;
  preparedByName?: string;
}

function getPrintColor(pct: number): string {
  if (pct >= 80) return '#16A34A';
  if (pct >= 60) return '#F59E0B';
  return '#DC2626';
}

function getPrintTextColor(pct: number): string {
  if (pct >= 80) return '#16A34A';
  if (pct >= 60) return '#EA580C';
  return '#DC2626';
}

function PrintGauge({
  pct,
  color,
  label,
  sub,
}: {
  pct: number;
  color: string;
  label: string;
  sub: string;
}) {
  const safe = Math.max(0, Math.min(100, pct));
  const r = 34;
  const c = 2 * Math.PI * r;
  const offset = c - (safe / 100) * c;

  return (
    <div className="border border-slate-300 rounded-lg p-3 text-center bg-slate-50/70">
      <svg
        width="88"
        height="88"
        viewBox="0 0 88 88"
        className="mx-auto"
        aria-hidden="true"
      >
        <circle
          cx="44"
          cy="44"
          r={r}
          fill="none"
          stroke="#CBD5E1"
          strokeWidth="8"
        />
        <circle
          cx="44"
          cy="44"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform="rotate(-90 44 44)"
        />
        <text
          x="44"
          y="49"
          textAnchor="middle"
          fontSize="17"
          fontWeight="800"
          fill={getPrintTextColor(safe)}
          fontFamily="monospace"
        >
          {safe}%
        </text>
      </svg>
      <p className="text-[11px] font-extrabold text-slate-900 mt-1">{label}</p>
      <p className="text-[10px] text-slate-600 font-mono-tabular">{sub}</p>
    </div>
  );
}

export function PrintKpiSheet({
  summary,
  lang,
  preparedByName,
}: PrintKpiSheetProps) {
  if (!summary) return null;
  const isAr = lang === 'ar';

  return (
    <div className="hidden print-only-sheet bg-white p-5 max-w-4xl mx-auto text-[#1F261F]" dir="rtl">
      <div className="bg-white border border-[#D5DDD6] rounded-xl overflow-hidden">
        {/* Official Pullman Olive-Charcoal Header Banner (#3B443B + #4ADE80) */}
        <div className="bg-[#3B443B] text-white px-6 py-4 border-b-4 border-[#4ADE80] flex items-center justify-between gap-4">
          <div className="text-right min-w-0">
            <p className="text-xs font-extrabold text-[#4ADE80]">
              إدارة السلامة والصحة المهنية (HSE)
            </p>
            <h1 className="text-xl font-extrabold text-white mt-0.5 leading-tight">
              {isAr
                ? 'التقرير التنفيذي لمؤشر الأداء والامتثال (HSE KPI)'
                : 'Executive Performance KPI Report'}
            </h1>
            <p
              dir="ltr"
              className="text-[10.5px] font-bold tracking-[0.08em] text-[#C8D5C9] uppercase mt-1"
            >
              EXECUTIVE HSE KPI & COMPLIANCE REPORT
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0" dir="ltr">
            <PullmanLogoMark size={46} rounded="rounded" />
            <div className="text-left">
              <div className="text-[28px] font-semibold tracking-[0.04em] leading-none text-white lowercase">
                pullman
              </div>
              <div className="text-[9.5px] font-bold tracking-[0.1em] text-[#E5ECE6] mt-1">
                ZAMZAM MAKKAH | زمزم مكة
              </div>
            </div>
          </div>
        </div>

        {/* Scope & Timestamp Bar */}
        <div className="bg-white px-6 py-2.5 border-b border-[#E4EAE5] flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 bg-[#4ADE80] text-[#1F261F] px-3.5 py-1 rounded-full font-extrabold text-xs whitespace-nowrap">
            {isAr ? summary.scopeLabelAr : summary.scopeLabelEn}
          </span>
          <p
            dir="ltr"
            className="text-xs text-[#3B443B] font-bold font-mono-tabular whitespace-nowrap"
          >
            {formatMakkahTimestamp(summary.generatedAt)}
          </p>
        </div>

        <div className="p-5 space-y-5">
        {/* 4 Core KPI Radial Gauges */}
        <div className="print-avoid-break grid grid-cols-4 gap-3">
          <PrintGauge
            pct={summary.hotelComplianceRate}
            color={getPrintColor(summary.hotelComplianceRate)}
            label={isAr ? 'نسبة امتثال الفندق' : 'Hotel Compliance'}
            sub={`${summary.totalOperations} ${isAr ? 'عملية' : 'ops'}`}
          />
          <PrintGauge
            pct={summary.overallCompletionRate}
            color={getPrintColor(summary.overallCompletionRate)}
            label={isAr ? 'نسبة الإنجاز الكلية' : 'Completion Rate'}
            sub={`${summary.approvedReports + summary.completedTasks}/${summary.totalOperations}`}
          />
          <PrintGauge
            pct={summary.floorCoverageRate}
            color={getPrintColor(summary.floorCoverageRate)}
            label={isAr ? 'تغطية الطوابق' : 'Floor Coverage'}
            sub={`${summary.coveredFloorsCount}/${summary.totalFloorsCount}`}
          />
          <PrintGauge
            pct={summary.highRiskResolutionRate}
            color={getPrintColor(summary.highRiskResolutionRate)}
            label={isAr ? 'معالجة الخطر العالي' : 'High-Risk Closure'}
            sub={`${summary.highRiskClosed}/${summary.highRiskTotal}`}
          />
        </div>

        {/* Operational Breakdown + Medical Cases KPI Bar */}
        <div className="print-avoid-break grid grid-cols-4 gap-3 text-xs border border-slate-300 rounded-lg p-3 bg-slate-50">
          <div>
            <p className="font-bold text-slate-600">
              {isAr ? 'إغلاق التقارير والبلاغات' : 'Report Closure'}
            </p>
            <p className="font-extrabold text-slate-900 font-mono-tabular mt-0.5">
              {summary.reportClosureRate}% ({summary.approvedReports}/
              {summary.totalReports})
            </p>
          </div>
          <div>
            <p className="font-bold text-slate-600">
              {isAr ? 'إنجاز المهام الميدانية' : 'Task Completion'}
            </p>
            <p className="font-extrabold text-slate-900 font-mono-tabular mt-0.5">
              {summary.taskCompletionRate}% ({summary.completedTasks}/
              {summary.totalTasks})
            </p>
          </div>
          <div>
            <p className="font-bold text-slate-600">
              {isAr ? 'الاعتماد النهائي للمدير' : 'Manager Final Seal'}
            </p>
            <p className="font-extrabold text-slate-900 font-mono-tabular mt-0.5">
              {summary.managerSealRate}% ({summary.managerApprovedReports}/
              {summary.approvedReports})
            </p>
          </div>
          <div className="border-s border-slate-300 ps-3">
            <p className="font-bold text-rose-800">
              {isAr ? 'الحالات الإسعافية والطبية' : 'Medical & Emergency Cases'}
            </p>
            <p className="font-extrabold text-rose-900 font-mono-tabular mt-0.5">
              {summary.medicalTotal} {isAr ? 'حالة' : 'cases'} ({isAr ? 'نقل' : 'Tr.'}: {summary.medicalTransfers} · {isAr ? 'إسعاف' : 'FA'}: {summary.medicalFirstAid} · {isAr ? 'خدمة' : 'Svc'}: {summary.medicalServiceCount})
            </p>
          </div>
        </div>

        {/* Hotel Floor Zones Chart Table (4 Unified Zones) */}
        <div className="print-avoid-break space-y-2">
          <h2 className="text-xs font-extrabold text-slate-900 border-b border-slate-200 pb-1">
            {isAr
              ? 'تحليل الامتثال والتغطية حسب مناطق الفندق (38 طابقاً)'
              : 'Hotel Floor Zones Compliance & Coverage (38 Floors)'}
          </h2>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#3B443B] text-white">
                <th className="p-2 border border-slate-300 text-start">
                  {isAr ? 'المنطقة / النطاق' : 'Zone'}
                </th>
                <th className="p-2 border border-slate-300 text-end">
                  {isAr ? 'تغطية الطوابق' : 'Floors Covered'}
                </th>
                <th className="p-2 border border-slate-300 text-end">
                  {isAr ? 'العمليات المغلقة' : 'Closed Ops'}
                </th>
                <th className="p-2 border border-slate-300 text-end">
                  {isAr ? 'مخاطر عالية مفتوحة' : 'Open High Risk'}
                </th>
                <th className="p-2 border border-slate-300 text-start w-44">
                  {isAr ? 'مؤشر الامتثال' : 'Compliance'}
                </th>
              </tr>
            </thead>
            <tbody>
              {summary.zones.map((z) => (
                <tr key={z.id}>
                  <td className="p-2 border border-slate-300 font-bold">
                    <span>{isAr ? z.nameAr : z.nameEn}</span>{' '}
                    <span
                      dir="ltr"
                      className="inline-block font-mono-tabular text-slate-700"
                    >
                      ({z.rangeLtr})
                    </span>
                  </td>
                  <td className="p-2 border border-slate-300 text-end font-mono-tabular">
                    {z.coveredFloors}/{z.totalFloors} ({z.coveragePct}%)
                  </td>
                  <td className="p-2 border border-slate-300 text-end font-mono-tabular">
                    {z.closedItems}/{z.totalItems}
                  </td>
                  <td className="p-2 border border-slate-300 text-end font-mono-tabular">
                    {z.openHighRisk}
                  </td>
                  <td className="p-2 border border-slate-300">
                    <div className="flex items-center gap-2">
                      <svg
                        viewBox="0 0 120 8"
                        className="flex-1 h-2 bg-slate-200 rounded"
                        aria-hidden="true"
                      >
                        <rect
                          x="0"
                          y="0"
                          width={(z.compliancePct / 100) * 120}
                          height="8"
                          rx="4"
                          fill={getPrintColor(z.compliancePct)}
                        />
                      </svg>
                      <span
                        className="font-mono-tabular font-bold w-8 text-end"
                        style={{ color: getPrintTextColor(z.compliancePct) }}
                      >
                        {z.compliancePct}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Employee Performance Data Table */}
        <div className="print-avoid-break space-y-2">
          <h2 className="text-xs font-extrabold text-slate-900 border-b border-slate-200 pb-1">
            {isAr
              ? 'بيانات ونسبة إنجاز موظفي السلامة المهنية'
              : 'Safety Staff Performance & Completion Data'}
          </h2>
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#3B443B] text-white">
                <th className="p-2 border border-slate-300 text-start">
                  {isAr ? 'الموظف' : 'Employee'}
                </th>
                <th className="p-2 border border-slate-300 text-start">
                  {isAr ? 'الدور' : 'Role'}
                </th>
                <th className="p-2 border border-slate-300 text-end">
                  {isAr ? 'التقارير (معتمد)' : 'Reports (Closed)'}
                </th>
                <th className="p-2 border border-slate-300 text-end">
                  {isAr ? 'المهام المنجزة' : 'Tasks Done'}
                </th>
                <th className="p-2 border border-slate-300 text-end">
                  {isAr ? 'الاعتمادات' : 'Reviews'}
                </th>
                <th className="p-2 border border-slate-300 text-start w-40">
                  {isAr ? 'نسبة الإنجاز' : 'Completion %'}
                </th>
                <th className="p-2 border border-slate-300 text-end">
                  {isAr ? 'الامتثال' : 'Compliance'}
                </th>
              </tr>
            </thead>
            <tbody>
              {summary.employees.map((emp) => (
                <tr key={emp.user.id}>
                  <td className="p-2 border border-slate-300">
                    <span className="font-bold">{emp.localizedName}</span>{' '}
                    <span className="text-slate-500 font-mono-tabular">
                      ({emp.loginId})
                    </span>
                  </td>
                  <td className="p-2 border border-slate-300">
                    {getRoleLabel(lang, emp.role)}
                  </td>
                  <td className="p-2 border border-slate-300 text-end font-mono-tabular">
                    {emp.reportsCount} ({emp.approvedReportsCount})
                  </td>
                  <td className="p-2 border border-slate-300 text-end font-mono-tabular">
                    {emp.tasksCompletedCount}/{emp.tasksAssignedCount}
                  </td>
                  <td className="p-2 border border-slate-300 text-end font-mono-tabular">
                    {emp.reviewsCompletedCount}
                  </td>
                  <td className="p-2 border border-slate-300">
                    <div className="flex items-center gap-2">
                      <svg
                        viewBox="0 0 100 8"
                        className="flex-1 h-2 bg-slate-200 rounded"
                        aria-hidden="true"
                      >
                        <rect
                          x="0"
                          y="0"
                          width={emp.completionPct}
                          height="8"
                          rx="4"
                          fill={getPrintColor(emp.completionPct)}
                        />
                      </svg>
                      <span
                        className="font-mono-tabular font-bold w-8 text-end"
                        style={{ color: getPrintTextColor(emp.completionPct) }}
                      >
                        {emp.completionPct}%
                      </span>
                    </div>
                  </td>
                  <td
                    className="p-2 border border-slate-300 text-end font-mono-tabular font-extrabold"
                    style={{ color: getPrintTextColor(emp.complianceScore) }}
                  >
                    {emp.complianceScore}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer Sign-off */}
        <div className="print-avoid-break flex justify-between items-center pt-3 border-t border-dashed border-[#D5DDD6] text-[11px] text-[#525E54]">
          <span>
            {isAr ? 'أعد التقرير:' : 'Prepared by:'}{' '}
            <strong className="text-[#1F261F]">{preparedByName || 'إدارة السلامة (HSE)'}</strong>
          </span>
          <span>Pullman Zamzam Makkah · HSE</span>
        </div>
        </div>

        {/* Official Pullman Footer Bar (#3B443B + #4ADE80) */}
        <div className="bg-[#3B443B] text-white border-t-[3px] border-[#4ADE80] px-5 py-2.5 text-center text-xs font-extrabold">
          فندق بولمان زمزم مكة | إدارة السلامة والصحة المهنية (HSE)
        </div>
      </div>
    </div>
  );
}
