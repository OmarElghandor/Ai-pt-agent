/**
 * Q2 · Level-card QA notes (22 §5.0 / §11)
 *
 * Step 1 (one-off, no API calls): set the 24 cards of a1.g03.d1 + a1.g04.d2
 * to ready; copy failing QA into qa_note (Omar approved the pictures).
 *
 * Step 2 (QA only, no image calls): re-run Haiku vision QA with scene-based
 * meaning; always leave status ready; set/clear qa_note; print the table.
 *
 * Usage: npx tsx --env-file=.env scripts/v2/reqa-level-flagged.ts
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { buildLevelsImageSpec } from '@/lib/v2/decks/levelsImages';
import { visionQa } from '@/lib/v2/generation/images/visionQa';
import { buildLevelCardQaNote } from '@/lib/v2/images/generateOne';
import { V2ImageModel, V2OfficialDeckModel } from '@/lib/v2/mongo/models';

const DECK_KEYS = ['a1.g03.d1', 'a1.g04.d2'] as const;

type DeckItemRow = {
  concept?: string;
  concept_en?: string;
  sentences?: Array<{
    image?: { scene?: string };
    person?: string;
    grammar?: { person?: string };
    meaning?: { en?: string };
  }>;
};

type CardRow = {
  deck: string;
  concept: string;
  key: string;
  scene: string;
  meaning_en: string;
  person: string | null;
};

async function fetchImageBuffer(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

function failingFromQa(qa: unknown): string[] {
  if (!qa || typeof qa !== 'object') return [];
  const answers = (qa as { answers?: Record<string, unknown> }).answers;
  if (!answers || typeof answers !== 'object') {
    // maybe the whole object is answers
    const a = qa as Record<string, unknown>;
    return (['no_text', 'style_ok', 'meaning_ok'] as const).filter(
      (k) => a[k] === false,
    );
  }
  return (['no_text', 'style_ok', 'meaning_ok'] as const).filter(
    (k) => answers[k] === false,
  );
}

async function loadCards(): Promise<{
  cards: CardRow[];
  byDeck: Map<string, Record<string, unknown>>;
}> {
  const decks = await V2OfficialDeckModel()
    .find({ key: { $in: [...DECK_KEYS] } })
    .lean();
  const byDeck = new Map(
    decks.map((d) => [String(d.key), d as Record<string, unknown>]),
  );
  const cards: CardRow[] = [];
  for (const deckKey of DECK_KEYS) {
    const deck = byDeck.get(deckKey);
    if (!deck) throw new Error(`Deck not found: ${deckKey}`);
    for (const row of (deck.items ?? []) as DeckItemRow[]) {
      const concept = String(row.concept ?? row.concept_en ?? '').trim();
      const sent = row.sentences?.[0];
      const scene = String(sent?.image?.scene ?? '').trim();
      if (!concept || !scene) continue;
      cards.push({
        deck: deckKey,
        concept,
        key: `scene.${concept}`,
        scene,
        meaning_en: String(sent?.meaning?.en ?? '').trim(),
        person: sent?.person ?? sent?.grammar?.person ?? null,
      });
    }
  }
  return { cards, byDeck };
}

async function oneOffApprove(cards: CardRow[]) {
  console.log('\n=== Step 1: one-off approve → ready + qa_note (no API) ===');
  for (const card of cards) {
    const img = await V2ImageModel().findOne({ key: card.key }).lean();
    if (!img) {
      console.log(`${card.key}\tSKIP\tno image doc`);
      continue;
    }
    const qa = img.qa as
      | { ok?: boolean; answers?: Record<string, boolean> }
      | undefined;
    const wasBad =
      img.status === 'flagged' ||
      qa?.ok === false ||
      failingFromQa(qa).length > 0;
    let qa_note: unknown = img.qa_note ?? null;
    if (wasBad) {
      if (qa && typeof qa === 'object' && 'answers' in qa && qa.answers) {
        qa_note = buildLevelCardQaNote({
          ok: false,
          answers: {
            no_text: Boolean(qa.answers.no_text),
            person_count_ok: Boolean(qa.answers.person_count_ok ?? true),
            subject_clear: Boolean(qa.answers.subject_clear ?? true),
            style_ok: Boolean(qa.answers.style_ok),
            meaning_ok: Boolean(qa.answers.meaning_ok),
            interacting_ok: Boolean(qa.answers.interacting_ok ?? true),
            object_frame_ok: Boolean(qa.answers.object_frame_ok ?? true),
            theme_ok: Boolean(qa.answers.theme_ok ?? true),
          },
          raw: '',
          cost_usd: 0,
        });
      } else if (!qa_note) {
        qa_note = {
          failing: failingFromQa(qa),
          answers: qa ?? null,
          note: 'approved_by_omar_one_off',
        };
      }
    } else {
      qa_note = null;
    }

    const update: Record<string, unknown> = {
      $set: {
        status: 'ready',
        reason: null,
        ...(qa_note ? { qa_note } : {}),
      },
    };
    if (!qa_note) {
      update.$unset = { qa_note: 1 };
    }
    await V2ImageModel().updateOne({ key: card.key }, update);
    console.log(
      `${card.key}\tready\tqa_note=${qa_note ? JSON.stringify(qa_note) : '—'}`,
    );
  }
}

async function reqaOnly(
  cards: CardRow[],
  byDeck: Map<string, Record<string, unknown>>,
) {
  console.log('\n=== Step 2: QA-only rerun (Haiku, no image calls) ===');
  console.log(
    'key\tdeck\tok\tfailing\tscene\tmeaning_en\tqa_note',
  );

  const results: Array<{
    key: string;
    deck: string;
    ok: boolean;
    failing: string;
    scene: string;
    meaning_en: string;
    qa_note: unknown;
  }> = [];

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i]!;
    const deck = byDeck.get(card.deck)!;
    const imageMeta = (deck.image ?? {}) as {
      style?: string;
      palettes?: string[];
    };
    const style = String(
      imageMeta.style ?? 'loose watercolour illustration',
    );
    const palettes = Array.isArray(imageMeta.palettes)
      ? imageMeta.palettes.map(String)
      : ['teal'];
    const palette = palettes[i % palettes.length] ?? 'teal';

    const img = await V2ImageModel().findOne({ key: card.key }).lean();
    if (!img?.url) {
      console.log(
        `${card.key}\t${card.deck}\tERR\tno_url\t${card.scene}\t${card.meaning_en}\t`,
      );
      continue;
    }

    const spec = buildLevelsImageSpec({
      style,
      palette,
      scene: card.scene,
      person: card.person,
      meaning_en: card.meaning_en,
    });

    const buffer = await fetchImageBuffer(String(img.url));
    const qa = await visionQa(buffer, spec, { levelCard: true });
    const qa_note = qa.ok ? null : buildLevelCardQaNote(qa);
    const failing = qa_note
      ? (qa_note as { failing: string[] }).failing.join(',')
      : '—';

    await V2ImageModel().updateOne(
      { key: card.key },
      {
        $set: {
          status: 'ready',
          reason: null,
          qa,
          type: 'scene',
          spec,
          cost_usd: Number(img.cost_usd ?? 0) + Number(qa.cost_usd ?? 0),
          ...(qa_note ? { qa_note } : {}),
        },
        ...(qa_note ? {} : { $unset: { qa_note: 1 } }),
      },
    );

    const row = {
      key: card.key,
      deck: card.deck,
      ok: qa.ok,
      failing,
      scene: card.scene,
      meaning_en: card.meaning_en,
      qa_note,
    };
    results.push(row);
    console.log(
      [
        row.key,
        row.deck,
        row.ok ? 'PASS' : 'NOTE',
        row.failing,
        JSON.stringify(row.scene),
        JSON.stringify(row.meaning_en),
        qa_note ? JSON.stringify(qa_note) : '—',
      ].join('\t'),
    );
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(
    `\nSummary: ${passed} pass · ${results.length - passed} with qa_note · ${results.length} total (all ready)`,
  );
  return results;
}

async function main() {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const { cards, byDeck } = await loadCards();
  console.log(`Cards: ${cards.length}`);
  await oneOffApprove(cards);
  await reqaOnly(cards, byDeck);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
