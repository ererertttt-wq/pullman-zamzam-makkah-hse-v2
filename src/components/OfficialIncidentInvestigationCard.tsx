import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSearch,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  Users,
} from 'lucide-react';
import type { HseReport } from '../types';
import {
  formatInvestigationFloorLabelAr,
  formatInvestigationFullLocationAr,
  getAreaManagerStatusLabelAr,
  getIncidentCategoryLabelAr,
  getPpeStatusLabelAr,
  getYesNoAr,
} from '../utils/incidentInvestigationExport';
import { formatMakkahTimestamp } from '../utils/makkahTime';
import { isIncidentInvestigationReturned } from '../utils/supervisorReview';
import { PullmanBrandMark } from './PullmanBrand';

interface OfficialIncidentInvestigationCardProps {
  report: HseReport;
  printMode?: boolean;
  onPreviewPhoto?: (src: string) => void;
}

export function OfficialIncidentInvestigationCard({
  report,
  printMode = false,
  onPreviewPhoto,
}: OfficialIncidentInvestigationCardProps) {
  const inv = report.investigationData;
  if (!inv) return null;

  const isPropertyDamageOnly = inv.incidentCategory === 'property_damage';
  const isApproved =
    report.status === 'approved' || Boolean(report.managerApprovedAt);
  const isReturned = !isApproved && isIncidentInvestigationReturned(report);
  const hasSupervisorVerification = Boolean(
    inv.supervisorVerifiedBy || report.reviewedByName || report.supervisorStamp
  );
  const witnesses = (inv.witnesses || []).filter(
    (w) => w.name || w.phone || w.role
  );

  return (
    <article
      dir="rtl"
      className={`bg-white text-[#18241F] rounded-2xl border border-[#CED7D2] overflow-hidden ${
        printMode ? 'shadow-none border-[#1F3A31]/35' : 'shadow-sm'
      }`}
    >
      {/* Unified Official Pullman Zamzam Makkah Forest-Charcoal Header (#1F3A31) */}
      <header className="bg-[#1F3A31] text-white px-5 py-4 border-b-4 border-[#5E8474] [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Right side (RTL start): Hotel Department + Report Title + Status Pills */}
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] sm:text-xs font-extrabold text-[#B7D3C6] tracking-wide">
              فندق زمزم بولمان مكة — إدارة السلامة والصحة المهنية
            </p>
            <h2 className="text-lg sm:text-xl font-black text-white leading-tight">
              تقرير التحقيق في الحادث
            </h2>
            <p
              dir="ltr"
              className="text-[10px] font-bold text-[#CFDCD6] tracking-wider uppercase text-right"
            >
              OFFICIAL INCIDENT INVESTIGATION REPORT — PULLMAN ZAMZAM MAKKAH
            </p>
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg border border-white/25 bg-white/12 text-white text-[11px] font-extrabold">
                حالة الحادثة: {getIncidentCategoryLabelAr(inv.incidentCategory)}
              </span>
              {inv.incidentType && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg border border-white/25 bg-white/12 text-white text-[11px] font-extrabold">
                  نوع الحادث: {inv.incidentType}
                </span>
              )}
              {inv.linkedMedicalCaseId && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border border-[#8BB5A3]/70 bg-[#2A4B3E] text-[#E6F4EC] text-[11px] font-extrabold font-mono-tabular">
                  <Stethoscope className="w-3.5 h-3.5 text-[#8BB5A3]" />
                  <span>حالة إسعافية: {inv.linkedMedicalCaseId}</span>
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold ${
                  isApproved
                    ? 'bg-[#2A3B34] border-[#8BB5A3]/60 text-white'
                    : isReturned
                      ? 'bg-rose-700 border-rose-300/70 text-white'
                      : 'bg-[#7C4A03]/90 border-[#E7D2A3]/50 text-white'
                }`}
              >
                {isApproved ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-[#B7D3C6]" />
                    <span>مختوم من المدير</span>
                  </>
                ) : isReturned ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>معاد للتصحيح</span>
                  </>
                ) : (
                  <>
                    <Clock className="w-3.5 h-3.5" />
                    <span>بانتظار اعتماد مدير السلامة</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {/* Left side (RTL end): Official pullman / ZAMZAM MAKKAH Logo Lockup + Reference Code */}
          <div dir="ltr" className="flex flex-col items-start sm:items-end shrink-0">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl sm:text-[30px] font-normal lowercase tracking-[0.06em] leading-none text-white font-['Plus_Jakarta_Sans','Cairo',sans-serif]">
                pullman
              </span>
              <PullmanBrandMark size={38} color="#8BB5A3" />
            </div>
            <span className="text-[9.5px] sm:text-[10.5px] font-bold tracking-[0.1em] text-[#E6EFEA] mt-1 inline-flex items-center gap-1.5">
              <span>ZAMZAM MAKKAH</span>
              <span className="text-[#8BB5A3] font-normal" aria-hidden="true">
                |
              </span>
              <span dir="rtl" className="tracking-normal">
                زمزم مكة
              </span>
            </span>
            <div className="mt-1.5 px-3 py-1 rounded-lg bg-white/10 border border-white/25 text-xs font-black tracking-wider font-mono-tabular text-white">
              REF: {report.id}
            </div>
          </div>
        </div>
      </header>

      <div className="p-4 sm:p-5 space-y-4">
        {isReturned && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-black text-rose-900 flex items-center gap-1.5">
                <RotateCcw className="w-4 h-4 text-rose-700 shrink-0" />
                <span>معاد للتصحيح — ملاحظات مدير السلامة</span>
              </p>
              {report.managerReturnedAt && (
                <span className="text-[11px] font-bold text-rose-700 font-mono-tabular">
                  {formatMakkahTimestamp(report.managerReturnedAt, true)}
                </span>
              )}
            </div>
            <p className="text-xs font-bold text-rose-950 whitespace-pre-line leading-relaxed">
              {report.managerNotes?.trim() ||
                'أُعيد تقرير التحقيق من مدير السلامة للتصحيح واستكمال الملاحظات قبل إعادة الإرسال.'}
            </p>
          </div>
        )}

        {/* Section 1: معلومات عامة عن الحادثة */}
        <section className="rounded-xl border border-[#D6DFDA] overflow-hidden">
          <div className="bg-[#EEF2F0] px-3.5 py-2 border-b border-[#D6DFDA] flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#1F3A31] text-white text-xs font-black flex items-center justify-center shrink-0">
              1
            </span>
            <MapPin className="w-4 h-4 text-[#1F3A31]" />
            <h3 className="text-sm font-black text-[#1F3A31]">
              معلومات عامة عن الحادثة
            </h3>
          </div>
          <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <InfoBox label="تاريخ الحادث" value={inv.incidentDate || '—'} />
            <InfoBox
              label="وقت الحادث (بتوقيت مكة)"
              value={inv.incidentTime || '—'}
            />
            <InfoBox
              label="الطابق / المستوى"
              value={formatInvestigationFloorLabelAr(report.floor)}
            />
            <InfoBox
              label="القسم المسؤول عن المنطقة"
              value={inv.responsibleDepartment || '—'}
            />
            {inv.incidentType && (
              <div className="sm:col-span-1 lg:col-span-2">
                <InfoBox label="نوع الحادث" value={inv.incidentType} />
              </div>
            )}
            {inv.linkedMedicalCaseId && (
              <div className="sm:col-span-1 lg:col-span-2">
                <InfoBox
                  label="الحالة الإسعافية المرتبطة"
                  value={inv.linkedMedicalCaseId}
                  highlight
                />
              </div>
            )}
            <div className="sm:col-span-2 lg:col-span-4">
              <InfoBox
                label="نوع الموقع / المرفق وتفاصيل الموقع الدقيق"
                value={formatInvestigationFullLocationAr(inv, report.area)}
              />
            </div>
          </div>
        </section>

        {/* Section 2: بيانات الشخص المصاب OR تلفيات منشأة */}
        {isPropertyDamageOnly ? (
          <section className="rounded-xl border border-[#D6DFDA] overflow-hidden">
            <div className="bg-[#EEF2F0] px-3.5 py-2 border-b border-[#D6DFDA] flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#1F3A31] text-white text-xs font-black flex items-center justify-center shrink-0">
                2
              </span>
              <Building2 className="w-4 h-4 text-[#1F3A31]" />
              <h3 className="text-sm font-black text-[#1F3A31]">
                تفاصيل تلفيات المنشأة (بدون إصابات بشرية)
              </h3>
            </div>
            <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <InfoBox
                label="الممتلكات أو المنطقة المتضررة"
                value={inv.damagedAssetArea || inv.incidentLocation || '—'}
              />
              <InfoBox
                label="الجهة أو الطرف المتسبب (إن وجد)"
                value={inv.responsibleOrCausingParty || '—'}
              />
              <div className="sm:col-span-2">
                <InfoBox
                  label="وصف تفصيلي للتلفيات"
                  value={inv.propertyDamageSummary || '—'}
                />
              </div>
            </div>
          </section>
        ) : (
          <section className="rounded-xl border border-[#D6DFDA] overflow-hidden">
            <div className="bg-[#EEF2F0] px-3.5 py-2 border-b border-[#D6DFDA] flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#1F3A31] text-white text-xs font-black flex items-center justify-center shrink-0">
                2
              </span>
              <Stethoscope className="w-4 h-4 text-[#1F3A31]" />
              <h3 className="text-sm font-black text-[#1F3A31]">
                بيانات الشخص المصاب ({getIncidentCategoryLabelAr(inv.incidentCategory)})
              </h3>
            </div>
            <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <InfoBox label="الاسم الكامل" value={inv.injuredFullName || '—'} />
              <InfoBox label="رقم التواصل" value={inv.contactPhone || '—'} />

              {inv.incidentCategory === 'guest' && (
                <>
                  <InfoBox label="رقم الغرفة" value={inv.roomNumber || '—'} />
                  <InfoBox label="الجنسية" value={inv.nationality || '—'} />
                  <div className="sm:col-span-2">
                    <InfoBox
                      label="إشعار مدير المناوبة وعلاقات النزلاء (Duty Manager / Front Office)"
                      value={
                        inv.dutyManagerFrontOfficeNotified
                          ? 'تم إشعار مدير المناوبة وعلاقات النزلاء ✓'
                          : 'لم يتم تأكيد الإشعار'
                      }
                      highlight={Boolean(inv.dutyManagerFrontOfficeNotified)}
                    />
                  </div>
                </>
              )}

              {inv.incidentCategory === 'staff' && (
                <>
                  <InfoBox label="الرقم الوظيفي" value={inv.employeeId || '—'} />
                  <InfoBox
                    label="القسم"
                    value={inv.employeeDepartment || '—'}
                  />
                  <InfoBox
                    label="هل كان يرتدي معدات الوقاية الشخصية (PPE)؟"
                    value={getPpeStatusLabelAr(inv.ppeWorn)}
                  />
                  <InfoBox
                    label="إشعار الموارد البشرية (HR)"
                    value={
                      inv.hrNotified
                        ? 'تم إشعار الموارد البشرية (HR) ✓'
                        : 'لم يتم تأكيد الإشعار'
                    }
                    highlight={Boolean(inv.hrNotified)}
                  />
                </>
              )}

              {inv.incidentCategory === 'visitor' && (
                <InfoBox label="الجنسية" value={inv.nationality || '—'} />
              )}

              <InfoBox label="نوع الإصابة" value={inv.injuryType || '—'} />
              <InfoBox
                label="الإسعافات الأولية في الموقع"
                value={getYesNoAr(inv.firstAidOnSite)}
              />
              <InfoBox
                label="استدعاء الإسعاف الخارجي"
                value={getYesNoAr(inv.externalAmbulanceCalled)}
              />
              <div className="sm:col-span-2 lg:col-span-3">
                <InfoBox
                  label="نقل المصاب إلى المستشفى"
                  value={
                    inv.transferredToHospital
                      ? `نعم${inv.hospitalName ? ` — اسم المستشفى: ${inv.hospitalName}` : ''}`
                      : getYesNoAr(inv.transferredToHospital)
                  }
                />
              </div>
            </div>
          </section>
        )}

        {/* Section 3: بيانات الشهود (إن وجد) */}
        <section className="rounded-xl border border-[#D6DFDA] overflow-hidden">
          <div className="bg-[#EEF2F0] px-3.5 py-2 border-b border-[#D6DFDA] flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#1F3A31] text-white text-xs font-black flex items-center justify-center shrink-0">
              3
            </span>
            <Users className="w-4 h-4 text-[#1F3A31]" />
            <h3 className="text-sm font-black text-[#1F3A31]">
              بيانات الشهود (إن وجد)
            </h3>
          </div>
          <div className="p-3.5 text-xs space-y-3">
            {witnesses.length === 0 ? (
              <p className="text-slate-500 font-semibold">
                لا يوجد شهود مسجلون لهذه الحادثة.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {witnesses.map((w, idx) => (
                  <div
                    key={`witness-${idx}`}
                    className="rounded-xl bg-[#FAFBF9] border border-[#DCE3DF] p-3 space-y-1"
                  >
                    <p className="text-[11px] font-black text-[#1F3A31]">
                      الشاهد {idx + 1}
                    </p>
                    <p className="font-bold text-slate-900">
                      الاسم: {w.name || '—'}
                    </p>
                    <p className="text-slate-600">الصفة: {w.role || '—'}</p>
                    <p className="text-slate-600">
                      رقم التواصل: {w.phone || '—'}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {(inv.areaManagerStatus ||
              inv.areaManagerName ||
              inv.areaManagerRoleDept ||
              inv.areaManagerStatement) && (
              <div className="pt-3 border-t border-[#DCE3DF] space-y-2">
                <p className="text-[11px] font-black text-[#1F3A31]">
                  أقوال مسؤول المكان
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <InfoBox
                    label="حالة التواجد / التواصل"
                    value={getAreaManagerStatusLabelAr(inv.areaManagerStatus)}
                    highlight
                  />
                  {inv.areaManagerStatus !== 'not_present' && (
                    <>
                      <InfoBox
                        label="اسم مسؤول المكان"
                        value={inv.areaManagerName || '—'}
                      />
                      <InfoBox
                        label="القسم / الصفة"
                        value={inv.areaManagerRoleDept || '—'}
                      />
                    </>
                  )}
                </div>
                {inv.areaManagerStatus !== 'not_present' &&
                  inv.areaManagerStatement && (
                    <InfoBox
                      label="إفادة مسؤول المكان"
                      value={inv.areaManagerStatement}
                      multiline
                    />
                  )}
              </div>
            )}
          </div>
        </section>

        {/* Section 4: وصف الحادث والأدلة */}
        <section className="rounded-xl border border-[#D6DFDA] overflow-hidden">
          <div className="bg-[#EEF2F0] px-3.5 py-2 border-b border-[#D6DFDA] flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#1F3A31] text-white text-xs font-black flex items-center justify-center shrink-0">
              4
            </span>
            <FileSearch className="w-4 h-4 text-[#1F3A31]" />
            <h3 className="text-sm font-black text-[#1F3A31]">
              وصف الحادث والأدلة
            </h3>
          </div>
          <div className="p-3.5 space-y-3 text-xs">
            <InfoBox
              label="وصف تفصيلي للحادث وكيفية وقوعه ومن كان متواجداً"
              value={inv.detailedDescription || '—'}
              multiline
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <InfoBox
                label="مراقبة كاميرات (CCTV)"
                value={getYesNoAr(inv.cctvAvailable)}
              />
              <InfoBox
                label="صور فوتوغرافية للموقع"
                value={
                  inv.sitePhotosAvailable
                    ? `نعم (${inv.sitePhotosCount || report.photos.length} صورة)`
                    : 'لا'
                }
              />
              <InfoBox
                label="وجود لوحات تحذيرية"
                value={getYesNoAr(inv.warningSignsPresent)}
              />
              <InfoBox
                label="أدلة أخرى"
                value={inv.otherEvidence || 'لا يوجد'}
              />
            </div>

            {report.photos && report.photos.length > 0 && (
              <div className="pt-1">
                <p className="text-[11px] font-extrabold text-[#4B6356] mb-2 flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5" />
                  <span>الصور الفوتوغرافية الموثقة للموقع ({report.photos.length})</span>
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {report.photos.map((src, idx) => (
                    <button
                      key={`inv-photo-${idx}`}
                      type="button"
                      onClick={() => onPreviewPhoto?.(src)}
                      className="rounded-xl overflow-hidden border border-[#CBD7D0] bg-slate-100 aspect-4/3 hover:opacity-90 transition cursor-pointer"
                    >
                      <img
                        src={src}
                        alt={`صورة موقع الحادث ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Section 5 & 6 side-by-side on large screens */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Section 5: تحليل الأسباب الجذرية */}
          <section className="rounded-xl border border-[#D6DFDA] overflow-hidden">
            <div className="bg-[#EEF2F0] px-3.5 py-2 border-b border-[#D6DFDA] flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#1F3A31] text-white text-xs font-black flex items-center justify-center shrink-0">
                5
              </span>
              <AlertTriangle className="w-4 h-4 text-[#1F3A31]" />
              <h3 className="text-sm font-black text-[#1F3A31]">
                تحليل الأسباب الجذرية
              </h3>
            </div>
            <div className="p-3.5 space-y-3 text-xs">
              <InfoBox
                label="السبب المباشر للحادث"
                value={inv.directCause || '—'}
                multiline
              />
              <InfoBox
                label="السبب الجذري للحادث"
                value={inv.rootCause || '—'}
                multiline
              />
            </div>
          </section>

          {/* Section 6: الإجراءات التصحيحية والوقائية */}
          <section className="rounded-xl border border-[#D6DFDA] overflow-hidden">
            <div className="bg-[#EEF2F0] px-3.5 py-2 border-b border-[#D6DFDA] flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#1F3A31] text-white text-xs font-black flex items-center justify-center shrink-0">
                6
              </span>
              <ClipboardCheck className="w-4 h-4 text-[#1F3A31]" />
              <h3 className="text-sm font-black text-[#1F3A31]">
                الإجراءات التصحيحية والوقائية
              </h3>
            </div>
            <div className="p-3.5 space-y-3 text-xs">
              <InfoBox
                label="الإجراء الفوري لتأمين الموقع"
                value={inv.immediateAction || '—'}
                multiline
              />
              <InfoBox
                label="الإجراء الوقائي لمنع تكراره مستقبلاً"
                value={inv.preventiveAction || '—'}
                multiline
              />
            </div>
          </section>
        </div>

        {/* Section 7: الاعتماد والتوقيع */}
        <section className="rounded-xl border border-[#CED7D2] overflow-hidden">
          <div className="bg-[#2A3B34] text-white px-3.5 py-2 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-white/15 text-white text-xs font-black flex items-center justify-center shrink-0">
              7
            </span>
            <UserCheck className="w-4 h-4 text-[#B7D3C6]" />
            <h3 className="text-sm font-black">الاعتماد والتوقيع الرسمي</h3>
          </div>
          <div className="p-3.5 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {/* Preparer */}
            <div className="rounded-xl border border-[#D6DFDA] bg-[#FAFBF9] p-3 space-y-1.5">
              <p className="text-[11px] font-black text-[#1F3A31]">
                معد التقرير
              </p>
              <p className="text-sm font-extrabold text-[#18241F]">
                {inv.preparerName || report.createdByName || '—'}
              </p>
              <p className="text-[11px] font-semibold text-[#4E5E56]">
                {inv.preparerRoleAr || 'فريق إشراف السلامة'}
              </p>
              <p className="text-[11px] text-[#55645C]">
                التاريخ (مكة):{' '}
                {inv.preparedDateMakkah ||
                  formatMakkahTimestamp(report.createdAt, true)}
              </p>
            </div>

            {/* Shift Supervisor Verification */}
            <div
              className={`rounded-xl border p-3 space-y-1.5 ${
                hasSupervisorVerification
                  ? 'border-[#B9CCC2] bg-[#F4F8F6]'
                  : 'border-[#DCE3DF] bg-[#FAFBF9]'
              }`}
            >
              <p className="text-[11px] font-black text-[#1F3A31]">
                مشرف الوردية (التحقق الميداني)
              </p>
              <p className="text-sm font-extrabold text-[#18241F]">
                {inv.supervisorVerifiedBy ||
                  report.reviewedByName ||
                  report.supervisorStamp?.approverName ||
                  '—'}
              </p>
              <p className="text-[11px] text-[#55645C]">
                {inv.supervisorVerifiedAt ||
                  (report.reviewedAt
                    ? formatMakkahTimestamp(report.reviewedAt, true)
                    : '—')}
              </p>
              {(report.supervisorSignature || inv.supervisorSignature) ? (
                <div className="mt-1.5 rounded-lg bg-white border border-[#CED7D2] p-1.5 flex items-center justify-center h-16">
                  <img
                    src={report.supervisorSignature || inv.supervisorSignature}
                    alt="توقيع مشرف الوردية"
                    className="max-h-14 object-contain"
                  />
                </div>
              ) : hasSupervisorVerification ? (
                <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E7EFEA] text-[#1F3A31] border border-[#B9CCC2] text-[11px] font-extrabold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>تم التحقق من مشرف الوردية</span>
                </div>
              ) : null}
            </div>

            {/* Safety Manager Executive Approval */}
            <div
              className={`rounded-xl border p-3 space-y-1.5 ${
                isApproved
                  ? 'border-[#1F3A31]/40 bg-[#F4F8F6]'
                  : isReturned
                    ? 'border-rose-300 bg-rose-50/70'
                    : 'border-[#E7D2A3] bg-[#FEF9EC]/60'
              }`}
            >
              <p className="text-[11px] font-black text-[#1F3A31]">
                مدير السلامة (الاعتماد النهائي)
              </p>
              <p className="text-sm font-extrabold text-[#18241F]">
                {isApproved
                  ? inv.managerApprovedBy ||
                    report.managerApprovedBy ||
                    'محمد العصيمي — مدير السلامة'
                  : isReturned
                    ? 'معاد للتصحيح من مدير السلامة'
                    : 'بانتظار اعتماد مدير السلامة'}
              </p>
              <p className="text-[11px] text-[#55645C]">
                {isApproved
                  ? inv.managerApprovedAt ||
                    (report.managerApprovedAt
                      ? formatMakkahTimestamp(report.managerApprovedAt, true)
                      : '—')
                  : isReturned && report.managerReturnedAt
                    ? formatMakkahTimestamp(report.managerReturnedAt, true)
                    : 'محمد العصيمي — مدير السلامة'}
              </p>
              {(report.managerSignature || inv.managerSignature) && !isReturned ? (
                <div className="mt-1.5 rounded-lg bg-white border border-[#CED7D2] p-1.5 flex items-center justify-center h-16">
                  <img
                    src={report.managerSignature || inv.managerSignature}
                    alt="توقيع مدير السلامة"
                    className="max-h-14 object-contain"
                  />
                </div>
              ) : isApproved ? (
                <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1F3A31] text-white text-[11px] font-black">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#B7D3C6]" />
                  <span>معتمد ومختوم نهائياً من مدير السلامة</span>
                </div>
              ) : isReturned ? (
                <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-100 text-rose-800 border border-rose-300 text-[11px] font-extrabold">
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>معاد للتصحيح</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FEF9EC] text-[#7C4A03] border border-[#E7D2A3] text-[11px] font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  <span>بانتظار الختم النهائي</span>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Unified Official Pullman Zamzam Makkah Forest-Charcoal Footer Bar (#1F3A31) */}
      <footer className="bg-[#1F3A31] text-white border-t-[3px] border-[#5E8474] px-4 py-3 text-center space-y-1 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        <p className="text-[11px] sm:text-xs font-bold tracking-wide text-white">
          فندق زمزم بولمان مكة — إدارة السلامة والصحة المهنية | توقيت مكة المكرمة (Asia/Riyadh):{' '}
          <span className="font-mono-tabular">
            {formatMakkahTimestamp(report.updatedAt || report.createdAt, true)}
          </span>
        </p>
        <p
          dir="ltr"
          className="text-[10px] sm:text-[11px] font-bold tracking-[0.06em] text-[#B7D3C6]"
        >
          ZAMZAM PULLMAN MAKKAH — Safety &amp; Occupational Health Department
        </p>
      </footer>
    </article>
  );
}

function InfoBox({
  label,
  value,
  multiline = false,
  highlight = false,
}: {
  label: string;
  value: string;
  multiline?: boolean;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl px-3 py-2 border ${
        highlight
          ? 'bg-[#F4F8F6] border-[#B9CCC2]'
          : 'bg-[#FAFBF9] border-[#DCE3DF]'
      }`}
    >
      <p className="text-[11px] font-bold text-[#55645C] mb-0.5">{label}</p>
      <p
        className={`text-xs font-extrabold text-[#18241F] ${
          multiline ? 'whitespace-pre-line leading-relaxed' : 'wrap-break-word'
        }`}
      >
        {value}
      </p>
    </div>
  );
}
