import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { tokens } from '@a-z-talkie/shared';
import { useSession } from '../src/lib/auth-client';
import { useForceUpdateGate } from '../src/lib/useForceUpdateGate';

export default function Index() {
  const { data: session, isPending } = useSession();
  const { checking, needsUpdate } = useForceUpdateGate();

  if (isPending || checking) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tokens.paper,
        }}
      >
        <ActivityIndicator color={tokens.primary} />
      </View>
    );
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
