import { HOTEL_FLOORS } from '../constants';
import { isTaskAssignedToUser } from '../storage';
import type {
  HseReport,
  HseTask,
  SeverityLevel,
  ShiftAttendanceEntry,
  ShiftAttendanceRecord,
  ShiftType,
  UserAccount,
} from '../types';
import {
  getDeduplicatedShiftEntries,
  isAttendanceExcludedEntry,
  matchesAttendanceEntryUser,
} from './attendanceHelpers';
import {
  getMakkahDateParts,
  getMakkahTodayDateStr,
  getOperationalDateForShift,
} from './makkahTime';
import {
  isQaTestAccount,
  isSafetyManagerAccount,
  isSupportAccount,
  isSystemAdmin,
  isTechSupport,
  matchesEmployeeIdentifier,
} from './permissions';

export interface AutoTaskConfig {
  monthlyAutoTaskCap: number;
  tasksPerPresentShift: number;
  updatedAt?: string;
  updatedBy?: string;
  // Persistent cursor for Sequential 4-Floor Auto-Distribution (saved in Firestore /system/settings)
  lastDistributedFloor?: string;
  lastDistributedFloors?: string[];
  lastDistributedAt?: string;
  lastDistributedBy?: string;
  lastDistributedShift?: ShiftType;
  lastOfficerOffset?: number;
}

export const DEFAULT_AUTO_TASK_CONFIG: AutoTaskConfig = {
  monthlyAutoTaskCap: 22,
  tasksPerPresentShift: 1,
};

const AUTO_TASK_CONFIG_CACHE_KEY = 'pzm_zamzam_hse_auto_task_config_v1';

export function getDefaultAutoTaskConfig(): AutoTaskConfig {
  return { ...DEFAULT_AUTO_TASK_CONFIG };
}

export function sanitizeAutoTaskConfig(raw?: unknown): AutoTaskConfig {
  const obj =
    raw && typeof raw === 'object' ? (raw as Partial<AutoTaskConfig>) : {};
  const rawCap = Number(obj.monthlyAutoTaskCap);
  const monthlyAutoTaskCap = Number.isFinite(rawCap)
    ? Math.max(1, Math.min(60, Math.round(rawCap)))
    : DEFAULT_AUTO_TASK_CONFIG.monthlyAutoTaskCap;
  const rawPerShift = Number(obj.tasksPerPresentShift);
  const tasksPerPresentShift = Number.isFinite(rawPerShift)
    ? Math.max(1, Math.min(3, Math.round(rawPerShift)))
    : DEFAULT_AUTO_TASK_CONFIG.tasksPerPresentShift;

  const cleanLastFloors = Array.isArray(obj.lastDistributedFloors)
    ? Array.from(
        new Set(
          obj.lastDistributedFloors
            .map((f) => String(f || '').trim())
            .filter(Boolean)
        )
      )
    : undefined;

  const validShift =
    obj.lastDistributedShift === 'morning' ||
    obj.lastDistributedShift === 'evening' ||
    obj.lastDistributedShift === 'night'
      ? obj.lastDistributedShift
      : undefined;

  const rawOffset = Number(obj.lastOfficerOffset);
  const cleanOffset =
    Number.isFinite(rawOffset) && rawOffset >= 0
      ? Math.floor(rawOffset)
      : undefined;

  return {
    monthlyAutoTaskCap,
    tasksPerPresentShift,
    ...(typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
      ? { updatedAt: obj.updatedAt.trim() }
      : {}),
    ...(typeof obj.updatedBy === 'string' && obj.updatedBy.trim()
      ? { updatedBy: obj.updatedBy.trim() }
      : {}),
    ...(typeof obj.lastDistributedFloor === 'string' &&
    obj.lastDistributedFloor.trim()
      ? { lastDistributedFloor: obj.lastDistributedFloor.trim() }
      : {}),
    ...(cleanLastFloors && cleanLastFloors.length > 0
      ? { lastDistributedFloors: cleanLastFloors }
      : {}),
    ...(typeof obj.lastDistributedAt === 'string' &&
    obj.lastDistributedAt.trim()
      ? { lastDistributedAt: obj.lastDistributedAt.trim() }
      : {}),
    ...(typeof obj.lastDistributedBy === 'string' &&
    obj.lastDistributedBy.trim()
      ? { lastDistributedBy: obj.lastDistributedBy.trim() }
      : {}),
    ...(validShift ? { lastDistributedShift: validShift } : {}),
    ...(cleanOffset !== undefined ? { lastOfficerOffset: cleanOffset } : {}),
  };
}

export function loadCachedAutoTaskConfig(): AutoTaskConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return getDefaultAutoTaskConfig();
    }
    const raw = window.localStorage.getItem(AUTO_TASK_CONFIG_CACHE_KEY);
    if (!raw) return getDefaultAutoTaskConfig();
    return sanitizeAutoTaskConfig(JSON.parse(raw));
  } catch {
    return getDefaultAutoTaskConfig();
  }
}

export function saveCachedAutoTaskConfig(config: AutoTaskConfig): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      AUTO_TASK_CONFIG_CACHE_KEY,
      JSON.stringify(sanitizeAutoTaskConfig(config))
    );
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export interface PreventiveAutoTaskTemplate {
  id: string;
  titleAr: string;
  areaAr: string;
  instructionsAr: string;
}

/**
 * Strict preventive scheduled auto-task catalog.
 * Unscheduled Field Reports & Medical Cases remain strictly outside this catalog
 * and never consume an officer's monthly auto-task ceiling.
 */
export const PREVENTIVE_AUTO_TASK_TEMPLATES: PreventiveAutoTaskTemplate[] = [
  {
    id: 'auto_emergency_exits',
    titleAr: 'تفقد مخارج وممرات الطوارئ',
    areaAr: 'مخارج وممرات الطوارئ',
    instructionsAr:
      'تفقد خلو مخارج وممرات الطوارئ والسلالم من أي عوائق أو تخزين عشوائي، والتأكد من جاهزية أبواب الطوارئ وعمل اللوحات الإرشادية المضيئة بالكامل.',
  },
  {
    id: 'auto_fire_extinguishers_hoses',
    titleAr: 'فحص طفايات الحريق وصناديق الخراطيم',
    areaAr: 'طفايات الحريق وصناديق الخراطيم',
    instructionsAr:
      'فحص ضغط وصلاحية طفايات الحريق وتأمين أختام الأمان، والتأكد من سلامة صناديق خراطيم الإطفاء وسهولة الوصول إليها وعدم وجود عوائق أمامها.',
  },
  {
    id: 'auto_riser_electrical_rooms',
    titleAr: 'تفقد أبواب المناور (Riser) وغرف الكهرباء',
    areaAr: 'أبواب المناور (Riser) وغرف الكهرباء',
    instructionsAr:
      'التأكد من إحكام إغلاق أبواب المناور (Riser) وغرف الكهرباء والخدمات، وخلوها التام من أي مواد قابلة للاشتعال أو تخزين مخالف.',
  },
  {
    id: 'auto_storerooms_safe_storage',
    titleAr: 'فحص المستودعات والتخزين الآمن',
    areaAr: 'المستودعات ومناطق التخزين',
    instructionsAr:
      'التحقق من تنظيم التخزين الآمن داخل المستودعات والمخازن، وترك المسافة الآمنة (50 سم) أسفل السقف ورؤوس المرشات وعدم إعاقة الممرات.',
  },
  {
    id: 'auto_sprinklers_clearance',
    titleAr: 'التأكد من خلو مرشات الحريق من العوائق والأتربة',
    areaAr: 'شبكة مرشات الحريق',
    instructionsAr:
      'فحص مرشات الحريق في الطابق والتأكد من نظافتها وخلوها من الأتربة أو التعليق أو أي عوائق تمنع انتشار المياه عند الطوارئ.',
  },
];

const ON_DUTY_ATTENDANCE_STATUSES = new Set<string>([
  'present',
  'auto_present',
  'manual_present',
  'substitute',
  'بديل',
  'حاضر',
  'حاضر آلي',
  'حاضر يدوي',
  'late',
  'متأخر',
]);

/**
 * Returns true strictly when an attendance entry confirms the employee is on duty
 * (`حاضر`، `بديل`، or `متأخر`) — explicitly excluding `غائب`، `إجازة`، `إجازة مرضية`، `راحة`، and `unmarked`.
 */
export function isConfirmedOnDutyEntry(
  entry?: Pick<ShiftAttendanceEntry, 'status'> | null
): boolean {
  if (!entry || !entry.status) return false;
  const clean = String(entry.status).trim().toLowerCase();
  return ON_DUTY_ATTENDANCE_STATUSES.has(clean);
}

/**
 * Checks whether a user belongs to the operational field Safety Officers pool
 * eligible for shift auto-task distribution.
 * Strictly excludes `0000` (Technical Support), `9999` (QA Tester),
 * `3569` / Managers / Deputy Managers, and Supervisors.
 */
export function isAutoDistributableOfficer(user: UserAccount): boolean {
  if (
    isTechSupport(user) ||
    isSupportAccount(user) ||
    isQaTestAccount(user) ||
    isSafetyManagerAccount(user) ||
    isSystemAdmin(user)
  ) {
    return false;
  }
  const roles = [user.role, ...(Array.isArray(user.roles) ? user.roles : [])]
    .map((r) => String(r || '').trim().toLowerCase())
    .filter(Boolean);

  if (
    roles.some(
      (r) =>
        r === 'manager' ||
        r === 'safety_manager' ||
        r === 'deputy_manager' ||
        r === 'supervisor' ||
        r === 'lead_supervisor'
    )
  ) {
    return false;
  }

  return roles.some((r) => r === 'officer' || r === 'safety_monitor');
}

export function buildAutoDistributionKey(
  date: string,
  shift: ShiftType,
  userId: string
): string {
  return `${date.trim()}__${shift}__${userId.trim()}`;
}

/**
 * Counts how many scheduled auto-tasks (`isAutoDistributed === true`) have been assigned
 * to `officer` during `monthKey` (`YYYY-MM`).
 * Ad-hoc field reports and medical cases NEVER consume this monthly auto-task quota.
 */
export function countOfficerMonthlyAutoTasks(
  officer: UserAccount,
  tasks: HseTask[],
  monthKey: string
): number {
  return tasks.filter((tk) => {
    if (!tk.isAutoDistributed) return false;
    const tkMonth = (tk.dueDate || tk.createdAt || '').trim().slice(0, 7);
    if (tkMonth !== monthKey) return false;
    return isTaskAssignedToUser(tk, officer);
  }).length;
}

/**
 * Counts how many auto-distributed tasks `officer` already has for `(date, shift)`.
 */
export function countOfficerAutoTasksForShift(
  officer: UserAccount,
  tasks: HseTask[],
  date: string,
  shift: ShiftType
): number {
  const expectedPrefix = buildAutoDistributionKey(date, shift, officer.id);
  return tasks.filter((tk) => {
    if (tk.status === 'cancelled') return false;
    if (
      tk.autoDistributionKey === expectedPrefix ||
      (tk.autoDistributionKey &&
        tk.autoDistributionKey.startsWith(`${expectedPrefix}__`))
    ) {
      return true;
    }
    if (!tk.isAutoDistributed) return false;
    const tkDate = (tk.dueDate || tk.createdAt || '').trim().slice(0, 10);
    if (tkDate !== date || tk.shift !== shift) return false;
    return isTaskAssignedToUser(tk, officer);
  }).length;
}

/**
 * Checks if `officer` has already received an auto-distributed task for `(date, shift)`.
 */
export function hasAutoTaskForShift(
  officer: UserAccount,
  tasks: HseTask[],
  date: string,
  shift: ShiftType
): boolean {
  return countOfficerAutoTasksForShift(officer, tasks, date, shift) > 0;
}

function extractTaskFloorsList(tk: HseTask): string[] {
  if (Array.isArray(tk.floors) && tk.floors.length > 0) {
    return tk.floors.map((f) => f.trim()).filter(Boolean);
  }
  return String(tk.floor || '')
    .split(/[،,]+/)
    .map((f) => f.trim())
    .filter(Boolean);
}

function normalizeFloorToken(floor: string): string {
  return String(floor || '').trim().toUpperCase();
}

/**
 * Returns the normalized set of hotel floors already assigned in any non-cancelled task
 * during the same `(date, shift)` so auto-distribution avoids duplicates in the same shift.
 */
export function getAlreadyAssignedFloorsInShift(
  tasks: HseTask[] | undefined,
  date: string,
  shift: ShiftType
): Set<string> {
  const assigned = new Set<string>();
  const cleanDate = String(date || '').trim().slice(0, 10);
  if (!cleanDate || !Array.isArray(tasks) || tasks.length === 0) {
    return assigned;
  }

  for (const tk of tasks) {
    if (!tk || tk.status === 'cancelled') continue;
    if (tk.shift && tk.shift !== shift) continue;
    const dueKey = String(tk.dueDate || '').trim().slice(0, 10);
    let createdKey = '';
    if (tk.createdAt) {
      const parsed = new Date(tk.createdAt);
      if (!Number.isNaN(parsed.getTime())) {
        createdKey = getMakkahDateParts(parsed).isoDate;
      } else {
        createdKey = String(tk.createdAt).trim().slice(0, 10);
      }
    }
    if (dueKey !== cleanDate && createdKey !== cleanDate) continue;
    for (const fl of extractTaskFloorsList(tk)) {
      const tok = normalizeFloorToken(fl);
      if (tok) assigned.add(tok);
    }
  }
  return assigned;
}

/**
 * Resolves strictly present/on-duty operational field officers from the deduplicated
 * active shift attendance roster for `(date, shift)` (never falls back to absent/unconfirmed staff).
 */
function getPresentShiftRosterOfficers(params: {
  date: string;
  shift: ShiftType;
  users: UserAccount[];
  shiftAttendances: ShiftAttendanceRecord[];
}): { officers: UserAccount[]; hasAttendanceSheet: boolean } {
  const cleanDate = String(params.date || '').trim().slice(0, 10);
  const matchingSheets = (params.shiftAttendances || []).filter(
    (rec) =>
      String(rec?.date || '').trim().slice(0, 10) === cleanDate &&
      rec.shift === params.shift
  );
  const hasAttendanceSheet = matchingSheets.length > 0;
  if (!hasAttendanceSheet) {
    return { officers: [], hasAttendanceSheet: false };
  }

  const dedupedEntries = getDeduplicatedShiftEntries(
    params.shiftAttendances,
    cleanDate,
    params.shift
  );
  const onDutyEntries: ShiftAttendanceEntry[] = dedupedEntries.filter(
    (entry) =>
      Boolean(entry) &&
      !isAttendanceExcludedEntry(entry) &&
      isConfirmedOnDutyEntry(entry)
  );

  if (onDutyEntries.length === 0) {
    return { officers: [], hasAttendanceSheet: true };
  }

  const seenOfficerIds = new Set<string>();
  const presentOfficers: UserAccount[] = [];
  for (const u of params.users) {
    if (!isAutoDistributableOfficer(u)) continue;
    if (seenOfficerIds.has(u.id)) continue;
    if (onDutyEntries.some((entry) => matchesAttendanceEntryUser(entry, u))) {
      seenOfficerIds.add(u.id);
      presentOfficers.push(u);
    }
  }

  presentOfficers.sort((a, b) =>
    String(a.loginId || a.id).localeCompare(String(b.loginId || b.id), 'en')
  );

  return { officers: presentOfficers, hasAttendanceSheet: true };
}

function shiftIsoDateByDays(isoDate: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return isoDate;
  const shifted = new Date(
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]) + deltaDays,
      12,
      0,
      0
    )
  );
  const y = String(shifted.getUTCFullYear());
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns the immediately preceding operational shift window before `(date, shift)`:
 * - Morning (`date`) -> Night (`date - 1`)
 * - Evening (`date`) -> Morning (`date`)
 * - Night (`date`)   -> Evening (`date`)
 */
function getImmediatelyPrecedingShift(
  date: string,
  shift: ShiftType
): { date: string; shift: ShiftType } {
  if (shift === 'morning') {
    return { date: shiftIsoDateByDays(date, -1), shift: 'night' };
  }
  if (shift === 'evening') {
    return { date, shift: 'morning' };
  }
  return { date, shift: 'evening' };
}

/**
 * Resolves the canonical Makkah operational date (`YYYY-MM-DD`) of a task for cycle/shift matching.
 */
function resolveTaskOperationalDate(tk: HseTask): string {
  const dueKey = String(tk.dueDate || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dueKey)) {
    return dueKey;
  }
  if (tk.createdAt) {
    const parsed = new Date(tk.createdAt);
    if (!Number.isNaN(parsed.getTime())) {
      return tk.shift
        ? getOperationalDateForShift(tk.shift, parsed)
        : getMakkahDateParts(parsed).isoDate;
    }
    const raw = String(tk.createdAt).trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  }
  return '';
}

/**
 * Returns the normalized set of floors auto-assigned in a specific `(date, shift)`.
 */
function getAutoAssignedFloorsInShift(
  tasks: HseTask[] | undefined,
  date: string,
  shift: ShiftType
): Set<string> {
  const assigned = new Set<string>();
  const cleanDate = String(date || '').trim().slice(0, 10);
  if (!cleanDate || !Array.isArray(tasks) || tasks.length === 0) {
    return assigned;
  }
  for (const tk of tasks) {
    if (!tk || tk.status === 'cancelled' || !tk.isAutoDistributed) continue;
    if (tk.shift && tk.shift !== shift) continue;
    const tkDate = resolveTaskOperationalDate(tk);
    if (tkDate !== cleanDate) continue;
    for (const fl of extractTaskFloorsList(tk)) {
      const tok = normalizeFloorToken(fl);
      if (tok) assigned.add(tok);
    }
  }
  return assigned;
}

/**
 * Builds a canonical deduplicated 38-floor rotation order across all hotel floors
 * (`P11–P13`, `M1–M2`, `01–33`, plus any extra configured floors).
 */
function buildFairFloorRotationCycle(floorPool: string[]): string[] {
  const source = (floorPool.length > 0 ? floorPool : HOTEL_FLOORS)
    .map((f) => String(f || '').trim())
    .filter(Boolean);
  const uniqueByNorm = new Map<string, string>();
  for (const fl of source) {
    const norm = normalizeFloorToken(fl);
    if (norm && !uniqueByNorm.has(norm)) {
      uniqueByNorm.set(norm, fl);
    }
  }
  const unique = Array.from(uniqueByNorm.values());

  const podiumFloors = unique
    .filter((f) => /^P\d+$/i.test(f))
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const mezzanineFloors = unique
    .filter((f) => /^M\d+$/i.test(f))
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  const guestFloors = unique
    .filter((f) => /^\d+$/.test(f))
    .sort((a, b) => Number(a) - Number(b));

  const known = new Set([...podiumFloors, ...mezzanineFloors, ...guestFloors]);
  const otherFloors = unique.filter((f) => !known.has(f));
  return [...podiumFloors, ...mezzanineFloors, ...guestFloors, ...otherFloors];
}

/**
 * Finds the most recently auto-assigned floor (or most recently assigned/inspected floor)
 * so round-robin tie-breaking always continues AFTER that floor rather than restarting at index 0.
 */
function resolveLastAutoAssignedFloor(params: {
  tasks: HseTask[];
  reports: HseReport[];
  cyclePool: string[];
  config?: AutoTaskConfig;
}): string | null {
  const poolLookup = new Map<string, string>();
  for (const f of params.cyclePool) {
    poolLookup.set(normalizeFloorToken(f), f);
  }

  let bestAutoFloor: string | null = null;
  let bestAutoTs = -1;
  let bestAutoId = '';

  let bestAnyFloor: string | null = null;
  let bestAnyTs = -1;

  for (const tk of params.tasks || []) {
    if (!tk || tk.status === 'cancelled') continue;
    const tkFloors = extractTaskFloorsList(tk)
      .map((f) => poolLookup.get(normalizeFloorToken(f)))
      .filter((f): f is string => Boolean(f));
    if (tkFloors.length === 0) continue;
    const lastFl = tkFloors[tkFloors.length - 1];
    const ts = Date.parse(tk.createdAt || tk.updatedAt || tk.dueDate || '') || 0;

    if (tk.isAutoDistributed) {
      if (
        ts > bestAutoTs ||
        (ts === bestAutoTs && String(tk.id || '').localeCompare(bestAutoId) > 0)
      ) {
        bestAutoTs = ts;
        bestAutoId = String(tk.id || '');
        bestAutoFloor = lastFl;
      }
    }
    if (ts > bestAnyTs) {
      bestAnyTs = ts;
      bestAnyFloor = lastFl;
    }
  }

  if (bestAutoFloor) return bestAutoFloor;

  const cfgLast = params.config?.lastDistributedFloor
    ? poolLookup.get(normalizeFloorToken(params.config.lastDistributedFloor))
    : undefined;
  if (cfgLast) return cfgLast;

  for (const rep of params.reports || []) {
    if (rep.category !== 'inspection') continue;
    const matchedFloor = poolLookup.get(normalizeFloorToken(rep.floor || ''));
    if (!matchedFloor) continue;
    const ts = Date.parse(rep.createdAt || '') || 0;
    if (ts > bestAnyTs) {
      bestAnyTs = ts;
      bestAnyFloor = matchedFloor;
    }
  }

  return bestAnyFloor;
}

/**
 * Selects the fairest next floor across ALL 38 hotel floors (`P11–P13`, `M1–M2`, `01–33`):
 * 1. Primary sort: lowest hotel-wide inspection/task count in the active cycle (`monthKey`).
 * 2. Tie-breaker 1: oldest hotel-wide `lastAssignedAt` / `lastInspectedAt` timestamp.
 * 3. Tie-breaker 2: oldest officer-specific inspection/assignment timestamp.
 * 4. Tie-breaker 3: round-robin order starting strictly AFTER `lastAssignedFloor` (never fixed array index 0).
 * Also skips floors auto-assigned in the immediately preceding shift unless all other floors are already covered.
 */
function pickLeastRecentlyInspectedFloor(params: {
  officer: UserAccount;
  cyclePool: string[];
  monthKey: string;
  tasks: HseTask[];
  reports: HseReport[];
  alreadyChosenInBatch: Set<string>;
  prevShiftAutoFloors: Set<string>;
  lastAssignedFloor: string | null;
}): { floor: string; lastInspectedAtMs: number } | null {
  const {
    officer,
    cyclePool,
    monthKey,
    tasks,
    reports,
    alreadyChosenInBatch,
    prevShiftAutoFloors,
    lastAssignedFloor,
  } = params;

  const normalizedPool =
    cyclePool.length > 0 ? cyclePool : buildFairFloorRotationCycle(HOTEL_FLOORS);

  const cycleCountMap = new Map<string, number>();
  const globalLastTouchMap = new Map<string, number>();
  const officerLastTouchMap = new Map<string, number>();

  for (const f of normalizedPool) {
    const norm = normalizeFloorToken(f);
    cycleCountMap.set(norm, 0);
    globalLastTouchMap.set(norm, 0);
    officerLastTouchMap.set(norm, 0);
  }

  // Aggregate hotel-wide + officer-specific inspection reports
  for (const rep of reports) {
    if (rep.category !== 'inspection') continue;
    const norm = normalizeFloorToken(rep.floor || '');
    if (!cycleCountMap.has(norm)) continue;
    const parsedTs = Date.parse(rep.createdAt || '') || 0;
    if (parsedTs > (globalLastTouchMap.get(norm) || 0)) {
      globalLastTouchMap.set(norm, parsedTs);
    }
    if (
      matchesEmployeeIdentifier([rep.createdById], officer) &&
      parsedTs > (officerLastTouchMap.get(norm) || 0)
    ) {
      officerLastTouchMap.set(norm, parsedTs);
    }
    const repMonth =
      parsedTs > 0
        ? getMakkahDateParts(new Date(parsedTs)).isoDate.slice(0, 7)
        : String(rep.createdAt || '').trim().slice(0, 7);
    if (repMonth === monthKey) {
      cycleCountMap.set(norm, (cycleCountMap.get(norm) || 0) + 1);
    }
  }

  // Aggregate hotel-wide + officer-specific non-cancelled tasks
  for (const tk of tasks) {
    if (!tk || tk.status === 'cancelled') continue;
    const ts = Date.parse(tk.createdAt || tk.updatedAt || tk.dueDate || '') || 0;
    const tkMonth = resolveTaskOperationalDate(tk).slice(0, 7);
    const isForOfficer = isTaskAssignedToUser(tk, officer);

    for (const fl of extractTaskFloorsList(tk)) {
      const norm = normalizeFloorToken(fl);
      if (!cycleCountMap.has(norm)) continue;
      if (ts > (globalLastTouchMap.get(norm) || 0)) {
        globalLastTouchMap.set(norm, ts);
      }
      if (isForOfficer && ts > (officerLastTouchMap.get(norm) || 0)) {
        officerLastTouchMap.set(norm, ts);
      }
      if (tkMonth === monthKey) {
        cycleCountMap.set(norm, (cycleCountMap.get(norm) || 0) + 1);
      }
    }
  }

  // Round-robin rotation starting strictly AFTER the last assigned floor
  let startIdx = 0;
  if (lastAssignedFloor) {
    const lastNorm = normalizeFloorToken(lastAssignedFloor);
    const foundIdx = normalizedPool.findIndex(
      (f) => normalizeFloorToken(f) === lastNorm
    );
    if (foundIdx >= 0) {
      startIdx = (foundIdx + 1) % normalizedPool.length;
    }
  }

  const rotatedPool = [
    ...normalizedPool.slice(startIdx),
    ...normalizedPool.slice(0, startIdx),
  ];

  const availablePool = rotatedPool.filter(
    (floor) => !alreadyChosenInBatch.has(normalizeFloorToken(floor))
  );
  if (availablePool.length === 0) {
    return null;
  }

  // Skip floors auto-assigned in the immediately preceding shift unless all other floors are already covered
  const nonPrevShiftPool = availablePool.filter(
    (floor) => !prevShiftAutoFloors.has(normalizeFloorToken(floor))
  );
  const eligiblePool =
    nonPrevShiftPool.length > 0 ? nonPrevShiftPool : availablePool;

  const sortedCandidates = eligiblePool
    .map((floor, roundRobinIdx) => {
      const norm = normalizeFloorToken(floor);
      return {
        floor,
        cycleCount: cycleCountMap.get(norm) || 0,
        globalLastTouchMs: globalLastTouchMap.get(norm) || 0,
        officerLastTouchMs: officerLastTouchMap.get(norm) || 0,
        roundRobinIdx,
      };
    })
    .sort((a, b) => {
      if (a.cycleCount !== b.cycleCount) {
        return a.cycleCount - b.cycleCount;
      }
      if (a.globalLastTouchMs !== b.globalLastTouchMs) {
        return a.globalLastTouchMs - b.globalLastTouchMs;
      }
      if (a.officerLastTouchMs !== b.officerLastTouchMs) {
        return a.officerLastTouchMs - b.officerLastTouchMs;
      }
      return a.roundRobinIdx - b.roundRobinIdx;
    });

  const best = sortedCandidates[0];
  return {
    floor: best.floor,
    lastInspectedAtMs: best.globalLastTouchMs,
  };
}

/**
 * Selects the least-recently-assigned preventive task template for `officer`
 * to maintain fair rotation across the 5 preventive safety tasks.
 */
function pickLeastRecentlyAssignedTemplate(
  officer: UserAccount,
  tasks: HseTask[],
  officerIndex: number
): PreventiveAutoTaskTemplate {
  const lastUsedMs = new Map<string, number>();
  const usageCount = new Map<string, number>();
  for (const tpl of PREVENTIVE_AUTO_TASK_TEMPLATES) {
    lastUsedMs.set(tpl.id, 0);
    usageCount.set(tpl.id, 0);
  }

  for (const tk of tasks) {
    if (!tk.isAutoDistributed) continue;
    if (!isTaskAssignedToUser(tk, officer)) continue;
    const matched = PREVENTIVE_AUTO_TASK_TEMPLATES.find(
      (tpl) => tpl.id === tk.autoTaskTemplateId || tk.title.includes(tpl.titleAr)
    );
    if (!matched) continue;
    const ts = Date.parse(tk.createdAt || tk.dueDate || '') || 0;
    if (ts > (lastUsedMs.get(matched.id) || 0)) {
      lastUsedMs.set(matched.id, ts);
    }
    usageCount.set(matched.id, (usageCount.get(matched.id) || 0) + 1);
  }

  const offset = officerIndex % PREVENTIVE_AUTO_TASK_TEMPLATES.length;
  const rotated = [
    ...PREVENTIVE_AUTO_TASK_TEMPLATES.slice(offset),
    ...PREVENTIVE_AUTO_TASK_TEMPLATES.slice(0, offset),
  ];

  rotated.sort((a, b) => {
    const countDiff = (usageCount.get(a.id) || 0) - (usageCount.get(b.id) || 0);
    if (countDiff !== 0) return countDiff;
    return (lastUsedMs.get(a.id) || 0) - (lastUsedMs.get(b.id) || 0);
  });

  return rotated[0];
}

export interface AutoDistributionAssignment {
  officer: UserAccount;
  floor: string;
  template: PreventiveAutoTaskTemplate;
  date: string;
  shift: ShiftType;
  autoDistributionKey: string;
  monthlyUsedBefore: number;
  monthlyCap: number;
  lastFloorInspectedAtMs: number;
}

export interface SkippedAutoOfficer {
  officer: UserAccount;
  reason: 'already_distributed_shift' | 'monthly_cap_reached';
  monthlyUsed: number;
  monthlyCap: number;
}

export interface ShiftAutoDistributionPreview {
  date: string;
  shift: ShiftType;
  monthKey: string;
  monthlyCap: number;
  presentOfficersCount: number;
  assignments: AutoDistributionAssignment[];
  skipped: SkippedAutoOfficer[];
  hasAttendanceSheet: boolean;
}

/**
 * Computes a complete, deterministic preview of fair attendance-driven task auto-distribution
 * for the given Riyadh date and shift without mutating Firestore.
 */
export function buildShiftAutoDistributionPreview(params: {
  date?: string;
  shift: ShiftType;
  users: UserAccount[];
  shiftAttendances: ShiftAttendanceRecord[];
  tasks: HseTask[];
  reports: HseReport[];
  floors?: string[];
  config?: AutoTaskConfig;
}): ShiftAutoDistributionPreview {
  const date = (params.date || getMakkahTodayDateStr()).trim();
  const monthKey = date.slice(0, 7);
  const config = sanitizeAutoTaskConfig(params.config);
  const floorPool =
    params.floors && params.floors.length > 0 ? params.floors : HOTEL_FLOORS;

  const { officers: presentOfficers, hasAttendanceSheet } =
    getPresentShiftRosterOfficers({
      date,
      shift: params.shift,
      users: params.users,
      shiftAttendances: params.shiftAttendances,
    });

  const assignments: AutoDistributionAssignment[] = [];
  const skipped: SkippedAutoOfficer[] = [];
  // Pre-seed with all floors already assigned in this shift (manual or auto) to avoid duplicates
  const chosenFloorsInBatch = getAlreadyAssignedFloorsInShift(
    params.tasks,
    date,
    params.shift
  );

  const tasksPerOfficerTarget = Math.max(1, config.tasksPerPresentShift || 1);
  const monthlyUsedByOfficer = new Map<string, number>();
  const shiftAutoUsedByOfficer = new Map<string, number>();
  const eligibleOfficers: UserAccount[] = [];

  for (const officer of presentOfficers) {
    const monthlyUsed = countOfficerMonthlyAutoTasks(
      officer,
      params.tasks,
      monthKey
    );
    const shiftAutoUsed = countOfficerAutoTasksForShift(
      officer,
      params.tasks,
      date,
      params.shift
    );
    monthlyUsedByOfficer.set(officer.id, monthlyUsed);
    shiftAutoUsedByOfficer.set(officer.id, shiftAutoUsed);

    if (shiftAutoUsed >= tasksPerOfficerTarget) {
      skipped.push({
        officer,
        reason: 'already_distributed_shift',
        monthlyUsed,
        monthlyCap: config.monthlyAutoTaskCap,
      });
      continue;
    }

    if (monthlyUsed >= config.monthlyAutoTaskCap) {
      skipped.push({
        officer,
        reason: 'monthly_cap_reached',
        monthlyUsed,
        monthlyCap: config.monthlyAutoTaskCap,
      });
      continue;
    }

    eligibleOfficers.push(officer);
  }

  const cyclePool = buildFairFloorRotationCycle(floorPool);
  const precedingShift = getImmediatelyPrecedingShift(date, params.shift);
  const prevShiftAutoFloors = getAutoAssignedFloorsInShift(
    params.tasks,
    precedingShift.date,
    precedingShift.shift
  );
  let runningLastAssignedFloor = resolveLastAutoAssignedFloor({
    tasks: params.tasks,
    reports: params.reports,
    cyclePool,
    config,
  });

  // Distribute remaining unassigned floors evenly across present officers (1 per present officer per round)
  for (let round = 0; round < tasksPerOfficerTarget; round += 1) {
    eligibleOfficers.forEach((officer, idx) => {
      const currentShiftCount = shiftAutoUsedByOfficer.get(officer.id) || 0;
      const currentMonthlyCount = monthlyUsedByOfficer.get(officer.id) || 0;
      if (
        currentShiftCount >= tasksPerOfficerTarget ||
        currentMonthlyCount >= config.monthlyAutoTaskCap
      ) {
        return;
      }

      const pickedFloor = pickLeastRecentlyInspectedFloor({
        officer,
        cyclePool,
        monthKey,
        tasks: params.tasks,
        reports: params.reports,
        alreadyChosenInBatch: chosenFloorsInBatch,
        prevShiftAutoFloors,
        lastAssignedFloor: runningLastAssignedFloor,
      });
      if (!pickedFloor) {
        return;
      }
      chosenFloorsInBatch.add(normalizeFloorToken(pickedFloor.floor));
      runningLastAssignedFloor = pickedFloor.floor;

      const template = pickLeastRecentlyAssignedTemplate(
        officer,
        params.tasks,
        idx + round
      );

      const baseKey = buildAutoDistributionKey(date, params.shift, officer.id);
      const autoDistributionKey =
        currentShiftCount === 0 ? baseKey : `${baseKey}__${currentShiftCount + 1}`;

      assignments.push({
        officer,
        floor: pickedFloor.floor,
        template,
        date,
        shift: params.shift,
        autoDistributionKey,
        monthlyUsedBefore: currentMonthlyCount,
        monthlyCap: config.monthlyAutoTaskCap,
        lastFloorInspectedAtMs: pickedFloor.lastInspectedAtMs,
      });

      shiftAutoUsedByOfficer.set(officer.id, currentShiftCount + 1);
      monthlyUsedByOfficer.set(officer.id, currentMonthlyCount + 1);
    });
  }

  return {
    date,
    shift: params.shift,
    monthKey,
    monthlyCap: config.monthlyAutoTaskCap,
    presentOfficersCount: presentOfficers.length,
    assignments,
    skipped,
    hasAttendanceSheet,
  };
}

// ============================================================================
// SEQUENTIAL 4-FLOOR + INSPECTION ROUNDS AUTO-DISTRIBUTION ENGINE
// ============================================================================

export interface SequentialInspectionPreset {
  id: string;
  labelAr: string;
  detailAr: string;
  areaAr: string;
}

export const SEQUENTIAL_INSPECTION_PRESETS: SequentialInspectionPreset[] = [
  {
    id: 'comprehensive_tour',
    labelAr: 'جولة تفتيش شاملة',
    detailAr:
      'تنفيذ جولة تفتيش شاملة على كامل الطابق والممرات والتأكد من خلوها من المخاطر والالتزام باشتراطات السلامة.',
    areaAr: 'جولة تفتيش شاملة للطابق',
  },
  {
    id: 'emergency_exits',
    labelAr: 'فحص مخارج الطوارئ',
    detailAr:
      'التأكد من خلو مخارج وممرات الطوارئ والسلالم من أي عوائق وسلامة أبواب الطوارئ واللوحات المضيئة.',
    areaAr: 'مخارج وممرات الطوارئ',
  },
  {
    id: 'fire_extinguishers',
    labelAr: 'فحص طفايات الحريق',
    detailAr:
      'فحص ضغط وصلاحية طفايات الحريق وأختام الأمان وصناديق خراطيم الإطفاء وسهولة الوصول إليها.',
    areaAr: 'طفايات الحريق وصناديق الخراطيم',
  },
  {
    id: 'riser_doors',
    labelAr: 'فحص أبواب المناور/الرايزر',
    detailAr:
      'التأكد من إحكام إغلاق أبواب المناور (Riser) وغرف الخدمات والكهرباء وخلوها من أي تخزين مخالف.',
    areaAr: 'أبواب المناور (Riser) والخدمات',
  },
  {
    id: 'observations_followup',
    labelAr: 'متابعة الملاحظات',
    detailAr:
      'متابعة الملاحظات المرصودة سابقاً في الطابق والتحقق من معالجتها وإغلاقها ميدانياً.',
    areaAr: 'متابعة الملاحظات الميدانية',
  },
  {
    id: 'sprinklers_alarm',
    labelAr: 'فحص مرشات وإنذار الحريق',
    detailAr:
      'فحص مرشات الحريق وكواشف الدخان والتأكد من نظافتها وخلوها من أي عوائق أو تغطية.',
    areaAr: 'شبكة مرشات وإنذار الحريق',
  },
];

/**
 * Builds a deterministic, hotel-ordered floor cycle starting with guest floors
 * (`01`, `02`, ..., `33`), followed by Mezzanine (`M1`, `M2`) and Podium (`P11`, `P12`, `P13`),
 * plus any extra custom floors configured in the hotel directory.
 * Guarantees smooth sequential batches like `01..04` -> `05..08` -> ... -> wraps back to `01`.
 */
export function buildSequentialFloorOrder(floors: string[]): string[] {
  const source = (floors.length > 0 ? floors : HOTEL_FLOORS)
    .map((f) => String(f || '').trim())
    .filter(Boolean);
  const unique = Array.from(new Set(source));

  const numericFloors = unique
    .filter((f) => /^\d+$/.test(f))
    .sort((a, b) => Number(a) - Number(b));

  const mezzanineFloors = unique
    .filter((f) => /^M\d+$/i.test(f))
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));

  const podiumFloors = unique
    .filter((f) => /^P\d+$/i.test(f))
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));

  const knownSet = new Set([
    ...numericFloors,
    ...mezzanineFloors,
    ...podiumFloors,
  ]);
  const otherFloors = unique.filter((f) => !knownSet.has(f));

  return [...numericFloors, ...mezzanineFloors, ...podiumFloors, ...otherFloors];
}

export interface SequentialFloorSuggestion {
  suggestedFloors: string[];
  lastFloorUsed: string | null;
  orderedCycle: string[];
  startIndex: number;
  wrappedAround: boolean;
}

/**
 * Computes the next `count` (default 4) consecutive hotel floors starting strictly
 * from the floor immediately following `lastDistributedFloor` (persisted in Firestore),
 * automatically wrapping back to the first floor once the cycle completes.
 */
export function getNextSequentialFloors(params: {
  floors: string[];
  lastDistributedFloor?: string;
  count?: number;
  tasks?: HseTask[];
  date?: string;
  shift?: ShiftType;
}): SequentialFloorSuggestion {
  const orderedCycle = buildSequentialFloorOrder(params.floors);
  const requestedCount = params.count ?? 4;
  const batchSize =
    requestedCount <= 0
      ? 0
      : Math.min(requestedCount, orderedCycle.length || 0);

  if (orderedCycle.length === 0) {
    return {
      suggestedFloors: [],
      lastFloorUsed: null,
      orderedCycle: [],
      startIndex: 0,
      wrappedAround: false,
    };
  }

  let effectiveLastFloor: string | null =
    typeof params.lastDistributedFloor === 'string' &&
    params.lastDistributedFloor.trim()
      ? params.lastDistributedFloor.trim()
      : null;

  // Fallback inference if no Firestore cursor has been saved yet: inspect most recent sequential floor task
  if (!effectiveLastFloor && Array.isArray(params.tasks) && params.tasks.length > 0) {
    const latestSeqTask = [...params.tasks]
      .filter(
        (tk) =>
          tk.status !== 'cancelled' &&
          tk.autoTaskTemplateId === 'sequential_floor_round' &&
          Boolean(tk.floor)
      )
      .sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      )[0];
    if (latestSeqTask?.floor) {
      const candidate = String(latestSeqTask.floor).trim();
      if (orderedCycle.includes(candidate)) {
        effectiveLastFloor = candidate;
      }
    }
  }

  let startIndex = 0;
  if (effectiveLastFloor) {
    const idx = orderedCycle.findIndex(
      (fl) => fl.toUpperCase() === effectiveLastFloor!.toUpperCase()
    );
    if (idx >= 0) {
      effectiveLastFloor = orderedCycle[idx];
      startIndex = (idx + 1) % orderedCycle.length;
    } else {
      effectiveLastFloor = null;
      startIndex = 0;
    }
  }

  // Skip floors already assigned in the same `(date, shift)` to prevent duplicate assignments
  const alreadyAssignedInShift =
    params.date && params.shift && Array.isArray(params.tasks)
      ? getAlreadyAssignedFloorsInShift(params.tasks, params.date, params.shift)
      : new Set<string>();

  const suggestedFloors: string[] = [];
  let wrappedAround = false;
  for (
    let offset = 0;
    offset < orderedCycle.length && suggestedFloors.length < batchSize;
    offset += 1
  ) {
    const pos = (startIndex + offset) % orderedCycle.length;
    const candidate = orderedCycle[pos];
    if (alreadyAssignedInShift.has(normalizeFloorToken(candidate))) {
      continue;
    }
    if (offset > 0 && pos < startIndex) {
      wrappedAround = true;
    }
    suggestedFloors.push(candidate);
  }
  if (effectiveLastFloor && startIndex === 0 && suggestedFloors.length > 0) {
    wrappedAround = true;
  }

  return {
    suggestedFloors,
    lastFloorUsed: effectiveLastFloor,
    orderedCycle,
    startIndex,
    wrappedAround,
  };
}

export interface ActiveShiftOfficersResult {
  officers: UserAccount[];
  source: 'attendance_sheet' | 'assigned_shift_fallback' | 'none';
  hasAttendanceSheet: boolean;
}

/**
 * Resolves field officers currently present on duty for the active shift STRICTLY
 * from the active shift attendance roster (`حاضر` / `حاضر آلي` / `حاضر يدوي` / `بديل` / `متأخر`).
 * Never includes absent, unmarked, off, or unconfirmed scheduled employees.
 */
export function resolveActiveShiftOfficers(params: {
  shift: ShiftType;
  date?: string;
  users: UserAccount[];
  shiftAttendances: ShiftAttendanceRecord[];
}): ActiveShiftOfficersResult {
  const date = params.date || getMakkahTodayDateStr();
  const { officers, hasAttendanceSheet } = getPresentShiftRosterOfficers({
    date,
    shift: params.shift,
    users: params.users,
    shiftAttendances: params.shiftAttendances,
  });

  return {
    officers,
    source: officers.length > 0 ? 'attendance_sheet' : 'none',
    hasAttendanceSheet,
  };
}

export interface SequentialFloorAssignment {
  officer: UserAccount;
  floor: string;
  taskItems: string[];
  title: string;
  area: string;
  instructions: string;
  date: string;
  shift: ShiftType;
  priority: SeverityLevel;
}

export interface SequentialFloorDistributionPreview {
  assignments: SequentialFloorAssignment[];
  lastFloorInBatch: string | null;
  nextOfficerOffset: number;
}

/**
 * Distributes the selected consecutive floors (typically 4) evenly across active-shift
 * officers, attaching the chosen preset and custom inspection tasks/rounds to each assignment.
 */
export function buildSequentialFloorDistributionPreview(params: {
  shift: ShiftType;
  date: string;
  selectedFloors: string[];
  selectedTaskItems: string[];
  officers: UserAccount[];
  tasks: HseTask[];
  officerOffset?: number;
  priority?: SeverityLevel;
}): SequentialFloorDistributionPreview {
  const alreadyAssignedInShift = getAlreadyAssignedFloorsInShift(
    params.tasks,
    params.date,
    params.shift
  );
  const cleanFloors = Array.from(
    new Set(
      params.selectedFloors
        .map((f) => String(f || '').trim())
        .filter((f) => f && !alreadyAssignedInShift.has(normalizeFloorToken(f)))
    )
  );
  const cleanTaskItems = Array.from(
    new Set(
      params.selectedTaskItems
        .map((item) => String(item || '').trim())
        .filter(Boolean)
    )
  );
  const priority: SeverityLevel = params.priority || 'medium';

  if (
    cleanFloors.length === 0 ||
    cleanTaskItems.length === 0 ||
    params.officers.length === 0
  ) {
    return {
      assignments: [],
      lastFloorInBatch: cleanFloors[cleanFloors.length - 1] || null,
      nextOfficerOffset: params.officerOffset ?? 0,
    };
  }

  // Count how many non-cancelled tasks each officer already has in this shift/date for fair load balancing
  const dailyTaskCount = new Map<string, number>();
  const cleanTargetDate = String(params.date || '').trim().slice(0, 10);
  for (const officer of params.officers) {
    const count = (params.tasks || []).filter((tk) => {
      if (tk.status === 'cancelled' || tk.shift !== params.shift) return false;
      if (!isTaskAssignedToUser(tk, officer)) return false;
      const dueKey = String(tk.dueDate || '').trim().slice(0, 10);
      let createdKey = '';
      if (tk.createdAt) {
        const parsed = new Date(tk.createdAt);
        createdKey = !Number.isNaN(parsed.getTime())
          ? getMakkahDateParts(parsed).isoDate
          : String(tk.createdAt).trim().slice(0, 10);
      }
      return dueKey === cleanTargetDate || createdKey === cleanTargetDate;
    }).length;
    dailyTaskCount.set(officer.id, count);
  }

  // Base stable order rotated by lastOfficerOffset, then sorted by fewest tasks today
  const baseSorted = [...params.officers].sort((a, b) =>
    String(a.loginId || a.id).localeCompare(String(b.loginId || b.id), 'en')
  );
  const rot =
    baseSorted.length > 0
      ? ((params.officerOffset ?? 0) % baseSorted.length + baseSorted.length) %
        baseSorted.length
      : 0;
  const rotated = [...baseSorted.slice(rot), ...baseSorted.slice(0, rot)];
  const fairPool = rotated
    .map((officer, rotIdx) => ({
      officer,
      load: dailyTaskCount.get(officer.id) || 0,
      rotIdx,
    }))
    .sort((a, b) => a.load - b.load || a.rotIdx - b.rotIdx)
    .map((x) => x.officer);

  const primaryPreset = SEQUENTIAL_INSPECTION_PRESETS.find((p) =>
    cleanTaskItems.includes(p.labelAr)
  );
  const areaLabel = primaryPreset?.areaAr || 'جولة تفتيش ومهام السلامة بالطابق';

  const shiftLabelAr =
    params.shift === 'morning'
      ? 'الوردية الصباحية'
      : params.shift === 'evening'
      ? 'الوردية المسائية'
      : 'الوردية الليلية';

  const assignments: SequentialFloorAssignment[] = cleanFloors.map(
    (floor, idx) => {
      const officer = fairPool[idx % fairPool.length];
      const primaryTask = cleanTaskItems[0];
      const extraCount = cleanTaskItems.length - 1;
      const rawTitle =
        extraCount > 0
          ? `جولة ومهام الطابق ${floor}: ${primaryTask} (+${extraCount})`
          : `جولة ومهام الطابق ${floor}: ${primaryTask}`;
      const title = rawTitle.slice(0, 260);

      const formattedChecklist = cleanTaskItems
        .map((label, itemIdx) => {
          const preset = SEQUENTIAL_INSPECTION_PRESETS.find(
            (p) => p.labelAr === label
          );
          return preset
            ? `${itemIdx + 1}. ${preset.labelAr}: ${preset.detailAr}`
            : `${itemIdx + 1}. ${label}`;
        })
        .join('\n');

      const instructions = [
        `الدور المسند: الطابق ${floor} — ${shiftLabelAr} (${params.date})`,
        'المهام وجولات التفتيش المطلوبة:',
        formattedChecklist,
        'يرجى تنفيذ جميع البنود أعلاه في الطابق المحدد وتوثيق الإنجاز لرفعها للمشرف للاعتماد.',
      ].join('\n');

      return {
        officer,
        floor,
        taskItems: cleanTaskItems,
        title,
        area: areaLabel,
        instructions,
        date: params.date,
        shift: params.shift,
        priority,
      };
    }
  );

  const nextOfficerOffset =
    baseSorted.length > 0 ? (rot + cleanFloors.length) % baseSorted.length : 0;

  return {
    assignments,
    lastFloorInBatch: cleanFloors[cleanFloors.length - 1] || null,
    nextOfficerOffset,
  };
}
