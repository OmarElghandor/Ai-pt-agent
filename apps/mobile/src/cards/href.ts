import type { Href } from 'expo-router';

export type ReviewQuery = {
  session?: string;
  deck?: string;
  item?: string;
  items?: string;
  group?: string;
  mode?: string;
  include_new?: string;
  offset?: string;
};

export function cardsReviewHref(query: ReviewQuery = {}): Href {
  const params: Record<string, string> = {};
  for (const [k, v] of Object.entries(query)) {
    if (v) params[k] = v;
  }
  return { pathname: '/cards/review', params };
}

export function cardsDeckHref(id: string, group?: string): Href {
  return {
    pathname: '/cards/deck/[id]',
    params: group ? { id, group } : { id },
  };
}

export function cardsTabHref(tab?: string): Href {
  return tab
    ? { pathname: '/(tabs)/cards', params: { tab } }
    : '/(tabs)/cards';
}
