import Link from 'next/link';
import { NumberSetCard } from '@/components/v2/cards/NumberSetCard';
import { ChatCardFrame } from '@/components/v2/lesson-chat/ChatCardFrame';
import {
  getLatestLessonPack,
  getPublishedLesson,
} from '@/lib/v2/content/getPublishedLesson';
import type { Item } from '@/lib/v2/content/items';
import { numberValueSpeech } from '@/lib/v2/render/speechTarget';

const NUMBER_TYPES = new Set([
  'listen_digit',
  'digit_to_word',
  'dictation_digits',
  'number_feminine',
]);

function plainOpt(o: unknown): string {
  if (typeof o === 'string') return o;
  if (Array.isArray(o)) {
    return o.map((s) => (s && typeof s === 'object' && 'text' in s ? String((s as { text: string }).text) : '')).join('');
  }
  if (o && typeof o === 'object' && 'text' in o) return String((o as { text: string }).text);
  return '';
}

function promptBits(prompt: unknown): { eg: string; tl: string; audio?: string } {
  if (Array.isArray(prompt)) {
    const eg = prompt
      .filter((s) => s && typeof s === 'object' && (s as { lang?: string }).lang === 'eg')
      .map((s) => String((s as { text: string }).text))
      .join('');
    const tl = prompt
      .filter((s) => s && typeof s === 'object' && (s as { lang?: string }).lang === 'tl')
      .map((s) => String((s as { text: string }).text))
      .join('');
    return { eg, tl };
  }
  if (prompt && typeof prompt === 'object') {
    const p = prompt as { eg?: string; audio_ref?: string };
    return { eg: p.eg ?? '', tl: '', audio: p.audio_ref };
  }
  return { eg: '', tl: '' };
}

/** Dev-only preview for numbers screenshots (no model). */
export default async function NumbersPreviewPage() {
  if (process.env.NODE_ENV === 'production') {
    return (
      <main className="p-6">
        <p>Not available in production.</p>
      </main>
    );
  }

  const published =
    (await getPublishedLesson(8)) ?? (await getLatestLessonPack(8));
  if (!published) {
    return (
      <main className="p-6">
        <p>No day 8 pack.</p>
        <Link href="/day/8">رجوع</Link>
      </main>
    );
  }
  const pack = published.pack;
  const items = pack.items ?? [];
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const sets = items.filter(
    (i): i is Extract<Item, { type: 'number_set' }> => i.type === 'number_set',
  );
  const numberQs = (pack.questions ?? []).filter((q) =>
    NUMBER_TYPES.has(String(q.type)),
  );

  const seen = new Set<string>();
  const sample = [];
  for (const q of numberQs) {
    const t = String(q.type);
    if (seen.has(t)) continue;
    seen.add(t);
    sample.push(q);
  }

  const first = sets[0];
  const teach =
    first && Array.isArray((first as { teach_eg?: string[] }).teach_eg)
      ? (first as { teach_eg: string[] }).teach_eg
      : [];

  return (
    <main
      dir="rtl"
      className="mx-auto flex max-w-[390px] flex-col gap-8 bg-v2-paper px-3 py-6 text-v2-ink"
    >
      <header className="space-y-1">
        <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
          dev · day 8 numbers preview
        </p>
        <h1 className="font-[family-name:var(--font-v2-arabic)] text-xl font-bold text-v2-primary">
          الأرقام — معاينة
        </h1>
        <Link href="/day/8" className="text-sm text-v2-primary">
          رجوع لليوم 8
        </Link>
      </header>

      <section className="space-y-2" id="page-grid">
        <h2 className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold">
          Page mode · NumberSetCard
        </h2>
        {first ? (
          <div className="rounded-[28px] border border-v2-rule bg-white p-4">
            <NumberSetCard
              values={first.values}
              teachEg={teach}
              noteEg={first.note_eg}
            />
          </div>
        ) : null}
      </section>

      <section className="space-y-2" id="chat-grid">
        <h2 className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold">
          Chat mode · Nour + ChatCardFrame
        </h2>
        {first ? (
          <div className="space-y-2">
            {teach.map((line) => (
              <div
                key={line}
                className="max-w-[85%] rounded-2xl bg-v2-primary-tint px-3 py-2 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink"
              >
                {line}
              </div>
            ))}
            <ChatCardFrame className="p-3">
              <NumberSetCard
                values={first.values}
                hideTeachEg
                noteEg={first.note_eg}
              />
            </ChatCardFrame>
          </div>
        ) : null}
      </section>

      <section className="space-y-4" id="number-questions">
        <h2 className="font-[family-name:var(--font-v2-arabic)] text-sm font-semibold">
          Number questions (one of each)
        </h2>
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
              {audioTl ? (
                <p
                  dir="ltr"
                  className="rounded-v2-card bg-v2-paper-deep px-3 py-2 font-[family-name:var(--font-v2-target)] text-sm"
                >
                  🔊 audio → {audioTl}
                </p>
              ) : null}
              {opts.length ? (
                <div className="grid grid-cols-2 gap-2">
                  {opts.map((o) => (
                    <div
                      key={o}
                      dir="ltr"
                      className="rounded-v2-card border border-v2-rule px-3 py-3 text-center font-[family-name:var(--font-v2-target)] text-lg"
                    >
                      {o}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
                  اكتب الرقم · accepted {JSON.stringify(q.accepted ?? q.answer)}
                </p>
              )}
            </div>
          );
        })}
      </section>
    </main>
  );
}
