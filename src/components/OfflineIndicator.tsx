import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import type { Language } from '../types';

interface OfflineIndicatorProps {
  lang: Language;
}

export function OfflineIndicator({ lang }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-4 inset-x-0 z-50 flex justify-center px-4 pointer-events-none"
    >
      <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3B443B]/95 text-white border border-[#4ADE80]/50 shadow-xl text-xs font-extrabold backdrop-blur-md">
        <WifiOff className="w-4 h-4 text-[#4ADE80] shrink-0" />
        <span>
          {lang === 'ar'
            ? 'أنت غير متصل بالإنترنت — يتم عرض النسخة المخزنة مؤقتاً'
            : 'You are offline — showing cached interface'}
        </span>
      </div>
    </div>
  );
}
