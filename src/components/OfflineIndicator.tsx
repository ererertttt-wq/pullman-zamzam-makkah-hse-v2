import { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { OfflineQueueService } from '../services/OfflineQueueService';
import type { Language } from '../types';

interface OfflineIndicatorProps {
  lang: Language;
}

export function OfflineIndicator({ lang }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();
  const [pendingCount, setPendingCount] = useState<number>(() =>
    OfflineQueueService.getPendingCount()
  );

  useEffect(() => {
    return OfflineQueueService.subscribe(setPendingCount);
  }, []);

  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-4 inset-x-0 z-50 flex justify-center px-4 pointer-events-none"
    >
      <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3B443B]/95 text-white border border-[#4ADE80]/50 shadow-xl text-xs font-extrabold backdrop-blur-md">
        {isOnline ? (
          <>
            <RefreshCw className="w-4 h-4 text-[#4ADE80] shrink-0 animate-spin" />
            <span>
              {lang === 'ar'
                ? `جاري مزامنة (${pendingCount}) عملية معلّقة مع السحابة...`
                : `Syncing ${pendingCount} queued offline operation(s)...`}
            </span>
          </>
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
