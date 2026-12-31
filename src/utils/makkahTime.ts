import type { ShiftType, UserAccount, WeekdayKey } from '../types';

export const MAKKAH_TIMEZONE = 'Asia/Riyadh';

/**
 * Morning handover cutoff hour in Makkah (`Asia/Riyadh`) local time.
 * Night shifts begin at 23:00 and continue past midnight until 07:00.
 * Any timestamp between 00:00 and 06:59 Makkah time remains linked to
 * the previous calendar day's operational shift date (`shiftStartDate`).
 */
export const NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR = 7;

export interface ShiftScheduleDefinition {
  id: ShiftType;
  key: 'MORNING' | 'EVENING' | 'NIGHT';
  name: string;
  nameEn: string;
  startHour: number;
  startMinute: number;
  endHour: number; // 24 for 00:00 (midnight)
  from: string;
  to: string;
  hoursLabel: string;
}

/**
 * Official unified 8-hour Pullman Zamzam Makkah shift schedule (Asia/Riyadh):
 * - MORNING: 07:00 – 15:00 (7:00 ص إلى 3:00 م)
 * - EVENING: 15:00 – 23:00 (3:00 م إلى 11:00 م)
 * - NIGHT:   23:00 – 07:00 (11:00 م إلى 7:00 ص اليوم التالي)
 */
export const SHIFT_SCHEDULE: Record<
  'MORNING' | 'EVENING' | 'NIGHT',
  ShiftScheduleDefinition
> = {
  MORNING: {
    id: 'morning',
    key: 'MORNING',
    name: 'الوردية الصباحية',
    nameEn: 'Morning Shift',
    startHour: 7,
    startMinute: 0,
    endHour: 15,
    from: '07:00',
    to: '15:00',
    hoursLabel: '07:00 - 15:00',
  },
  EVENING: {
    id: 'evening',
    key: 'EVENING',
    name: 'الوردية المسائية',
    nameEn: 'Evening Shift',
    startHour: 15,
    startMinute: 0,
    endHour: 23,
    from: '15:00',
    to: '23:00',
    hoursLabel: '15:00 - 23:00',
  },
  NIGHT: {
    id: 'night',
    key: 'NIGHT',
    name: 'الوردية الليلية',
    nameEn: 'Night Shift',
    startHour: 23,
    startMinute: 0,
    endHour: 7,
    from: '23:00',
    to: '07:00',
    hoursLabel: '23:00 - 07:00',
  },
};

export const SHIFT_SCHEDULE_BY_TYPE: Record<ShiftType, ShiftScheduleDefinition> = {
  morning: SHIFT_SCHEDULE.MORNING,
  evening: SHIFT_SCHEDULE.EVENING,
  night: SHIFT_SCHEDULE.NIGHT,
};

export function normalizeShiftType(
  raw?: string | null
): ShiftType | null {
  if (!raw) return null;
  const clean = String(raw).trim().toLowerCase();
  if (clean === 'morning' || clean === 'الصباحية' || clean === 'الوردية الصباحية') {
    return 'morning';
  }
  if (clean === 'evening' || clean === 'المسائية' || clean === 'الوردية المسائية') {
    return 'evening';
  }
  if (clean === 'night' || clean === 'الليلية' || clean === 'الوردية الليلية') {
    return 'night';
  }
  return null;
}

/**
 * Matches an employee strictly to their assigned shift without cross-shift overlap.
 * Defaults to `'morning'` only if the employee has no assigned or default shift configured.
 */
export function getEmployeeAssignedShift(
  employee?: Pick<UserAccount, 'assignedShift' | 'defaultShift'> | null
): ShiftType {
  const explicit =
    normalizeShiftType(employee?.assignedShift) ||
    normalizeShiftType(employee?.defaultShift);
  return explicit || 'morning';
}

/**
 * Verifies whether `nowDate` (evaluated strictly in Makkah `Asia/Riyadh` timezone)
 * falls within the valid auto-attendance window for `assignedShift`:
 * `[shiftStart - 120 minutes, shiftEnd + 60 minutes]`.
 *
 * - Morning (`07:00 – 15:00`): `05:00` through `16:00`
 * - Evening (`15:00 – 23:00`): `13:00` through `23:59` (and `00:00` +60m grace)
 * - Night   (`23:00 – 07:00`): `21:00` through `23:59` OR `00:00` through `08:00`
 */
export function isWithinShiftWindow(
  nowDate: Date = new Date(),
  assignedShift: ShiftType | 'MORNING' | 'EVENING' | 'NIGHT'
): boolean {
  const shiftType = normalizeShiftType(assignedShift) || 'morning';
  const schedule = SHIFT_SCHEDULE_BY_TYPE[shiftType];
  const { hour, minute } = getMakkahDateParts(nowDate);
  const currentTimeInMinutes = hour * 60 + minute;

  const startMinutes = schedule.startHour * 60 + schedule.startMinute;
  const endMinutes = schedule.endHour * 60;

  // Overnight Night Shift (23:00 -> 07:00): valid from 21:00 (23:00 - 120m) through 08:00 (07:00 + 60m)
  if (shiftType === 'night') {
    if (currentTimeInMinutes < 12 * 60) {
      return currentTimeInMinutes <= endMinutes + 60;
    }
    return currentTimeInMinutes >= startMinutes - 120;
  }

  // Evening Shift (15:00 -> 23:00): valid from 13:00 (15:00 - 120m) through 00:00 (23:00 + 60m)
  if (shiftType === 'evening') {
    if (currentTimeInMinutes === 0) {
      return true;
    }
    return currentTimeInMinutes >= startMinutes - 120;
  }

  // Morning Shift (07:00 -> 15:00): valid from 05:00 (07:00 - 120m) through 16:00 (15:00 + 60m)
  return (
    currentTimeInMinutes >= startMinutes - 120 &&
    currentTimeInMinutes <= endMinutes + 60
  );
}

export interface AutoAttendanceResult {
  employeeId: string;
  status: 'حاضر';
  canonicalStatus: 'auto_present';
  shift: ShiftType;
  shiftFrom: string;
  shiftTo: string;
  operationalDate: string;
  checkInTime: string;
  checkInTimeLabel: string;
  verified: true;
}

/**
 * Executes strict auto-attendance validation for an employee without altering existing records.
 * Returns `null` if `checkInDate` (in Makkah `Asia/Riyadh` time) falls outside the employee's
 * assigned 9-hour shift window (`-120 min` before start to `+60 min` after end).
 */
export function processAutoAttendance(
  employee: Pick<UserAccount, 'id' | 'assignedShift' | 'defaultShift'>,
  checkInDate: Date = new Date()
): AutoAttendanceResult | null {
  const assignedShift = getEmployeeAssignedShift(employee);

  if (!isWithinShiftWindow(checkInDate, assignedShift)) {
    return null;
  }

  const schedule = SHIFT_SCHEDULE_BY_TYPE[assignedShift];
  return {
    employeeId: employee.id,
    status: 'حاضر',
    canonicalStatus: 'auto_present',
    shift: assignedShift,
    shiftFrom: schedule.from,
    shiftTo: schedule.to,
    operationalDate: getOperationalDateForShift(assignedShift, checkInDate),
    checkInTime: checkInDate.toISOString(),
    checkInTimeLabel: getMakkahCurrentHHMM(checkInDate),
    verified: true,
  };
}

export interface MakkahDateParts {
  year: string;
  month: string;
  day: string;
  hour: number;
  minute: number;
  isoDate: string;
  hhmm: string;
}

export function getMakkahDateParts(now: Date = new Date()): MakkahDateParts {
  const safeDate = Number.isNaN(now.getTime()) ? new Date() : now;
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: MAKKAH_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const parts = formatter.formatToParts(safeDate);
    const get = (type: string) =>
      parts.find((p) => p.type === type)?.value || '';
    const year = get('year') || String(safeDate.getUTCFullYear());
    const month = get('month').padStart(2, '0');
    const day = get('day').padStart(2, '0');
    const rawHour = Number.parseInt(get('hour'), 10);
    const hour = Number.isFinite(rawHour)
      ? rawHour % 24
      : (safeDate.getUTCHours() + 3) % 24;
    const rawMin = Number.parseInt(get('minute'), 10);
    const minute = Number.isFinite(rawMin) ? rawMin : safeDate.getUTCMinutes();
    return {
      year,
      month,
      day,
      hour,
      minute,
      isoDate: `${year}-${month}-${day}`,
      hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    };
  } catch {
    // Asia/Riyadh is fixed UTC+3 with no DST
    const d = new Date(safeDate.getTime() + 3 * 60 * 60 * 1000);
    const year = String(d.getUTCFullYear());
    const month = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    const hour = d.getUTCHours();
    const minute = d.getUTCMinutes();
    return {
      year,
      month,
      day,
      hour,
      minute,
      isoDate: `${year}-${month}-${day}`,
      hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    };
  }
}

/**
 * Returns the operational shift date (`YYYY-MM-DD`) in Makkah (`Asia/Riyadh`) timezone.
 * Applies the night shift cutoff rule: between 00:00 and 06:59 Makkah time,
 * the active night shift stays linked to the prior day's operational date
 * until the 07:00 morning handover cutoff.
 */
export function getOperationalShiftDate(now: Date = new Date()): string {
  const parts = getMakkahDateParts(now);
  if (parts.hour < NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR) {
    const previousDay = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    return getMakkahDateParts(previousDay).isoDate;
  }
  return parts.isoDate;
}

export function getMakkahTodayDateStr(now: Date = new Date()): string {
  return getMakkahDateParts(now).isoDate;
}

/**
 * Returns the canonical operational shift date (`YYYY-MM-DD`) in Makkah (`Asia/Riyadh`)
 * for a given shift:
 * - Night Shift (`23:00 – 08:00`): any time from `00:00` until `09:00` (end + 60m grace)
 *   remains anchored to the shift start date (previous calendar day) so the roster never splits at midnight.
 * - Evening Shift (`15:00 – 00:00`): any time between `00:00` and `01:00` (+60m grace)
 *   remains anchored to the previous calendar day when the evening shift started.
 * - Morning Shift (`08:00 – 17:00`): uses the current calendar date (`06:00`–`23:59`).
 */
export function getOperationalDateForShift(
  shift: ShiftType,
  now: Date = new Date()
): string {
  const parts = getMakkahDateParts(now);
  if (shift === 'night') {
    // 00:00 through 09:00 stays anchored to yesterday's night shift start date
    if (parts.hour < NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR + 1 || (parts.hour === NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR + 1 && parts.minute === 0)) {
      const previousDay = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      return getMakkahDateParts(previousDay).isoDate;
    }
    return parts.isoDate;
  }
  if (shift === 'evening') {
    // Post-midnight grace window (00:00 – 01:00) stays anchored to the evening shift's start date
    if (parts.hour === 0 || (parts.hour === 1 && parts.minute === 0)) {
      const previousDay = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      return getMakkahDateParts(previousDay).isoDate;
    }
    return parts.isoDate;
  }
  // Morning shift starts at 08:00 (auto check-in from 06:00) -> always uses the current calendar date
  return parts.isoDate;
}

export function getMakkahCurrentHHMM(now: Date = new Date()): string {
  return getMakkahDateParts(now).hhmm;
}

/**
 * Detects the active operational shift using Makkah (`Asia/Riyadh`) time:
 * - Morning Shift: 07:00 – 14:59
 * - Evening Shift: 15:00 – 22:59
 * - Night Shift:   23:00 – 06:59 (anchored to shiftStartDate until 07:00 cutoff)
 */
export function detectActiveShift(now: Date = new Date()): ShiftType {
  const { hour } = getMakkahDateParts(now);
  if (hour >= NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR && hour < 15) return 'morning';
  if (hour >= 15 && hour < 23) return 'evening';
  return 'night';
}

/**
 * Formats an ISO timestamp strictly in Makkah (`Asia/Riyadh`) timezone.
 * Returns `YYYY-MM-DD HH:mm` (or `HH:mm` when `includeDate` is false).
 */
export function formatMakkahTimestamp(
  iso?: string | null,
  includeDate = true
): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return String(iso).slice(0, 16).replace('T', ' ');
  }
  const parts = getMakkahDateParts(parsed);
  return includeDate ? `${parts.isoDate} ${parts.hhmm}` : parts.hhmm;
}

export function getMakkahShiftLabelAr(shift: ShiftType): string {
  if (shift === 'morning') return 'الصباحية';
  if (shift === 'evening') return 'المسائية';
  return 'الليلية';
}

export function getMakkahShiftLabelEn(shift: ShiftType): string {
  if (shift === 'morning') return 'Morning';
  if (shift === 'evening') return 'Evening';
  return 'Night';
}

/**
 * Formats an ISO timestamp strictly in Makkah (`Asia/Riyadh`) timezone with its
 * corresponding shift label, e.g. `2026-05-10 · 08:12 (الصباحية)`.
 */
export function formatMakkahDateTimeWithShift(
  iso?: string | null,
  lang: 'ar' | 'en' = 'ar'
): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return formatMakkahTimestamp(iso, true);
  }
  const parts = getMakkahDateParts(parsed);
  const shift = detectActiveShift(parsed);
  const shiftLabel =
    lang === 'ar'
      ? getMakkahShiftLabelAr(shift)
      : getMakkahShiftLabelEn(shift);
  return `${parts.isoDate} · ${parts.hhmm} (${shiftLabel})`;
}

/**
 * Formats explicit Makkah date (`YYYY-MM-DD`) and time (`HH:mm`) fields with
 * the corresponding Makkah shift label, falling back to an ISO timestamp in `Asia/Riyadh`.
 */
export function formatMakkahDateAndTimeWithShift(
  dateStr?: string | null,
  timeStr?: string | null,
  fallbackIso?: string | null,
  lang: 'ar' | 'en' = 'ar'
): string {
  const cleanDate = (dateStr || '').trim();
  const cleanTime = (timeStr || '').trim();
  const timeMatch = /^(\d{1,2}):(\d{2})/.exec(cleanTime);
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) && timeMatch) {
    const hour = Number.parseInt(timeMatch[1], 10);
    const hhmm = `${String(hour).padStart(2, '0')}:${timeMatch[2]}`;
    const shift: ShiftType =
      hour >= NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR && hour < 15
        ? 'morning'
        : hour >= 15 && hour < 23
          ? 'evening'
          : 'night';
    const shiftLabel =
      lang === 'ar'
        ? getMakkahShiftLabelAr(shift)
        : getMakkahShiftLabelEn(shift);
    return `${cleanDate} · ${hhmm} (${shiftLabel})`;
  }
  if (fallbackIso) {
    return formatMakkahDateTimeWithShift(fallbackIso, lang);
  }
  const joined = [cleanDate, cleanTime].filter(Boolean).join(' · ');
  return joined || '—';
}

/**
 * Returns the 4-digit year in Makkah (`Asia/Riyadh`) timezone (e.g., `"2026"`).
 */
export function getMakkahCurrentYear(now: Date = new Date()): string {
  return getMakkahDateParts(now).year;
}

/**
 * Returns yesterday's operational date (`YYYY-MM-DD`) in Makkah (`Asia/Riyadh`) timezone.
 * Useful for instant access to the previous day's consolidated daily operations report.
 */
export function getMakkahYesterdayIsoDate(now: Date = new Date()): string {
  const operationalToday = getOperationalShiftDate(now);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(operationalToday);
  if (!match) {
    return getMakkahDateParts(new Date(now.getTime() - 24 * 60 * 60 * 1000)).isoDate;
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const prevUtc = new Date(Date.UTC(y, m - 1, d - 1, 12, 0, 0));
  const py = String(prevUtc.getUTCFullYear());
  const pm = String(prevUtc.getUTCMonth() + 1).padStart(2, '0');
  const pd = String(prevUtc.getUTCDate()).padStart(2, '0');
  return `${py}-${pm}-${pd}`;
}

/**
 * Checks whether the morning handover cutoff (`07:00` AM `Asia/Riyadh` on the day AFTER
 * `operationalDateIso`) has been reached or passed.
 * Because `Asia/Riyadh` is fixed UTC+3 (no DST), `07:00` Makkah equals `04:00` UTC.
 */
export function hasPassedMakkahMorningCutoff(
  operationalDateIso: string,
  now: Date = new Date()
): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((operationalDateIso || '').trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const cutoffUtcMs = Date.UTC(
    year,
    month - 1,
    day + 1,
    NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR - 3,
    0,
    0,
    0
  );
  return now.getTime() >= cutoffUtcMs;
}

export const WEEKDAY_OPTIONS: Array<{
  key: WeekdayKey;
  ar: string;
  en: string;
  jsDay: number;
}> = [
  { key: 'saturday', ar: 'السبت', en: 'Saturday', jsDay: 6 },
  { key: 'sunday', ar: 'الأحد', en: 'Sunday', jsDay: 0 },
  { key: 'monday', ar: 'الاثنين', en: 'Monday', jsDay: 1 },
  { key: 'tuesday', ar: 'الثلاثاء', en: 'Tuesday', jsDay: 2 },
  { key: 'wednesday', ar: 'الأربعاء', en: 'Wednesday', jsDay: 3 },
  { key: 'thursday', ar: 'الخميس', en: 'Thursday', jsDay: 4 },
  { key: 'friday', ar: 'الجمعة', en: 'Friday', jsDay: 5 },
];

const JS_DAY_TO_WEEKDAY_KEY: Record<number, WeekdayKey> = {
  0: 'sunday',
  1: 'monday',
  2: 'tuesday',
  3: 'wednesday',
  4: 'thursday',
  5: 'friday',
  6: 'saturday',
};

export function getWeekdayLabelAr(key: WeekdayKey): string {
  return WEEKDAY_OPTIONS.find((d) => d.key === key)?.ar || key;
}

/**
 * Returns the Makkah (`Asia/Riyadh`) weekday key for an operational ISO date (`YYYY-MM-DD`).
 */
export function getMakkahWeekdayKey(
  operationalDateIso?: string,
  now: Date = new Date()
): WeekdayKey {
  const targetDate = operationalDateIso || getOperationalShiftDate(now);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(targetDate.trim());
  if (match) {
    const utcNoon = new Date(
      Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0)
    );
    return JS_DAY_TO_WEEKDAY_KEY[utcNoon.getUTCDay()] || 'saturday';
  }
  const parts = getMakkahDateParts(now);
  const utcNoon = new Date(
    Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 12, 0, 0)
  );
  return JS_DAY_TO_WEEKDAY_KEY[utcNoon.getUTCDay()] || 'saturday';
}

const ARABIC_TO_WEEKDAY_KEY: Record<string, WeekdayKey> = {
  السبت: 'saturday',
  سبت: 'saturday',
  الأحد: 'sunday',
  الاحد: 'sunday',
  أحد: 'sunday',
  احد: 'sunday',
  الاثنين: 'monday',
  الإثنين: 'monday',
  اثنين: 'monday',
  الثلاثاء: 'tuesday',
  ثلاثاء: 'tuesday',
  الأربعاء: 'wednesday',
  الاربعاء: 'wednesday',
  أربعاء: 'wednesday',
  اربعاء: 'wednesday',
  الخميس: 'thursday',
  خميس: 'thursday',
  الجمعة: 'friday',
  الجمعه: 'friday',
  جمعة: 'friday',
  جمعه: 'friday',
};

const VALID_WEEKDAY_KEYS = new Set<WeekdayKey>([
  'saturday',
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
]);

/**
 * Normalizes an array of weekly rest day keys or Arabic names into up to 2 unique canonical WeekdayKey values.
 */
export function normalizeWeeklyRestDays(raw: unknown): WeekdayKey[] {
  if (!Array.isArray(raw)) return [];
  const out: WeekdayKey[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    const lower = trimmed.toLowerCase() as WeekdayKey;
    const resolved = VALID_WEEKDAY_KEYS.has(lower)
      ? lower
      : ARABIC_TO_WEEKDAY_KEY[trimmed];
    if (resolved && !out.includes(resolved)) {
      out.push(resolved);
      if (out.length >= 2) break;
    }
  }
  return out;
}

/**
 * Returns true if the given operational Makkah date matches one of the employee's saved weekly rest days.
 */
export function isEmployeeOnWeeklyRestDay(
  user?: Pick<UserAccount, 'weeklyRestDays'> | null,
  operationalDateIso?: string,
  now: Date = new Date()
): boolean {
  if (!user) return false;
  const restDays = normalizeWeeklyRestDays(user.weeklyRestDays);
  if (restDays.length === 0) {
    return false;
  }
  const dayKey = getMakkahWeekdayKey(operationalDateIso, now);
  return restDays.includes(dayKey);
}

/**
 * Night-Shift Exit Guardrail:
 * Returns true when an employee's assigned shift is `night` (23:00 - 08:00)
 * AND the current Makkah (`Asia/Riyadh`) local time is between 08:00 and 09:30 AM
 * (during post-night-shift handover/exit).
 */
export function isNightShiftExitWindow(
  user?: Pick<UserAccount, 'assignedShift'> | null,
  now: Date = new Date()
): boolean {
  if (!user || user.assignedShift !== 'night') return false;
  const { hour, minute } = getMakkahDateParts(now);
  const minutesOfDay = hour * 60 + minute;
  return minutesOfDay >= 8 * 60 && minutesOfDay <= 9 * 60 + 30;
}

/**
 * Returns the unified standard 8-hour shift window (`from`, `to`) from `SHIFT_SCHEDULE`:
 * - Morning Shift: 07:00 – 15:00
 * - Evening Shift: 15:00 – 23:00
 * - Night Shift:   23:00 – 07:00
 */
export function getStandardShiftWindow(shift: ShiftType): {
  from: string;
  to: string;
} {
  const def = SHIFT_SCHEDULE_BY_TYPE[shift] || SHIFT_SCHEDULE.MORNING;
  return { from: def.from, to: def.to };
}

/**
 * Normalizes stale legacy saved shift hours (e.g., `15:00 - 00:00`, `08:00 - 17:00`, `23:00 - 08:00`)
 * to the official unified shift windows at render time without mutating stored Firestore records.
 */
export function resolveUnifiedDisplayShiftHours(
  shift?: ShiftType,
  shiftFrom?: string,
  shiftTo?: string
): { from: string; to: string } {
  const resolvedShift: ShiftType = shift || 'morning';
  const std = getStandardShiftWindow(resolvedShift);
  const rawFrom = String(shiftFrom || '').trim();
  const rawTo = String(shiftTo || '').trim();

  if (!rawFrom && !rawTo) return std;
  if (
    resolvedShift === 'evening' &&
    (rawTo === '00:00' || rawTo === '24:00' || (rawFrom === '15:00' && !rawTo))
  ) {
    return { from: '15:00', to: '23:00' };
  }
  if (
    resolvedShift === 'morning' &&
    rawFrom === '08:00' &&
    (rawTo === '17:00' || !rawTo)
  ) {
    return { from: '07:00', to: '15:00' };
  }
  if (
    resolvedShift === 'night' &&
    rawFrom === '23:00' &&
    (rawTo === '08:00' || !rawTo)
  ) {
    return { from: '23:00', to: '07:00' };
  }
  return { from: rawFrom || std.from, to: rawTo || std.to };
}


