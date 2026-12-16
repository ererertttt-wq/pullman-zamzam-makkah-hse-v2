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

export const CURRENT_REPORT_BUILDER_CONFIG_VERSION = 4;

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
    labelAr: 'متابعة اعمال السلامة',
    workflowTrack: 'report_issue',
    category: 'report',
  },
];

/**
 * 2-Tier Smart Selector defaults for Step 2 ("الملاحظة / الواقعة الميدانية"):
 * Tier 2A (`labelAr`): Observation Category (`تصنيف الملاحظة`)
 * Tier 2B (`details`): Specific Detail / Affected Element (`تفصيل الملاحظة / العنصر المتأثر`)
 */
export const DEFAULT_OBSERVATION_CATEGORIES: CustomObservationCategoryOption[] = [
  {
    id: 'obstruction',
    labelAr: 'إعاقة',
    details: [
      'باب طوارئ',
      'ممر طوارئ أو ممر خدمة',
      'صفاية / مجرى تصريف',
      'صندوق خرطوم إطفاء أو طفاية حريق',
      'لوحة كهرباء أو مفتاح تحكم',
    ],
  },
  {
    id: 'excess_storage',
    labelAr: 'تخزين زائد / تكديس',
    details: [
      'مستودع',
      'تخزين يومي في ممر خدمة أو منطقة عمل',
      'داخل غرفة كهرباء أو ميكانيكا',
      'تكديس بضائع قريبة من مرشات الحريق',
      'تكديس مواد أو عربات أمام باب طوارئ',
    ],
  },
  {
    id: 'technical_maintenance',
    labelAr: 'عطل فني / صيانة',
    details: [
      'تمديد كهرباء مكشوف أو محمّل',
      'باب (عطل في الإغلاق التلقائي أو القفل)',
      'إنارة طوارئ أو لوحة مخرج (EXIT)',
      'مرش حريق أو كاشف دخان',
      'تسرب مياه أو عطل في التمديدات',
    ],
  },
  {
    id: 'safety_violation',
    labelAr: 'مخالفة سلامة',
    details: [
      'باب طوارئ مفتوح أو مثبت بعائق',
      'عدم التزام بمعدات الوقاية الشخصية (PPE)',
      'عمل ساخن (Hot Work) بدون تصريح',
      'تدخين في منطقة غير مخصصة',
      'ترك معدات أو مواد خطرة بدون تأمين',
    ],
  },
  {
    id: 'environmental_spill',
    labelAr: 'اتساخ / تسرب / حالة بيئية',
    details: [
      'تسرب مياه من السقف أو ديكورات الجبس',
      'تسرب مياه من وحدات التكييف (HVAC) أو مجاري التكثيف',
      'تسرب مياه من تمديدات السباكة أو دورات المياه',
      'انزلاق / تجمع مياه أو سوائل على أرضية الممر أو المصاعد',
      'انسداد في تصريف المياه (صفاية / مجرى تصريف)',
      'انسكاب زيوت أو شحوم أو بقايا طعام',
      'تراكم نفايات أو مخلفات في ممر الطوارئ أو الدرج',
      'أوساخ أو بقع أو مخلفات أعمال مقاولين في الموقع',
      'روائح كريهة أو انسكاب مواد كيميائية/منظفات',
    ],
  },
];

export const DEFAULT_SAFETY_FOLLOWUP_CATEGORIES: CustomObservationCategoryOption[] = [
  {
    id: 'first_aid_kits',
    labelAr: 'صناديق الاسعافات الاولية',
    details: [
      'تشييك يومي وسلامة المحتويات',
      'إعادة تعبئة نواقص المستلزمات الطبية',
      'استبدال مستلزمات منتهية الصلاحية',
    ],
  },
  {
    id: 'restaurants_offices_fire_equipment',
    labelAr: 'معدات الإطفاء في المطاعم والمكاتب',
    details: [
      'فحص دوري لطفايات الحريق (الضغط والصلاحية)',
      'فحص بطانية الحريق في المطابخ (Fire Blanket)',
      'فحص نظام إطفاء الهود والمداخن (Kitchen Hood Suppression)',
    ],
  },
  {
    id: 'emergency_exits_routes',
    labelAr: 'مخارج الطوارئ والمسارات',
    details: [
      'التأكد من خلو ممرات الهروب وأبواب الطوارئ من العوائق',
      'فحص لوحات الخروج (EXIT) وإضاءة الطوارئ',
    ],
  },
  {
    id: 'work_permits_contractors',
    labelAr: 'متابعة تصاريح العمل والمقاولين',
    details: [
      'متابعة التزام المقاولين باشتراطات السلامة أثناء العمل',
      'التأكد من وجود تصريح عمل ساري المفعول (PTW)',
    ],
  },
];

export const DEFAULT_FIRST_AID_COMPREHENSIVE_LOCATIONS: string[] = [
  'المكاتب الإدارية',
  'مطعم حديقة الشاهي',
  'مطعم الياسمين',
  'مطعم العنبر',
  'مطعم الزهراء',
];

const LEGACY_V2_ENVIRONMENTAL_SPILL_DETAILS = new Set<string>([
  'وجود أوساخ / بقع / غبار في مرش الحريق',
  'انزلاق / انسكاب مياه أو سوائل على الأرضية',
  'تراكم أوساخ أو نفايات في ممر الطوارئ',
  'اتساخ أو انسداد في صفاية التصريف',
  'انسكاب زيوت أو شحوم',
]);

const LEGACY_V2_FIRE_COMPONENT_LABELS: Partial<
  Record<FireSystemComponentKey, string>
> = {
  smoke_detector: 'كاشف دخان',
  fire_sprinklers: 'مرش حريق',
  manual_call_point: 'كاسر يدوي',
  alarm_bell: 'جرس إنذار',
  fire_extinguisher: 'طفاية حريق',
  fire_hose_reel: 'صندوق خرطوم',
  fire_door: 'باب مقاوم للحريق',
  fire_alarm_panel: 'لوحة إنذار FACP',
  emergency_lighting: 'إضاءة طوارئ',
};

export const DEFAULT_OBSERVATION_CHIPS_BY_TYPE: Record<string, string[]> = {
  safety_violation: [
    'إعاقة مخرج أو ممر طوارئ بعربات أو مواد',
    'باب طوارئ مفتوح أو مثبت بعائق',
    'تخزين مواد داخل غرفة كهرباء أو ميكانيكا',
    'تكديس بضائع قريبة من مرشات الإطفاء',
    'عدم التزام بمعدات الوقاية الشخصية (PPE)',
    'تمديدات كهربائية مكشوفة أو محملة',
  ],
  water_housekeeping: [
    'تسرب مياه من السقف أو ديكورات الجبس',
    'تسرب مياه من وحدات التكييف (HVAC) أو مجاري التكثيف',
    'تسرب مياه من تمديدات السباكة أو دورات المياه',
    'انزلاق / تجمع مياه أو سوائل على أرضية الممر أو المصاعد',
    'انسداد في تصريف المياه (صفاية / مجرى تصريف)',
    'انسكاب زيوت أو شحوم أو بقايا طعام',
    'تراكم نفايات أو مخلفات في ممر الطوارئ أو الدرج',
    'أوساخ أو بقع أو مخلفات أعمال مقاولين في الموقع',
    'روائح كريهة أو انسكاب مواد كيميائية/منظفات',
  ],
  field_incident: [
    'حادث وشيك بدون إصابات',
    'تلف بسيط في ممتلكات الفندق',
    'احتجاز داخل مصعد',
    'انقطاع تيار كهربائي جزئي',
  ],
  maintenance_followup: [
    'أعمال ساخنة / لحام بتصريح عمل',
    'صيانة أنظمة الإطفاء والإنذار',
    'أعمال كهرباء أو تكييف',
    'أعمال دهان أو ترميم',
  ],
};

export const DEFAULT_FIRE_COMPONENT_CHIPS: CustomFireComponentOption[] = [
  { labelAr: 'كاشف دخان / حرارة', key: 'smoke_detector' },
  { labelAr: 'مرش حريق (Sprinkler)', key: 'fire_sprinklers' },
  { labelAr: 'كاسر يدوي (Manual Call Point)', key: 'manual_call_point' },
  { labelAr: 'جرس إنذار / فلاشر (Sounder/Strobe)', key: 'alarm_bell' },
  { labelAr: 'طفاية حريق (Fire Extinguisher)', key: 'fire_extinguisher' },
  { labelAr: 'صندوق خرطوم حريق (Fire Hose Cabinet)', key: 'fire_hose_reel' },
  { labelAr: 'باب مقاوم للحريق (Fire Door)', key: 'fire_door' },
  { labelAr: 'لوحة إنذار (FACP)', key: 'fire_alarm_panel' },
  { labelAr: 'إضاءة طوارئ / لوحة مخرج (EXIT)', key: 'emergency_lighting' },
];

export const DEFAULT_FIRE_FAULTS_BY_COMPONENT: Record<string, string[]> = {
  smoke_detector: [
    'وميض لمبة العطل / تنبيه صيانة (Fault LED)',
    'انبعاث إنذار كاذب متكرر',
    'كاشف مخلوع أو متدلي من السقف',
    'وجود غطاء بلاستيكي أو غبار/دهان يحجب الحساس',
    'تلف أو كسر في الهيكل الخارجي',
  ],
  fire_sprinklers: [
    'تسرب أو تنقيط مياه من رأس المرش',
    'وجود عائق أو تخزين مرتفع يحجب تغطية المرش',
    'وجود طلاء (بوية) أو أوساخ/غبار كثيف على رأس المرش',
    'تلف ميكانيكي أو انبعاج في رأس المرش أو الإطار',
    'غطاء الحماية (Escutcheon) مفقود أو ساقط',
  ],
  manual_call_point: [
    'زجاج مكسور أو مضغوط (يحتاج إعادة ضبط)',
    'الغطاء الواقي الشفاف مفقود أو مكسور',
    'عطل في لمبة البيان أو فصل في التوصيل',
    'محجوب بأثاث أو لوحات إعلانية',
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
    'مفقودة من موقعها أو محجوبة بعوائق',
  ],
  fire_hose_reel: [
    'تسرب مياه من المحبس الداخلي',
    'تشابك الخرطوم أو تمزقه أو تلف القاذف',
    'باب الصندوق مكسور أو عالق ولا يفتح بسلاسة',
    'الصندوق محجوب بمعدات أو عوائق',
    'نقص في محتويات الصندوق (طفاية / مفتاح ربط)',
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
    'عطل في البطاريات الاحتياطية أو مصدر الطاقة',
  ],
  emergency_lighting: [
    'الإضاءة مطفأة بالكامل أو ضعيفة',
    'عطل في البطارية الاحتياطية عند انقطاع التيار',
    'اللوحة الإرشادية مكسورة أو غير واضحة',
    'مائلة أو غير مثبتة بإحكام في السقف/الجدار',
  ],
};

export const DEFAULT_FIRE_FAULT_CHIPS: string[] = [
  'عطل فني / إنذار خاطئ',
  'تلف أو كسر',
  'يحتاج صيانة وإعادة تعبئة',
  'مفقود أو محجوب',
];

export function getFireComponentFaultStorageKey(
  comp?: CustomFireComponentOption | null
): string {
  if (!comp) return 'smoke_detector';
  return comp.key && comp.key !== 'other_component'
    ? comp.key
    : comp.labelAr.trim() || 'other_component';
}

export function resolveFireFaultsForComponent(
  config: ReportBuilderConfig,
  comp?: CustomFireComponentOption | null
): string[] {
  const map = config.fireFaultsByComponent || {};
  if (comp) {
    const storageKey = getFireComponentFaultStorageKey(comp);
    if (Array.isArray(map[storageKey]) && map[storageKey].length > 0) {
      return map[storageKey];
    }
    if (Array.isArray(map[comp.labelAr]) && map[comp.labelAr].length > 0) {
      return map[comp.labelAr];
    }
    if (
      comp.key &&
      Array.isArray(DEFAULT_FIRE_FAULTS_BY_COMPONENT[comp.key]) &&
      DEFAULT_FIRE_FAULTS_BY_COMPONENT[comp.key].length > 0
    ) {
      return DEFAULT_FIRE_FAULTS_BY_COMPONENT[comp.key];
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
      if (
        rawVersion < 4 &&
        !parsed.some((rt) => isSafetyFollowupReportType(rt.key, rt.labelAr))
      ) {
        parsed.push({
          key: 'safety_followup',
          labelAr: 'متابعة اعمال السلامة',
          workflowTrack: 'report_issue',
          category: 'report',
        });
      }
      reportTypes = parsed;
    }
  }

  // 3. 2-Tier Observation Categories & Specific Details (Tier 2A + Tier 2B)
  let observationCategories = defaults.observationCategories;
  if (Array.isArray(obj.observationCategories)) {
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
      let resolvedDetails =
        cleanedDetails.length > 0
          ? cleanedDetails
          : fallbackDefault
            ? [...fallbackDefault.details]
            : [labelAr];

      // Upgrade v1/v2 environmental_spill details to the expanded v3 water/housekeeping list
      // while preserving any custom Support (0000) additions.
      if (
        rawVersion < 3 &&
        (id === 'environmental_spill' ||
          labelAr === 'اتساخ / تسرب / حالة بيئية') &&
        fallbackDefault
      ) {
        const extraCustom = cleanedDetails.filter(
          (d) =>
            !LEGACY_V2_ENVIRONMENTAL_SPILL_DETAILS.has(d) &&
            !fallbackDefault.details.includes(d)
        );
        resolvedDetails = [...fallbackDefault.details, ...extraCustom];
      }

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

  // 3B. Dedicated Safety Follow-up Categories ("متابعة اعمال السلامة")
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
      const labelAr = cleanLabel(rec.labelAr ?? rec.ar ?? rec.label);
      if (!labelAr || seenLabels.has(labelAr)) continue;
      const rawId = cleanLabel(rec.id) || `sf_cat_${i + 1}`;
      const id = seenIds.has(rawId) ? `${rawId}_${i + 1}` : rawId;
      seenIds.add(id);
      seenLabels.add(labelAr);
      const cleanedDetails = Array.isArray(rec.details)
        ? dedupeStrings(rec.details)
        : [];
      const fallbackDefault = DEFAULT_SAFETY_FOLLOWUP_CATEGORIES.find(
        (d) => d.id === id || d.labelAr === labelAr
      );
      parsed.push({
        id,
        labelAr,
        details:
          cleanedDetails.length > 0
            ? cleanedDetails
            : fallbackDefault
              ? [...fallbackDefault.details]
              : [labelAr],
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

  // 5. Fire Component Chips (auto-upgrades legacy v1/v2 default labels to detailed v3 labels)
  let fireComponentChips = defaults.fireComponentChips;
  if (Array.isArray(obj.fireComponentChips)) {
    const seen = new Set<string>();
    const parsed: CustomFireComponentOption[] = [];
    for (const entry of obj.fireComponentChips) {
      if (typeof entry === 'string') {
        const labelAr = cleanLabel(entry);
        if (!labelAr || seen.has(labelAr)) continue;
        seen.add(labelAr);
        parsed.push({ labelAr, key: 'other_component' });
      } else if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        let labelAr = cleanLabel(rec.labelAr ?? rec.ar);
        if (!labelAr) continue;
        const key = VALID_FIRE_COMPONENT_KEYS.has(
          rec.key as FireSystemComponentKey
        )
          ? (rec.key as FireSystemComponentKey)
          : 'other_component';
        if (rawVersion < 3 && LEGACY_V2_FIRE_COMPONENT_LABELS[key] === labelAr) {
          const upgraded = DEFAULT_FIRE_COMPONENT_CHIPS.find(
            (d) => d.key === key
          );
          if (upgraded) {
            labelAr = upgraded.labelAr;
          }
        }
        if (seen.has(labelAr)) continue;
        seen.add(labelAr);
        parsed.push({ labelAr, key });
      }
    }
    if (parsed.length > 0) {
      fireComponentChips = parsed;
    }
  }

  // 6. Fire Fault Chips (global fallback) & Component-Specific Fire Fault Map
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
    const storageKey = getFireComponentFaultStorageKey(comp);
    if (
      !Array.isArray(fireFaultsByComponent[storageKey]) ||
      fireFaultsByComponent[storageKey].length === 0
    ) {
      fireFaultsByComponent[storageKey] = [
        ...(DEFAULT_FIRE_FAULTS_BY_COMPONENT[comp.key] || fireFaultChips),
      ];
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
