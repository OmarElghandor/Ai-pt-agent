import Link from 'next/link';
import { BrandLogo } from '@/components/v2/BrandLogo';

export default function DeleteAccountPage() {
  return (
    <main className="flex flex-col gap-8 px-5 py-10" dir="rtl">
      <div>
        <BrandLogo className="mb-3 h-auto w-36" />
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl text-v2-ink">
          مسح الحساب
        </h1>
        <p className="mt-1 font-[family-name:var(--font-v2-manrope)] text-sm text-v2-ink-muted">
          Delete account
        </p>
      </div>

      <section className="flex flex-col gap-3 font-[family-name:var(--font-v2-arabic)] text-v2-ink leading-relaxed">
        <p className="text-v2-ink-muted">
          تقدر تمسح حسابك من غير التطبيق:
        </p>
        <ol className="list-decimal pr-5 text-v2-ink-muted">
          <li>ادخل على حسابك من الموقع.</li>
          <li>افتح «أنا» ثم «امسح حسابي» وأكّد.</li>
          <li>
            أو ابعت إيميل من نفس عنوان الحساب إلى{' '}
            <a href="mailto:support@aztalkie.com" className="underline">
              support@aztalkie.com
            </a>{' '}
            واكتب «امسح حسابي».
          </li>
        </ol>
        <p className="text-v2-ink-muted">
          المسح بيشيل بيانات A-Z Talkie المرتبطة بحسابك. الاشتراك لو موجود بيتلغي من المتجر لوحده بعد المسح مش هيجدّد لو ألغيت التجديد من إعدادات المتجر.
        </p>
      </section>

      <section
        className="flex flex-col gap-3 font-[family-name:var(--font-v2-manrope)] text-v2-ink leading-relaxed"
        dir="ltr"
        lang="en"
      >
        <p className="text-v2-ink-muted">You can delete your account without the app:</p>
        <ol className="list-decimal pl-5 text-v2-ink-muted">
          <li>Sign in on the website.</li>
          <li>Open Me → Delete my account and confirm.</li>
          <li>
            Or email{' '}
            <a href="mailto:support@aztalkie.com" className="underline">
              support@aztalkie.com
            </a>{' '}
            from the account address and write “delete my account”.
          </li>
        </ol>
        <p className="text-v2-ink-muted">
          Deletion removes A-Z Talkie data keyed to your account. Cancel store renewal in App Store or Google Play settings if you subscribed there.
        </p>
      </section>

      <Link href="/privacy" className="font-[family-name:var(--font-v2-arabic)] text-v2-sage underline">
        الخصوصية
      </Link>
    </main>
  );
}
