import { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import { useSession } from '../src/lib/auth-client';
import { useForceUpdateGate } from '../src/lib/useForceUpdateGate';
import { ScreenLoading } from '../src/ui/ScreenLoading';
import { apiFetch } from '../src/lib/api';

export default function Index() {
  const { data: session, isPending } = useSession();
  const { checking, needsUpdate } = useForceUpdateGate();
  const [consentReady, setConsentReady] = useState(false);
  const [hasConsent, setHasConsent] = useState(true);

  const onboarded = Boolean(
    (session?.user as { onboarded_at?: string | null } | undefined)?.onboarded_at,
  );

  useEffect(() => {
    if (!session?.user || !onboarded) {
      setConsentReady(true);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await apiFetch('/api/v2/me');
        if (!res.ok || cancelled) {
          if (!cancelled) setConsentReady(true);
          return;
        }
        const json = (await res.json()) as {
          user?: { ai_consent_at?: string | null };
        };
        if (!cancelled) {
          setHasConsent(Boolean(json.user?.ai_consent_at));
          setConsentReady(true);
        }
      } catch {
        if (!cancelled) setConsentReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.user, onboarded]);

  if (isPending || checking || (session?.user && onboarded && !consentReady)) {
    return <ScreenLoading />;
  }

  if (needsUpdate) {
    return <Redirect href="/force-update" />;
  }

  if (!session?.user) {
    return <Redirect href="/sign-in" />;
  }

  if (!onboarded) {
    return <Redirect href="/onboarding" />;
  }

  if (!hasConsent) {
    return <Redirect href="/consent" />;
  }

  return <Redirect href="/(tabs)" />;
}
