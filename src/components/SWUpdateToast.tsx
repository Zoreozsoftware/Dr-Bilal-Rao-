import React from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function SWUpdateToast() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(err) {
      console.warn('Service worker registration skipped:', err);
    },
  });

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-4 right-4 z-50 max-w-xs w-[calc(100%-2rem)] bg-surface border border-primary/40 rounded-xl shadow-md p-3.5 flex items-center justify-between gap-3 text-xs no-print"
    >
      <div className="min-w-0">
        <p className="font-semibold text-ink">Update ready</p>
        <p className="text-muted mt-0.5">Reload to use the latest clinic app version.</p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => updateServiceWorker(true)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary text-white font-medium hover:bg-primary-hover cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Reload
        </button>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="Dismiss update notification"
          className="p-1 text-muted hover:text-ink cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
