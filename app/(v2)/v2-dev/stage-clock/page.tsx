import { notFound } from 'next/navigation';
import { isV2DevAllowed, isV2Enabled } from '@/lib/v2/flags';
import { StageClockClient } from './StageClockClient';

export default function StageClockPage() {
  if (!isV2Enabled() || !isV2DevAllowed()) {
    notFound();
  }
  return <StageClockClient />;
}
