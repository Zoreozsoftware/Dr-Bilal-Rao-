import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 lg:bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md bg-deep text-white px-4 py-2.5 rounded-xl shadow-md flex items-center gap-2.5 text-xs no-print"
    >
      <WifiOff className="w-4 h-4 shrink-0 text-sky-200" />
      <span>
        Offline &mdash; App shell loaded. Clinic records require an active internet connection to read or save.
      </span>
    </div>
  );
}
