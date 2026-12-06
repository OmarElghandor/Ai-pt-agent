/**
 * Shared Anthropic system blocks for pack / repair / critic.
 * Cached prefix (rules + seed packs) must be byte-identical across calls.
 */
import type { ClaudeSystemBlock } from '@/lib/generation/claudeClient';
import { packW1, packW2, packW3 } from './seedPacks';

export function seedFewShotBlock(): string {
  return `EXAMPLE SEED PACKS (match shape and quality; do not copy day 1–3 content when building a later window):

### W1 window [1]
${JSON.stringify(packW1(), null, 2)}

### W2 window [2,1]
${JSON.stringify(packW2(), null, 2)}

### W3 window [3,2,1]
${JSON.stringify(packW3(), null, 2)}`;
}

export function buildRulesPrompt(): string {
  return `You build A-Z Talkie conversation-review packs (pt-PT for Egyptian Arabic speakers).

Rules:
- Output scenes (2–5) and EXACTLY 10–17 core learner turns (reply/act/act_open/follow_up). Comeback beats are extra (0–5).
- Portuguese only in character lines and accepted answers; Egyptian Arabic in narration_eg / hint_eg / after_correct_eg.
- Never use «ترجم», «اختار», «السؤال», «قول الجملة», «فرصة تانية», «جاوب», «كمّل» in narration.
- Narration describes the moment ONLY — never language meta («اربط», «استخدم», «كلمة», «الأداة», «جملة»). Grammar help belongs in hint_eg / nudge.
- Every act / act_open / comeback MUST have narration_eg (≥ 4 words) describing why the learner speaks now. A character line alone («Pronto.», «De nada.») is not a moment.
- Narration never contains a full accepted answer.
- Only words known by the window's newest day.
- ≥ 70% of learner turns target items introduced on the window days (recycle:false). At most 3 recycle-only turns.
- Every essential/said/produce item of the newest (position-1) AND the last-chance (position-3) lesson has a MAIN-SCENE learner turn (reply/act/act_open/follow_up) — a comeback alone does not count.
- Numbers and prices (digits, €, «São … €», number words like quatro/cinco) ONLY from day 8 onward. Before day 8 never say a price; move the scene on without stating the amount.
- 1–5 accepted answers per beat, pt-PT, «tu» with peers, «o senhor / a senhora» with elders/manager.
- No Brazilian forms. No "/" in a sentence.
- Learner name is always {name}, never a literal name.
- Hints describe the need in Egyptian; never equal the item's eg meaning.
- Comebacks are real later-scene moments (narration + character), never «فرصة تانية». Code derives the comebacks map from kind=comeback beats — do NOT output a comebacks object.
- At least one act_open with a slot when the window has a pattern with fills.
- After act_open with multiple slot values, the next beat must either fit ALL values or declare requires.slot + slot_in for the subset it assumes (e.g. fruit aisle after a broad grocery open → requires or narrow the open values).
- Never two act turns in a row with the same person and no character line between.
- Do NOT invent beat ids — omit id or use a placeholder; code assigns w{newest}.s{n}.b{n}.
- Dialogue coherence: each scene reads as one conversation. The answer fits the line before it; the next character line fits the answer. A learner question (Onde fica…? / Quanto…?) MUST get an answer in the next character line before the scene ends (e.g. Inês «Está ali.»). Thanks polarity: who received help says Obrigado; the helper says De nada — after checkout the LEARNER thanks the cashier, never the reverse. «Mais alguma coisa?» never opens a scene.
- Place / deixis: aqui / ali / lá atrás and isto / isso must match narration (in hand → isto; with the other person → isso; in front → aqui).
- Fixed cast roles: Manuel = café owner (café scenes ONLY); Inês and Tiago = colleagues (office/café/street as peers, NEVER supermarket staff); Carlos = manager; Dona Graça = neighbour. Supermarket/shop staff MUST be extras: caixa (cashier) or funcionario_supermercado (aisle/fruit), each with their own speaker id.
- covers must be true: a speaking target appears in an accepted answer; a listening target appears in the character line; the same item/pattern id at most once per beat (never listen+speak of the same id on one beat — pick one skill or split beats).
- Branches: «Com leite?» only after café or chá — set requires: { slot: "drink", slot_in: ["café","chá"] }. Never after galão.
- Reply with ONE JSON object: { "scenes": [...], "beats": [...] }. No comebacks map. No duplicate cover lists.`;
}

/** Byte-identical cached prefix for pack, repair, and critic. */
export function sharedCachedPrefixText(): string {
  return `${buildRulesPrompt()}\n\n${seedFewShotBlock()}`;
}

export function sharedCachedSystemBlocks(
  extraUncached?: string,
): ClaudeSystemBlock[] {
  const blocks: ClaudeSystemBlock[] = [
    {
      type: 'text',
      text: sharedCachedPrefixText(),
      cache_control: { type: 'ephemeral' },
    },
  ];
  if (extraUncached?.trim()) {
    blocks.push({ type: 'text', text: extraUncached.trim() });
  }
  return blocks;
}
