import { useLocalSearchParams } from 'expo-router';
import { ReviewSession } from '../../../src/cards/ReviewSession';

export default function DeckSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string; mode?: string }>();
  return <ReviewSession deckId={typeof id === 'string' ? id : undefined} />;
}
