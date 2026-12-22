import { useEffect, useState } from 'react';
import { AlertCircle, RefreshCw, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import {
  OFFLINE_QUEUE_FLUSH_TIMEOUT_MS,
  OfflineQueueService,
  type OfflineQueueStatus,
} from '../services/OfflineQueueService';
import type { Language } from '../types';

interface OfflineIndicatorProps {
  lang: Language;
}

export function OfflineIndicator({ lang }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();
  const [queueStatus, setQueueStatus] = useState<OfflineQueueStatus>(() =>
    OfflineQueueService.getStatus()
  );
  const [uiTimedOut, setUiTimedOut] = useState(false);

  const { pendingCount, state } = queueStatus;

  useEffect(() => {
    return OfflineQueueService.subscribeStatus((next) => {
      setQueueStatus(next);
      if (next.pendingCount === 0 || next.state === 'syncing') {
        setUiTimedOut(false);
      }
    });
  }, []);

  // Strict UI failsafe: never allow the online syncing pill to spin longer than 10 seconds
  useEffect(() => {
    if (!isOnline || pendingCount === 0) {
      setUiTimedOut(false);
      return;
    }
    if (state === 'failed' || state === 'timeout') {
      return;
    }

    const timer = window.setTimeout(() => {
      setUiTimedOut(true);
      OfflineQueueService.markFlushFailed('Sync timed out', true);
    }, OFFLINE_QUEUE_FLUSH_TIMEOUT_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isOnline, pendingCount, state]);

  if (isOnline && pendingCount === 0) return null;

  const isStuckOrFailed =
    isOnline &&
    pendingCount > 0 &&
    (state === 'failed' || state === 'timeout' || uiTimedOut);

  const handleClearPending = () => {
    OfflineQueueService.clear();
    setUiTimedOut(false);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-4 inset-x-0 z-50 flex justify-center px-4 pointer-events-none"
    >
      <div className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3B443B]/95 text-white border border-[#4ADE80]/50 shadow-xl text-xs font-extrabold backdrop-blur-md">
        {isOnline ? (
          isStuckOrFailed ? (
            <>
              <AlertCircle className="w-4 h-4 text-[#4ADE80] shrink-0" />
              <span>
                {lang === 'ar'
                  ? `تعذرت مزامنة (${pendingCount}) عملية معلّقة مع السحابة`
                  : `Could not sync ${pendingCount} pending local operation(s)`}
              </span>
              <button
                type="button"
                onClick={handleClearPending}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/15 hover:bg-white/25 text-[#4ADE80] border border-[#4ADE80]/40 text-[11px] font-extrabold transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3 h-3 shrink-0" />
                <span>{lang === 'ar' ? 'مسح المعلّق' : 'Clear pending'}</span>
              </button>
            </>
          ) : (
            <>
              <RefreshCw className="w-4 h-4 text-[#4ADE80] shrink-0 animate-spin" />
              <span>
                {lang === 'ar'
                  ? `جاري مزامنة (${pendingCount}) عملية معلّقة مع السحابة...`
                  : `Syncing ${pendingCount} queued offline operation(s)...`}
              </span>
            </>
          )
        ) : (
          <>
            <WifiOff className="w-4 h-4 text-[#4ADE80] shrink-0" />
            <span>
              {lang === 'ar'
                ? pendingCount > 0
                  ? `أنت غير متصل بالإنترنت — محفوظ محلياً (${pendingCount}) عملية بانتظار المزامنة`
                  : 'أنت غير متصل بالإنترنت — يتم الحفظ محلياً مؤقتاً'
                : pendingCount > 0
                  ? `You are offline — ${pendingCount} queued change(s) pending sync`
                  : 'You are offline — showing cached interface'}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
