import type {
  RiskAssessmentRecord,
  RiskAssessmentStatus,
  RiskAssessmentType,
  RiskControlType,
  RiskExposedGroup,
  RiskHazardRow,
  RiskLevel,
  RiskScoreValue,
} from '../types';
import { getMakkahCurrentYear } from './makkahTime';

export const RISK_ASSESSMENT_TYPES: ReadonlyArray<{
  value: RiskAssessmentType;
  labelAr: string;
  labelEn: string;
}> = [
  { value: 'routine_activity', labelAr: 'نشاط روتيني', labelEn: 'Routine Activity' },
  { value: 'contractor_work', labelAr: 'عمل مقاول', labelEn: 'Contractor Work' },
  { value: 'event_season', labelAr: 'فعالية وموسم', labelEn: 'Event & Season' },
  { value: 'post_incident', labelAr: 'بعد حادث', labelEn: 'Post-Incident' },
];

export const RISK_EXPOSED_GROUPS: ReadonlyArray<{
  value: RiskExposedGroup;
  labelAr: string;
  labelEn: string;
}> = [
  { value: 'guests', labelAr: 'النزلاء', labelEn: 'Guests' },
  { value: 'staff', labelAr: 'العاملون', labelEn: 'Staff' },
  { value: 'contractors', labelAr: 'المقاولون', labelEn: 'Contractors' },
  { value: 'visitors', labelAr: 'الزوار', labelEn: 'Visitors' },
];

export interface HazardCategoryConfig {
  key: string;
  titleAr: string;
  items: ReadonlyArray<{
    key: string;
    labelAr: string;
  }>;
  hasChemicalSdsField?: boolean;
}

/**
 * ISO 45001 / Safehotels hotel-specific hazard checklist categories.
 */
export const HOTEL_HAZARD_CATEGORIES: ReadonlyArray<HazardCategoryConfig> = [
  {
    key: 'biological',
    titleAr: 'البيولوجية',
    items: [
      { key: 'blood_body_fluids', labelAr: 'دم/سوائل جسدية' },
      { key: 'virus_bacteria_infection', labelAr: 'فيروس/بكتيريا/عدوى' },
      { key: 'air_quality_mold', labelAr: 'جودة الهواء (عفن/رطوبة)' },
    ],
  },
  {
    key: 'chemical',
    titleAr: 'الكيميائية',
    items: [
      { key: 'non_hazardous_chemicals', labelAr: 'مواد كيميائية غير خطرة' },
      { key: 'hazardous_chemicals', labelAr: 'مواد كيميائية خطرة' },
    ],
    hasChemicalSdsField: true,
  },
  {
    key: 'environment',
    titleAr: 'البيئة',
    items: [
      { key: 'sun_exposure', labelAr: 'التعرض للشمس' },
      { key: 'water_slip', labelAr: 'الماء/الانزلاق' },
      { key: 'noise', labelAr: 'الضوضاء' },
      { key: 'extreme_heat', labelAr: 'شدة الحرارة' },
      { key: 'weather_conditions', labelAr: 'الأحوال الجوية' },
      { key: 'insects_rodents', labelAr: 'الحشرات/القوارض' },
    ],
  },
  {
    key: 'facilities',
    titleAr: 'المرافق والبنية التحتية',
    items: [
      { key: 'buildings_structures', labelAr: 'المباني والمنشآت' },
      { key: 'roads_corridors_exits', labelAr: 'الطرق والممرات ومخارج الطوارئ' },
      { key: 'workshops', labelAr: 'الورش' },
      { key: 'furniture', labelAr: 'الأثاث' },
      { key: 'electricity', labelAr: 'الكهرباء' },
      { key: 'fire_systems_fm200', labelAr: 'أنظمة الإطفاء/FM-200' },
    ],
  },
  {
    key: 'equipment',
    titleAr: 'الأجهزة والمعدات',
    items: [
      { key: 'fixed_equipment', labelAr: 'أجهزة ثابتة' },
      { key: 'mobile_equipment', labelAr: 'أجهزة متحركة' },
      { key: 'hand_tools', labelAr: 'أدوات يدوية' },
      { key: 'service_vehicles_carts', labelAr: 'مركبات/عربات خدمة' },
    ],
  },
  {
    key: 'ergonomics',
    titleAr: 'المهام اليدوية والعمل الخطر (Ergonomics)',
    items: [
      { key: 'repetitive_heavy_manual', labelAr: 'مهام يدوية متكررة/ثقيلة' },
      { key: 'work_at_height', labelAr: 'العمل على ارتفاع' },
      { key: 'confined_spaces', labelAr: 'الأماكن المحصورة' },
      { key: 'hot_work', labelAr: 'الأعمال الساخنة (Hot Work)' },
    ],
  },
  {
    key: 'human_guest',
    titleAr: 'العنصر البشري وسلامة النزلاء',
    items: [
      { key: 'crowding', labelAr: 'الازدحام' },
      { key: 'health_condition', labelAr: 'الحالة الصحية' },
      { key: 'fatigue_stress', labelAr: 'الإجهاد/التوتر' },
    ],
  },
];

export const LIKELIHOOD_LEVELS: ReadonlyArray<{
  value: RiskScoreValue;
  labelAr: string;
}> = [
  { value: 1, labelAr: 'ضئيلة' },
  { value: 2, labelAr: 'غير محتملة' },
  { value: 3, labelAr: 'ممكنة' },
  { value: 4, labelAr: 'غالبة' },
  { value: 5, labelAr: 'متكررة' },
];

export const CONSEQUENCE_LEVELS: ReadonlyArray<{
  value: RiskScoreValue;
  labelAr: string;
}> = [
  { value: 1, labelAr: 'غير مؤثرة' },
  { value: 2, labelAr: 'طفيفة' },
  { value: 3, labelAr: 'متوسطة' },
  { value: 4, labelAr: 'بالغة' },
  { value: 5, labelAr: 'شديدة الخطورة' },
];

/**
 * Exact 5x5 ISO 45001 / Safehotels Risk Matrix lookup table (Row = Likelihood 1–5, Col = Consequence 1–5):
 * - L=5: [متوسط, بالغ الخطورة, شديد الخطورة, شديد الخطورة, شديد الخطورة]
 * - L=4: [متوسط, بالغ الخطورة, بالغ الخطورة, شديد الخطورة, شديد الخطورة]
 * - L=3: [منخفض, متوسط, بالغ الخطورة, بالغ الخطورة, شديد الخطورة]
 * - L=2: [منخفض, متوسط, متوسط, بالغ الخطورة, بالغ الخطورة]
 * - L=1: [منخفض, منخفض, منخفض, متوسط, متوسط]
 */
export const RISK_MATRIX_5X5: Readonly<
  Record<RiskScoreValue, Readonly<Record<RiskScoreValue, RiskLevel>>>
> = {
  5: { 1: 'medium', 2: 'high', 3: 'extreme', 4: 'extreme', 5: 'extreme' },
  4: { 1: 'medium', 2: 'high', 3: 'high', 4: 'extreme', 5: 'extreme' },
  3: { 1: 'low', 2: 'medium', 3: 'high', 4: 'high', 5: 'extreme' },
  2: { 1: 'low', 2: 'medium', 3: 'medium', 4: 'high', 5: 'high' },
  1: { 1: 'low', 2: 'low', 3: 'low', 4: 'medium', 5: 'medium' },
};

export function lookupRiskLevel(
  likelihood: RiskScoreValue,
  consequence: RiskScoreValue
): RiskLevel {
  return RISK_MATRIX_5X5[likelihood]?.[consequence] ?? 'low';
}

export const RISK_LEVEL_META: Readonly<
  Record<
    RiskLevel,
    {
      rank: number;
      labelAr: string;
      labelEn: string;
      badgeClass: string;
      cellClass: string;
      actionAr: string;
    }
  >
> = {
  low: {
    rank: 1,
    labelAr: 'منخفض',
    labelEn: 'Low',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    cellClass: 'bg-emerald-500 text-white hover:bg-emerald-600',
    actionAr:
      'مقبول ضمن الضوابط الروتينية — يُتابع خلال الجولات اليومية ويُعتمد مباشرة من المشرف.',
  },
  medium: {
    rank: 2,
    labelAr: 'متوسط',
    labelEn: 'Medium',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    cellClass: 'bg-amber-400 text-slate-950 hover:bg-amber-500',
    actionAr:
      'يتطلب تطبيق تدابير سيطرة محددة بمسؤول وموعد مستهدف — يُعتمد مباشرة من المشرف.',
  },
  high: {
    rank: 3,
    labelAr: 'بالغ الخطورة',
    labelEn: 'High',
    badgeClass: 'bg-orange-100 text-orange-950 border-orange-300',
    cellClass: 'bg-orange-500 text-white hover:bg-orange-600',
    actionAr:
      'أولوية عاجلة — يجب خفض المخاطرة بتدابير هندسية/إدارية فورية ورفع التقييم لاعتماد وختم مدير السلامة.',
  },
  extreme: {
    rank: 4,
    labelAr: 'شديد الخطورة',
    labelEn: 'Extreme',
    badgeClass: 'bg-red-100 text-red-900 border-red-300',
    cellClass: 'bg-red-600 text-white hover:bg-red-700',
    actionAr:
      'إيقاف النشاط فوراً حتى إزالة الخطر أو خفضه — يتطلب تصعيداً فورياً واعتماداً وختماً من مدير السلامة.',
  },
};

export const HIERARCHY_OF_CONTROLS: ReadonlyArray<{
  key: RiskControlType;
  order: number;
  labelAr: string;
  tier: 'higher' | 'lower';
}> = [
  { key: 'elimination', order: 1, labelAr: 'الإزالة', tier: 'higher' },
  { key: 'substitution', order: 2, labelAr: 'الاستبدال', tier: 'higher' },
  {
    key: 'engineering_redesign',
    order: 3,
    labelAr: 'التحكم الهندسي (إعادة التصميم)',
    tier: 'higher',
  },
  {
    key: 'engineering_isolation',
    order: 4,
    labelAr: 'التحكم الهندسي (العزل)',
    tier: 'higher',
  },
  { key: 'administrative', order: 5, labelAr: 'الإدارة', tier: 'lower' },
  {
    key: 'ppe',
    order: 6,
    labelAr: 'معدات الحماية الشخصية (PPE)',
    tier: 'lower',
  },
];

export function needsLowerControlJustification(
  controlTypes: ReadonlyArray<RiskControlType>
): boolean {
  if (!controlTypes || controlTypes.length === 0) return false;
  return controlTypes.every((c) => c === 'administrative' || c === 'ppe');
}

export function getHigherRiskLevel(a: RiskLevel, b: RiskLevel): RiskLevel {
  return RISK_LEVEL_META[a].rank >= RISK_LEVEL_META[b].rank ? a : b;
}

export function computeAssessmentRiskSummary(rows: ReadonlyArray<RiskHazardRow>): {
  highestInitialLevel: RiskLevel;
  highestResidualLevel: RiskLevel;
  overallRiskLevel: RiskLevel;
  requiresManagerApproval: boolean;
} {
  let highestInitialLevel: RiskLevel = 'low';
  let highestResidualLevel: RiskLevel = 'low';

  for (const row of rows) {
    const initLvl = lookupRiskLevel(
      row.initialLikelihood,
      row.initialConsequence
    );
    const resLvl = lookupRiskLevel(
      row.residualLikelihood,
      row.residualConsequence
    );
    highestInitialLevel = getHigherRiskLevel(highestInitialLevel, initLvl);
    highestResidualLevel = getHigherRiskLevel(highestResidualLevel, resLvl);
  }

  const overallRiskLevel = getHigherRiskLevel(
    highestInitialLevel,
    highestResidualLevel
  );
  const requiresManagerApproval =
    highestInitialLevel === 'high' ||
    highestInitialLevel === 'extreme' ||
    highestResidualLevel === 'high' ||
    highestResidualLevel === 'extreme';

  return {
    highestInitialLevel,
    highestResidualLevel,
    overallRiskLevel,
    requiresManagerApproval,
  };
}

export function getRiskAssessmentTypeLabel(type: RiskAssessmentType): string {
  return (
    RISK_ASSESSMENT_TYPES.find((t) => t.value === type)?.labelAr ||
    'نشاط روتيني'
  );
}

export function getRiskControlLabel(control: RiskControlType): string {
  return (
    HIERARCHY_OF_CONTROLS.find((c) => c.key === control)?.labelAr || control
  );
}

export function getRiskExposedGroupLabel(group: RiskExposedGroup): string {
  return (
    RISK_EXPOSED_GROUPS.find((g) => g.value === group)?.labelAr || group
  );
}

export function getRiskStatusLabel(status: RiskAssessmentStatus): {
  labelAr: string;
  badgeClass: string;
} {
  switch (status) {
    case 'approved_by_manager':
      return {
        labelAr: 'معتمد ومختوم من مدير السلامة',
        badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
      };
    case 'approved_by_supervisor':
      return {
        labelAr: 'معتمد من المشرف',
        badgeClass: 'bg-[#EEFBF2] text-[#15803D] border-[#86EFAC]',
      };
    case 'pending_manager':
      return {
        labelAr: 'بانتظار اعتماد مدير السلامة',
        badgeClass: 'bg-orange-100 text-orange-950 border-orange-300',
      };
    default:
      return {
        labelAr: 'بانتظار اعتماد المشرف',
        badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
      };
  }
}

export function generateNextRiskAssessmentId(
  existing: ReadonlyArray<Pick<RiskAssessmentRecord, 'id'>>,
  year?: string
): string {
  const targetYear = (year || getMakkahCurrentYear()).trim();
  const re = new RegExp(`^RA-${targetYear}-(\\d+)$`);
  let maxNum = 0;
  for (const item of existing) {
    const match = re.exec(String(item.id || '').trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) {
        maxNum = n;
      }
    }
  }
  return `RA-${targetYear}-${String(maxNum + 1).padStart(4, '0')}`;
}

export function isRiskAssessmentTask(
  task?: { title?: string; taskKind?: string } | null
): boolean {
  if (!task) return false;
  if (task.taskKind === 'risk_assessment') return true;
  const title = String(task.title || '').trim();
  return (
    title.startsWith('إجراء تقييم مخاطر HSE') ||
    title.startsWith('إجراء تقييم مخاطر') ||
    /^conduct\s+hse\s+risk\s+assessment/i.test(title)
  );
}

export function extractRiskTaskActivity(task?: {
  title?: string;
  area?: string;
  instructions?: string;
} | null): string {
  if (!task) return '';
  const instructions = String(task.instructions || '');
  const instrMatch = /النشاط\s*\/\s*العملية\s*المطلوب\s*تقييمها:\s*(.+)/.exec(
    instructions
  );
  if (instrMatch && instrMatch[1].trim()) {
    return instrMatch[1].trim();
  }
  const title = String(task.title || '').trim();
  const stripped = title
    .replace(/^إجراء تقييم مخاطر\s*HSE\s*[—–-]\s*/i, '')
    .replace(/^إجراء تقييم مخاطر\s*[—–-]\s*/i, '')
    .replace(/^Conduct HSE Risk Assessment\s*[—–-]\s*/i, '')
    .trim();
  if (stripped && stripped !== title && !/^الدور\s+/i.test(stripped)) {
    return stripped;
  }
  const area = String(task.area || '').trim();
  if (area && !/^الدور\s+/i.test(area)) {
    return area;
  }
  return title;
}

