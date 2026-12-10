'use client';

import { useEffect } from 'react';
import {
  initInstallCapture,
  registerServiceWorker,
} from '@/lib/v2/pwa/installCapture';

/** Mount once in the v2 shell so install prompt + SW register at app startup. */
export function PwaBootstrap() {
  useEffect(() => {
    initInstallCapture();
    void registerServiceWorker();
  }, []);

  return null;
}
