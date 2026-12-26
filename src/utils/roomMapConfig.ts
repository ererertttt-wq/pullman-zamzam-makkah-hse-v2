import type { EscapeMapStatus, FloorRoomMapDoc, RoomMapEntry, RoomPhoneStatus } from '../types';

export interface FloorDepartmentArea {
  key: string;
  labelAr: string;
}

export interface FloorRoomMapSpec {
  floor: string;
  rooms: string[];
  guestRooms?: string[];
  departmentArea?: FloorDepartmentArea;
  serviceLabelAr?: string;
  isServiceFloor?: boolean;
  roomLabelsAr?: Record<string, string>;
}

export interface ServiceFloorReference {
  floor: string;
  labelAr: string;
}

/**
 * Official floor department / service areas for applicable guest floors (01–33).
 * Uses safe ASCII keys (`DEPT-01`, etc.) for Firestore dot-notation `updateDoc`.
 */
export const GUEST_FLOOR_DEPARTMENT_AREAS: Record<string, FloorDepartmentArea> = {
  '01': { key: 'DEPT-01', labelAr: 'قسم النظافة' },
  '02': { key: 'DEPT-02', labelAr: 'قسم الصيانة' },
  '26': { key: 'DEPT-26', labelAr: 'غرف المصاعد' },
  '27': { key: 'DEPT-27', labelAr: 'المساج' },
  '28': { key: 'DEPT-28', labelAr: 'النادي الرياضي' },
  '29': { key: 'DEPT-29', labelAr: 'مستودع' },
  '30': { key: 'DEPT-30', labelAr: 'مغسلة الفندق' },
  '31': { key: 'DEPT-31', labelAr: 'غرف اجتماعات' },
  '32': { key: 'DEPT-32', labelAr: 'مستودع' },
  '33': { key: 'DEPT-33', labelAr: 'مستودع' },
};

/**
 * Official service floor labels for Pullman Zamzam Makkah.
 */
export const OFFICIAL_FLOOR_SERVICE_LABELS: Record<string, string> = {
  P11: 'اللوبي، مطعم حديقة الشاي، قسم الاستقبال، قسم السلامة، المكتب التنفيذي',
  P12: 'مطعم العنبر',
  P13: 'مطعم الزهراء، مطبخ الحلواني',
  M1: 'مطعم الياسمين، المطبخ الرئيسي، الروم سيرفس، قسم الآي تي، مكتب الأغذية والمشروبات، قسم الستيورد',
  M2: 'أقسام الإدارات، المستودع الرئيسي، كافتيريا الموظفين، غرفة التدخين، استراحة السيدات، مغسلة ملابس الموظفين، لوكر الموظفين، مصلى',
  '01': 'قسم النظافة',
  '02': 'قسم الصيانة',
  '26': 'غرف المصاعد',
  '27': 'المساج',
  '28': 'النادي الرياضي',
  '29': 'مستودع',
  '30': 'مغسلة الفندق',
  '31': 'غرف اجتماعات',
  '32': 'مستودع',
  '33': 'مستودع',
};

/**
 * Individual checkable facilities/outlets for administrative & service floors (P11, P13, M1, M2).
 * Uses safe ASCII keys (`P11-1`, etc.) for Firestore dot-notation `updateDoc` while showing exact Arabic labels.
 */
const SERVICE_FLOOR_FACILITY_ITEMS: Record<
  string,
  Array<{ key: string; labelAr: string }>
> = {
  P11: [
    { key: 'P11-1', labelAr: 'اللوبي' },
    { key: 'P11-2', labelAr: 'مطعم حديقة الشاي' },
    { key: 'P11-3', labelAr: 'قسم الاستقبال' },
    { key: 'P11-4', labelAr: 'قسم السلامة' },
    { key: 'P11-5', labelAr: 'المكتب التنفيذي' },
  ],
  P13: [
    { key: 'P13-1', labelAr: 'مطعم الزهراء' },
    { key: 'P13-2', labelAr: 'مطبخ الحلواني' },
  ],
  M1: [
    { key: 'M1-1', labelAr: 'مطعم الياسمين' },
    { key: 'M1-2', labelAr: 'المطبخ الرئيسي' },
    { key: 'M1-3', labelAr: 'الروم سيرفس' },
    { key: 'M1-4', labelAr: 'قسم الآي تي' },
    { key: 'M1-5', labelAr: 'مكتب الأغذية والمشروبات' },
    { key: 'M1-6', labelAr: 'قسم الستيورد' },
  ],
  M2: [
    { key: 'M2-1', labelAr: 'أقسام الإدارات' },
    { key: 'M2-2', labelAr: 'المستودع الرئيسي' },
    { key: 'M2-3', labelAr: 'كافتيريا الموظفين' },
    { key: 'M2-4', labelAr: 'غرفة التدخين' },
    { key: 'M2-5', labelAr: 'استراحة السيدات' },
    { key: 'M2-6', labelAr: 'مغسلة ملابس الموظفين' },
    { key: 'M2-7', labelAr: 'لوكر الموظفين' },
    { key: 'M2-8', labelAr: 'مصلى' },
  ],
};

/**
 * Service & Podium / Mezzanine floors reference strip shown inside the Escape Map view
 * in exact unified hotel order (P11, P12, P13, M1, M2).
 */
export const SERVICE_PODIUM_MEZZANINE_FLOORS: ServiceFloorReference[] = [
  { floor: 'P11', labelAr: OFFICIAL_FLOOR_SERVICE_LABELS.P11 },
  { floor: 'P12', labelAr: OFFICIAL_FLOOR_SERVICE_LABELS.P12 },
  { floor: 'P13', labelAr: OFFICIAL_FLOOR_SERVICE_LABELS.P13 },
  { floor: 'M1', labelAr: OFFICIAL_FLOOR_SERVICE_LABELS.M1 },
  { floor: 'M2', labelAr: OFFICIAL_FLOOR_SERVICE_LABELS.M2 },
];

/**
 * Non-existent room numbers per floor that must never appear in room pickers or floor stats:
 * - F01: 105–111
 * - F02: 205–211
 * - F03: 305–311 & 348
 * - F08: 814–815
 * - F14: 1414–1415
 */
const EXCLUDED_NON_EXISTENT_ROOMS: Record<string, ReadonlySet<string>> = {
  '01': new Set(['105', '106', '107', '108', '109', '110', '111']),
  '02': new Set(['205', '206', '207', '208', '209', '210', '211']),
  '03': new Set(['305', '306', '307', '308', '309', '310', '311', '348']),
  '08': new Set(['814', '815']),
  '14': new Set(['1414', '1415']),
};

/**
 * Generates exact valid guest room numbers ONLY for numeric floors 01–33:
 * - Floors 01–17: X01–X48 (excluding non-existent rooms on F01, F02, F03, F08, F14)
 * - Floors 18–23: X01–X37 (e.g., 1801–1837)
 * - Floors 24–32: X01–X30 (e.g., 2401–2430)
 * - Floor 33: 3301–3329
 */
export function getGuestRoomNumbersForFloor(floor: string): string[] {
  const clean = floor.trim().toUpperCase();
  const num = Number.parseInt(clean, 10);
  if (!Number.isFinite(num) || num < 1 || num > 33) {
    return [];
  }
  let count = 0;
  if (num >= 1 && num <= 17) count = 48;
  else if (num >= 18 && num <= 23) count = 37;
  else if (num >= 24 && num <= 32) count = 30;
  else if (num === 33) count = 29;

  const floorKey = String(num).padStart(2, '0');
  const excluded = EXCLUDED_NON_EXISTENT_ROOMS[floorKey];

  return Array.from(
    { length: count },
    (_, idx) => `${num}${String(idx + 1).padStart(2, '0')}`
  ).filter((rm) => !excluded?.has(rm));
}

/**
 * Generates all checkable keys for a given floor:
 * - P11, P13, M1, M2: admin/service area keys (NO guest rooms)
 * - P12: 1–14 (evacuation map points in مطعم العنبر — NO guest rooms)
 * - Floors 01–33: exact valid guest room numbers + optional floor department/service area key (`DEPT-XX`)
 */
export function getRoomNumbersForFloor(floor: string): string[] {
  const clean = floor.trim().toUpperCase();
  if (clean === 'P12') {
    return Array.from({ length: 14 }, (_, idx) => String(idx + 1));
  }
  if (SERVICE_FLOOR_FACILITY_ITEMS[clean]) {
    return SERVICE_FLOOR_FACILITY_ITEMS[clean].map((item) => item.key);
  }
  const guestRooms = getGuestRoomNumbersForFloor(clean);
  if (guestRooms.length === 0) return [];
  const floorKey = String(Number.parseInt(clean, 10)).padStart(2, '0');
  const dept = GUEST_FLOOR_DEPARTMENT_AREAS[floorKey];
  return dept ? [...guestRooms, dept.key] : guestRooms;
}

function buildServiceFloorSpec(fl: 'P11' | 'P13' | 'M1' | 'M2'): FloorRoomMapSpec {
  const items = SERVICE_FLOOR_FACILITY_ITEMS[fl];
  return {
    floor: fl,
    rooms: items.map((item) => item.key),
    guestRooms: [],
    serviceLabelAr: OFFICIAL_FLOOR_SERVICE_LABELS[fl],
    isServiceFloor: true,
    roomLabelsAr: Object.fromEntries(items.map((item) => [item.key, item.labelAr])),
  };
}

/**
 * Clickable service/admin floor specs (`P11`, `P13`, `M1`, `M2`) with outlet checklists.
 */
export const SERVICE_ESCAPE_MAP_FLOOR_SPECS: FloorRoomMapSpec[] = (
  ['P11', 'P13', 'M1', 'M2'] as const
).map(buildServiceFloorSpec);

/**
 * Unified ordered list of ALL 38 hotel floors in exact official order:
 * `P11`, `P12`, `P13`, `M1`, `M2`, then `01` through `33`.
 */
export const ESCAPE_MAP_FLOOR_SPECS: FloorRoomMapSpec[] = [
  buildServiceFloorSpec('P11'),
  {
    floor: 'P12',
    rooms: getRoomNumbersForFloor('P12'),
    guestRooms: [],
    serviceLabelAr: OFFICIAL_FLOOR_SERVICE_LABELS.P12,
    roomLabelsAr: Object.fromEntries(
      getRoomNumbersForFloor('P12').map((num) => [num, `نقطة خريطة ${num}`])
    ),
  },
  buildServiceFloorSpec('P13'),
  buildServiceFloorSpec('M1'),
  buildServiceFloorSpec('M2'),
  ...Array.from({ length: 33 }, (_, i) => {
    const fl = String(i + 1).padStart(2, '0');
    const guestRooms = getGuestRoomNumbersForFloor(fl);
    const dept = GUEST_FLOOR_DEPARTMENT_AREAS[fl];
    return {
      floor: fl,
      rooms: dept ? [...guestRooms, dept.key] : guestRooms,
      guestRooms,
      departmentArea: dept,
      serviceLabelAr: OFFICIAL_FLOOR_SERVICE_LABELS[fl],
      roomLabelsAr: dept ? { [dept.key]: dept.labelAr } : undefined,
    };
  }),
];

export const ESCAPE_MAP_FLOOR_SPEC_BY_ID: Record<string, FloorRoomMapSpec> =
  Object.fromEntries(
    ESCAPE_MAP_FLOOR_SPECS.map((spec) => [spec.floor, spec])
  );

export function isNonGuestFloorId(floor: string): boolean {
  const clean = floor.trim().toUpperCase();
  return (
    clean === 'P11' ||
    clean === 'P12' ||
    clean === 'P13' ||
    clean === 'M1' ||
    clean === 'M2'
  );
}

export function isDepartmentAreaKey(roomKey: string): boolean {
  return roomKey.trim().toUpperCase().startsWith('DEPT-');
}

export function getRoomOrFacilityDisplayLabel(
  floor: string,
  roomKey: string
): string {
  const cleanFloor = floor.trim().toUpperCase();
  const spec = ESCAPE_MAP_FLOOR_SPEC_BY_ID[cleanFloor];
  return spec?.roomLabelsAr?.[roomKey] || roomKey;
}

export function isRoomEntryCompleted(entry?: RoomMapEntry | null): boolean {
  if (!entry) return false;
  const validMap =
    entry.map === 'OK' || entry.map === 'battery' || entry.map === 'X';
  const validPhone = entry.phone === 'OK' || entry.phone === 'X';
  if (!validMap || !validPhone) return false;
  const hasExplicitSource =
    entry.source === 'vacant_quick_check' ||
    entry.source === 'task' ||
    entry.source === 'supervisor';
  const hasStructuredAudit = Boolean(
    (typeof entry.checkedAt === 'string' && entry.checkedAt.trim()) ||
      (typeof entry.checkedAtRiyadh === 'string' &&
        entry.checkedAtRiyadh.trim()) ||
      (typeof entry.checkedById === 'string' && entry.checkedById.trim()) ||
      (typeof entry.checkedByName === 'string' && entry.checkedByName.trim())
  );
  return hasExplicitSource || hasStructuredAudit;
}

/**
 * Strictly verifies that a completed room-map check exists for the EXACT floor
 * and EXACT canonical room/point/department token inside a structured
 * `room_map_checks/{floor}` document. Never infers from substrings or unrelated docs.
 */
export function getVerifiedFloorRoomEntry(
  floor: string,
  roomKey: string,
  doc?: FloorRoomMapDoc | null
): RoomMapEntry | null {
  if (!doc || !doc.rooms || typeof doc.rooms !== 'object') return null;
  const cleanFloor = String(floor || '').trim().toUpperCase();
  const docFloor = String(doc.floor || '').trim().toUpperCase();
  if (!cleanFloor || docFloor !== cleanFloor) return null;

  const spec = ESCAPE_MAP_FLOOR_SPEC_BY_ID[cleanFloor];
  if (!spec) return null;

  const cleanRoom = String(roomKey || '').trim();
  if (!cleanRoom || !spec.rooms.includes(cleanRoom)) return null;
  if (!Object.prototype.hasOwnProperty.call(doc.rooms, cleanRoom)) return null;

  const entry = doc.rooms[cleanRoom];
  return isRoomEntryCompleted(entry) ? entry : null;
}

export interface RoomCheckAuditDetails {
  inspectorName: string;
  inspectorBadgeId: string;
  approverName?: string;
  approverBadgeId?: string;
  checkedAtRiyadh: string;
  sourceLabelAr: string;
  sourceLabelEn: string;
  map: EscapeMapStatus;
  phone: RoomPhoneStatus;
  taskId?: string;
  note?: string;
}

export function formatRoomCheckAuditDetails(
  entry: RoomMapEntry,
  doc?: FloorRoomMapDoc | null,
  formatRiyadhFn?: (iso?: string) => string
): RoomCheckAuditDetails {
  const cleanName = (raw?: string) =>
    String(raw || '')
      .split('|')[0]
      .trim();

  const inspectorName =
    cleanName(entry.checkedByName) ||
    cleanName(entry.approvedByName) ||
    cleanName(doc?.updatedByName) ||
    'غير مسجل';
  const inspectorBadgeId = String(
    entry.checkedById || entry.approvedById || doc?.updatedById || ''
  ).trim();

  const rawApproverName = cleanName(entry.approvedByName);
  const rawApproverId = String(entry.approvedById || '').trim();
  const hasDistinctApprover =
    Boolean(rawApproverName) &&
    (rawApproverName !== inspectorName ||
      (Boolean(rawApproverId) && rawApproverId !== inspectorBadgeId));

  const checkedAtRiyadh =
    (entry.checkedAt && formatRiyadhFn ? formatRiyadhFn(entry.checkedAt) : '') ||
    String(entry.checkedAtRiyadh || '').trim() ||
    (doc?.updatedAt && formatRiyadhFn ? formatRiyadhFn(doc.updatedAt) : '') ||
    '—';

  const sourceLabelAr =
    entry.source === 'vacant_quick_check'
      ? 'فحص غرفة شاغرة سريع'
      : entry.source === 'task'
        ? 'مهمة فحص خريطة الهروب'
        : entry.source === 'supervisor'
          ? 'فحص مباشر من المشرف'
          : 'سجل خريطة الهروب';
  const sourceLabelEn =
    entry.source === 'vacant_quick_check'
      ? 'Quick Vacant Room Check'
      : entry.source === 'task'
        ? 'Escape Map Patrol Task'
        : entry.source === 'supervisor'
          ? 'Direct Supervisor Check'
          : 'Escape Map Record';

  return {
    inspectorName,
    inspectorBadgeId,
    approverName: hasDistinctApprover ? rawApproverName : undefined,
    approverBadgeId: hasDistinctApprover ? rawApproverId : undefined,
    checkedAtRiyadh,
    sourceLabelAr,
    sourceLabelEn,
    map: entry.map,
    phone: entry.phone,
    taskId: entry.taskId,
    note: entry.note,
  };
}

export function isRoomEntryIssue(entry?: RoomMapEntry | null): boolean {
  if (!entry) return false;
  // Preserve historical 'battery' entries as readable issues without offering a new battery button
  return entry.map === 'battery' || entry.map === 'X' || entry.phone === 'X';
}

export interface FloorRoomMapStats {
  total: number;
  completed: number;
  remaining: number;
  issues: number;
  batteryCount: number;
  missingMapCount: number;
  phoneIssueCount: number;
}

export function computeFloorRoomMapStats(
  spec: FloorRoomMapSpec,
  doc?: FloorRoomMapDoc | null
): FloorRoomMapStats {
  let completed = 0;
  let issues = 0;
  let batteryCount = 0;
  let missingMapCount = 0;
  let phoneIssueCount = 0;

  for (const roomNo of spec.rooms) {
    const entry = getVerifiedFloorRoomEntry(spec.floor, roomNo, doc);
    if (entry) {
      completed += 1;
      if (isRoomEntryIssue(entry)) {
        issues += 1;
      }
      if (entry.map === 'battery') batteryCount += 1;
      if (entry.map === 'X') missingMapCount += 1;
      if (entry.phone === 'X') phoneIssueCount += 1;
    }
  }

  return {
    total: spec.rooms.length,
    completed,
    remaining: Math.max(0, spec.rooms.length - completed),
    issues,
    batteryCount,
    missingMapCount,
    phoneIssueCount,
  };
}

export function buildRoomMapSummaryNote(
  floor: string,
  roomNumbers: string[],
  results: Record<string, { map: EscapeMapStatus; phone: RoomPhoneStatus }>
): string {
  let mapOk = 0;
  const batteryRooms: string[] = [];
  const mapXRooms: string[] = [];
  let phoneOk = 0;
  const phoneXRooms: string[] = [];

  for (const rm of roomNumbers) {
    const res = results[rm];
    if (!res) continue;
    const label = getRoomOrFacilityDisplayLabel(floor, rm);
    if (res.map === 'OK') mapOk += 1;
    else if (res.map === 'battery') batteryRooms.push(label);
    else if (res.map === 'X') mapXRooms.push(label);

    if (res.phone === 'OK') phoneOk += 1;
    else if (res.phone === 'X') phoneXRooms.push(label);
  }

  const checkedLabels = roomNumbers.map((rm) =>
    getRoomOrFacilityDisplayLabel(floor, rm)
  );

  const cleanFloor = floor.trim().toUpperCase();
  const isP12 = cleanFloor === 'P12';
  const isService = Boolean(
    ESCAPE_MAP_FLOOR_SPEC_BY_ID[cleanFloor]?.isServiceFloor
  );
  const allDept =
    roomNumbers.length > 0 && roomNumbers.every((rm) => isDepartmentAreaKey(rm));
  const unitLabel = isP12 ? 'نقطة' : isService || allDept ? 'موقع' : 'غرفة';
  const listHeading = isP12
    ? 'نقاط الخريطة المفحوصة'
    : isService || allDept
      ? 'المواقع المفحوصة'
      : 'الغرف والمواقع المفحوصة';

  const parts: string[] = [
    `تم فحص خريطة الهروب والهاتف — الطابق ${floor} (${roomNumbers.length} ${unitLabel}):`,
    `${listHeading}: ${checkedLabels.join('، ')}`,
    `خريطة الهروب: OK (${mapOk})`,
  ];
  if (batteryRooms.length > 0) {
    parts.push(`بطارية (${batteryRooms.length}: ${batteryRooms.join('، ')})`);
  }
  if (mapXRooms.length > 0) {
    parts.push(`خريطة X (${mapXRooms.length}: ${mapXRooms.join('، ')})`);
  }
  parts.push(`الهاتف: OK (${phoneOk})`);
  if (phoneXRooms.length > 0) {
    parts.push(`تلفون X (${phoneXRooms.length}: ${phoneXRooms.join('، ')})`);
  }
  return parts.join(' | ');
}

export function buildFloorRoomMapTaskCopy(params: {
  floor: string;
  selectedRooms?: string[];
}): {
  title: string;
  area: string;
  instructions: string;
  roomNumbers: string[];
} {
  const cleanFloor = params.floor.trim().toUpperCase();
  const spec = ESCAPE_MAP_FLOOR_SPEC_BY_ID[cleanFloor];
  const isP12 = cleanFloor === 'P12';
  const isService = Boolean(spec?.isServiceFloor);
  const serviceSuffix = spec?.serviceLabelAr ? ` — ${spec.serviceLabelAr}` : '';
  const area = isP12
    ? 'مطعم العنبر — P12'
    : isService
      ? `المرافق الإدارية والخدمية — الطابق ${cleanFloor}`
      : `غرف النزلاء — الطابق ${cleanFloor}${serviceSuffix}`;

  const validSet = new Set(spec?.rooms || getRoomNumbersForFloor(cleanFloor));
  const orderedSelected = (spec?.rooms || []).filter(
    (rm) => (params.selectedRooms || []).includes(rm) && validSet.has(rm)
  );

  if (orderedSelected.length === 0) {
    const title = isP12
      ? `فحص نقاط خريطة الهروب والهاتف — الطابق ${cleanFloor}`
      : isService
        ? `فحص خرائط وهواتف المرافق — الطابق ${cleanFloor}`
        : `فحص خرائط وهواتف الغرف — الطابق ${cleanFloor}`;
    const instructionPrompt = isP12
      ? 'المطلوب: اختيار نقاط الخريطة التي تم فحصها في مطعم العنبر (P12) وتحديد حالة خريطة الهروب (OK / X) والهاتف (OK / X) ثم تأكيد الإنجاز.'
      : isService
        ? 'المطلوب: اختيار الأقسام والمواقع التي تم فحصها في الطابق وتحديد حالة خريطة الهروب (OK / X) والهاتف (OK / X) ثم تأكيد الإنجاز.'
        : 'المطلوب: اختيار أو إدخال أرقام الغرف أو القسم الذي تم فحصه في الطابق وتحديد حالة خريطة الهروب (OK / X) والهاتف (OK / X) ثم تأكيد الإنجاز.';
    return {
      title,
      area,
      instructions: [`الطابق: ${cleanFloor}${serviceSuffix}`, instructionPrompt].join(
        '\n'
      ),
      roomNumbers: [],
    };
  }

  const orderedLabels = orderedSelected.map((rm) =>
    getRoomOrFacilityDisplayLabel(cleanFloor, rm)
  );
  const unitWord = isP12 ? 'نقطة' : isService ? 'موقع' : 'غرفة';
  return {
    title: isP12
      ? `فحص نقاط خريطة الهروب والهاتف — الطابق ${cleanFloor} (${orderedSelected.length} ${unitWord})`
      : isService
        ? `فحص خرائط وهواتف المرافق — الطابق ${cleanFloor} (${orderedSelected.length} ${unitWord})`
        : `فحص خرائط وهواتف الغرف — الطابق ${cleanFloor} (${orderedSelected.length} ${unitWord})`,
    area,
    instructions: [
      `الطابق: ${cleanFloor}${serviceSuffix}`,
      `${isP12 ? 'نقاط خريطة الهروب المكلّف بفحصها' : isService ? 'المواقع/الأقسام المكلّف بفحصها' : 'الغرف والمواقع المكلّف بفحصها'} (${orderedSelected.length} ${unitWord}): ${orderedLabels.join('، ')}`,
      'المطلوب: فحص خريطة الهروب (OK / X) وفحص الهاتف (OK / X) لكل موقع ثم تأكيد الإنجاز.',
    ].join('\n'),
    roomNumbers: orderedSelected,
  };
}
