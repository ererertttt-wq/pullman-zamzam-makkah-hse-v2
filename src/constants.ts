import type {
  DailyInspectionAxis,
  HotelAreaOption,
  InspectionFrequencyKey,
  UserAccount,
} from './types';
export type { DailyInspectionAxis, HotelAreaOption };

export const STORAGE_KEY = 'pzm_zamzam_hse_state_v2';
export const SESSION_USER_KEY = 'pzm_zamzam_hse_active_user_id';
export const WIN_BACKUP_PREFIX = 'PZM_ZAMZAM_HSE_V2::';

export const HOTEL_FLOORS: string[] = [
  'P13',
  'P12',
  'P11',
  'M2',
  'M1',
  ...Array.from({ length: 33 }, (_, idx) => String(idx + 1).padStart(2, '0')),
];

export interface FloorZoneOption {
  value: string;
  ar: string;
  en: string;
}

export const FLOOR_ZONES: FloorZoneOption[] = [
  {
    value: 'Zone 1',
    ar: 'المنطقة 1',
    en: 'Zone 1',
  },
  {
    value: 'Zone 2',
    ar: 'المنطقة 2',
    en: 'Zone 2',
  },
  {
    value: 'Zone 1 & Zone 2',
    ar: 'المنطقة 1 والمنطقة 2',
    en: 'Zone 1 & Zone 2',
  },
];

export interface ChecklistItem {
  id: string;
  ar: string;
  en: string;
}

export interface InspectionTemplate {
  id: string;
  ar: string;
  en: string;
  descAr: string;
  descEn: string;
  defaultAreaValue: string;
  defaultTitleAr: string;
  defaultTitleEn: string;
  items: ChecklistItem[];
}

export const FLOOR_CHECKLIST_ITEMS: ChecklistItem[] = [
  {
    id: 'exits',
    ar: 'خلو ممرات الطوارئ وسهولة فتح الأبواب المقاومة للحريق',
    en: 'Emergency exit routes clear & fire doors operable',
  },
  {
    id: 'extinguishers',
    ar: 'جاهزية طفايات الحريق وصلاحية الفحص والضغط',
    en: 'Fire extinguishers accessible, charged & inspection valid',
  },
  {
    id: 'alarms',
    ar: 'سلامة كواشف الدخان وأجراس الإنذار والإضاءة الإرشادية',
    en: 'Smoke detectors, alarm strobes & exit signage illuminated',
  },
  {
    id: 'ppe',
    ar: 'التزام العاملين بمعدات الوقاية الشخصية وسلامة الأرضيات',
    en: 'PPE compliance & slip-free floor surfaces',
  },
];

// HotelAreaOption is defined in ./types and re-exported above.

export const HOTEL_AREAS: HotelAreaOption[] = [
  {
    value: 'المستودعات والمخازن | Warehouses & Storage Rooms',
    ar: 'المستودعات والمخازن',
    en: 'Warehouses & Storage Rooms',
  },
  {
    value: 'غرف النزلاء والممرات | Guest Rooms & Corridors',
    ar: 'غرف النزلاء والممرات',
    en: 'Guest Rooms & Corridors',
  },
  {
    value: 'المكاتب والأقسام الإدارية | Administrative Offices & Departments',
    ar: 'المكاتب والأقسام الإدارية',
    en: 'Administrative Offices & Departments',
  },
  {
    value: 'الغرف الميكانيكية والكهربائية | Mechanical & Electrical (MEP) Rooms',
    ar: 'الغرف الميكانيكية والكهربائية في الأدوار',
    en: 'Floor Mechanical & Electrical (MEP) Rooms',
  },
  {
    value: 'البهو الرئيسي والاستقبال | Main Lobby & Reception',
    ar: 'البهو الرئيسي والاستقبال',
    en: 'Main Lobby & Reception',
  },
  {
    value: 'المطابخ المركزية والمطاعم | Central Kitchens & Restaurants',
    ar: 'المطابخ المركزية والمطاعم',
    en: 'Central Kitchens & Restaurants',
  },
  {
    value: 'جناح إطلالة الحرم | Haram View Wing',
    ar: 'جناح إطلالة الحرم',
    en: 'Haram View Wing',
  },
  {
    value: 'مصاعد النزلاء والخدمة والطوارئ | Guest, Service & Emergency Elevators',
    ar: 'مصاعد النزلاء والخدمة والطوارئ',
    en: 'Guest, Service & Emergency Elevators',
  },
  {
    value: 'غرفة التحكم بالإنذار والحريق (FCC) | Fire Command Center (FCC)',
    ar: 'غرفة التحكم بالإنذار والحريق',
    en: 'Fire Command Center (FCC)',
  },
  {
    value: 'مواقف السيارات والخدمات السفلية | Parking & Sub-Level Services',
    ar: 'مواقف السيارات والخدمات السفلية',
    en: 'Parking & Sub-Level Services',
  },
];

export const DEFAULT_DAILY_INSPECTION_AXES: DailyInspectionAxis[] = [
  {
    key: 'warehouses',
    titleAr: 'حالة المستودعات والمخازن',
    titleEn: 'Warehouses & Storage Rooms',
    descAr: 'الرشاشات، مسافات الأمان، المواد الكيميائية، واستقرار الأرفف.',
    descEn: 'Sprinkler clearance, chemicals, stacking & shelving stability.',
    iconKey: 'warehouse',
    order: 0,
  },
  {
    key: 'serviceFloors',
    titleAr: 'أدوار الخدمات والميزانين P & M',
    titleEn: 'Service & Mezzanine Floors (P & M)',
    descAr: 'المعدات، غرف الكهرباء، الممرات، والمناطق الخدمية.',
    descEn: 'Service areas, MEP rooms, plant equipment & corridors.',
    iconKey: 'building',
    order: 1,
  },
  {
    key: 'guestFloors',
    titleAr: 'أدوار وغرف النزلاء (01–33)',
    titleEn: 'Guest Floors & Rooms (01–33)',
    descAr: 'محددات النوافذ، كواشف الدخان، الممرات، وخرائط الإخلاء.',
    descEn: 'Window restrictors, smoke detectors, corridors & maps.',
    iconKey: 'building',
    order: 2,
  },
  {
    key: 'adminOffices',
    titleAr: 'المكاتب والأقسام الإدارية',
    titleEn: 'Administrative Offices & Departments',
    descAr: 'سلامة التوصيلات الكهربائية، خلو الممرات، والطفايات الأولية.',
    descEn: 'Power strips, office exits, paper clutter & first-aid.',
    iconKey: 'file',
    order: 3,
  },
  {
    key: 'elevators',
    titleAr: 'المصاعد وسلالم الخدمة والطوارئ',
    titleEn: 'Elevators & Emergency Stairwells',
    descAr: 'اتصال الطوارئ، الهبوط التلقائي، خلو السلالم والإضاءة.',
    descEn: 'Emergency intercoms, floor landings, stairwells & ventilation.',
    iconKey: 'building',
    order: 4,
  },
  {
    key: 'emergencyDoors',
    titleAr: 'أبواب الطوارئ ومسارات الهروب',
    titleEn: 'Emergency Doors & Escape Routes',
    descAr: 'سهولة الفتح، غوالق الأبواب التلقائية (Door Closers)، وخلو المسارات.',
    descEn: 'Fire doors latches, panic bars, door closers & zero obstructions.',
    iconKey: 'door',
    order: 5,
  },
  {
    key: 'lighting',
    titleAr: 'الإضاءة العامة وإضاءة الطوارئ',
    titleEn: 'General & Emergency Lighting',
    descAr: 'كشافات الطوارئ الاحتياطية (Emergency Lights) ولوحات التوزيع.',
    descEn: 'Battery backup illumination, corridor lights & signage bulbs.',
    iconKey: 'lightbulb',
    order: 6,
  },
  {
    key: 'escapeSignage',
    titleAr: 'علامات ولوحات الهروب الإرشادية',
    titleEn: 'Evacuation & Escape Directional Signage',
    descAr: 'لوحات Exit المضيئة، اتجاهات الأسهم نحو المخارج، ووضوح الرؤية.',
    descEn: 'Illuminated Exit signs, directional arrows & clear visibility.',
    iconKey: 'signpost',
    order: 7,
  },
];

export const ADMIN_DEPARTMENT_OPTIONS: string[] = [
  'قسم المغسلة',
  'إدارة الموارد البشرية',
  'الإدارة المالية والمحاسبة',
  'إدارة الهندسة والصيانة',
  'إدارة الإشراف الداخلي',
  'إدارة المشتريات والمستودعات',
  'إدارة تقنية المعلومات',
  'إدارة المبيعات والتسويق',
  'إدارة المكاتب الأمامية والاستقبال',
  'إدارة الأغذية والمشروبات',
  'قسم الأمن والسلامة',
];

export const ADMIN_OFFICE_FLOORS: string[] = [
  'عام',
  'M1',
  'M2',
  'P11',
  'P12',
  'P13',
  ...Array.from({ length: 33 }, (_, idx) => String(idx + 1).padStart(2, '0')),
];

export const GUEST_ROOMS_CHECKLIST_ITEMS: ChecklistItem[] = [
  {
    id: 'gr_detectors_sprinklers',
    ar: 'جاهزية كواشف الدخان ومرشات الحريق داخل الغرفة وعدم تغطيتها أو العبث بها.',
    en: 'جاهزية كواشف الدخان ومرشات الحريق داخل الغرفة وعدم تغطيتها أو العبث بها.',
  },
  {
    id: 'gr_escape_map',
    ar: 'توفر ووضوح خريطة الهروب المعتمدة خلف باب الغرفة ومطابقتها لموقع الغرفة.',
    en: 'توفر ووضوح خريطة الهروب المعتمدة خلف باب الغرفة ومطابقتها لموقع الغرفة.',
  },
  {
    id: 'gr_electrical_appliances',
    ar: 'سلامة الأفياش الكهربائية والغلايات والمكواة ومجفف الشعر والتكييف دون أسلاك مكشوفة.',
    en: 'سلامة الأفياش الكهربائية والغلايات والمكواة ومجفف الشعر والتكييف دون أسلاك مكشوفة.',
  },
  {
    id: 'gr_windows_doors_locks',
    ar: 'سلامة أقفال النوافذ ومحددات الفتح الآمنة وأقفال الأبواب والإغلاق الذاتي للباب.',
    en: 'سلامة أقفال النوافذ ومحددات الفتح الآمنة وأقفال الأبواب والإغلاق الذاتي للباب.',
  },
  {
    id: 'gr_room_emergency_phone',
    ar: 'سلامة وعمل هاتف الغرفة (وهاتف الطوارئ بالحمام إن وُجد) للاتصال بالاستقبال والطوارئ.',
    en: 'سلامة وعمل هاتف الغرفة (وهاتف الطوارئ بالحمام إن وُجد) للاتصال بالاستقبال والطوارئ.',
  },
  {
    id: 'gr_bathroom_safety',
    ar: 'عدم وجود تسربات مياه بالحمام وسلامة مانعات الانزلاق وتوصيلات المياه والصرف.',
    en: 'عدم وجود تسربات مياه بالحمام وسلامة مانعات الانزلاق وتوصيلات المياه والصرف.',
  },
];

export const CORRIDORS_CHECKLIST_ITEMS: ChecklistItem[] = [
  {
    id: 'cor_clear_pathways',
    ar: 'خلو الممرات ومخارج الطوارئ من عربات الخدمة والأثاث وأي عوائق.',
    en: 'خلو الممرات ومخارج الطوارئ من عربات الخدمة والأثاث وأي عوائق.',
  },
  {
    id: 'cor_fire_doors_self_closing',
    ar: 'سلامة أبواب الطوارئ والسلالم وإغلاقها الذاتي دون أوتاد أو معوقات.',
    en: 'سلامة أبواب الطوارئ والسلالم وإغلاقها الذاتي دون أوتاد أو معوقات.',
  },
  {
    id: 'cor_riser_doors',
    ar: 'إحكام إغلاق وقفل أبواب الرايزر (Riser Doors) وخلوها من أي تخزين بداخلها أو عوائق أمامها.',
    en: 'إحكام إغلاق وقفل أبواب الرايزر (Riser Doors) وخلوها من أي تخزين بداخلها أو عوائق أمامها.',
  },
  {
    id: 'cor_chute_pantry',
    ar: 'سلامة وإغلاق غرفة القمامة (Garbage Chute) ومخزن الخدمة في الدور (Pantry) وخلوهما من تكدس المخلفات والمواد القابلة للاشتعال.',
    en: 'سلامة وإغلاق غرفة القمامة (Garbage Chute) ومخزن الخدمة في الدور (Pantry) وخلوهما من تكدس المخلفات والمواد القابلة للاشتعال.',
  },
  {
    id: 'cor_exit_signs_alarms',
    ar: 'سلامة لوحات مخارج الطوارئ المضيئة (EXIT) وإضاءة الطوارئ وأجراس الإنذار.',
    en: 'سلامة لوحات مخارج الطوارئ المضيئة (EXIT) وإضاءة الطوارئ وأجراس الإنذار.',
  },
  {
    id: 'cor_fire_hose_extinguishers',
    ar: 'صلاحية صناديق خراطيم الحريق وطفايات الحريق في الممر وخلو محيطها من العوائق.',
    en: 'صلاحية صناديق خراطيم الحريق وطفايات الحريق في الممر وخلو محيطها من العوائق.',
  },
  {
    id: 'cor_escape_maps',
    ar: 'توفر ووضوح خرائط الهروب المعتمدة في الممرات وعند المصاعد ومخارج الطوارئ.',
    en: 'توفر ووضوح خرائط الهروب المعتمدة في الممرات وعند المصاعد ومخارج الطوارئ.',
  },
  {
    id: 'cor_emergency_phone',
    ar: 'سلامة وعمل هاتف الطوارئ في الممر للاتصال بالاستقبال وغرفة التحكم.',
    en: 'سلامة وعمل هاتف الطوارئ في الممر للاتصال بالاستقبال وغرفة التحكم.',
  },
];

export const DAILY_INSPECTION_CHECKLIST_ITEMS: ChecklistItem[] = [
  {
    id: 'daily_facp',
    ar: 'فحص لوحات إنذار الحريق (FACP)',
    en: 'فحص لوحات إنذار الحريق (FACP)',
  },
  {
    id: 'daily_exits_stairs',
    ar: 'خلو مخارج الطوارئ والسلالم',
    en: 'خلو مخارج الطوارئ والسلالم',
  },
  {
    id: 'daily_extinguishers_hoses',
    ar: 'صلاحية وضغط طفايات الحريق وصناديق الخراطيم',
    en: 'صلاحية وضغط طفايات الحريق وصناديق الخراطيم',
  },
  {
    id: 'daily_first_aid',
    ar: 'جاهزية حقيبة الإسعافات الأولية',
    en: 'جاهزية حقيبة الإسعافات الأولية',
  },
];

export interface TaskInspectionFrequencyOption {
  key: InspectionFrequencyKey;
  labelAr: string;
  subtitleAr: string;
  items: string[];
  checklistText: string;
}

const DAILY_TASK_ITEMS: string[] = [
  'فحص لوحات إنذار الحريق (FACP)',
  'خلو مخارج الطوارئ والسلالم',
  'صلاحية وضغط طفايات الحريق وصناديق الخراطيم',
  'جاهزية حقيبة الإسعافات الأولية',
];

const WEEKLY_TASK_ITEMS: string[] = [
  'فحص غرف الخدمات والمناور (Riser Doors)',
  'محابس مياه الإطفاء الرئيسية',
  'سلامة الأبواب المقاومة للحريق وأقفال الطوارئ (Panic Bars)',
  'فحص المستودعات والتخزين الآمن',
];

const MONTHLY_TASK_ITEMS: string[] = [
  'فحص وزن وضغط طفايات الحريق وتحديث بطاقات الفحص الشهرية',
  'اختبار إضاءة الطوارئ ولوحات (EXIT)',
  'فحص خراطيم الإطفاء',
  'فحص أنظمة الإخماد في المطابخ (FM-200 / Wet Chemical)',
];

function formatInspectionChecklistText(
  labelAr: string,
  items: string[]
): string {
  return [
    `بنود ${labelAr} المطلوبة:`,
    ...items.map((item, idx) => `${idx + 1}. ${item}`),
  ].join('\n');
}

export const TASK_INSPECTION_FREQUENCIES: TaskInspectionFrequencyOption[] = [
  {
    key: 'daily',
    labelAr: 'فحص يومي',
    subtitleAr: 'اللوحات، المخارج، الطفايات، الإسعافات',
    items: DAILY_TASK_ITEMS,
    checklistText: formatInspectionChecklistText('الفحص اليومي', DAILY_TASK_ITEMS),
  },
  {
    key: 'weekly',
    labelAr: 'فحص أسبوعي',
    subtitleAr: 'غرف الخدمات، المحابس، أبواب الحريق، المستودعات',
    items: WEEKLY_TASK_ITEMS,
    checklistText: formatInspectionChecklistText('الفحص الأسبوعي', WEEKLY_TASK_ITEMS),
  },
  {
    key: 'monthly',
    labelAr: 'فحص شهري',
    subtitleAr: 'وزن الطفايات، إضاءة EXIT، الخراطيم، إخماد المطابخ',
    items: MONTHLY_TASK_ITEMS,
    checklistText: formatInspectionChecklistText('الفحص الشهري', MONTHLY_TASK_ITEMS),
  },
];

export function getInspectionFrequencyLabel(
  frequency?: InspectionFrequencyKey
): string {
  if (!frequency) return '';
  const found = TASK_INSPECTION_FREQUENCIES.find((f) => f.key === frequency);
  return found ? found.labelAr : '';
}

export function inferTaskInspectionFrequency(task: {
  inspectionFrequency?: InspectionFrequencyKey;
  title?: string;
}): InspectionFrequencyKey | undefined {
  if (task.inspectionFrequency) return task.inspectionFrequency;
  const title = (task.title || '').trim();
  if (!title) return undefined;
  if (title.includes('فحص يومي')) return 'daily';
  if (title.includes('فحص أسبوعي')) return 'weekly';
  if (title.includes('فحص شهري')) return 'monthly';
  return undefined;
}

export const INSPECTION_TEMPLATES: InspectionTemplate[] = [
  {
    id: 'corridors_floors',
    ar: 'جولة الطوابق والممرات',
    en: 'جولة الطوابق والممرات',
    descAr:
      'فحص الممرات، مخارج وأبواب الطوارئ، أبواب الرايزر، غرفة القمامة ومخزن الخدمة، خراطيم وطفايات الحريق، وخرائط وهواتف الطوارئ.',
    descEn:
      'فحص الممرات، مخارج وأبواب الطوارئ، أبواب الرايزر، غرفة القمامة ومخزن الخدمة، خراطيم وطفايات الحريق، وخرائط وهواتف الطوارئ.',
    defaultAreaValue: HOTEL_AREAS[1].value,
    defaultTitleAr: 'جولة الطوابق والممرات',
    defaultTitleEn: 'جولة الطوابق والممرات',
    items: CORRIDORS_CHECKLIST_ITEMS,
  },
  {
    id: 'guest_rooms',
    ar: 'جولة غرف النزلاء',
    en: 'جولة غرف النزلاء',
    descAr:
      'فحص كواشف الدخان والمرشات، خريطة الهروب، الأفياش والأجهزة الكهربائية، أقفال النوافذ والأبواب، هاتف الغرفة، وسلامة الحمام.',
    descEn:
      'فحص كواشف الدخان والمرشات، خريطة الهروب، الأفياش والأجهزة الكهربائية، أقفال النوافذ والأبواب، هاتف الغرفة، وسلامة الحمام.',
    defaultAreaValue: HOTEL_AREAS[1].value,
    defaultTitleAr: 'جولة غرف النزلاء',
    defaultTitleEn: 'جولة غرف النزلاء',
    items: GUEST_ROOMS_CHECKLIST_ITEMS,
  },
  {
    id: 'admin_offices',
    ar: 'جولة المكاتب والأقسام الإدارية',
    en: 'جولة المكاتب والأقسام الإدارية',
    descAr:
      'فحص خرائط الهروب، طفايات الحريق، حقائب الإسعافات الأولية، كواشف الدخان، التوصيلات الكهربائية، وخلو الممرات.',
    descEn:
      'فحص خرائط الهروب، طفايات الحريق، حقائب الإسعافات الأولية، كواشف الدخان، التوصيلات الكهربائية، وخلو الممرات.',
    defaultAreaValue: HOTEL_AREAS[2].value,
    defaultTitleAr: 'جولة المكاتب والأقسام الإدارية',
    defaultTitleEn: 'جولة المكاتب والأقسام الإدارية',
    items: [
      {
        id: 'adm_escape_map',
        ar: 'توفر خريطة الهروب المعتمدة في مدخل القسم وعلى كل باب داخل القسم بوضوح.',
        en: 'توفر خريطة الهروب المعتمدة في مدخل القسم وعلى كل باب داخل القسم بوضوح.',
      },
      {
        id: 'adm_fire_extinguisher',
        ar: 'توفر وصلاحية طفاية الحريق في موقع ظاهر وسهل الوصول داخل القسم.',
        en: 'توفر وصلاحية طفاية الحريق في موقع ظاهر وسهل الوصول داخل القسم.',
      },
      {
        id: 'adm_first_aid_kit',
        ar: 'توفر حقيبة الإسعافات الأولية المكتملة الصلاحية والمحتويات داخل القسم.',
        en: 'توفر حقيبة الإسعافات الأولية المكتملة الصلاحية والمحتويات داخل القسم.',
      },
      {
        id: 'adm_smoke_detectors',
        ar: 'سلامة وكفاءة كواشف الدخان وعدم تغطيتها أو وجود عوائق أسفلها.',
        en: 'سلامة وكفاءة كواشف الدخان وعدم تغطيتها أو وجود عوائق أسفلها.',
      },
      {
        id: 'adm_cables_power',
        ar: 'عدم تحميل التوصيلات الكهربائية فوق طاقتها وتنظيم الكابلات بعيداً عن الممرات.',
        en: 'عدم تحميل التوصيلات الكهربائية فوق طاقتها وتنظيم الكابلات بعيداً عن الممرات.',
      },
      {
        id: 'adm_combustibles_exits',
        ar: 'خلو الممرات ومخارج القسم من تكدس الورقيات والكراتين أو أي عوائق.',
        en: 'خلو الممرات ومخارج القسم من تكدس الورقيات والكراتين أو أي عوائق.',
      },
    ],
  },
  {
    id: 'mep_rooms',
    ar: 'جولة غرف الكهرباء والميكانيكا (MEP)',
    en: 'جولة غرف الكهرباء والميكانيكا (MEP)',
    descAr:
      'فحص منع التخزين، قفل الأبواب والرايزر، جاهزية نظام الغاز النظيف (FM-200)، أغطية اللوحات الكهربائية، والتهوية.',
    descEn:
      'فحص منع التخزين، قفل الأبواب والرايزر، جاهزية نظام الغاز النظيف (FM-200)، أغطية اللوحات الكهربائية، والتهوية.',
    defaultAreaValue: HOTEL_AREAS[3].value,
    defaultTitleAr: 'جولة غرف الكهرباء والميكانيكا (MEP)',
    defaultTitleEn: 'جولة غرف الكهرباء والميكانيكا (MEP)',
    items: [
      {
        id: 'mep_zero_storage',
        ar: 'خلو غرفة الكهرباء/الميكانيكا تماماً من أي مواد قابلة للاشتعال أو مستلزمات نظافة أو كراتين.',
        en: 'خلو غرفة الكهرباء/الميكانيكا تماماً من أي مواد قابلة للاشتعال أو مستلزمات نظافة أو كراتين.',
      },
      {
        id: 'mep_warning_access',
        ar: 'إحكام إغلاق وقفل أبواب غرف الكهرباء والرايزر ووجود لوحة تحذير «خطر كهربائي» ومنع دخول غير المصرح لهم.',
        en: 'إحكام إغلاق وقفل أبواب غرف الكهرباء والرايزر ووجود لوحة تحذير «خطر كهربائي» ومنع دخول غير المصرح لهم.',
      },
      {
        id: 'mep_fm200_system',
        ar: 'جاهزية نظام الإطفاء بالغاز النظيف (FM-200) وسلامة ضغط الأسطوانات ووضع اللوحة على الحالة الطبيعية (Auto / Normal) بدلاً من طفاية CO2.',
        en: 'جاهزية نظام الإطفاء بالغاز النظيف (FM-200) وسلامة ضغط الأسطوانات ووضع اللوحة على الحالة الطبيعية (Auto / Normal) بدلاً من طفاية CO2.',
      },
      {
        id: 'mep_panels_integrity',
        ar: 'إغلاق أغطية اللوحات الكهربائية وترقيمها وخلوها من السخونة غير الطبيعية أو الروائح.',
        en: 'إغلاق أغطية اللوحات الكهربائية وترقيمها وخلوها من السخونة غير الطبيعية أو الروائح.',
      },
      {
        id: 'mep_pipes_ventilation',
        ar: 'سلامة التهوية والتبريد داخل الغرفة وعدم وجود تسربات مياه أو زيوت قرب القواطع واللوحات.',
        en: 'سلامة التهوية والتبريد داخل الغرفة وعدم وجود تسربات مياه أو زيوت قرب القواطع واللوحات.',
      },
    ],
  },
  {
    id: 'warehouse',
    ar: 'جولة المستودعات والمخازن',
    en: 'جولة المستودعات والمخازن',
    descAr:
      'فحص مسافة الأمان أسفل المرشات، ثبات الأرفف، فصل الكيميائيات وصحائف (SDS)، خلو الممرات، والتهوية.',
    descEn:
      'فحص مسافة الأمان أسفل المرشات، ثبات الأرفف، فصل الكيميائيات وصحائف (SDS)، خلو الممرات، والتهوية.',
    defaultAreaValue: HOTEL_AREAS[0].value,
    defaultTitleAr: 'جولة المستودعات والمخازن',
    defaultTitleEn: 'جولة المستودعات والمخازن',
    items: [
      {
        id: 'wh_sprinkler_clearance',
        ar: 'ترك مسافة أمان لا تقل عن 45–50 سم أسفل رؤوس مرشات الإطفاء وعدم تكديس البضائع للسقف.',
        en: 'ترك مسافة أمان لا تقل عن 45–50 سم أسفل رؤوس مرشات الإطفاء وعدم تكديس البضائع للسقف.',
      },
      {
        id: 'wh_racking_stability',
        ar: 'ثبات الأرفف المعدنية وسلامة قواعدها وتوزيع الأحمال الثقيلة في المستويات السفلية.',
        en: 'ثبات الأرفف المعدنية وسلامة قواعدها وتوزيع الأحمال الثقيلة في المستويات السفلية.',
      },
      {
        id: 'wh_chemicals_sds',
        ar: 'فصل المواد الكيميائية والمنظفات في خزائن مخصصة وتوفر صحائف بيانات السلامة (SDS).',
        en: 'فصل المواد الكيميائية والمنظفات في خزائن مخصصة وتوفر صحائف بيانات السلامة (SDS).',
      },
      {
        id: 'wh_aisles_exits',
        ar: 'خلو الممرات ومخارج الطوارئ ولوحات التوزيع وطفايات الحريق من أي عوائق.',
        en: 'خلو الممرات ومخارج الطوارئ ولوحات التوزيع وطفايات الحريق من أي عوائق.',
      },
      {
        id: 'wh_lighting_spills',
        ar: 'سلامة الإضاءة والتهوية وخلو الأرضيات من الانسكابات وتوفر طقم احتواء التسربات.',
        en: 'سلامة الإضاءة والتهوية وخلو الأرضيات من الانسكابات وتوفر طقم احتواء التسربات.',
      },
    ],
  },
  {
    id: 'kitchens_restaurants',
    ar: 'جولة المطابخ والمطاعم',
    en: 'جولة المطابخ والمطاعم',
    descAr:
      'فحص أنظمة الإطفاء والطفايات، خلو الأرضيات والممرات من الزيوت والعوائق، فصل المنظفات، وحقيبة الإسعافات وأحذية السلامة.',
    descEn:
      'فحص أنظمة الإطفاء والطفايات، خلو الأرضيات والممرات من الزيوت والعوائق، فصل المنظفات، وحقيبة الإسعافات وأحذية السلامة.',
    defaultAreaValue: HOTEL_AREAS[5].value,
    defaultTitleAr: 'جولة المطابخ والمطاعم',
    defaultTitleEn: 'جولة المطابخ والمطاعم',
    items: [
      {
        id: 'kit_suppression_extinguishers',
        ar: 'جاهزية أنظمة الإطفاء وطفايات الحريق المتوفرة بالموقع وسهولة الوصول إليها.',
        en: 'جاهزية أنظمة الإطفاء وطفايات الحريق المتوفرة بالموقع وسهولة الوصول إليها.',
      },
      {
        id: 'kit_floors_exits',
        ar: 'خلو الأرضيات من الزيوت والانسكابات وخلو ممرات المطبخ وصالة المطعم ومخارج الطوارئ من العوائق.',
        en: 'خلو الأرضيات من الزيوت والانسكابات وخلو ممرات المطبخ وصالة المطعم ومخارج الطوارئ من العوائق.',
      },
      {
        id: 'kit_chemicals_storage',
        ar: 'فصل المواد الكيميائية والمنظفات في خزانة مخصصة بعيداً عن الأغذية ومصادر الحرارة.',
        en: 'فصل المواد الكيميائية والمنظفات في خزانة مخصصة بعيداً عن الأغذية ومصادر الحرارة.',
      },
      {
        id: 'kit_first_aid_footwear',
        ar: 'توفر حقيبة إسعافات أولية مكتملة (للحروق والجروح) والتزام الطاقم بأحذية السلامة المانعة للانزلاق.',
        en: 'توفر حقيبة إسعافات أولية مكتملة (للحروق والجروح) والتزام الطاقم بأحذية السلامة المانعة للانزلاق.',
      },
    ],
  },
  {
    id: 'first_aid_kits',
    ar: 'جولة تفتيش حقائب الإسعافات الأولية',
    en: 'جولة تفتيش حقائب الإسعافات الأولية',
    descAr:
      'فحص موقع الحقيبة المعتمد، نظافة الصندوق والإغلاق، اكتمال المستلزمات، تواريخ الصلاحية، وبطاقة الفحص الدوري.',
    descEn:
      'فحص موقع الحقيبة المعتمد، نظافة الصندوق والإغلاق، اكتمال المستلزمات، تواريخ الصلاحية، وبطاقة الفحص الدوري.',
    defaultAreaValue: HOTEL_AREAS[4].value,
    defaultTitleAr: 'جولة تفتيش حقائب الإسعافات الأولية',
    defaultTitleEn: 'جولة تفتيش حقائب الإسعافات الأولية',
    items: [
      {
        id: 'fak_location_access',
        ar: 'وجود الحقيبة في موقعها المعتمد والواضح وسهولة الوصول إليها دون عوائق.',
        en: 'وجود الحقيبة في موقعها المعتمد والواضح وسهولة الوصول إليها دون عوائق.',
      },
      {
        id: 'fak_box_cleanliness',
        ar: 'نظافة صندوق الحقيبة وسلامة الإغلاق واللافتة الإرشادية.',
        en: 'نظافة صندوق الحقيبة وسلامة الإغلاق واللافتة الإرشادية.',
      },
      {
        id: 'fak_supplies_complete',
        ar: 'اكتمال المستلزمات الأساسية (ضمادات، شاش معقم، لاصق طبي، قفازات، مقص، ومطهرات) دون نقص.',
        en: 'اكتمال المستلزمات الأساسية (ضمادات، شاش معقم، لاصق طبي، قفازات، مقص، ومطهرات) دون نقص.',
      },
      {
        id: 'fak_expiry_dates',
        ar: 'سريان تواريخ صلاحية جميع المواد والمطهرات وخلوها من أي مواد منتهية الصلاحية.',
        en: 'سريان تواريخ صلاحية جميع المواد والمطهرات وخلوها من أي مواد منتهية الصلاحية.',
      },
      {
        id: 'fak_inspection_card',
        ar: 'تحديث بطاقة الفحص الدوري داخل الحقيبة بتاريخ الفحص واسم المفتش.',
        en: 'تحديث بطاقة الفحص الدوري داخل الحقيبة بتاريخ الفحص واسم المفتش.',
      },
    ],
  },
];

export interface SupervisorReportTemplate {
  id: string;
  category: 'report' | 'incident' | 'inspection';
  severity: 'low' | 'medium' | 'high';
  titleAr: string;
  titleEn: string;
  notesPromptAr: string;
  notesPromptEn: string;
}

export const SUPERVISOR_REPORT_TEMPLATES: SupervisorReportTemplate[] = [
  {
    id: 'tpl_near_miss',
    category: 'incident',
    severity: 'medium',
    titleAr: 'تقرير حادث وشيك',
    titleEn: 'تقرير حادث وشيك',
    notesPromptAr:
      'رصد موقف كاد أن يؤدي إلى وقوع إصابة أو تلف في المنشأة، وتمت المباشرة الميدانية الفورية وتأمين الموقع ورفع التوصيات الوقائية لمنع التكرار.',
    notesPromptEn:
      'رصد موقف كاد أن يؤدي إلى وقوع إصابة أو تلف في المنشأة، وتمت المباشرة الميدانية الفورية وتأمين الموقع ورفع التوصيات الوقائية لمنع التكرار.',
  },
  {
    id: 'tpl_exit_blockage',
    category: 'incident',
    severity: 'high',
    titleAr: 'بلاغ إشغال عائق لمخرج أو باب طوارئ',
    titleEn: 'بلاغ إشغال عائق لمخرج أو باب طوارئ',
    notesPromptAr:
      'رصد عائق في مسار أو باب طوارئ، وتم التنسيق الفوري مع القسم المعني لإزالة العائق وإعادة فتح المسار وفق اشتراطات السلامة.',
    notesPromptEn:
      'رصد عائق في مسار أو باب طوارئ، وتم التنسيق الفوري مع القسم المعني لإزالة العائق وإعادة فتح المسار وفق اشتراطات السلامة.',
  },
  {
    id: 'tpl_fire_system_fault',
    category: 'incident',
    severity: 'high',
    titleAr: 'بلاغ عطل أو إنذار بنظام الإطفاء والإنذار',
    titleEn: 'بلاغ عطل أو إنذار بنظام الإطفاء والإنذار',
    notesPromptAr:
      'رصد عطل أو إنذار في نظام الإطفاء والإنذار، وتم الفحص الميداني والتنسيق الفوري مع الجهة الفنية المختصة.',
    notesPromptEn:
      'رصد عطل أو إنذار في نظام الإطفاء والإنذار، وتم الفحص الميداني والتنسيق الفوري مع الجهة الفنية المختصة.',
  },
  {
    id: 'tpl_chemical_spill',
    category: 'incident',
    severity: 'medium',
    titleAr: 'تقرير تسرب مائي / مواد تنظيف كيميائية',
    titleEn: 'تقرير تسرب مائي / مواد تنظيف كيميائية',
    notesPromptAr:
      'رصد تسرب مائي أو مواد تنظيف في الموقع، وتم وضع اللوحات التحذيرية للأرضية الرطبة والتنسيق لتنظيف وتجفيف الموقع بالكامل.',
    notesPromptEn:
      'رصد تسرب مائي أو مواد تنظيف في الموقع، وتم وضع اللوحات التحذيرية للأرضية الرطبة والتنسيق لتنظيف وتجفيف الموقع بالكامل.',
  },
  {
    id: 'tpl_routine_shift_summary',
    category: 'report',
    severity: 'low',
    titleAr: 'تقرير دوري لملخص عمليات السلامة خلال الوردية',
    titleEn: 'تقرير دوري لملخص عمليات السلامة خلال الوردية',
    notesPromptAr:
      'توثيق الجولات التفتيشية للطوابق ومناطق النزلاء ومتابعة المهام الميدانية والتأكد من جاهزية أنظمة السلامة خلال الوردية.',
    notesPromptEn:
      'توثيق الجولات التفتيشية للطوابق ومناطق النزلاء ومتابعة المهام الميدانية والتأكد من جاهزية أنظمة السلامة خلال الوردية.',
  },
];

export function getCoreSeedUsers(): UserAccount[] {
  return [
    {
      id: 'core-mgr-3569',
      loginId: '3569',
      username: 'mohammad.alosaimi',
      email: 'mohammed.ayed555@gmail.com',
      pin: 'sha256$a7f3c91e4b82d605f193c284$aba24bd4832826945b2e93580317bdf8af6fe110385b3fac943430fd29af7f8e',
      name: 'محمد العصيمي | Mohammad Al-Osaimi',
      nameAr: 'محمد العصيمي',
      nameEn: 'Mohammad Al-Osaimi',
      role: 'manager',
      roles: ['manager', 'deputy_manager'],
      department: 'إدارة السلامة والصحة المهنية',
      isCore: true,
    },
    {
      id: 'core-sup-0000',
      loginId: '0000',
      username: 'support',
      email: '',
      pin: 'sha256$e4b19d70c2f8a356810de47b$d577c9a4997efec1671f8b4b9ddae3a7921ec770d563a3d2f6deb21a1688ad65',
      name: 'الدعم الفني | Technical Support',
      nameAr: 'الدعم الفني',
      nameEn: 'Technical Support',
      role: 'manager',
      roles: ['manager', 'deputy_manager'],
      department: 'إدارة السلامة والصحة المهنية',
      isCore: true,
    },
    {
      id: 'core-qa-9999',
      loginId: '9999',
      username: 'qa.tester',
      email: '',
      pin: 'sha256$c9a4e71b80f2d3569910ab4c$55e631f7dc2a4238eaf281edf5cd95cdcd3da2800f5e2273f3abff39e82c5cd8',
      name: 'تجربة مشرف سلامة / اختبار',
      nameAr: 'تجربة مشرف سلامة / اختبار',
      nameEn: 'QA Safety Supervisor / Tester',
      role: 'supervisor',
      roles: ['supervisor', 'officer'],
      department: 'إدارة السلامة والصحة المهنية',
      isCore: true,
    },
  ];
}



