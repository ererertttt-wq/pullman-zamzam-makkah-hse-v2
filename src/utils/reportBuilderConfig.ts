import { DAILY_INSPECTION_CHECKLIST_ITEMS } from '../constants';
import type {
  CustomDailyChecklistItem,
  CustomFireComponentOption,
  CustomImmediateActionOption,
  CustomObservationCategoryOption,
  CustomReportTypeOption,
  CustomResponsibleDeptOption,
  ExecutingPartyKey,
  FireSystemComponentKey,
  ReportBuilderConfig,
  ReportCategory,
  ReportReceiverKey,
  UnifiedActionStatus,
  UnifiedWorkflowTrack,
} from '../types';

export const REPORT_BUILDER_CONFIG_STORAGE_KEY =
  'pullman_hse_report_builder_config_v2';

export const CURRENT_REPORT_BUILDER_CONFIG_VERSION = 6;

export interface StaticReportTrackDefinition {
  id: 'inc' | 'rpt' | 'dly' | 'inv';
  prefix: 'INC-' | 'RPT-' | 'DLY-' | 'INV-';
  labelAr: string;
  descriptionAr: string;
}

/**
 * Clean, static, code-defined report tracks (zero Firestore form_templates overhead):
 * 1) البلاغات الميدانية (INC-)
 * 2) التقارير التفصيلية (RPT-)
 * 3) التقارير اليومية والورديات (DLY-)
 * 4) تقرير التحقيق في الحادث (INV-) — حصري للمشرفين ومدير السلامة فقط
 */
export const STATIC_REPORT_TRACKS: readonly StaticReportTrackDefinition[] = [
  {
    id: 'inc',
    prefix: 'INC-',
    labelAr: 'البلاغات الميدانية',
    descriptionAr:
      'البلاغات الميدانية السريعة (مخالفات السلامة، أعطال نظام الحريق، تسرب المياه، الوقائع الميدانية، متابعة الصيانة والسلامة)',
  },
  {
    id: 'rpt',
    prefix: 'RPT-',
    labelAr: 'التقارير التفصيلية',
    descriptionAr:
      'التقارير التفصيلية الميدانية وتقارير متابعة الأعمال والإجراءات التصحيحية المعتمدة',
  },
  {
    id: 'dly',
    prefix: 'DLY-',
    labelAr: 'التقارير اليومية والورديات',
    descriptionAr:
      'تقرير العمليات اليومية الشامل وتجميع الورديات (الصباحية / المسائية / الليلية)',
  },
  {
    id: 'inv',
    prefix: 'INV-',
    labelAr: 'تقرير التحقيق في الحادث',
    descriptionAr:
      'تقرير التحقيق الرسمي في الحوادث والإصابات وتلفيات المنشأة (حصري لمشرفي الورديات ومدير السلامة فقط)',
  },
] as const;

const LOCAL_INV_SEQ_KEY = 'pullman_hse_inv_seq_v1';

/**
 * Allocates a sequential INV-YYYY-XXXX reference locally (zero extra Firestore writes).
 */
export function allocateLocalInvestigationId(
  existingIds: string[],
  makkahYear: string
): string {
  const safeYear = /^\d{4}$/.test(makkahYear)
    ? makkahYear
    : String(new Date().getFullYear());
  const re = new RegExp(`^INV-${safeYear}-(\\d+)$`, 'i');
  let maxSeq = 0;

  for (const id of existingIds) {
    const m = re.exec((id || '').trim());
    if (m) {
      const parsed = Number.parseInt(m[1], 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const storedRaw = window.localStorage.getItem(`${LOCAL_INV_SEQ_KEY}_${safeYear}`);
      const storedSeq = storedRaw ? Number.parseInt(storedRaw, 10) : 0;
      if (Number.isFinite(storedSeq) && storedSeq > maxSeq) {
        maxSeq = storedSeq;
      }
      const nextSeq = maxSeq + 1;
      window.localStorage.setItem(`${LOCAL_INV_SEQ_KEY}_${safeYear}`, String(nextSeq));
      return `INV-${safeYear}-${String(nextSeq).padStart(4, '0')}`;
    }
  } catch {
    // Fall back to existingIds sequence
  }

  return `INV-${safeYear}-${String(maxSeq + 1).padStart(4, '0')}`;
}

export const RESOLVED_FIX_ACTION_LABEL = 'تم إصلاح الملاحظة';

function normalizeArabicMatch(text?: string): string {
  return (text || '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSafetyFollowupReportType(
  typeKey?: string,
  labelAr?: string
): boolean {
  if (typeKey === 'safety_followup') return true;
  const norm = normalizeArabicMatch(labelAr);
  return (
    norm.includes('متابعه اعمال السلامه') ||
    (norm.includes('متابعه') && norm.includes('السلامه'))
  );
}

export function isFirstAidCategory(
  categoryId?: string,
  labelAr?: string
): boolean {
  if (categoryId === 'first_aid_kits') return true;
  const norm = normalizeArabicMatch(labelAr);
  return (
    norm.includes('صناديق الاسعافات') || norm.includes('الاسعافات الاوليه')
  );
}

export const DEFAULT_DAILY_CHECKLIST_ITEMS: CustomDailyChecklistItem[] =
  DAILY_INSPECTION_CHECKLIST_ITEMS.map((item) => ({
    id: item.id,
    ar: item.ar,
  }));

export const DEFAULT_REPORT_TYPES: CustomReportTypeOption[] = [
  {
    key: 'safety_violation',
    labelAr: 'مخالفة سلامة',
    workflowTrack: 'report_issue',
    category: 'incident',
  },
  {
    key: 'fire_fault',
    labelAr: 'عطل نظام حريق',
    workflowTrack: 'report_issue',
    category: 'incident',
  },
  {
    key: 'water_housekeeping',
    labelAr: 'تسرب مياه / نظافة',
    workflowTrack: 'report_issue',
    category: 'incident',
  },
  {
    key: 'field_incident',
    labelAr: 'واقعة ميدانية',
    workflowTrack: 'report_issue',
    category: 'incident',
  },
  {
    key: 'maintenance_followup',
    labelAr: 'متابعة أعمال صيانة',
    workflowTrack: 'fire_maintenance',
    category: 'report',
  },
  {
    key: 'safety_followup',
    labelAr: 'متابعة أعمال السلامة',
    workflowTrack: 'report_issue',
    category: 'report',
  },
];

/**
 * Clean, non-overlapping Step 2B observation categories mapped 1-to-1 to Step 1 types:
 * - `safety_violation` -> 6 balanced items (3×2)
 * - `environmental_spill` (`تسرب مياه / نظافة`) -> 6 balanced items (3×2)
 * - `technical_maintenance` (`متابعة أعمال صيانة`) -> 6 balanced items (3×2)
 * - `field_incident` (`واقعة ميدانية`) -> 4 balanced items (2×2)
 */
export const DEFAULT_OBSERVATION_CATEGORIES: CustomObservationCategoryOption[] = [
  {
    id: 'safety_violation',
    labelAr: 'مخالفة سلامة',
    details: [
      'باب طوارئ مفتوح أو مثبت بعائق',
      'عدم التزام بمعدات الوقاية الشخصية (PPE)',
      'عمل ساخن (Hot Work) بدون تصريح',
      'تدخين في منطقة غير مخصصة',
      'ترك معدات أو مواد خطرة بدون تأمين',
      'عدم وجود حواجز أو لوحات تحذيرية',
    ],
  },
  {
    id: 'environmental_spill',
    labelAr: 'تسرب مياه / نظافة',
    details: [
      'تسرب مياه من السقف أو التكييف (HVAC)',
      'تسرب مياه من تمديدات السباكة أو دورات المياه',
      'تجمع مياه أو أرضية مبللة (خطر انزلاق)',
      'انسداد في تصريف المياه (صفاية / مجرى تصريف)',
      'انسكاب سوائل أو زيوت في الممرات أو مناطق الخدمة',
      'تراكم نفايات أو مخلفات نظافة في الممرات أو الدرج',
    ],
  },
  {
    id: 'technical_maintenance',
    labelAr: 'متابعة أعمال صيانة',
    details: [
      'تمديد كهرباء مكشوف أو لوحة كهربائية تحتاج صيانة',
      'باب (عطل في الإغلاق التلقائي أو القفل)',
      'عطل في التكييف أو التهوية (HVAC)',
      'تلف في الأرضيات أو البلاط أو الجبس',
      'عطل في الإنارة العامة في الممرات أو الغرف',
      'متابعة أعمال صيانة هندسية أو مقاولة بالموقع',
    ],
  },
  {
    id: 'field_incident',
    labelAr: 'واقعة ميدانية',
    details: [
      'احتجاز',
      'إعاقة ممر / مخرج',
      'انزلاق / سقوط',
      'إتلاف ممتلكات / حادث عرضي',
    ],
  },
];

export const DEFAULT_SAFETY_FOLLOWUP_CATEGORIES: CustomObservationCategoryOption[] = [
  {
    id: 'first_aid_kits',
    labelAr: 'صناديق الإسعافات الأولية',
    details: [
      'تشييك يومي وسلامة المحتويات',
      'إعادة تعبئة نواقص المستلزمات الطبية',
      'استبدال مستلزمات منتهية الصلاحية',
      'فحص سلامة الختم ونظافة الصندوق',
    ],
  },
  {
    id: 'restaurants_offices_fire_equipment',
    labelAr: 'معدات الإطفاء في المطاعم والمكاتب',
    details: [
      'فحص دوري لطفايات الحريق (الضغط والصلاحية)',
      'فحص بطانية الحريق في المطابخ (Fire Blanket)',
      'فحص نظام إطفاء الهود والمداخن (Kitchen Hood Suppression)',
      'فحص نظام الأنسول (Ansul System)',
    ],
  },
  {
    id: 'emergency_exits_routes',
    labelAr: 'مخارج الطوارئ والمسارات',
    details: [
      'التأكد من خلو ممرات الهروب وأبواب الطوارئ من العوائق',
      'فحص لوحات الخروج (EXIT) وإضاءة الطوارئ',
      'التأكد من سهولة فتح أقفال ومقابض الهروب (Panic Bar)',
      'التأكد من إغلاق الأبواب المقاومة للحريق تلقائياً',
    ],
  },
  {
    id: 'work_permits_contractors',
    labelAr: 'متابعة تصاريح العمل والمقاولين',
    details: [
      'متابعة التزام المقاولين باشتراطات السلامة أثناء العمل',
      'التأكد من وجود تصريح عمل ساري المفعول (PTW)',
      'التأكد من توفر طفاية حريق ومعدات الوقاية بموقع المقاول',
      'التحقق من تأمين الموقع وتنظيفه بعد انتهاء العمل',
    ],
  },
];

export const DEFAULT_FIRST_AID_COMPREHENSIVE_LOCATIONS: string[] = [
  'المكاتب الإدارية',
  'مطعم حديقة الشاي',
  'مطعم الياسمين',
  'مطعم العنبر',
  'مطعم الزهراء',
];

export const DEFAULT_OBSERVATION_CHIPS_BY_TYPE: Record<string, string[]> = {
  safety_violation: [
    'باب طوارئ مفتوح أو مثبت بعائق',
    'عدم التزام بمعدات الوقاية الشخصية (PPE)',
    'عمل ساخن (Hot Work) بدون تصريح',
    'تدخين في منطقة غير مخصصة',
    'ترك معدات أو مواد خطرة بدون تأمين',
    'عدم وجود حواجز أو لوحات تحذيرية',
  ],
  water_housekeeping: [
    'تسرب مياه من السقف أو التكييف (HVAC)',
    'تسرب مياه من تمديدات السباكة أو دورات المياه',
    'تجمع مياه أو أرضية مبللة (خطر انزلاق)',
    'انسداد في تصريف المياه (صفاية / مجرى تصريف)',
    'انسكاب سوائل أو زيوت في الممرات أو مناطق الخدمة',
    'تراكم نفايات أو مخلفات نظافة في الممرات أو الدرج',
  ],
  field_incident: [
    'احتجاز',
    'إعاقة ممر / مخرج',
    'انزلاق / سقوط',
    'إتلاف ممتلكات / حادث عرضي',
  ],
  maintenance_followup: [
    'تمديد كهرباء مكشوف أو لوحة كهربائية تحتاج صيانة',
    'باب (عطل في الإغلاق التلقائي أو القفل)',
    'عطل في التكييف أو التهوية (HVAC)',
    'تلف في الأرضيات أو البلاط أو الجبس',
    'عطل في الإنارة العامة في الممرات أو الغرف',
    'متابعة أعمال صيانة هندسية أو مقاولة بالموقع',
  ],
};

// Balanced 6-item (3×2) Fire System Components grid — fire-system faults only
export const DEFAULT_FIRE_COMPONENT_CHIPS: CustomFireComponentOption[] = [
  { labelAr: 'كاشف دخان / حرارة', key: 'smoke_detector' },
  { labelAr: 'مرش حريق (Sprinkler)', key: 'fire_sprinklers' },
  { labelAr: 'كاسر يدوي / جرس إنذار (MCP / Sounder)', key: 'manual_call_point' },
  { labelAr: 'لوحة إنذار الحريق (FACP)', key: 'fire_alarm_panel' },
  { labelAr: 'إضاءة طوارئ / لوحة مخرج (EXIT)', key: 'emergency_lighting' },
  { labelAr: 'صندوق خرطوم / باب مقاوم للحريق', key: 'fire_hose_reel' },
];

export const SHARED_PODIUM_FIRE_ALARM_FAULT_LABEL =
  'إنذار حريق أو إنذار مبكر — مناطق مشتركة أو خارج نطاق الفندق';

export const SHARED_PODIUM_ALARM_SCOPE_OPTIONS = [
  'داخل نطاق الفندق (بولمان زمزم)',
  'خارج نطاق الفندق (يخص البرج)',
  'خارج الفندق — والريحة/الدخان دخلت للداخل وكشفها الإنذار',
] as const;

export type SharedPodiumAlarmScope =
  (typeof SHARED_PODIUM_ALARM_SCOPE_OPTIONS)[number];

export const SHARED_PODIUM_ALARM_TYPE_OPTIONS = [
  'إنذار مبكر',
  'إنذار حريق',
  'إنذار كاذب',
] as const;

export type SharedPodiumAlarmType =
  (typeof SHARED_PODIUM_ALARM_TYPE_OPTIONS)[number];

export const SHARED_PODIUM_SYSTEM_ACTIVATED_OPTIONS = ['لا', 'نعم'] as const;

export type SharedPodiumSystemActivated =
  (typeof SHARED_PODIUM_SYSTEM_ACTIVATED_OPTIONS)[number];

export const SHARED_PODIUM_QUICK_FLOORS = ['P11', 'P12', 'P13'] as const;

// Even 4-item (2×2) fault lists per component — zero orphan buttons on iPad
export const DEFAULT_FIRE_FAULTS_BY_COMPONENT: Record<string, string[]> = {
  smoke_detector: [
    'وميض لمبة العطل / تنبيه صيانة (Fault LED)',
    'انبعاث إنذار كاذب متكرر',
    'كاشف مخلوع أو متدلي من السقف',
    'وجود غطاء أو غبار/دهان يحجب الحساس',
  ],
  fire_sprinklers: [
    'تسرب أو تنقيط مياه من رأس المرش',
    'وجود عائق أو تخزين مرتفع يحجب تغطية المرش',
    'وجود طلاء (بوية) أو أوساخ كثيف على رأس المرش',
    'تلف ميكانيكي أو سقوط غطاء الحماية (Escutcheon)',
  ],
  manual_call_point: [
    'زجاج كاسر مكسور أو مضغوط (يحتاج إعادة ضبط)',
    'الغطاء الواقي الشفاف مفقود أو مكسور',
    'صوت جرس الإنذار أو الفلاشر (Strobe) لا يعمل',
    'عطل في لمبة البيان أو فصل في التوصيل',
  ],
  alarm_bell: [
    'صوت ضعيف أو متقطع أثناء الاختبار',
    'الإضاءة التحذيرية (Strobe) لا تعمل',
    'مخلوع أو مفكوك من الجدار',
    'تلف أو كسر خارجي',
  ],
  fire_extinguisher: [
    'انخفاض مؤشر الضغط (في المنطقة الحمراء)',
    'انتهاء تاريخ الفحص الدوري أو الصلاحية',
    'تيلة الأمان أو الختم البلاستيكي مفقود',
    'تلف في الخرطوم أو الفوهة أو جسم الطفاية',
  ],
  fire_hose_reel: [
    'تسرب مياه من المحبس الداخلي أو الخرطوم',
    'باب الصندوق مكسور أو محجوب بعوائق',
    'الباب المقاوم للحريق لا يُغلق تلقائياً (عطل الدفاش)',
    'عطل في مقبض الهروب (Panic Bar) أو شريط منع الدخان',
  ],
  fire_door: [
    'الباب لا يُغلق تلقائياً بالكامل (عطل في الدفاش)',
    'وجود مساند أو عوائق لإبقاء الباب مفتوحاً',
    'تلف أو تآكل في شريط منع الدخان المحيط بالباب',
    'عطل في مقبض الهروب (Panic Bar) أو القفل',
  ],
  fire_alarm_panel: [
    'ظهور إشارة عطل عام (System Trouble / Fault)',
    'صوت تنبيه داخلي مستمر في اللوحة',
    'فصل في أحد الخطوط أو المناطق (Zone Fault)',
    'عطل في مصدر التغذية الكهربائية للوحة',
    SHARED_PODIUM_FIRE_ALARM_FAULT_LABEL,
  ],
  emergency_lighting: [
    'الإضاءة مطفأة بالكامل أو ضعيفة',
    'وميض مستمر أو عطل في التغذية الكهربائية',
    'اللوحة الإرشادية (EXIT) مكسورة أو غير واضحة',
    'مائلة أو غير مثبتة بإحكام في السقف/الجدار',
  ],
};

export const DEFAULT_FIRE_FAULT_CHIPS: string[] = [
  'عطل فني / إنذار خاطئ',
  'تلف أو كسر',
  'يحتاج صيانة وإعادة تعبئة',
  'مفقود أو محجوب',
];

export function isFireAlarmPanelComponent(
  comp?: CustomFireComponentOption | null
): boolean {
  if (!comp) return false;
  if (comp.key === 'fire_alarm_panel') return true;
  const label = (comp.labelAr || '').trim();
  return (
    label.includes('لوحة إنذار الحريق') ||
    label.includes('لوحة التحكم بالحريق') ||
    label.toUpperCase().includes('FACP')
  );
}

export function getFireComponentFaultStorageKey(
  comp?: CustomFireComponentOption | null
): string {
  if (!comp) return 'smoke_detector';
  if (isFireAlarmPanelComponent(comp)) return 'fire_alarm_panel';
  return comp.key && comp.key !== 'other_component'
    ? comp.key
    : comp.labelAr.trim() || 'other_component';
}

function ensureFireAlarmPanelSharedOption(
  isPanel: boolean,
  list: string[]
): string[] {
  if (isPanel && !list.includes(SHARED_PODIUM_FIRE_ALARM_FAULT_LABEL)) {
    return [...list, SHARED_PODIUM_FIRE_ALARM_FAULT_LABEL];
  }
  return list;
}

export function resolveFireFaultsForComponent(
  config: ReportBuilderConfig,
  comp?: CustomFireComponentOption | null
): string[] {
  const map = config.fireFaultsByComponent || {};
  if (comp) {
    const isPanel = isFireAlarmPanelComponent(comp);
    const storageKey = getFireComponentFaultStorageKey(comp);
    if (Array.isArray(map[storageKey]) && map[storageKey].length > 0) {
      return ensureFireAlarmPanelSharedOption(isPanel, map[storageKey]);
    }
    if (Array.isArray(map[comp.labelAr]) && map[comp.labelAr].length > 0) {
      return ensureFireAlarmPanelSharedOption(isPanel, map[comp.labelAr]);
    }
    const defaultKey = isPanel ? 'fire_alarm_panel' : comp.key;
    if (
      defaultKey &&
      Array.isArray(DEFAULT_FIRE_FAULTS_BY_COMPONENT[defaultKey]) &&
      DEFAULT_FIRE_FAULTS_BY_COMPONENT[defaultKey].length > 0
    ) {
      return ensureFireAlarmPanelSharedOption(
        isPanel,
        DEFAULT_FIRE_FAULTS_BY_COMPONENT[defaultKey]
      );
    }
  }
  return config.fireFaultChips && config.fireFaultChips.length > 0
    ? config.fireFaultChips
    : DEFAULT_FIRE_FAULT_CHIPS;
}

export const DEFAULT_IMMEDIATE_ACTION_CHIPS: CustomImmediateActionOption[] = [
  { labelAr: RESOLVED_FIX_ACTION_LABEL, actionStatus: 'resolved' },
  { labelAr: 'تمت إزالة الخطر وتأمين الموقع فوراً', actionStatus: 'resolved' },
  { labelAr: 'تم وضع لوحات تحذيرية وتطويق الموقع', actionStatus: 'in_progress' },
  { labelAr: 'تم الإبلاغ والمتابعة لحين الإصلاح', actionStatus: 'open' },
];

export const SHARED_PODIUM_FIRE_ALARM_ACTION_CHIPS: CustomImmediateActionOption[] =
  [
    {
      labelAr: 'تم التحقق ومراجعة الكاميرات — الموقع آمن وخارج نطاق الفندق',
      actionStatus: 'resolved',
    },
    {
      labelAr: 'تم التحقق الميداني وإعادة ضبط الإنذار — الموقع آمن',
      actionStatus: 'resolved',
    },
    {
      labelAr: 'تم إبلاغ شركة البرج ومتابعة الحالة',
      actionStatus: 'in_progress',
    },
    {
      labelAr: 'تمت مباشرة الموقع وتأمينه — جاري متابعة التهوية والرائحة',
      actionStatus: 'in_progress',
    },
  ];

export const DEFAULT_RESPONSIBLE_DEPT_CHIPS: CustomResponsibleDeptOption[] = [
  {
    labelAr: 'الصيانة الهندسية',
    executingParty: 'hotel_maintenance',
    receiver: 'maintenance',
  },
  {
    labelAr: 'شركة البرج',
    executingParty: 'al_burj_company',
    receiver: 'al_burj',
  },
  {
    labelAr: 'الإشراف الداخلي',
    executingParty: 'housekeeping',
    receiver: 'housekeeping',
  },
  {
    labelAr: 'الأمن والسلامة',
    executingParty: 'fire_department',
    receiver: 'safety',
  },
];

export function isRemovedCivilDefenseLabel(text: string): boolean {
  return text.replace(/\s+/g, ' ').trim().includes('الدفاع المدني');
}

export function getDefaultReportBuilderConfig(): ReportBuilderConfig {
  return {
    configVersion: CURRENT_REPORT_BUILDER_CONFIG_VERSION,
    dailyChecklistItems: DEFAULT_DAILY_CHECKLIST_ITEMS.map((item) => ({
      ...item,
    })),
    reportTypes: DEFAULT_REPORT_TYPES.map((item) => ({ ...item })),
    observationCategories: DEFAULT_OBSERVATION_CATEGORIES.map((cat) => ({
      ...cat,
      details: [...cat.details],
    })),
    safetyFollowupCategories: DEFAULT_SAFETY_FOLLOWUP_CATEGORIES.map((cat) => ({
      ...cat,
      details: [...cat.details],
    })),
    firstAidComprehensiveLocations: [
      ...DEFAULT_FIRST_AID_COMPREHENSIVE_LOCATIONS,
    ],
    observationChipsByType: Object.fromEntries(
      Object.entries(DEFAULT_OBSERVATION_CHIPS_BY_TYPE).map(([k, list]) => [
        k,
        [...list],
      ])
    ),
    fireComponentChips: DEFAULT_FIRE_COMPONENT_CHIPS.map((item) => ({
      ...item,
    })),
    fireFaultChips: [...DEFAULT_FIRE_FAULT_CHIPS],
    fireFaultsByComponent: Object.fromEntries(
      Object.entries(DEFAULT_FIRE_FAULTS_BY_COMPONENT).map(([k, list]) => [
        k,
        [...list],
      ])
    ),
    immediateActionChips: DEFAULT_IMMEDIATE_ACTION_CHIPS.map((item) => ({
      ...item,
    })),
    responsibleDeptChips: DEFAULT_RESPONSIBLE_DEPT_CHIPS.map((item) => ({
      ...item,
    })),
  };
}

function cleanLabel(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

const VALID_WORKFLOW_TRACKS = new Set<UnifiedWorkflowTrack>([
  'report_issue',
  'inspection_status',
  'fire_maintenance',
]);

const VALID_REPORT_CATEGORIES = new Set<ReportCategory>([
  'report',
  'incident',
  'inspection',
]);

const VALID_FIRE_COMPONENT_KEYS = new Set<FireSystemComponentKey>([
  'smoke_detector',
  'fire_sprinklers',
  'manual_call_point',
  'alarm_bell',
  'fire_extinguisher',
  'fire_hose_reel',
  'fire_door',
  'fire_alarm_panel',
  'emergency_lighting',
  'fire_pumps_valves',
  'other_component',
]);

const VALID_ACTION_STATUSES = new Set<UnifiedActionStatus>([
  'open',
  'in_progress',
  'resolved',
  'repair',
  'follow_up',
]);

const VALID_EXECUTING_PARTIES = new Set<ExecutingPartyKey>([
  'al_burj_company',
  'fire_department',
  'hotel_maintenance',
  'housekeeping',
  'saudi_services',
]);

const VALID_RECEIVERS = new Set<ReportReceiverKey>([
  'al_burj',
  'fire_department',
  'maintenance',
  'housekeeping',
  'safety',
]);

function dedupeStrings(items: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = cleanLabel(raw);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function sanitizeReportBuilderConfig(
  raw: unknown,
  fallbackDailyItems?: unknown
): ReportBuilderConfig {
  const defaults = getDefaultReportBuilderConfig();
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawVersion =
    typeof obj.configVersion === 'number' && Number.isFinite(obj.configVersion)
      ? obj.configVersion
      : 1;

  // 1. Daily checklist items
  const rawDaily = Array.isArray(obj.dailyChecklistItems)
    ? obj.dailyChecklistItems
    : Array.isArray(fallbackDailyItems)
      ? fallbackDailyItems
      : null;

  let dailyChecklistItems = defaults.dailyChecklistItems;
  if (rawDaily) {
    const seenIds = new Set<string>();
    const parsed: CustomDailyChecklistItem[] = [];
    for (let i = 0; i < rawDaily.length; i++) {
      const entry = rawDaily[i];
      if (typeof entry === 'string') {
        const label = cleanLabel(entry);
        if (!label) continue;
        const id = `daily_item_${i + 1}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          parsed.push({ id, ar: label });
        }
      } else if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        const ar = cleanLabel(rec.ar ?? rec.labelAr ?? rec.label);
        if (!ar) continue;
        const id = cleanLabel(rec.id) || `daily_item_${i + 1}`;
        if (!seenIds.has(id)) {
          seenIds.add(id);
          parsed.push({ id, ar });
        }
      }
    }
    if (parsed.length > 0) {
      dailyChecklistItems = parsed;
    }
  }

  // 2. Report Types
  let reportTypes = defaults.reportTypes;
  if (Array.isArray(obj.reportTypes)) {
    const seenKeys = new Set<string>();
    const parsed: CustomReportTypeOption[] = [];
    for (let i = 0; i < obj.reportTypes.length; i++) {
      const entry = obj.reportTypes[i];
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const key = cleanLabel(rec.key) || `custom_type_${i + 1}`;
      const labelAr = cleanLabel(rec.labelAr ?? rec.ar ?? rec.label);
      if (!labelAr || seenKeys.has(key)) continue;
      seenKeys.add(key);
      const workflowTrack = VALID_WORKFLOW_TRACKS.has(
        rec.workflowTrack as UnifiedWorkflowTrack
      )
        ? (rec.workflowTrack as UnifiedWorkflowTrack)
        : 'report_issue';
      const category = VALID_REPORT_CATEGORIES.has(
        rec.category as ReportCategory
      )
        ? (rec.category as ReportCategory)
        : 'incident';
      parsed.push({ key, labelAr, workflowTrack, category });
    }
    if (parsed.length > 0) {
      // Upgrade hamza spelling on safety_followup for pre-v6 cached configs
      const normalizedTypes = parsed.map((rt) =>
        rt.key === 'safety_followup' && rt.labelAr === 'متابعة اعمال السلامة'
          ? { ...rt, labelAr: 'متابعة أعمال السلامة' }
          : rt
      );
      if (
        rawVersion < 4 &&
        !normalizedTypes.some((rt) =>
          isSafetyFollowupReportType(rt.key, rt.labelAr)
        )
      ) {
        normalizedTypes.push({
          key: 'safety_followup',
          labelAr: 'متابعة أعمال السلامة',
          workflowTrack: 'report_issue',
          category: 'report',
        });
      }
      reportTypes = normalizedTypes;
    }
  }

  // 3. Observation Categories & Specific Details (v6 removes overlap with clean even 2B grids)
  let observationCategories = defaults.observationCategories;
  if (rawVersion >= 6 && Array.isArray(obj.observationCategories)) {
    const seenIds = new Set<string>();
    const seenLabels = new Set<string>();
    const parsed: CustomObservationCategoryOption[] = [];
    for (let i = 0; i < obj.observationCategories.length; i++) {
      const entry = obj.observationCategories[i];
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const labelAr = cleanLabel(rec.labelAr ?? rec.ar ?? rec.label);
      if (!labelAr || seenLabels.has(labelAr)) continue;
      const rawId = cleanLabel(rec.id) || `obs_cat_${i + 1}`;
      const id = seenIds.has(rawId) ? `${rawId}_${i + 1}` : rawId;
      seenIds.add(id);
      seenLabels.add(labelAr);
      const cleanedDetails = Array.isArray(rec.details)
        ? dedupeStrings(rec.details)
        : [];
      const fallbackDefault = DEFAULT_OBSERVATION_CATEGORIES.find(
        (d) => d.id === id || d.labelAr === labelAr
      );
      const resolvedDetails =
        cleanedDetails.length > 0
          ? cleanedDetails
          : fallbackDefault
            ? [...fallbackDefault.details]
            : [labelAr];

      parsed.push({
        id,
        labelAr,
        details: resolvedDetails,
      });
    }
    if (parsed.length > 0) {
      observationCategories = parsed;
    }
  }

  // 3B. Dedicated Safety Follow-up Categories ("متابعة أعمال السلامة")
  let safetyFollowupCategories =
    defaults.safetyFollowupCategories ||
    DEFAULT_SAFETY_FOLLOWUP_CATEGORIES.map((cat) => ({
      ...cat,
      details: [...cat.details],
    }));
  if (Array.isArray(obj.safetyFollowupCategories)) {
    const seenIds = new Set<string>();
    const seenLabels = new Set<string>();
    const parsed: CustomObservationCategoryOption[] = [];
    for (let i = 0; i < obj.safetyFollowupCategories.length; i++) {
      const entry = obj.safetyFollowupCategories[i];
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      let labelAr = cleanLabel(rec.labelAr ?? rec.ar ?? rec.label);
      const rawId = cleanLabel(rec.id) || `sf_cat_${i + 1}`;
      if (
        rawVersion < 6 &&
        (rawId === 'first_aid_kits' || labelAr === 'صناديق الاسعافات الاولية')
      ) {
        labelAr = 'صناديق الإسعافات الأولية';
      }
      if (!labelAr || seenLabels.has(labelAr)) continue;
      const id = seenIds.has(rawId) ? `${rawId}_${i + 1}` : rawId;
      seenIds.add(id);
      seenLabels.add(labelAr);
      const cleanedDetails = Array.isArray(rec.details)
        ? dedupeStrings(rec.details)
        : [];
      const fallbackDefault = DEFAULT_SAFETY_FOLLOWUP_CATEGORIES.find(
        (d) => d.id === id || d.labelAr === labelAr
      );
      let resolvedDetails =
        cleanedDetails.length > 0
          ? cleanedDetails
          : fallbackDefault
            ? [...fallbackDefault.details]
            : [labelAr];
      if (
        rawVersion < 6 &&
        (id === 'restaurants_offices_fire_equipment' ||
          labelAr === 'معدات الإطفاء في المطاعم والمكاتب') &&
        !resolvedDetails.includes('فحص نظام الأنسول (Ansul System)')
      ) {
        resolvedDetails = [
          ...resolvedDetails,
          'فحص نظام الأنسول (Ansul System)',
        ];
      }
      if (
        rawVersion < 6 &&
        (id === 'first_aid_kits' || isFirstAidCategory(id, labelAr)) &&
        !resolvedDetails.includes('فحص سلامة الختم ونظافة الصندوق')
      ) {
        resolvedDetails = [
          ...resolvedDetails,
          'فحص سلامة الختم ونظافة الصندوق',
        ];
      }
      if (
        rawVersion < 6 &&
        fallbackDefault &&
        (id === 'emergency_exits_routes' || id === 'work_permits_contractors')
      ) {
        const missingDefaults = fallbackDefault.details.filter(
          (d) => !resolvedDetails.includes(d)
        );
        if (missingDefaults.length > 0) {
          resolvedDetails = [...resolvedDetails, ...missingDefaults];
        }
      }
      parsed.push({
        id,
        labelAr,
        details: resolvedDetails,
      });
    }
    if (parsed.length > 0) {
      safetyFollowupCategories = parsed;
    }
  }

  // 3C. First Aid Kits Comprehensive Locations
  let firstAidComprehensiveLocations = [
    ...DEFAULT_FIRST_AID_COMPREHENSIVE_LOCATIONS,
  ];
  if (Array.isArray(obj.firstAidComprehensiveLocations)) {
    const parsedLocations = dedupeStrings(obj.firstAidComprehensiveLocations);
    if (parsedLocations.length > 0) {
      firstAidComprehensiveLocations = parsedLocations;
    }
  }

  // 4. Legacy Observation Chips By Type (kept for backward compatibility)
  const observationChipsByType: Record<string, string[]> = {
    ...defaults.observationChipsByType,
  };
  if (
    obj.observationChipsByType &&
    typeof obj.observationChipsByType === 'object'
  ) {
    const rawMap = obj.observationChipsByType as Record<string, unknown>;
    for (const [typeKey, rawList] of Object.entries(rawMap)) {
      if (!Array.isArray(rawList)) continue;
      const cleaned = dedupeStrings(rawList);
      if (cleaned.length > 0) {
        observationChipsByType[typeKey] = cleaned;
      }
    }
  }
  for (const rt of reportTypes) {
    if (rt.key === 'fire_fault') continue;
    if (
      !Array.isArray(observationChipsByType[rt.key]) ||
      observationChipsByType[rt.key].length === 0
    ) {
      observationChipsByType[rt.key] = [
        DEFAULT_OBSERVATION_CHIPS_BY_TYPE[rt.key]?.[0] || rt.labelAr,
      ];
    }
  }

  // 5. Fire Component Chips (upgrade pre-v6 to balanced 6-item 3×2 fire-system grid)
  let fireComponentChips = defaults.fireComponentChips;
  if (rawVersion >= 6 && Array.isArray(obj.fireComponentChips)) {
    const seen = new Set<string>();
    const parsed: CustomFireComponentOption[] = [];
    for (const entry of obj.fireComponentChips) {
      if (typeof entry === 'string') {
        const labelAr = cleanLabel(entry);
        if (!labelAr || seen.has(labelAr)) continue;
        seen.add(labelAr);
        const isPanel = isFireAlarmPanelComponent({
          labelAr,
          key: 'other_component',
        });
        parsed.push({
          labelAr,
          key: isPanel ? 'fire_alarm_panel' : 'other_component',
        });
      } else if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        const labelAr = cleanLabel(rec.labelAr ?? rec.ar);
        if (!labelAr) continue;
        const parsedKey = VALID_FIRE_COMPONENT_KEYS.has(
          rec.key as FireSystemComponentKey
        )
          ? (rec.key as FireSystemComponentKey)
          : 'other_component';
        const key: FireSystemComponentKey = isFireAlarmPanelComponent({
          labelAr,
          key: parsedKey,
        })
          ? 'fire_alarm_panel'
          : parsedKey;
        if (seen.has(labelAr)) continue;
        seen.add(labelAr);
        parsed.push({ labelAr, key });
      }
    }
    if (parsed.length > 0) {
      fireComponentChips = parsed;
    }
  }

  // 6. Fire Fault Chips (global fallback) & Component-Specific Fire Fault Map (even 4-item grids in v6)
  let fireFaultChips = defaults.fireFaultChips;
  if (Array.isArray(obj.fireFaultChips)) {
    const parsed = dedupeStrings(obj.fireFaultChips);
    if (parsed.length > 0) {
      fireFaultChips = parsed;
    }
  }

  const fireFaultsByComponent: Record<string, string[]> = Object.fromEntries(
    Object.entries(DEFAULT_FIRE_FAULTS_BY_COMPONENT).map(([k, list]) => [
      k,
      [...list],
    ])
  );
  if (
    rawVersion >= 6 &&
    obj.fireFaultsByComponent &&
    typeof obj.fireFaultsByComponent === 'object'
  ) {
    const rawFaultMap = obj.fireFaultsByComponent as Record<string, unknown>;
    for (const [compKey, rawList] of Object.entries(rawFaultMap)) {
      const cleanedKey = cleanLabel(compKey);
      if (!cleanedKey || !Array.isArray(rawList)) continue;
      const cleanedList = dedupeStrings(rawList);
      if (cleanedList.length > 0) {
        fireFaultsByComponent[cleanedKey] = cleanedList;
      }
    }
  }
  for (const comp of fireComponentChips) {
    const isPanel = isFireAlarmPanelComponent(comp);
    const storageKey = getFireComponentFaultStorageKey(comp);
    if (
      !Array.isArray(fireFaultsByComponent[storageKey]) ||
      fireFaultsByComponent[storageKey].length === 0
    ) {
      fireFaultsByComponent[storageKey] = [
        ...(DEFAULT_FIRE_FAULTS_BY_COMPONENT[
          isPanel ? 'fire_alarm_panel' : comp.key
        ] || fireFaultChips),
      ];
    }
    if (isPanel) {
      fireFaultsByComponent[storageKey] = ensureFireAlarmPanelSharedOption(
        true,
        fireFaultsByComponent[storageKey]
      );
    }
  }

  // 7. Immediate Action Chips (globally excludes removed FCC coordination option;
  //    auto-includes primary "تم إصلاح الملاحظة" for legacy pre-v2 configs)
  const isRemovedFccPhrase = (text: string) =>
    text.includes('تم التنسيق مع غرفة التحكم بالإنذار');

  let immediateActionChips = defaults.immediateActionChips;
  if (Array.isArray(obj.immediateActionChips)) {
    const seen = new Set<string>();
    const parsed: CustomImmediateActionOption[] = [];
    for (const entry of obj.immediateActionChips) {
      if (typeof entry === 'string') {
        const labelAr = cleanLabel(entry);
        if (!labelAr || isRemovedFccPhrase(labelAr) || seen.has(labelAr))
          continue;
        seen.add(labelAr);
        parsed.push({
          labelAr,
          actionStatus:
            labelAr === RESOLVED_FIX_ACTION_LABEL ? 'resolved' : 'open',
        });
      } else if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        const labelAr = cleanLabel(rec.labelAr ?? rec.ar);
        if (!labelAr || isRemovedFccPhrase(labelAr) || seen.has(labelAr))
          continue;
        seen.add(labelAr);
        const actionStatus =
          labelAr === RESOLVED_FIX_ACTION_LABEL
            ? 'resolved'
            : VALID_ACTION_STATUSES.has(rec.actionStatus as UnifiedActionStatus)
              ? (rec.actionStatus as UnifiedActionStatus)
              : 'open';
        parsed.push({ labelAr, actionStatus });
      }
    }
    if (parsed.length > 0) {
      if (
        rawVersion < CURRENT_REPORT_BUILDER_CONFIG_VERSION &&
        !parsed.some((a) => a.labelAr === RESOLVED_FIX_ACTION_LABEL)
      ) {
        immediateActionChips = [
          { labelAr: RESOLVED_FIX_ACTION_LABEL, actionStatus: 'resolved' },
          ...parsed,
        ];
      } else {
        immediateActionChips = parsed;
      }
    }
  }

  // 8. Responsible Department Chips (permanently removes "الدفاع المدني")
  let responsibleDeptChips = defaults.responsibleDeptChips;
  if (Array.isArray(obj.responsibleDeptChips)) {
    const seen = new Set<string>();
    const parsed: CustomResponsibleDeptOption[] = [];
    for (const entry of obj.responsibleDeptChips) {
      if (typeof entry === 'string') {
        const labelAr = cleanLabel(entry);
        if (
          !labelAr ||
          isRemovedCivilDefenseLabel(labelAr) ||
          seen.has(labelAr)
        ) {
          continue;
        }
        seen.add(labelAr);
        parsed.push({
          labelAr,
          executingParty: 'hotel_maintenance',
          receiver: 'maintenance',
        });
      } else if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        const labelAr = cleanLabel(rec.labelAr ?? rec.ar);
        if (
          !labelAr ||
          isRemovedCivilDefenseLabel(labelAr) ||
          seen.has(labelAr)
        ) {
          continue;
        }
        seen.add(labelAr);
        const executingParty = VALID_EXECUTING_PARTIES.has(
          rec.executingParty as ExecutingPartyKey
        )
          ? (rec.executingParty as ExecutingPartyKey)
          : 'hotel_maintenance';
        const receiver = VALID_RECEIVERS.has(rec.receiver as ReportReceiverKey)
          ? (rec.receiver as ReportReceiverKey)
          : 'maintenance';
        parsed.push({ labelAr, executingParty, receiver });
      }
    }
    if (parsed.length > 0) {
      responsibleDeptChips = parsed;
    }
  }

  return {
    configVersion: CURRENT_REPORT_BUILDER_CONFIG_VERSION,
    dailyChecklistItems,
    reportTypes,
    observationCategories,
    safetyFollowupCategories,
    firstAidComprehensiveLocations,
    observationChipsByType,
    fireComponentChips,
    fireFaultChips,
    fireFaultsByComponent,
    immediateActionChips,
    responsibleDeptChips,
    updatedAt: cleanLabel(obj.updatedAt) || undefined,
    updatedBy: cleanLabel(obj.updatedBy) || undefined,
  };
}

export function loadCachedReportBuilderConfig(): ReportBuilderConfig | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw =
      window.localStorage.getItem(REPORT_BUILDER_CONFIG_STORAGE_KEY) ||
      window.localStorage.getItem('pullman_hse_report_builder_config_v1');
    if (!raw) return null;
    return sanitizeReportBuilderConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCachedReportBuilderConfig(
  config: ReportBuilderConfig
): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        REPORT_BUILDER_CONFIG_STORAGE_KEY,
        JSON.stringify(config)
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}
