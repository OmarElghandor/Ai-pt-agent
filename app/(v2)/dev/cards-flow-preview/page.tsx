/**
 * Spec-only picture-card flow preview (no model, no DB lesson).
 * Renders day 8 + day 45: teach → value cards → grid recap.
 */
import { SetCard } from '@/components/v2/cards/SetCard';
import type { Item } from '@/lib/v2/content/items';
import {
  getDaySpec,
  resetDaySpecCache,
} from '@/lib/v2/generation/lesson/daySpec';
import type { CoreItem } from '@/lib/v2/generation/lesson/coreItems';
import { wordCardsFromSets } from '@/lib/v2/generation/lesson/jobs/runItems';
import {
  buildVocabFlow,
  type VocabFlowSlide,
} from '@/lib/v2/vocabFlow/buildFlow';

export const dynamic = 'force-dynamic';

function valueId(
  setId: string,
  setType: 'number' | 'words',
  v: { id?: string; tl: string; n?: number },
): string {
  if (typeof v.id === 'string' && v.id.trim()) return v.id.trim();
  if (setType === 'number' && typeof v.n === 'number') return `num.${v.n}`;
  return `${setId}.${v.tl}`;
}

function stubSet(core: CoreItem): Item | null {
  if (core.kind !== 'set' || !core.values?.length) return null;
  const setType = core.set_type === 'number' ? 'number' : 'words';
  const present =
    core.present === 'cards'
      ? ('cards' as const)
      : core.present === 'grid'
        ? ('grid' as const)
        : undefined;
  return {
    type: 'set',
    id: core.id,
    set_type: setType,
    ...(present ? { present } : {}),
    ordered: Boolean(core.ordered),
    tl: core.tl,
    ar: core.ar || core.eg || core.tl,
    eg: core.eg,
    ...(core.teach_eg?.length ? { teach_eg: core.teach_eg } : {}),
    values: core.values.map((v) => ({
      tl: v.tl,
      ar: v.ar,
      ...(typeof v.n === 'number' ? { n: v.n } : {}),
      ...(v.tl_f ? { tl_f: v.tl_f } : {}),
      id: valueId(core.id, setType, v),
    })),
    has_card: false,
  } as Item;
}

function stubPhrase(core: CoreItem): Item {
  return {
    type: 'phrase',
    id: core.id,
    tl: core.tl,
    ar: core.ar || core.eg || core.tl,
    context_eg: core.eg,
    cloze: core.tl.split(/\s+/).slice(-1)[0] ?? core.tl,
    has_card: true,
  } as Item;
}

function stubWord(core: CoreItem): Item {
  return {
    type: 'word',
    id: core.id,
    tl: core.tl,
    ar: core.ar || core.eg || core.tl,
    has_card: true,
  } as Item;
}

function bankFromSpec(day: number): { items: Item[]; flow: string[] } {
  const spec = getDaySpec('pt-PT', day);
  const cores = spec.items as unknown as CoreItem[];
  const items: Item[] = [];
  for (const core of cores) {
    if (core.kind === 'set') {
      const s = stubSet(core);
      if (s) items.push(s);
    } else if (core.kind === 'phrase') {
      items.push(stubPhrase(core));
    } else if (core.kind === 'word' || core.kind === 'verb') {
      items.push(stubWord(core));
    }
  }
  for (const card of wordCardsFromSets(cores)) {
    if (!items.some((i) => i.id === card.id)) items.push(card);
  }
  const flow =
    spec.flow?.filter((id) => !id.startsWith('pattern.') && !/^rw:\d+$/.test(id)) ??
    items.filter((i) => i.type === 'set' || i.type === 'word' || i.type === 'phrase').map((i) => i.id);
  // Prefer core set/phrase ids from flow; value cards expand inside buildVocabFlow.
  const flowIds = flow.filter((id) => items.some((i) => i.id === id));
  return { items, flow: flowIds.length ? flowIds : [items.find((i) => i.type === 'set')!.id] };
}

function ValueCard({
  item,
  teachEg,
}: {
  item: Item;
  teachEg?: string[];
}) {
  const n = 'n' in item && typeof item.n === 'number' ? item.n : null;
  const tl = 'tl' in item ? String(item.tl) : '';
  const tlF = 'tl_f' in item && item.tl_f ? String(item.tl_f) : null;
  const ar = 'ar' in item ? String(item.ar) : '';
  return (
    <div className="space-y-3 rounded-v2-card border border-v2-line bg-white p-4 shadow-[var(--shadow-v2-soft)]">
      {teachEg?.length ? (
        <div className="space-y-1 rounded-v2-card border border-v2-note-border bg-v2-note/60 px-3 py-2">
          {teachEg.map((line) => (
            <p
              key={line}
              className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink"
            >
              {line}
            </p>
          ))}
        </div>
      ) : null}
      {n != null ? (
        <p
          dir="ltr"
          className="font-[family-name:var(--font-v2-target)] text-5xl font-bold text-v2-primary"
        >
          {n}
        </p>
      ) : null}
      <div className="flex aspect-square max-w-[220px] items-center justify-center rounded-v2-card border border-dashed border-v2-line bg-v2-paper-deep">
        <span className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
          صورة 1:1
        </span>
      </div>
      <p
        dir="ltr"
        className="font-[family-name:var(--font-v2-target)] text-2xl font-semibold text-v2-primary"
      >
        {tl}
      </p>
      {tlF ? (
        <p
          dir="ltr"
          className="font-[family-name:var(--font-v2-target)] text-sm text-v2-ink-muted"
        >
          {tlF}
        </p>
      ) : null}
      <p className="font-[family-name:var(--font-v2-arabic)] text-base text-v2-ink">
        {ar}
      </p>
    </div>
  );
}

function FlowDay({ day }: { day: number }) {
  const { items, flow } = bankFromSpec(day);
  const byId = new Map(items.map((i) => [i.id, i]));
  const slides = buildVocabFlow({
    itemIds: flow,
    items,
    flow,
    rand: () => 0.42,
  });
  const spec = getDaySpec('pt-PT', day);

  return (
    <section className="space-y-4">
      <header className="space-y-1 border-b border-v2-line pb-3">
        <p className="font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
          يوم {day} · spec فقط · بدون موديل
        </p>
        <h2
          dir="ltr"
          className="font-[family-name:var(--font-v2-target)] text-xl font-semibold text-v2-primary"
        >
          {spec.title.tl}
        </h2>
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink">
          {spec.title.ar}
        </p>
      </header>

      <ol className="space-y-4">
        {slides.map((slide, i) => (
          <li key={`${slide.kind}-${i}`} className="space-y-2">
            <p className="font-[family-name:var(--font-v2-arabic)] text-[11px] font-semibold text-v2-chrome-muted">
              {labelFor(slide, i)}
            </p>
            {slide.kind === 'item' ? (
              (() => {
                const item = byId.get(slide.itemId);
                if (!item) {
                  return (
                    <p className="text-sm text-v2-attention">
                      missing {slide.itemId}
                    </p>
                  );
                }
                if (item.type === 'set') {
                  return (
                    <SetCard
                      setType={item.set_type === 'number' ? 'number' : 'words'}
                      values={item.values}
                      teachEg={item.teach_eg}
                      hideTeachEg={Boolean(slide.setRecap)}
                    />
                  );
                }
                return <ValueCard item={item} teachEg={slide.teachEg} />;
              })()
            ) : slide.kind === 'micro_check' ? (
              <div className="rounded-v2-card border border-v2-line bg-v2-paper px-3 py-2 font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
                سؤال سريع · {slide.checkType} · {slide.itemId}
              </div>
            ) : slide.kind === 'breather' ? (
              <div className="rounded-v2-card border border-dashed border-v2-line px-3 py-2 font-[family-name:var(--font-v2-arabic)] text-sm">
                استراحة
              </div>
            ) : slide.kind === 'end' ? (
              <div className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
                نهاية الكلمات
              </div>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

function labelFor(slide: VocabFlowSlide, index: number): string {
  if (slide.kind === 'item' && slide.setRecap) {
    return `${index + 1}. شبكة مراجعة · ${slide.itemId}`;
  }
  if (slide.kind === 'item' && slide.teachEg?.length) {
    return `${index + 1}. كارت + تعليم · ${slide.itemId}`;
  }
  if (slide.kind === 'item') return `${index + 1}. كارت · ${slide.itemId}`;
  if (slide.kind === 'micro_check') return `${index + 1}. ميكرو`;
  if (slide.kind === 'breather') return `${index + 1}. استراحة`;
  if (slide.kind === 'end') return `${index + 1}. نهاية`;
  return `${index + 1}. ${slide.kind}`;
}

export default function CardsFlowPreviewPage() {
  resetDaySpecCache();
  return (
    <main
      dir="rtl"
      className="mx-auto min-h-screen max-w-[430px] space-y-12 bg-v2-paper px-4 py-8 text-v2-ink"
    >
      <div className="space-y-1">
        <h1 className="font-[family-name:var(--font-v2-arabic)] text-2xl font-bold text-v2-primary">
          معاينة picture cards
        </h1>
        <p className="font-[family-name:var(--font-v2-arabic)] text-sm text-v2-ink-muted">
          يوم 8 ويوم 45 من ملف اليوم — بدون توليد درس أو صور.
        </p>
      </div>
      <FlowDay day={8} />
      <FlowDay day={45} />
    </main>
  );
}
