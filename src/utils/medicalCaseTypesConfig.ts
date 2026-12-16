import type {
  CustomMedicalCaseCategory,
  CustomMedicalCaseCondition,
  MedicalCaseTypeKey,
  MedicalCaseTypesConfig,
} from '../types';

const STORAGE_KEY = 'pullman_hse_medical_case_types_config_v3';
export const CURRENT_MEDICAL_CASE_SCHEMA_VERSION = 3;

const VALID_LEGACY_KEYS: MedicalCaseTypeKey[] = [
  'fainting_dizziness',
  'blood_sugar',
  'blood_pressure',
  'shortness_of_breath',
  'chest_pain',
  'injury_wound',
  'fall_fracture',
  'burn',
  'general_fatigue',
  'blood_sugar_pressure',
  'other',
];

export const DEFAULT_MEDICAL_CASE_CATEGORIES: CustomMedicalCaseCategory[] = [
  {
    id: 'cat-injuries-accidents',
    labelAr: 'إصابات وحوادث',
    conditions: [
      {
        id: 'cond-superficial-wound',
        labelAr: 'جرح سطحي',
        legacyKey: 'injury_wound',
      },
      {
        id: 'cond-deep-wound-bleeding',
        labelAr: 'جرح عميق / نزيف',
        legacyKey: 'injury_wound',
      },
      {
        id: 'cond-fall-slip',
        labelAr: 'سقوط / انزلاق',
        legacyKey: 'fall_fracture',
      },
      {
        id: 'cond-suspected-fracture',
        labelAr: 'اشتباه كسر',
        legacyKey: 'fall_fracture',
      },
      {
        id: 'cond-joint-sprain',
        labelAr: 'التواء مفصل',
        legacyKey: 'fall_fracture',
      },
      {
        id: 'cond-minor-burn',
        labelAr: 'حرق بسيط',
        legacyKey: 'burn',
      },
      {
        id: 'cond-moderate-severe-burn',
        labelAr: 'حرق متوسط أو شديد',
        legacyKey: 'burn',
      },
      {
        id: 'cond-head-injury',
        labelAr: 'إصابة رأس',
        legacyKey: 'injury_wound',
      },
      {
        id: 'cond-bruise-contusion',
        labelAr: 'كدمة أو رضوض',
        legacyKey: 'injury_wound',
      },
    ],
  },
  {
    id: 'cat-internal-vitals',
    labelAr: 'حالات باطنية ومؤشرات حيوية',
    conditions: [
      {
        id: 'cond-low-blood-sugar',
        labelAr: 'هبوط مستوى السكر',
        legacyKey: 'blood_sugar',
      },
      {
        id: 'cond-high-blood-sugar',
        labelAr: 'ارتفاع مستوى السكر',
        legacyKey: 'blood_sugar',
      },
      {
        id: 'cond-low-blood-pressure',
        labelAr: 'انخفاض ضغط الدم',
        legacyKey: 'blood_pressure',
      },
      {
        id: 'cond-high-blood-pressure',
        labelAr: 'ارتفاع ضغط الدم',
        legacyKey: 'blood_pressure',
      },
      {
        id: 'cond-fainting',
        labelAr: 'حالة إغماء',
        legacyKey: 'fainting_dizziness',
      },
      {
        id: 'cond-dizziness-vertigo',
        labelAr: 'دوخة / دوار',
        legacyKey: 'fainting_dizziness',
      },
      {
        id: 'cond-shortness-breath',
        labelAr: 'ضيق في التنفس',
        legacyKey: 'shortness_of_breath',
      },
      {
        id: 'cond-asthma-attack',
        labelAr: 'أزمة ربو',
        legacyKey: 'shortness_of_breath',
      },
      {
        id: 'cond-heat-exhaustion',
        labelAr: 'إجهاد حراري',
        legacyKey: 'burn',
      },
      {
        id: 'cond-dehydration',
        labelAr: 'جفاف',
        legacyKey: 'burn',
      },
      {
        id: 'cond-vomiting-nausea-cramps',
        labelAr: 'قيء / غثيان / مغص',
        legacyKey: 'general_fatigue',
      },
      {
        id: 'cond-high-fever',
        labelAr: 'ارتفاع درجة الحرارة / حمى',
        legacyKey: 'general_fatigue',
      },
      {
        id: 'cond-general-fatigue-exhaustion',
        labelAr: 'إعياء / تعب عام',
        legacyKey: 'general_fatigue',
      },
    ],
  },
  {
    id: 'cat-critical-emergency',
    labelAr: 'حالات طارئة وحرجة',
    conditions: [
      {
        id: 'cond-chest-pain',
        labelAr: 'ألم في الصدر',
        legacyKey: 'chest_pain',
      },
      {
        id: 'cond-suspected-cardiac',
        labelAr: 'اشتباه حالة قلبية',
        legacyKey: 'chest_pain',
      },
      {
        id: 'cond-loss-consciousness',
        labelAr: 'فقدان وعي كامل',
        legacyKey: 'fainting_dizziness',
      },
      {
        id: 'cond-respiratory-arrest-cpr',
        labelAr: 'توقف تنفس / إنعاش قلبي',
        legacyKey: 'other',
      },
      {
        id: 'cond-seizure',
        labelAr: 'نوبة تشنج / صرع',
        legacyKey: 'other',
      },
      {
        id: 'cond-severe-bleeding',
        labelAr: 'نزيف حاد',
        legacyKey: 'injury_wound',
      },
      {
        id: 'cond-choking-airway',
        labelAr: 'اختناق / انسداد مجرى الهواء',
        legacyKey: 'shortness_of_breath',
      },
    ],
  },
  {
    id: 'cat-general-other',
    labelAr: 'حالات عامة وأخرى',
    conditions: [
      {
        id: 'cond-general-illness',
        labelAr: 'وعكة صحية عامة',
        legacyKey: 'general_fatigue',
      },
      {
        id: 'cond-fever',
        labelAr: 'ارتفاع درجة الحرارة / حمى',
        legacyKey: 'general_fatigue',
      },
      {
        id: 'cond-allergy-rash',
        labelAr: 'حساسية أو طفح جلدي',
        legacyKey: 'other',
      },
      {
        id: 'cond-medical-assistance-vitals',
        labelAr: 'طلب مساعدة طبية / قياس مؤشرات',
        legacyKey: 'general_fatigue',
      },
      {
        id: 'cond-other-emergency',
        labelAr: 'حالة طارئة أخرى',
        legacyKey: 'other',
        requiresOtherNote: true,
      },
    ],
  },
];

export function getDefaultMedicalCaseTypesConfig(): MedicalCaseTypesConfig {
  return {
    schemaVersion: CURRENT_MEDICAL_CASE_SCHEMA_VERSION,
    categories: DEFAULT_MEDICAL_CASE_CATEGORIES.map((cat) => ({
      ...cat,
      conditions: cat.conditions.map((c) => ({ ...c })),
    })),
  };
}

function sanitizeLegacyKey(raw: unknown): MedicalCaseTypeKey | undefined {
  if (typeof raw !== 'string') return undefined;
  return VALID_LEGACY_KEYS.includes(raw as MedicalCaseTypeKey)
    ? (raw as MedicalCaseTypeKey)
    : undefined;
}

function sanitizeConditions(raw: unknown): CustomMedicalCaseCondition[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CustomMedicalCaseCondition[] = [];

  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const labelAr = String(obj.labelAr ?? '').trim();
    if (!labelAr) continue;
    const rawId = String(obj.id ?? '').trim() || `cond-${i + 1}-${Date.now()}`;
    if (seen.has(rawId)) continue;
    seen.add(rawId);

    const legacyKey = sanitizeLegacyKey(obj.legacyKey);
    const requiresOtherNote =
      typeof obj.requiresOtherNote === 'boolean'
        ? obj.requiresOtherNote
        : rawId === 'cond-other-emergency' || labelAr === 'حالة طارئة أخرى';

    out.push({
      id: rawId,
      labelAr,
      ...(legacyKey ? { legacyKey } : {}),
      ...(requiresOtherNote ? { requiresOtherNote: true } : {}),
    });
  }

  return out;
}

export function sanitizeMedicalCaseTypesConfig(
  raw: unknown
): MedicalCaseTypesConfig {
  const defaults = getDefaultMedicalCaseTypesConfig();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const obj = raw as Record<string, unknown>;
  const rawCategories = Array.isArray(obj.categories) ? obj.categories : [];
  if (rawCategories.length === 0) {
    return defaults;
  }

  const seenCat = new Set<string>();
  const parsedCategories: CustomMedicalCaseCategory[] = [];

  for (let i = 0; i < rawCategories.length; i += 1) {
    const entry = rawCategories[i];
    if (!entry || typeof entry !== 'object') continue;
    const catObj = entry as Record<string, unknown>;
    const labelAr = String(catObj.labelAr ?? '').trim();
    if (!labelAr) continue;
    const rawId = String(catObj.id ?? '').trim() || `cat-${i + 1}-${Date.now()}`;
    if (seenCat.has(rawId)) continue;
    seenCat.add(rawId);

    const conditions = sanitizeConditions(catObj.conditions);
    parsedCategories.push({
      id: rawId,
      labelAr,
      conditions,
    });
  }

  if (parsedCategories.length === 0) {
    return defaults;
  }

  // Upgrade legacy v1 combined-condition configs automatically to v3 standalone single-condition chips,
  // and safely append newly added v3 internal/vitals conditions to v2 configs without overwriting Support edits.
  const incomingVersion = Number(obj.schemaVersion || 1);
  if (incomingVersion < 2) {
    const upgradedCategories = defaults.categories.map((defCat) => {
      const legacyMatch = parsedCategories.find((c) => c.id === defCat.id);
      if (!legacyMatch) return defCat;
      const customConditions = legacyMatch.conditions.filter((cond) =>
        cond.id.startsWith('cond-custom-')
      );
      if (customConditions.length === 0) return defCat;
      return {
        ...defCat,
        conditions: [...defCat.conditions, ...customConditions],
      };
    });
    const customCategories = parsedCategories.filter((c) =>
      c.id.startsWith('cat-custom-')
    );
    return {
      schemaVersion: CURRENT_MEDICAL_CASE_SCHEMA_VERSION,
      categories: [...upgradedCategories, ...customCategories],
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
      updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : undefined,
    };
  }

  if (incomingVersion < CURRENT_MEDICAL_CASE_SCHEMA_VERSION) {
    const v3Additions: CustomMedicalCaseCondition[] = [
      {
        id: 'cond-high-fever',
        labelAr: 'ارتفاع درجة الحرارة / حمى',
        legacyKey: 'general_fatigue',
      },
      {
        id: 'cond-general-fatigue-exhaustion',
        labelAr: 'إعياء / تعب عام',
        legacyKey: 'general_fatigue',
      },
    ];
    const migratedCategories = parsedCategories.map((cat) => {
      if (cat.id !== 'cat-internal-vitals') return cat;
      const nextConditions = [...cat.conditions];
      for (const addition of v3Additions) {
        const exists = nextConditions.some(
          (c) => c.id === addition.id || c.labelAr === addition.labelAr
        );
        if (!exists) {
          nextConditions.push(addition);
        }
      }
      return { ...cat, conditions: nextConditions };
    });
    return {
      schemaVersion: CURRENT_MEDICAL_CASE_SCHEMA_VERSION,
      categories: migratedCategories,
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
      updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : undefined,
    };
  }

  return {
    schemaVersion: CURRENT_MEDICAL_CASE_SCHEMA_VERSION,
    categories: parsedCategories,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : undefined,
  };
}

export function loadCachedMedicalCaseTypesConfig(): MedicalCaseTypesConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return sanitizeMedicalCaseTypesConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCachedMedicalCaseTypesConfig(
  config: MedicalCaseTypesConfig
): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...config,
        schemaVersion: CURRENT_MEDICAL_CASE_SCHEMA_VERSION,
      })
    );
  } catch {
    // Ignore storage quota / private mode errors
  }
}
