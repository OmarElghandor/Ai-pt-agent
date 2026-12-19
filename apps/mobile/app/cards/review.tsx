import { useLocalSearchParams } from 'expo-router';
import { ReviewSession } from '../../src/cards/ReviewSession';

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default function CardsReviewScreen() {
  const params = useLocalSearchParams<{
    session?: string;
    deck?: string;
    item?: string;
    items?: string;
    group?: string;
    mode?: string;
    include_new?: string;
    offset?: string;
  }>();
  const session = first(params.session);
  const daily =
    session === 'evening' || session === 'morning' ? session : undefined;
  const modeRaw = first(params.mode);
  const mode =
    modeRaw === 'study' || modeRaw === 'browse' || modeRaw === 'early'
      ? modeRaw
      : undefined;
  const itemsRaw = first(params.items);
  const itemIds = itemsRaw
    ? itemsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;
  const offsetRaw = Number(first(params.offset) ?? '0');
  return (
    <ReviewSession
      dailySession={daily}
      deckId={first(params.deck)}
      itemId={first(params.item)}
      itemIds={itemIds}
      group={first(params.group)}
      mode={mode}
      weekIncludeNew={first(params.include_new) === '1'}
      weekOffset={
        Number.isFinite(offsetRaw) && offsetRaw > 0 ? Math.floor(offsetRaw) : 0
      }
    />
  );
}
