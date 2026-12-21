#!/usr/bin/env npx tsx
/**
 * Nour-led session harness. Live comparison is Omar's run.
 *
 *   npx tsx scripts/v2/nour-session-harness.ts --config all --scenario all --runs 2 --budget 5
 *
 * Needs the Next server, V2_ENABLED, Mongo, and model keys.
 * Creates one test user per config run, deletes the previous run's users first.
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { NourSession } from '../../lib/v2/session/types';

const BASE = process.env.V2_SESSION_HARNESS_BASE?.trim() || 'http://localhost:3000';
const USERS_FILE = path.join(process.cwd(), 'reports/nour-session/.harness-users.json');

function loadEnvFile(name: string) {
  const file = path.join(process.cwd(), name);
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    if (process.env[match[1]!] != null) continue;
    process.env[match[1]!] = match[2]!.replace(/^['"]|['"]$/g, '');
  }
}

// Load before importing model clients. They read API keys at module init.
loadEnvFile('.env.local');
loadEnvFile('.env');

function arg(name: string): string | undefined {
  const hit = process.argv.find((item) => item.startsWith(`--${name}=`));
  if (hit) return hit.slice(name.length + 3);
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0) return process.argv[idx + 1];
  return undefined;
}

function cookieFrom(headers: Headers): string {
  const raw = headers.getSetCookie?.() ?? [];
  if (raw.length) return raw.map((item) => item.split(';')[0]).join('; ');
  const single = headers.get('set-cookie');
  return single ? single.split(';')[0]! : '';
}

async function readSse(res: Response): Promise<Array<Record<string, unknown>>> {
  const text = await res.text();
  const events: Array<Record<string, unknown>> = [];
  for (const block of text.split('\n\n')) {
    const line = block.split('\n').find((row) => row.startsWith('data: '));
    if (!line) continue;
    events.push(JSON.parse(line.slice(6)) as Record<string, unknown>);
  }
  return events;
}

function readPreviousUsers(): string[] {
  if (!existsSync(USERS_FILE)) return [];
  try {
    const parsed = JSON.parse(readFileSync(USERS_FILE, 'utf8')) as {
      user_ids?: string[];
    };
    return parsed.user_ids ?? [];
  } catch {
    return [];
  }
}

async function main() {
  const { deleteV2UserData } = await import('../../lib/v2/auth/deleteAccount');
  const { runHarness } = await import('../../lib/v2/session/harness/run');

  const stamp = new Date().toISOString().slice(0, 10);
  const runId = `${stamp}-${Date.now()}`;
  const outDir = path.join(process.cwd(), 'reports/nour-session', runId);
  mkdirSync(outDir, { recursive: true });
  mkdirSync(path.dirname(USERS_FILE), { recursive: true });

  for (const userId of readPreviousUsers()) {
    try {
      await deleteV2UserData(userId);
    } catch (err) {
      console.error('previous test user cleanup failed', userId, err);
    }
  }

  const health = await fetch(`${BASE}/api/auth/dev-signin`).catch(() => null);
  if (!health || health.status === 404) {
    throw new Error(
      'dev-signin not reachable. Start next with V2_ENABLED and non-production NODE_ENV.',
    );
  }

  let cookie = '';
  let sessionId = '';
  const userIds: string[] = [];
  let gitCommit = 'unknown';
  try {
    gitCommit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    gitCommit = 'unknown';
  }

  const result = await runHarness({
    configs: arg('config') ?? 'all',
    scenario: arg('scenario'),
    runs: Number(arg('runs') ?? '2'),
    budget: arg('budget') ? Number(arg('budget')) : undefined,
    reviewMode: arg('review') === 'sample' ? 'sample' : 'full',
    outDir,
    gitCommit,
    onBeforeRun: async ({ config, run }) => {
      console.log(`run ${config.id} #${run}`);
      const email = `nour-harness-${config.id}-${run}-${Date.now()}@az-talkie.local`;
      const sign = await fetch(`${BASE}/api/auth/dev-signin`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, name: 'Omar' }),
      });
      if (!sign.ok) {
        throw new Error(`dev-signin failed: ${sign.status}`);
      }
      const json = (await sign.clone().json().catch(() => ({}))) as {
        user?: { id?: string };
      };
      cookie = cookieFrom(sign.headers);
      if (!cookie) throw new Error('No session cookie from dev-signin');
      if (json.user?.id) userIds.push(json.user.id);
      writeFileSync(USERS_FILE, JSON.stringify({ user_ids: userIds }, null, 2));
    },
    start: async ({ config, scenario, run }) => {
      console.log(`start ${config.id} ${scenario.id} run ${run}`);
      const res = await fetch(`${BASE}/api/v2/session/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ topic: 'seasons', chat_model: config.chat }),
      });
      const body = (await res.json()) as { session_id?: string; error?: string };
      if (!res.ok || !body.session_id) {
        throw new Error(body.error ?? 'start failed');
      }
      sessionId = body.session_id;
      const state = await fetch(
        `${BASE}/api/v2/session/state?session_id=${encodeURIComponent(sessionId)}`,
        { headers: { cookie } },
      );
      const json = (await state.json()) as { session: NourSession };
      return json.session;
    },
    turn: async ({ text, config }) => {
      process.stdout.write('.');
      const res = await fetch(`${BASE}/api/v2/session/turn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({
          session_id: sessionId,
          text,
          chat_model: config.chat,
          teach_model: config.teach,
          director_model: config.director,
          director_skip: config.skip,
        }),
      });
      const events = await readSse(res);
      const err = events.find((event) => event.type === 'error');
      if (err) throw new Error(String(err.message ?? 'turn failed'));
      const state = await fetch(
        `${BASE}/api/v2/session/state?session_id=${encodeURIComponent(sessionId)}&wait_director=1`,
        { headers: { cookie } },
      );
      const json = (await state.json()) as { session: NourSession };
      return json.session;
    },
  });

  console.log(
    JSON.stringify({
      outDir,
      stoppedForBudget: result.stoppedForBudget,
      reports: result.reports.length,
    }),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
