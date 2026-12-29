import {
  isManagerTier,
  isSupervisorTier,
  type RouteId,
  type ShiftAttendanceEntry,
  type ShiftAttendanceRecord,
  type ShiftHandoverRecord,
  type ShiftType,
  type UserAccount,
} from '../types';

export const SAFETY_MANAGER_BADGE_ID = '3569';
export const SUPPORT_BADGE_ID = '0000';
export const QA_TEST_BADGE_ID = '9999';
export const SAFETY_MANAGER_USER_ID = 'core-mgr-3569';
export const SUPPORT_USER_ID = 'core-sup-0000';
export const QA_TEST_USER_ID = 'core-qa-9999';
export const QA_TEST_USERNAME = 'qa.tester';
export const QA_TEST_DISPLAY_NAME = 'تجربة مشرف سلامة / اختبار';
export const SUPPORT_DISPLAY_NAME_AR = 'الدعم الفني';
export const SUPPORT_DISPLAY_NAME_EN = 'Technical Support';
export const SUPPORT_DISPLAY_NAME_FULL = 'الدعم الفني | Technical Support';

/**
 * Normalizes any legacy `"سبورت | Support"` / `"سبورت"` display strings
 * to the official `"الدعم الفني | Technical Support"` name.
 */
export function normalizeSupportDisplayName(name?: string): string {
  if (!name) return '';
  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();
  if (
    trimmed === 'سبورت | Support' ||
    trimmed === 'سبورت|Support' ||
    trimmed === 'سبورت' ||
    lower === 'support'
  ) {
    return SUPPORT_DISPLAY_NAME_FULL;
  }
  return trimmed;
}

function cleanToken(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[٠١٢٣٤٥٦٧٨٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)))
    .replace(/[۰۱۲۳۴۵۶۷۸۹]/g, (ch) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)))
    .trim()
    .toLowerCase();
}

/**
 * Returns true if the account is the hidden Technical Support super-admin account (`0000`).
 */
export function isSupportAccount(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  if (!user) return false;
  return (
    cleanToken(user.loginId) === SUPPORT_BADGE_ID ||
    cleanToken(user.id) === SUPPORT_BADGE_ID ||
    cleanToken(user.id) === SUPPORT_USER_ID ||
    cleanToken(user.username) === 'support'
  );
}

/**
 * Returns true if the account is the persistent dual-role QA/testing account (`9999`).
 */
export function isQaTestAccount(
  user?: (Partial<Pick<UserAccount, 'id' | 'loginId' | 'username'>> & {
    code?: string | null;
    employeeId?: string | null;
  }) | null
): boolean {
  if (!user) return false;
  return (
    cleanToken(user.loginId) === QA_TEST_BADGE_ID ||
    cleanToken(user.id) === QA_TEST_BADGE_ID ||
    cleanToken(user.id) === QA_TEST_USER_ID ||
    cleanToken(user.username) === QA_TEST_USERNAME ||
    cleanToken(user.code) === QA_TEST_BADGE_ID ||
    cleanToken(user.employeeId) === QA_TEST_BADGE_ID
  );
}

/**
 * Unified strict Technical Support permission check (`0000` / `الدعم الفني`).
 * Returns `true` ONLY when ANY of `id`, `loginId`, `code`, `employeeId`, or `username`
 * equals `'0000'` (trimmed), OR `name` includes `'الدعم الفني'` or `'Support'` (case-insensitive).
 * Explicitly returns `false` for Safety Manager (`3569` / `محمد العصيمي`), Supervisors, and Safety Officers.
 */
export function isTechSupport(
  currentUser?: (Partial<UserAccount> & {
    code?: string | null;
    employeeId?: string | null;
  }) | null
): boolean {
  if (!currentUser) return false;

  // Hard guard: Safety Manager (`3569` / `محمد العصيمي`) is NEVER Technical Support
  const idClean = cleanToken(currentUser.id);
  const loginClean = cleanToken(currentUser.loginId);
  if (
    idClean === SAFETY_MANAGER_BADGE_ID ||
    idClean === SAFETY_MANAGER_USER_ID ||
    loginClean === SAFETY_MANAGER_BADGE_ID
  ) {
    return false;
  }

  const candidateIds = [
    currentUser.id,
    currentUser.loginId,
    currentUser.code,
    currentUser.employeeId,
    currentUser.username,
  ];
  for (const raw of candidateIds) {
    if (cleanToken(raw) === SUPPORT_BADGE_ID) {
      return true;
    }
  }

  const rawNames = [currentUser.name, currentUser.nameAr, currentUser.nameEn]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  for (const nameStr of rawNames) {
    if (
      nameStr.includes('الدعم الفني') ||
      nameStr.toLowerCase().includes('support')
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Returns true if the account is the primary Safety Manager account (`3569`).
 */
export function isSafetyManagerAccount(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  if (!user) return false;
  return (
    cleanToken(user.loginId) === SAFETY_MANAGER_BADGE_ID ||
    cleanToken(user.id) === SAFETY_MANAGER_BADGE_ID ||
    cleanToken(user.id) === SAFETY_MANAGER_USER_ID
  );
}

/**
 * Exclusive Safety Manager check (`محمد العصيمي — مدير السلامة` / `3569` / role `'manager'`).
 * Strictly returns `false` for:
 * - Technical Support (`0000` / `الدعم الفني`), including simulated preview sessions (`preview-*`)
 * - QA Test account (`9999`)
 * - Deputy Safety Manager (`deputy_manager`), Shift Supervisors, Control Room, and Safety Officers.
 */
export function isExclusiveSafetyManager(
  user?: (Partial<UserAccount> & {
    code?: string | null;
    employeeId?: string | null;
  }) | null,
  isPreviewMode = false
): boolean {
  if (!user || isPreviewMode) return false;
  if (String(user.id || '').startsWith('preview-')) return false;
  if (
    isSupportAccount(user as Pick<UserAccount, 'id' | 'loginId' | 'username'>) ||
    isTechSupport(user) ||
    isQaTestAccount(user)
  ) {
    return false;
  }
  return (
    isSafetyManagerAccount(user as Pick<UserAccount, 'id' | 'loginId' | 'username'>) ||
    user.role === 'manager'
  );
}

/**
 * Global Super-Admin record management check (Edit / Delete across all views).
 * Strictly restricted to Technical Support (`0000`) and Safety Manager (`3569`).
 * Always returns false for Deputy Manager, Supervisors, Monitors, and Staff.
 */
export function canManageRecords(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  if (!user) return false;
  return (
    user.id === '0000' ||
    user.id === '3569' ||
    isSupportAccount(user) ||
    isSafetyManagerAccount(user)
  );
}

/**
 * Unified system-wide admin check for Safety Manager (`3569`), Technical Support (`0000`),
 * and manager-tier accounts (`manager` / `safety_manager` / `deputy_manager`).
 */
export function isSystemAdmin(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username' | 'role'> | null
): boolean {
  if (!user) return false;
  const roleStr = String(user.role || '').toLowerCase();
  return (
    user.id === '3569' ||
    user.id === '0000' ||
    isSafetyManagerAccount(user) ||
    isSupportAccount(user) ||
    roleStr === 'safety_manager' ||
    isManagerTier(user.role)
  );
}

/**
 * Full admin privilege check — delegates to unified `isSystemAdmin(user)`.
 */
export function hasFullAdminPrivileges(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username' | 'role'> | null
): boolean {
  return isSystemAdmin(user);
}

/**
 * Returns true for internal hidden system/QA accounts (`0000` Technical Support and `9999` QA Tester)
 * that must never appear in regular employee tables, rosters, dropdowns, or performance reports.
 */
export function isHiddenSystemAccount(
  user?: (Partial<Pick<UserAccount, 'id' | 'loginId' | 'username'>> & {
    code?: string | null;
    employeeId?: string | null;
  }) | null
): boolean {
  if (!user) return false;
  return isSupportAccount(user as Pick<UserAccount, 'id' | 'loginId' | 'username'>) || isQaTestAccount(user);
}

/**
 * Technical Support (`0000`) is accessible ONLY when logged in directly as `0000`.
 */
export function canViewSupportAccount(
  viewer?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  if (!viewer) return false;
  return isSupportAccount(viewer);
}

/**
 * Filters employee directory lists (`UsersManagementView` / Admin tables):
 * hides `0000` and `9999` from ALL regular managers, supervisors, and staff so they never see them.
 * Accessible ONLY when logged in directly as `0000` or `9999`.
 */
export function getVisibleStaffUsers(
  users: UserAccount[],
  viewer?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): UserAccount[] {
  if (isSupportAccount(viewer)) return users;
  if (isQaTestAccount(viewer)) {
    return users.filter((u) => !isSupportAccount(u));
  }
  return users.filter((u) => !isSupportAccount(u) && !isQaTestAccount(u));
}

/**
 * Returns operational hotel staff list used in Task Assignees,
 * Shift & Equipment Handover pickers, Attendance, Performance Evaluation, and Dashboard/KPI rosters.
 * ALWAYS excludes Technical Support (`0000`) and QA Test Account (`9999`).
 */
export function getOperationalStaffUsers(users: UserAccount[]): UserAccount[] {
  return users.filter((u) => !isSupportAccount(u) && !isQaTestAccount(u));
}

/**
 * Technical Support (`0000`), QA Test account (`9999`), and Safety Manager (`3569` / role `'manager'`)
 * are strictly excluded from Shift Attendance rosters, daily attendance counters, and personal auto check-in.
 */
export function isExcludedFromShiftAttendance(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> & { role?: UserAccount['role'] } | null
): boolean {
  if (!user) return true;
  return (
    isSupportAccount(user) ||
    isQaTestAccount(user) ||
    isSafetyManagerAccount(user) ||
    user.role === 'manager'
  );
}

/**
 * Returns true if the account is eligible for the post-login Daily Shift Attendance
 * prompt ("تأكيد تسجيل الحضور والوردية") and personal shift check-in (`حاضر`).
 *
 * Strictly EXCLUDES:
 * - Technical Support (`0000` / `core-sup-0000` / `الدعم الفني`) via `isTechSupport(user)`
 * - Persistent QA Testing account (`9999` / `core-qa-9999`) via `isQaTestAccount(user)`
 * - Safety Manager (`3569` / `core-mgr-3569` / role `'manager'`) via `isSafetyManagerAccount(user)`
 * - Simulated Role Preview sessions (`isPreviewMode` or `preview-` synthetic IDs)
 */
export function canAutoCheckInUser(
  user?: (Partial<UserAccount> & {
    code?: string | null;
    employeeId?: string | null;
  }) | null,
  isPreviewMode = false
): boolean {
  if (!user || isPreviewMode) return false;
  if (String(user.id || '').startsWith('preview-')) return false;

  if (
    isTechSupport(user) ||
    isSupportAccount(user as Pick<UserAccount, 'id' | 'loginId' | 'username'>) ||
    isQaTestAccount(user) ||
    isSafetyManagerAccount(user as Pick<UserAccount, 'id' | 'loginId' | 'username'>) ||
    user.role === 'manager'
  ) {
    return false;
  }

  return true;
}

/**
 * Returns operational staff eligible for Shift Attendance tracking
 * (strictly excludes Technical Support `0000`).
 */
export function getShiftAttendanceEligibleUsers(
  users: UserAccount[]
): UserAccount[] {
  return users.filter((u) => !isExcludedFromShiftAttendance(u));
}

/**
 * Full Shift Attendance Roster Management (viewing/editing all shift staff,
 * marking manual statuses, adding/removing officers, sharing WhatsApp roster).
 * Allowed for ALL 6 operational roles (Safety Manager, Deputy Manager,
 * Lead Supervisor, Supervisor, Control Room / Safety Monitor, Safety Officer)
 * as well as Technical Support (`0000`), because not every shift has an assigned
 * supervisor on duty. Post-approval locking still locks finalized rosters as
 * read-only for everyone except Safety Manager and Technical Support (`0000`).
 */
export function canManageShiftRoster(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username' | 'role' | 'roles'> | null
): boolean {
  if (!user) return false;
  if (isSupportAccount(user) || isSystemAdmin(user)) return true;
  const userRoles =
    user.roles && user.roles.length > 0 ? user.roles : [user.role];
  return userRoles.some(
    (r) =>
      isManagerTier(r) ||
      isSupervisorTier(r) ||
      r === 'safety_monitor' ||
      r === 'officer'
  );
}

/**
 * Editing employee shift schedules (`assignedShift`, `shiftFrom`, `shiftTo`) and
 * 2 weekly rest days (`weeklyRestDays`) is strictly restricted to:
 * - Safety Manager (`3569` / `manager` / `deputy_manager`) & Technical Support (`0000`)
 * - Safety Supervisors (`supervisor`, `lead_supervisor`)
 * Regular officers & control room monitors have read-only access to their own schedule.
 */
export function canEditEmployeeShiftSchedule(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username' | 'role' | 'roles'> | null
): boolean {
  if (!user) return false;
  if (isSupportAccount(user) || isSafetyManagerAccount(user) || isSystemAdmin(user)) {
    return true;
  }
  const userRoles =
    user.roles && user.roles.length > 0 ? user.roles : [user.role];
  return userRoles.some((r) => isManagerTier(r) || isSupervisorTier(r));
}

/**
 * Returns true if an attendance entry status represents `حاضر` (`Present`),
 * explicitly excluding `راحة` (`day_off`), `إجازة` (`official_leave` / `sick_leave`),
 * `غائب` (`absent`), and `unmarked`.
 */
export function isAttendanceEntryPresent(
  entry?: Pick<ShiftAttendanceEntry, 'status'> | null
): boolean {
  if (!entry || !entry.status) return false;
  const raw = String(entry.status).trim().toLowerCase();
  return (
    raw === 'auto_present' ||
    raw === 'manual_present' ||
    raw === 'present' ||
    raw === 'حاضر' ||
    raw === 'حاضر آلي' ||
    raw === 'حاضر يدوي'
  );
}

/**
 * Returns true if an attendance entry belongs to a shift supervisor (`مشرف سلامة` / `supervisor` / `lead_supervisor`),
 * excluding Technical Support (`0000`) and Safety Manager (`3569`).
 */
function isShiftSupervisorAttendanceEntry(
  entry: ShiftAttendanceEntry,
  users?: UserAccount[]
): boolean {
  const matchedUser = Array.isArray(users)
    ? users.find(
        (u) =>
          u.id === entry.userId ||
          u.loginId === entry.userId ||
          (entry.loginId && u.loginId === entry.loginId)
      )
    : undefined;

  if (
    isQaTestAccount({ id: entry.userId, loginId: entry.loginId }) ||
    (matchedUser &&
      (isSupportAccount(matchedUser) ||
        isSafetyManagerAccount(matchedUser) ||
        isQaTestAccount(matchedUser)))
  ) {
    return false;
  }

  const candidateRoles: string[] = [
    String(entry.userRole || '').trim(),
    ...(matchedUser
      ? [
          String(matchedUser.role || '').trim(),
          ...(Array.isArray(matchedUser.roles)
            ? matchedUser.roles.map((r) => String(r || '').trim())
            : []),
        ]
      : []),
  ].filter(Boolean);

  return candidateRoles.some((r) => {
    const lower = r.toLowerCase();
    return (
      lower === 'supervisor' ||
      lower === 'lead_supervisor' ||
      r === 'مشرف سلامة' ||
      r === 'أول مشرف سلامة'
    );
  });
}

/**
 * Checks attendance entries for the active operational date and target shift.
 * Returns `true` (no active supervisor on duty) if ZERO users with role `مشرف سلامة` (`supervisor` / `lead_supervisor`)
 * have `حاضر` (`Present`) status in that shift — explicitly covering cases where every scheduled supervisor
 * is on `راحة` (`day_off` / Rest), `إجازة` (`official_leave` / `sick_leave` / Leave), `غائب` (`absent`),
 * `unmarked`, or has no `حاضر` record for the active operational date.
 */
export function isShiftWithoutSupervisor(
  entries?: ShiftAttendanceEntry[] | null,
  users?: UserAccount[]
): boolean {
  if (!Array.isArray(entries) || entries.length === 0) return true;
  const hasPresentSupervisor = entries.some(
    (entry) =>
      isShiftSupervisorAttendanceEntry(entry, users) &&
      isAttendanceEntryPresent(entry)
  );
  return !hasPresentSupervisor;
}

/**
 * Returns `true` if `user` is marked `حاضر` (`Present`) in the target shift's attendance entries.
 */
export function isUserPresentInShift(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null,
  entries?: ShiftAttendanceEntry[] | null
): boolean {
  if (!user || !Array.isArray(entries) || entries.length === 0) return false;
  return entries.some(
    (entry) =>
      matchesEmployeeIdentifier([entry.userId, entry.loginId], user) &&
      isAttendanceEntryPresent(entry)
  );
}

/**
 * Roster card editing, status updates, and shift transfer (`نقل للشفت الصحيح`):
 * - Allowed for all operational roles with shift roster access (`canManageShiftRoster`:
 *   Safety Manager, Deputy Manager, Lead Supervisor, Supervisor, Safety Monitor, Safety Officer,
 *   and Technical Support `0000`) on unlocked rosters.
 * - Locked/approved rosters remain strictly protected by `isRecordLockedAfterApproval` and
 *   `canUnlockApprovedRecord` (Safety Manager & Technical Support only), and deleting historical
 *   attendance records remains restricted to Safety Manager & Technical Support (`canManageRecords`).
 */
export function canEditOrDeleteShiftRosterEntry(
  viewer?: Pick<UserAccount, 'id' | 'loginId' | 'username' | 'role' | 'roles'> | null,
  _record?: {
    supervisorId?: string;
    editedById?: string;
    entries?: ShiftAttendanceEntry[];
  } | null,
  _options?: {
    entries?: ShiftAttendanceEntry[];
    users?: UserAccount[];
  }
): boolean {
  if (!viewer) return false;
  return canManageShiftRoster(viewer);
}

/**
 * Administrative & Executive menus (HR Performance Evaluation, User Management,
 * Manager Final Approval) are visible ONLY to Safety Manager, Deputy Manager,
 * and Technical Support (`0000`). Hidden from Officers, Control Room, Supervisors,
 * and Lead Supervisors.
 */
export function canAccessAdminMenu(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username' | 'role'> | null
): boolean {
  if (!user) return false;
  return isSystemAdmin(user);
}

/**
 * Returns true when a record has received Safety Manager final approval
 * and has not been explicitly unlocked for amendment.
 *
 * For workflow records with a `status` field (reports, inspections, daily reports,
 * tasks, admin minutes), a record is ONLY considered permanently locked when
 * `status === 'approved'` (and `locked !== false`). Records still in `pending_supervisor`
 * or other non-approved stages are NEVER treated as locked by the Safety Manager,
 * even if carrying a legacy `locked` / `isLocked` flag or `actionStatus: 'resolved'`.
 */
export function isRecordLockedAfterApproval(
  record?: {
    status?: string;
    managerApprovedAt?: string;
    locked?: boolean;
    isLocked?: boolean;
  } | null
): boolean {
  if (!record) return false;
  if (record.locked === false) return false;

  if (typeof record.status === 'string' && record.status.trim().length > 0) {
    return record.status.trim() === 'approved';
  }

  return Boolean(record.managerApprovedAt || record.locked === true);
}

/**
 * Only the Safety Manager (`3569` / `manager`) or Technical Support (`0000`)
 * can unlock or amend a record after Safety Manager final approval.
 */
export function canUnlockApprovedRecord(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username' | 'role'> | null
): boolean {
  if (!user) return false;
  return (
    isSafetyManagerAccount(user) ||
    isSupportAccount(user) ||
    user.role === 'manager'
  );
}

/**
 * Managing the quick-select Hotel Location / Zone (`اسم المنطقة`) dropdown list
 * stored in Firestore is strictly restricted to Technical Support (`0000`).
 */
export function canManageHotelAreas(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  return isSupportAccount(user);
}

/**
 * Managing Daily HSE Report Inspection Axes (`محاور الفحص`) stored in Firestore
 * is restricted strictly to Supervisor role and above:
 * Safety Supervisor (`supervisor`), Senior Safety Supervisor (`lead_supervisor`),
 * Deputy Safety Manager (`deputy_manager`), Safety Manager (`manager` / `3569`),
 * and Technical Support (`0000`). Hidden from regular officers and control room monitors.
 */
export function canManageDailyAxes(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username' | 'role' | 'roles'> | null
): boolean {
  if (!user) return false;
  if (isSystemAdmin(user)) return true;
  const userRoles =
    user.roles && user.roles.length > 0 ? user.roles : [user.role];
  return userRoles.some((r) => isSupervisorTier(r) || isManagerTier(r));
}

/**
 * Issuing, reviewing, and deleting official Performance & Disciplinary Alerts
 * is controlled EXCLUSIVELY by the Safety Manager (`3569` / `manager` role)
 * and Technical Support Super Admin (`0000`).
 */
export function canManagePerformanceAlerts(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username' | 'role'> | null
): boolean {
  if (!user) return false;
  return (
    isSafetyManagerAccount(user) ||
    isSupportAccount(user) ||
    user.role === 'manager'
  );
}

/**
 * Safety Control Room (`safety_monitor` — غرفة التحكم) monitoring & dispatch check.
 */
export function isControlRoomRole(
  user?: Pick<UserAccount, 'role' | 'roles'> | null
): boolean {
  if (!user) return false;
  return (
    user.role === 'safety_monitor' ||
    Boolean(user.roles && user.roles.includes('safety_monitor'))
  );
}

/**
 * Shift Attendance roster view access is strictly limited to roster managers
 * (Safety Manager, Deputy Manager, Lead Supervisor, Supervisor, Technical Support).
 */
export function canAccessShiftAttendance(user?: UserAccount | null): boolean {
  return canManageShiftRoster(user);
}

/**
 * Matches a user against one or more identifier tokens (`employeeId` / `loginId`, `id`, or `username`).
 */
export function matchesEmployeeIdentifier(
  tokens: Array<string | undefined | null>,
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  if (!user) return false;
  const userTokens = new Set(
    [user.loginId, user.id, user.username].map(cleanToken).filter(Boolean)
  );
  if (userTokens.size === 0) return false;
  for (const token of tokens) {
    const clean = cleanToken(token);
    if (clean && userTokens.has(clean)) return true;
  }
  return false;
}

/**
 * Canonical shared shift identifier (`YYYY-MM-DD__shift`) linking handovers,
 * shift reports, and KPIs to the shift/team rather than only a single creator.
 */
export function buildShiftTeamKey(date: string, shift: ShiftType): string {
  const cleanDate = String(date || '').trim().slice(0, 10);
  return `${cleanDate}__${shift}`;
}

export function getNextShiftType(shift: ShiftType): ShiftType {
  if (shift === 'morning') return 'evening';
  if (shift === 'evening') return 'night';
  return 'morning';
}

export function getReceivingShiftDate(date: string, shift: ShiftType): string {
  const cleanDate = String(date || '').trim().slice(0, 10);
  if (shift !== 'night' || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return cleanDate;
  }
  const [y, m, d] = cleanDate.split('-').map(Number);
  const nextUtc = new Date(Date.UTC(y, m - 1, d + 1));
  return nextUtc.toISOString().slice(0, 10);
}

function isAttendanceEntryOnDutyStatus(
  entry?: Pick<ShiftAttendanceEntry, 'status'> | null
): boolean {
  if (!entry || !entry.status) return false;
  const s = cleanToken(entry.status);
  return (
    s === 'present' ||
    s === 'auto_present' ||
    s === 'manual_present' ||
    s === 'substitute' ||
    s === 'late' ||
    s === 'حاضر' ||
    s === 'حاضر آلي' ||
    s === 'حاضر يدوي' ||
    s === 'بديل' ||
    s === 'متأخر'
  );
}

function getLatestShiftEntriesForTeamCheck(
  shiftAttendances: ShiftAttendanceRecord[] | undefined,
  date: string,
  shift: ShiftType
): ShiftAttendanceEntry[] {
  const cleanDate = String(date || '').trim().slice(0, 10);
  if (!cleanDate || !Array.isArray(shiftAttendances) || shiftAttendances.length === 0) {
    return [];
  }
  const matching = shiftAttendances
    .filter(
      (rec) =>
        String(rec?.date || '').trim().slice(0, 10) === cleanDate &&
        rec.shift === shift
    )
    .sort((a, b) => {
      const tsA = Date.parse(a.updatedAt || a.submittedAt || '') || 0;
      const tsB = Date.parse(b.updatedAt || b.submittedAt || '') || 0;
      return tsA - tsB;
    });
  if (matching.length === 0) return [];

  const deduped = new Map<string, ShiftAttendanceEntry>();
  for (const rec of matching) {
    for (const ent of rec.entries || []) {
      const key =
        cleanToken(ent.userId) ||
        cleanToken(ent.loginId) ||
        cleanToken(ent.userName);
      if (!key) continue;
      const existing = deduped.get(key);
      if (existing && existing.status !== 'unmarked' && ent.status === 'unmarked') {
        continue;
      }
      deduped.set(key, ent);
    }
  }
  return Array.from(deduped.values());
}

function isUserOnDutyInShiftSheet(
  entries: ShiftAttendanceEntry[],
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  if (!user || entries.length === 0) return false;
  return entries.some(
    (ent) =>
      isAttendanceEntryOnDutyStatus(ent) &&
      matchesEmployeeIdentifier([ent.userId, ent.loginId], user)
  );
}

function isIdentifierOnDutyInShiftSheet(
  entries: ShiftAttendanceEntry[],
  identifiers: Array<string | undefined | null>
): boolean {
  const targetTokens = new Set(identifiers.map(cleanToken).filter(Boolean));
  if (targetTokens.size === 0 || entries.length === 0) return false;
  return entries.some((ent) => {
    if (!isAttendanceEntryOnDutyStatus(ent)) return false;
    const uid = cleanToken(ent.userId);
    const lid = cleanToken(ent.loginId);
    return (uid && targetTokens.has(uid)) || (lid && targetTokens.has(lid));
  });
}

/**
 * Shift & Equipment Handover:
 * Returns true if `user` is the Sender (`senderId` / `senderUserId`).
 */
export function isHandoverSender(
  record: Pick<ShiftHandoverRecord, 'senderId' | 'senderUserId'>,
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  return matchesEmployeeIdentifier([record.senderId, record.senderUserId], user);
}

/**
 * Shift & Equipment Handover:
 * Returns true if `user` is the Designated Receiver (`receiverId` / `receiverUserId`).
 */
export function isHandoverReceiver(
  record: Pick<ShiftHandoverRecord, 'receiverId' | 'receiverUserId'>,
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): boolean {
  return matchesEmployeeIdentifier([record.receiverId, record.receiverUserId], user);
}

/**
 * Returns true if `user` belongs to the outgoing shift team for this handover
 * (via stored `shiftRosterIds` or live/historical `shiftAttendances` for `(date, shift)`).
 */
export function isHandoverOutgoingTeamMember(
  record: Pick<
    ShiftHandoverRecord,
    'date' | 'shift' | 'senderId' | 'senderUserId' | 'shiftRosterIds'
  >,
  user?: Pick<
    UserAccount,
    'id' | 'loginId' | 'username' | 'assignedShift' | 'defaultShift'
  > | null,
  shiftAttendances?: ShiftAttendanceRecord[]
): boolean {
  if (!user) return false;
  if (isHandoverSender(record, user)) return true;
  if (
    Array.isArray(record.shiftRosterIds) &&
    record.shiftRosterIds.length > 0 &&
    matchesEmployeeIdentifier(record.shiftRosterIds, user)
  ) {
    return true;
  }
  if (record.date && record.shift && Array.isArray(shiftAttendances)) {
    const outgoingEntries = getLatestShiftEntriesForTeamCheck(
      shiftAttendances,
      record.date,
      record.shift
    );
    if (outgoingEntries.length > 0) {
      return isUserOnDutyInShiftSheet(outgoingEntries, user);
    }
  }
  return false;
}

/**
 * Returns true if `user` belongs to the receiving shift team for this handover
 * (via designated receiver, stored `receivingShiftRosterIds`, or `shiftAttendances`
 * for the receiving shift).
 */
export function isHandoverReceivingTeamMember(
  record: Pick<
    ShiftHandoverRecord,
    | 'date'
    | 'shift'
    | 'receiverId'
    | 'receiverUserId'
    | 'receivingShift'
    | 'receivingShiftDate'
    | 'receivingShiftRosterIds'
  >,
  user?: Pick<
    UserAccount,
    'id' | 'loginId' | 'username' | 'assignedShift' | 'defaultShift'
  > | null,
  shiftAttendances?: ShiftAttendanceRecord[]
): boolean {
  if (!user) return false;
  if (isHandoverReceiver(record, user)) return true;
  if (
    Array.isArray(record.receivingShiftRosterIds) &&
    record.receivingShiftRosterIds.length > 0 &&
    matchesEmployeeIdentifier(record.receivingShiftRosterIds, user)
  ) {
    return true;
  }
  if (record.date && record.shift && Array.isArray(shiftAttendances)) {
    const nextShift = record.receivingShift || getNextShiftType(record.shift);
    const nextDate =
      record.receivingShiftDate ||
      getReceivingShiftDate(record.date, record.shift);
    const receivingEntries = getLatestShiftEntriesForTeamCheck(
      shiftAttendances,
      nextDate,
      nextShift
    );
    if (receivingEntries.length > 0) {
      return isUserOnDutyInShiftSheet(receivingEntries, user);
    }
  }
  return false;
}

/**
 * Shift & Equipment Handover visibility rule (Shift/Team-linked with full legacy fallback):
 * Visible to Sender, Designated Receiver, and members of the outgoing or receiving shift
 * roster so handover continuity stays intact even if the original creator/receiver is absent.
 */
export function canAccessHandoverRecord(
  record: Pick<
    ShiftHandoverRecord,
    | 'senderId'
    | 'senderUserId'
    | 'receiverId'
    | 'receiverUserId'
    | 'confirmedById'
    | 'date'
    | 'shift'
    | 'shiftRosterIds'
    | 'receivingShift'
    | 'receivingShiftDate'
    | 'receivingShiftRosterIds'
  >,
  user?: Pick<
    UserAccount,
    'id' | 'loginId' | 'username' | 'assignedShift' | 'defaultShift'
  > | null,
  shiftAttendances?: ShiftAttendanceRecord[]
): boolean {
  if (!user) return false;
  if (isHandoverSender(record, user) || isHandoverReceiver(record, user)) {
    return true;
  }
  if (
    record.confirmedById &&
    matchesEmployeeIdentifier([record.confirmedById], user)
  ) {
    return true;
  }
  if (
    isHandoverOutgoingTeamMember(record, user, shiftAttendances) ||
    isHandoverReceivingTeamMember(record, user, shiftAttendances)
  ) {
    return true;
  }

  // Backward-compatible legacy fallback for historical records that predate roster metadata
  // when shift attendance sheets are not loaded or absent for that date/shift.
  const hasStoredRoster =
    (Array.isArray(record.shiftRosterIds) && record.shiftRosterIds.length > 0) ||
    (Array.isArray(record.receivingShiftRosterIds) &&
      record.receivingShiftRosterIds.length > 0);
  const userShift = user.assignedShift || user.defaultShift;
  if (!hasStoredRoster && userShift && record.shift) {
    const nextShift = record.receivingShift || getNextShiftType(record.shift);
    if (userShift === record.shift || userShift === nextShift) {
      if (!Array.isArray(shiftAttendances) || shiftAttendances.length === 0) {
        return true;
      }
      const outEntries = getLatestShiftEntriesForTeamCheck(
        shiftAttendances,
        record.date,
        record.shift
      );
      const nextDate =
        record.receivingShiftDate ||
        getReceivingShiftDate(record.date, record.shift);
      const inEntries = getLatestShiftEntriesForTeamCheck(
        shiftAttendances,
        nextDate,
        nextShift
      );
      if (outEntries.length === 0 && inEntries.length === 0) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Confirmation continuity rule:
 * - Primary: the Designated Receiver can always confirm custody receipt.
 * - Shift-team continuity: if the Designated Receiver is NOT on duty on the receiving
 *   shift's attendance roster (e.g., absent/off/left the shift), any on-duty member
 *   of the receiving shift team (excluding the sender) can confirm receipt so the
 *   shift handover is never blocked.
 */
export function canConfirmHandoverReceipt(
  record: Pick<
    ShiftHandoverRecord,
    | 'status'
    | 'date'
    | 'shift'
    | 'senderId'
    | 'senderUserId'
    | 'receiverId'
    | 'receiverUserId'
    | 'receivingShift'
    | 'receivingShiftDate'
    | 'receivingShiftRosterIds'
  >,
  user?: Pick<
    UserAccount,
    'id' | 'loginId' | 'username' | 'assignedShift' | 'defaultShift'
  > | null,
  shiftAttendances?: ShiftAttendanceRecord[]
): boolean {
  if (!user || record.status !== 'pending_receiver') return false;
  if (isHandoverReceiver(record, user)) return true;

  // Never let the sender self-confirm their own outgoing handover
  if (isHandoverSender(record, user)) return false;

  // Team continuity: allow an on-duty receiving-shift teammate to confirm when the
  // designated receiver is absent / not on duty in the receiving shift roster.
  if (record.date && record.shift && Array.isArray(shiftAttendances)) {
    const nextShift = record.receivingShift || getNextShiftType(record.shift);
    const nextDate =
      record.receivingShiftDate ||
      getReceivingShiftDate(record.date, record.shift);
    const receivingEntries = getLatestShiftEntriesForTeamCheck(
      shiftAttendances,
      nextDate,
      nextShift
    );
    if (receivingEntries.length > 0) {
      const designatedReceiverOnDuty = isIdentifierOnDutyInShiftSheet(
        receivingEntries,
        [record.receiverId, record.receiverUserId]
      );
      const currentUserOnDutyInReceivingShift = isUserOnDutyInShiftSheet(
        receivingEntries,
        user
      );
      if (!designatedReceiverOnDuty && currentUserOnDutyInReceivingShift) {
        return true;
      }
    }
  }
  return false;
}

/**
 * WhatsApp PNG sharing for Shift & Equipment Handover is strictly LOCKED
 * until the Designated Receiver clicks "تأكيد استلام العهدة واعتماد التقرير".
 */
export function canShareHandoverWhatsApp(
  record: Pick<ShiftHandoverRecord, 'status'>
): boolean {
  return record.status === 'confirmed';
}

/**
 * Incident Investigation Report ("تقرير التحقيق في الحادث" — INV-) RBAC:
 * Strictly restricted to Shift Supervisors (supervisor / lead_supervisor),
 * Safety Manager (محمد العصيمي / manager / deputy_manager), and Technical Support (0000).
 * Completely hidden from standard employees (officer / safety_monitor).
 */
export function canAccessIncidentInvestigation(
  user: UserAccount | null | undefined
): boolean {
  if (!user) return false;
  if (isSupportAccount(user)) return true;
  if (isExclusiveSafetyManager(user)) return true;
  const roles = user.roles && user.roles.length > 0 ? user.roles : [user.role];
  return roles.some(
    (role) =>
      role === 'manager' ||
      role === 'deputy_manager' ||
      role === 'lead_supervisor' ||
      role === 'supervisor'
  );
}

export function isIncidentInvestigationReport(
  report: { id?: string; investigationData?: unknown } | null | undefined
): boolean {
  if (!report) return false;
  return Boolean(
    report.investigationData ||
      (typeof report.id === 'string' && report.id.toUpperCase().startsWith('INV-'))
  );
}

/**
 * Returns true when the active user is an individual field/control-room employee
 * (`officer` / `safety_monitor`) who MUST remain strictly isolated to their own
 * individual tasks, rounds, reports, violation minutes, and performance metrics.
 * Returns false for Safety Manager, Deputy Manager, Supervisors, and Support (unless previewing officer/monitor).
 */
export function isIsolatedEmployeeRole(
  user?: UserAccount | null
): boolean {
  if (!user) return false;
  if (isSystemAdmin(user)) return false;
  if (isSupervisorTier(user.role)) return false;
  const roles = user.roles && user.roles.length > 0 ? user.roles : [user.role];
  if (roles.some((r) => isManagerTier(r) || isSupervisorTier(r))) {
    return false;
  }
  return true;
}

export const EMPLOYEE_ALLOWED_ROUTES: ReadonlyArray<RouteId> = [
  'dashboard',
  'tasks',
  'inspections',
  'active_works',
  'risk_assessment',
  'reports',
  'elevator_reports',
  'reports_archive',
  'admin_minutes',
  'medical_cases',
  'shift_attendance',
  'shift_handover',
];

export const SUPERVISOR_ALLOWED_ROUTES: ReadonlyArray<RouteId> = [
  'dashboard',
  'kpi',
  'medical_cases',
  'incident_investigation',
  'active_works',
  'risk_assessment',
  'shift_attendance',
  'shift_handover',
  'reports',
  'elevator_reports',
  'reports_archive',
  'admin_minutes',
  'supervisor_daily_report',
  'supervisor_review',
  'inspections',
  'tasks',
  'floors',
];

export const MANAGER_ALLOWED_ROUTES: ReadonlyArray<RouteId> = [
  'dashboard',
  'kpi',
  'medical_cases',
  'incident_investigation',
  'active_works',
  'risk_assessment',
  'final_reports',
  'oversight',
  'reports',
  'elevator_reports',
  'reports_archive',
  'admin_minutes',
  'employee_performance',
  'supervisor_daily_report',
  'shift_attendance',
  'shift_handover',
  'inspections',
  'tasks',
  'floors',
  'users',
];

/**
 * Returns true if the account has supervisor-tier authority via primary `role` OR multi-role `roles[]`.
 */
export function hasSupervisorRole(user?: UserAccount | null): boolean {
  if (!user) return false;
  if (isSupervisorTier(user.role)) return true;
  return Array.isArray(user.roles) && user.roles.some((r) => isSupervisorTier(r));
}

/**
 * Unified mandatory approval routing rule for ALL operational submissions
 * (Field Reports, Elevator Reports, Floor Inspections, Staff Task Completions, Incident Investigations):
 * - Safety Manager (3569 / exclusive manager): auto-approved immediately (`'approved'`).
 * - Supervisor / Lead Supervisor / Deputy Manager / Support: moves directly to Manager Approval (`'pending_manager'`).
 * - Safety Officer / Safety Monitor: MUST NEVER bypass approval or auto-close (`'pending_supervisor'`).
 */
export function resolveSubmissionApprovalStage(
  user?: UserAccount | null,
  isPreviewMode = false
): 'pending_supervisor' | 'pending_manager' | 'approved' {
  if (!user) return 'pending_supervisor';
  if (isExclusiveSafetyManager(user, isPreviewMode)) {
    return 'approved';
  }
  if (
    hasSupervisorRole(user) ||
    isManagerTier(user.role) ||
    isSupportAccount(user)
  ) {
    return 'pending_manager';
  }
  return 'pending_supervisor';
}

/**
 * Strict role-based route guard used for both navigation and direct URL interception.
 * Guarantees that isolated employees cannot open admin/supervision/users/hotel-wide pages.
 */
export function canAccessRouteForUser(
  route: RouteId,
  user?: UserAccount | null
): boolean {
  if (!user) return false;
  if (isSystemAdmin(user)) {
    return MANAGER_ALLOWED_ROUTES.includes(route);
  }
  if (hasSupervisorRole(user)) {
    return SUPERVISOR_ALLOWED_ROUTES.includes(route);
  }
  return EMPLOYEE_ALLOWED_ROUTES.includes(route);
}

const URL_SEGMENT_TO_ROUTE: Record<string, RouteId> = {
  '': 'dashboard',
  dashboard: 'dashboard',
  employee: 'dashboard',
  admin: 'oversight',
  supervision: 'oversight',
  manager: 'oversight',
  oversight: 'oversight',
  users: 'users',
  kpi: 'kpi',
  'final-reports': 'final_reports',
  final_reports: 'final_reports',
  'employee-performance': 'employee_performance',
  employee_performance: 'employee_performance',
  'supervisor-review': 'supervisor_review',
  supervisor_review: 'supervisor_review',
  'supervisor-daily-report': 'supervisor_daily_report',
  supervisor_daily_report: 'supervisor_daily_report',
  'daily-reports': 'supervisor_daily_report',
  'incident-investigation': 'incident_investigation',
  incident_investigation: 'incident_investigation',
  'risk-assessment': 'risk_assessment',
  risk_assessment: 'risk_assessment',
  'active-works': 'active_works',
  active_works: 'active_works',
  'shift-attendance': 'shift_attendance',
  shift_attendance: 'shift_attendance',
  'shift-handover': 'shift_handover',
  shift_handover: 'shift_handover',
  'medical-cases': 'medical_cases',
  medical_cases: 'medical_cases',
  'elevator-reports': 'elevator_reports',
  elevator_reports: 'elevator_reports',
  'reports-archive': 'reports_archive',
  reports_archive: 'reports_archive',
  'admin-minutes': 'admin_minutes',
  admin_minutes: 'admin_minutes',
  inspections: 'inspections',
  tasks: 'tasks',
  reports: 'reports',
  floors: 'floors',
};

/**
 * Resolves a browser URL pathname (or hash path) into a known RouteId for URL route guarding.
 * Returns null if the path is the root `/` or does not match a known route segment.
 */
export function resolveRouteFromPathname(pathname: string): RouteId | null {
  const cleaned = String(pathname || '')
    .replace(/^#/, '')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase();
  if (!cleaned) return null;
  const firstSeg = cleaned.split('/')[0];
  return URL_SEGMENT_TO_ROUTE[firstSeg] ?? null;
}

export function getPathnameForRoute(route: RouteId): string {
  if (route === 'dashboard') return '/';
  return `/${route.replace(/_/g, '-')}`;
}


