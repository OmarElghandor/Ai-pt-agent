import { useLocalSearchParams } from 'expo-router';
import { ReviewSession } from '../../src/cards/ReviewSession';

export default function CardsReviewScreen() {
  const { session } = useLocalSearchParams<{ session?: string }>();
  const daily =
    session === 'evening' || session === 'morning' ? session : undefined;
  return <ReviewSession dailySession={daily} />;
}
