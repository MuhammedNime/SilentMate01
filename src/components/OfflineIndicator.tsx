import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import type { Language } from '../types/chess';

interface OfflineIndicatorProps {
  lang: Language;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ lang }) => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-4 end-3 sm:end-4 max-w-[calc(100vw-1.5rem)] z-50 flex items-center gap-2.5 rounded-lg border border-amber-500/40 bg-[#12151C]/95 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg"
    >
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span>
        {lang === 'ar'
          ? 'أنت غير متصل — وضع العمل المحلي نشط'
          : 'Offline — Local studio workspace active'}
      </span>
    </div>
  );
};
