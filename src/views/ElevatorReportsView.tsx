import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Copy,
  History,
  PhoneCall,
  PowerOff,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { OfflineQueueService } from '../services/OfflineQueueService';
import type {
  HseReport,
  ReportCategory,
  SeverityLevel,
  UnifiedWorkflowPayload,
} from '../types';
import {
  buildUnifiedReportWhatsAppText,
  formatConciseWhatsAppCaption,
} from '../utils/whatsappTemplates';

// --- القوائم الثابتة ---
export const ELEVATOR_CATEGORIES = [
  'مصعد نزلاء',
  'مصعد الخدمات',
  'المصعد الكبير',
] as const;

export const PASSENGER_ELEVATORS = Array.from(
  { length: 30 },
  (_, index) => `${index + 1}-DP/M`
);

export const SERVICE_ELEVATORS = [
  'مصعد خدمة 1',
  'مصعد خدمة 2',
  'مصعد خدمة 3',
];

export const ELEVATOR_FAULT_OPTIONS = [
  'مشكلة في الأرضية',
  'إنارة المصعد',
  'باب المصعد',
  'هاتف الطوارئ',
  'زر الطوارئ',
  'لوحة رقم المصعد',
  'احتجاز',
];

const REPORT_SOURCES = [
  'قسم الكول سنتر',
  'الاستقبال',
  'الأمن',
  'جولة ميدانية',
  'بلاغ مباشر من النزيل',
];

const PERSON_TYPES = [
  'نزيل (رجل)',
  'نزيلة (سيدة)',
  'طفل',
  'طفلة',
  'موظف',
  'موظفة',
  'عدة أشخاص',
];

const CONDITIONS_LIST = [
  'بحالة صحية جيدة ولم يتعرض لأي إصابات',
  'حالة هلع/توتر بسيطة وتم تهدئته',
  'إصابة بسيطة وتم تقديم الإسعافات الأولية',
  'يحتاج رعاية طبية / تم استدعاء الهلال الأحمر',
];

export type ElevatorCategory = (typeof ELEVATOR_CATEGORIES)[number];

export interface ElevatorReportSubmitPayload
  extends Partial<UnifiedWorkflowPayload> {
  category: ReportCategory;
  floor: string;
  locationZone: string;
  area: string;
  severity: SeverityLevel;
  title: string;
  notes: string;
  photos: string[];
}

interface ElevatorAndEntrapmentReportProps {
  reports?: HseReport[];
  onSubmitReport?: (
    payload: ElevatorReportSubmitPayload
  ) => Promise<unknown> | unknown;
  onNavigateToArchive?: () => void;
}

function getMakkahNowParts() {
  const now = new Date();
  const dateStr = now
    .toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' })
    .replace(/-/g, '/');
  const dayStr = now.toLocaleDateString('ar-SA', {
    weekday: 'long',
    timeZone: 'Asia/Riyadh',
  });
  const timeStr = now.toLocaleTimeString('ar-SA', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Riyadh',
  });
  return { dateStr, dayStr, timeStr };
}

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback to textarea copy below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const ElevatorAndEntrapmentReport: React.FC<
  ElevatorAndEntrapmentReportProps
> = ({ reports = [], onSubmitReport, onNavigateToArchive }) => {
  // حالات المصعد الأساسية
  const [category, setCategory] = useState<ElevatorCategory>('مصعد نزلاء');
  const [selectedElevator, setSelectedElevator] = useState<string>('1-DP/M');
  const [faultType, setFaultType] = useState<string>('باب المصعد');

  // إجراءات المصعد والشركة المشغلة
  const [isStopped, setIsStopped] = useState<'نعم' | 'لا'>('نعم');
  const [isMitsubishiNotified, setIsMitsubishiNotified] = useState<'نعم' | 'لا'>(
    'نعم'
  );

  // حالات الاحتجاز (تظهر فقط عند اختيار عطل "احتجاز")
  const [reportSource, setReportSource] = useState<string>('قسم الكول سنتر');
  const [personType, setPersonType] = useState<string>('نزيل (رجل)');
  const [isReleased, setIsReleased] = useState<'نعم' | 'لا'>('نعم');
  const [personCondition, setPersonCondition] = useState<string>(
    CONDITIONS_LIST[0]
  );

  const [copied, setCopied] = useState(false);
  const [copiedHistoryId, setCopiedHistoryId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [savedMsg, setSavedMsg] = useState('');

  const handleCategoryChange = (cat: ElevatorCategory) => {
    setCategory(cat);
    if (cat === 'مصعد نزلاء') setSelectedElevator('1-DP/M');
    else if (cat === 'مصعد الخدمات') setSelectedElevator('مصعد خدمة 1');
    else setSelectedElevator('المصعد الكبير');
  };

  // توليد نص الواتساب المعتمد بتوقيت مكة المكرمة (بدون إشارة للصور)
  const generateWhatsAppText = () => {
    const { dateStr, dayStr, timeStr } = getMakkahNowParts();
    const elevatorLabel =
      category === 'المصعد الكبير'
        ? 'المصعد الكبير'
        : `${category} (${selectedElevator})`;

    if (faultType === 'احتجاز') {
      return `زمزم بولمان مكة — تقرير حالة (احتجاز في مصعد)

التاريخ: ${dateStr}
اليوم: ${dayStr}
الوقت: ${timeStr}
الموقع: ${elevatorLabel}

وصف الحالة:
تم إبلاغنا من قبل ${reportSource} بوجود ${personType} محتجز/ة داخل ${elevatorLabel}، وعلى الفور تمت مباشرة الحالة والتوجه إلى الموقع.

الإجراءات المتخذة:
- تم فك الاحتجاز: ${isReleased}
- تم إيقاف المصعد عن الخدمة: ${isStopped}
- تم إبلاغ الشركة المشغلة (ميتسوبيشي): ${isMitsubishiNotified}

حالة المحتجز:
${personCondition}.`;
    }

    return `زمزم بولمان مكة — تقرير واقعة ميدانية (عطل في المصاعد)

التاريخ: ${dateStr}
اليوم: ${dayStr}
الوقت: ${timeStr}
نوع المصعد: ${elevatorLabel}
نوع العطل: ${faultType}

الإجراءات المتخذة:
- تم إيقاف المصعد عن الخدمة: ${isStopped}
- تم إبلاغ الشركة المشغلة (ميتسوبيشي): ${isMitsubishiNotified}`;
  };

  const generateConciseWhatsAppCaption = () => {
    const { dateStr } = getMakkahNowParts();
    const elevatorLabel =
      category === 'المصعد الكبير'
        ? 'المصعد الكبير'
        : `${category} (${selectedElevator})`;
    const isEntrapment = faultType === 'احتجاز';
    const shortStatus = isEntrapment
      ? isReleased === 'نعم'
        ? 'تم فك الاحتجاز'
        : 'قيد المعالجة'
      : isStopped === 'نعم'
        ? 'متوقف عن الخدمة'
        : 'تم الإبلاغ';
    return formatConciseWhatsAppCaption({
      shortDocType: isEntrapment ? 'احتجاز مصعد' : 'بلاغ مصعد',
      shortLocationOrShiftOrDate: `${elevatorLabel} — ${dateStr.replace(/\//g, '-')}`,
      shortPersonLabel: 'بواسطة',
      arabicNameOnly: 'فريق السلامة',
      shortStatus,
    });
  };

  const handleCopy = async () => {
    const ok = await copyTextSafely(generateConciseWhatsAppCaption());
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleSave = async () => {
    if (savingRef.current || saving) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const whatsappText = generateWhatsAppText();
      const isEntrapment = faultType === 'احتجاز';
      const elevatorLabel =
        category === 'المصعد الكبير'
          ? 'المصعد الكبير'
          : `${category} (${selectedElevator})`;

      const title = isEntrapment
        ? `احتجاز في مصعد — ${elevatorLabel}`
        : `عطل في المصاعد (${faultType}) — ${elevatorLabel}`;

      if (onSubmitReport) {
        await onSubmitReport({
          category: isEntrapment ? 'incident' : 'report',
          floor: 'المصاعد',
          locationZone: category,
          area: elevatorLabel,
          severity: isEntrapment ? 'high' : 'medium',
          title,
          notes: whatsappText,
          photos: [],
          workflowTrack: 'report_issue',
          reportReceiver: 'maintenance',
          executingParty: 'hotel_maintenance',
          actionStatus:
            isEntrapment && isReleased === 'نعم' ? 'resolved' : 'open',
          deliveryChannel: 'whatsapp',
          automatedDispatchMessage: whatsappText,
        });
        const isOffline =
          typeof navigator !== 'undefined' && navigator.onLine === false;
        setSavedMsg(
          isOffline
            ? 'تم حفظ البلاغ محلياً بنجاح (سيُرسل تلقائياً عند توفر الشبكة)'
            : 'تم حفظ بلاغ المصعد بنجاح وإدراجه في سجل البلاغات والتقارير'
        );
      } else {
        const docId = `ELV-${Date.now()}`;
        OfflineQueueService.enqueue(
          'create',
          'reports',
          {
            id: docId,
            category: isEntrapment ? 'incident' : 'report',
            title,
            floor: 'المصاعد',
            locationZone: category,
            area: elevatorLabel,
            severity: isEntrapment ? 'high' : 'medium',
            status: 'pending_supervisor',
            notes: whatsappText,
            photos: [],
            automatedDispatchMessage: whatsappText,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          docId
        );
        setSavedMsg('تم حفظ البلاغ محلياً بنجاح (سيُرسل تلقائياً عند توفر الشبكة)');
      }
      setTimeout(() => setSavedMsg(''), 4000);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  // أحدث بلاغات المصاعد المحفوظة (من نفس مصفوفة reports دون قراءة إضافية من السحابة)
  const recentElevatorReports = useMemo(() => {
    return reports
      .filter(
        (r) =>
          r.floor === 'المصاعد' ||
          r.title.includes('احتجاز في مصعد') ||
          r.title.includes('عطل في المصاعد')
      )
      .slice(0, 10);
  }, [reports]);

  return (
    <div dir="rtl" className="space-y-5 max-w-full overflow-x-hidden">
      {/* Executive Pullman Zamzam Makkah Header (Unified Reports Design) */}
      <header className="bg-[#3B443B] rounded-2xl px-4 py-4 sm:px-6 sm:py-5 text-white border border-[#2E362E]">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3.5">
          <div className="min-w-0 space-y-1">
            <h2 className="text-lg sm:text-xl font-extrabold text-white flex items-center gap-2 leading-snug">
              <ArrowUpDown className="w-5 h-5 text-[#4ADE80] shrink-0" />
              <span className="truncate">بلاغات المصاعد والاحتجاز</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed">
              توثيق أعطال المصاعد وحالات الاحتجاز وإجراءات الإيقاف وإبلاغ شركة ميتسوبيشي مع التوليد التلقائي للنص العربي الرسمي.
            </p>
          </div>

          {onNavigateToArchive && (
            <button
              type="button"
              onClick={onNavigateToArchive}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs sm:text-sm font-extrabold transition whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
            >
              <span>التقارير وسجل المتابعة</span>
              <ArrowLeft className="w-4 h-4 shrink-0" />
            </button>
          )}
        </div>
      </header>

      {/* Confirmation Banner */}
      {savedMsg && (
        <div className="rounded-2xl p-4 bg-[#EEFBF2] border border-[#86EFAC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#166534] shrink-0" />
            <p className="text-xs sm:text-sm font-extrabold text-[#166534]">
              {savedMsg}
            </p>
          </div>
          {onNavigateToArchive && (
            <button
              type="button"
              onClick={onNavigateToArchive}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-xs font-extrabold transition cursor-pointer shrink-0"
            >
              <span>عرض في سجل المتابعة</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Main Form Card (Matching FieldReportsView & ReportsArchiveView) */}
      <div className="bg-white rounded-2xl p-4 sm:p-6 border border-[#DCE3DC] space-y-5">
        {/* Form Title Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2EE] pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#3B443B] text-[#4ADE80] inline-flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#3B443B]">
                نموذج بلاغ المصاعد والاحتجاز السريع (بالاختيار المباشر)
              </h3>
              <p className="text-[11px] font-semibold text-[#5A655A]">
                اختر نوع المصعد والعطل والإجراءات المتخذة بلمسة واحدة لإصدار البلاغ وتجهيز نص الواتساب مباشرة.
              </p>
            </div>
          </div>

          <div
            dir="ltr"
            className="bg-[#F4F6F4] border border-[#DCE3DC] text-[#3B443B] text-xs font-extrabold px-3 py-1.5 rounded-xl font-mono-tabular"
          >
            {category === 'المصعد الكبير'
              ? 'المصعد الكبير'
              : `${selectedElevator} · ${category}`}{' '}
            | {faultType}
          </div>
        </div>

        {/* Step 1: نوع المصعد ورقمه */}
        <div className="space-y-3.5">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-black flex items-center justify-center shrink-0">
              1
            </span>
            <h4 className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
              نوع المصعد ورقمه <span className="text-rose-600">*</span>
            </h4>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {ELEVATOR_CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleCategoryChange(cat)}
                  className={`w-full px-4 py-3 rounded-xl text-xs font-extrabold border transition flex items-center justify-between cursor-pointer ${
                    active
                      ? 'bg-[#3B443B] text-white border-[#3B443B] shadow-xs'
                      : 'bg-[#F4F6F4] text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                  }`}
                >
                  <span>{cat}</span>
                  {active && <Check className="w-4 h-4 text-[#4ADE80]" />}
                </button>
              );
            })}
          </div>

          {/* أرقام مصاعد النزلاء 1-DP/M إلى 30-DP/M */}
          {category === 'مصعد نزلاء' && (
            <div className="pt-1">
              <p className="text-xs font-bold text-[#5A655A] mb-2">
                اختر رقم المصعد (من 1-DP/M إلى 30-DP/M):
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-10 gap-2">
                {PASSENGER_ELEVATORS.map((el) => {
                  const active = selectedElevator === el;
                  return (
                    <button
                      key={el}
                      type="button"
                      dir="ltr"
                      onClick={() => setSelectedElevator(el)}
                      className={`py-2 px-1 rounded-xl text-xs font-extrabold font-mono-tabular border transition cursor-pointer ${
                        active
                          ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                          : 'bg-[#F4F6F4] text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                      }`}
                    >
                      {el}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* مصاعد الخدمة */}
          {category === 'مصعد الخدمات' && (
            <div className="pt-1 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {SERVICE_ELEVATORS.map((el) => {
                const active = selectedElevator === el;
                return (
                  <button
                    key={el}
                    type="button"
                    onClick={() => setSelectedElevator(el)}
                    className={`py-2.5 px-4 rounded-xl text-xs font-extrabold border transition flex items-center justify-between cursor-pointer ${
                      active
                        ? 'bg-[#3B443B] text-white border-[#3B443B] shadow-xs'
                        : 'bg-[#F4F6F4] text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                    }`}
                  >
                    <span>{el}</span>
                    {active && <Check className="w-4 h-4 text-[#4ADE80]" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <hr className="border-[#EEF2EE]" />

        {/* Step 2: تفاصيل الملاحظة / العطل */}
        <div className="space-y-3.5">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-black flex items-center justify-center shrink-0">
              2
            </span>
            <h4 className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
              تفاصيل الملاحظة / العطل <span className="text-rose-600">*</span>
            </h4>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {ELEVATOR_FAULT_OPTIONS.map((fault) => {
              const active = faultType === fault;
              const isTrap = fault === 'احتجاز';
              return (
                <button
                  key={fault}
                  type="button"
                  onClick={() => setFaultType(fault)}
                  className={`w-full px-4 py-3 rounded-xl text-xs font-extrabold border transition flex items-center justify-between cursor-pointer ${
                    active
                      ? isTrap
                        ? 'bg-rose-700 text-white border-rose-700 shadow-xs'
                        : 'bg-[#3B443B] text-white border-[#3B443B] shadow-xs'
                      : 'bg-[#F4F6F4] text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                  }`}
                >
                  <span>{fault}</span>
                  {active && (
                    <Check
                      className={`w-4 h-4 ${isTrap ? 'text-white' : 'text-[#4ADE80]'}`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3 (Conditional): بيانات حالة الاحتجاز */}
        {faultType === 'احتجاز' && (
          <>
            <hr className="border-[#EEF2EE]" />
            <div className="space-y-4 bg-rose-50/60 border border-rose-200 rounded-2xl p-4 sm:p-5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-rose-700 text-white text-xs font-black flex items-center justify-center shrink-0">
                  3
                </span>
                <h4 className="text-xs sm:text-sm font-extrabold text-rose-900">
                  بيانات حالة الاحتجاز <span className="text-rose-600">*</span>
                </h4>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-2">
                    جهة البلاغ
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {REPORT_SOURCES.map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setReportSource(src)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          reportSource === src
                            ? 'bg-[#3B443B] text-white border-[#3B443B]'
                            : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                        }`}
                      >
                        {src}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-2">
                    صفة المحتجز
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {PERSON_TYPES.map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setPersonType(type)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          personType === type
                            ? 'bg-[#3B443B] text-white border-[#3B443B]'
                            : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-2">
                    هل تم فك الاحتجاز؟
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setIsReleased('نعم')}
                      className={`py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                        isReleased === 'نعم'
                          ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                          : 'bg-white text-[#5A655A] border-[#DCE3DC]'
                      }`}
                    >
                      نعم (تم الفك)
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsReleased('لا')}
                      className={`py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                        isReleased === 'لا'
                          ? 'bg-rose-700 text-white border-rose-700'
                          : 'bg-white text-[#5A655A] border-[#DCE3DC]'
                      }`}
                    >
                      لا (ما زالت جارية)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-2">
                    حالة المحتجز
                  </label>
                  <div className="grid grid-cols-1 gap-2">
                    {CONDITIONS_LIST.map((cond) => (
                      <button
                        key={cond}
                        type="button"
                        onClick={() => setPersonCondition(cond)}
                        className={`w-full text-right px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          personCondition === cond
                            ? 'bg-[#3B443B] text-white border-[#3B443B]'
                            : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                        }`}
                      >
                        {cond}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        <hr className="border-[#EEF2EE]" />

        {/* Step 3/4: الإجراءات المتخذة وإبلاغ ميتسوبيشي */}
        <div className="space-y-3.5">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-black flex items-center justify-center shrink-0">
              {faultType === 'احتجاز' ? '4' : '3'}
            </span>
            <h4 className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
              الإجراءات المتخذة وإبلاغ الشركة المشغلة (ميتسوبيشي){' '}
              <span className="text-rose-600">*</span>
            </h4>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="bg-[#F4F6F4] p-4 rounded-xl border border-[#DCE3DC] space-y-2.5">
              <label className="text-xs font-extrabold text-[#3B443B] flex items-center gap-1.5">
                <PowerOff className="w-4 h-4 text-[#3B443B]" />
                هل تم إيقاف المصعد عن الخدمة؟
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsStopped('نعم')}
                  className={`py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    isStopped === 'نعم'
                      ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                      : 'bg-white text-[#5A655A] border-[#DCE3DC]'
                  }`}
                >
                  نعم (تم الإيقاف)
                </button>
                <button
                  type="button"
                  onClick={() => setIsStopped('لا')}
                  className={`py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    isStopped === 'لا'
                      ? 'bg-[#3B443B] text-white border-[#3B443B]'
                      : 'bg-white text-[#5A655A] border-[#DCE3DC]'
                  }`}
                >
                  لا (المصعد يعمل)
                </button>
              </div>
            </div>

            <div className="bg-[#F4F6F4] p-4 rounded-xl border border-[#DCE3DC] space-y-2.5">
              <label className="text-xs font-extrabold text-[#3B443B] flex items-center gap-1.5">
                <PhoneCall className="w-4 h-4 text-[#3B443B]" />
                هل تم إبلاغ الشركة المشغلة (ميتسوبيشي)؟
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsMitsubishiNotified('نعم')}
                  className={`py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    isMitsubishiNotified === 'نعم'
                      ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                      : 'bg-white text-[#5A655A] border-[#DCE3DC]'
                  }`}
                >
                  نعم (تم الإبلاغ)
                </button>
                <button
                  type="button"
                  onClick={() => setIsMitsubishiNotified('لا')}
                  className={`py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                    isMitsubishiNotified === 'لا'
                      ? 'bg-rose-700 text-white border-rose-700'
                      : 'bg-white text-[#5A655A] border-[#DCE3DC]'
                  }`}
                >
                  لا (لم يتم الإبلاغ)
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-3 flex flex-col sm:flex-row gap-2.5 justify-end border-t border-[#EEF2EE]">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-xs sm:text-sm font-extrabold transition cursor-pointer"
          >
            {copied ? (
              <CheckCircle2 className="w-4 h-4 text-[#166534]" />
            ) : (
              <Copy className="w-4 h-4 text-[#3B443B]" />
            )}
            <span>{copied ? 'تم النسخ للواتساب' : 'نسخ التقرير للواتساب'}</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] disabled:opacity-60 text-[#1A241A] text-xs sm:text-sm font-extrabold transition cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جاري الحفظ...' : 'حفظ وإرسال البلاغ'}</span>
          </button>
        </div>
      </div>

      {/* Saved Elevator Reports Log (Executive Table on Desktop + Cards on Mobile — Matching ReportsArchiveView) */}
      {recentElevatorReports.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm sm:text-base font-extrabold text-[#3B443B] flex items-center gap-2">
            <History className="w-4 h-4 text-[#3B443B]" />
            <span>سجل بلاغات المصاعد والاحتجاز الأخيرة</span>
            <span className="font-mono-tabular text-xs font-bold text-[#5A655A]">
              ({recentElevatorReports.length})
            </span>
          </h3>

          {/* Desktop Executive Table */}
          <div className="hidden lg:block bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-[#3B443B] text-white">
                    <th className="px-3.5 py-3 text-start font-extrabold whitespace-nowrap">
                      المرجع والتاريخ
                    </th>
                    <th className="px-3.5 py-3 text-start font-extrabold">
                      البلاغ والمصعد
                    </th>
                    <th className="px-3.5 py-3 text-start font-extrabold">
                      التصنيف
                    </th>
                    <th className="px-3.5 py-3 text-start font-extrabold">
                      المُعد
                    </th>
                    <th className="px-3.5 py-3 text-center font-extrabold whitespace-nowrap">
                      الإجراء
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEE9]">
                  {recentElevatorReports.map((rep, idx) => {
                    const isEntrapment = rep.category === 'incident';
                    return (
                      <tr
                        key={rep.id}
                        className={`hover:bg-[#F4F8F4] transition ${
                          idx % 2 === 1 ? 'bg-[#FAFCFA]' : 'bg-white'
                        }`}
                      >
                        <td className="px-3.5 py-3 align-top whitespace-nowrap">
                          <p className="font-mono-tabular font-extrabold text-[#3B443B]">
                            {rep.id}
                          </p>
                          {rep.createdAt && (
                            <p className="font-mono-tabular text-[11px] font-semibold text-[#5A655A] mt-0.5">
                              {rep.createdAt.slice(0, 10)}
                            </p>
                          )}
                        </td>
                        <td className="px-3.5 py-3 align-top">
                          <p className="font-extrabold text-[#1E251E] text-[13px] leading-snug">
                            {rep.title}
                          </p>
                          {rep.area && (
                            <p className="text-[11px] font-semibold text-[#5A655A] mt-0.5">
                              {rep.area}
                            </p>
                          )}
                        </td>
                        <td className="px-3.5 py-3 align-top whitespace-nowrap">
                          <span
                            className={`inline-flex px-2.5 py-1 rounded-lg border text-[11px] font-extrabold ${
                              isEntrapment
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                            }`}
                          >
                            {isEntrapment ? 'احتجاز في مصعد' : 'عطل مصعد'}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 align-top font-bold text-[#3B443B]">
                          {rep.createdByName}
                        </td>
                        <td className="px-3.5 py-3 align-top text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={async () => {
                              const textToCopy =
                                buildUnifiedReportWhatsAppText(rep, 'ar');
                              const ok = await copyTextSafely(textToCopy);
                              if (ok) {
                                setCopiedHistoryId(rep.id);
                                setTimeout(() => setCopiedHistoryId(null), 2000);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold transition cursor-pointer"
                          >
                            {copiedHistoryId === rep.id ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80]" />
                                <span>تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5 text-[#4ADE80]" />
                                <span>نسخ للواتساب</span>
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="grid grid-cols-1 gap-3 lg:hidden">
            {recentElevatorReports.map((rep) => {
              const isEntrapment = rep.category === 'incident';
              return (
                <div
                  key={rep.id}
                  className="bg-white rounded-2xl border border-[#DCE3DC] p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-tabular text-xs font-extrabold text-[#3B443B] bg-[#F4F6F4] px-2 py-0.5 rounded-lg border border-[#DCE3DC]">
                          {rep.id}
                        </span>
                        <span
                          className={`text-[11px] font-extrabold px-2 py-0.5 rounded-lg border ${
                            isEntrapment
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                          }`}
                        >
                          {isEntrapment ? 'احتجاز مصعد' : 'عطل مصعد'}
                        </span>
                      </div>
                      <p className="text-xs font-extrabold text-[#1E251E] leading-snug">
                        {rep.title}
                      </p>
                      <p className="text-[11px] font-semibold text-[#5A655A]">
                        بواسطة: {rep.createdByName}
                        {rep.createdAt ? ` · ${rep.createdAt.slice(0, 10)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const textToCopy =
                          buildUnifiedReportWhatsAppText(rep, 'ar');
                        const ok = await copyTextSafely(textToCopy);
                        if (ok) {
                          setCopiedHistoryId(rep.id);
                          setTimeout(() => setCopiedHistoryId(null), 2000);
                        }
                      }}
                      className="shrink-0 px-3 py-1.5 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer"
                    >
                      {copiedHistoryId === rep.id ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80]" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#4ADE80]" />
                          <span>نسخ</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
