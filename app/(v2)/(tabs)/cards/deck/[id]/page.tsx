import { DeckDetailView } from '@/components/v2/cards/DeckDetailView';
import { dayOverrideFromSearch } from '@/lib/v2/progress/learnerDay';

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ day?: string; group?: string }>;
};

export default async function DeckDetailPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const dayOverride = sp.day != null ? dayOverrideFromSearch(sp.day) : null;
  const group = sp.group ? decodeURIComponent(sp.group).trim() : undefined;

  return (
    <DeckDetailView
      deckId={decodeURIComponent(id)}
      dayOverride={dayOverride}
      group={group || undefined}
    />
  );
}
