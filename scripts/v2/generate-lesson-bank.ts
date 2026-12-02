/**
 * Offline topic bank for §3.2c lessons.
 *
 * Default: validate existing JSON under content/v2/chat/lessons/, seed
 * directions blocks 0–1 from R1 pins when missing/invalid, print review tables.
 *
 *   npx tsx scripts/v2/generate-lesson-bank.ts
 *   npx tsx scripts/v2/generate-lesson-bank.ts --regen=cafe,prices
 *
 * --regen calls the Max planner per block (8s timeout, 1 retry) and overwrites.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import {
  formatBankReviewTables,
  loadLessonBank,
  validateWholeBank,
  type LessonBankTopic,
} from '../../lib/v2/chat/lesson/bank';
import {
  generateChatLessonPlan,
  validateChatLessonPlan,
} from '../../lib/v2/chat/lesson/plan';
import { R1_BLOCK1, R1_BLOCK2 } from '../../lib/v2/chat/lesson/r1Plans';
import type { ChatLessonPlan } from '../../lib/v2/chat/lesson/types';

const BANK_DIR = path.join(process.cwd(), 'content', 'v2', 'chat', 'lessons');
const OUT_MD = path.join(
  process.cwd(),
  'scripts',
  'v2',
  'out',
  'lesson-bank-review.md',
);

const TOPIC_SEEDS: Record<
  string,
  { topic_eg: string; keywords: string[]; prompts: string[] }
> = {
  directions: {
    topic_eg: 'الاتجاهات',
    keywords: [
      'اتجاهات',
      'اتجاه',
      'يمين',
      'شمال',
      'directions',
      'direita',
      'esquerda',
      'لف',
      'شارع',
      'علّميني الاتجاهات',
      'علميني الاتجاهات',
    ],
    prompts: [
      'اتجاهات: يمين وشمال ولف',
      'اتجاهات: على طول، قريب، بعيد',
      'اتجاهات: أول شارع وتاني شارع وجنب',
      'اتجاهات: السؤال Onde fica للمحطة والمتحف',
    ],
  },
  cafe: {
    topic_eg: 'في الكافيه',
    keywords: ['كافيه', 'قهوة', 'cafe', 'café', 'شاي', 'مياه'],
    prompts: ['في الكافيه: طلب قهوة وشاي', 'في الكافيه: مياه وبحليب ومن غير سكر'],
  },
  prices: {
    topic_eg: 'الأسعار والتسوق',
    keywords: ['أسعار', 'بكام', 'تسوق', 'prices', 'quanto', 'custa'],
    prompts: ['أسعار: بكام ورخيص', 'تسوق: غالي وممكن أشوف وهاخد'],
  },
  greetings: {
    topic_eg: 'التحيات',
    keywords: ['تحيات', 'سلام', 'olá', 'bom dia', 'ازيك'],
    prompts: ['تحيات: أهلا وصباح ومساء', 'تحيات: إزيك وكويس وشكرا'],
  },
  'ordering-food': {
    topic_eg: 'طلب الأكل',
    keywords: ['أكل', 'مطعم', 'food', 'queria', 'طلب'],
    prompts: ['طلب أكل: شوربة وسمك', 'طلب أكل: الحساب وعش كمان'],
  },
  transport: {
    topic_eg: 'المواصلات',
    keywords: ['مواصلات', 'مترو', 'أتوبيس', 'metro', 'autocarro'],
    prompts: ['مواصلات: مترو وأوتوبيس وقطار', 'مواصلات: تذكرة ووقفة وهيوصل امتى'],
  },
};

function parseRegen(): Set<string> | 'all' | null {
  const arg = process.argv.find((a) => a.startsWith('--regen'));
  if (!arg) return null;
  if (arg === '--regen' || arg === '--regen=all') return 'all';
  const list = arg.slice('--regen='.length);
  return new Set(
    list
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

function readTopicFile(id: string): LessonBankTopic | null {
  const file = path.join(BANK_DIR, `${id}.json`);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as LessonBankTopic;
  } catch {
    return null;
  }
}

function writeTopic(topic: LessonBankTopic): void {
  mkdirSync(BANK_DIR, { recursive: true });
  const file = path.join(BANK_DIR, `${topic.id}.json`);
  writeFileSync(file, `${JSON.stringify(topic, null, 2)}\n`, 'utf8');
}

function ensureDirectionsSeeds(topic: LessonBankTopic): LessonBankTopic {
  const blocks = [...(topic.blocks ?? [])];
  const b0 = validateChatLessonPlan(R1_BLOCK1);
  const b1 = validateChatLessonPlan(R1_BLOCK2);
  if (b0.ok) blocks[0] = b0.plan;
  if (b1.ok) blocks[1] = b1.plan;
  return { ...topic, blocks };
}

async function planBlock(prompt: string): Promise<ChatLessonPlan | null> {
  const planned = await generateChatLessonPlan({ learnerText: prompt });
  if (planned.plan) {
    console.log(`  ok ${planned.ms}ms rejects=${planned.rejects.join(',') || '—'}`);
    return planned.plan;
  }
  console.log(`  fail ${planned.ms}ms rejects=${planned.rejects.join(',')}`);
  return null;
}

async function main() {
  const regen = parseRegen();
  mkdirSync(path.dirname(OUT_MD), { recursive: true });

  for (const [id, seed] of Object.entries(TOPIC_SEEDS)) {
    let topic = readTopicFile(id) ?? {
      id,
      topic_eg: seed.topic_eg,
      keywords: seed.keywords,
      blocks: [],
    };
    topic.topic_eg = topic.topic_eg || seed.topic_eg;
    topic.keywords = topic.keywords?.length ? topic.keywords : seed.keywords;

    if (id === 'directions') {
      topic = ensureDirectionsSeeds(topic);
      console.log(`[${id}] seeded blocks 0–1 from R1`);
    }

    const shouldRegen =
      regen === 'all' || (regen instanceof Set && regen.has(id));
    if (shouldRegen) {
      console.log(`[${id}] regenerating via Max…`);
      const blocks: ChatLessonPlan[] = [...(topic.blocks ?? [])];
      for (let i = 0; i < seed.prompts.length; i++) {
        if (id === 'directions' && i < 2) {
          console.log(`  block ${i}: keep R1 seed`);
          continue;
        }
        console.log(`  block ${i}: ${seed.prompts[i]}`);
        const plan = await planBlock(seed.prompts[i]!);
        if (plan) {
          plan.topic_eg = seed.topic_eg;
          blocks[i] = plan;
        }
      }
      topic.blocks = blocks.filter(Boolean);
    }

    // Drop invalid blocks (bank mode: keep cumulative-taught answers)
    topic.blocks = (topic.blocks ?? []).filter((b) => {
      const check = validateChatLessonPlan(
        {
          ...b,
          topic_eg: b.topic_eg || topic.topic_eg,
        },
        { mode: 'bank' },
      );
      if (!check.ok) {
        console.warn(`[${id}] drop invalid block: ${check.reason}`);
        return false;
      }
      return true;
    });

    if (!topic.blocks.length) {
      console.warn(`[${id}] no valid blocks — skip write`);
      continue;
    }
    writeTopic(topic);
    console.log(`[${id}] wrote ${topic.blocks.length} blocks`);
  }

  const bank = loadLessonBank(true);
  const wordCheck = validateWholeBank(bank);
  console.log('\n## Bank content-word validation');
  for (const r of wordCheck.results) {
    if (r.ok) {
      console.log(`PASS ${r.topicId}`);
      continue;
    }
    console.log(`FAIL ${r.topicId}`);
    for (const iss of r.issues) {
      console.log(
        `  B${iss.block + 1} T${iss.task + 1}: «${iss.word}» in «${iss.answer}»`,
      );
    }
  }
  console.log(wordCheck.ok ? '\nALL TOPICS PASS' : '\nSOME TOPICS FAIL');

  const md = formatBankReviewTables(bank);
  writeFileSync(OUT_MD, md, 'utf8');
  console.log('\n' + md);
  console.log(`\nWrote ${OUT_MD}`);
  if (!wordCheck.ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
