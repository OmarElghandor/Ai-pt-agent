import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import {
  MinAppVersionSchema,
  needsForceUpdate,
} from '@a-z-talkie/shared';
import { APP_VERSION } from './config';
import { apiFetch } from './api';

export function useForceUpdateGate(): {
  checking: boolean;
  needsUpdate: boolean;
  storeUrl: string | null;
  minVersion: string | null;
} {
  const [checking, setChecking] = useState(true);
  const [needsUpdate, setNeedsUpdate] = useState(false);
  const [storeUrl, setStoreUrl] = useState<string | null>(null);
  const [minVersion, setMinVersion] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const platform = Platform.OS === 'ios' ? 'ios' : 'android';
        const res = await apiFetch(
          `/api/v2/min-app-version?platform=${platform}`,
        );
        if (!res.ok) {
          if (!cancelled) setChecking(false);
          return;
        }
        const parsed = MinAppVersionSchema.safeParse(await res.json());
        if (!parsed.success) {
          if (!cancelled) setChecking(false);
          return;
        }
        const min = platform === 'ios' ? parsed.data.ios : parsed.data.android;
        const url =
          platform === 'ios' ? parsed.data.store.ios : parsed.data.store.android;
        if (!cancelled) {
          setStoreUrl(url);
          setMinVersion(min);
          setNeedsUpdate(needsForceUpdate(APP_VERSION, min));
          setChecking(false);
        }
      } catch {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return { checking, needsUpdate, storeUrl, minVersion };
}
