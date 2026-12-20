// (OfflineQueueService.ts) خدمة الطابور المحلي للعمليات أثناء انقطاع الشبكة
const QUEUE_STORAGE_KEY = 'hse_offline_write_queue';
const MAX_OFFLINE_QUEUE_ITEMS = 200;
export const MAX_OFFLINE_QUEUE_RETRIES = 3;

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
    message.includes('failed-precondition') ||
    message.includes('failed_precondition') ||
    message.includes('document path') ||
    message.includes('out-of-range') ||
    message.includes('status 400') ||
    message.includes('status 403')
  );
}

type PendingCountListener = (count: number) => void;

const listeners = new Set<PendingCountListener>();
let activeFlushPromise: Promise<boolean> | null = null;

function sanitizeAttempts(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return 0;
  return Math.floor(raw);
}

function readQueue(): QueueItem[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is QueueItem =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          (item.action === 'create' || item.action === 'update') &&
          typeof item.collection === 'string' &&
          item.collection.length > 0 &&
          typeof item.data === 'object' &&
          item.data !== null
      )
      .map((item) => ({
        ...item,
        attempts: sanitizeAttempts(item.attempts),
      }))
      .filter((item) => (item.attempts ?? 0) < MAX_OFFLINE_QUEUE_RETRIES);
  } catch {
    return [];
  }
}

function writeQueue(queue: QueueItem[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const active = queue.filter(
      (item) => sanitizeAttempts(item.attempts) < MAX_OFFLINE_QUEUE_RETRIES
    );
    if (active.length === 0) {
      window.localStorage.removeItem(QUEUE_STORAGE_KEY);
    } else {
      const bounded = active.slice(-MAX_OFFLINE_QUEUE_ITEMS);
      window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(bounded));
    }
    notifyListeners(active.length);
    return;
  } catch {
    // Ignore localStorage quota errors gracefully
  }
  notifyListeners(queue.length);
}

function notifyListeners(count: number): void {
  listeners.forEach((listener) => {
    try {
      listener(count);
    } catch {
      // Ignore subscriber errors
    }
  });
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
): void {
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
  writeQueue(next);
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

  // الاشتراك في تحديثات عدد العناصر المعلقة
  subscribe(listener: PendingCountListener): () => void {
    listeners.add(listener);
    listener(readQueue().length);
    return () => {
      listeners.delete(listener);
    };
  },

  // تفريغ الطابور بالكامل
  clear(): void {
    writeQueue([]);
  },

  // إرسال العناصر المعلقة مع حد أقصى 3 محاولات وتجاهل أخطاء الصلاحيات أو التحقق فوراً
  async flushQueue(
    syncToFirebase: OfflineQueueFlushHandler
  ): Promise<boolean> {
    if (activeFlushPromise) {
      return activeFlushPromise;
    }

    const snapshot = readQueue();
    if (snapshot.length === 0) {
      // Ensure any exhausted entries persisted from earlier versions are pruned
      writeQueue([]);
      return true;
    }

    const snapshotIds = new Set(snapshot.map((item) => item.id));

    activeFlushPromise = (async () => {
      try {
        const result = await syncToFirebase(snapshot);

        if (typeof result === 'boolean') {
          if (result) {
            const latest = readQueue();
            const remaining = latest.filter((item) => !snapshotIds.has(item.id));
            writeQueue(remaining);
            return true;
          }
          applyRetryBumpForSnapshot(snapshotIds, 'Sync failed', false);
          return false;
        }

        // Structured per-item settlement: remove succeeded & non-retryable dropped items,
        // increment attempts for retryable failures, and auto-drop once attempts >= 3.
        const succeededSet = new Set(result.succeededIds || []);
        const droppedSet = new Set(result.droppedIds || []);
        const retryableErrors = result.retryableErrors || {};

        const latest = readQueue();
        const remaining: QueueItem[] = [];

        for (const item of latest) {
          if (!snapshotIds.has(item.id)) {
            remaining.push(item);
            continue;
          }
          if (succeededSet.has(item.id) || droppedSet.has(item.id)) {
            continue;
          }
          if (Object.prototype.hasOwnProperty.call(retryableErrors, item.id)) {
            const nextAttempts = sanitizeAttempts(item.attempts) + 1;
            if (nextAttempts < MAX_OFFLINE_QUEUE_RETRIES) {
              remaining.push({
                ...item,
                attempts: nextAttempts,
                lastError: retryableErrors[item.id],
              });
            }
            continue;
          }
          // Left untouched (e.g. stopped early due to quota): keep without burning an attempt
          remaining.push(item);
        }

        writeQueue(remaining);
        return succeededSet.size > 0 || remaining.length === 0;
      } catch (error) {
        const dropImmediately = isNonRetryableQueueError(error);
        const errMsg = error instanceof Error ? error.message : String(error);
        console.warn(
          dropImmediately
            ? 'Discarding non-retryable offline queue items (permission/validation error):'
            : 'Offline queue sync attempt failed:',
          error
        );
        applyRetryBumpForSnapshot(snapshotIds, errMsg, dropImmediately);
        return false;
      } finally {
        activeFlushPromise = null;
      }
    })();

    return activeFlushPromise;
  },
};
