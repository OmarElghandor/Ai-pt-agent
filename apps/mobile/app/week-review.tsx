import { useLocalSearchParams } from 'expo-router';
import { ReviewSession } from '../src/review/ReviewSession';

/** Week review — same native chat as the Review tab, GET /api/v2/review/week. */
export default function WeekReviewScreen() {
  const { week, repeat } = useLocalSearchParams<{
    week?: string;
    repeat?: string;
  }>();
  const weekNum = week ? Number(week) : NaN;
  return (
    <ReviewSession
      week={Number.isFinite(weekNum) && weekNum > 0 ? weekNum : null}
      repeat={repeat === '1'}
    />
  );
}
