import {
  type Language,
  type ShiftAttendanceRecord,
  type ShiftType,
  type UserAccount,
} from '../types';
import { isPresentEntry } from './attendanceHelpers';
import {
  detectActiveShift,
  getOperationalShiftDate,
} from './makkahTime';
import {
  hasSupervisorRole,
  isQaTestAccount,
  isSafetyManagerAccount,
  isSupportAccount,
  SAFETY_MANAGER_BADGE_ID,
  SAFETY_MANAGER_USER_ID,
} from './permissions';

export interface QuickExecutionNoteChip {
  id: string;
  ar: string;
  en: string;
}

/**
 * 3 standard professional quick-fill execution notes for the "إنجاز المهمة | Complete Task" modal.
 */
export const TASK_COMPLETION_QUICK_NOTES: QuickExecutionNoteChip[] = [
  {
    id: 'preventive_tour',
    ar: 'تم تنفيذ الجولة الوقائية والتأكد من جاهزية الموقع وأنظمة السلامة.',
    en: 'Preventive tour completed; site and safety systems verified fully ready.',
  },
  {
    id: 'field_closure',
    ar: 'تمت المباشرة الميدانية وإغلاق الملاحظة وفق اشتراطات السلامة.',
    en: 'Field response completed and observation closed per safety standards.',
  },
  {
    id: 'hazard_free',
    ar: 'تم الفحص والتأكد من خلو الموقع من أي مخاطر تشغيلية.',
    en: 'Inspection completed; site verified free of operational hazards.',
  },
];

/**
 * Rotating instant motivational appreciation messages displayed to officers
 * immediately after completing or closing a task.
 */
export const OFFICER_TASK_COMPLETION_APPRECIATION: Array<{
  ar: string;
  en: string;
}> = [
  {
    ar: 'يعطيك العافية على سرعة الإنجاز والالتزام الميداني، جهودك محل فخر وتقدير إدارة السلامة.',
    en: 'Well done on your swift execution and field dedication — your efforts are a source of pride for the Safety Department.',
  },
  {
    ar: 'شكراً لتفانيك ودقة تنفيذك للمهام الميدانية — التزامك يعزز سلامة ضيوف الرحمن في فندق بولمان زمزم مكة.',
    en: 'Thank you for your precision and field commitment — your dedication elevates guest safety at Pullman Zamzam Makkah.',
  },
  {
    ar: 'أداء ميداني متميز وانضباط مهني رفيع، بارك الله في جهودك واستمر بهذا العطاء.',
    en: 'Outstanding field performance and professional discipline — thank you for your continuous excellence.',
  },
];

/**
 * Official static Arabic appreciation message automatically attached whenever
 * the Safety Manager (محمد العصيمي | 3569) issues a final approval.
 */
export const STATIC_MANAGER_APPROVAL_APPRECIATION_AR =
  'شكراً لالتزامك ودقة أدائك الميداني في الحفاظ على أعلى معايير السلامة لضيوف الرحمن في فندق بولمان زمزم مكة — استمر بهذا التميز.';

/**
 * Known appreciation strings (current static Arabic message + legacy historical lines)
 * so NotificationsModal renders both new and historical approvals cleanly inside
 * the Pullman "تقدير مدير السلامة" highlight box.
 */
export const MANAGER_APPROVAL_APPRECIATION: Array<{
  ar: string;
  en: string;
}> = [
  {
    ar: STATIC_MANAGER_APPROVAL_APPRECIATION_AR,
    en: 'Thank you for your commitment and precision in upholding the highest safety standards for guests at Pullman Zamzam Makkah — keep up this excellence.',
  },
  {
    ar: 'جهودك الميدانية محل تقدير إدارة السلامة، نشكر لك سرعة الاستجابة والانضباط المهني.',
    en: 'Your field efforts are deeply appreciated by Safety Management — thank you for your swift response and professional discipline.',
  },
  {
    ar: 'أداء متميز يعكس احترافية فريق السلامة، بارك الله في جهودك.',
    en: 'Distinguished performance reflecting the professionalism of our Safety Team — well done.',
  },
];

let officerRotationIndex = 0;

export function pickRotatingTaskCompletionAppreciation(lang: Language): string {
  const item =
    OFFICER_TASK_COMPLETION_APPRECIATION[
      officerRotationIndex % OFFICER_TASK_COMPLETION_APPRECIATION.length
    ];
  officerRotationIndex += 1;
  return lang === 'ar' ? item.ar : item.en;
}

export function pickRotatingManagerApprovalAppreciation(): {
  ar: string;
  en: string;
} {
  return {
    ar: STATIC_MANAGER_APPROVAL_APPRECIATION_AR,
    en: STATIC_MANAGER_APPROVAL_APPRECIATION_AR,
  };
}

/**
 * Detects if a notification body includes one of the official Safety Manager
 * appreciation lines so NotificationsModal can render it in a dedicated Pullman highlight box.
 */
export function splitNotificationAppreciation(body: string): {
  mainBody: string;
  appreciationLine: string | null;
} {
  if (!body) return { mainBody: '', appreciationLine: null };
  for (const item of MANAGER_APPROVAL_APPRECIATION) {
    for (const candidate of [item.ar, item.en]) {
      const idx = body.indexOf(candidate);
      if (idx !== -1) {
        const before = body.slice(0, idx).replace(/[\s\n—–-]+$/, '').trim();
        const after = body
          .slice(idx + candidate.length)
          .replace(/^[\s\n—–-]+/, '')
          .trim();
        const combinedMain = [before, after].filter(Boolean).join('\n');
        return { mainBody: combinedMain, appreciationLine: candidate };
      }
    }
  }
  return { mainBody: body, appreciationLine: null };
}

function cleanIdToken(val?: string | null): string {
  if (!val) return '';
  return String(val).trim();
}

/**
 * Returns the exact recipient lookup tokens for a logged-in user (`id`, `loginId`, and lowercase `username`),
 * used for server-side Firestore `array-contains-any` queries.
 */
export function getUserNotificationQueryTokens(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): string[] {
  if (!user) return [];
  const lowerUsername = cleanIdToken(user.username).toLowerCase();
  return Array.from(
    new Set(
      [
        cleanIdToken(user.id),
        cleanIdToken(user.loginId),
        lowerUsername,
      ].filter(Boolean)
    )
  );
}

export function detectCurrentShiftWindow(now = new Date()): ShiftType {
  return detectActiveShift(now);
}

function getLocalTodayDateStr(now = new Date()): string {
  return getOperationalShiftDate(now);
}

/**
 * Resolves ONLY the Active Shift Supervisor(s) from today's shift attendance roster
 * (falling back to supervisor-tier accounts if no roster is submitted yet for today).
 * Never includes regular officers or unrelated staff.
 */
export function resolveActiveShiftSupervisors(
  users: UserAccount[],
  shiftAttendances: ShiftAttendanceRecord[] = [],
  preferredShift?: ShiftType
): UserAccount[] {
  const supervisors = users.filter(
    (u) =>
      !isSupportAccount(u) &&
      !isQaTestAccount(u) &&
      !isSafetyManagerAccount(u) &&
      hasSupervisorRole(u)
  );
  if (supervisors.length === 0) return [];

  const today = getLocalTodayDateStr();
  const activeShift = preferredShift || detectCurrentShiftWindow();
  const todayShiftRecord = shiftAttendances.find(
    (rec) => rec.date === today && rec.shift === activeShift
  );

  // Prioritize on-duty shift supervisors first, then ALWAYS include all remaining
  // supervisor-tier accounts so shift overlaps or unsubmitted rosters never block bell notifications.
  const ordered = new Map<string, UserAccount>();
  if (todayShiftRecord) {
    const byRecSup = supervisors.find(
      (s) =>
        s.id === todayShiftRecord.supervisorId ||
        s.loginId === todayShiftRecord.supervisorId
    );
    if (byRecSup) ordered.set(byRecSup.id, byRecSup);

    for (const entry of todayShiftRecord.entries || []) {
      if (!isPresentEntry(entry)) continue;
      const sup = supervisors.find(
        (s) =>
          s.id === entry.userId ||
          (entry.loginId && s.loginId === entry.loginId)
      );
      if (sup) ordered.set(sup.id, sup);
    }
  }

  for (const sup of supervisors) {
    if (!ordered.has(sup.id)) {
      ordered.set(sup.id, sup);
    }
  }

  return Array.from(ordered.values());
}

/**
 * Dynamically resolves Safety Manager (`مدير السلامة` / `manager` / `3569`)
 * user IDs and badges from the active `users` collection, strictly excluding
 * Technical Support (`0000`), Deputy Manager, Supervisors, Control Room, and Officers.
 */
export function resolveSafetyManagerRecipientTokens(
  users: UserAccount[]
): string[] {
  const tokens = new Set<string>();
  for (const u of users) {
    if (isSupportAccount(u)) continue;
    const roleStr = String(u.role || '').trim();
    const hasManagerRole =
      roleStr === 'manager' ||
      roleStr === 'مدير السلامة' ||
      (Array.isArray(u.roles) &&
        u.roles.some((r) => String(r) === 'manager' || String(r) === 'مدير السلامة'));
    if (isSafetyManagerAccount(u) || hasManagerRole) {
      if (cleanIdToken(u.id)) tokens.add(cleanIdToken(u.id));
      if (cleanIdToken(u.loginId)) tokens.add(cleanIdToken(u.loginId));
    }
  }
  if (tokens.size === 0) {
    tokens.add(SAFETY_MANAGER_USER_ID);
    tokens.add(SAFETY_MANAGER_BADGE_ID);
  }
  return Array.from(tokens);
}

/**
 * Resolves Safety Manager + Deputy Safety Manager tokens for operational report,
 * inspection, and daily report escalations (never used for private performance alerts).
 */
export function resolveManagementApprovalRecipientTokens(
  users: UserAccount[]
): string[] {
  const tokens = new Set<string>(resolveSafetyManagerRecipientTokens(users));
  for (const u of users) {
    if (
      u.role === 'deputy_manager' ||
      (Array.isArray(u.roles) && u.roles.includes('deputy_manager'))
    ) {
      if (cleanIdToken(u.id)) tokens.add(cleanIdToken(u.id));
      if (cleanIdToken(u.loginId)) tokens.add(cleanIdToken(u.loginId));
    }
  }
  return Array.from(tokens);
}

/**
 * Builds a clean, deduplicated `recipientIds` array containing both canonical `id`
 * and badge `loginId` for every targeted user so server-side Firestore `array-contains`
 * filtering works reliably without downloading global notifications to unrelated phones.
 */
export function buildTargetedRecipientIds(
  users: UserAccount[],
  targets: Array<string | UserAccount | undefined | null>
): string[] {
  const result = new Set<string>();
  const addUser = (u: UserAccount) => {
    if (cleanIdToken(u.id)) result.add(cleanIdToken(u.id));
    if (cleanIdToken(u.loginId)) result.add(cleanIdToken(u.loginId));
    const lowerUsername = cleanIdToken(u.username).toLowerCase();
    if (lowerUsername) result.add(lowerUsername);
  };

  for (const item of targets) {
    if (!item) continue;
    if (typeof item === 'object') {
      addUser(item);
      continue;
    }
    const token = cleanIdToken(item);
    if (!token) continue;
    result.add(token);
    const lower = token.toLowerCase();
    const matched = users.find(
      (u) =>
        cleanIdToken(u.id).toLowerCase() === lower ||
        cleanIdToken(u.loginId).toLowerCase() === lower ||
        cleanIdToken(u.username).toLowerCase() === lower
    );
    if (matched) addUser(matched);
  }

  return Array.from(result);
}

/**
 * Helper to check if a user is supervisor-tier (excluding regular officers)
 * when matching reviewing supervisors by name on legacy report records.
 */
export function findSupervisorByName(
  users: UserAccount[],
  reviewerName?: string
): UserAccount | undefined {
  const cleanName = cleanIdToken(reviewerName).toLowerCase();
  if (!cleanName) return undefined;
  return users.find(
    (u) =>
      hasSupervisorRole(u) &&
      (cleanIdToken(u.name).toLowerCase() === cleanName ||
        cleanIdToken(u.nameAr).toLowerCase() === cleanName ||
        cleanIdToken(u.nameEn).toLowerCase() === cleanName)
  );
}
