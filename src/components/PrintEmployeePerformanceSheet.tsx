import { Mail, MessageCircle, Printer, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { getRoleLabel } from '../i18n';
import type { Language } from '../types';
import { formatMakkahTimestamp } from '../utils/makkahTime';
import {
  type EmployeeMonthlyEvaluation,
  getPerformanceAlertCategoryLabel,
  getPerformanceAlertSeverityLabel,
  getPerformanceAlertSourceLabel,
} from '../utils/employeePerformanceMetrics';
import { generateEmployeeEvaluationCardBlob } from '../utils/pullmanCardEngine';
import { buildEmployeeEvaluationWhatsAppText } from '../utils/whatsappTemplates';
import {
  OfficialDigitalStampCard,
  synthesizeLegacyStamp,
} from './OfficialDigitalStamp';
import { PullmanLogoMark } from './PullmanLogo';
import { UnifiedPngShareModal } from './UnifiedPngShareModal';

interface PrintEmployeePerformanceSheetProps {
  evaluation: EmployeeMonthlyEvaluation | null;
  lang: Language;
  preparedByName?: string;
  onClose?: () => void;
  onSendToHrEmail?: (evaluation: EmployeeMonthlyEvaluation) => void;
}

interface CompetencyRow {
  ar: string;
  en: string;
  score: number;
  ratingAr: string;
  ratingEn: string;
}

function buildCompetencyRatings(
  ev: EmployeeMonthlyEvaluation
): CompetencyRow[] {
  const rateLabel = (pct: number): { ar: string; en: string } => {
    if (pct >= 90) return { ar: 'ممتاز', en: 'Excellent' };
    if (pct >= 80) return { ar: 'جيد جداً', en: 'Very Good' };
    if (pct >= 70) return { ar: 'جيد', en: 'Good' };
    return { ar: 'يحتاج تحسين', en: 'Needs Improvement' };
  };

  if (!ev.hasAttendanceData) {
    return [
      {
        ar: 'الالتزام بمعايير السلامة والصحة المهنية',
        en: 'HSE Safety Standards & Compliance',
        score: 0,
        ratingAr: 'لا يوجد دوام مسجل',
        ratingEn: 'No Attendance Recorded',
      },
      {
        ar:
          ev.roleTrack === 'supervisor'
            ? 'مراجعة واعتماد الجولات والمهام الميدانية'
            : 'تنفيذ الجولات التفتيشية والتوثيق الميداني',
        en:
          ev.roleTrack === 'supervisor'
            ? 'Inspection & Task Review Oversight'
            : 'Field Inspections & Hazard Documentation',
        score: 0,
        ratingAr: 'لا يوجد دوام مسجل',
        ratingEn: 'No Attendance Recorded',
      },
      {
        ar:
          ev.roleTrack === 'supervisor'
            ? 'كفاءة الإشراف والمتابعة الميدانية'
            : 'إنجاز المهام والتنفيذ الميداني',
        en:
          ev.roleTrack === 'supervisor'
            ? 'Supervisory Oversight & Shift Leadership'
            : 'Field Task Execution & Responsiveness',
        score: 0,
        ratingAr: 'لا يوجد دوام مسجل',
        ratingEn: 'No Attendance Recorded',
      },
      {
        ar: 'جودة التوثيق والتقارير والمتابعة',
        en: 'Reporting, Follow-up & Documentation Quality',
        score: 0,
        ratingAr: 'لا يوجد دوام مسجل',
        ratingEn: 'No Attendance Recorded',
      },
    ];
  }

  const safetyAdherence = Math.max(
    0,
    Math.min(100, ev.finalComplianceScore)
  );
  const executionScore =
    ev.roleTrack === 'supervisor'
      ? ev.supervisoryComplianceRate
      : ev.taskCompletionRate;
  const operationalReviewScore =
    ev.roleTrack === 'supervisor'
      ? Math.max(
          0,
          Math.min(100, ev.supervisorReviewsCompleted > 0 ? ev.supervisoryComplianceRate : ev.baseComplianceScore)
        )
      : Math.max(
          0,
          Math.min(100, ev.baseComplianceScore)
        );
  const reportingQuality =
    ev.roleTrack === 'supervisor'
      ? Math.max(0, Math.min(100, ev.dailyReportsSubmitted > 0 ? Math.max(0, 100 - ev.overdueShiftReportsCount * 15) : ev.baseComplianceScore))
      : Math.max(0, Math.min(100, ev.baseComplianceScore));

  const items: Array<{ ar: string; en: string; score: number }> = [
    {
      ar: 'الالتزام بمعايير السلامة والصحة المهنية',
      en: 'HSE Safety Standards & Compliance',
      score: safetyAdherence,
    },
    {
      ar:
        ev.roleTrack === 'supervisor'
          ? 'مراجعة واعتماد الجولات والمهام الميدانية'
          : 'تنفيذ الجولات التفتيشية والتوثيق الميداني',
      en:
        ev.roleTrack === 'supervisor'
          ? 'Inspection & Task Review Oversight'
          : 'Field Inspections & Hazard Documentation',
      score: operationalReviewScore,
    },
    {
      ar:
        ev.roleTrack === 'supervisor'
          ? 'كفاءة الإشراف والمتابعة الميدانية'
          : 'إنجاز المهام والتنفيذ الميداني',
      en:
        ev.roleTrack === 'supervisor'
          ? 'Supervisory Oversight & Shift Leadership'
          : 'Field Task Execution & Responsiveness',
      score: executionScore,
    },
    {
      ar: 'جودة التوثيق والتقارير والمتابعة',
      en: 'Reporting, Follow-up & Documentation Quality',
      score: reportingQuality,
    },
  ];

  return items.map((it) => {
    const r = rateLabel(it.score);
    return {
      ...it,
      ratingAr: r.ar,
      ratingEn: r.en,
    };
  });
}

function EmployeePerformanceDocument({
  evaluation,
  lang,
  preparedByName,
  printMode = false,
}: {
  evaluation: EmployeeMonthlyEvaluation;
  lang: Language;
  preparedByName?: string;
  printMode?: boolean;
}) {
  const isAr = lang === 'ar';
  const isSupervisor = evaluation.roleTrack === 'supervisor';
  const scoreColor =
    evaluation.finalComplianceScore >= 85
      ? '#166534'
      : evaluation.finalComplianceScore >= 70
        ? '#3B443B'
        : '#991B1B';

  const competencies = buildCompetencyRatings(evaluation);
  const generatedTimestamp = new Date().toISOString();
  const managerStamp = synthesizeLegacyStamp({
    variant: 'executive',
    name: preparedByName || (isAr ? 'مدير السلامة والصحة المهنية' : 'HSE Safety Manager'),
    titleAr: 'مدير السلامة والصحة المهنية',
    titleEn: 'HSE Safety Manager',
    timestamp: generatedTimestamp,
  });

  return (
    <div className="bg-white text-[#1F261F] border border-[#D5DDD6] rounded-xl overflow-hidden">
      {/* Official Pullman Olive-Charcoal Header Banner (#3B443B + #4ADE80) */}
      <div
        className={`bg-[#3B443B] text-white ${
          printMode ? 'px-5 py-3' : 'px-5 sm:px-6 py-4'
        } border-b-4 border-[#4ADE80] flex flex-wrap items-center justify-between gap-4`}
      >
        <div className="text-right min-w-0">
          <p className="text-xs font-extrabold text-[#4ADE80]">
            إدارة السلامة والصحة المهنية (HSE)
          </p>
          <h1 className="text-lg sm:text-xl font-extrabold text-white mt-0.5 leading-tight">
            {isAr
              ? 'نموذج التقييم الشهري للأداء والامتثال (HR)'
              : 'Monthly Employee Performance & Compliance Sheet (HR)'}
          </h1>
          <p
            dir="ltr"
            className="text-[10px] font-bold tracking-[0.08em] text-[#C8D5C9] uppercase mt-1"
          >
            MONTHLY PERFORMANCE & COMPLIANCE EVALUATION
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0" dir="ltr">
          <PullmanLogoMark size={printMode ? 40 : 46} rounded="rounded" />
          <div className="text-left">
            <div className="text-[26px] font-semibold tracking-[0.04em] leading-none text-white lowercase">
              pullman
            </div>
            <div className="text-[9.5px] font-bold tracking-[0.1em] text-[#E5ECE6] mt-1">
              ZAMZAM MAKKAH | زمزم مكة
            </div>
          </div>
        </div>
      </div>

      {/* Period & Track Bar */}
      <div
        className={`bg-white ${
          printMode ? 'px-5 py-2' : 'px-5 sm:px-6 py-2.5'
        } border-b border-[#E4EAE5] flex flex-wrap items-center justify-between gap-2`}
      >
        <span className="inline-flex items-center gap-1.5 bg-[#4ADE80] text-[#1F261F] px-3 py-1 rounded-full font-extrabold text-[11px] whitespace-nowrap">
          {isSupervisor
            ? isAr
              ? 'مسار الإشراف (مشرف وردية)'
              : 'Supervisory Oversight Track'
            : isAr
              ? 'مسار التنفيذ الميداني (موظف سلامة)'
              : 'Field Execution Track'}
        </span>
        <span className="text-xs font-extrabold text-[#3B443B] font-mono-tabular">
          {isAr ? 'فترة التقييم:' : 'Period:'}{' '}
          <span dir="ltr" className="inline-block">
            {evaluation.evaluationMonth}
          </span>
        </span>
      </div>

      <div className={printMode ? 'p-4 space-y-3' : 'p-5 sm:p-6 space-y-5'}>
      {/* Employee Identity & Final Compliance Score Box */}
      <div
        className={`print-avoid-break grid ${
          printMode ? 'grid-cols-12 gap-3 p-3' : 'grid-cols-1 sm:grid-cols-12 gap-3 p-4'
        } border border-[#D8DFD8] rounded-xl bg-[#F8FAF8]`}
      >
        <div
          className={`${
            printMode ? 'col-span-7' : 'sm:col-span-7'
          } space-y-1 text-xs`}
        >
          <div className="text-base font-black text-[#3B443B]">
            {evaluation.localizedName}
          </div>
          <div className="text-[#4B5563] font-semibold">
            {isAr ? 'المسمى الوظيفي:' : 'Role:'}{' '}
            <strong className="text-[#3B443B]">
              {getRoleLabel(lang, evaluation.user.role)}
            </strong>{' '}
            · {isAr ? 'الرقم الوظيفي:' : 'Badge ID:'}{' '}
            <strong
              dir="ltr"
              className="inline-block font-mono-tabular text-[#3B443B]"
            >
              #{evaluation.user.loginId}
            </strong>
          </div>
          <div className="text-[#4B5563] font-semibold">
            {isAr ? 'الإدارة:' : 'Department:'}{' '}
            <strong className="text-[#3B443B]">
              {isAr ? 'إدارة السلامة' : 'Safety Department'}
            </strong>{' '}
            · {isAr ? 'فترة التقييم:' : 'Evaluation Period:'}{' '}
            <strong
              dir="ltr"
              className="inline-block font-mono-tabular text-[#3B443B]"
            >
              {evaluation.evaluationMonth}
            </strong>
          </div>
        </div>

        <div
          className={`${
            printMode
              ? 'col-span-5 border-s ps-3 pt-0 border-t-0'
              : 'sm:col-span-5 sm:border-s sm:ps-3 pt-2 sm:pt-0 border-t sm:border-t-0'
          } border-[#D8DFD8] flex flex-col items-center justify-center text-center`}
        >
          <span className="text-[10px] font-extrabold text-[#4B5563] uppercase">
            {isAr ? 'درجة الامتثال النهائية' : 'Final Compliance Score'}
          </span>
          {!evaluation.hasAttendanceData ? (
            <span className="text-sm font-black text-[#4B5563] mt-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#D8DFD8]">
              لا يوجد دوام مسجل
            </span>
          ) : (
            <>
              <span
                dir="ltr"
                className="inline-block text-3xl font-black font-mono-tabular mt-0.5 leading-tight"
                style={{ color: scoreColor }}
              >
                {evaluation.finalComplianceScore}%
              </span>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[10px] text-[#4B5563] font-semibold leading-snug">
                <span className="whitespace-nowrap">
                  {isAr ? 'الورديات الحاضرة:' : 'Shifts:'}{' '}
                  <span dir="ltr" className="inline-block font-mono-tabular font-bold">
                    {evaluation.presentDays}
                  </span>
                </span>
                <span aria-hidden="true">•</span>
                <span className="whitespace-nowrap">
                  {isAr ? 'الأساسي' : 'Base'}{' '}
                  <span dir="ltr" className="inline-block font-mono-tabular font-bold">
                    {evaluation.baseComplianceScore}%
                  </span>
                </span>
                <span aria-hidden="true">•</span>
                <span className="whitespace-nowrap">
                  {isAr ? 'الخصم' : 'Deduction'}{' '}
                  <span dir="ltr" className="inline-block font-mono-tabular font-bold">
                    {evaluation.alertPenaltyPoints}%
                  </span>
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Role-Appropriate Automated KPI Metrics Table */}
      <div className="print-avoid-break space-y-2">
        <h2 className="text-xs font-black text-[#3B443B] border-b border-[#D8DFD8] pb-1">
          {isSupervisor
            ? isAr
              ? 'مؤشرات الأداء الإشرافي للوردية | Supervisory Oversight Metrics'
              : 'Supervisory Oversight Metrics'
            : isAr
              ? 'مؤشرات التنفيذ الميداني والانضباط | Field Execution Metrics'
              : 'Field Execution Metrics'}
        </h2>

        {isSupervisor ? (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#3B443B] text-white">
                <th className="p-2 border border-[#D8DFD8] text-start">
                  {isAr ? 'المؤشر الإشرافي' : 'Supervisory Metric'}
                </th>
                <th className="p-2 border border-[#D8DFD8] text-end">
                  {isAr ? 'القيمة المحققة' : 'Achieved'}
                </th>
                <th className="p-2 border border-[#D8DFD8] text-start">
                  {isAr ? 'المعيار المعتمد' : 'Benchmark'}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="p-2 border border-[#D8DFD8] font-bold">
                  {isAr
                    ? 'نسبة الامتثال الإشرافي العام'
                    : 'Supervisory Compliance Rate'}
                </td>
                <td className="p-2 border border-[#D8DFD8] text-end font-mono-tabular font-extrabold">
                  <span dir="ltr" className="inline-block">
                    {evaluation.supervisoryComplianceRate}%
                  </span>
                </td>
                <td className="p-2 border border-[#D8DFD8]">
                  {isAr ? (
                    <>
                      الحد الأدنى المعتمد{' '}
                      <span dir="ltr" className="inline-block font-mono-tabular font-bold">
                        ≥ 85%
                      </span>
                    </>
                  ) : (
                    <>
                      Minimum Target{' '}
                      <span dir="ltr" className="inline-block font-mono-tabular font-bold">
                        ≥ 85%
                      </span>
                    </>
                  )}
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-[#D8DFD8] font-bold">
                  {isAr
                    ? 'تقارير المشرف اليومية المرفوعة'
                    : 'Supervisor Daily Reports'}
                </td>
                <td className="p-2 border border-[#D8DFD8] text-end font-mono-tabular font-bold">
                  {evaluation.dailyReportsSubmitted}
                </td>
                <td className="p-2 border border-[#D8DFD8]">
                  {isAr ? 'الالتزام بالرفع في وقت الوردية' : 'Timely shift submission'}
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-[#D8DFD8] font-bold">
                  {isAr
                    ? 'مراجعة واعتماد الجولات والبلاغات الميدانية'
                    : 'Reviewed Field Inspections & Reports'}
                </td>
                <td className="p-2 border border-[#D8DFD8] text-end font-mono-tabular font-bold">
                  {evaluation.reviewedReportsCount}
                </td>
                <td className="p-2 border border-[#D8DFD8]">
                  {isAr
                    ? 'تدقيق واعتماد جولات وبلاغات السلامة'
                    : 'Inspection & incident verification'}
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-[#D8DFD8] font-bold">
                  {isAr
                    ? 'مراجعة واعتماد المهام الميدانية'
                    : 'Reviewed & Approved Field Tasks'}
                </td>
                <td className="p-2 border border-[#D8DFD8] text-end font-mono-tabular font-bold">
                  {evaluation.reviewedTasksCount}
                </td>
                <td className="p-2 border border-[#D8DFD8]">
                  {isAr
                    ? 'متابعة وإغلاق مهام فريق السلامة'
                    : 'Field task follow-up & closure'}
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-[#D8DFD8] font-bold">
                  {isAr ? (
                    <>
                      بلاغات الوردية المتأخرة (أكثر من{' '}
                      <span dir="ltr" className="inline-block font-mono-tabular">
                        48
                      </span>{' '}
                      ساعة)
                    </>
                  ) : (
                    <>
                      Overdue Unresolved Reports (
                      <span dir="ltr" className="inline-block font-mono-tabular">
                        &gt;48h
                      </span>
                      )
                    </>
                  )}
                </td>
                <td
                  className={`p-2 border border-[#D8DFD8] text-end font-mono-tabular font-extrabold ${
                    evaluation.overdueShiftReportsCount > 0
                      ? 'text-[#991B1B] bg-[#FEE2E2]'
                      : 'text-[#166534]'
                  }`}
                >
                  {evaluation.overdueShiftReportsCount}
                </td>
                <td className="p-2 border border-[#D8DFD8]">
                  {isAr ? 'المعيار: صفر بلاغات متأخرة' : 'Target: 0 overdue reports'}
                </td>
              </tr>
            </tbody>
          </table>
        ) : (
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#3B443B] text-white">
                <th className="p-2 border border-[#D8DFD8] text-start">
                  {isAr ? 'المؤشر الميداني' : 'Field Execution Metric'}
                </th>
                <th className="p-2 border border-[#D8DFD8] text-end">
                  {isAr ? 'القيمة المحققة' : 'Achieved'}
                </th>
                <th className="p-2 border border-[#D8DFD8] text-start">
                  {isAr ? 'المعيار المعتمد' : 'Benchmark'}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="p-2 border border-[#D8DFD8] font-bold">
                  {isAr
                    ? 'نسبة إنجاز المهام المكلف بها'
                    : 'Assigned Tasks Completion Rate'}
                </td>
                <td className="p-2 border border-[#D8DFD8] text-end font-mono-tabular font-extrabold">
                  <span dir="ltr" className="inline-block">
                    {evaluation.taskCompletionRate}% ({evaluation.tasksCompleted}/
                    {evaluation.tasksAssigned})
                  </span>
                </td>
                <td className="p-2 border border-[#D8DFD8]">
                  {isAr ? (
                    <>
                      الحد الأدنى المعتمد{' '}
                      <span dir="ltr" className="inline-block font-mono-tabular font-bold">
                        ≥ 80%
                      </span>
                    </>
                  ) : (
                    <>
                      Minimum Target{' '}
                      <span dir="ltr" className="inline-block font-mono-tabular font-bold">
                        ≥ 80%
                      </span>
                    </>
                  )}
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-[#D8DFD8] font-bold">
                  {isAr
                    ? 'الجولات التفتيشية الميدانية المنجزة'
                    : 'Field Inspections Conducted'}
                </td>
                <td className="p-2 border border-[#D8DFD8] text-end font-mono-tabular font-bold">
                  {evaluation.inspectionsConducted}
                </td>
                <td className="p-2 border border-[#D8DFD8]">
                  {isAr ? 'تغطية الطوابق ومناطق الفندق' : 'Hotel floor & zone rounds'}
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-[#D8DFD8] font-bold">
                  {isAr
                    ? 'بلاغات وتقارير الحوادث المرفوعة'
                    : 'Incident & Safety Reports'}
                </td>
                <td className="p-2 border border-[#D8DFD8] text-end font-mono-tabular font-bold">
                  {evaluation.incidentReportsSubmitted}
                </td>
                <td className="p-2 border border-[#D8DFD8]">
                  {isAr
                    ? 'التوثيق الفوري للملاحظات والمخاطر'
                    : 'Timely hazard documentation'}
                </td>
              </tr>
              <tr>
                <td className="p-2 border border-[#D8DFD8] font-bold">
                  {isAr
                    ? 'إجمالي الأنشطة الميدانية المنجزة'
                    : 'Total Completed Field Activities'}
                </td>
                <td className="p-2 border border-[#D8DFD8] text-end font-mono-tabular font-extrabold text-[#166534]">
                  {evaluation.tasksCompleted +
                    evaluation.inspectionsConducted +
                    evaluation.incidentReportsSubmitted}
                </td>
                <td className="p-2 border border-[#D8DFD8]">
                  {isAr
                    ? 'المهام المنجزة + الجولات + البلاغات'
                    : 'Completed tasks + inspections + reports'}
                </td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      {/* Competency Ratings Table */}
      <div className="print-avoid-break space-y-2">
        <h2 className="text-xs font-black text-[#3B443B] border-b border-[#D8DFD8] pb-1">
          {isAr
            ? 'تقييم الكفاءات المهنية | Professional Competency Ratings'
            : 'Professional Competency Ratings'}
        </h2>
        <div
          className={`grid ${
            printMode ? 'grid-cols-2 gap-2' : 'grid-cols-1 sm:grid-cols-2 gap-2.5'
          }`}
        >
          {competencies.map((comp) => (
            <div
              key={comp.en}
              className={`${
                printMode ? 'p-2.5' : 'p-3'
              } rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] flex items-center justify-between gap-2 text-[11px]`}
            >
              <div className="font-bold text-[#3B443B]">
                {isAr ? comp.ar : comp.en}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {evaluation.hasAttendanceData && (
                  <span
                    dir="ltr"
                    className="inline-block font-mono-tabular font-black text-[#3B443B]"
                  >
                    {comp.score}%
                  </span>
                )}
                <span
                  className={`px-2 py-0.5 rounded font-extrabold text-[10px] ${
                    !evaluation.hasAttendanceData
                      ? 'bg-slate-100 text-slate-600'
                      : comp.score >= 80
                        ? 'bg-[#DCFCE7] text-[#166534]'
                        : comp.score >= 70
                          ? 'bg-[#EEF2EE] text-[#3B443B]'
                          : 'bg-[#FEE2E2] text-[#991B1B]'
                  }`}
                >
                  {isAr ? comp.ratingAr : comp.ratingEn}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Performance & Compliance Alerts Log */}
      <div className="print-avoid-break space-y-2">
        <h2 className="text-xs font-black text-[#3B443B] border-b border-[#D8DFD8] pb-1">
          {isAr
            ? 'سجل التنبيهات ومخالفات الامتثال | Performance & Compliance Alerts Log'
            : 'Performance & Compliance Alerts Log'}
        </h2>
        {evaluation.alertsInMonth.length === 0 ? (
          <div className="p-3 rounded-lg bg-[#DCFCE7] border border-[#86EFAC] text-[#166534] text-xs font-bold">
            {isAr
              ? 'سجل نظيف — لا توجد تنبيهات أو مخالفات امتثال مسجلة خلال فترة التقييم.'
              : 'Clean Record — No performance notices or compliance violations recorded in this period.'}
          </div>
        ) : (
          <table className="w-full border-collapse text-[10.5px]">
            <thead>
              <tr className="bg-[#3B443B] text-white">
                <th className="p-2 border border-[#D8DFD8] text-start">
                  {isAr ? 'التاريخ' : 'Date'}
                </th>
                <th className="p-2 border border-[#D8DFD8] text-start">
                  {isAr ? 'التصنيف والتفاصيل' : 'Category & Details'}
                </th>
                <th className="p-2 border border-[#D8DFD8] text-start">
                  {isAr ? 'المصدر' : 'Source'}
                </th>
                <th className="p-2 border border-[#D8DFD8] text-start">
                  {isAr ? 'المستوى' : 'Severity'}
                </th>
                <th className="p-2 border border-[#D8DFD8] text-start">
                  {isAr ? 'حالة الاطلاع' : 'Acknowledgement'}
                </th>
              </tr>
            </thead>
            <tbody>
              {evaluation.alertsInMonth.map((al) => (
                <tr key={al.id}>
                  <td className="p-2 border border-[#D8DFD8] font-mono-tabular whitespace-nowrap">
                    <span dir="ltr" className="inline-block">
                      {al.incidentDate}
                    </span>
                  </td>
                  <td className="p-2 border border-[#D8DFD8]">
                    <div className="font-extrabold text-[#3B443B]">
                      {getPerformanceAlertCategoryLabel(
                        al.category,
                        lang,
                        al.customCategoryLabel
                      )}
                    </div>
                    <div className="text-[10px] text-[#4B5563] mt-0.5 whitespace-pre-line">
                      {al.description}
                    </div>
                  </td>
                  <td className="p-2 border border-[#D8DFD8] whitespace-nowrap font-bold">
                    {getPerformanceAlertSourceLabel(al.source, lang)}
                  </td>
                  <td className="p-2 border border-[#D8DFD8] whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded font-extrabold ${
                        al.severity === 'formal_warning'
                          ? 'bg-[#FEE2E2] text-[#991B1B]'
                          : 'bg-[#EEF2EE] text-[#3B443B]'
                      }`}
                    >
                      {getPerformanceAlertSeverityLabel(al.severity, lang)}
                    </span>
                  </td>
                  <td className="p-2 border border-[#D8DFD8] whitespace-nowrap">
                    {al.acknowledgedAt ? (
                      <span className="text-[#166534] font-bold font-mono-tabular">
                        {isAr ? 'تم الاطلاع' : 'Acknowledged'}{' '}
                        <span dir="ltr" className="inline-block">
                          {formatMakkahTimestamp(al.acknowledgedAt)}
                        </span>
                      </span>
                    ) : (
                      <span className="text-[#991B1B] font-bold">
                        {isAr ? 'بانتظار الاطلاع' : 'Pending'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Official Digital Stamp & HR Signatures */}
      <div
        className={`print-avoid-break grid ${
          printMode
            ? 'grid-cols-2 gap-3 pt-2.5'
            : 'grid-cols-1 sm:grid-cols-2 gap-4 pt-4'
        } border-t border-dashed border-[#C6D2C6] text-xs items-start`}
      >
        <div>
          {managerStamp && (
            <OfficialDigitalStampCard
              stamp={managerStamp}
              lang={lang}
              compact
              printMode={printMode}
            />
          )}
        </div>
        <div
          className={`${
            printMode ? 'p-3 space-y-2' : 'p-3.5 space-y-3'
          } rounded-xl border border-[#D8DFD8] bg-[#F8FAF8]`}
        >
          <div className="font-extrabold text-[#3B443B]">
            {isAr
              ? 'توقيع الموظف بالاطلاع | Employee Signature'
              : 'Employee Acknowledgement Signature'}
          </div>
          <div className="text-[11px] text-[#4B5563]">
            {isAr ? 'الاسم:' : 'Name:'}{' '}
            <strong className="text-[#3B443B]">
              {evaluation.localizedName}
            </strong>{' '}
            <span dir="ltr" className="inline-block font-mono-tabular">
              (#{evaluation.user.loginId})
            </span>
          </div>
          <div
            className={`border-b border-[#3B443B]/40 ${
              printMode ? 'pt-5' : 'pt-8'
            }`}
          />
          <div className="text-[10px] text-[#4B5563]">
            {isAr ? 'التاريخ والتوقيع:' : 'Date & Signature:'}
          </div>
        </div>
      </div>

      <div className="flex justify-between items-center pt-1.5 text-[10px] text-[#525E54]">
        <span>Pullman Zamzam Makkah — Safety Department | إدارة السلامة</span>
        <span dir="ltr" className="inline-block font-mono-tabular">
          {formatMakkahTimestamp(generatedTimestamp)}
        </span>
      </div>
      </div>

      {/* Official Pullman Footer Bar (#3B443B + #4ADE80) */}
      <div className="bg-[#3B443B] text-white border-t-[3px] border-[#4ADE80] px-5 py-2.5 text-center text-xs font-extrabold">
        فندق بولمان زمزم مكة | إدارة السلامة والصحة المهنية (HSE)
      </div>
    </div>
  );
}

export function PrintEmployeePerformanceSheet({
  evaluation,
  lang,
  preparedByName,
  onClose,
  onSendToHrEmail,
}: PrintEmployeePerformanceSheetProps) {
  const [shareCardOpen, setShareCardOpen] = useState(false);
  if (!evaluation) return null;
  const isAr = lang === 'ar';

  const handlePrintClick = () => {
    window.print();
  };

  return (
    <>
      {/* Dedicated Clean On-Screen Preview Modal (Hidden when printing) */}
      <div
        className="no-print fixed inset-0 z-[95] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
        role="dialog"
        aria-modal="true"
      >
        <div className="w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl flex flex-col overflow-hidden">
          {/* Modal Executive Header */}
          <div className="bg-[#3B443B] text-white px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#4ADE80]/20 text-[#4ADE80] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-black text-white truncate">
                  {isAr
                    ? `كشف تقييم الموارد البشرية (HR) — ${evaluation.localizedName}`
                    : `HR Evaluation Sheet — ${evaluation.localizedName}`}
                </h2>
                <p className="text-[11px] text-[#C8D3C9] font-mono-tabular flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mt-0.5">
                  <span dir="ltr" className="inline-block">
                    {evaluation.evaluationMonth}
                  </span>
                  <span aria-hidden="true">•</span>
                  <span dir="ltr" className="inline-block">
                    #{evaluation.user.loginId}
                  </span>
                  <span aria-hidden="true">•</span>
                  <span>
                    {isAr ? 'الامتثال النهائي:' : 'Final Score:'}{' '}
                    {evaluation.hasAttendanceData ? (
                      <span dir="ltr" className="inline-block font-extrabold">
                        {evaluation.finalComplianceScore}%
                      </span>
                    ) : (
                      'لا يوجد دوام مسجل'
                    )}
                  </span>
                </p>
              </div>
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label={isAr ? 'إغلاق المعاينة' : 'Close Preview'}
                className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Scrollable Official Sheet Preview */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-5 bg-[#F4F6F4]">
            <EmployeePerformanceDocument
              evaluation={evaluation}
              lang={lang}
              preparedByName={preparedByName}
            />
          </div>

          {/* Action Footer: Print / Save PDF + Send to HR Email + Close on one clean row */}
          <div className="px-4 sm:px-6 py-3 bg-white border-t border-[#D8DFD8] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrintClick}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs sm:text-sm font-black shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>{isAr ? 'طباعة / حفظ PDF' : 'Print / Save PDF'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareCardOpen(true)}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-extrabold transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>{isAr ? 'بطاقة PNG / واتساب' : 'PNG Card / WhatsApp'}</span>
              </button>

              {onSendToHrEmail && (
                <button
                  type="button"
                  onClick={() => onSendToHrEmail(evaluation)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs sm:text-sm font-extrabold transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Mail className="w-4 h-4 text-[#4ADE80] shrink-0" />
                  <span>{isAr ? 'إرسال للموارد البشرية' : 'Send to HR'}</span>
                </button>
              )}
            </div>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] hover:bg-[#E7ECE7] text-[#3B443B] text-xs sm:text-sm font-extrabold transition cursor-pointer whitespace-nowrap shrink-0"
              >
                {isAr ? 'إغلاق' : 'Close'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Dedicated Print-Only A4 Document (Visible ONLY during window.print()) */}
      <div className="hidden print-only-sheet bg-white max-w-4xl mx-auto">
        <EmployeePerformanceDocument
          evaluation={evaluation}
          lang={lang}
          preparedByName={preparedByName}
          printMode
        />
      </div>

      {shareCardOpen && (
        <UnifiedPngShareModal
          open={shareCardOpen}
          lang={lang}
          refId={`HR-${evaluation.evaluationMonth}-${evaluation.user.loginId}`}
          titleAr="مشاركة بطاقة تقييم الأداء الشهري (HR)"
          titleEn="Share HR Monthly Performance Card"
          filenamePrefix="pullman-hse-hr-eval"
          initialText={buildEmployeeEvaluationWhatsAppText(
            evaluation,
            preparedByName
          )}
          generateCardBlob={() =>
            generateEmployeeEvaluationCardBlob(evaluation, preparedByName)
          }
          onClose={() => setShareCardOpen(false)}
        />
      )}
    </>
  );
}
