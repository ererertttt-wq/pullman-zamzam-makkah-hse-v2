import {
  CORRIDORS_CHECKLIST_ITEMS,
  GUEST_ROOMS_CHECKLIST_ITEMS,
  HOTEL_AREAS,
  INSPECTION_TEMPLATES,
} from '../constants';
import type {
  InspectionTemplatesConfig,
  StoredInspectionChecklistItem,
  StoredInspectionTemplate,
} from '../types';

export const INSPECTION_TEMPLATES_CONFIG_STORAGE_KEY =
  'pullman_hse_inspection_templates_config_v3';

const DEPRECATED_INSPECTION_TEMPLATE_IDS = new Set([
  'daily_inspection',
  'general_floor',
  'admin_offices',
  'mep_rooms',
  'first_aid_kits',
]);

function cleanStr(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function cloneItems(
  items: ReadonlyArray<{ id: string; ar: string; en: string }>
): StoredInspectionChecklistItem[] {
  return items.map((item) => ({
    id: item.id,
    ar: item.ar,
    en: item.en || item.ar,
  }));
}

export function getDefaultInspectionTemplatesConfig(): InspectionTemplatesConfig {
  return {
    templates: INSPECTION_TEMPLATES.map((tpl) => ({
      id: tpl.id,
      ar: tpl.ar,
      en: tpl.en || tpl.ar,
      descAr: tpl.descAr || '',
      descEn: tpl.descEn || tpl.descAr || '',
      defaultAreaValue: tpl.defaultAreaValue || HOTEL_AREAS[0].value,
      defaultTitleAr: tpl.defaultTitleAr || `جولة تفتيش: ${tpl.ar}`,
      defaultTitleEn: tpl.defaultTitleEn || tpl.defaultTitleAr || `جولة تفتيش: ${tpl.ar}`,
      items: cloneItems(tpl.items),
    })),
    guestRoomsChecklistItems: cloneItems(GUEST_ROOMS_CHECKLIST_ITEMS),
    corridorsChecklistItems: cloneItems(CORRIDORS_CHECKLIST_ITEMS),
  };
}

function sanitizeChecklistArray(
  raw: unknown,
  fallback: StoredInspectionChecklistItem[],
  prefix: string
): StoredInspectionChecklistItem[] {
  if (!Array.isArray(raw)) return fallback;
  const seen = new Set<string>();
  const parsed: StoredInspectionChecklistItem[] = [];
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (typeof entry === 'string') {
      const ar = cleanStr(entry);
      if (!ar) continue;
      const id = `${prefix}-${i + 1}`;
      if (!seen.has(id)) {
        seen.add(id);
        parsed.push({ id, ar, en: ar });
      }
    } else if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>;
      const ar = cleanStr(rec.ar ?? rec.labelAr ?? rec.label);
      if (!ar) continue;
      const id = cleanStr(rec.id) || `${prefix}-${i + 1}`;
      if (!seen.has(id)) {
        seen.add(id);
        parsed.push({ id, ar, en: cleanStr(rec.en) || ar });
      }
    }
  }
  return parsed.length > 0 ? parsed : fallback;
}

export function sanitizeInspectionTemplatesConfig(
  raw: unknown
): InspectionTemplatesConfig {
  const defaults = getDefaultInspectionTemplatesConfig();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const obj = raw as Record<string, unknown>;
  let templates = defaults.templates;
  let hasLegacyMismatch = false;

  if (Array.isArray(obj.templates)) {
    const seenIds = new Set<string>();
    const parsedTemplates: StoredInspectionTemplate[] = [];
    for (let i = 0; i < obj.templates.length; i++) {
      const entry = obj.templates[i];
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const id = cleanStr(rec.id) || `tpl-${i + 1}`;
      if (DEPRECATED_INSPECTION_TEMPLATE_IDS.has(id)) {
        hasLegacyMismatch = true;
        continue;
      }
      const ar = cleanStr(rec.ar ?? rec.name ?? rec.title);
      if (!ar || seenIds.has(id)) continue;
      seenIds.add(id);

      const defaultFallbackTpl = defaults.templates.find((d) => d.id === id);
      const fallbackItems = defaultFallbackTpl?.items || [
        {
          id: `${id}-1`,
          ar: 'التحقق من خلو الممرات ومخارج الطوارئ وجاهزية معدات السلامة.',
          en: 'التحقق من خلو الممرات ومخارج الطوارئ وجاهزية معدات السلامة.',
        },
      ];
      const items = sanitizeChecklistArray(rec.items, fallbackItems, id);
      const defaultAreaValue =
        cleanStr(rec.defaultAreaValue) ||
        defaultFallbackTpl?.defaultAreaValue ||
        HOTEL_AREAS[0].value;

      parsedTemplates.push({
        id,
        ar,
        en: cleanStr(rec.en) || ar,
        descAr: cleanStr(rec.descAr),
        descEn: cleanStr(rec.descEn) || cleanStr(rec.descAr),
        defaultAreaValue,
        defaultTitleAr: cleanStr(rec.defaultTitleAr) || `جولة تفتيش: ${ar}`,
        defaultTitleEn: cleanStr(rec.defaultTitleEn) || `جولة تفتيش: ${ar}`,
        items,
      });
    }

    const canonicalIds = defaults.templates.map((tpl) => tpl.id);
    const hasAllCanonical = canonicalIds.every((id) => seenIds.has(id));

    if (parsedTemplates.length > 0 && hasAllCanonical && !hasLegacyMismatch) {
      templates = parsedTemplates;
    } else {
      hasLegacyMismatch = true;
      templates = defaults.templates;
    }
  }

  const guestRoomsChecklistItems = hasLegacyMismatch
    ? defaults.guestRoomsChecklistItems
    : sanitizeChecklistArray(
        obj.guestRoomsChecklistItems,
        defaults.guestRoomsChecklistItems,
        'gr'
      );
  const corridorsChecklistItems = hasLegacyMismatch
    ? defaults.corridorsChecklistItems
    : sanitizeChecklistArray(
        obj.corridorsChecklistItems,
        defaults.corridorsChecklistItems,
        'cor'
      );

  return {
    templates,
    guestRoomsChecklistItems,
    corridorsChecklistItems,
    updatedAt: cleanStr(obj.updatedAt) || undefined,
    updatedBy: cleanStr(obj.updatedBy) || undefined,
  };
}

export function loadCachedInspectionTemplatesConfig(): InspectionTemplatesConfig | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(
      INSPECTION_TEMPLATES_CONFIG_STORAGE_KEY
    );
    if (!raw) return null;
    return sanitizeInspectionTemplatesConfig(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCachedInspectionTemplatesConfig(
  config: InspectionTemplatesConfig
): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        INSPECTION_TEMPLATES_CONFIG_STORAGE_KEY,
        JSON.stringify(config)
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}
