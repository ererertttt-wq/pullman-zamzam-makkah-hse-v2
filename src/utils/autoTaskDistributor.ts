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
  isAttendanceExcludedEntry,
  matchesAttendanceEntryUser,
} from './attendanceHelpers';
import {
  getEmployeeAssignedShift,
  getMakkahTodayDateStr,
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
 * Checks if `officer` has already received an auto-distributed task for `(date, shift)`.
 */
export function hasAutoTaskForShift(
  officer: UserAccount,
  tasks: HseTask[],
  date: string,
  shift: ShiftType
): boolean {
  const expectedKey = buildAutoDistributionKey(date, shift, officer.id);
  return tasks.some((tk) => {
    if (tk.autoDistributionKey === expectedKey) return true;
    if (!tk.isAutoDistributed) return false;
    const tkDate = (tk.dueDate || tk.createdAt || '').trim().slice(0, 10);
    if (tkDate !== date || tk.shift !== shift) return false;
    return isTaskAssignedToUser(tk, officer);
  });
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

/**
 * Selects the least-recently-inspected floor from the hotel floor pool
 * (`P11`–`P13`, `M1`–`M2`, `01`–`33`) for a given officer, avoiding duplicates
 * already chosen in the same shift distribution batch when possible.
 */
function pickLeastRecentlyInspectedFloor(params: {
  officer: UserAccount;
  floorPool: string[];
  tasks: HseTask[];
  reports: HseReport[];
  alreadyChosenInBatch: Set<string>;
  officerIndex: number;
}): { floor: string; lastInspectedAtMs: number } {
  const {
    officer,
    floorPool,
    tasks,
    reports,
    alreadyChosenInBatch,
    officerIndex,
  } = params;

  const normalizedPool = floorPool.length > 0 ? floorPool : HOTEL_FLOORS;
  const lastSeenMap = new Map<string, number>();
  for (const f of normalizedPool) {
    lastSeenMap.set(f, 0);
  }

  // Record last inspection timestamp from officer's past floor inspection reports
  for (const rep of reports) {
    if (rep.category !== 'inspection') continue;
    if (!matchesEmployeeIdentifier([rep.createdById], officer)) continue;
    const f = String(rep.floor || '').trim();
    if (!lastSeenMap.has(f)) continue;
    const ts = Date.parse(rep.createdAt || '') || 0;
    if (ts > (lastSeenMap.get(f) || 0)) {
      lastSeenMap.set(f, ts);
    }
  }

  // Record last assigned task timestamp from officer's past tasks
  for (const tk of tasks) {
    if (!isTaskAssignedToUser(tk, officer)) continue;
    const ts = Date.parse(tk.createdAt || tk.dueDate || '') || 0;
    for (const f of extractTaskFloorsList(tk)) {
      if (!lastSeenMap.has(f)) continue;
      if (ts > (lastSeenMap.get(f) || 0)) {
        lastSeenMap.set(f, ts);
      }
    }
  }

  // Rotate starting offset by officerIndex so uninspected floors spread cleanly across the hotel
  const offset = officerIndex % normalizedPool.length;
  const rotatedPool = [
    ...normalizedPool.slice(offset),
    ...normalizedPool.slice(0, offset),
  ];

  const sortedCandidates = rotatedPool
    .map((floor, orderIdx) => ({
      floor,
      lastInspectedAtMs: lastSeenMap.get(floor) || 0,
      usedInBatch: alreadyChosenInBatch.has(floor) ? 1 : 0,
      orderIdx,
    }))
    .sort((a, b) => {
      if (a.usedInBatch !== b.usedInBatch) return a.usedInBatch - b.usedInBatch;
      if (a.lastInspectedAtMs !== b.lastInspectedAtMs) {
        return a.lastInspectedAtMs - b.lastInspectedAtMs;
      }
      return a.orderIdx - b.orderIdx;
    });

  const best = sortedCandidates[0];
  return {
    floor: best.floor,
    lastInspectedAtMs: best.lastInspectedAtMs,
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

  const matchingSheets = (params.shiftAttendances || [])
    .filter(
      (rec) =>
        String(rec.date || '').trim().slice(0, 10) === date &&
        rec.shift === params.shift
    )
    .sort((a, b) =>
      String(b.updatedAt || b.submittedAt || '').localeCompare(
        String(a.updatedAt || a.submittedAt || '')
      )
    );
  const latestSheet = matchingSheets[0] || null;
  const hasAttendanceSheet = Boolean(latestSheet);

  // Gather confirmed on-duty (`حاضر` / `بديل`) entries strictly from the single latest sheet for this date & shift
  const onDutyEntries: ShiftAttendanceEntry[] = [];
  if (latestSheet) {
    for (const entry of latestSheet.entries || []) {
      if (!entry || isAttendanceExcludedEntry(entry)) continue;
      if (!isConfirmedOnDutyEntry(entry)) continue;
      onDutyEntries.push(entry);
    }
  }

  // Match to operational Safety Officers ONLY (strictly excluding 0000, 9999, 3569, managers, supervisors)
  const seenOfficerIds = new Set<string>();
  const presentOfficers: UserAccount[] = [];
  for (const u of params.users) {
    if (!isAutoDistributableOfficer(u)) continue;
    if (seenOfficerIds.has(u.id)) continue;
    const isOnDuty = onDutyEntries.some((entry) =>
      matchesAttendanceEntryUser(entry, u)
    );
    if (isOnDuty) {
      seenOfficerIds.add(u.id);
      presentOfficers.push(u);
    }
  }

  // Deterministic ordering by loginId so floor/template spread is fair and stable
  presentOfficers.sort((a, b) =>
    String(a.loginId || a.id).localeCompare(String(b.loginId || b.id), 'en')
  );

  const assignments: AutoDistributionAssignment[] = [];
  const skipped: SkippedAutoOfficer[] = [];
  const chosenFloorsInBatch = new Set<string>();

  presentOfficers.forEach((officer, idx) => {
    const monthlyUsed = countOfficerMonthlyAutoTasks(
      officer,
      params.tasks,
      monthKey
    );

    if (hasAutoTaskForShift(officer, params.tasks, date, params.shift)) {
      skipped.push({
        officer,
        reason: 'already_distributed_shift',
        monthlyUsed,
        monthlyCap: config.monthlyAutoTaskCap,
      });
      return;
    }

    if (monthlyUsed >= config.monthlyAutoTaskCap) {
      skipped.push({
        officer,
        reason: 'monthly_cap_reached',
        monthlyUsed,
        monthlyCap: config.monthlyAutoTaskCap,
      });
      return;
    }

    const pickedFloor = pickLeastRecentlyInspectedFloor({
      officer,
      floorPool,
      tasks: params.tasks,
      reports: params.reports,
      alreadyChosenInBatch: chosenFloorsInBatch,
      officerIndex: idx,
    });
    chosenFloorsInBatch.add(pickedFloor.floor);

    const template = pickLeastRecentlyAssignedTemplate(
      officer,
      params.tasks,
      idx
    );

    assignments.push({
      officer,
      floor: pickedFloor.floor,
      template,
      date,
      shift: params.shift,
      autoDistributionKey: buildAutoDistributionKey(
        date,
        params.shift,
        officer.id
      ),
      monthlyUsedBefore: monthlyUsed,
      monthlyCap: config.monthlyAutoTaskCap,
      lastFloorInspectedAtMs: pickedFloor.lastInspectedAtMs,
    });
  });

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
}): SequentialFloorSuggestion {
  const orderedCycle = buildSequentialFloorOrder(params.floors);
  const batchSize = Math.max(
    1,
    Math.min(params.count ?? 4, orderedCycle.length || 1)
  );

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

  const suggestedFloors: string[] = [];
  let wrappedAround = false;
  for (let i = 0; i < batchSize; i += 1) {
    const pos = (startIndex + i) % orderedCycle.length;
    if (i > 0 && pos < startIndex) {
      wrappedAround = true;
    }
    suggestedFloors.push(orderedCycle[pos]);
  }
  if (effectiveLastFloor && startIndex === 0) {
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
 * Resolves field officers currently on duty for the active/receiving shift.
 * 1. Prefers confirmed on-duty officers (`حاضر`, `بديل`, `متأخر`) from today's Shift Attendance sheet.
 * 2. Falls back cleanly to active field officers assigned to that shift (excluding anyone marked absent/off/leave today)
 *    when the shift attendance sheet has not yet been submitted.
 */
export function resolveActiveShiftOfficers(params: {
  shift: ShiftType;
  date?: string;
  users: UserAccount[];
  shiftAttendances: ShiftAttendanceRecord[];
}): ActiveShiftOfficersResult {
  const date = params.date || getMakkahTodayDateStr();
  const fieldOfficers = params.users.filter(isAutoDistributableOfficer);

  const matchingSheets = (params.shiftAttendances || [])
    .filter((rec) => rec.date === date && rec.shift === params.shift)
    .sort((a, b) =>
      String(b.updatedAt || b.submittedAt || '').localeCompare(
        String(a.updatedAt || a.submittedAt || '')
      )
    );

  const hasAttendanceSheet = matchingSheets.length > 0;
  const latestSheet = matchingSheets[0] || null;

  if (latestSheet && Array.isArray(latestSheet.entries)) {
    const onDuty = fieldOfficers.filter((officer) => {
      const entry = latestSheet.entries.find((e) =>
        matchesAttendanceEntryUser(e, officer)
      );
      return isConfirmedOnDutyEntry(entry);
    });

    if (onDuty.length > 0) {
      onDuty.sort((a, b) =>
        String(a.loginId || a.id).localeCompare(String(b.loginId || b.id), 'en')
      );
      return {
        officers: onDuty,
        source: 'attendance_sheet',
        hasAttendanceSheet: true,
      };
    }
  }

  // Fallback: scheduled field officers on this shift who are NOT marked absent/leave/day_off today
  const sameDaySheets = (params.shiftAttendances || []).filter(
    (rec) => rec.date === date
  );
  const scheduled = fieldOfficers.filter((officer) => {
    if (getEmployeeAssignedShift(officer) !== params.shift) return false;
    const excludedToday = sameDaySheets.some((sheet) =>
      (sheet.entries || []).some(
        (entry) =>
          matchesAttendanceEntryUser(entry, officer) &&
          isAttendanceExcludedEntry(entry)
      )
    );
    return !excludedToday;
  });

  scheduled.sort((a, b) =>
    String(a.loginId || a.id).localeCompare(String(b.loginId || b.id), 'en')
  );

  return {
    officers: scheduled,
    source: scheduled.length > 0 ? 'assigned_shift_fallback' : 'none',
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
  const cleanFloors = Array.from(
    new Set(
      params.selectedFloors
        .map((f) => String(f || '').trim())
        .filter(Boolean)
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

  // Count how many tasks each officer already has in this shift/date for fair load balancing
  const dailyTaskCount = new Map<string, number>();
  for (const officer of params.officers) {
    const count = (params.tasks || []).filter(
      (tk) =>
        (tk.dueDate === params.date ||
          String(tk.createdAt || '').slice(0, 10) === params.date) &&
        tk.shift === params.shift &&
        isTaskAssignedToUser(tk, officer)
    ).length;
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
