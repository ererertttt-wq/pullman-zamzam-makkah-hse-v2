import type { DropdownOptionsConfig } from '../types';
import {
  getDefaultMedicalCaseTypesConfig,
  sanitizeMedicalCaseTypesConfig,
} from './medicalCaseTypesConfig';

const STORAGE_KEY = 'pullman_hse_dropdown_options_config_v1';
export const CURRENT_DROPDOWN_OPTIONS_SCHEMA_VERSION = 1;

export const DEFAULT_FACILITY_AREA_TYPES: string[] = [
  'مطعم / مقهى / مطبخ',
  'دورات مياه / مغاسل',
  'غرفة نزيل',
  'ممر / ردهة طابق',
  'مصعد / سلم كهربائي / سلم طوارئ',
  'البهو الرئيسي / الاستقبال',
  'منطقة التحميل والخدمات',
  'غرفة فنية / خدمات',
];

export const DEFAULT_RESPONSIBLE_DEPARTMENTS: string[] = [
  'الأغذية والمشروبات (F&B)',
  'الإشراف الداخلي (Housekeeping)',
  'الصيانة الهندسية (Engineering)',
  'المكاتب الأمامية وعلاقات النزلاء (Front Office)',
  'الأمن والسلامة (Safety & Security)',
  'الموارد البشرية (HR)',
  'شركة البرج / مقاول خارجي',
];

function sanitizeStringOptionList(
  raw: unknown,
  fallback: string[]
): string[] {
  if (!Array.isArray(raw)) {
    return [...fallback];
  }
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    const label = String(item ?? '').trim();
    if (!label || seen.has(label)) continue;
    seen.add(label);
    cleaned.push(label);
  }
  return cleaned.length > 0 ? cleaned : [...fallback];
}

export function getDefaultDropdownOptionsConfig(): DropdownOptionsConfig {
  return {
    schemaVersion: CURRENT_DROPDOWN_OPTIONS_SCHEMA_VERSION,
    medicalCaseTypesConfig: getDefaultMedicalCaseTypesConfig(),
    facilityAreaTypes: [...DEFAULT_FACILITY_AREA_TYPES],
    responsibleDepartments: [...DEFAULT_RESPONSIBLE_DEPARTMENTS],
  };
}

export function sanitizeDropdownOptionsConfig(
  raw: unknown,
  fallbackMedicalTypesRaw?: unknown
): DropdownOptionsConfig {
  const defaults = getDefaultDropdownOptionsConfig();
  if (!raw || typeof raw !== 'object') {
    return {
      ...defaults,
      medicalCaseTypesConfig: fallbackMedicalTypesRaw
        ? sanitizeMedicalCaseTypesConfig(fallbackMedicalTypesRaw)
        : defaults.medicalCaseTypesConfig,
    };
  }

  const obj = raw as Record<string, unknown>;
  const medicalSource =
    obj.medicalCaseTypesConfig !== undefined
      ? obj.medicalCaseTypesConfig
      : fallbackMedicalTypesRaw;

  return {
    schemaVersion: CURRENT_DROPDOWN_OPTIONS_SCHEMA_VERSION,
    medicalCaseTypesConfig: sanitizeMedicalCaseTypesConfig(medicalSource),
    facilityAreaTypes: sanitizeStringOptionList(
      obj.facilityAreaTypes,
      DEFAULT_FACILITY_AREA_TYPES
    ),
    responsibleDepartments: sanitizeStringOptionList(
      obj.responsibleDepartments,
      DEFAULT_RESPONSIBLE_DEPARTMENTS
    ),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy : undefined,
  };
}

export function loadCachedDropdownOptionsConfig(): DropdownOptionsConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return sanitizeDropdownOptionsConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCachedDropdownOptionsConfig(
  config: DropdownOptionsConfig
): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...sanitizeDropdownOptionsConfig(config),
        schemaVersion: CURRENT_DROPDOWN_OPTIONS_SCHEMA_VERSION,
      })
    );
  } catch {
    // Ignore localStorage quota / private browsing errors
  }
}
