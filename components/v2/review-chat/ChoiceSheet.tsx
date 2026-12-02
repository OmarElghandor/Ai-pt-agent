'use client';

import { AudioButton } from '@/components/v2/AudioButton';

type Option = { id: string; label: string; tl?: boolean };

type Props = {
  options: Option[];
  selected: string | null;
  onSelect: (id: string) => void;
  onConfirm: () => void;
  confirmLabel?: string;
  disabled?: boolean;
};

export function ChoiceSheet({
  options,
  selected,
  onSelect,
  onConfirm,
  confirmLabel = 'تأكيد',
  disabled,
}: Props) {
  return (
    <div className="space-y-2">
      {options.map((opt) => {
        const active = selected === opt.id;
        return (
          <div
            key={opt.id}
            role="button"
            tabIndex={disabled ? -1 : 0}
            aria-disabled={disabled || undefined}
            aria-pressed={active}
            onClick={() => {
              if (!disabled) onSelect(opt.id);
            }}
            onKeyDown={(e) => {
              if (disabled) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(opt.id);
              }
            }}
            className={[
              'flex w-full cursor-pointer items-center justify-between rounded-2xl border px-3.5 py-2.5 text-right transition-colors',
              disabled ? 'opacity-50' : '',
              active
                ? 'border-2 border-v2-primary bg-v2-primary-tint'
                : 'border-v2-line bg-v2-paper hover:bg-v2-panel',
            ].join(' ')}
          >
            <OptionRadio selected={active} />
            <span
              className="font-[family-name:var(--font-v2-target)] text-base text-v2-ink"
              dir="ltr"
            >
              {opt.label}
            </span>
            {opt.tl !== false ? (
              <span
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
              >
                <AudioButton text={opt.label} size="chip" label="استماع" />
              </span>
            ) : null}
          </div>
        );
      })}
      <button
        type="button"
        disabled={disabled || !selected}
        onClick={onConfirm}
        className="w-full rounded-2xl bg-v2-primary py-3.5 font-[family-name:var(--font-v2-arabic)] text-base font-bold text-v2-on-primary shadow-md disabled:opacity-50"
      >
        {confirmLabel}
      </button>
    </div>
  );
}

function OptionRadio({ selected }: { selected: boolean }) {
  return (
    <span
      className={[
        'flex size-5 shrink-0 items-center justify-center rounded-full border-2',
        selected
          ? 'border-v2-primary bg-v2-primary text-v2-on-primary'
          : 'border-v2-line',
      ].join(' ')}
      aria-hidden
    >
      {selected ? '✓' : ''}
    </span>
  );
}
