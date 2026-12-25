/**
 * Official Pullman Zamzam Makkah floor ordering & service labels
 * used exclusively by Field Reports (`البلاغات الميدانية`) and Inspections (`جولات التفتيش`).
 *
 * Strictly separate from `roomMapConfig.ts` (`خريطة الهروب`) and intentionally lists NO room numbers.
 */

export const OFFICIAL_SPECIAL_FIELD_FLOORS: readonly string[] = [
  'P11',
  'P12',
  'P13',
  'M1',
  'M2',
];

export const OFFICIAL_NUMERIC_FIELD_FLOORS: readonly string[] = Array.from(
  { length: 33 },
  (_, idx) => String(idx + 1).padStart(2, '0')
);

export const OFFICIAL_FIELD_FLOOR_ORDER: readonly string[] = [
  ...OFFICIAL_SPECIAL_FIELD_FLOORS,
  ...OFFICIAL_NUMERIC_FIELD_FLOORS,
];

const RESIDENTIAL_FLOOR_LABELS: Record<string, string> = Object.fromEntries(
  Array.from({ length: 23 }, (_, idx) => [
    String(idx + 3).padStart(2, '0'),
    'أدوار سكنية',
  ])
);

export const OFFICIAL_FIELD_FLOOR_LABELS_AR: Record<string, string> = {
  P11: 'اللوبي، مطعم حديقة الشاي، قسم الاستقبال (Front Office)، قسم السلامة، المكتب التنفيذي',
  P12: 'مطعم العنبر',
  P13: 'مطعم الزهراء، مطبخ الحلواني',
  M1: 'مطعم الياسمين، المطبخ الرئيسي، الروم سيرفس، قسم الآي تي (IT)، مكتب الأغذية والمشروبات (F&B)، قسم الستيورد',
  M2: 'أقسام الإدارات، المستودع الرئيسي، كافتيريا الموظفين، غرفة التدخين، استراحة السيدات، مغسلة ملابس الموظفين، لوكر الموظفين، مصلى',
  '01': 'قسم النظافة (Housekeeping)',
  '02': 'قسم الصيانة (Engineering)',
  ...RESIDENTIAL_FLOOR_LABELS,
  '26': 'غرف المصاعد',
  '27': 'المساج',
  '28': 'النادي الرياضي',
  '29': 'مستودع',
  '30': 'مغسلة الفندق',
  '31': 'غرف اجتماعات',
  '32': 'مستودع',
  '33': 'مستودع',
};

export function getOfficialFieldFloorLabel(floor: string): string {
  const clean = String(floor || '').trim().toUpperCase();
  if (!clean) return '';
  if (clean === 'عام') return 'عام';
  return OFFICIAL_FIELD_FLOOR_LABELS_AR[clean] || '';
}

export function formatOfficialFieldFloorOption(floor: string): string {
  const raw = String(floor || '').trim();
  if (!raw) return '';
  if (raw === 'عام') return 'عام';
  const label = getOfficialFieldFloorLabel(raw);
  return label ? `${raw} — ${label}` : `الدور ${raw}`;
}

export function buildOrderedFieldFloors(
  existingFloors?: string[],
  options?: { includeGeneral?: boolean }
): string[] {
  const base = [...OFFICIAL_FIELD_FLOOR_ORDER];
  const seen = new Set(base);
  const extras: string[] = [];

  for (const raw of existingFloors || []) {
    const clean = String(raw || '').trim();
    if (!clean || clean === 'عام' || seen.has(clean)) continue;
    seen.add(clean);
    extras.push(clean);
  }

  return options?.includeGeneral ? [...base, ...extras, 'عام'] : [...base, ...extras];
}
