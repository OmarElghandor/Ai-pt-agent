import { ReviewSession } from '../../src/review/ReviewSession';

/** Daily review session — same GET /api/v2/review/today as web /review. */
export default function ReviewTab() {
  return <ReviewSession />;
}
