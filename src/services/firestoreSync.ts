import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type CollectionReference,
  type DocumentData,
  type Query,
  type QueryConstraint,
  type QuerySnapshot,
} from 'firebase/firestore';
import {
  OfflineQueueService,
  isNonRetryableQueueError,
  type OfflineQueueFlushOutcome,
  type QueueItem,
} from './OfflineQueueService';
import { DEFAULT_DAILY_INSPECTION_AXES, getCoreSeedUsers } from '../constants';
import {
  addLocalDeletedBadges,
  buildDeletedUserSet,
  clearLegacyWindowBackup,
  hasLocalPersistedData,
  isTaskAssignedToUser,
  isUserDeleted,
  loadLocalDeletedBadges,
  mergeUsers,
  normalizeInput,
  PRIMARY_CORE_MANAGER_ID,
  removeLocalDeletedBadges,
  sanitizeAdminMinutes,
  sanitizeDailyInspectionAxes,
  sanitizeHotelAreas,
  sanitizeLoadedState,
  sanitizeMedicalCases,
  sanitizePerformanceAlerts,
  sanitizeReports,
  sanitizeShiftAttendances,
  sanitizeShiftHandovers,
  sanitizeSupervisorDailyReports,
  sanitizeTasks,
  saveLocalDeletedBadges,
  stripUndefinedDeep,
  SUPPORT_CORE_USER_ID,
} from '../storage';
import {
  computeAttendanceSummary,
  isAttendanceExcludedEntry,
  isConfirmedAttendanceStatus,
  matchesAttendanceEntryUser,
  resolveCanonicalAttendanceStatus,
} from '../utils/attendanceHelpers';
import { buildShiftAttendanceDocId } from '../utils/viewHelpers';
import {
  canAccessHandoverRecord,
  isIncidentInvestigationReport,
  isIsolatedEmployeeRole,
  isRecordLockedAfterApproval,
  matchesEmployeeIdentifier,
  SUPPORT_DISPLAY_NAME_AR,
  SUPPORT_DISPLAY_NAME_EN,
  SUPPORT_DISPLAY_NAME_FULL,
} from '../utils/permissions';
import { hashCredential, isHashedCredential } from '../utils/security';
import { normalizeWeeklyRestDays } from '../utils/makkahTime';
import {
  buildAggregatedCompletionNotes,
  getTaskConfirmationProgress,
  mergeTaskAssigneeConfirmations,
  resolveTaskAssigneeEntries,
} from '../utils/taskConfirmations';
import {
  sanitizeInspectionTemplatesConfig,
  saveCachedInspectionTemplatesConfig,
} from '../utils/inspectionTemplatesConfig';
import {
  sanitizeDropdownOptionsConfig,
  saveCachedDropdownOptionsConfig,
} from '../utils/dropdownOptionsConfig';
import {
  sanitizeMedicalCaseTypesConfig,
  saveCachedMedicalCaseTypesConfig,
} from '../utils/medicalCaseTypesConfig';
import {
  sanitizeReportBuilderConfig,
  saveCachedReportBuilderConfig,
} from '../utils/reportBuilderConfig';
import {
  type AutoTaskConfig,
  sanitizeAutoTaskConfig,
  saveCachedAutoTaskConfig,
} from '../utils/autoTaskDistributor';
import type {
  ActiveWorkRecord,
  ActiveWorkStatus,
  ActiveWorkTimelineEntry,
  AdminViolationMinute,
  DailyInspectionAxis,
  DropdownOptionsConfig,
  EscapeMapStatus,
  FloorRoomMapDoc,
  HotelAreaOption,
  HseNotification,
  HseReport,
  HseState,
  HseTask,
  InspectionTemplatesConfig,
  RiskAssessmentRecord,
  RoomMapEntry,
  RoomPhoneStatus,
  MedicalCase,
  MedicalCaseTypesConfig,
  PerformanceAlert,
  ReportBuilderConfig,
  ReportUpdateLogEntry,
  ShiftAttendanceEntry,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
  ShiftType,
  StorageSyncMode,
  SupervisorDailyReport,
  UserAccount,
  WorkflowStatus,
} from '../types';
import {
  activeFirebaseProjectId,
  activeFirestoreDatabaseId,
  firebaseApp,
  firestoreDb,
} from './firebaseApp';
import { auth } from './googleAuth';
import {
  deleteStorageMediaUrls,
  isStorageDownloadUrl,
  recompressDataUrlSafely,
  uploadImagesToStorage,
  uploadImageToStorage,
} from './mediaStorage';

export { firestoreDb };

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function logFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  return errInfo;
}

const SYSTEM_COLLECTION = 'system';
const SETTINGS_DOC = 'settings';
const DAILY_AXES_DOC = 'daily_inspection_axes';
const LEGACY_APP_STATE_DOC = 'app_state';

const USERS_COLLECTION = 'users';
const REPORTS_COLLECTION = 'reports';
const TASKS_COLLECTION = 'tasks';
const NOTIFICATIONS_COLLECTION = 'notifications';
const SHIFT_ATTENDANCES_COLLECTION = 'shift_attendances';
const SHIFT_HANDOVERS_COLLECTION = 'shift_handovers';
const SUPERVISOR_DAILY_REPORTS_COLLECTION = 'supervisor_daily_reports';
const MEDICAL_CASES_COLLECTION = 'medical_cases';
const PERFORMANCE_ALERTS_COLLECTION = 'performance_alerts';
const ADMIN_MINUTES_COLLECTION = 'admin_minutes';
const ROOM_MAP_CHECKS_COLLECTION = 'room_map_checks';
const LOCAL_ROOM_MAP_CHECKS_KEY = 'pullman_hse_room_map_checks_v1';
const RISK_ASSESSMENTS_COLLECTION = 'risk_assessments';
const LOCAL_RISK_ASSESSMENTS_KEY = 'pullman_hse_risk_assessments_v1';
const ACTIVE_WORKS_COLLECTION = 'active_works';
const LOCAL_ACTIVE_WORKS_KEY = 'pullman_hse_active_works_v1';

const MAX_BATCH_OPS = 400;
const MAX_COLLECTION_DOCS = 150;
const MAX_REPORTS_DOCS = 150;
const MAX_TASKS_DOCS = 100;
const MAX_MEDICAL_CASES_DOCS = 100;
const MAX_SHIFT_ATTENDANCES_DOCS = 60;
const MAX_SHIFT_HANDOVERS_DOCS = 60;
const MAX_DAILY_REPORTS_DOCS = 60;
const MAX_PERFORMANCE_ALERTS_DOCS = 80;
const MAX_ADMIN_MINUTES_DOCS = 100;
const MAX_ACTIVE_WORKS_DOCS = 60;
const MAX_USERS_DOCS = 120;
const MAX_NOTIFICATIONS_DOCS = 8;
const MAX_EMERGENCY_NOTIFICATIONS_DOCS = 5;
const MAX_ARCHIVE_SCAN_DOCS = 300;
const COLLECTION_READ_TTL_MS = 60_000;
const MAX_SYNCED_DOC_SNAPSHOTS = 800;

/**
 * Executes a bounded Firestore query sorted newest-first (`orderBy(orderField, 'desc')`),
 * gracefully falling back to the unordered bounded query if a composite index is not yet built.
 */
async function getDocsOrderedWithFallback(
  colRef: CollectionReference<DocumentData>,
  filters: QueryConstraint[],
  orderField: string,
  maxDocs: number
): Promise<QuerySnapshot<DocumentData>> {
  try {
    return await getDocs(
      query(colRef, ...filters, orderBy(orderField, 'desc'), limit(maxDocs))
    );
  } catch (err) {
    if (isQuotaExceededError(err) || isPermissionDeniedError(err)) {
      throw err;
    }
    return getDocs(query(colRef, ...filters, limit(maxDocs)));
  }
}

/**
 * Attaches a bounded Firestore real-time listener sorted newest-first (`orderBy(orderField, 'desc')`),
 * transparently falling back to the unordered bounded listener if a composite index is missing.
 */
function subscribeOrderedWithFallback(
  colRef: CollectionReference<DocumentData>,
  filters: QueryConstraint[],
  orderField: string,
  maxDocs: number,
  onSnap: (snap: QuerySnapshot<DocumentData>) => void,
  onErr?: (err: unknown) => void
): () => void {
  let stopped = false;
  let activeUnsub: (() => void) | null = null;

  const attach = (useOrdered: boolean) => {
    const q = useOrdered
      ? query(colRef, ...filters, orderBy(orderField, 'desc'), limit(maxDocs))
      : query(colRef, ...filters, limit(maxDocs));
    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (stopped) return;
        onSnap(snap);
      },
      (err) => {
        if (stopped) return;
        if (useOrdered && !isQuotaExceededError(err) && !isPermissionDeniedError(err)) {
          activeUnsub?.();
          attach(false);
          return;
        }
        onErr?.(err);
      }
    );
  };

  attach(true);
  return () => {
    stopped = true;
    activeUnsub?.();
  };
}

export interface FirestoreWriteResult {
  ok: boolean;
  mode: StorageSyncMode;
  error?: string;
  quotaExceeded?: boolean;
  queuedOffline?: boolean;
}

export interface SyncResult {
  success: boolean;
  state: HseState;
  mode: StorageSyncMode;
  error?: string;
  quotaExceeded?: boolean;
}

let activeStorageMode: StorageSyncMode = 'collections';
let writeQuotaExhausted = false;
const quotaListeners = new Set<(exhausted: boolean) => void>();

const DELETED_NOTIFS_STORAGE_KEY = 'pullman_hse_deleted_notif_ids';
const MAX_DELETED_NOTIFS_CACHE = 300;
const deletedNotificationIdsCache = new Set<string>(
  (() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return [];
      const raw = window.localStorage.getItem(DELETED_NOTIFS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : [];
    } catch {
      return [];
    }
  })()
);

export function getDeletedNotificationIds(): Set<string> {
  return deletedNotificationIdsCache;
}

export function markNotificationIdsDeleted(ids: string[]): void {
  let changed = false;
  for (const id of ids) {
    if (id && !deletedNotificationIdsCache.has(id)) {
      deletedNotificationIdsCache.add(id);
      changed = true;
    }
  }
  if (!changed) return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const list = Array.from(deletedNotificationIdsCache).slice(-MAX_DELETED_NOTIFS_CACHE);
      deletedNotificationIdsCache.clear();
      for (const id of list) deletedNotificationIdsCache.add(id);
      window.localStorage.setItem(DELETED_NOTIFS_STORAGE_KEY, JSON.stringify(list));
    }
  } catch {
    // Ignore storage quota errors
  }
}

const DELETED_RECORDS_STORAGE_KEY = 'pullman_hse_deleted_record_ids';
const MAX_DELETED_RECORDS_CACHE = 500;
const DETERMINISTIC_SHIFT_ATTENDANCE_ID_PATTERN =
  /^ATT-\d{4}-?\d{2}-?\d{2}-(morning|evening|night)$/i;

/**
 * Shift attendance sheets use reusable deterministic document IDs (`ATT-YYYYMMDD-{shift}` /
 * legacy `ATT-YYYY-MM-DD-{shift}`). If an admin deletes a shift sheet and a supervisor
 * recreates/saves that same shift on the same day, the deterministic ID MUST NEVER stay
 * permanently blacklisted by `deletedRecordIds` tombstones.
 */
function isDeterministicShiftAttendanceId(rawId: unknown): boolean {
  const clean = normalizeInput(rawId);
  return Boolean(clean && DETERMINISTIC_SHIFT_ATTENDANCE_ID_PATTERN.test(clean));
}

function getShiftAttendanceIdVariants(rawId: string): string[] {
  const clean = normalizeInput(rawId);
  if (!clean) return [];
  const match = clean.match(/^ATT-(\d{4})-?(\d{2})-?(\d{2})-(morning|evening|night)$/i);
  if (!match) return [clean];
  const [, yyyy, mm, dd, shiftRaw] = match;
  const shift = shiftRaw.toLowerCase();
  const compact = `ATT-${yyyy}${mm}${dd}-${shift}`;
  const hyphenated = `ATT-${yyyy}-${mm}-${dd}-${shift}`;
  return Array.from(new Set([clean, compact, hyphenated]));
}

const staleRemoteShiftAttendanceTombstones = new Set<string>();

function persistDeletedRecordIdsCache(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const list = Array.from(deletedRecordIdsCache).slice(-MAX_DELETED_RECORDS_CACHE);
      deletedRecordIdsCache.clear();
      for (const id of list) deletedRecordIdsCache.add(id);
      window.localStorage.setItem(DELETED_RECORDS_STORAGE_KEY, JSON.stringify(list));
    }
  } catch {
    // Ignore storage quota errors
  }
}

const deletedRecordIdsCache = new Set<string>(
  (() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return [];
      const raw = window.localStorage.getItem(DELETED_RECORDS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      const valid = parsed.filter(
        (id): id is string =>
          typeof id === 'string' &&
          id.length > 0 &&
          !isDeterministicShiftAttendanceId(id)
      );
      if (valid.length !== parsed.length) {
        try {
          window.localStorage.setItem(
            DELETED_RECORDS_STORAGE_KEY,
            JSON.stringify(valid.slice(-MAX_DELETED_RECORDS_CACHE))
          );
        } catch {
          // Ignore storage quota errors
        }
      }
      return valid;
    } catch {
      return [];
    }
  })()
);

export function getDeletedRecordIds(): Set<string> {
  return deletedRecordIdsCache;
}

export function markRecordIdsDeleted(ids: string[]): void {
  let changed = false;
  for (const rawId of ids) {
    const clean = normalizeInput(rawId);
    if (!clean) continue;
    // Never blacklist reusable deterministic shift attendance doc IDs (`ATT-YYYYMMDD-{shift}`)
    if (isDeterministicShiftAttendanceId(clean)) {
      staleRemoteShiftAttendanceTombstones.add(clean);
      if (deletedRecordIdsCache.delete(clean)) {
        changed = true;
      }
      continue;
    }
    if (!deletedRecordIdsCache.has(clean)) {
      deletedRecordIdsCache.add(clean);
      changed = true;
    }
  }
  if (!changed) return;
  persistDeletedRecordIdsCache();
}

export function unmarkRecordIdsDeletedLocally(ids: string[]): void {
  let changed = false;
  for (const rawId of ids) {
    const clean = normalizeInput(rawId);
    if (clean && deletedRecordIdsCache.delete(clean)) {
      changed = true;
    }
  }
  if (!changed) return;
  persistDeletedRecordIdsCache();
}

async function clearStaleShiftAttendanceTombstonesInFirestore(
  ids: string[]
): Promise<void> {
  const candidates = Array.from(
    new Set(ids.flatMap((id) => getShiftAttendanceIdVariants(id)))
  );
  if (candidates.length === 0) return;
  unmarkRecordIdsDeletedLocally(candidates);

  const staleToScrub = candidates.filter((id) =>
    staleRemoteShiftAttendanceTombstones.has(id)
  );
  if (staleToScrub.length === 0 || writeQuotaExhausted) return;

  for (const id of staleToScrub) {
    staleRemoteShiftAttendanceTombstones.delete(id);
  }
  try {
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
        {
          deletedRecordIds: arrayRemove(...staleToScrub),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
    );
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
  } catch {
    // Best-effort cleanup of historical stale ATT-* tombstones
  }
}

// Short-lived in-flight deletion guard (only hides a doc on the deleting device
// while deleteDoc is actively committing; never hides live Firestore documents
// whose sequential ID was later re-created).
const inFlightDeletedRecordIds = new Map<string, number>();
const IN_FLIGHT_DELETE_TTL_MS = 15_000;

function markRecordIdsInFlightDeleted(ids: string[]): void {
  const expiresAt = Date.now() + IN_FLIGHT_DELETE_TTL_MS;
  for (const rawId of ids) {
    const clean = normalizeInput(rawId);
    if (clean && !isDeterministicShiftAttendanceId(clean)) {
      inFlightDeletedRecordIds.set(clean, expiresAt);
    }
  }
}

function isRecordDeletedInFlight(record: {
  id?: string;
  reportNumber?: string;
}): boolean {
  const now = Date.now();
  const check = (tok: string): boolean => {
    if (!tok || isDeterministicShiftAttendanceId(tok)) return false;
    const exp = inFlightDeletedRecordIds.get(tok);
    if (!exp) return false;
    if (exp <= now) {
      inFlightDeletedRecordIds.delete(tok);
      return false;
    }
    return true;
  };
  const id = normalizeInput(record.id);
  const reportNumber = normalizeInput(record.reportNumber);
  return check(id) || check(reportNumber);
}

// Active in-flight write tracker + short post-commit grace window so real-time
// onSnapshot listeners never overwrite a freshly committed record with a stale snapshot.
const inFlightWriteKeys = new Map<string, number>();
const recentCommittedWriteUntil = new Map<string, number>();
const POST_COMMIT_GRACE_MS = 6_000;

function beginInFlightWrite(collectionName: string, docId: string): void {
  const cleanId = normalizeInput(docId);
  if (!collectionName || !cleanId) return;
  const key = `${collectionName}/${cleanId}`;
  inFlightWriteKeys.set(key, (inFlightWriteKeys.get(key) || 0) + 1);
  recentCommittedWriteUntil.set(key, Date.now() + POST_COMMIT_GRACE_MS);
}

function endInFlightWrite(collectionName: string, docId: string): void {
  const cleanId = normalizeInput(docId);
  if (!collectionName || !cleanId) return;
  const key = `${collectionName}/${cleanId}`;
  const current = inFlightWriteKeys.get(key) || 0;
  if (current <= 1) {
    inFlightWriteKeys.delete(key);
  } else {
    inFlightWriteKeys.set(key, current - 1);
  }
  recentCommittedWriteUntil.set(key, Date.now() + POST_COMMIT_GRACE_MS);
}

/**
 * Returns document IDs that currently have an in-flight cloud write, just committed
 * within the short grace window, or are queued in OfflineQueueService for the given
 * collection so snapshot callbacks preserve newer local versions.
 */
export function getPendingLocalWriteDocIds(collectionName: string): Set<string> {
  const ids = new Set<string>();
  const prefix = `${collectionName}/`;
  const now = Date.now();
  for (const key of inFlightWriteKeys.keys()) {
    if (key.startsWith(prefix)) {
      ids.add(key.slice(prefix.length));
    }
  }
  for (const [key, expiresAt] of recentCommittedWriteUntil.entries()) {
    if (expiresAt <= now) {
      recentCommittedWriteUntil.delete(key);
      continue;
    }
    if (key.startsWith(prefix)) {
      ids.add(key.slice(prefix.length));
    }
  }
  for (const item of OfflineQueueService.getQueue()) {
    if (item.collection === collectionName) {
      const id =
        (item.docId && item.docId.trim()) ||
        (typeof item.data?.id === 'string' && item.data.id.trim()) ||
        '';
      if (id) ids.add(id);
    }
  }
  return ids;
}

function isRecordDeleted(record: { id?: string; reportNumber?: string }): boolean {
  const id = normalizeInput(record.id);
  const reportNumber = normalizeInput(record.reportNumber);
  if (id && isDeterministicShiftAttendanceId(id)) return false;
  if (id && deletedRecordIdsCache.has(id)) return true;
  if (reportNumber && deletedRecordIdsCache.has(reportNumber)) return true;
  return false;
}

const DELETED_DAILY_REPORT_DATES_STORAGE_KEY = 'deleted_daily_report_dates';
const MAX_DELETED_DAILY_DATES_CACHE = 400;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function normalizeDailyReportDate(raw: unknown): string {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  return ISO_DATE_PATTERN.test(clean) ? clean : '';
}

const deletedDailyReportDatesCache = new Set<string>(
  (() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return [];
      const raw = window.localStorage.getItem(
        DELETED_DAILY_REPORT_DATES_STORAGE_KEY
      );
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed
            .map((d) => normalizeDailyReportDate(d))
            .filter((d): d is string => d.length > 0)
        : [];
    } catch {
      return [];
    }
  })()
);

let lastRemoteDeletedDailyDates = new Set<string>();
const pendingLocalDeletedDailyDates = new Set<string>();

function persistDeletedDailyReportDatesToLocalStorage(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const list = Array.from(deletedDailyReportDatesCache).slice(
        -MAX_DELETED_DAILY_DATES_CACHE
      );
      deletedDailyReportDatesCache.clear();
      for (const d of list) deletedDailyReportDatesCache.add(d);
      window.localStorage.setItem(
        DELETED_DAILY_REPORT_DATES_STORAGE_KEY,
        JSON.stringify(list)
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getDeletedDailyReportDates(): Set<string> {
  return new Set(deletedDailyReportDatesCache);
}

export function isDailyReportDateDeleted(dateIso: string): boolean {
  const clean = normalizeDailyReportDate(dateIso);
  if (!clean) return false;
  return deletedDailyReportDatesCache.has(clean);
}

export function markDailyReportDateDeletedLocally(dateIso: string): void {
  const clean = normalizeDailyReportDate(dateIso);
  if (!clean) return;
  pendingLocalDeletedDailyDates.add(clean);
  if (!deletedDailyReportDatesCache.has(clean)) {
    deletedDailyReportDatesCache.add(clean);
    persistDeletedDailyReportDatesToLocalStorage();
  }
}

export function unmarkDailyReportDateDeletedLocally(dateIso: string): void {
  const clean = normalizeDailyReportDate(dateIso);
  if (!clean) return;
  pendingLocalDeletedDailyDates.delete(clean);
  lastRemoteDeletedDailyDates.delete(clean);
  if (deletedDailyReportDatesCache.delete(clean)) {
    persistDeletedDailyReportDatesToLocalStorage();
  }
}

function syncRemoteDeletedDailyReportDates(rawDates: unknown[]): void {
  const remoteSet = new Set<string>();
  for (const item of rawDates) {
    const clean = normalizeDailyReportDate(item);
    if (clean) remoteSet.add(clean);
  }
  let changed = false;
  for (const d of remoteSet) {
    pendingLocalDeletedDailyDates.delete(d);
    if (!deletedDailyReportDatesCache.has(d)) {
      deletedDailyReportDatesCache.add(d);
      changed = true;
    }
  }
  // If a date was previously in remote settings and another device explicitly recreated it,
  // remove it from local cache too (unless this tab has an in-flight local delete for it).
  for (const prevRemote of lastRemoteDeletedDailyDates) {
    if (!remoteSet.has(prevRemote) && !pendingLocalDeletedDailyDates.has(prevRemote)) {
      if (deletedDailyReportDatesCache.delete(prevRemote)) {
        changed = true;
      }
    }
  }
  lastRemoteDeletedDailyDates = remoteSet;
  if (changed) {
    persistDeletedDailyReportDatesToLocalStorage();
  }
}

function extractRemoteDeletedDailyDates(data: DocumentData | null): string[] | null {
  if (!data) return null;
  const hasPrimary = Array.isArray(data.deletedDailyReportDates);
  const hasAlias = Array.isArray(data.deleted_daily_reports);
  if (!hasPrimary && !hasAlias) return null;
  const combined: unknown[] = [
    ...(hasPrimary ? (data.deletedDailyReportDates as unknown[]) : []),
    ...(hasAlias ? (data.deleted_daily_reports as unknown[]) : []),
  ];
  return combined
    .map((x) => normalizeDailyReportDate(x))
    .filter((d): d is string => d.length > 0);
}

export async function markDailyReportDateDeletedInFirestore(
  dateIso: string
): Promise<FirestoreWriteResult> {
  const clean = normalizeDailyReportDate(dateIso);
  if (!clean) return { ok: true, mode: activeStorageMode };
  markDailyReportDateDeletedLocally(clean);
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
        {
          deletedDailyReportDates: arrayUnion(clean),
          deleted_daily_reports: arrayUnion(clean),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
    );
    pendingLocalDeletedDailyDates.delete(clean);
    lastRemoteDeletedDailyDates.add(clean);
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export async function unmarkDailyReportDateDeletedInFirestore(
  dateIso: string
): Promise<FirestoreWriteResult> {
  const clean = normalizeDailyReportDate(dateIso);
  if (!clean) return { ok: true, mode: activeStorageMode };
  unmarkDailyReportDateDeletedLocally(clean);
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
        {
          deletedDailyReportDates: arrayRemove(clean),
          deleted_daily_reports: arrayRemove(clean),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      )
    );
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export function getActiveStorageMode(): StorageSyncMode {
  return activeStorageMode;
}

export function isWriteQuotaExhausted(): boolean {
  return writeQuotaExhausted;
}

export function onQuotaStateChange(
  listener: (exhausted: boolean) => void
): () => void {
  quotaListeners.add(listener);
  return () => {
    quotaListeners.delete(listener);
  };
}

function setWriteQuotaExhausted(next: boolean): void {
  if (writeQuotaExhausted === next) return;
  writeQuotaExhausted = next;
  quotaListeners.forEach((cb) => {
    try {
      cb(next);
    } catch {
      // Ignore listener errors
    }
  });
}

export function resetQuotaCircuitBreaker(): void {
  setWriteQuotaExhausted(false);
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  const code =
    typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code).toLowerCase()
      : '';
  const msg = (
    err instanceof Error ? err.message : String(err)
  ).toLowerCase();
  return (
    code === 'resource-exhausted' ||
    code === 'resource_exhausted' ||
    msg.includes('resource-exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('free daily write units') ||
    msg.includes('free daily read units')
  );
}

function quotaBlockedResult(): FirestoreWriteResult {
  return {
    ok: false,
    mode: 'offline',
    quotaExceeded: true,
    error:
      'تم بلوغ الحد اليومي المجاني للكتابة في Cloud Firestore (Free daily write units). يتجدد الحد تلقائياً عند منتصف الليل بتوقيت المحيط الهادئ (11:00 صباحاً بتوقيت مكة)، أو يمكنك ترقية قاعدة البيانات من لوحة Firebase.',
  };
}

/**
 * Read-only probe against Firestore REST API when an SDK write times out.
 * Strictly uses HTTP GET on `test/connection` (NEVER writes a `quota_probe` document)
 * so probing consumes zero Spark write units.
 */
async function probeFirestoreWriteQuotaExceeded(): Promise<boolean> {
  try {
    const apiKey = firebaseApp.options.apiKey || '';
    if (!apiKey || !activeFirebaseProjectId || !activeFirestoreDatabaseId) {
      return false;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        activeFirebaseProjectId
      )}/databases/${encodeURIComponent(
        activeFirestoreDatabaseId
      )}/documents/test/connection?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
      });
      if (resp.status === 429) {
        return true;
      }
      if (!resp.ok && resp.status !== 404) {
        const text = await resp.text().catch(() => '');
        const lower = text.toLowerCase();
        if (
          lower.includes('resource_exhausted') ||
          lower.includes('quota exceeded') ||
          lower.includes('free daily write units')
        ) {
          return true;
        }
      }
      return false;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

/**
 * Guards Firestore SDK write promises (`setDoc`, `deleteDoc`, `batch.commit`) against hanging
 * indefinitely when Firestore SDK enters silent retry backoff on HTTP 429 `resource-exhausted`.
 */
async function withWriteTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 7000
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(async () => {
      timedOut = true;
      const isQuota = await probeFirestoreWriteQuotaExceeded();
      if (isQuota) {
        const quotaErr = new Error(
          'Quota limit exceeded: Free daily write units per project (free tier database).'
        ) as Error & { code?: string };
        quotaErr.code = 'resource-exhausted';
        reject(quotaErr);
      } else {
        reject(
          new Error(
            'انتهت مهلة الكتابة في Cloud Firestore. قد يكون الاتصال بطيئاً أو تم بلوغ الحد اليومي المجاني للكتابة.'
          )
        );
      }
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    if (timedOut) {
      promise.catch(() => {});
    }
  }
}

class OfflineQueuedError extends Error {
  constructor() {
    super('Write queued locally in OfflineQueueService');
    this.name = 'OfflineQueuedError';
  }
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function isTransientOfflineOrNetworkError(err: unknown): boolean {
  if (isBrowserOffline()) return true;
  if (!err || typeof err !== 'object') return false;
  const code =
    'code' in err ? String((err as { code?: unknown }).code || '').toLowerCase() : '';
  const msg = toErrorMessage(err).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'cancelled' ||
    code === 'failed-precondition' ||
    msg.includes('client is offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('انتهت مهلة الكتابة')
  );
}

function handleWriteError(err: unknown): FirestoreWriteResult {
  if (err instanceof OfflineQueuedError) {
    return {
      ok: true,
      mode: 'offline',
      queuedOffline: true,
    };
  }
  if (isQuotaExceededError(err)) {
    setWriteQuotaExhausted(true);
    return quotaBlockedResult();
  }
  return {
    ok: false,
    mode: 'offline',
    error: toErrorMessage(err),
  };
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code) : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    code === 'permission-denied' ||
    code === 'PERMISSION_DENIED' ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission-denied')
  );
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

function getTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function workflowRank(status: WorkflowStatus): number {
  if (status === 'approved') return 5;
  if (status === 'approved_by_supervisor') return 4;
  if (status === 'pending_manager') return 3;
  if (status === 'completed_by_staff' || status === 'pending_supervisor') return 2;
  return 1;
}

function preferBestPhotos(primary?: string[], secondary?: string[]): string[] {
  const p = Array.isArray(primary) ? primary.filter(Boolean) : [];
  const s = Array.isArray(secondary) ? secondary.filter(Boolean) : [];
  if (p.length === 0) return s;
  if (s.length === 0) return p;
  const pHasStorage = p.some(isStorageDownloadUrl);
  const sHasStorage = s.some(isStorageDownloadUrl);
  if (sHasStorage && !pHasStorage && s.length >= p.length) return s;
  return p;
}

function serializeUserDoc(u: UserAccount): Record<string, unknown> {
  const resolvedShift = u.assignedShift || u.defaultShift;
  const resolvedShiftFrom =
    (typeof u.shiftFrom === 'string' && u.shiftFrom.trim()) ||
    (typeof u.shiftHours?.from === 'string' && u.shiftHours.from.trim()) ||
    undefined;
  const resolvedShiftTo =
    (typeof u.shiftTo === 'string' && u.shiftTo.trim()) ||
    (typeof u.shiftHours?.to === 'string' && u.shiftHours.to.trim()) ||
    undefined;
  const resolvedShiftHours =
    resolvedShiftFrom && resolvedShiftTo
      ? { from: resolvedShiftFrom, to: resolvedShiftTo }
      : undefined;
  const resolvedWeeklyRestDays = Array.isArray(u.weeklyRestDays)
    ? normalizeWeeklyRestDays(u.weeklyRestDays)
    : undefined;
  const securedPin =
    u.pin && !isHashedCredential(u.pin) ? hashCredential(u.pin) : u.pin;

  return stripUndefinedDeep({
    id: u.id,
    loginId: u.loginId,
    username: u.username || u.loginId,
    email: u.email || '',
    pin: securedPin,
    name: u.name,
    nameAr: u.nameAr || '',
    nameEn: u.nameEn || '',
    role: u.role,
    roles: u.roles && u.roles.length > 0 ? u.roles : [u.role],
    department: u.department || '',
    assignedShift: resolvedShift,
    defaultShift: resolvedShift,
    shiftFrom: resolvedShiftFrom,
    shiftTo: resolvedShiftTo,
    shiftHours: resolvedShiftHours,
    weeklyRestDays: resolvedWeeklyRestDays,
    isCore: Boolean(u.isCore),
    createdAt: u.createdAt || new Date().toISOString(),
    updatedAt: u.updatedAt || new Date().toISOString(),
  });
}

async function prepareReportMedia(report: HseReport): Promise<HseReport> {
  const [photos, supervisorSignature, managerSignature] = await Promise.all([
    uploadImagesToStorage(report.photos, `reports/${report.id}`),
    report.supervisorSignature
      ? uploadImageToStorage(
          report.supervisorSignature,
          `signatures/${report.id}/supervisor`,
          true
        )
      : Promise.resolve(undefined),
    report.managerSignature
      ? uploadImageToStorage(
          report.managerSignature,
          `signatures/${report.id}/manager`,
          true
        )
      : Promise.resolve(undefined),
  ]);

  return stripUndefinedDeep({
    ...report,
    photos,
    supervisorSignature: supervisorSignature || undefined,
    managerSignature: managerSignature || undefined,
    updatedAt: report.updatedAt || new Date().toISOString(),
  });
}

async function prepareTaskMedia(task: HseTask): Promise<HseTask> {
  const photos = await uploadImagesToStorage(task.photos, `tasks/${task.id}`);
  return stripUndefinedDeep({
    ...task,
    photos,
    updatedAt: task.updatedAt || new Date().toISOString(),
  });
}

async function prepareDailyReportMedia(
  report: SupervisorDailyReport
): Promise<SupervisorDailyReport> {
  const photos = await uploadImagesToStorage(
    report.photos,
    `daily_reports/${report.id}`
  );
  return stripUndefinedDeep({
    ...report,
    photos,
    updatedAt: report.updatedAt || new Date().toISOString(),
  });
}

async function prepareMedicalCaseMedia(
  medicalCase: MedicalCase
): Promise<MedicalCase> {
  const [photos, employeeSignature, supervisorSignature, dutyManagerSignature] =
    await Promise.all([
      uploadImagesToStorage(medicalCase.photos, `medical_cases/${medicalCase.id}`),
      medicalCase.employeeSignature
        ? uploadImageToStorage(
            medicalCase.employeeSignature,
            `signatures/medical_${medicalCase.id}/employee`,
            true
          )
        : Promise.resolve(undefined),
      medicalCase.supervisorSignature
        ? uploadImageToStorage(
            medicalCase.supervisorSignature,
            `signatures/medical_${medicalCase.id}/supervisor`,
            true
          )
        : Promise.resolve(undefined),
      medicalCase.dutyManagerSignature
        ? uploadImageToStorage(
            medicalCase.dutyManagerSignature,
            `signatures/medical_${medicalCase.id}/duty_manager`,
            true
          )
        : Promise.resolve(undefined),
    ]);

  return stripUndefinedDeep({
    ...medicalCase,
    photos,
    employeeSignature: employeeSignature || undefined,
    supervisorSignature: supervisorSignature || undefined,
    dutyManagerSignature: dutyManagerSignature || undefined,
    updatedAt: medicalCase.updatedAt || new Date().toISOString(),
  });
}

async function prepareShiftHandoverMedia(
  handover: ShiftHandoverRecord
): Promise<ShiftHandoverRecord> {
  const [senderSignature, receiverSignature] = await Promise.all([
    handover.senderSignature
      ? uploadImageToStorage(
          handover.senderSignature,
          `signatures/handover_${handover.id}/sender`,
          true
        )
      : Promise.resolve(undefined),
    handover.receiverSignature
      ? uploadImageToStorage(
          handover.receiverSignature,
          `signatures/handover_${handover.id}/receiver`,
          true
        )
      : Promise.resolve(undefined),
  ]);

  return stripUndefinedDeep({
    ...handover,
    senderSignature: senderSignature || undefined,
    receiverSignature: receiverSignature || undefined,
    updatedAt: handover.updatedAt || new Date().toISOString(),
  });
}

/**
 * Safely compacts inline images for legacy single-document fallback WITHOUT ever slicing Base64 strings.
 */
async function compactImagesWithoutCorruption(
  images: string[] | undefined
): Promise<string[]> {
  if (!Array.isArray(images) || images.length === 0) return [];
  const results = await Promise.all(
    images.map(async (src) => {
      if (!src) return '';
      if (isStorageDownloadUrl(src)) return src;
      if (src.length <= 45_000) return src;
      // Re-compress properly via canvas so the JPEG remains 100% valid
      return recompressDataUrlSafely(src, 420, 0.45);
    })
  );
  return results.filter(Boolean);
}

/**
 * Canonical content fingerprint cache (Dirty Check / Diffing) keyed by "collection/docId".
 * Prevents redundant Firestore writes when document business fields have not changed.
 */
const syncedDocHashes = new Map<string, string>();
const markedReadNotifIds = new Set<string>();

function canonicalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const val = record[key];
      if (val !== undefined) {
        sorted[key] = canonicalizeValue(val);
      }
    }
    return sorted;
  }
  return value;
}

function fingerprintDoc(data: Record<string, unknown>): string {
  const rest: Record<string, unknown> = {};
  for (const key of Object.keys(data)) {
    // Ignore volatile updatedAt / updatedBy metadata so identical business records skip re-writes
    if (key === 'updatedAt' || key === 'updatedBy') continue;
    const val = data[key];
    if (val !== undefined) {
      rest[key] = val;
    }
  }
  return JSON.stringify(canonicalizeValue(rest));
}

function docCacheKey(collectionName: string, docId: string): string {
  return `${collectionName}/${docId}`;
}

const lastSyncedDocs = new Map<string, Record<string, unknown>>();
const collectionReadCache = new Map<
  string,
  { fetchedAt: number; data: unknown }
>();
const collectionInFlightReads = new Map<string, Promise<unknown>>();

function buildReadCacheKey(
  collectionName: string,
  scope?: EmployeeQueryScope,
  suffix = ''
): string {
  const isolatedUser =
    scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;
  const scopeKey = isolatedUser
    ? `iso:${isolatedUser.id || isolatedUser.loginId || 'unknown'}`
    : 'all';
  return `${collectionName}:${scopeKey}${suffix ? `:${suffix}` : ''}`;
}

function getCachedCollectionRead<T>(
  cacheKey: string,
  forceRefresh = false
): T | null {
  if (forceRefresh) return null;
  const hit = collectionReadCache.get(cacheKey);
  if (!hit) return null;
  if (Date.now() - hit.fetchedAt > COLLECTION_READ_TTL_MS) {
    collectionReadCache.delete(cacheKey);
    return null;
  }
  return hit.data as T;
}

function setCachedCollectionRead<T>(cacheKey: string, data: T): void {
  collectionReadCache.set(cacheKey, { fetchedAt: Date.now(), data });
}

/**
 * Invalidates in-memory 60s TTL collection read cache so subsequent tab visits
 * or manual refreshes immediately fetch fresh data from Firestore.
 */
export function invalidateCollectionReadCache(collectionName?: string): void {
  if (!collectionName) {
    collectionReadCache.clear();
    collectionInFlightReads.clear();
    return;
  }
  const prefix = `${collectionName}:`;
  for (const key of Array.from(collectionReadCache.keys())) {
    if (key.startsWith(prefix)) {
      collectionReadCache.delete(key);
    }
  }
  for (const key of Array.from(collectionInFlightReads.keys())) {
    if (key.startsWith(prefix)) {
      collectionInFlightReads.delete(key);
    }
  }
}

async function runCachedCollectionRead<T>(
  cacheKey: string,
  fetcher: () => Promise<T>,
  forceRefresh = false
): Promise<T> {
  const cached = getCachedCollectionRead<T>(cacheKey, forceRefresh);
  if (cached !== null) {
    return cached;
  }
  if (!forceRefresh) {
    const inFlight = collectionInFlightReads.get(cacheKey);
    if (inFlight) {
      return (await inFlight) as T;
    }
  }
  const promise = fetcher()
    .then((result) => {
      setCachedCollectionRead(cacheKey, result);
      return result;
    })
    .finally(() => {
      if (collectionInFlightReads.get(cacheKey) === promise) {
        collectionInFlightReads.delete(cacheKey);
      }
    });
  collectionInFlightReads.set(cacheKey, promise);
  return promise;
}

function isFirestoreFieldValueSentinel(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec._methodName === 'string' ||
    (value.constructor &&
      value.constructor.name !== 'Object' &&
      !Array.isArray(value))
  );
}

function storeLastSyncedDoc(
  key: string,
  data: Record<string, unknown>
): void {
  if (lastSyncedDocs.size >= MAX_SYNCED_DOC_SNAPSHOTS && !lastSyncedDocs.has(key)) {
    const oldestKey = lastSyncedDocs.keys().next().value;
    if (oldestKey) {
      lastSyncedDocs.delete(oldestKey);
    }
  }
  lastSyncedDocs.set(key, { ...data });
}

function computeMinimalDiffPatch(
  collectionName: string,
  docId: string,
  nextData: Record<string, unknown>,
  baselineDoc?: Record<string, unknown> | null
): Record<string, unknown> {
  const prev = baselineDoc ?? lastSyncedDocs.get(docCacheKey(collectionName, docId));
  if (!prev) {
    return nextData;
  }
  const patch: Record<string, unknown> = {};
  let changedCount = 0;
  for (const key of Object.keys(nextData)) {
    const nextVal = nextData[key];
    if (nextVal === undefined) continue;
    if (key === 'updatedAt') continue;
    const prevVal = prev[key];
    const prevCanon =
      prevVal === undefined
        ? undefined
        : JSON.stringify(canonicalizeValue(prevVal));
    const nextCanon = JSON.stringify(canonicalizeValue(nextVal));
    if (prevCanon !== nextCanon) {
      patch[key] = nextVal;
      changedCount += 1;
    }
  }
  if (changedCount === 0) {
    return {};
  }
  if (nextData.updatedAt !== undefined) {
    patch.updatedAt = nextData.updatedAt;
  }
  return patch;
}

function recordSyncedDoc(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): void {
  const key = docCacheKey(collectionName, docId);
  syncedDocHashes.set(key, fingerprintDoc(data));
  storeLastSyncedDoc(key, data);
  if (collectionName === NOTIFICATIONS_COLLECTION && data.read === true) {
    markedReadNotifIds.add(docId);
  }
}

function recordSyncedCollection<T extends { id: string }>(
  collectionName: string,
  docs: T[]
): void {
  for (const item of docs) {
    recordSyncedDoc(
      collectionName,
      item.id,
      item as unknown as Record<string, unknown>
    );
  }
}

/**
 * Executes a direct single-document setDoc(..., { merge: true }) with dirty-check diffing
 * so unchanged documents consume 0 write units and changed documents commit cleanly in one RPC.
 */
async function commitSingleSet(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<void> {
  const key = docCacheKey(collectionName, docId);
  const nextHash = fingerprintDoc(data);
  if (syncedDocHashes.get(key) === nextHash) {
    return;
  }

  if (isBrowserOffline()) {
    OfflineQueueService.enqueue('create', collectionName, data, docId);
    throw new OfflineQueuedError();
  }

  try {
    await withWriteTimeout(
      setDoc(doc(firestoreDb, collectionName, docId), data, { merge: true })
    );
  } catch (err) {
    if (
      !isQuotaExceededError(err) &&
      !isPermissionDeniedError(err) &&
      !isNonRetryableQueueError(err) &&
      isTransientOfflineOrNetworkError(err)
    ) {
      OfflineQueueService.enqueue('create', collectionName, data, docId);
      throw new OfflineQueuedError();
    }
    throw err;
  }

  syncedDocHashes.set(key, nextHash);
  storeLastSyncedDoc(key, data);
  invalidateCollectionReadCache(collectionName);
  if (collectionName === NOTIFICATIONS_COLLECTION && data.read === true) {
    markedReadNotifIds.add(docId);
  }
}

async function commitSingleUpdate(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<void> {
  const keys = Object.keys(data);
  if (keys.length === 0) {
    return;
  }

  const sanitizeForOfflineQueue = (
    payload: Record<string, unknown>
  ): Record<string, unknown> => {
    const plain: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload)) {
      if (!isFirestoreFieldValueSentinel(v) && v !== undefined) {
        plain[k] = v;
      }
    }
    return plain;
  };

  if (isBrowserOffline()) {
    OfflineQueueService.enqueue(
      'update',
      collectionName,
      sanitizeForOfflineQueue(data),
      docId
    );
    throw new OfflineQueuedError();
  }

  const docRef = doc(firestoreDb, collectionName, docId);
  try {
    await withWriteTimeout(updateDoc(docRef, data));
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const msg = toErrorMessage(err).toLowerCase();
    if (code === 'not-found' || msg.includes('no document to update')) {
      try {
        await withWriteTimeout(setDoc(docRef, data, { merge: true }));
      } catch (fallbackErr) {
        if (
          !isQuotaExceededError(fallbackErr) &&
          !isPermissionDeniedError(fallbackErr) &&
          !isNonRetryableQueueError(fallbackErr) &&
          isTransientOfflineOrNetworkError(fallbackErr)
        ) {
          OfflineQueueService.enqueue(
            'update',
            collectionName,
            sanitizeForOfflineQueue(data),
            docId
          );
          throw new OfflineQueuedError();
        }
        throw fallbackErr;
      }
    } else if (
      !isQuotaExceededError(err) &&
      !isPermissionDeniedError(err) &&
      !isNonRetryableQueueError(err) &&
      isTransientOfflineOrNetworkError(err)
    ) {
      OfflineQueueService.enqueue(
        'update',
        collectionName,
        sanitizeForOfflineQueue(data),
        docId
      );
      throw new OfflineQueuedError();
    } else {
      throw err;
    }
  }

  const key = docCacheKey(collectionName, docId);
  const prevCached = lastSyncedDocs.get(key);
  const plainPatch = sanitizeForOfflineQueue(data);
  if (prevCached) {
    const merged = { ...prevCached, ...plainPatch };
    storeLastSyncedDoc(key, merged);
    syncedDocHashes.set(key, fingerprintDoc(merged));
  } else {
    syncedDocHashes.set(key, fingerprintDoc(plainPatch));
  }
  invalidateCollectionReadCache(collectionName);
}

/**
 * Flushes pending offline writes from `OfflineQueueService` into Cloud Firestore
 * one document at a time (no bulk `writeBatch`), immediately discarding permission
 * or validation failures and respecting the 3-attempt retry limit.
 */
export async function flushOfflineWriteQueueToFirestore(): Promise<{
  ok: boolean;
  flushedCount: number;
}> {
  const initialCount = OfflineQueueService.getPendingCount();
  if (initialCount === 0) {
    return { ok: true, flushedCount: 0 };
  }
  if (isBrowserOffline()) {
    return { ok: false, flushedCount: 0 };
  }
  if (writeQuotaExhausted) {
    OfflineQueueService.markFlushFailed(
      'Firestore write quota exhausted',
      false
    );
    return { ok: false, flushedCount: 0 };
  }

  let committedCount = 0;
  const ok = await OfflineQueueService.flushQueue(async (items: QueueItem[]) => {
    const outcome: OfflineQueueFlushOutcome = {
      succeededIds: [],
      droppedIds: [],
      retryableErrors: {},
    };

    // Coalesce items by collection/docId so only the latest merged payload is written once
    const deduped = new Map<
      string,
      {
        collectionName: string;
        docId: string;
        data: Record<string, unknown>;
        sourceItemIds: string[];
      }
    >();
    for (const item of items) {
      const targetDocId =
        (item.docId && item.docId.trim()) ||
        (typeof item.data?.id === 'string' && item.data.id.trim()) ||
        item.id;
      if (!item.collection || !targetDocId) {
        outcome.droppedIds.push(item.id);
        continue;
      }
      const mapKey = docCacheKey(item.collection, targetDocId);
      const prev = deduped.get(mapKey);
      const mergedData =
        prev && item.action === 'update'
          ? { ...prev.data, ...item.data }
          : { ...item.data };
      deduped.set(mapKey, {
        collectionName: item.collection,
        docId: targetDocId,
        data: mergedData,
        sourceItemIds: prev ? [...prev.sourceItemIds, item.id] : [item.id],
      });
    }

    for (const op of deduped.values()) {
      if (writeQuotaExhausted || isBrowserOffline()) {
        outcome.stoppedEarlyForQuota = writeQuotaExhausted;
        break;
      }
      try {
        const cleanData = stripUndefinedDeep(op.data) as Record<string, unknown>;
        await withWriteTimeout(
          setDoc(doc(firestoreDb, op.collectionName, op.docId), cleanData, {
            merge: true,
          }),
          5000
        );
        recordSyncedDoc(op.collectionName, op.docId, cleanData);
        outcome.succeededIds.push(...op.sourceItemIds);
        committedCount += 1;
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          outcome.stoppedEarlyForQuota = true;
          break;
        }
        if (isPermissionDeniedError(err) || isNonRetryableQueueError(err)) {
          console.warn(
            `Dropping non-retryable offline write for ${op.collectionName}/${op.docId}:`,
            err
          );
          outcome.droppedIds.push(...op.sourceItemIds);
          continue;
        }
        const errMsg = toErrorMessage(err);
        for (const srcId of op.sourceItemIds) {
          outcome.retryableErrors![srcId] = errMsg;
        }
      }
    }

    if (committedCount > 0) {
      activeStorageMode = 'collections';
    }
    return outcome;
  });

  return { ok, flushedCount: committedCount };
}

const COLLECTION_TO_LEGACY_ARRAY_KEY: Record<string, string> = {
  [REPORTS_COLLECTION]: 'reports',
  [TASKS_COLLECTION]: 'tasks',
  [MEDICAL_CASES_COLLECTION]: 'medicalCases',
  [SHIFT_ATTENDANCES_COLLECTION]: 'shiftAttendances',
  [SHIFT_HANDOVERS_COLLECTION]: 'shiftHandovers',
  [SUPERVISOR_DAILY_REPORTS_COLLECTION]: 'supervisorDailyReports',
  [PERFORMANCE_ALERTS_COLLECTION]: 'performanceAlerts',
  [ADMIN_MINUTES_COLLECTION]: 'adminMinutes',
};

async function scrubRecordFromLegacyAppState(
  collectionName: string,
  matchTokens: Set<string>
): Promise<void> {
  const arrayKey = COLLECTION_TO_LEGACY_ARRAY_KEY[collectionName];
  if (!arrayKey || matchTokens.size === 0) return;
  try {
    const legacyRef = doc(firestoreDb, SYSTEM_COLLECTION, LEGACY_APP_STATE_DOC);
    const snap = await getDoc(legacyRef);
    if (!snap.exists()) return;
    const data = snap.data() as DocumentData;
    const existingList = data[arrayKey];
    if (!Array.isArray(existingList) || existingList.length === 0) return;
    const filtered = existingList.filter((item: unknown) => {
      if (!item || typeof item !== 'object') return true;
      const rec = item as { id?: unknown; reportNumber?: unknown };
      const itemId = normalizeInput(rec.id);
      const itemNum = normalizeInput(rec.reportNumber);
      return !matchTokens.has(itemId) && (!itemNum || !matchTokens.has(itemNum));
    });
    if (filtered.length !== existingList.length) {
      await withWriteTimeout(
        updateDoc(legacyRef, {
          [arrayKey]: filtered,
          updatedAt: new Date().toISOString(),
        })
      );
    }
  } catch {
    // Best-effort legacy cleanup; primary collection delete already handled
  }
}

async function commitSingleDelete(
  collectionName: string,
  docId: string,
  extraIdentifiers: string[] = []
): Promise<void> {
  const matchTokens = new Set<string>();
  const primaryClean = normalizeInput(docId);
  if (primaryClean) matchTokens.add(primaryClean);
  for (const extra of extraIdentifiers) {
    const clean = normalizeInput(extra);
    if (clean) matchTokens.add(clean);
  }

  const tokens = Array.from(matchTokens);
  if (tokens.length === 0) return;

  // Record deletion tombstones locally immediately so no listener/refresh can resurrect the item
  markRecordIdsInFlightDeleted(tokens);
  markRecordIdsDeleted(tokens);

  // 1. Direct delete by Firestore document ID for every candidate token
  for (const token of tokens) {
    await withWriteTimeout(deleteDoc(doc(firestoreDb, collectionName, token)));
    syncedDocHashes.delete(docCacheKey(collectionName, token));
  }

  // 2. Query sweep by BOTH `id` and `reportNumber` fields across the collection
  const refsToDelete = new Map<string, ReturnType<typeof doc>>();
  try {
    const querySnaps = await Promise.all(
      tokens.flatMap((token) => [
        getDocs(
          query(
            collection(firestoreDb, collectionName),
            where('id', '==', token),
            limit(25)
          )
        ).catch(() => null),
        getDocs(
          query(
            collection(firestoreDb, collectionName),
            where('reportNumber', '==', token),
            limit(25)
          )
        ).catch(() => null),
      ])
    );

    for (const snap of querySnaps) {
      if (!snap) continue;
      for (const d of snap.docs) {
        refsToDelete.set(d.id, d.ref);
        const data = d.data() as { id?: unknown; reportNumber?: unknown };
        const nestedId = normalizeInput(data.id);
        const nestedNum = normalizeInput(data.reportNumber);
        if (nestedId) matchTokens.add(nestedId);
        if (nestedNum) matchTokens.add(nestedNum);
      }
    }

    // 3. Final verification sweep: scan bounded collection docs for any doc whose doc.id / id / reportNumber matches
    if (refsToDelete.size === 0) {
      const verifySnap = await getDocs(
        query(collection(firestoreDb, collectionName), limit(MAX_COLLECTION_DOCS))
      ).catch(() => null);
      if (verifySnap) {
        for (const d of verifySnap.docs) {
          const data = d.data() as { id?: unknown; reportNumber?: unknown };
          const dId = normalizeInput(d.id);
          const dataId = normalizeInput(data.id);
          const dataNum = normalizeInput(data.reportNumber);
          if (
            matchTokens.has(dId) ||
            (dataId && matchTokens.has(dataId)) ||
            (dataNum && matchTokens.has(dataNum))
          ) {
            refsToDelete.set(d.id, d.ref);
          }
        }
      }
    }

    if (refsToDelete.size > 0) {
      const batch = writeBatch(firestoreDb);
      for (const [matchedDocId, ref] of refsToDelete.entries()) {
        batch.delete(ref);
        syncedDocHashes.delete(docCacheKey(collectionName, matchedDocId));
        matchTokens.add(matchedDocId);
      }
      await withWriteTimeout(batch.commit());
    }
  } catch {
    // Primary delete already succeeded; ignore secondary query errors
  }

  const allDeletedTokens = Array.from(matchTokens);
  const nonReusableTombstoneTokens = allDeletedTokens.filter(
    (tok) => !isDeterministicShiftAttendanceId(tok)
  );
  if (nonReusableTombstoneTokens.length > 0) {
    markRecordIdsDeleted(nonReusableTombstoneTokens);
  }

  // 4. Scrub legacy /system/app_state AND persist cloud deletion tombstones in /system/settings
  //    (never permanently blacklist reusable deterministic ATT-* shift attendance IDs)
  await Promise.all([
    scrubRecordFromLegacyAppState(collectionName, matchTokens),
    nonReusableTombstoneTokens.length > 0
      ? withWriteTimeout(
          setDoc(
            doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
            {
              deletedRecordIds: arrayUnion(...nonReusableTombstoneTokens),
              migratedFromLegacy: true,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          )
        ).catch(() => {
          // Best-effort tombstone persistence
        })
      : Promise.resolve(),
  ]);
}

async function commitBatchedWrites(
  operations: Array<{ path: [string, string]; data: Record<string, unknown> }>
): Promise<void> {
  const dirtyOps: Array<{
    path: [string, string];
    data: Record<string, unknown>;
    cacheKey: string;
    hash: string;
  }> = [];

  for (const op of operations) {
    const key = docCacheKey(op.path[0], op.path[1]);
    const nextHash = fingerprintDoc(op.data);
    if (syncedDocHashes.get(key) !== nextHash) {
      dirtyOps.push({ ...op, cacheKey: key, hash: nextHash });
    }
  }

  if (dirtyOps.length === 0) {
    return;
  }

  for (let i = 0; i < dirtyOps.length; i += MAX_BATCH_OPS) {
    const chunk = dirtyOps.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(firestoreDb);
    for (const op of chunk) {
      batch.set(doc(firestoreDb, op.path[0], op.path[1]), op.data, { merge: true });
    }
    await withWriteTimeout(batch.commit());
    for (const op of chunk) {
      syncedDocHashes.set(op.cacheKey, op.hash);
      if (op.path[0] === NOTIFICATIONS_COLLECTION && op.data.read === true) {
        markedReadNotifIds.add(op.path[1]);
      }
    }
  }
}

/**
 * Conflict-free two-way state merge used by both startup sync and real-time listeners.
 */
export function mergeStates(
  localState: HseState,
  remoteState: HseState,
  options?: { treatLocalAsUnseeded?: boolean; authoritativeRemote?: boolean }
): HseState {
  if (options?.treatLocalAsUnseeded) {
    return sanitizeLoadedState({
      ...remoteState,
      lang: localState.lang,
    });
  }

  const authoritativeRemote = Boolean(options?.authoritativeRemote);

  const deletedUserIds = Array.from(
    new Set([
      ...(localState.deletedUserIds || []),
      ...(remoteState.deletedUserIds || []),
    ])
  );

  const mergedUsers = mergeUsers(
    localState.users,
    remoteState.users,
    deletedUserIds
  );

  // Merge reports by ID using updatedAt / approval timestamps + workflow progress tie-breaker
  const reportMap = new Map<string, HseReport>(
    remoteState.reports
      .filter((r) => !isRecordDeleted(r))
      .map((r) => [r.id, r])
  );
  for (const localRep of localState.reports) {
    if (isRecordDeleted(localRep)) continue;
    const remoteRep = reportMap.get(localRep.id);
    if (!remoteRep) {
      if (!authoritativeRemote) {
        reportMap.set(localRep.id, localRep);
      }
      continue;
    }

    const localTime = getTimestampMs(
      localRep.updatedAt ||
        localRep.managerApprovedAt ||
        localRep.reviewedAt ||
        localRep.createdAt
    );
    const remoteTime = getTimestampMs(
      remoteRep.updatedAt ||
        remoteRep.managerApprovedAt ||
        remoteRep.reviewedAt ||
        remoteRep.createdAt
    );

    const localProgress =
      workflowRank(localRep.status) + (localRep.managerApprovedAt ? 1 : 0);
    const remoteProgress =
      workflowRank(remoteRep.status) + (remoteRep.managerApprovedAt ? 1 : 0);

    const useLocal =
      localTime > remoteTime ||
      (localTime === remoteTime && localProgress > remoteProgress);

    const winner = useLocal ? localRep : remoteRep;
    const loser = useLocal ? remoteRep : localRep;

    reportMap.set(localRep.id, {
      ...loser,
      ...winner,
      photos: preferBestPhotos(winner.photos, loser.photos),
      supervisorSignature:
        winner.supervisorSignature || loser.supervisorSignature,
      managerSignature: winner.managerSignature || loser.managerSignature,
    });
  }

  // Merge tasks by ID using updatedAt + workflow progress tie-breaker (never createdAt alone)
  const taskMap = new Map<string, HseTask>(
    remoteState.tasks
      .filter((tk) => !isRecordDeleted(tk))
      .map((tk) => [tk.id, tk])
  );
  for (const localTask of localState.tasks) {
    if (isRecordDeleted(localTask)) continue;
    const remoteTask = taskMap.get(localTask.id);
    if (!remoteTask) {
      if (!authoritativeRemote) {
        taskMap.set(localTask.id, localTask);
      }
      continue;
    }

    const localTime = getTimestampMs(localTask.updatedAt || localTask.createdAt);
    const remoteTime = getTimestampMs(remoteTask.updatedAt || remoteTask.createdAt);
    const localProgress = workflowRank(localTask.status);
    const remoteProgress = workflowRank(remoteTask.status);

    const useLocal =
      localTime > remoteTime ||
      (localTime === remoteTime && localProgress > remoteProgress);

    const winner = useLocal ? localTask : remoteTask;
    const loser = useLocal ? remoteTask : localTask;

    const mergedConfirmations = mergeTaskAssigneeConfirmations(winner, loser);

    taskMap.set(localTask.id, {
      ...loser,
      ...winner,
      ...(mergedConfirmations ? { assigneeConfirmations: mergedConfirmations } : {}),
      photos: preferBestPhotos(winner.photos, loser.photos),
    });
  }

  // Authoritative remote notifications: never resurrect deleted/dismissed local notifications
  const localReadIds = new Set(
    localState.notifications.filter((n) => n.read).map((n) => n.id)
  );
  const notifMap = new Map<string, HseNotification>();
  for (const remoteNotif of remoteState.notifications) {
    if (deletedNotificationIdsCache.has(remoteNotif.id)) continue;
    notifMap.set(remoteNotif.id, {
      ...remoteNotif,
      read: Boolean(remoteNotif.read || localReadIds.has(remoteNotif.id)),
    });
  }

  // Merge shift attendances by updatedAt / submittedAt
  const shiftMap = new Map<string, ShiftAttendanceRecord>(
    (remoteState.shiftAttendances || [])
      .filter((s) => !isRecordDeleted(s))
      .map((s) => [s.id, s])
  );
  for (const localShift of localState.shiftAttendances || []) {
    if (isRecordDeleted(localShift)) continue;
    const existing = shiftMap.get(localShift.id);
    if (!existing) {
      if (!authoritativeRemote) {
        shiftMap.set(localShift.id, localShift);
      }
    } else {
      const localTime = getTimestampMs(
        localShift.updatedAt || localShift.submittedAt
      );
      const remoteTime = getTimestampMs(
        existing.updatedAt || existing.submittedAt
      );
      if (localTime > remoteTime) {
        shiftMap.set(localShift.id, localShift);
      }
    }
  }

  // Merge supervisor daily reports by updatedAt / managerApprovedAt / submittedAt
  const dailyMap = new Map<string, SupervisorDailyReport>(
    (remoteState.supervisorDailyReports || [])
      .filter((d) => !isRecordDeleted(d))
      .map((d) => [d.id, d])
  );
  for (const localDaily of localState.supervisorDailyReports || []) {
    if (isRecordDeleted(localDaily)) continue;
    const existing = dailyMap.get(localDaily.id);
    if (!existing) {
      if (!authoritativeRemote) {
        dailyMap.set(localDaily.id, localDaily);
      }
    } else {
      const localTime = getTimestampMs(
        localDaily.updatedAt ||
          localDaily.managerApprovedAt ||
          localDaily.supervisorReviewedAt ||
          localDaily.submittedAt
      );
      const remoteTime = getTimestampMs(
        existing.updatedAt ||
          existing.managerApprovedAt ||
          existing.supervisorReviewedAt ||
          existing.submittedAt
      );
      if (localTime > remoteTime) {
        dailyMap.set(localDaily.id, {
          ...existing,
          ...localDaily,
          photos: preferBestPhotos(localDaily.photos, existing.photos),
        });
      }
    }
  }

  // Merge medical & emergency cases by updatedAt / dutyManagerApprovedAt / createdAt
  const medicalMap = new Map<string, MedicalCase>(
    (remoteState.medicalCases || [])
      .filter((mc) => !isRecordDeleted(mc))
      .map((mc) => [mc.id, mc])
  );
  for (const localCase of localState.medicalCases || []) {
    if (isRecordDeleted(localCase)) continue;
    const existing = medicalMap.get(localCase.id);
    if (!existing) {
      if (!authoritativeRemote) {
        medicalMap.set(localCase.id, localCase);
      }
    } else {
      const localTime = getTimestampMs(
        localCase.updatedAt || localCase.dutyManagerApprovedAt || localCase.createdAt
      );
      const remoteTime = getTimestampMs(
        existing.updatedAt || existing.dutyManagerApprovedAt || existing.createdAt
      );
      if (localTime > remoteTime) {
        medicalMap.set(localCase.id, {
          ...existing,
          ...localCase,
          photos: preferBestPhotos(localCase.photos, existing.photos),
          employeeSignature:
            localCase.employeeSignature || existing.employeeSignature,
          supervisorSignature:
            localCase.supervisorSignature || existing.supervisorSignature,
          dutyManagerSignature:
            localCase.dutyManagerSignature || existing.dutyManagerSignature,
        });
      }
    }
  }

  // Merge shift handovers by updatedAt / receiverConfirmedAt / createdAt
  const handoverMap = new Map<string, ShiftHandoverRecord>(
    (remoteState.shiftHandovers || [])
      .filter((h) => !isRecordDeleted(h))
      .map((h) => [h.id, h])
  );
  for (const localHandover of localState.shiftHandovers || []) {
    if (isRecordDeleted(localHandover)) continue;
    const existing = handoverMap.get(localHandover.id);
    if (!existing) {
      if (!authoritativeRemote) {
        handoverMap.set(localHandover.id, localHandover);
      }
    } else {
      const localTime = getTimestampMs(
        localHandover.updatedAt ||
          localHandover.receiverConfirmedAt ||
          localHandover.createdAt
      );
      const remoteTime = getTimestampMs(
        existing.updatedAt ||
          existing.receiverConfirmedAt ||
          existing.createdAt
      );
      if (
        localTime > remoteTime ||
        (localTime === remoteTime &&
          localHandover.status === 'confirmed' &&
          existing.status !== 'confirmed')
      ) {
        handoverMap.set(localHandover.id, {
          ...existing,
          ...localHandover,
          senderSignature:
            localHandover.senderSignature || existing.senderSignature,
          receiverSignature:
            localHandover.receiverSignature || existing.receiverSignature,
        });
      }
    }
  }

  // Merge performance alerts by updatedAt / acknowledgedAt / issuedAt
  const alertMap = new Map<string, PerformanceAlert>(
    (remoteState.performanceAlerts || [])
      .filter((a) => !isRecordDeleted(a))
      .map((a) => [a.id, a])
  );
  for (const localAlert of localState.performanceAlerts || []) {
    if (isRecordDeleted(localAlert)) continue;
    const existing = alertMap.get(localAlert.id);
    if (!existing) {
      if (!authoritativeRemote) {
        alertMap.set(localAlert.id, localAlert);
      }
    } else {
      const localTime = getTimestampMs(
        localAlert.updatedAt || localAlert.acknowledgedAt || localAlert.issuedAt
      );
      const remoteTime = getTimestampMs(
        existing.updatedAt || existing.acknowledgedAt || existing.issuedAt
      );
      if (
        localTime > remoteTime ||
        (Boolean(localAlert.acknowledgedAt) && !existing.acknowledgedAt)
      ) {
        alertMap.set(localAlert.id, {
          ...existing,
          ...localAlert,
        });
      }
    }
  }

  // Merge administrative violation minutes by updatedAt / stage progression
  const adminMinuteMap = new Map<string, AdminViolationMinute>(
    (remoteState.adminMinutes || [])
      .filter((m) => !isRecordDeleted(m))
      .map((m) => [m.id, m])
  );
  for (const localMinute of localState.adminMinutes || []) {
    if (isRecordDeleted(localMinute)) continue;
    const existing = adminMinuteMap.get(localMinute.id);
    if (!existing) {
      if (!authoritativeRemote) {
        adminMinuteMap.set(localMinute.id, localMinute);
      }
    } else {
      const localTime = getTimestampMs(
        localMinute.updatedAt ||
          localMinute.cancelledAt ||
          localMinute.managerApprovedAt ||
          localMinute.supervisorReviewedAt ||
          localMinute.employeeAcknowledgedAt ||
          localMinute.createdAt
      );
      const remoteTime = getTimestampMs(
        existing.updatedAt ||
          existing.cancelledAt ||
          existing.managerApprovedAt ||
          existing.supervisorReviewedAt ||
          existing.employeeAcknowledgedAt ||
          existing.createdAt
      );
      if (localTime > remoteTime) {
        adminMinuteMap.set(localMinute.id, {
          ...existing,
          ...localMinute,
        });
      }
    }
  }

  return sanitizeLoadedState({
    lang: localState.lang,
    users: mergedUsers,
    deletedUserIds,
    floors: Array.from(
      new Set([...remoteState.floors, ...localState.floors])
    ),
    hotelAreas:
      remoteState.hotelAreas && remoteState.hotelAreas.length > 0
        ? remoteState.hotelAreas
        : localState.hotelAreas,
    dailyInspectionAxes:
      remoteState.dailyInspectionAxes &&
      remoteState.dailyInspectionAxes.length > 0
        ? remoteState.dailyInspectionAxes
        : localState.dailyInspectionAxes,
    reports: Array.from(reportMap.values()).sort(
      (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
    ),
    tasks: Array.from(taskMap.values()).sort(
      (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
    ),
    notifications: Array.from(notifMap.values()),
    shiftAttendances: Array.from(shiftMap.values()).sort(
      (a, b) => getTimestampMs(b.submittedAt) - getTimestampMs(a.submittedAt)
    ),
    shiftHandovers: Array.from(handoverMap.values()).sort(
      (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
    ),
    supervisorDailyReports: Array.from(dailyMap.values()).sort(
      (a, b) => getTimestampMs(b.submittedAt) - getTimestampMs(a.submittedAt)
    ),
    medicalCases: Array.from(medicalMap.values()).sort(
      (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
    ),
    performanceAlerts: Array.from(alertMap.values()).sort(
      (a, b) => getTimestampMs(b.issuedAt) - getTimestampMs(a.issuedAt)
    ),
    adminMinutes: Array.from(adminMinuteMap.values()).sort(
      (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
    ),
  });
}

let lastReadOnlyConnectionOkAt = 0;
let inFlightConnectionCheck: Promise<boolean> | null = null;

/**
 * Strictly READ-ONLY connectivity & quota check (`getDocFromServer` on `test/connection`).
 * Never issues any Firestore write and caches a healthy result briefly to save read quota.
 */
export async function testFirestoreConnection(): Promise<boolean> {
  if (Date.now() - lastReadOnlyConnectionOkAt < 30000) {
    return true;
  }
  if (inFlightConnectionCheck) {
    return inFlightConnectionCheck;
  }
  inFlightConnectionCheck = (async () => {
    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), 8000);
      });
      try {
        await Promise.race([
          getDocFromServer(doc(firestoreDb, 'test', 'connection')),
          timeout,
        ]);
        lastReadOnlyConnectionOkAt = Date.now();
        return true;
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
    } catch (error) {
      if (isQuotaExceededError(error)) {
        setWriteQuotaExhausted(true);
      } else if (error instanceof Error && error.message.includes('the client is offline')) {
        console.error('Please check your Firebase configuration.');
      } else if (isPermissionDeniedError(error)) {
        logFirestoreError(error, OperationType.GET, 'test/connection');
      }
      return false;
    } finally {
      inFlightConnectionCheck = null;
    }
  })();
  return inFlightConnectionCheck;
}

async function loadLegacyAppStateDoc(): Promise<HseState | null> {
  try {
    const stateDocRef = doc(firestoreDb, SYSTEM_COLLECTION, LEGACY_APP_STATE_DOC);
    const snap = await getDoc(stateDocRef);
    let baseState: HseState | null = null;
    if (snap.exists()) {
      const data = snap.data();
      if (data && typeof data === 'object') {
        baseState = sanitizeLoadedState(data);
      }
    }

    try {
      const usersSnap = await getDocs(
        query(collection(firestoreDb, USERS_COLLECTION), limit(MAX_USERS_DOCS))
      );
      const remoteUsers: UserAccount[] = [];
      usersSnap.forEach((docSnap) => {
        const u = docSnap.data() as UserAccount;
        if (u && (u.loginId || u.username || u.name)) {
          remoteUsers.push({ ...u, id: docSnap.id || u.id });
        }
      });
      if (remoteUsers.length > 0) {
        if (!baseState) {
          baseState = sanitizeLoadedState({ users: remoteUsers });
        } else {
          baseState.users = mergeUsers(
            baseState.users,
            remoteUsers,
            baseState.deletedUserIds
          );
        }
      }
    } catch {
      // Ignore individual users error if rules restrict it
    }

    return baseState;
  } catch {
    return null;
  }
}

function extractDeletedIds(data: DocumentData | null | undefined): string[] {
  if (!data) return [];
  const rawBadges = Array.isArray(data.deletedBadges) ? data.deletedBadges : [];
  const rawIds = Array.isArray(data.deletedUserIds) ? data.deletedUserIds : [];
  return Array.from(
    new Set(
      [...rawBadges, ...rawIds]
        .map((item: unknown) => normalizeInput(item))
        .filter(Boolean)
    )
  );
}

/**
 * Strictly READ-ONLY filter that excludes any employee matching cloud or local
 * `deletedBadges` / `deletedUserIds` in memory without issuing any background Firestore writes.
 */
async function pruneDeletedUsersFromFirestore(
  rawUsers: UserAccount[],
  deletedSet: Set<string>
): Promise<UserAccount[]> {
  return rawUsers.filter((u) => !isUserDeleted(u, deletedSet));
}

/**
 * Lightweight pre-login fetch (one-time read): reads `/users`,
 * `/system/app_state` (for cloud deletedBadges/deletedUserIds), and `/system/settings`
 * so staff can authenticate immediately from Incognito or any mobile device.
 */
export async function loadAuthUsersFromFirestore(): Promise<{
  users: UserAccount[];
  deletedUserIds: string[];
  quotaExceeded?: boolean;
} | null> {
  try {
    const [appStateSnap, settingsSnap, usersSnap] = await Promise.all([
      getDoc(doc(firestoreDb, SYSTEM_COLLECTION, LEGACY_APP_STATE_DOC)).catch(() => null),
      getDoc(doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC)).catch(() => null),
      getDocs(query(collection(firestoreDb, USERS_COLLECTION), limit(MAX_USERS_DOCS))),
    ]);

    const appStateData =
      appStateSnap && appStateSnap.exists()
        ? (appStateSnap.data() as DocumentData)
        : null;
    const settingsData =
      settingsSnap && settingsSnap.exists()
        ? (settingsSnap.data() as DocumentData)
        : null;

    if (settingsData) {
      recordSyncedDoc(SYSTEM_COLLECTION, SETTINGS_DOC, settingsData);
      const remoteDeletedDailyDates = extractRemoteDeletedDailyDates(settingsData);
      if (remoteDeletedDailyDates) {
        syncRemoteDeletedDailyReportDates(remoteDeletedDailyDates);
      }
    }

    const deletedUserIds = saveLocalDeletedBadges([
      ...loadLocalDeletedBadges(),
      ...extractDeletedIds(appStateData),
      ...extractDeletedIds(settingsData),
    ]);
    const deletedSet = buildDeletedUserSet(deletedUserIds);

    const rawCollectionUsers: UserAccount[] = usersSnap.docs.map((d) => ({
      ...(d.data() as UserAccount),
      id: d.id,
    }));

    let users = await pruneDeletedUsersFromFirestore(
      rawCollectionUsers,
      deletedSet
    );

    // Only consult legacy /system/app_state.users if the /users collection itself has zero documents.
    // Once /users exists, NEVER resurrect deleted/legacy employee records from system/app_state.
    if (
      usersSnap.docs.length === 0 &&
      appStateData &&
      Array.isArray(appStateData.users)
    ) {
      const legacyUsers = (appStateData.users as UserAccount[]).filter(
        (u) => !isUserDeleted(u, deletedSet)
      );
      users = mergeUsers(legacyUsers, users, deletedUserIds);
    }

    recordSyncedCollection(USERS_COLLECTION, users);
    return { users, deletedUserIds };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      setWriteQuotaExhausted(true);
      return { users: [], deletedUserIds: loadLocalDeletedBadges(), quotaExceeded: true };
    }
    try {
      const legacy = await loadLegacyAppStateDoc();
      if (legacy && legacy.users.length > 0) {
        return {
          users: legacy.users,
          deletedUserIds: legacy.deletedUserIds || [],
        };
      }
    } catch {
      // Ignore fallback error
    }
    console.warn('Could not load auth users from Firestore:', err);
    return null;
  }
}

function matchesUserIdentifier(user: UserAccount, normalizedLower: string): boolean {
  const candidates = [user.loginId, user.username, user.email]
    .map((field) => normalizeInput(field).toLowerCase())
    .filter(Boolean);
  return candidates.includes(normalizedLower);
}

/**
 * Directly looks up an employee account in Cloud Firestore `users` collection by
 * Employee ID (`loginId`), `username`, or `email` during login, while honoring
 * cloud deletion tombstones in `system/app_state` and `system/settings`.
 */
export async function findUserInFirestoreByIdentifier(rawIdentifier: string): Promise<{
  user: UserAccount | null;
  allUsers?: UserAccount[];
  deletedUserIds?: string[];
  quotaExceeded?: boolean;
  error?: string;
}> {
  const rawClean = normalizeInput(rawIdentifier);
  const cleanExact = /^[\d\s]+$/.test(rawClean)
    ? rawClean.replace(/\s+/g, '')
    : rawClean;
  const cleanLower = cleanExact.toLowerCase();
  if (!cleanLower) {
    return { user: null };
  }

  if (isWriteQuotaExhausted()) {
    return { user: null, quotaExceeded: true, error: quotaBlockedResult().error };
  }

  try {
    const usersRef = collection(firestoreDb, USERS_COLLECTION);
    const primaryQuery = cleanLower.includes('@')
      ? getDocs(query(usersRef, where('email', '==', cleanLower), limit(5)))
      : getDocs(query(usersRef, where('loginId', '==', cleanExact), limit(5)));

    const [settingsSnap, primarySnap] = await Promise.all([
      getDoc(doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC)).catch(() => null),
      primaryQuery,
    ]);
    const querySnaps = [primarySnap];

    const deletedUserIds = saveLocalDeletedBadges([
      ...loadLocalDeletedBadges(),
      ...extractDeletedIds(
        settingsSnap && settingsSnap.exists()
          ? (settingsSnap.data() as DocumentData)
          : null
      ),
    ]);
    const deletedSet = buildDeletedUserSet(deletedUserIds);

    for (const snap of querySnaps) {
      for (const docSnap of snap.docs) {
        const rawData = docSnap.data() as UserAccount;
        const account: UserAccount = {
          ...rawData,
          id: docSnap.id,
          loginId: normalizeInput(rawData.loginId),
        };
        if (isUserDeleted(account, deletedSet)) continue;
        recordSyncedDoc(
          USERS_COLLECTION,
          account.id,
          account as unknown as Record<string, unknown>
        );
        return { user: account, deletedUserIds };
      }
    }

    // Fallback: bounded scan of /users (+ legacy app_state) for case-insensitive matches
    const authDirectory = await loadAuthUsersFromFirestore();
    if (authDirectory?.quotaExceeded) {
      return { user: null, quotaExceeded: true };
    }
    if (authDirectory) {
      const delSet = buildDeletedUserSet(authDirectory.deletedUserIds);
      const matched =
        authDirectory.users.find(
          (u) => !isUserDeleted(u, delSet) && matchesUserIdentifier(u, cleanLower)
        ) || null;
      return {
        user: matched,
        allUsers: authDirectory.users,
        deletedUserIds: authDirectory.deletedUserIds,
      };
    }

    return { user: null, deletedUserIds };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      setWriteQuotaExhausted(true);
      return {
        user: null,
        quotaExceeded: true,
        error: quotaBlockedResult().error,
      };
    }
    const fallbackDirectory = await loadAuthUsersFromFirestore();
    if (fallbackDirectory) {
      const delSet = buildDeletedUserSet(fallbackDirectory.deletedUserIds);
      const matched =
        fallbackDirectory.users.find(
          (u) => !isUserDeleted(u, delSet) && matchesUserIdentifier(u, cleanLower)
        ) || null;
      return {
        user: matched,
        allUsers: fallbackDirectory.users,
        deletedUserIds: fallbackDirectory.deletedUserIds,
        quotaExceeded: fallbackDirectory.quotaExceeded,
      };
    }
    return {
      user: null,
      error: toErrorMessage(err),
    };
  }
}

function normalizeNotificationForFirestore(n: HseNotification): HseNotification {
  const isPerfAlert =
    Boolean(n.performanceAlertId) ||
    n.targetRoute === 'employee_performance' ||
    n.id.startsWith('NTF-ALT');

  const isAttendanceNotif =
    n.type === 'attendance' || n.id.startsWith('NTF-CHK');

  const isMedicalNotif =
    Boolean(n.medicalCaseId) ||
    n.targetRoute === 'medical_cases' ||
    n.id.startsWith('NTF-MED');

  const isTaskNotif = n.targetRoute === 'tasks';

  const isGlobalEmergency =
    !isPerfAlert &&
    !isAttendanceNotif &&
    !isMedicalNotif &&
    !isTaskNotif &&
    n.isGlobalEmergency === true;

  const recipientIds = Array.from(
    new Set(
      [
        ...(Array.isArray(n.recipientIds) ? n.recipientIds : []),
        n.targetUserId,
        ...(Array.isArray(n.targetUserIds) ? n.targetUserIds : []),
      ]
        .map((id) => normalizeInput(id))
        .filter(Boolean)
    )
  );

  const normalized: HseNotification = {
    ...n,
    recipientIds,
    isGlobalEmergency,
  };
  if (isTaskNotif) {
    delete normalized.targetRole;
  }
  return normalized;
}

/**
 * Low-bandwidth server-side notification fetch:
 * Queries ONLY documents where `recipientIds` contains one of the logged-in user's tokens
 * OR `isGlobalEmergency == true`, ordered newest-first with `limit(20)`.
 * Falls back gracefully to unordered server-side filtered `limit(20)` queries if a composite index
 * has not yet been provisioned, without ever downloading global non-emergency notifications.
 */
async function fetchTargetedNotificationsFromFirestore(
  recipientTokens?: string[]
): Promise<HseNotification[]> {
  const cleanTokens = Array.from(
    new Set((recipientTokens || []).map((t) => normalizeInput(t)).filter(Boolean))
  ).slice(0, 10);

  if (cleanTokens.length === 0) {
    return [];
  }

  const runTargetedQuery = async () => {
    try {
      return await getDocs(
        query(
          collection(firestoreDb, NOTIFICATIONS_COLLECTION),
          where('recipientIds', 'array-contains-any', cleanTokens),
          orderBy('createdAt', 'desc'),
          limit(MAX_NOTIFICATIONS_DOCS)
        )
      );
    } catch {
      return await getDocs(
        query(
          collection(firestoreDb, NOTIFICATIONS_COLLECTION),
          where('recipientIds', 'array-contains-any', cleanTokens),
          limit(MAX_NOTIFICATIONS_DOCS)
        )
      ).catch(() => null);
    }
  };

  const runEmergencyQuery = async () => {
    try {
      return await getDocs(
        query(
          collection(firestoreDb, NOTIFICATIONS_COLLECTION),
          where('isGlobalEmergency', '==', true),
          orderBy('createdAt', 'desc'),
          limit(MAX_NOTIFICATIONS_DOCS)
        )
      );
    } catch {
      return await getDocs(
        query(
          collection(firestoreDb, NOTIFICATIONS_COLLECTION),
          where('isGlobalEmergency', '==', true),
          limit(MAX_NOTIFICATIONS_DOCS)
        )
      ).catch(() => null);
    }
  };

  const isSafetyManagerViewer =
    cleanTokens.includes('3569') || cleanTokens.includes('core-mgr-3569');

  const [targetedSnap, emergencySnap] = await Promise.all([
    runTargetedQuery(),
    isSafetyManagerViewer ? runEmergencyQuery() : Promise.resolve(null),
  ]);

  const merged = new Map<string, HseNotification>();
  for (const snap of [targetedSnap, emergencySnap]) {
    if (!snap) continue;
    for (const d of snap.docs) {
      if (deletedNotificationIdsCache.has(d.id)) continue;
      merged.set(d.id, {
        ...(d.data() as HseNotification),
        id: d.id,
      });
    }
  }

  return Array.from(merged.values())
    .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt))
    .slice(0, MAX_NOTIFICATIONS_DOCS);
}

/**
 * One-time bounded fetch of persisted state from Cloud Firestore collections
 * (combining cloud deletedUserIds tombstones from both `system/app_state` and `system/settings`).
 * Notifications are queried strictly server-side for `recipientTokens` + global emergencies (`limit(20)`).
 */
export async function loadStateFromFirestore(
  recipientTokens?: string[]
): Promise<HseState | null> {
  try {
    const [
      appStateSnap,
      settingsSnap,
      dailyAxesSnap,
      usersSnap,
      reportsSnap,
      pendingReportsSnap,
      tasksSnap,
      targetedNotifications,
      shiftsSnap,
      handoversSnap,
      dailySnap,
      medicalSnap,
      alertsSnap,
      adminMinutesSnap,
    ] = await Promise.all([
      getDoc(doc(firestoreDb, SYSTEM_COLLECTION, LEGACY_APP_STATE_DOC)).catch(() => null),
      getDoc(doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC)).catch(() => null),
      getDoc(doc(firestoreDb, SYSTEM_COLLECTION, DAILY_AXES_DOC)).catch(() => null),
      getDocs(query(collection(firestoreDb, USERS_COLLECTION), limit(MAX_USERS_DOCS))),
      getDocs(
        query(
          collection(firestoreDb, REPORTS_COLLECTION),
          orderBy('createdAt', 'desc'),
          limit(MAX_REPORTS_DOCS)
        )
      ).catch(() =>
        getDocs(query(collection(firestoreDb, REPORTS_COLLECTION), limit(MAX_REPORTS_DOCS)))
      ),
      getDocsOrderedWithFallback(
        collection(firestoreDb, REPORTS_COLLECTION),
        [
          where('status', 'in', [
            'pending_supervisor',
            'completed_by_staff',
            'approved_by_supervisor',
            'pending_manager',
          ]),
        ],
        'createdAt',
        MAX_REPORTS_DOCS
      ).catch(() => null),
      getDocs(
        query(
          collection(firestoreDb, TASKS_COLLECTION),
          orderBy('createdAt', 'desc'),
          limit(MAX_TASKS_DOCS)
        )
      ).catch(() =>
        getDocs(query(collection(firestoreDb, TASKS_COLLECTION), limit(MAX_TASKS_DOCS)))
      ),
      fetchTargetedNotificationsFromFirestore(recipientTokens),
      getDocs(
        query(
          collection(firestoreDb, SHIFT_ATTENDANCES_COLLECTION),
          orderBy('date', 'desc'),
          limit(MAX_SHIFT_ATTENDANCES_DOCS)
        )
      ).catch(() =>
        getDocs(
          query(
            collection(firestoreDb, SHIFT_ATTENDANCES_COLLECTION),
            limit(MAX_SHIFT_ATTENDANCES_DOCS)
          )
        )
      ),
      getDocs(
        query(
          collection(firestoreDb, SHIFT_HANDOVERS_COLLECTION),
          orderBy('createdAt', 'desc'),
          limit(MAX_SHIFT_HANDOVERS_DOCS)
        )
      ).catch(() =>
        getDocs(
          query(
            collection(firestoreDb, SHIFT_HANDOVERS_COLLECTION),
            limit(MAX_SHIFT_HANDOVERS_DOCS)
          )
        ).catch(() => null)
      ),
      getDocs(
        query(
          collection(firestoreDb, SUPERVISOR_DAILY_REPORTS_COLLECTION),
          orderBy('date', 'desc'),
          limit(MAX_DAILY_REPORTS_DOCS)
        )
      ).catch(() =>
        getDocs(
          query(
            collection(firestoreDb, SUPERVISOR_DAILY_REPORTS_COLLECTION),
            limit(MAX_DAILY_REPORTS_DOCS)
          )
        )
      ),
      getDocs(
        query(
          collection(firestoreDb, MEDICAL_CASES_COLLECTION),
          orderBy('createdAt', 'desc'),
          limit(MAX_MEDICAL_CASES_DOCS)
        )
      ).catch(() =>
        getDocs(
          query(
            collection(firestoreDb, MEDICAL_CASES_COLLECTION),
            limit(MAX_MEDICAL_CASES_DOCS)
          )
        )
      ),
      getDocs(
        query(
          collection(firestoreDb, PERFORMANCE_ALERTS_COLLECTION),
          orderBy('issuedAt', 'desc'),
          limit(MAX_PERFORMANCE_ALERTS_DOCS)
        )
      ).catch(() =>
        getDocs(
          query(
            collection(firestoreDb, PERFORMANCE_ALERTS_COLLECTION),
            limit(MAX_PERFORMANCE_ALERTS_DOCS)
          )
        ).catch(() => null)
      ),
      getDocs(
        query(
          collection(firestoreDb, ADMIN_MINUTES_COLLECTION),
          orderBy('createdAt', 'desc'),
          limit(MAX_ADMIN_MINUTES_DOCS)
        )
      ).catch(() =>
        getDocs(
          query(
            collection(firestoreDb, ADMIN_MINUTES_COLLECTION),
            limit(MAX_ADMIN_MINUTES_DOCS)
          )
        ).catch(() => null)
      ),
    ]);

    activeStorageMode = 'collections';

    const appStateData =
      appStateSnap && appStateSnap.exists()
        ? (appStateSnap.data() as DocumentData)
        : null;
    const settingsData =
      settingsSnap && settingsSnap.exists()
        ? (settingsSnap.data() as DocumentData)
        : null;
    const dailyAxesData =
      dailyAxesSnap && dailyAxesSnap.exists()
        ? (dailyAxesSnap.data() as DocumentData)
        : null;
    if (settingsData) {
      recordSyncedDoc(SYSTEM_COLLECTION, SETTINGS_DOC, settingsData);
      if (Array.isArray(settingsData.deletedRecordIds)) {
        markRecordIdsDeleted(
          settingsData.deletedRecordIds.map((x: unknown) => String(x || ''))
        );
      }
      const remoteDeletedDailyDates = extractRemoteDeletedDailyDates(settingsData);
      if (remoteDeletedDailyDates) {
        syncRemoteDeletedDailyReportDates(remoteDeletedDailyDates);
      }
    }

    const combinedDeletedUserIds = saveLocalDeletedBadges([
      ...loadLocalDeletedBadges(),
      ...extractDeletedIds(appStateData),
      ...extractDeletedIds(settingsData),
    ]);
    const deletedSet = buildDeletedUserSet(combinedDeletedUserIds);

    const rawUsers: UserAccount[] = usersSnap.docs.map((d) => ({
      ...(d.data() as UserAccount),
      id: d.id,
    }));

    // Enforce deletion permanently: prune any /users doc whose badge or ID is in deletedBadges
    const users = await pruneDeletedUsersFromFirestore(rawUsers, deletedSet);

    const reportsById = new Map<string, HseReport>();
    for (const d of reportsSnap.docs) {
      const rep: HseReport = { ...(d.data() as HseReport), id: d.id };
      if (!isRecordDeletedInFlight(rep)) {
        reportsById.set(rep.id, rep);
      }
    }
    if (pendingReportsSnap) {
      for (const d of pendingReportsSnap.docs) {
        const rep: HseReport = { ...(d.data() as HseReport), id: d.id };
        if (!isRecordDeletedInFlight(rep)) {
          reportsById.set(rep.id, rep);
        }
      }
    }
    const reports: HseReport[] = Array.from(reportsById.values());
    const tasks: HseTask[] = tasksSnap.docs
      .map((d) => ({
        ...(d.data() as HseTask),
        id: d.id,
      }))
      .filter((tk) => !isRecordDeletedInFlight(tk))
      .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt));
    const notifications: HseNotification[] = targetedNotifications.filter(
      (n) => !deletedNotificationIdsCache.has(n.id)
    );
    const shiftAttendances: ShiftAttendanceRecord[] = shiftsSnap.docs
      .map((d) => ({
        ...(d.data() as ShiftAttendanceRecord),
        id: d.id,
      }))
      .filter((s) => !isRecordDeletedInFlight(s));
    const shiftHandovers: ShiftHandoverRecord[] = handoversSnap
      ? handoversSnap.docs
          .map((d) => ({
            ...(d.data() as ShiftHandoverRecord),
            id: d.id,
          }))
          .filter((h) => !isRecordDeletedInFlight(h))
      : [];
    const supervisorDailyReports: SupervisorDailyReport[] = dailySnap.docs
      .map((d) => ({
        ...(d.data() as SupervisorDailyReport),
        id: d.id,
      }))
      .filter((dr) => !isRecordDeletedInFlight(dr));
    const medicalCases: MedicalCase[] = medicalSnap.docs
      .map((d) => ({
        ...(d.data() as MedicalCase),
        id: d.id,
      }))
      .filter((mc) => !isRecordDeletedInFlight(mc));
    const performanceAlerts: PerformanceAlert[] = alertsSnap
      ? alertsSnap.docs
          .map((d) => ({
            ...(d.data() as PerformanceAlert),
            id: d.id,
          }))
          .filter((al) => !isRecordDeletedInFlight(al))
      : [];
    const adminMinutes: AdminViolationMinute[] = adminMinutesSnap
      ? adminMinutesSnap.docs
          .map((d) => ({
            ...(d.data() as AdminViolationMinute),
            id: d.id,
          }))
          .filter((m) => !isRecordDeletedInFlight(m))
      : [];

    recordSyncedCollection(USERS_COLLECTION, users);
    recordSyncedCollection(REPORTS_COLLECTION, reports);
    recordSyncedCollection(TASKS_COLLECTION, tasks);
    recordSyncedCollection(NOTIFICATIONS_COLLECTION, notifications);
    recordSyncedCollection(SHIFT_ATTENDANCES_COLLECTION, shiftAttendances);
    recordSyncedCollection(SHIFT_HANDOVERS_COLLECTION, shiftHandovers);
    recordSyncedCollection(
      SUPERVISOR_DAILY_REPORTS_COLLECTION,
      supervisorDailyReports
    );
    recordSyncedCollection(MEDICAL_CASES_COLLECTION, medicalCases);
    recordSyncedCollection(PERFORMANCE_ALERTS_COLLECTION, performanceAlerts);
    recordSyncedCollection(ADMIN_MINUTES_COLLECTION, adminMinutes);

    const hasAnyCollectionData =
      Boolean(settingsData?.seeded) ||
      Boolean(settingsData?.migratedFromLegacy) ||
      usersSnap.docs.length > 0 ||
      reports.length > 0 ||
      tasks.length > 0 ||
      notifications.length > 0 ||
      shiftAttendances.length > 0 ||
      shiftHandovers.length > 0 ||
      supervisorDailyReports.length > 0 ||
      medicalCases.length > 0 ||
      performanceAlerts.length > 0 ||
      adminMinutes.length > 0;

    if (!hasAnyCollectionData) {
      if (appStateData && typeof appStateData === 'object') {
        return sanitizeLoadedState({
          ...appStateData,
          deletedUserIds: combinedDeletedUserIds,
        });
      }
      return null;
    }

    const resolvedDailyAxes =
      Array.isArray(dailyAxesData?.axes) && dailyAxesData.axes.length > 0
        ? sanitizeDailyInspectionAxes(dailyAxesData.axes)
        : DEFAULT_DAILY_INSPECTION_AXES.map((a, idx) => ({ ...a, order: idx }));

    const remoteState = sanitizeLoadedState({
      users,
      deletedUserIds: combinedDeletedUserIds,
      floors: Array.isArray(settingsData?.floors)
        ? settingsData.floors
        : undefined,
      hotelAreas: Array.isArray(settingsData?.hotelAreas)
        ? sanitizeHotelAreas(settingsData.hotelAreas)
        : undefined,
      dailyInspectionAxes: resolvedDailyAxes,
      reports,
      tasks,
      notifications,
      shiftAttendances,
      shiftHandovers,
      supervisorDailyReports,
      medicalCases,
      performanceAlerts,
      adminMinutes,
    });

    // If legacy system/app_state still holds operational history, merge non-deleted, non-user records ONLY —
    // NEVER resurrect old or deleted accounts or deleted operational records.
    if (!settingsData?.migratedFromLegacy && appStateData && typeof appStateData === 'object') {
      const legacyState = sanitizeLoadedState({
        ...appStateData,
        users: usersSnap.docs.length > 0 ? [] : appStateData.users,
        notifications: [],
        deletedUserIds: combinedDeletedUserIds,
      });
      return mergeStates(remoteState, legacyState);
    }

    return remoteState;
  } catch (err) {
    if (isQuotaExceededError(err)) {
      setWriteQuotaExhausted(true);
      console.warn('Firestore quota exceeded while loading state:', err);
      return null;
    }
    if (isPermissionDeniedError(err)) {
      console.warn(
        'Dedicated Firestore collection rules not deployed yet; falling back to /system/app_state.',
        err
      );
      activeStorageMode = 'legacy_fallback';
      return await loadLegacyAppStateDoc();
    }
    console.warn('Could not load state from Firestore:', err);
    return null;
  }
}

async function saveLegacyAppStateDoc(
  state: HseState,
  updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  try {
    const sanitized = sanitizeLoadedState(state);

    const compactReports = await Promise.all(
      sanitized.reports.map(async (r) => ({
        ...r,
        photos: await compactImagesWithoutCorruption(r.photos),
      }))
    );

    const compactTasks = await Promise.all(
      sanitized.tasks.map(async (tk) => ({
        ...tk,
        photos: await compactImagesWithoutCorruption(tk.photos),
      }))
    );

    const compactDailyReports = await Promise.all(
      (sanitized.supervisorDailyReports || []).map(async (d) => ({
        ...d,
        photos: await compactImagesWithoutCorruption(d.photos),
      }))
    );

    const compactMedicalCases = await Promise.all(
      (sanitized.medicalCases || []).map(async (mc) => ({
        ...mc,
        photos: await compactImagesWithoutCorruption(mc.photos),
      }))
    );

    const payload = stripUndefinedDeep({
      users: sanitized.users,
      deletedUserIds: sanitized.deletedUserIds || [],
      floors: sanitized.floors,
      reports: compactReports,
      tasks: compactTasks,
      notifications: sanitized.notifications,
      shiftAttendances: sanitized.shiftAttendances || [],
      shiftHandovers: sanitized.shiftHandovers || [],
      supervisorDailyReports: compactDailyReports,
      medicalCases: compactMedicalCases,
      updatedAt: new Date().toISOString(),
      updatedBy: updatedByUserId || 'system',
      version: 4,
    });

    await commitSingleSet(
      SYSTEM_COLLECTION,
      LEGACY_APP_STATE_DOC,
      payload as unknown as Record<string, unknown>
    );
    activeStorageMode = 'legacy_fallback';
    return { ok: true, mode: 'legacy_fallback' };
  } catch (err) {
    return handleWriteError(err);
  }
}

// Serialized queue for full state pushes so rapid saves are NEVER silently dropped
let pendingFullSave: { state: HseState; updatedBy?: string } | null = null;
let fullSaveRunning = false;

/**
 * Manual-only bulk backup restore helper.
 * Blocked automatically unless `{ explicitUserAction: true }` is explicitly passed,
 * ensuring page load, login, or background sync can NEVER trigger a bulk `saveStateToFirestore`.
 */
export async function saveStateToFirestore(
  state: HseState,
  updatedByUserId?: string,
  options?: { explicitUserAction?: boolean }
): Promise<FirestoreWriteResult> {
  if (options?.explicitUserAction !== true) {
    console.warn(
      'Blocked automatic/background saveStateToFirestore call to protect Spark quota. Use single-document writers on explicit user action.'
    );
    return {
      ok: false,
      mode: activeStorageMode,
      error: 'Automatic full-state Firestore writes are disabled.',
    };
  }
  if (writeQuotaExhausted) {
    return quotaBlockedResult();
  }
  if (fullSaveRunning) {
    pendingFullSave = { state, updatedBy: updatedByUserId };
    return { ok: true, mode: activeStorageMode };
  }

  fullSaveRunning = true;
  let lastResult: FirestoreWriteResult = { ok: false, mode: 'offline' };

  try {
    let currentJob: { state: HseState; updatedBy?: string } | null = {
      state,
      updatedBy: updatedByUserId,
    };

    while (currentJob) {
      const sanitized = sanitizeLoadedState(currentJob.state);
      const nowIso = new Date().toISOString();

      try {
        const preparedReports = await Promise.all(
          sanitized.reports.map((r) => prepareReportMedia(r))
        );
        const preparedTasks = await Promise.all(
          sanitized.tasks.map((tk) => prepareTaskMedia(tk))
        );
        const preparedDaily = await Promise.all(
          (sanitized.supervisorDailyReports || []).map((d) =>
            prepareDailyReportMedia(d)
          )
        );
        const preparedMedical = await Promise.all(
          (sanitized.medicalCases || []).map((mc) => prepareMedicalCaseMedia(mc))
        );

        const operations: Array<{
          path: [string, string];
          data: Record<string, unknown>;
        }> = [
          {
            path: [SYSTEM_COLLECTION, SETTINGS_DOC],
            data: stripUndefinedDeep({
              floors: sanitized.floors,
              hotelAreas: sanitized.hotelAreas,
              deletedUserIds: sanitized.deletedUserIds || [],
              seeded: true,
              migratedFromLegacy: true,
              schemaVersion: 4,
              updatedAt: nowIso,
              updatedBy: currentJob.updatedBy || 'system',
            }),
          },
          ...sanitized.users.map((u) => ({
            path: [USERS_COLLECTION, u.id] as [string, string],
            data: serializeUserDoc(u),
          })),
          ...preparedReports.map((r) => ({
            path: [REPORTS_COLLECTION, r.id] as [string, string],
            data: serializeReportForFirestore(r),
          })),
          ...preparedTasks.map((tk) => ({
            path: [TASKS_COLLECTION, tk.id] as [string, string],
            data: stripUndefinedDeep(tk) as unknown as Record<string, unknown>,
          })),
          ...sanitized.notifications.map((n) => {
            const normalizedNotif = normalizeNotificationForFirestore(n);
            return {
              path: [NOTIFICATIONS_COLLECTION, normalizedNotif.id] as [
                string,
                string,
              ],
              data: stripUndefinedDeep(normalizedNotif) as unknown as Record<
                string,
                unknown
              >,
            };
          }),
          ...(sanitized.shiftAttendances || []).map((s) => ({
            path: [SHIFT_ATTENDANCES_COLLECTION, s.id] as [string, string],
            data: stripUndefinedDeep(s) as unknown as Record<string, unknown>,
          })),
          ...(sanitized.shiftHandovers || []).map((h) => ({
            path: [SHIFT_HANDOVERS_COLLECTION, h.id] as [string, string],
            data: stripUndefinedDeep(h) as unknown as Record<string, unknown>,
          })),
          ...preparedDaily.map((d) => ({
            path: [SUPERVISOR_DAILY_REPORTS_COLLECTION, d.id] as [string, string],
            data: stripUndefinedDeep(d) as unknown as Record<string, unknown>,
          })),
          ...preparedMedical.map((mc) => ({
            path: [MEDICAL_CASES_COLLECTION, mc.id] as [string, string],
            data: stripUndefinedDeep(mc) as unknown as Record<string, unknown>,
          })),
          ...(sanitized.performanceAlerts || []).map((al) => ({
            path: [PERFORMANCE_ALERTS_COLLECTION, al.id] as [string, string],
            data: stripUndefinedDeep(al) as unknown as Record<string, unknown>,
          })),
          ...(sanitized.adminMinutes || []).map((m) => ({
            path: [ADMIN_MINUTES_COLLECTION, m.id] as [string, string],
            data: stripUndefinedDeep(m) as unknown as Record<string, unknown>,
          })),
        ];

        await commitBatchedWrites(operations);
        activeStorageMode = 'collections';
        lastResult = { ok: true, mode: 'collections' };
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          pendingFullSave = null;
          lastResult = quotaBlockedResult();
        } else if (isPermissionDeniedError(err)) {
          console.warn(
            'Firestore collection write denied by rules; falling back to clean /system/app_state write.',
            err
          );
          lastResult = await saveLegacyAppStateDoc(
            sanitized,
            currentJob.updatedBy
          );
        } else {
          console.warn('Failed to save state to Firestore:', err);
          lastResult = {
            ok: false,
            mode: 'offline',
            error: toErrorMessage(err),
          };
        }
      }

      if (pendingFullSave) {
        currentJob = pendingFullSave;
        pendingFullSave = null;
      } else {
        currentJob = null;
      }
    }

    return lastResult;
  } finally {
    fullSaveRunning = false;
  }
}

/**
 * Serializes a report for Cloud Firestore so `severity` always satisfies the untouched
 * `isValidSeverity` rule (`low` | `medium` | `high`) while preserving `'critical'`
 * verbatim in `riskLevel` (restored automatically to `severity: 'critical'` on read).
 */
function serializeReportForFirestore(
  report: HseReport
): Record<string, unknown> {
  const effectiveRiskLevel = report.riskLevel || report.severity;
  const rulesSafeSeverity =
    report.severity === 'critical' ? 'high' : report.severity;
  return stripUndefinedDeep({
    ...report,
    severity: rulesSafeSeverity,
    riskLevel: effectiveRiskLevel,
  }) as unknown as Record<string, unknown>;
}

/**
 * Granular atomic writer: saves a single report (uploading media to Firebase Storage first).
 */
export async function saveReportToFirestore(
  report: HseReport,
  _fallbackFullState?: HseState,
  _updatedByUserId?: string
): Promise<{ result: FirestoreWriteResult; report: HseReport }> {
  if (writeQuotaExhausted) {
    return { result: quotaBlockedResult(), report };
  }
  const normalizedTitle =
    String(report.title || '')
      .trim()
      .slice(0, 290) || 'تقرير سلامة ميداني';
  const safeInput: HseReport = {
    ...report,
    title: normalizedTitle,
  };
  beginInFlightWrite(REPORTS_COLLECTION, safeInput.id);
  try {
    const prepared = await prepareReportMedia(safeInput);
    try {
      await commitSingleSet(
        REPORTS_COLLECTION,
        prepared.id,
        serializeReportForFirestore(prepared)
      );
      unmarkRecordIdsDeletedLocally([prepared.id]);
      activeStorageMode = 'collections';
      return { result: { ok: true, mode: 'collections' }, report: prepared };
    } catch (err) {
      if (isQuotaExceededError(err)) {
        return { result: handleWriteError(err), report: prepared };
      }
      if (isPermissionDeniedError(err)) {
        logFirestoreError(err, OperationType.WRITE, `${REPORTS_COLLECTION}/${prepared.id}`);
      }
      return {
        result: handleWriteError(err),
        report: prepared,
      };
    }
  } finally {
    endInFlightWrite(REPORTS_COLLECTION, safeInput.id);
  }
}

/**
 * Direct atomic writer: saves a single directive / task directly into `/tasks/{taskId}`
 * in the project's active Firestore database (uploading any attached photos first).
 */
export async function saveTaskToFirestore(
  task: HseTask,
  _fallbackFullState?: HseState,
  _updatedByUserId?: string
): Promise<{ result: FirestoreWriteResult; task: HseTask }> {
  if (writeQuotaExhausted) {
    return { result: quotaBlockedResult(), task };
  }
  const normalizedTitle =
    String(task.title || '')
      .trim()
      .slice(0, 290) || 'مهمة سلامة ميدانية';
  const safeInput: HseTask = {
    ...task,
    title: normalizedTitle,
  };
  beginInFlightWrite(TASKS_COLLECTION, safeInput.id);
  try {
    const prepared = await prepareTaskMedia(safeInput);
    const payload = stripUndefinedDeep(prepared) as unknown as Record<string, unknown>;
    try {
      await withWriteTimeout(
        setDoc(doc(firestoreDb, TASKS_COLLECTION, prepared.id), payload, {
          merge: true,
        })
      );
      recordSyncedDoc(TASKS_COLLECTION, prepared.id, payload);
      unmarkRecordIdsDeletedLocally([prepared.id]);
      activeStorageMode = 'collections';
      return { result: { ok: true, mode: 'collections' }, task: prepared };
    } catch (err) {
      if (isQuotaExceededError(err)) {
        return { result: handleWriteError(err), task: prepared };
      }
      console.warn('Failed to save task to Firestore /tasks collection:', err);
      if (isPermissionDeniedError(err)) {
        logFirestoreError(err, OperationType.WRITE, `${TASKS_COLLECTION}/${prepared.id}`);
      }
      return {
        result: handleWriteError(err),
        task: prepared,
      };
    }
  } finally {
    endInFlightWrite(TASKS_COLLECTION, safeInput.id);
  }
}

/**
 * Atomic per-assignee confirmation writer using a Firestore transaction so that two or more
 * employees confirming the same task from separate devices simultaneously never overwrite
 * each other's `assigneeConfirmations` entry or execution notes.
 */
export async function confirmTaskAssigneeInFirestore(params: {
  task: HseTask;
  assigneeKey: string;
  assigneeName: string;
  executionNote: string;
  confirmedAt: string;
  users: UserAccount[];
  completedStatus?: WorkflowStatus;
  fallbackFullState?: HseState;
  updatedByUserId?: string;
}): Promise<{ result: FirestoreWriteResult; task: HseTask }> {
  const {
    task,
    assigneeKey,
    assigneeName,
    executionNote,
    confirmedAt,
    users,
    completedStatus = 'pending_supervisor',
    fallbackFullState,
    updatedByUserId,
  } = params;

  if (writeQuotaExhausted) {
    return { result: quotaBlockedResult(), task };
  }

  const prepared = await prepareTaskMedia(task);
  const taskRef = doc(firestoreDb, TASKS_COLLECTION, prepared.id);

  try {
    const finalTask = await withWriteTimeout(
      runTransaction(firestoreDb, async (tx) => {
        const snap = await tx.get(taskRef);
        const serverTask = snap.exists()
          ? (sanitizeTasks([snap.data()])[0] || prepared)
          : prepared;

        // If task was already finally approved/locked on server, preserve locked state
        if (isRecordLockedAfterApproval(serverTask)) {
          return serverTask;
        }

        const mergedSeed = resolveTaskAssigneeEntries(serverTask, users);
        const nextConfirmations: NonNullable<HseTask['assigneeConfirmations']> = {};
        for (const entry of mergedSeed) {
          nextConfirmations[entry.key] = {
            name: entry.name,
            confirmed: entry.confirmed,
            ...(entry.confirmed && entry.confirmedAt
              ? { confirmedAt: entry.confirmedAt }
              : {}),
            executionNote: entry.executionNote || '',
          };
        }

        // Write ONLY the current employee's confirmation entry
        nextConfirmations[assigneeKey] = {
          name: assigneeName,
          confirmed: true,
          confirmedAt,
          executionNote,
        };

        const mergedPhotos = Array.from(
          new Set([...(serverTask.photos || []), ...(prepared.photos || [])])
        ).slice(0, 4);

        const mergedRoomMapCheckTask =
          serverTask.roomMapCheckTask || prepared.roomMapCheckTask
            ? {
                ...(serverTask.roomMapCheckTask || prepared.roomMapCheckTask!),
                completedResults: {
                  ...(serverTask.roomMapCheckTask?.completedResults || {}),
                  ...(prepared.roomMapCheckTask?.completedResults || {}),
                },
              }
            : undefined;

        const candidate: HseTask = {
          ...serverTask,
          ...(prepared.linkedAssessmentId
            ? { linkedAssessmentId: prepared.linkedAssessmentId }
            : {}),
          ...(mergedRoomMapCheckTask
            ? { roomMapCheckTask: mergedRoomMapCheckTask }
            : {}),
          assigneeConfirmations: nextConfirmations,
          photos: mergedPhotos,
          updatedAt: confirmedAt,
        };

        const progress = getTaskConfirmationProgress(candidate, users);
        const aggregatedNotes = buildAggregatedCompletionNotes(
          progress.entries,
          executionNote
        );

        const nextStatus: WorkflowStatus = progress.allConfirmed
          ? completedStatus
          : 'open';

        const committed: HseTask = {
          ...candidate,
          status: nextStatus,
          completionNotes: aggregatedNotes,
          ...(nextStatus === 'pending_manager' && prepared.supervisorStamp
            ? {
                supervisorStamp: prepared.supervisorStamp,
                reviewedById: prepared.reviewedById,
                reviewedByLoginId: prepared.reviewedByLoginId,
                reviewedByName: prepared.reviewedByName,
                reviewedAt: prepared.reviewedAt,
                supervisorNotes: prepared.supervisorNotes,
              }
            : {}),
          ...(nextStatus === 'approved'
            ? {
                reviewedById: prepared.reviewedById,
                reviewedByLoginId: prepared.reviewedByLoginId,
                reviewedByName: prepared.reviewedByName,
                reviewedAt: prepared.reviewedAt,
                approvedAt: prepared.approvedAt || confirmedAt,
                supervisorNotes: prepared.supervisorNotes,
                supervisorStamp: prepared.supervisorStamp,
                ...(prepared.managerApprovedAt
                  ? {
                      managerApprovedAt: prepared.managerApprovedAt,
                      managerApprovedBy: prepared.managerApprovedBy,
                      managerNotes: prepared.managerNotes,
                      managerStamp: prepared.managerStamp,
                    }
                  : {}),
                locked: true,
              }
            : {
                locked: false,
                approvedAt: undefined,
                managerApprovedAt: undefined,
                managerApprovedBy: undefined,
                managerStamp: undefined,
              }),
        };

        const payload = stripUndefinedDeep(
          committed
        ) as unknown as Record<string, unknown>;
        tx.set(taskRef, payload, { merge: true });
        return committed;
      })
    );

    recordSyncedDoc(
      TASKS_COLLECTION,
      finalTask.id,
      stripUndefinedDeep(finalTask) as unknown as Record<string, unknown>
    );
    activeStorageMode = 'collections';
    return { result: { ok: true, mode: 'collections' }, task: finalTask };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      return { result: handleWriteError(err), task: prepared };
    }
    console.warn(
      'Atomic per-assignee confirmation transaction failed, falling back to saveTaskToFirestore:',
      err
    );
    return saveTaskToFirestore(prepared, fallbackFullState, updatedByUserId);
  }
}

/**
 * Granular single-document writer: saves notifications individually without bulk `writeBatch`
 * or full-state fallback writes.
 */
export async function saveNotificationsToFirestore(
  notifications: HseNotification[],
  _fallbackFullState?: HseState,
  _updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  if (notifications.length === 0) return { ok: true, mode: activeStorageMode };
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    for (const rawNotif of notifications) {
      if (writeQuotaExhausted) return quotaBlockedResult();
      const normalized = normalizeNotificationForFirestore(rawNotif);
      await commitSingleSet(
        NOTIFICATIONS_COLLECTION,
        normalized.id,
        stripUndefinedDeep(normalized) as unknown as Record<string, unknown>
      );
    }
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

/**
 * Targeted batch update: marks notifications read without rewriting full notification payloads.
 */
export async function markNotificationsReadInFirestore(
  notificationIds: string[],
  readerUserId?: string,
  sharedNotificationIds?: string[]
): Promise<FirestoreWriteResult> {
  const sharedSet = new Set(sharedNotificationIds || []);
  const cleanReader = normalizeInput(readerUserId || '');
  const dirtyIds = Array.from(
    new Set(
      notificationIds.filter((id) => {
        if (!id || deletedNotificationIdsCache.has(id)) return false;
        const cacheKey = sharedSet.has(id) && cleanReader ? `${id}::${cleanReader}` : id;
        return !markedReadNotifIds.has(cacheKey);
      })
    )
  );
  if (dirtyIds.length === 0) return { ok: true, mode: activeStorageMode };
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    const results = await Promise.allSettled(
      dirtyIds.map(async (id) => {
        const isShared = sharedSet.has(id) && Boolean(cleanReader);
        const cacheKey = isShared ? `${id}::${cleanReader}` : id;
        try {
          const payload: Record<string, unknown> = isShared
            ? { readByUserIds: arrayUnion(cleanReader) }
            : cleanReader
              ? { read: true, readByUserIds: arrayUnion(cleanReader) }
              : { read: true };
          await withWriteTimeout(
            updateDoc(doc(firestoreDb, NOTIFICATIONS_COLLECTION, id), payload)
          );
          markedReadNotifIds.add(cacheKey);
        } catch (err) {
          const code =
            typeof err === 'object' && err !== null && 'code' in err
              ? String((err as { code?: unknown }).code || '')
              : '';
          const msg = toErrorMessage(err).toLowerCase();
          // Ignore not-found when a notification was already deleted in Firestore
          if (code === 'not-found' || msg.includes('no document to update')) {
            markedReadNotifIds.add(cacheKey);
            markNotificationIdsDeleted([id]);
            return;
          }
          throw err;
        }
      })
    );

    const quotaHit = results.find(
      (r) => r.status === 'rejected' && isQuotaExceededError(r.reason)
    );
    if (quotaHit && quotaHit.status === 'rejected') {
      return handleWriteError(quotaHit.reason);
    }

    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

/**
 * Concurrent-safe atomic writer: saves a shift attendance record using a Firestore
 * transaction (`tx.set(..., { merge: true })`) so simultaneous auto-login check-ins
 * from other devices are never wiped out while a supervisor saves roster edits.
 */
export async function saveShiftAttendanceToFirestore(
  record: ShiftAttendanceRecord,
  fallbackFullState?: HseState,
  updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  const nowIso = record.updatedAt || new Date().toISOString();
  const sanitizedEntries = (record.entries || []).filter(
    (entry) => !isAttendanceExcludedEntry(entry)
  );
  const cleanRecord = stripUndefinedDeep({
    ...record,
    entries: sanitizedEntries,
    summary: computeAttendanceSummary(sanitizedEntries),
    updatedBy:
      record.updatedBy || record.editedByName || record.supervisorName,
    updatedAt: nowIso,
  });
  const docRef = doc(firestoreDb, SHIFT_ATTENDANCES_COLLECTION, cleanRecord.id);
  unmarkRecordIdsDeletedLocally(getShiftAttendanceIdVariants(cleanRecord.id));

  if (isBrowserOffline()) {
    OfflineQueueService.enqueue(
      'update',
      SHIFT_ATTENDANCES_COLLECTION,
      cleanRecord as unknown as Record<string, unknown>,
      cleanRecord.id
    );
    return { ok: true, mode: 'offline', queuedOffline: true };
  }

  beginInFlightWrite(SHIFT_ATTENDANCES_COLLECTION, cleanRecord.id);
  try {
    try {
      const committed = await withWriteTimeout(
        runTransaction(firestoreDb, async (tx) => {
          const snap = await tx.get(docRef);
          const existing = snap.exists()
            ? (snap.data() as Partial<ShiftAttendanceRecord>)
            : null;

          // Preserve any concurrent `auto_present` login that landed on another phone
          // if the local draft still had that officer as `unmarked` or missing.
          // Strictly strip excluded system accounts (0000 Support & 9999 QA Tester).
          const mergedEntries: ShiftAttendanceEntry[] = (cleanRecord.entries || []).filter(
            (entry) => !isAttendanceExcludedEntry(entry)
          );
          if (Array.isArray(existing?.entries)) {
            for (const remoteEnt of existing.entries) {
              if (!remoteEnt || remoteEnt.status !== 'auto_present') continue;
              if (isAttendanceExcludedEntry(remoteEnt)) continue;
              const localIdx = mergedEntries.findIndex(
                (m) =>
                  m.userId === remoteEnt.userId ||
                  (remoteEnt.loginId && m.loginId === remoteEnt.loginId)
              );
              if (localIdx === -1) {
                mergedEntries.push(stripUndefinedDeep(remoteEnt));
              } else if (mergedEntries[localIdx].status === 'unmarked') {
                mergedEntries[localIdx] = stripUndefinedDeep({
                  ...mergedEntries[localIdx],
                  status: 'auto_present',
                  checkInAt: remoteEnt.checkInAt,
                  checkInTimeLabel: remoteEnt.checkInTimeLabel,
                  verificationMethod: 'auto_login',
                });
              }
            }
          }

          const finalSummary = computeAttendanceSummary(mergedEntries);
          const mergedRecord: ShiftAttendanceRecord = stripUndefinedDeep({
            ...existing,
            ...cleanRecord,
            entries: mergedEntries,
            summary: finalSummary,
            updatedBy:
              cleanRecord.updatedBy ||
              cleanRecord.editedByName ||
              cleanRecord.supervisorName,
            updatedAt: nowIso,
          });

          tx.set(docRef, mergedRecord as unknown as Record<string, unknown>, {
            merge: true,
          });
          return mergedRecord;
        })
      );

      recordSyncedDoc(
        SHIFT_ATTENDANCES_COLLECTION,
        committed.id,
        committed as unknown as Record<string, unknown>
      );
      void clearStaleShiftAttendanceTombstonesInFirestore([committed.id]);
      activeStorageMode = 'collections';
      return { ok: true, mode: 'collections' };
    } catch (txErr) {
      if (isQuotaExceededError(txErr)) {
        return handleWriteError(txErr);
      }
      if (isPermissionDeniedError(txErr)) {
        if (fallbackFullState) {
          return await saveLegacyAppStateDoc(fallbackFullState, updatedByUserId);
        }
        return handleWriteError(txErr);
      }

      // Direct single-document fallback when runTransaction hits contention,
      // failed-precondition, or flaky mobile connectivity so confirmed attendance
      // is never dropped.
      try {
        await withWriteTimeout(
          setDoc(docRef, cleanRecord as unknown as Record<string, unknown>, {
            merge: true,
          })
        );
        recordSyncedDoc(
          SHIFT_ATTENDANCES_COLLECTION,
          cleanRecord.id,
          cleanRecord as unknown as Record<string, unknown>
        );
        void clearStaleShiftAttendanceTombstonesInFirestore([cleanRecord.id]);
        activeStorageMode = 'collections';
        return { ok: true, mode: 'collections' };
      } catch (directErr) {
        if (isQuotaExceededError(directErr)) {
          return handleWriteError(directErr);
        }
        if (isPermissionDeniedError(directErr)) {
          if (fallbackFullState) {
            return await saveLegacyAppStateDoc(fallbackFullState, updatedByUserId);
          }
          return handleWriteError(directErr);
        }
        if (isTransientOfflineOrNetworkError(directErr) || isTransientOfflineOrNetworkError(txErr)) {
          OfflineQueueService.enqueue(
            'update',
            SHIFT_ATTENDANCES_COLLECTION,
            cleanRecord as unknown as Record<string, unknown>,
            cleanRecord.id
          );
          return { ok: true, mode: 'offline', queuedOffline: true };
        }
        return handleWriteError(directErr);
      }
    }
  } finally {
    endInFlightWrite(SHIFT_ATTENDANCES_COLLECTION, cleanRecord.id);
  }
}

/**
 * Targeted field-level `updateDoc` for Safety Manager final approval / lock / unlock
 * on a shift attendance roster without overwriting concurrent officer entries.
 */
export async function updateShiftAttendanceLockInFirestore(
  recordId: string,
  patch: {
    locked: boolean;
    managerApprovedAt?: string;
    managerApprovedBy?: string;
    managerApprovedById?: string;
    unlockedById?: string;
    unlockedByName?: string;
    unlockedAt?: string;
    updatedAt: string;
  }
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  beginInFlightWrite(SHIFT_ATTENDANCES_COLLECTION, recordId);
  try {
    const cleanPatch = stripUndefinedDeep(patch) as unknown as Record<string, unknown>;
    await commitSingleUpdate(SHIFT_ATTENDANCES_COLLECTION, recordId, cleanPatch);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  } finally {
    endInFlightWrite(SHIFT_ATTENDANCES_COLLECTION, recordId);
  }
}

/**
 * Targeted field-level `updateDoc` for unlocking or re-locking an approved report/inspection.
 */
export async function updateReportLockInFirestore(
  reportId: string,
  patch: {
    locked: boolean;
    unlockedById?: string;
    unlockedByName?: string;
    unlockedAt?: string;
    updatedAt: string;
  }
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    const cleanPatch = stripUndefinedDeep(patch) as unknown as Record<string, unknown>;
    await commitSingleUpdate(REPORTS_COLLECTION, reportId, cleanPatch);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

/**
 * Targeted field-level `updateDoc` for unlocking or re-locking an approved daily report.
 */
export async function updateDailyReportLockInFirestore(
  reportId: string,
  patch: {
    locked: boolean;
    unlockedById?: string;
    unlockedByName?: string;
    unlockedAt?: string;
    updatedAt: string;
  }
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    const cleanPatch = stripUndefinedDeep(patch) as unknown as Record<string, unknown>;
    await commitSingleUpdate(
      SUPERVISOR_DAILY_REPORTS_COLLECTION,
      reportId,
      cleanPatch
    );
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

/**
 * Granular atomic writer: saves a two-party Shift & Equipment Handover record
 * (uploading sender/receiver canvas signatures to Firebase Storage when needed).
 */
export async function saveShiftHandoverToFirestore(
  handover: ShiftHandoverRecord,
  _fallbackFullState?: HseState,
  _updatedByUserId?: string
): Promise<{ result: FirestoreWriteResult; handover: ShiftHandoverRecord }> {
  if (writeQuotaExhausted) {
    return { result: quotaBlockedResult(), handover };
  }
  beginInFlightWrite(SHIFT_HANDOVERS_COLLECTION, handover.id);
  try {
    const prepared = await prepareShiftHandoverMedia(handover);
    try {
      await commitSingleSet(
        SHIFT_HANDOVERS_COLLECTION,
        prepared.id,
        stripUndefinedDeep(prepared) as unknown as Record<string, unknown>
      );
      unmarkRecordIdsDeletedLocally([prepared.id]);
      activeStorageMode = 'collections';
      return { result: { ok: true, mode: 'collections' }, handover: prepared };
    } catch (err) {
      if (isQuotaExceededError(err)) {
        return { result: handleWriteError(err), handover: prepared };
      }
      if (isPermissionDeniedError(err)) {
        logFirestoreError(
          err,
          OperationType.WRITE,
          `${SHIFT_HANDOVERS_COLLECTION}/${prepared.id}`
        );
      }
      return {
        result: handleWriteError(err),
        handover: prepared,
      };
    }
  } finally {
    endInFlightWrite(SHIFT_HANDOVERS_COLLECTION, handover.id);
  }
}

/**
 * Granular atomic writer: saves a supervisor daily report (uploading photos to Firebase Storage first).
 */
export async function saveSupervisorDailyReportToFirestore(
  report: SupervisorDailyReport,
  _fallbackFullState?: HseState,
  _updatedByUserId?: string
): Promise<{ result: FirestoreWriteResult; report: SupervisorDailyReport }> {
  if (writeQuotaExhausted) {
    return { result: quotaBlockedResult(), report };
  }
  beginInFlightWrite(SUPERVISOR_DAILY_REPORTS_COLLECTION, report.id);
  try {
    const prepared = await prepareDailyReportMedia(report);
    try {
      await commitSingleSet(
        SUPERVISOR_DAILY_REPORTS_COLLECTION,
        prepared.id,
        stripUndefinedDeep(prepared) as unknown as Record<string, unknown>
      );
      unmarkRecordIdsDeletedLocally([prepared.id]);
      activeStorageMode = 'collections';
      return { result: { ok: true, mode: 'collections' }, report: prepared };
    } catch (err) {
      if (isQuotaExceededError(err)) {
        return { result: handleWriteError(err), report: prepared };
      }
      if (isPermissionDeniedError(err)) {
        logFirestoreError(
          err,
          OperationType.WRITE,
          `${SUPERVISOR_DAILY_REPORTS_COLLECTION}/${prepared.id}`
        );
      }
      return {
        result: handleWriteError(err),
        report: prepared,
      };
    }
  } finally {
    endInFlightWrite(SUPERVISOR_DAILY_REPORTS_COLLECTION, report.id);
  }
}

/**
 * Checks Cloud Firestore directly (bounded query) for ANY existing active
 * Daily Unified Operations Report matching `targetDate` (`YYYY-MM-DD`) by
 * operationalDate (`date` or `operationalDate` field, regardless of doc ID format
 * such as legacy `DLY-2026-00XX` / `SUP-DLY-...` or new `DLY-YYYY-MM-DD`).
 * Prevents duplicate auto-compilation across concurrent sessions or devices.
 */
export async function findDailyReportByDateInFirestore(
  targetDate: string
): Promise<{
  found: boolean;
  report: SupervisorDailyReport | null;
  checkedCloud: boolean;
}> {
  const cleanDate = (targetDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { found: false, report: null, checkedCloud: false };
  }
  const pickActiveReport = (
    rawList: Array<Record<string, unknown>>
  ): SupervisorDailyReport | null => {
    const sanitized = sanitizeSupervisorDailyReports(rawList).filter(
      (dr) => !isRecordDeleted(dr) && dr.status !== 'cancelled' && !dr.cancelledAt
    );
    if (sanitized.length === 0) return null;
    // Prefer an approved report if multiple exist for that operationalDate
    return (
      sanitized.find((dr) => dr.status === 'approved' || Boolean(dr.managerApprovedAt)) ||
      sanitized[0]
    );
  };
  try {
    // 1. Primary lookup by `date` field (matches legacy DLY-2026-00XX, SUP-DLY-*, and DLY-YYYY-MM-DD)
    const byDateQuery = query(
      collection(firestoreDb, SUPERVISOR_DAILY_REPORTS_COLLECTION),
      where('date', '==', cleanDate),
      limit(5)
    );
    const byDateSnap = await getDocs(byDateQuery);
    if (!byDateSnap.empty) {
      const active = pickActiveReport(
        byDateSnap.docs.map((d) => ({
          ...(d.data() as Record<string, unknown>),
          id: d.id,
        }))
      );
      if (active) {
        return { found: true, report: active, checkedCloud: true };
      }
    }

    // 2. Fallback lookup by `operationalDate` field in case any record stored it there
    const byOperationalDateQuery = query(
      collection(firestoreDb, SUPERVISOR_DAILY_REPORTS_COLLECTION),
      where('operationalDate', '==', cleanDate),
      limit(5)
    );
    const byOpDateSnap = await getDocs(byOperationalDateQuery);
    if (!byOpDateSnap.empty) {
      const active = pickActiveReport(
        byOpDateSnap.docs.map((d) => ({
          ...(d.data() as Record<string, unknown>),
          id: d.id,
        }))
      );
      if (active) {
        return { found: true, report: active, checkedCloud: true };
      }
    }

    // 3. Direct check for deterministic doc ID `DLY-YYYY-MM-DD`
    const deterministicSnap = await getDoc(
      doc(firestoreDb, SUPERVISOR_DAILY_REPORTS_COLLECTION, `DLY-${cleanDate}`)
    );
    if (deterministicSnap.exists()) {
      const active = pickActiveReport([
        {
          ...(deterministicSnap.data() as Record<string, unknown>),
          id: deterministicSnap.id,
        },
      ]);
      if (active) {
        return { found: true, report: active, checkedCloud: true };
      }
    }

    return { found: false, report: null, checkedCloud: true };
  } catch (err) {
    console.warn(
      '[Pullman HSE] Could not query supervisor_daily_reports by date:',
      err
    );
    return { found: false, report: null, checkedCloud: false };
  }
}

/**
 * Granular atomic writer: saves a medical / emergency case (uploading photos & Duty Manager signature to Firebase Storage first).
 */
export async function saveMedicalCaseToFirestore(
  medicalCase: MedicalCase,
  _fallbackFullState?: HseState,
  _updatedByUserId?: string
): Promise<{ result: FirestoreWriteResult; medicalCase: MedicalCase }> {
  if (writeQuotaExhausted) {
    return { result: quotaBlockedResult(), medicalCase };
  }
  const normalizedPatient =
    String(medicalCase.patientName || '')
      .trim()
      .slice(0, 195) || 'حالة إسعافية';
  const safeInput: MedicalCase = {
    ...medicalCase,
    patientName: normalizedPatient,
  };
  beginInFlightWrite(MEDICAL_CASES_COLLECTION, safeInput.id);
  try {
    const prepared = await prepareMedicalCaseMedia(safeInput);
    try {
      await commitSingleSet(
        MEDICAL_CASES_COLLECTION,
        prepared.id,
        stripUndefinedDeep(prepared) as unknown as Record<string, unknown>
      );
      unmarkRecordIdsDeletedLocally([prepared.id]);
      activeStorageMode = 'collections';
      return { result: { ok: true, mode: 'collections' }, medicalCase: prepared };
    } catch (err) {
      if (isQuotaExceededError(err)) {
        return { result: handleWriteError(err), medicalCase: prepared };
      }
      if (isPermissionDeniedError(err)) {
        logFirestoreError(
          err,
          OperationType.WRITE,
          `${MEDICAL_CASES_COLLECTION}/${prepared.id}`
        );
      }
      return {
        result: handleWriteError(err),
        medicalCase: prepared,
      };
    }
  } finally {
    endInFlightWrite(MEDICAL_CASES_COLLECTION, safeInput.id);
  }
}

export async function deleteMedicalCaseFromFirestore(
  caseId: string,
  fallbackFullState?: HseState,
  updatedByUserId?: string,
  extraIdentifiers: string[] = []
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await commitSingleDelete(MEDICAL_CASES_COLLECTION, caseId, extraIdentifiers);
    return { ok: true, mode: activeStorageMode };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      return handleWriteError(err);
    }
    if (isPermissionDeniedError(err) && fallbackFullState) {
      return await saveLegacyAppStateDoc(fallbackFullState, updatedByUserId);
    }
    return handleWriteError(err);
  }
}

function serializeReportPatchForFirestore(
  patch: Partial<HseReport>
): Record<string, unknown> {
  const nextPatch: Record<string, unknown> = { ...patch };
  if ('severity' in patch && patch.severity !== undefined) {
    const effectiveRiskLevel = patch.riskLevel || patch.severity;
    nextPatch.severity =
      patch.severity === 'critical' ? 'high' : patch.severity;
    nextPatch.riskLevel = effectiveRiskLevel;
  }
  return stripUndefinedDeep(nextPatch) as unknown as Record<string, unknown>;
}

/**
 * Targeted partial `updateDoc` for report/inspection status, approval, review, or field edits.
 * Sends ONLY the supplied changed fields (plus optional `arrayUnion` log entry), never re-sending
 * unchanged photos, signatures, or nested arrays.
 */
export async function patchReportInFirestore(
  reportId: string,
  patch: Partial<HseReport>,
  appendLogEntry?: ReportUpdateLogEntry,
  options?: { clearFields?: string[] }
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  beginInFlightWrite(REPORTS_COLLECTION, reportId);
  try {
    const cleanPatch = serializeReportPatchForFirestore({
      ...patch,
      updatedAt: patch.updatedAt || new Date().toISOString(),
    });
    if (
      Array.isArray(options?.clearFields) &&
      options.clearFields.length > 0 &&
      !isBrowserOffline()
    ) {
      for (const field of options.clearFields) {
        if (field && !(field in cleanPatch)) {
          cleanPatch[field] = deleteField();
        }
      }
    }
    if (appendLogEntry && !isBrowserOffline()) {
      cleanPatch.updateHistory = arrayUnion(stripUndefinedDeep(appendLogEntry));
    }
    await commitSingleUpdate(REPORTS_COLLECTION, reportId, cleanPatch);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  } finally {
    endInFlightWrite(REPORTS_COLLECTION, reportId);
  }
}

/**
 * Targeted partial `updateDoc` for field task status/approval/review transitions.
 */
export async function patchTaskInFirestore(
  taskId: string,
  patch: Partial<HseTask>,
  options?: { clearFields?: string[] }
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  beginInFlightWrite(TASKS_COLLECTION, taskId);
  try {
    const cleanPatch = stripUndefinedDeep({
      ...patch,
      updatedAt: patch.updatedAt || new Date().toISOString(),
    }) as unknown as Record<string, unknown>;
    if (
      Array.isArray(options?.clearFields) &&
      options.clearFields.length > 0 &&
      !isBrowserOffline()
    ) {
      for (const field of options.clearFields) {
        if (field && !(field in cleanPatch)) {
          cleanPatch[field] = deleteField();
        }
      }
    }
    await commitSingleUpdate(TASKS_COLLECTION, taskId, cleanPatch);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  } finally {
    endInFlightWrite(TASKS_COLLECTION, taskId);
  }
}

/**
 * Targeted partial `updateDoc` for Supervisor Daily Report status/approval/routing updates.
 */
export async function patchSupervisorDailyReportInFirestore(
  reportId: string,
  patch: Partial<SupervisorDailyReport>,
  appendLogEntry?: ReportUpdateLogEntry
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  beginInFlightWrite(SUPERVISOR_DAILY_REPORTS_COLLECTION, reportId);
  try {
    const cleanPatch = stripUndefinedDeep({
      ...patch,
      updatedAt: patch.updatedAt || new Date().toISOString(),
    }) as unknown as Record<string, unknown>;
    if (appendLogEntry && !isBrowserOffline()) {
      cleanPatch.updateHistory = arrayUnion(stripUndefinedDeep(appendLogEntry));
    }
    await commitSingleUpdate(
      SUPERVISOR_DAILY_REPORTS_COLLECTION,
      reportId,
      cleanPatch
    );
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  } finally {
    endInFlightWrite(SUPERVISOR_DAILY_REPORTS_COLLECTION, reportId);
  }
}

/**
 * Direct partial `updateDoc` mutation for reports — sends ONLY changed fields rather than
 * spreading the entire document with unchanged media, signatures, or nested arrays.
 */
export async function updateReportInFirestore(
  reportOrId: HseReport | string,
  partialPatch?: Partial<HseReport>,
  previousReport?: HseReport
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  const reportId = typeof reportOrId === 'string' ? reportOrId : reportOrId.id;
  if (!reportId) return { ok: false, mode: activeStorageMode, error: 'Missing report ID' };
  beginInFlightWrite(REPORTS_COLLECTION, reportId);
  try {
    const nowIso = new Date().toISOString();
    let payload: Record<string, unknown>;
    if (partialPatch) {
      payload = serializeReportPatchForFirestore({
        ...partialPatch,
        updatedAt: partialPatch.updatedAt || nowIso,
      });
    } else if (typeof reportOrId !== 'string') {
      const serialized = serializeReportForFirestore({
        ...reportOrId,
        updatedAt: nowIso,
      });
      const baseline = previousReport
        ? serializeReportForFirestore(previousReport)
        : undefined;
      payload = computeMinimalDiffPatch(
        REPORTS_COLLECTION,
        reportId,
        serialized,
        baseline
      );
      if (Object.keys(payload).length === 0) {
        return { ok: true, mode: 'collections' };
      }
    } else {
      return { ok: true, mode: 'collections' };
    }
    await commitSingleUpdate(REPORTS_COLLECTION, reportId, payload);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  } finally {
    endInFlightWrite(REPORTS_COLLECTION, reportId);
  }
}

/**
 * Atomically commits Safety Manager batch final approval using Firestore `writeBatch`
 * with partial `batch.update` payloads (approval fields only — never re-sending full documents,
 * photos, signatures, or unchanged arrays).
 */
export async function batchApproveRecordsInFirestore(params: {
  reports?: HseReport[];
  dailyReports?: SupervisorDailyReport[];
  notifications?: HseNotification[];
}): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();

  const nowIso = new Date().toISOString();
  const ops: Array<{
    collectionName: string;
    docId: string;
    mode: 'update' | 'set';
    data: Record<string, unknown>;
    plainCachePatch: Record<string, unknown>;
  }> = [];

  for (const r of params.reports || []) {
    if (!r?.id) continue;
    const latestLog =
      Array.isArray(r.updateHistory) && r.updateHistory.length > 0
        ? r.updateHistory[r.updateHistory.length - 1]
        : undefined;
    const plainPatch = stripUndefinedDeep({
      status: r.status || 'approved',
      approvedAt: r.approvedAt || nowIso,
      managerApprovedBy: r.managerApprovedBy,
      managerApprovedAt: r.managerApprovedAt || nowIso,
      managerStamp: r.managerStamp,
      managerNotes: r.managerNotes,
      locked: r.locked ?? true,
      updatedAt: r.updatedAt || nowIso,
    }) as unknown as Record<string, unknown>;
    const updatePayload: Record<string, unknown> = { ...plainPatch };
    if (latestLog) {
      updatePayload.updateHistory = arrayUnion(stripUndefinedDeep(latestLog));
    }
    ops.push({
      collectionName: REPORTS_COLLECTION,
      docId: r.id,
      mode: 'update',
      data: updatePayload,
      plainCachePatch: plainPatch,
    });
  }

  for (const d of params.dailyReports || []) {
    if (!d?.id) continue;
    const latestLog =
      Array.isArray(d.updateHistory) && d.updateHistory.length > 0
        ? d.updateHistory[d.updateHistory.length - 1]
        : undefined;
    const plainPatch = stripUndefinedDeep({
      status: d.status || 'approved',
      managerApprovedBy: d.managerApprovedBy,
      managerApprovedById: d.managerApprovedById,
      managerApprovedAt: d.managerApprovedAt || nowIso,
      managerStamp: d.managerStamp,
      managerNotes: d.managerNotes,
      locked: d.locked ?? true,
      updatedAt: d.updatedAt || nowIso,
    }) as unknown as Record<string, unknown>;
    const updatePayload: Record<string, unknown> = { ...plainPatch };
    if (latestLog) {
      updatePayload.updateHistory = arrayUnion(stripUndefinedDeep(latestLog));
    }
    ops.push({
      collectionName: SUPERVISOR_DAILY_REPORTS_COLLECTION,
      docId: d.id,
      mode: 'update',
      data: updatePayload,
      plainCachePatch: plainPatch,
    });
  }

  for (const n of params.notifications || []) {
    if (!n?.id) continue;
    const clean = stripUndefinedDeep({
      ...n,
    }) as unknown as Record<string, unknown>;
    ops.push({
      collectionName: NOTIFICATIONS_COLLECTION,
      docId: n.id,
      mode: 'set',
      data: clean,
      plainCachePatch: clean,
    });
  }

  if (ops.length === 0) {
    return { ok: true, mode: activeStorageMode };
  }

  try {
    for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
      const chunk = ops.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(firestoreDb);
      for (const op of chunk) {
        const ref = doc(firestoreDb, op.collectionName, op.docId);
        if (op.mode === 'update') {
          batch.update(ref, op.data);
        } else {
          batch.set(ref, op.data, { merge: true });
        }
      }
      try {
        await withWriteTimeout(batch.commit());
      } catch (batchErr) {
        const errCode =
          typeof batchErr === 'object' && batchErr !== null && 'code' in batchErr
            ? String((batchErr as { code?: unknown }).code || '')
            : '';
        const errMsg = toErrorMessage(batchErr).toLowerCase();
        if (errCode === 'not-found' || errMsg.includes('no document to update')) {
          const fallbackBatch = writeBatch(firestoreDb);
          for (const op of chunk) {
            fallbackBatch.set(
              doc(firestoreDb, op.collectionName, op.docId),
              op.data,
              { merge: true }
            );
          }
          await withWriteTimeout(fallbackBatch.commit());
        } else {
          throw batchErr;
        }
      }
      for (const op of chunk) {
        const key = docCacheKey(op.collectionName, op.docId);
        const existing = lastSyncedDocs.get(key);
        if (existing) {
          const merged = { ...existing, ...op.plainCachePatch };
          storeLastSyncedDoc(key, merged);
          syncedDocHashes.set(key, fingerprintDoc(merged));
        }
      }
    }
    invalidateCollectionReadCache(REPORTS_COLLECTION);
    invalidateCollectionReadCache(SUPERVISOR_DAILY_REPORTS_COLLECTION);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export async function deleteReportFromFirestore(
  reportId: string,
  extraIdentifiers: string[] = []
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await commitSingleDelete(REPORTS_COLLECTION, reportId, extraIdentifiers);
    invalidateCollectionReadCache(REPORTS_COLLECTION);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export async function updateTaskInFirestore(
  taskOrId: HseTask | string,
  partialPatch?: Partial<HseTask>,
  previousTask?: HseTask
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  const taskId = typeof taskOrId === 'string' ? taskOrId : taskOrId.id;
  if (!taskId) return { ok: false, mode: activeStorageMode, error: 'Missing task ID' };
  try {
    const nowIso = new Date().toISOString();
    let payload: Record<string, unknown>;
    if (partialPatch) {
      payload = stripUndefinedDeep({
        ...partialPatch,
        updatedAt: partialPatch.updatedAt || nowIso,
      }) as unknown as Record<string, unknown>;
    } else if (typeof taskOrId !== 'string') {
      const clean = stripUndefinedDeep({
        ...taskOrId,
        updatedAt: nowIso,
      }) as unknown as Record<string, unknown>;
      const baseline = previousTask
        ? (stripUndefinedDeep(previousTask) as unknown as Record<string, unknown>)
        : undefined;
      payload = computeMinimalDiffPatch(TASKS_COLLECTION, taskId, clean, baseline);
      if (Object.keys(payload).length === 0) {
        return { ok: true, mode: 'collections' };
      }
    } else {
      return { ok: true, mode: 'collections' };
    }
    await commitSingleUpdate(TASKS_COLLECTION, taskId, payload);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export async function deleteTaskFromFirestore(
  taskId: string,
  extraIdentifiers: string[] = []
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await commitSingleDelete(TASKS_COLLECTION, taskId, extraIdentifiers);
    invalidateCollectionReadCache(TASKS_COLLECTION);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export async function updateMedicalCaseInFirestore(
  medicalCaseOrId: MedicalCase | string,
  partialPatch?: Partial<MedicalCase>,
  previousCase?: MedicalCase
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  const caseId =
    typeof medicalCaseOrId === 'string' ? medicalCaseOrId : medicalCaseOrId.id;
  if (!caseId) return { ok: false, mode: activeStorageMode, error: 'Missing case ID' };
  try {
    const nowIso = new Date().toISOString();
    let payload: Record<string, unknown>;
    if (partialPatch) {
      payload = stripUndefinedDeep({
        ...partialPatch,
        updatedAt: partialPatch.updatedAt || nowIso,
      }) as unknown as Record<string, unknown>;
    } else if (typeof medicalCaseOrId !== 'string') {
      const clean = stripUndefinedDeep({
        ...medicalCaseOrId,
        updatedAt: nowIso,
      }) as unknown as Record<string, unknown>;
      const baseline = previousCase
        ? (stripUndefinedDeep(previousCase) as unknown as Record<string, unknown>)
        : undefined;
      payload = computeMinimalDiffPatch(
        MEDICAL_CASES_COLLECTION,
        caseId,
        clean,
        baseline
      );
      if (Object.keys(payload).length === 0) {
        return { ok: true, mode: 'collections' };
      }
    } else {
      return { ok: true, mode: 'collections' };
    }
    await commitSingleUpdate(MEDICAL_CASES_COLLECTION, caseId, payload);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export async function updateShiftHandoverInFirestore(
  handoverOrId: ShiftHandoverRecord | string,
  partialPatch?: Partial<ShiftHandoverRecord>,
  previousHandover?: ShiftHandoverRecord
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  const handoverId =
    typeof handoverOrId === 'string' ? handoverOrId : handoverOrId.id;
  if (!handoverId) {
    return { ok: false, mode: activeStorageMode, error: 'Missing handover ID' };
  }
  try {
    const nowIso = new Date().toISOString();
    let payload: Record<string, unknown>;
    if (partialPatch) {
      payload = stripUndefinedDeep({
        ...partialPatch,
        updatedAt: partialPatch.updatedAt || nowIso,
      }) as unknown as Record<string, unknown>;
    } else if (typeof handoverOrId !== 'string') {
      const clean = stripUndefinedDeep({
        ...handoverOrId,
        updatedAt: nowIso,
      }) as unknown as Record<string, unknown>;
      const baseline = previousHandover
        ? (stripUndefinedDeep(previousHandover) as unknown as Record<string, unknown>)
        : undefined;
      payload = computeMinimalDiffPatch(
        SHIFT_HANDOVERS_COLLECTION,
        handoverId,
        clean,
        baseline
      );
      if (Object.keys(payload).length === 0) {
        return { ok: true, mode: 'collections' };
      }
    } else {
      return { ok: true, mode: 'collections' };
    }
    await commitSingleUpdate(SHIFT_HANDOVERS_COLLECTION, handoverId, payload);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export async function deleteShiftHandoverFromFirestore(
  handoverId: string,
  extraIdentifiers: string[] = []
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await commitSingleDelete(SHIFT_HANDOVERS_COLLECTION, handoverId, extraIdentifiers);
    invalidateCollectionReadCache(SHIFT_HANDOVERS_COLLECTION);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export async function updateShiftAttendanceInFirestore(
  record: ShiftAttendanceRecord,
  previousRecord?: ShiftAttendanceRecord
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    unmarkRecordIdsDeletedLocally(getShiftAttendanceIdVariants(record.id));
    const filteredEntries = (record.entries || []).filter(
      (entry) => !isAttendanceExcludedEntry(entry)
    );
    const clean = stripUndefinedDeep({
      ...record,
      entries: filteredEntries,
      summary: computeAttendanceSummary(filteredEntries),
      updatedAt: new Date().toISOString(),
    }) as unknown as Record<string, unknown>;
    const baseline = previousRecord
      ? (stripUndefinedDeep(previousRecord) as unknown as Record<string, unknown>)
      : undefined;
    const payload = computeMinimalDiffPatch(
      SHIFT_ATTENDANCES_COLLECTION,
      record.id,
      clean,
      baseline
    );
    if (Object.keys(payload).length === 0) {
      return { ok: true, mode: 'collections' };
    }
    await commitSingleUpdate(SHIFT_ATTENDANCES_COLLECTION, record.id, payload);
    void clearStaleShiftAttendanceTombstonesInFirestore([record.id]);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export async function deleteShiftAttendanceFromFirestore(
  recordId: string,
  extraIdentifiers: string[] = []
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    const expandedIds = Array.from(
      new Set([
        ...getShiftAttendanceIdVariants(recordId),
        ...extraIdentifiers.flatMap((id) => getShiftAttendanceIdVariants(id)),
      ])
    ).filter((id) => id !== recordId);
    await commitSingleDelete(
      SHIFT_ATTENDANCES_COLLECTION,
      recordId,
      expandedIds
    );
    invalidateCollectionReadCache(SHIFT_ATTENDANCES_COLLECTION);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export async function updateSupervisorDailyReportInFirestore(
  reportOrId: SupervisorDailyReport | string,
  partialPatch?: Partial<SupervisorDailyReport>,
  previousReport?: SupervisorDailyReport
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  const reportId = typeof reportOrId === 'string' ? reportOrId : reportOrId.id;
  if (!reportId) {
    return { ok: false, mode: activeStorageMode, error: 'Missing daily report ID' };
  }
  try {
    const nowIso = new Date().toISOString();
    let payload: Record<string, unknown>;
    if (partialPatch) {
      payload = stripUndefinedDeep({
        ...partialPatch,
        updatedAt: partialPatch.updatedAt || nowIso,
      }) as unknown as Record<string, unknown>;
    } else if (typeof reportOrId !== 'string') {
      const clean = stripUndefinedDeep({
        ...reportOrId,
        updatedAt: nowIso,
      }) as unknown as Record<string, unknown>;
      const baseline = previousReport
        ? (stripUndefinedDeep(previousReport) as unknown as Record<string, unknown>)
        : undefined;
      payload = computeMinimalDiffPatch(
        SUPERVISOR_DAILY_REPORTS_COLLECTION,
        reportId,
        clean,
        baseline
      );
      if (Object.keys(payload).length === 0) {
        return { ok: true, mode: 'collections' };
      }
    } else {
      return { ok: true, mode: 'collections' };
    }
    await commitSingleUpdate(
      SUPERVISOR_DAILY_REPORTS_COLLECTION,
      reportId,
      payload
    );
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

export async function deleteSupervisorDailyReportFromFirestore(
  reportId: string,
  extraIdentifiers: string[] = [],
  operationalDate?: string
): Promise<FirestoreWriteResult> {
  const cleanDate = normalizeDailyReportDate(operationalDate);
  if (cleanDate) {
    markDailyReportDateDeletedLocally(cleanDate);
  }
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await commitSingleDelete(
      SUPERVISOR_DAILY_REPORTS_COLLECTION,
      reportId,
      extraIdentifiers
    );
    if (cleanDate) {
      await withWriteTimeout(
        setDoc(
          doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
          {
            deletedDailyReportDates: arrayUnion(cleanDate),
            deleted_daily_reports: arrayUnion(cleanDate),
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        )
      ).catch(() => {
        // Best-effort marker persistence; localStorage already updated
      });
      pendingLocalDeletedDailyDates.delete(cleanDate);
      lastRemoteDeletedDailyDates.add(cleanDate);
      syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
    }
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

/**
 * Universal global permanent Cloud Firestore hard-delete helper (`deleteDoc`).
 * Use for EVERY current and future delete action across any operational collection:
 * locates documents by both internal `doc.id` AND `id`/`reportNumber` field queries,
 * executes `deleteDoc` on every match, scrubs legacy `/system/app_state`, and records tombstones.
 */
export async function hardDeleteDocumentFromFirestore(
  collectionName: string,
  docId: string,
  extraIdentifiers: string[] = []
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await commitSingleDelete(collectionName, docId, extraIdentifiers);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    return handleWriteError(err);
  }
}

/**
 * One-time safe migration: updates `users/core-sup-0000` in Cloud Firestore
 * from legacy `"سبورت | Support"` to `"الدعم الفني | Technical Support"`.
 */
export async function migrateSupportDisplayNameInFirestore(): Promise<void> {
  if (writeQuotaExhausted) return;
  try {
    const ref = doc(firestoreDb, USERS_COLLECTION, SUPPORT_CORE_USER_ID);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const data = snap.data() as Partial<UserAccount>;
    const currentName = normalizeInput(data.name).toLowerCase();
    const needsMigration =
      !currentName ||
      currentName === 'سبورت | support' ||
      currentName === 'سبورت|support' ||
      currentName === 'سبورت' ||
      currentName === 'support';
    if (!needsMigration) return;
    await withWriteTimeout(
      updateDoc(ref, {
        name: SUPPORT_DISPLAY_NAME_FULL,
        nameAr: SUPPORT_DISPLAY_NAME_AR,
        nameEn: SUPPORT_DISPLAY_NAME_EN,
        updatedAt: new Date().toISOString(),
      }),
      5000
    );
  } catch {
    // Non-fatal background migration
  }
}

/**
 * Optional query scope passed by App.tsx for isolated employee sessions.
 * When `scope.user` is an isolated employee (`officer` / `safety_monitor`),
 * Firestore subscriptions and readers restrict queries directly to that user's own records.
 */
export interface EmployeeQueryScope {
  user: UserAccount;
}

function getUniqueEmployeeTokens(user: UserAccount): string[] {
  return Array.from(
    new Set(
      [user.id, user.loginId]
        .map((v) => String(v || '').trim())
        .filter(Boolean)
    )
  );
}

/**
 * Quota-safe bounded real-time listener on Cloud Firestore `medical_cases` collection.
 * Read-only inside snapshot callback (never writes back to Firestore).
 * When scoped to an isolated employee, queries ONLY cases created by that employee.
 */
export function subscribeToMedicalCases(
  onUpdate: (cases: MedicalCase[]) => void,
  onError?: (err: unknown) => void,
  scope?: EmployeeQueryScope
): () => void {
  const isolatedUser =
    scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;

  if (isolatedUser) {
    let stopped = false;
    const tokens = getUniqueEmployeeTokens(isolatedUser);
    const buckets = new Map<string, MedicalCase[]>();
    const unsubs: Array<() => void> = [];

    const emitMerged = () => {
      if (stopped) return;
      const byId = new Map<string, MedicalCase>();
      for (const list of buckets.values()) {
        for (const item of list) {
          if (matchesEmployeeIdentifier([item.createdById], isolatedUser)) {
            byId.set(item.id, item);
          }
        }
      }
      const sanitized = sanitizeMedicalCases(Array.from(byId.values())).sort(
        (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
      );
      recordSyncedCollection(MEDICAL_CASES_COLLECTION, sanitized);
      onUpdate(sanitized);
    };

    tokens.forEach((tok) => {
      const unsub = subscribeOrderedWithFallback(
        collection(firestoreDb, MEDICAL_CASES_COLLECTION),
        [where('createdById', '==', tok)],
        'createdAt',
        MAX_MEDICAL_CASES_DOCS,
        (snap) => {
          if (stopped) return;
          const rows: MedicalCase[] = snap.docs
            .map((d) => ({ ...(d.data() as MedicalCase), id: d.id }))
            .filter((mc) => !isRecordDeletedInFlight(mc));
          buckets.set(tok, rows);
          emitMerged();
        },
        (err) => {
          if (stopped) return;
          if (isQuotaExceededError(err)) {
            setWriteQuotaExhausted(true);
          }
          onError?.(err);
        }
      );
      unsubs.push(unsub);
    });

    if (tokens.length === 0) {
      onUpdate([]);
    }

    return () => {
      stopped = true;
      unsubs.forEach((u) => u());
    };
  }

  let activeUnsub: (() => void) | null = null;
  let stopped = false;

  const attach = (useOrdered: boolean) => {
    const q = useOrdered
      ? query(
          collection(firestoreDb, MEDICAL_CASES_COLLECTION),
          orderBy('createdAt', 'desc'),
          limit(MAX_MEDICAL_CASES_DOCS)
        )
      : query(
          collection(firestoreDb, MEDICAL_CASES_COLLECTION),
          limit(MAX_MEDICAL_CASES_DOCS)
        );

    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (stopped) return;
        const raw: MedicalCase[] = snap.docs
          .map((d) => ({
            ...(d.data() as MedicalCase),
            id: d.id,
          }))
          .filter((mc) => !isRecordDeletedInFlight(mc));
        const sanitized = sanitizeMedicalCases(raw).sort(
          (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
        );
        recordSyncedCollection(MEDICAL_CASES_COLLECTION, sanitized);
        onUpdate(sanitized);
      },
      (err) => {
        if (stopped) return;
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          onError?.(err);
          return;
        }
        if (isPermissionDeniedError(err)) {
          logFirestoreError(err, OperationType.LIST, MEDICAL_CASES_COLLECTION);
          onError?.(err);
          return;
        }
        if (useOrdered) {
          activeUnsub?.();
          attach(false);
          return;
        }
        onError?.(err);
      }
    );
  };

  attach(true);
  return () => {
    stopped = true;
    activeUnsub?.();
  };
}

/**
 * Low-bandwidth, server-side filtered real-time listener on Cloud Firestore `notifications`.
 * Subscribes ONLY to notifications where `recipientIds` contains the logged-in user's ID/badge
 * OR `isGlobalEmergency == true`, ordered newest-first with `limit(20)` so phones never download
 * unrelated global notifications.
 */
export function subscribeToNotifications(
  recipientTokens: string[],
  onUpdate: (notifications: HseNotification[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const cleanTokens = Array.from(
    new Set((recipientTokens || []).map((t) => normalizeInput(t)).filter(Boolean))
  ).slice(0, 10);

  if (cleanTokens.length === 0) {
    onUpdate([]);
    return () => {};
  }

  let targetedUnsub: (() => void) | null = null;
  let emergencyUnsub: (() => void) | null = null;
  let stopped = false;

  let targetedDocs = new Map<string, HseNotification>();
  let emergencyDocs = new Map<string, HseNotification>();
  let targetedReady = false;
  let emergencyReady = false;

  const emitMerged = () => {
    if (stopped) return;
    if (!targetedReady && !emergencyReady) return;
    const combined = new Map<string, HseNotification>();
    for (const [id, item] of targetedDocs.entries()) {
      if (!deletedNotificationIdsCache.has(id)) combined.set(id, item);
    }
    for (const [id, item] of emergencyDocs.entries()) {
      if (!deletedNotificationIdsCache.has(id)) combined.set(id, item);
    }
    const list = Array.from(combined.values())
      .sort((a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt))
      .slice(0, MAX_NOTIFICATIONS_DOCS);
    recordSyncedCollection(NOTIFICATIONS_COLLECTION, list);
    onUpdate(list);
  };

  const attachTargeted = (useOrdered: boolean) => {
    const q = useOrdered
      ? query(
          collection(firestoreDb, NOTIFICATIONS_COLLECTION),
          where('recipientIds', 'array-contains-any', cleanTokens),
          orderBy('createdAt', 'desc'),
          limit(MAX_NOTIFICATIONS_DOCS)
        )
      : query(
          collection(firestoreDb, NOTIFICATIONS_COLLECTION),
          where('recipientIds', 'array-contains-any', cleanTokens),
          limit(MAX_NOTIFICATIONS_DOCS)
        );

    targetedUnsub = onSnapshot(
      q,
      (snap) => {
        if (stopped) return;
        const nextMap = new Map<string, HseNotification>();
        for (const d of snap.docs) {
          if (deletedNotificationIdsCache.has(d.id)) continue;
          nextMap.set(d.id, { ...(d.data() as HseNotification), id: d.id });
        }
        targetedDocs = nextMap;
        targetedReady = true;
        emitMerged();
      },
      (err) => {
        if (stopped) return;
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          onError?.(err);
          return;
        }
        if (isPermissionDeniedError(err)) {
          logFirestoreError(err, OperationType.LIST, NOTIFICATIONS_COLLECTION);
          targetedReady = true;
          emitMerged();
          onError?.(err);
          return;
        }
        if (useOrdered) {
          targetedUnsub?.();
          attachTargeted(false);
          return;
        }
        targetedReady = true;
        emitMerged();
        onError?.(err);
      }
    );
  };

  const attachEmergency = (useOrdered: boolean) => {
    const q = useOrdered
      ? query(
          collection(firestoreDb, NOTIFICATIONS_COLLECTION),
          where('isGlobalEmergency', '==', true),
          orderBy('createdAt', 'desc'),
          limit(MAX_EMERGENCY_NOTIFICATIONS_DOCS)
        )
      : query(
          collection(firestoreDb, NOTIFICATIONS_COLLECTION),
          where('isGlobalEmergency', '==', true),
          limit(MAX_EMERGENCY_NOTIFICATIONS_DOCS)
        );

    emergencyUnsub = onSnapshot(
      q,
      (snap) => {
        if (stopped) return;
        const nextMap = new Map<string, HseNotification>();
        for (const d of snap.docs) {
          if (deletedNotificationIdsCache.has(d.id)) continue;
          nextMap.set(d.id, { ...(d.data() as HseNotification), id: d.id });
        }
        emergencyDocs = nextMap;
        emergencyReady = true;
        emitMerged();
      },
      (err) => {
        if (stopped) return;
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          onError?.(err);
          return;
        }
        if (isPermissionDeniedError(err)) {
          logFirestoreError(err, OperationType.LIST, NOTIFICATIONS_COLLECTION);
          emergencyReady = true;
          emitMerged();
          onError?.(err);
          return;
        }
        if (useOrdered) {
          emergencyUnsub?.();
          attachEmergency(false);
          return;
        }
        emergencyReady = true;
        emitMerged();
        onError?.(err);
      }
    );
  };

  const isSafetyManagerViewer =
    cleanTokens.includes('3569') || cleanTokens.includes('core-mgr-3569');

  attachTargeted(true);
  if (isSafetyManagerViewer) {
    attachEmergency(true);
  } else {
    emergencyReady = true;
  }

  return () => {
    stopped = true;
    targetedUnsub?.();
    emergencyUnsub?.();
  };
}

/**
 * Quota-safe bounded real-time listener on Cloud Firestore `tasks` collection
 * so assigned directives appear instantaneously in "مهامي المسندة" across all phones.
 * Strictly read-only inside callback (never writes back to Firestore).
 * When scoped to an isolated employee, queries ONLY tasks assigned to that employee
 * (matching both single `assignedToId` and multi-assignee `assignedToIds`).
 */
export function subscribeToTasks(
  onUpdate: (tasks: HseTask[]) => void,
  onError?: (err: unknown) => void,
  scope?: EmployeeQueryScope
): () => void {
  const isolatedUser =
    scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;

  if (isolatedUser) {
    let stopped = false;
    const tokens = getUniqueEmployeeTokens(isolatedUser);
    const buckets = new Map<string, HseTask[]>();
    const unsubs: Array<() => void> = [];

    const emitMerged = () => {
      if (stopped) return;
      const byId = new Map<string, HseTask>();
      for (const list of buckets.values()) {
        for (const tk of list) {
          if (isTaskAssignedToUser(tk, isolatedUser)) {
            byId.set(tk.id, tk);
          }
        }
      }
      const sanitized = sanitizeTasks(Array.from(byId.values()), []).sort(
        (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
      );
      recordSyncedCollection(TASKS_COLLECTION, sanitized);
      onUpdate(sanitized);
    };

    tokens.forEach((tok) => {
      unsubs.push(
        subscribeOrderedWithFallback(
          collection(firestoreDb, TASKS_COLLECTION),
          [where('assignedToId', '==', tok)],
          'createdAt',
          MAX_TASKS_DOCS,
          (snap) => {
            if (stopped) return;
            buckets.set(
              `direct:${tok}`,
              snap.docs
                .map((d) => ({ ...(d.data() as HseTask), id: d.id }))
                .filter((tk) => !isRecordDeletedInFlight(tk))
            );
            emitMerged();
          },
          (err) => {
            if (stopped) return;
            if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
            onError?.(err);
          }
        )
      );

      unsubs.push(
        subscribeOrderedWithFallback(
          collection(firestoreDb, TASKS_COLLECTION),
          [where('assignedToIds', 'array-contains', tok)],
          'createdAt',
          MAX_TASKS_DOCS,
          (snap) => {
            if (stopped) return;
            buckets.set(
              `multi:${tok}`,
              snap.docs
                .map((d) => ({ ...(d.data() as HseTask), id: d.id }))
                .filter((tk) => !isRecordDeletedInFlight(tk))
            );
            emitMerged();
          },
          (err) => {
            if (stopped) return;
            if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
            onError?.(err);
          }
        )
      );
    });

    if (tokens.length === 0) {
      onUpdate([]);
    }

    return () => {
      stopped = true;
      unsubs.forEach((u) => u());
    };
  }

  let activeUnsub: (() => void) | null = null;
  let pendingUnsub: (() => void) | null = null;
  let stopped = false;
  let recentTasks: HseTask[] = [];
  let pendingTasks: HseTask[] = [];
  let hasReceivedAny = false;

  const taskFreshnessMs = (tk: HseTask): number =>
    Math.max(getTimestampMs(tk.updatedAt), getTimestampMs(tk.createdAt));

  const emitMerged = () => {
    if (stopped || !hasReceivedAny) return;
    const byId = new Map<string, HseTask>();
    const put = (tk: HseTask) => {
      const existing = byId.get(tk.id);
      if (!existing || taskFreshnessMs(tk) >= taskFreshnessMs(existing)) {
        byId.set(tk.id, tk);
      }
    };
    for (const tk of recentTasks) put(tk);
    for (const tk of pendingTasks) put(tk);
    const sanitized = sanitizeTasks(Array.from(byId.values()), []).sort(
      (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
    );
    recordSyncedCollection(TASKS_COLLECTION, sanitized);
    onUpdate(sanitized);
  };

  const attach = (useOrdered: boolean) => {
    const q = useOrdered
      ? query(
          collection(firestoreDb, TASKS_COLLECTION),
          orderBy('createdAt', 'desc'),
          limit(MAX_TASKS_DOCS)
        )
      : query(
          collection(firestoreDb, TASKS_COLLECTION),
          limit(MAX_TASKS_DOCS)
        );

    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (stopped) return;
        hasReceivedAny = true;
        recentTasks = snap.docs
          .map((d) => ({
            ...(d.data() as HseTask),
            id: d.id,
          }))
          .filter((tk) => !isRecordDeletedInFlight(tk));
        emitMerged();
      },
      (err) => {
        if (stopped) return;
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          onError?.(err);
          return;
        }
        if (isPermissionDeniedError(err)) {
          logFirestoreError(err, OperationType.LIST, TASKS_COLLECTION);
          onError?.(err);
          return;
        }
        if (useOrdered) {
          activeUnsub?.();
          attach(false);
          return;
        }
        onError?.(err);
      }
    );
  };

  // Dedicated pending-review listener so completed tasks awaiting Supervisor or Manager approval
  // are never hidden by MAX_TASKS_DOCS archive pagination.
  pendingUnsub = subscribeOrderedWithFallback(
    collection(firestoreDb, TASKS_COLLECTION),
    [
      where('status', 'in', [
        'pending_supervisor',
        'completed_by_staff',
        'pending_manager',
      ]),
    ],
    'createdAt',
    MAX_TASKS_DOCS,
    (snap) => {
      if (stopped) return;
      hasReceivedAny = true;
      pendingTasks = snap.docs
        .map((d) => ({
          ...(d.data() as HseTask),
          id: d.id,
        }))
        .filter((tk) => !isRecordDeletedInFlight(tk));
      emitMerged();
    },
    (err) => {
      if (stopped) return;
      if (isQuotaExceededError(err)) {
        setWriteQuotaExhausted(true);
      }
      // Non-fatal fallback: recentTasks listener continues operating.
    }
  );

  attach(true);

  return () => {
    stopped = true;
    activeUnsub?.();
    pendingUnsub?.();
  };
}

/**
 * Quota-safe bounded real-time listener on Cloud Firestore `shift_handovers` collection
 * so two-party handovers and receipt confirmations sync instantaneously between Sender and Designated Receiver.
 * When scoped to an isolated employee, strictly filters to records where the employee is Sender or Receiver.
 */
export function subscribeToShiftHandovers(
  onUpdate: (handovers: ShiftHandoverRecord[]) => void,
  onError?: (err: unknown) => void,
  scope?: EmployeeQueryScope,
  shiftAttendances?: ShiftAttendanceRecord[]
): () => void {
  const isolatedUser =
    scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;

  let activeUnsub: (() => void) | null = null;
  let stopped = false;

  const attach = (useOrdered: boolean) => {
    const q = useOrdered
      ? query(
          collection(firestoreDb, SHIFT_HANDOVERS_COLLECTION),
          orderBy('createdAt', 'desc'),
          limit(MAX_SHIFT_HANDOVERS_DOCS)
        )
      : query(
          collection(firestoreDb, SHIFT_HANDOVERS_COLLECTION),
          limit(MAX_SHIFT_HANDOVERS_DOCS)
        );
    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (stopped) return;
        const raw: ShiftHandoverRecord[] = snap.docs
          .map((d) => ({
            ...(d.data() as ShiftHandoverRecord),
            id: d.id,
          }))
          .filter(
            (h) =>
              !isRecordDeletedInFlight(h) &&
              (!isolatedUser ||
                canAccessHandoverRecord(h, isolatedUser, shiftAttendances))
          );
        const sanitized = sanitizeShiftHandovers(raw).sort(
          (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
        );
        recordSyncedCollection(SHIFT_HANDOVERS_COLLECTION, sanitized);
        onUpdate(sanitized);
      },
      (err) => {
        if (stopped) return;
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          onError?.(err);
          return;
        }
        if (isPermissionDeniedError(err)) {
          logFirestoreError(err, OperationType.LIST, SHIFT_HANDOVERS_COLLECTION);
          onError?.(err);
          return;
        }
        if (useOrdered) {
          activeUnsub?.();
          attach(false);
          return;
        }
        onError?.(err);
      }
    );
  };

  attach(true);
  return () => {
    stopped = true;
    activeUnsub?.();
  };
}

/**
 * Quota-safe bounded real-time listener on Cloud Firestore `reports` collection
 * ordered newest-first so devices only sync recent active reports & inspections.
 * When scoped to an isolated employee, queries ONLY reports/inspections created by that employee
 * and strictly excludes Incident Investigations (`INV-`).
 */
export function subscribeToReports(
  onUpdate: (reports: HseReport[]) => void,
  onError?: (err: unknown) => void,
  scope?: EmployeeQueryScope
): () => void {
  const isolatedUser =
    scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;

  if (isolatedUser) {
    let stopped = false;
    const tokens = getUniqueEmployeeTokens(isolatedUser);
    const buckets = new Map<string, HseReport[]>();
    const unsubs: Array<() => void> = [];

    const emitMerged = () => {
      if (stopped) return;
      const byId = new Map<string, HseReport>();
      for (const list of buckets.values()) {
        for (const rep of list) {
          if (
            !isIncidentInvestigationReport(rep) &&
            matchesEmployeeIdentifier([rep.createdById], isolatedUser)
          ) {
            byId.set(rep.id, rep);
          }
        }
      }
      const sanitized = sanitizeReports(Array.from(byId.values()), []).sort(
        (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
      );
      recordSyncedCollection(REPORTS_COLLECTION, sanitized);
      onUpdate(sanitized);
    };

    tokens.forEach((tok) => {
      unsubs.push(
        subscribeOrderedWithFallback(
          collection(firestoreDb, REPORTS_COLLECTION),
          [where('createdById', '==', tok)],
          'createdAt',
          MAX_REPORTS_DOCS,
          (snap) => {
            if (stopped) return;
            buckets.set(
              tok,
              snap.docs
                .map((d) => ({ ...(d.data() as HseReport), id: d.id }))
                .filter((r) => !isRecordDeletedInFlight(r))
            );
            emitMerged();
          },
          (err) => {
            if (stopped) return;
            if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
            onError?.(err);
          }
        )
      );
    });

    if (tokens.length === 0) {
      onUpdate([]);
    }

    return () => {
      stopped = true;
      unsubs.forEach((u) => u());
    };
  }

  let activeUnsub: (() => void) | null = null;
  let reviewQueueUnsub: (() => void) | null = null;
  let stopped = false;
  let recentReports: HseReport[] = [];
  let reviewQueueReports: HseReport[] = [];
  let hasReceivedAny = false;

  const reportFreshnessMs = (rep: HseReport): number =>
    Math.max(
      getTimestampMs(rep.updatedAt),
      getTimestampMs(rep.managerApprovedAt),
      getTimestampMs(rep.reviewedAt),
      getTimestampMs(rep.createdAt)
    );

  const emitMerged = () => {
    if (stopped || !hasReceivedAny) return;
    const byId = new Map<string, HseReport>();
    const put = (rep: HseReport) => {
      const existing = byId.get(rep.id);
      if (!existing || reportFreshnessMs(rep) >= reportFreshnessMs(existing)) {
        byId.set(rep.id, rep);
      }
    };
    for (const r of recentReports) put(r);
    for (const r of reviewQueueReports) put(r);
    const sanitized = sanitizeReports(Array.from(byId.values()), []).sort(
      (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
    );
    recordSyncedCollection(REPORTS_COLLECTION, sanitized);
    onUpdate(sanitized);
  };

  const attach = (useOrdered: boolean) => {
    const q = useOrdered
      ? query(
          collection(firestoreDb, REPORTS_COLLECTION),
          orderBy('createdAt', 'desc'),
          limit(MAX_REPORTS_DOCS)
        )
      : query(
          collection(firestoreDb, REPORTS_COLLECTION),
          limit(MAX_REPORTS_DOCS)
        );
    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (stopped) return;
        hasReceivedAny = true;
        recentReports = snap.docs
          .map((d) => ({
            ...(d.data() as HseReport),
            id: d.id,
          }))
          .filter((r) => !isRecordDeletedInFlight(r));
        emitMerged();
      },
      (err) => {
        if (stopped) return;
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          onError?.(err);
          return;
        }
        if (isPermissionDeniedError(err)) {
          logFirestoreError(err, OperationType.LIST, REPORTS_COLLECTION);
          onError?.(err);
          return;
        }
        if (useOrdered) {
          activeUnsub?.();
          attach(false);
          return;
        }
        onError?.(err);
      }
    );
  };

  // Dedicated active review-queue listener bounded to MAX_REPORTS_DOCS
  reviewQueueUnsub = subscribeOrderedWithFallback(
    collection(firestoreDb, REPORTS_COLLECTION),
    [
      where('status', 'in', [
        'pending_supervisor',
        'completed_by_staff',
        'approved_by_supervisor',
        'pending_manager',
      ]),
    ],
    'createdAt',
    MAX_REPORTS_DOCS,
    (snap) => {
      if (stopped) return;
      hasReceivedAny = true;
      reviewQueueReports = snap.docs
        .map((d) => ({
          ...(d.data() as HseReport),
          id: d.id,
        }))
        .filter((r) => !isRecordDeletedInFlight(r));
      emitMerged();
    },
    (err) => {
      if (stopped) return;
      if (isQuotaExceededError(err)) {
        setWriteQuotaExhausted(true);
      }
      // Non-fatal fallback: recentReports listener continues operating.
    }
  );

  attach(true);
  return () => {
    stopped = true;
    activeUnsub?.();
    reviewQueueUnsub?.();
  };
}

/**
 * Lightweight real-time listener for ONLY the active pending-review reports queue.
 * Used exclusively while the user is viewing a live review queue (`supervisor_review` / `final_reports`).
 */
export function subscribeToPendingReportsQueue(
  onUpdate: (pendingReports: HseReport[]) => void,
  onError?: (err: unknown) => void
): () => void {
  let stopped = false;
  const unsub = subscribeOrderedWithFallback(
    collection(firestoreDb, REPORTS_COLLECTION),
    [
      where('status', 'in', [
        'pending_supervisor',
        'completed_by_staff',
        'approved_by_supervisor',
        'pending_manager',
      ]),
    ],
    'createdAt',
    MAX_REPORTS_DOCS,
    (snap) => {
      if (stopped) return;
      const raw = snap.docs
        .map((d) => ({ ...(d.data() as HseReport), id: d.id }))
        .filter((r) => !isRecordDeletedInFlight(r));
      const sanitized = sanitizeReports(raw, []).sort(
        (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
      );
      recordSyncedCollection(REPORTS_COLLECTION, sanitized);
      onUpdate(sanitized);
    },
    (err) => {
      if (stopped) return;
      if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
      onError?.(err);
    }
  );
  return () => {
    stopped = true;
    unsub();
  };
}

/**
 * Lightweight real-time listener for ONLY the active pending-review tasks queue.
 */
export function subscribeToPendingTasksQueue(
  onUpdate: (pendingTasks: HseTask[]) => void,
  onError?: (err: unknown) => void
): () => void {
  let stopped = false;
  const unsub = subscribeOrderedWithFallback(
    collection(firestoreDb, TASKS_COLLECTION),
    [
      where('status', 'in', [
        'pending_supervisor',
        'completed_by_staff',
        'pending_manager',
      ]),
    ],
    'createdAt',
    MAX_TASKS_DOCS,
    (snap) => {
      if (stopped) return;
      const raw = snap.docs
        .map((d) => ({ ...(d.data() as HseTask), id: d.id }))
        .filter((tk) => !isRecordDeletedInFlight(tk));
      const sanitized = sanitizeTasks(raw, []).sort(
        (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
      );
      recordSyncedCollection(TASKS_COLLECTION, sanitized);
      onUpdate(sanitized);
    },
    (err) => {
      if (stopped) return;
      if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
      onError?.(err);
    }
  );
  return () => {
    stopped = true;
    unsub();
  };
}

/**
 * One-time quota-safe reader for `reports` with 60s in-memory TTL cache.
 */
export async function loadReportsFromFirestore(
  scope?: EmployeeQueryScope,
  options?: { forceRefresh?: boolean; includePendingQueue?: boolean }
): Promise<HseReport[]> {
  const isolatedUser =
    scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;
  const includePending = !isolatedUser && Boolean(options?.includePendingQueue);
  const cacheKey = buildReadCacheKey(
    REPORTS_COLLECTION,
    scope,
    includePending ? 'with_pending' : 'recent'
  );
  return runCachedCollectionRead<HseReport[]>(
    cacheKey,
    async () => {
      try {
        if (isolatedUser) {
          const tokens = getUniqueEmployeeTokens(isolatedUser);
          if (tokens.length === 0) return [];
          let firstErr: unknown = null;
          const snaps = await Promise.all(
            tokens.map((tok) =>
              getDocsOrderedWithFallback(
                collection(firestoreDb, REPORTS_COLLECTION),
                [where('createdById', '==', tok)],
                'createdAt',
                MAX_REPORTS_DOCS
              ).catch((err) => {
                if (firstErr === null) firstErr = err;
                return null;
              })
            )
          );
          if (snaps.every((s) => s === null) && firstErr !== null) {
            throw firstErr;
          }
          const byId = new Map<string, HseReport>();
          for (const snap of snaps) {
            if (!snap) continue;
            for (const d of snap.docs) {
              const rep = { ...(d.data() as HseReport), id: d.id };
              if (
                !isRecordDeletedInFlight(rep) &&
                !isIncidentInvestigationReport(rep) &&
                matchesEmployeeIdentifier([rep.createdById], isolatedUser)
              ) {
                byId.set(rep.id, rep);
              }
            }
          }
          const sanitized = sanitizeReports(Array.from(byId.values()), []).sort(
            (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
          );
          recordSyncedCollection(REPORTS_COLLECTION, sanitized);
          return sanitized;
        }

        const recentPromise = getDocs(
          query(
            collection(firestoreDb, REPORTS_COLLECTION),
            orderBy('createdAt', 'desc'),
            limit(MAX_REPORTS_DOCS)
          )
        ).catch((err) => {
          if (isQuotaExceededError(err) || isPermissionDeniedError(err)) {
            throw err;
          }
          return getDocs(
            query(
              collection(firestoreDb, REPORTS_COLLECTION),
              limit(MAX_REPORTS_DOCS)
            )
          );
        });
        const pendingPromise = includePending
          ? getDocsOrderedWithFallback(
              collection(firestoreDb, REPORTS_COLLECTION),
              [
                where('status', 'in', [
                  'pending_supervisor',
                  'completed_by_staff',
                  'approved_by_supervisor',
                  'pending_manager',
                ]),
              ],
              'createdAt',
              MAX_REPORTS_DOCS
            ).catch(() => null)
          : Promise.resolve(null);

        const [recentSnap, pendingSnap] = await Promise.all([
          recentPromise,
          pendingPromise,
        ]);
        const byId = new Map<string, HseReport>();
        for (const d of recentSnap.docs) {
          const rep = { ...(d.data() as HseReport), id: d.id };
          if (!isRecordDeletedInFlight(rep)) byId.set(rep.id, rep);
        }
        if (pendingSnap) {
          for (const d of pendingSnap.docs) {
            const rep = { ...(d.data() as HseReport), id: d.id };
            if (!isRecordDeletedInFlight(rep)) byId.set(rep.id, rep);
          }
        }
        const sanitized = sanitizeReports(Array.from(byId.values()), []).sort(
          (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
        );
        recordSyncedCollection(REPORTS_COLLECTION, sanitized);
        return sanitized;
      } catch (err) {
        if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
        logFirestoreError(err, OperationType.LIST, REPORTS_COLLECTION);
        throw err;
      }
    },
    Boolean(options?.forceRefresh)
  );
}

/**
 * One-time quota-safe reader for `tasks` with 60s in-memory TTL cache.
 */
export async function loadTasksFromFirestore(
  scope?: EmployeeQueryScope,
  options?: { forceRefresh?: boolean; includePendingQueue?: boolean }
): Promise<HseTask[]> {
  const isolatedUser =
    scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;
  const includePending = !isolatedUser && Boolean(options?.includePendingQueue);
  const cacheKey = buildReadCacheKey(
    TASKS_COLLECTION,
    scope,
    includePending ? 'with_pending' : 'recent'
  );
  return runCachedCollectionRead<HseTask[]>(
    cacheKey,
    async () => {
      try {
        if (isolatedUser) {
          const tokens = getUniqueEmployeeTokens(isolatedUser);
          if (tokens.length === 0) return [];
          let firstErr: unknown = null;
          const queryPromises = tokens.flatMap((tok) => [
            getDocsOrderedWithFallback(
              collection(firestoreDb, TASKS_COLLECTION),
              [where('assignedToId', '==', tok)],
              'createdAt',
              MAX_TASKS_DOCS
            ).catch((err) => {
              if (firstErr === null) firstErr = err;
              return null;
            }),
            getDocsOrderedWithFallback(
              collection(firestoreDb, TASKS_COLLECTION),
              [where('assignedToIds', 'array-contains', tok)],
              'createdAt',
              MAX_TASKS_DOCS
            ).catch((err) => {
              if (firstErr === null) firstErr = err;
              return null;
            }),
          ]);
          const snaps = await Promise.all(queryPromises);
          if (snaps.every((s) => s === null) && firstErr !== null) {
            throw firstErr;
          }
          const byId = new Map<string, HseTask>();
          for (const snap of snaps) {
            if (!snap) continue;
            for (const d of snap.docs) {
              const tk = { ...(d.data() as HseTask), id: d.id };
              if (
                !isRecordDeletedInFlight(tk) &&
                isTaskAssignedToUser(tk, isolatedUser)
              ) {
                byId.set(tk.id, tk);
              }
            }
          }
          const sanitized = sanitizeTasks(Array.from(byId.values()), []).sort(
            (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
          );
          recordSyncedCollection(TASKS_COLLECTION, sanitized);
          return sanitized;
        }

        const recentPromise = getDocs(
          query(
            collection(firestoreDb, TASKS_COLLECTION),
            orderBy('createdAt', 'desc'),
            limit(MAX_TASKS_DOCS)
          )
        ).catch((err) => {
          if (isQuotaExceededError(err) || isPermissionDeniedError(err)) {
            throw err;
          }
          return getDocs(
            query(
              collection(firestoreDb, TASKS_COLLECTION),
              limit(MAX_TASKS_DOCS)
            )
          );
        });
        const pendingPromise = includePending
          ? getDocsOrderedWithFallback(
              collection(firestoreDb, TASKS_COLLECTION),
              [
                where('status', 'in', [
                  'pending_supervisor',
                  'completed_by_staff',
                  'pending_manager',
                ]),
              ],
              'createdAt',
              MAX_TASKS_DOCS
            ).catch(() => null)
          : Promise.resolve(null);

        const [recentSnap, pendingSnap] = await Promise.all([
          recentPromise,
          pendingPromise,
        ]);
        const byId = new Map<string, HseTask>();
        for (const d of recentSnap.docs) {
          const tk = { ...(d.data() as HseTask), id: d.id };
          if (!isRecordDeletedInFlight(tk)) byId.set(tk.id, tk);
        }
        if (pendingSnap) {
          for (const d of pendingSnap.docs) {
            const tk = { ...(d.data() as HseTask), id: d.id };
            if (!isRecordDeletedInFlight(tk)) byId.set(tk.id, tk);
          }
        }
        const sanitized = sanitizeTasks(Array.from(byId.values()), []).sort(
          (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
        );
        recordSyncedCollection(TASKS_COLLECTION, sanitized);
        return sanitized;
      } catch (err) {
        if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
        logFirestoreError(err, OperationType.LIST, TASKS_COLLECTION);
        throw err;
      }
    },
    Boolean(options?.forceRefresh)
  );
}

/**
 * One-time quota-safe reader for `medical_cases` with 60s in-memory TTL cache.
 */
export async function loadMedicalCasesFromFirestore(
  scope?: EmployeeQueryScope,
  options?: { forceRefresh?: boolean }
): Promise<MedicalCase[]> {
  const isolatedUser =
    scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;
  const cacheKey = buildReadCacheKey(MEDICAL_CASES_COLLECTION, scope);
  return runCachedCollectionRead<MedicalCase[]>(
    cacheKey,
    async () => {
      try {
        if (isolatedUser) {
          const tokens = getUniqueEmployeeTokens(isolatedUser);
          if (tokens.length === 0) return [];
          let firstErr: unknown = null;
          const snaps = await Promise.all(
            tokens.map((tok) =>
              getDocsOrderedWithFallback(
                collection(firestoreDb, MEDICAL_CASES_COLLECTION),
                [where('createdById', '==', tok)],
                'createdAt',
                MAX_MEDICAL_CASES_DOCS
              ).catch((err) => {
                if (firstErr === null) firstErr = err;
                return null;
              })
            )
          );
          if (snaps.every((s) => s === null) && firstErr !== null) {
            throw firstErr;
          }
          const byId = new Map<string, MedicalCase>();
          for (const snap of snaps) {
            if (!snap) continue;
            for (const d of snap.docs) {
              const mc = { ...(d.data() as MedicalCase), id: d.id };
              if (
                !isRecordDeletedInFlight(mc) &&
                matchesEmployeeIdentifier([mc.createdById], isolatedUser)
              ) {
                byId.set(mc.id, mc);
              }
            }
          }
          const sanitized = sanitizeMedicalCases(Array.from(byId.values())).sort(
            (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
          );
          recordSyncedCollection(MEDICAL_CASES_COLLECTION, sanitized);
          return sanitized;
        }

        let snap;
        try {
          snap = await getDocs(
            query(
              collection(firestoreDb, MEDICAL_CASES_COLLECTION),
              orderBy('createdAt', 'desc'),
              limit(MAX_MEDICAL_CASES_DOCS)
            )
          );
        } catch (orderedErr) {
          if (
            isQuotaExceededError(orderedErr) ||
            isPermissionDeniedError(orderedErr)
          ) {
            throw orderedErr;
          }
          snap = await getDocs(
            query(
              collection(firestoreDb, MEDICAL_CASES_COLLECTION),
              limit(MAX_MEDICAL_CASES_DOCS)
            )
          );
        }
        const raw: MedicalCase[] = snap.docs
          .map((d) => ({ ...(d.data() as MedicalCase), id: d.id }))
          .filter((mc) => !isRecordDeletedInFlight(mc));
        const sanitized = sanitizeMedicalCases(raw).sort(
          (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
        );
        recordSyncedCollection(MEDICAL_CASES_COLLECTION, sanitized);
        return sanitized;
      } catch (err) {
        if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
        logFirestoreError(err, OperationType.LIST, MEDICAL_CASES_COLLECTION);
        throw err;
      }
    },
    Boolean(options?.forceRefresh)
  );
}

/**
 * One-time quota-safe reader for `shift_handovers` with 60s in-memory TTL cache.
 */
export async function loadShiftHandoversFromFirestore(
  scope?: EmployeeQueryScope,
  options?: {
    forceRefresh?: boolean;
    shiftAttendances?: ShiftAttendanceRecord[];
  }
): Promise<ShiftHandoverRecord[]> {
  const isolatedUser =
    scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;
  const cacheKey = buildReadCacheKey(SHIFT_HANDOVERS_COLLECTION, scope);
  return runCachedCollectionRead<ShiftHandoverRecord[]>(
    cacheKey,
    async () => {
      try {
        let snap;
        try {
          snap = await getDocs(
            query(
              collection(firestoreDb, SHIFT_HANDOVERS_COLLECTION),
              orderBy('createdAt', 'desc'),
              limit(MAX_SHIFT_HANDOVERS_DOCS)
            )
          );
        } catch (orderedErr) {
          if (
            isQuotaExceededError(orderedErr) ||
            isPermissionDeniedError(orderedErr)
          ) {
            throw orderedErr;
          }
          snap = await getDocs(
            query(
              collection(firestoreDb, SHIFT_HANDOVERS_COLLECTION),
              limit(MAX_SHIFT_HANDOVERS_DOCS)
            )
          );
        }
        const raw: ShiftHandoverRecord[] = snap.docs
          .map((d) => ({ ...(d.data() as ShiftHandoverRecord), id: d.id }))
          .filter(
            (h) =>
              !isRecordDeletedInFlight(h) &&
              (!isolatedUser ||
                canAccessHandoverRecord(
                  h,
                  isolatedUser,
                  options?.shiftAttendances
                ))
          );
        const sanitized = sanitizeShiftHandovers(raw).sort(
          (a, b) => getTimestampMs(b.createdAt) - getTimestampMs(a.createdAt)
        );
        recordSyncedCollection(SHIFT_HANDOVERS_COLLECTION, sanitized);
        return sanitized;
      } catch (err) {
        if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
        logFirestoreError(err, OperationType.LIST, SHIFT_HANDOVERS_COLLECTION);
        throw err;
      }
    },
    Boolean(options?.forceRefresh)
  );
}

/**
 * One-time quota-safe reader for `shift_attendances` with 60s in-memory TTL cache.
 */
export async function loadShiftAttendancesFromFirestore(options?: {
  forceRefresh?: boolean;
}): Promise<ShiftAttendanceRecord[]> {
  const cacheKey = buildReadCacheKey(SHIFT_ATTENDANCES_COLLECTION);
  return runCachedCollectionRead<ShiftAttendanceRecord[]>(
    cacheKey,
    async () => {
      try {
        let snap;
        try {
          snap = await getDocs(
            query(
              collection(firestoreDb, SHIFT_ATTENDANCES_COLLECTION),
              orderBy('date', 'desc'),
              limit(MAX_SHIFT_ATTENDANCES_DOCS)
            )
          );
        } catch (orderedErr) {
          if (
            isQuotaExceededError(orderedErr) ||
            isPermissionDeniedError(orderedErr)
          ) {
            throw orderedErr;
          }
          snap = await getDocs(
            query(
              collection(firestoreDb, SHIFT_ATTENDANCES_COLLECTION),
              limit(MAX_SHIFT_ATTENDANCES_DOCS)
            )
          );
        }
        const raw: ShiftAttendanceRecord[] = snap.docs
          .map((d) => ({ ...(d.data() as ShiftAttendanceRecord), id: d.id }))
          .filter((s) => !isRecordDeletedInFlight(s));
        const sanitized = sanitizeShiftAttendances(raw).sort(
          (a, b) => getTimestampMs(b.submittedAt) - getTimestampMs(a.submittedAt)
        );
        recordSyncedCollection(SHIFT_ATTENDANCES_COLLECTION, sanitized);
        return sanitized;
      } catch (err) {
        if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
        logFirestoreError(
          err,
          OperationType.LIST,
          SHIFT_ATTENDANCES_COLLECTION
        );
        throw err;
      }
    },
    Boolean(options?.forceRefresh)
  );
}

/**
 * Ultra-lightweight single-document `getDoc` lookup for today's shift attendance doc
 * (1 read instead of scanning `shift_attendances` on startup).
 */
export async function loadSingleShiftAttendanceFromFirestore(
  date: string,
  shift: ShiftType
): Promise<ShiftAttendanceRecord | null> {
  const docId = buildShiftAttendanceDocId(date, shift);
  const cacheKey = `${SHIFT_ATTENDANCES_COLLECTION}:single:${docId}`;
  return runCachedCollectionRead<ShiftAttendanceRecord | null>(
    cacheKey,
    async () => {
      try {
        const snap = await getDoc(
          doc(firestoreDb, SHIFT_ATTENDANCES_COLLECTION, docId)
        );
        if (!snap.exists()) return null;
        const rec = { ...(snap.data() as ShiftAttendanceRecord), id: snap.id };
        if (isRecordDeletedInFlight(rec)) return null;
        const [sanitized] = sanitizeShiftAttendances([rec]);
        if (!sanitized) return null;
        recordSyncedDoc(
          SHIFT_ATTENDANCES_COLLECTION,
          sanitized.id,
          sanitized as unknown as Record<string, unknown>
        );
        return sanitized;
      } catch (err) {
        if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
        return null;
      }
    },
    false
  );
}

/**
 * Quota-safe bounded real-time listener on Cloud Firestore `shift_attendances` collection
 * ordered newest-first by operational date.
 */
export function subscribeToShiftAttendances(
  onUpdate: (records: ShiftAttendanceRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  let activeUnsub: (() => void) | null = null;
  let stopped = false;

  const attach = (useOrdered: boolean) => {
    const q = useOrdered
      ? query(
          collection(firestoreDb, SHIFT_ATTENDANCES_COLLECTION),
          orderBy('date', 'desc'),
          limit(MAX_SHIFT_ATTENDANCES_DOCS)
        )
      : query(
          collection(firestoreDb, SHIFT_ATTENDANCES_COLLECTION),
          limit(MAX_SHIFT_ATTENDANCES_DOCS)
        );
    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (stopped) return;
        const raw: ShiftAttendanceRecord[] = snap.docs
          .map((d) => ({
            ...(d.data() as ShiftAttendanceRecord),
            id: d.id,
          }))
          .filter((s) => !isRecordDeletedInFlight(s));
        const sanitized = sanitizeShiftAttendances(raw).sort(
          (a, b) => getTimestampMs(b.submittedAt) - getTimestampMs(a.submittedAt)
        );
        recordSyncedCollection(SHIFT_ATTENDANCES_COLLECTION, sanitized);
        onUpdate(sanitized);
      },
      (err) => {
        if (stopped) return;
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          onError?.(err);
          return;
        }
        if (isPermissionDeniedError(err)) {
          logFirestoreError(err, OperationType.LIST, SHIFT_ATTENDANCES_COLLECTION);
          onError?.(err);
          return;
        }
        const errCode = String((err as { code?: string })?.code || '').toLowerCase();
        const errMsg = String((err as { message?: string })?.message || '').toLowerCase();
        const isMissingIndexError =
          errCode.includes('failed-precondition') && errMsg.includes('index');
        if (useOrdered && isMissingIndexError) {
          activeUnsub?.();
          attach(false);
          return;
        }
        onError?.(err);
      }
    );
  };

  attach(true);
  return () => {
    stopped = true;
    activeUnsub?.();
  };
}

/**
 * One-time quota-safe reader for `supervisor_daily_reports` with 60s in-memory TTL cache.
 */
export async function loadSupervisorDailyReportsFromFirestore(options?: {
  forceRefresh?: boolean;
}): Promise<SupervisorDailyReport[]> {
  const cacheKey = buildReadCacheKey(SUPERVISOR_DAILY_REPORTS_COLLECTION);
  return runCachedCollectionRead<SupervisorDailyReport[]>(
    cacheKey,
    async () => {
      try {
        let snap;
        try {
          snap = await getDocs(
            query(
              collection(firestoreDb, SUPERVISOR_DAILY_REPORTS_COLLECTION),
              orderBy('date', 'desc'),
              limit(MAX_DAILY_REPORTS_DOCS)
            )
          );
        } catch (orderedErr) {
          if (
            isQuotaExceededError(orderedErr) ||
            isPermissionDeniedError(orderedErr)
          ) {
            throw orderedErr;
          }
          snap = await getDocs(
            query(
              collection(firestoreDb, SUPERVISOR_DAILY_REPORTS_COLLECTION),
              limit(MAX_DAILY_REPORTS_DOCS)
            )
          );
        }
        const raw: SupervisorDailyReport[] = snap.docs
          .map((d) => ({
            ...(d.data() as SupervisorDailyReport),
            id: d.id,
          }))
          .filter((dr) => !isRecordDeletedInFlight(dr));
        const sanitized = sanitizeSupervisorDailyReports(raw).sort(
          (a, b) => getTimestampMs(b.submittedAt) - getTimestampMs(a.submittedAt)
        );
        recordSyncedCollection(SUPERVISOR_DAILY_REPORTS_COLLECTION, sanitized);
        return sanitized;
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
        }
        logFirestoreError(
          err,
          OperationType.LIST,
          SUPERVISOR_DAILY_REPORTS_COLLECTION
        );
        throw err;
      }
    },
    Boolean(options?.forceRefresh)
  );
}

/**
 * Quota-safe bounded real-time listener on Cloud Firestore `supervisor_daily_reports` collection.
 */
export function subscribeToSupervisorDailyReports(
  onUpdate: (reports: SupervisorDailyReport[]) => void,
  onError?: (err: unknown) => void
): () => void {
  let activeUnsub: (() => void) | null = null;
  let stopped = false;

  const attach = (useOrdered: boolean) => {
    const q = useOrdered
      ? query(
          collection(firestoreDb, SUPERVISOR_DAILY_REPORTS_COLLECTION),
          orderBy('date', 'desc'),
          limit(MAX_DAILY_REPORTS_DOCS)
        )
      : query(
          collection(firestoreDb, SUPERVISOR_DAILY_REPORTS_COLLECTION),
          limit(MAX_DAILY_REPORTS_DOCS)
        );
    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (stopped) return;
        const raw: SupervisorDailyReport[] = snap.docs
          .map((d) => ({
            ...(d.data() as SupervisorDailyReport),
            id: d.id,
          }))
          .filter((dr) => !isRecordDeletedInFlight(dr));
        const sanitized = sanitizeSupervisorDailyReports(raw).sort(
          (a, b) => getTimestampMs(b.submittedAt) - getTimestampMs(a.submittedAt)
        );
        recordSyncedCollection(SUPERVISOR_DAILY_REPORTS_COLLECTION, sanitized);
        onUpdate(sanitized);
      },
      (err) => {
        if (stopped) return;
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          onError?.(err);
          return;
        }
        if (isPermissionDeniedError(err)) {
          logFirestoreError(
            err,
            OperationType.LIST,
            SUPERVISOR_DAILY_REPORTS_COLLECTION
          );
          onError?.(err);
          return;
        }
        if (useOrdered) {
          activeUnsub?.();
          attach(false);
          return;
        }
        onError?.(err);
      }
    );
  };

  attach(true);
  return () => {
    stopped = true;
    activeUnsub?.();
  };
}

/**
 * Lightweight on-demand single-document fetch (1 read) used as a safety net when
 * clicking a notification whose referenced report or daily report is not yet in local memory.
 */
export async function fetchSingleReportOrDailyFromFirestore(
  docId: string
): Promise<
  | { kind: 'report'; report: HseReport }
  | { kind: 'daily'; dailyReport: SupervisorDailyReport }
  | null
> {
  const cleanId = String(docId || '').trim();
  if (!cleanId) return null;

  const tryDaily = async (): Promise<SupervisorDailyReport | null> => {
    try {
      const snap = await getDoc(
        doc(firestoreDb, SUPERVISOR_DAILY_REPORTS_COLLECTION, cleanId)
      );
      if (!snap.exists()) return null;
      const raw = {
        ...(snap.data() as SupervisorDailyReport),
        id: snap.id,
      };
      if (isRecordDeletedInFlight(raw)) return null;
      const [sanitized] = sanitizeSupervisorDailyReports([raw]);
      return sanitized ?? null;
    } catch (err) {
      if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
      return null;
    }
  };

  const tryReport = async (): Promise<HseReport | null> => {
    try {
      const snap = await getDoc(doc(firestoreDb, REPORTS_COLLECTION, cleanId));
      if (!snap.exists()) return null;
      const raw = {
        ...(snap.data() as HseReport),
        id: snap.id,
      };
      if (isRecordDeletedInFlight(raw)) return null;
      const [sanitized] = sanitizeReports([raw], []);
      return sanitized ?? null;
    } catch (err) {
      if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
      return null;
    }
  };

  if (cleanId.startsWith('DLY-')) {
    const daily = await tryDaily();
    if (daily) return { kind: 'daily', dailyReport: daily };
    const report = await tryReport();
    if (report) return { kind: 'report', report };
    return null;
  }

  const report = await tryReport();
  if (report) return { kind: 'report', report };
  const daily = await tryDaily();
  if (daily) return { kind: 'daily', dailyReport: daily };
  return null;
}

/**
 * Lightweight on-demand single-task fetch (1 read) used when clicking a notification
 * referencing a task ID that is not yet in local memory.
 */
export async function fetchSingleTaskFromFirestore(
  taskId: string
): Promise<HseTask | null> {
  const cleanId = String(taskId || '').trim();
  if (!cleanId) return null;
  try {
    const snap = await getDoc(doc(firestoreDb, TASKS_COLLECTION, cleanId));
    if (!snap.exists()) return null;
    const raw = {
      ...(snap.data() as HseTask),
      id: snap.id,
    };
    if (isRecordDeletedInFlight(raw)) return null;
    const [sanitized] = sanitizeTasks([raw], []);
    return sanitized ?? null;
  } catch (err) {
    if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
    return null;
  }
}

/**
 * Real-time listener on `/system/settings` so updates to quick-select Location / Zone (`hotelAreas`),
 * `floors`, or cloud deletion tombstones immediately reflect across all connected devices.
 */
export function subscribeToSystemSettings(
  onUpdate: (settings: {
    hotelAreas?: HotelAreaOption[];
    floors?: string[];
    deletedDailyReportDates?: string[];
    reportBuilderConfig?: ReportBuilderConfig;
    inspectionTemplatesConfig?: InspectionTemplatesConfig;
    medicalCaseTypesConfig?: MedicalCaseTypesConfig;
    autoTaskConfig?: AutoTaskConfig;
  }) => void,
  onError?: (err: unknown) => void
): () => void {
  const settingsRef = doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC);
  return onSnapshot(
    settingsRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate({});
        return;
      }
      onUpdate(parseSystemSettingsDoc(snap.data() as DocumentData));
    },
    (err) => {
      if (isQuotaExceededError(err)) {
        setWriteQuotaExhausted(true);
      }
      onError?.(err);
    }
  );
}

function parseSystemSettingsDoc(data: DocumentData): {
  hotelAreas?: HotelAreaOption[];
  floors?: string[];
  deletedDailyReportDates?: string[];
  reportBuilderConfig?: ReportBuilderConfig;
  inspectionTemplatesConfig?: InspectionTemplatesConfig;
  medicalCaseTypesConfig?: MedicalCaseTypesConfig;
  autoTaskConfig?: AutoTaskConfig;
} {
  if (Array.isArray(data.deletedRecordIds) && data.deletedRecordIds.length > 0) {
    markRecordIdsDeleted(
      data.deletedRecordIds.map((x: unknown) => String(x || ''))
    );
  }
  const remoteDeletedDailyDates = extractRemoteDeletedDailyDates(data);
  if (remoteDeletedDailyDates) {
    syncRemoteDeletedDailyReportDates(remoteDeletedDailyDates);
  }
  const next: {
    hotelAreas?: HotelAreaOption[];
    floors?: string[];
    deletedDailyReportDates?: string[];
    reportBuilderConfig?: ReportBuilderConfig;
    inspectionTemplatesConfig?: InspectionTemplatesConfig;
    medicalCaseTypesConfig?: MedicalCaseTypesConfig;
    autoTaskConfig?: AutoTaskConfig;
  } = {};
  if (Array.isArray(data.hotelAreas) && data.hotelAreas.length > 0) {
    next.hotelAreas = sanitizeHotelAreas(data.hotelAreas);
  }
  if (Array.isArray(data.floors) && data.floors.length > 0) {
    next.floors = data.floors.map((f: unknown) => String(f)).filter(Boolean);
  }
  if (remoteDeletedDailyDates) {
    next.deletedDailyReportDates = remoteDeletedDailyDates;
  }
  if (data.reportBuilderConfig || Array.isArray(data.dailyChecklistItems)) {
    const sanitizedConfig = sanitizeReportBuilderConfig(
      data.reportBuilderConfig,
      data.dailyChecklistItems
    );
    saveCachedReportBuilderConfig(sanitizedConfig);
    next.reportBuilderConfig = sanitizedConfig;
  }
  if (data.inspectionTemplatesConfig) {
    const sanitizedInspections = sanitizeInspectionTemplatesConfig(
      data.inspectionTemplatesConfig
    );
    saveCachedInspectionTemplatesConfig(sanitizedInspections);
    next.inspectionTemplatesConfig = sanitizedInspections;
  }
  if (data.medicalCaseTypesConfig) {
    const sanitizedMedicalTypes = sanitizeMedicalCaseTypesConfig(
      data.medicalCaseTypesConfig
    );
    saveCachedMedicalCaseTypesConfig(sanitizedMedicalTypes);
    next.medicalCaseTypesConfig = sanitizedMedicalTypes;
  }
  if (data.autoTaskConfig) {
    const sanitizedAutoTask = sanitizeAutoTaskConfig(data.autoTaskConfig);
    saveCachedAutoTaskConfig(sanitizedAutoTask);
    next.autoTaskConfig = sanitizedAutoTask;
  }
  return next;
}

/**
 * One-time quota-safe reader for `/system/settings` (replaces permanent onSnapshot).
 */
export async function loadSystemSettingsFromFirestore(): Promise<{
  hotelAreas?: HotelAreaOption[];
  floors?: string[];
  deletedDailyReportDates?: string[];
  reportBuilderConfig?: ReportBuilderConfig;
  inspectionTemplatesConfig?: InspectionTemplatesConfig;
  medicalCaseTypesConfig?: MedicalCaseTypesConfig;
  autoTaskConfig?: AutoTaskConfig;
}> {
  try {
    const snap = await getDoc(doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC));
    if (!snap.exists()) return {};
    return parseSystemSettingsDoc(snap.data() as DocumentData);
  } catch (err) {
    if (isQuotaExceededError(err)) {
      setWriteQuotaExhausted(true);
    }
    return {};
  }
}

/**
 * Atomically merges an employee's automatic login check-in (`auto_present`, `auto_login`)
 * strictly into their assigned shift document (`/shift_attendances/ATT-YYYYMMDD-{shift}`)
 * without altering any other shift's roster (eliminating cross-shift overlap leakage).
 */
export async function recordAutoLoginCheckInToFirestore(params: {
  docId: string;
  date: string;
  shift: ShiftType;
  entry: ShiftAttendanceEntry;
  actorName: string;
  notesBuilder: (
    counts:
      | number
      | {
          present: number;
          substitute?: number;
          offLeave?: number;
          sickLeave?: number;
          absent?: number;
          unmarked?: number;
        }
  ) => string;
  fallbackRecord: ShiftAttendanceRecord;
  updatedByUserId?: string;
  managerNotification?: HseNotification | null;
}): Promise<{
  result: FirestoreWriteResult;
  record: ShiftAttendanceRecord;
  updatedOtherRecord?: ShiftAttendanceRecord;
  skippedReason?: 'already_recorded_today' | 'roster_locked';
}> {
  if (writeQuotaExhausted) {
    return { result: quotaBlockedResult(), record: params.fallbackRecord };
  }
  if (isAttendanceExcludedEntry(params.entry)) {
    return {
      result: { ok: true, mode: 'collections' },
      record: params.fallbackRecord,
    };
  }

  const canonicalDocId = params.docId;
  const legacyHyphenDocId = `ATT-${params.date}-${params.shift}`;
  unmarkRecordIdsDeletedLocally([canonicalDocId, legacyHyphenDocId]);
  const targetDocRef = doc(
    firestoreDb,
    SHIFT_ATTENDANCES_COLLECTION,
    canonicalDocId
  );
  const legacyDocRef =
    legacyHyphenDocId !== canonicalDocId
      ? doc(firestoreDb, SHIFT_ATTENDANCES_COLLECTION, legacyHyphenDocId)
      : null;
  const nowIso = new Date().toISOString();

  const matchesTargetUser = (e: ShiftAttendanceEntry | undefined | null): boolean =>
    matchesAttendanceEntryUser(e, {
      id: params.entry.userId,
      loginId: params.entry.loginId,
      name: params.entry.userName,
    });

  if (isBrowserOffline()) {
    const offlineFallback = stripUndefinedDeep({
      ...params.fallbackRecord,
      id: canonicalDocId,
      updatedAt: nowIso,
    });
    OfflineQueueService.enqueue(
      'update',
      SHIFT_ATTENDANCES_COLLECTION,
      offlineFallback as unknown as Record<string, unknown>,
      canonicalDocId
    );
    return {
      result: { ok: true, mode: 'offline', queuedOffline: true },
      record: offlineFallback,
    };
  }

  beginInFlightWrite(SHIFT_ATTENDANCES_COLLECTION, canonicalDocId);
  try {
    const txOutcome = await withWriteTimeout(
      runTransaction(firestoreDb, async (tx) => {
        const canonicalSnap = await tx.get(targetDocRef);
        const legacySnap = legacyDocRef ? await tx.get(legacyDocRef) : null;

        let targetExisting: Partial<ShiftAttendanceRecord> | null = null;
        if (canonicalSnap.exists()) {
          targetExisting = {
            ...(canonicalSnap.data() as Partial<ShiftAttendanceRecord>),
            id: canonicalDocId,
          };
        } else if (legacySnap && legacySnap.exists()) {
          targetExisting = {
            ...(legacySnap.data() as Partial<ShiftAttendanceRecord>),
            id: canonicalDocId,
          };
        }

        if (targetExisting && Array.isArray(targetExisting.entries)) {
          const existingUserEntry = targetExisting.entries.find((e) =>
            matchesTargetUser(e)
          );
          if (
            existingUserEntry &&
            isConfirmedAttendanceStatus(existingUserEntry.status)
          ) {
            return {
              record: targetExisting as ShiftAttendanceRecord,
              skippedReason: 'already_recorded_today' as const,
            };
          }
        }

        if (
          targetExisting &&
          targetExisting.locked !== false &&
          (targetExisting.locked === true || Boolean(targetExisting.managerApprovedAt))
        ) {
          return {
            record: targetExisting as ShiftAttendanceRecord,
            skippedReason: 'roster_locked' as const,
          };
        }

        const existingEntries = Array.isArray(targetExisting?.entries)
          ? targetExisting.entries.filter((e) => !matchesTargetUser(e))
          : [];

        const nextEntries: ShiftAttendanceEntry[] = [
          ...existingEntries,
          stripUndefinedDeep(params.entry),
        ];

        const summary = computeAttendanceSummary(nextEntries);

        const nextRecord: ShiftAttendanceRecord = stripUndefinedDeep({
          ...targetExisting,
          id: canonicalDocId,
          date: params.date,
          shift: params.shift,
          supervisorId: targetExisting?.supervisorId || 'system-auto-checkin',
          supervisorName: targetExisting?.supervisorName || 'التحضير الآلي',
          submittedAt: targetExisting?.submittedAt || nowIso,
          updatedAt: nowIso,
          editedById:
            targetExisting?.editedById ||
            params.updatedByUserId ||
            params.entry.userId,
          editedByName: targetExisting?.editedByName || params.actorName,
          editedAt: nowIso,
          notes:
            !targetExisting?.notes ||
            targetExisting.notes.startsWith(
              'تم استلام الوردية وتوزيع الكادر المتواجد'
            )
              ? params.notesBuilder({
                  present: summary.present,
                  substitute: summary.substitute || 0,
                  offLeave:
                    (summary.dayOff || 0) + (summary.officialLeave || 0),
                  sickLeave: summary.sickLeave || 0,
                  absent: summary.absent || 0,
                  unmarked: nextEntries.filter(
                    (e) => resolveCanonicalAttendanceStatus(e) === 'unmarked'
                  ).length,
                })
              : targetExisting.notes,
          entries: nextEntries,
          summary,
        });

        // Strictly single write to the deterministic ATT-YYYYMMDD-{shift} document
        tx.set(targetDocRef, nextRecord as unknown as Record<string, unknown>, {
          merge: true,
        });

        return {
          record: nextRecord,
          updatedOtherRecord: undefined,
          skippedReason: undefined,
        };
      })
    );

    if (txOutcome.skippedReason === 'roster_locked') {
      return {
        result: {
          ok: false,
          mode: 'collections',
          error: 'Shift roster is locked after Safety Manager approval',
        },
        record: txOutcome.record,
        skippedReason: 'roster_locked',
      };
    }

    if (txOutcome.skippedReason === 'already_recorded_today') {
      return {
        result: { ok: true, mode: 'collections' },
        record: txOutcome.record,
        skippedReason: 'already_recorded_today',
      };
    }

    recordSyncedDoc(
      SHIFT_ATTENDANCES_COLLECTION,
      txOutcome.record.id,
      txOutcome.record as unknown as Record<string, unknown>
    );
    void clearStaleShiftAttendanceTombstonesInFirestore([
      canonicalDocId,
      legacyHyphenDocId,
    ]);
    activeStorageMode = 'collections';
    return {
      result: { ok: true, mode: 'collections' },
      record: txOutcome.record,
    };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      return { result: handleWriteError(err), record: params.fallbackRecord };
    }
    const fallbackRes = await saveShiftAttendanceToFirestore(
      params.fallbackRecord,
      undefined,
      params.updatedByUserId
    );
    return { result: fallbackRes, record: params.fallbackRecord };
  } finally {
    endInFlightWrite(SHIFT_ATTENDANCES_COLLECTION, canonicalDocId);
  }
}

/**
 * Permanently deletes an employee's attendance entry from a shift roster document in Firestore
 * via an atomic transaction so real-time `onSnapshot` listeners never restore mistaken check-ins.
 */
export async function deleteShiftAttendanceEntryFromFirestore(params: {
  docId: string;
  userId: string;
  loginId?: string;
  actorId: string;
  actorName: string;
  canUnlock?: boolean;
  notesBuilder: (
    counts:
      | number
      | {
          present: number;
          substitute?: number;
          offLeave?: number;
          sickLeave?: number;
          absent?: number;
          unmarked?: number;
        }
  ) => string;
}): Promise<{
  result: FirestoreWriteResult;
  record?: ShiftAttendanceRecord;
  lockedError?: boolean;
}> {
  if (writeQuotaExhausted) {
    return { result: quotaBlockedResult() };
  }

  const targetDocRef = doc(firestoreDb, SHIFT_ATTENDANCES_COLLECTION, params.docId);
  const nowIso = new Date().toISOString();
  const cleanTargetLogin = (params.loginId || '').trim();

  const matchesTarget = (e: ShiftAttendanceEntry | undefined | null): boolean => {
    if (!e) return false;
    if (e.userId && e.userId === params.userId) return true;
    if (cleanTargetLogin && e.loginId && String(e.loginId).trim() === cleanTargetLogin) {
      return true;
    }
    return false;
  };

  try {
    const txRes = await withWriteTimeout(
      runTransaction(firestoreDb, async (tx) => {
        const snap = await tx.get(targetDocRef);
        if (!snap.exists()) {
          return { record: undefined, lockedError: false };
        }
        const existing = {
          ...(snap.data() as ShiftAttendanceRecord),
          id: snap.id,
        };
        const isLocked =
          existing.locked !== false &&
          (existing.locked === true || Boolean(existing.managerApprovedAt));
        if (isLocked && !params.canUnlock) {
          return { record: existing, lockedError: true };
        }

        const nextEntries = (existing.entries || []).filter(
          (e) => !matchesTarget(e)
        );
        const summary = computeAttendanceSummary(nextEntries);
        const nextUnmarked = nextEntries.filter(
          (e) => resolveCanonicalAttendanceStatus(e) === 'unmarked'
        ).length;
        const nextRecord: ShiftAttendanceRecord = stripUndefinedDeep({
          ...existing,
          id: existing.id,
          entries: nextEntries,
          summary,
          notes:
            !existing.notes ||
            existing.notes.trim().startsWith(
              'تم استلام الوردية وتوزيع الكادر المتواجد'
            )
              ? params.notesBuilder({
                  present: summary.present,
                  substitute: summary.substitute || 0,
                  offLeave:
                    (summary.dayOff || 0) + (summary.officialLeave || 0),
                  sickLeave: summary.sickLeave || 0,
                  absent: summary.absent || 0,
                  unmarked: nextUnmarked,
                })
              : existing.notes,
          editedById: params.actorId,
          editedByName: params.actorName,
          updatedBy: params.actorName,
          editedAt: nowIso,
          updatedAt: nowIso,
        });

        tx.set(targetDocRef, nextRecord as unknown as Record<string, unknown>, {
          merge: false,
        });
        return { record: nextRecord, lockedError: false };
      })
    );

    if (txRes.lockedError) {
      return {
        result: {
          ok: false,
          mode: 'collections',
          error: 'Shift roster is locked after Safety Manager approval',
        },
        record: txRes.record,
        lockedError: true,
      };
    }

    if (txRes.record) {
      recordSyncedDoc(
        SHIFT_ATTENDANCES_COLLECTION,
        txRes.record.id,
        txRes.record as unknown as Record<string, unknown>
      );
    }
    activeStorageMode = 'collections';
    return { result: { ok: true, mode: 'collections' }, record: txRes.record };
  } catch (err) {
    console.warn('Failed to delete shift attendance entry in Firestore:', err);
    return { result: handleWriteError(err) };
  }
}

/**
 * Atomically transfers an employee's attendance entry from `fromShift` to `toShift`
 * on the same operational Makkah date in a single Firestore transaction.
 */
export async function transferShiftAttendanceEntryInFirestore(params: {
  date: string;
  fromShift: ShiftType;
  toShift: ShiftType;
  entry: ShiftAttendanceEntry;
  seedTargetEntries?: ShiftAttendanceEntry[];
  targetShiftFrom: string;
  targetShiftTo: string;
  actorId: string;
  actorName: string;
  canUnlock?: boolean;
  notesBuilder: (
    counts:
      | number
      | {
          present: number;
          substitute?: number;
          offLeave?: number;
          sickLeave?: number;
          absent?: number;
          unmarked?: number;
        }
  ) => string;
}): Promise<{
  result: FirestoreWriteResult;
  sourceRecord?: ShiftAttendanceRecord;
  targetRecord?: ShiftAttendanceRecord;
  lockedError?: boolean;
}> {
  if (writeQuotaExhausted) {
    return { result: quotaBlockedResult() };
  }

  const compactDate = String(params.date || '').trim().replace(/-/g, '');
  const fromDocId = `ATT-${compactDate}-${params.fromShift}`;
  const toDocId = `ATT-${compactDate}-${params.toShift}`;
  unmarkRecordIdsDeletedLocally([
    ...getShiftAttendanceIdVariants(fromDocId),
    ...getShiftAttendanceIdVariants(toDocId),
  ]);
  const fromRef = doc(firestoreDb, SHIFT_ATTENDANCES_COLLECTION, fromDocId);
  const toRef = doc(firestoreDb, SHIFT_ATTENDANCES_COLLECTION, toDocId);
  const nowIso = new Date().toISOString();
  const cleanTargetLogin = (params.entry.loginId || '').trim();

  const matchesTarget = (e: ShiftAttendanceEntry | undefined | null): boolean => {
    if (!e) return false;
    if (e.userId && e.userId === params.entry.userId) return true;
    if (cleanTargetLogin && e.loginId && String(e.loginId).trim() === cleanTargetLogin) {
      return true;
    }
    return false;
  };

  const resolveSummaryNotes = (
    rosterEntries: ShiftAttendanceEntry[],
    rosterSummary: ReturnType<typeof computeAttendanceSummary>,
    existingNotes?: string
  ): string => {
    const cleanExisting = (existingNotes || '').trim();
    if (
      cleanExisting &&
      !cleanExisting.startsWith('تم استلام الوردية وتوزيع الكادر المتواجد')
    ) {
      return cleanExisting;
    }
    const unmarked = rosterEntries.filter(
      (e) => resolveCanonicalAttendanceStatus(e) === 'unmarked'
    ).length;
    return params.notesBuilder({
      present: rosterSummary.present,
      substitute: rosterSummary.substitute || 0,
      offLeave:
        (rosterSummary.dayOff || 0) + (rosterSummary.officialLeave || 0),
      sickLeave: rosterSummary.sickLeave || 0,
      absent: rosterSummary.absent || 0,
      unmarked,
    });
  };

  try {
    const txRes = await withWriteTimeout(
      runTransaction(firestoreDb, async (tx) => {
        const [fromSnap, toSnap] = await Promise.all([
          tx.get(fromRef),
          tx.get(toRef),
        ]);

        const fromExisting = fromSnap.exists()
          ? ({ ...(fromSnap.data() as ShiftAttendanceRecord), id: fromSnap.id } as ShiftAttendanceRecord)
          : null;
        const toExisting = toSnap.exists()
          ? ({ ...(toSnap.data() as ShiftAttendanceRecord), id: toSnap.id } as ShiftAttendanceRecord)
          : null;

        const fromLocked =
          fromExisting &&
          fromExisting.locked !== false &&
          (fromExisting.locked === true || Boolean(fromExisting.managerApprovedAt));
        const toLocked =
          toExisting &&
          toExisting.locked !== false &&
          (toExisting.locked === true || Boolean(toExisting.managerApprovedAt));

        if ((fromLocked || toLocked) && !params.canUnlock) {
          return { lockedError: true };
        }

        let updatedSource: ShiftAttendanceRecord | undefined;
        if (fromExisting) {
          const nextFromEntries = (fromExisting.entries || []).filter(
            (e) => !matchesTarget(e)
          );
          const nextFromSummary = computeAttendanceSummary(nextFromEntries);
          updatedSource = stripUndefinedDeep({
            ...fromExisting,
            id: fromDocId,
            entries: nextFromEntries,
            summary: nextFromSummary,
            notes: resolveSummaryNotes(
              nextFromEntries,
              nextFromSummary,
              fromExisting.notes
            ),
            editedById: params.actorId,
            editedByName: params.actorName,
            updatedBy: params.actorName,
            editedAt: nowIso,
            updatedAt: nowIso,
          });
          tx.set(fromRef, updatedSource as unknown as Record<string, unknown>, {
            merge: false,
          });
        }

        const transferredEntry: ShiftAttendanceEntry = stripUndefinedDeep({
          ...params.entry,
          shiftFrom: params.targetShiftFrom,
          shiftTo: params.targetShiftTo,
          markedById: params.actorId,
          markedByName: params.actorName,
        });

        const baseTargetEntries = toExisting
          ? Array.isArray(toExisting.entries)
            ? toExisting.entries
            : []
          : Array.isArray(params.seedTargetEntries)
            ? params.seedTargetEntries
            : [];
        const existingToEntries = baseTargetEntries.filter(
          (e) => !matchesTarget(e)
        );
        const nextToEntries = [...existingToEntries, transferredEntry];
        const nextToSummary = computeAttendanceSummary(nextToEntries);

        const updatedTarget: ShiftAttendanceRecord = stripUndefinedDeep({
          ...toExisting,
          id: toDocId,
          date: params.date,
          shift: params.toShift,
          supervisorId: toExisting?.supervisorId || params.actorId,
          supervisorName: toExisting?.supervisorName || params.actorName,
          submittedAt: toExisting?.submittedAt || nowIso,
          updatedAt: nowIso,
          editedById: params.actorId,
          editedByName: params.actorName,
          updatedBy: params.actorName,
          editedAt: nowIso,
          notes: resolveSummaryNotes(
            nextToEntries,
            nextToSummary,
            toExisting?.notes
          ),
          entries: nextToEntries,
          summary: nextToSummary,
        });

        tx.set(toRef, updatedTarget as unknown as Record<string, unknown>, {
          merge: false,
        });

        return {
          sourceRecord: updatedSource,
          targetRecord: updatedTarget,
          lockedError: false,
        };
      })
    );

    if (txRes.lockedError) {
      return {
        result: {
          ok: false,
          mode: 'collections',
          error: 'One of the shift rosters is locked after Safety Manager approval',
        },
        lockedError: true,
      };
    }

    if (txRes.sourceRecord) {
      recordSyncedDoc(
        SHIFT_ATTENDANCES_COLLECTION,
        txRes.sourceRecord.id,
        txRes.sourceRecord as unknown as Record<string, unknown>
      );
    }
    if (txRes.targetRecord) {
      recordSyncedDoc(
        SHIFT_ATTENDANCES_COLLECTION,
        txRes.targetRecord.id,
        txRes.targetRecord as unknown as Record<string, unknown>
      );
    }
    activeStorageMode = 'collections';
    return {
      result: { ok: true, mode: 'collections' },
      sourceRecord: txRes.sourceRecord,
      targetRecord: txRes.targetRecord,
    };
  } catch (err) {
    console.warn('Failed to transfer shift attendance entry in Firestore:', err);
    return { result: handleWriteError(err) };
  }
}

/**
 * Real-time listener on `/performance_alerts` so Manager-issued disciplinary notices,
 * automated monthly non-compliance alerts, and employee acknowledgements sync instantaneously.
 */
/**
 * One-time quota-safe reader for `/performance_alerts` (replaces permanent onSnapshot).
 * When scoped to an isolated employee, queries ONLY alerts targeting that employee.
 */
export async function loadPerformanceAlertsFromFirestore(
  scope?: EmployeeQueryScope,
  options?: { forceRefresh?: boolean }
): Promise<PerformanceAlert[]> {
  const cacheKey = buildReadCacheKey(PERFORMANCE_ALERTS_COLLECTION, scope);
  return runCachedCollectionRead<PerformanceAlert[]>(
    cacheKey,
    async () => {
      try {
        const isolatedUser =
          scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;

        if (isolatedUser) {
          const byId = new Map<string, PerformanceAlert>();
          const queries = [];
          if (isolatedUser.id) {
            queries.push(
              getDocsOrderedWithFallback(
                collection(firestoreDb, PERFORMANCE_ALERTS_COLLECTION),
                [where('targetUserId', '==', isolatedUser.id)],
                'issuedAt',
                MAX_PERFORMANCE_ALERTS_DOCS
              )
            );
          }
          if (isolatedUser.loginId) {
            queries.push(
              getDocsOrderedWithFallback(
                collection(firestoreDb, PERFORMANCE_ALERTS_COLLECTION),
                [where('targetLoginId', '==', isolatedUser.loginId)],
                'issuedAt',
                MAX_PERFORMANCE_ALERTS_DOCS
              )
            );
          }
          const snaps = await Promise.all(queries);
          for (const s of snaps) {
            for (const d of s.docs) {
              const item = {
                ...(d.data() as PerformanceAlert),
                id: d.id,
              };
              if (
                !isRecordDeleted(item) &&
                matchesEmployeeIdentifier(
                  [item.targetUserId, item.targetLoginId],
                  isolatedUser
                )
              ) {
                byId.set(item.id, item);
              }
            }
          }
          const sanitized = sanitizePerformanceAlerts(Array.from(byId.values()));
          recordSyncedCollection(PERFORMANCE_ALERTS_COLLECTION, sanitized);
          return sanitized;
        }

        let snap;
        try {
          snap = await getDocs(
            query(
              collection(firestoreDb, PERFORMANCE_ALERTS_COLLECTION),
              orderBy('issuedAt', 'desc'),
              limit(MAX_PERFORMANCE_ALERTS_DOCS)
            )
          );
        } catch (orderedErr) {
          if (
            isQuotaExceededError(orderedErr) ||
            isPermissionDeniedError(orderedErr)
          ) {
            throw orderedErr;
          }
          snap = await getDocs(
            query(
              collection(firestoreDb, PERFORMANCE_ALERTS_COLLECTION),
              limit(MAX_PERFORMANCE_ALERTS_DOCS)
            )
          );
        }
        const raw = snap.docs
          .map((d) => ({
            ...(d.data() as PerformanceAlert),
            id: d.id,
          }))
          .filter((al) => !isRecordDeletedInFlight(al));
        const sanitized = sanitizePerformanceAlerts(raw);
        recordSyncedCollection(PERFORMANCE_ALERTS_COLLECTION, sanitized);
        return sanitized;
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
        }
        logFirestoreError(
          err,
          OperationType.LIST,
          PERFORMANCE_ALERTS_COLLECTION
        );
        throw err;
      }
    },
    Boolean(options?.forceRefresh)
  );
}

export function subscribeToPerformanceAlerts(
  onUpdate: (alerts: PerformanceAlert[]) => void,
  onError?: (err: unknown) => void,
  scope?: EmployeeQueryScope
): () => void {
  const isolatedUser =
    scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;

  if (isolatedUser) {
    let stopped = false;
    const buckets = new Map<string, PerformanceAlert[]>();
    const unsubs: Array<() => void> = [];

    const emitMerged = () => {
      if (stopped) return;
      const byId = new Map<string, PerformanceAlert>();
      for (const list of buckets.values()) {
        for (const item of list) {
          if (
            matchesEmployeeIdentifier(
              [item.targetUserId, item.targetLoginId],
              isolatedUser
            )
          ) {
            byId.set(item.id, item);
          }
        }
      }
      const sanitized = sanitizePerformanceAlerts(Array.from(byId.values()));
      recordSyncedCollection(PERFORMANCE_ALERTS_COLLECTION, sanitized);
      onUpdate(sanitized);
    };

    if (isolatedUser.id) {
      unsubs.push(
        subscribeOrderedWithFallback(
          collection(firestoreDb, PERFORMANCE_ALERTS_COLLECTION),
          [where('targetUserId', '==', isolatedUser.id)],
          'issuedAt',
          MAX_PERFORMANCE_ALERTS_DOCS,
          (snap) => {
            if (stopped) return;
            buckets.set(
              'id',
              snap.docs
                .map((d) => ({ ...(d.data() as PerformanceAlert), id: d.id }))
                .filter((al) => !isRecordDeletedInFlight(al))
            );
            emitMerged();
          },
          (err) => {
            if (stopped) return;
            if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
            onError?.(err);
          }
        )
      );
    }
    if (isolatedUser.loginId) {
      unsubs.push(
        subscribeOrderedWithFallback(
          collection(firestoreDb, PERFORMANCE_ALERTS_COLLECTION),
          [where('targetLoginId', '==', isolatedUser.loginId)],
          'issuedAt',
          MAX_PERFORMANCE_ALERTS_DOCS,
          (snap) => {
            if (stopped) return;
            buckets.set(
              'loginId',
              snap.docs
                .map((d) => ({ ...(d.data() as PerformanceAlert), id: d.id }))
                .filter((al) => !isRecordDeletedInFlight(al))
            );
            emitMerged();
          },
          (err) => {
            if (stopped) return;
            if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
            onError?.(err);
          }
        )
      );
    }
    if (unsubs.length === 0) onUpdate([]);
    return () => {
      stopped = true;
      unsubs.forEach((u) => u());
    };
  }

  let activeUnsub: (() => void) | null = null;
  let stopped = false;

  const attach = (useOrdered: boolean) => {
    const q = useOrdered
      ? query(
          collection(firestoreDb, PERFORMANCE_ALERTS_COLLECTION),
          orderBy('issuedAt', 'desc'),
          limit(MAX_PERFORMANCE_ALERTS_DOCS)
        )
      : query(
          collection(firestoreDb, PERFORMANCE_ALERTS_COLLECTION),
          limit(MAX_PERFORMANCE_ALERTS_DOCS)
        );
    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (stopped) return;
        const raw = snap.docs
          .map((d) => ({
            ...(d.data() as PerformanceAlert),
            id: d.id,
          }))
          .filter((al) => !isRecordDeletedInFlight(al));
        const sanitized = sanitizePerformanceAlerts(raw);
        recordSyncedCollection(PERFORMANCE_ALERTS_COLLECTION, sanitized);
        onUpdate(sanitized);
      },
      (err) => {
        if (stopped) return;
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          onError?.(err);
          return;
        }
        if (isPermissionDeniedError(err)) {
          logFirestoreError(err, OperationType.LIST, PERFORMANCE_ALERTS_COLLECTION);
          onError?.(err);
          return;
        }
        if (useOrdered) {
          activeUnsub?.();
          attach(false);
          return;
        }
        onError?.(err);
      }
    );
  };

  attach(true);
  return () => {
    stopped = true;
    activeUnsub?.();
  };
}

/**
 * Saves or updates an official Performance / Compliance Alert in `/performance_alerts/{alertId}`.
 */
export async function savePerformanceAlertToFirestore(
  alert: PerformanceAlert
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    const clean = stripUndefinedDeep({
      ...alert,
      updatedAt: alert.updatedAt || new Date().toISOString(),
    });
    await commitSingleSet(
      PERFORMANCE_ALERTS_COLLECTION,
      clean.id,
      clean as unknown as Record<string, unknown>
    );
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to save performance alert to Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Logs an employee's mandatory acknowledgement timestamp on a Performance Alert in Firestore.
 */
export async function acknowledgePerformanceAlertInFirestore(params: {
  alertId: string;
  acknowledgedById: string;
  acknowledgedByName: string;
  acknowledgedAt: string;
}): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    const patch = stripUndefinedDeep({
      acknowledgedAt: params.acknowledgedAt,
      acknowledgedById: params.acknowledgedById,
      acknowledgedByName: params.acknowledgedByName,
      updatedAt: params.acknowledgedAt,
    });
    await commitSingleUpdate(PERFORMANCE_ALERTS_COLLECTION, params.alertId, patch);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to acknowledge performance alert in Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Permanently deletes a Performance Alert from `/performance_alerts/{alertId}` (Super Admin / Safety Manager only).
 */
export async function deletePerformanceAlertFromFirestore(
  alertId: string
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await commitSingleDelete(PERFORMANCE_ALERTS_COLLECTION, alertId);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to delete performance alert from Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Loads Administrative Violation Minutes from `/admin_minutes`.
 * When scoped to an isolated employee, queries ONLY violation minutes belonging to that employee.
 */
export async function loadAdminMinutesFromFirestore(
  scope?: EmployeeQueryScope,
  options?: { forceRefresh?: boolean }
): Promise<AdminViolationMinute[]> {
  const cacheKey = buildReadCacheKey(ADMIN_MINUTES_COLLECTION, scope);
  return runCachedCollectionRead<AdminViolationMinute[]>(
    cacheKey,
    async () => {
      try {
        const isolatedUser =
          scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;

        if (isolatedUser) {
          const byId = new Map<string, AdminViolationMinute>();
          const queries = [];
          if (isolatedUser.id) {
            queries.push(
              getDocsOrderedWithFallback(
                collection(firestoreDb, ADMIN_MINUTES_COLLECTION),
                [where('employeeId', '==', isolatedUser.id)],
                'createdAt',
                MAX_ADMIN_MINUTES_DOCS
              )
            );
          }
          if (isolatedUser.loginId) {
            queries.push(
              getDocsOrderedWithFallback(
                collection(firestoreDb, ADMIN_MINUTES_COLLECTION),
                [where('employeeLoginId', '==', isolatedUser.loginId)],
                'createdAt',
                MAX_ADMIN_MINUTES_DOCS
              )
            );
          }
          const snaps = await Promise.all(queries);
          for (const s of snaps) {
            for (const d of s.docs) {
              const item = {
                ...(d.data() as AdminViolationMinute),
                id: d.id,
              };
              if (
                !isRecordDeleted(item) &&
                matchesEmployeeIdentifier(
                  [item.employeeId, item.employeeLoginId],
                  isolatedUser
                )
              ) {
                byId.set(item.id, item);
              }
            }
          }
          const sanitized = sanitizeAdminMinutes(Array.from(byId.values()));
          recordSyncedCollection(ADMIN_MINUTES_COLLECTION, sanitized);
          return sanitized;
        }

        let snap;
        try {
          snap = await getDocs(
            query(
              collection(firestoreDb, ADMIN_MINUTES_COLLECTION),
              orderBy('createdAt', 'desc'),
              limit(MAX_ADMIN_MINUTES_DOCS)
            )
          );
        } catch (orderedErr) {
          if (
            isQuotaExceededError(orderedErr) ||
            isPermissionDeniedError(orderedErr)
          ) {
            throw orderedErr;
          }
          snap = await getDocs(
            query(
              collection(firestoreDb, ADMIN_MINUTES_COLLECTION),
              limit(MAX_ADMIN_MINUTES_DOCS)
            )
          );
        }
        const raw = snap.docs
          .map((d) => ({
            ...(d.data() as AdminViolationMinute),
            id: d.id,
          }))
          .filter((m) => !isRecordDeletedInFlight(m));
        const sanitized = sanitizeAdminMinutes(raw);
        recordSyncedCollection(ADMIN_MINUTES_COLLECTION, sanitized);
        return sanitized;
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
        }
        logFirestoreError(err, OperationType.LIST, ADMIN_MINUTES_COLLECTION);
        throw err;
      }
    },
    Boolean(options?.forceRefresh)
  );
}

/**
 * Quota-safe bounded real-time listener on Cloud Firestore `admin_minutes` collection.
 * When scoped to an isolated employee, queries ONLY violation minutes belonging to that employee.
 */
export function subscribeToAdminMinutes(
  onUpdate: (minutes: AdminViolationMinute[]) => void,
  onError?: (err: unknown) => void,
  scope?: EmployeeQueryScope
): () => void {
  const isolatedUser =
    scope && isIsolatedEmployeeRole(scope.user) ? scope.user : null;

  if (isolatedUser) {
    let stopped = false;
    const buckets = new Map<string, AdminViolationMinute[]>();
    const unsubs: Array<() => void> = [];

    const emitMerged = () => {
      if (stopped) return;
      const byId = new Map<string, AdminViolationMinute>();
      for (const list of buckets.values()) {
        for (const item of list) {
          if (
            matchesEmployeeIdentifier(
              [item.employeeId, item.employeeLoginId],
              isolatedUser
            )
          ) {
            byId.set(item.id, item);
          }
        }
      }
      const sanitized = sanitizeAdminMinutes(Array.from(byId.values()));
      recordSyncedCollection(ADMIN_MINUTES_COLLECTION, sanitized);
      onUpdate(sanitized);
    };

    if (isolatedUser.id) {
      unsubs.push(
        subscribeOrderedWithFallback(
          collection(firestoreDb, ADMIN_MINUTES_COLLECTION),
          [where('employeeId', '==', isolatedUser.id)],
          'createdAt',
          MAX_ADMIN_MINUTES_DOCS,
          (snap) => {
            if (stopped) return;
            buckets.set(
              'id',
              snap.docs
                .map((d) => ({ ...(d.data() as AdminViolationMinute), id: d.id }))
                .filter((m) => !isRecordDeletedInFlight(m))
            );
            emitMerged();
          },
          (err) => {
            if (stopped) return;
            if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
            onError?.(err);
          }
        )
      );
    }
    if (isolatedUser.loginId) {
      unsubs.push(
        subscribeOrderedWithFallback(
          collection(firestoreDb, ADMIN_MINUTES_COLLECTION),
          [where('employeeLoginId', '==', isolatedUser.loginId)],
          'createdAt',
          MAX_ADMIN_MINUTES_DOCS,
          (snap) => {
            if (stopped) return;
            buckets.set(
              'loginId',
              snap.docs
                .map((d) => ({ ...(d.data() as AdminViolationMinute), id: d.id }))
                .filter((m) => !isRecordDeletedInFlight(m))
            );
            emitMerged();
          },
          (err) => {
            if (stopped) return;
            if (isQuotaExceededError(err)) setWriteQuotaExhausted(true);
            onError?.(err);
          }
        )
      );
    }
    if (unsubs.length === 0) onUpdate([]);
    return () => {
      stopped = true;
      unsubs.forEach((u) => u());
    };
  }

  let activeUnsub: (() => void) | null = null;
  let stopped = false;

  const attach = (useOrdered: boolean) => {
    const q = useOrdered
      ? query(
          collection(firestoreDb, ADMIN_MINUTES_COLLECTION),
          orderBy('createdAt', 'desc'),
          limit(MAX_ADMIN_MINUTES_DOCS)
        )
      : query(
          collection(firestoreDb, ADMIN_MINUTES_COLLECTION),
          limit(MAX_ADMIN_MINUTES_DOCS)
        );
    activeUnsub = onSnapshot(
      q,
      (snap) => {
        if (stopped) return;
        const raw = snap.docs
          .map((d) => ({
            ...(d.data() as AdminViolationMinute),
            id: d.id,
          }))
          .filter((m) => !isRecordDeletedInFlight(m));
        const sanitized = sanitizeAdminMinutes(raw);
        recordSyncedCollection(ADMIN_MINUTES_COLLECTION, sanitized);
        onUpdate(sanitized);
      },
      (err) => {
        if (stopped) return;
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
          onError?.(err);
          return;
        }
        if (isPermissionDeniedError(err)) {
          logFirestoreError(err, OperationType.LIST, ADMIN_MINUTES_COLLECTION);
          onError?.(err);
          return;
        }
        if (useOrdered) {
          activeUnsub?.();
          attach(false);
          return;
        }
        onError?.(err);
      }
    );
  };

  attach(true);
  return () => {
    stopped = true;
    activeUnsub?.();
  };
}

async function prepareAdminMinuteMedia(
  minute: AdminViolationMinute
): Promise<AdminViolationMinute> {
  const next = { ...minute };
  if (next.employeeSignature && !isStorageDownloadUrl(next.employeeSignature)) {
    next.employeeSignature = await uploadImageToStorage(
      next.employeeSignature,
      `admin_minutes/${minute.id}/employee_signature`,
      true
    );
  }
  if (next.supervisorSignature && !isStorageDownloadUrl(next.supervisorSignature)) {
    next.supervisorSignature = await uploadImageToStorage(
      next.supervisorSignature,
      `admin_minutes/${minute.id}/supervisor_signature`,
      true
    );
  }
  if (next.managerSignature && !isStorageDownloadUrl(next.managerSignature)) {
    next.managerSignature = await uploadImageToStorage(
      next.managerSignature,
      `admin_minutes/${minute.id}/manager_signature`,
      true
    );
  }
  return next;
}

/**
 * Creates or updates an Administrative Violation Minute in `/admin_minutes/{minuteId}`.
 */
export async function saveAdminMinuteToFirestore(
  minute: AdminViolationMinute
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    const withMedia = await prepareAdminMinuteMedia(minute);
    const clean = stripUndefinedDeep({
      ...withMedia,
      updatedAt: withMedia.updatedAt || new Date().toISOString(),
    });
    await commitSingleSet(
      ADMIN_MINUTES_COLLECTION,
      clean.id,
      clean as unknown as Record<string, unknown>
    );
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to save admin minute to Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Soft-voids an approved Administrative Violation Minute (`سجل ملغى`) instead of hard deletion.
 * Restricted strictly to Safety Manager (`3569`) and Technical Support (`0000`) after server-side PIN verification.
 */
export async function voidAdminMinuteInFirestore(params: {
  minuteId: string;
  cancelledById: string;
  cancelledByName: string;
  cancellationReason: string;
  cancelledAt: string;
}): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    const patch = stripUndefinedDeep({
      status: 'cancelled' as WorkflowStatus,
      approvalStage: 'cancelled',
      locked: true,
      cancelledAt: params.cancelledAt,
      cancelledById: params.cancelledById,
      cancelledByName: params.cancelledByName,
      cancellationReason: params.cancellationReason,
      updatedAt: params.cancelledAt,
    });
    await commitSingleUpdate(ADMIN_MINUTES_COLLECTION, params.minuteId, patch);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to void admin minute in Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Soft-voids an approved HSE Report (`سجل ملغى`) in `/reports/{reportId}`.
 * Preserves the audit trail in the Archive while excluding it from performance and KPI metrics.
 */
export async function voidReportInFirestore(params: {
  reportId: string;
  cancelledById: string;
  cancelledByName: string;
  cancellationReason: string;
  cancelledAt: string;
}): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    const patch = stripUndefinedDeep({
      status: 'cancelled' as WorkflowStatus,
      locked: true,
      cancelledAt: params.cancelledAt,
      cancelledById: params.cancelledById,
      cancelledByName: params.cancelledByName,
      cancellationReason: params.cancellationReason,
      updatedAt: params.cancelledAt,
    });
    await commitSingleUpdate(REPORTS_COLLECTION, params.reportId, patch);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to void report in Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Soft-voids an approved Supervisor Daily Report (`سجل ملغى`) in `/supervisor_daily_reports/{reportId}`.
 */
export async function voidSupervisorDailyReportInFirestore(params: {
  reportId: string;
  cancelledById: string;
  cancelledByName: string;
  cancellationReason: string;
  cancelledAt: string;
}): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    const patch = stripUndefinedDeep({
      status: 'cancelled' as WorkflowStatus,
      locked: true,
      cancelledAt: params.cancelledAt,
      cancelledById: params.cancelledById,
      cancelledByName: params.cancelledByName,
      cancellationReason: params.cancellationReason,
      updatedAt: params.cancelledAt,
    });
    await commitSingleUpdate(
      SUPERVISOR_DAILY_REPORTS_COLLECTION,
      params.reportId,
      patch
    );
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to void supervisor daily report in Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Dedicated real-time listener on `/system/daily_inspection_axes` so changes made
 * exclusively by Technical Support (`0000`) propagate live to all staff & supervisors.
 * Auto-initializes with the 8 default axes if the document is missing or empty.
 */
/**
 * One-time quota-safe reader for `/system/daily_inspection_axes` (replaces permanent onSnapshot).
 */
export async function loadDailyInspectionAxesFromFirestore(): Promise<
  DailyInspectionAxis[]
> {
  const defaults = DEFAULT_DAILY_INSPECTION_AXES.map((a, idx) => ({
    ...a,
    order: idx,
  }));
  try {
    const snap = await getDoc(
      doc(firestoreDb, SYSTEM_COLLECTION, DAILY_AXES_DOC)
    );
    const data = snap.exists() ? (snap.data() as DocumentData) : null;
    if (data && Array.isArray(data.axes) && data.axes.length > 0) {
      return sanitizeDailyInspectionAxes(data.axes);
    }
    return defaults;
  } catch (err) {
    if (isQuotaExceededError(err)) {
      setWriteQuotaExhausted(true);
    }
    return defaults;
  }
}

export function subscribeToDailyInspectionAxes(
  onUpdate: (axes: DailyInspectionAxis[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const axesRef = doc(firestoreDb, SYSTEM_COLLECTION, DAILY_AXES_DOC);

  return onSnapshot(
    axesRef,
    (snap) => {
      const data = snap.exists() ? (snap.data() as DocumentData) : null;
      if (data && Array.isArray(data.axes) && data.axes.length > 0) {
        onUpdate(sanitizeDailyInspectionAxes(data.axes));
        return;
      }
      const defaults = DEFAULT_DAILY_INSPECTION_AXES.map((a, idx) => ({
        ...a,
        order: idx,
      }));
      onUpdate(defaults);
    },
    (err) => {
      if (isQuotaExceededError(err)) {
        setWriteQuotaExhausted(true);
      }
      onError?.(err);
    }
  );
}

/**
 * Saves updated Daily HSE Report Inspection Axes (`محاور الفحص`) directly to
 * `/system/daily_inspection_axes` (restricted in UI strictly to Technical Support `0000`).
 */
export async function saveDailyInspectionAxesToFirestore(
  axes: DailyInspectionAxis[],
  updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  const cleaned = sanitizeDailyInspectionAxes(axes);
  try {
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, DAILY_AXES_DOC),
        stripUndefinedDeep({
          axes: cleaned,
          updatedAt: new Date().toISOString(),
          updatedBy: updatedByUserId || 'core-sup-0000',
        }),
        { merge: true }
      )
    );
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to save dailyInspectionAxes to Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Saves updated quick-select Location / Zone (`hotelAreas`) list directly to `/system/settings`
 * so changes propagate live via `onSnapshot` to every user.
 */
export async function saveHotelAreasToFirestore(
  areas: HotelAreaOption[],
  updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  const cleaned = sanitizeHotelAreas(areas);
  const nowIso = new Date().toISOString();
  try {
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
        stripUndefinedDeep({
          hotelAreas: cleaned,
          migratedFromLegacy: true,
          updatedAt: nowIso,
          updatedBy: updatedByUserId || 'core-sup-0000',
        }),
        { merge: true }
      )
    );
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to save hotelAreas to Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Saves Support-managed Daily Inspection checklist items (`بنود الفحص اليومي المعتمدة`)
 * and Field Report choice chips (`تقرير / بلاغ ميداني`) to `/system/settings` so updates
 * sync immediately across all staff phones and desktop browsers via `onSnapshot`.
 */
export async function saveReportBuilderConfigToFirestore(
  config: ReportBuilderConfig,
  updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  const nowIso = new Date().toISOString();
  const cleaned: ReportBuilderConfig = {
    ...sanitizeReportBuilderConfig(config),
    updatedAt: nowIso,
    updatedBy: updatedByUserId || 'core-sup-0000',
  };
  saveCachedReportBuilderConfig(cleaned);
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
        stripUndefinedDeep({
          reportBuilderConfig: cleaned,
          dailyChecklistItems: cleaned.dailyChecklistItems,
          updatedAt: nowIso,
          updatedBy: updatedByUserId || 'core-sup-0000',
        }),
        { merge: true }
      )
    );
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to save reportBuilderConfig to Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Saves Technical Support-managed Floor & Zone Inspection templates and checklist items
 * (`جولات تفتيش الطوابق والمناطق`) to `/system/settings` so updates sync immediately
 * across all staff phones and desktop browsers via `onSnapshot`.
 */
export async function saveInspectionTemplatesConfigToFirestore(
  config: InspectionTemplatesConfig,
  updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  const nowIso = new Date().toISOString();
  const cleaned: InspectionTemplatesConfig = {
    ...sanitizeInspectionTemplatesConfig(config),
    updatedAt: nowIso,
    updatedBy: updatedByUserId || 'core-sup-0000',
  };
  saveCachedInspectionTemplatesConfig(cleaned);
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
        stripUndefinedDeep({
          inspectionTemplatesConfig: cleaned,
          updatedAt: nowIso,
          updatedBy: updatedByUserId || 'core-sup-0000',
        }),
        { merge: true }
      )
    );
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to save inspectionTemplatesConfig to Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Saves Technical Support-managed Medical & Emergency Case Categories and Specific Conditions
 * (`تصنيف الحالة الإسعافية` + `نوع الحالة الدقيقة`) to `/system/settings` so updates sync
 * immediately across all staff devices via `onSnapshot`.
 */
export async function saveMedicalCaseTypesConfigToFirestore(
  config: MedicalCaseTypesConfig,
  updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  const nowIso = new Date().toISOString();
  const cleaned: MedicalCaseTypesConfig = {
    ...sanitizeMedicalCaseTypesConfig(config),
    updatedAt: nowIso,
    updatedBy: updatedByUserId || 'core-sup-0000',
  };
  saveCachedMedicalCaseTypesConfig(cleaned);
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
        stripUndefinedDeep({
          medicalCaseTypesConfig: cleaned,
          updatedAt: nowIso,
          updatedBy: updatedByUserId || 'core-sup-0000',
        }),
        { merge: true }
      )
    );
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to save medicalCaseTypesConfig to Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * One-time lightweight read (getDoc, zero background listeners) of Support-managed
 * dropdown options (`dropdownOptionsConfig`) from `/system/settings`.
 */
export async function loadDropdownOptionsConfigFromFirestore(): Promise<DropdownOptionsConfig | null> {
  try {
    const snap = await getDoc(doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC));
    if (!snap.exists()) return null;
    const data = snap.data() as DocumentData;
    if (!data.dropdownOptionsConfig && !data.medicalCaseTypesConfig) {
      return null;
    }
    const sanitized = sanitizeDropdownOptionsConfig(
      data.dropdownOptionsConfig,
      data.medicalCaseTypesConfig
    );
    saveCachedDropdownOptionsConfig(sanitized);
    saveCachedMedicalCaseTypesConfig(sanitized.medicalCaseTypesConfig);
    return sanitized;
  } catch (err) {
    console.warn('Failed to load dropdownOptionsConfig from Firestore:', err);
    return null;
  }
}

/**
 * Saves Support (0000)-managed dropdown options (medical sub-types, investigation
 * facility types, and responsible hotel departments) in ONE single Firestore write
 * to `/system/settings` when Support explicitly clicks "حفظ التعديلات".
 */
export async function saveDropdownOptionsConfigToFirestore(
  config: DropdownOptionsConfig,
  updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  const nowIso = new Date().toISOString();
  const baseCleaned = sanitizeDropdownOptionsConfig(config);
  const cleanedMedical = {
    ...baseCleaned.medicalCaseTypesConfig,
    updatedAt: nowIso,
    updatedBy: updatedByUserId || 'core-sup-0000',
  };
  const cleaned: DropdownOptionsConfig = {
    ...baseCleaned,
    medicalCaseTypesConfig: cleanedMedical,
    updatedAt: nowIso,
    updatedBy: updatedByUserId || 'core-sup-0000',
  };
  saveCachedDropdownOptionsConfig(cleaned);
  saveCachedMedicalCaseTypesConfig(cleanedMedical);
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
        stripUndefinedDeep({
          dropdownOptionsConfig: cleaned,
          medicalCaseTypesConfig: cleanedMedical,
          updatedAt: nowIso,
          updatedBy: updatedByUserId || 'core-sup-0000',
        }),
        { merge: true }
      )
    );
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to save dropdownOptionsConfig to Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Saves configurable Attendance-Driven Fair Auto-Task settings (e.g. monthly ceiling,
 * default 22 auto-tasks/month) to `/system/settings` for Safety Manager & Technical Support (`0000`).
 */
export async function saveAutoTaskConfigToFirestore(
  config: AutoTaskConfig,
  updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  const nowIso = new Date().toISOString();
  const cleaned: AutoTaskConfig = {
    ...sanitizeAutoTaskConfig(config),
    updatedAt: nowIso,
    updatedBy: updatedByUserId || 'core-mgr-3569',
  };
  saveCachedAutoTaskConfig(cleaned);
  if (writeQuotaExhausted) return quotaBlockedResult();
  try {
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
        stripUndefinedDeep({
          autoTaskConfig: cleaned,
          updatedAt: nowIso,
          updatedBy: updatedByUserId || 'core-mgr-3569',
        }),
        { merge: true }
      )
    );
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.warn('Failed to save autoTaskConfig to Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Permanently hard-deletes all Firestore notification documents linked to a deleted operational record
 * (matching `reportId`, `medicalCaseId`, or any title/body reference to `targetRecordId` or `extraTokens`).
 */
export async function deleteLinkedNotificationsFromFirestore(
  targetRecordId: string,
  knownNotifications: HseNotification[] = [],
  extraTokens: string[] = []
): Promise<{ deletedIds: string[]; result: FirestoreWriteResult }> {
  const tokens = Array.from(
    new Set(
      [targetRecordId, ...extraTokens]
        .map((t) => normalizeInput(t))
        .filter(Boolean)
    )
  );
  if (tokens.length === 0) {
    return { deletedIds: [], result: { ok: true, mode: activeStorageMode } };
  }

  const matchesAnyToken = (n: Partial<HseNotification>): boolean => {
    for (const tok of tokens) {
      if (
        n.reportId === tok ||
        n.medicalCaseId === tok ||
        n.performanceAlertId === tok ||
        (n.titleAr && n.titleAr.includes(tok)) ||
        (n.titleEn && n.titleEn.includes(tok)) ||
        (n.bodyAr && n.bodyAr.includes(tok)) ||
        (n.bodyEn && n.bodyEn.includes(tok))
      ) {
        return true;
      }
    }
    return false;
  };

  const matchedIds = new Set<string>();
  for (const n of knownNotifications) {
    if (matchesAnyToken(n)) {
      matchedIds.add(n.id);
    }
  }

  if (writeQuotaExhausted) {
    const ids = Array.from(matchedIds);
    if (ids.length > 0) markNotificationIdsDeleted(ids);
    return { deletedIds: ids, result: quotaBlockedResult() };
  }

  try {
    const querySnaps = await Promise.all([
      ...tokens.flatMap((tok) => [
        getDocs(
          query(
            collection(firestoreDb, NOTIFICATIONS_COLLECTION),
            where('reportId', '==', tok),
            limit(50)
          )
        ).catch(() => null),
        getDocs(
          query(
            collection(firestoreDb, NOTIFICATIONS_COLLECTION),
            where('medicalCaseId', '==', tok),
            limit(50)
          )
        ).catch(() => null),
        getDocs(
          query(
            collection(firestoreDb, NOTIFICATIONS_COLLECTION),
            where('performanceAlertId', '==', tok),
            limit(50)
          )
        ).catch(() => null),
      ]),
      getDocs(
        query(
          collection(firestoreDb, NOTIFICATIONS_COLLECTION),
          limit(MAX_NOTIFICATIONS_DOCS)
        )
      ).catch(() => null),
    ]);

    const recentSnap = querySnaps[querySnaps.length - 1];
    for (let i = 0; i < querySnaps.length - 1; i += 1) {
      const snap = querySnaps[i];
      if (snap) {
        snap.docs.forEach((d) => matchedIds.add(d.id));
      }
    }
    if (recentSnap) {
      for (const d of recentSnap.docs) {
        if (matchesAnyToken(d.data() as Partial<HseNotification>)) {
          matchedIds.add(d.id);
        }
      }
    }

    const idsToDelete = Array.from(matchedIds);
    if (idsToDelete.length > 0) {
      markNotificationIdsDeleted(idsToDelete);
      for (let i = 0; i < idsToDelete.length; i += MAX_BATCH_OPS) {
        const chunk = idsToDelete.slice(i, i + MAX_BATCH_OPS);
        const batch = writeBatch(firestoreDb);
        for (const id of chunk) {
          batch.delete(doc(firestoreDb, NOTIFICATIONS_COLLECTION, id));
        }
        await withWriteTimeout(batch.commit());
        for (const id of chunk) {
          syncedDocHashes.delete(docCacheKey(NOTIFICATIONS_COLLECTION, id));
          markedReadNotifIds.delete(id);
        }
      }
    }

    return {
      deletedIds: idsToDelete,
      result: { ok: true, mode: 'collections' },
    };
  } catch (err) {
    console.warn('Failed to purge linked notifications:', err);
    const ids = Array.from(matchedIds);
    if (ids.length > 0) markNotificationIdsDeleted(ids);
    return { deletedIds: ids, result: handleWriteError(err) };
  }
}

/**
 * Saves a single employee account immediately and directly to Cloud Firestore `/users/{userId}`.
 * If this employee's loginId was previously tombstoned as deleted, removes it from deletedUserIds.
 */
export async function saveSingleUserToFirestore(
  user: UserAccount,
  fallbackFullState?: HseState,
  updatedByUserId?: string,
  previouslyDeletedIds?: string[]
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  const payload = serializeUserDoc(user);
  try {
    await withWriteTimeout(
      setDoc(doc(firestoreDb, USERS_COLLECTION, user.id), payload, {
        merge: true,
      })
    );
    recordSyncedDoc(USERS_COLLECTION, user.id, payload);

    // If re-creating an employee with a previously deleted badge/loginId, clear its tombstone
    if (previouslyDeletedIds && previouslyDeletedIds.length > 0) {
      const deletedSet = buildDeletedUserSet([
        ...previouslyDeletedIds,
        ...loadLocalDeletedBadges(),
      ]);
      if (isUserDeleted(user, deletedSet)) {
        const cleanLogin = normalizeInput(user.loginId);
        const toClear = Array.from(
          new Set([user.id, cleanLogin, cleanLogin.toLowerCase()].filter(Boolean))
        );
        if (toClear.length > 0) {
          removeLocalDeletedBadges(toClear);
          await Promise.all([
            withWriteTimeout(
              setDoc(
                doc(firestoreDb, SYSTEM_COLLECTION, LEGACY_APP_STATE_DOC),
                {
                  deletedBadges: arrayRemove(...toClear),
                  deletedUserIds: arrayRemove(...toClear),
                },
                { merge: true }
              ),
              5000
            ).catch(() => {}),
            withWriteTimeout(
              setDoc(
                doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
                {
                  deletedBadges: arrayRemove(...toClear),
                  deletedUserIds: arrayRemove(...toClear),
                },
                { merge: true }
              ),
              5000
            ).catch(() => {}),
          ]);
        }
      }
    }

    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      return handleWriteError(err);
    }
    console.warn('Failed to save single user to Firestore:', err);
    if (isPermissionDeniedError(err) && fallbackFullState) {
      return await saveLegacyAppStateDoc(fallbackFullState, updatedByUserId);
    }
    return handleWriteError(err);
  }
}

/**
 * Fetches a single employee account document directly from Cloud Firestore `/users/{userId}`
 * so schedule & weeklyRestDays changes made on other devices load immediately when viewing that profile.
 */
export async function fetchSingleUserFromFirestore(
  userId: string
): Promise<UserAccount | null> {
  const cleanId = normalizeInput(userId);
  if (!cleanId) return null;
  try {
    const snap = await getDoc(doc(firestoreDb, USERS_COLLECTION, cleanId));
    if (!snap.exists()) return null;
    const raw = snap.data() as UserAccount;
    const resolvedShift = raw.assignedShift || raw.defaultShift;
    const resolvedFrom =
      (typeof raw.shiftFrom === 'string' && raw.shiftFrom.trim()) ||
      (typeof raw.shiftHours?.from === 'string' && raw.shiftHours.from.trim()) ||
      undefined;
    const resolvedTo =
      (typeof raw.shiftTo === 'string' && raw.shiftTo.trim()) ||
      (typeof raw.shiftHours?.to === 'string' && raw.shiftHours.to.trim()) ||
      undefined;
    return {
      ...raw,
      id: snap.id,
      assignedShift: resolvedShift,
      defaultShift: resolvedShift,
      shiftFrom: resolvedFrom,
      shiftTo: resolvedTo,
      shiftHours:
        resolvedFrom && resolvedTo
          ? { from: resolvedFrom, to: resolvedTo }
          : undefined,
      weeklyRestDays: Array.isArray(raw.weeklyRestDays)
        ? normalizeWeeklyRestDays(raw.weeklyRestDays)
        : undefined,
    };
  } catch (err) {
    console.warn('Failed to fetch single user from Firestore:', err);
    return null;
  }
}

/**
 * Directly deletes an employee document via `deleteDoc(doc(firestoreDb, 'users', userId))`
 * (and any duplicate `/users` doc sharing the same badge), records their badge in
 * `deletedBadges` (and `deletedUserIds`) inside `system/app_state` + local memory,
 * and returns the actual Firestore error if deletion fails.
 */
export async function deleteUserFromFirestore(
  userId: string,
  loginId?: string,
  _fallbackFullState?: HseState,
  updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  if (writeQuotaExhausted) return quotaBlockedResult();
  const cleanLogin = normalizeInput(loginId);
  const badgeTokens = cleanLogin
    ? Array.from(new Set([cleanLogin, cleanLogin.toLowerCase()]))
    : [];
  const tombstones = Array.from(
    new Set([userId, ...badgeTokens].filter(Boolean))
  );
  const nowIso = new Date().toISOString();

  try {
    // 1. Execute deleteDoc directly on the employee's document in `users`
    await withWriteTimeout(deleteDoc(doc(firestoreDb, USERS_COLLECTION, userId)));

    // Also delete any duplicate document in `users` matching `id` or `loginId`
    try {
      const idDupSnap = await getDocs(
        query(
          collection(firestoreDb, USERS_COLLECTION),
          where('id', '==', userId),
          limit(10)
        )
      );
      for (const dupDoc of idDupSnap.docs) {
        if (dupDoc.id !== userId) {
          await withWriteTimeout(
            deleteDoc(doc(firestoreDb, USERS_COLLECTION, dupDoc.id))
          );
          syncedDocHashes.delete(docCacheKey(USERS_COLLECTION, dupDoc.id));
        }
      }
    } catch {
      // Non-fatal
    }

    if (cleanLogin) {
      try {
        const dupSnap = await getDocs(
          query(
            collection(firestoreDb, USERS_COLLECTION),
            where('loginId', '==', cleanLogin),
            limit(10)
          )
        );
        for (const dupDoc of dupSnap.docs) {
          if (dupDoc.id !== userId) {
            await withWriteTimeout(
              deleteDoc(doc(firestoreDb, USERS_COLLECTION, dupDoc.id))
            );
            syncedDocHashes.delete(docCacheKey(USERS_COLLECTION, dupDoc.id));
          }
        }
      } catch {
        // Non-fatal if query fails; primary doc is already deleted
      }
    }

    // 2. Add employee badge to `deletedBadges` (and `deletedUserIds`) inside `system/app_state`
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, LEGACY_APP_STATE_DOC),
        {
          deletedBadges: arrayUnion(...(badgeTokens.length > 0 ? badgeTokens : [userId])),
          deletedUserIds: arrayUnion(...tombstones),
          updatedAt: nowIso,
          updatedBy: updatedByUserId || 'system',
        },
        { merge: true }
      )
    );

    // Mirror to `system/settings` as secondary backup (non-fatal)
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
        {
          deletedBadges: arrayUnion(...(badgeTokens.length > 0 ? badgeTokens : [userId])),
          deletedUserIds: arrayUnion(...tombstones),
          updatedAt: nowIso,
          updatedBy: updatedByUserId || 'system',
        },
        { merge: true }
      ),
      5000
    ).catch(() => {});

    // 3. Persist deleted badges in local memory too so reloads/syncs prune them immediately
    addLocalDeletedBadges(tombstones);

    syncedDocHashes.delete(docCacheKey(USERS_COLLECTION, userId));
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, LEGACY_APP_STATE_DOC));
    return { ok: true, mode: activeStorageMode };
  } catch (err) {
    console.error('Failed to delete user from Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Quota-safe one-time read-and-merge synchronization from Cloud Firestore.
 * Runs only once on initial load or when the user explicitly clicks "إعادة المزامنة".
 */
export async function syncLocalWithRemote(
  currentState: HseState,
  activeUserId?: string,
  _options?: { forcePushLocal?: boolean }
): Promise<SyncResult> {
  try {
    invalidateCollectionReadCache();
    const isFreshDevice = !hasLocalPersistedData();
    const matchedUser = activeUserId
      ? currentState.users.find(
          (u) => u.id === activeUserId || u.loginId === activeUserId
        )
      : undefined;
    const recipientTokens = Array.from(
      new Set(
        [activeUserId, matchedUser?.id, matchedUser?.loginId]
          .map((t) => normalizeInput(t))
          .filter(Boolean)
      )
    );
    const remoteState = await loadStateFromFirestore(recipientTokens);

    if (writeQuotaExhausted) {
      return {
        success: false,
        state: currentState,
        mode: 'offline',
        quotaExceeded: true,
        error: quotaBlockedResult().error,
      };
    }

    if (remoteState) {
      const mergedState = mergeStates(currentState, remoteState, {
        treatLocalAsUnseeded: isFreshDevice,
        authoritativeRemote: activeStorageMode === 'collections',
      });

      return {
        success: true,
        state: mergedState,
        mode: activeStorageMode,
      };
    }

    // Remote database is empty or unreachable — do NOT auto-seed/write on mount.
    return {
      success: true,
      state: currentState,
      mode: activeStorageMode,
    };
  } catch (err: unknown) {
    const quota = isQuotaExceededError(err);
    if (quota) setWriteQuotaExhausted(true);
    return {
      success: false,
      state: currentState,
      mode: 'offline',
      quotaExceeded: quota,
      error: toErrorMessage(err),
    };
  }
}

async function deleteAllDocsInCollection(
  collectionName: string,
  skipPredicate?: (docId: string, data: DocumentData) => boolean,
  ignorePermissionErrors = false
): Promise<void> {
  const MAX_ITERATIONS = 12;
  for (let iter = 0; iter < MAX_ITERATIONS; iter += 1) {
    let snap;
    try {
      snap = await getDocs(
        query(collection(firestoreDb, collectionName), limit(250))
      );
    } catch (err) {
      if (ignorePermissionErrors && isPermissionDeniedError(err)) {
        return;
      }
      throw err;
    }

    if (snap.empty) return;

    const deletableDocs = snap.docs.filter(
      (d) => !skipPredicate || !skipPredicate(d.id, d.data())
    );

    if (deletableDocs.length === 0) return;

    const batch = writeBatch(firestoreDb);
    for (const d of deletableDocs) {
      batch.delete(d.ref);
    }
    await withWriteTimeout(batch.commit());

    for (const d of deletableDocs) {
      syncedDocHashes.delete(docCacheKey(collectionName, d.id));
    }

    if (snap.docs.length < 250) return;
  }
}

/**
 * Complete factory reset: wipes all operational documents and non-core employee accounts
 * from Cloud Firestore (`users` except 3569 & 0000, `tasks`, `reports`, `notifications`,
 * `shift_attendances`, `supervisor_daily_reports`, `medical_cases`, plus best-effort
 * `attendance`, `logs`, `emergencies`, and `system/app_state` + `system/settings`),
 * re-writes ONLY the 2 protected accounts (3569 & 0000), and clears localStorage.
 */
export async function factoryResetAllCloudAndLocalData(
  _updatedByUserId?: string
): Promise<FirestoreWriteResult> {
  resetQuotaCircuitBreaker();
  const protectedCoreDocIds = new Set([
    PRIMARY_CORE_MANAGER_ID,
    SUPPORT_CORE_USER_ID,
  ]);

  try {
    // 1. Delete all non-protected documents in /users
    await deleteAllDocsInCollection(
      USERS_COLLECTION,
      (docId) => protectedCoreDocIds.has(docId),
      false
    );

    // 2. Delete all documents in all active operational collections
    const operationalCollections = [
      TASKS_COLLECTION,
      REPORTS_COLLECTION,
      NOTIFICATIONS_COLLECTION,
      SHIFT_ATTENDANCES_COLLECTION,
      SHIFT_HANDOVERS_COLLECTION,
      SUPERVISOR_DAILY_REPORTS_COLLECTION,
      MEDICAL_CASES_COLLECTION,
      PERFORMANCE_ALERTS_COLLECTION,
      ADMIN_MINUTES_COLLECTION,
    ];
    for (const colName of operationalCollections) {
      await deleteAllDocsInCollection(colName, undefined, false);
    }

    // 3. Best-effort cleanup of optional/legacy collection names (ignore rules deny if unused)
    const optionalLegacyCollections = ['attendance', 'logs', 'emergencies'];
    for (const colName of optionalLegacyCollections) {
      await deleteAllDocsInCollection(colName, undefined, true);
    }

    // 4. Delete system/app_state and system/settings
    await Promise.all([
      withWriteTimeout(
        deleteDoc(doc(firestoreDb, SYSTEM_COLLECTION, LEGACY_APP_STATE_DOC))
      ).catch((err) => {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code !== 'not-found') throw err;
      }),
      withWriteTimeout(
        deleteDoc(doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC))
      ).catch((err) => {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (code !== 'not-found') throw err;
      }),
    ]);

    // 5. Upsert ONLY the 2 clean protected core accounts (3569 & 0000) into /users
    const nowIso = new Date().toISOString();
    const coreUsers = getCoreSeedUsers();
    for (const coreUser of coreUsers) {
      const hashedPin = isHashedCredential(coreUser.pin)
        ? coreUser.pin
        : await hashCredential(coreUser.pin);
      const cleanUser: UserAccount = {
        ...coreUser,
        pin: hashedPin,
        isCore: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      await withWriteTimeout(
        setDoc(
          doc(firestoreDb, USERS_COLLECTION, cleanUser.id),
          serializeUserDoc(cleanUser),
          { merge: false }
        )
      );
    }

    // 6. Clear in-memory caches and browser localStorage
    syncedDocHashes.clear();
    markedReadNotifIds.clear();
    try {
      window.localStorage.clear();
    } catch {
      // Ignore storage access errors in private iframes
    }
    clearLegacyWindowBackup();

    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    console.error('Factory reset failed:', err);
    return handleWriteError(err);
  }
}

/**
 * Automatically deletes read notifications OR any notification older than `maxAgeDays` (default 14 days)
 * from Cloud Firestore `notifications` collection to keep reads/storage lightweight.
 * Runs only for Safety Manager (3569) or Support (0000) once on app launch.
 */
export async function cleanupOldNotificationsInFirestore(
  maxAgeDays = 14
): Promise<{
  deletedCount: number;
  deletedIds: string[];
  result: FirestoreWriteResult;
}> {
  if (writeQuotaExhausted) {
    return { deletedCount: 0, deletedIds: [], result: quotaBlockedResult() };
  }

  try {
    const cutoffMs = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
    const snap = await getDocs(
      query(
        collection(firestoreDb, NOTIFICATIONS_COLLECTION),
        limit(MAX_NOTIFICATIONS_DOCS)
      )
    );

    const staleDocs = snap.docs.filter((d) => {
      const data = d.data() as Partial<HseNotification>;
      if (data.read === true) return true;
      const ts = getTimestampMs(data.createdAt);
      return ts > 0 && ts < cutoffMs;
    });

    if (staleDocs.length === 0) {
      return {
        deletedCount: 0,
        deletedIds: [],
        result: { ok: true, mode: activeStorageMode },
      };
    }

    const deletedIds: string[] = [];
    for (let i = 0; i < staleDocs.length; i += MAX_BATCH_OPS) {
      const chunk = staleDocs.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(firestoreDb);
      for (const docSnap of chunk) {
        batch.delete(docSnap.ref);
      }
      await withWriteTimeout(batch.commit());
      for (const docSnap of chunk) {
        deletedIds.push(docSnap.id);
        syncedDocHashes.delete(docCacheKey(NOTIFICATIONS_COLLECTION, docSnap.id));
        markedReadNotifIds.delete(docSnap.id);
      }
    }

    return {
      deletedCount: deletedIds.length,
      deletedIds,
      result: { ok: true, mode: 'collections' },
    };
  } catch (err) {
    console.warn('Automatic old notification cleanup skipped/failed:', err);
    return {
      deletedCount: 0,
      deletedIds: [],
      result: handleWriteError(err),
    };
  }
}

/**
 * Deletes a single notification document from Cloud Firestore using writeBatch
 * and records a local deletion tombstone so onSnapshot/sync never resurrects it.
 */
export async function deleteNotificationFromFirestore(
  notificationId: string
): Promise<FirestoreWriteResult> {
  if (!notificationId) return { ok: true, mode: activeStorageMode };
  markNotificationIdsDeleted([notificationId]);
  syncedDocHashes.delete(docCacheKey(NOTIFICATIONS_COLLECTION, notificationId));
  markedReadNotifIds.delete(notificationId);

  if (writeQuotaExhausted) {
    return quotaBlockedResult();
  }

  try {
    await withWriteTimeout(
      deleteDoc(doc(firestoreDb, NOTIFICATIONS_COLLECTION, notificationId))
    );
    // Also delete any document whose internal `id` field matches notificationId
    try {
      const dupSnap = await getDocs(
        query(
          collection(firestoreDb, NOTIFICATIONS_COLLECTION),
          where('id', '==', notificationId),
          limit(10)
        )
      );
      for (const dupDoc of dupSnap.docs) {
        if (dupDoc.id !== notificationId) {
          await withWriteTimeout(deleteDoc(dupDoc.ref));
          syncedDocHashes.delete(docCacheKey(NOTIFICATIONS_COLLECTION, dupDoc.id));
        }
      }
    } catch {
      // Non-fatal
    }
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'not-found') {
      activeStorageMode = 'collections';
      return { ok: true, mode: 'collections' };
    }
    console.warn('Failed to delete notification in Firestore:', err);
    return handleWriteError(err);
  }
}

/**
 * Deletes all documents from the Firestore `notifications` collection using writeBatch
 * (including any known local notification IDs) and tombstones them so onSnapshot/sync
 * never recreates or resurrects deleted notifications.
 */
export async function clearAllNotificationsInFirestore(
  knownIds: string[] = []
): Promise<{
  deletedCount: number;
  result: FirestoreWriteResult;
}> {
  if (knownIds.length > 0) {
    markNotificationIdsDeleted(knownIds);
  }
  if (writeQuotaExhausted) {
    return { deletedCount: 0, result: quotaBlockedResult() };
  }

  try {
    let deletedCount = 0;
    const deletedIdsSet = new Set<string>();

    for (let iter = 0; iter < 10; iter += 1) {
      const snap = await getDocs(
        query(collection(firestoreDb, NOTIFICATIONS_COLLECTION), limit(250))
      );
      if (snap.empty) break;

      const batch = writeBatch(firestoreDb);
      for (const d of snap.docs) {
        batch.delete(d.ref);
        deletedIdsSet.add(d.id);
      }
      await withWriteTimeout(batch.commit());

      const chunkIds = snap.docs.map((d) => d.id);
      markNotificationIdsDeleted(chunkIds);
      for (const id of chunkIds) {
        syncedDocHashes.delete(docCacheKey(NOTIFICATIONS_COLLECTION, id));
        markedReadNotifIds.delete(id);
      }
      deletedCount += snap.docs.length;
      if (snap.docs.length < 250) break;
    }

    // Also batch-delete any known IDs that weren't in the queried pages (e.g., beyond limit)
    const remainingKnownIds = knownIds.filter(
      (id) => id && !deletedIdsSet.has(id)
    );
    for (let i = 0; i < remainingKnownIds.length; i += MAX_BATCH_OPS) {
      const chunk = remainingKnownIds.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(firestoreDb);
      for (const id of chunk) {
        batch.delete(doc(firestoreDb, NOTIFICATIONS_COLLECTION, id));
      }
      await withWriteTimeout(batch.commit());
      for (const id of chunk) {
        syncedDocHashes.delete(docCacheKey(NOTIFICATIONS_COLLECTION, id));
        markedReadNotifIds.delete(id);
      }
      deletedCount += chunk.length;
    }

    activeStorageMode = 'collections';
    return {
      deletedCount,
      result: { ok: true, mode: 'collections' },
    };
  } catch (err) {
    console.warn('Failed to clear all notifications in Firestore:', err);
    return { deletedCount: 0, result: handleWriteError(err) };
  }
}

export type ArchiveCleanupScope = 'older_than_30_days' | 'archived_month';

export interface ArchivePurgeSummary {
  deletedReports: number;
  deletedTasks: number;
  deletedMedicalCases: number;
  deletedDailyReports: number;
  deletedShiftAttendances: number;
  totalDeleted: number;
  deletedIdsByCollection: {
    reports: string[];
    tasks: string[];
    medical_cases: string[];
    supervisor_daily_reports: string[];
    shift_attendances: string[];
  };
  result: FirestoreWriteResult;
}

function extractRecordDateIso(data: DocumentData): string {
  const candidates = [
    data.date,
    data.createdAt,
    data.submittedAt,
    data.dueDate,
    data.updatedAt,
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim().length >= 7) {
      return val.trim();
    }
  }
  return '';
}

function shouldPurgeArchivedDoc(
  data: DocumentData,
  scope: ArchiveCleanupScope,
  monthKey?: string,
  cutoffMs?: number
): boolean {
  const dateStr = extractRecordDateIso(data);
  if (!dateStr) return false;

  if (scope === 'archived_month') {
    if (!monthKey) return false;
    return dateStr.slice(0, 7) === monthKey;
  }

  // scope === 'older_than_30_days'
  const ts = getTimestampMs(dateStr.length === 10 ? `${dateStr}T00:00:00Z` : dateStr);
  return ts > 0 && cutoffMs !== undefined && ts < cutoffMs;
}

/**
 * Safely deletes archived operational records (older than 30 days OR matching an archived YYYY-MM month)
 * from Firestore operational collections ONLY (`reports`, `tasks`, `medical_cases`,
 * `supervisor_daily_reports`, `shift_attendances`).
 * NEVER touches `/users` (3569, 0000, or any active employee) or `/system/settings`!
 */
export async function purgeArchivedRecordsFromFirestore(options: {
  scope: ArchiveCleanupScope;
  monthKey?: string;
}): Promise<ArchivePurgeSummary> {
  const emptySummary: ArchivePurgeSummary = {
    deletedReports: 0,
    deletedTasks: 0,
    deletedMedicalCases: 0,
    deletedDailyReports: 0,
    deletedShiftAttendances: 0,
    totalDeleted: 0,
    deletedIdsByCollection: {
      reports: [],
      tasks: [],
      medical_cases: [],
      supervisor_daily_reports: [],
      shift_attendances: [],
    },
    result: { ok: true, mode: activeStorageMode },
  };

  if (writeQuotaExhausted) {
    return { ...emptySummary, result: quotaBlockedResult() };
  }

  const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;

  const targetCollections = [
    { name: REPORTS_COLLECTION, key: 'reports' as const },
    { name: TASKS_COLLECTION, key: 'tasks' as const },
    { name: MEDICAL_CASES_COLLECTION, key: 'medical_cases' as const },
    {
      name: SUPERVISOR_DAILY_REPORTS_COLLECTION,
      key: 'supervisor_daily_reports' as const,
    },
    {
      name: SHIFT_ATTENDANCES_COLLECTION,
      key: 'shift_attendances' as const,
    },
  ];

  try {
    for (const col of targetCollections) {
      const snap = await getDocs(
        query(collection(firestoreDb, col.name), limit(MAX_ARCHIVE_SCAN_DOCS))
      );
      const matchingDocs = snap.docs.filter((d) =>
        shouldPurgeArchivedDoc(d.data(), options.scope, options.monthKey, cutoffMs)
      );
      if (matchingDocs.length === 0) continue;

      for (let i = 0; i < matchingDocs.length; i += MAX_BATCH_OPS) {
        const chunk = matchingDocs.slice(i, i + MAX_BATCH_OPS);
        const batch = writeBatch(firestoreDb);
        for (const docSnap of chunk) {
          batch.delete(docSnap.ref);
        }
        await withWriteTimeout(batch.commit());
        for (const docSnap of chunk) {
          syncedDocHashes.delete(docCacheKey(col.name, docSnap.id));
          emptySummary.deletedIdsByCollection[col.key].push(docSnap.id);
          const dataId =
            typeof docSnap.data()?.id === 'string'
              ? String(docSnap.data().id).trim()
              : '';
          const dataSerial =
            typeof docSnap.data()?.reportNumber === 'string'
              ? String(docSnap.data().reportNumber).trim()
              : '';
          markRecordIdsDeleted(
            [docSnap.id, dataId, dataSerial].filter(Boolean)
          );
        }
      }
    }

    emptySummary.deletedReports =
      emptySummary.deletedIdsByCollection.reports.length;
    emptySummary.deletedTasks =
      emptySummary.deletedIdsByCollection.tasks.length;
    emptySummary.deletedMedicalCases =
      emptySummary.deletedIdsByCollection.medical_cases.length;
    emptySummary.deletedDailyReports =
      emptySummary.deletedIdsByCollection.supervisor_daily_reports.length;
    emptySummary.deletedShiftAttendances =
      emptySummary.deletedIdsByCollection.shift_attendances.length;
    emptySummary.totalDeleted =
      emptySummary.deletedReports +
      emptySummary.deletedTasks +
      emptySummary.deletedMedicalCases +
      emptySummary.deletedDailyReports +
      emptySummary.deletedShiftAttendances;
    emptySummary.result = { ok: true, mode: 'collections' };
    return emptySummary;
  } catch (err) {
    console.error('Failed to purge archived records from Firestore:', err);
    return {
      ...emptySummary,
      result: handleWriteError(err),
    };
  }
}

export type StandardReferencePrefix = 'DLY' | 'INSP' | 'INC' | 'RPT' | 'MED';

function parseMaxSequentialSuffix(
  prefix: StandardReferencePrefix,
  year: string,
  existingIds: string[]
): number {
  const regex = new RegExp(`^${prefix}-${year}-(\\d+)$`);
  let maxVal = 0;
  for (const rawId of existingIds) {
    const clean = (rawId || '').trim();
    const match = regex.exec(clean);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxVal) {
        maxVal = parsed;
      }
    }
  }
  return maxVal;
}

function getMakkahYearString(): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
    });
    const year = formatter.format(new Date()).trim();
    if (/^\d{4}$/.test(year)) return year;
  } catch {
    // Fallback below
  }
  const makkah = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return String(makkah.getUTCFullYear());
}

const LOCAL_SEQ_STORAGE_KEY = 'pullman_hse_reference_counters';

function readLocalSeqCounter(counterKey: string): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(LOCAL_SEQ_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const val = Number(parsed?.[counterKey]);
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  } catch {
    return 0;
  }
}

function writeLocalSeqCounter(counterKey: string, value: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const raw = window.localStorage.getItem(LOCAL_SEQ_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    parsed[counterKey] = Math.max(value, Number(parsed[counterKey]) || 0);
    window.localStorage.setItem(LOCAL_SEQ_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore localStorage quota issues
  }
}

function getCollectionNameForReferencePrefix(
  prefix: StandardReferencePrefix
): string {
  if (prefix === 'MED') return MEDICAL_CASES_COLLECTION;
  if (prefix === 'DLY') return SUPERVISOR_DAILY_REPORTS_COLLECTION;
  return REPORTS_COLLECTION;
}

/**
 * Finds the highest existing sequential ID for `${prefix}-${year}-XXXX` across the entire
 * target Firestore collection (1 read via built-in `__name__` single-field index).
 * Essential for isolated employees who only subscribe to their own records and must NEVER
 * collide with colleagues' existing medical cases or locked approved reports.
 */
async function fetchCloudMaxSequentialSuffix(
  prefix: StandardReferencePrefix,
  year: string
): Promise<number> {
  if (writeQuotaExhausted || isBrowserOffline()) return 0;
  const targetCollection = getCollectionNameForReferencePrefix(prefix);
  const keyPrefix = `${prefix}-${year}-`;
  try {
    const snap = await withWriteTimeout(
      getDocs(
        query(
          collection(firestoreDb, targetCollection),
          where(documentId(), '>=', `${keyPrefix}0000`),
          where(documentId(), '<=', `${keyPrefix}9999\uf8ff`),
          orderBy(documentId(), 'desc'),
          limit(5)
        )
      ),
      3500
    );
    if (snap.empty) return 0;
    const ids = snap.docs.map((d) => d.id);
    return parseMaxSequentialSuffix(prefix, year, ids);
  } catch {
    return 0;
  }
}

/**
 * Allocates a collision-free, sequential year-based reference number auto-incremented
 * atomically in Cloud Firestore (`/system/settings.referenceCounters`):
 * - Daily Unified Reports: `DLY-YYYY-0001`
 * - Floor & Safety Inspections: `INSP-YYYY-0001`
 * - Field Incidents & Fire Dispatch Reports: `INC-YYYY-0001`
 * - Field Safety Reports: `RPT-YYYY-0001`
 * - Medical & Emergency Incidents: `MED-YYYY-0001`
 *
 * Cross-checks the live Firestore collection max (`__name__` desc, 1 read) AND
 * `/system/settings.referenceCounters` atomically so isolated employees and multiple
 * devices can NEVER generate duplicate IDs that overwrite existing medical cases
 * or get rejected by locked-report Firestore security rules.
 * When offline or under quota, appends a short unique suffix to prevent collisions on reconnect.
 */
export async function allocateSequentialReferenceId(
  prefix: StandardReferencePrefix,
  existingIds: string[],
  yearOverride?: string
): Promise<string> {
  const year =
    yearOverride && /^\d{4}$/.test(yearOverride.trim())
      ? yearOverride.trim()
      : getMakkahYearString();
  const counterKey = `${prefix}-${year}`;
  const deletedMax = parseMaxSequentialSuffix(
    prefix,
    year,
    Array.from(deletedRecordIdsCache)
  );
  const localMax = Math.max(
    parseMaxSequentialSuffix(prefix, year, existingIds),
    readLocalSeqCounter(counterKey),
    deletedMax
  );

  if (!writeQuotaExhausted && !isBrowserOffline()) {
    try {
      // 1-read lookup of the true global max ID in the target collection
      const cloudCollectionMax = await fetchCloudMaxSequentialSuffix(prefix, year);
      const settingsRef = doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC);
      const allocatedSeq = await withWriteTimeout(
        runTransaction(firestoreDb, async (tx) => {
          const snap = await tx.get(settingsRef);
          const data = snap.exists() ? (snap.data() as DocumentData) : {};
          const counters =
            data.referenceCounters && typeof data.referenceCounters === 'object'
              ? (data.referenceCounters as Record<string, unknown>)
              : {};
          const rawRemote = Number(counters[counterKey]);
          const remoteCounter =
            Number.isFinite(rawRemote) && rawRemote > 0
              ? Math.floor(rawRemote)
              : 0;
          const remoteDeletedMax = Array.isArray(data.deletedRecordIds)
            ? parseMaxSequentialSuffix(
                prefix,
                year,
                data.deletedRecordIds.map((x: unknown) => String(x || ''))
              )
            : 0;

          const nextSeq =
            Math.max(localMax, cloudCollectionMax, remoteCounter, remoteDeletedMax) +
            1;
          tx.set(
            settingsRef,
            {
              referenceCounters: {
                ...counters,
                [counterKey]: nextSeq,
              },
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
          return nextSeq;
        }),
        4500
      );

      writeLocalSeqCounter(counterKey, allocatedSeq);
      const allocatedId = `${counterKey}-${String(allocatedSeq).padStart(4, '0')}`;
      unmarkRecordIdsDeletedLocally([allocatedId]);
      return allocatedId;
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setWriteQuotaExhausted(true);
      }
      // Fall through to collision-safe offline/fallback ID below
    }
  }

  // Offline / quota fallback: NEVER emit a bare `0001` that could collide with or
  // overwrite an existing cloud medical case or locked approved report on reconnect.
  const nextSeq = localMax + 1;
  writeLocalSeqCounter(counterKey, nextSeq);
  const uniqueSuffix = `${Date.now().toString(36).slice(-3)}${Math.random()
    .toString(36)
    .slice(2, 4)}`.toUpperCase();
  return `${counterKey}-${String(nextSeq).padStart(4, '0')}-${uniqueSuffix}`;
}

const MONTHLY_ARCHIVE_PURGE_LOGS_KEY = 'pullman_hse_monthly_archive_purge_logs';
const MAX_ARCHIVE_PURGE_LOGS = 40;

function sanitizePurgeLogEntries(raw: unknown): ReportUpdateLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const valid: ReportUpdateLogEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<ReportUpdateLogEntry>;
    if (!obj.id || !obj.action || !obj.timestamp) continue;
    valid.push({
      id: String(obj.id),
      action: String(obj.action),
      actorId: String(obj.actorId || ''),
      actorName: String(obj.actorName || ''),
      actorRoleAr: String(obj.actorRoleAr || ''),
      timestamp: String(obj.timestamp),
      riyadhTimestamp: String(obj.riyadhTimestamp || ''),
      note: typeof obj.note === 'string' && obj.note ? obj.note : undefined,
      batchCount:
        typeof obj.batchCount === 'number' && Number.isFinite(obj.batchCount)
          ? obj.batchCount
          : undefined,
    });
  }
  return valid.slice(-MAX_ARCHIVE_PURGE_LOGS);
}

export function loadCachedMonthlyArchivePurgeLogs(): ReportUpdateLogEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(MONTHLY_ARCHIVE_PURGE_LOGS_KEY);
    if (!raw) return [];
    return sanitizePurgeLogEntries(JSON.parse(raw));
  } catch {
    return [];
  }
}

function saveCachedMonthlyArchivePurgeLogs(logs: ReportUpdateLogEntry[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      MONTHLY_ARCHIVE_PURGE_LOGS_KEY,
      JSON.stringify(logs.slice(-MAX_ARCHIVE_PURGE_LOGS))
    );
  } catch {
    // Ignore localStorage quota errors
  }
}

export async function loadMonthlyArchivePurgeLogsFromFirestore(): Promise<
  ReportUpdateLogEntry[]
> {
  const localLogs = loadCachedMonthlyArchivePurgeLogs();
  try {
    const snap = await getDoc(doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC));
    if (!snap.exists()) return localLogs;
    const data = snap.data() as DocumentData;
    const remoteLogs = sanitizePurgeLogEntries(data.monthlyArchivePurgeLogs);
    const byId = new Map<string, ReportUpdateLogEntry>();
    for (const entry of [...localLogs, ...remoteLogs]) {
      byId.set(entry.id, entry);
    }
    const merged = Array.from(byId.values())
      .sort((a, b) => getTimestampMs(a.timestamp) - getTimestampMs(b.timestamp))
      .slice(-MAX_ARCHIVE_PURGE_LOGS);
    saveCachedMonthlyArchivePurgeLogs(merged);
    return merged;
  } catch {
    return localLogs;
  }
}

export interface MonthlyArchivePurgePayload {
  month: string; // YYYY-MM
  reportIds: string[];
  medicalCaseIds: string[];
  shiftAttendanceIds: string[];
  dailyReportIds: string[];
  dailyReportDates?: string[];
  storageMediaUrls: string[];
  logEntry: ReportUpdateLogEntry;
}

export interface MonthlyArchivePurgeResult extends FirestoreWriteResult {
  deletedDocsCount: number;
  deletedMediaCount: number;
  failedMediaCount: number;
  updatedLogs: ReportUpdateLogEntry[];
}

/**
 * Atomically deletes finalized/closed monthly archive records across Firestore collections
 * using `writeBatch`, deletes associated Firebase Storage photos/signatures, persists deletion
 * tombstones to prevent stale-cache resurrection, and appends the audit entry to `سجل التحديثات`.
 */
export async function batchPurgeMonthlyArchiveInFirestore(
  payload: MonthlyArchivePurgePayload
): Promise<MonthlyArchivePurgeResult> {
  const existingLogs = await loadMonthlyArchivePurgeLogsFromFirestore();

  if (writeQuotaExhausted) {
    return {
      ...quotaBlockedResult(),
      deletedDocsCount: 0,
      deletedMediaCount: 0,
      failedMediaCount: 0,
      updatedLogs: existingLogs,
    };
  }

  const deleteTargets: Array<{ collectionName: string; docId: string }> = [];
  const allDeletedTokens: string[] = [];

  for (const id of payload.reportIds) {
    const clean = normalizeInput(id);
    if (clean) {
      deleteTargets.push({ collectionName: REPORTS_COLLECTION, docId: clean });
      allDeletedTokens.push(clean);
    }
  }
  for (const id of payload.medicalCaseIds) {
    const clean = normalizeInput(id);
    if (clean) {
      deleteTargets.push({
        collectionName: MEDICAL_CASES_COLLECTION,
        docId: clean,
      });
      allDeletedTokens.push(clean);
    }
  }
  for (const id of payload.shiftAttendanceIds) {
    const clean = normalizeInput(id);
    if (clean) {
      deleteTargets.push({
        collectionName: SHIFT_ATTENDANCES_COLLECTION,
        docId: clean,
      });
      allDeletedTokens.push(clean);
    }
  }
  for (const id of payload.dailyReportIds) {
    const clean = normalizeInput(id);
    if (clean) {
      deleteTargets.push({
        collectionName: SUPERVISOR_DAILY_REPORTS_COLLECTION,
        docId: clean,
      });
      allDeletedTokens.push(clean);
    }
  }

  const nextLogs = [...existingLogs, payload.logEntry].slice(
    -MAX_ARCHIVE_PURGE_LOGS
  );
  const cleanDailyDates = (payload.dailyReportDates || [])
    .map((d) => normalizeDailyReportDate(d))
    .filter((d): d is string => d.length > 0);

  if (deleteTargets.length === 0) {
    return {
      ok: true,
      mode: activeStorageMode,
      deletedDocsCount: 0,
      deletedMediaCount: 0,
      failedMediaCount: 0,
      updatedLogs: existingLogs,
    };
  }

  try {
    // 1. Delete finalized/closed Firestore documents atomically in writeBatch chunks
    const chunkSize = Math.max(1, MAX_BATCH_OPS - 2);
    for (let i = 0; i < deleteTargets.length; i += chunkSize) {
      const chunk = deleteTargets.slice(i, i + chunkSize);
      const isLastChunk = i + chunkSize >= deleteTargets.length;
      const batch = writeBatch(firestoreDb);

      for (const target of chunk) {
        batch.delete(doc(firestoreDb, target.collectionName, target.docId));
      }

      if (isLastChunk) {
        const settingsPatch: Record<string, unknown> = {
          monthlyArchivePurgeLogs: stripUndefinedDeep(nextLogs),
          updatedAt: new Date().toISOString(),
        };
        const nonReusableDeletedTokens = allDeletedTokens.filter(
          (tok) => !isDeterministicShiftAttendanceId(tok)
        );
        if (nonReusableDeletedTokens.length > 0) {
          settingsPatch.deletedRecordIds = arrayUnion(
            ...nonReusableDeletedTokens.slice(0, 350)
          );
        }
        if (cleanDailyDates.length > 0) {
          settingsPatch.deletedDailyReportDates = arrayUnion(...cleanDailyDates);
          settingsPatch.deleted_daily_reports = arrayUnion(...cleanDailyDates);
        }
        batch.set(
          doc(firestoreDb, SYSTEM_COLLECTION, SETTINGS_DOC),
          settingsPatch,
          { merge: true }
        );
      }

      await withWriteTimeout(batch.commit());

      for (const target of chunk) {
        syncedDocHashes.delete(docCacheKey(target.collectionName, target.docId));
      }
    }

    // 2. Record local tombstones immediately so real-time merges never resurrect purged records
    markRecordIdsDeleted(allDeletedTokens);
    for (const dt of cleanDailyDates) {
      markDailyReportDateDeletedLocally(dt);
    }
    syncedDocHashes.delete(docCacheKey(SYSTEM_COLLECTION, SETTINGS_DOC));
    saveCachedMonthlyArchivePurgeLogs(nextLogs);

    // 3. Delete associated Firebase Storage photos & signatures (best-effort parallel cleanup)
    const mediaResult = await deleteStorageMediaUrls(payload.storageMediaUrls);

    activeStorageMode = 'collections';
    return {
      ok: true,
      mode: 'collections',
      deletedDocsCount: deleteTargets.length,
      deletedMediaCount: mediaResult.deleted,
      failedMediaCount: mediaResult.failed,
      updatedLogs: nextLogs,
    };
  } catch (err) {
    const writeErr = handleWriteError(err);
    return {
      ...writeErr,
      deletedDocsCount: 0,
      deletedMediaCount: 0,
      failedMediaCount: 0,
      updatedLogs: existingLogs,
    };
  }
}

/* ========================================================================== *
 * ESCAPE MAP & ROOM PHONE CHECKS (`room_map_checks/{floor}`)
 * 1 compact document per floor · Lazy-loaded ONLY when `خريطة الهروب` is opened
 * 60-second TTL cache · Dot-notation `updateDoc` for partial room updates
 * ========================================================================== */

function sanitizeRoomMapEntry(raw: unknown): RoomMapEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const mapVal: EscapeMapStatus | null =
    r.map === 'OK' || r.map === 'battery' || r.map === 'X' ? r.map : null;
  const phoneVal: RoomPhoneStatus | null =
    r.phone === 'OK' || r.phone === 'X' ? r.phone : null;
  if (!mapVal || !phoneVal) return null;
  return stripUndefinedDeep({
    map: mapVal,
    phone: phoneVal,
    checkedAt: typeof r.checkedAt === 'string' ? r.checkedAt : undefined,
    checkedAtRiyadh:
      typeof r.checkedAtRiyadh === 'string' ? r.checkedAtRiyadh : undefined,
    checkedById: typeof r.checkedById === 'string' ? r.checkedById : undefined,
    checkedByName:
      typeof r.checkedByName === 'string' ? r.checkedByName : undefined,
    approvedById:
      typeof r.approvedById === 'string' ? r.approvedById : undefined,
    approvedByName:
      typeof r.approvedByName === 'string' ? r.approvedByName : undefined,
    approvedAt: typeof r.approvedAt === 'string' ? r.approvedAt : undefined,
    taskId: typeof r.taskId === 'string' ? r.taskId : undefined,
    note: typeof r.note === 'string' ? r.note : undefined,
    source:
      r.source === 'vacant_quick_check' ||
      r.source === 'task' ||
      r.source === 'supervisor'
        ? r.source
        : undefined,
    supervisorConfirmStatus:
      r.supervisorConfirmStatus === 'pending_supervisor' ||
      r.supervisorConfirmStatus === 'confirmed'
        ? r.supervisorConfirmStatus
        : undefined,
  });
}

function sanitizeFloorRoomMapDoc(
  floorId: string,
  raw: unknown
): FloorRoomMapDoc {
  const rec = (raw && typeof raw === 'object'
    ? raw
    : {}) as Record<string, unknown>;
  const rawRooms =
    rec.rooms && typeof rec.rooms === 'object'
      ? (rec.rooms as Record<string, unknown>)
      : {};
  const rooms: Record<string, RoomMapEntry> = {};
  for (const [roomNo, val] of Object.entries(rawRooms)) {
    const cleanRoom = String(roomNo || '').trim();
    if (!cleanRoom) continue;
    const entry = sanitizeRoomMapEntry(val);
    if (entry) rooms[cleanRoom] = entry;
  }
  const cleanFloorId = String(floorId || '').trim().toUpperCase();
  const rawFloor = normalizeInput(rec.floor).trim().toUpperCase();
  return stripUndefinedDeep({
    floor: rawFloor || cleanFloorId,
    rooms,
    updatedAt:
      typeof rec.updatedAt === 'string' && rec.updatedAt
        ? rec.updatedAt
        : new Date().toISOString(),
    updatedById:
      typeof rec.updatedById === 'string' ? rec.updatedById : undefined,
    updatedByName:
      typeof rec.updatedByName === 'string' ? rec.updatedByName : undefined,
  });
}

function loadLocalRoomMapChecksCache(): Record<string, FloorRoomMapDoc> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_ROOM_MAP_CHECKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, FloorRoomMapDoc> = {};
    for (const [fl, docVal] of Object.entries(parsed || {})) {
      out[fl] = sanitizeFloorRoomMapDoc(fl, docVal);
    }
    return out;
  } catch {
    return {};
  }
}

function saveLocalRoomMapChecksCache(
  docs: Record<string, FloorRoomMapDoc>
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_ROOM_MAP_CHECKS_KEY, JSON.stringify(docs));
  } catch {
    // Ignore storage quota errors
  }
}

export interface RoomMapChecksLoadResult {
  docs: Record<string, FloorRoomMapDoc>;
  permissionDenied: boolean;
}

/**
 * Lazy-loads all floor room-map check documents (`room_map_checks`, max 40 docs)
 * with a 60-second in-memory TTL cache. NEVER called on app startup or on other tabs.
 */
export async function loadAllRoomMapChecksFromFirestore(options?: {
  forceRefresh?: boolean;
}): Promise<RoomMapChecksLoadResult> {
  const cacheKey = `${ROOM_MAP_CHECKS_COLLECTION}:all`;
  return runCachedCollectionRead<RoomMapChecksLoadResult>(
    cacheKey,
    async () => {
      const localFallback = loadLocalRoomMapChecksCache();
      try {
        const snap = await getDocs(
          query(collection(firestoreDb, ROOM_MAP_CHECKS_COLLECTION), limit(40))
        );
        const docs: Record<string, FloorRoomMapDoc> = {};
        for (const d of snap.docs) {
          const cleanDoc = sanitizeFloorRoomMapDoc(d.id, d.data());
          docs[cleanDoc.floor] = cleanDoc;
        }
        saveLocalRoomMapChecksCache(docs);
        return { docs, permissionDenied: false };
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
        }
        if (isPermissionDeniedError(err)) {
          logFirestoreError(err, OperationType.LIST, ROOM_MAP_CHECKS_COLLECTION);
          return { docs: localFallback, permissionDenied: true };
        }
        return { docs: localFallback, permissionDenied: false };
      }
    },
    Boolean(options?.forceRefresh)
  );
}

/**
 * Lazy-loads a single floor's room-map check document (`room_map_checks/{floor}`)
 * with a 60-second TTL cache.
 */
export async function loadFloorRoomMapCheckFromFirestore(
  floor: string,
  options?: { forceRefresh?: boolean }
): Promise<FloorRoomMapDoc | null> {
  const cleanFloor = floor.trim().toUpperCase();
  if (!cleanFloor) return null;
  const cacheKey = `${ROOM_MAP_CHECKS_COLLECTION}:floor:${cleanFloor}`;
  return runCachedCollectionRead<FloorRoomMapDoc | null>(
    cacheKey,
    async () => {
      try {
        const snap = await getDoc(
          doc(firestoreDb, ROOM_MAP_CHECKS_COLLECTION, cleanFloor)
        );
        if (!snap.exists()) {
          const localAll = loadLocalRoomMapChecksCache();
          if (localAll[cleanFloor]) {
            delete localAll[cleanFloor];
            saveLocalRoomMapChecksCache(localAll);
          }
          return null;
        }
        return sanitizeFloorRoomMapDoc(cleanFloor, snap.data());
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
        }
        const local = loadLocalRoomMapChecksCache()[cleanFloor];
        return local || null;
      }
    },
    Boolean(options?.forceRefresh)
  );
}

/**
 * Updates ONLY the specified room numbers inside `room_map_checks/{floor}` using
 * Firestore dot-notation `updateDoc` (creating the floor doc with `setDoc(..., { merge: true })`
 * only if the floor document does not exist yet).
 */
export async function patchFloorRoomMapChecksInFirestore(params: {
  floor: string;
  roomUpdates: Record<string, { map: EscapeMapStatus; phone: RoomPhoneStatus }>;
  actorId: string;
  actorName: string;
  checkedById?: string;
  checkedByName?: string;
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  taskId?: string;
  note?: string;
  checkedAtRiyadh?: string;
  source?: 'vacant_quick_check' | 'task' | 'supervisor';
  supervisorConfirmStatus?: 'pending_supervisor' | 'confirmed';
}): Promise<FirestoreWriteResult & { permissionDenied?: boolean }> {
  const cleanFloor = params.floor.trim().toUpperCase();
  const entries = Object.entries(params.roomUpdates || {}).filter(
    ([rm, val]) =>
      Boolean(rm.trim()) &&
      (val?.map === 'OK' || val?.map === 'battery' || val?.map === 'X') &&
      (val?.phone === 'OK' || val?.phone === 'X')
  );
  if (!cleanFloor || entries.length === 0) {
    return { ok: true, mode: activeStorageMode };
  }

  const nowIso = new Date().toISOString();
  const cleanNote = params.note ? normalizeInput(params.note) : undefined;
  const isConfirmed =
    params.supervisorConfirmStatus === 'confirmed' ||
    params.source === 'supervisor';
  const effectiveCheckedById = params.checkedById || params.actorId;
  const effectiveCheckedByName = params.checkedByName || params.actorName;
  const effectiveApprovedById = isConfirmed
    ? params.approvedById || params.actorId
    : params.approvedById;
  const effectiveApprovedByName = isConfirmed
    ? params.approvedByName || params.actorName
    : params.approvedByName;
  const effectiveApprovedAt = isConfirmed
    ? params.approvedAt || nowIso
    : params.approvedAt;

  const dotPayload: Record<string, unknown> = {
    floor: cleanFloor,
    updatedAt: nowIso,
    updatedById: params.actorId,
    updatedByName: params.actorName,
  };
  const nestedRooms: Record<string, RoomMapEntry> = {};

  for (const [rawRoomNo, status] of entries) {
    const roomNo = rawRoomNo.trim();
    const roomEntry: RoomMapEntry = stripUndefinedDeep({
      map: status.map,
      phone: status.phone,
      checkedAt: nowIso,
      checkedAtRiyadh: params.checkedAtRiyadh,
      checkedById: effectiveCheckedById,
      checkedByName: effectiveCheckedByName,
      approvedById: effectiveApprovedById,
      approvedByName: effectiveApprovedByName,
      approvedAt: effectiveApprovedAt,
      taskId: params.taskId,
      note: cleanNote,
      source: params.source,
      supervisorConfirmStatus:
        params.supervisorConfirmStatus ||
        (params.source === 'supervisor' ? 'confirmed' : undefined),
    });
    dotPayload[`rooms.${roomNo}`] = roomEntry;
    nestedRooms[roomNo] = roomEntry;
  }

  // Always update local cache mirror immediately so UI reflects updates cleanly
  const localAll = loadLocalRoomMapChecksCache();
  const existingLocal = localAll[cleanFloor] || {
    floor: cleanFloor,
    rooms: {},
    updatedAt: nowIso,
  };
  localAll[cleanFloor] = {
    ...existingLocal,
    floor: cleanFloor,
    rooms: {
      ...existingLocal.rooms,
      ...nestedRooms,
    },
    updatedAt: nowIso,
    updatedById: params.actorId,
    updatedByName: params.actorName,
  };
  saveLocalRoomMapChecksCache(localAll);
  invalidateCollectionReadCache(ROOM_MAP_CHECKS_COLLECTION);

  if (writeQuotaExhausted) return quotaBlockedResult();

  const floorRef = doc(firestoreDb, ROOM_MAP_CHECKS_COLLECTION, cleanFloor);
  try {
    await withWriteTimeout(updateDoc(floorRef, dotPayload));
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    const code = String((err as { code?: string })?.code || '').toLowerCase();
    if (code === 'not-found' || code.includes('not-found')) {
      try {
        await withWriteTimeout(
          setDoc(
            floorRef,
            stripUndefinedDeep({
              floor: cleanFloor,
              rooms: nestedRooms,
              updatedAt: nowIso,
              updatedById: params.actorId,
              updatedByName: params.actorName,
            }),
            { merge: true }
          )
        );
        activeStorageMode = 'collections';
        return { ok: true, mode: 'collections' };
      } catch (createErr) {
        if (isPermissionDeniedError(createErr)) {
          logFirestoreError(
            createErr,
            OperationType.CREATE,
            `${ROOM_MAP_CHECKS_COLLECTION}/${cleanFloor}`
          );
          return {
            ok: false,
            mode: activeStorageMode,
            permissionDenied: true,
            error: 'permission-denied',
          };
        }
        return handleWriteError(createErr);
      }
    }
    if (isPermissionDeniedError(err)) {
      logFirestoreError(
        err,
        OperationType.UPDATE,
        `${ROOM_MAP_CHECKS_COLLECTION}/${cleanFloor}`
      );
      return {
        ok: false,
        mode: activeStorageMode,
        permissionDenied: true,
        error: 'permission-denied',
      };
    }
    return handleWriteError(err);
  }
}

/**
 * Resets/clears a single targeted room or map point inside `room_map_checks/{floor}`
 * using Firestore `deleteField()` so it loses its completion mark (✓) immediately
 * across all supervisors and can be re-inspected and re-submitted cleanly.
 */
export async function resetFloorRoomMapCheckInFirestore(params: {
  floor: string;
  roomKey: string;
  actorId: string;
  actorName: string;
}): Promise<FirestoreWriteResult & { permissionDenied?: boolean }> {
  const cleanFloor = params.floor.trim().toUpperCase();
  const cleanRoom = params.roomKey.trim();
  if (!cleanFloor || !cleanRoom) {
    return { ok: false, mode: activeStorageMode, error: 'invalid-target' };
  }

  const nowIso = new Date().toISOString();

  if (writeQuotaExhausted) return quotaBlockedResult();

  const floorRef = doc(firestoreDb, ROOM_MAP_CHECKS_COLLECTION, cleanFloor);
  try {
    await withWriteTimeout(
      updateDoc(floorRef, {
        floor: cleanFloor,
        [`rooms.${cleanRoom}`]: deleteField(),
        updatedAt: nowIso,
        updatedById: params.actorId,
        updatedByName: params.actorName,
      })
    );
    const localAll = loadLocalRoomMapChecksCache();
    if (localAll[cleanFloor]?.rooms?.[cleanRoom]) {
      const nextRooms = { ...localAll[cleanFloor].rooms };
      delete nextRooms[cleanRoom];
      localAll[cleanFloor] = {
        ...localAll[cleanFloor],
        rooms: nextRooms,
        updatedAt: nowIso,
        updatedById: params.actorId,
        updatedByName: params.actorName,
      };
      saveLocalRoomMapChecksCache(localAll);
    }
    invalidateCollectionReadCache(ROOM_MAP_CHECKS_COLLECTION);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    const code = String((err as { code?: string })?.code || '').toLowerCase();
    if (code === 'not-found' || code.includes('not-found')) {
      const localAll = loadLocalRoomMapChecksCache();
      if (localAll[cleanFloor]?.rooms?.[cleanRoom]) {
        const nextRooms = { ...localAll[cleanFloor].rooms };
        delete nextRooms[cleanRoom];
        localAll[cleanFloor] = {
          ...localAll[cleanFloor],
          rooms: nextRooms,
          updatedAt: nowIso,
        };
        saveLocalRoomMapChecksCache(localAll);
      }
      invalidateCollectionReadCache(ROOM_MAP_CHECKS_COLLECTION);
      return { ok: true, mode: activeStorageMode };
    }
    if (isPermissionDeniedError(err)) {
      logFirestoreError(
        err,
        OperationType.UPDATE,
        `${ROOM_MAP_CHECKS_COLLECTION}/${cleanFloor}`
      );
      return {
        ok: false,
        mode: activeStorageMode,
        permissionDenied: true,
        error: 'permission-denied',
      };
    }
    return handleWriteError(err);
  }
}

/**
 * Quota-safe real-time listener for all floor room-map check documents (`room_map_checks`, max 40 docs).
 * Mount ONLY while the Escape Route patrol panel is open; always call the returned unsubscribe on unmount.
 */
export function subscribeAllRoomMapChecks(
  onUpdate: (docs: Record<string, FloorRoomMapDoc>) => void,
  onError?: (info: { permissionDenied: boolean }) => void
): () => void {
  const q = query(collection(firestoreDb, ROOM_MAP_CHECKS_COLLECTION), limit(40));
  const unsubscribe = onSnapshot(
    q,
    (snap) => {
      const docs: Record<string, FloorRoomMapDoc> = {};
      for (const d of snap.docs) {
        const cleanDoc = sanitizeFloorRoomMapDoc(d.id, d.data());
        docs[cleanDoc.floor] = cleanDoc;
      }
      saveLocalRoomMapChecksCache(docs);
      invalidateCollectionReadCache(ROOM_MAP_CHECKS_COLLECTION);
      onUpdate(docs);
    },
    (err) => {
      if (isQuotaExceededError(err)) {
        setWriteQuotaExhausted(true);
      }
      const denied = isPermissionDeniedError(err);
      if (denied) {
        logFirestoreError(err, OperationType.LIST, ROOM_MAP_CHECKS_COLLECTION);
      }
      onUpdate(loadLocalRoomMapChecksCache());
      onError?.({ permissionDenied: denied });
    }
  );
  return unsubscribe;
}

/**
 * Quota-safe single-document real-time listener for one floor (`room_map_checks/{floor}`).
 * Mount ONLY while a floor check modal or room-map task completion modal is open.
 */
export function subscribeFloorRoomMapCheck(
  floor: string,
  onUpdate: (floorDoc: FloorRoomMapDoc | null) => void,
  onError?: (info: { permissionDenied: boolean }) => void
): () => void {
  const cleanFloor = floor.trim().toUpperCase();
  if (!cleanFloor) {
    onUpdate(null);
    return () => {};
  }
  const floorRef = doc(firestoreDb, ROOM_MAP_CHECKS_COLLECTION, cleanFloor);
  const unsubscribe = onSnapshot(
    floorRef,
    (snap) => {
      if (!snap.exists()) {
        const localAll = loadLocalRoomMapChecksCache();
        if (localAll[cleanFloor]) {
          delete localAll[cleanFloor];
          saveLocalRoomMapChecksCache(localAll);
        }
        onUpdate(null);
        return;
      }
      const cleanDoc = sanitizeFloorRoomMapDoc(cleanFloor, snap.data());
      const localAll = loadLocalRoomMapChecksCache();
      localAll[cleanFloor] = cleanDoc;
      saveLocalRoomMapChecksCache(localAll);
      invalidateCollectionReadCache(ROOM_MAP_CHECKS_COLLECTION);
      onUpdate(cleanDoc);
    },
    (err) => {
      if (isQuotaExceededError(err)) {
        setWriteQuotaExhausted(true);
      }
      const denied = isPermissionDeniedError(err);
      if (denied) {
        logFirestoreError(
          err,
          OperationType.GET,
          `${ROOM_MAP_CHECKS_COLLECTION}/${cleanFloor}`
        );
      }
      const local = loadLocalRoomMapChecksCache()[cleanFloor] || null;
      onUpdate(local);
      onError?.({ permissionDenied: denied });
    }
  );
  return unsubscribe;
}

/* ========================================================================== *
 * HSE RISK ASSESSMENTS (`risk_assessments/{assessmentId}`)
 * ISO 45001 / Safehotels · Lazy-loaded ONLY when `تقييم المخاطر (HSE)` opens
 * 60-second TTL cache · ZERO startup reads · Local cache fallback on deny
 * ========================================================================== */

function sanitizeRiskAssessmentRecord(
  docId: string,
  raw: unknown
): RiskAssessmentRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = normalizeInput(r.id) || docId;
  if (!id) return null;
  const cleanFloor = normalizeInput(r.floor).slice(0, 32) || 'P11';
  const cleanDepartment =
    normalizeInput(r.department).slice(0, 200) || 'إدارة السلامة والصحة المهنية';
  const cleanAssessorName =
    normalizeInput(r.assessorName).slice(0, 200) || 'موظف السلامة';
  const cleanActivity =
    normalizeInput(r.activityDescription).slice(0, 2000) || 'تقييم مخاطر ميداني';
  return stripUndefinedDeep({
    ...(r as unknown as RiskAssessmentRecord),
    id,
    floor: cleanFloor,
    department: cleanDepartment,
    assessorName: cleanAssessorName,
    activityDescription: cleanActivity,
    hazardRows: Array.isArray(r.hazardRows) ? r.hazardRows.slice(0, 100) : [],
    exposedGroups: Array.isArray(r.exposedGroups)
      ? r.exposedGroups.slice(0, 8)
      : [],
    selectedHazards:
      r.selectedHazards && typeof r.selectedHazards === 'object'
        ? (r.selectedHazards as Record<string, string[]>)
        : {},
    createdAt:
      typeof r.createdAt === 'string' && r.createdAt
        ? r.createdAt
        : new Date().toISOString(),
    updatedAt:
      typeof r.updatedAt === 'string' && r.updatedAt
        ? r.updatedAt
        : new Date().toISOString(),
  }) as RiskAssessmentRecord;
}

function sortRiskAssessmentsDesc(
  items: RiskAssessmentRecord[]
): RiskAssessmentRecord[] {
  return [...items].sort((a, b) =>
    String(b.updatedAt || b.createdAt || '').localeCompare(
      String(a.updatedAt || a.createdAt || '')
    )
  );
}

function loadLocalRiskAssessmentsCache(): RiskAssessmentRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_RISK_ASSESSMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: RiskAssessmentRecord[] = [];
    for (const item of parsed) {
      const clean = sanitizeRiskAssessmentRecord(
        String((item as { id?: unknown })?.id || ''),
        item
      );
      if (clean) out.push(clean);
    }
    return sortRiskAssessmentsDesc(out);
  } catch {
    return [];
  }
}

function saveLocalRiskAssessmentsCache(items: RiskAssessmentRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LOCAL_RISK_ASSESSMENTS_KEY,
      JSON.stringify(sortRiskAssessmentsDesc(items).slice(0, 120))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export interface RiskAssessmentsLoadResult {
  records: RiskAssessmentRecord[];
  permissionDenied: boolean;
  error?: string;
}

/**
 * Lazy-loads saved HSE risk assessments (`risk_assessments`, max 100 docs)
 * with a 60-second TTL cache. NEVER called on app startup or on other tabs.
 */
export async function loadRiskAssessmentsFromFirestore(options?: {
  forceRefresh?: boolean;
}): Promise<RiskAssessmentsLoadResult> {
  const cacheKey = `${RISK_ASSESSMENTS_COLLECTION}:all`;
  const result = await runCachedCollectionRead<RiskAssessmentsLoadResult>(
    cacheKey,
    async () => {
      const localFallback = loadLocalRiskAssessmentsCache();
      try {
        const snap = await getDocs(
          query(collection(firestoreDb, RISK_ASSESSMENTS_COLLECTION), limit(100))
        );
        if (snap.metadata?.fromCache && snap.empty && localFallback.length > 0) {
          return {
            records: localFallback,
            permissionDenied: false,
            error: 'offline-cache',
          };
        }
        const remoteMap = new Map<string, RiskAssessmentRecord>();
        for (const d of snap.docs) {
          const clean = sanitizeRiskAssessmentRecord(d.id, d.data());
          if (clean) remoteMap.set(clean.id, clean);
        }
        const sorted = sortRiskAssessmentsDesc(Array.from(remoteMap.values()));
        // Update local cache ONLY after a confirmed live Firestore fetch
        if (!snap.metadata?.fromCache) {
          saveLocalRiskAssessmentsCache(sorted);
        }
        return { records: sorted, permissionDenied: false };
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
        }
        logFirestoreError(err, OperationType.LIST, RISK_ASSESSMENTS_COLLECTION);
        if (isPermissionDeniedError(err)) {
          return {
            records: localFallback,
            permissionDenied: true,
            error: 'permission-denied',
          };
        }
        const errCode =
          err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
            ? (err as { code: string }).code
            : 'network-error';
        return {
          records: localFallback,
          permissionDenied: false,
          error: errCode,
        };
      }
    },
    Boolean(options?.forceRefresh)
  );
  if (result.error || result.permissionDenied) {
    invalidateCollectionReadCache(RISK_ASSESSMENTS_COLLECTION);
  }
  return result;
}

/**
 * Saves or updates a single HSE risk assessment document in `risk_assessments/{id}`.
 * Awaits Firestore write FIRST; updates local cache and invalidates the 60s read cache ONLY on confirmed success.
 */
export async function saveRiskAssessmentToFirestore(
  record: RiskAssessmentRecord
): Promise<FirestoreWriteResult & { permissionDenied?: boolean }> {
  const cleanRecord = sanitizeRiskAssessmentRecord(record.id, record);
  if (!cleanRecord) {
    return { ok: false, mode: activeStorageMode, error: 'invalid-record' };
  }

  if (writeQuotaExhausted) {
    return quotaBlockedResult();
  }

  try {
    await withWriteTimeout(
      setDoc(
        doc(firestoreDb, RISK_ASSESSMENTS_COLLECTION, cleanRecord.id),
        stripUndefinedDeep(cleanRecord)
      )
    );
    const localExisting = loadLocalRiskAssessmentsCache().filter(
      (item) => item.id !== cleanRecord.id
    );
    saveLocalRiskAssessmentsCache([cleanRecord, ...localExisting]);
    invalidateCollectionReadCache(RISK_ASSESSMENTS_COLLECTION);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      setWriteQuotaExhausted(true);
      logFirestoreError(
        err,
        OperationType.WRITE,
        `${RISK_ASSESSMENTS_COLLECTION}/${cleanRecord.id}`
      );
      return quotaBlockedResult();
    }
    logFirestoreError(
      err,
      OperationType.WRITE,
      `${RISK_ASSESSMENTS_COLLECTION}/${cleanRecord.id}`
    );
    if (isPermissionDeniedError(err)) {
      return {
        ok: false,
        mode: activeStorageMode,
        permissionDenied: true,
        error: 'permission-denied',
      };
    }
    return {
      ok: false,
      mode: activeStorageMode,
      error: toErrorMessage(err),
    };
  }
}

/* ========================================================================== *
 * ACTIVE WORKS TRACKING (`active_works/{workId}`)
 * 100% Tap-Only Ongoing Hotel Works integrated with Shift Handover
 * - Open works (`in_progress` | `paused`) queried lightly (typically 0-5 docs)
 * - Full history (max 60 newest-first) loaded lazily ONLY on the Active Works screen
 * ========================================================================== */

function normalizeActiveWorkStatus(raw: unknown): ActiveWorkStatus {
  if (raw === 'paused' || raw === 'completed' || raw === 'cancelled') {
    return raw;
  }
  return 'in_progress';
}

function sanitizeActiveWorkRecord(
  docId: string,
  raw: unknown
): ActiveWorkRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = normalizeInput(r.id) || docId;
  if (!id) return null;
  const floor = normalizeInput(r.floor).slice(0, 32) || 'P11';
  const zone = normalizeInput(r.zone).slice(0, 120) || undefined;
  const workType = normalizeInput(r.workType).slice(0, 120) || 'أعمال صيانة';
  const workDetail =
    normalizeInput(r.workDetail).slice(0, 160) || 'متابعة موقع';
  const cancelledAtRaw =
    typeof r.cancelledAt === 'string' && r.cancelledAt.trim()
      ? r.cancelledAt.trim().slice(0, 64)
      : undefined;
  const isSoftCancelled =
    r.status === 'cancelled' ||
    r.isCancelled === true ||
    Boolean(cancelledAtRaw);
  const status: ActiveWorkStatus = isSoftCancelled
    ? 'cancelled'
    : normalizeActiveWorkStatus(r.status);
  const createdAt =
    typeof r.createdAt === 'string' && r.createdAt
      ? r.createdAt
      : new Date().toISOString();
  const updatedAt =
    typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : createdAt;
  const createdById = normalizeInput(r.createdById).slice(0, 128) || 'system';
  const createdByName =
    normalizeInput(r.createdByName).slice(0, 200) || 'فريق السلامة';
  const lastUpdatedById =
    normalizeInput(r.lastUpdatedById).slice(0, 128) || createdById;
  const lastUpdatedByName =
    normalizeInput(r.lastUpdatedByName).slice(0, 200) || createdByName;
  const completedAt =
    typeof r.completedAt === 'string' && r.completedAt.trim()
      ? r.completedAt.trim().slice(0, 64)
      : undefined;
  const cancelledById =
    isSoftCancelled && typeof r.cancelledById === 'string'
      ? normalizeInput(r.cancelledById).slice(0, 128) || undefined
      : undefined;
  const cancelledByName =
    isSoftCancelled && typeof r.cancelledByName === 'string'
      ? normalizeInput(r.cancelledByName).slice(0, 200) || undefined
      : undefined;
  const cancelReason =
    isSoftCancelled && typeof r.cancelReason === 'string'
      ? normalizeInput(r.cancelReason).slice(0, 200) || undefined
      : undefined;

  const rawTimeline = Array.isArray(r.timeline) ? r.timeline : [];
  const timeline: ActiveWorkTimelineEntry[] = rawTimeline
    .slice(-60)
    .map((entry) => {
      const e = (entry && typeof entry === 'object'
        ? entry
        : {}) as Record<string, unknown>;
      return {
        status: normalizeActiveWorkStatus(e.status),
        reason: normalizeInput(e.reason).slice(0, 200) || 'تحديث الحالة',
        byId: normalizeInput(e.byId).slice(0, 128) || lastUpdatedById,
        byName: normalizeInput(e.byName).slice(0, 200) || lastUpdatedByName,
        at:
          typeof e.at === 'string' && e.at.trim()
            ? e.at.trim().slice(0, 64)
            : updatedAt,
      };
    });

  return stripUndefinedDeep({
    id,
    floor,
    zone,
    workType,
    workDetail,
    status,
    createdById,
    createdByName,
    createdAt,
    lastUpdatedById,
    lastUpdatedByName,
    updatedAt,
    completedAt,
    ...(isSoftCancelled
      ? {
          isCancelled: true,
          cancelledAt: cancelledAtRaw || updatedAt,
          cancelledById: cancelledById || lastUpdatedById,
          cancelledByName: cancelledByName || lastUpdatedByName,
          cancelReason,
        }
      : {}),
    timeline,
  }) as ActiveWorkRecord;
}

/**
 * Converts an in-app ActiveWorkRecord into a Firestore payload compliant with
 * unchanged `firestore.rules` (`status in ['in_progress', 'paused', 'completed']`).
 * Soft-cancelled records persist `status: 'completed'` + `isCancelled: true` + `cancelledAt`
 * and hydrate seamlessly back to `'cancelled'` on every device.
 */
function toFirestoreActiveWorkWireDoc(
  cleanRecord: ActiveWorkRecord
): Record<string, unknown> {
  if (cleanRecord.status === 'cancelled') {
    const cancelTime = cleanRecord.cancelledAt || cleanRecord.updatedAt;
    return stripUndefinedDeep({
      ...cleanRecord,
      status: 'completed',
      isCancelled: true,
      cancelledAt: cancelTime,
      cancelledById: cleanRecord.cancelledById || cleanRecord.lastUpdatedById,
      cancelledByName:
        cleanRecord.cancelledByName || cleanRecord.lastUpdatedByName,
      cancelReason: cleanRecord.cancelReason,
      completedAt: cleanRecord.completedAt || cancelTime,
    }) as Record<string, unknown>;
  }
  const rest: Record<string, unknown> = { ...cleanRecord };
  delete rest.isCancelled;
  delete rest.cancelledAt;
  delete rest.cancelledById;
  delete rest.cancelledByName;
  delete rest.cancelReason;
  return stripUndefinedDeep(rest) as Record<string, unknown>;
}

function sortActiveWorksPinnedOpenDesc(
  items: ActiveWorkRecord[]
): ActiveWorkRecord[] {
  return [...items].sort((a, b) => {
    const aOpen = a.status === 'in_progress' || a.status === 'paused' ? 0 : 1;
    const bOpen = b.status === 'in_progress' || b.status === 'paused' ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return String(b.updatedAt || b.createdAt || '').localeCompare(
      String(a.updatedAt || a.createdAt || '')
    );
  });
}

function loadLocalActiveWorksCache(): ActiveWorkRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ACTIVE_WORKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: ActiveWorkRecord[] = [];
    for (const item of parsed) {
      const clean = sanitizeActiveWorkRecord(
        String((item as { id?: unknown })?.id || ''),
        item
      );
      if (clean) out.push(clean);
    }
    return sortActiveWorksPinnedOpenDesc(out);
  } catch {
    return [];
  }
}

function saveLocalActiveWorksCache(items: ActiveWorkRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LOCAL_ACTIVE_WORKS_KEY,
      JSON.stringify(
        sortActiveWorksPinnedOpenDesc(items).slice(0, MAX_ACTIVE_WORKS_DOCS)
      )
    );
  } catch {
    // Ignore storage quota errors
  }
}

export interface ActiveWorksLoadResult {
  records: ActiveWorkRecord[];
  permissionDenied: boolean;
  error?: string;
  fromCache?: boolean;
}

/**
 * Extracts a clean, displayable Firestore error code (e.g. `permission-denied`,
 * `failed-precondition`, `unavailable`, `resource-exhausted`).
 */
function extractActiveWorksErrorCode(err: unknown): string {
  if (isPermissionDeniedError(err)) return 'permission-denied';
  if (isQuotaExceededError(err)) return 'resource-exhausted';
  const rawCode = (err as { code?: unknown })?.code;
  if (typeof rawCode === 'string' && rawCode.trim()) {
    return rawCode.trim();
  }
  const rawMsg = (err as { message?: unknown })?.message;
  if (typeof rawMsg === 'string' && rawMsg.trim()) {
    return rawMsg.trim().slice(0, 80);
  }
  return 'unknown-error';
}

/**
 * Simple capped Firestore query for `active_works` (`limit(60)` only — NO compound
 * `where` + `orderBy` composite index required). All sorting & open-work pinning is
 * performed deterministically in JavaScript via `sortActiveWorksPinnedOpenDesc`.
 */
async function fetchActiveWorksSnap(
  maxDocs: number,
  fromServer: boolean
): Promise<QuerySnapshot<DocumentData>> {
  const simpleQuery: Query<DocumentData> = query(
    collection(firestoreDb, ACTIVE_WORKS_COLLECTION),
    limit(maxDocs)
  );
  if (!fromServer) {
    return getDocs(simpleQuery);
  }
  try {
    return await getDocsFromServer(simpleQuery);
  } catch (err) {
    if (
      isQuotaExceededError(err) ||
      isPermissionDeniedError(err) ||
      extractActiveWorksErrorCode(err) === 'failed-precondition'
    ) {
      throw err;
    }
    // Only fall back to local/default SDK read when offline/unavailable
    throw err;
  }
}

/**
 * Lightweight query fetching open active works (`in_progress` | `paused`) using a
 * simple capped `limit(60)` query with in-memory filtering & sorting (zero composite indexes).
 */
export async function loadOpenActiveWorksFromFirestore(options?: {
  forceRefresh?: boolean;
}): Promise<ActiveWorksLoadResult> {
  const forceRefresh = Boolean(options?.forceRefresh);
  const cacheKey = `${ACTIVE_WORKS_COLLECTION}:open`;
  const result = await runCachedCollectionRead<ActiveWorksLoadResult>(
    cacheKey,
    async () => {
      const localOpenFallback = loadLocalActiveWorksCache().filter(
        (w) => w.status === 'in_progress' || w.status === 'paused'
      );
      try {
        const snap = await fetchActiveWorksSnap(
          MAX_ACTIVE_WORKS_DOCS,
          forceRefresh
        );
        const remoteMap = new Map<string, ActiveWorkRecord>();
        for (const d of snap.docs) {
          const clean = sanitizeActiveWorkRecord(d.id, d.data());
          if (clean) remoteMap.set(clean.id, clean);
        }
        const sortedAll = sortActiveWorksPinnedOpenDesc(
          Array.from(remoteMap.values())
        );
        saveLocalActiveWorksCache(sortedAll);
        const sortedOpen = sortedAll.filter(
          (w) => w.status === 'in_progress' || w.status === 'paused'
        );
        return {
          records: sortedOpen,
          permissionDenied: false,
          fromCache: false,
        };
      } catch (err) {
        const errCode = extractActiveWorksErrorCode(err);
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
        }
        const permissionDenied = isPermissionDeniedError(err);
        logFirestoreError(err, OperationType.LIST, ACTIVE_WORKS_COLLECTION);
        return {
          records: localOpenFallback,
          permissionDenied,
          error: errCode,
          fromCache: true,
        };
      }
    },
    forceRefresh
  );

  if (result.permissionDenied || result.error) {
    invalidateCollectionReadCache(ACTIVE_WORKS_COLLECTION);
  }
  return result;
}

/**
 * Loads Active Works (`active_works`, capped at 60 docs) with a simple `limit(60)` query
 * and in-memory sorting (open works pinned at top, newest first). When `forceRefresh` is true
 * (clicking "تحديث"), explicitly fetches fresh documents from Cloud Firestore server.
 */
export async function loadActiveWorksFromFirestore(options?: {
  forceRefresh?: boolean;
}): Promise<ActiveWorksLoadResult> {
  const forceRefresh = Boolean(options?.forceRefresh);
  if (forceRefresh) {
    invalidateCollectionReadCache(ACTIVE_WORKS_COLLECTION);
  }
  const cacheKey = `${ACTIVE_WORKS_COLLECTION}:all`;
  const result = await runCachedCollectionRead<ActiveWorksLoadResult>(
    cacheKey,
    async () => {
      const localFallback = loadLocalActiveWorksCache();
      try {
        const snap = await fetchActiveWorksSnap(
          MAX_ACTIVE_WORKS_DOCS,
          forceRefresh
        );
        const remoteMap = new Map<string, ActiveWorkRecord>();
        for (const d of snap.docs) {
          const clean = sanitizeActiveWorkRecord(d.id, d.data());
          if (clean) remoteMap.set(clean.id, clean);
        }
        const sorted = sortActiveWorksPinnedOpenDesc(
          Array.from(remoteMap.values())
        );
        saveLocalActiveWorksCache(sorted);
        return {
          records: sorted,
          permissionDenied: false,
          fromCache: false,
        };
      } catch (err) {
        const errCode = extractActiveWorksErrorCode(err);
        if (isQuotaExceededError(err)) {
          setWriteQuotaExhausted(true);
        }
        const permissionDenied = isPermissionDeniedError(err);
        logFirestoreError(err, OperationType.LIST, ACTIVE_WORKS_COLLECTION);
        return {
          records: localFallback,
          permissionDenied,
          error: errCode,
          fromCache: true,
        };
      }
    },
    forceRefresh
  );

  if (result.permissionDenied || result.error) {
    invalidateCollectionReadCache(ACTIVE_WORKS_COLLECTION);
  }
  return result;
}

/**
 * Real-time bounded Cloud Firestore listener for `active_works` using a simple `limit(60)` query
 * (NO compound `where`/`orderBy` composite index required). Attached ONCE while "الأعمال الجارية"
 * is open and cleaned up on unmount.
 */
export function subscribeActiveWorks(
  onUpdate: (records: ActiveWorkRecord[]) => void,
  onError?: (info: { permissionDenied: boolean; error: string }) => void
): () => void {
  const simpleQuery: Query<DocumentData> = query(
    collection(firestoreDb, ACTIVE_WORKS_COLLECTION),
    limit(MAX_ACTIVE_WORKS_DOCS)
  );
  return onSnapshot(
    simpleQuery,
    (snap) => {
      const remoteMap = new Map<string, ActiveWorkRecord>();
      for (const d of snap.docs) {
        const clean = sanitizeActiveWorkRecord(d.id, d.data());
        if (clean) remoteMap.set(clean.id, clean);
      }
      const sorted = sortActiveWorksPinnedOpenDesc(
        Array.from(remoteMap.values())
      );
      saveLocalActiveWorksCache(sorted);
      setCachedCollectionRead<ActiveWorksLoadResult>(
        `${ACTIVE_WORKS_COLLECTION}:all`,
        {
          records: sorted,
          permissionDenied: false,
          fromCache: false,
        }
      );
      onUpdate(sorted);
    },
    (err) => {
      if (isQuotaExceededError(err)) {
        setWriteQuotaExhausted(true);
      }
      const permissionDenied = isPermissionDeniedError(err);
      const errCode = extractActiveWorksErrorCode(err);
      logFirestoreError(err, OperationType.LIST, ACTIVE_WORKS_COLLECTION);
      onError?.({ permissionDenied, error: errCode });
    }
  );
}

/**
 * Saves a newly created Active Work document in `active_works/{id}`.
 * Immediately updates local offline cache and invalidates the 60s read cache.
 */
export async function saveActiveWorkToFirestore(
  record: ActiveWorkRecord
): Promise<FirestoreWriteResult & { permissionDenied?: boolean }> {
  const cleanRecord = sanitizeActiveWorkRecord(record.id, record);
  if (!cleanRecord) {
    return { ok: false, mode: activeStorageMode, error: 'invalid-record' };
  }

  const localExisting = loadLocalActiveWorksCache().filter(
    (item) => item.id !== cleanRecord.id
  );
  saveLocalActiveWorksCache([cleanRecord, ...localExisting]);
  invalidateCollectionReadCache(ACTIVE_WORKS_COLLECTION);

  try {
    await setDoc(
      doc(firestoreDb, ACTIVE_WORKS_COLLECTION, cleanRecord.id),
      toFirestoreActiveWorkWireDoc(cleanRecord)
    );
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    if (isQuotaExceededError(err)) {
      setWriteQuotaExhausted(true);
    }
    if (isPermissionDeniedError(err)) {
      logFirestoreError(
        err,
        OperationType.WRITE,
        `${ACTIVE_WORKS_COLLECTION}/${cleanRecord.id}`
      );
      return {
        ok: false,
        mode: activeStorageMode,
        permissionDenied: true,
        error: 'permission-denied',
      };
    }
    logFirestoreError(
      err,
      OperationType.WRITE,
      `${ACTIVE_WORKS_COLLECTION}/${cleanRecord.id}`
    );
    return handleWriteError(err);
  }
}

/**
 * Atomically updates an existing Active Work document via `updateDoc` + `arrayUnion`
 * on `timeline` so prior audit log entries (from any device) are NEVER overwritten or lost.
 * Falls back cleanly to `setDoc` only if the doc does not exist yet on server or reached the 60-entry cap.
 */
export async function appendActiveWorkUpdateToFirestore(
  updatedRecord: ActiveWorkRecord,
  newEntry: ActiveWorkTimelineEntry,
  options?: { includeDetails?: boolean }
): Promise<FirestoreWriteResult & { permissionDenied?: boolean }> {
  const cleanRecord = sanitizeActiveWorkRecord(updatedRecord.id, updatedRecord);
  if (!cleanRecord) {
    return { ok: false, mode: activeStorageMode, error: 'invalid-record' };
  }

  const cleanEntry: ActiveWorkTimelineEntry = {
    status: normalizeActiveWorkStatus(newEntry.status),
    reason: normalizeInput(newEntry.reason).slice(0, 200) || 'تحديث الحالة',
    byId: normalizeInput(newEntry.byId).slice(0, 128) || cleanRecord.lastUpdatedById,
    byName:
      normalizeInput(newEntry.byName).slice(0, 200) ||
      cleanRecord.lastUpdatedByName,
    at:
      typeof newEntry.at === 'string' && newEntry.at.trim()
        ? newEntry.at.trim().slice(0, 64)
        : cleanRecord.updatedAt,
  };

  const localExisting = loadLocalActiveWorksCache().filter(
    (item) => item.id !== cleanRecord.id
  );
  saveLocalActiveWorksCache([cleanRecord, ...localExisting]);
  invalidateCollectionReadCache(ACTIVE_WORKS_COLLECTION);

  const docRef = doc(firestoreDb, ACTIVE_WORKS_COLLECTION, cleanRecord.id);

  // If timeline is already at the 60-entry rules cap, trim cleanly via setDoc
  if (cleanRecord.timeline.length >= 60) {
    return saveActiveWorkToFirestore(cleanRecord);
  }

  const isSoftCancelled = cleanRecord.status === 'cancelled';
  const wireStatus = isSoftCancelled ? 'completed' : cleanRecord.status;
  const cancelTime = cleanRecord.cancelledAt || cleanRecord.updatedAt;

  const patch: Record<string, unknown> = {
    status: wireStatus,
    lastUpdatedById: cleanRecord.lastUpdatedById,
    lastUpdatedByName: cleanRecord.lastUpdatedByName,
    updatedAt: cleanRecord.updatedAt,
    timeline: arrayUnion(cleanEntry),
    ...(options?.includeDetails
      ? {
          floor: cleanRecord.floor,
          zone: cleanRecord.zone ? cleanRecord.zone : deleteField(),
          workType: cleanRecord.workType,
          workDetail: cleanRecord.workDetail,
        }
      : {}),
    ...(isSoftCancelled
      ? {
          isCancelled: true,
          cancelledAt: cancelTime,
          cancelledById:
            cleanRecord.cancelledById || cleanRecord.lastUpdatedById,
          cancelledByName:
            cleanRecord.cancelledByName || cleanRecord.lastUpdatedByName,
          cancelReason: cleanRecord.cancelReason || cleanEntry.reason,
          completedAt: cleanRecord.completedAt || cancelTime,
        }
      : {
          isCancelled: false,
          cancelledAt: deleteField(),
          cancelledById: deleteField(),
          cancelledByName: deleteField(),
          cancelReason: deleteField(),
          completedAt:
            cleanRecord.status === 'completed'
              ? cleanRecord.completedAt || cleanRecord.updatedAt
              : deleteField(),
        }),
  };

  try {
    await updateDoc(docRef, patch);
    activeStorageMode = 'collections';
    return { ok: true, mode: 'collections' };
  } catch (err) {
    const code = extractActiveWorksErrorCode(err);
    if (code === 'not-found') {
      return saveActiveWorkToFirestore(cleanRecord);
    }
    if (isQuotaExceededError(err)) {
      setWriteQuotaExhausted(true);
    }
    if (isPermissionDeniedError(err)) {
      logFirestoreError(
        err,
        OperationType.WRITE,
        `${ACTIVE_WORKS_COLLECTION}/${cleanRecord.id}`
      );
      return {
        ok: false,
        mode: activeStorageMode,
        permissionDenied: true,
        error: 'permission-denied',
      };
    }
    logFirestoreError(
      err,
      OperationType.WRITE,
      `${ACTIVE_WORKS_COLLECTION}/${cleanRecord.id}`
    );
    return handleWriteError(err);
  }
}







