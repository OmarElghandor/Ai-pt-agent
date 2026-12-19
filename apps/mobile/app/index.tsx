import { Redirect } from 'expo-router';
import { useSession } from '../src/lib/auth-client';
import { useForceUpdateGate } from '../src/lib/useForceUpdateGate';
import { ScreenLoading } from '../src/ui/ScreenLoading';

export default function Index() {
  const { data: session, isPending } = useSession();
  const { checking, needsUpdate } = useForceUpdateGate();

  if (isPending || checking) {
    return <ScreenLoading />;
  }

  if (needsUpdate) {
    return <Redirect href="/force-update" />;
  }

  if (!session?.user) {
    return <Redirect href="/sign-in" />;
  }

  const onboarded = Boolean(
    (session.user as { onboarded_at?: string | null }).onboarded_at,
  );
  if (!onboarded) {
    return <Redirect href="/onboarding" />;
  }

  return <Redirect href="/(tabs)" />;
}
