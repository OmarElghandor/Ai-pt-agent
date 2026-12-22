import { useLocalSearchParams } from 'expo-router';
import { PaywallScreen } from '../src/paywall/PaywallScreen';

export default function PaywallRoute() {
  const params = useLocalSearchParams<{ from?: string }>();
  return <PaywallScreen from={typeof params.from === 'string' ? params.from : undefined} />;
}
