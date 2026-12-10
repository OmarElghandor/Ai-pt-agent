'use client';

import { Icon } from '@/components/v2/Icon';
import { PrimaryButton } from '@/components/v2/PrimaryButton';

type Props = {
  open: boolean;
  onClose: () => void;
};

export function IosInstallSheet({ open, onClose }: Props) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/30"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-label="ضيف az-talkie على الشاشة الرئيسية"
        className="flex w-full max-w-[390px] flex-col gap-4 rounded-t-3xl bg-v2-card px-5 pb-8 pt-5 shadow-[var(--shadow-v2-soft)]"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-[family-name:var(--font-v2-arabic)] text-lg font-semibold text-v2-ink">
          ضيف az-talkie على الشاشة الرئيسية
        </h2>
        <ol className="flex flex-col gap-3 font-[family-name:var(--font-v2-arabic)] text-base leading-relaxed text-v2-ink">
          <li className="flex items-center gap-2">
            <span>١. دوس على زرار المشاركة تحت</span>
            <Icon name="ios_share" size={20} className="shrink-0 text-v2-primary" />
          </li>
          <li>٢. اختار «إضافة إلى الشاشة الرئيسية»</li>
          <li>٣. دوس «إضافة»</li>
        </ol>
        <PrimaryButton type="button" className="w-full" onClick={onClose}>
          تمام
        </PrimaryButton>
      </div>
    </div>
  );
}
