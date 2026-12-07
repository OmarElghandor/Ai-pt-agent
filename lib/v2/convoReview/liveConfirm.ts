/**
 * Shared --live / --yes / --max-usd handling for convo-review scripts.
 */
import * as readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import {
  convoPackDailyCapUsd,
  setConvoPackRunMaxUsd,
  sumTodayConvoPackSpendUsd,
} from './packModel';

export type LiveScriptFlags = {
  live: boolean;
  yes: boolean;
  maxUsd: number | null;
};

export function parseLiveScriptFlags(argv: string[]): LiveScriptFlags {
  let live = false;
  let yes = false;
  let maxUsd: number | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--live') live = true;
    else if (a === '--yes' || a === '-y') yes = true;
    else if (a === '--max-usd') {
      const n = Number(argv[++i] ?? '');
      maxUsd = Number.isFinite(n) ? n : null;
    }
  }
  return { live, yes, maxUsd };
}

/**
 * Enable V2_CONVO_LIVE after printing budget and confirming.
 * Returns false if the user declines.
 */
export async function confirmConvoPackLive(opts: {
  action: string;
  live: boolean;
  yes?: boolean;
  maxUsd?: number | null;
  requireMaxUsd?: boolean;
}): Promise<boolean> {
  if (!opts.live) {
    console.error(
      `Refusing paid models for ${opts.action}. Re-run with --live (and confirm cost).`,
    );
    return false;
  }
  if (opts.requireMaxUsd && (opts.maxUsd == null || !(opts.maxUsd > 0))) {
    console.error(`${opts.action} requires --max-usd <n>`);
    return false;
  }

  const today = await sumTodayConvoPackSpendUsd();
  const cap = convoPackDailyCapUsd();
  const remaining = Math.max(0, cap - today);
  console.log(`Action: ${opts.action}`);
  console.log(
    `Spend today (UTC): $${today.toFixed(4)} · daily cap V2_CONVO_PACK_DAILY_USD=$${cap.toFixed(2)} · remaining ≈ $${remaining.toFixed(4)}`,
  );
  if (opts.maxUsd != null) {
    console.log(`Run --max-usd: $${opts.maxUsd.toFixed(2)}`);
    setConvoPackRunMaxUsd(opts.maxUsd);
  } else {
    setConvoPackRunMaxUsd(null);
  }

  if (!opts.yes) {
    if (!input.isTTY) {
      console.error('Non-interactive shell: pass --yes after reviewing the budget above.');
      return false;
    }
    const rl = readline.createInterface({ input, output });
    try {
      const answer = (await rl.question('Proceed with paid model calls? [y/N] '))
        .trim()
        .toLowerCase();
      if (answer !== 'y' && answer !== 'yes') {
        console.error('Aborted.');
        return false;
      }
    } finally {
      rl.close();
    }
  }

  process.env.V2_CONVO_LIVE = '1';
  return true;
}
