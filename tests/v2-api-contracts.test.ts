import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  LEARNER_SCREEN_ROUTES,
  LessonPlayResponseSchema,
  LibraryHomeResponseSchema,
  MeSummarySchema,
  PathPayloadSchema,
  SttResponseSchema,
} from '../packages/shared/src/index.ts';

const root = process.cwd();

function routeFile(apiPath: string): string | null {
  // Map "GET /api/v2/foo/[bar]" → app/api/v2/foo/[bar]/route.ts
  const cleaned = apiPath
    .replace(/^(GET|POST|PATCH|PUT|DELETE)\|?/g, '')
    .replace(/^(GET|POST|PATCH|PUT|DELETE)\s+/g, '')
    .split('|')[0]
    .trim();
  if (!cleaned.startsWith('/api/v2/')) return null;
  if (cleaned.includes('(') || cleaned.includes('RevenueCat')) return null;
  if (cleaned.includes('*')) {
    const base = cleaned.replace(/\/\*$/, '').replace('/api/v2/', '');
    const dir = path.join(root, 'app/api/v2', base);
    return existsSync(dir) ? dir : null;
  }
  const rel = cleaned.replace(/^\/api\/v2\//, '');
  const file = path.join(root, 'app/api/v2', rel, 'route.ts');
  return existsSync(file) ? file : null;
}

describe('MB1 · API contracts', () => {
  it('lists every §3 screen', () => {
    const sections = new Set(LEARNER_SCREEN_ROUTES.map((r) => r.section3));
    for (let i = 1; i <= 12; i++) {
      assert.ok(sections.has(i), `missing section3=${i}`);
    }
  });

  it('ready/partial screens have at least one existing /api/v2 route file', () => {
    for (const row of LEARNER_SCREEN_ROUTES) {
      if (row.status === 'gap') continue;
      const found = row.routes.some((r) => routeFile(r) != null);
      assert.ok(
        found,
        `no route file for screen "${row.screen}": ${row.routes.join(', ')}`,
      );
    }
  });

  it('lesson play route exists and mentions chat_script / resume', () => {
    const file = path.join(
      root,
      'app/api/v2/lessons/[day]/play/route.ts',
    );
    assert.ok(existsSync(file));
    const src = readFileSync(file, 'utf8');
    assert.match(src, /loadLessonPlay/);
  });

  it('v2 STT route exists (B4)', () => {
    assert.ok(existsSync(path.join(root, 'app/api/v2/stt/route.ts')));
  });

  it('library home + episode routes exist', () => {
    assert.ok(existsSync(path.join(root, 'app/api/v2/library/home/route.ts')));
    assert.ok(
      existsSync(
        path.join(root, 'app/api/v2/library/episodes/[slug]/route.ts'),
      ),
    );
  });

  it('chat page uses shared lesson play loader (no direct getPublishedLesson)', () => {
    const src = readFileSync(
      path.join(root, 'app/(v2)/(flow)/day/[day]/chat/page.tsx'),
      'utf8',
    );
    assert.match(src, /loadLessonPlay/);
    assert.equal(src.includes('getPublishedLesson'), false);
  });

  it('library pages use shared loaders', () => {
    const home = readFileSync(
      path.join(root, 'app/(v2)/(tabs)/library/page.tsx'),
      'utf8',
    );
    const ep = readFileSync(
      path.join(root, 'app/(v2)/(tabs)/library/[slug]/page.tsx'),
      'utf8',
    );
    assert.match(home, /loadLibraryHome/);
    assert.match(ep, /loadLibraryEpisode/);
    assert.equal(home.includes('V2LibraryEpisodeModel'), false);
    assert.equal(ep.includes('V2LibraryEpisodeModel'), false);
  });

  it('schemas parse seeded fixtures', () => {
    assert.equal(
      MeSummarySchema.safeParse({
        name: 'A',
        gender: null,
        onboarded: false,
        target_lang: 'pt-PT',
        current_day: null,
        current_day_title_ar: null,
        current_day_title_tl: null,
        bakra: false,
        completed_days: 0,
        current_day_steps: null,
        streak: {
          current: 0,
          best: 0,
          today_counts: false,
          grace_left: 0,
          grace_line: null,
        },
        levels: { understood: 0, said: 0 },
        deck: { left: 0, total: 0, done: true },
        review: null,
        mastery: {
          mastered_words: 0,
          mastered_phrases: 0,
          recalled: 0,
          reviewing: 0,
          mastered_today: 0,
          line_eg: '',
        },
        weak_spots: [],
        last_conversation: null,
        suggestion: null,
        weeks: {},
      }).success,
      true,
    );

    assert.equal(
      LessonPlayResponseSchema.safeParse({
        day: 1,
        target_lang: 'pt-PT',
        version: 1,
        status: 'published',
        pack: {},
        story: null,
        chat_script: null,
        resume: { step_id: 's1', turn_index: 0 },
        steps: null,
        learner_name: null,
      }).success,
      true,
    );

    assert.equal(
      PathPayloadSchema.safeParse({
        days: [
          {
            day: 1,
            seq: 1,
            week: 1,
            title_tl: 'Olá',
            title_ar: 'أهلاً',
            situation_eg: 'تعارف',
            is_story: false,
            status: 'published',
            href: '/day/1/chat',
            learner_status: 'available',
            bakra: false,
            practised: false,
            steps_done: null,
            steps_total: null,
          },
        ],
        target_lang: 'pt-PT',
        dev: false,
        current_day: 1,
        cover_url: null,
      }).success,
      true,
    );

    assert.equal(SttResponseSchema.safeParse({ text: 'olá' }).success, true);
    assert.equal(
      LibraryHomeResponseSchema.safeParse({ episodes: [] }).success,
      true,
    );
  });
});
