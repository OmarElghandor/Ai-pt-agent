import {
  ConvoReviewUiPreview,
  type PreviewUi,
} from '@/components/v2/convoReview/ConvoReviewUiPreview';
import { ConvoReviewSession } from '@/components/v2/convoReview/ConvoReviewSession';
import { dayOverrideFromSearch } from '@/lib/v2/progress/learnerDay';

const PREVIEW_UIS = new Set<PreviewUi>([
  'first',
  'correct',
  'fixed',
  'wrong',
  'scene',
  'end',
  'gave',
  'courtesy',
  'fits',
  'ltr',
]);

/**
 * Conversation review («راجع بالكلام») — window of last 3 completed lessons.
 * Never looks up a pack by the current day number (21 §5).
 * Dev screenshots: `?preview=1&ui=first|correct|fixed|wrong|scene|end|gave|courtesy|fits|ltr`
 */
export default async function TalkPracticePage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string; preview?: string; ui?: string }>;
}) {
  const sp = await searchParams;
  if (sp.preview === '1' && process.env.NODE_ENV !== 'production') {
    const ui = (PREVIEW_UIS.has(sp.ui as PreviewUi)
      ? sp.ui
      : 'first') as PreviewUi;
    return <ConvoReviewUiPreview ui={ui} />;
  }
  const dayOverride = dayOverrideFromSearch(sp.day);

  return <ConvoReviewSession dayOverride={dayOverride} />;
}
