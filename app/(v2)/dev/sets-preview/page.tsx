import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SetCard } from '@/components/v2/cards/SetCard';
import { ChatCardFrame } from '@/components/v2/lesson-chat/ChatCardFrame';
import {
  getLatestLessonPack,
  getPublishedLesson,
} from '@/lib/v2/content/getPublishedLesson';
import type { Item } from '@/lib/v2/content/items';
import { wordSetValueId } from '@/lib/v2/content/setHelpers';
import { getDaySpec, resetDaySpecCache } from '@/lib/v2/generation/lesson/daySpec';
import {
  buildSetQuestion,
  isSetQuestionType,
  planTypesForSet,
  setQuestionBudget,
  type SetBankItem,
  type SetQuestionType,
} from '@/lib/v2/generation/lesson/setQuestions';
import { numberValueSpeech } from '@/lib/v2/render/speechTarget';

function plainOpt(o: unknown): string {
  if (typeof o === 'string') return o;
  if (Array.isArray(o)) {
    return o
      .map((s) =>
        s && typeof s === 'object' && 'text' in s
          ? String((s as { text: string }).text)
          : '',
      )
      .join('');
  }
  if (o && typeof o === 'object' && 'text' in o) {
    return String((o as { text: string }).text);
  }
  return '';
}

function promptBits(prompt: unknown): {
  eg: string;
  tl: string;
  ar: string;
  audio?: string;
} {
  if (Array.isArray(prompt)) {
    const eg = prompt
      .filter(
        (s) =>
          s && typeof s === 'object' && (s as { lang?: string }).lang === 'eg',
      )
      .map((s) => String((s as { text: string }).text))
      .join('');
    const tl = prompt
      .filter(
        (s) =>
          s && typeof s === 'object' && (s as { lang?: string }).lang === 'tl',
      )
      .map((s) => String((s as { text: string }).text))
      .join('');
    const ar = prompt
      .filter(
        (s) =>
          s && typeof s === 'object' && (s as { lang?: string }).lang === 'ar',
      )
      .map((s) => String((s as { text: string }).text))
      .join('');
    return { eg, tl, ar };
  }
  if (prompt && typeof prompt === 'object') {
    const p = prompt as { eg?: string; audio_ref?: string };
    return { eg: p.eg ?? '', tl: '', ar: '', audio: p.audio_ref };
  }
  return { eg: '', tl: '', ar: '' };
}

async function loadDay(day: number) {
  return (await getPublishedLesson(day)) ?? (await getLatestLessonPack(day));
}

/** Build a SetCard-ready item from the day spec (no stored pack needed). */
function setFromSpec(
  day: number,
  preferId?: string,
): Extract<Item, { type: 'set' }> | null {
  const spec = getDaySpec('pt-PT', day);
  const cores = spec.items.filter((i) => i.kind === 'set');
  const core =
    (preferId ? cores.find((c) => c.id === preferId) : null) ??
    cores.find((c) => c.set_type === 'words') ??
    cores[0];
  if (!core) return null;
  const setType = core.set_type === 'number' ? 'number' : 'words';
  const values = Array.isArray(core.values) ? core.values : [];
  return {
    type: 'set',
    id: String(core.id),
    set_type: setType,
    ordered: Boolean(core.ordered),
    tl: String(core.tl ?? ''),
    ar: String(core.ar ?? core.eg ?? ''),
    eg: typeof core.eg === 'string' ? core.eg : undefined,
    note_eg: typeof core.note_eg === 'string' ? core.note_eg : undefined,
    teach_eg: Array.isArray(core.teach_eg) ? [...core.teach_eg] : undefined,
    values: values.map((v) => ({
      tl: String(v.tl),
      ar: String(v.ar ?? ''),
      ...(typeof v.n === 'number' ? { n: v.n } : {}),
      ...(v.tl_f ? { tl_f: String(v.tl_f) } : {}),
      ...(setType === 'words'
        ? { id: wordSetValueId(String(core.id), { tl: String(v.tl), id: v.id }) }
        : {}),
    })),
    has_card: false,
  };
}

function synthQuestions(sets: SetBankItem[], bank: Item[]) {
  const out = [];
  const seen = new Set<string>();
  const budget = setQuestionBudget(Math.max(1, sets.length), 7);
  for (const set of sets) {
    for (const type of planTypesForSet(set, budget)) {
      if (seen.has(type)) continue;
      const q = buildSetQuestion({
        set,
        daySets: sets,
        bank,
        type: type as SetQuestionType,
        index: out.length,
        page_index: 0,
        page_id: 'preview',
      });
      if (!q) continue;
      seen.add(type);
      out.push(q);
    }
  }
  // Force-attempt templates not yet covered (e.g. feminine / dictation).
  for (const type of [
    'number_feminine',
    'dictation_digits',
    'set_next',
    'listen_pick_ar',
    'cue_ar_to_tl',
  ] as SetQuestionType[]) {
    if (seen.has(type)) continue;
    for (const set of sets) {
      const q = buildSetQuestion({
        set,
        daySets: sets,
        bank,
        type,
        index: out.length,
        page_index: 0,
        page_id: 'preview',
      });
      if (q) {
        seen.add(type);
        out.push(q);
        break;
      }
    }
  }
  return out;
}

function SetPreviewBlock({
  set,
  mode,
}: {
  set: Extract<Item, { type: 'set' }>;
  mode: 'page' | 'chat';
}) {
  const teach = Array.isArray(set.teach_eg) ? set.teach_eg : [];
  const card = (
    <SetCard
      setType={set.set_type === 'number' ? 'number' : 'words'}
      values={set.values}
      teachEg={mode === 'page' ? teach : undefined}
      noteEg={set.note_eg}
      hideTeachEg={mode === 'chat'}
    />
  );
  if (mode === 'page') {
    return (
      <div className="rounded-[28px] border border-v2-rule bg-white p-4">
        {card}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {teach.map((line) => (
        <div
          key={line}
          className="max-w-[85%] rounded-2xl bg-v2-primary-tint px-3 py-2 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink"
        >
          {line}
        </div>
      ))}
      <ChatCardFrame className="p-3">{card}</ChatCardFrame>
    </div>
  );
}

/** Dev-only preview for set cards + questions (no model). */
export default async function SetsPreviewPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  // Spec files may change under a long-lived next dev — don't serve stale days.
  resetDaySpecCache();

  const day8 = await loadDay(8);
  const day35 = await loadDay(35);
  const day42 = await loadDay(42);

  const numberSet =
    day8?.pack.items?.find(
      (i): i is Extract<Item, { type: 'set' }> =>
        i.type === 'set' && i.set_type === 'number',
    ) ?? setFromSpec(8, 'numbers.0_10');
  const wordSet =
    day35?.pack.items?.find(
      (i): i is Extract<Item, { type: 'set' }> =>
        i.type === 'set' && i.id === 'set.weekdays',
    ) ??
    day42?.pack.items?.find(
      (i): i is Extract<Item, { type: 'set' }> =>
        i.type === 'set' && i.id === 'set.family',
    ) ??
    setFromSpec(35, 'set.weekdays') ??
    setFromSpec(42, 'set.family');

  const packQs = [
    ...(day8?.pack.questions ?? []),
    ...(day35?.pack.questions ?? []),
    ...(day42?.pack.questions ?? []),
  ].filter((q) => isSetQuestionType(String(q.type)));

  const previewSets = [numberSet, wordSet].filter(
    (s): s is Extract<Item, { type: 'set' }> => Boolean(s),
  );
  const nounBank: Item[] = [
    {
      type: 'word',
      id: 'word.agua',
      tl: 'a água',
      ar: 'ماء',
      gender: 'f',
      has_card: true,
    } as Item,
    {
      type: 'word',
      id: 'word.camisola',
      tl: 'a camisola',
      ar: 'قميص',
      gender: 'f',
      has_card: true,
    } as Item,
    ...previewSets,
  ];
  // Always merge synth so every template appears for screenshots, even when
  // a stored pack only has a subset of number-set types.
  const allQs = [...packQs, ...synthQuestions(previewSets, nounBank)];

  const seen = new Set<string>();
  const sample = [];
  for (const q of allQs) {
    const t = String(q.type);
    if (seen.has(t)) continue;
    seen.add(t);
    sample.push(q);
  }

  const itemMap = new Map(
    [
      ...(day8?.pack.items ?? []),
      ...(day35?.pack.items ?? []),
      ...(day42?.pack.items ?? []),
      ...nounBank,
    ].map((i) => [i.id, i]),
  );

  return (
    <main
      dir="rtl"
      className="mx-auto flex max-w-[390px] flex-col gap-8 bg-v2-paper px-3 py-6 text-v2-ink"
    >
      <header className="space-y-1">
        <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
          dev · sets preview
        </p>
        <h1 className="font-[family-name:var(--font-v2-arabic)] text-xl font-bold text-v2-primary">
          المجموعات — معاينة
        </h1>
        <Link href="/day/8" className="text-sm text-v2-primary">
          رجوع
        </Link>
      </header>

      {numberSet ? (
        <>
          <section className="space-y-2" id="number-page">
            <h2 className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold">
              Number set · page · {numberSet.id}
            </h2>
            <SetPreviewBlock set={numberSet} mode="page" />
          </section>
          <section className="space-y-2" id="number-chat">
            <h2 className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold">
              Number set · chat
            </h2>
            <SetPreviewBlock set={numberSet} mode="chat" />
          </section>
        </>
      ) : (
        <p className="text-sm text-v2-ink-muted">No number set on day 8 pack.</p>
      )}

      {wordSet ? (
        <>
          <section className="space-y-2" id="words-page">
            <h2 className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold">
              Word set · page · {wordSet.id}
            </h2>
            <SetPreviewBlock set={wordSet} mode="page" />
          </section>
          <section className="space-y-2" id="words-chat">
            <h2 className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold">
              Word set · chat
            </h2>
            <SetPreviewBlock set={wordSet} mode="chat" />
          </section>
        </>
      ) : (
        <p className="text-sm text-v2-ink-muted">
          No weekdays/family set in stored packs (reassemble day 35/42).
        </p>
      )}

      <section className="space-y-4" id="set-questions">
        <h2 className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold">
          Set questions (one of each type)
        </h2>
        {sample.length === 0 ? (
          <p className="text-sm text-v2-ink-muted">
            No set questions yet — reassemble stored lessons.
          </p>
        ) : null}
        {sample.map((q) => {
          const bits = promptBits(q.prompt);
          const audioTl = bits.audio
            ? numberValueSpeech(bits.audio, itemMap)
            : null;
          const opts = Array.isArray(q.options)
            ? q.options.map(plainOpt)
            : [];
          return (
            <div
              key={q.id}
              id={`q-${String(q.type)}`}
              className="space-y-3 rounded-[28px] border border-v2-rule bg-white p-4"
            >
              <p className="font-[family-name:var(--font-v2-ui)] text-[10px] uppercase tracking-wide text-v2-ink-muted">
                {String(q.type)}
              </p>
              <h3 className="font-[family-name:var(--font-v2-arabic)] text-lg font-bold text-v2-primary">
                {bits.eg || String(q.type)}
              </h3>
              {bits.tl ? (
                <p
                  dir="ltr"
                  className="font-[family-name:var(--font-v2-target)] text-xl font-semibold"
                >
                  {bits.tl}
                </p>
              ) : null}
              {bits.ar ? (
                <p className="font-[family-name:var(--font-v2-arabic)] text-base">
                  {bits.ar}
                </p>
              ) : null}
              {audioTl ? (
                <p
                  dir="ltr"
                  className="rounded-v2-card bg-v2-paper-deep px-3 py-2 font-[family-name:var(--font-v2-target)] text-sm"
                >
                  audio → {audioTl}
                </p>
              ) : null}
              {opts.length ? (
                <div className="grid grid-cols-2 gap-2">
                  {opts.map((o) => (
                    <div
                      key={o}
                      dir="auto"
                      className="rounded-v2-card border border-v2-rule px-3 py-3 text-center font-[family-name:var(--font-v2-target)] text-lg"
                    >
                      {o}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
                  اكتب · accepted {JSON.stringify(q.accepted ?? q.answer)}
                </p>
              )}
            </div>
          );
        })}
      </section>
    </main>
  );
}
