import type {
  ActiveWorkHandoverSnapshot,
  ActiveWorkRecord,
  ActiveWorkStatus,
} from '../types';
import { formatMakkahTimestamp } from './makkahTime';
import { sanitizeArabicPersonName } from './whatsappTemplates';

/**
 * Unified Pullman Zamzam Makkah floor order:
 * P11, P12, P13, M1, M2, then guest/service floors 01 through 33.
 */
export const ACTIVE_WORK_FLOORS: readonly string[] = [
  'P11',
  'P12',
  'P13',
  'M1',
  'M2',
  ...Array.from({ length: 33 }, (_, idx) => String(idx + 1).padStart(2, '0')),
];

/**
 * Optional zone preset chips (100% tap-only, zero free-text).
 */
export const ACTIVE_WORK_ZONES: readonly string[] = [
  'اللوبي',
  'الممر الرئيسي',
  'المطعم',
  'المطبخ',
  'منطقة المصاعد',
  'غرفة كهربائية',
  'غرفة ميكانيكا',
  'مستودع',
  'المغسلة',
  'غرفة نزيل',
];

/**
 * Work Type preset chips (tap-only, ordered per operational priority).
 */
export const ACTIVE_WORK_TYPES: readonly string[] = [
  'أعمال صيانة',
  'مشروع / شركة خارجية',
  'نقل مواد',
  'تنظيف عميق',
  'فحص وتشغيل',
  'تأمين موقع',
];

/**
 * Cascading Work Detail preset chips keyed strictly by Step 2 Work Type.
 */
export const ACTIVE_WORK_DETAILS_BY_TYPE: Readonly<
  Record<string, readonly string[]>
> = {
  'أعمال صيانة': [
    'أعمال تكييف',
    'أعمال كهرباء',
    'أعمال سباكة',
    'صيانة مصاعد',
    'صيانة نظام حريق',
    'أعمال دهان / ديكور',
  ],
  'مشروع / شركة خارجية': [
    'مشروع صيانة (شركة خارجية)',
    'مشروع تجديد وترميم',
    'أعمال تركيبات / مقاول',
    'نقل وتوريد مواد مشروع',
  ],
  'نقل مواد': [
    'نقل رخام / أثاث',
    'نقل معدات / أجهزة',
    'توريد للمستودع',
  ],
  'تنظيف عميق': [
    'تنظيف وتعقيم',
    'غسيل أرضيات / سجاد',
    'تنظيف مطبخ ومجاري',
  ],
  'فحص وتشغيل': [
    'فحص نظام حريق / FM-200',
    'فحص إنارة / كهرباء',
    'تشغيل وتجربة معدات',
  ],
  'تأمين موقع': [
    'إغلاق ممر / منطقة',
    'تركيب حواجز ولوحات',
    'إزالة مخلفات وتأمين',
  ],
};

export interface ActiveWorkStatusMeta {
  value: ActiveWorkStatus;
  labelAr: string;
  shortLabelAr: string;
  buttonLabelAr: string;
  badgeClass: string;
  buttonActiveClass: string;
  buttonIdleClass: string;
  dotClass: string;
  presetReasons: readonly string[];
}

export const ACTIVE_WORK_STATUS_META: Record<
  ActiveWorkStatus,
  ActiveWorkStatusMeta
> = {
  in_progress: {
    value: 'in_progress',
    labelAr: 'جاري العمل',
    shortLabelAr: 'جاري العمل',
    buttonLabelAr: 'جاري العمل',
    badgeClass: 'bg-[#EEFBF2] text-[#15803D] border-[#86EFAC]',
    buttonActiveClass:
      'bg-[#15803D] text-white border-[#15803D] shadow-xs',
    buttonIdleClass:
      'bg-white text-[#15803D] border-[#BBF7D0] hover:bg-[#EEFBF2]',
    dotClass: 'bg-[#15803D]',
    presetReasons: [
      'تم استئناف العمل',
      'العمل مستمر بشكل آمن',
      'تم التشييك — لا توجد مخاطر',
    ],
  },
  paused: {
    value: 'paused',
    labelAr: 'متوقف مؤقتاً',
    shortLabelAr: 'متوقف مؤقتاً',
    buttonLabelAr: 'متوقف مؤقتاً',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    buttonActiveClass:
      'bg-amber-600 text-white border-amber-600 shadow-xs',
    buttonIdleClass:
      'bg-white text-amber-800 border-amber-300 hover:bg-amber-50',
    dotClass: 'bg-amber-500',
    presetReasons: [
      'توقف مؤقت — بانتظار مواد/مقاول',
      'توقف مؤقت — ملاحظة سلامة',
      'توقف — بأمر المشرف أو الإدارة',
      'توقف لوقت الصلاة',
      'استراحة الفريق',
      'بانتظار موافقة',
      'سيستكمل بالوردية القادمة',
    ],
  },
  completed: {
    value: 'completed',
    labelAr: 'مكتمل — الموقع آمن',
    shortLabelAr: 'مكتمل',
    buttonLabelAr: 'مكتمل — الموقع آمن',
    badgeClass: 'bg-[#E6ECE7] text-[#3B443B] border-[#C4CFC5]',
    buttonActiveClass:
      'bg-[#47524A] text-white border-[#47524A] shadow-xs',
    buttonIdleClass:
      'bg-white text-[#47524A] border-[#CBD5CC] hover:bg-[#F4F6F4]',
    dotClass: 'bg-[#47524A]',
    presetReasons: [
      'اكتمل العمل والموقع نظيف',
      'تمت إزالة المعدات والمخلفات',
      'الموقع آمن وخالٍ من المخاطر',
      'إغلاق — سجل مكرر لنفس العمل',
      'إيقاف/إلغاء — لم يعد العمل قائماً',
    ],
  },
  cancelled: {
    value: 'cancelled',
    labelAr: 'ملغى / مكرر',
    shortLabelAr: 'ملغى / مكرر',
    buttonLabelAr: 'إلغاء',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-300',
    buttonActiveClass: 'bg-rose-700 text-white border-rose-700 shadow-xs',
    buttonIdleClass:
      'bg-rose-50/70 text-rose-800 border-rose-200 hover:bg-rose-100',
    dotClass: 'bg-rose-600',
    presetReasons: [
      'سجل مكرر لنفس العمل',
      'أُدخل بالخطأ',
      'تم إيقاف العمل نهائياً',
    ],
  },
};

export function isOpenActiveWork(
  work: Pick<ActiveWorkRecord, 'status'> | null | undefined
): boolean {
  return work?.status === 'in_progress' || work?.status === 'paused';
}

export function isClosedOrCancelledActiveWork(
  work: Pick<ActiveWorkRecord, 'status'> | null | undefined
): boolean {
  return work?.status === 'completed' || work?.status === 'cancelled';
}

export function getActiveWorkStatusLabel(status: ActiveWorkStatus): string {
  return ACTIVE_WORK_STATUS_META[status]?.labelAr || 'جاري العمل';
}

export function formatActiveWorkLocation(
  floor: string,
  zone?: string
): string {
  const cleanFloor = String(floor || '').trim();
  const cleanZone = String(zone || '').trim();
  const floorLabel = cleanFloor ? `الطابق ${cleanFloor}` : 'غير محدد';
  return cleanZone ? `${floorLabel} — ${cleanZone}` : floorLabel;
}

export function toActiveWorkHandoverSnapshot(
  work: ActiveWorkRecord
): ActiveWorkHandoverSnapshot {
  const lastEntry =
    Array.isArray(work.timeline) && work.timeline.length > 0
      ? work.timeline[work.timeline.length - 1]
      : undefined;
  return {
    id: work.id,
    floor: work.floor,
    zone: work.zone || undefined,
    workType: work.workType,
    workDetail: work.workDetail,
    status: work.status,
    lastUpdatedByName: sanitizeArabicPersonName(
      lastEntry?.byName || work.lastUpdatedByName || work.createdByName
    ),
    lastUpdatedAt: lastEntry?.at || work.updatedAt || work.createdAt,
    lastReason: lastEntry?.reason || undefined,
  };
}

export function formatActiveWorkHandoverSummaryLine(
  item: ActiveWorkHandoverSnapshot
): string {
  const loc = formatActiveWorkLocation(item.floor, item.zone);
  const statusAr = getActiveWorkStatusLabel(item.status);
  const updater = sanitizeArabicPersonName(item.lastUpdatedByName);
  const timeStr = item.lastUpdatedAt
    ? formatMakkahTimestamp(item.lastUpdatedAt, true)
    : '';
  return `${loc} | ${item.workType} (${item.workDetail}) — ${statusAr} • آخر تحديث: ${updater}${timeStr ? ` (${timeStr})` : ''}`;
}

export function generateActiveWorkRefId(nowDate: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(nowDate);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const ymd = `${get('year')}${get('month')}${get('day')}`;
  const hms = `${get('hour')}${get('minute')}${get('second')}`;
  const rand = Math.floor(10 + Math.random() * 90);
  return `WRK-${ymd}-${hms}${rand}`;
}

/**
 * Exact 3-line Arabic WhatsApp share caption for Active Works ("الأعمال الجارية").
 */
export function buildActiveWorkWhatsAppText(work: ActiveWorkRecord): string {
  const floorLabel = work.zone
    ? `الطابق ${work.floor} (${work.zone})`
    : `الطابق ${work.floor}`;
  const statusLabel = getActiveWorkStatusLabel(work.status);
  const actorName = sanitizeArabicPersonName(
    work.lastUpdatedByName || work.createdByName
  );
  const detailPart = work.workDetail ? `${work.workType} (${work.workDetail})` : work.workType;
  return [
    `*الأعمال الجارية* | ${work.id}`,
    `${floorLabel} — ${detailPart}`,
    `بواسطة: ${actorName} – ${statusLabel}`,
  ].join('\n');
}
