import {
  AlertCircle,
  ArrowLeftRight,
  Calendar,
  CalendarCheck2,
  CalendarOff,
  Check,
  Clock,
  Download,
  Eye,
  FileText,
  History,
  Lock,
  MessageCircle,
  Moon,
  Palmtree,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck,
  Stethoscope,
  Sun,
  Sunset,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SuperAdminRecordActions } from '../components/SuperAdminRecordActions';
import { UnifiedPngShareModal } from '../components/UnifiedPngShareModal';
import { getLocalizedUserName, getRoleLabel, getShiftLabel } from '../i18n';
import type {
  Language,
  ShiftAttendanceEntry,
  ShiftAttendanceRecord,
  ShiftType,
  UserAccount,
} from '../types';
import {
  ABSENCE_REASON_PRESETS,
  type CanonicalAttendanceStatus,
  computeAttendanceSummary,
  getEntryReasonText,
  isOffOrLeaveEntry,
  isOnDutyAttendanceEntry,
  resolveCanonicalAttendanceStatus,
} from '../utils/attendanceHelpers';
import {
  canEditEmployeeShiftSchedule,
  canEditOrDeleteShiftRosterEntry,
  canManageShiftRoster,
  canUnlockApprovedRecord,
  getShiftAttendanceEligibleUsers,
  isExcludedFromShiftAttendance,
  isRecordLockedAfterApproval,
} from '../utils/permissions';
import { generateShiftAttendanceCardBlob } from '../utils/pullmanCardEngine';
import {
  detectActiveShift,
  formatMakkahTimestamp,
  getMakkahCurrentHHMM,
  getMakkahDateParts,
  getOperationalDateForShift,
  getOperationalShiftDate,
  getStandardShiftWindow,
  isEmployeeOnWeeklyRestDay,
  MAKKAH_TIMEZONE,
  NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR,
} from '../utils/makkahTime';
import {
  buildAutoArabicShiftSummary,
  buildShiftAttendanceWhatsAppText,
  computeWholeHourCheckout,
  getDefaultShiftHours,
  normalizeWholeHour,
  resolveDynamicShiftSummaryNotes,
  WHOLE_HOUR_OPTIONS,
} from '../utils/whatsappTemplates';

export {
  detectActiveShift,
  formatMakkahTimestamp,
  getMakkahCurrentHHMM,
  getMakkahDateParts,
  getOperationalShiftDate,
  MAKKAH_TIMEZONE,
  NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR,
};

interface ShiftAttendanceViewProps {
  lang: Language;
  currentUser: UserAccount;
  users: UserAccount[];
  shiftAttendances: ShiftAttendanceRecord[];
  onSubmitShiftAttendance: (
    record: ShiftAttendanceRecord,
    options?: { silent?: boolean }
  ) => void | Promise<void>;
  onDeleteOfficerFromRoster?: (
    date: string,
    shift: ShiftType,
    entry: ShiftAttendanceEntry
  ) => Promise<boolean> | boolean;
  onTransferOfficerShift?: (
    date: string,
    fromShift: ShiftType,
    toShift: ShiftType,
    entry: ShiftAttendanceEntry
  ) => Promise<boolean> | boolean;
  onApproveAndLockAttendance?: (record: ShiftAttendanceRecord) => void;
  onUnlockAttendance?: (record: ShiftAttendanceRecord) => void;
  onToast?: (msg: string, variant: 'success' | 'info' | 'warning') => void;
  canManageRecords?: boolean;
  onAdminEditAttendance?: (record: ShiftAttendanceRecord) => void;
  onAdminDeleteAttendance?: (record: ShiftAttendanceRecord) => void;
  onPrintAttendance?: (record: ShiftAttendanceRecord) => void;
}

const SHIFT_TABS: Array<{
  id: ShiftType;
  arTitle: string;
  enTitle: string;
  hoursLabel: string;
  icon: typeof Sun;
}> = [
  {
    id: 'morning',
    arTitle: 'الوردية الصباحية',
    enTitle: 'Morning Shift',
    hoursLabel: '08:00 - 17:00',
    icon: Sun,
  },
  {
    id: 'evening',
    arTitle: 'الوردية المسائية',
    enTitle: 'Evening Shift',
    hoursLabel: '15:00 - 00:00',
    icon: Sunset,
  },
  {
    id: 'night',
    arTitle: 'الوردية الليلية',
    enTitle: 'Night Shift',
    hoursLabel: '23:00 - 08:00',
    icon: Moon,
  },
];

/**
 * Returns the current operational shift date (`YYYY-MM-DD`) in Makkah (`Asia/Riyadh`) timezone,
 * applying the night shift cutoff rule (00:00–06:59 stays linked to the prior operational date
 * until the 07:00 morning handover cutoff).
 */
export function getLocalTodayIsoDate(now: Date = new Date()): string {
  return getOperationalShiftDate(now);
}

/**
 * Deterministic Firestore document ID for a shift attendance roster:
 * `ATT-YYYYMMDD-{shiftType}` (e.g. `ATT-20261215-night`).
 */
export function buildShiftAttendanceDocId(
  date: string,
  shift: ShiftType
): string {
  const compactDate = String(date || '').trim().replace(/-/g, '');
  return `ATT-${compactDate}-${shift}`;
}

function isExcludedEntry(
  entry: ShiftAttendanceEntry,
  users: UserAccount[]
): boolean {
  const token = (entry.userId || '').trim().toLowerCase();
  const loginToken = (entry.loginId || '').trim().toLowerCase();
  if (
    token === '0000' ||
    token === 'core-sup-0000' ||
    token === 'support' ||
    loginToken === '0000' ||
    token === '9999' ||
    token === 'core-qa-9999' ||
    token === 'qa.tester' ||
    loginToken === '9999'
  ) {
    return true;
  }
  const matched = users.find(
    (u) =>
      u.id === entry.userId ||
      u.loginId === entry.userId ||
      (entry.loginId && u.loginId === entry.loginId)
  );
  return matched ? isExcludedFromShiftAttendance(matched) : false;
}

function getCurrentHHMM(): string {
  return getMakkahCurrentHHMM();
}

function isNonDutyStatus(status: CanonicalAttendanceStatus): boolean {
  return (
    status === 'absent' ||
    status === 'official_leave' ||
    status === 'sick_leave' ||
    status === 'day_off'
  );
}

function renderStatusBadge(status: CanonicalAttendanceStatus, lang: Language) {
  if (status === 'auto_present') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#4ADE80] text-[#3B443B] border border-[#22C55E] text-[11px] font-extrabold whitespace-nowrap">
        <ShieldCheck className="w-3.5 h-3.5 text-[#3B443B] shrink-0" />
        <span>{lang === 'ar' ? 'حاضر آلي' : 'Auto Present'}</span>
      </span>
    );
  }
  if (status === 'manual_present') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] text-[11px] font-extrabold whitespace-nowrap">
        <UserCheck className="w-3.5 h-3.5 text-[#166534] shrink-0" />
        <span>{lang === 'ar' ? 'حاضر يدوي' : 'Manual Present'}</span>
      </span>
    );
  }
  if (status === 'substitute') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#DBEAFE] text-[#1E40AF] border border-[#93C5FD] text-[11px] font-extrabold whitespace-nowrap">
        <ArrowLeftRight className="w-3.5 h-3.5 text-[#1E40AF] shrink-0" />
        <span>{lang === 'ar' ? 'بديل' : 'Substitute'}</span>
      </span>
    );
  }
  if (status === 'absent') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] text-[11px] font-extrabold whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 text-[#991B1B] shrink-0" />
        <span>{lang === 'ar' ? 'غائب' : 'Absent'}</span>
      </span>
    );
  }
  if (status === 'sick_leave') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D] text-[11px] font-extrabold whitespace-nowrap">
        <Stethoscope className="w-3.5 h-3.5 text-[#92400E] shrink-0" />
        <span>{lang === 'ar' ? 'إجازة مرضية' : 'Sick Leave'}</span>
      </span>
    );
  }
  if (status === 'day_off' || status === 'official_leave') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF2EE] text-[#3B443B] border border-[#C6D2C6] text-[11px] font-extrabold whitespace-nowrap">
        <Palmtree className="w-3.5 h-3.5 text-[#3B443B] shrink-0" />
        <span>{lang === 'ar' ? 'إجازة / راحة' : 'Leave / Off'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F6F4] text-[#4B5563] border border-[#D8DFD8] text-[11px] font-bold whitespace-nowrap">
      <Clock className="w-3.5 h-3.5 text-[#4B5563] shrink-0" />
      <span>{lang === 'ar' ? 'بانتظار التحضير' : 'Unmarked'}</span>
    </span>
  );
}

export function ShiftAttendanceView({
  lang,
  currentUser,
  users,
  shiftAttendances,
  onSubmitShiftAttendance,
  onDeleteOfficerFromRoster,
  onTransferOfficerShift,
  onApproveAndLockAttendance,
  onUnlockAttendance,
  onToast,
  canManageRecords = false,
  onAdminEditAttendance,
  onAdminDeleteAttendance,
  onPrintAttendance,
}: ShiftAttendanceViewProps) {
  const isAr = lang === 'ar';
  const hasRosterAccess = canManageShiftRoster(currentUser);
  const canUnlockRoster = canUnlockApprovedRecord(currentUser);
  const [selectedShift, setSelectedShift] = useState<ShiftType>(detectActiveShift);
  const operationalTodayForShift = getOperationalDateForShift(selectedShift);
  const [customEditDate, setCustomEditDate] = useState<string | null>(null);
  const todayDate = customEditDate || operationalTodayForShift;
  const isEditingArchiveDate = Boolean(
    customEditDate && customEditDate !== operationalTodayForShift
  );
  const formTopRef = useRef<HTMLDivElement | null>(null);
  const [missingReasonUserIds, setMissingReasonUserIds] = useState<string[]>([]);
  const [pendingDeleteEntry, setPendingDeleteEntry] =
    useState<ShiftAttendanceEntry | null>(null);
  const [deletingOfficerBusy, setDeletingOfficerBusy] = useState(false);
  const [transferringUserId, setTransferringUserId] = useState<string | null>(null);
  const manuallyRemovedByShiftRef = useRef<Record<string, Set<string>>>({});
  const manuallyAddedByShiftRef = useRef<
    Record<string, Map<string, ShiftAttendanceEntry>>
  >({});
  const prevRemoteIdsByShiftRef = useRef<Record<string, Set<string>>>({});
  const activeDraftShiftKeyRef = useRef<string>('');
  const hasUnsavedLocalChangesRef = useRef<boolean>(false);
  const dirtyUserIdsRef = useRef<Set<string>>(new Set());
  const submittingRosterRef = useRef<boolean>(false);
  const loadedFromArchiveRef = useRef<{
    key: string;
    entries: ShiftAttendanceEntry[];
    notes: string;
    notesTouched: boolean;
  } | null>(null);

  // "+ إضافة موظف للكشف" modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addTargetUserId, setAddTargetUserId] = useState('');
  const [addStartHour, setAddStartHour] = useState(
    () => getDefaultShiftHours(detectActiveShift()).from
  );
  const [addEndHour, setAddEndHour] = useState(
    () => getDefaultShiftHours(detectActiveShift()).to
  );
  const [addStatus, setAddStatus] = useState<
    | 'unmarked'
    | 'manual_present'
    | 'substitute'
    | 'absent'
    | 'day_off'
    | 'sick_leave'
  >('manual_present');
  const [addAbsenceReason, setAddAbsenceReason] = useState('');

  // Eligible operational staff (strictly excluding Safety Manager 3569 & Support 0000)
  const eligibleUsers = useMemo(
    () => getShiftAttendanceEligibleUsers(users),
    [users]
  );

  // Saved records for active `todayDate` indexed by shift (deduplicated strictly by date + shift)
  const todayRecordsByShift = useMemo(() => {
    const map: Partial<Record<ShiftType, ShiftAttendanceRecord>> = {};
    for (const rec of shiftAttendances) {
      if (rec.date !== todayDate) continue;
      const existing = map[rec.shift];
      const canonicalId = buildShiftAttendanceDocId(rec.date, rec.shift);
      if (
        !existing ||
        Date.parse(rec.updatedAt || rec.submittedAt) >
          Date.parse(existing.updatedAt || existing.submittedAt) ||
        (Date.parse(rec.updatedAt || rec.submittedAt) ===
          Date.parse(existing.updatedAt || existing.submittedAt) &&
          rec.id === canonicalId)
      ) {
        map[rec.shift] = rec;
      }
    }
    return map;
  }, [shiftAttendances, todayDate]);

  // Most recent previous saved record for each shift (used ONLY to isolate that shift's team as unmarked)
  const previousRecordByShift = useMemo(() => {
    const map: Partial<Record<ShiftType, ShiftAttendanceRecord>> = {};
    const sorted = [...shiftAttendances]
      .filter((r) => r.date < todayDate)
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          Date.parse(b.updatedAt || b.submittedAt) -
            Date.parse(a.updatedAt || a.submittedAt)
      );
    for (const rec of sorted) {
      if (!map[rec.shift] && (rec.entries || []).length > 0) {
        map[rec.shift] = rec;
      }
    }
    return map;
  }, [shiftAttendances, todayDate]);

  const activeSavedRecord = todayRecordsByShift[selectedShift] || null;
  const isEditingExisting = Boolean(activeSavedRecord);
  const isCurrentRosterLocked = isRecordLockedAfterApproval(activeSavedRecord);

  // Map of userIds actively ON-DUTY in OTHER shifts today (prevents cross-shift mixing during overlap hours)
  const otherShiftsLoggedTodayMap = useMemo(() => {
    const map = new Map<string, ShiftType>();
    for (const tab of SHIFT_TABS) {
      if (tab.id === selectedShift) continue;
      const rec = todayRecordsByShift[tab.id];
      if (!rec) continue;
      for (const e of rec.entries || []) {
        if (isExcludedEntry(e, users)) continue;
        if (!isOnDutyAttendanceEntry(e)) continue;
        map.set(e.userId, tab.id);
        if (e.loginId) map.set(e.loginId, tab.id);
      }
    }
    return map;
  }, [todayRecordsByShift, selectedShift, users]);

  // Normalize a saved entry against latest user directory without auto-marking unrecorded staff
  // Enforces canonical 9-hour shift defaults (Morning 08:00-17:00, Evening 15:00-00:00, Night 23:00-08:00)
  const normalizeEntryForShift = useCallback(
    (
      e: ShiftAttendanceEntry,
      shift: ShiftType,
      resetToUnmarked = false
    ): ShiftAttendanceEntry => {
      const defaults = getDefaultShiftHours(shift);
      const matchedUser = eligibleUsers.find(
        (u) =>
          u.id === e.userId ||
          u.loginId === e.userId ||
          (e.loginId && u.loginId === e.loginId)
      );
      const rawFrom = normalizeWholeHour(e.shiftFrom, defaults.from);
      const rawTo = e.shiftTo
        ? normalizeWholeHour(e.shiftTo, defaults.to)
        : computeWholeHourCheckout(rawFrom);

      // Unify legacy 8-hour windows cleanly to the official 9-hour shift schedule
      let from = rawFrom;
      let to = rawTo;
      if (shift === 'night') {
        from = '23:00';
        to = '08:00';
      } else if (shift === 'evening' && rawFrom === '15:00' && rawTo === '23:00') {
        from = '15:00';
        to = '00:00';
      } else if (shift === 'morning' && rawFrom === '07:00' && rawTo === '15:00') {
        from = '08:00';
        to = '17:00';
      }

      if (resetToUnmarked) {
        return {
          userId: matchedUser?.id || e.userId,
          loginId: matchedUser?.loginId || e.loginId,
          userName: matchedUser
            ? getLocalizedUserName(matchedUser, lang)
            : e.userName,
          userRole: matchedUser?.role || e.userRole || 'officer',
          status: 'unmarked',
          shiftFrom: from,
          shiftTo: to,
        };
      }

      const canonical = resolveCanonicalAttendanceStatus(e);
      const reason =
        canonical === 'absent' ? getEntryReasonText(e, lang) : undefined;
      const keepShiftHours =
        isOnDutyAttendanceEntry({ status: canonical }) || canonical === 'unmarked';

      return {
        ...e,
        userId: matchedUser?.id || e.userId,
        loginId: matchedUser?.loginId || e.loginId,
        userName: matchedUser
          ? getLocalizedUserName(matchedUser, lang)
          : e.userName,
        userRole: matchedUser?.role || e.userRole || 'officer',
        status: canonical,
        shiftFrom: keepShiftHours ? from : undefined,
        shiftTo: keepShiftHours ? to : undefined,
        verificationMethod:
          canonical === 'auto_present'
            ? 'auto_login'
            : canonical === 'unmarked'
              ? undefined
              : e.verificationMethod || 'manual',
        reason,
        notes: reason,
      };
    },
    [eligibleUsers, lang]
  );

  // Build ISOLATED draft entries for ONLY the selected shift, automatically distributing
  // employees by `assignedShift` (defaulting on-duty staff to `حاضر` / `manual_present` and
  // marking `day_off` when today matches one of their 2 weekly rest days).
  const buildIsolatedShiftEntries = useCallback(
    (
      shift: ShiftType,
      savedToday: ShiftAttendanceRecord | null
    ): ShiftAttendanceEntry[] => {
      const seen = new Set<string>();
      const rows: ShiftAttendanceEntry[] = [];
      const removedSet =
        manuallyRemovedByShiftRef.current[`${todayDate}:${shift}`] ||
        new Set<string>();

      // Only treat officers actively ON-DUTY (present / substitute) in another shift as claimed
      // so an unmarked/off stub in another shift never steals an officer from their assigned shift
      const otherShiftIds = new Set<string>();
      for (const tab of SHIFT_TABS) {
        if (tab.id === shift) continue;
        const rec = todayRecordsByShift[tab.id];
        if (!rec) continue;
        for (const ent of rec.entries || []) {
          if (isExcludedEntry(ent, users)) continue;
          if (!isOnDutyAttendanceEntry(ent)) continue;
          otherShiftIds.add(ent.userId);
          if (ent.loginId) otherShiftIds.add(ent.loginId);
        }
      }

      // 1. Include all saved entries for THIS shift today first
      if (savedToday) {
        for (const e of savedToday.entries || []) {
          if (isExcludedEntry(e, users)) continue;
          const normalized = normalizeEntryForShift(e, shift, false);
          if (seen.has(normalized.userId)) continue;
          seen.add(normalized.userId);
          rows.push(normalized);
        }
      }

      // 1b. Preserve any locally added entries for THIS shift pending Firestore round-trip
      const pendingAddedMap =
        manuallyAddedByShiftRef.current[`${todayDate}:${shift}`];
      if (pendingAddedMap && pendingAddedMap.size > 0) {
        pendingAddedMap.forEach((addedEntry) => {
          if (
            seen.has(addedEntry.userId) ||
            removedSet.has(addedEntry.userId) ||
            isExcludedEntry(addedEntry, users)
          ) {
            return;
          }
          seen.add(addedEntry.userId);
          rows.push(normalizeEntryForShift(addedEntry, shift, false));
        });
      }

      // 2. Automatically distribute operational employees assigned to THIS shift (`assignedShift === shift`)
      //    keeping unrecorded cards as `unmarked` ("بانتظار التحضير") until auto check-in or explicit supervisor marking
      const defWindow = getStandardShiftWindow(shift);
      if (!isEditingArchiveDate || !savedToday) {
        for (const emp of eligibleUsers) {
          if (emp.assignedShift !== shift) continue;
          if (
            emp.role === 'manager' ||
            emp.loginId.trim() === '3569' ||
            emp.loginId.trim() === '0000' ||
            emp.loginId.trim() === '9999' ||
            isExcludedFromShiftAttendance(emp)
          ) {
            continue;
          }
          if (
            seen.has(emp.id) ||
            removedSet.has(emp.id) ||
            otherShiftIds.has(emp.id) ||
            otherShiftIds.has(emp.loginId)
          ) {
            continue;
          }
          const onRestToday = isEmployeeOnWeeklyRestDay(emp, todayDate);
          const empFromRaw = normalizeWholeHour(emp.shiftFrom, defWindow.from);
          const empToRaw = normalizeWholeHour(emp.shiftTo, defWindow.to);
          const empFrom =
            shift === 'night'
              ? '23:00'
              : shift === 'morning' && empFromRaw === '07:00' && empToRaw === '15:00'
                ? '08:00'
                : empFromRaw;
          const empTo =
            shift === 'night'
              ? '08:00'
              : shift === 'evening' && empFromRaw === '15:00' && empToRaw === '23:00'
                ? '00:00'
                : shift === 'morning' && empFromRaw === '07:00' && empToRaw === '15:00'
                  ? '17:00'
                  : empToRaw;

          seen.add(emp.id);
          rows.push({
            userId: emp.id,
            loginId: emp.loginId,
            userName: getLocalizedUserName(emp, lang),
            userRole: emp.role,
            status: onRestToday ? 'day_off' : 'unmarked',
            shiftFrom: onRestToday ? undefined : empFrom,
            shiftTo: onRestToday ? undefined : empTo,
            verificationMethod: onRestToday ? 'manual' : undefined,
          });
        }
      }

      // 3. If no saved record exists for today yet, also seed unscheduled previous-shift officers
      //    strictly as `unmarked` ("بانتظار التحضير") or weekly rest-day `day_off`
      if (!savedToday) {
        const prevShiftRec = previousRecordByShift[shift];
        if (prevShiftRec) {
          for (const e of prevShiftRec.entries || []) {
            if (isExcludedEntry(e, users)) continue;
            const normalized = normalizeEntryForShift(e, shift, true);
            if (
              seen.has(normalized.userId) ||
              removedSet.has(normalized.userId) ||
              otherShiftIds.has(normalized.userId) ||
              (normalized.loginId && otherShiftIds.has(normalized.loginId))
            ) {
              continue;
            }
            const matchedUser = eligibleUsers.find(
              (u) =>
                u.id === normalized.userId ||
                (normalized.loginId && u.loginId === normalized.loginId)
            );
            // If employee has explicitly been reassigned to a different primary shift, do not seed them here
            if (matchedUser?.assignedShift && matchedUser.assignedShift !== shift) {
              continue;
            }
            const onRestToday = isEmployeeOnWeeklyRestDay(matchedUser, todayDate);
            seen.add(normalized.userId);
            rows.push(
              onRestToday
                ? {
                    ...normalized,
                    status: 'day_off',
                    shiftFrom: undefined,
                    shiftTo: undefined,
                    verificationMethod: 'manual',
                  }
                : normalized
            );
          }
        }
      }

      return rows;
    },
    [
      users,
      eligibleUsers,
      lang,
      todayDate,
      normalizeEntryForShift,
      previousRecordByShift,
      todayRecordsByShift,
    ]
  );

  const [entries, setEntries] = useState<ShiftAttendanceEntry[]>(() =>
    buildIsolatedShiftEntries(selectedShift, activeSavedRecord)
  );
  const [notes, setNotes] = useState<string>(activeSavedRecord?.notes || '');
  const [notesTouched, setNotesTouched] = useState<boolean>(
    Boolean(activeSavedRecord?.notes)
  );
  const [historyFilterDate, setHistoryFilterDate] = useState<string>('');
  const [previewRecord, setPreviewRecord] =
    useState<ShiftAttendanceRecord | null>(null);
  const [shareRecord, setShareRecord] = useState<ShiftAttendanceRecord | null>(
    null
  );

  const isSupervisorOrManager = canEditEmployeeShiftSchedule(currentUser);
  const canEditDeleteRoster = canEditOrDeleteShiftRosterEntry(
    currentUser,
    activeSavedRecord,
    { entries, users }
  );
  const isReadOnlyLocked =
    !canEditDeleteRoster || (isCurrentRosterLocked && !canUnlockRoster);
  const canDeleteOfficerCard =
    !isReadOnlyLocked && (isSupervisorOrManager || !isEditingArchiveDate);

  // Sync isolated draft ONLY when switching shift/date (never overwrite unsaved local edits on background users/snapshot re-renders!)
  useEffect(() => {
    const shiftKey = `${todayDate}:${selectedShift}`;
    const isShiftOrDateChanged = activeDraftShiftKeyRef.current !== shiftKey;

    // If we are still on the SAME shift & date and already have entries (or unsaved local changes),
    // DO NOT wipe or reset local status edits when `users` array reference updates!
    if (!isShiftOrDateChanged && (hasUnsavedLocalChangesRef.current || entries.length > 0)) {
      return;
    }

    activeDraftShiftKeyRef.current = shiftKey;
    hasUnsavedLocalChangesRef.current = false;
    dirtyUserIdsRef.current.clear();

    const saved = todayRecordsByShift[selectedShift] || null;
    const remoteSet = new Set<string>(
      (saved?.entries || []).map((e) => e.userId)
    );
    prevRemoteIdsByShiftRef.current[shiftKey] = remoteSet;

    // If the user explicitly clicked "تعديل" on a saved archive record, preserve its exact saved statuses cleanly
    if (loadedFromArchiveRef.current?.key === shiftKey) {
      const loaded = loadedFromArchiveRef.current;
      loadedFromArchiveRef.current = null;
      setEntries(loaded.entries);
      setNotes(loaded.notes);
      setNotesTouched(loaded.notesTouched);
      setMissingReasonUserIds([]);
      const def = getDefaultShiftHours(selectedShift);
      setAddStartHour(def.from);
      setAddEndHour(def.to);
      return;
    }

    const nextBuilt = buildIsolatedShiftEntries(selectedShift, saved);
    setEntries(nextBuilt);
    const savedSummary = computeAttendanceSummary(nextBuilt);
    const savedUnmarked = nextBuilt.filter(
      (e) => resolveCanonicalAttendanceStatus(e) === 'unmarked'
    ).length;
    const hasCustomSavedNotes = Boolean(
      saved?.notes &&
        !saved.notes.startsWith('تم استلام الوردية وتوزيع الكادر المتواجد')
    );
    setNotes(
      hasCustomSavedNotes && saved?.notes
        ? saved.notes
        : buildAutoArabicShiftSummary({
            present: savedSummary.present,
            substitute: savedSummary.substitute || 0,
            offLeave:
              (savedSummary.dayOff || 0) + (savedSummary.officialLeave || 0),
            sickLeave: savedSummary.sickLeave || 0,
            absent: savedSummary.absent || 0,
            unmarked: savedUnmarked,
          })
    );
    setNotesTouched(hasCustomSavedNotes);
    setMissingReasonUserIds([]);
    const def = getDefaultShiftHours(selectedShift);
    setAddStartHour(def.from);
    setAddEndHour(def.to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedShift, todayDate, users]);

  // Safe background snapshot merge: NEVER drops existing cards and NEVER overwrites unsaved local edits!
  useEffect(() => {
    if (!activeSavedRecord) return;
    if (hasUnsavedLocalChangesRef.current || submittingRosterRef.current) return;

    const shiftKey = `${todayDate}:${selectedShift}`;
    const currentRemoteEntries = (activeSavedRecord.entries || []).filter(
      (r) => !isExcludedEntry(r, users)
    );
    const currentRemoteIds = new Set<string>(currentRemoteEntries.map((r) => r.userId));
    const pendingAddedMap = manuallyAddedByShiftRef.current[shiftKey];
    const removedSet = manuallyRemovedByShiftRef.current[shiftKey] || new Set<string>();

    // Once Firestore confirms a manually added entry is stored, clear its pending guard
    if (pendingAddedMap && pendingAddedMap.size > 0) {
      pendingAddedMap.forEach((_entry, uid) => {
        if (currentRemoteIds.has(uid)) {
          pendingAddedMap.delete(uid);
        }
      });
    }
    prevRemoteIdsByShiftRef.current[shiftKey] = currentRemoteIds;

    setEntries((prev) => {
      let changed = false;
      const mutable = [...prev];
      const nextById = new Map(mutable.map((p) => [p.userId, p]));

      for (const remoteRaw of currentRemoteEntries) {
        if (removedSet.has(remoteRaw.userId)) continue;
        const remote = normalizeEntryForShift(remoteRaw, selectedShift, false);
        const remoteCanonical = resolveCanonicalAttendanceStatus(remote);
        if (dirtyUserIdsRef.current.has(remote.userId)) continue;

        const existing = nextById.get(remote.userId);
        if (!existing) {
          // Officer checked-in or was saved remotely for this shift -> append cleanly
          mutable.push(remote);
          nextById.set(remote.userId, remote);
          changed = true;
          continue;
        }

        const localCanonical = resolveCanonicalAttendanceStatus(existing);
        // Never downgrade a locally confirmed card back to `unmarked`
        if (remoteCanonical === 'unmarked') continue;

        // Sync ANY confirmed remote status (auto_present, manual_present, substitute,
        // day_off, official_leave, sick_leave, absent) onto untouched cards so saved
        // rosters arriving after mount or from another device display accurately.
        const needsSync =
          localCanonical !== remoteCanonical ||
          (existing.shiftFrom || '') !== (remote.shiftFrom || '') ||
          (existing.shiftTo || '') !== (remote.shiftTo || '') ||
          (existing.reason || '') !== (remote.reason || '') ||
          (existing.checkInTimeLabel || '') !== (remote.checkInTimeLabel || '') ||
          (existing.verificationMethod || '') !== (remote.verificationMethod || '');

        if (needsSync) {
          const idx = mutable.findIndex((x) => x.userId === remote.userId);
          if (idx >= 0) {
            mutable[idx] = {
              ...existing,
              ...remote,
              status: remoteCanonical,
            };
            nextById.set(remote.userId, mutable[idx]);
            changed = true;
          }
        }
      }

      // Ensure any locally added officer awaiting Firestore confirmation is never dropped
      if (pendingAddedMap && pendingAddedMap.size > 0) {
        pendingAddedMap.forEach((addedEntry, uid) => {
          if (!nextById.has(uid)) {
            const normalizedAdded = normalizeEntryForShift(
              addedEntry,
              selectedShift,
              false
            );
            mutable.push(normalizedAdded);
            nextById.set(uid, normalizedAdded);
            changed = true;
          }
        });
      }

      return changed ? mutable : prev;
    });

    if (
      !notesTouched &&
      activeSavedRecord.notes &&
      !activeSavedRecord.notes.startsWith('تم استلام الوردية وتوزيع الكادر المتواجد')
    ) {
      setNotes(activeSavedRecord.notes);
      setNotesTouched(true);
    }
  }, [
    activeSavedRecord,
    selectedShift,
    todayDate,
    users,
    normalizeEntryForShift,
    notesTouched,
  ]);

  // Previous shift team importable officers (when today's shift only has auto-login entries so far)
  const importablePrevShiftEntries = useMemo(() => {
    const prevRec = previousRecordByShift[selectedShift];
    if (!prevRec) return [];
    const currentIds = new Set(entries.map((e) => e.userId));
    return (prevRec.entries || [])
      .filter((e) => !isExcludedEntry(e, users))
      .map((e) => normalizeEntryForShift(e, selectedShift, true))
      .filter(
        (e) =>
          !currentIds.has(e.userId) &&
          !otherShiftsLoggedTodayMap.has(e.userId) &&
          !(e.loginId && otherShiftsLoggedTodayMap.has(e.loginId))
      );
  }, [
    previousRecordByShift,
    selectedShift,
    entries,
    users,
    normalizeEntryForShift,
    otherShiftsLoggedTodayMap,
  ]);

  const handleImportPreviousShiftTeam = () => {
    if (importablePrevShiftEntries.length === 0) return;
    hasUnsavedLocalChangesRef.current = true;
    importablePrevShiftEntries.forEach((e) => dirtyUserIdsRef.current.add(e.userId));
    setEntries((prev) => {
      const existingIds = new Set(prev.map((e) => e.userId));
      const toAdd = importablePrevShiftEntries.filter(
        (e) => !existingIds.has(e.userId)
      );
      return [...prev, ...toAdd];
    });
    onToast?.(
      isAr
        ? `تم استيراد (${importablePrevShiftEntries.length}) موظف من طاقم الشفت السابق بحالة «بانتظار التحضير»`
        : `Imported ${importablePrevShiftEntries.length} officer(s) from previous shift as Unmarked`,
      'info'
    );
  };

  // Remaining unlogged count for the entire day (across all 3 shifts)
  const dayCoverageStats = useMemo(() => {
    const loggedIdsToday = new Set<string>();
    for (const tab of SHIFT_TABS) {
      if (tab.id === selectedShift) {
        for (const e of entries) {
          loggedIdsToday.add(e.userId);
          if (e.loginId) loggedIdsToday.add(e.loginId);
        }
      } else {
        const rec = todayRecordsByShift[tab.id];
        if (!rec) continue;
        for (const e of rec.entries || []) {
          if (isExcludedEntry(e, users)) continue;
          loggedIdsToday.add(e.userId);
          if (e.loginId) loggedIdsToday.add(e.loginId);
        }
      }
    }

    const unloggedUsers = eligibleUsers.filter(
      (u) => !loggedIdsToday.has(u.id) && !loggedIdsToday.has(u.loginId)
    );

    return {
      totalEligible: eligibleUsers.length,
      loggedCount: eligibleUsers.length - unloggedUsers.length,
      remainingCount: unloggedUsers.length,
      unloggedUsers,
    };
  }, [eligibleUsers, entries, selectedShift, todayRecordsByShift, users]);

  // Split isolated shift entries into the TWO clear sections:
  // 1) المتواجدون في الشفت (auto_present, manual_present, substitute, unmarked)
  // 2) الغياب / الإجازة / الراحة (absent, official_leave, sick_leave, day_off)
  const { onDutySectionEntries, offAbsentSectionEntries } = useMemo(() => {
    const onDuty: ShiftAttendanceEntry[] = [];
    const offAbsent: ShiftAttendanceEntry[] = [];
    for (const e of entries) {
      const st = resolveCanonicalAttendanceStatus(e);
      if (isNonDutyStatus(st)) {
        offAbsent.push(e);
      } else {
        onDuty.push(e);
      }
    }
    const dutyOrder: Record<CanonicalAttendanceStatus, number> = {
      auto_present: 0,
      manual_present: 1,
      substitute: 2,
      unmarked: 3,
      absent: 4,
      sick_leave: 5,
      official_leave: 6,
      day_off: 7,
    };
    onDuty.sort(
      (a, b) =>
        dutyOrder[resolveCanonicalAttendanceStatus(a)] -
          dutyOrder[resolveCanonicalAttendanceStatus(b)] ||
        a.userName.localeCompare(b.userName, 'ar')
    );
    offAbsent.sort(
      (a, b) =>
        dutyOrder[resolveCanonicalAttendanceStatus(a)] -
          dutyOrder[resolveCanonicalAttendanceStatus(b)] ||
        a.userName.localeCompare(b.userName, 'ar')
    );
    return { onDutySectionEntries: onDuty, offAbsentSectionEntries: offAbsent };
  }, [entries]);

  // Real-time KPI counts directly from the currently displayed shift cards
  const liveStats = useMemo(() => {
    const summary = computeAttendanceSummary(entries);
    const unmarked = entries.filter(
      (e) => resolveCanonicalAttendanceStatus(e) === 'unmarked'
    ).length;
    const substitute = summary.substitute || 0;
    const offLeave = (summary.officialLeave || 0) + (summary.dayOff || 0);
    const sickLeave = summary.sickLeave || 0;
    return {
      totalInShift: entries.length,
      present: summary.present,
      substitute,
      autoPresent: summary.autoPresent || 0,
      manualPresent: summary.manualPresent || 0,
      absent: summary.absent,
      offLeave,
      sickLeave,
      unmarked,
      summary,
    };
  }, [entries]);

  // Keep operational summary synced automatically in real time with all status counts
  useEffect(() => {
    if (!notesTouched) {
      setNotes(
        buildAutoArabicShiftSummary({
          present: liveStats.present,
          substitute: liveStats.substitute,
          offLeave: liveStats.offLeave,
          sickLeave: liveStats.sickLeave,
          absent: liveStats.absent,
          unmarked: liveStats.unmarked,
        })
      );
    }
  }, [
    liveStats.present,
    liveStats.substitute,
    liveStats.offLeave,
    liveStats.sickLeave,
    liveStats.absent,
    liveStats.unmarked,
    notesTouched,
  ]);

  // Officers available to add to THIS shift (strictly excludes Technical Support 0000,
  // Safety Manager role / ID 3569, and any employee already recorded in this shift for today)
  const addableOfficers = useMemo(() => {
    const existingIds = new Set<string>();
    const existingLoginIds = new Set<string>();

    const registerExisting = (row: ShiftAttendanceEntry) => {
      if (row.userId) existingIds.add(row.userId);
      const cleanLogin = String(row.loginId || '').trim();
      if (cleanLogin) existingLoginIds.add(cleanLogin);
    };

    entries.forEach(registerExisting);
    const savedForSelectedShift = todayRecordsByShift[selectedShift];
    if (savedForSelectedShift?.entries) {
      savedForSelectedShift.entries.forEach(registerExisting);
    }

    return eligibleUsers
      .filter((u) => {
        const cleanLogin = String(u.loginId || '').trim();
        // Exclude Technical Support (0000), QA Test account (9999), and Safety Manager (role === 'manager' / ID 3569)
        if (
          cleanLogin === '0000' ||
          cleanLogin === '9999' ||
          cleanLogin === '3569' ||
          u.id === 'core-sup-0000' ||
          u.id === 'core-qa-9999' ||
          u.id === 'core-mgr-3569' ||
          u.role === 'manager' ||
          isExcludedFromShiftAttendance(u)
        ) {
          return false;
        }
        // Exclude anyone already recorded in the selected shift's attendance roster for today
        if (existingIds.has(u.id)) return false;
        if (cleanLogin && existingLoginIds.has(cleanLogin)) return false;
        return true;
      })
      .sort((a, b) => {
        const aOther = otherShiftsLoggedTodayMap.has(a.id) ? 1 : 0;
        const bOther = otherShiftsLoggedTodayMap.has(b.id) ? 1 : 0;
        if (aOther !== bOther) return aOther - bOther;
        return getLocalizedUserName(a, lang).localeCompare(
          getLocalizedUserName(b, lang),
          'ar'
        );
      });
  }, [
    eligibleUsers,
    entries,
    todayRecordsByShift,
    selectedShift,
    otherShiftsLoggedTodayMap,
    lang,
  ]);

  // Card status quick-button & dropdown change handler (local state only — single Firestore write on explicit Save)
  const handleStatusChange = (
    userId: string,
    nextStatus: CanonicalAttendanceStatus
  ) => {
    if (isReadOnlyLocked) return;
    hasUnsavedLocalChangesRef.current = true;
    dirtyUserIdsRef.current.add(userId);

    const nowIso = new Date().toISOString();
    const nowClock = getCurrentHHMM();
    const defaults = getDefaultShiftHours(selectedShift);
    const actorName =
      currentUser.name || getLocalizedUserName(currentUser, lang);

    setEntries((prev) =>
      prev.map((row) => {
        if (row.userId !== userId) return row;

        if (nextStatus === 'auto_present') {
          return row;
        }

        if (nextStatus === 'unmarked') {
          return {
            ...row,
            status: 'unmarked' as const,
            verificationMethod: undefined,
            checkInAt: undefined,
            checkInTimeLabel: undefined,
            reason: undefined,
            notes: undefined,
          };
        }

        if (nextStatus === 'manual_present' || nextStatus === 'substitute') {
          const from =
            selectedShift === 'night'
              ? '23:00'
              : normalizeWholeHour(row.shiftFrom, defaults.from);
          const to =
            selectedShift === 'night'
              ? '08:00'
              : row.shiftTo
                ? normalizeWholeHour(row.shiftTo, defaults.to)
                : computeWholeHourCheckout(from);
          const preservedTransferNote = (row.notes || '')
            .trim()
            .startsWith('منقول من')
            ? row.notes?.trim()
            : undefined;
          return {
            ...row,
            status: nextStatus,
            shiftFrom: from,
            shiftTo: to,
            checkInAt: row.checkInAt || nowIso,
            checkInTimeLabel: row.checkInTimeLabel || nowClock,
            verificationMethod: 'manual' as const,
            reason: undefined,
            notes: preservedTransferNote,
            markedById: currentUser.id,
            markedByName: actorName,
          };
        }

        if (
          nextStatus === 'official_leave' ||
          nextStatus === 'sick_leave' ||
          nextStatus === 'day_off'
        ) {
          return {
            ...row,
            status: nextStatus,
            verificationMethod: 'manual' as const,
            checkInAt: undefined,
            checkInTimeLabel: undefined,
            reason: undefined,
            notes: undefined,
            markedById: currentUser.id,
            markedByName: actorName,
          };
        }

        // absent -> keep/initialize single clean Absence Reason
        return {
          ...row,
          status: 'absent' as const,
          verificationMethod: 'manual' as const,
          checkInAt: undefined,
          checkInTimeLabel: undefined,
          reason: row.reason || '',
          notes: row.reason || '',
          markedById: currentUser.id,
          markedByName: actorName,
        };
      })
    );
    setMissingReasonUserIds((prev) => prev.filter((id) => id !== userId));
  };

  const handleUpdateAbsenceReason = (userId: string, reasonVal: string) => {
    if (isReadOnlyLocked) return;
    hasUnsavedLocalChangesRef.current = true;
    dirtyUserIdsRef.current.add(userId);
    setEntries((prev) =>
      prev.map((row) =>
        row.userId === userId
          ? {
              ...row,
              reason: reasonVal,
              notes: reasonVal,
              markedById: currentUser.id,
              markedByName:
                currentUser.name || getLocalizedUserName(currentUser, lang),
            }
          : row
      )
    );
    if (reasonVal.trim()) {
      setMissingReasonUserIds((prev) => prev.filter((id) => id !== userId));
    }
  };

  const handleUpdateShiftHours = (
    userId: string,
    field: 'shiftFrom' | 'shiftTo',
    val: string
  ) => {
    if (isReadOnlyLocked || selectedShift === 'night') return;
    hasUnsavedLocalChangesRef.current = true;
    dirtyUserIdsRef.current.add(userId);
    const defaults = getDefaultShiftHours(selectedShift);
    setEntries((prev) =>
      prev.map((row) => {
        if (row.userId !== userId) return row;
        if (field === 'shiftFrom') {
          const cleanFrom = normalizeWholeHour(val, defaults.from);
          const nextTo = row.shiftTo
            ? normalizeWholeHour(row.shiftTo, defaults.to)
            : computeWholeHourCheckout(cleanFrom);
          return { ...row, shiftFrom: cleanFrom, shiftTo: nextTo };
        }
        const cleanTo = normalizeWholeHour(val, defaults.to);
        return { ...row, shiftTo: cleanTo };
      })
    );
  };

  const handleRequestDeleteOfficer = (entry: ShiftAttendanceEntry) => {
    if (isReadOnlyLocked) return;
    setPendingDeleteEntry(entry);
  };

  const handleConfirmPermanentDeleteOfficer = async () => {
    if (!pendingDeleteEntry || isReadOnlyLocked || deletingOfficerBusy) return;
    setDeletingOfficerBusy(true);
    try {
      const target = pendingDeleteEntry;
      const shiftKey = `${todayDate}:${selectedShift}`;
      if (!manuallyRemovedByShiftRef.current[shiftKey]) {
        manuallyRemovedByShiftRef.current[shiftKey] = new Set<string>();
      }
      manuallyRemovedByShiftRef.current[shiftKey].add(target.userId);
      manuallyAddedByShiftRef.current[shiftKey]?.delete(target.userId);

      // Permanently delete from Firestore when persisted in today's shift document
      const existsInCloud = Boolean(
        activeSavedRecord?.entries?.some(
          (e) =>
            e.userId === target.userId ||
            (target.loginId && e.loginId === target.loginId)
        )
      );

      if (existsInCloud && onDeleteOfficerFromRoster) {
        const ok = await onDeleteOfficerFromRoster(todayDate, selectedShift, target);
        if (!ok) return;
      } else {
        onToast?.(
          `تم حذف تحضير ${target.userName} من هذا الكشف بنجاح.`,
          'success'
        );
      }

      setEntries((prev) => prev.filter((row) => row.userId !== target.userId));
      setMissingReasonUserIds((prev) => prev.filter((id) => id !== target.userId));
      setPendingDeleteEntry(null);
    } finally {
      setDeletingOfficerBusy(false);
    }
  };

  const handleQuickTransferShift = async (
    entry: ShiftAttendanceEntry,
    targetShift: ShiftType
  ) => {
    if (isReadOnlyLocked || targetShift === selectedShift || transferringUserId) {
      return;
    }
    setTransferringUserId(entry.userId);
    try {
      const shiftKey = `${todayDate}:${selectedShift}`;
      if (!manuallyRemovedByShiftRef.current[shiftKey]) {
        manuallyRemovedByShiftRef.current[shiftKey] = new Set<string>();
      }
      manuallyRemovedByShiftRef.current[shiftKey].add(entry.userId);
      manuallyAddedByShiftRef.current[shiftKey]?.delete(entry.userId);

      if (onTransferOfficerShift) {
        const ok = await onTransferOfficerShift(
          todayDate,
          selectedShift,
          targetShift,
          entry
        );
        if (!ok) return;
      }

      setEntries((prev) => prev.filter((row) => row.userId !== entry.userId));
      setMissingReasonUserIds((prev) => prev.filter((id) => id !== entry.userId));
    } finally {
      setTransferringUserId(null);
    }
  };

  const handleOpenAddModal = () => {
    if (isReadOnlyLocked) return;
    if (addableOfficers.length === 0) {
      onToast?.(
        isAr
          ? 'تمت إضافة جميع موظفي السلامة المؤهلين بالفعل إلى هذا الكشف.'
          : 'All eligible safety officers are already listed in this shift roster.',
        'info'
      );
      return;
    }
    const def = getDefaultShiftHours(selectedShift);
    setAddStartHour(def.from);
    setAddEndHour(def.to);
    setAddStatus('manual_present');
    setAddAbsenceReason('');
    setAddTargetUserId(addableOfficers[0].id);
    setAddModalOpen(true);
  };

  const handleConfirmAddOfficer = (e: FormEvent) => {
    e.preventDefault();
    if (!addTargetUserId) return;
    if (addStatus === 'absent' && !addAbsenceReason.trim()) {
      onToast?.(
        isAr
          ? 'يرجى كتابة سبب الغياب قبل إضافة الموظف'
          : 'Please enter an absence reason before adding',
        'warning'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const nowClock = getCurrentHHMM();
    const targetUser = eligibleUsers.find((u) => u.id === addTargetUserId);
    if (!targetUser) return;

    const resolvedAddStatus =
      addStatus === 'unmarked' ? 'manual_present' : addStatus;
    const resolvedFrom = selectedShift === 'night' ? '23:00' : addStartHour;
    const resolvedTo = selectedShift === 'night' ? '08:00' : addEndHour;

    const newEntry: ShiftAttendanceEntry = {
      userId: targetUser.id,
      loginId: targetUser.loginId,
      userName: getLocalizedUserName(targetUser, lang),
      userRole: targetUser.role,
      status: resolvedAddStatus,
      shiftFrom:
        resolvedAddStatus === 'manual_present' ||
        resolvedAddStatus === 'substitute'
          ? resolvedFrom
          : undefined,
      shiftTo:
        resolvedAddStatus === 'manual_present' ||
        resolvedAddStatus === 'substitute'
          ? resolvedTo
          : undefined,
      checkInAt:
        resolvedAddStatus === 'manual_present' ||
        resolvedAddStatus === 'substitute'
          ? nowIso
          : undefined,
      checkInTimeLabel:
        resolvedAddStatus === 'manual_present' ||
        resolvedAddStatus === 'substitute'
          ? nowClock
          : undefined,
      verificationMethod: 'manual',
      reason: resolvedAddStatus === 'absent' ? addAbsenceReason.trim() : undefined,
      notes: resolvedAddStatus === 'absent' ? addAbsenceReason.trim() : undefined,
      markedById: currentUser.id,
      markedByName: getLocalizedUserName(currentUser, lang),
    };

    const shiftKey = `${todayDate}:${selectedShift}`;
    if (!manuallyAddedByShiftRef.current[shiftKey]) {
      manuallyAddedByShiftRef.current[shiftKey] = new Map<
        string,
        ShiftAttendanceEntry
      >();
    }
    manuallyAddedByShiftRef.current[shiftKey].set(targetUser.id, newEntry);
    manuallyRemovedByShiftRef.current[shiftKey]?.delete(targetUser.id);
    hasUnsavedLocalChangesRef.current = true;
    dirtyUserIdsRef.current.add(targetUser.id);

    setEntries((prev) => [
      ...prev.filter((r) => r.userId !== targetUser.id),
      newEntry,
    ]);
    setAddModalOpen(false);
    onToast?.(
      isAr
        ? `تمت إضافة ${newEntry.userName} إلى ${getShiftLabel('ar', selectedShift)} — اضغط «اعتماد وحفظ كشف الوردية» للحفظ النهائي.`
        : `Added ${newEntry.userName} to ${getShiftLabel('en', selectedShift)} — click Save Shift Roster to persist.`,
      'info'
    );
  };

  // Load any saved record cleanly into the top editor with exact saved statuses
  const handleLoadSavedRecordForEdit = (rec: ShiftAttendanceRecord) => {
    const targetOperationalDate = getOperationalDateForShift(rec.shift);
    const normalizedLoaded = (rec.entries || [])
      .filter((e) => !isExcludedEntry(e, users))
      .map((e) => normalizeEntryForShift(e, rec.shift, false));
    const loadedSummary = computeAttendanceSummary(normalizedLoaded);
    const loadedUnmarked = normalizedLoaded.filter(
      (e) => resolveCanonicalAttendanceStatus(e) === 'unmarked'
    ).length;
    const isCustomNotes = Boolean(
      rec.notes &&
        !rec.notes.startsWith('تم استلام الوردية وتوزيع الكادر المتواجد')
    );
    const resolvedNotes =
      isCustomNotes && rec.notes
        ? rec.notes
        : buildAutoArabicShiftSummary({
            present: loadedSummary.present,
            substitute: loadedSummary.substitute || 0,
            offLeave:
              (loadedSummary.dayOff || 0) + (loadedSummary.officialLeave || 0),
            sickLeave: loadedSummary.sickLeave || 0,
            absent: loadedSummary.absent || 0,
            unmarked: loadedUnmarked,
          });

    loadedFromArchiveRef.current = {
      key: `${rec.date}:${rec.shift}`,
      entries: normalizedLoaded,
      notes: resolvedNotes,
      notesTouched: isCustomNotes,
    };
    activeDraftShiftKeyRef.current = '';
    hasUnsavedLocalChangesRef.current = false;
    dirtyUserIdsRef.current.clear();

    setCustomEditDate(rec.date === targetOperationalDate ? null : rec.date);
    setSelectedShift(rec.shift);
    setEntries(normalizedLoaded);
    setNotes(resolvedNotes);
    setNotesTouched(isCustomNotes);
    setMissingReasonUserIds([]);
    formTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    onToast?.(
      isAr
        ? `تم تحميل كشف ${getShiftLabel('ar', rec.shift)} بتاريخ ${rec.date} للتعديل.`
        : `Loaded ${getShiftLabel('en', rec.shift)} (${rec.date}) for editing.`,
      'info'
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isReadOnlyLocked) {
      onToast?.(
        isAr
          ? 'هذا الكشف معتمد ومقفل نهائياً من مدير السلامة ولا يمكن تعديله.'
          : 'This shift roster is finally approved and locked by the Safety Manager.',
        'warning'
      );
      return;
    }
    const defaults = getDefaultShiftHours(selectedShift);

    if (entries.length === 0) {
      onToast?.(
        isAr
          ? 'يرجى إضافة موظف واحد على الأقل إلى كشف هذا الشفت قبل الحفظ'
          : 'Please add at least one officer to this shift roster before saving',
        'warning'
      );
      return;
    }

    // Require Absence Reason STRICTLY for `absent` entries ONLY
    const missingIds = entries
      .filter((ent) => {
        const canonical = resolveCanonicalAttendanceStatus(ent);
        return canonical === 'absent' && !(ent.reason || '').trim();
      })
      .map((ent) => ent.userId);

    if (missingIds.length > 0) {
      setMissingReasonUserIds(missingIds);
      onToast?.(
        isAr
          ? `يرجى تحديد سبب الغياب لـ (${missingIds.length}) موظف غائب قبل اعتماد الكشف`
          : `Please enter an absence reason for ${missingIds.length} absent officer(s) before saving`,
        'warning'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const normalizedEntries: ShiftAttendanceEntry[] = entries.map((ent) => {
      const canonical = resolveCanonicalAttendanceStatus(ent);
      const rawFrom = normalizeWholeHour(ent.shiftFrom, defaults.from);
      const rawTo = ent.shiftTo
        ? normalizeWholeHour(ent.shiftTo, defaults.to)
        : computeWholeHourCheckout(rawFrom);
      const from =
        selectedShift === 'night'
          ? '23:00'
          : selectedShift === 'morning' && rawFrom === '07:00' && rawTo === '15:00'
            ? '08:00'
            : rawFrom;
      const to =
        selectedShift === 'night'
          ? '08:00'
          : selectedShift === 'evening' && rawFrom === '15:00' && rawTo === '23:00'
            ? '00:00'
            : selectedShift === 'morning' && rawFrom === '07:00' && rawTo === '15:00'
              ? '17:00'
              : rawTo;
      const isAbsent = canonical === 'absent';
      const cleanReason = isAbsent ? (ent.reason || '').trim() : undefined;
      const keepShiftHours =
        isOnDutyAttendanceEntry({ status: canonical }) || canonical === 'unmarked';
      const preservedTransferNote =
        isOnDutyAttendanceEntry({ status: canonical }) &&
        (ent.notes || '').trim().startsWith('منقول من')
          ? ent.notes?.trim()
          : undefined;
      return {
        ...ent,
        status: canonical,
        shiftFrom: keepShiftHours ? from : undefined,
        shiftTo: keepShiftHours ? to : undefined,
        verificationMethod:
          canonical === 'auto_present'
            ? 'auto_login'
            : canonical === 'unmarked'
              ? undefined
              : 'manual',
        reason: cleanReason,
        notes: isAbsent ? cleanReason : preservedTransferNote,
      };
    });

    const summary = computeAttendanceSummary(normalizedEntries);
    const unmarkedCount = normalizedEntries.filter(
      (ent) => resolveCanonicalAttendanceStatus(ent) === 'unmarked'
    ).length;
    const autoSummaryText = buildAutoArabicShiftSummary({
      present: summary.present,
      substitute: summary.substitute || 0,
      offLeave: (summary.dayOff || 0) + (summary.officialLeave || 0),
      sickLeave: summary.sickLeave || 0,
      absent: summary.absent || 0,
      unmarked: unmarkedCount,
    });
    const resolvedNotes = notesTouched && notes.trim() ? notes.trim() : autoSummaryText;
    const actorName =
      currentUser.name || getLocalizedUserName(currentUser, lang);

    // Deterministic upsert ID: ATT-{shiftStartDate}-{shiftType} (single Firestore write, prevents duplicates!)
    const deterministicId = buildShiftAttendanceDocId(todayDate, selectedShift);

    const record: ShiftAttendanceRecord = {
      id: deterministicId,
      shift: selectedShift,
      date: todayDate,
      supervisorId: activeSavedRecord?.supervisorId || currentUser.id,
      supervisorName: activeSavedRecord?.supervisorName || actorName,
      submittedAt: activeSavedRecord?.submittedAt || nowIso,
      updatedAt: nowIso,
      updatedBy: actorName,
      entries: normalizedEntries,
      summary,
      notes: resolvedNotes,
      editedById: currentUser.id,
      editedByName: actorName,
      editedAt: nowIso,
      managerApprovedAt: activeSavedRecord?.managerApprovedAt,
      managerApprovedBy: activeSavedRecord?.managerApprovedBy,
      managerApprovedById: activeSavedRecord?.managerApprovedById,
      locked: activeSavedRecord?.locked,
      unlockedById: activeSavedRecord?.unlockedById,
      unlockedByName: activeSavedRecord?.unlockedByName,
      unlockedAt: activeSavedRecord?.unlockedAt,
    };

    if (submittingRosterRef.current) return;
    submittingRosterRef.current = true;
    hasUnsavedLocalChangesRef.current = false;
    dirtyUserIdsRef.current.clear();
    setEntries(normalizedEntries);
    setMissingReasonUserIds([]);
    Promise.resolve(onSubmitShiftAttendance(record)).finally(() => {
      submittingRosterRef.current = false;
    });
  };

  // Historical saved shift attendance records:
  // Strictly deduplicated by `date + shift` and sorted newest-first by Makkah date then shift order (night -> evening -> morning)
  const archivedRecords = useMemo(() => {
    const byDateShift = new Map<string, ShiftAttendanceRecord>();
    for (const rec of shiftAttendances) {
      if (historyFilterDate && rec.date !== historyFilterDate) continue;
      const key = `${rec.date}__${rec.shift}`;
      const existing = byDateShift.get(key);
      if (!existing) {
        byDateShift.set(key, rec);
        continue;
      }
      const recTime = Date.parse(rec.updatedAt || rec.submittedAt) || 0;
      const existingTime =
        Date.parse(existing.updatedAt || existing.submittedAt) || 0;
      const canonicalId = buildShiftAttendanceDocId(rec.date, rec.shift);
      if (
        recTime > existingTime ||
        (recTime === existingTime && rec.id === canonicalId)
      ) {
        byDateShift.set(key, rec);
      }
    }

    const SHIFT_ORDER_RANK: Record<ShiftType, number> = {
      night: 3,
      evening: 2,
      morning: 1,
    };

    return Array.from(byDateShift.values()).sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return (SHIFT_ORDER_RANK[b.shift] || 0) - (SHIFT_ORDER_RANK[a.shift] || 0);
    });
  }, [shiftAttendances, historyFilterDate]);

  const submitterDisplayName =
    activeSavedRecord?.editedByName ||
    activeSavedRecord?.supervisorName ||
    getLocalizedUserName(currentUser, lang);

  // Reusable clean officer card renderer (for both sections)
  const renderOfficerCard = (entry: ShiftAttendanceEntry) => {
    const canonical = resolveCanonicalAttendanceStatus(entry);
    const isAuto = canonical === 'auto_present';
    const isManual = canonical === 'manual_present';
    const isSubstitute = canonical === 'substitute';
    const isSickLeave = canonical === 'sick_leave';
    const isOffOrLeave =
      canonical === 'day_off' || canonical === 'official_leave';
    const isAbsent = canonical === 'absent';
    const isUnmarked = canonical === 'unmarked';
    const inDutySection = !isNonDutyStatus(canonical);
    const missingReason = missingReasonUserIds.includes(entry.userId);
    const defaults = getDefaultShiftHours(selectedShift);
    const fromVal =
      selectedShift === 'night'
        ? '23:00'
        : normalizeWholeHour(entry.shiftFrom, defaults.from);
    const toVal =
      selectedShift === 'night'
        ? '08:00'
        : entry.shiftTo
          ? normalizeWholeHour(entry.shiftTo, defaults.to)
          : computeWholeHourCheckout(fromVal);

    // Preserve `unmarked` accurately in the dropdown so unrecorded staff never appear as Present
    const selectValue =
      canonical === 'official_leave' ? 'day_off' : canonical;

    const cardFrameClass = missingReason
      ? 'bg-[#FEE2E2]/40 border-2 border-[#DC2626]'
      : isAuto
        ? 'bg-white border-2 border-[#4ADE80] shadow-xs'
        : isManual
          ? 'bg-[#DCFCE7]/25 border border-[#86EFAC]'
          : isSubstitute
            ? 'bg-[#EFF6FF]/60 border border-[#93C5FD]'
            : isSickLeave
              ? 'bg-[#FFFBEB]/65 border border-[#FCD34D]'
              : isAbsent
                ? 'bg-[#FEE2E2]/20 border border-[#FCA5A5]'
                : 'bg-white border border-[#D8DFD8]';

    return (
      <div
        key={entry.userId}
        className={`rounded-2xl p-3.5 sm:p-4 transition space-y-3 ${cardFrameClass}`}
      >
        {/* Top Row: Officer Name + Employee ID + Status Badge + Delete Button */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-black text-[#3B443B] truncate">
                {entry.userName}
              </h3>
              {entry.loginId && (
                <span
                  dir="ltr"
                  className="px-2 py-0.5 rounded-md bg-[#F4F6F4] border border-[#D8DFD8] text-[11px] font-mono-tabular font-extrabold text-[#3B443B]"
                >
                  #{entry.loginId}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#4B5563]">
              <span className="font-semibold">
                {getRoleLabel(lang, entry.userRole)}
              </span>
              {isAuto && entry.checkInTimeLabel && (
                <span className="inline-flex items-center gap-1 font-mono-tabular font-extrabold text-[#166534]">
                  <Clock className="w-3 h-3" />
                  <span>
                    {isAr
                      ? `دخول تلقائي ${entry.checkInTimeLabel}`
                      : `Auto login ${entry.checkInTimeLabel}`}
                  </span>
                </span>
              )}
              {inDutySection && entry.notes?.trim() && (
                <span className="px-1.5 py-0.5 rounded bg-[#DBEAFE] text-[#1E40AF] text-[10px] font-bold">
                  {entry.notes.trim()}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {renderStatusBadge(canonical, lang)}
            {canDeleteOfficerCard && (
              <button
                type="button"
                onClick={() => handleRequestDeleteOfficer(entry)}
                title="حذف تحضير الموظف نهائياً من هذا الكشف"
                className="p-1.5 rounded-lg text-[#4B5563] hover:text-[#991B1B] hover:bg-[#FEE2E2] transition cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Quick 1-Tap Shift Transfer Bar (`صباحي` / `مسائي` / `ليلي`) */}
        {!isReadOnlyLocked && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#4B5563]">
              <ArrowLeftRight className="w-3.5 h-3.5 text-[#3B443B] shrink-0" />
              <span>
                {transferringUserId === entry.userId
                  ? 'جارٍ النقل...'
                  : 'نقل للشفت:'}
              </span>
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              {SHIFT_TABS.map((targetTab) => {
                const isCurrentTab = targetTab.id === selectedShift;
                const shortShiftName =
                  targetTab.id === 'morning'
                    ? 'صباحي'
                    : targetTab.id === 'evening'
                      ? 'مسائي'
                      : 'ليلي';
                return (
                  <button
                    key={targetTab.id}
                    type="button"
                    disabled={
                      isCurrentTab || transferringUserId === entry.userId
                    }
                    onClick={() =>
                      void handleQuickTransferShift(entry, targetTab.id)
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-black transition ${
                      isCurrentTab
                        ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] cursor-default'
                        : 'bg-[#F4F6F4] hover:bg-[#4ADE80] hover:text-[#3B443B] hover:border-[#4ADE80] text-[#3B443B] border-[#D8DFD8] cursor-pointer disabled:opacity-60'
                    }`}
                  >
                    <span>{shortShiftName}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Exact 5 Quick 1-Tap Status Buttons (`حاضر` | `بديل` | `إجازة / راحة` | `إجازة مرضية` | `غائب`) */}
        <div className="grid grid-cols-5 gap-1">
          {(
            [
              {
                key: 'manual_present' as const,
                label: 'حاضر',
                active: isAuto || isManual,
                activeCls:
                  'bg-[#4ADE80] text-[#1B241D] border-[#22C55E] shadow-xs',
              },
              {
                key: 'substitute' as const,
                label: 'بديل',
                active: isSubstitute,
                activeCls:
                  'bg-[#DBEAFE] text-[#1E40AF] border-[#60A5FA] shadow-xs',
              },
              {
                key: 'day_off' as const,
                label: 'إجازة / راحة',
                active: isOffOrLeave,
                activeCls:
                  'bg-[#3B443B] text-white border-[#3B443B] shadow-xs',
              },
              {
                key: 'sick_leave' as const,
                label: 'إجازة مرضية',
                active: isSickLeave,
                activeCls:
                  'bg-[#FEF3C7] text-[#92400E] border-[#F59E0B] shadow-xs',
              },
              {
                key: 'absent' as const,
                label: 'غائب',
                active: isAbsent,
                activeCls:
                  'bg-[#FEE2E2] text-[#991B1B] border-[#F87171] shadow-xs',
              },
            ] as const
          ).map((btn) => (
            <button
              key={btn.key}
              type="button"
              disabled={isReadOnlyLocked}
              onClick={() => handleStatusChange(entry.userId, btn.key)}
              className={`px-1.5 py-1.5 rounded-xl border text-[10.5px] sm:text-[11px] font-black transition leading-tight ${
                btn.active
                  ? btn.activeCls
                  : 'bg-[#F8FAF8] hover:bg-[#EEF2EE] text-[#3B443B] border-[#D8DFD8]'
              } disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        {/* Middle Controls: Start/End Time Selector (15:00 -> 00:00) + Status Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {/* Start/End Time Selector — shown for On-Duty cards (uniformly locked to 23:00 → 08:00 on Night Shift) */}
          {inDutySection && (
            <div className="space-y-1">
              <label className="block text-[10px] font-extrabold text-[#4B5563]">
                {selectedShift === 'night'
                  ? isAr
                    ? 'وقت الوردية الليلية الموحّد (23:00 → 08:00)'
                    : 'Unified Night Shift (23:00 → 08:00)'
                  : isAr
                    ? 'وقت الدوام (من → إلى)'
                    : 'Shift Hours (From → To)'}
              </label>
              <div
                dir="ltr"
                className="flex items-center gap-1.5 bg-[#F4F6F4] border border-[#D8DFD8] rounded-xl px-2 py-1.5"
              >
                <select
                  aria-label={isAr ? 'بداية الدوام' : 'Shift Start'}
                  value={fromVal}
                  disabled={isReadOnlyLocked || selectedShift === 'night'}
                  onChange={(e) =>
                    handleUpdateShiftHours(
                      entry.userId,
                      'shiftFrom',
                      e.target.value
                    )
                  }
                  className="flex-1 bg-white border border-[#D8DFD8] rounded-lg px-2 py-1 text-xs font-mono-tabular font-extrabold text-[#3B443B] focus:outline-none focus:border-[#3B443B] disabled:opacity-75 disabled:cursor-not-allowed"
                >
                  {WHOLE_HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#3B443B] shrink-0" />
                <select
                  aria-label={isAr ? 'نهاية الدوام' : 'Shift End'}
                  value={toVal}
                  disabled={isReadOnlyLocked || selectedShift === 'night'}
                  onChange={(e) =>
                    handleUpdateShiftHours(
                      entry.userId,
                      'shiftTo',
                      e.target.value
                    )
                  }
                  className="flex-1 bg-white border border-[#D8DFD8] rounded-lg px-2 py-1 text-xs font-mono-tabular font-extrabold text-[#3B443B] focus:outline-none focus:border-[#3B443B] disabled:opacity-75 disabled:cursor-not-allowed"
                >
                  {WHOLE_HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Status Dropdown Selector */}
          <div className={`space-y-1 ${inDutySection ? '' : 'sm:col-span-2'}`}>
            <label className="block text-[10px] font-extrabold text-[#4B5563]">
              {isAr ? 'حالة التحضير' : 'Attendance Status'}
            </label>
            <select
              aria-label={isAr ? 'حالة التحضير' : 'Attendance Status'}
              value={selectValue}
              disabled={isReadOnlyLocked}
              onChange={(e) =>
                handleStatusChange(
                  entry.userId,
                  e.target.value as CanonicalAttendanceStatus
                )
              }
              className={`w-full rounded-xl border px-3 py-2 text-xs font-extrabold focus:outline-none transition disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer ${
                isAuto
                  ? 'bg-[#4ADE80]/20 border-[#4ADE80] text-[#3B443B]'
                  : isManual
                    ? 'bg-[#DCFCE7] border-[#86EFAC] text-[#166534]'
                    : isSubstitute
                      ? 'bg-[#DBEAFE] border-[#93C5FD] text-[#1E40AF]'
                      : isSickLeave
                        ? 'bg-[#FEF3C7] border-[#FCD34D] text-[#92400E]'
                        : isAbsent
                          ? 'bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
                          : isUnmarked
                            ? 'bg-white border-[#D8DFD8] text-[#4B5563]'
                            : 'bg-[#EEF2EE] border-[#C6D2C6] text-[#3B443B]'
              }`}
            >
              {isUnmarked && (
                <option value="unmarked">
                  {isAr ? 'بانتظار التحضير' : 'Unmarked'}
                </option>
              )}
              {isAuto && (
                <option value="auto_present">
                  {isAr ? 'حاضر آلي (مسجل تلقائياً)' : 'Auto Present (Automatic)'}
                </option>
              )}
              <option value="manual_present">
                {isAr ? 'حاضر' : 'Present'}
              </option>
              <option value="substitute">
                {isAr ? 'بديل' : 'Substitute'}
              </option>
              <option value="day_off">
                {isAr ? 'إجازة / راحة' : 'Leave / Off'}
              </option>
              <option value="sick_leave">
                {isAr ? 'إجازة مرضية' : 'Sick Leave'}
              </option>
              <option value="absent">{isAr ? 'غائب' : 'Absent'}</option>
            </select>
          </div>
        </div>

        {/* Single Clean Absence Reason Field — ONLY shown when status is `absent` */}
        {isAbsent && (
          <div className="pt-1 space-y-1.5">
            <label className="block text-[11px] font-extrabold text-[#991B1B]">
              {isAr ? 'سبب الغياب *' : 'Absence Reason *'}
            </label>
            <input
              type="text"
              list={`absence-presets-${entry.userId}`}
              value={entry.reason || ''}
              disabled={isReadOnlyLocked}
              onChange={(e) =>
                handleUpdateAbsenceReason(entry.userId, e.target.value)
              }
              placeholder={
                isAr
                  ? 'اكتب سبب الغياب أو اختر من المقترحات...'
                  : 'Enter absence reason or pick a suggestion...'
              }
              className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold bg-white text-[#3B443B] focus:outline-none disabled:opacity-70 disabled:cursor-not-allowed ${
                missingReason
                  ? 'border-[#DC2626] ring-1 ring-[#DC2626]'
                  : 'border-[#FCA5A5] focus:border-[#991B1B]'
              }`}
            />
            <datalist id={`absence-presets-${entry.userId}`}>
              {ABSENCE_REASON_PRESETS.map((preset) => (
                <option key={preset.id} value={isAr ? preset.ar : preset.en} />
              ))}
            </datalist>
            {!isReadOnlyLocked && (
              <div className="flex flex-wrap gap-1">
                {ABSENCE_REASON_PRESETS.map((preset) => {
                  const label = isAr ? preset.ar : preset.en;
                  const active = (entry.reason || '').trim() === label;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        handleUpdateAbsenceReason(entry.userId, label)
                      }
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition cursor-pointer ${
                        active
                          ? 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]'
                          : 'bg-white text-[#4B5563] border-[#D8DFD8] hover:border-[#FCA5A5]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  if (!hasRosterAccess) {
    return (
      <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-sm p-6 sm:p-8 text-center space-y-3 max-w-xl mx-auto">
        <div className="w-12 h-12 rounded-2xl bg-[#3B443B] text-[#4ADE80] flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-base sm:text-lg font-black text-[#3B443B]">
          {isAr
            ? 'إدارة كشف تحضير الشفت مخصصة للمشرفين والإدارة فقط'
            : 'Shift Roster Management Restricted to Supervisors & Management'}
        </h2>
        <p className="text-xs sm:text-sm text-[#4B5563] leading-relaxed">
          {isAr
            ? 'يتم تسجيل حضورك الشخصي تلقائياً (حاضر آلي) عند تسجيل الدخول إلى التطبيق خلال موعد ورديتك المحددة. صلاحية إدارة الكشف الشامل وإضافة الموظفين والمشاركة محصورة بمدير السلامة، نائب المدير، أول مشرف، ومشرف السلامة.'
            : 'Your personal attendance is logged automatically (Auto Present) upon opening the app during your assigned shift. Full roster editing and sharing is restricted to Safety Management and Shift Supervisors.'}
        </p>
      </div>
    );
  }

  return (
    <div ref={formTopRef} className="space-y-5">
      {/* Executive Pullman Zamzam Makkah Hero Banner */}
      <div className="rounded-2xl bg-[#3B443B] text-white p-5 sm:p-6 shadow-sm border border-[#2F372F]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-[11px] font-extrabold text-[#4ADE80] tracking-wide">
              <UserCheck className="w-4 h-4" />
              <span>
                {isAr
                  ? 'إدارة السلامة · فندق بولمان زمزم مكة'
                  : 'Pullman Zamzam Makkah — Safety Department'}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              {isAr
                ? 'تحضير الشفت والورديات اليومية'
                : 'Daily Shift Attendance & Roster'}
            </h1>
            <p className="text-xs sm:text-sm text-[#D6DFD7] max-w-2xl leading-relaxed">
              {isAr
                ? 'كشف مستقل لكل وردية (صباحي / مسائي / ليلي) يعرض طاقم الشفت المختار فقط مع تسجيل «حاضر آلي» تلقائياً عند دخول الموظف للتطبيق.'
                : 'Isolated roster per shift (Morning / Evening / Night) displaying only officers scheduled for the selected shift, with automatic Auto Present login tracking.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-extrabold text-white font-mono-tabular">
              <Calendar className="w-4 h-4 text-[#4ADE80]" />
              <span>{todayDate}</span>
            </span>
            {isEditingArchiveDate && (
              <button
                type="button"
                onClick={() => setCustomEditDate(null)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isAr ? 'العودة لتاريخ اليوم' : 'Back to Today'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Isolated Shift Selection Tabs (Morning / Evening / Night) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {SHIFT_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = selectedShift === tab.id;
          const savedForTab = todayRecordsByShift[tab.id];
          const tabFilteredEntries = savedForTab
            ? (savedForTab.entries || []).filter(
                (e) => !isExcludedEntry(e, users)
              )
            : [];
          const tabSummary = savedForTab
            ? computeAttendanceSummary(tabFilteredEntries)
            : null;
          const tabUnmarked = savedForTab
            ? tabFilteredEntries.filter(
                (e) => resolveCanonicalAttendanceStatus(e) === 'unmarked'
              ).length
            : 0;
          const tabOnDuty = tabSummary
            ? tabSummary.present + (tabSummary.substitute || 0)
            : 0;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setCustomEditDate(null);
                setSelectedShift(tab.id);
              }}
              className={`rounded-2xl p-3 sm:p-4 border text-start transition cursor-pointer ${
                isActive
                  ? 'bg-[#3B443B] text-white border-[#3B443B] shadow-md'
                  : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-[#4ADE80]/20 text-[#4ADE80]'
                        : 'bg-[#F4F6F4] text-[#3B443B]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold truncate">
                      {isAr ? tab.arTitle : tab.enTitle}
                    </div>
                    <div
                      dir="ltr"
                      className={`text-[10px] sm:text-[11px] font-mono-tabular ${
                        isActive ? 'text-[#C8D3C9]' : 'text-[#4B5563]'
                      }`}
                    >
                      {tab.hoursLabel}
                    </div>
                  </div>
                </div>
                {tabSummary && (
                  <div className="hidden sm:flex items-center gap-1 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold font-mono-tabular ${
                        isActive
                          ? 'bg-[#4ADE80] text-[#3B443B]'
                          : 'bg-[#DCFCE7] text-[#166534]'
                      }`}
                    >
                      {tabOnDuty} {isAr ? 'مباشر' : 'on duty'}
                    </span>
                    {tabUnmarked > 0 && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold font-mono-tabular ${
                          isActive
                            ? 'bg-white/15 text-white'
                            : 'bg-[#F4F6F4] text-[#4B5563] border border-[#D8DFD8]'
                        }`}
                      >
                        {isAr ? 'بانتظار:' : 'Pending:'} {tabUnmarked}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* "مُعدّ الكشف" Header Card (Submitter Name + Remaining Unlogged Count for the Day + Add Officer CTA) */}
      <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-sm p-4 sm:p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#3B443B] text-[#4ADE80] flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-[#4B5563]">
                  {isAr ? 'مُعدّ الكشف:' : 'Roster Submitter:'}
                </span>
                <span className="text-sm font-black text-[#3B443B]">
                  {submitterDisplayName}
                </span>
                {isEditingExisting && (
                  <span className="px-2 py-0.5 rounded-md bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] text-[10px] font-extrabold">
                    {isAr ? 'محفوظ اليوم' : 'Saved Today'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#4B5563]">
                <span>
                  {isAr ? 'المتبقي بدون تسجيل اليوم:' : 'Remaining unlogged today:'}{' '}
                  <strong className="font-mono-tabular text-[#3B443B]">
                    {dayCoverageStats.remainingCount}
                  </strong>{' '}
                  {isAr
                    ? `من إجمالي ${dayCoverageStats.totalEligible} موظف`
                    : `of ${dayCoverageStats.totalEligible} staff`}
                </span>
                <span className="text-[#D8DFD8]">|</span>
                <span>
                  {isAr ? 'طاقم هذا الشفت:' : 'In this shift:'}{' '}
                  <strong className="font-mono-tabular text-[#3B443B]">
                    {liveStats.totalInShift}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isReadOnlyLocked && importablePrevShiftEntries.length > 0 && (
              <button
                type="button"
                onClick={handleImportPreviousShiftTeam}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4F6F4] hover:bg-[#E7ECE7] border border-[#D8DFD8] text-[#3B443B] text-xs font-extrabold transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#3B443B]" />
                <span>
                  {isAr
                    ? `استيراد طاقم الشفت السابق (${importablePrevShiftEntries.length})`
                    : `Import Prev Shift (${importablePrevShiftEntries.length})`}
                </span>
              </button>
            )}
            {!isReadOnlyLocked && (
              <button
                type="button"
                onClick={handleOpenAddModal}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs sm:text-sm font-black shadow-xs transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {isAr ? 'إضافة موظف للكشف' : 'Add Officer to Roster'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Post-Approval Record Lock Banner */}
      {isCurrentRosterLocked && activeSavedRecord && (
        <div
          className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            canUnlockRoster
              ? 'bg-[#3B443B] text-white border-[#2F372F]'
              : 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <Lock
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                canUnlockRoster ? 'text-[#4ADE80]' : 'text-[#991B1B]'
              }`}
            />
            <div className="space-y-0.5">
              <p className="text-xs sm:text-sm font-black">
                {isAr
                  ? 'تم الاعتماد النهائي من مدير السلامة — الكشف مقفل للقراءة فقط'
                  : 'Final Approved by Safety Manager — Roster Locked (Read-Only)'}
              </p>
              <p
                className={`text-[11px] font-semibold ${
                  canUnlockRoster ? 'text-[#D6DFD7]' : 'text-[#991B1B]/85'
                }`}
              >
                {activeSavedRecord.managerApprovedBy
                  ? `${isAr ? 'بواسطة:' : 'Approved by:'} ${activeSavedRecord.managerApprovedBy}`
                  : ''}
                {activeSavedRecord.managerApprovedAt
                  ? ` · ${formatMakkahTimestamp(activeSavedRecord.managerApprovedAt)}`
                  : ''}
              </p>
            </div>
          </div>
          {canUnlockRoster && onUnlockAttendance && (
            <button
              type="button"
              onClick={() => onUnlockAttendance(activeSavedRecord)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black transition cursor-pointer shrink-0"
            >
              <Unlock className="w-4 h-4" />
              <span>{isAr ? 'فتح قفل الكشف للتعديل' : 'Unlock Roster'}</span>
            </button>
          )}
        </div>
      )}

      {/* Main Isolated Shift Form */}
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* SECTION 1 (Top): المتواجدون في الشفت */}
        <section className="bg-white rounded-2xl border border-[#D8DFD8] shadow-sm overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-[#F8FAF8] border-b border-[#D8DFD8] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#3B443B]" />
              <h2 className="text-sm sm:text-base font-black text-[#3B443B]">
                {isAr ? 'المتواجدون في الشفت' : 'On-Duty Shift Roster'}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-[#3B443B] text-white text-[11px] font-mono-tabular font-extrabold">
                {onDutySectionEntries.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
              <span className="px-2 py-0.5 rounded-md bg-[#4ADE80] text-[#3B443B] border border-[#22C55E]">
                {isAr ? 'حاضر:' : 'Present:'}{' '}
                <span className="font-mono-tabular">{liveStats.present}</span>
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#DBEAFE] text-[#1E40AF] border border-[#93C5FD]">
                {isAr ? 'بديل:' : 'Substitute:'}{' '}
                <span className="font-mono-tabular">{liveStats.substitute}</span>
              </span>
              {liveStats.unmarked > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-[#F4F6F4] text-[#4B5563] border border-[#D8DFD8]">
                  {isAr ? 'بانتظار التحضير:' : 'Unmarked:'}{' '}
                  <span className="font-mono-tabular">{liveStats.unmarked}</span>
                </span>
              )}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            {onDutySectionEntries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#C6D2C6] bg-[#F8FAF8] p-6 text-center space-y-3">
                <p className="text-xs sm:text-sm font-semibold text-[#4B5563]">
                  {isAr
                    ? `لا يوجد موظفون مضافون في ${getShiftLabel('ar', selectedShift)} حتى الآن. سيظهر الموظف تلقائياً كـ «حاضر آلي» فور فتح التطبيق أثناء الوردية، أو يمكنك إضافة موظفي الشفت يدوياً.`
                    : `No officers listed in ${getShiftLabel('en', selectedShift)} yet. Officers appear automatically as Auto Present upon app login, or you can add shift officers manually.`}
                </p>
                {!isReadOnlyLocked && (
                  <button
                    type="button"
                    onClick={handleOpenAddModal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-xs font-extrabold transition cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>
                      {isAr ? '+ إضافة موظف للكشف' : '+ Add Officer to Roster'}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {onDutySectionEntries.map((entry) => renderOfficerCard(entry))}
              </div>
            )}
          </div>
        </section>

        {/* SECTION 2 (Below): الغياب / الإجازة / الراحة */}
        <section className="bg-white rounded-2xl border border-[#D8DFD8] shadow-sm overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 bg-[#F8FAF8] border-b border-[#D8DFD8] flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <CalendarOff className="w-4 h-4 text-[#3B443B]" />
              <h2 className="text-sm sm:text-base font-black text-[#3B443B]">
                {isAr
                  ? 'الإجازات / الراحة / الغياب'
                  : 'Leave / Off / Absence'}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-[#3B443B] text-white text-[11px] font-mono-tabular font-extrabold">
                {offAbsentSectionEntries.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
              <span className="px-2 py-0.5 rounded-md bg-[#EEF2EE] text-[#3B443B] border border-[#C6D2C6]">
                {isAr ? 'إجازة / راحة:' : 'Leave / Off:'}{' '}
                <span className="font-mono-tabular">{liveStats.offLeave}</span>
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D]">
                {isAr ? 'إجازة مرضية:' : 'Sick Leave:'}{' '}
                <span className="font-mono-tabular">{liveStats.sickLeave}</span>
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5]">
                {isAr ? 'غائب:' : 'Absent:'}{' '}
                <span className="font-mono-tabular">{liveStats.absent}</span>
              </span>
            </div>
          </div>

          <div className="p-4 sm:p-5">
            {offAbsentSectionEntries.length === 0 ? (
              <p className="text-xs text-[#4B5563] text-center py-3">
                {isAr
                  ? 'لا توجد حالات غياب أو إجازة أو راحة في هذا الشفت حالياً. عند تغيير حالة أي موظف إلى (إجازة / راحة / إجازة مرضية / غائب) ينتقل تلقائياً إلى هذا القسم.'
                  : 'No absence, leave, or day-off records in this shift. Officers marked Leave/Off, Sick Leave, or Absent move here automatically.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {offAbsentSectionEntries.map((entry) =>
                  renderOfficerCard(entry)
                )}
              </div>
            )}
          </div>
        </section>

        {/* SECTION 3: الملخص التشغيلي للوردية (تلقائي) + Save/Share Controls */}
        <section className="bg-white rounded-2xl border border-[#D8DFD8] shadow-sm p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="shift-operational-summary"
              className="text-xs sm:text-sm font-black text-[#3B443B] flex items-center gap-2"
            >
              <FileText className="w-4 h-4 text-[#3B443B]" />
              <span>
                {isAr
                  ? 'الملخص التشغيلي للوردية (تلقائي)'
                  : 'Operational Shift Summary (Automatic)'}
              </span>
            </label>
            {notesTouched && (
              <button
                type="button"
                onClick={() => {
                  setNotesTouched(false);
                  setNotes(
                    buildAutoArabicShiftSummary({
                      present: liveStats.present,
                      substitute: liveStats.substitute,
                      offLeave: liveStats.offLeave,
                      sickLeave: liveStats.sickLeave,
                      absent: liveStats.absent,
                      unmarked: liveStats.unmarked,
                    })
                  );
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F6F4] hover:bg-[#E7ECE7] border border-[#D8DFD8] text-[11px] font-bold text-[#3B443B] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{isAr ? 'استعادة التلقائي' : 'Reset Auto'}</span>
              </button>
            )}
          </div>

          <textarea
            id="shift-operational-summary"
            rows={2}
            value={notes}
            disabled={isReadOnlyLocked}
            onChange={(e) => {
              setNotes(e.target.value);
              setNotesTouched(true);
            }}
            className="w-full rounded-xl border border-[#D8DFD8] px-3.5 py-2.5 text-xs sm:text-sm text-[#3B443B] bg-[#F8FAF8] focus:bg-white focus:outline-none focus:border-[#3B443B] disabled:opacity-70 disabled:cursor-not-allowed"
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-[#E4E9E4]">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
              <span className="px-2 py-0.5 rounded-md bg-[#4ADE80] text-[#1B241D]">
                {isAr ? 'حاضر:' : 'Present:'}{' '}
                <span className="font-mono-tabular">{liveStats.present}</span>
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#DBEAFE] text-[#1E40AF]">
                {isAr ? 'بديل:' : 'Sub:'}{' '}
                <span className="font-mono-tabular">{liveStats.substitute}</span>
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#EEF2EE] text-[#3B443B]">
                {isAr ? 'إجازة / راحة:' : 'Leave / Off:'}{' '}
                <span className="font-mono-tabular">{liveStats.offLeave}</span>
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#92400E]">
                {isAr ? 'إجازة مرضية:' : 'Sick:'}{' '}
                <span className="font-mono-tabular">{liveStats.sickLeave}</span>
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B]">
                {isAr ? 'غائب:' : 'Absent:'}{' '}
                <span className="font-mono-tabular">{liveStats.absent}</span>
              </span>
              {liveStats.unmarked > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-[#F4F6F4] text-[#4B5563] border border-[#D8DFD8]">
                  {isAr ? 'بانتظار التحضير:' : 'Pending:'}{' '}
                  <span className="font-mono-tabular">{liveStats.unmarked}</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeSavedRecord && (
                <>
                  {onPrintAttendance && (
                    <button
                      type="button"
                      onClick={() => onPrintAttendance(activeSavedRecord)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-[#133A2A] text-[#133A2A] hover:bg-[#F4F7F5] text-xs font-extrabold transition cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      <span>{isAr ? 'طباعة A4' : 'Print A4'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShareRecord(activeSavedRecord)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-[#133A2A] text-[#133A2A] hover:bg-[#F4F7F5] text-xs font-extrabold transition cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>{isAr ? 'مشاركة البطاقة' : 'Share Card'}</span>
                  </button>
                </>
              )}

              {activeSavedRecord &&
                !isCurrentRosterLocked &&
                canUnlockRoster &&
                onApproveAndLockAttendance && (
                  <button
                    type="button"
                    onClick={() => onApproveAndLockAttendance(activeSavedRecord)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-xs font-black shadow-sm transition cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>
                      {isAr
                        ? 'الاعتماد النهائي وقفل الكشف'
                        : 'Final Approve & Lock'}
                    </span>
                  </button>
                )}

              {!isReadOnlyLocked && (
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs sm:text-sm font-black shadow-sm transition cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {isEditingExisting
                      ? isAr
                        ? 'تحديث واعتماد كشف الوردية'
                        : 'Update & Confirm Shift Roster'
                      : isAr
                        ? 'اعتماد وحفظ كشف الوردية'
                        : 'Submit & Save Shift Roster'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </section>
      </form>

      {/* Archived Shift Attendance History */}
      <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[#D8DFD8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#3B443B]" />
            <h2 className="text-sm sm:text-base font-black text-[#3B443B]">
              {isAr
                ? 'سجل كشوف التحضير المحفوظة'
                : 'Saved Shift Attendance Archive'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={historyFilterDate}
              onChange={(e) => setHistoryFilterDate(e.target.value)}
              className="rounded-xl border border-[#D8DFD8] px-3 py-1.5 text-xs font-mono-tabular text-[#3B443B]"
            />
            {historyFilterDate && (
              <button
                type="button"
                onClick={() => setHistoryFilterDate('')}
                className="px-2.5 py-1.5 rounded-xl bg-[#F4F6F4] text-xs font-bold text-[#3B443B] cursor-pointer"
              >
                {isAr ? 'الكل' : 'All'}
              </button>
            )}
          </div>
        </div>

        {archivedRecords.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#4B5563]">
            {isAr
              ? 'لا توجد كشوف تحضير محفوظة في الأرشيف بعد.'
              : 'No archived shift attendance rosters yet.'}
          </div>
        ) : (
          <div className="divide-y divide-[#E4E9E4]">
            {archivedRecords.slice(0, 20).map((rec) => {
              const filteredRecEntries = (rec.entries || []).filter(
                (e) => !isExcludedEntry(e, users)
              );
              const sum = computeAttendanceSummary(filteredRecEntries);
              const offLeave = (sum.dayOff || 0) + (sum.officialLeave || 0);
              const sickLeave = sum.sickLeave || 0;
              const substituteCount = sum.substitute || 0;
              const unmarkedCount = filteredRecEntries.filter(
                (e) => resolveCanonicalAttendanceStatus(e) === 'unmarked'
              ).length;
              const rowLocked = isRecordLockedAfterApproval(rec);
              const canEditRow =
                hasRosterAccess && (!rowLocked || canUnlockRoster);
              return (
                <div
                  key={`${rec.date}-${rec.shift}`}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAF8] transition"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold">
                        <CalendarCheck2 className="w-3.5 h-3.5" />
                        {getShiftLabel(lang, rec.shift)}
                      </span>
                      <span className="text-xs font-mono-tabular font-extrabold text-[#3B443B]">
                        {rec.date}
                      </span>
                      {rowLocked && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] text-[10px] font-extrabold">
                          <Lock className="w-3 h-3" />
                          <span>{isAr ? 'معتمد ومقفل' : 'Approved & Locked'}</span>
                        </span>
                      )}
                      <span className="text-[11px] text-[#4B5563]">
                        {isAr ? 'مُعدّ الكشف:' : 'By:'}{' '}
                        <strong className="text-[#3B443B]">
                          {rec.editedByName || rec.supervisorName}
                        </strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <span className="px-2 py-0.5 rounded bg-[#4ADE80] text-[#1B241D]">
                        {isAr ? 'حاضر' : 'Present'}: {sum.present}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#DBEAFE] text-[#1E40AF]">
                        {isAr ? 'بديل' : 'Sub'}: {substituteCount}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#EEF2EE] text-[#3B443B]">
                        {isAr ? 'إجازة / راحة' : 'Leave/Off'}: {offLeave}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E]">
                        {isAr ? 'إجازة مرضية' : 'Sick'}: {sickLeave}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#FEE2E2] text-[#991B1B]">
                        {isAr ? 'غائب' : 'Absent'}: {sum.absent}
                      </span>
                      {unmarkedCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-[#F4F6F4] text-[#4B5563] border border-[#D8DFD8]">
                          {isAr ? 'بانتظار التحضير' : 'Pending'}: {unmarkedCount}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {canEditRow && (
                      <button
                        type="button"
                        onClick={() => handleLoadSavedRecordForEdit(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#DCFCE7] hover:bg-[#BBF7D0] border border-[#86EFAC] text-[#166534] text-xs font-extrabold cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>{isAr ? 'تعديل' : 'Edit'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewRecord(rec)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F4F6F4] hover:bg-[#E4EAE4] text-[#3B443B] text-xs font-bold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isAr ? 'عرض' : 'View'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShareRecord(rec)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#133A2A] hover:bg-[#0E2B1F] text-[#4ADE80] text-xs font-bold cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{isAr ? 'بطاقة PNG' : 'PNG Card'}</span>
                    </button>
                    {onPrintAttendance && (
                      <button
                        type="button"
                        onClick={() => onPrintAttendance(rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#F4F7F5] border border-[#133A2A] text-[#133A2A] text-xs font-bold cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>{isAr ? 'طباعة A4' : 'A4'}</span>
                      </button>
                    )}
                    {canManageRecords && (
                      <SuperAdminRecordActions
                        lang={lang}
                        canManage={canManageRecords}
                        onEdit={() =>
                          onAdminEditAttendance
                            ? onAdminEditAttendance(rec)
                            : handleLoadSavedRecordForEdit(rec)
                        }
                        onDelete={() => onAdminDeleteAttendance?.(rec)}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* "+ إضافة موظف للكشف" Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmAddOfficer}
            className="w-full max-w-md bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl overflow-hidden"
          >
            <div className="bg-[#3B443B] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#4ADE80]/20 text-[#4ADE80] flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black">
                    {isAr ? 'إضافة موظف للكشف' : 'Add Officer to Roster'}
                  </h3>
                  <p className="text-[11px] text-[#C8D3C9]">
                    {getShiftLabel(lang, selectedShift)} · {todayDate}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1.5 rounded-lg text-white/80 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                  {isAr ? 'اختر الموظف' : 'Select Officer'}
                </label>
                <select
                  value={addTargetUserId}
                  onChange={(e) => setAddTargetUserId(e.target.value)}
                  required
                  className="w-full rounded-xl border border-[#D8DFD8] px-3 py-2.5 text-sm font-semibold text-[#3B443B] bg-white"
                >
                  {addableOfficers.map((u) => {
                    const otherShift = otherShiftsLoggedTodayMap.get(u.id);
                    const otherShiftHint = otherShift
                      ? isAr
                        ? ` · مسجل في ${getShiftLabel('ar', otherShift)}`
                        : ` · in ${getShiftLabel('en', otherShift)}`
                      : '';
                    return (
                      <option key={u.id} value={u.id}>
                        {getLocalizedUserName(u, lang)} (#{u.loginId}) —{' '}
                        {getRoleLabel(lang, u.role)}
                        {otherShiftHint}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                  {isAr ? 'الحالة' : 'Status'}
                </label>
                <select
                  value={addStatus === 'unmarked' ? 'manual_present' : addStatus}
                  onChange={(e) =>
                    setAddStatus(
                      e.target.value as
                        | 'manual_present'
                        | 'substitute'
                        | 'absent'
                        | 'day_off'
                        | 'sick_leave'
                    )
                  }
                  className="w-full rounded-xl border border-[#D8DFD8] px-3 py-2.5 text-xs font-extrabold text-[#3B443B] bg-white"
                >
                  <option value="manual_present">
                    {isAr ? 'حاضر' : 'Present'}
                  </option>
                  <option value="substitute">
                    {isAr ? 'بديل' : 'Substitute'}
                  </option>
                  <option value="day_off">
                    {isAr ? 'إجازة / راحة' : 'Leave / Off'}
                  </option>
                  <option value="sick_leave">
                    {isAr ? 'إجازة مرضية' : 'Sick Leave'}
                  </option>
                  <option value="absent">{isAr ? 'غائب' : 'Absent'}</option>
                </select>
              </div>

              {/* Start & End Time Selector for On-Duty */}
              {(addStatus === 'unmarked' ||
                addStatus === 'manual_present' ||
                addStatus === 'substitute') && (
                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8]">
                  <div>
                    <label className="block text-[11px] font-extrabold text-[#3B443B] mb-1">
                      {isAr ? 'بداية الدوام (من)' : 'Start Time'}
                    </label>
                    <select
                      value={selectedShift === 'night' ? '23:00' : addStartHour}
                      disabled={selectedShift === 'night'}
                      onChange={(e) => {
                        setAddStartHour(e.target.value);
                        setAddEndHour(computeWholeHourCheckout(e.target.value));
                      }}
                      className="w-full rounded-lg border border-[#D8DFD8] bg-white px-2.5 py-2 text-xs font-mono-tabular font-bold text-[#3B443B] disabled:opacity-75 disabled:cursor-not-allowed"
                    >
                      {WHOLE_HOUR_OPTIONS.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold text-[#3B443B] mb-1">
                      {isAr ? 'نهاية الدوام (إلى)' : 'End Time'}
                    </label>
                    <select
                      value={selectedShift === 'night' ? '08:00' : addEndHour}
                      disabled={selectedShift === 'night'}
                      onChange={(e) => setAddEndHour(e.target.value)}
                      className="w-full rounded-lg border border-[#D8DFD8] bg-white px-2.5 py-2 text-xs font-mono-tabular font-bold text-[#3B443B] disabled:opacity-75 disabled:cursor-not-allowed"
                    >
                      {WHOLE_HOUR_OPTIONS.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Single Clean Absence Reason ONLY when `absent` */}
              {addStatus === 'absent' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-extrabold text-[#991B1B]">
                    {isAr ? 'سبب الغياب *' : 'Absence Reason *'}
                  </label>
                  <input
                    type="text"
                    list="add-modal-absence-presets"
                    value={addAbsenceReason}
                    onChange={(e) => setAddAbsenceReason(e.target.value)}
                    placeholder={
                      isAr ? 'اكتب سبب الغياب...' : 'Enter absence reason...'
                    }
                    className="w-full rounded-xl border border-[#FCA5A5] px-3 py-2 text-xs text-[#3B443B]"
                  />
                  <datalist id="add-modal-absence-presets">
                    {ABSENCE_REASON_PRESETS.map((p) => (
                      <option key={p.id} value={isAr ? p.ar : p.en} />
                    ))}
                  </datalist>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#D8DFD8] text-xs font-bold text-[#3B443B] cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{isAr ? 'إضافة للكشف' : 'Add to Roster'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Record Preview Modal */}
      {previewRecord && (
        <div
          className="fixed inset-0 z-[95] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl overflow-hidden">
            <div className="bg-[#3B443B] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black">
                  {getShiftLabel(lang, previewRecord.shift)} ·{' '}
                  {previewRecord.date}
                </h3>
                <p className="text-[11px] text-[#C8D3C9]">
                  {isAr ? 'مُعدّ الكشف:' : 'Prepared by:'}{' '}
                  {previewRecord.editedByName || previewRecord.supervisorName}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {onPrintAttendance && (
                  <button
                    type="button"
                    onClick={() => onPrintAttendance(previewRecord)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>{isAr ? 'طباعة A4' : 'Print A4'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewRecord(null)}
                  className="p-1.5 rounded-lg text-white/80 hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {(() => {
              const previewEntries = (previewRecord.entries || []).filter(
                (ent) => !isExcludedEntry(ent, users)
              );
              const previewSum = computeAttendanceSummary(previewEntries);
              const previewSub = previewSum.substitute || 0;
              const previewOffLeave =
                (previewSum.dayOff || 0) + (previewSum.officialLeave || 0);
              const previewSick = previewSum.sickLeave || 0;
              const previewUnmarked = previewEntries.filter(
                (ent) => resolveCanonicalAttendanceStatus(ent) === 'unmarked'
              ).length;
              const dynamicPreviewNotes = resolveDynamicShiftSummaryNotes(
                previewRecord,
                previewEntries
              );
              return (
                <div className="p-5 overflow-y-auto space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    <span className="px-2 py-0.5 rounded bg-[#4ADE80] text-[#1B241D]">
                      {isAr ? 'حاضر' : 'Present'}: {previewSum.present}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#DBEAFE] text-[#1E40AF]">
                      {isAr ? 'بديل' : 'Sub'}: {previewSub}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#EEF2EE] text-[#3B443B]">
                      {isAr ? 'إجازة / راحة' : 'Leave/Off'}: {previewOffLeave}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E]">
                      {isAr ? 'إجازة مرضية' : 'Sick'}: {previewSick}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FEE2E2] text-[#991B1B]">
                      {isAr ? 'غائب' : 'Absent'}: {previewSum.absent}
                    </span>
                    {previewUnmarked > 0 && (
                      <span className="px-2 py-0.5 rounded bg-[#F4F6F4] text-[#4B5563] border border-[#D8DFD8]">
                        {isAr ? 'بانتظار التحضير' : 'Pending'}: {previewUnmarked}
                      </span>
                    )}
                  </div>
                  <div className="divide-y divide-[#E4E9E4] rounded-xl border border-[#D8DFD8]">
                    {previewEntries.map((ent, idx) => {
                      const st = resolveCanonicalAttendanceStatus(ent);
                      const present = isOnDutyAttendanceEntry(ent);
                      const absReason =
                        st === 'absent' ? getEntryReasonText(ent, lang) : '';
                      return (
                        <div
                          key={`${ent.userId}-${idx}`}
                          className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-extrabold text-[#3B443B]">
                              {ent.userName}
                              {ent.loginId ? ` (#${ent.loginId})` : ''}
                            </div>
                            {present && (
                              <div className="text-[11px] text-[#4B5563] font-mono-tabular">
                                {ent.shiftFrom || '—'} - {ent.shiftTo || '—'}
                                {ent.checkInTimeLabel
                                  ? ` · ${isAr ? 'دخول' : 'In'} ${ent.checkInTimeLabel}`
                                  : ''}
                              </div>
                            )}
                            {present && ent.notes?.trim() && (
                              <div className="text-[11px] text-[#1E40AF] font-bold mt-0.5">
                                {ent.notes.trim()}
                              </div>
                            )}
                            {absReason && (
                              <div className="text-[11px] text-[#991B1B] font-semibold mt-0.5">
                                {isAr ? 'سبب الغياب:' : 'Reason:'} {absReason}
                              </div>
                            )}
                            {isOffOrLeaveEntry(ent) && (
                              <div className="text-[11px] text-[#4B5563] mt-0.5">
                                {st === 'sick_leave'
                                  ? isAr
                                    ? 'إجازة مرضية'
                                    : 'Sick Leave'
                                  : isAr
                                    ? 'إجازة / راحة'
                                    : 'Leave / Off'}
                              </div>
                            )}
                          </div>
                          {renderStatusBadge(st, lang)}
                        </div>
                      );
                    })}
                  </div>
                  {dynamicPreviewNotes && (
                    <div className="p-3 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] text-xs text-[#3B443B]">
                      <strong>
                        {isAr
                          ? 'الملخص التشغيلي للوردية:'
                          : 'Operational Shift Summary:'}
                      </strong>{' '}
                      {dynamicPreviewNotes}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Permanent Cloud Deletion Confirmation Modal */}
      {pendingDeleteEntry && (
        <div
          className="no-print fixed inset-0 z-[98] bg-[#1A201A]/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-[#FFFFFF] rounded-2xl border border-[#D8DFD8] shadow-2xl overflow-hidden">
            <div className="bg-[#3B443B] border-b-4 border-[#4ADE80] px-5 py-4 text-[#FFFFFF] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#FFFFFF]/10 border border-[#4ADE80]/40 text-[#4ADE80] flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <h3 className="text-sm sm:text-base font-black text-[#FFFFFF]">
                  تأكيد حذف التحضير نهائياً
                </h3>
              </div>
              <button
                type="button"
                disabled={deletingOfficerBusy}
                onClick={() => setPendingDeleteEntry(null)}
                className="p-1.5 rounded-lg text-[#FFFFFF]/80 hover:bg-[#FFFFFF]/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 bg-[#FFFFFF]">
              <p className="text-sm font-black text-[#3B443B] leading-relaxed">
                هل تريد حذف تحضير {pendingDeleteEntry.userName} نهائياً من هذا الكشف؟
              </p>
              <p className="text-xs font-medium text-[#4B5563] leading-relaxed">
                سيتم مسح سجل حضور هذا الموظف من قاعدة البيانات السحابية نهائياً ولن يعود للظهور عند تحديث الصفحة أو المزامنة التلقائية.
              </p>
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E4E9E4]">
                <button
                  type="button"
                  disabled={deletingOfficerBusy}
                  onClick={() => setPendingDeleteEntry(null)}
                  className="px-4 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] hover:bg-[#F4F6F4] text-xs font-extrabold text-[#3B443B] transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={deletingOfficerBusy}
                  onClick={() => void handleConfirmPermanentDeleteOfficer()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#991B1B] hover:bg-[#7F1D1D] text-[#FFFFFF] text-xs font-black transition cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {deletingOfficerBusy ? 'جارٍ الحذف...' : 'نعم، حذف نهائي'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Unified PNG + WhatsApp Share Modal */}
      {shareRecord && (
        <UnifiedPngShareModal
          open={Boolean(shareRecord)}
          lang={lang}
          refId={shareRecord.id}
          titleAr={`كشف ${getShiftLabel('ar', shareRecord.shift)}`}
          titleEn={`${getShiftLabel('en', shareRecord.shift)} Roster`}
          subtitleAr={`تاريخ ${shareRecord.date} · إدارة السلامة — بولمان زمزم مكة`}
          subtitleEn={`${shareRecord.date} · Safety Department — Pullman Zamzam Makkah`}
          filenamePrefix={`pullman-shift-${shareRecord.date}-${shareRecord.shift}`}
          initialText={buildShiftAttendanceWhatsAppText(shareRecord, lang)}
          generateCardBlob={() =>
            generateShiftAttendanceCardBlob(shareRecord, lang)
          }
          onClose={() => setShareRecord(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
}
