import type {
  HseTask,
  TaskAssigneeConfirmation,
  UserAccount,
} from '../types';

export type TaskAssigneeUserLike = Pick<
  UserAccount,
  'id' | 'loginId' | 'username' | 'name'
> & {
  nameAr?: string;
  nameEn?: string;
};

export interface ResolvedTaskAssigneeEntry {
  key: string;
  name: string;
  user?: UserAccount;
  confirmed: boolean;
  confirmedAt?: string;
  executionNote: string;
}

export interface TaskConfirmationProgress {
  total: number;
  confirmedCount: number;
  pendingCount: number;
  allConfirmed: boolean;
  hasAnyConfirmed: boolean;
  entries: ResolvedTaskAssigneeEntry[];
}

function cleanStr(value: unknown): string {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Normalizes Arabic and English employee names so matching works reliably
 * across diacritics, Alef/Teh Marbuta/Yeh variants, casing, and extra spaces.
 */
export function normalizeEmployeeName(value: unknown): string {
  const raw = cleanStr(value).toLowerCase();
  if (!raw) return '';
  return raw
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Converts a candidate identifier into a safe Firestore map key (no `.`, `/`, `[`, `]`).
 */
export function toSafeConfirmationKey(raw: string): string {
  const trimmed = cleanStr(raw);
  if (!trimmed) return '';
  return trimmed.replace(/[./[\]#$*]/g, '_');
}

/**
 * Deterministic canonical key for storing an employee's confirmation entry inside `task.assigneeConfirmations`.
 * Prefers employee number (`loginId`), then `id`, then `username`, then normalized name.
 */
export function getCanonicalAssigneeKey(user: TaskAssigneeUserLike): string {
  const candidate =
    cleanStr(user.loginId) ||
    cleanStr(user.id) ||
    cleanStr(user.username) ||
    normalizeEmployeeName(user.name || user.nameAr || user.nameEn);
  return toSafeConfirmationKey(candidate) || `emp_${Date.now()}`;
}

function buildUserIdentityTokens(user: TaskAssigneeUserLike): Set<string> {
  const tokens = new Set<string>();
  const rawTokens = [user.loginId, user.id, user.username];
  for (const raw of rawTokens) {
    const clean = cleanStr(raw).toLowerCase();
    if (clean) {
      tokens.add(clean);
      tokens.add(toSafeConfirmationKey(clean).toLowerCase());
    }
  }
  return tokens;
}

function buildUserNameTokens(user: TaskAssigneeUserLike): Set<string> {
  const names = new Set<string>();
  for (const raw of [user.name, user.nameAr, user.nameEn]) {
    const norm = normalizeEmployeeName(raw);
    if (norm) names.add(norm);
  }
  return names;
}

function splitAssignedNames(rawName?: string): string[] {
  const clean = cleanStr(rawName);
  if (!clean) return [];
  return clean
    .split(/[،,]+/)
    .map((part) => cleanStr(part))
    .filter(Boolean);
}

/**
 * Sanitizes a raw `assigneeConfirmations` map loaded from Firestore or localStorage.
 */
export function sanitizeAssigneeConfirmations(
  raw: unknown
): Record<string, TaskAssigneeConfirmation> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const source = raw as Record<string, unknown>;
  const cleaned: Record<string, TaskAssigneeConfirmation> = {};
  let count = 0;

  for (const [rawKey, rawVal] of Object.entries(source)) {
    const safeKey = toSafeConfirmationKey(rawKey);
    if (!safeKey || !rawVal || typeof rawVal !== 'object') continue;
    const entry = rawVal as Record<string, unknown>;
    const name = cleanStr(entry.name);
    const confirmed = Boolean(entry.confirmed);
    const confirmedAt = cleanStr(entry.confirmedAt) || undefined;
    const executionNote = String(entry.executionNote ?? '').trim();

    cleaned[safeKey] = {
      name: name || safeKey,
      confirmed,
      ...(confirmed && confirmedAt ? { confirmedAt } : {}),
      executionNote,
    };
    count += 1;
  }

  return count > 0 ? cleaned : undefined;
}

/**
 * Finds the matching key inside `confirmations` for a given user using ID, loginId, username, or normalized name.
 */
export function findMatchingConfirmationKey(
  confirmations: Record<string, TaskAssigneeConfirmation> | undefined,
  user: TaskAssigneeUserLike
): string | null {
  if (!confirmations) return null;
  const idTokens = buildUserIdentityTokens(user);
  const nameTokens = buildUserNameTokens(user);

  // 1. Direct or case-insensitive key match
  for (const key of Object.keys(confirmations)) {
    const lowerKey = key.toLowerCase();
    if (idTokens.has(lowerKey)) {
      return key;
    }
  }

  // 2. Normalized Arabic / English name match on entry.name or key
  for (const [key, entry] of Object.entries(confirmations)) {
    const entryNormName = normalizeEmployeeName(entry?.name);
    if (entryNormName && nameTokens.has(entryNormName)) {
      return key;
    }
    const keyNormName = normalizeEmployeeName(key);
    if (keyNormName && nameTokens.has(keyNormName)) {
      return key;
    }
  }

  return null;
}

/**
 * Initializes or updates `assigneeConfirmations` when creating or editing a task,
 * preserving any existing confirmations for retained assignees.
 */
export function buildInitialAssigneeConfirmations(
  assignees: TaskAssigneeUserLike[],
  existing?: Record<string, TaskAssigneeConfirmation>
): Record<string, TaskAssigneeConfirmation> {
  const result: Record<string, TaskAssigneeConfirmation> = {};
  for (const assignee of assignees) {
    const existingKey = findMatchingConfirmationKey(existing, assignee);
    const prev = existingKey && existing ? existing[existingKey] : undefined;
    const key = existingKey || getCanonicalAssigneeKey(assignee);
    result[key] = prev
      ? {
          name: cleanStr(assignee.name) || prev.name,
          confirmed: Boolean(prev.confirmed),
          ...(prev.confirmed && prev.confirmedAt
            ? { confirmedAt: prev.confirmedAt }
            : {}),
          executionNote: prev.executionNote || '',
        }
      : {
          name: cleanStr(assignee.name) || key,
          confirmed: false,
          executionNote: '',
        };
  }
  return result;
}

/**
 * Checks whether a task is assigned to a specific employee by matching:
 * - user.id, user.loginId, user.username against assignedToId / assignedToIds / assigneeConfirmations keys
 * - normalized Arabic/English user.name against assignedToNames / assignedToName / assigneeConfirmations names
 */
export function matchesTaskAssignee(
  task: Pick<
    HseTask,
    | 'assignedToId'
    | 'assignedToIds'
    | 'assignedToName'
    | 'assignedToNames'
    | 'assigneeConfirmations'
  >,
  user?: TaskAssigneeUserLike | null
): boolean {
  if (!user) return false;
  const idTokens = buildUserIdentityTokens(user);
  const nameTokens = buildUserNameTokens(user);

  const primaryId = cleanStr(task.assignedToId).toLowerCase();
  if (primaryId && idTokens.has(primaryId)) return true;

  if (Array.isArray(task.assignedToIds)) {
    for (const raw of task.assignedToIds) {
      const clean = cleanStr(raw).toLowerCase();
      if (clean && idTokens.has(clean)) return true;
    }
  }

  if (findMatchingConfirmationKey(task.assigneeConfirmations, user)) {
    return true;
  }

  if (nameTokens.size > 0) {
    if (Array.isArray(task.assignedToNames)) {
      for (const rawName of task.assignedToNames) {
        const norm = normalizeEmployeeName(rawName);
        if (norm && nameTokens.has(norm)) return true;
      }
    }
    for (const part of splitAssignedNames(task.assignedToName)) {
      const norm = normalizeEmployeeName(part);
      if (norm && nameTokens.has(norm)) return true;
    }
  }

  return false;
}

/**
 * Resolves the complete deduplicated list of assigned employees for a task along with
 * each employee's individual confirmation status, timestamp, and personal execution note.
 */
export function resolveTaskAssigneeEntries(
  task: HseTask,
  users: UserAccount[] = []
): ResolvedTaskAssigneeEntry[] {
  const entries: ResolvedTaskAssigneeEntry[] = [];
  const usedConfKeys = new Set<string>();
  const usedUserIds = new Set<string>();
  const usedNormNames = new Set<string>();

  const confirmations = task.assigneeConfirmations;
  const hasExplicitConfirmations =
    Boolean(confirmations) && Object.keys(confirmations || {}).length > 0;

  // Legacy completed/approved tasks without assigneeConfirmations map are treated as confirmed
  const isLegacyCompletedWithoutMap =
    !hasExplicitConfirmations &&
    (task.status === 'completed_by_staff' ||
      task.status === 'pending_supervisor' ||
      task.status === 'approved' ||
      task.status === 'approved_by_supervisor');

  // 1. Resolve matched UserAccount records first (gives canonical names + IDs)
  const matchedUsers = users.filter((u) => matchesTaskAssignee(task, u));
  for (const u of matchedUsers) {
    if (usedUserIds.has(u.id)) continue;
    usedUserIds.add(u.id);
    for (const nm of buildUserNameTokens(u)) {
      usedNormNames.add(nm);
    }

    const matchedKey = findMatchingConfirmationKey(confirmations, u);
    const conf = matchedKey && confirmations ? confirmations[matchedKey] : undefined;
    if (matchedKey) usedConfKeys.add(matchedKey);

    entries.push({
      key: matchedKey || getCanonicalAssigneeKey(u),
      name: cleanStr(u.name) || conf?.name || u.loginId,
      user: u,
      confirmed: conf ? Boolean(conf.confirmed) : isLegacyCompletedWithoutMap,
      confirmedAt: conf
        ? conf.confirmedAt
        : isLegacyCompletedWithoutMap
          ? task.updatedAt || task.createdAt
          : undefined,
      executionNote: conf
        ? conf.executionNote || ''
        : isLegacyCompletedWithoutMap
          ? task.completionNotes || ''
          : '',
    });
  }

  // 2. Include any remaining keys present in `task.assigneeConfirmations` (e.g., archived/deleted staff)
  if (confirmations) {
    for (const [key, conf] of Object.entries(confirmations)) {
      if (usedConfKeys.has(key)) continue;
      const norm = normalizeEmployeeName(conf.name);
      if (norm && usedNormNames.has(norm)) continue;
      if (norm) usedNormNames.add(norm);
      usedConfKeys.add(key);

      entries.push({
        key,
        name: cleanStr(conf.name) || key,
        confirmed: Boolean(conf.confirmed),
        confirmedAt: conf.confirmedAt,
        executionNote: conf.executionNote || '',
      });
    }
  }

  // 3. Include any remaining names from `assignedToNames` / `assignedToName` not yet matched
  const fallbackNames =
    Array.isArray(task.assignedToNames) && task.assignedToNames.length > 0
      ? task.assignedToNames.map((n) => cleanStr(n)).filter(Boolean)
      : splitAssignedNames(task.assignedToName);

  for (const rawName of fallbackNames) {
    const norm = normalizeEmployeeName(rawName);
    if (!norm || usedNormNames.has(norm)) continue;
    usedNormNames.add(norm);

    entries.push({
      key: toSafeConfirmationKey(norm) || rawName,
      name: rawName,
      confirmed: isLegacyCompletedWithoutMap,
      confirmedAt: isLegacyCompletedWithoutMap
        ? task.updatedAt || task.createdAt
        : undefined,
      executionNote: isLegacyCompletedWithoutMap ? task.completionNotes || '' : '',
    });
  }

  // 4. Last-resort fallback if only assignedToId exists
  if (entries.length === 0 && cleanStr(task.assignedToId)) {
    const idKey = toSafeConfirmationKey(task.assignedToId);
    entries.push({
      key: idKey,
      name: cleanStr(task.assignedToName) || cleanStr(task.assignedToId),
      confirmed: isLegacyCompletedWithoutMap,
      confirmedAt: isLegacyCompletedWithoutMap
        ? task.updatedAt || task.createdAt
        : undefined,
      executionNote: isLegacyCompletedWithoutMap ? task.completionNotes || '' : '',
    });
  }

  return entries;
}

/**
 * Returns the confirmation entry for a specific user on a task, if found.
 */
export function findAssigneeConfirmationForUser(
  task: HseTask,
  user?: TaskAssigneeUserLike | null,
  users: UserAccount[] = []
): ResolvedTaskAssigneeEntry | null {
  if (!user) return null;
  const entries = resolveTaskAssigneeEntries(task, users);
  const idTokens = buildUserIdentityTokens(user);
  const nameTokens = buildUserNameTokens(user);

  for (const entry of entries) {
    if (entry.user && (entry.user.id === user.id || idTokens.has(cleanStr(entry.user.loginId).toLowerCase()))) {
      return entry;
    }
    if (idTokens.has(entry.key.toLowerCase())) {
      return entry;
    }
    const norm = normalizeEmployeeName(entry.name);
    if (norm && nameTokens.has(norm)) {
      return entry;
    }
  }
  return null;
}

/**
 * Checks whether a specific assigned employee has already confirmed their part of a task.
 */
export function hasUserConfirmedTask(
  task: HseTask,
  user?: TaskAssigneeUserLike | null,
  users: UserAccount[] = []
): boolean {
  if (!user) return false;
  const directKey = findMatchingConfirmationKey(task.assigneeConfirmations, user);
  if (directKey && task.assigneeConfirmations) {
    return Boolean(task.assigneeConfirmations[directKey]?.confirmed);
  }
  const resolved = findAssigneeConfirmationForUser(task, user, users);
  return Boolean(resolved?.confirmed);
}

/**
 * Returns true if the task is still open / awaiting confirmation specifically from `user`.
 * Keeps tasks visible in `مهامي المسندة حالياً` for remaining assignees even after co-assignees confirm.
 */
export function isTaskOpenForUser(
  task: HseTask,
  user?: TaskAssigneeUserLike | null,
  users: UserAccount[] = []
): boolean {
  if (!user) return false;
  if (task.status === 'approved' || task.status === 'approved_by_supervisor') {
    return false;
  }
  if (!matchesTaskAssignee(task, user)) return false;
  return !hasUserConfirmedTask(task, user, users);
}

/**
 * Computes confirmation progress across all assignees of a task.
 */
export function getTaskConfirmationProgress(
  task: HseTask,
  users: UserAccount[] = []
): TaskConfirmationProgress {
  const entries = resolveTaskAssigneeEntries(task, users);
  const total = entries.length;
  const confirmedCount = entries.filter((e) => e.confirmed).length;
  const pendingCount = Math.max(0, total - confirmedCount);
  const allConfirmed = total > 0 && confirmedCount === total;
  const hasAnyConfirmed = confirmedCount > 0;
  return {
    total,
    confirmedCount,
    pendingCount,
    allConfirmed,
    hasAnyConfirmed,
    entries,
  };
}

/**
 * Builds a clean aggregated summary of individual execution notes for backwards-compatible
 * text displays (reports, legacy print cards, etc.).
 */
export function buildAggregatedCompletionNotes(
  entries: ResolvedTaskAssigneeEntry[],
  fallback = ''
): string {
  const confirmedWithNotes = entries.filter(
    (e) => e.confirmed && cleanStr(e.executionNote)
  );
  if (confirmedWithNotes.length === 0) {
    return fallback;
  }
  if (confirmedWithNotes.length === 1 && entries.length <= 1) {
    return confirmedWithNotes[0].executionNote.trim();
  }
  return confirmedWithNotes
    .map((e) => `${e.name}: ${e.executionNote.trim()}`)
    .join('\n');
}

/**
 * Merges `assigneeConfirmations` from two versions of the same task during Cloud/Local sync
 * so concurrent confirmations from different assignees on different devices are never lost,
 * while a newer supervisor return (`winner.updatedAt` newer than old `confirmedAt`) cleanly resets them.
 */
export function mergeTaskAssigneeConfirmations(
  winner: HseTask,
  loser: HseTask
): Record<string, TaskAssigneeConfirmation> | undefined {
  const winMap = winner.assigneeConfirmations;
  const loseMap = loser.assigneeConfirmations;
  if (!winMap && !loseMap) return undefined;
  if (!loseMap) return winMap;
  if (!winMap) {
    // If winner explicitly reset the task back to open after loser's update, don't resurrect old confirmations
    const winnerMs = Date.parse(winner.updatedAt || winner.createdAt || '') || 0;
    const loserMs = Date.parse(loser.updatedAt || loser.createdAt || '') || 0;
    if (winner.status === 'open' && winnerMs > loserMs) {
      return undefined;
    }
    return loseMap;
  }

  const winnerMs = Date.parse(winner.updatedAt || winner.createdAt || '') || 0;
  const merged: Record<string, TaskAssigneeConfirmation> = { ...winMap };

  for (const [key, loseEntry] of Object.entries(loseMap)) {
    const winEntry = merged[key];
    if (!winEntry) {
      merged[key] = loseEntry;
      continue;
    }
    if (!winEntry.confirmed && loseEntry.confirmed) {
      const loseConfirmedMs = Date.parse(loseEntry.confirmedAt || '') || 0;
      // Preserve concurrent confirmation if it happened at or after winner's timestamp,
      // OR if winner already has at least one other confirmed assignee (meaning winner was a peer confirmation, not a supervisor reset)
      const winnerHasAnyConfirmed = Object.values(winMap).some((e) => e.confirmed);
      if (winnerHasAnyConfirmed || loseConfirmedMs >= winnerMs) {
        merged[key] = loseEntry;
      }
    }
  }

  return merged;
}
