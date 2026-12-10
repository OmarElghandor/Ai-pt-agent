'use client';

import { useState } from 'react';
import { Icon } from '@/components/v2/Icon';
import { SecondaryButton } from '@/components/v2/SecondaryButton';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { IosInstallSheet } from './IosInstallSheet';

export function InstallAppButton() {
  const { canInstall, isInstalled, isIOS, isStandalone, dismissed, install } =
    usePwaInstall();
  const [sheetOpen, setSheetOpen] = useState(false);

  if (isStandalone || isInstalled || dismissed) return null;

  const showChromium = canInstall;
  const showIos = isIOS && !isStandalone;
  if (!showChromium && !showIos) return null;

  return (
    <div className="my-3">
      <SecondaryButton
        type="button"
        className="w-full gap-2"
        onClick={() => {
          if (showIos) {
            setSheetOpen(true);
            return;
          }
          void install();
        }}
      >
        <Icon name="download" size={20} className="text-v2-primary" />
        نزّل التطبيق على موبايلك
      </SecondaryButton>
      {showIos ? (
        <IosInstallSheet open={sheetOpen} onClose={() => setSheetOpen(false)} />
      ) : null}
    </div>
  );
}
