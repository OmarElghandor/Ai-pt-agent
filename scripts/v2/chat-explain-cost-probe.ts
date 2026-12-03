#!/usr/bin/env npx tsx
/**
 * Cost of one free-talk explain turn at session depths 5 / 30 / 60,
 * with teach history windows 30 (before) vs 8 (after).
 *
 *   npx tsx scripts/v2/chat-explain-cost-probe.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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
// Must load before @/lib/model (DeepInfra client reads env at import time).
loadEnvFile('.env.local');
loadEnvFile('.env');

async function main() {
  const { generateText } = await import('ai');
  const {
    CHAT_HISTORY_LIMIT,
    TEACH_HISTORY_LIMIT,
    messagesForModel,
  } = await import('../../lib/v2/chat/historyWindow');
  const {
    loadNourExplainPrompt,
    loadNourSystemPrompt,
  } = await import('../../lib/v2/chat/promptFiles');
  const {
    getV2ChatTeachModel,
    parseV2ChatTeachModelSpec,
    ANTHROPIC_NO_THINKING,
  } = await import('../../lib/model');
  const { estimateUsd } = await import('../../lib/v2/generation/lesson/prices');
  const { extractUsageTokenCounts } = await import(
    '../../lib/v2/chat/usageTokens'
  );
  type ChatMessage = import('../../lib/v2/chat/types').ChatMessage;

  function padMessages(depth: number): ChatMessage[] {
    const out: ChatMessage[] = [];
    const at = new Date(0).toISOString();
    for (let i = 0; i < depth; i++) {
      out.push({
        role: i % 2 === 0 ? 'user' : 'assistant',
        text:
          i % 2 === 0
            ? `<pt>Olá, tudo bem? Mensagem ${i}.</pt>`
            : `Hoje trabalhei um pouco. Turno ${i}.`,
        at,
      });
    }
    out.push({
      role: 'user',
      text: 'إزاي أقول الجو حلو؟',
      at,
    });
    return out;
  }

  async function probe(window: number, depth: number) {
    const system = `${loadNourSystemPrompt()}\n\nLearner: Omar / عمر, gender male, level A1, studied up to day 1.`;
    const history = messagesForModel(padMessages(depth), window);
    history.push({
      role: 'user',
      content: [
        'Follow these explanation style rules for your reply (app block, not the learner):',
        loadNourExplainPrompt().trim(),
        'Do not write a <task> tag.',
      ].join('\n\n'),
    });
    const spec = parseV2ChatTeachModelSpec();
    const started = Date.now();
    const result = await generateText({
      model: getV2ChatTeachModel(),
      system,
      messages: history,
      maxOutputTokens: 400,
      ...(spec.provider === 'anthropic'
        ? { providerOptions: ANTHROPIC_NO_THINKING }
        : {}),
    });
    const ms = Date.now() - started;
    const counts = extractUsageTokenCounts(result.usage as never);
    const usd = estimateUsd(spec.provider, spec.modelId, {
      input_tokens: counts.inputTokens ?? 0,
      output_tokens: counts.outputTokens ?? 0,
      cache_read_input_tokens: counts.cachedInputTokens ?? 0,
    });
    return {
      window,
      depth,
      input: counts.inputTokens,
      output: counts.outputTokens,
      cached: counts.cachedInputTokens,
      usd,
      ms,
      model: spec.modelId,
    };
  }

  console.log(
    `TEACH_HISTORY_LIMIT(code)=${TEACH_HISTORY_LIMIT} · CHAT_HISTORY_LIMIT=${CHAT_HISTORY_LIMIT}`,
  );
  console.log('Probing explain cost at depths 5/30/60 × windows 30 vs 8…\n');
  const rows: Array<Awaited<ReturnType<typeof probe>>> = [];
  for (const window of [30, 8] as const) {
    for (const depth of [5, 30, 60] as const) {
      process.stdout.write(`  window=${window} depth=${depth}… `);
      const row = await probe(window, depth);
      rows.push(row);
      console.log(
        `$${row.usd?.toFixed(4) ?? '?'} · in=${row.input} · ${row.ms}ms`,
      );
    }
  }
  console.log('\n| Window | Depth | USD | Input tokens | Cached | ms |');
  console.log('|---|---|---|---|---|---|');
  for (const r of rows) {
    console.log(
      `| ${r.window} | ${r.depth} | $${(r.usd ?? 0).toFixed(4)} | ${r.input ?? '—'} | ${r.cached ?? '—'} | ${r.ms} |`,
    );
  }
  console.log(`\nModel: ${rows[0]?.model ?? '—'}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
