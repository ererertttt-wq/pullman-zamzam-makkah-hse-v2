// (OfflineQueueService.ts) خدمة الطابور المحلي للعمليات أثناء انقطاع الشبكة
const QUEUE_STORAGE_KEY = 'hse_offline_write_queue';
const MAX_OFFLINE_QUEUE_ITEMS = 200;
export const MAX_OFFLINE_QUEUE_RETRIES = 3;
export const OFFLINE_QUEUE_FLUSH_TIMEOUT_MS = 10_000;

export interface QueueItem {
  id: string;
  action: 'create' | 'update';
  collection: string;
  docId?: string;
  data: Record<string, unknown>;
  timestamp: string;
  attempts?: number;
  lastError?: string;
}

export interface OfflineQueueFlushOutcome {
  succeededIds: string[];
  droppedIds: string[];
  retryableErrors?: Record<string, string>;
  stoppedEarlyForQuota?: boolean;
}

export type OfflineQueueFlushHandler = (
  items: QueueItem[]
) => Promise<boolean | OfflineQueueFlushOutcome>;

export type OfflineQueueFlushState = 'idle' | 'syncing' | 'failed' | 'timeout';

export interface OfflineQueueStatus {
  pendingCount: number;
  state: OfflineQueueFlushState;
  lastError: string | null;
}

/**
 * Returns true when an error is caused by Firestore permissions or invalid payload/schema
 * validation — retrying such operations will never succeed and only wastes Spark quota.
 */
export function isNonRetryableQueueError(err: unknown): boolean {
  if (!err) return false;
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '').toLowerCase()
      : '';
  const message = (
    err instanceof Error ? err.message : typeof err === 'string' ? err : String(err)
  ).toLowerCase();

  const nonRetryableCodes = [
    'permission-denied',
    'permission_denied',
    'unauthenticated',
    'invalid-argument',
    'invalid_argument',
    'failed-precondition',
    'failed_precondition',
    'out-of-range',
    'out_of_range',
    'unimplemented',
    'already-exists',
    'already_exists',
    'not-found',
    'not_found',
    'data-loss',
    'data_loss',
  ];
  if (nonRetryableCodes.some((c) => code.includes(c))) {
    return true;
  }

  return (
    message.includes('permission-denied') ||
    message.includes('permission_denied') ||
    message.includes('missing or insufficient permissions') ||
    message.includes('insufficient permissions') ||
    message.includes('unauthenticated') ||
    message.includes('invalid-argument') ||
    message.includes('invalid_argument') ||
    message.includes('invalid data') ||
    message.includes('unsupported field value') ||
    message.includes('cannot be undefined') ||
    message.includes('exceeds the maximum allowed size') ||
    message.includes('invalid nested entity') ||
    message.includes('invalid document reference') ||
    message.includes('failed-precondition') ||
    message.includes('failed_precondition') ||
    message.includes('document path') ||
    message.includes('out-of-range') ||
    message.includes('status 400') ||
    message.includes('status 401') ||
    message.includes('status 403') ||
    message.includes('status 404')
  );
}

type PendingCountListener = (count: number) => void;
type QueueStatusListener = (status: OfflineQueueStatus) => void;

const listeners = new Set<PendingCountListener>();
const statusListeners = new Set<QueueStatusListener>();
let activeFlushPromise: Promise<boolean> | null = null;
let flushState: OfflineQueueFlushState = 'idle';
let lastFlushError: string | null = null;

function sanitizeAttempts(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return 0;
  return Math.floor(raw);
}

function isValidQueueItem(item: unknown): item is QueueItem {
  if (!item || typeof item !== 'object') return false;
  const rec = item as Partial<QueueItem>;
  return (
    typeof rec.id === 'string' &&
    rec.id.length > 0 &&
    (rec.action === 'create' || rec.action === 'update') &&
    typeof rec.collection === 'string' &&
    rec.collection.length > 0 &&
    typeof rec.data === 'object' &&
    rec.data !== null
  );
}

function readQueue(): QueueItem[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      window.localStorage.removeItem(QUEUE_STORAGE_KEY);
      return [];
    }

    const active: QueueItem[] = [];
    let pruned = false;

    for (const rawItem of parsed) {
      if (!isValidQueueItem(rawItem)) {
        pruned = true;
        continue;
      }
      const attempts = sanitizeAttempts(rawItem.attempts);
      if (
        attempts >= MAX_OFFLINE_QUEUE_RETRIES ||
        (rawItem.lastError && isNonRetryableQueueError(rawItem.lastError))
      ) {
        pruned = true;
        continue;
      }
      active.push({
        ...rawItem,
        attempts,
      });
    }

    // Persist pruned queue immediately so permanently failed / exhausted items
    // never resurface or re-trigger the syncing indicator on reload.
    if (pruned) {
      if (active.length === 0) {
        window.localStorage.removeItem(QUEUE_STORAGE_KEY);
      } else {
        const bounded = active.slice(-MAX_OFFLINE_QUEUE_ITEMS);
        window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(bounded));
      }
    }

    return active;
  } catch {
    return [];
  }
}

function buildStatus(pendingCount: number): OfflineQueueStatus {
  if (pendingCount === 0) {
    return { pendingCount: 0, state: 'idle', lastError: null };
  }
  return {
    pendingCount,
    state: flushState,
    lastError: lastFlushError,
  };
}

function notifyAll(count: number): void {
  if (count === 0) {
    flushState = 'idle';
    lastFlushError = null;
  }
  const status = buildStatus(count);
  listeners.forEach((listener) => {
    try {
      listener(count);
    } catch {
      // Ignore subscriber errors
    }
  });
  statusListeners.forEach((listener) => {
    try {
      listener(status);
    } catch {
      // Ignore subscriber errors
    }
  });
}

function setFlushState(
  nextState: OfflineQueueFlushState,
  error: string | null = null,
  knownCount?: number
): void {
  const count = knownCount ?? readQueue().length;
  if (count === 0) {
    flushState = 'idle';
    lastFlushError = null;
  } else {
    flushState = nextState;
    lastFlushError = error;
  }
  notifyAll(count);
}

function writeQueue(queue: QueueItem[]): number {
  const active = queue.filter(
    (item) =>
      sanitizeAttempts(item.attempts) < MAX_OFFLINE_QUEUE_RETRIES &&
      !(item.lastError && isNonRetryableQueueError(item.lastError))
  );
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (active.length === 0) {
        window.localStorage.removeItem(QUEUE_STORAGE_KEY);
      } else {
        const bounded = active.slice(-MAX_OFFLINE_QUEUE_ITEMS);
        window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(bounded));
      }
    }
  } catch {
    // Ignore localStorage quota errors gracefully
  }
  notifyAll(active.length);
  return active.length;
}

function resolveItemDocId(
  data: Record<string, unknown>,
  explicitDocId?: string
): string | undefined {
  if (explicitDocId && explicitDocId.trim()) return explicitDocId.trim();
  const rawId = data?.id;
  return typeof rawId === 'string' && rawId.trim() ? rawId.trim() : undefined;
}

function applyRetryBumpForSnapshot(
  snapshotIds: Set<string>,
  errorMessage: string,
  dropImmediately: boolean
): number {
  const latest = readQueue();
  const next: QueueItem[] = [];
  for (const item of latest) {
    if (!snapshotIds.has(item.id)) {
      next.push(item);
      continue;
    }
    if (dropImmediately) {
      continue;
    }
    const nextAttempts = sanitizeAttempts(item.attempts) + 1;
    if (nextAttempts < MAX_OFFLINE_QUEUE_RETRIES) {
      next.push({
        ...item,
        attempts: nextAttempts,
        lastError: errorMessage,
      });
    }
  }
  return writeQueue(next);
}

export const OfflineQueueService = {
  // حفظ الحركة محلياً في حال انقطاع الشبكة مع دمج التعديلات المكررة لنفس المستند
  enqueue(
    action: 'create' | 'update',
    collection: string,
    data: Record<string, unknown>,
    explicitDocId?: string
  ): QueueItem {
    const queue = readQueue();
    const docId = resolveItemDocId(data, explicitDocId);
    const timestamp = new Date().toISOString();

    const newItem: QueueItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action,
      collection,
      ...(docId ? { docId } : {}),
      data,
      timestamp,
      attempts: 0,
    };

    // Coalesce repeated offline writes to the exact same collection + docId
    const existingIdx = docId
      ? queue.findIndex(
          (item) =>
            item.collection === collection &&
            resolveItemDocId(item.data, item.docId) === docId
        )
      : -1;

    if (existingIdx >= 0) {
      const existing = queue[existingIdx];
      queue[existingIdx] = {
        ...newItem,
        action: existing.action === 'create' ? 'create' : action,
        data:
          action === 'update'
            ? { ...existing.data, ...data }
            : data,
        attempts: 0,
      };
    } else {
      queue.push(newItem);
    }

    writeQueue(queue);
    return newItem;
  },

  // استرجاع نسخة من العناصر المعلقة في الطابور
  getQueue(): QueueItem[] {
    return readQueue();
  },

  // الحصول على عدد العناصر المعلقة
  getPendingCount(): number {
    return readQueue().length;
  },

  // الحصول على الحالة الحالية للطابور (العدد + حالة المزامنة + آخر خطأ)
  getStatus(): OfflineQueueStatus {
    return buildStatus(readQueue().length);
  },

  // الاشتراك في تحديثات عدد العناصر المعلقة
  subscribe(listener: PendingCountListener): () => void {
    listeners.add(listener);
    listener(readQueue().length);
    return () => {
      listeners.delete(listener);
    };
  },

  // الاشتراك في الحالة الكاملة للطابور لمؤشر الواجهة
  subscribeStatus(listener: QueueStatusListener): () => void {
    statusListeners.add(listener);
    listener(buildStatus(readQueue().length));
    return () => {
      statusListeners.delete(listener);
    };
  },

  // تسجيل فشل أو انتهاء مهلة المزامنة لإيقاف المؤشر وإظهار خيار المسح
  markFlushFailed(errorMessage?: string, timedOut = false): void {
    const count = readQueue().length;
    if (count === 0) {
      setFlushState('idle', null, 0);
      return;
    }
    setFlushState(
      timedOut ? 'timeout' : 'failed',
      errorMessage || (timedOut ? 'Sync timed out' : 'Sync failed'),
      count
    );
  },

  // تفريغ الطابور المحلي بالكامل دون المساس ببيانات السحابة
  clear(): void {
    activeFlushPromise = null;
    flushState = 'idle';
    lastFlushError = null;
    writeQueue([]);
  },

  // إرسال العناصر المعلقة مع مهلة صارمة (10 ثوانٍ) وحد أقصى 3 محاولات وتجاهل الأخطاء الدائمة فوراً
  async flushQueue(
    syncToFirebase: OfflineQueueFlushHandler,
    timeoutMs: number = OFFLINE_QUEUE_FLUSH_TIMEOUT_MS
  ): Promise<boolean> {
    if (activeFlushPromise) {
      return activeFlushPromise;
    }

    const snapshot = readQueue();
    if (snapshot.length === 0) {
      writeQueue([]);
      return true;
    }

    const snapshotIds = new Set(snapshot.map((item) => item.id));
    setFlushState('syncing', null, snapshot.length);

    let timedOut = false;
    let timerId: ReturnType<typeof setTimeout> | undefined;
    let flushPromise: Promise<boolean> | null = null;

    flushPromise = (async (): Promise<boolean> => {
      try {
        const handlerPromise = Promise.resolve().then(() =>
          syncToFirebase(snapshot)
        );
        // Prevent unhandled rejection if timeout settles before handler rejects
        handlerPromise.catch(() => {});

        const timeoutPromise = new Promise<never>((_, reject) => {
          timerId = setTimeout(() => {
            timedOut = true;
            reject(new Error('OFFLINE_QUEUE_FLUSH_TIMEOUT'));
          }, timeoutMs);
        });

        const result = await Promise.race([handlerPromise, timeoutPromise]);

        if (timedOut) {
          return false;
        }

        if (typeof result === 'boolean') {
          if (result) {
            const latest = readQueue();
            const remaining = latest.filter((item) => !snapshotIds.has(item.id));
            const remainingCount = writeQueue(remaining);
            setFlushState('idle', null, remainingCount);
            return true;
          }
          const remainingCount = applyRetryBumpForSnapshot(
            snapshotIds,
            'Sync failed',
            false
          );
          if (remainingCount > 0) {
            setFlushState('failed', 'Sync failed', remainingCount);
          } else {
            setFlushState('idle', null, 0);
          }
          return false;
        }

        // Structured per-item settlement: remove succeeded & permanently failed items,
        // increment attempts for retryable or stalled items, and auto-drop once attempts >= 3.
        const succeededSet = new Set(result.succeededIds || []);
        const droppedSet = new Set(result.droppedIds || []);
        const retryableErrors = result.retryableErrors || {};

        const latest = readQueue();
        const remaining: QueueItem[] = [];
        let firstFailureMessage: string | null = null;

        for (const item of latest) {
          if (!snapshotIds.has(item.id)) {
            remaining.push(item);
            continue;
          }
          if (succeededSet.has(item.id) || droppedSet.has(item.id)) {
            continue;
          }
          const retryErr = Object.prototype.hasOwnProperty.call(
            retryableErrors,
            item.id
          )
            ? retryableErrors[item.id]
            : result.stoppedEarlyForQuota
              ? 'Firestore write quota exhausted'
              : 'Sync attempt incomplete';

          if (!firstFailureMessage) {
            firstFailureMessage = retryErr;
          }

          if (isNonRetryableQueueError(retryErr)) {
            continue;
          }

          const nextAttempts = sanitizeAttempts(item.attempts) + 1;
          if (nextAttempts < MAX_OFFLINE_QUEUE_RETRIES) {
            remaining.push({
              ...item,
              attempts: nextAttempts,
              lastError: retryErr,
            });
          }
        }

        const remainingCount = writeQueue(remaining);
        if (remainingCount === 0) {
          setFlushState('idle', null, 0);
          return true;
        }

        setFlushState(
          'failed',
          firstFailureMessage || 'Sync failed',
          remainingCount
        );
        return succeededSet.size > 0;
      } catch (error) {
        if (timedOut) {
          console.warn(
            `Offline queue flush timed out after ${timeoutMs}ms; stopping sync indicator.`
          );
          const remainingCount = applyRetryBumpForSnapshot(
            snapshotIds,
            'Sync timed out',
            false
          );
          if (remainingCount > 0) {
            setFlushState('timeout', 'Sync timed out', remainingCount);
          } else {
            setFlushState('idle', null, 0);
          }
          return false;
        }

        const dropImmediately = isNonRetryableQueueError(error);
        const errMsg = error instanceof Error ? error.message : String(error);
        console.warn(
          dropImmediately
            ? 'Discarding non-retryable offline queue items (permission/validation error):'
            : 'Offline queue sync attempt failed:',
          error
        );
        const remainingCount = applyRetryBumpForSnapshot(
          snapshotIds,
          errMsg,
          dropImmediately
        );
        if (remainingCount > 0) {
          setFlushState('failed', errMsg, remainingCount);
        } else {
          setFlushState('idle', null, 0);
        }
        return false;
      } finally {
        if (timerId !== undefined) {
          clearTimeout(timerId);
        }
        if (activeFlushPromise === flushPromise) {
          activeFlushPromise = null;
        }
      }
    })();

    activeFlushPromise = flushPromise;
    return flushPromise;
  },
};
