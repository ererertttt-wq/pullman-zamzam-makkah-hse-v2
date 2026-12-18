// (OfflineQueueService.ts) خدمة الطابور المحلي للعمليات أثناء انقطاع الشبكة
const QUEUE_STORAGE_KEY = 'hse_offline_write_queue';
const MAX_OFFLINE_QUEUE_ITEMS = 200;

export interface QueueItem {
  id: string;
  action: 'create' | 'update';
  collection: string;
  docId?: string;
  data: Record<string, unknown>;
  timestamp: string;
}

type PendingCountListener = (count: number) => void;

const listeners = new Set<PendingCountListener>();
let activeFlushPromise: Promise<boolean> | null = null;

function readQueue(): QueueItem[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueueItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        (item.action === 'create' || item.action === 'update') &&
        typeof item.collection === 'string' &&
        item.collection.length > 0 &&
        typeof item.data === 'object' &&
        item.data !== null
    );
  } catch {
    return [];
  }
}

function writeQueue(queue: QueueItem[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (queue.length === 0) {
      window.localStorage.removeItem(QUEUE_STORAGE_KEY);
    } else {
      const bounded = queue.slice(-MAX_OFFLINE_QUEUE_ITEMS);
      window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(bounded));
    }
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

  // إرسال البيانات المجمعة (Batch) عند عودة الاتصال
  async flushQueue(
    syncToFirebase: (items: QueueItem[]) => Promise<boolean>
  ): Promise<boolean> {
    if (activeFlushPromise) {
      return activeFlushPromise;
    }

    const snapshot = readQueue();
    if (snapshot.length === 0) return true;

    const snapshotIds = new Set(snapshot.map((item) => item.id));

    activeFlushPromise = (async () => {
      try {
        // إرسال جميع العناصر المخزنة دفعة واحدة بدلاً من طلبات منفصلة
        const success = await syncToFirebase(snapshot);
        if (success) {
          // الحفاظ على أي عناصر جديدة أُضيفت أثناء تنفيذ عملية الرفع
          const latest = readQueue();
          const remaining = latest.filter((item) => !snapshotIds.has(item.id));
          writeQueue(remaining);
          return true;
        }
        return false;
      } catch (error) {
        console.error('خطأ أثناء المزامنة:', error);
        return false;
      } finally {
        activeFlushPromise = null;
      }
    })();

    return activeFlushPromise;
  },
};
