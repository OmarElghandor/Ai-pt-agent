'use client';

import { useEffect, useSyncExternalStore } from 'react';
import {
  dismissInstallPrompt,
  getSnapshot,
  initInstallCapture,
  install,
  subscribe,
} from '@/lib/v2/pwa/installCapture';

const serverSnapshot = {
  canInstall: false,
  isInstalled: false,
  isIOS: false,
  isStandalone: false,
  dismissed: false,
};

export function usePwaInstall() {
  const snap = useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot);

  useEffect(() => {
    initInstallCapture();
  }, []);

  return {
    canInstall: snap.canInstall,
    isInstalled: snap.isInstalled,
    isIOS: snap.isIOS,
    isStandalone: snap.isStandalone,
    dismissed: snap.dismissed,
    install,
    dismiss: dismissInstallPrompt,
  };
}
