import { ConvoReviewSession } from '@/components/v2/convoReview/ConvoReviewSession';
import { dayOverrideFromSearch } from '@/lib/v2/progress/learnerDay';

/**
 * Conversation review («راجع بالكلام») — window of last 3 completed lessons.
 * Never looks up a pack by the current day number (21 §5).
 */
export default async function TalkPracticePage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string }>;
}) {
  const sp = await searchParams;
  const dayOverride = dayOverrideFromSearch(sp.day);

  return <ConvoReviewSession dayOverride={dayOverride} />;
}
