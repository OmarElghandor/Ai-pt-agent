import Link from 'next/link';
import { BrandLogo } from '@/components/v2/BrandLogo';

export default function TermsPage() {
  return (
    <main className="flex flex-col gap-8 px-5 py-10" dir="rtl">
      <div>
        <BrandLogo className="mb-3 h-auto w-36" />
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl text-v2-ink">
          شروط الاستخدام
        </h1>
        <p className="mt-1 font-[family-name:var(--font-v2-manrope)] text-sm text-v2-ink-muted">
          Terms of Use
        </p>
      </div>

      <section className="flex flex-col gap-3 font-[family-name:var(--font-v2-arabic)] text-v2-ink leading-relaxed">
        <p className="text-v2-ink-muted">
          A-Z Talkie بيساعدك تتدرّب على الكلام. الحساب شخصي. متستخدمش التطبيق لأي محتوى مخالف أو مسيء.
        </p>
        <p className="text-v2-ink-muted">
          كل المميزات مفتوحة. الاشتراك بيتجدد تلقائيًا حسب الباقة اللي اخترتها من App Store أو Google Play
          لحد ما تلغيه من إعدادات المتجر قبل نهاية الفترة. السعر والمدة بيظهروا في شاشة الاشتراك.
        </p>
        <p className="text-v2-ink-muted">
          الردود من نور مولّدة بالذكاء الاصطناعي وممكن تغلط. بلّغ عن أي رد من جوّه التطبيق.
        </p>
        <p className="text-v2-ink-muted">
          تقدر تمسح حسابك في أي وقت من الإعدادات أو من صفحة مسح الحساب. التفاصيل في سياسة الخصوصية.
        </p>
      </section>

      <section
        className="flex flex-col gap-3 font-[family-name:var(--font-v2-manrope)] text-v2-ink leading-relaxed"
        dir="ltr"
        lang="en"
      >
        <p className="text-v2-ink-muted">
          A-Z Talkie helps you practise speaking. Your account is personal. Do not use the app for unlawful or abusive content.
        </p>
        <p className="text-v2-ink-muted">
          Every feature is open. The subscription renews automatically through the App Store or Google Play until you cancel in the store settings before the period ends. The price is shown on the paywall.
        </p>
        <p className="text-v2-ink-muted">
          Nour’s replies are AI-generated and can be wrong. Report a reply from inside the app.
        </p>
        <p className="text-v2-ink-muted">
          You can delete your account at any time in Settings or on the account deletion page. See the privacy policy for details.
        </p>
      </section>

      <p className="flex flex-col gap-2 font-[family-name:var(--font-v2-arabic)]">
        <Link href="/privacy" className="text-v2-sage underline">
          الخصوصية
        </Link>
        <Link href="/delete-account" className="text-v2-sage underline">
          مسح الحساب
        </Link>
        <Link href="/sign-in" className="text-v2-sage underline">
          رجوع لتسجيل الدخول
        </Link>
      </p>
    </main>
  );
}
