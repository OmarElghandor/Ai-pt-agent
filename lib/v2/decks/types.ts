import type { CustomItemPos } from './keys';

export type CustomItemStatus = 'custom' | 'official';

export type CustomItemFields = {
  id: string;
  target_lang: string;
  lemma: string;
  pos: CustomItemPos;
  tl: string;
  tl_f?: string;
  gender?: 'm' | 'f' | 'n';
  ar: string;
  /** Meanings keyed by UI language (21). */
  meaning?: Record<string, string>;
  eg_note?: string;
  example_tl: string;
  example_ar: string;
  /** @deprecated Retired — not filled for new decks. */
  say?: string;
  /** English slug for image key; never shown to learners. */
  concept_en?: string;
  image?: { key: string; url: string };
  status: CustomItemStatus;
  /** e.g. work_deck for the official work import (20). */
  source?: string;
  priority?: 'essential' | 'useful' | 'situational';
  target?: 'produce' | 'understand';
  survival?: boolean;
  reviewed?: boolean;
  deck_ids: string[];
};

export type DeckImagesStatus = 'none' | 'queued' | 'partial' | 'ready';

export type ResolvedItemRef = {
  item_id: string;
  source: 'official' | 'custom';
  created: boolean;
};
