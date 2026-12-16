import { DEFAULT_DAILY_INSPECTION_AXES } from '../constants';
import { getShiftLabel } from '../i18n';
import type {
  DailyInspectionAxis,
  Language,
  ShiftType,
  SupervisorDailyReport,
} from '../types';
import { DailyOperationalDigestCards } from './DailyOperationalDigestCards';
import {
  OfficialApprovalStampsRow,
  synthesizeLegacyStamp,
} from './OfficialDigitalStamp';
import { PullmanLogoMark } from './PullmanLogo';

interface PrintDailyReportSheetProps {
  report: SupervisorDailyReport | null;
  lang: Language;
  axes?: DailyInspectionAxis[];
}

const SHIFT_ORDER: ShiftType[] = ['morning', 'evening', 'night'];

export function PrintDailyReportSheet({
  report,
  lang,
  axes,
}: PrintDailyReportSheetProps) {
  if (!report) return null;
  const isAr = lang === 'ar';
  const activeAxes =
    report.axesSnapshot && report.axesSnapshot.length > 0
      ? report.axesSnapshot
      : axes && axes.length > 0
        ? axes
        : DEFAULT_DAILY_INSPECTION_AXES;

  const total = activeAxes.length || 1;
  const compliantCount = activeAxes.filter(
    (s) => report.sections[s.key]?.status !== 'non_compliant'
  ).length;
  const compliancePct = Math.round((compliantCount / total) * 100);

  const stageLabel = report.managerApprovedAt
    ? `${isAr ? 'معتمد نهائياً من مدير السلامة' : 'Approved by Safety Manager'} (${report.managerApprovedBy || ''})`
    : report.status === 'pending_manager' ||
        report.status === 'approved_by_supervisor'
      ? isAr
        ? 'بانتظار اعتماد مدير السلامة'
        : 'Pending Safety Manager'
      : report.status === 'returned'
        ? isAr
          ? 'معاد للتعديل'
          : 'Returned for Edits'
        : report.status === 'open' && report.isConsolidatedFullDay
          ? isAr
            ? `قيد تجميع الورديات (${report.completedShifts?.length || 1}/3)`
            : `Collecting Shifts (${report.completedShifts?.length || 1}/3)`
          : isAr
            ? 'بانتظار مراجعة وتأكيد المشرف'
            : 'Pending Supervisor Review';

  const preparerStamp =
    report.preparerStamp ||
    synthesizeLegacyStamp({
      variant: 'preparer',
      name: report.signature || report.supervisorName,
      timestamp: report.submittedAt,
    });
  const supervisorStamp =
    report.supervisorStamp ||
    (report.supervisorReviewedByName && report.status !== 'returned'
      ? synthesizeLegacyStamp({
          variant: 'supervisor',
          name: report.supervisorReviewedByName,
          timestamp: report.supervisorReviewedAt,
        })
      : null);
  const executiveStamp =
    report.managerStamp ||
    (report.managerApprovedAt || report.status === 'approved'
      ? synthesizeLegacyStamp({
          variant: 'executive',
          name: report.managerApprovedBy || 'مدير السلامة والصحة المهنية',
          timestamp: report.managerApprovedAt,
        })
      : null);

  const isApproved = Boolean(report.managerApprovedAt) || report.status === 'approved';

  return (
    <div className="hidden print-only-sheet bg-white p-5 max-w-4xl mx-auto text-[#1F261F]" dir="rtl">
      <div className="bg-white border border-[#D5DDD6] rounded-xl overflow-hidden">
        {/* 1. Official Pullman Olive-Charcoal Header Banner (#3B443B + #4ADE80) */}
        <div className="bg-[#3B443B] text-white px-6 py-4 border-b-4 border-[#4ADE80] flex items-center justify-between gap-4">
          <div className="text-right min-w-0">
            <p className="text-xs font-extrabold text-[#4ADE80]">
              إدارة السلامة والصحة المهنية (HSE)
            </p>
            <h1 className="text-xl font-extrabold text-white mt-0.5 leading-tight">
              {isAr
                ? 'التقرير اليومي الموحد لعمليات السلامة (24 ساعة)'
                : 'Consolidated Full-Day HSE Operations Report'}
            </h1>
            <p
              dir="ltr"
              className="text-[10.5px] font-bold tracking-[0.08em] text-[#C8D5C9] uppercase mt-1"
            >
              CONSOLIDATED FULL-DAY HSE OPERATIONS REPORT
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0" dir="ltr">
            <PullmanLogoMark size={48} rounded="rounded" />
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

        {/* 2. Reference & Approval Pill Bar */}
        <div className="bg-white px-6 py-3 border-b border-[#E4EAE5] flex items-center justify-between gap-3">
          <span
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold ${
              isApproved
                ? 'bg-[#4ADE80] text-[#1F261F]'
                : 'bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A]'
            }`}
          >
            <span
              className={`w-4 h-4 rounded-full inline-flex items-center justify-center text-[10px] font-black ${
                isApproved ? 'bg-[#3B443B] text-[#4ADE80]' : 'bg-[#92400E] text-white'
              }`}
            >
              ✓
            </span>
            <span>{isApproved ? 'مؤكد ومعتمد | CONFIRMED & APPROVED' : stageLabel}</span>
          </span>
          <div className="text-left">
            <span className="text-xs font-extrabold text-[#3B443B] font-mono-tabular">
              الرقم المرجعي: {report.id}
            </span>
            <span dir="ltr" className="text-[11px] text-[#5B685E] font-mono-tabular ms-3">
              {report.date}
            </span>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Operational Summary Section */}
          <div className="border border-[#D5DDD6] rounded-lg overflow-hidden">
            <div className="bg-[#F4F6F4] px-4 py-2 border-b border-[#D5DDD6] flex items-center justify-between text-xs font-extrabold text-[#3B443B]">
              <span>بيانات التقرير اليومي والامتثال</span>
              <span dir="ltr" className="text-[10.5px] text-[#525E54] font-bold">
                Daily Report & Compliance Overview
              </span>
            </div>
            <table className="w-full border-collapse text-xs">
              <tbody>
                <tr>
                  <td className="p-2.5 border border-[#D5DDD6] bg-[#F4F6F4]/60 font-bold text-[#3B443B] w-1/5">
                    {isAr ? 'نطاق التغطية' : 'Coverage'}
                  </td>
                  <td className="p-2.5 border border-[#D5DDD6] font-bold w-3/10">
                    {report.isConsolidatedFullDay
                      ? isAr
                        ? `تقرير يومي موحد (${report.completedShifts?.length || 1}/3 ورديات)`
                        : `Full-Day Consolidated (${report.completedShifts?.length || 1}/3 Shifts)`
                      : getShiftLabel(lang, report.shift)}
                  </td>
                  <td className="p-2.5 border border-[#D5DDD6] bg-[#F4F6F4]/60 font-bold text-[#3B443B] w-1/5">
                    {isAr ? 'نسبة الامتثال' : 'Compliance'}
                  </td>
                  <td className="p-2.5 border border-[#D5DDD6] font-extrabold font-mono-tabular w-3/10">
                    {compliancePct}% ({compliantCount}/{total})
                  </td>
                </tr>
                <tr>
                  <td className="p-2.5 border border-[#D5DDD6] bg-[#F4F6F4]/60 font-bold text-[#3B443B]">
                    {isAr ? 'مُعد التقرير' : 'Prepared By'}
                  </td>
                  <td className="p-2.5 border border-[#D5DDD6] font-bold">
                    {report.supervisorName}
                  </td>
                  <td className="p-2.5 border border-[#D5DDD6] bg-[#F4F6F4]/60 font-bold text-[#3B443B]">
                    {isAr ? 'حالة الاعتماد' : 'Approval Status'}
                  </td>
                  <td className="p-2.5 border border-[#D5DDD6] font-bold">
                    {stageLabel}
                  </td>
                </tr>
                {report.supervisorReviewedByName && (
                  <tr>
                    <td className="p-2.5 border border-[#D5DDD6] bg-[#F4F6F4]/60 font-bold text-[#3B443B]">
                      {isAr ? 'تأكيد المشرف' : 'Supervisor Confirm'}
                    </td>
                    <td className="p-2.5 border border-[#D5DDD6] font-bold" colSpan={3}>
                      {report.supervisorReviewedByName}
                      {report.supervisorReviewNotes ? ` — ${report.supervisorReviewNotes}` : ''}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Consolidated 3-Shift Breakdown Table */}
          {(report.isConsolidatedFullDay || report.shiftContributions) && (
            <div className="border border-[#D5DDD6] rounded-lg overflow-hidden">
              <div className="bg-[#F4F6F4] px-4 py-2 border-b border-[#D5DDD6] flex items-center justify-between text-xs font-extrabold text-[#3B443B]">
                <span>مساهمات الورديات اليومية الثلاث</span>
                <span dir="ltr" className="text-[10.5px] text-[#525E54] font-bold">
                  3-Shift Operational Contributions
                </span>
              </div>
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-[#3B443B] text-white">
                    <th className="p-2 border border-[#D5DDD6] text-start">
                      {isAr ? 'الوردية اليومية' : 'Shift'}
                    </th>
                    <th className="p-2 border border-[#D5DDD6] text-start">
                      {isAr ? 'مُعد بيانات الوردية' : 'Logged By'}
                    </th>
                    <th className="p-2 border border-[#D5DDD6] text-center w-28">
                      {isAr ? 'الحالة' : 'Status'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {SHIFT_ORDER.map((sh) => {
                    const contrib = report.shiftContributions?.[sh];
                    const isDone =
                      Boolean(contrib) ||
                      (report.completedShifts || []).includes(sh);
                    return (
                      <tr key={sh}>
                        <td className="p-2 border border-[#D5DDD6] font-bold">
                          {getShiftLabel(lang, sh)}
                        </td>
                        <td className="p-2 border border-[#D5DDD6]">
                          {contrib?.submittedByName || (isDone ? report.supervisorName : '—')}
                        </td>
                        <td
                          className={`p-2 border border-[#D5DDD6] text-center font-extrabold ${
                            isDone ? 'text-[#166534]' : 'text-[#6B766D]'
                          }`}
                        >
                          {isDone
                            ? isAr
                              ? 'مكتمل ✓'
                              : 'Logged ✓'
                            : isAr
                              ? 'غير مسجّل'
                              : 'Pending'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Inspection Pillars Table */}
          <div className="border border-[#D5DDD6] rounded-lg overflow-hidden">
            <div className="bg-[#F4F6F4] px-4 py-2 border-b border-[#D5DDD6] flex items-center justify-between text-xs font-extrabold text-[#3B443B]">
              <span>محاور الفحص اليومي المعتمدة</span>
              <span dir="ltr" className="text-[10.5px] text-[#525E54] font-bold">
                Daily HSE Inspection Pillars
              </span>
            </div>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#3B443B] text-white">
                  <th className="p-2 border border-[#D5DDD6] text-start">
                    {isAr ? 'محور الفحص اليومي' : 'Inspection Pillar'}
                  </th>
                  <th className="p-2 border border-[#D5DDD6] text-center w-28">
                    {isAr ? 'الحالة' : 'Status'}
                  </th>
                  <th className="p-2 border border-[#D5DDD6] text-start">
                    {isAr ? 'الملاحظات والإجراء التصحيحي' : 'Notes & Action'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {activeAxes.map((sec, idx) => {
                  const item = report.sections[sec.key];
                  const ok = item?.status !== 'non_compliant';
                  return (
                    <tr key={sec.key}>
                      <td className="p-2 border border-[#D5DDD6] font-bold">
                        {idx + 1}. {isAr ? sec.titleAr : sec.titleEn}
                      </td>
                      <td
                        className={`p-2 border border-[#D5DDD6] text-center font-extrabold ${
                          ok ? 'text-[#166534]' : 'text-rose-700'
                        }`}
                      >
                        {ok ? (
                          <span className="inline-flex items-center gap-1">
                            <span className="w-4 h-4 rounded-full bg-[#4ADE80] text-[#1F261F] inline-flex items-center justify-center text-[10px] font-black">
                              ✓
                            </span>
                            {isAr ? 'مطابق' : 'Compliant'}
                          </span>
                        ) : isAr ? (
                          'يوجد ملاحظة'
                        ) : (
                          'Issue'
                        )}
                      </td>
                      <td className="p-2 border border-[#D5DDD6]">
                        {item?.notes || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {report.generalNotes && (
            <DailyOperationalDigestCards
              generalNotes={report.generalNotes}
              printMode
            />
          )}

          {/* Official Electronic Approval Stamps Row (Side-by-side in PDF) */}
          <div className="print-avoid-break border border-[#D5DDD6] rounded-lg overflow-hidden">
            <div className="bg-[#F4F6F4] px-4 py-2 border-b border-[#D5DDD6] flex items-center justify-between text-xs font-extrabold text-[#3B443B]">
              <span>التوقيعات والأختام الإلكترونية الرسمية للاعتماد</span>
              <span dir="ltr" className="text-[10.5px] text-[#525E54] font-bold">
                Signatures & Official Approvals
              </span>
            </div>
            <div className="p-3.5">
              <OfficialApprovalStampsRow
                preparerStamp={preparerStamp}
                supervisorStamp={supervisorStamp}
                executiveStamp={executiveStamp}
                lang={lang}
                compact
                printMode
              />
            </div>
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
