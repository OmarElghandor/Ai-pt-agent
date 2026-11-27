'use client';

import { AudioButton } from '@/components/v2/AudioButton';
import { RichText } from '@/components/v2/RichText';
import type { ExplainCardData } from '@/lib/v2/convo/explain/types';

type Props = {
  card: ExplainCardData;
  onTry?: () => void;
};

/**
 * Explain card inside the persona bubble (v5).
 * Sentence + play/slow + meaning — no `say` / Arabic transliteration.
 */
export function ExplainCard({ card, onTry }: Props) {
  const sentence = card.sentence_tl?.trim();

  return (
    <div
      className="mt-2 space-y-2 rounded-2xl border border-[color-mix(in_srgb,var(--ft-sage)_25%,transparent)] bg-[color-mix(in_srgb,var(--ft-mist)_35%,transparent)] px-3 py-2.5"
      data-explain-kind={card.kind}
    >
      {sentence ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-[family-name:var(--font-ft-tl)] text-[18px] font-semibold leading-snug text-[var(--ft-ink)]">
            {sentence}
          </p>
          <AudioButton text={sentence} lang="pt" showSlow label="تشغيل الجملة" />
        </div>
      ) : null}

      {card.meaning_eg?.trim() ? (
        <p
          dir="rtl"
          className="text-end font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-ink)]/90"
        >
          {card.meaning_eg}
        </p>
      ) : null}

      {card.why_rt?.length ? (
        <div dir="auto" className="text-[13px] leading-relaxed">
          <RichText segments={card.why_rt} />
        </div>
      ) : null}

      {card.formula?.trim() ? (
        <p className="font-[family-name:var(--font-ft-tl)] text-[14px] font-medium text-[var(--ft-ink)]">
          {card.formula}
        </p>
      ) : null}

      {card.table?.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-start text-[13px]">
            <tbody>
              {card.table.map((row) => (
                <tr key={row.person} className="border-t border-[color-mix(in_srgb,var(--ft-sage)_15%,transparent)]">
                  <td className="py-1 pe-3 text-[var(--ft-text-secondary)]">
                    {row.person}
                  </td>
                  <td className="py-1 font-[family-name:var(--font-ft-tl)] font-semibold text-v2-group-verb">
                    {row.tl}
                    {row.irregular ? ' ⚡' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {card.compare ? (
        <div className="grid grid-cols-2 gap-2 text-[12px]">
          {card.compare.map((col) => (
            <div key={col.title}>
              <p className="mb-1 font-semibold text-[var(--ft-ink)]">{col.title}</p>
              <ul className="space-y-0.5 font-[family-name:var(--font-ft-tl)]">
                {col.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}

      {card.example_tl?.trim() ? (
        <p className="font-[family-name:var(--font-ft-tl)] text-[14px] text-[var(--ft-ink)]">
          {card.example_tl}
          {card.example_eg ? (
            <span
              dir="rtl"
              className="ms-2 font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-text-secondary)]"
            >
              {card.example_eg}
            </span>
          ) : null}
        </p>
      ) : null}

      {card.mistake ? (
        <p className="font-[family-name:var(--font-ft-tl)] text-[13px]">
          <span className="text-[var(--ft-text-secondary)] line-through">
            ❌ {card.mistake.wrong}
          </span>
          <span className="mx-2 text-[var(--ft-sage)]">→</span>
          <span className="font-semibold text-[var(--ft-ink)]">
            ✓ {card.mistake.right}
          </span>
        </p>
      ) : null}

      {(card.try_eg || onTry) && (
        <button
          type="button"
          onClick={onTry}
          className="mt-1 rounded-full bg-[color-mix(in_srgb,var(--ft-sage)_18%,transparent)] px-3 py-1 font-[family-name:var(--font-ft-ar)] text-[13px] text-[var(--ft-ink)]"
        >
          {card.try_eg?.trim() || 'نجرّبها؟'}
        </button>
      )}
    </div>
  );
}
