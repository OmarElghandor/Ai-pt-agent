import { notFound } from 'next/navigation';
import { isV2DevAllowed, isV2Enabled } from '@/lib/v2/flags';
import { StagePlayerClient } from './StagePlayerClient';

export default function StagePlayerDevPage() {
  if (!isV2Enabled() || !isV2DevAllowed()) {
    notFound();
  }
  return <StagePlayerClient />;
}
