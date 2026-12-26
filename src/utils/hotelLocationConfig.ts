import type { HotelAreaOption } from '../types';

export const HOTEL_LOCATION_FLOORS: readonly string[] = [
  'P11',
  'P12',
  'P13',
  'M1',
  'M2',
  ...Array.from({ length: 33 }, (_, idx) => String(idx + 1).padStart(2, '0')),
];

export const ELECTRICAL_ROOM_AREA = 'غرفة كهربائية';
export const MECHANICAL_ROOM_AREA = 'غرفة ميكانيكا';
export const CORRIDORS_FLOOR_AREA = 'الممرات والطابق';
export const GUEST_ROOMS_AREA = 'غرف النزلاء';
export const CUSTOM_LOCATION_AREA_VALUE = '__custom__';

export const UNIVERSAL_TECHNICAL_AREAS: readonly string[] = [
  ELECTRICAL_ROOM_AREA,
  MECHANICAL_ROOM_AREA,
];

export const TECHNICAL_ROOM_SUBTYPES: Record<string, readonly string[]> = {
  [ELECTRICAL_ROOM_AREA]: ['MDB', 'DB', 'UPS', 'محولات', 'مولدات'],
  [MECHANICAL_ROOM_AREA]: [
    'تكييف / AHU',
    'مضخات مياه وحريق',
    'غلايات',
    'غرف مصاعد',
  ],
};

export const HOTEL_LOCATION_ZONES: readonly {
  value: 'Zone 1' | 'Zone 2';
  label: string;
}[] = [
  { value: 'Zone 1', label: 'Zone 1' },
  { value: 'Zone 2', label: 'Zone 2' },
];

export const FLOOR_SPECIFIC_AREAS_MAP: Record<string, readonly string[]> = {
  P11: [
    'اللوبي',
    'مطعم حديقة الشاي',
    'قسم الاستقبال',
    'قسم السلامة',
    'المكتب التنفيذي',
  ],
  P12: ['مطعم العنبر'],
  P13: ['مطعم الزهراء', 'مطبخ الحلواني'],
  M1: [
    'مطعم الياسمين',
    'المطبخ الرئيسي',
    'الروم سيرفس',
    'قسم الآي تي',
    'مكتب الأغذية والمشروبات',
    'قسم الستيورد',
  ],
  M2: [
    'أقسام الإدارات',
    'المستودع الرئيسي',
    'كافتيريا الموظفين',
    'غرفة التدخين',
    'استراحة السيدات',
    'مغسلة ملابس الموظفين',
    'لوكر الموظفين',
    'مصلى',
  ],
  '01': ['قسم النظافة'],
  '02': ['قسم الصيانة'],
  '26': ['غرف المصاعد'],
  '27': ['المساج'],
  '28': ['النادي الرياضي'],
  '29': ['مستودع'],
  '30': ['مغسلة الفندق'],
  '31': ['غرف اجتماعات'],
  '32': ['مستودع'],
  '33': ['مستودع'],
};

export interface StructuredHotelLocationValue {
  floor: string;
  areaType: string;
  customArea: string;
  techSubType: string;
  zone: '' | 'Zone 1' | 'Zone 2';
  roomNumber: string;
}

export function isTechnicalRoomArea(areaType: string): boolean {
  return (
    areaType === ELECTRICAL_ROOM_AREA || areaType === MECHANICAL_ROOM_AREA
  );
}

export function getTechnicalRoomSubtypes(areaType: string): readonly string[] {
  return TECHNICAL_ROOM_SUBTYPES[areaType] || [];
}

export function isGuestRoomFloor(floor: string): boolean {
  const numeric = Number.parseInt(floor, 10);
  return Number.isFinite(numeric) && numeric >= 1 && numeric <= 33;
}

export function getAvailableAreasForFloor(floor: string): string[] {
  const normalized = String(floor || '').trim().toUpperCase();
  const specific = FLOOR_SPECIFIC_AREAS_MAP[normalized] || [];
  const list: string[] = [...specific];

  if (isGuestRoomFloor(normalized)) {
    if (!list.includes(CORRIDORS_FLOOR_AREA)) {
      list.push(CORRIDORS_FLOOR_AREA);
    }
    if (!list.includes(GUEST_ROOMS_AREA)) {
      list.push(GUEST_ROOMS_AREA);
    }
  }

  for (const tech of UNIVERSAL_TECHNICAL_AREAS) {
    if (!list.includes(tech)) {
      list.push(tech);
    }
  }

  return list;
}

export function getRoomNumberPlaceholder(floor: string): string {
  const normalized = String(floor || '').trim().toUpperCase();
  if (normalized === '01') {
    return 'مثال: 101';
  }
  const numeric = Number.parseInt(normalized, 10);
  if (Number.isFinite(numeric) && numeric >= 2 && numeric <= 33) {
    return `مثال: ${numeric}01`;
  }
  return 'مثال: رقم الغرفة أو المكتب';
}

export function getDefaultLocationForTourTemplate(
  templateId: string,
  preferredFloor?: string
): StructuredHotelLocationValue {
  const validPreferred =
    preferredFloor && HOTEL_LOCATION_FLOORS.includes(preferredFloor)
      ? preferredFloor
      : undefined;

  switch (templateId) {
    case 'guest_rooms': {
      const fl =
        validPreferred && isGuestRoomFloor(validPreferred)
          ? validPreferred
          : '01';
      return {
        floor: fl,
        areaType: GUEST_ROOMS_AREA,
        customArea: '',
        techSubType: '',
        zone: '',
        roomNumber: '',
      };
    }
    case 'kitchens_restaurants': {
      const kitchenFloors = ['M1', 'P11', 'P12', 'P13', 'M2'];
      const fl =
        validPreferred && kitchenFloors.includes(validPreferred)
          ? validPreferred
          : 'M1';
      const defaultArea =
        fl === 'M1'
          ? 'المطبخ الرئيسي'
          : fl === 'P11'
            ? 'مطعم حديقة الشاي'
            : fl === 'P12'
              ? 'مطعم العنبر'
              : fl === 'P13'
                ? 'مطعم الزهراء'
                : 'كافتيريا الموظفين';
      return {
        floor: fl,
        areaType: defaultArea,
        customArea: '',
        techSubType: '',
        zone: '',
        roomNumber: '',
      };
    }
    case 'warehouse': {
      const warehouseFloors = ['M2', '29', '32', '33'];
      const fl =
        validPreferred && warehouseFloors.includes(validPreferred)
          ? validPreferred
          : 'M2';
      return {
        floor: fl,
        areaType: fl === 'M2' ? 'المستودع الرئيسي' : 'مستودع',
        customArea: '',
        techSubType: '',
        zone: '',
        roomNumber: '',
      };
    }
    case 'offices_technical': {
      const fl = validPreferred || 'M2';
      const available = getAvailableAreasForFloor(fl);
      const preferredArea = available.includes('أقسام الإدارات')
        ? 'أقسام الإدارات'
        : available.includes('قسم الصيانة')
          ? 'قسم الصيانة'
          : available.includes('غرف المصاعد')
            ? 'غرف المصاعد'
            : ELECTRICAL_ROOM_AREA;
      return {
        floor: fl,
        areaType: preferredArea,
        customArea: '',
        techSubType: '',
        zone: preferredArea === ELECTRICAL_ROOM_AREA ? 'Zone 1' : '',
        roomNumber: '',
      };
    }
    case 'corridors_floors':
    default: {
      const fl = validPreferred || '01';
      const available = getAvailableAreasForFloor(fl);
      const defaultArea = available.includes(CORRIDORS_FLOOR_AREA)
        ? CORRIDORS_FLOOR_AREA
        : available[0] || '';
      return {
        floor: fl,
        areaType: defaultArea,
        customArea: '',
        techSubType: '',
        zone: 'Zone 1',
        roomNumber: '',
      };
    }
  }
}

export function resolveStructuredAreaName(
  loc: StructuredHotelLocationValue
): string {
  if (loc.areaType === CUSTOM_LOCATION_AREA_VALUE) {
    return loc.customArea.trim();
  }
  return loc.areaType.trim();
}

export function formatStructuredHotelLocation(
  loc: StructuredHotelLocationValue
): string {
  const floorStr = String(loc.floor || '').trim();
  const areaLabel = resolveStructuredAreaName(loc);
  const cleanRoom = loc.roomNumber.trim();
  const parts: string[] = [];

  if (floorStr) {
    parts.push(`الدور ${floorStr}`);
  }
  if (areaLabel) {
    parts.push(areaLabel);
  }
  if (loc.zone) {
    parts.push(loc.zone);
  }
  if (cleanRoom) {
    parts.push(
      isTechnicalRoomArea(loc.areaType) ? cleanRoom : `غرفة رقم ${cleanRoom}`
    );
  }

  return parts.join(' — ');
}

export function validateStructuredHotelLocation(
  loc: StructuredHotelLocationValue
): string | null {
  if (!String(loc.floor || '').trim()) {
    return 'يرجى اختيار الدور.';
  }
  if (!loc.areaType) {
    return 'يرجى اختيار المنطقة / نوع الموقع.';
  }
  if (loc.areaType === CUSTOM_LOCATION_AREA_VALUE && !loc.customArea.trim()) {
    return 'يرجى إدخال اسم المنطقة المخصصة.';
  }
  if (isTechnicalRoomArea(loc.areaType) && !loc.zone) {
    return `يرجى تحديد Zone 1 أو Zone 2 لـ ${loc.areaType}.`;
  }
  return null;
}

const PARKING_PATTERN = /مواقف|موقف\s*سيارات|parking/i;

export function isParkingAreaOption(opt: Pick<HotelAreaOption, 'value' | 'ar' | 'en'>): boolean {
  return (
    PARKING_PATTERN.test(opt.value || '') ||
    PARKING_PATTERN.test(opt.ar || '') ||
    PARKING_PATTERN.test(opt.en || '')
  );
}

export function stripParkingHotelAreas(
  areas: HotelAreaOption[]
): HotelAreaOption[] {
  return areas.filter((a) => !isParkingAreaOption(a));
}
