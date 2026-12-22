'use client';

import { useState } from 'react';
import onboardingAr from '@a-z-talkie/shared/i18n/ar-EG/onboarding.json';
import { patchAiConsent } from './aiConsent';

type Props = {
  onAgreed: () => void | Promise<void>;
};

/** Disclosure + agree, shown before the first web chat or practice send. */
export function AiConsentCard({ onAgreed }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function agree() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const ok = await patchAiConsent();
      if (!ok) throw new Error('consent_failed');
      await onAgreed();
    } catch {
      setError('مقدرناش نحفظ الموافقة — جرّب تاني');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      dir="rtl"
      className="mx-3 mt-3 flex flex-col gap-2 rounded-2xl border border-[var(--ft-border)] bg-white px-3 py-3 shadow-sm"
    >
      <p className="font-[family-name:var(--font-ft-ar)] text-[16px] font-semibold text-[var(--ft-ink)]">
        {onboardingAr.consentTitle}
      </p>
      <p className="font-[family-name:var(--font-ft-ar)] text-[13px] leading-snug text-[var(--ft-ink)]">
        {onboardingAr.consentWhat}
      </p>
      <p className="font-[family-name:var(--font-ft-ar)] text-[13px] leading-snug text-[var(--ft-text-secondary)]">
        {onboardingAr.consentWho}
      </p>
      <p className="font-[family-name:var(--font-ft-ar)] text-[13px] leading-snug text-[var(--ft-text-secondary)]">
        {onboardingAr.consentWhy}
      </p>
      {error ? (
        <p className="font-[family-name:var(--font-ft-ar)] text-[12px] text-[var(--ft-correction-text)]">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void agree()}
        className="mt-1 h-10 rounded-full bg-[var(--ft-sage)] font-[family-name:var(--font-ft-ar)] text-[14px] font-semibold text-white disabled:opacity-50"
      >
        {onboardingAr.consentAgree}
      </button>
    </div>
  );
}
