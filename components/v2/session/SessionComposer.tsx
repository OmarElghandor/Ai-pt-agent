'use client';

export function SessionComposer({
  value,
  placeholder,
  sendLabel,
  disabled,
  onChange,
  onSend,
}: {
  value: string;
  placeholder: string;
  sendLabel: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onSend: () => void;
}) {
  return (
    <form
      className="flex items-end gap-2 border-t border-v2-line bg-white px-3 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
    >
      <textarea
        value={value}
        rows={1}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            onSend();
          }
        }}
        className="min-h-11 flex-1 resize-none rounded-2xl bg-v2-input px-3 py-2.5 font-[family-name:var(--font-v2-arabic)] text-[15px] text-v2-ink outline-none"
      />
      <button
        type="submit"
        disabled={disabled || !value.trim()}
        className="h-11 rounded-full bg-v2-action px-4 font-[family-name:var(--font-v2-arabic)] text-sm font-semibold text-white disabled:opacity-50"
      >
        {sendLabel}
      </button>
    </form>
  );
}
