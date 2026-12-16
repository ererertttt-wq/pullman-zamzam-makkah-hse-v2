import { localizeAreaLabel, localizeZoneLabel } from '../i18n';
import type {
  ExecutingPartyKey,
  FireSystemComponentKey,
  Language,
  ReportReceiverKey,
  UnifiedActionStatus,
  UnifiedWorkflowTrack,
} from '../types';

export interface BilingualOption<T extends string> {
  key: T;
  ar: string;
  en: string;
  descAr?: string;
  descEn?: string;
}

export const WORKFLOW_TRACK_OPTIONS: BilingualOption<UnifiedWorkflowTrack>[] = [
  {
    key: 'report_issue',
    ar: 'بلاغ عطل / خلل في نظام الحريق',
    en: 'بلاغ عطل / خلل في نظام الحريق',
    descAr: 'رصد عطل أو خلل في قطعة محددة بنظام الإنذار أو الإطفاء',
    descEn: 'رصد عطل أو خلل في قطعة محددة بنظام الإنذار أو الإطفاء',
  },
  {
    key: 'inspection_status',
    ar: 'بلاغ عن حالة إجراء جولة تفتيشية',
    en: 'بلاغ عن حالة إجراء جولة تفتيشية',
    descAr: 'توثيق حالة تنفيذ جولة تفتيشية أو متابعة ملاحظاتها الميدانية',
    descEn: 'توثيق حالة تنفيذ جولة تفتيشية أو متابعة ملاحظاتها الميدانية',
  },
  {
    key: 'fire_maintenance',
    ar: 'صيانة نظام الحريق',
    en: 'صيانة نظام الحريق',
    descAr: 'أعمال الصيانة الوقائية والإصلاح الدورية لأنظمة مكافحة والإنذار من الحريق',
    descEn: 'أعمال الصيانة الوقائية والإصلاح الدورية لأنظمة مكافحة والإنذار من الحريق',
  },
];

export const FIRE_SYSTEM_COMPONENTS: BilingualOption<FireSystemComponentKey>[] = [
  { key: 'smoke_detector', ar: 'كاشف دخان', en: 'كاشف دخان' },
  { key: 'alarm_bell', ar: 'جرس / صافرة إنذار الحريق', en: 'جرس / صافرة إنذار الحريق' },
  { key: 'fire_sprinklers', ar: 'مرش إطفاء', en: 'مرش إطفاء' },
  { key: 'manual_call_point', ar: 'كاسر زجاجي لإنذار الحريق', en: 'كاسر زجاجي لإنذار الحريق' },
  { key: 'fire_alarm_panel', ar: 'لوحة التحكم بالحريق', en: 'لوحة التحكم بالحريق' },
  { key: 'fire_extinguisher', ar: 'طفاية حريق', en: 'طفاية حريق' },
  { key: 'fire_hose_reel', ar: 'خزانة وخرطوم حريق', en: 'خزانة وخرطوم حريق' },
  { key: 'fire_door', ar: 'باب طوارئ مقاوم للحريق', en: 'باب طوارئ مقاوم للحريق' },
  { key: 'emergency_lighting', ar: 'إضاءة الطوارئ ولوحات الخروج (EXIT)', en: 'إضاءة الطوارئ ولوحات الخروج (EXIT)' },
  { key: 'other_component', ar: 'قطعة أخرى في نظام الحريق', en: 'قطعة أخرى في نظام الحريق' },
];

export const FIRE_MAINTENANCE_EQUIPMENT_OPTIONS: Array<{
  key: FireSystemComponentKey;
  ar: string;
}> = [
  { key: 'smoke_detector', ar: 'كاشف دخان' },
  { key: 'alarm_bell', ar: 'جرس / صافرة إنذار الحريق' },
  { key: 'fire_sprinklers', ar: 'مرش إطفاء' },
  { key: 'manual_call_point', ar: 'كاسر زجاجي لإنذار الحريق' },
  { key: 'fire_alarm_panel', ar: 'لوحة التحكم بالحريق' },
  { key: 'fire_extinguisher', ar: 'طفاية حريق' },
  { key: 'fire_hose_reel', ar: 'خزانة وخرطوم حريق' },
];

export const REPORT_RECEIVER_OPTIONS: BilingualOption<ReportReceiverKey>[] = [
  { key: 'al_burj', ar: 'شركة البرج', en: 'شركة البرج' },
  { key: 'fire_department', ar: 'قسم الحريق', en: 'قسم الحريق' },
  { key: 'maintenance', ar: 'الهندسة والصيانة', en: 'الهندسة والصيانة' },
  { key: 'housekeeping', ar: 'الإشراف الداخلي', en: 'الإشراف الداخلي' },
  { key: 'safety', ar: 'السلامة', en: 'السلامة' },
];

export const EXECUTING_PARTY_OPTIONS: BilingualOption<ExecutingPartyKey>[] = [
  {
    key: 'al_burj_company',
    ar: 'شركة البرج',
    en: 'شركة البرج',
    descAr: 'المقاول المختص بأنظمة الإنذار ومكافحة الحريق',
    descEn: 'المقاول المختص بأنظمة الإنذار ومكافحة الحريق',
  },
  {
    key: 'fire_department',
    ar: 'قسم الحريق',
    en: 'قسم الحريق',
    descAr: 'فريق الإطفاء ومتابعة أنظمة مكافحة الحريق',
    descEn: 'فريق الإطفاء ومتابعة أنظمة مكافحة الحريق',
  },
  {
    key: 'hotel_maintenance',
    ar: 'الهندسة والصيانة',
    en: 'الهندسة والصيانة',
    descAr: 'إدارة الهندسة والصيانة الداخلية للفندق',
    descEn: 'إدارة الهندسة والصيانة الداخلية للفندق',
  },
  {
    key: 'housekeeping',
    ar: 'الإشراف الداخلي',
    en: 'الإشراف الداخلي',
    descAr: 'إدارة الإشراف الداخلي للغرف والممرات',
    descEn: 'إدارة الإشراف الداخلي للغرف والممرات',
  },
  {
    key: 'saudi_services',
    ar: 'سعودي سيرفس',
    en: 'سعودي سيرفس',
    descAr: 'الشركة المختصة بأعمال الصيانة والتشغيل',
    descEn: 'الشركة المختصة بأعمال الصيانة والتشغيل',
  },
];

export const REPORT_EXECUTING_PARTIES: Array<{
  key: ExecutingPartyKey;
  ar: string;
}> = [
  { key: 'al_burj_company', ar: 'شركة البرج' },
  { key: 'fire_department', ar: 'قسم الحريق' },
  { key: 'hotel_maintenance', ar: 'الهندسة والصيانة' },
  { key: 'housekeeping', ar: 'الإشراف الداخلي' },
];

export const FIRE_CONTRACTOR_OPTIONS: Array<{
  key: ExecutingPartyKey;
  ar: string;
  descAr: string;
}> = [
  {
    key: 'al_burj_company',
    ar: 'شركة البرج',
    descAr: 'المقاول المختص بأنظمة الإنذار ومكافحة الحريق',
  },
  {
    key: 'fire_department',
    ar: 'قسم الحريق',
    descAr: 'فريق الإطفاء ومتابعة أنظمة الحريق',
  },
  {
    key: 'hotel_maintenance',
    ar: 'الهندسة والصيانة',
    descAr: 'إدارة الهندسة والصيانة الداخلية للفندق',
  },
  {
    key: 'housekeeping',
    ar: 'الإشراف الداخلي',
    descAr: 'إدارة الإشراف الداخلي للغرف والممرات',
  },
];

export const REPORT_ACTION_STATUS_OPTIONS: Array<{
  key: UnifiedActionStatus;
  ar: string;
}> = [
  { key: 'open', ar: 'مفتوح' },
  { key: 'in_progress', ar: 'قيد التنفيذ' },
  { key: 'resolved', ar: 'تم الإصلاح' },
];

export const ACTION_STATUS_OPTIONS: BilingualOption<UnifiedActionStatus>[] = [
  {
    key: 'open',
    ar: 'مفتوح',
    en: 'مفتوح',
    descAr: 'البلاغ مفتوح وبانتظار مباشرة الجهة المنفذة',
    descEn: 'البلاغ مفتوح وبانتظار مباشرة الجهة المنفذة',
  },
  {
    key: 'in_progress',
    ar: 'قيد التنفيذ',
    en: 'قيد التنفيذ',
    descAr: 'جاري العمل والمتابعة الميدانية حالياً',
    descEn: 'جاري العمل والمتابعة الميدانية حالياً',
  },
  {
    key: 'resolved',
    ar: 'تم الإصلاح',
    en: 'تم الإصلاح',
    descAr: 'تم استكمال الإصلاح وإغلاق الملاحظة',
    descEn: 'تم استكمال الإصلاح وإغلاق الملاحظة',
  },
  {
    key: 'repair',
    ar: 'إصلاح',
    en: 'إصلاح',
    descAr: 'توجيه فوري للجهة المنفذة لمباشرة الإصلاح',
    descEn: 'توجيه فوري للجهة المنفذة لمباشرة الإصلاح',
  },
  {
    key: 'follow_up',
    ar: 'متابعة',
    en: 'متابعة',
    descAr: 'توجيه رسمي للجهة المنفذة لمتابعة الحالة وتحديث المستجدات',
    descEn: 'توجيه رسمي للجهة المنفذة لمتابعة الحالة وتحديث المستجدات',
  },
];

export function getWorkflowTrackLabel(
  track: UnifiedWorkflowTrack | undefined,
  lang: Language = 'ar'
): string {
  const found = WORKFLOW_TRACK_OPTIONS.find((item) => item.key === track);
  if (!found) return '—';
  return lang === 'ar' ? found.ar : found.en;
}

export function getFireComponentLabel(
  component: FireSystemComponentKey | undefined,
  otherText?: string,
  lang: Language = 'ar'
): string {
  if (!component) {
    return 'نظام الحريق العام';
  }
  if (component === 'other_component' && otherText?.trim()) {
    return otherText.trim();
  }
  const found = FIRE_SYSTEM_COMPONENTS.find((item) => item.key === component);
  if (!found) {
    return component === 'fire_pumps_valves' ? 'نظام الحريق العام' : component;
  }
  return lang === 'ar' ? found.ar : found.en;
}

export function getReportReceiverLabel(
  receiver: ReportReceiverKey | undefined,
  lang: Language = 'ar'
): string {
  const found = REPORT_RECEIVER_OPTIONS.find((item) => item.key === receiver);
  if (!found) return '—';
  return lang === 'ar' ? found.ar : found.en;
}

export function getExecutingPartyLabel(
  party: ExecutingPartyKey | undefined,
  lang: Language = 'ar'
): string {
  const found = EXECUTING_PARTY_OPTIONS.find((item) => item.key === party);
  if (!found) return '—';
  return lang === 'ar' ? found.ar : found.en;
}

export function getActionStatusLabel(
  status: UnifiedActionStatus | undefined,
  lang: Language = 'ar'
): string {
  const found = ACTION_STATUS_OPTIONS.find((item) => item.key === status);
  if (!found) return '—';
  return lang === 'ar' ? found.ar : found.en;
}

export interface AutomatedDispatchParams {
  sourceSection: 'reports' | 'inspections';
  referenceId?: string;
  workflowTrack: UnifiedWorkflowTrack;
  fireComponent?: FireSystemComponentKey;
  fireComponentOther?: string;
  reportReceiver: ReportReceiverKey;
  executingParty: ExecutingPartyKey;
  actionStatus: UnifiedActionStatus;
  floor: string;
  locationZone?: string;
  area?: string;
  formattedLocation?: string;
  issuerName?: string;
  issuerRoleAr?: string;
  timestampIso?: string;
}

function formatMakkahDispatchDateTime(timestampIso?: string): string {
  const dateObj = timestampIso ? new Date(timestampIso) : new Date();
  const safeDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(safeDate);
    const get = (type: string) =>
      parts.find((p) => p.type === type)?.value || '00';
    const hh = get('hour') === '24' ? '00' : get('hour');
    return `${get('year')}-${get('month')}-${get('day')} | ${hh}:${get('minute')}`;
  } catch {
    const makkah = new Date(safeDate.getTime() + 3 * 60 * 60 * 1000);
    const yyyy = makkah.getUTCFullYear();
    const mm = String(makkah.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(makkah.getUTCDate()).padStart(2, '0');
    const hh = String(makkah.getUTCHours()).padStart(2, '0');
    const min = String(makkah.getUTCMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} | ${hh}:${min}`;
  }
}

export interface ResolvedReportCardMetadata {
  mainTrackAr: string;
  mainTrackEn: string;
  subCategoryAr: string;
  reportTrackDisplayAr: string;
  reportTrackDisplayEn: string;
  moduleTitleAr: string;
  moduleTitleEn: string;
  receivedViaAr: string;
  receivedViaEn: string;
  responsibleDeptAr: string;
  responsibleDeptEn: string;
  isFireRelated: boolean;
  fireComponentDisplayAr: string;
  fireComponentDisplayEn: string;
}

function extractStructuredNoteValue(
  notes: string | undefined,
  labels: string[]
): string {
  if (!notes) return '';
  const lines = notes.split(/\r?\n/);
  for (const rawLine of lines) {
    const cleaned = rawLine
      .replace(/^[\s•▪▫*\-–—]+/, '')
      .trim();
    if (!cleaned) continue;
    for (const label of labels) {
      if (cleaned.startsWith(`${label}:`)) {
        const val = cleaned.slice(label.length + 1).trim();
        if (val && val !== '—' && val !== '-') return val;
      }
    }
  }
  return '';
}

function isLikelyLocationSegment(segment: string): boolean {
  const s = segment.trim();
  return /^(الدور|الطابق|طابق|غرفة|مخرج|جناح|برج|المصاعد|البهو|المطعم|Floor|Room)/i.test(
    s
  );
}

/**
 * Dynamically resolves the authoritative Arabic/English Main Track, Sub-Category,
 * official card header title, reporting channel (`جهة التلقي / الرصد`), and
 * responsible department (`الجهة المسؤولة`) for any `HseReport` (Field Incident,
 * Detailed/Follow-up Report, or Floor Inspection) with ZERO hardcoded fire fallbacks.
 */
export function resolveReportCardMetadata(report: {
  id?: string;
  title?: string;
  notes?: string;
  category?: 'incident' | 'inspection' | 'report';
  workflowTrack?: UnifiedWorkflowTrack;
  fireComponent?: FireSystemComponentKey;
  fireComponentOther?: string;
  reportReceiver?: ReportReceiverKey;
  executingParty?: ExecutingPartyKey;
  investigationData?: { incidentCategory?: string; responsibleDepartment?: string };
}): ResolvedReportCardMetadata {
  const notes = report.notes || '';
  const title = (report.title || '').trim();
  const titleSegments = title
    .split(/\s*[—–]\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  const parsedMainType = extractStructuredNoteValue(notes, [
    'نوع البلاغ',
    'نوع التقرير',
    'المسار الرئيسي',
    'مسار البلاغ',
  ]);
  const parsedSubCategory = extractStructuredNoteValue(notes, [
    'تصنيف الملاحظة',
    'التصنيف الفرعي',
    'الفئة الفرعية',
  ]);
  const parsedFireComponentNote = extractStructuredNoteValue(notes, [
    'القطعة / النظام',
    'القطعة/النظام',
    'النظام',
  ]);
  const parsedResponsibleDept =
    report.investigationData?.responsibleDepartment ||
    extractStructuredNoteValue(notes, [
      'الجهة المسؤولة',
      'الجهة المنفذة',
      'القسم المسؤول',
    ]);
  const parsedReceivedVia = extractStructuredNoteValue(notes, [
    'جهة التلقي / الرصد',
    'جهة التلقي',
    'مصدر البلاغ',
    'طريقة الرصد',
  ]);

  const isInvestigation =
    Boolean(report.investigationData) ||
    (report.id || '').toUpperCase().startsWith('INV-');

  const isInspection =
    !isInvestigation &&
    (report.category === 'inspection' ||
      report.workflowTrack === 'inspection_status' ||
      (report.id || '').startsWith('INSP-'));

  // 1. Resolve exact Main Track without hardcoded fire fallbacks
  let mainTrackAr = '';
  if (isInvestigation) {
    mainTrackAr = 'تقرير التحقيق في الحادث';
  } else if (isInspection) {
    mainTrackAr = parsedMainType || 'جولة تفتيش سلامة الطوابق';
  } else if (parsedMainType) {
    mainTrackAr = parsedMainType;
  } else if (titleSegments.length > 0 && !isLikelyLocationSegment(titleSegments[0])) {
    mainTrackAr = titleSegments[0];
  } else if (report.category === 'report') {
    mainTrackAr = 'تقرير متابعة وأعمال السلامة';
  } else if (report.workflowTrack === 'fire_maintenance') {
    mainTrackAr = 'أعمال صيانة أنظمة السلامة';
  } else if (
    report.fireComponent ||
    /حريق|إنذار|مرش|طفاي|كاشف|خرطوم|لوحة التحكم|FACP/i.test(`${title} ${notes}`)
  ) {
    mainTrackAr = 'أعطال في نظام حريق';
  } else {
    mainTrackAr = 'بلاغ ميداني — إدارة السلامة';
  }

  // 2. Resolve exact Sub-Category
  let subCategoryAr = parsedSubCategory;
  if (!subCategoryAr && parsedFireComponentNote) {
    subCategoryAr = parsedFireComponentNote;
  }
  if (
    !subCategoryAr &&
    titleSegments.length >= 2 &&
    !isLikelyLocationSegment(titleSegments[1]) &&
    titleSegments[1] !== mainTrackAr
  ) {
    subCategoryAr = titleSegments[1];
  }
  if (!subCategoryAr && report.fireComponent) {
    const fcLabel = getFireComponentLabel(
      report.fireComponent,
      report.fireComponentOther,
      'ar'
    );
    if (fcLabel && fcLabel !== '—') {
      subCategoryAr = fcLabel;
    }
  }
  if (subCategoryAr === mainTrackAr) {
    subCategoryAr = '';
  }

  // 3. Determine whether this report is genuinely fire-system related
  const fireRegex =
    /حريق|إنذار|مرش|طفاي|كاشف|كاسر|خرطوم|مضخ|لوحة التحكم|FACP|مخرج طوارئ/i;
  const isFireRelated =
    !isInspection &&
    (Boolean(report.fireComponent) ||
      Boolean(parsedFireComponentNote) ||
      fireRegex.test(`${mainTrackAr} ${subCategoryAr}`));

  const fireComponentDisplayAr = isFireRelated
    ? parsedFireComponentNote ||
      (report.fireComponent
        ? getFireComponentLabel(
            report.fireComponent,
            report.fireComponentOther,
            'ar'
          )
        : '')
    : '';
  const fireComponentDisplayEn = isFireRelated
    ? report.fireComponent
      ? getFireComponentLabel(
          report.fireComponent,
          report.fireComponentOther,
          'en'
        )
      : fireComponentDisplayAr
    : '';

  // 4. Combined Report Track display (`مسار البلاغ`)
  const reportTrackDisplayAr =
    subCategoryAr && !mainTrackAr.includes(subCategoryAr)
      ? `${mainTrackAr} — ${subCategoryAr}`
      : mainTrackAr;

  const mainTrackEn = isInspection
    ? 'Floor Safety Inspection Tour'
    : report.category === 'report'
      ? 'Safety Follow-Up & Detailed Report'
      : isFireRelated
        ? 'Fire Safety System Fault / Maintenance'
        : 'Field Safety Observation & Report';
  const reportTrackDisplayEn = subCategoryAr
    ? `${mainTrackEn} — ${subCategoryAr}`
    : mainTrackEn;

  // 5. Dynamic Official Card Header Title (`moduleTitleAr` / `moduleTitleEn`)
  let moduleTitleAr = mainTrackAr;
  if (isInspection) {
    moduleTitleAr = 'تقرير جولة تفتيش سلامة الطوابق';
  } else if (!/^(بلاغ|تقرير|حالة|جولة|مخالفة|متابعة|أعطال|واقعة|تسرب)/i.test(mainTrackAr)) {
    moduleTitleAr =
      report.category === 'report'
        ? `تقرير ${mainTrackAr}`
        : `بلاغ ${mainTrackAr}`;
  }
  const moduleTitleEn = isInspection
    ? 'FLOOR SAFETY INSPECTION REPORT'
    : report.category === 'report'
      ? 'DETAILED SAFETY & FOLLOW-UP REPORT'
      : isFireRelated
        ? 'FIRE SAFETY SYSTEM INCIDENT REPORT'
        : 'FIELD SAFETY INCIDENT REPORT';

  // 6. Authoritative Responsible Department (`الجهة المسؤولة`) — identical in header, status tile, and lower details
  const fallbackExecutorAr = report.executingParty
    ? getExecutingPartyLabel(report.executingParty, 'ar')
    : '';
  const responsibleDeptAr =
    parsedResponsibleDept ||
    (fallbackExecutorAr && fallbackExecutorAr !== '—'
      ? fallbackExecutorAr
      : 'إدارة السلامة والصحة المهنية');
  const fallbackExecutorEn = report.executingParty
    ? getExecutingPartyLabel(report.executingParty, 'en')
    : '';
  const responsibleDeptEn =
    fallbackExecutorEn && fallbackExecutorEn !== '—'
      ? fallbackExecutorEn
      : responsibleDeptAr;

  // 7. Strictly Separated Reporting Channel (`جهة التلقي / الرصد`) — NEVER confused with Responsible Dept
  const isLegacyMirroredReceiver =
    (report.reportReceiver === 'maintenance' &&
      report.executingParty === 'hotel_maintenance') ||
    (report.reportReceiver === 'al_burj' &&
      report.executingParty === 'al_burj_company') ||
    (report.reportReceiver === 'housekeeping' &&
      report.executingParty === 'housekeeping');

  let receivedViaAr = parsedReceivedVia;
  if (!receivedViaAr) {
    if (
      !report.reportReceiver ||
      report.reportReceiver === 'safety' ||
      isLegacyMirroredReceiver
    ) {
      receivedViaAr = isInspection
        ? 'جولة تفتيش ميدانية — إدارة السلامة'
        : 'رصد ميداني — إدارة السلامة';
    } else {
      const recLabel = getReportReceiverLabel(report.reportReceiver, 'ar');
      receivedViaAr =
        recLabel && recLabel !== '—'
          ? recLabel
          : 'رصد ميداني — إدارة السلامة';
    }
  }
  const receivedViaEn =
    !report.reportReceiver ||
    report.reportReceiver === 'safety' ||
    isLegacyMirroredReceiver
      ? isInspection
        ? 'Field Safety Inspection — HSE Dept.'
        : 'Field Observation — HSE Dept.'
      : getReportReceiverLabel(report.reportReceiver, 'en');

  return {
    mainTrackAr,
    mainTrackEn,
    subCategoryAr,
    reportTrackDisplayAr,
    reportTrackDisplayEn,
    moduleTitleAr,
    moduleTitleEn,
    receivedViaAr,
    receivedViaEn,
    responsibleDeptAr,
    responsibleDeptEn,
    isFireRelated,
    fireComponentDisplayAr,
    fireComponentDisplayEn,
  };
}

function sanitizePureArabicArea(rawArea?: string): string {
  if (!rawArea) return '';
  return localizeAreaLabel('ar', rawArea)
    .replace(/\s*\((?!EXIT\))[A-Za-z0-9\s/&_-]+\)/g, '')
    .trim();
}

/**
 * Generates the fixed, standardized, 100% pure Arabic contractor dispatch notice
 * addressed directly to the selected executing party.
 */
export function buildAutomatedBilingualDispatchMessage(
  params: AutomatedDispatchParams & {
    customTrackLabelAr?: string;
    customExecutorLabelAr?: string;
    customSubCategoryAr?: string;
  }
): string {
  const sectionAr =
    params.sourceSection === 'inspections'
      ? 'جولات تفتيش الطوابق'
      : 'كتابة التقارير والبلاغات';

  const trackAr =
    params.customTrackLabelAr?.trim() ||
    getWorkflowTrackLabel(params.workflowTrack, 'ar');

  const componentAr = (
    params.customSubCategoryAr?.trim() ||
    getFireComponentLabel(
      params.fireComponent,
      params.fireComponentOther,
      'ar'
    )
  )
    .replace(/\s*\((?!EXIT\))[A-Za-z0-9\s/&_-]+\)/g, '')
    .trim();

  const executorAr =
    params.customExecutorLabelAr?.trim() ||
    getExecutingPartyLabel(params.executingParty, 'ar');
  const actionAr = getActionStatusLabel(params.actionStatus, 'ar');

  const zoneAr = params.locationZone
    ? localizeZoneLabel('ar', params.locationZone)
    : '';
  const areaAr = sanitizePureArabicArea(params.area);

  const locationAr =
    params.formattedLocation?.trim() ||
    [`الدور ${params.floor}`, zoneAr ? `(${zoneAr})` : '', areaAr ? `— ${areaAr}` : '']
      .filter(Boolean)
      .join(' ');

  const dateStr = formatMakkahDispatchDateTime(params.timestampIso);

  const cleanIssuerName = (params.issuerName || '')
    .split('|')[0]
    .trim();
  const cleanIssuerRole = (params.issuerRoleAr || '')
    .split('|')[0]
    .trim();
  const issuerLine = cleanIssuerName
    ? cleanIssuerRole
      ? `• مصدر التوجيه: ${cleanIssuerName} (${cleanIssuerRole})`
      : `• مصدر التوجيه: ${cleanIssuerName}`
    : '';

  const subjectAr = componentAr && componentAr !== '—' ? componentAr : trackAr;

  const directiveBodyAr =
    params.workflowTrack === 'inspection_status'
      ? `السادة / ${executorAr} المحترمين، نُفيدكم بحالة الجولة التفتيشية في الموقع الموضح أعلاه (${locationAr})، ونأمل المتابعة وموافاة إدارة السلامة والصحة المهنية بالمستجدات.`
      : params.actionStatus === 'resolved'
        ? `السادة / ${executorAr} المحترمين، تم توثيق إتمام الإجراء لـ (${subjectAr}) في الموقع الموضح أعلاه (${locationAr}) لدى إدارة السلامة والصحة المهنية.`
        : `السادة / ${executorAr} المحترمين، نأمل سرعة المباشرة والعمل على (${subjectAr}) في الموقع الموضح أعلاه (${locationAr})، وموافاة إدارة السلامة والصحة المهنية فور الإنجاز.`;

  const lines: string[] = [
    'فندق بولمان زمزم مكة',
    'إدارة السلامة والصحة المهنية',
    '━━━━━━━━━━━━━━━━━━━━',
    'إشعار توجيه رسمي آلي',
    '',
    `• مسار البلاغ: ${trackAr}`,
    `• الجهة المسؤولة: ${executorAr}`,
    `• حالة الإجراء: ${actionAr}`,
    ...(params.workflowTrack !== 'inspection_status' &&
    componentAr &&
    componentAr !== '—'
      ? [`• التصنيف / البند: ${componentAr}`]
      : []),
    `• القسم: ${sectionAr}`,
    ...(params.referenceId ? [`• الرقم المرجعي: ${params.referenceId}`] : []),
    `• الموقع: ${locationAr}`,
    `• التاريخ والوقت: ${dateStr}`,
    ...(issuerLine ? [issuerLine] : []),
    '',
    'النص الرسمي الموحد:',
    directiveBodyAr,
    '━━━━━━━━━━━━━━━━━━━━',
    'رسالة موحدة صادرة إلكترونياً',
  ];

  return lines.join('\n');
}
