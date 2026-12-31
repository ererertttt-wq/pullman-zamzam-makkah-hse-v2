import { Calendar, Check, Clock, Printer, RotateCcw, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import {
  buildOfficialStamp,
  OfficialApprovalStampsRow,
  OfficialDigitalStampControl,
  synthesizeLegacyStamp,
} from '../components/OfficialDigitalStamp';
import { DailyOperationalDigestCards } from '../components/DailyOperationalDigestCards';
import { SeverityIndicator, StatusIndicator } from '../components/StatusIndicator';
import { SuperAdminRecordActions } from '../components/SuperAdminRecordActions';
import { TaskAssigneeConfirmationsPanel } from '../components/TaskAssigneeConfirmationsPanel';
import { DEFAULT_DAILY_INSPECTION_AXES } from '../constants';
import { getShiftLabel, localizeAreaLabel, localizeZoneLabel } from '../i18n';
import type {
  DailyInspectionAxis,
  HseReport,
  HseTask,
  Language,
  OfficialApprovalStamp,
  SupervisorDailyReport,
  UserAccount,
} from '../types';
import {
  getSupervisorPendingReviewSummary,
  requiresManagerFinalSeal,
} from '../utils/supervisorReview';

interface SupervisorReviewViewProps {
  lang: Language;
  currentUser?: UserAccount;
  users?: UserAccount[];
  reports: HseReport[];
  tasks: HseTask[];
  dailyReports?: SupervisorDailyReport[];
  inspectionAxes?: DailyInspectionAxis[];
  onConfirmReport: (
    reportId: string,
    supervisorNote: string,
    supervisorSignature?: string,
    supervisorStamp?: OfficialApprovalStamp
  ) => void;
  onReturnReport: (reportId: string, supervisorNote: string) => void;
  onConfirmTask: (taskId: string, supervisorNote: string) => void;
  onReturnTask: (taskId: string, supervisorNote: string) => void;
  onConfirmDailyReport?: (
    reportId: string,
    supervisorNote: string,
    supervisorSignature?: string,
    supervisorStamp?: OfficialApprovalStamp
  ) => void;
  onReturnDailyReport?: (reportId: string, returnNote: string) => void;
  onPrintDailyReport?: (rep: SupervisorDailyReport) => void;
  onPreviewPhoto: (src: string) => void;
  canManageRecords?: boolean;
  onAdminEditReport?: (report: HseReport) => void;
  onAdminDeleteReport?: (report: HseReport) => void;
  onAdminEditTask?: (task: HseTask) => void;
  onAdminDeleteTask?: (task: HseTask) => void;
  onAdminEditDailyReport?: (rep: SupervisorDailyReport) => void;
  onAdminDeleteDailyReport?: (rep: SupervisorDailyReport) => void;
}

export function SupervisorReviewView({
  lang,
  currentUser,
  users = [],
  reports,
  tasks,
  dailyReports = [],
  inspectionAxes = DEFAULT_DAILY_INSPECTION_AXES,
  onConfirmReport,
  onReturnReport,
  onConfirmTask,
  onReturnTask,
  onConfirmDailyReport,
  onReturnDailyReport,
  onPrintDailyReport,
  onPreviewPhoto,
  canManageRecords,
  onAdminEditReport,
  onAdminDeleteReport,
  onAdminEditTask,
  onAdminDeleteTask,
  onAdminEditDailyReport,
  onAdminDeleteDailyReport,
}: SupervisorReviewViewProps) {
  const [reportNotesMap, setReportNotesMap] = useState<Record<string, string>>(
    {}
  );
  const [reportStampMap, setReportStampMap] = useState<
    Record<string, OfficialApprovalStamp | null>
  >({});
  const [taskNotesMap, setTaskNotesMap] = useState<Record<string, string>>({});
  const [dailyNotesMap, setDailyNotesMap] = useState<Record<string, string>>({});
  const [dailyStampMap, setDailyStampMap] = useState<
    Record<string, OfficialApprovalStamp | null>
  >({});

  const {
    pendingReports,
    pendingTasks,
    pendingDailyReports,
    totalPendingCount,
  } = getSupervisorPendingReviewSummary({
    reports,
    tasks,
    dailyReports,
    users,
  });

  return (
    <div className="space-y-6">
      <section className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E]">
        <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
          {lang === 'ar'
            ? 'الاعتماد الميداني والختم الإلكتروني · مشرف السلامة'
            : 'Field Verification & Official Digital Stamp · Safety Supervisor'}
        </p>
        <h2 className="text-xl sm:text-2xl font-extrabold text-white mt-1 flex flex-wrap items-center gap-2">
          <span>
            {lang === 'ar'
              ? 'مراجعة وتأكيد المشرف'
              : 'Supervisor Review & Confirmation'}
          </span>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#4ADE80]/20 text-[#4ADE80] text-sm font-mono-tabular">
            {totalPendingCount}
          </span>
        </h2>
        <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed mt-1 max-w-2xl">
          {lang === 'ar'
            ? 'البلاغات الروتينية تُعتمد مباشرة بتدوين اسم ورقم الموظف والمشرف دون تصعيد، أما بلاغات الطوارئ والاحتجاز فتُختم من المشرف وتُرفع للختم النهائي لمدير السلامة.'
            : 'Routine reports are approved directly with Officer & Supervisor name/ID without escalation, while emergency & entrapment reports escalate for the Safety Manager final seal.'}
        </p>
      </section>

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-[#1E251E] flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#3B443B]" />
          <span>
            {lang === 'ar'
              ? `التقارير اليومية للسلامة بانتظار تأكيد المشرف (${pendingDailyReports.length})`
              : `Daily HSE Reports Awaiting Supervisor Confirmation (${pendingDailyReports.length})`}
          </span>
        </h3>

        {pendingDailyReports.length === 0 ? (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
            {lang === 'ar'
              ? 'لا توجد تقارير يومية للسلامة بانتظار مراجعة المشرف حالياً.'
              : 'No Daily HSE Reports awaiting supervisor confirmation.'}
          </div>
        ) : (
          <div className="space-y-4">
            {pendingDailyReports.map((dr) => {
              const noteValue = dailyNotesMap[dr.id] || '';
              const stampValue = dailyStampMap[dr.id] || null;
              const preparerStamp =
                dr.preparerStamp ||
                synthesizeLegacyStamp({
                  variant: 'preparer',
                  name: dr.signature || dr.supervisorName,
                  timestamp: dr.submittedAt,
                });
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

              return (
                <article
                  key={dr.id}
                  className="bg-white rounded-2xl p-5 border border-[#D8DFD8] space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-extrabold text-slate-900">
                        {dr.reportNumber || dr.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-bold text-[#3B443B]">
                        <Calendar className="w-3.5 h-3.5 text-[#3B443B]" />
                        {dr.date}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2EE] text-[#3B443B] font-bold">
                        <Clock className="w-3 h-3 text-[#3B443B]" />
                        {dr.isConsolidatedFullDay
                          ? lang === 'ar'
                            ? `تقرير يومي موحد (${dr.completedShifts?.length || 1}/3 ورديات)`
                            : `Consolidated Full Day (${dr.completedShifts?.length || 1}/3)`
                          : getShiftLabel(lang, dr.shift)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <StatusIndicator status="pending_supervisor" lang={lang} />
                    </div>
                    <span>
                      {lang === 'ar' ? 'مُعد التقرير: ' : 'Prepared By: '}
                      <strong className="text-slate-900">{dr.supervisorName}</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 font-bold text-emerald-900">
                      {lang === 'ar'
                        ? `محاور مطابقة: ${compCount}`
                        : `Compliant: ${compCount}`}
                    </div>
                    <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 font-bold text-rose-900">
                      {lang === 'ar'
                        ? `ملاحظات مرصودة: ${obsCount}`
                        : `Observations: ${obsCount}`}
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 font-bold text-slate-800">
                      {lang === 'ar'
                        ? `إجمالي المحاور: ${axesForReport.length}`
                        : `Total Axes: ${axesForReport.length}`}
                    </div>
                    <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 font-bold text-slate-800">
                      {lang === 'ar'
                        ? `الصور المرفقة: ${(dr.photos || []).length}`
                        : `Photos: ${(dr.photos || []).length}`}
                    </div>
                  </div>

                  {dr.generalNotes && (
                    <DailyOperationalDigestCards
                      generalNotes={dr.generalNotes}
                    />
                  )}

                  {dr.photos && dr.photos.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {dr.photos.slice(0, 6).map((src, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onPreviewPhoto(src)}
                          className="w-16 h-16 rounded-xl overflow-hidden border border-[#D8DFD8] hover:ring-2 hover:ring-[#4ADE80] cursor-pointer"
                        >
                          <img
                            src={src}
                            alt={`Daily ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        {lang === 'ar'
                          ? 'ملاحظة وتوجيه مشرف السلامة (أو سبب الإعادة):'
                          : 'Supervisor Confirmation Note (or Return Reason):'}
                      </label>
                      <input
                        type="text"
                        value={noteValue}
                        onChange={(e) =>
                          setDailyNotesMap((prev) => ({
                            ...prev,
                            [dr.id]: e.target.value,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                        placeholder={
                          lang === 'ar'
                            ? 'اكتب ملاحظة التأكيد قبل الرفع لمدير السلامة، أو ملاحظة التعديل المطلوب...'
                            : 'Enter confirmation note before escalating to Safety Manager, or edit feedback...'
                        }
                      />
                    </div>

                    {preparerStamp && (
                      <OfficialApprovalStampsRow
                        preparerStamp={preparerStamp}
                        lang={lang}
                        compact
                      />
                    )}

                    <OfficialDigitalStampControl
                      user={currentUser}
                      variant="supervisor"
                      value={stampValue}
                      onChange={(st) =>
                        setDailyStampMap((prev) => ({
                          ...prev,
                          [dr.id]: st,
                        }))
                      }
                      lang={lang}
                    />

                    <div className="flex flex-wrap justify-end gap-2">
                      {onPrintDailyReport && (
                        <button
                          type="button"
                          onClick={() => onPrintDailyReport(dr)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-[#3B443B] font-bold text-xs cursor-pointer"
                        >
                          <Printer className="w-4 h-4 text-[#3B443B]" />
                          <span>{lang === 'ar' ? 'معاينة وطباعة' : 'Print / PDF'}</span>
                        </button>
                      )}

                      {onReturnDailyReport && (
                        <button
                          type="button"
                          onClick={() => {
                            onReturnDailyReport(dr.id, noteValue);
                            setDailyNotesMap((prev) => ({ ...prev, [dr.id]: '' }));
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#EEF2EE] hover:bg-[#E2EAE3] text-[#3B443B] font-bold text-xs sm:text-sm cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>
                            {lang === 'ar'
                              ? 'إعادة للتعديل'
                              : 'Return for Edits'}
                          </span>
                        </button>
                      )}

                      {onConfirmDailyReport && (
                        <button
                          type="button"
                          onClick={() => {
                            const finalStamp =
                              stampValue ||
                              (currentUser
                                ? buildOfficialStamp(currentUser, 'supervisor')
                                : undefined);
                            onConfirmDailyReport(
                              dr.id,
                              noteValue,
                              undefined,
                              finalStamp
                            );
                            setDailyNotesMap((prev) => ({ ...prev, [dr.id]: '' }));
                            setDailyStampMap((prev) => ({ ...prev, [dr.id]: null }));
                          }}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white font-extrabold text-xs sm:text-sm shadow-xs cursor-pointer"
                        >
                          <Check className="w-4 h-4 text-[#4ADE80]" />
                          <span>
                            {lang === 'ar'
                              ? 'تأكيد وختم ورفع لمدير السلامة'
                              : 'Stamp, Confirm & Escalate'}
                          </span>
                        </button>
                      )}

                      <SuperAdminRecordActions
                        canManage={canManageRecords}
                        lang={lang}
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
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-slate-900">
          {lang === 'ar'
            ? `التقارير والبلاغات بانتظار التأكيد (${pendingReports.length})`
            : `Pending Reports (${pendingReports.length})`}
        </h3>

        {pendingReports.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
            {lang === 'ar'
              ? 'لا توجد تقارير بانتظار التأكيد حالياً.'
              : 'No pending reports awaiting confirmation.'}
          </div>
        ) : (
          <div className="space-y-4">
            {pendingReports.map((r) => {
              const noteValue = reportNotesMap[r.id] || '';
              const stampValue = reportStampMap[r.id] || null;
              const isEmergencyTrack = requiresManagerFinalSeal(r);
              const employeeAccount = users.find((u) => u.id === r.createdById);
              const employeeBadgeId =
                r.createdByLoginId || employeeAccount?.loginId || r.createdById;
              const supervisorBadgeId = currentUser?.loginId || currentUser?.id || '';
              const preparerStamp =
                r.preparerStamp ||
                synthesizeLegacyStamp({
                  variant: 'preparer',
                  name: r.createdByName,
                  timestamp: r.createdAt,
                });
              return (
                <article
                  key={r.id}
                  className="bg-white rounded-2xl p-5 border border-[#D8DFD8] space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-extrabold text-slate-900">
                        {r.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] font-extrabold ${
                          isEmergencyTrack
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        {isEmergencyTrack
                          ? lang === 'ar'
                            ? 'مسار طوارئ / احتجاز · يُرفع لختم مدير السلامة'
                            : 'Emergency / Entrapment · Escalates to Manager Seal'
                          : lang === 'ar'
                            ? 'بلاغ روتيني · اعتماد مباشر دون تصعيد'
                            : 'Routine · Direct Supervisor Approval'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-bold text-slate-800">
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
                      <StatusIndicator status={r.status} lang={lang} />
                      {r.actionStatus === 'resolved' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEFBF2] text-[#166534] border border-[#BBF7D0] text-[11px] font-extrabold">
                            <Check className="w-3 h-3 shrink-0" />
                            <span>
                              {lang === 'ar'
                                ? 'تم الإصلاح ميدانياً'
                                : 'Resolved in Field'}
                            </span>
                          </span>
                        </>
                      )}
                    </div>
                    <span>
                      {lang === 'ar' ? 'الموظف: ' : 'Officer: '}
                      <strong className="text-slate-900">{r.createdByName}</strong>
                      {employeeBadgeId && (
                        <span className="font-mono-tabular text-[11px] font-bold text-[#3B443B] ms-1">
                          (#{employeeBadgeId})
                        </span>
                      )}
                    </span>
                  </div>

                  <div>
                    <h4 className="font-extrabold text-slate-900 text-base">
                      {r.title}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {localizeAreaLabel(lang, r.area)}
                    </p>
                  </div>

                  <p className="text-sm text-slate-700 bg-slate-50 p-3.5 rounded-xl border border-slate-100 whitespace-pre-line">
                    {r.notes}
                  </p>

                  {!isEmergencyTrack && (
                    <div className="rounded-xl bg-[#F4F8F5] border border-[#CBE2D1] px-3.5 py-2.5 text-xs text-[#1F4D2F] flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold">
                        {lang === 'ar'
                          ? 'اعتماد روتيني مباشر (بدون تصعيد لمدير السلامة): سيتم تدوين بيانات الموظف والمشرف رسمياً'
                          : 'Direct Routine Approval (No Escalation): Officer & Supervisor details will be recorded'}
                      </span>
                      <span className="font-mono-tabular font-bold text-[11px]">
                        {lang === 'ar'
                          ? `الموظف: ${r.createdByName} (#${employeeBadgeId}) · المشرف: ${currentUser?.name || 'المشرف'} (#${supervisorBadgeId})`
                          : `Officer: ${r.createdByName} (#${employeeBadgeId}) · Supervisor: ${currentUser?.name || 'Supervisor'} (#${supervisorBadgeId})`}
                      </span>
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        {lang === 'ar'
                          ? isEmergencyTrack
                            ? 'ملاحظة وتأكيد المشرف قبل الرفع لمدير السلامة:'
                            : 'ملاحظة المشرف للاعتماد المباشر (اختياري):'
                          : isEmergencyTrack
                            ? 'Supervisor Confirmation Note (before escalating to Manager):'
                            : 'Supervisor Direct Approval Note (optional):'}
                      </label>
                      <input
                        type="text"
                        value={noteValue}
                        onChange={(e) =>
                          setReportNotesMap((prev) => ({
                            ...prev,
                            [r.id]: e.target.value,
                          }))
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                        placeholder={
                          lang === 'ar'
                            ? isEmergencyTrack
                              ? 'اكتب ملاحظة التأكيد قبل الرفع لختم مدير السلامة...'
                              : 'اكتب ملاحظة الاعتماد المباشر للبلاغ الروتيني (اختياري)...'
                            : isEmergencyTrack
                              ? 'Enter confirmation note before escalating to Safety Manager...'
                              : 'Enter direct approval note for routine report (optional)...'
                        }
                      />
                    </div>

                    {preparerStamp && (
                      <OfficialApprovalStampsRow
                        preparerStamp={preparerStamp}
                        lang={lang}
                        compact
                      />
                    )}

                    {isEmergencyTrack && (
                      <OfficialDigitalStampControl
                        user={currentUser}
                        variant="supervisor"
                        value={stampValue}
                        onChange={(st) =>
                          setReportStampMap((prev) => ({
                            ...prev,
                            [r.id]: st,
                          }))
                        }
                        lang={lang}
                      />
                    )}

                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => onReturnReport(r.id, noteValue)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#EEF2EE] hover:bg-[#E2EAE3] text-[#3B443B] font-bold text-xs sm:text-sm cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>
                          {lang === 'ar' ? 'إعادة للملاحظة' : 'Return with Notes'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const finalStamp =
                            stampValue ||
                            (currentUser
                              ? buildOfficialStamp(currentUser, 'supervisor')
                              : undefined);
                          onConfirmReport(
                            r.id,
                            noteValue,
                            undefined,
                            finalStamp
                          );
                          setReportStampMap((prev) => ({ ...prev, [r.id]: null }));
                        }}
                        className={`inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-white font-extrabold text-xs sm:text-sm shadow-xs cursor-pointer ${
                          isEmergencyTrack
                            ? 'bg-[#3B443B] hover:bg-[#2E362E]'
                            : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        <Check className="w-4 h-4" />
                        <span>
                          {isEmergencyTrack
                            ? lang === 'ar'
                              ? 'تأكيد وختم ورفع لختم مدير السلامة'
                              : 'Stamp & Escalate to Manager Seal'
                            : lang === 'ar'
                              ? 'اعتماد مباشر (تدوين اسم ورقم الموظف والمشرف)'
                              : 'Direct Approve (Record Officer & Supervisor ID)'}
                        </span>
                      </button>

                      <SuperAdminRecordActions
                        canManage={canManageRecords}
                        lang={lang}
                        onEdit={
                          onAdminEditReport
                            ? () => onAdminEditReport(r)
                            : undefined
                        }
                        onDelete={
                          onAdminDeleteReport
                            ? () => onAdminDeleteReport(r)
                            : undefined
                        }
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-base font-extrabold text-slate-900">
          {lang === 'ar'
            ? `المهام بانتظار التأكيد (${pendingTasks.length})`
            : `Pending Tasks (${pendingTasks.length})`}
        </h3>

        {pendingTasks.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
            {lang === 'ar'
              ? 'لا توجد مهام بانتظار التأكيد.'
              : 'No pending tasks awaiting confirmation.'}
          </div>
        ) : (
          <div className="space-y-3">
            {pendingTasks.map((tk) => {
              const taskNote = taskNotesMap[tk.id] || '';
              return (
                <article
                  key={tk.id}
                  className="bg-white rounded-2xl p-5 border border-[#D8DFD8] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-extrabold text-slate-900">
                        {tk.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-bold text-slate-800">
                        {lang === 'ar' ? `الطابق ${tk.floor}` : `Floor ${tk.floor}`}
                      </span>
                      {tk.locationZone && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-[#3B443B]">
                            {localizeZoneLabel(lang, tk.locationZone)}
                          </span>
                        </>
                      )}
                      {tk.area && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{localizeAreaLabel(lang, tk.area)}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2EE] text-[#3B443B] font-bold">
                        <Clock className="w-3 h-3 text-[#3B443B]" />
                        <span>{getShiftLabel(lang, tk.shift)}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <StatusIndicator
                        status={tk.status}
                        lang={lang}
                        isSupervisorDirect={
                          tk.status === 'approved' && !tk.managerApprovedAt
                        }
                      />
                    </div>
                    <span>
                      {lang === 'ar' ? 'الموظفون: ' : 'Officers: '}
                      <strong className="text-slate-900">
                        {Array.isArray(tk.assignedToNames) &&
                        tk.assignedToNames.length > 0
                          ? tk.assignedToNames.join('، ')
                          : tk.assignedToName}
                      </strong>
                    </span>
                  </div>

                  <h4 className="font-extrabold text-slate-900 text-base">
                    {tk.title}
                  </h4>

                  {tk.instructions && (
                    <p className="text-xs sm:text-sm text-slate-600">
                      {tk.instructions}
                    </p>
                  )}

                  <TaskAssigneeConfirmationsPanel
                    task={tk}
                    users={users}
                    currentUser={currentUser}
                    lang={lang}
                    compact
                  />

                  <div className="flex flex-col sm:flex-row gap-3 pt-2">
                    <input
                      type="text"
                      value={taskNote}
                      onChange={(e) =>
                        setTaskNotesMap((prev) => ({
                          ...prev,
                          [tk.id]: e.target.value,
                        }))
                      }
                      className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                      placeholder={
                        lang === 'ar'
                          ? 'ملاحظة المشرف على المهمة...'
                          : 'Supervisor confirmation note...'
                      }
                    />
                    <button
                      type="button"
                      onClick={() => onReturnTask(tk.id, taskNote)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-[#D8DFD8] bg-[#EEF2EE] hover:bg-[#E2EAE3] text-[#3B443B] font-bold text-xs sm:text-sm cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>
                        {lang === 'ar' ? 'إعادة للموظف' : 'Return Task'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onConfirmTask(tk.id, taskNote)}
                      className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs sm:text-sm cursor-pointer shrink-0"
                    >
                      <Check className="w-4 h-4" />
                      <span>
                        {lang === 'ar'
                          ? 'اعتماد وإغلاق المهمة'
                          : 'Approve & Close Task'}
                      </span>
                    </button>
                    <SuperAdminRecordActions
                      canManage={canManageRecords}
                      lang={lang}
                      onEdit={
                        onAdminEditTask ? () => onAdminEditTask(tk) : undefined
                      }
                      onDelete={
                        onAdminDeleteTask
                          ? () => onAdminDeleteTask(tk)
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
    </div>
  );
}
