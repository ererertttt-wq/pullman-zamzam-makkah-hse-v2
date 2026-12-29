import {
  DEFAULT_DAILY_INSPECTION_AXES,
  getCoreSeedUsers,
  HOTEL_AREAS,
  HOTEL_FLOORS,
  SESSION_USER_KEY,
  STORAGE_KEY,
  WIN_BACKUP_PREFIX,
} from './constants';
import { normalizeWeeklyRestDays } from './utils/makkahTime';
import type {
  AdminMinuteApprovalStage,
  AdminViolationMinute,
  AdminViolationType,
  DailyAxisIconKey,
  DailyInspectionAxis,
  DailyShiftContribution,
  HotelAreaOption,
  HseNotification,
  HseReport,
  HseState,
  HseTask,
  MedicalActionType,
  MedicalCase,
  SafetyCallCenterStatus,
  MedicalCaseTypeKey,
  MedicalHealthStatusKey,
  MedicalHospitalKey,
  MedicalPatientType,
  MedicalReportingDepartmentKey,
  MedicalReportingSourceKey,
  OfficialApprovalStamp,
  PerformanceAlert,
  PerformanceAlertCategory,
  PerformanceAlertSeverity,
  PerformanceAlertSource,
  ReportCategory,
  ReportUpdateLogEntry,
  SeverityLevel,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
  ShiftType,
  SupervisorDailyReport,
  SupervisorSectionItem,
  UserAccount,
  UserRole,
  WorkflowStatus,
} from './types';
import {
  hashCredential,
  isHashedCredential,
  sanitizeImageDataUrl,
} from './utils/security';
import { computeAttendanceSummary } from './utils/attendanceHelpers';
import { normalizeSupportDisplayName } from './utils/permissions';
import {
  matchesTaskAssignee,
  sanitizeAssigneeConfirmations,
} from './utils/taskConfirmations';

export function normalizeInput(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[٠١٢٣٤٥٦٧٨٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)))
    .replace(/[۰۱۲۳۴۵۶۷۸۹]/g, (ch) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)))
    .trim();
}

/**
 * Normalizes Employee ID / Username / PIN inputs from mobile keyboards:
 * converts Arabic-Indic (٠-٩) & Persian (۰-۹) digits to English 0-9, strips
 * invisible bidi characters, trims edges, and collapses internal spaces on numeric IDs/PINs.
 */
export function normalizeCredentialInput(value: unknown): string {
  const cleaned = normalizeInput(value);
  if (!cleaned) return '';
  if (/^[\d\s]+$/.test(cleaned)) {
    return cleaned.replace(/\s+/g, '');
  }
  return cleaned;
}

const CACHED_USERS_STORAGE_KEY = 'pullman_hse_cached_users_v1';
const SESSION_USER_PROFILE_KEY = 'pullman_hse_session_user_profile_v1';

export function loadCachedUsers(): UserAccount[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(CACHED_USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (u): u is UserAccount =>
        Boolean(u && typeof u === 'object' && typeof u.id === 'string' && u.id.trim())
    );
  } catch {
    return [];
  }
}

export function saveCachedUsers(users: UserAccount[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!Array.isArray(users) || users.length === 0) return;
    const dedup = new Map<string, UserAccount>();
    for (const u of users) {
      if (u && typeof u.id === 'string' && u.id.trim()) {
        dedup.set(u.id, u);
      }
    }
    window.localStorage.setItem(
      CACHED_USERS_STORAGE_KEY,
      JSON.stringify(Array.from(dedup.values()))
    );
  } catch {
    // Ignore localStorage quota or private-mode restrictions
  }
}

export function loadActiveSessionUserProfile(): UserAccount | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(SESSION_USER_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      user?: UserAccount;
      expiresAt?: number;
    };
    const expiresAt = typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0;
    if (expiresAt > 0 && Date.now() > expiresAt) {
      window.localStorage.removeItem(SESSION_USER_PROFILE_KEY);
      return null;
    }
    if (
      parsed.user &&
      typeof parsed.user === 'object' &&
      typeof parsed.user.id === 'string' &&
      parsed.user.id.trim()
    ) {
      return parsed.user;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveActiveSessionUserProfile(user: UserAccount | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (user && user.id && user.id.trim()) {
      window.localStorage.setItem(
        SESSION_USER_PROFILE_KEY,
        JSON.stringify({
          user,
          expiresAt: Date.now() + SESSION_VALIDITY_MS,
        })
      );
    } else {
      window.localStorage.removeItem(SESSION_USER_PROFILE_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Operational data is no longer stored in localStorage — Cloud Firestore is the single source of truth.
 */
export function hasLocalPersistedData(): boolean {
  return false;
}

export function buildInitialState(): HseState {
  const deletedUserIds = loadLocalDeletedBadges();
  const cachedUsers = loadCachedUsers();
  const sessionProfile = loadActiveSessionUserProfile();
  const combinedUsersMap = new Map<string, UserAccount>();
  for (const u of getCoreSeedUsers()) {
    combinedUsersMap.set(u.id, u);
  }
  for (const u of cachedUsers) {
    combinedUsersMap.set(u.id, u);
  }
  if (sessionProfile) {
    combinedUsersMap.set(sessionProfile.id, sessionProfile);
  }
  return {
    lang: loadPreferredLanguage(),
    users: Array.from(combinedUsersMap.values()),
    deletedUserIds,
    floors: [...HOTEL_FLOORS],
    hotelAreas: [...HOTEL_AREAS],
    dailyInspectionAxes: DEFAULT_DAILY_INSPECTION_AXES.map((a) => ({ ...a })),
    reports: [],
    tasks: [],
    notifications: [],
    shiftAttendances: [],
    shiftHandovers: [],
    supervisorDailyReports: [],
    medicalCases: [],
    performanceAlerts: [],
    adminMinutes: [],
  };
}

export const PRIMARY_CORE_MANAGER_ID = 'core-mgr-3569';
export const PRIMARY_CORE_MANAGER_BADGE = '3569';
export const SUPPORT_CORE_USER_ID = 'core-sup-0000';
export const SUPPORT_CORE_USER_BADGE = '0000';
export const SUPPORT_CORE_USERNAME = 'support';
export const QA_CORE_USER_ID = 'core-qa-9999';
export const QA_CORE_USER_BADGE = '9999';
export const QA_CORE_USERNAME = 'qa.tester';

const ADMIN_CORE_TOKENS = new Set([
  PRIMARY_CORE_MANAGER_ID.toLowerCase(),
  PRIMARY_CORE_MANAGER_BADGE.toLowerCase(),
  SUPPORT_CORE_USER_ID.toLowerCase(),
  SUPPORT_CORE_USER_BADGE.toLowerCase(),
  SUPPORT_CORE_USERNAME.toLowerCase(),
]);

const PROTECTED_CORE_TOKENS = new Set([
  ...ADMIN_CORE_TOKENS,
  QA_CORE_USER_ID.toLowerCase(),
  QA_CORE_USER_BADGE.toLowerCase(),
  QA_CORE_USERNAME.toLowerCase(),
]);

export function isProtectedCoreToken(token: string): boolean {
  const clean = normalizeInput(token).toLowerCase();
  return Boolean(clean && PROTECTED_CORE_TOKENS.has(clean));
}

function isAdminCoreToken(token: string): boolean {
  const clean = normalizeInput(token).toLowerCase();
  return Boolean(clean && ADMIN_CORE_TOKENS.has(clean));
}

/**
 * Returns true ONLY for the two admin core accounts (Safety Manager 3569 & Support 0000).
 * Account 9999 is intentionally excluded so it never inherits manager/support privileges.
 */
export function isProtectedCoreUser(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  if (!user) return false;
  return (
    isAdminCoreToken(user.id) ||
    isAdminCoreToken(user.loginId) ||
    isAdminCoreToken(user.username || '')
  );
}

/**
 * Returns true for any persistent built-in account protected from deletion (3569, 0000, and QA 9999).
 */
export function isProtectedSystemAccount(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  if (!user) return false;
  return (
    isProtectedCoreToken(user.id) ||
    isProtectedCoreToken(user.loginId) ||
    isProtectedCoreToken(user.username || '')
  );
}

export function isPrimaryCoreManager(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  return isProtectedCoreUser(user);
}

export function buildDeletedUserSet(deletedUserIds: string[] = []): Set<string> {
  const out = new Set<string>();
  for (const raw of deletedUserIds) {
    const clean = normalizeInput(raw);
    if (!clean) continue;
    out.add(clean);
    out.add(clean.toLowerCase());
  }
  return out;
}

export function isUserDeleted(
  user: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null | undefined,
  deletedSet: Set<string>
): boolean {
  if (!user || isProtectedSystemAccount(user)) return false;
  const cleanId = normalizeInput(user.id);
  const cleanLogin = normalizeInput(user.loginId);
  if (cleanId && (deletedSet.has(cleanId) || deletedSet.has(cleanId.toLowerCase()))) {
    return true;
  }
  if (
    cleanLogin &&
    (deletedSet.has(cleanLogin) || deletedSet.has(cleanLogin.toLowerCase()))
  ) {
    return true;
  }
  return false;
}

/**
 * Builds canonical assignee identifier tokens (`id`, `loginId`, `username`) for each assigned employee
 * so tasks match reliably across devices, recreated accounts, and existing Firestore records.
 */
export function buildTaskAssigneeTokens(
  assignees: Array<Pick<UserAccount, 'id' | 'loginId' | 'username'>>
): string[] {
  const tokens: string[] = [];
  const seen = new Set<string>();
  for (const u of assignees) {
    // Lead with employeeId (`loginId`) so Firestore queries and cross-device matching work deterministically
    const candidates = [
      normalizeInput(u.loginId),
      normalizeInput(u.id),
      normalizeInput(u.username).toLowerCase(),
    ];
    for (const token of candidates) {
      if (!token) continue;
      const key = token.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        tokens.push(token);
      }
    }
  }
  return tokens;
}

/**
 * Checks whether a task is assigned to a given employee by matching `id`, `loginId`, `username`,
 * `assigneeConfirmations`, or normalized Arabic/English `name`.
 */
export function isTaskAssignedToUser(
  task: Pick<
    HseTask,
    | 'assignedToId'
    | 'assignedToIds'
    | 'assignedToName'
    | 'assignedToNames'
    | 'assigneeConfirmations'
  >,
  user?:
    | (Pick<UserAccount, 'id' | 'loginId' | 'username' | 'name'> & {
        nameAr?: string;
        nameEn?: string;
      })
    | null
): boolean {
  return matchesTaskAssignee(task, user);
}

/**
 * Resolves a task's assignee tokens back to deduplicated canonical `UserAccount.id` values.
 */
export function resolveTaskAssigneeUserIds(
  task: Pick<
    HseTask,
    | 'assignedToId'
    | 'assignedToIds'
    | 'assignedToName'
    | 'assignedToNames'
    | 'assigneeConfirmations'
  >,
  users: UserAccount[]
): string[] {
  const matched = users
    .filter((u) => isTaskAssignedToUser(task, u))
    .map((u) => u.id);
  if (matched.length > 0) {
    return Array.from(new Set(matched));
  }
  if (task.assignedToId) return [task.assignedToId];
  if (Array.isArray(task.assignedToIds) && task.assignedToIds.length > 0) {
    return [task.assignedToIds[0]];
  }
  return [];
}

export function guaranteeCoreUsers(
  usersArray: unknown,
  deletedUserIds: string[] = []
): UserAccount[] {
  const deletedSet = buildDeletedUserSet(deletedUserIds);
  const rawList = Array.isArray(usersArray) ? usersArray : [];
  const list: Array<UserAccount & { _hasEmailProp?: boolean }> = rawList
    .filter(
      (item): item is UserAccount =>
        Boolean(item) && typeof item === 'object'
    )
    .map((item) => {
      const cleanLoginId = normalizeInput(item.loginId);
      const rawPin = normalizeInput(item.pin);
      const cleanName = normalizeInput(item.name);
      const validRoles: UserRole[] = [
        'manager',
        'deputy_manager',
        'lead_supervisor',
        'supervisor',
        'safety_monitor',
        'officer',
      ];
      const cleanRole: UserRole = validRoles.includes(item.role as UserRole)
        ? (item.role as UserRole)
        : 'officer';

      const cleanRoles: UserRole[] | undefined = Array.isArray(item.roles)
        ? (item.roles.filter((r): r is UserRole => validRoles.includes(r as UserRole)))
        : undefined;

      const securedPin = rawPin
        ? isHashedCredential(rawPin)
          ? rawPin
          : hashCredential(rawPin)
        : '';

      const hasEmailProp = typeof item.email === 'string';
      const resolvedId =
        normalizeInput(item.id) ||
        `emp-${cleanLoginId || Math.random().toString(36).slice(2, 8)}`;

      const resolvedShift =
        sanitizeShift(item.assignedShift) ?? sanitizeShift(item.defaultShift);
      const rawShiftHours =
        item.shiftHours && typeof item.shiftHours === 'object'
          ? (item.shiftHours as { from?: unknown; to?: unknown })
          : undefined;
      const resolvedShiftFrom =
        normalizeInput(item.shiftFrom) ||
        normalizeInput(rawShiftHours?.from) ||
        undefined;
      const resolvedShiftTo =
        normalizeInput(item.shiftTo) ||
        normalizeInput(rawShiftHours?.to) ||
        undefined;
      const resolvedShiftHours =
        resolvedShiftFrom && resolvedShiftTo
          ? { from: resolvedShiftFrom, to: resolvedShiftTo }
          : undefined;
      const resolvedRestDays = Array.isArray(item.weeklyRestDays)
        ? normalizeWeeklyRestDays(item.weeklyRestDays)
        : undefined;

      return {
        ...item,
        id: resolvedId,
        loginId: cleanLoginId,
        username: normalizeInput(item.username || cleanLoginId).toLowerCase(),
        email: normalizeInput(item.email).toLowerCase(),
        pin: securedPin,
        name: cleanName || cleanLoginId,
        nameAr: normalizeInput(item.nameAr) || undefined,
        nameEn: normalizeInput(item.nameEn) || undefined,
        role: cleanRole,
        roles: cleanRoles && cleanRoles.length > 0 ? cleanRoles : [cleanRole],
        department: normalizeInput(item.department),
        assignedShift: resolvedShift,
        defaultShift: resolvedShift,
        shiftFrom: resolvedShiftFrom,
        shiftTo: resolvedShiftTo,
        shiftHours: resolvedShiftHours,
        weeklyRestDays: resolvedRestDays,
        isCore: isProtectedSystemAccount({
          id: resolvedId,
          loginId: cleanLoginId,
          username: normalizeInput(item.username || cleanLoginId).toLowerCase(),
        }),
        _hasEmailProp: hasEmailProp,
      };
    })
    .filter(
      (item) =>
        Boolean(item.loginId) &&
        Boolean(item.pin) &&
        !isUserDeleted(item, deletedSet)
    );

  // Guarantee built-in persistent accounts (Safety Manager 3569, Support 0000, and QA 9999).
  const coreSeeds = getCoreSeedUsers();

  for (let s = coreSeeds.length - 1; s >= 0; s -= 1) {
    const seed = coreSeeds[s];
    const seedLogin = normalizeInput(seed.loginId).toLowerCase();
    const seedUsername = normalizeInput(seed.username).toLowerCase();
    const idx = list.findIndex(
      (item) =>
        item.id === seed.id ||
        normalizeInput(item.loginId).toLowerCase() === seedLogin ||
        (Boolean(seedUsername) &&
          normalizeInput(item.username).toLowerCase() === seedUsername)
    );

    if (idx === -1) {
      list.unshift({
        ...seed,
        pin: hashCredential(seed.pin),
        roles: seed.roles || [seed.role],
        isCore: true,
      });
    } else {
      const existing = list[idx];
      const existingPin = normalizeInput(existing.pin);
      const existingEmail = normalizeInput(existing.email).toLowerCase();
      const resolvedEmail = existingEmail || seed.email || '';

      const isSupportSeed = seedLogin === '0000';
      const isLegacySupportName = (val?: string) => {
        const clean = normalizeInput(val).toLowerCase();
        return (
          clean === 'سبورت | support' ||
          clean === 'سبورت|support' ||
          clean === 'سبورت' ||
          clean === 'support'
        );
      };

      const resolvedName =
        isSupportSeed && (!existing.name || isLegacySupportName(existing.name))
          ? seed.name
          : existing.name || seed.name;
      const resolvedNameAr =
        isSupportSeed && (!existing.nameAr || isLegacySupportName(existing.nameAr))
          ? seed.nameAr
          : existing.nameAr || seed.nameAr;
      const resolvedNameEn =
        isSupportSeed && (!existing.nameEn || isLegacySupportName(existing.nameEn))
          ? seed.nameEn
          : existing.nameEn || seed.nameEn;

      list[idx] = {
        ...existing,
        id: seed.id,
        loginId: normalizeInput(existing.loginId) || seed.loginId,
        username: existing.username || seed.username,
        email: resolvedEmail,
        name: resolvedName,
        nameAr: resolvedNameAr,
        nameEn: resolvedNameEn,
        pin: existingPin
          ? isHashedCredential(existingPin)
            ? existingPin
            : hashCredential(existingPin)
          : hashCredential(seed.pin),
        role: existing.role || seed.role,
        roles:
          existing.roles || seed.roles || [existing.role || seed.role],
        department: existing.department || seed.department,
        isCore: true,
      };
    }
  }

  return list.map(({ _hasEmailProp: _, ...user }) => stripUndefinedDeep(user));
}

const LANG_STORAGE_KEY = 'pzm_zamzam_hse_lang';
const DELETED_BADGES_STORAGE_KEY = 'pzm_zamzam_hse_deleted_badges';
const MAX_NOTIFICATIONS = 200;

export function loadLocalDeletedBadges(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(DELETED_BADGES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .map((item) => normalizeInput(item))
          .filter((token) => Boolean(token) && !isProtectedCoreToken(token))
      )
    );
  } catch {
    return [];
  }
}

export function saveLocalDeletedBadges(tokens: string[]): string[] {
  const cleaned = Array.from(
    new Set(
      tokens
        .map((item) => normalizeInput(item))
        .filter((token) => Boolean(token) && !isProtectedCoreToken(token))
    )
  );
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        DELETED_BADGES_STORAGE_KEY,
        JSON.stringify(cleaned)
      );
    }
  } catch {
    // Ignore storage errors
  }
  return cleaned;
}

export function addLocalDeletedBadges(tokens: string[]): string[] {
  return saveLocalDeletedBadges([...loadLocalDeletedBadges(), ...tokens]);
}

export function removeLocalDeletedBadges(tokens: string[]): string[] {
  const removeSet = new Set(
    tokens.map((t) => normalizeInput(t).toLowerCase()).filter(Boolean)
  );
  if (removeSet.size === 0) return loadLocalDeletedBadges();
  return saveLocalDeletedBadges(
    loadLocalDeletedBadges().filter((entry) => !removeSet.has(entry.toLowerCase()))
  );
}

/**
 * Recursively removes all `undefined` object properties so payloads are 100% safe for Cloud Firestore.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export function loadPreferredLanguage(): 'ar' | 'en' {
  try {
    const saved = window.localStorage?.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'ar') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'ar';
}

export function savePreferredLanguage(lang: 'ar' | 'en'): void {
  try {
    window.localStorage?.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage errors
  }
}

function getTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Combines existing user accounts with incoming accounts (from IndexedDB or Cloud Firestore)
 * while respecting deletedUserIds tombstones and preferring the newer updatedAt record.
 */
export function mergeUsers(
  existingUsers: UserAccount[],
  incomingUsers: UserAccount[],
  deletedUserIds: string[] = []
): UserAccount[] {
  const deletedSet = buildDeletedUserSet(deletedUserIds);
  const userMap = new Map<string, UserAccount>();
  const loginIdMap = new Map<string, string>();

  // Register existing users first
  for (const u of existingUsers) {
    if (!u || !u.id) continue;
    if (isUserDeleted(u, deletedSet)) continue;
    userMap.set(u.id, { ...u, isCore: isProtectedSystemAccount(u) });
    if (u.loginId) {
      loginIdMap.set(normalizeInput(u.loginId).toLowerCase(), u.id);
    }
  }

  // Merge incoming users
  for (const u of incomingUsers) {
    if (!u) continue;
    if (isUserDeleted(u, deletedSet)) continue;

    const cleanLogin = normalizeInput(u.loginId).toLowerCase();
    const existingIdByLogin = cleanLogin ? loginIdMap.get(cleanLogin) : undefined;
    const targetId =
      u.id ||
      existingIdByLogin ||
      `emp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (
      isUserDeleted({ id: targetId, loginId: u.loginId }, deletedSet)
    ) {
      continue;
    }

    const prev =
      userMap.get(targetId) ||
      (existingIdByLogin ? userMap.get(existingIdByLogin) : undefined);

    if (!prev) {
      const mergedUser = {
        ...u,
        id: targetId,
        isCore: targetId === PRIMARY_CORE_MANAGER_ID,
      };
      userMap.set(targetId, mergedUser);
      if (cleanLogin) loginIdMap.set(cleanLogin, targetId);
    } else {
      const prevTime = getTimestampMs(prev.updatedAt || prev.createdAt);
      const nextTime = getTimestampMs(u.updatedAt || u.createdAt);
      const newer = nextTime >= prevTime ? u : prev;
      const older = nextTime >= prevTime ? prev : u;

      const mergedUser: UserAccount = {
        ...older,
        ...newer,
        id: prev.id,
        loginId: newer.loginId || older.loginId,
        username: newer.username || older.username,
        email:
          typeof newer.email === 'string'
            ? newer.email
            : older.email || '',
        pin: newer.pin || older.pin,
        name: newer.name || older.name,
        nameAr: newer.nameAr || older.nameAr,
        nameEn: newer.nameEn || older.nameEn,
        role: newer.role || older.role,
        roles:
          newer.roles && newer.roles.length > 0
            ? newer.roles
            : older.roles && older.roles.length > 0
              ? older.roles
              : [newer.role || older.role],
        department: newer.department || older.department,
        assignedShift:
          sanitizeShift(newer.assignedShift) ??
          sanitizeShift(newer.defaultShift) ??
          sanitizeShift(older.assignedShift) ??
          sanitizeShift(older.defaultShift),
        defaultShift:
          sanitizeShift(newer.assignedShift) ??
          sanitizeShift(newer.defaultShift) ??
          sanitizeShift(older.assignedShift) ??
          sanitizeShift(older.defaultShift),
        shiftFrom:
          (typeof newer.shiftFrom === 'string' && newer.shiftFrom.trim()
            ? newer.shiftFrom.trim()
            : typeof newer.shiftHours?.from === 'string' &&
                newer.shiftHours.from.trim()
              ? newer.shiftHours.from.trim()
              : undefined) ??
          (typeof older.shiftFrom === 'string' && older.shiftFrom.trim()
            ? older.shiftFrom.trim()
            : typeof older.shiftHours?.from === 'string' &&
                older.shiftHours.from.trim()
              ? older.shiftHours.from.trim()
              : undefined),
        shiftTo:
          (typeof newer.shiftTo === 'string' && newer.shiftTo.trim()
            ? newer.shiftTo.trim()
            : typeof newer.shiftHours?.to === 'string' &&
                newer.shiftHours.to.trim()
              ? newer.shiftHours.to.trim()
              : undefined) ??
          (typeof older.shiftTo === 'string' && older.shiftTo.trim()
            ? older.shiftTo.trim()
            : typeof older.shiftHours?.to === 'string' &&
                older.shiftHours.to.trim()
              ? older.shiftHours.to.trim()
              : undefined),
        shiftHours: (() => {
          const from =
            (typeof newer.shiftFrom === 'string' && newer.shiftFrom.trim()) ||
            (typeof newer.shiftHours?.from === 'string' &&
              newer.shiftHours.from.trim()) ||
            (typeof older.shiftFrom === 'string' && older.shiftFrom.trim()) ||
            (typeof older.shiftHours?.from === 'string' &&
              older.shiftHours.from.trim()) ||
            '';
          const to =
            (typeof newer.shiftTo === 'string' && newer.shiftTo.trim()) ||
            (typeof newer.shiftHours?.to === 'string' &&
              newer.shiftHours.to.trim()) ||
            (typeof older.shiftTo === 'string' && older.shiftTo.trim()) ||
            (typeof older.shiftHours?.to === 'string' &&
              older.shiftHours.to.trim()) ||
            '';
          return from && to ? { from, to } : undefined;
        })(),
        weeklyRestDays: Array.isArray(newer.weeklyRestDays)
          ? normalizeWeeklyRestDays(newer.weeklyRestDays)
          : Array.isArray(older.weeklyRestDays)
            ? normalizeWeeklyRestDays(older.weeklyRestDays)
            : undefined,
        isCore: prev.id === PRIMARY_CORE_MANAGER_ID,
        createdAt: prev.createdAt || u.createdAt,
        updatedAt:
          nextTime >= prevTime
            ? u.updatedAt || prev.updatedAt || new Date().toISOString()
            : prev.updatedAt || u.updatedAt || new Date().toISOString(),
      };
      userMap.set(prev.id, mergedUser);
      if (cleanLogin) loginIdMap.set(cleanLogin, prev.id);
    }
  }

  return guaranteeCoreUsers(Array.from(userMap.values()), deletedUserIds);
}

function sanitizeCategory(val: unknown): ReportCategory {
  return val === 'incident' || val === 'inspection' || val === 'report'
    ? val
    : 'report';
}

function sanitizeSeverity(val: unknown): SeverityLevel {
  return val === 'critical' || val === 'high' || val === 'medium' || val === 'low'
    ? val
    : 'medium';
}

function sanitizeStatus(val: unknown): WorkflowStatus {
  return val === 'open' ||
    val === 'completed_by_staff' ||
    val === 'pending_supervisor' ||
    val === 'pending_manager' ||
    val === 'returned' ||
    val === 'approved' ||
    val === 'approved_by_supervisor' ||
    val === 'cancelled'
    ? val
    : 'open';
}

const VALID_DAILY_AXIS_ICONS: DailyAxisIconKey[] = [
  'warehouse',
  'building',
  'file',
  'door',
  'lightbulb',
  'signpost',
  'shield',
  'wrench',
];

export function sanitizeDailyInspectionAxes(
  rawAxes: unknown,
  fallback: DailyInspectionAxis[] = DEFAULT_DAILY_INSPECTION_AXES
): DailyInspectionAxis[] {
  if (!Array.isArray(rawAxes) || rawAxes.length === 0) {
    return fallback.map((a, idx) => ({ ...a, order: idx }));
  }
  const seen = new Set<string>();
  const cleaned: DailyInspectionAxis[] = [];
  rawAxes.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Partial<DailyInspectionAxis>;
    const titleAr = normalizeInput(rec.titleAr);
    const titleEn = normalizeInput(rec.titleEn) || titleAr;
    if (!titleAr && !titleEn) return;
    const rawKey = normalizeInput(rec.key) || `axis_${idx + 1}`;
    const safeKey = rawKey.replace(/[^a-zA-Z0-9_-]/g, '_') || `axis_${idx + 1}`;
    if (seen.has(safeKey)) return;
    seen.add(safeKey);
    const iconKey = VALID_DAILY_AXIS_ICONS.includes(rec.iconKey as DailyAxisIconKey)
      ? (rec.iconKey as DailyAxisIconKey)
      : 'shield';
    cleaned.push({
      key: safeKey,
      titleAr: titleAr || titleEn,
      titleEn: titleEn || titleAr,
      descAr: String(rec.descAr ?? '').trim(),
      descEn: String(rec.descEn ?? '').trim(),
      iconKey,
      order: typeof rec.order === 'number' && Number.isFinite(rec.order) ? rec.order : idx,
    });
  });
  if (cleaned.length === 0) {
    return fallback.map((a, idx) => ({ ...a, order: idx }));
  }
  return cleaned
    .sort((a, b) => a.order - b.order)
    .map((a, idx) => ({ ...a, order: idx }));
}

export function sanitizeHotelAreas(
  rawAreas: unknown,
  fallback: HotelAreaOption[] = HOTEL_AREAS
): HotelAreaOption[] {
  if (!Array.isArray(rawAreas) || rawAreas.length === 0) {
    return fallback.map((item) => ({ ...item }));
  }
  const seen = new Set<string>();
  const cleaned: HotelAreaOption[] = [];
  for (const item of rawAreas) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<HotelAreaOption>;
    const ar = normalizeInput(rec.ar);
    const en = normalizeInput(rec.en) || ar;
    const value =
      normalizeInput(rec.value) || (en && en !== ar ? `${ar} | ${en}` : ar);
    if (!ar && !value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push({ value, ar: ar || value, en: en || ar || value });
  }
  return cleaned.length > 0 ? cleaned : fallback.map((item) => ({ ...item }));
}

function sanitizeShift(val: unknown): ShiftType | undefined {
  return val === 'morning' || val === 'evening' || val === 'night'
    ? val
    : undefined;
}

function sanitizePhotosArray(photos: unknown): string[] {
  if (!Array.isArray(photos)) return [];
  return photos
    .map((src) => sanitizeImageDataUrl(src))
    .filter((src): src is string => Boolean(src));
}

function sanitizeUpdateHistory(
  raw: unknown
): ReportUpdateLogEntry[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const cleaned = raw
    .filter(
      (item): item is Partial<ReportUpdateLogEntry> =>
        Boolean(item) && typeof item === 'object'
    )
    .map((item, idx) =>
      stripUndefinedDeep({
        id: normalizeInput(item.id) || `LOG-${idx}-${Date.now()}`,
        action: String(item.action ?? '').trim() || 'تحديث السجل',
        actorId: normalizeInput(item.actorId),
        actorName: normalizeSupportDisplayName(normalizeInput(item.actorName)) || '—',
        actorRoleAr: String(item.actorRoleAr ?? '').trim() || 'فريق السلامة',
        timestamp: normalizeInput(item.timestamp) || new Date().toISOString(),
        riyadhTimestamp:
          normalizeInput(item.riyadhTimestamp) ||
          normalizeInput(item.timestamp).slice(0, 16).replace('T', ' ') ||
          '—',
        note: item.note ? String(item.note).trim() : undefined,
        batchCount:
          typeof item.batchCount === 'number' && Number.isFinite(item.batchCount)
            ? item.batchCount
            : undefined,
      })
    );
  return cleaned.length > 0 ? cleaned : undefined;
}

export function sanitizeReports(rawReports: unknown, fallback: HseReport[] = []): HseReport[] {
  if (!Array.isArray(rawReports)) return fallback;
  return rawReports
    .filter((r): r is HseReport => Boolean(r) && typeof r === 'object')
    .map((r) => {
      const createdAt = normalizeInput(r.createdAt) || new Date().toISOString();
      const reviewedAt = normalizeInput(r.reviewedAt);
      const managerApprovedAt = r.managerApprovedAt
        ? normalizeInput(r.managerApprovedAt)
        : undefined;
      const supervisorApprovedAt = r.supervisorApprovedAt
        ? normalizeInput(r.supervisorApprovedAt)
        : undefined;
      const approvedAt = r.approvedAt
        ? normalizeInput(r.approvedAt)
        : managerApprovedAt ||
          supervisorApprovedAt ||
          (r.status === 'approved' && reviewedAt ? reviewedAt : undefined);
      const updatedAt =
        normalizeInput(r.updatedAt) ||
        approvedAt ||
        supervisorApprovedAt ||
        managerApprovedAt ||
        reviewedAt ||
        createdAt;
      const effectiveSeverity: SeverityLevel =
        r.riskLevel === 'critical' || r.severity === 'critical'
          ? 'critical'
          : sanitizeSeverity(r.riskLevel || r.severity);

      return stripUndefinedDeep({
        ...r,
        id: normalizeInput(r.id) || `RPT-${Date.now()}`,
        category: sanitizeCategory(r.category),
        approvalTrack:
          r.approvalTrack === 'routine' ||
          r.approvalTrack === 'emergency_entrapment'
            ? r.approvalTrack
            : undefined,
        inspectionTemplate: r.inspectionTemplate
          ? normalizeInput(r.inspectionTemplate)
          : undefined,
        title: normalizeInput(r.title) || 'Untitled Report',
        floor: normalizeInput(r.floor) || '01',
        locationZone: r.locationZone ? normalizeInput(r.locationZone) : undefined,
        area: normalizeInput(r.area),
        severity: effectiveSeverity,
        riskLevel:
          r.riskLevel === 'critical' ||
          r.riskLevel === 'high' ||
          r.riskLevel === 'medium' ||
          r.riskLevel === 'low'
            ? r.riskLevel
            : effectiveSeverity === 'critical'
              ? 'critical'
              : undefined,
        status: sanitizeStatus(r.status),
        notes: String(r.notes ?? '').trim(),
        photos: sanitizePhotosArray(r.photos),
        createdById: normalizeInput(r.createdById),
        createdByLoginId: r.createdByLoginId
          ? normalizeInput(r.createdByLoginId)
          : undefined,
        createdByName: normalizeSupportDisplayName(normalizeInput(r.createdByName)),
        createdAt,
        updatedAt,
        supervisorNotes: String(r.supervisorNotes ?? '').trim(),
        supervisorSignature: sanitizeImageDataUrl(r.supervisorSignature) || undefined,
        reviewedById: r.reviewedById ? normalizeInput(r.reviewedById) : undefined,
        reviewedByLoginId: r.reviewedByLoginId
          ? normalizeInput(r.reviewedByLoginId)
          : undefined,
        reviewedByName: normalizeSupportDisplayName(normalizeInput(r.reviewedByName)),
        reviewedAt,
        supervisorApprovedAt,
        approvedAt,
        managerNotified: Boolean(r.managerNotified),
        managerNotifiedAt: normalizeInput(r.managerNotifiedAt),
        managerSignature: sanitizeImageDataUrl(r.managerSignature) || undefined,
        managerNotes: r.managerNotes ? String(r.managerNotes).trim() : undefined,
        managerApprovedBy: r.managerApprovedBy
          ? normalizeSupportDisplayName(normalizeInput(r.managerApprovedBy))
          : undefined,
        managerApprovedAt,
        locked:
          typeof r.locked === 'boolean'
            ? r.locked
            : r.status === 'approved' || Boolean(managerApprovedAt),
        unlockedById: r.unlockedById ? normalizeInput(r.unlockedById) : undefined,
        unlockedByName: r.unlockedByName
          ? normalizeSupportDisplayName(normalizeInput(r.unlockedByName))
          : undefined,
        unlockedAt: r.unlockedAt ? normalizeInput(r.unlockedAt) : undefined,
        cancelledAt: r.cancelledAt ? normalizeInput(r.cancelledAt) : undefined,
        cancelledById: r.cancelledById ? normalizeInput(r.cancelledById) : undefined,
        cancelledByName: r.cancelledByName
          ? normalizeSupportDisplayName(normalizeInput(r.cancelledByName))
          : undefined,
        cancellationReason: r.cancellationReason
          ? String(r.cancellationReason).trim()
          : undefined,
        workflowTrack:
          r.workflowTrack === 'report_issue' ||
          r.workflowTrack === 'fire_maintenance' ||
          r.workflowTrack === 'inspection_status'
            ? r.workflowTrack
            : undefined,
        fireComponent: r.fireComponent || undefined,
        fireComponentOther: r.fireComponentOther
          ? normalizeInput(r.fireComponentOther)
          : undefined,
        reportReceiver: r.reportReceiver || undefined,
        executingParty: r.executingParty || undefined,
        actionStatus:
          r.actionStatus === 'repair' ||
          r.actionStatus === 'follow_up' ||
          r.actionStatus === 'resolved'
            ? r.actionStatus
            : undefined,
        automatedDispatchMessage: r.automatedDispatchMessage
          ? String(r.automatedDispatchMessage).trim()
          : undefined,
        automatedDispatchSentAt: r.automatedDispatchSentAt
          ? normalizeInput(r.automatedDispatchSentAt)
          : undefined,
        preparerStamp: sanitizeOfficialStamp(r.preparerStamp),
        supervisorStamp: sanitizeOfficialStamp(r.supervisorStamp),
        managerStamp: sanitizeOfficialStamp(r.managerStamp),
        updateHistory: sanitizeUpdateHistory(r.updateHistory),
        investigationData: sanitizeInvestigationData(r.investigationData),
      });
    });
}

function sanitizeInvestigationData(
  raw: unknown
): HseReport['investigationData'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  const rawCategory = String(rec.incidentCategory ?? '');
  const incidentCategory =
    rawCategory === 'guest' ||
    rawCategory === 'staff' ||
    rawCategory === 'visitor' ||
    rawCategory === 'property_damage'
      ? rawCategory
      : 'guest';
  const rawPpe = String(rec.ppeWorn ?? '');
  const ppeWorn =
    rawPpe === 'yes' || rawPpe === 'no' || rawPpe === 'not_applicable'
      ? rawPpe
      : undefined;
  const witnesses = Array.isArray(rec.witnesses)
    ? rec.witnesses
        .filter((w): w is Record<string, unknown> => Boolean(w) && typeof w === 'object')
        .slice(0, 3)
        .map((w) => ({
          name: String(w.name ?? '').trim(),
          phone: String(w.phone ?? '').trim(),
          role: String(w.role ?? '').trim(),
        }))
        .filter((w) => w.name || w.phone || w.role)
    : [];

  const rawAreaMgrStatus = String(rec.areaManagerStatus ?? '');
  const areaManagerStatus =
    rawAreaMgrStatus === 'present_on_site' ||
    rawAreaMgrStatus === 'contacted_by_phone' ||
    rawAreaMgrStatus === 'not_present'
      ? rawAreaMgrStatus
      : undefined;
  const rawLocationZone = String(rec.locationZone ?? '');
  const locationZone =
    rawLocationZone === 'Zone 1' || rawLocationZone === 'Zone 2'
      ? rawLocationZone
      : undefined;

  return stripUndefinedDeep({
    incidentCategory,
    incidentDate: String(rec.incidentDate ?? '').trim(),
    incidentTime: String(rec.incidentTime ?? '').trim(),
    incidentType: rec.incidentType ? String(rec.incidentType).trim() : undefined,
    linkedMedicalCaseId: rec.linkedMedicalCaseId
      ? String(rec.linkedMedicalCaseId).trim()
      : undefined,
    facilityType: rec.facilityType ? String(rec.facilityType).trim() : undefined,
    locationZone,
    incidentLocation: String(rec.incidentLocation ?? '').trim(),
    responsibleDepartment: String(rec.responsibleDepartment ?? '').trim(),
    injuredFullName: rec.injuredFullName ? String(rec.injuredFullName).trim() : undefined,
    roomNumber: rec.roomNumber ? String(rec.roomNumber).trim() : undefined,
    nationality: rec.nationality ? String(rec.nationality).trim() : undefined,
    contactPhone: rec.contactPhone ? String(rec.contactPhone).trim() : undefined,
    dutyManagerFrontOfficeNotified:
      typeof rec.dutyManagerFrontOfficeNotified === 'boolean'
        ? rec.dutyManagerFrontOfficeNotified
        : undefined,
    employeeId: rec.employeeId ? String(rec.employeeId).trim() : undefined,
    employeeDepartment: rec.employeeDepartment
      ? String(rec.employeeDepartment).trim()
      : undefined,
    ppeWorn,
    hrNotified: typeof rec.hrNotified === 'boolean' ? rec.hrNotified : undefined,
    injuryType: rec.injuryType ? String(rec.injuryType).trim() : undefined,
    firstAidOnSite:
      typeof rec.firstAidOnSite === 'boolean' ? rec.firstAidOnSite : undefined,
    externalAmbulanceCalled:
      typeof rec.externalAmbulanceCalled === 'boolean'
        ? rec.externalAmbulanceCalled
        : undefined,
    transferredToHospital:
      typeof rec.transferredToHospital === 'boolean'
        ? rec.transferredToHospital
        : undefined,
    hospitalName: rec.hospitalName ? String(rec.hospitalName).trim() : undefined,
    propertyDamageSummary: rec.propertyDamageSummary
      ? String(rec.propertyDamageSummary).trim()
      : undefined,
    damagedAssetArea: rec.damagedAssetArea
      ? String(rec.damagedAssetArea).trim()
      : undefined,
    responsibleOrCausingParty: rec.responsibleOrCausingParty
      ? String(rec.responsibleOrCausingParty).trim()
      : undefined,
    witnesses,
    areaManagerStatus,
    areaManagerName: rec.areaManagerName
      ? String(rec.areaManagerName).trim()
      : undefined,
    areaManagerRoleDept: rec.areaManagerRoleDept
      ? String(rec.areaManagerRoleDept).trim()
      : undefined,
    areaManagerStatement: rec.areaManagerStatement
      ? String(rec.areaManagerStatement).trim()
      : undefined,
    detailedDescription: String(rec.detailedDescription ?? '').trim(),
    cctvAvailable: Boolean(rec.cctvAvailable),
    sitePhotosAvailable: Boolean(rec.sitePhotosAvailable),
    sitePhotosCount:
      typeof rec.sitePhotosCount === 'number' && Number.isFinite(rec.sitePhotosCount)
        ? Math.max(0, Math.round(rec.sitePhotosCount))
        : 0,
    otherEvidence: rec.otherEvidence ? String(rec.otherEvidence).trim() : undefined,
    warningSignsPresent: Boolean(rec.warningSignsPresent),
    directCause: String(rec.directCause ?? '').trim(),
    rootCause: String(rec.rootCause ?? '').trim(),
    immediateAction: String(rec.immediateAction ?? '').trim(),
    preventiveAction: String(rec.preventiveAction ?? '').trim(),
    preparerName: String(rec.preparerName ?? '').trim(),
    preparerRoleAr: String(rec.preparerRoleAr ?? '').trim(),
    preparedDateMakkah: String(rec.preparedDateMakkah ?? '').trim(),
    supervisorVerifiedBy: rec.supervisorVerifiedBy
      ? String(rec.supervisorVerifiedBy).trim()
      : undefined,
    supervisorVerifiedAt: rec.supervisorVerifiedAt
      ? String(rec.supervisorVerifiedAt).trim()
      : undefined,
    supervisorSignature: sanitizeImageDataUrl(rec.supervisorSignature) || undefined,
    managerApprovedBy: rec.managerApprovedBy
      ? String(rec.managerApprovedBy).trim()
      : undefined,
    managerApprovedAt: rec.managerApprovedAt
      ? String(rec.managerApprovedAt).trim()
      : undefined,
    managerSignature: sanitizeImageDataUrl(rec.managerSignature) || undefined,
  });
}

export function sanitizeTasks(rawTasks: unknown, fallback: HseTask[] = []): HseTask[] {
  if (!Array.isArray(rawTasks)) return fallback;
  return rawTasks
    .filter((tk): tk is HseTask => Boolean(tk) && typeof tk === 'object')
    .map((tk) => {
      const createdAt = normalizeInput(tk.createdAt) || new Date().toISOString();
      const updatedAt = normalizeInput(tk.updatedAt) || createdAt;

      return stripUndefinedDeep({
        ...tk,
        id: normalizeInput(tk.id) || `TSK-${Date.now()}`,
        title: normalizeInput(tk.title) || 'Untitled Task',
        floor: normalizeInput(tk.floor) || '01',
        floors: Array.isArray(tk.floors)
          ? tk.floors.map((f) => normalizeInput(f)).filter(Boolean)
          : undefined,
        locationZone: tk.locationZone
          ? normalizeInput(tk.locationZone)
          : undefined,
        area: normalizeInput(tk.area),
        priority: sanitizeSeverity(tk.priority),
        shift: sanitizeShift(tk.shift),
        dueDate: normalizeInput(tk.dueDate) || new Date().toISOString().slice(0, 10),
        instructions: String(tk.instructions ?? '').trim(),
        assignedToId: normalizeInput(tk.assignedToId),
        assignedToName: normalizeInput(tk.assignedToName),
        assignedToIds: Array.isArray(tk.assignedToIds)
          ? tk.assignedToIds.map((id) => normalizeInput(id)).filter(Boolean)
          : undefined,
        assignedToNames: Array.isArray(tk.assignedToNames)
          ? tk.assignedToNames.map((n) => normalizeInput(n)).filter(Boolean)
          : undefined,
        assigneeConfirmations: sanitizeAssigneeConfirmations(
          tk.assigneeConfirmations
        ),
        status: sanitizeStatus(tk.status),
        startedAt: tk.startedAt ? normalizeInput(tk.startedAt) : undefined,
        startedByIds: Array.isArray(tk.startedByIds)
          ? tk.startedByIds.map((id) => normalizeInput(id)).filter(Boolean)
          : undefined,
        isAutoDistributed:
          typeof tk.isAutoDistributed === 'boolean'
            ? tk.isAutoDistributed
            : undefined,
        autoDistributionKey: tk.autoDistributionKey
          ? normalizeInput(tk.autoDistributionKey)
          : undefined,
        autoTaskTemplateId: tk.autoTaskTemplateId
          ? normalizeInput(tk.autoTaskTemplateId)
          : undefined,
        completionNotes: String(tk.completionNotes ?? '').trim(),
        photos: sanitizePhotosArray(tk.photos),
        supervisorNotes: String(tk.supervisorNotes ?? '').trim(),
        reviewedById: tk.reviewedById ? normalizeInput(tk.reviewedById) : undefined,
        reviewedByLoginId: tk.reviewedByLoginId
          ? normalizeInput(tk.reviewedByLoginId)
          : undefined,
        reviewedByName: normalizeSupportDisplayName(normalizeInput(tk.reviewedByName)),
        reviewedAt: tk.reviewedAt ? normalizeInput(tk.reviewedAt) : undefined,
        approvedAt:
          sanitizeStatus(tk.status) === 'approved' && tk.approvedAt
            ? normalizeInput(tk.approvedAt)
            : undefined,
        managerNotes:
          sanitizeStatus(tk.status) === 'approved' && tk.managerNotes
            ? String(tk.managerNotes).trim()
            : undefined,
        managerApprovedBy:
          sanitizeStatus(tk.status) === 'approved' && tk.managerApprovedBy
            ? normalizeSupportDisplayName(normalizeInput(tk.managerApprovedBy))
            : undefined,
        managerApprovedAt:
          sanitizeStatus(tk.status) === 'approved' && tk.managerApprovedAt
            ? normalizeInput(tk.managerApprovedAt)
            : undefined,
        locked:
          sanitizeStatus(tk.status) === 'approved'
            ? typeof tk.locked === 'boolean'
              ? tk.locked
              : true
            : false,
        supervisorStamp:
          sanitizeStatus(tk.status) === 'open' ||
          sanitizeStatus(tk.status) === 'returned'
            ? undefined
            : sanitizeOfficialStamp(tk.supervisorStamp),
        managerStamp:
          sanitizeStatus(tk.status) === 'approved'
            ? sanitizeOfficialStamp(tk.managerStamp)
            : undefined,
        createdAt,
        updatedAt,
      });
    });
}

export function sanitizeShiftAttendances(
  rawAttendances: unknown
): ShiftAttendanceRecord[] {
  if (!Array.isArray(rawAttendances)) return [];
  const normalized = rawAttendances
    .filter(
      (s): s is ShiftAttendanceRecord =>
        Boolean(s) && typeof s === 'object' && Boolean(s.id)
    )
    .map((s) => {
      const submittedAt = normalizeInput(s.submittedAt) || new Date().toISOString();
      const updatedAt = normalizeInput(s.updatedAt) || submittedAt;
      const entries = Array.isArray(s.entries)
        ? s.entries
            .filter((e) => {
              if (!e || typeof e !== 'object') return false;
              const uid = normalizeInput(e.userId).toLowerCase();
              const lid = normalizeInput(e.loginId).toLowerCase();
              return !(
                uid === '0000' ||
                uid === 'core-sup-0000' ||
                uid === 'support' ||
                lid === '0000' ||
                uid === '9999' ||
                uid === 'core-qa-9999' ||
                uid === 'qa.tester' ||
                lid === '9999'
              );
            })
            .map((e) =>
              stripUndefinedDeep({
                ...e,
                userId: normalizeInput(e.userId),
                loginId: e.loginId ? normalizeInput(e.loginId) : undefined,
                userName: normalizeSupportDisplayName(normalizeInput(e.userName)),
                checkInAt: e.checkInAt ? normalizeInput(e.checkInAt) : undefined,
                checkInTimeLabel: e.checkInTimeLabel
                  ? normalizeInput(e.checkInTimeLabel)
                  : undefined,
                verificationMethod: (e.verificationMethod === 'auto_login' ||
                String(e.verificationMethod) === 'auto_code'
                  ? 'auto_login'
                  : e.verificationMethod === 'manual'
                    ? 'manual'
                    : e.status === 'auto_present'
                      ? 'auto_login'
                      : e.status === 'manual_present'
                        ? 'manual'
                        : undefined) as 'auto_login' | 'manual' | undefined,
                reason: e.reason ? String(e.reason).trim() : undefined,
                notes: e.notes ? String(e.notes).trim() : undefined,
                markedById: e.markedById ? normalizeInput(e.markedById) : undefined,
                markedByName: e.markedByName
                  ? normalizeSupportDisplayName(normalizeInput(e.markedByName))
                  : undefined,
              })
            )
        : [];
      const computedSummary = computeAttendanceSummary(entries);
      const shiftVal = sanitizeShift(s.shift) || 'morning';
      const dateVal = normalizeInput(s.date) || submittedAt.slice(0, 10);
      return stripUndefinedDeep({
        ...s,
        id: normalizeInput(s.id),
        shift: shiftVal,
        date: dateVal,
        supervisorId: normalizeInput(s.supervisorId),
        supervisorName: normalizeSupportDisplayName(normalizeInput(s.supervisorName)),
        submittedAt,
        updatedAt,
        entries,
        summary: computedSummary,
        notes: s.notes ? String(s.notes).trim() : undefined,
        editedByName: s.editedByName
          ? normalizeSupportDisplayName(normalizeInput(s.editedByName))
          : undefined,
        managerApprovedAt: s.managerApprovedAt
          ? normalizeInput(s.managerApprovedAt)
          : undefined,
        managerApprovedBy: s.managerApprovedBy
          ? normalizeSupportDisplayName(normalizeInput(s.managerApprovedBy))
          : undefined,
        managerApprovedById: s.managerApprovedById
          ? normalizeInput(s.managerApprovedById)
          : undefined,
        locked:
          typeof s.locked === 'boolean'
            ? s.locked
            : Boolean(s.managerApprovedAt),
        unlockedById: s.unlockedById ? normalizeInput(s.unlockedById) : undefined,
        unlockedByName: s.unlockedByName
          ? normalizeSupportDisplayName(normalizeInput(s.unlockedByName))
          : undefined,
        unlockedAt: s.unlockedAt ? normalizeInput(s.unlockedAt) : undefined,
      });
    });

  // Deduplicate by date + shift (keeping newest / canonical ATT-YYYYMMDD-{shift})
  const byDateShift = new Map<string, ShiftAttendanceRecord>();
  for (const rec of normalized) {
    const key = `${rec.date}__${rec.shift}`;
    const existing = byDateShift.get(key);
    if (!existing) {
      byDateShift.set(key, rec);
      continue;
    }
    const recTime = String(rec.updatedAt || rec.submittedAt || '');
    const existingTime = String(existing.updatedAt || existing.submittedAt || '');
    const canonicalId = `ATT-${rec.date.replace(/-/g, '')}-${rec.shift}`;
    if (
      recTime > existingTime ||
      (recTime === existingTime && rec.id === canonicalId)
    ) {
      byDateShift.set(key, rec);
    }
  }

  const SHIFT_RANK: Record<string, number> = {
    night: 3,
    evening: 2,
    morning: 1,
  };

  return Array.from(byDateShift.values()).sort((a, b) => {
    const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateCmp !== 0) return dateCmp;
    return (SHIFT_RANK[b.shift] || 0) - (SHIFT_RANK[a.shift] || 0);
  });
}

const VALID_ALERT_CATEGORIES: PerformanceAlertCategory[] = [
  'task_followup',
  'safety_violation',
  'attendance_punctuality',
  'reporting_handover',
  'custom',
];

const VALID_ALERT_SEVERITIES: PerformanceAlertSeverity[] = [
  'first_notice',
  'formal_warning',
];

const VALID_ALERT_SOURCES: PerformanceAlertSource[] = [
  'manager_manual',
  'system_auto',
];

export function sanitizePerformanceAlerts(
  rawAlerts: unknown
): PerformanceAlert[] {
  if (!Array.isArray(rawAlerts)) return [];
  const validRoles: UserRole[] = [
    'manager',
    'deputy_manager',
    'lead_supervisor',
    'supervisor',
    'safety_monitor',
    'officer',
  ];
  return rawAlerts
    .filter(
      (a): a is PerformanceAlert =>
        Boolean(a) && typeof a === 'object' && Boolean(a.id)
    )
    .map((a) => {
      const issuedAt = normalizeInput(a.issuedAt) || new Date().toISOString();
      const acknowledgedAt = a.acknowledgedAt
        ? normalizeInput(a.acknowledgedAt)
        : undefined;
      const updatedAt =
        normalizeInput(a.updatedAt) || acknowledgedAt || issuedAt;
      const category: PerformanceAlertCategory = VALID_ALERT_CATEGORIES.includes(
        a.category as PerformanceAlertCategory
      )
        ? (a.category as PerformanceAlertCategory)
        : 'custom';
      const severity: PerformanceAlertSeverity = VALID_ALERT_SEVERITIES.includes(
        a.severity as PerformanceAlertSeverity
      )
        ? (a.severity as PerformanceAlertSeverity)
        : 'first_notice';
      const source: PerformanceAlertSource = VALID_ALERT_SOURCES.includes(
        a.source as PerformanceAlertSource
      )
        ? (a.source as PerformanceAlertSource)
        : 'manager_manual';
      const targetUserRole: UserRole = validRoles.includes(
        a.targetUserRole as UserRole
      )
        ? (a.targetUserRole as UserRole)
        : 'officer';
      const incidentDate =
        normalizeInput(a.incidentDate) || issuedAt.slice(0, 10);

      return stripUndefinedDeep({
        ...a,
        id: normalizeInput(a.id),
        targetUserId: normalizeInput(a.targetUserId),
        targetLoginId: a.targetLoginId
          ? normalizeInput(a.targetLoginId)
          : undefined,
        targetUserName: normalizeSupportDisplayName(
          normalizeInput(a.targetUserName)
        ),
        targetUserRole,
        category,
        customCategoryLabel: a.customCategoryLabel
          ? String(a.customCategoryLabel).trim()
          : undefined,
        severity,
        source,
        incidentDate,
        evaluationMonth:
          normalizeInput(a.evaluationMonth) || incidentDate.slice(0, 7),
        titleAr: String(a.titleAr ?? '').trim() || 'تنبيه أداء ومخالفة امتثال',
        titleEn:
          String(a.titleEn ?? '').trim() || 'Performance & Compliance Notice',
        description: String(a.description ?? '').trim(),
        issuedById: normalizeInput(a.issuedById),
        issuedByName: normalizeSupportDisplayName(
          normalizeInput(a.issuedByName)
        ),
        issuedAt,
        updatedAt,
        acknowledgedAt,
        acknowledgedById: a.acknowledgedById
          ? normalizeInput(a.acknowledgedById)
          : undefined,
        acknowledgedByName: a.acknowledgedByName
          ? normalizeSupportDisplayName(normalizeInput(a.acknowledgedByName))
          : undefined,
        complianceScoreAtIssue:
          typeof a.complianceScoreAtIssue === 'number' &&
          Number.isFinite(a.complianceScoreAtIssue)
            ? Math.max(0, Math.min(100, Math.round(a.complianceScoreAtIssue)))
            : undefined,
        dispatchedVia: (Array.isArray(a.dispatchedVia)
          ? a.dispatchedVia.filter(
              (v): v is 'in_app' | 'whatsapp' | 'email' =>
                v === 'in_app' || v === 'whatsapp' || v === 'email'
            )
          : ['in_app']) as Array<'in_app' | 'whatsapp' | 'email'>,
      });
    })
    .sort((a, b) => getTimestampMs(b.issuedAt) - getTimestampMs(a.issuedAt));
}

export function sanitizeShiftHandovers(
  rawHandovers: unknown
): ShiftHandoverRecord[] {
  if (!Array.isArray(rawHandovers)) return [];
  const validEquip = (val: unknown): 'operational' | 'issue' | 'missing' =>
    val === 'issue' || val === 'missing' ? val : 'operational';

  return rawHandovers
    .filter(
      (h): h is ShiftHandoverRecord =>
        Boolean(h) && typeof h === 'object' && Boolean(h.id)
    )
    .map((h) => {
      const createdAt = normalizeInput(h.createdAt) || new Date().toISOString();
      const senderSignedAt = normalizeInput(h.senderSignedAt) || createdAt;
      const receiverConfirmedAt = h.receiverConfirmedAt
        ? normalizeInput(h.receiverConfirmedAt)
        : undefined;
      const updatedAt =
        normalizeInput(h.updatedAt) || receiverConfirmedAt || createdAt;
      const status: 'pending_receiver' | 'confirmed' =
        h.status === 'confirmed' || Boolean(receiverConfirmedAt)
          ? 'confirmed'
          : 'pending_receiver';

      const sanitizedDate = normalizeInput(h.date) || createdAt.slice(0, 10);
      const sanitizedShift = sanitizeShift(h.shift) || 'morning';
      const sanitizeIdArray = (raw: unknown): string[] | undefined => {
        if (!Array.isArray(raw)) return undefined;
        const cleaned = Array.from(
          new Set(raw.map((v) => normalizeInput(v)).filter(Boolean))
        );
        return cleaned.length > 0 ? cleaned : undefined;
      };

      return stripUndefinedDeep({
        ...h,
        id: normalizeInput(h.id),
        date: sanitizedDate,
        time: normalizeInput(h.time) || createdAt.slice(11, 16),
        shift: sanitizedShift,
        shiftKey: h.shiftKey
          ? normalizeInput(h.shiftKey)
          : `${sanitizedDate}__${sanitizedShift}`,
        shiftRosterIds: sanitizeIdArray(h.shiftRosterIds),
        receivingShift: h.receivingShift
          ? sanitizeShift(h.receivingShift) || undefined
          : undefined,
        receivingShiftDate: h.receivingShiftDate
          ? normalizeInput(h.receivingShiftDate)
          : undefined,
        receivingShiftRosterIds: sanitizeIdArray(h.receivingShiftRosterIds),
        senderId: normalizeInput(h.senderId),
        senderUserId: h.senderUserId ? normalizeInput(h.senderUserId) : undefined,
        senderName: normalizeSupportDisplayName(normalizeInput(h.senderName)),
        receiverId: normalizeInput(h.receiverId),
        receiverUserId: h.receiverUserId
          ? normalizeInput(h.receiverUserId)
          : undefined,
        receiverName: normalizeSupportDisplayName(normalizeInput(h.receiverName)),
        confirmedById: h.confirmedById
          ? normalizeInput(h.confirmedById)
          : undefined,
        confirmedByName: h.confirmedByName
          ? normalizeSupportDisplayName(normalizeInput(h.confirmedByName))
          : undefined,
        departmentMobileStatus: validEquip(h.departmentMobileStatus),
        departmentMobileNote: h.departmentMobileNote
          ? String(h.departmentMobileNote).trim()
          : undefined,
        radioDeviceStatus: validEquip(h.radioDeviceStatus),
        radioDeviceNote: h.radioDeviceNote
          ? String(h.radioDeviceNote).trim()
          : undefined,
        otherEquipmentNotes: h.otherEquipmentNotes
          ? String(h.otherEquipmentNotes).trim()
          : undefined,
        medicalCasesCount: Number.isFinite(Number(h.medicalCasesCount))
          ? Math.max(0, Math.round(Number(h.medicalCasesCount)))
          : 0,
        medicalCasesSummary: String(h.medicalCasesSummary ?? '').trim(),
        handledEvents: String(h.handledEvents ?? '').trim(),
        generalNotes: String(h.generalNotes ?? '').trim(),
        senderSignature: sanitizeImageDataUrl(h.senderSignature) || undefined,
        senderSignedAt,
        receiverSignature: sanitizeImageDataUrl(h.receiverSignature) || undefined,
        receiverConfirmedAt,
        status,
        createdAt,
        updatedAt,
      });
    });
}

function sanitizeOfficialStamp(
  raw: unknown
): OfficialApprovalStamp | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Partial<OfficialApprovalStamp>;
  const name = normalizeSupportDisplayName(normalizeInput(obj.approverName));
  if (!name) return undefined;
  const variant =
    obj.variant === 'executive' ||
    obj.variant === 'supervisor' ||
    obj.variant === 'preparer'
      ? obj.variant
      : 'preparer';
  return stripUndefinedDeep({
    variant,
    approverId: normalizeInput(obj.approverId),
    approverName: name,
    approverTitleAr: normalizeInput(obj.approverTitleAr) || 'موظف سلامة',
    approverTitleEn: normalizeInput(obj.approverTitleEn) || 'Safety Staff',
    statusLabelAr:
      normalizeInput(obj.statusLabelAr) ||
      (variant === 'executive'
        ? 'معتمد نهائياً'
        : variant === 'supervisor'
          ? 'تمت المراجعة والتأكيد'
          : 'أُعدّ ووثّق بواسطة'),
    statusLabelEn:
      normalizeInput(obj.statusLabelEn) ||
      (variant === 'executive'
        ? 'Finally Approved'
        : variant === 'supervisor'
          ? 'Reviewed & Confirmed'
          : 'Prepared & Submitted'),
    stampedAt: normalizeInput(obj.stampedAt) || '—',
    isoTimestamp: obj.isoTimestamp ? normalizeInput(obj.isoTimestamp) : undefined,
  });
}

function sanitizeShiftContributions(
  raw: unknown
): Partial<Record<ShiftType, DailyShiftContribution>> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const shifts: ShiftType[] = ['morning', 'evening', 'night'];
  const out: Partial<Record<ShiftType, DailyShiftContribution>> = {};
  for (const sh of shifts) {
    const entry = (raw as Record<string, unknown>)[sh];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Partial<DailyShiftContribution>;
    const rawSections =
      obj.sections && typeof obj.sections === 'object' ? obj.sections : {};
    const cleanSections: Record<string, SupervisorSectionItem> = {};
    for (const [secKey, secVal] of Object.entries(rawSections)) {
      if (!secVal || typeof secVal !== 'object') continue;
      const item = secVal as Partial<SupervisorSectionItem>;
      cleanSections[secKey] = {
        status: item.status === 'non_compliant' ? 'non_compliant' : 'compliant',
        notes: String(item.notes ?? '').trim(),
      };
    }
    out[sh] = stripUndefinedDeep({
      shift: sh,
      submittedById: normalizeInput(obj.submittedById),
      submittedByName: normalizeSupportDisplayName(
        normalizeInput(obj.submittedByName)
      ),
      submittedByRole: obj.submittedByRole,
      submittedAt: normalizeInput(obj.submittedAt) || new Date().toISOString(),
      sections: cleanSections,
      notes: String(obj.notes ?? '').trim(),
      photos: sanitizePhotosArray(obj.photos),
      completed: obj.completed !== false,
      preparerStamp: sanitizeOfficialStamp(obj.preparerStamp),
    });
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function sanitizeSupervisorDailyReports(
  rawReports: unknown
): SupervisorDailyReport[] {
  if (!Array.isArray(rawReports)) return [];
  return rawReports
    .filter(
      (d): d is SupervisorDailyReport =>
        Boolean(d) && typeof d === 'object' && Boolean(d.id)
    )
    .map((d) => {
      const submittedAt = normalizeInput(d.submittedAt) || new Date().toISOString();
      const supervisorReviewedAt = d.supervisorReviewedAt
        ? normalizeInput(d.supervisorReviewedAt)
        : undefined;
      const supervisorTimestamp = d.supervisorTimestamp
        ? normalizeInput(d.supervisorTimestamp)
        : supervisorReviewedAt;
      const supervisorApproved =
        typeof d.supervisorApproved === 'boolean'
          ? d.supervisorApproved
          : Boolean(
              supervisorReviewedAt ||
                supervisorTimestamp ||
                d.supervisorStamp ||
                d.status === 'approved_by_supervisor'
            );
      const returnedAt = d.returnedAt ? normalizeInput(d.returnedAt) : undefined;
      const managerApprovedAt = d.managerApprovedAt
        ? normalizeInput(d.managerApprovedAt)
        : undefined;
      const updatedAt =
        normalizeInput(d.updatedAt) ||
        managerApprovedAt ||
        supervisorReviewedAt ||
        returnedAt ||
        submittedAt;

      const rawSections =
        d.sections && typeof d.sections === 'object' ? d.sections : {};
      const cleanSections: Record<string, SupervisorSectionItem> = {};
      for (const [secKey, secVal] of Object.entries(rawSections)) {
        if (!secVal || typeof secVal !== 'object') continue;
        const item = secVal as Partial<SupervisorSectionItem>;
        cleanSections[secKey] = {
          status: item.status === 'non_compliant' ? 'non_compliant' : 'compliant',
          notes: String(item.notes ?? '').trim(),
        };
      }

      const cleanContributions = sanitizeShiftContributions(
        d.shiftContributions
      );
      const completedShifts = Array.isArray(d.completedShifts)
        ? d.completedShifts.filter(
            (s): s is ShiftType =>
              s === 'morning' || s === 'evening' || s === 'night'
          )
        : cleanContributions
          ? (Object.keys(cleanContributions) as ShiftType[])
          : undefined;

      const rawStatus = sanitizeStatus(d.status);
      // Normalize legacy manager-approved records cleanly while preserving status
      const resolvedStatus: WorkflowStatus =
        managerApprovedAt &&
        (rawStatus === 'approved_by_supervisor' || rawStatus === 'approved')
          ? 'approved'
          : rawStatus;

      return stripUndefinedDeep({
        ...d,
        id: normalizeInput(d.id),
        reportNumber: d.reportNumber ? normalizeInput(d.reportNumber) : undefined,
        date: normalizeInput(d.date) || submittedAt.slice(0, 10),
        shift: sanitizeShift(d.shift) || 'morning',
        isConsolidatedFullDay:
          typeof d.isConsolidatedFullDay === 'boolean'
            ? d.isConsolidatedFullDay
            : Boolean(cleanContributions),
        completedShifts:
          completedShifts && completedShifts.length > 0
            ? completedShifts
            : undefined,
        shiftContributions: cleanContributions,
        autoRoutedAt: d.autoRoutedAt ? normalizeInput(d.autoRoutedAt) : undefined,
        supervisorId: normalizeInput(d.supervisorId),
        supervisorName: normalizeSupportDisplayName(normalizeInput(d.supervisorName)),
        submittedAt,
        updatedAt,
        status: resolvedStatus,
        sections: cleanSections,
        axesSnapshot:
          Array.isArray(d.axesSnapshot) && d.axesSnapshot.length > 0
            ? sanitizeDailyInspectionAxes(d.axesSnapshot)
            : undefined,
        generalNotes: String(d.generalNotes ?? '').trim(),
        photos: sanitizePhotosArray(d.photos),
        signature: d.signature ? String(d.signature).trim() : undefined,
        preparerStamp: sanitizeOfficialStamp(d.preparerStamp),
        supervisorApproved,
        supervisorTimestamp,
        supervisorReviewedById: d.supervisorReviewedById
          ? normalizeInput(d.supervisorReviewedById)
          : undefined,
        supervisorReviewedByName: d.supervisorReviewedByName
          ? normalizeSupportDisplayName(normalizeInput(d.supervisorReviewedByName))
          : undefined,
        supervisorReviewedAt,
        supervisorReviewNotes: d.supervisorReviewNotes
          ? String(d.supervisorReviewNotes).trim()
          : undefined,
        supervisorSignature:
          sanitizeImageDataUrl(d.supervisorSignature) || undefined,
        supervisorStamp: sanitizeOfficialStamp(d.supervisorStamp),
        returnedByName: d.returnedByName
          ? normalizeSupportDisplayName(normalizeInput(d.returnedByName))
          : undefined,
        returnedAt,
        returnNotes: d.returnNotes ? String(d.returnNotes).trim() : undefined,
        managerNotes: d.managerNotes ? String(d.managerNotes).trim() : undefined,
        managerApprovedAt,
        managerApprovedBy: d.managerApprovedBy
          ? normalizeSupportDisplayName(normalizeInput(d.managerApprovedBy))
          : undefined,
        managerApprovedById: d.managerApprovedById
          ? normalizeInput(d.managerApprovedById)
          : undefined,
        managerSignature: sanitizeImageDataUrl(d.managerSignature) || undefined,
        managerStamp: sanitizeOfficialStamp(d.managerStamp),
        locked:
          typeof d.locked === 'boolean'
            ? d.locked
            : Boolean(managerApprovedAt),
        unlockedById: d.unlockedById ? normalizeInput(d.unlockedById) : undefined,
        unlockedByName: d.unlockedByName
          ? normalizeSupportDisplayName(normalizeInput(d.unlockedByName))
          : undefined,
        unlockedAt: d.unlockedAt ? normalizeInput(d.unlockedAt) : undefined,
        cancelledAt: d.cancelledAt ? normalizeInput(d.cancelledAt) : undefined,
        cancelledById: d.cancelledById ? normalizeInput(d.cancelledById) : undefined,
        cancelledByName: d.cancelledByName
          ? normalizeSupportDisplayName(normalizeInput(d.cancelledByName))
          : undefined,
        cancellationReason: d.cancellationReason
          ? String(d.cancellationReason).trim()
          : undefined,
        updateHistory: sanitizeUpdateHistory(d.updateHistory),
      });
    });
}

function sanitizeMedicalPatientType(val: unknown): MedicalPatientType {
  return val === 'guest' || val === 'staff' || val === 'visitor' ? val : 'guest';
}

function sanitizeMedicalActionType(val: unknown): MedicalActionType {
  return val === 'transfer' || val === 'first_aid' || val === 'medical_service'
    ? val
    : 'first_aid';
}

function sanitizeMedicalHospital(val: unknown): MedicalHospitalKey | undefined {
  const valid: MedicalHospitalKey[] = [
    'hospital_ajyad',
    'hospital_jiwar',
    'hospital_king_faisal',
    'hospital_al_noor',
    'hospital_al_bait',
    'hospital_other',
    'none',
  ];
  return valid.includes(val as MedicalHospitalKey)
    ? (val as MedicalHospitalKey)
    : undefined;
}

function sanitizeMedicalCaseType(val: unknown): MedicalCaseTypeKey | undefined {
  const valid: MedicalCaseTypeKey[] = [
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
  return valid.includes(val as MedicalCaseTypeKey)
    ? (val as MedicalCaseTypeKey)
    : undefined;
}

function sanitizeMedicalReportingSource(
  val: unknown
): MedicalReportingSourceKey | undefined {
  const valid: MedicalReportingSourceKey[] = [
    'hotel_call_center',
    'duty_manager',
    'hotel_department',
    'other',
  ];
  return valid.includes(val as MedicalReportingSourceKey)
    ? (val as MedicalReportingSourceKey)
    : undefined;
}

function sanitizeMedicalReportingDepartment(
  val: unknown
): MedicalReportingDepartmentKey | undefined {
  const valid: MedicalReportingDepartmentKey[] = [
    'reception',
    'housekeeping',
    'security',
    'maintenance',
    'restaurants',
    'other',
  ];
  return valid.includes(val as MedicalReportingDepartmentKey)
    ? (val as MedicalReportingDepartmentKey)
    : undefined;
}

function sanitizeMedicalHealthStatus(
  val: unknown
): MedicalHealthStatusKey | undefined {
  const valid: MedicalHealthStatusKey[] = [
    'stable_no_transfer',
    'stable_recommend_hospital',
    'unstable_urgent_transfer',
    'critical',
    'refused_ambulance_personal_responsibility',
  ];
  return valid.includes(val as MedicalHealthStatusKey)
    ? (val as MedicalHealthStatusKey)
    : undefined;
}

export function sanitizeMedicalCases(rawCases: unknown): MedicalCase[] {
  if (!Array.isArray(rawCases)) return [];
  return rawCases
    .filter((mc): mc is MedicalCase => Boolean(mc) && typeof mc === 'object' && Boolean(mc.id))
    .map((mc) => {
      const createdAt = normalizeInput(mc.createdAt) || new Date().toISOString();
      const updatedAt =
        normalizeInput(mc.updatedAt) ||
        normalizeInput(mc.dutyManagerApprovedAt) ||
        createdAt;
      const sanitizedSig = sanitizeImageDataUrl(mc.dutyManagerSignature) || undefined;
      const sanitizedEmpSig = sanitizeImageDataUrl(mc.employeeSignature) || undefined;
      const sanitizedSupSig = sanitizeImageDataUrl(mc.supervisorSignature) || undefined;
      return stripUndefinedDeep({
        ...mc,
        id: normalizeInput(mc.id),
        date: normalizeInput(mc.date) || createdAt.slice(0, 10),
        time: normalizeInput(mc.time) || createdAt.slice(11, 16),
        reportingSource: sanitizeMedicalReportingSource(mc.reportingSource),
        reportingDepartment: sanitizeMedicalReportingDepartment(
          mc.reportingDepartment
        ),
        reportingSourceOther: mc.reportingSourceOther
          ? normalizeInput(mc.reportingSourceOther)
          : undefined,
        patientName: normalizeInput(mc.patientName) || '—',
        patientType: sanitizeMedicalPatientType(mc.patientType),
        patientGender:
          mc.patientGender === 'male' || mc.patientGender === 'female'
            ? mc.patientGender
            : undefined,
        patientAge: mc.patientAge ? normalizeInput(mc.patientAge) : undefined,
        patientNationality: mc.patientNationality
          ? normalizeInput(mc.patientNationality)
          : undefined,
        injuryBodySite: mc.injuryBodySite
          ? normalizeInput(mc.injuryBodySite)
          : undefined,
        medicalCaseCategory: mc.medicalCaseCategory
          ? normalizeInput(mc.medicalCaseCategory)
          : undefined,
        medicalCaseLabel: mc.medicalCaseLabel
          ? normalizeInput(mc.medicalCaseLabel)
          : undefined,
        medicalCaseType: sanitizeMedicalCaseType(mc.medicalCaseType),
        medicalCaseTypeOther: mc.medicalCaseTypeOther
          ? normalizeInput(mc.medicalCaseTypeOther)
          : undefined,
        floor: normalizeInput(mc.floor) || '01',
        roomOrLocation: normalizeInput(mc.roomOrLocation),
        caseClassification: sanitizeSeverity(mc.caseClassification),
        actionTaken: sanitizeMedicalActionType(mc.actionTaken),
        subActions: Array.isArray(mc.subActions)
          ? mc.subActions.map((s) => normalizeInput(s)).filter(Boolean)
          : [],
        otherSubActionNote: mc.otherSubActionNote
          ? String(mc.otherSubActionNote).trim()
          : undefined,
        healthStatusAssessment: sanitizeMedicalHealthStatus(
          mc.healthStatusAssessment
        ),
        transferDestination: sanitizeMedicalHospital(mc.transferDestination),
        otherHospitalName: mc.otherHospitalName
          ? normalizeInput(mc.otherHospitalName)
          : undefined,
        redCrescentNotified: Boolean(mc.redCrescentNotified),
        details: String(mc.details ?? '').trim(),
        photos: sanitizePhotosArray(mc.photos),
        createdById: normalizeInput(mc.createdById),
        createdByLoginId: mc.createdByLoginId
          ? normalizeInput(mc.createdByLoginId)
          : undefined,
        createdByName: normalizeSupportDisplayName(normalizeInput(mc.createdByName)),
        employeeSignature: sanitizedEmpSig,
        employeeSignedByName: mc.employeeSignedByName
          ? normalizeSupportDisplayName(normalizeInput(mc.employeeSignedByName))
          : undefined,
        employeeSignedById: mc.employeeSignedById
          ? normalizeInput(mc.employeeSignedById)
          : undefined,
        employeeSignedAt: mc.employeeSignedAt
          ? normalizeInput(mc.employeeSignedAt)
          : undefined,
        supervisorSignature: sanitizedSupSig,
        supervisorSignedByName: mc.supervisorSignedByName
          ? normalizeSupportDisplayName(normalizeInput(mc.supervisorSignedByName))
          : undefined,
        supervisorSignedById: mc.supervisorSignedById
          ? normalizeInput(mc.supervisorSignedById)
          : undefined,
        supervisorSignedAt: mc.supervisorSignedAt
          ? normalizeInput(mc.supervisorSignedAt)
          : undefined,
        dutyManagerName: normalizeInput(mc.dutyManagerName),
        dutyManagerConfirmed:
          typeof mc.dutyManagerConfirmed === 'boolean'
            ? mc.dutyManagerConfirmed
            : Boolean(sanitizedSig),
        dutyManagerSignature: sanitizedSig,
        dutyManagerApprovedAt: mc.dutyManagerApprovedAt
          ? normalizeInput(mc.dutyManagerApprovedAt)
          : undefined,
        createdAt,
        updatedAt,
      });
    });
}

function sanitizeNotifications(
  rawNotifs: unknown,
  fallback: HseNotification[]
): HseNotification[] {
  const list = Array.isArray(rawNotifs)
    ? rawNotifs
        .filter(
          (n): n is HseNotification =>
            Boolean(n) && typeof n === 'object' && Boolean(n.id)
        )
        .map((n) => stripUndefinedDeep({ ...n }))
    : [...fallback];

  return list
    .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt))
    .slice(0, MAX_NOTIFICATIONS);
}

const VALID_ADMIN_VIOLATION_TYPES: AdminViolationType[] = [
  'call_center_no_response',
  'unexcused_absence',
  'duty_negligence',
  'uniform_ppe',
  'attendance_delay',
  'reporting_violation',
  'safety_procedure',
  'other',
];

const VALID_ADMIN_MINUTE_STAGES: AdminMinuteApprovalStage[] = [
  'pending_employee',
  'pending_supervisor',
  'pending_manager',
  'approved',
  'cancelled',
];

export function sanitizeAdminMinutes(raw: unknown): AdminViolationMinute[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Partial<AdminViolationMinute> =>
        Boolean(item) && typeof item === 'object' && Boolean((item as AdminViolationMinute).id)
    )
    .map((m) => {
      const createdAt = normalizeInput(m.createdAt) || new Date().toISOString();
      const updatedAt =
        normalizeInput(m.updatedAt) ||
        normalizeInput(m.cancelledAt) ||
        normalizeInput(m.managerApprovedAt) ||
        normalizeInput(m.supervisorReviewedAt) ||
        normalizeInput(m.employeeAcknowledgedAt) ||
        createdAt;
      const violationType: AdminViolationType = VALID_ADMIN_VIOLATION_TYPES.includes(
        m.violationType as AdminViolationType
      )
        ? (m.violationType as AdminViolationType)
        : 'other';
      const callCenterStatus: SafetyCallCenterStatus =
        m.callCenterStatus === 'answered' || m.callCenterStatus === 'no_answer'
          ? m.callCenterStatus
          : 'no_answer';
      const status = sanitizeStatus(m.status);
      const approvalStage: AdminMinuteApprovalStage =
        status === 'cancelled'
          ? 'cancelled'
          : VALID_ADMIN_MINUTE_STAGES.includes(m.approvalStage as AdminMinuteApprovalStage)
            ? (m.approvalStage as AdminMinuteApprovalStage)
            : status === 'approved'
              ? 'approved'
              : status === 'pending_manager'
                ? 'pending_manager'
                : status === 'pending_supervisor'
                  ? 'pending_supervisor'
                  : 'pending_employee';
      const rawPoints = Number(m.deductionPoints);
      const deductionPoints = Number.isFinite(rawPoints)
        ? Math.max(0, Math.min(100, Math.round(rawPoints)))
        : 0;
      const violationDate = normalizeInput(m.violationDate) || createdAt.slice(0, 10);

      return stripUndefinedDeep({
        id: normalizeInput(m.id),
        employeeId: normalizeInput(m.employeeId),
        employeeLoginId: normalizeInput(m.employeeLoginId),
        employeeName: normalizeSupportDisplayName(normalizeInput(m.employeeName)) || '—',
        employeeRole: (
          ['officer', 'supervisor', 'manager', 'executive', 'support'] as const
        ).includes(m.employeeRole as 'officer' | 'supervisor' | 'manager' | 'executive' | 'support')
          ? (m.employeeRole as 'officer' | 'supervisor' | 'manager' | 'executive' | 'support')
          : 'officer',
        employeeDepartment:
          normalizeInput(m.employeeDepartment) || 'إدارة السلامة والصحة المهنية',
        employeeShift: sanitizeShift(m.employeeShift),
        violationDate,
        violationTime: m.violationTime
          ? normalizeInput(m.violationTime)
          : createdAt.slice(11, 16),
        shift: sanitizeShift(m.shift) || 'morning',
        violationType,
        violationTypeLabelAr:
          normalizeInput(m.violationTypeLabelAr) || 'محضر مخالفة إدارية',
        safetyCallCenterExt: '13' as const,
        callCenterStatus,
        callAttemptTime: m.callAttemptTime
          ? normalizeInput(m.callAttemptTime)
          : undefined,
        location: normalizeInput(m.location) || 'الموقع الميداني',
        summary: String(m.summary ?? '').trim(),
        deductionPoints,
        status,
        approvalStage,
        employeeAcknowledgedAt: m.employeeAcknowledgedAt
          ? normalizeInput(m.employeeAcknowledgedAt)
          : undefined,
        employeeResponseNote: m.employeeResponseNote
          ? String(m.employeeResponseNote).trim()
          : undefined,
        employeeSignature: sanitizeImageDataUrl(m.employeeSignature) || undefined,
        supervisorReviewedById: m.supervisorReviewedById
          ? normalizeInput(m.supervisorReviewedById)
          : undefined,
        supervisorReviewedByName: m.supervisorReviewedByName
          ? normalizeSupportDisplayName(normalizeInput(m.supervisorReviewedByName))
          : undefined,
        supervisorReviewedAt: m.supervisorReviewedAt
          ? normalizeInput(m.supervisorReviewedAt)
          : undefined,
        supervisorVerificationNote: m.supervisorVerificationNote
          ? String(m.supervisorVerificationNote).trim()
          : undefined,
        supervisorSignature: sanitizeImageDataUrl(m.supervisorSignature) || undefined,
        supervisorStamp: sanitizeOfficialStamp(m.supervisorStamp),
        managerApprovedById: m.managerApprovedById
          ? normalizeInput(m.managerApprovedById)
          : undefined,
        managerApprovedByName: m.managerApprovedByName
          ? normalizeSupportDisplayName(normalizeInput(m.managerApprovedByName))
          : undefined,
        managerApprovedAt: m.managerApprovedAt
          ? normalizeInput(m.managerApprovedAt)
          : undefined,
        managerDecisionNote: m.managerDecisionNote
          ? String(m.managerDecisionNote).trim()
          : undefined,
        managerSignature: sanitizeImageDataUrl(m.managerSignature) || undefined,
        managerStamp: sanitizeOfficialStamp(m.managerStamp),
        createdById: normalizeInput(m.createdById),
        createdByName: normalizeSupportDisplayName(normalizeInput(m.createdByName)) || '—',
        createdAt,
        updatedAt,
        locked:
          typeof m.locked === 'boolean'
            ? m.locked
            : approvalStage === 'approved' || status === 'cancelled',
        unlockedById: m.unlockedById ? normalizeInput(m.unlockedById) : undefined,
        unlockedByName: m.unlockedByName
          ? normalizeSupportDisplayName(normalizeInput(m.unlockedByName))
          : undefined,
        unlockedAt: m.unlockedAt ? normalizeInput(m.unlockedAt) : undefined,
        cancelledAt: m.cancelledAt ? normalizeInput(m.cancelledAt) : undefined,
        cancelledById: m.cancelledById ? normalizeInput(m.cancelledById) : undefined,
        cancelledByName: m.cancelledByName
          ? normalizeSupportDisplayName(normalizeInput(m.cancelledByName))
          : undefined,
        cancellationReason: m.cancellationReason
          ? String(m.cancellationReason).trim()
          : undefined,
      }) as AdminViolationMinute;
    });
}

export function sanitizeLoadedState(rawObj: unknown): HseState {
  const fallback = buildInitialState();
  const preferredLang = loadPreferredLanguage();

  const localDeleted = loadLocalDeletedBadges();
  if (!rawObj || typeof rawObj !== 'object') {
    return {
      ...fallback,
      lang: preferredLang,
      users: guaranteeCoreUsers(fallback.users, localDeleted),
      deletedUserIds: localDeleted,
      medicalCases: [],
      adminMinutes: [],
    };
  }
  const candidate = rawObj as Partial<HseState>;
  const deletedUserIds = Array.from(
    new Set([
      ...localDeleted,
      ...(Array.isArray(candidate.deletedUserIds)
        ? candidate.deletedUserIds
            .map((id) => normalizeInput(id))
            .filter(Boolean)
        : []),
    ])
  );
  const deletedSet = buildDeletedUserSet(deletedUserIds);

  const reports = sanitizeReports(candidate.reports, fallback.reports);
  const tasks = sanitizeTasks(candidate.tasks, fallback.tasks);
  const baseNotifications = sanitizeNotifications(
    candidate.notifications,
    fallback.notifications
  );

  const shiftAttendances = sanitizeShiftAttendances(candidate.shiftAttendances);
  const shiftHandovers = sanitizeShiftHandovers(candidate.shiftHandovers);
  const supervisorDailyReports = sanitizeSupervisorDailyReports(
    candidate.supervisorDailyReports
  );
  const medicalCases = sanitizeMedicalCases(candidate.medicalCases);
  const performanceAlerts = sanitizePerformanceAlerts(candidate.performanceAlerts);
  const adminMinutes = sanitizeAdminMinutes(candidate.adminMinutes);

  const users = guaranteeCoreUsers(candidate.users, deletedUserIds).filter(
    (u) => !isUserDeleted(u, deletedSet)
  );

  const resolvedLang =
    candidate.lang === 'en' || candidate.lang === 'ar'
      ? candidate.lang
      : preferredLang;

  return {
    lang: resolvedLang,
    users,
    deletedUserIds,
    floors:
      Array.isArray(candidate.floors) && candidate.floors.length > 0
        ? candidate.floors
        : [...HOTEL_FLOORS],
    hotelAreas: sanitizeHotelAreas(candidate.hotelAreas, HOTEL_AREAS),
    dailyInspectionAxes: sanitizeDailyInspectionAxes(
      candidate.dailyInspectionAxes,
      DEFAULT_DAILY_INSPECTION_AXES
    ),
    reports,
    tasks,
    notifications: baseNotifications,
    shiftAttendances,
    shiftHandovers,
    supervisorDailyReports,
    medicalCases,
    performanceAlerts,
    adminMinutes,
  };
}

export function clearLegacyWindowBackup(): void {
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.name === 'string' &&
      window.name.startsWith(WIN_BACKUP_PREFIX)
    ) {
      window.name = '';
    }
  } catch {
    // Ignore
  }
}

/**
 * Purges any legacy localStorage operational blob so stale/deleted local data
 * can never override Cloud Firestore (the single source of truth).
 */
export function purgeLegacyLocalOperationalCache(): void {
  clearLegacyWindowBackup();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore
  }
}

/**
 * Returns clean bootstrap state in memory before Cloud Firestore live collections hydrate.
 * Operational data is never read from localStorage.
 */
export function loadPersistedState(): HseState {
  purgeLegacyLocalOperationalCache();
  const initial = sanitizeLoadedState(buildInitialState());
  initial.lang = loadPreferredLanguage();
  return initial;
}

export async function saveStateToIndexedDb(_state: HseState): Promise<boolean> {
  // Handled natively by Firebase Firestore persistentLocalCache
  return true;
}

export async function loadStateFromIndexedDb(): Promise<HseState | null> {
  // Cloud Firestore persistentLocalCache is the single authoritative cache
  return null;
}

let legacyCachePurgedOnce = false;
let lastCachedUsersRef: UserAccount[] | null = null;
let lastSavedLang: 'ar' | 'en' | null = null;

/**
 * Sanitizes runtime state and saves only per-device UI language preference.
 * Operational records live exclusively in Cloud Firestore (never localStorage).
 */
export function persistState(nextState: HseState, _syncIdb = false): HseState {
  const stateToSave = sanitizeLoadedState(nextState);
  if (stateToSave.lang !== lastSavedLang) {
    lastSavedLang = stateToSave.lang;
    savePreferredLanguage(stateToSave.lang);
  }
  if (stateToSave.users.length > 0 && stateToSave.users !== lastCachedUsersRef) {
    lastCachedUsersRef = stateToSave.users;
    saveCachedUsers(stateToSave.users);
  }
  if (!legacyCachePurgedOnce) {
    legacyCachePurgedOnce = true;
    purgeLegacyLocalOperationalCache();
  }
  return stateToSave;
}

/**
 * Fast incremental state commit for in-memory updates from already-sanitized state.
 * Preserves unchanged array references so React useMemo caches and Firestore listeners
 * do not needlessly recompute or re-subscribe, and skips redundant localStorage writes.
 */
export function persistIncrementalState(
  prevState: HseState,
  nextState: HseState
): HseState {
  if (nextState.lang !== prevState.lang && nextState.lang !== lastSavedLang) {
    lastSavedLang = nextState.lang;
    savePreferredLanguage(nextState.lang);
  }
  if (
    nextState.users !== prevState.users &&
    nextState.users.length > 0 &&
    nextState.users !== lastCachedUsersRef
  ) {
    lastCachedUsersRef = nextState.users;
    saveCachedUsers(nextState.users);
  }
  if (!legacyCachePurgedOnce) {
    legacyCachePurgedOnce = true;
    purgeLegacyLocalOperationalCache();
  }
  return nextState;
}

/**
 * Safely refreshes core login accounts and clears any stale session ID
 * without deleting hotel safety reports, tasks, or inspections.
 */
export function refreshCoreLoginAccess(currentState: HseState): HseState {
  purgeLegacyLocalOperationalCache();
  saveActiveSessionUserId(null);
  return persistState(
    {
      ...currentState,
      users: guaranteeCoreUsers(
        currentState.users,
        currentState.deletedUserIds || []
      ),
    },
    false
  );
}

export function clearAndResetPersistedState(): HseState {
  purgeLegacyLocalOperationalCache();
  const initial = sanitizeLoadedState(buildInitialState());
  return persistState(initial, false);
}

const SESSION_VALIDITY_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function loadActiveSessionUserId(): string | null {
  try {
    const raw =
      (window.localStorage && window.localStorage.getItem(SESSION_USER_KEY)) ||
      (window.sessionStorage && window.sessionStorage.getItem(SESSION_USER_KEY));
    if (!raw) return null;

    // Support both new JSON payload { userId, expiresAt } and legacy plain userId string
    if (raw.trim().startsWith('{')) {
      const parsed = JSON.parse(raw) as {
        userId?: unknown;
        expiresAt?: unknown;
      };
      const userId =
        typeof parsed.userId === 'string' ? parsed.userId.trim() : '';
      const expiresAt =
        typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0;
      if (!userId || (expiresAt > 0 && Date.now() > expiresAt)) {
        try {
          window.localStorage?.removeItem(SESSION_USER_KEY);
          window.sessionStorage?.removeItem(SESSION_USER_KEY);
        } catch {
          // Ignore cleanup errors
        }
        return null;
      }
      return userId;
    }

    const legacyUserId = raw.trim();
    if (!legacyUserId) return null;
    // Promote legacy sessionStorage/plain value into persistent 30-day localStorage format
    saveActiveSessionUserId(legacyUserId);
    return legacyUserId;
  } catch {
    return null;
  }
}

export function saveActiveSessionUserId(userId: string | null): void {
  try {
    if (userId && userId.trim()) {
      const payload = JSON.stringify({
        userId: userId.trim(),
        expiresAt: Date.now() + SESSION_VALIDITY_MS,
      });
      if (window.localStorage) {
        window.localStorage.setItem(SESSION_USER_KEY, payload);
      }
      if (window.sessionStorage) {
        window.sessionStorage.removeItem(SESSION_USER_KEY);
      }
    } else {
      if (window.localStorage) {
        window.localStorage.removeItem(SESSION_USER_KEY);
        window.localStorage.removeItem(SESSION_USER_PROFILE_KEY);
      }
      if (window.sessionStorage) {
        window.sessionStorage.removeItem(SESSION_USER_KEY);
      }
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function exportStateBackupJson(state: HseState): void {
  const payload = JSON.stringify(
    {
      app: 'Pullman Zamzam Makkah HSE',
      exportedAt: new Date().toISOString(),
      data: sanitizeLoadedState(state),
    },
    null,
    2
  );
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `pullman-zamzam-hse-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function parseBackupJson(rawText: string): HseState | null {
  try {
    const parsed = JSON.parse(rawText) as { data?: unknown } | HseState;
    const candidate =
      parsed && typeof parsed === 'object' && 'data' in parsed && parsed.data
        ? parsed.data
        : parsed;
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      (!('reports' in candidate) && !('tasks' in candidate) && !('users' in candidate))
    ) {
      return null;
    }
    return sanitizeLoadedState(candidate);
  } catch {
    return null;
  }
}

