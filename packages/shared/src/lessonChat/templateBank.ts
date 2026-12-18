import type { FillerType } from './types';

/** Short generic Egyptian lines per filler type (23 §5.2). */
export const TEMPLATE_BANK: Record<FillerType, string[]> = {
  open: [
    'النهارده درس جديد. اسمع القصة الأول وبس، متقلقش لو مفهمتش كل حاجة.',
    'يلا نبدأ. هتسمع قصة قصيرة الأول، وبعدين نفكّها سوا.',
  ],
  after_story: [
    'فهمت حاجة؟ تعالى نفكّها كلمة كلمة.',
    'حلو. دلوقتي نمشي على الكلمات اللي طلعت.',
  ],
  hook: [
    'فاكر الجملة دي من القصة؟',
    'دي ظهرت في القصة… تعالى نشوفها لوحدها.',
  ],
  bridge: ['ودي معاها…', 'وكمان دي.', 'يلا نكمل.'],
  build: [
    'خلينا نحط الكلام ده في جملة.',
    'دلوقتي الجملة اللي بتجمع اللي فات.',
  ],
  notice: ['لاحظ حاجة صغيرة هنا.', 'خد بالك من الشكل ده.'],
  use: [
    'دي بتقولها في الموقف ده.',
    'لما تحتاجها، هتطلع لوحدها.',
  ],
  check_in: [
    'سؤال صغير قبل ما نكمل.',
    'خلّينا نتأكد إن الكلام واصل.',
  ],
  react_ok: ['بالظبط.', 'حلو!', 'ماشي كده.'],
  react_miss: [
    'قريبة! بص تاني.',
    'مش دي… جرّب تاني.',
  ],
  breather: [
    'خد نفسك شوية، الباقي أسهل.',
    'شفنا نص الطريق. كمّل لما تكون جاهز.',
  ],
  before_rule: [
    'فيه حاجة اتكررت في الجمل… خدت بالك؟',
    'قبل ما نكمل، بص على القاعدة دي.',
  ],
  before_game: [
    'يلا نلعب حاجة سريعة: هتسمع وتختار الصورة.',
    'لعبة سريعة: اسمع واختار الصورة الصح.',
  ],
  before_replay: [
    'دلوقتي اسمع القصة تاني من غير ترجمة.',
    'القصة تاني، من غير وقفات. هتستغرب قد إيه فاهم.',
  ],
  before_questions: [
    'آخر حاجة: شوية أسئلة على النهارده كله.',
    'يلا نقفّل بأسئلة اليوم.',
  ],
  resume: [
    'أهلاً بيك تاني! كنا واقفين هنا.',
    'رجعت! نكمّل من مكان ما وقفنا.',
  ],
  close: [
    'خلصت النهارده! بكرة درس جديد.',
    'تمام، يومك خلص. بكرة نكمل.',
  ],
};

/**
 * Pick a template for `type`, rotating by `slot` and skipping texts already used.
 * Returns null if every variant was already used (caller skips the filler).
 */
export function pickTemplate(
  type: FillerType,
  usedTexts: Set<string>,
  slot: number,
): string | null {
  const variants = TEMPLATE_BANK[type];
  if (!variants.length) return null;
  for (let i = 0; i < variants.length; i++) {
    const text = variants[(slot + i) % variants.length]!;
    if (!usedTexts.has(text)) return text;
  }
  return null;
}
