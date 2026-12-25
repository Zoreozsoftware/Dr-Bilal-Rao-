import React, { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './ui';

export function PWAInstallButton({
  className = '',
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { canInstall, isInstalled, isIos, promptInstall } = usePWAInstall();
  const [iosHelpOpen, setIosHelpOpen] = useState(false);

  if (isInstalled || (!canInstall && !isIos)) {
    return null;
  }

  const handleClick = async () => {
    if (canInstall) {
      await promptInstall();
    } else if (isIos) {
      setIosHelpOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          className ||
          `inline-flex items-center justify-center gap-2 rounded-lg text-xs font-medium text-deep bg-soft hover:bg-border-hairline/70 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
          }`
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install App</span>
      </button>

      <Modal
        open={iosHelpOpen}
        onClose={() => setIosHelpOpen(false)}
        title="Install on iPhone / iPad"
        subtitle="Add DR. Bilal Rao to your Home Screen"
        maxWidth="max-w-sm"
      >
        <div className="space-y-3 text-sm text-muted leading-relaxed">
          <p className="flex items-start gap-2">
            <Share className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <span>
              Tap the <strong className="text-ink">Share</strong> button in Safari, then choose{' '}
              <strong className="text-ink">Add to Home Screen</strong>.
            </span>
          </p>
          <p className="text-xs text-muted">
            On Android Chrome, use the browser menu or the Install App prompt directly.
          </p>
        </div>
      </Modal>
    </>
  );
}
