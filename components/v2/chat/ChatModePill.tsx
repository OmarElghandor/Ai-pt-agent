'use client';

export type ChatUiMode = 'voice' | 'chat';

type Props = {
  mode: ChatUiMode;
  onChange: (mode: ChatUiMode) => void;
};

export function ChatModePill({ mode, onChange }: Props) {
  return (
    <div
      role="tablist"
      aria-label="وضع المحادثة"
      className="mx-auto inline-flex items-center rounded-full bg-[var(--ft-mist)] p-1 shadow-sm"
      dir="rtl"
    >
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'voice'}
        onClick={() => onChange('voice')}
        className={[
          'inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-[family-name:var(--font-ft-ar)] text-[13px] transition-colors',
          mode === 'voice'
            ? 'bg-[var(--ft-sage)] text-white shadow-sm'
            : 'text-[var(--ft-text-secondary)]',
        ].join(' ')}
      >
        <span className="material-symbols-rounded text-[16px]">mic</span>
        صوت
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === 'chat'}
        onClick={() => onChange('chat')}
        className={[
          'inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-[family-name:var(--font-ft-ar)] text-[13px] transition-colors',
          mode === 'chat'
            ? 'bg-[var(--ft-sage)] text-white shadow-sm'
            : 'text-[var(--ft-text-secondary)]',
        ].join(' ')}
      >
        <span className="material-symbols-rounded text-[16px]">chat_bubble</span>
        شات
      </button>
    </div>
  );
}
