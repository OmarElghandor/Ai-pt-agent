import Link from 'next/link';
import { BrandLogo } from '@/components/v2/BrandLogo';

export default function PrivacyPage() {
  return (
    <main className="flex flex-col gap-8 px-5 py-10" dir="rtl">
      <div>
        <BrandLogo className="mb-3 h-auto w-36" />
        <h1 className="font-[family-name:var(--font-v2-display-ar)] text-3xl text-v2-ink">
          الخصوصية
        </h1>
        <p className="mt-1 font-[family-name:var(--font-v2-manrope)] text-sm text-v2-ink-muted">
          Privacy
        </p>
      </div>

      <section className="flex flex-col gap-3 font-[family-name:var(--font-v2-arabic)] text-v2-ink leading-relaxed">
        <h2 className="text-lg font-semibold">إيه اللي بنخزّنه؟</h2>
        <ul className="list-disc pr-5 text-v2-ink-muted">
          <li>اسمك وإيميلك وصورتك من Google أو Apple</li>
          <li>تقدّمك في التعلّم (الدروس، الكروت، الأخطاء، المحادثات)</li>
          <li>تسجيلات الصوت بتتقفل بعد ما نحوّلها لنص، مش بنحتفظ بيها</li>
          <li>موافقتك على إرسال الصوت والرسايل والإجابات لخدمات الذكاء الاصطناعي والصوت، مع التاريخ</li>
        </ul>
      </section>

      <section className="flex flex-col gap-3 font-[family-name:var(--font-v2-arabic)] text-v2-ink leading-relaxed">
        <h2 className="text-lg font-semibold">مين بياخد البيانات؟</h2>
        <ul className="list-disc pr-5 text-v2-ink-muted">
          <li>DeepInfra — نماذج المحادثة والتصحيح والشرح (Qwen)</li>
          <li>OpenAI — تحويل الصوت لنص (Whisper)</li>
          <li>Azure Speech — صوت الدروس والكروت والمحادثة</li>
          <li>RunPod / OmniTTS — صوت نور المصري</li>
          <li>Cloudinary — صور الدروس والكروت</li>
          <li>Sentry — تقارير الأعطال</li>
          <li>RevenueCat — حالة الاشتراك من المتجر</li>
          <li>Google و Apple — تسجيل الدخول</li>
        </ul>
      </section>

      <section
        className="flex flex-col gap-3 font-[family-name:var(--font-v2-manrope)] text-v2-ink leading-relaxed"
        dir="ltr"
        lang="en"
      >
        <h2 className="text-lg font-semibold">What we store</h2>
        <ul className="list-disc pl-5 text-v2-ink-muted">
          <li>Your Google or Apple name, email, and profile picture</li>
          <li>Learning progress (lessons, cards, errors, conversations)</li>
          <li>Voice recordings only for the length of the speech-to-text call; we do not keep them</li>
          <li>Your consent, with a date, before voice, typed messages, and answers go to AI and speech services</li>
        </ul>
        <h2 className="text-lg font-semibold">Processors</h2>
        <ul className="list-disc pl-5 text-v2-ink-muted">
          <li>DeepInfra — chat, correction, and explain models (Qwen)</li>
          <li>OpenAI — speech-to-text (Whisper)</li>
          <li>Azure Speech — lesson, card, and talk audio</li>
          <li>RunPod / OmniTTS — Egyptian Nour voice</li>
          <li>Cloudinary — lesson and card images</li>
          <li>Sentry — crash reports</li>
          <li>RevenueCat — store subscription status</li>
          <li>Google and Apple — sign-in</li>
        </ul>
      </section>

      <section className="flex flex-col gap-3 font-[family-name:var(--font-v2-arabic)] text-v2-ink leading-relaxed">
        <h2 className="text-lg font-semibold">ازاي تمسح حسابك؟</h2>
        <p className="text-v2-ink-muted">
          من صفحة «أنا» → «امسح حسابي»، أو من{' '}
          <Link href="/delete-account" className="underline">
            صفحة مسح الحساب
          </Link>
          . هنمسح بياناتك في A-Z Talkie. مش بنلمس حسابك على Langify القديم، ولا المحتوى المشترك (الدروس والصور).
        </p>
        <p
          className="font-[family-name:var(--font-v2-manrope)] text-v2-ink-muted"
          dir="ltr"
          lang="en"
        >
          From Me → Delete my account, or from the{' '}
          <Link href="/delete-account" className="underline">
            account deletion page
          </Link>
          . We delete your A-Z Talkie data. We never write to legacy Langify collections, and we never delete shared lessons or images.
        </p>
      </section>

      <p className="font-[family-name:var(--font-v2-arabic)] text-v2-ink-muted">
        <Link href="/terms" className="text-v2-sage underline">
          شروط الاستخدام
        </Link>
      </p>

      <Link
        href="/sign-in"
        className="font-[family-name:var(--font-v2-arabic)] text-v2-sage underline underline-offset-2"
      >
        رجوع لتسجيل الدخول
      </Link>
    </main>
  );
}
