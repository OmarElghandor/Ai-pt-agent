import { useLocalSearchParams } from 'expo-router';
import { DeckDetailView } from '../../../src/cards/DeckDetailView';

export default function DeckDetailScreen() {
  const { id, group } = useLocalSearchParams<{ id: string; group?: string }>();
  const deckId = typeof id === 'string' ? decodeURIComponent(id) : '';
  const groupId = typeof group === 'string' ? group : undefined;
  return (
    <DeckDetailView
      key={`${deckId}:${groupId ?? ''}`}
      deckId={deckId}
      group={groupId}
    />
  );
}
