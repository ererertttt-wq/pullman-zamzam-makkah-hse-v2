import type {
  AttendanceStatus,
  Language,
  ShiftAttendanceEntry,
  ShiftAttendanceRecord,
  ShiftAttendanceSummary,
  UserAccount,
} from '../types';
import {
  getEmployeeAssignedShift,
  isWithinShiftWindow,
} from './makkahTime';
import { isQaTestAccount, isTechSupport } from './permissions';

export type CanonicalAttendanceStatus =
  | 'auto_present'
  | 'manual_present'
  | 'substitute'
  | 'absent'
  | 'day_off'
  | 'official_leave'
  | 'sick_leave'
  | 'unmarked';

/**
 * Reason presets shown STRICTLY when an employee's status is `absent`.
 * Never shown for `auto_present`, `manual_present`, `day_off`, or `official_leave` / `sick_leave`.
 */
export const ABSENCE_REASON_PRESETS: Array<{
  id: string;
  ar: string;
  en: string;
}> = [
  { id: 'unexcused_absence', ar: 'غياب بدون عذر', en: 'Unexcused Absence' },
  { id: 'excused_absence', ar: 'غياب بعذر مقبول', en: 'Excused Absence' },
  { id: 'emergency_personal', ar: 'ظرف طارئ شخصي', en: 'Personal Emergency' },
  { id: 'external_duty', ar: 'تكليف / مهمة خارجية', en: 'External Assignment' },
  { id: 'late_no_show', ar: 'عدم الحضور للوردية', en: 'Shift No-Show' },
];

/**
 * Resolves any legacy or modern ShiftAttendanceEntry into a canonical status
 * while keeping Weekly Off (`day_off`) and Leave (`official_leave`, `sick_leave`)
 * strictly separate from `absent`.
 */
export function resolveCanonicalAttendanceStatus(
  entry?: Pick<ShiftAttendanceEntry, 'status' | 'verificationMethod'> | null
): CanonicalAttendanceStatus {
  if (!entry || !entry.status || entry.status === 'unmarked') {
    return 'unmarked';
  }
  if (entry.status === 'auto_present') {
    return 'auto_present';
  }
  if (entry.status === 'manual_present') {
    return 'manual_present';
  }
  if (entry.status === 'substitute') {
    return 'substitute';
  }
  if (entry.status === 'present') {
    const method = String(entry.verificationMethod || '');
    return method === 'auto_login' || method === 'auto_code'
      ? 'auto_present'
      : 'manual_present';
  }
  if (entry.status === 'day_off') {
    return 'day_off';
  }
  if (entry.status === 'official_leave') {
    return 'official_leave';
  }
  if (entry.status === 'sick_leave') {
    return 'sick_leave';
  }
  return 'absent';
}

export function isAutoPresentEntry(
  entry?: Pick<ShiftAttendanceEntry, 'status' | 'verificationMethod'> | null
): boolean {
  return resolveCanonicalAttendanceStatus(entry) === 'auto_present';
}

export function isManualPresentEntry(
  entry?: Pick<ShiftAttendanceEntry, 'status' | 'verificationMethod'> | null
): boolean {
  return resolveCanonicalAttendanceStatus(entry) === 'manual_present';
}

export function isSubstituteEntry(
  entry?: Pick<ShiftAttendanceEntry, 'status' | 'verificationMethod'> | null
): boolean {
  return resolveCanonicalAttendanceStatus(entry) === 'substitute';
}

export function isPresentEntry(
  entry?: Pick<ShiftAttendanceEntry, 'status' | 'verificationMethod'> | null
): boolean {
  const canonical = resolveCanonicalAttendanceStatus(entry);
  return canonical === 'auto_present' || canonical === 'manual_present';
}

export function isOnDutyAttendanceEntry(
  entry?: Pick<ShiftAttendanceEntry, 'status' | 'verificationMethod'> | null
): boolean {
  const canonical = resolveCanonicalAttendanceStatus(entry);
  return (
    canonical === 'auto_present' ||
    canonical === 'manual_present' ||
    canonical === 'substitute'
  );
}

export function isAbsentEntry(
  entry?: Pick<ShiftAttendanceEntry, 'status' | 'verificationMethod'> | null
): boolean {
  return resolveCanonicalAttendanceStatus(entry) === 'absent';
}

export function isWeeklyOffEntry(
  entry?: Pick<ShiftAttendanceEntry, 'status' | 'verificationMethod'> | null
): boolean {
  return resolveCanonicalAttendanceStatus(entry) === 'day_off';
}

export function isOnLeaveEntry(
  entry?: Pick<ShiftAttendanceEntry, 'status' | 'verificationMethod'> | null
): boolean {
  const canonical = resolveCanonicalAttendanceStatus(entry);
  return canonical === 'official_leave' || canonical === 'sick_leave';
}

export function isOffOrLeaveEntry(
  entry?: Pick<ShiftAttendanceEntry, 'status' | 'verificationMethod'> | null
): boolean {
  return isWeeklyOffEntry(entry) || isOnLeaveEntry(entry);
}

/**
 * Extracts a human-readable absence reason (strictly for `absent` entries).
 */
export function getEntryReasonText(
  entry: Pick<ShiftAttendanceEntry, 'status' | 'reason' | 'notes'>,
  lang: Language = 'ar'
): string {
  const canonical = resolveCanonicalAttendanceStatus({
    status: entry.status,
  });
  if (
    canonical === 'auto_present' ||
    canonical === 'manual_present' ||
    canonical === 'substitute'
  ) {
    return (entry.notes || entry.reason || '').trim();
  }
  const explicit = (entry.reason || entry.notes || '').trim();
  if (explicit) return explicit;
  if (canonical === 'official_leave') {
    return lang === 'ar' ? 'إجازة / راحة' : 'Leave / Off';
  }
  if (canonical === 'sick_leave') {
    return lang === 'ar' ? 'إجازة مرضية' : 'Sick Leave';
  }
  if (canonical === 'day_off') {
    return lang === 'ar' ? 'إجازة / راحة' : 'Weekly Day Off';
  }
  return '';
}

export function isAttendanceExcludedEntry(
  entry?: Pick<ShiftAttendanceEntry, 'userId' | 'loginId'> | null
): boolean {
  if (!entry) return true;
  const uid = String(entry.userId || '').trim().toLowerCase();
  const lid = String(entry.loginId || '').trim().toLowerCase();
  return (
    uid === '0000' ||
    uid === 'core-sup-0000' ||
    uid === 'support' ||
    lid === '0000' ||
    uid === '9999' ||
    uid === 'core-qa-9999' ||
    uid === 'qa.tester' ||
    lid === '9999'
  );
}

export function computeAttendanceSummary(
  entries: ShiftAttendanceEntry[]
): ShiftAttendanceSummary {
  let autoPresent = 0;
  let manualPresent = 0;
  let substitute = 0;
  let absent = 0;
  let officialLeave = 0;
  let sickLeave = 0;
  let dayOff = 0;

  for (const e of entries) {
    if (!e || e.status === 'unmarked' || isAttendanceExcludedEntry(e)) continue;
    const canonical = resolveCanonicalAttendanceStatus(e);
    if (canonical === 'auto_present') {
      autoPresent += 1;
    } else if (canonical === 'manual_present') {
      manualPresent += 1;
    } else if (canonical === 'substitute') {
      substitute += 1;
    } else if (canonical === 'day_off') {
      dayOff += 1;
    } else if (canonical === 'official_leave') {
      officialLeave += 1;
    } else if (canonical === 'sick_leave') {
      sickLeave += 1;
    } else if (canonical === 'absent') {
      absent += 1;
    }
  }

  const present = autoPresent + manualPresent;
  const markedTotal =
    present + substitute + absent + officialLeave + sickLeave + dayOff;

  return {
    total: markedTotal,
    present,
    substitute,
    autoPresent,
    manualPresent,
    absent,
    officialLeave,
    sickLeave,
    dayOff,
  };
}

export function getCanonicalStatusLabel(
  status: CanonicalAttendanceStatus | AttendanceStatus,
  lang: Language = 'ar',
  verificationMethod?: ShiftAttendanceEntry['verificationMethod']
): string {
  const canonical =
    status === 'auto_present' ||
    status === 'manual_present' ||
    status === 'substitute' ||
    status === 'day_off' ||
    status === 'official_leave' ||
    status === 'sick_leave' ||
    status === 'unmarked'
      ? status
      : resolveCanonicalAttendanceStatus({
          status: status as AttendanceStatus,
          verificationMethod,
        });

  if (canonical === 'auto_present') {
    return lang === 'ar' ? 'حاضر آلي' : 'Auto Present';
  }
  if (canonical === 'manual_present') {
    return lang === 'ar' ? 'حاضر يدوي' : 'Manual Present';
  }
  if (canonical === 'substitute') {
    return lang === 'ar' ? 'بديل' : 'Substitute';
  }
  if (canonical === 'day_off') {
    return lang === 'ar' ? 'إجازة / راحة' : 'Leave / Day Off';
  }
  if (canonical === 'official_leave') {
    return lang === 'ar' ? 'إجازة / راحة' : 'Official Leave';
  }
  if (canonical === 'sick_leave') {
    return lang === 'ar' ? 'إجازة مرضية' : 'Sick Leave';
  }
  if (canonical === 'absent') {
    return lang === 'ar' ? 'غائب' : 'Absent';
  }
  return lang === 'ar' ? 'بانتظار التحضير' : 'Unmarked';
}

export type AttendanceMatchUser = Partial<UserAccount> & {
  employeeId?: string | null;
  code?: string | null;
};

export type AttendanceMatchEntry = Partial<ShiftAttendanceEntry> & {
  employeeId?: string | null;
  code?: string | null;
  name?: string | null;
  nameAr?: string | null;
  nameEn?: string | null;
};

function normalizeAttendanceToken(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[٠١٢٣٤٥٦٧٨٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)))
    .replace(/[۰۱۲۳۴۵۶۷۸۹]/g, (ch) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)))
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function extractNameVariants(rawValues: Array<unknown>): string[] {
  const out = new Set<string>();
  for (const raw of rawValues) {
    const clean = normalizeAttendanceToken(raw);
    if (!clean) continue;
    out.add(clean);
    if (clean.includes('|')) {
      for (const part of clean.split('|')) {
        const sub = part.trim().replace(/\s+/g, ' ');
        if (sub.length >= 2) out.add(sub);
      }
    }
  }
  return Array.from(out);
}

/**
 * Reliably matches a Firestore attendance entry against a user using ANY identifier
 * (`employeeId`, `loginId`, `code`, `id`, `username`) OR trimmed Arabic/English `name`.
 */
export function matchesAttendanceEntryUser(
  entry?: AttendanceMatchEntry | null,
  user?: AttendanceMatchUser | null
): boolean {
  if (!entry || !user) return false;

  const userIds = new Set(
    [user.employeeId, user.loginId, user.code, user.id, user.username]
      .map(normalizeAttendanceToken)
      .filter(Boolean)
  );
  const entryIds = [
    entry.employeeId,
    entry.loginId,
    entry.code,
    entry.userId,
  ]
    .map(normalizeAttendanceToken)
    .filter(Boolean);

  for (const token of entryIds) {
    if (userIds.has(token)) return true;
  }

  const userNames = new Set(
    extractNameVariants([user.name, user.nameAr, user.nameEn])
  );
  if (userNames.size === 0) return false;

  const entryNames = extractNameVariants([
    entry.userName,
    entry.name,
    entry.nameAr,
    entry.nameEn,
  ]);
  for (const nameToken of entryNames) {
    if (userNames.has(nameToken)) return true;
  }

  return false;
}

const CONFIRMED_ATTENDANCE_STATUSES = new Set<string>([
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
  'day_off',
  'off',
  'rest',
  'راحة',
  'راحة أسبوعية',
  'إجازة / راحة',
  'leave',
  'official_leave',
  'sick_leave',
  'إجازة',
  'إجازة رسمية',
  'إجازة مرضية',
]);

/**
 * Returns `true` ONLY when an attendance status represents a confirmed status for today:
 * - Present (`حاضر` / `Present` / `auto_present` / `manual_present`)
 * - Substitute (`بديل` / `substitute`)
 * - Late (`متأخر` / `Late`)
 * - Weekly Off / Leave (`إجازة / راحة` / `day_off` / `official_leave` / `sick_leave`)
 *
 * Returns `false` for `unmarked`, `absent`, or missing statuses.
 */
export function isConfirmedAttendanceStatus(status?: string | null): boolean {
  const clean = normalizeAttendanceToken(status);
  if (!clean) return false;
  return CONFIRMED_ATTENDANCE_STATUSES.has(clean);
}

/**
 * Checks whether `user` already has a confirmed attendance status (`Present`, `Substitute`, `Off`, `Leave`)
 * strictly in their own assigned shift (when assigned) for today's (`todayDate`, `YYYY-MM-DD` in `Asia/Riyadh`)
 * shift attendance sheets, preventing cross-shift interference.
 */
export function hasConfirmedAttendanceForToday(
  shiftAttendances: ShiftAttendanceRecord[] | null | undefined,
  user: AttendanceMatchUser | null | undefined,
  todayDate: string,
  alternateTodayDate?: string
): boolean {
  if (!user || !Array.isArray(shiftAttendances) || shiftAttendances.length === 0) {
    return false;
  }
  const validDates = new Set(
    [todayDate, alternateTodayDate].map((d) => (d || '').trim()).filter(Boolean)
  );
  if (validDates.size === 0) return false;
  const assignedShift = user.assignedShift || user.defaultShift || null;

  return shiftAttendances.some((rec) => {
    const recDate = String(rec?.date || '').trim();
    if (!validDates.has(recDate)) return false;
    // Strictly isolate to the employee's own assigned shift when defined
    if (assignedShift && rec.shift !== assignedShift) return false;
    return (rec.entries || []).some(
      (entry) =>
        matchesAttendanceEntryUser(entry, user) &&
        isConfirmedAttendanceStatus(entry.status)
    );
  });
}

export function buildAttendancePromptKey(
  userId: string,
  todayDate: string
): string {
  return `${normalizeAttendanceToken(userId)}__${todayDate.trim()}`;
}

/**
 * Exact post-login Shift Attendance prompt evaluator:
 * 1. Waits until live Firestore attendance sync has finished (`attendanceLoaded === true`).
 * 2. Excludes ONLY Technical Support (`isTechSupport(currentUser)` — account `0000` / `الدعم الفني`)
 *    and Role Preview mode (`isPreviewMode`).
 * 3. Uses React-state per-session tracking (`handledSessionKeys[userId + todayDate]`) — never stale localStorage.
 * 4. Returns `true` if the user does NOT already have a confirmed attendance status for today
 *    (`حاضر` / `Present`, `متأخر` / `Late`, `راحة أسبوعية` / `Off`, or `إجازة` / `Leave`).
 */
export function shouldPromptAttendance(params: {
  currentUser: AttendanceMatchUser | null | undefined;
  isPreviewMode: boolean;
  attendanceLoaded: boolean;
  shiftAttendances: ShiftAttendanceRecord[] | null | undefined;
  todayDate: string;
  alternateTodayDate?: string;
  handledSessionKeys: Record<string, 'skipped' | 'checked_in'>;
  now?: Date;
}): boolean {
  const {
    currentUser,
    isPreviewMode,
    attendanceLoaded,
    shiftAttendances,
    todayDate,
    alternateTodayDate,
    handledSessionKeys,
    now = new Date(),
  } = params;

  if (!currentUser || isPreviewMode) return false;
  if (String(currentUser.id || '').startsWith('preview-')) return false;
  if (isTechSupport(currentUser) || isQaTestAccount(currentUser)) return false;
  if (!attendanceLoaded) return false;

  const userKey = currentUser.id || currentUser.loginId || currentUser.employeeId || '';
  if (!userKey) return false;

  // Strict 9-hour shift window guardrail: never trigger auto-attendance outside the employee's assigned shift window
  const assignedShift = getEmployeeAssignedShift(currentUser);
  if (!isWithinShiftWindow(now, assignedShift)) {
    return false;
  }

  const promptKey = buildAttendancePromptKey(userKey, todayDate);
  if (handledSessionKeys[promptKey]) {
    return false;
  }

  const alreadyConfirmed = hasConfirmedAttendanceForToday(
    shiftAttendances,
    currentUser,
    todayDate,
    alternateTodayDate
  );

  return !alreadyConfirmed;
}

