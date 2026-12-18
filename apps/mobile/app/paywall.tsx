import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { PaywallScreen } from '../src/paywall/PaywallScreen';

export default function PaywallRoute() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('paywall.title') }} />
      <PaywallScreen />
    </>
  );
}
