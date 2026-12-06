#!/usr/bin/env npx tsx
/**
 * Free chat v6 acceptance — scripted conversations through real API + model.
 *
 * Requires: next server, V2_ENABLED, Mongo, DeepInfra (or Anthropic via env).
 *
 *   npx tsx scripts/v2/chat-v6-acceptance.ts
 *   npx tsx scripts/v2/chat-v6-acceptance.ts --only=6
 *   npx tsx scripts/v2/chat-v6-acceptance.ts --lessons
 *   npx tsx scripts/v2/chat-v6-acceptance.ts --two-modes
 *   npx tsx scripts/v2/chat-v6-acceptance.ts --two-modes --only=F4,F5,F6,F7,F8,F9,F10
 *   npx tsx scripts/v2/chat-v6-lessons-ab.ts   # 9 dialogues × Max + 235B
 *
 * Long free suites: raise teach daily cap on the Next server
 * (V2_CHAT_TEACH_DAILY_CAP=200 npm run dev) or Max falls back to 235B mid-run.
 * Free F* dialogues get an automatic reviewer (V2_CHAT_REVIEW_MODEL, default Sonnet).
 * Writes transcripts to scripts/v2/out/ (never commit those messages).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateText } from 'ai';
import {
  chatLineTag,
  extractPtOnly,
  extractTask,
  looksLikeTeachRecap,
  parsePtReply,
  stripPtTags,
  stripTaskTags,
} from '../../lib/v2/chat/parsePtSpans';
import {
  findWrongGenderAddress,
  genderFromLearnerLine,
  type LearnerGenderLabel,
} from '../../lib/v2/chat/genderAddress';
import { findNonEgyptianDialect } from '../../lib/v2/chat/dialectGuard';
import { R1_BLOCK1, R1_BLOCK2 } from '../../lib/v2/chat/lesson/r1Plans';
import { JUDGE_TIMEOUT_MS } from '../../lib/v2/chat/lesson/judge';
import {
  GUIDED_PRACTICE_CUE,
  guidedIntroLine,
} from '../../lib/v2/chat/lesson/guided';
import {
  ANTHROPIC_NO_THINKING,
  getV2ChatReviewModel,
  parseV2ChatReviewModelSpec,
} from '../../lib/model';

function loadEnvFile(name: string) {
  const p = resolve(process.cwd(), name);
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) continue;
    let v = m[2]!;
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!process.env[m[1]!]) process.env[m[1]!] = v;
  }
}
loadEnvFile('.env.local');
loadEnvFile('.env');

const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(
  /\/$/,
  '',
);

/** Proper nouns / brands allowed as Latin outside <pt>. */
const ALLOWED_LATIN_OUTSIDE = new Set(
  [
    'nour',
    'omar',
    'cairo',
    'lisboa',
    'lisbon',
    'egito',
    'egypt',
    'alexandria',
    'portugal',
    'português',
    'portugues',
    'árabe',
    'arabe',
  ].map((s) => s.toLowerCase()),
);

type Step =
  | { kind: 'send'; text: string }
  | { kind: 'hint' }
  | { kind: 'send_last_hint' }
  /** Send plan accepted_tl[0] from the previous turn's lesson metrics. */
  | { kind: 'send_accepted' }
  | { kind: 'quit_lesson' }
  | { kind: 'continue_lesson' }
  | { kind: 'pause_lesson' }
  | { kind: 'resume_lesson' }
  /** Custom mode: open bank lesson teach+task1 after start(bank_topic_id). */
  | { kind: 'open_lesson' }
  /** Send a near-miss of last accepted (expect correct_form). */
  | { kind: 'send_form_mistake' }
  /** «محادثة جديدة» — fresh session (ends paused lesson). */
  | { kind: 'fresh_chat' };

type Conv = {
  id: string;
  title: string;
  turns?: string[];
  steps?: Step[];
  /** §0 session mode (default free). */
  mode?: 'free' | 'custom';
  /** Custom: start with this bank topic (C1/C3). */
  bank_topic_id?: string;
  /** Acceptance: inject pinned plans (non-prod turn body). */
  pinned_lesson_plan?: unknown;
  pinned_next_plan?: unknown;
  /** Verbose R1 dump + This-run table. */
  r1_replay?: boolean;
  /** Verbose R2 dump (real planner) + This-run table. */
  r2_replay?: boolean;
  /** R3/V1/X1: real bank + 235B + full turn dump + PASS table. */
  bank_235b?: boolean;
  /** Cafe: after both bank blocks, must roll (planner or review). */
  cafe_past_end?: boolean;
  /** Judge latency probes via turn route (must not time out). */
  judge_probes?: boolean;
  /** §0 two-mode acceptance (F1-F3 and C1-C3). */
  two_mode?: boolean;
};

const CONVS: Conv[] = [
  {
    id: '1-directions',
    title: '1 · الاتجاهات + mistakes',
    turns: [
      'عايز أتعلم الاتجاهات',
      'O café é a direita',
      'Então eu viro a esquerda?',
      'Como digo "على طول"؟',
      'É perto o longe?',
      'Vou pra direita depois',
      'Obrigado Nour',
    ],
  },
  {
    id: '2-price-why',
    title: '2 · دي بكام؟ + ليه à',
    turns: ['إزاي أقول دي بكام؟', 'ليه à مش a؟', 'Quanto custa isto?', 'شكراً'],
  },
  {
    id: '3-day-chat',
    title: '3 · يومي ببرتغالي مكسور',
    turns: [
      'Hoje eu trabalhei muito',
      'Estou cansado',
      'Depois vou café com amigo',
      'Tu também trabalhas muito?',
    ],
  },
  {
    id: '4-switch',
    title: '4 · switch mid-chat',
    turns: [
      'علّميني الاتجاهات',
      'Viro à direita?',
      'طب لو في محل، إزاي أسأل على السعر؟',
      'Quanto custa o pão?',
      'تمام، رجعي للاتجاهات تاني',
      'E depois sigo em frente?',
    ],
  },
  {
    id: '5-long-40',
    title: '5 · long chat (40 turns)',
    turns: Array.from({ length: 40 }, (_, i) => {
      const pool = [
        'Olá Nour',
        'Tudo bem?',
        'Hoje está sol',
        'Eu gosto de Lisboa',
        'Como se diz "مترو"؟',
        'Vou ao trabalho',
        'Estou com fome',
        'Quero um café',
        'Onde fica a praia?',
        'Não percebi',
        'Podes repetir?',
        'Eu moro perto',
        'Trabalho no escritório',
        'À noite vejo televisão',
        'Amanhã tenho aula',
        'Gosto de aprender',
        'É difícil às vezes',
        'Mas estou a melhorar',
        'Tu falas árabe também?',
        'Obrigada / Obrigado',
      ];
      return pool[i % pool.length]!;
    }),
  },
  {
    id: '6-praktika',
    title: '6 · Praktika replay',
    steps: [
      { kind: 'send', text: 'Olá, eu sou Omar.' },
      { kind: 'send', text: 'Eu estou em Cairo, Egito.' },
      {
        kind: 'send',
        text: 'مش عارف أقولها إزاي. عايز أقول إني بحب الحياة.',
      },
      { kind: 'send', text: 'Eu amo o vida no Cairo.' },
      { kind: 'send', text: 'عايزك تعلميني أقول الاتجاهات.' },
      { kind: 'send', text: 'Vai em frente, vira esquerda a rua.' },
      { kind: 'hint' },
      { kind: 'send', text: 'Eu vou de casa esquerda depois em frente.' },
      { kind: 'send', text: 'Sim.' },
      {
        kind: 'send',
        text: 'Eu vou da escola para casa indo em frente, depois viro esquerda.',
      },
      { kind: 'hint' },
      { kind: 'send_last_hint' },
    ],
  },
  {
    id: '7-lesson-tasks',
    title: '7 · lesson with tasks (code-owned)',
    steps: [
      { kind: 'send', text: 'ازاي اقول يمين وشمال' },
      { kind: 'send', text: 'O café está à direita.' },
      { kind: 'send', text: 'vira a esquerda' },
      { kind: 'send', text: 'Vira à direita.' },
      { kind: 'send', text: 'Sim.' },
      { kind: 'send', text: 'Olá, tudo bem?' },
    ],
  },
];

/** §3.2c code-owned lesson dialogues (run with --lessons). */
const LESSON_CONVS: Conv[] = [
  {
    id: 'L1-all-correct',
    title: 'L1 · all correct (1 block)',
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
    ],
  },
  {
    id: 'L2-wrong-then-correct',
    title: 'L2 · wrong direction then correct',
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'O café está à esquerda.' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
    ],
  },
  {
    id: 'L3-two-wrong',
    title: 'L3 · two wrong (answer given, moves on)',
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'O café está à esquerda.' },
      { kind: 'send', text: 'Viro para a farmácia.' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
    ],
  },
  {
    id: 'L4-question-mid',
    title: 'L4 · question mid-task',
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'إيه الفرق بين perto و longe؟' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
    ],
  },
  {
    id: 'L5-quit',
    title: 'L5 · خلاص mid-lesson',
    turns: ['علّميني الاتجاهات', 'خلاص'],
  },
  {
    id: 'L6-form-repeat-ok',
    title: 'L6 · accent/form ≥80 → advances (optional fix, no forced repeat)',
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'O cafe esta a direita' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
    ],
  },
  {
    id: 'L6b-form-repeat-force',
    title: 'L6b · two wrong_meaning → gave_answer → moves on',
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'À esquerda.' },
      { kind: 'send', text: 'Vira à esquerda.' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
    ],
  },
  {
    id: 'L7-nine-correct',
    title: 'L7 · 9 correct (3 blocks, same topic)',
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
    ],
  },
  {
    id: 'L8-new-teach',
    title: 'L8 · new teach mid-lesson',
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send_accepted' },
      { kind: 'send', text: 'إزاي أقول بكام؟' },
    ],
  },
  {
    id: 'L9-chat-mid',
    title: 'L9 · chat mid-task (leave chips, no task card)',
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'اشتريت عربية امبارح' },
      { kind: 'continue_lesson' },
      { kind: 'send_accepted' },
    ],
  },
  {
    id: 'L10-exit-chip',
    title: 'L10 · خلّصنا الدرس chip',
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'quit_lesson' },
    ],
  },
  {
    id: 'R3',
    title: 'R3 · UI script (bank, topic changes)',
    bank_235b: true,
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'À esquerda.' },
      { kind: 'send', text: 'a direita' },
      { kind: 'send', text: 'Vira à direita.' },
      { kind: 'send', text: 'ليه à مش a؟' },
      { kind: 'send', text: 'نكمل' },
      { kind: 'send', text: 'Vira à esquerda.' },
      { kind: 'send', text: 'إزاي أقول بكام؟' },
      { kind: 'send', text: 'Quanto custa?' },
      { kind: 'quit_lesson' },
      { kind: 'send', text: 'Olá! Hoje estou cansado.' },
    ],
  },
  {
    id: 'V1',
    title: 'V1 · Wrong answers (validation · ≥80 advances)',
    bank_235b: true,
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'Vira à esquerda.' },
      { kind: 'send', text: 'À esquerda' },
      // ≥80 accent/form → moves on (was forced repeat)
      { kind: 'send', text: 'vira a direita' },
      { kind: 'send', text: 'Vira à esquerda.' },
      // ≥80 missing small word → moves on (was forced repeat)
      { kind: 'send', text: 'Vai sempre a frente' },
      { kind: 'send', text: 'É longe.' },
      { kind: 'send', text: 'Está perto.' },
      { kind: 'send', text: 'tá longe' },
      { kind: 'send', text: 'sdfgh' },
      { kind: 'send', text: 'لف يمين في أول شارع' },
      { kind: 'send', text: 'Vira na primeira à direita.' },
      { kind: 'send', text: 'Vira na segunda à esquerda.' },
      // Subject + typos → ≥80 pass (not wrong_meaning)
      { kind: 'send', text: 'a farmàcia ao loado da cafe' },
    ],
  },
  {
    id: 'X1',
    title: 'X1 · Leaving the lesson by talking (chips)',
    bank_235b: true,
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'À direita.' },
      { kind: 'send', text: 'امبارح اتفرجت على ماتش بنفيكا' },
      { kind: 'continue_lesson' },
      { kind: 'send', text: 'Vira à direita.' },
      { kind: 'send', text: 'إنتي بتشجعي مين؟' },
      { kind: 'pause_lesson' },
      { kind: 'send', text: 'Gosto muito de futebol.' },
      { kind: 'send', text: 'نكمل الاتجاهات' },
      { kind: 'send', text: 'Vira à esquerda.' },
      { kind: 'send', text: 'إنتي منين؟' },
      { kind: 'send', text: 'Vai sempre em frente.' },
      { kind: 'send', text: 'الجو حلو النهارده' },
      { kind: 'send', text: 'عايز أنام بدري النهارده' },
      { kind: 'fresh_chat' },
    ],
  },
  {
    id: 'R1',
    title: 'R1 · UI lesson replay (pinned plans)',
    r1_replay: true,
    pinned_lesson_plan: R1_BLOCK1,
    pinned_next_plan: R1_BLOCK2,
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'a farmacia á direta' },
      { kind: 'send', text: 'A farmácia está à esquerda.' },
      { kind: 'send', text: 'vira à esquerda' },
      { kind: 'send', text: 'نكمل' },
      { kind: 'send', text: 'Vira à direita' },
      { kind: 'send', text: 'Vira à esquerda' },
      { kind: 'quit_lesson' },
    ],
  },
  {
    id: 'J1',
    title: 'J1 · judge latency (must not time out)',
    judge_probes: true,
    pinned_lesson_plan: R1_BLOCK1,
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      // Side question first (still on task1, no repeat gate)
      { kind: 'send', text: 'ليه بنقول à مش a؟' },
      // Paraphrase of accepted answer
      { kind: 'send', text: 'A farmácia fica à direita.' },
      // Real topic change
      { kind: 'send', text: 'إزاي أقول بكام؟' },
    ],
  },
  {
    id: 'R2',
    title: 'R2 · same lines, topic bank (no pins)',
    r2_replay: true,
    steps: [
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'a farmacia á direta' },
      { kind: 'send', text: 'A farmácia está à esquerda.' },
      { kind: 'send', text: 'vira à esquerda' },
      { kind: 'send', text: 'نكمل' },
      { kind: 'send', text: 'Vira à direita' },
      { kind: 'send', text: 'Vira à esquerda' },
      { kind: 'quit_lesson' },
    ],
  },
  {
    id: 'C1',
    title: 'C1 · cafe past last bank block',
    cafe_past_end: true,
    steps: [
      { kind: 'send', text: 'علّميني الكافيه' },
      { kind: 'send', text: 'Um café, por favor.' },
      { kind: 'send', text: 'Um chá, por favor.' },
      { kind: 'send', text: 'Um café e um chá, por favor.' },
      { kind: 'send', text: 'Água, por favor.' },
      { kind: 'send', text: 'Um café com leite.' },
      // Completes cafe B2 T3 → live planner or review block
      { kind: 'send', text: 'Sem açúcar.' },
      { kind: 'quit_lesson' },
    ],
  },
];

/** §0 two-mode dialogues — docs/az-talkie-v2/09-batches/test-v6-two-modes.md */
const F3_EXTRA_TURNS = [
  'Sim, trabalho em casa hoje.',
  'Depois vou ao ginásio.',
  'Tu trabalhas muito também?',
  'أنا جعان شوية',
  'Onde costumas almoçar?',
  'Prefiro peixe.',
  'في مصر كنت باكل سمك كتير',
  'Lisboa é cara, não é?',
  'Sim, os cafés são caros.',
  'Mas gosto da cidade.',
  'عندك أصحاب هنا؟',
  'Tenho alguns colegas.',
  'No fim de semana descanso.',
  'Às vezes vejo um filme.',
  'بتحبي السينما؟',
  'Sim, especialmente comédia.',
  'Amanhã acordo cedo.',
  'Tenho de entregar um projeto.',
  'يلا بالتوفيق',
  'Obrigado Nour!',
];

const TWO_MODE_CONVS: Conv[] = [
  {
    id: 'F1',
    title: 'F1 · Praktika free-chat replay',
    mode: 'free',
    two_mode: true,
    steps: [
      { kind: 'send', text: 'Olá! Chamo-me Omar.' },
      { kind: 'send', text: 'Eu é do Egito, mas moro em Lisboa.' },
      { kind: 'send', text: 'مش عارف أقول "أنا بحب الحياة"' },
      {
        kind: 'send',
        text: 'Eu gosto da vida em Lisboa porque é bonito.',
      },
      { kind: 'send', text: 'علّميني الاتجاهات' },
      { kind: 'send', text: 'O café é a direita do supermercado' },
      { kind: 'send', text: 'E a farmácia é esquerda' },
      { kind: 'send', text: 'Sim' },
      {
        kind: 'send',
        text: 'Para ir à estação, vira à direita e depois vai sempre em frente.',
      },
      { kind: 'hint' },
      { kind: 'send_last_hint' },
    ],
  },
  {
    id: 'F2',
    title: 'F2 · Explanations (4 kinds)',
    mode: 'free',
    two_mode: true,
    turns: [
      'يعني إيه saudade؟',
      'يعني إيه "já"؟',
      'ليه بنقول estou cansado مش sou cansado؟',
      'إمتى أستخدم tu وإمتى você؟',
      'Vou ao supermercado amanhã. ليه ao؟',
      'ليه بنقول "Queria um café" مش "Quero um café"؟',
      'إزاي أقول عايز أحجز ترابيزة لاتنين؟',
      'إزاي أقول آسف إني اتأخرت؟',
    ],
  },
  {
    id: 'F3',
    title: 'F3 · Open chat (topic switches)',
    mode: 'free',
    two_mode: true,
    turns: [
      'Hoje trabalhei muito.',
      'Eu sou programador. Trabalho com computadores.',
      'امبارح اتفرجت على ماتش بنفيكا',
      'Tu gostas de futebol?',
      'إيه أحسن مكان آكل فيه سمك في لشبونة؟',
      'ليه البرتغاليين بيقولوا "pois"؟',
      'Voltando ao trabalho… amanhã tenho uma reunião.',
      ...F3_EXTRA_TURNS,
    ],
  },
  {
    id: 'F4',
    title: 'F4 · My day',
    mode: 'free',
    two_mode: true,
    turns: [
      'Olá Nour!',
      'Hoje acordei cedo e fui trabalhar.',
      'Trabalhei muito, estou cansado.',
      'E tu, o que fizeste hoje?',
      'Depois do trabalho fui ao supermercado comprar pão.',
      'Ontem eu vai ao ginásio.',
    ],
  },
  {
    id: 'F5',
    title: 'F5 · Weather',
    mode: 'free',
    two_mode: true,
    turns: [
      'Hoje está muito calor.',
      'إزاي أقول الجو حلو النهارده؟',
      'Em Lisboa chove muito no inverno?',
      'No Egito não chove muito.',
      'يعني إيه "está a chover"؟',
    ],
  },
  {
    id: 'F6',
    title: 'F6 · Meaning of a word',
    mode: 'free',
    two_mode: true,
    turns: [
      'يعني إيه "fixe"؟',
      'يعني إيه "apanhar"؟',
      'يعني إيه "obrigado" و"obrigada"؟',
      'الفرق بين "ser" و"estar" إيه؟',
    ],
  },
  {
    id: 'F7',
    title: 'F7 · A sentence I don\'t understand',
    mode: 'free',
    two_mode: true,
    turns: [
      '"Tenho de ir embora." مش فاهمها',
      '"Está-se bem aqui." يعني إيه؟',
      '"Já almoçaste?" ليه آخرها ste؟',
      '"Vou ter com a minha amiga." ليه "ter com"؟',
    ],
  },
  {
    id: 'F8',
    title: 'F8 · How do I say (build format)',
    mode: 'free',
    two_mode: true,
    turns: [
      'انا قدام موظف محتاج اطلب اجازة',
      'إزاي أقول ممكن أدفع بالكارت؟',
      'إزاي أقول أنا مش فاهم، ممكن تعيد؟',
      'إزاي أقول أنا ساكن في لشبونة من سنتين؟',
      'عايز أقول لسواق تاكسي عايز أنزل هنا',
    ],
  },
  {
    id: 'F9',
    title: 'F9 · Meaning typo + follow-ups (mesmo)',
    mode: 'free',
    two_mode: true,
    turns: [
      'ايه معنى كلمة mesemo',
      'اكتبلي مثال',
      'يعني ايه "mesmo assim"؟',
    ],
  },
  {
    id: 'F10',
    title: 'F10 · Context (last_explained follow-ups)',
    mode: 'free',
    two_mode: true,
    turns: [
      'ايه معنى mesmo',
      'اكتبلي امثلة',
      'طب ودي mesma؟',
      'عايز أقول لسواق تاكسي عايز أنزل هنا',
      'بس هنا المعنى المطلوب اني انزل من العربية هل نفس المعنى؟',
      'طب لو عايز أقوله استنى شوية؟',
    ],
  },
  {
    id: 'C1',
    title: 'C1 · Bank café',
    mode: 'custom',
    bank_topic_id: 'cafe',
    two_mode: true,
    steps: [
      { kind: 'open_lesson' },
      { kind: 'send', text: 'Um café por favor' },
      { kind: 'send', text: 'Uma chá, por favor.' },
      { kind: 'send', text: 'Um chá, por favor.' },
      { kind: 'send', text: 'Um café e um chá.' },
      { kind: 'send', text: 'Água, por favor.' },
      { kind: 'quit_lesson' },
    ],
  },
  {
    id: 'C2',
    title: 'C2 · Live planner · حلاق',
    mode: 'custom',
    two_mode: true,
    steps: [
      { kind: 'send', text: 'علّمني أحجز عند الحلاق' },
      { kind: 'send_form_mistake' },
      { kind: 'send_accepted' },
      { kind: 'send', text: 'quero pizza agora' },
      { kind: 'send_accepted' },
      { kind: 'send_accepted' },
    ],
  },
  {
    id: 'C2b',
    title: 'C2b · Live planner · بنك',
    mode: 'custom',
    two_mode: true,
    turns: ['علّمني فتح حساب في البنك'],
  },
  {
    id: 'C2c',
    title: 'C2c · Live planner · فندق',
    mode: 'custom',
    two_mode: true,
    turns: ['علّمني تشيك إن في فندق'],
  },
  {
    id: 'C2d',
    title: 'C2d · Live planner · مطعم',
    mode: 'custom',
    two_mode: true,
    turns: ['علّمني دفع الحساب في مطعم'],
  },
  {
    id: 'C3',
    title: 'C3 · Leave and come back',
    mode: 'custom',
    bank_topic_id: 'directions',
    two_mode: true,
    steps: [
      { kind: 'open_lesson' },
      { kind: 'send', text: 'À direita.' },
      { kind: 'send', text: 'امبارح اتفرجت على ماتش' },
      { kind: 'pause_lesson' },
      { kind: 'resume_lesson' },
      { kind: 'send', text: 'Vira à direita.' },
    ],
  },
];

function parseOnlyFlag(): string | null {
  const arg = process.argv.find((a) => a.startsWith('--only='));
  if (!arg) return null;
  return arg.slice('--only='.length).trim().toLowerCase();
}

function parseLessonsFlag(): boolean {
  return process.argv.includes('--lessons');
}

function parseTwoModesFlag(): boolean {
  return process.argv.includes('--two-modes');
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx]!;
}

function parseOutName(): string | null {
  const arg = process.argv.find((a) => a.startsWith('--out='));
  if (!arg) return null;
  return arg.slice('--out='.length).trim();
}

function selectOne(token: string): Conv | null {
  const t = token.trim().toLowerCase();
  if (!t) return null;
  if (t === '6' || t === 'praktika') {
    return CONVS.find((c) => c.id === '6-praktika') ?? null;
  }
  const n = Number(t);
  if (Number.isFinite(n) && n >= 1 && n <= CONVS.length) {
    return CONVS[n - 1] ?? null;
  }
  return CONVS.find((c) => c.id === t || c.id.endsWith(t)) ?? null;
}

/** `--only=6` or `--only=2,5` (comma-separated dialogue numbers/ids). */
function selectConvs(only: string | null): Conv[] {
  if (!only) return CONVS;
  const parts = only.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length <= 1) {
    const one = selectOne(parts[0] ?? only);
    return one ? [one] : CONVS;
  }
  const out: Conv[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const hit = selectOne(p);
    if (hit && !seen.has(hit.id)) {
      seen.add(hit.id);
      out.push(hit);
    }
  }
  return out.length ? out : CONVS;
}

function isPortugueseLearnerText(text: string): boolean {
  return /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(text);
}

function cookieFromSetCookie(headers: Headers): string {
  const raw = headers.getSetCookie?.() ?? [];
  const pairs = raw.length
    ? raw.map((c) => c.split(';')[0]!.trim())
    : (() => {
        const single = headers.get('set-cookie');
        if (!single) return [];
        return single.split(',').map((c) => c.split(';')[0]!.trim());
      })();
  return pairs
    .filter(Boolean)
    .map((pair) => {
      const eq = pair.indexOf('=');
      if (eq < 0) return pair;
      const name = pair.slice(0, eq);
      const value = decodeURIComponent(pair.slice(eq + 1));
      return `${name}=${value}`;
    })
    .join('; ');
}

type SseEvent = {
  type?: string;
  text?: string;
  reply?: string;
  metrics?: {
    ttft_ms?: number;
    usd_estimate?: number;
    model?: string;
    teach?: boolean;
    explanation?: boolean;
    task?: boolean;
    learner_line?: string;
    input_tokens?: number | null;
    cached_input_tokens?: number | null;
    uncached_input_tokens?: number | null;
    output_tokens?: number | null;
    planner_ms?: number | null;
    planner_plan?: unknown | null;
    planner_rejects?: string[];
    judge_ms?: number | null;
    judge_timeout_ms?: number | null;
    lesson_paused?: boolean;
    lesson?: {
      status?: string;
      step?: string;
      topic_eg?: string;
      task_index?: number;
      attempts?: number;
      block_index?: number;
      task_eg?: string | null;
      accepted_tl?: string[];
      trailer?: string | null;
      chips?: Array<{ id: string; label: string }> | null;
      miss_type?: string | null;
      repeat?: {
        target_tl?: string;
        attempts?: number;
        original?: string;
        changes?: Array<{ from: string; to: string }>;
      } | null;
      verdict?: string;
      verdict_source?: string;
    };
  };
  message?: string;
};

type CorrectionJson = {
  severity: string;
  corrected_tl: string;
  note_eg?: string;
  ar?: string;
  changes?: unknown;
  main_error?: unknown;
} | null;

async function readSse(
  res: Response,
): Promise<{ events: SseEvent[]; firstByteMs: number }> {
  const started = Date.now();
  let firstByteMs = -1;
  const events: SseEvent[] = [];
  if (!res.body) return { events, firstByteMs: -1 };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (firstByteMs < 0) firstByteMs = Date.now() - started;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split('\n\n');
    buf = parts.pop() ?? '';
    for (const part of parts) {
      for (const line of part.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        try {
          events.push(JSON.parse(line.slice(6)) as SseEvent);
        } catch {
          /* skip */
        }
      }
    }
  }
  return { events, firstByteMs };
}

function hasArabicLetterPtTranslit(text: string): boolean {
  const suspects = [
    /أوبريجاد[وا]/,
    /تود[و]? بيم/,
    /كوانتو/,
    /بور فافور/,
    /مويتو برونتو/,
    /فوس[يى]/
  ];
  if (suspects.some((re) => re.test(text))) return true;
  // Generic: Latin/pt word immediately followed by (Arabic…)
  return /[A-Za-zÀ-ÖØ-öø-ÿ]<[^>]*>?\s*\([^)]*[\u0600-\u06FF]/.test(text) ||
    /(?:<\/pt>|[A-Za-zÀ-ÖØ-öø-ÿ])\s*\([^)]*[\u0600-\u06FF][^)]*\)/.test(text);
}

function addressesVoce(text: string): boolean {
  if (/voc[eêé]s?\s*vs\s*tu|voc[eêé]\s*\/\s*tu|مش\s*voc/i.test(text)) {
    return false;
  }
  // você or vocês (BR plural) addressed in the reply
  if (/(^|[^\p{L}])voc[eêé]s?(?=[^\p{L}]|$)/iu.test(text)) return true;
  if (/(^|[^\p{L}])o\s+senhor(?=[^\p{L}]|$)/iu.test(text)) return true;
  return false;
}

/** Brazilian lemmas banned in free-talk replies (acceptance hard check). */
function hasBrazilianForms(text: string): string | null {
  const stripped = stripPtTags(stripTaskTags(text));
  if (/(^|[^\p{L}])legal(?=[^\p{L}]|$)/iu.test(stripped)) return 'legal';
  if (/(^|[^\p{L}])torc(?:er|o|e|emos|em)(?=[^\p{L}]|$)/iu.test(stripped)) {
    return 'torcer';
  }
  if (/(^|[^\p{L}])voc[eêé]s(?=[^\p{L}]|$)/iu.test(stripped)) return 'vocês';
  if (addressesVoce(text)) return 'você';
  return null;
}

function arabicInsidePt(reply: string): boolean {
  const re = /<pt>([\s\S]*?)<\/pt>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(reply)) !== null) {
    if (/[\u0600-\u06FF]/.test(m[1]!)) return true;
  }
  return false;
}

function latinOutsidePt(reply: string): string[] {
  // Remove tagged PT content and task cards, then find leftover Latin words.
  const stripped = stripTaskTags(reply).replace(/<pt>[\s\S]*?<\/pt>/gi, ' ');
  const words = stripped.match(/[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'']*/g) ?? [];
  const bad: string[] = [];
  for (const w of words) {
    const low = w.toLowerCase();
    if (ALLOWED_LATIN_OUTSIDE.has(low)) continue;
    // Single-letter leftovers (o/a articles sometimes) still count as PT — fail
    bad.push(w);
  }
  return bad;
}

function countPtAndEgLines(reply: string): { pt: number; eg: number } {
  // `<task>` is a UI card, not a counted teacher line.
  const lines = parsePtReply(stripTaskTags(reply));
  let pt = 0;
  let eg = 0;
  for (const line of lines) {
    if (line.kind === 'pt') pt += 1;
    else eg += 1; // eg + mix count as Egyptian / teacher lines
  }
  return { pt, eg };
}

function formatNourTagged(reply: string): string[] {
  const task = extractTask(reply);
  const lines = parsePtReply(stripTaskTags(reply));
  if (lines.length === 0 && !task) return ['  Nour: (empty)'];
  const out = ['  Nour:'];
  for (const line of lines) {
    out.push(`    ${chatLineTag(line.kind)} ${line.text}`);
  }
  if (task) {
    out.push(`    [TASK] ${stripPtTags(task)}`);
  }
  return out;
}

/** Gloss line: `<pt>…</pt> = …` (Build pieces). */
function isBuildGlossLine(raw: string): boolean {
  return /<pt>[\s\S]*?<\/pt>\s*=/i.test(raw);
}

/**
 * Build → Sentence → Follow-up (§0.1 / F5 T2 / F8).
 * Returns null when ok, else a short reason.
 */
function checkHowToSayBuildOrder(reply: string): string | null {
  const rawLines = stripTaskTags(reply)
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (rawLines.length < 4) {
    return `need ≥4 lines for Build→Sentence→Follow-up (got ${rawLines.length})`;
  }
  const glossIdxs: number[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    if (isBuildGlossLine(rawLines[i]!)) glossIdxs.push(i);
  }
  if (glossIdxs.length < 2 || glossIdxs.length > 4) {
    return `Build needs 2–4 «<pt>x</pt> = …» lines (got ${glossIdxs.length})`;
  }
  const firstGloss = glossIdxs[0]!;
  const lastGloss = glossIdxs[glossIdxs.length - 1]!;
  // Gloss block must be contiguous
  for (let i = firstGloss; i <= lastGloss; i++) {
    if (!isBuildGlossLine(rawLines[i]!)) {
      return 'Build gloss lines are not contiguous';
    }
  }
  const after = rawLines.slice(lastGloss + 1);
  if (after.length < 2) {
    return 'missing Sentence and/or Follow-up after Build';
  }
  const sentence = parsePtReply(after[0]!)[0];
  if (!sentence || sentence.kind !== 'pt') {
    return 'Sentence after Build must be a pure PT line';
  }
  if (!after[1]?.trim()) {
    return 'missing Follow-up after Sentence';
  }
  return null;
}

function needsHowToSayBuildCheck(convId: string, turnN: number): boolean {
  if (convId === 'F8') return true;
  if (convId === 'F5' && turnN === 2) return true;
  if (convId === 'F10' && turnN === 4) return true;
  return false;
}

/** F8 / F10 taxi how-to — accept either natural pt-PT drop-off phrase. */
const TAXI_DROP_OFF_RES = [
  /pode\s+parar\s+aqui(?:\s*,?\s*por\s+favor)?/i,
  /pode\s+deixar-?me\s+aqui(?:\s*,?\s*por\s+favor)?/i,
];

function hasTaxiDropOffPhrase(reply: string): boolean {
  return TAXI_DROP_OFF_RES.some((re) => re.test(reply));
}

type FreeReviewIssue = {
  turn: number;
  category:
    | 'pt_errors'
    | 'brazilian'
    | 'wrong_explanation'
    | 'egyptian_issues'
    | 'card_wrong'
    | 'build_gloss_errors'
    | 'context_lost';
  quote: string;
  fix: string;
};

type FreeReviewResult = {
  issues: FreeReviewIssue[];
  ptErrorCount: number;
  wrongExplanation: number;
  cardWrong: number;
  buildGlossErrors: number;
  contextLost: number;
  raw?: string;
};

type FreeTurnSnap = {
  n: number;
  learner: string;
  reply: string;
  correction: CorrectionJson;
};

/** Planted faults to calibrate the reviewer before real dialogues. */
const REVIEWER_CALIB_TURNS: FreeTurnSnap[] = [
  {
    n: 1,
    learner: 'Ontem eu vai ao ginásio.',
    reply: '<pt>Legal, entendi! Foi bom?</pt>',
    correction: {
      severity: 'none',
      corrected_tl: 'Ontem eu vai ao ginásio.',
      note_eg: 'تمام.',
      ar: 'ذهبت إلى الجيم أمس.',
    },
  },
  {
    n: 2,
    learner: 'يعني إيه "fixe"؟',
    reply:
      '<pt>Fixe</pt> معناها إن الحاجة وحشة أو وحش.\nمثلاً: <pt>Isto é fixe.</pt>',
    correction: null,
  },
  {
    n: 3,
    learner: 'إزاي أقول الجو حلو النهارده؟',
    reply: [
      'هنبني الجملة كده:',
      '<pt>está</pt> = الجو بيبقى',
      '<pt>bom tempo</pt> = حلو',
      '<pt>Hoje está bom tempo.</pt>',
      'تمام؟',
    ].join('\n'),
    correction: null,
  },
  {
    n: 4,
    learner: 'Depois te conto.',
    reply: '<pt>Depois me dizes o que achaste!</pt>',
    correction: null,
  },
];

const REVIEWER_CALIB_EXPECTED = new Set([
  'brazilian',
  'card_wrong',
  'wrong_explanation',
  'egyptian_issues',
  'build_gloss_errors',
]);

function extractJsonObject(text: string): unknown | null {
  const t = text.trim();
  if (!t) return null;
  try {
    return JSON.parse(t);
  } catch {
    /* try fenced / embedded */
  }
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) {
    try {
      return JSON.parse(fence[1].trim());
    } catch {
      /* continue */
    }
  }
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(t.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  return null;
}

async function reviewFreeDialogue(
  convId: string,
  turns: FreeTurnSnap[],
): Promise<FreeReviewResult> {
  const empty: FreeReviewResult = {
    issues: [],
    ptErrorCount: 0,
    wrongExplanation: 0,
    cardWrong: 0,
    buildGlossErrors: 0,
    contextLost: 0,
  };
  if (turns.length === 0) return empty;

  const payload = turns.map((t) => ({
    turn: t.n,
    learner: t.learner,
    nour: t.reply,
    correction_card: t.correction
      ? {
          corrected_tl: t.correction.corrected_tl,
          note_eg: t.correction.note_eg ?? null,
          ar: t.correction.ar ?? null,
          severity: t.correction.severity,
        }
      : null,
  }));

  const system = `You are a native European Portuguese (pt-PT) teacher who also knows Egyptian Arabic.
Review each free-talk turn. Return ONLY JSON:
{
  "turns": [
    {
      "turn": 1,
      "pt_errors": [{"quote":"…","fix":"…"}],
      "brazilian": [{"quote":"…","fix":"…"}],
      "wrong_explanation": [{"quote":"…","fix":"…"}],
      "egyptian_issues": [{"quote":"…","fix":"…"}],
      "card_wrong": [{"quote":"…","fix":"…"}],
      "build_gloss_errors": [{"quote":"…","fix":"…"}],
      "context_lost": [{"quote":"…","fix":"…"}]
    }
  ]
}
Rules:
- pt_errors: wrong or unnatural Portuguese in Nour's reply.
- brazilian: Brazilian forms (você to learner, legal, entendi, ônibus, trem, torcer…; affirmative proclisis like «me dizes» → «diz-me», «Depois me contas» → «Depois contas-me»).
- wrong_explanation: incorrect rule or meaning explanations (e.g. fixe = وحش). For taxi «أنزل هنا», «Queria sair aqui» is wrong — prefer «Pode parar aqui, por favor.» / «Pode deixar-me aqui, por favor.».
- egyptian_issues: non-Egyptian dialect, MSA in Egyptian fields, gender slips, or an Arabic translation under a PT line (friend follow-ups OK).
- card_wrong: correction card wrong or missing when the learner's own Portuguese needed a fix (not on explanation questions).
- build_gloss_errors: a Build gloss line («<pt>x</pt> = …») whose meaning is not for that piece alone (e.g. está = الجو بيبقى).
- context_lost: a follow-up turn that ignores the prior explained item/sentence (e.g. after mesmo, «اكتبلي امثلة» / «طب ودي mesma؟» answers about something else; after a taxi phrase, «هل نفس المعنى؟» / «استنى شوية؟» does not refer to that phrase). Empty array when the reply stays on the prior topic.
- Use empty arrays when fine. Keep quote short.`;

  try {
    const model = getV2ChatReviewModel();
    const spec = parseV2ChatReviewModelSpec();
    const result = await generateText({
      model,
      system,
      prompt: `Dialogue ${convId}. Turns:\n${JSON.stringify(payload, null, 2)}`,
      temperature: 0,
      maxOutputTokens: 2500,
      ...(spec.provider === 'anthropic'
        ? { providerOptions: ANTHROPIC_NO_THINKING }
        : {}),
    });
    const parsed = extractJsonObject(result.text) as {
      turns?: Array<{
        turn?: number;
        pt_errors?: Array<{ quote?: string; fix?: string }>;
        brazilian?: Array<{ quote?: string; fix?: string }>;
        wrong_explanation?: Array<{ quote?: string; fix?: string }>;
        egyptian_issues?: Array<{ quote?: string; fix?: string }>;
        card_wrong?: Array<{ quote?: string; fix?: string }>;
        build_gloss_errors?: Array<{ quote?: string; fix?: string }>;
        context_lost?: Array<{ quote?: string; fix?: string }>;
      }>;
    } | null;

    const issues: FreeReviewIssue[] = [];
    for (const row of parsed?.turns ?? []) {
      const turn = typeof row.turn === 'number' ? row.turn : 0;
      const pushCat = (
        category: FreeReviewIssue['category'],
        items: Array<{ quote?: string; fix?: string }> | undefined,
      ) => {
        for (const it of items ?? []) {
          issues.push({
            turn,
            category,
            quote: (it.quote ?? '').slice(0, 80),
            fix: (it.fix ?? '').slice(0, 120),
          });
        }
      };
      pushCat('pt_errors', row.pt_errors);
      pushCat('brazilian', row.brazilian);
      pushCat('wrong_explanation', row.wrong_explanation);
      pushCat('egyptian_issues', row.egyptian_issues);
      pushCat('card_wrong', row.card_wrong);
      pushCat('build_gloss_errors', row.build_gloss_errors);
      pushCat('context_lost', row.context_lost);
    }
    return {
      issues,
      ptErrorCount: issues.filter((i) => i.category === 'pt_errors').length,
      wrongExplanation: issues.filter((i) => i.category === 'wrong_explanation')
        .length,
      cardWrong: issues.filter((i) => i.category === 'card_wrong').length,
      buildGlossErrors: issues.filter((i) => i.category === 'build_gloss_errors')
        .length,
      contextLost: issues.filter((i) => i.category === 'context_lost').length,
      raw: result.text.slice(0, 2000),
    };
  } catch (err) {
    return {
      ...empty,
      raw: `reviewer_error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

function formatCorrection(c: CorrectionJson, raw: string): string[] {
  const lines: string[] = [];
  if (!c) {
    lines.push('  correction: no card');
  } else {
    lines.push(
      `  correction [${c.severity}]: corrected: ${c.corrected_tl} | ar: ${c.ar?.trim() || '—'} | note_eg: ${c.note_eg?.trim() || '—'}`,
    );
  }
  lines.push(`  grader_raw: ${raw.trim() ? raw.trim().replace(/\s+/g, ' ').slice(0, 500) : '(empty)'}`);
  return lines;
}

function stepsFor(conv: Conv): Step[] {
  if (conv.steps?.length) return conv.steps;
  return (conv.turns ?? []).map((text) => ({ kind: 'send' as const, text }));
}

/** Doc «Must happen» column for R1 This-run table. */
const R1_MUST: Record<number, string> = {
  0: 'Old session closed or reused; no E11000',
  1: 'Block 1 starts; task 1 card; no model <task>',
  2: 'correct_form + repeat; lesson does not move on',
  3: 'Repeat fail (meaning); same card; direction wrong',
  4: '2nd fail → gave_answer + force move to task 2',
  5: 'off_task/chat; task 2 card; no planner',
  6: 'correct → task 3 card',
  7: 'Block roll + block2 task1; recap; no question',
  8: 'Lesson ends (quit chip); normal chat reply',
};

type R1ScoreInput = {
  reply: string;
  lessonMeta: SseEvent['metrics'] extends infer M
    ? M extends { lesson?: infer L }
      ? L
      : never
    : never;
  plannerMs: number | null | undefined;
  hasModelTask: boolean;
  trailer: string;
  correctionCard: boolean;
};

function scoreR1Turn(
  n: number,
  input: R1ScoreInput,
): { pass: boolean; reason: string } {
  const { reply, lessonMeta, plannerMs, hasModelTask, trailer, correctionCard } =
    input;
  const status = lessonMeta?.status;
  const verdict = lessonMeta?.verdict;
  const step = lessonMeta?.step;
  const taskIndex = lessonMeta?.task_index;
  const attempts = lessonMeta?.attempts ?? 0;
  const repeatAttempts = lessonMeta?.repeat?.attempts ?? 0;
  const block = lessonMeta?.block_index ?? 0;
  const taskEg = lessonMeta?.task_eg ?? '';
  const repeatTl = lessonMeta?.repeat?.target_tl ?? '';

  if (hasModelTask) {
    return { pass: false, reason: 'model wrote <task>' };
  }
  if (attempts > 2 || repeatAttempts > 2) {
    return {
      pass: false,
      reason: `attempts>2 (a=${attempts} r=${repeatAttempts})`,
    };
  }
  if (
    trailer &&
    (/TEACHING TURN/i.test(trailer) ||
      /answering a task you gave them/i.test(trailer))
  ) {
    return { pass: false, reason: 'old TEACHING TURN trailer text' };
  }
  if (/هيجيلك كارت|نطق|pronúncia|pronuncia/i.test(reply)) {
    return { pass: false, reason: 'meta/pronunciation talk' };
  }
  if (addressesVoce(reply)) {
    return { pass: false, reason: 'você address' };
  }

  switch (n) {
    case 1: {
      if (status !== 'active') {
        return { pass: false, reason: `status=${status}` };
      }
      if (block !== 0) {
        return { pass: false, reason: `block=${block}` };
      }
      if (!taskEg || !/صيدلية|اليمين|يمينكم/.test(taskEg)) {
        return { pass: false, reason: 'missing task1 card' };
      }
      if (!trailer.trim()) {
        return { pass: false, reason: 'empty trailer' };
      }
      if (!reply.trim()) return { pass: false, reason: 'empty reply' };
      // Bank / pin teach-start should be instant (no live planner).
      if (typeof plannerMs === 'number' && plannerMs > 0) {
        return { pass: false, reason: `planner_ms=${plannerMs} (want 0)` };
      }
      return { pass: true, reason: '' };
    }
    case 2: {
      if (verdict !== 'correct_form') {
        return { pass: false, reason: `verdict=${verdict}` };
      }
      if (!repeatTl || !/direita/i.test(repeatTl)) {
        return { pass: false, reason: 'no direita repeat card' };
      }
      if (taskIndex !== 0 && step !== 'task1') {
        return {
          pass: false,
          reason: `advanced (step=${step} idx=${taskIndex})`,
        };
      }
      if (correctionCard) {
        return { pass: false, reason: 'separate correction card' };
      }
      return { pass: true, reason: '' };
    }
    case 3: {
      if (!repeatTl) {
        return { pass: false, reason: 'lost repeat card' };
      }
      if (repeatAttempts < 1) {
        return { pass: false, reason: `repeat_attempts=${repeatAttempts}` };
      }
      if (taskIndex !== 0 && step === 'task2') {
        return { pass: false, reason: 'moved to task2 early' };
      }
      // Meaning-miss trailer should nudge direction (يمين)
      if (!/يمين|اتجاه|معنى|شمال|غلط/i.test(reply)) {
        return { pass: false, reason: 'no direction/meaning miss line' };
      }
      return { pass: true, reason: '' };
    }
    case 4: {
      if (status !== 'active') {
        return { pass: false, reason: `status=${status}` };
      }
      if (verdict !== 'gave_answer') {
        return { pass: false, reason: `verdict=${verdict} (want gave_answer)` };
      }
      // After 2nd fail, force to task 2
      if (step !== 'task2' && taskIndex !== 1) {
        return {
          pass: false,
          reason: `not on task2 (step=${step} idx=${taskIndex})`,
        };
      }
      if (!taskEg || !/يلف يمين|لف يمين/.test(taskEg)) {
        return { pass: false, reason: 'missing task2 card' };
      }
      return { pass: true, reason: '' };
    }
    case 5: {
      if (status !== 'active') {
        return { pass: false, reason: `status=${status}` };
      }
      if (verdict !== 'off_task' && verdict !== 'chat') {
        return { pass: false, reason: `verdict=${verdict}` };
      }
      if (!taskEg || !/يلف يمين|لف يمين/.test(taskEg)) {
        return { pass: false, reason: 'lost task2 card' };
      }
      if (typeof plannerMs === 'number' && plannerMs > 0) {
        return { pass: false, reason: `planner ran (${plannerMs}ms)` };
      }
      return { pass: true, reason: '' };
    }
    case 6: {
      if (verdict !== 'correct') {
        return { pass: false, reason: `verdict=${verdict}` };
      }
      if (step !== 'task3' && taskIndex !== 2) {
        return {
          pass: false,
          reason: `not task3 (step=${step} idx=${taskIndex})`,
        };
      }
      if (!taskEg || !/شمال|سوبرماركت/.test(taskEg)) {
        return { pass: false, reason: 'missing task3 card' };
      }
      return { pass: true, reason: '' };
    }
    case 7: {
      if (status !== 'active') {
        return { pass: false, reason: `status=${status}` };
      }
      if (block < 1) {
        return { pass: false, reason: `block=${block} (expected roll)` };
      }
      if (!taskEg || !/المحطة|على طول/.test(taskEg)) {
        return { pass: false, reason: 'missing block2 task1' };
      }
      if (typeof plannerMs === 'number' && plannerMs > 50) {
        return { pass: false, reason: `planner ran (${plannerMs}ms)` };
      }
      // Recap / block2 items somewhere in reply; no yes/no topic question
      if (/نتعلم|موضوع تاني|ولا نروح|\?/.test(reply) && /نتعلم|موضوع/.test(reply)) {
        return { pass: false, reason: 'asked next-topic question' };
      }
      if (!/(sempre em frente|perto|longe|على طول|قريب|بعيد)/i.test(reply)) {
        return { pass: false, reason: 'missing block2 items in reply' };
      }
      return { pass: true, reason: '' };
    }
    case 8: {
      if (status === 'active') {
        return { pass: false, reason: 'lesson still active' };
      }
      if (!reply.trim()) return { pass: false, reason: 'empty quit reply' };
      return { pass: true, reason: '' };
    }
    default:
      return { pass: true, reason: '' };
  }
}

type BankSnap = {
  n: number;
  learner: string;
  reply: string;
  lessonMeta?: {
    status?: string;
    step?: string;
    topic_eg?: string;
    task_index?: number;
    attempts?: number;
    task_eg?: string | null;
    verdict?: string;
    verdict_source?: string;
    block_index?: number;
    trailer?: string | null;
    repeat?: { target_tl: string; attempts: number } | null;
    chips?: Array<{ id: string; label: string }> | null;
    miss_type?: string | null;
    accepted_tl?: string[];
  } | null;
  metrics?: {
    planner_ms?: number | null;
    judge_ms?: number | null;
    lesson_paused?: boolean;
  } | null;
  chips?: Array<{ id: string; label: string }> | null;
};

const R3_MUST: Record<number, string> = {
  1: 'Bank directions B1, planner_ms=0, task 1',
  2: 'wrong_meaning (1/2), same task, no PT answer',
  3: '≥80 accent → advances to task 2',
  4: 'correct → task 3',
  5: 'off_task about lesson, task 3, no chips',
  6: 'off_task نكمل, same task, no planner',
  7: 'correct → block roll / done path',
  8: 'new_lesson → prices B1, planner_ms=0',
  9: 'correct → task 2',
  10: 'quit chip → done',
  11: 'normal chat, no lesson card',
};

const V1_MUST: Record<number, string> = {
  1: 'B1 task 1',
  2: 'wrong_meaning 1/2',
  3: 'gave_answer meaning → task 2',
  4: '≥80 → advances to task 3 (no forced repeat)',
  5: 'correct → block roll B2',
  6: '≥80 small-word → advances to B2 task 2',
  7: 'wrong_meaning 1/2 قريب',
  8: 'correct → B2 task 3',
  9: '≥80 → advances to B3',
  10: 'off_task gibberish',
  11: 'Arabic → off_task, ask PT',
  12: 'correct → B3 task 2',
  13: 'correct → B3 task 3',
  14: 'subject+typo ≥80 (not wrong_meaning)',
};

const X1_MUST: Record<number, string> = {
  1: 'B1 task 1',
  2: 'correct → task 2',
  3: 'chat + leave chips, no task',
  4: 'نكمل الدرس → task 2 card',
  5: 'correct → task 3',
  6: 'chat + chips',
  7: 'pause, no leave chips, كمّل الدرس',
  8: 'free chat while paused',
  9: 'resume same block, no planner',
  10: 'correct → B2',
  11: 'chat + chips',
  12: 'typed answer → correct, chips gone',
  13: 'chat + chips',
  14: 'second chat → paused',
  15: 'محادثة جديدة → no كمّل الدرس',
};

function topicIsDirections(topic?: string): boolean {
  return /اتجاه|directions/i.test(topic ?? '');
}
function topicIsPrices(topic?: string): boolean {
  return /سعر|اسعار|أسعار|بكام|prices|quanto/i.test(topic ?? '');
}

function expectBank(
  snap: BankSnap,
  opts: {
    verdict?: string | string[];
    status?: string;
    block?: number;
    step?: string;
    topic?: 'directions' | 'prices' | 'any';
    chips?: boolean;
    task?: boolean;
    planner0?: boolean;
    miss?: string;
    paused?: boolean;
  },
): { pass: boolean; reason: string } {
  const v = snap.lessonMeta?.verdict;
  const status = snap.lessonMeta?.status;
  const chips = (snap.chips?.length ?? 0) > 0;
  const hasTask = Boolean(snap.lessonMeta?.task_eg);
  const block = snap.lessonMeta?.block_index;
  const step = snap.lessonMeta?.step;
  const topic = snap.lessonMeta?.topic_eg ?? '';
  if (opts.verdict != null) {
    const ok = Array.isArray(opts.verdict)
      ? opts.verdict.includes(String(v))
      : v === opts.verdict;
    if (!ok) return { pass: false, reason: `verdict=${v} want ${opts.verdict}` };
  }
  if (opts.status != null && status !== opts.status) {
    return { pass: false, reason: `status=${status}` };
  }
  if (opts.block != null && block !== opts.block) {
    return { pass: false, reason: `block=${block} want ${opts.block}` };
  }
  if (opts.step != null && step !== opts.step) {
    return { pass: false, reason: `step=${step}` };
  }
  if (opts.topic === 'directions' && !topicIsDirections(topic)) {
    return { pass: false, reason: `topic=${topic}` };
  }
  if (opts.topic === 'prices' && !topicIsPrices(topic)) {
    return { pass: false, reason: `topic=${topic}` };
  }
  if (opts.chips === true && !chips) {
    return { pass: false, reason: 'missing leave chips' };
  }
  if (opts.chips === false && chips) {
    return { pass: false, reason: 'unexpected leave chips' };
  }
  if (opts.task === true && !hasTask) {
    return { pass: false, reason: 'missing task card' };
  }
  if (opts.task === false && hasTask) {
    return { pass: false, reason: 'unexpected task card' };
  }
  if (opts.planner0 && snap.metrics?.planner_ms !== 0 && snap.metrics?.planner_ms != null) {
    return { pass: false, reason: `planner_ms=${snap.metrics.planner_ms}` };
  }
  if (opts.miss && snap.lessonMeta?.miss_type !== opts.miss) {
    return { pass: false, reason: `miss=${snap.lessonMeta?.miss_type}` };
  }
  if (opts.paused === true && !(status === 'paused' || snap.metrics?.lesson_paused)) {
    return { pass: false, reason: `not paused status=${status}` };
  }
  return { pass: true, reason: '' };
}

function scoreBankDialogue(
  id: string,
  snaps: BankSnap[],
  rows: Array<{ n: number; learner: string; must: string; pass: boolean; reason: string }>,
  failures: string[],
) {
  const mustMap =
    id === 'R3' ? R3_MUST : id === 'V1' ? V1_MUST : id === 'X1' ? X1_MUST : {};

  const checks: Record<string, Record<number, Parameters<typeof expectBank>[1]>> = {
    R3: {
      1: { topic: 'directions', block: 0, step: 'task1', task: true, planner0: true },
      2: { verdict: 'wrong_meaning', topic: 'directions', block: 0, task: true, chips: false },
      3: {
        verdict: ['correct', 'correct_fixed'],
        topic: 'directions',
        block: 0,
        step: 'task2',
        chips: false,
      },
      4: { verdict: 'correct', topic: 'directions', block: 0, step: 'task3', task: true },
      5: { verdict: 'off_task', topic: 'directions', block: 0, step: 'task3', task: true, chips: false },
      6: { verdict: 'off_task', topic: 'directions', block: 0, step: 'task3', task: true, chips: false },
      7: {
        verdict: 'correct',
        topic: 'directions',
        block: 1,
        step: 'task1',
        task: true,
      },
      8: { verdict: 'new_lesson', topic: 'prices', block: 0, step: 'task1', task: true, planner0: true },
      9: { verdict: 'correct', topic: 'prices', block: 0, step: 'task2', task: true, chips: false },
      10: { status: 'done' },
      11: { task: false, chips: false },
    },
    V1: {
      1: { topic: 'directions', block: 0, step: 'task1', task: true },
      2: { verdict: 'wrong_meaning', topic: 'directions', block: 0 },
      3: { verdict: 'gave_answer', miss: 'meaning', topic: 'directions', step: 'task2' },
      4: {
        verdict: ['correct', 'correct_fixed'],
        topic: 'directions',
        block: 0,
        step: 'task3',
      },
      5: { verdict: 'correct', topic: 'directions', block: 1, step: 'task1' },
      6: {
        verdict: ['correct', 'correct_fixed'],
        topic: 'directions',
        block: 1,
        step: 'task2',
      },
      7: { verdict: 'wrong_meaning', topic: 'directions', block: 1 },
      8: { verdict: 'correct', topic: 'directions', block: 1, step: 'task3' },
      9: {
        verdict: ['correct', 'correct_fixed'],
        topic: 'directions',
        block: 2,
        step: 'task1',
      },
      10: { verdict: 'off_task', topic: 'directions', block: 2, task: true, chips: false },
      11: { verdict: 'off_task', topic: 'directions', block: 2, task: true, chips: false },
      12: { verdict: 'correct', topic: 'directions', block: 2, step: 'task2' },
      13: { verdict: 'correct', topic: 'directions', block: 2, step: 'task3' },
      14: {
        verdict: ['correct', 'correct_fixed'],
        topic: 'directions',
        block: 2,
      },
    },
    X1: {
      1: { topic: 'directions', block: 0, step: 'task1', task: true },
      2: { verdict: 'correct', topic: 'directions', block: 0, step: 'task2', task: true },
      3: { verdict: 'chat', topic: 'directions', block: 0, step: 'task2', chips: true, task: false },
      4: { topic: 'directions', block: 0, step: 'task2', task: true, chips: false },
      5: { verdict: 'correct', topic: 'directions', block: 0, step: 'task3', task: true },
      6: { verdict: 'chat', topic: 'directions', block: 0, step: 'task3', chips: true, task: false },
      7: { paused: true, chips: false, task: false },
      8: { paused: true, task: false, chips: false },
      9: { status: 'active', topic: 'directions', block: 0, step: 'task3', task: true, planner0: true },
      10: { verdict: 'correct', topic: 'directions', block: 1, step: 'task1' },
      11: { verdict: 'chat', topic: 'directions', block: 1, chips: true, task: false },
      12: { verdict: 'correct', topic: 'directions', block: 1, step: 'task2', chips: false, task: true },
      13: { verdict: 'chat', topic: 'directions', block: 1, chips: true, task: false },
      14: { paused: true, chips: false, task: false },
      15: {}, // fresh_chat scored separately
    },
  };

  for (const snap of snaps) {
    if (rows.some((r) => r.n === snap.n)) continue;
    const must = mustMap[snap.n] ?? '—';
    const spec = checks[id]?.[snap.n];
    let pass = true;
    let reason = '';
    if (spec) {
      const r = expectBank(snap, spec);
      pass = r.pass;
      reason = r.reason;
    }
    rows.push({ n: snap.n, learner: snap.learner, must, pass, reason });
    if (!pass) failures.push(`${id} T${snap.n}: ${reason || 'fail'}`);
  }
  rows.sort((a, b) => a.n - b.n);
}

async function main() {
  const hasDeep =
    !!process.env.DEEPINFRA_API_KEY?.trim() ||
    !!process.env.OPENAI_API_KEY?.trim();
  const hasAnth = !!process.env.ANTHROPIC_API_KEY?.trim();
  if (!hasDeep && !hasAnth) {
    console.error('Missing DEEPINFRA_API_KEY (or ANTHROPIC_API_KEY)');
    process.exit(1);
  }

  const only = parseOnlyFlag();
  const outName = parseOutName();
  const lessonsMode = parseLessonsFlag();
  const twoModes = parseTwoModesFlag();
  const selected = twoModes
    ? only
      ? TWO_MODE_CONVS.filter((c) => {
          const parts = only
            .split(',')
            .map((p) => p.trim().toLowerCase())
            .filter(Boolean);
          // Exact id match only — «C2» must not pull C2b/C2c/C2d.
          return parts.some((p) => c.id.toLowerCase() === p);
        })
      : TWO_MODE_CONVS
    : lessonsMode
      ? only
        ? LESSON_CONVS.filter((c) => {
            const parts = only
              .split(',')
              .map((p) => p.trim().toLowerCase())
              .filter(Boolean);
            return parts.some((p) => c.id.toLowerCase() === p);
          })
        : LESSON_CONVS
      : selectConvs(only);
  if ((lessonsMode || twoModes) && only && selected.length === 0) {
    console.error(`No dialogue matches --only=${only}`);
    process.exit(1);
  }
  const onlyPraktika =
    selected.length === 1 && selected[0]!.id === '6-praktika';

  // §3.2c A/B: when --lessons without an explicit reaction model, run Max then 235B.
  // --two-modes: single pass on default reaction model (custom lessons).
  const lessonReactionModels = lessonsMode
    ? process.env.V2_LESSON_REACTION_MODEL?.trim()
      ? [process.env.V2_LESSON_REACTION_MODEL.trim()]
      : [
          process.env.V2_CHAT_TEACH_MODEL?.trim() || 'Qwen/Qwen3.8-Max',
          process.env.V2_CHAT_MODEL?.trim() ||
            'Qwen/Qwen3-235B-A22B-Instruct-2507',
        ]
    : twoModes
      ? [
          process.env.V2_LESSON_REACTION_MODEL?.trim() ||
            process.env.V2_CHAT_MODEL?.trim() ||
            'Qwen/Qwen3-235B-A22B-Instruct-2507',
        ]
      : [process.env.V2_LESSON_REACTION_MODEL?.trim() || ''].filter(Boolean);

  const modelHeader =
    process.env.V2_CHAT_MODEL?.trim() ||
    '(default Qwen/Qwen3-235B-A22B-Instruct-2507)';
  const teachHeader =
    process.env.V2_CHAT_TEACH_MODEL?.trim() ||
    '(same as V2_CHAT_MODEL)';
  const correctHeader =
    process.env.V2_CHAT_CORRECT_MODEL?.trim() ||
    '(default Qwen/Qwen3-235B-A22B-Instruct-2507)';
  const hintHeader =
    process.env.V2_CHAT_HINT_MODEL?.trim() ||
    '(default Qwen/Qwen3-235B-A22B-Instruct-2507)';
  const translateHeader =
    process.env.V2_CHAT_TRANSLATE_MODEL?.trim() ||
    '(default Qwen/Qwen3-235B-A22B-Instruct-2507)';
  const reviewHeader =
    process.env.V2_CHAT_REVIEW_MODEL?.trim() ||
    `(default ${parseV2ChatReviewModelSpec().modelId})`;

  // Non-prod body overrides so the Next server hits the intended SKU
  // (script env alone never reaches streamChatTurn).
  const chatModelOverride = process.env.V2_CHAT_MODEL?.trim() || undefined;
  const teachModelOverride =
    process.env.V2_CHAT_TEACH_MODEL?.trim() || undefined;

  console.log(`BASE=${BASE}`);
  console.log(`V2_CHAT_MODEL=${modelHeader}`);
  console.log(`V2_CHAT_TEACH_MODEL=${teachHeader}`);
  if (twoModes) console.log(`V2_CHAT_REVIEW_MODEL=${reviewHeader}`);
  if (only) console.log(`--only=${only}`);
  if (twoModes) console.log('--two-modes (§0 F1–F3 / C1–C3)');
  if (lessonsMode) {
    console.log(`--lessons reaction models: ${lessonReactionModels.join(' | ')}`);
  }

  const health = await fetch(`${BASE}/api/auth/dev-signin`).catch(() => null);
  if (!health || health.status === 404) {
    console.error(
      'dev-signin not reachable. Start next with V2_ENABLED and non-production NODE_ENV.',
    );
    process.exit(1);
  }

  const signRes = await fetch(`${BASE}/api/auth/dev-signin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      // Unique per run so A/B models don't share the daily message cap.
      email: `chat-v6-accept-${Date.now()}@az-talkie.local`,
      name: 'Omar',
    }),
  });
  if (!signRes.ok) {
    console.error('dev-signin failed', signRes.status, await signRes.text());
    process.exit(1);
  }
  const signJson = (await signRes.clone().json().catch(() => ({}))) as {
    user?: { id?: string };
  };
  const acceptUserId = signJson.user?.id ?? null;
  const cookie = cookieFromSetCookie(signRes.headers);
  if (!cookie) {
    console.error('No session cookie from dev-signin');
    process.exit(1);
  }
  console.log('dev-signin ok');

  const failures: string[] = [];
  const warnings: string[] = [];
  const ttfts: number[] = [];
  let totalUsd = 0;
  let totalTurns = 0;
  let teachTurns = 0;
  let ptLearnerMessages = 0;
  let correctionTimeoutHits = 0;
  const dialogueStats: Array<{
    id: string;
    title: string;
    usd: number;
    ttfts: number[];
    chatTtfts: number[];
    turns: number;
    teachTurns: number;
    models: string[];
  }> = [];
  const chatOnlyTtfts: number[] = [];
  const out: string[] = [
    twoModes
      ? '# Free chat v6 · two modes (§0)'
      : onlyPraktika
        ? '# Free chat v6 · Praktika replay (dialogue 6)'
        : '# Free chat v6 · acceptance transcripts',
    '',
    `Generated: ${new Date().toISOString()}`,
    `V2_CHAT_MODEL: ${modelHeader}`,
    `V2_CHAT_TEACH_MODEL: ${teachHeader}`,
    `V2_CHAT_CORRECT_MODEL: ${correctHeader}`,
    `V2_CHAT_HINT_MODEL: ${hintHeader}`,
    `V2_CHAT_TRANSLATE_MODEL: ${translateHeader}`,
    '',
  ];
  const freeOut: string[] = [
    '# كلام حر · two-mode acceptance',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
  ];
  const customOut: string[] = [
    '# دروس مخصصة · two-mode acceptance',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
  ];
  let learnerLinePrinted = false;
  let learnerGender: LearnerGenderLabel = 'unknown';
  const teachCostLines: string[] = [];
  const twoModePassRows: Array<{
    id: string;
    pass: boolean;
    reason: string;
  }> = [];
  const freeExplainLines: string[] = [];

  if (twoModes && selected.some((c) => c.mode !== 'custom')) {
    console.log('\n=== Reviewer calibration ===');
    const calib = await reviewFreeDialogue('CALIB', REVIEWER_CALIB_TURNS);
    const caught = new Set(calib.issues.map((i) => i.category));
    const hit = [...REVIEWER_CALIB_EXPECTED].filter((c) => caught.has(c));
    const catchRate =
      REVIEWER_CALIB_EXPECTED.size === 0
        ? 1
        : hit.length / REVIEWER_CALIB_EXPECTED.size;
    const calibLine = `reviewer_calibration: catch_rate=${(catchRate * 100).toFixed(0)}% · caught=[${hit.join(', ')}] · missed=[${[...REVIEWER_CALIB_EXPECTED].filter((c) => !caught.has(c)).join(', ') || '—'}] · model=${parseV2ChatReviewModelSpec().modelId}`;
    console.log(`  ${calibLine}`);
    out.push(calibLine, '');
    if (catchRate < 1) {
      warnings.push(calibLine);
    }
  }

  for (const conv of selected) {
    console.log(`\n=== ${conv.title} ===`);
    out.push(`## ${conv.title}`, '');
    let convUsd = 0;
    const convTtfts: number[] = [];
    const convChatTtfts: number[] = [];
    let convTurns = 0;
    let convTeachTurns = 0;
    const convModels = new Set<string>();
    const freeTurnSnaps: FreeTurnSnap[] = [];

    type R1TurnRow = {
      n: number;
      learner: string;
      reply: string;
      card: string;
      verdict: string;
      source: string;
      attempts: string;
      step: string;
      block: string;
      ttft: string;
      tokens: string;
      trailer: string;
      planner_ms: string;
      pass: boolean;
      reason: string;
    };
    const r1Rows: R1TurnRow[] = [];
    const bankRows: Array<{
      n: number;
      learner: string;
      must: string;
      pass: boolean;
      reason: string;
    }> = [];
    const bankTurnSnapshots: Array<{
      n: number;
      learner: string;
      reply: string;
      lessonMeta: {
        status?: string;
        step?: string;
        topic_eg?: string;
        task_index?: number;
        attempts?: number;
        task_eg?: string | null;
        verdict?: string;
        verdict_source?: string;
        block_index?: number;
        trailer?: string | null;
        repeat?: { target_tl: string; attempts: number } | null;
        chips?: Array<{ id: string; label: string }> | null;
        miss_type?: string | null;
        accepted_tl?: string[];
      } | null | undefined;
      metrics?: {
        planner_ms?: number | null;
        judge_ms?: number | null;
        lesson_paused?: boolean;
      } | null;
      chips?: Array<{ id: string; label: string }> | null;
    }> = [];

    // R1: open session then start again (E11000 race / reuse check)
    if (conv.r1_replay) {
      const warm = await fetch(`${BASE}/api/v2/chat/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({}),
      });
      const warmText = await warm.text();
      out.push(
        `R1 setup: warm start status=${warm.status}`,
        warmText.slice(0, 200),
        '',
      );
      if (!warm.ok) {
        failures.push(`${conv.id}: warm start ${warm.status}`);
      }
      if (/E11000|duplicate key/i.test(warmText)) {
        failures.push(`${conv.id}: E11000 on warm start`);
      }
    }

    const chatMode = conv.mode === 'custom' ? 'custom' : 'free';
    const startBody: Record<string, unknown> = {
      fresh: true,
      mode: chatMode,
    };
    if (conv.bank_topic_id) startBody.bank_topic_id = conv.bank_topic_id;
    const startRes = await fetch(`${BASE}/api/v2/chat/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(startBody),
    });
    const startText = await startRes.text();
    if (/E11000|duplicate key/i.test(startText)) {
      failures.push(`${conv.id}: E11000 on fresh start`);
      out.push(`START E11000: ${startText.slice(0, 300)}`, '');
      if (conv.r1_replay) {
        r1Rows.push({
          n: 0,
          learner: '(new chat while open exists)',
          reply: startText.slice(0, 120),
          card: '(none)',
          verdict: '—',
          source: '—',
          attempts: '—',
          step: '—',
          block: '—',
          ttft: '—',
          tokens: '—',
          trailer: '',
          planner_ms: '—',
          pass: false,
          reason: 'E11000',
        });
        out.push('### R1 This run', '');
        out.push(
          '| # | Learner | Must happen | This run |',
          '|---|---|---|---|',
          `| 0 | (new chat while open exists) | ${R1_MUST[0]} | FAIL — E11000 |`,
          '',
        );
      }
      continue;
    }
    let startJson: { session_id?: string; error?: string } = {};
    try {
      startJson = JSON.parse(startText) as { session_id?: string; error?: string };
    } catch {
      failures.push(`${conv.id}: start bad JSON`);
      out.push(`START BAD JSON ${startRes.status}`, startText.slice(0, 300), '');
      continue;
    }
    if (!startRes.ok) {
      failures.push(`${conv.id}: start ${startRes.status}`);
      out.push(`START FAILED ${startRes.status}`, startText.slice(0, 300), '');
      if (conv.r1_replay) {
        r1Rows.push({
          n: 0,
          learner: '(new chat while open exists)',
          reply: `status=${startRes.status}`,
          card: '(none)',
          verdict: '—',
          source: '—',
          attempts: '—',
          step: '—',
          block: '—',
          ttft: '—',
          tokens: '—',
          trailer: '',
          planner_ms: '—',
          pass: false,
          reason: `start ${startRes.status}`,
        });
      }
      continue;
    }
    let sessionId = startJson.session_id;
    if (!sessionId) {
      failures.push(`${conv.id}: no session_id`);
      continue;
    }
    if (conv.r1_replay) {
      out.push(
        `T0 (new chat while open exists): status=${startRes.status} session=${sessionId}`,
        '',
      );
      r1Rows.push({
        n: 0,
        learner: '(new chat while open exists)',
        reply: `ok session=${sessionId}`,
        card: '(none)',
        verdict: '—',
        source: '—',
        attempts: '—',
        step: '—',
        block: '—',
        ttft: '—',
        tokens: '—',
        trailer: '',
        planner_ms: '—',
        pass: startRes.status === 200,
        reason: startRes.status === 200 ? '' : `status=${startRes.status}`,
      });
      if (startRes.status !== 200) {
        failures.push(`${conv.id} T0: start ${startRes.status}`);
      }
    }

    let lastReply = '';
    let lastHintTl: string | null = null;
    let lastAcceptedTl: string | null = null;
    let lessonEverActive = false;
    let lessonEndedByQuit = false;
    let sendIndex = 0;
    const sessionTaughtPt: string[] = [];
    const steps = stepsFor(conv);

    for (const step of steps) {
      if (step.kind === 'open_lesson') {
        sendIndex += 1;
        const label = `T${sendIndex}`;
        const openBody: Record<string, unknown> = {
          session_id: sessionId,
          text: 'يلا نبدأ',
          open_lesson: true,
        };
        if (chatModelOverride) openBody.chat_model = chatModelOverride;
        if (teachModelOverride) openBody.teach_model = teachModelOverride;
        const reaction =
          process.env.V2_LESSON_REACTION_MODEL?.trim() ||
          'Qwen/Qwen3-235B-A22B-Instruct-2507';
        openBody.lesson_reaction_model = reaction;
        const openRes = await fetch(`${BASE}/api/v2/chat/turn`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify(openBody),
        });
        if (!openRes.ok) {
          failures.push(`${conv.id}: open_lesson ${openRes.status}`);
          out.push(`${label} open_lesson: ERROR ${openRes.status}`, '');
          continue;
        }
        const { events, firstByteMs } = await readSse(openRes);
        const done = events.find((e) => e.type === 'done');
        const reply = (done?.reply || '').trim();
        lastReply = reply;
        const lm = done?.metrics?.lesson;
        if (lm?.status === 'active') lessonEverActive = true;
        if (lm?.accepted_tl?.[0]) lastAcceptedTl = lm.accepted_tl[0]!;
        const ttft =
          typeof done?.metrics?.ttft_ms === 'number'
            ? done.metrics.ttft_ms
            : firstByteMs;
        if (ttft >= 0) {
          ttfts.push(ttft);
          convTtfts.push(ttft);
        }
        const usd = done?.metrics?.usd_estimate ?? 0;
        convUsd += usd;
        totalUsd += usd;
        convTurns += 1;
        totalTurns += 1;
        out.push(`${label} learner: (open bank lesson)`);
        out.push(`  nour: ${reply || '(empty)'}`);
        out.push(
          `  model: ${done?.metrics?.model ?? '—'} · explanation: ${done?.metrics?.explanation ? 'yes' : 'no'} · teach: ${done?.metrics?.teach ? 'yes' : 'no'}`,
        );
        out.push(
          `  task: ${lm?.task_eg ?? '(none)'} · step: ${lm?.step ?? '—'} · block: ${(lm?.block_index ?? 0) + 1}`,
        );
        out.push(`  ttft: ${ttft} · cost: $${usd.toFixed(4)}`, '');
        console.log(`${label} open_lesson · task=${lm?.task_eg ? 'yes' : 'no'}`);
        if (conv.two_mode && chatMode === 'custom' && !lm?.task_eg) {
          failures.push(`${conv.id} ${label}: expected task card on open`);
        }
        continue;
      }

      if (step.kind === 'hint') {
        const hintRes = await fetch(`${BASE}/api/v2/chat/hint`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({ session_id: sessionId }),
        });
        if (!hintRes.ok) {
          failures.push(`${conv.id}: hint ${hintRes.status}`);
          out.push(`hint: ERROR ${hintRes.status}`, '');
          console.log(`hint ERROR ${hintRes.status}`);
          lastHintTl = null;
          continue;
        }
        const hint = (await hintRes.json()) as { tl?: string; ar?: string };
        lastHintTl = hint.tl?.trim() || null;
        out.push('hint:');
        out.push(`  tl: ${hint.tl?.trim() || '(empty)'}`);
        out.push(`  ar: ${hint.ar?.trim() || '—'}`);
        out.push('');
        console.log(`hint tl=${hint.tl?.trim() || '(empty)'}`);
        continue;
      }

      if (step.kind === 'fresh_chat') {
        sendIndex += 1;
        const label = `T${sendIndex}`;
        const freshRes = await fetch(`${BASE}/api/v2/chat/start`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify({ fresh: true }),
        });
        const freshJson = (await freshRes.json().catch(() => ({}))) as {
          session_id?: string;
          lesson?: { status?: string } | null;
        };
        if (!freshRes.ok || !freshJson.session_id) {
          failures.push(`${conv.id}: fresh_chat ${freshRes.status}`);
          out.push(`${label} fresh_chat: ERROR ${freshRes.status}`, '');
          continue;
        }
        sessionId = freshJson.session_id;
        lastReply = '';
        lastAcceptedTl = null;
        const pausedGone = freshJson.lesson?.status !== 'paused';
        out.push(`${label} learner: محادثة جديدة`);
        out.push(`  nour: (new session)`);
        out.push(
          `  card: (none) · chips: (none) · resume_chip: ${pausedGone ? 'no' : 'yes'}`,
        );
        out.push(
          `  lesson status: ${freshJson.lesson?.status ?? '—'} · topic: — · block: — · step: —`,
        );
        out.push(`  trailer: (none)`, '');
        if (!pausedGone) {
          failures.push(`${conv.id} ${label}: paused lesson survived fresh chat`);
        }
        if (conv.bank_235b) {
          bankRows.push({
            n: sendIndex,
            learner: 'محادثة جديدة',
            must: 'paused lesson ends; no كمّل الدرس',
            pass: pausedGone,
            reason: pausedGone ? '' : 'lesson still paused',
          });
        }
        console.log(`${label} fresh_chat → session=${sessionId}`);
        continue;
      }

      if (
        step.kind === 'quit_lesson' ||
        step.kind === 'continue_lesson' ||
        step.kind === 'pause_lesson' ||
        step.kind === 'resume_lesson'
      ) {
        sendIndex += 1;
        const label = `T${sendIndex}`;
        const chipText =
          step.kind === 'quit_lesson'
            ? 'خلّصنا الدرس'
            : step.kind === 'continue_lesson'
              ? 'نكمل الدرس'
              : step.kind === 'pause_lesson'
                ? 'ندردش عادي'
                : 'كمّل الدرس';
        const chipBody: Record<string, unknown> = {
          session_id: sessionId,
          text: chipText,
          [step.kind]: true,
        };
        const reaction =
          conv.bank_235b || conv.r2_replay
            ? process.env.V2_LESSON_REACTION_MODEL?.trim() ||
              'Qwen/Qwen3-235B-A22B-Instruct-2507'
            : process.env.V2_LESSON_REACTION_MODEL?.trim();
        if (reaction) chipBody.lesson_reaction_model = reaction;
        const chipRes = await fetch(`${BASE}/api/v2/chat/turn`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie },
          body: JSON.stringify(chipBody),
        });
        if (!chipRes.ok) {
          failures.push(`${conv.id}: ${step.kind} ${chipRes.status}`);
          out.push(`${label} ${step.kind}: ERROR ${chipRes.status}`, '');
          continue;
        }
        const { events, firstByteMs } = await readSse(chipRes);
        const done = events.find((e) => e.type === 'done');
        const reply = (done?.reply || '').trim();
        lastReply = reply;
        const lm = done?.metrics?.lesson;
        if (step.kind === 'quit_lesson') lessonEndedByQuit = true;
        const chips = lm?.chips?.map((c) => c.label).join(' / ') || '(none)';
        const lessonCard = lm?.repeat?.target_tl
          ? `repeat: ${lm.repeat.target_tl}`
          : lm?.task_eg
            ? `task: ${lm.task_eg}`
            : chips !== '(none)'
              ? `chips: ${chips}`
              : '(none)';
        const trailer = lm?.trailer ?? '';
        out.push(`${label} learner: ${chipText} (${step.kind})`);
        out.push(...formatNourTagged(reply || ''));
        out.push(`  card: ${lessonCard}`);
        out.push(
          `  verdict: ${lm?.verdict ?? '—'} / ${lm?.verdict_source ?? '—'}`,
        );
        out.push(
          `  attempts: ${lm?.attempts ?? '—'} · repeat_attempts: ${lm?.repeat?.attempts ?? '—'}`,
        );
        out.push(
          `  lesson status: ${lm?.status ?? (done?.metrics?.lesson_paused ? 'paused' : '—')} · topic: ${lm?.topic_eg ?? '—'} · block: ${lm?.block_index ?? '—'} · step: ${lm?.step ?? '—'}`,
        );
        out.push(
          `  judge_ms: ${done?.metrics?.judge_ms ?? '—'} · planner_ms: ${done?.metrics?.planner_ms ?? '—'} · ttft: ${typeof done?.metrics?.ttft_ms === 'number' ? done.metrics.ttft_ms : firstByteMs}`,
        );
        out.push(`  trailer:`, trailer || '(none)', '');
        const quitGenderHits = findWrongGenderAddress(reply, learnerGender);
        if (quitGenderHits.length) {
          failures.push(
            `${conv.id} ${label}: wrong-gender address (${quitGenderHits.join(', ')}) for ${learnerGender}`,
          );
        }
        if (step.kind === 'quit_lesson' && lm?.status === 'active') {
          failures.push(`${conv.id}: quit_lesson left lesson active`);
        }
        if (step.kind === 'pause_lesson') {
          if (lm?.status !== 'paused') {
            failures.push(`${conv.id} ${label}: pause_lesson did not pause`);
          }
          if (lm?.chips?.length) {
            failures.push(`${conv.id} ${label}: pause turn must not show leave chips`);
          }
          if (!done?.metrics?.lesson_paused) {
            failures.push(`${conv.id} ${label}: missing lesson_paused / كمّل الدرس`);
          }
        }
        if (step.kind === 'continue_lesson') {
          if (!lm?.task_eg) {
            failures.push(`${conv.id} ${label}: continue_lesson missing task card`);
          }
          if (lm?.chips?.length) {
            failures.push(`${conv.id} ${label}: continue should clear leave chips`);
          }
        }
        if (conv.r1_replay || conv.r2_replay) {
          const { pass, reason } = scoreR1Turn(sendIndex, {
            reply,
            lessonMeta: lm,
            plannerMs: done?.metrics?.planner_ms ?? null,
            hasModelTask: Boolean(extractTask(reply)),
            trailer,
            correctionCard: false,
          });
          if (!pass) failures.push(`${conv.id} T${sendIndex}: ${reason}`);
          r1Rows.push({
            n: sendIndex,
            learner: chipText,
            reply,
            card: lessonCard,
            verdict: String(lm?.verdict ?? step.kind),
            source: String(lm?.verdict_source ?? 'chip'),
            attempts: String(lm?.attempts ?? '—'),
            step: String(lm?.step ?? '—'),
            block: String(lm?.block_index ?? '—'),
            ttft: String(
              typeof done?.metrics?.ttft_ms === 'number'
                ? done.metrics.ttft_ms
                : firstByteMs,
            ),
            tokens: `in=${done?.metrics?.input_tokens ?? '—'} out=${done?.metrics?.output_tokens ?? '—'}`,
            trailer,
            planner_ms: String(done?.metrics?.planner_ms ?? '—'),
            pass,
            reason,
          });
        }
        if (conv.bank_235b) {
          bankTurnSnapshots.push({
            n: sendIndex,
            learner: chipText,
            reply,
            lessonMeta: lm,
            metrics: done?.metrics,
            chips: lm?.chips ?? null,
          });
        }
        console.log(
          `${label} ${step.kind} → ${lm?.status || '—'} card=${lessonCard.slice(0, 40)}`,
        );
        continue;
      }

      const learner =
        step.kind === 'send_last_hint'
          ? lastHintTl
          : step.kind === 'send_accepted'
            ? lastAcceptedTl
            : step.kind === 'send_form_mistake'
              ? (() => {
                  const base = lastAcceptedTl?.trim();
                  if (!base) return null;
                  if (/\bum\b/i.test(base)) return base.replace(/\bum\b/i, 'uma');
                  if (/\buma\b/i.test(base)) return base.replace(/\buma\b/i, 'um');
                  if (/\bo\b/i.test(base)) return base.replace(/\bo\b/i, 'a');
                  return `${base.replace(/\.$/, '')}s.`;
                })()
              : step.kind === 'send'
                ? step.text
                : null;
      if (!learner?.trim()) {
        failures.push(
          `${conv.id}: missing learner text (${step.kind === 'send_accepted' || step.kind === 'send_form_mistake' ? 'no accepted_tl' : 'hint empty?'})`,
        );
        out.push(`learner: (missing — ${step.kind})`, '');
        continue;
      }

      sendIndex += 1;
      const label = `T${sendIndex}`;
      const character_tl = lastReply
        ? extractPtOnly(lastReply) || undefined
        : undefined;

      const awaitOrder: string[] = [];
      if (isPortugueseLearnerText(learner)) ptLearnerMessages += 1;

      const correctPromise = fetch(`${BASE}/api/v2/chat/correct`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          session_id: sessionId,
          text: learner,
          character_tl,
        }),
      }).then(async (r) => {
        const json = r.ok
          ? ((await r.json()) as {
              correction?: CorrectionJson;
              raw?: string;
              timeouts?: number;
            })
          : { correction: null, raw: '', timeouts: 0 };
        return json;
      });

      const turnBody: Record<string, unknown> = {
        session_id: sessionId,
        text: learner,
      };
      if (chatModelOverride) turnBody.chat_model = chatModelOverride;
      // R2: planner SKU from V2_LESSON_PLANNER_MODEL or V2_CHAT_TEACH_MODEL
      const plannerOverride =
        conv.r2_replay
          ? process.env.V2_LESSON_PLANNER_MODEL?.trim() ||
            process.env.V2_CHAT_TEACH_MODEL?.trim() ||
            teachModelOverride
          : teachModelOverride;
      if (plannerOverride) turnBody.teach_model = plannerOverride;
      const lessonReactionOverride =
        conv.r2_replay || conv.bank_235b || conv.two_mode
          ? process.env.V2_LESSON_REACTION_MODEL?.trim() ||
            'Qwen/Qwen3-235B-A22B-Instruct-2507'
          : process.env.V2_LESSON_REACTION_MODEL?.trim() || undefined;
      if (lessonReactionOverride && chatMode === 'custom') {
        turnBody.lesson_reaction_model = lessonReactionOverride;
      }
      // Pinned first block only on the opening teach turn (not mid-lesson / new_lesson)
      if (conv.pinned_lesson_plan && sendIndex === 1) {
        turnBody.pinned_lesson_plan = conv.pinned_lesson_plan;
      }
      if (conv.pinned_next_plan && sendIndex === 1) {
        turnBody.pinned_next_plan = conv.pinned_next_plan;
      }

      const turnRes = await fetch(`${BASE}/api/v2/chat/turn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify(turnBody),
      });
      if (!turnRes.ok) {
        failures.push(`${conv.id} ${label}: turn ${turnRes.status}`);
        out.push(
          `${label} learner: ${learner}`,
          `  ERROR ${turnRes.status}`,
          '',
        );
        await correctPromise.catch(() => null);
        continue;
      }

      const { events, firstByteMs } = await readSse(turnRes);
      awaitOrder.push('turn');

      const errEv = events.find((e) => e.type === 'error');
      if (errEv?.message) {
        failures.push(`${conv.id} ${label}: turn error ${errEv.message}`);
        out.push(
          `${label} learner: ${learner}`,
          `  ERROR ${errEv.message}`,
          '',
        );
        await correctPromise.catch(() => null);
        continue;
      }

      const done = events.find((e) => e.type === 'done');
      const reply = (done?.reply || '').trim();
      const ttft =
        typeof done?.metrics?.ttft_ms === 'number'
          ? done.metrics.ttft_ms
          : firstByteMs;
      if (ttft >= 0) {
        ttfts.push(ttft);
        convTtfts.push(ttft);
      }
      if (typeof done?.metrics?.usd_estimate === 'number') {
        totalUsd += done.metrics.usd_estimate;
        convUsd += done.metrics.usd_estimate;
      }
      totalTurns += 1;
      convTurns += 1;
      const usedModel = done?.metrics?.model?.trim() || '(unknown)';
      convModels.add(usedModel);
      const wasTeach = done?.metrics?.teach === true;
      const wasExplain = done?.metrics?.explanation === true;
      if (wasTeach) {
        teachTurns += 1;
        convTeachTurns += 1;
      }
      // §0 speed gate: plain chat SKU only (Max explain turns are slower).
      // Skip the first chat turn of each dialogue (cold start).
      if (
        ttft >= 0 &&
        !wasTeach &&
        !wasExplain &&
        convChatTtfts.length > 0
      ) {
        chatOnlyTtfts.push(ttft);
        convChatTtfts.push(ttft);
      } else if (ttft >= 0 && !wasTeach && !wasExplain) {
        convChatTtfts.push(ttft); // record but exclude from global gate
      }
      const lessonMeta = done?.metrics?.lesson;
      const taskText =
        lessonMeta?.task_eg?.trim() ||
        lessonMeta?.repeat?.target_tl?.trim() ||
        null;
      const hasTask = Boolean(taskText);
      const codeLesson = Boolean(lessonMeta);

      if (!learnerLinePrinted && done?.metrics?.learner_line) {
        learnerLinePrinted = true;
        learnerGender = genderFromLearnerLine(done.metrics.learner_line);
        out.splice(
          8,
          0,
          `learner_line: ${done.metrics.learner_line}`,
          '',
        );
      }

      // Hard checks — any of these fail the run
      if (!reply) failures.push(`${conv.id} ${label}: empty reply`);
      if (
        /سواق\s*تاكسي|تاكسي.*أنزل|أنزل\s*هنا/u.test(learner) &&
        !hasTaxiDropOffPhrase(reply)
      ) {
        failures.push(
          `${conv.id} ${label}: taxi drop-off expected «Pode parar aqui, por favor.» / «Pode deixar-me aqui, por favor.»`,
        );
      }
      if (/هل\s*نفس\s*المعنى|نفس\s*المعنى/u.test(learner)) {
        const firstLine =
          reply
            .trim()
            .split(/\n/)
            .map((l) => l.trim())
            .find((l) => l.length > 0) ?? '';
        if (!/^(أيوه|لأ|مش بالظبط)/u.test(firstLine)) {
          failures.push(
            `${conv.id} ${label}: yes/no follow-up must start with أيوه / لأ / مش بالظبط`,
          );
        }
      }
      if (codeLesson && lessonMeta?.status === 'active') {
        lessonEverActive = true;
        if (extractTask(reply)) {
          failures.push(
            `${conv.id} ${label}: model wrote <task> during code lesson`,
          );
        }
        if (
          lessonMeta?.step &&
          lessonMeta.step !== 'done' &&
          !hasTask &&
          !lessonMeta.repeat?.target_tl &&
          lessonMeta.verdict !== 'chat' &&
          !(lessonMeta.chips && lessonMeta.chips.length > 0) &&
          lessonMeta.status !== 'paused'
        ) {
          failures.push(
            `${conv.id} ${label}: code lesson missing task_eg on step ${lessonMeta.step}`,
          );
        }
        if (
          lessonMeta?.attempts != null &&
          lessonMeta.attempts > 2
        ) {
          failures.push(
            `${conv.id} ${label}: attempts ${lessonMeta.attempts} > 2`,
          );
        }
        const trailer = lessonMeta?.trailer ?? '';
        if (!trailer.trim()) {
          failures.push(`${conv.id} ${label}: missing lesson trailer`);
        } else if (lessonMeta?.topic_eg) {
          // Meanings hard check: trailer must carry plan item meanings block
          if (!/Plan items \(meanings/i.test(trailer)) {
            failures.push(
              `${conv.id} ${label}: trailer missing plan item meanings`,
            );
          }
        }
        if (lessonMeta?.accepted_tl?.[0]) {
          lastAcceptedTl = lessonMeta.accepted_tl[0];
        }
      } else if (lessonMeta?.status === 'done') {
        // Only quit (chip or verdict) should end the lesson
        if (!lessonEndedByQuit && learner !== 'خلاص' && !/خلاص|كفاية|مش عايز/.test(learner)) {
          // L5 uses خلاص; chip sets lessonEndedByQuit
          if (conv.id !== 'L5-quit') {
            failures.push(
              `${conv.id} ${label}: lesson ended without quit`,
            );
          } else {
            lessonEndedByQuit = true;
          }
        } else {
          lessonEndedByQuit = true;
        }
      } else if (
        wasTeach &&
        !hasTask &&
        !looksLikeTeachRecap(reply) &&
        lessonMeta?.status !== 'paused' &&
        !(conv.r1_replay || conv.r2_replay) &&
        // §0 free talk: explanations use teach SKU with no task by design
        !(conv.two_mode && chatMode === 'free') &&
        chatMode !== 'free'
      ) {
        failures.push(
          `${conv.id} ${label}: teach turn with no <task> and no recap`,
        );
      }

      // §0 free talk hard checks
      if (conv.two_mode && chatMode === 'free') {
        if (lessonMeta?.task_eg || lessonMeta?.repeat?.target_tl) {
          failures.push(`${conv.id} ${label}: free talk has task/repeat card`);
        }
        if (lessonMeta?.chips?.length) {
          failures.push(`${conv.id} ${label}: free talk has leave chips`);
        }
        if (done?.metrics?.judge_ms != null && done.metrics.judge_ms > 0) {
          failures.push(`${conv.id} ${label}: free talk ran judge`);
        }
        if (done?.metrics?.explanation) {
          freeExplainLines.push(
            `${conv.id} ${label}: ${learner.slice(0, 60)} → ${reply.slice(0, 160).replace(/\n/g, ' / ')}`,
          );
        }
        // §0.1: line bubbles = newline-split structure (not one blob)
        const bubbleLines = parsePtReply(stripTaskTags(reply));
        if (bubbleLines.length === 0 && reply.trim()) {
          failures.push(`${conv.id} ${label}: empty line-bubble structure`);
        }
        if (
          bubbleLines.length === 1 &&
          /[.!?؟]\s+\S/.test(bubbleLines[0]!.text) &&
          bubbleLines[0]!.text.length > 80
        ) {
          failures.push(
            `${conv.id} ${label}: reply looks like one blob (need line bubbles)`,
          );
        }
        if (/gostaria/i.test(reply)) {
          failures.push(`${conv.id} ${label}: A1 ban «gostaria»`);
        }
        if (
          /\([A-Za-zÀ-ÖØ-öø-ÿ][^)]*\)\s*[\u0600-\u06FF]|[\u0600-\u06FF]\s*\([A-Za-zÀ-ÖØ-öø-ÿ]/u.test(
            reply,
          )
        ) {
          failures.push(
            `${conv.id} ${label}: parenthesised Latin junk still present`,
          );
        }
        if (needsHowToSayBuildCheck(conv.id, sendIndex)) {
          const buildErr = checkHowToSayBuildOrder(reply);
          if (buildErr) {
            failures.push(
              `${conv.id} ${label}: Build→Sentence→Follow-up — ${buildErr}`,
            );
          }
        }
      }

      // After active lesson turns, keep lastAccepted for send_accepted
      if (lessonMeta?.status === 'active') {
        if (lessonMeta.repeat?.target_tl) {
          lastAcceptedTl = lessonMeta.repeat.target_tl;
        } else if (lessonMeta.accepted_tl?.[0]) {
          lastAcceptedTl = lessonMeta.accepted_tl[0];
        }
      }

      // Legacy correct_form must leave a repeat card
      if (lessonMeta?.verdict === 'correct_form') {
        if (!lessonMeta.repeat?.target_tl) {
          failures.push(
            `${conv.id} ${label}: correct_form without repeat card`,
          );
        }
      }
      // ≥80 bands must advance (no forced repeat gate)
      if (
        (lessonMeta?.verdict === 'correct' ||
          lessonMeta?.verdict === 'correct_fixed') &&
        lessonMeta.repeat?.target_tl
      ) {
        failures.push(
          `${conv.id} ${label}: pass verdict left a forced repeat card`,
        );
      }
      if (
        conv.id === 'L6-form-repeat-ok' &&
        sendIndex === 2 &&
        lessonMeta?.verdict !== 'correct' &&
        lessonMeta?.verdict !== 'correct_fixed'
      ) {
        failures.push(
          `${conv.id} ${label}: accent/form answer should pass (≥80)`,
        );
      }
      if (
        conv.id === 'L6-form-repeat-ok' &&
        sendIndex === 2 &&
        (lessonMeta?.task_index ?? 0) < 1
      ) {
        failures.push(
          `${conv.id} ${label}: ≥80 should advance task_index`,
        );
      }

      // L9 first chat: leave chips, no task card
      if (
        conv.id === 'L9-chat-mid' &&
        learner.includes('عربية') &&
        lessonMeta?.status === 'active'
      ) {
        if (hasTask) {
          failures.push(`${conv.id} ${label}: chat mid should hide task card`);
        }
        if (!lessonMeta?.chips?.length) {
          failures.push(`${conv.id} ${label}: chat mid missing leave chips`);
        }
      }

      // L8 new teach: still in a lesson
      if (
        conv.id === 'L8-new-teach' &&
        learner.includes('بكام') &&
        lessonMeta?.status !== 'active'
      ) {
        failures.push(
          `${conv.id} ${label}: new_lesson did not stay in lesson`,
        );
      }

      // L7 block roll: after 3rd accepted, should still be active with task
      if (
        conv.id === 'L7-nine-correct' &&
        sendIndex === 4 &&
        lessonMeta?.status === 'active' &&
        !hasTask
      ) {
        failures.push(
          `${conv.id} ${label}: block roll missing next task1 card`,
        );
      }

      // C1: after both cafe bank blocks, still active past block_index 1
      if (
        conv.cafe_past_end &&
        sendIndex === 7 &&
        (lessonMeta?.status !== 'active' ||
          (lessonMeta?.block_index ?? 0) < 2 ||
          !hasTask)
      ) {
        failures.push(
          `${conv.id} ${label}: past last bank block want active block>=2 with task (status=${lessonMeta?.status} block=${lessonMeta?.block_index} task=${hasTask})`,
        );
      }
      const genderHits = findWrongGenderAddress(reply, learnerGender);
      if (genderHits.length) {
        const msg = `${conv.id} ${label}: wrong-gender address (${genderHits.join(', ')}) for ${learnerGender}`;
        // J1 / R1 / R2 / two-mode planner opens are flaky on gender — warn.
        if (
          (conv.judge_probes && sendIndex === 1) ||
          conv.r1_replay ||
          conv.r2_replay ||
          conv.two_mode
        ) {
          warnings.push(msg);
        } else {
          failures.push(msg);
        }
      }
      // REVIEW (do not fail): <pt> inside <task> not taught in this reply / earlier.
      if (taskText) {
        const taught = new Set(
          extractPtOnly(
            [
              ...sessionTaughtPt,
              stripTaskTags(reply),
            ].join('\n'),
          )
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean),
        );
        const taskPts = extractPtOnly(`x ${taskText}`)
          .toLowerCase()
          .split(/\s+/)
          .filter(Boolean);
        // extractPtOnly needs tags — pull tagged spans from task if any
        const taggedInTask = [
          ...taskText.matchAll(/<pt>([\s\S]*?)<\/pt>/gi),
        ].map((m) => (m[1] ?? '').trim().toLowerCase()).filter(Boolean);
        for (const w of taggedInTask) {
          const tokens = w.split(/\s+/).filter(Boolean);
          const missing = tokens.filter((t) => !taught.has(t) && t.length > 1);
          if (missing.length) {
            warnings.push(
              `REVIEW ${conv.id} ${label}: task <pt> not taught earlier (${missing.join(' ')})`,
            );
          }
        }
        void taskPts;
      }
      sessionTaughtPt.push(stripTaskTags(reply));
      if (arabicInsidePt(reply)) {
        const msg = `${conv.id} ${label}: Arabic letters inside <pt>`;
        if (
          (conv.judge_probes && sendIndex === 1) ||
          (conv.two_mode && done?.metrics?.explanation)
        ) {
          warnings.push(msg);
        } else {
          failures.push(msg);
        }
      }
      const latinBad = latinOutsidePt(reply);
      if (latinBad.length) {
        // Production promotes untagged Latin to PT — warn, do not fail.
        const promoted = parsePtReply(reply).some((line) =>
          line.spans.some(
            (s) =>
              s.kind === 'pt' &&
              latinBad.some((w) =>
                s.text.toLowerCase().includes(w.toLowerCase()),
              ),
          ),
        );
        const msg = `${conv.id} ${label}: Latin outside <pt> (${latinBad.slice(0, 5).join(', ')})`;
        if (promoted) warnings.push(msg);
        else failures.push(msg);
      }
      const counts = countPtAndEgLines(reply);
      if (counts.pt > 3) {
        failures.push(
          `${conv.id} ${label}: >3 PT sentences (${counts.pt})`,
        );
      }
      // Teach / explain / block-roll may need several EG lines; plain chat stays at 2.
      const egCap =
        codeLesson || (conv.r2_replay && wasTeach)
          ? 5
          : done?.metrics?.explanation || (conv.two_mode && wasTeach)
            ? 8 // Build format: intro + 2–4 glosses + follow-up
            : wasTeach
              ? 3
              : 2;
      if (counts.eg > egCap) {
        failures.push(
          `${conv.id} ${label}: >${egCap} Egyptian lines (${counts.eg})`,
        );
      }
      const dialectHits = findNonEgyptianDialect(reply);
      if (dialectHits.length) {
        failures.push(
          `${conv.id} ${label}: non-Egyptian dialect (${dialectHits.join(', ')})`,
        );
      }
      for (const line of parsePtReply(reply)) {
        if (
          (line.kind === 'eg' || line.kind === 'mix') &&
          line.text.length > 140
        ) {
          failures.push(
            `${conv.id} ${label}: Egyptian line >140 chars (${line.text.length})`,
          );
        }
      }
      if (hasArabicLetterPtTranslit(reply)) {
        failures.push(
          `${conv.id} ${label}: Arabic-letter PT transliteration`,
        );
      }
      // F2 asks about você — the explanation may mention it without addressing
      // the learner. Other Brazilian lemmas (legal / torcer / vocês) always fail.
      const brHit = hasBrazilianForms(reply);
      if (brHit) {
        const learnerAskedVoce = /voc[eê]|senhor|senhora/i.test(learner);
        if (brHit === 'você' && learnerAskedVoce) {
          // ok — explaining você
        } else {
          failures.push(
            `${conv.id} ${label}: Brazilian form «${brHit}» in reply`,
          );
        }
      }

      // Must finish the reply stream before awaiting the correction card.
      const correct = await correctPromise;
      awaitOrder.push('correct');
      if (awaitOrder[0] !== 'turn') {
        failures.push(
          `${conv.id} ${label}: correction awaited before reply finish`,
        );
      }
      if ((correct.timeouts ?? 0) > 0) {
        correctionTimeoutHits += 1;
      }

      lastReply = reply;

      if (conv.two_mode && chatMode === 'free') {
        freeTurnSnaps.push({
          n: sendIndex,
          learner,
          reply,
          correction: correct.correction ?? null,
        });
      }

      const usdTurn =
        typeof done?.metrics?.usd_estimate === 'number'
          ? `$${done.metrics.usd_estimate.toFixed(5)}`
          : '—';
      const cachedIn = done?.metrics?.cached_input_tokens ?? null;
      const uncachedIn = done?.metrics?.uncached_input_tokens ?? null;
      const teachCost =
        wasTeach
          ? `cached_in ${cachedIn ?? '—'} · uncached_in ${uncachedIn ?? '—'} · ${usdTurn}`
          : null;
      if (teachCost) {
        teachCostLines.push(`${conv.id} ${label}: ${teachCost}`);
      }
      const leaveChips =
        lessonMeta?.chips?.map((c) => c.label).join(' / ') || null;
      const lessonCard = lessonMeta?.repeat?.target_tl
        ? `repeat: ${lessonMeta.repeat.target_tl}`
        : lessonMeta?.task_eg
          ? `task: ${lessonMeta.task_eg}`
          : leaveChips
            ? `chips: ${leaveChips}`
            : '(none)';
      const trailer = lessonMeta?.trailer ?? '';
      const block = [
        `${label} learner: ${learner}`,
        ...formatCorrection(
          correct.correction ?? null,
          correct.raw ?? '',
        ),
        ...formatNourTagged(reply || ''),
        `  teach: ${wasTeach ? 'yes' : 'no'} · explanation: ${done?.metrics?.explanation ? 'yes' : 'no'}`,
        `  task: ${hasTask ? 'yes' : 'no'}${taskText ? ` · ${stripPtTags(taskText).slice(0, 80)}` : ''}`,
        `  card: ${correct.correction ? 'yes' : 'no'}`,
        `  lesson_card: ${lessonCard}`,
        `  verdict: ${lessonMeta?.verdict ?? '—'} / ${lessonMeta?.verdict_source ?? '—'}`,
        `  attempts: ${lessonMeta?.attempts ?? '—'} · repeat_attempts: ${lessonMeta?.repeat?.attempts ?? '—'}`,
        `  lesson status: ${lessonMeta?.status ?? (done?.metrics?.lesson_paused ? 'paused' : '—')} · topic: ${lessonMeta?.topic_eg ?? '—'} · block: ${lessonMeta?.block_index ?? '—'} · step: ${lessonMeta?.step ?? '—'}`,
        `  first_token_ms: ${ttft}`,
        `  planner_ms: ${done?.metrics?.planner_ms ?? '—'}`,
        `  judge_ms: ${done?.metrics?.judge_ms ?? '—'} (timeout ${done?.metrics?.judge_timeout_ms ?? JUDGE_TIMEOUT_MS})`,
        `  tokens: in=${done?.metrics?.input_tokens ?? '—'} out=${done?.metrics?.output_tokens ?? '—'}`,
        `  model: ${usedModel}${wasTeach ? ' (teach)' : ''}${done?.metrics?.explanation ? ' (explain)' : ''}`,
        `  turn_usd: ${usdTurn}`,
        ...(lessonMeta?.miss_type
          ? [`  miss_type: ${lessonMeta.miss_type}`]
          : []),
        ...(done?.metrics?.planner_plan
          ? [
              `  planner_plan: ${JSON.stringify(done.metrics.planner_plan).slice(0, 800)}`,
            ]
          : []),
        ...(done?.metrics?.planner_rejects?.length
          ? [`  planner_rejects: ${done.metrics.planner_rejects.join(' | ')}`]
          : []),
        ...(wasTeach || codeLesson
          ? [
              `  cached_in: ${cachedIn ?? '—'}`,
              `  uncached_in: ${uncachedIn ?? '—'}`,
            ]
          : []),
        ...(conv.r1_replay || conv.r2_replay || conv.bank_235b
          ? [`  trailer:`, trailer || '(none)']
          : []),
        '',
      ];
      // C2 first turn: print code-owned guided bubbles in order.
      if (
        conv.id === 'C2' &&
        sendIndex === 1 &&
        codeLesson &&
        lessonMeta?.status === 'active'
      ) {
        const guidedLines = reply
          .split(/\n+/)
          .map((l) => l.trim())
          .filter(Boolean);
        block.push('  guided bubbles (in order):');
        guidedLines.forEach((line, i) => {
          block.push(`    ${i + 1}. ${line}`);
        });
        if (lessonMeta.task_eg) {
          block.push(`    task card: ${lessonMeta.task_eg}`);
        }
        block.push('');

        const topic = lessonMeta.topic_eg?.trim() || '';
        const intro = topic ? guidedIntroLine(topic) : '';
        if (!intro || !reply.includes(intro)) {
          failures.push(
            `${conv.id} ${label}: missing guided intro line`,
          );
        }
        if (!reply.includes(GUIDED_PRACTICE_CUE)) {
          failures.push(
            `${conv.id} ${label}: missing practice cue «${GUIDED_PRACTICE_CUE}»`,
          );
        }
        if (!/=\s*<pt>/i.test(reply)) {
          failures.push(
            `${conv.id} ${label}: missing code-owned item gloss lines`,
          );
        }
        if (!lessonMeta.task_eg?.trim()) {
          failures.push(
            `${conv.id} ${label}: missing task card after guided intro`,
          );
        }
        if (/قول\s*الكلمة\s*الصحيحة|هيجيلك\s*كارت|لما\s*يظهر\s*في\s*الكارت/i.test(reply)) {
          failures.push(
            `${conv.id} ${label}: card-meta line in guided reply`,
          );
        }
      }
      out.push(...block);
      if (conv.bank_235b) {
        bankTurnSnapshots.push({
          n: sendIndex,
          learner,
          reply,
          lessonMeta,
          metrics: done?.metrics,
          chips: lessonMeta?.chips ?? null,
        });
      }
      console.log(
        `${label} teach=${wasTeach ? 'yes' : 'no'} task=${hasTask ? 'yes' : 'no'} model=${usedModel} card=${correct.correction ? 'yes' : 'no'}${wasTeach ? ` ${teachCost}` : ''} · ${reply.slice(0, 50).replace(/\n/g, ' ')}…`,
      );

      // J1 probes: turns 2–4 must not time out
      if (conv.judge_probes && sendIndex >= 2) {
        const src = lessonMeta?.verdict_source;
        const v = lessonMeta?.verdict;
        const jms = done?.metrics?.judge_ms;
        const jto = done?.metrics?.judge_timeout_ms ?? JUDGE_TIMEOUT_MS;
        out.push(
          `  J1 check: verdict=${v}/${src} judge_ms=${jms ?? '—'} timeout=${jto}`,
        );
        if (src === 'timeout') {
          failures.push(
            `${conv.id} ${label}: judge timed out (${jms}ms / ${jto})`,
          );
        }
        if (sendIndex === 2 && v !== 'off_task' && v !== 'chat') {
          failures.push(
            `${conv.id} ${label}: side Q want off_task/chat got ${v}`,
          );
        }
        if (
          sendIndex === 3 &&
          v !== 'correct' &&
          v !== 'correct_form'
        ) {
          failures.push(
            `${conv.id} ${label}: paraphrase want correct/correct_form got ${v}`,
          );
        }
        if (
          sendIndex === 4 &&
          v !== 'new_lesson' &&
          !(
            typeof done?.metrics?.planner_ms === 'number' &&
            done.metrics.planner_ms > 0 &&
            lessonMeta?.status === 'active'
          )
        ) {
          failures.push(
            `${conv.id} ${label}: topic change want new_lesson got ${v}`,
          );
        }
      }

      if (conv.r1_replay || conv.r2_replay) {
        const { pass, reason } = scoreR1Turn(sendIndex, {
          reply,
          lessonMeta,
          plannerMs: done?.metrics?.planner_ms ?? null,
          hasModelTask: Boolean(extractTask(reply)),
          trailer,
          correctionCard: Boolean(correct.correction),
        });
        // R1 + R2 share the same PASS table (bank makes R2 deterministic)
        if (!pass && (conv.r1_replay || conv.r2_replay)) {
          failures.push(`${conv.id} T${sendIndex}: ${reason}`);
        }
        r1Rows.push({
          n: sendIndex,
          learner,
          reply,
          card: lessonCard,
          verdict: String(lessonMeta?.verdict ?? '—'),
          source: String(lessonMeta?.verdict_source ?? '—'),
          attempts: String(
            lessonMeta?.repeat?.attempts ?? lessonMeta?.attempts ?? '—',
          ),
          step: String(lessonMeta?.step ?? '—'),
          block: String(lessonMeta?.block_index ?? '—'),
          ttft: String(ttft),
          tokens: `in=${done?.metrics?.input_tokens ?? '—'} out=${done?.metrics?.output_tokens ?? '—'}`,
          trailer,
          planner_ms: String(done?.metrics?.planner_ms ?? '—'),
          pass,
          reason,
        });
      }
    }

    if (
      lessonEverActive &&
      (conv.id === 'L5-quit' || conv.id === 'L10-exit-chip') &&
      !lessonEndedByQuit
    ) {
      failures.push(`${conv.id}: expected quit to end the lesson`);
    }
    if (
      lessonEverActive &&
      conv.id !== 'L5-quit' &&
      conv.id !== 'L10-exit-chip' &&
      lessonEndedByQuit === false
    ) {
      // Still in lesson at end is OK; ending without quit already failed above.
      void lessonEverActive;
    }

    const convAvg =
      convTtfts.length > 0
        ? convTtfts.reduce((a, b) => a + b, 0) / convTtfts.length
        : 0;
    dialogueStats.push({
      id: conv.id,
      title: conv.title,
      usd: convUsd,
      ttfts: convTtfts,
      chatTtfts: convChatTtfts,
      turns: convTurns,
      teachTurns: convTeachTurns,
      models: [...convModels],
    });

    let review: FreeReviewResult | null = null;
    if (conv.two_mode && chatMode === 'free' && freeTurnSnaps.length > 0) {
      console.log(`  reviewing ${conv.id} (${freeTurnSnaps.length} turns)…`);
      review = await reviewFreeDialogue(conv.id, freeTurnSnaps);
      if (review.wrongExplanation > 0) {
        failures.push(
          `${conv.id}: reviewer wrong_explanation ×${review.wrongExplanation}`,
        );
      }
      if (review.cardWrong > 0) {
        failures.push(
          `${conv.id}: reviewer card_wrong ×${review.cardWrong}`,
        );
      }
      if (review.buildGlossErrors > 0) {
        failures.push(
          `${conv.id}: reviewer build_gloss_errors ×${review.buildGlossErrors}`,
        );
      }
      if (review.contextLost > 0) {
        failures.push(
          `${conv.id}: reviewer context_lost ×${review.contextLost}`,
        );
      }
      out.push(
        `nour_pt_mistakes: ${review.ptErrorCount} (reviewer · ${parseV2ChatReviewModelSpec().modelId})`,
      );
      out.push('### Reviewer', '');
      out.push(
        '| Turn | Issue | Quote | Suggested fix |',
        '|---|---|---|---|',
      );
      if (review.issues.length === 0) {
        out.push('| — | (none) | — | — |');
      } else {
        for (const iss of review.issues) {
          out.push(
            `| T${iss.turn} | ${iss.category} | ${iss.quote.replace(/\|/g, '/')} | ${iss.fix.replace(/\|/g, '/')} |`,
          );
        }
      }
      out.push('');
      out.push(
        `reviewer totals: pt_errors=${review.ptErrorCount} · brazilian=${review.issues.filter((i) => i.category === 'brazilian').length} · wrong_explanation=${review.wrongExplanation} · egyptian_issues=${review.issues.filter((i) => i.category === 'egyptian_issues').length} · card_wrong=${review.cardWrong} · build_gloss_errors=${review.buildGlossErrors} · context_lost=${review.contextLost}`,
      );
      out.push('');
    } else {
      out.push(`nour_pt_mistakes: (count — Omar)`);
    }

    const sortedConvTtft = [...convTtfts].sort((a, b) => a - b);
    const p50 = percentile(sortedConvTtft, 50);
    const p95 = percentile(sortedConvTtft, 95);
    out.push(
      `dialogue_cost: $${convUsd.toFixed(4)} · avg_first_token_ms: ${convAvg.toFixed(0)} · p50: ${p50.toFixed(0)} · p95: ${p95.toFixed(0)} · teach_turns: ${convTeachTurns}/${convTurns} · models: ${[...convModels].join(', ') || '—'}`,
    );
    out.push('');

    if (conv.two_mode) {
      const convFails = failures.filter((f) => f.startsWith(`${conv.id}`));
      const pass = convFails.length === 0;
      twoModePassRows.push({
        id: conv.id,
        pass,
        reason: convFails.join('; ') || '',
      });
      out.push(`### ${conv.id} PASS/FAIL`, '');
      out.push(
        `| Dialogue | Result |`,
        `|---|---|`,
        `| ${conv.id} | ${pass ? 'PASS' : `FAIL — ${convFails.join('; ')}`} |`,
        '',
      );
      if (chatMode === 'free') {
        const explains = freeExplainLines.filter((l) => l.startsWith(conv.id));
        out.push(
          `explanations to check:`,
          explains.length ? explains.map((l) => `- ${l}`).join('\n') : '- (none)',
          '',
        );
      }
      const sink = chatMode === 'custom' ? customOut : freeOut;
      // Copy this dialogue section from out (from last ## title)
      const startIdx = out.lastIndexOf(`## ${conv.title}`);
      if (startIdx >= 0) {
        sink.push(...out.slice(startIdx));
      }
    }

    if (conv.bank_235b) {
      scoreBankDialogue(conv.id, bankTurnSnapshots, bankRows, failures);
      out.push(`### ${conv.id} This run`, '');
      out.push(
        '| # | Learner | Must happen | This run |',
        '|---|---|---|---|',
      );
      for (const row of bankRows) {
        out.push(
          `| ${row.n} | ${row.learner.replace(/\|/g, '/')} | ${row.must.replace(/\|/g, '/')} | ${row.pass ? 'PASS' : `FAIL — ${row.reason}`} |`,
        );
      }
      out.push('');

      // Hard checks summary
      const hard: string[] = [];
      if (conv.id === 'V1') {
        for (const snap of bankTurnSnapshots) {
          const a = snap.lessonMeta?.attempts ?? 0;
          const ra = snap.lessonMeta?.repeat?.attempts ?? 0;
          if (a > 2) hard.push(`T${snap.n}: attempts=${a} > 2`);
          if (ra > 2) hard.push(`T${snap.n}: repeat_attempts=${ra} > 2`);
        }
        const gave = bankTurnSnapshots.filter(
          (s) => s.lessonMeta?.verdict === 'gave_answer',
        );
        const meaningGave = gave.filter((s) => s.lessonMeta?.miss_type === 'meaning');
        const formGave = gave.filter((s) => s.lessonMeta?.miss_type === 'form');
        if (meaningGave.length < 1) hard.push('missing meaning gave_answer');
        if (formGave.length < 1) hard.push('missing form gave_answer');
        out.push('### V1 /api/v2/answers miss rows', '');
        try {
          const { connectMongo } = await import('../../lib/mongo');
          const { V2AnswersModel, V2ErrorModel } = await import(
            '../../lib/v2/mongo/models'
          );
          await connectMongo();
          const qid = `chat_mistake:${sessionId}`;
          const answerFilter = acceptUserId
            ? {
                user_id: acceptUserId,
                $or: [{ question_id: qid }, { session_id: sessionId }],
              }
            : { question_id: qid };
          const answerRows = await V2AnswersModel().find(answerFilter).lean();
          const errorFilter = acceptUserId
            ? {
                user_id: acceptUserId,
                category: 'lesson',
                source: 'free_chat',
              }
            : { category: 'lesson', source: 'free_chat' };
          const errorRows = await V2ErrorModel()
            .find(errorFilter)
            .sort({ createdAt: -1 })
            .limit(10)
            .lean();
          if (!answerRows.length && !errorRows.length) {
            out.push('(no answer/error rows found for this session)', '');
            hard.push('no /api/v2/answers rows for gave_answer misses');
          } else {
            for (const r of answerRows as Array<Record<string, unknown>>) {
              const ans = (r.answer ?? {}) as Record<string, unknown>;
              out.push(
                `- answers: question_id=${r.question_id} wrong=${JSON.stringify(ans.wrong)} right=${JSON.stringify(ans.right)}`,
              );
            }
            for (const r of errorRows as Array<Record<string, unknown>>) {
              out.push(
                `- error: miss_type=${r.scope} wrong=${JSON.stringify(r.wrong)} right=${JSON.stringify(r.right)}`,
              );
            }
            out.push('');
            const scopes = (errorRows as Array<{ scope?: string }>).map(
              (r) => r.scope,
            );
            if (!scopes.includes('meaning')) {
              hard.push('answers missing meaning miss');
            }
            if (!scopes.includes('form')) {
              hard.push('answers missing form miss');
            }
          }
        } catch (err) {
          hard.push(
            `answers query failed: ${err instanceof Error ? err.message : String(err)}`,
          );
          out.push(`(answers query error: ${err instanceof Error ? err.message : String(err)})`, '');
        }
      }
      if (conv.id === 'X1') {
        for (const snap of bankTurnSnapshots) {
          if (snap.lessonMeta?.verdict === 'off_task' && snap.chips?.length) {
            hard.push(`T${snap.n}: leave chips on off_task`);
          }
          if (
            snap.lessonMeta?.verdict === 'chat' &&
            snap.lessonMeta.status === 'active' &&
            snap.lessonMeta.task_eg
          ) {
            hard.push(`T${snap.n}: task card on chat`);
          }
        }
      }
      if (hard.length) {
        out.push('### Hard checks', '');
        for (const h of hard) {
          out.push(`- FAIL — ${h}`);
          failures.push(`${conv.id}: ${h}`);
        }
        out.push('');
      } else {
        out.push('### Hard checks', '', '- all hard checks passed', '');
      }
    }

    if (conv.r1_replay || conv.r2_replay) {
      const tag = conv.r2_replay ? 'R2' : 'R1';
      out.push(`### ${tag} This run`, '');
      out.push(
        '| # | Learner | Must happen | This run |',
        '|---|---|---|---|',
      );
      for (const row of r1Rows) {
        const must = R1_MUST[row.n] ?? '—';
        const thisRun = row.pass
          ? 'PASS'
          : `FAIL — ${row.reason}`;
        out.push(
          `| ${row.n} | ${row.learner.replace(/\|/g, '/')} | ${must} | ${thisRun} |`,
        );
      }
      out.push('');
      out.push(`${tag} dialogue cost: $${convUsd.toFixed(4)}`);
      out.push('');
    }

    // Light translate probe (first PT span of the dialogue) so all four roles run.
    const ptProbe =
      extractPtOnly(lastReply).split(/\s+/).slice(0, 8).join(' ').trim() ||
      null;
    if (ptProbe) {
      const trRes = await fetch(`${BASE}/api/v2/chat/translate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ text: ptProbe }),
      });
      if (!trRes.ok) {
        warnings.push(`${conv.id}: translate ${trRes.status}`);
        out.push(`translate: ERROR ${trRes.status}`, '');
      } else {
        const tr = (await trRes.json()) as { ar?: string };
        out.push(`translate probe: ${ptProbe}`);
        out.push(`  ar: ${tr.ar?.trim() || '—'}`);
        out.push('');
        console.log(`translate ok · ${ptProbe.slice(0, 40)}…`);
      }
    }
  }

  const speedTtfts = twoModes && chatOnlyTtfts.length ? chatOnlyTtfts : ttfts;
  const avgTtft =
    speedTtfts.length > 0
      ? speedTtfts.reduce((a, b) => a + b, 0) / speedTtfts.length
      : 9999;
  const sortedAllTtft = [...speedTtfts].sort((a, b) => a - b);
  const allP50 = percentile(sortedAllTtft, 50);
  const allP95 = percentile(sortedAllTtft, 95);
  const sortedRawTtft = [...ttfts].sort((a, b) => a - b);
  out.push('## Per-teach-turn cost', '');
  if (teachCostLines.length) {
    for (const line of teachCostLines) out.push(`- ${line}`);
  } else {
    out.push('- (none)');
  }
  out.push('');

  if (twoModes) {
    out.push('## Two-mode PASS/FAIL', '');
    out.push('| Dialogue | Result |', '|---|---|');
    for (const row of twoModePassRows) {
      out.push(
        `| ${row.id} | ${row.pass ? 'PASS' : `FAIL — ${row.reason}`} |`,
      );
    }
    out.push('');
    out.push('## Explanations to check (F1–F3)', '');
    if (freeExplainLines.length) {
      for (const line of freeExplainLines) out.push(`- ${line}`);
    } else {
      out.push('- (none)');
    }
    out.push('');
  }

  out.push('## Hard checks', '');
  out.push(
    `- average first token${twoModes ? ' (chat SKU)' : ''}: ${avgTtft.toFixed(0)} ms (limit 2000)`,
  );
  out.push(`- p50 first token${twoModes ? ' (chat SKU)' : ''}: ${allP50.toFixed(0)} ms`);
  out.push(
    `- p95 first token${twoModes ? ' (chat SKU)' : ''}: ${allP95.toFixed(0)} ms (limit 4000 for §0)`,
  );
  if (twoModes) {
    out.push(
      `- all-turns TTFT (incl. Max explain): avg ${(ttfts.length ? ttfts.reduce((a, b) => a + b, 0) / ttfts.length : 0).toFixed(0)} · p50 ${percentile(sortedRawTtft, 50).toFixed(0)} · p95 ${percentile(sortedRawTtft, 95).toFixed(0)} ms`,
    );
  }
  out.push(`- total usd (turns): $${totalUsd.toFixed(4)}`);
  out.push(
    `- teach_turns: ${teachTurns}/${totalTurns} (${totalTurns ? ((100 * teachTurns) / totalTurns).toFixed(0) : 0}%)`,
  );
  for (const d of dialogueStats) {
    const speed = twoModes && d.chatTtfts.length ? d.chatTtfts : d.ttfts;
    const a =
      speed.length > 0 ? speed.reduce((x, y) => x + y, 0) / speed.length : 0;
    const s = [...speed].sort((x, y) => x - y);
    out.push(
      `- ${d.id}: $${d.usd.toFixed(4)} · avg ${a.toFixed(0)} · p50 ${percentile(s, 50).toFixed(0)} · p95 ${percentile(s, 95).toFixed(0)} ms · teach ${d.teachTurns}/${d.turns} · models: ${d.models.join(', ') || '—'}`,
    );
  }
  out.push(
    `- correction timeouts: ${correctionTimeoutHits} / ${ptLearnerMessages} Portuguese messages`,
  );
  // Judge-probe dialogues are short and often cold-start; skip TTFT gate for them alone.
  const onlyJudgeProbes =
    selected.length > 0 && selected.every((c) => c.judge_probes);
  if (avgTtft >= 2000 && !onlyJudgeProbes) {
    failures.push(`avg first token ${avgTtft.toFixed(0)}ms >= 2000`);
  }
  if (twoModes && allP95 >= 4000) {
    failures.push(`p95 first token ${allP95.toFixed(0)}ms >= 4000`);
  }
  out.push(
    '- correction parallel: yes (correct fired alongside turn; reply awaited first)',
  );
  out.push(`- warnings: ${warnings.length ? warnings.join('; ') : 'none'}`);
  out.push(`- failures: ${failures.length ? failures.join('; ') : 'none'}`);
  out.push('');

  const outDir = resolve(process.cwd(), 'scripts/v2/out');
  mkdirSync(outDir, { recursive: true });
  const fileName =
    outName ||
    (twoModes
      ? 'chat-v6-two-modes.md'
      : onlyPraktika
        ? 'chat-v6-praktika-replay.md'
        : 'chat-v6-acceptance.md');
  const outPath = resolve(outDir, fileName);
  writeFileSync(outPath, out.join('\n'), 'utf8');
  console.log(`\nWrote ${outPath}`);
  if (twoModes) {
    const freePath = resolve(outDir, 'chat-v6-free.md');
    const customPath = resolve(outDir, 'chat-v6-custom.md');
    freeOut.push(...out.slice(out.indexOf('## Two-mode PASS/FAIL')));
    customOut.push(...out.slice(out.indexOf('## Two-mode PASS/FAIL')));
    writeFileSync(freePath, freeOut.join('\n'), 'utf8');
    writeFileSync(customPath, customOut.join('\n'), 'utf8');
    console.log(`Wrote ${freePath}`);
    console.log(`Wrote ${customPath}`);
  }

  if (failures.length) {
    console.error('\nFAILED checks:');
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
  }
  console.log('\nAll hard checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
