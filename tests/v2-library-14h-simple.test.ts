import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  briefContentHash,
  briefToEditorJson,
  parseEditorBrief,
  simpleListStatus,
} from '../lib/v2/library/briefEditor';
import { planLessonRun } from '../lib/v2/library/lessonGenerate';
import { BriefValidationError } from '../lib/v2/library/briefRules';
import {
  capKeyTokens,
  parseTokensOutput,
} from '../lib/v2/library/tokens';
import {
  assertAudioVoicesReady,
  estimateAudioLines,
} from '../lib/v2/library/audio';

const root = process.cwd();

describe('14h · brief editor JSON', () => {
  it('rejects unknown voice with Egyptian field message', () => {
    assert.throws(
      () =>
        parseEditorBrief(
          {
            format: 'phone_call',
            level: 3,
            setup: 'setup',
            cast: [
              { role: 'المتعلم', voice: 'yassin', learner: true },
              { role: 'صاحب', voice: 'not_a_voice' },
            ],
            beats: ['a'],
            moments: [
              { id: 'm1', direction: 'يسأل', text: '؟' },
              { id: 'm2', direction: 'يسأل', text: '؟' },
              { id: 'm3', direction: 'يتسأل', text: '؟' },
            ],
          },
          { voiceKeys: new Set(['yassin', 'carlos']) },
        ),
      (e: unknown) =>
        e instanceof BriefValidationError &&
        /cast\[1\]\.voice: مش موجود في الأصوات/.test(e.message),
    );
  });

  it('round-trips editor JSON and hashes stably', () => {
    const editor = briefToEditorJson({
      type: 'podcast',
      format: 'phone_call',
      target_level: 3,
      intro_eg: 'شفت إعلان',
      cast: [
        { voice_key: 'yassin', role_eg: 'المتعلم', learner: true },
        { voice_key: 'carlos', role_eg: 'صاحب', learner: false },
      ],
      beats: ['يعرّف نفسه'],
      moments: [
        { id: 'm1', eg: 'فيه عقد؟', direction: 'يسأل', must_say: '' },
        { id: 'm2', eg: 'باردة؟', direction: 'يسأل', must_say: '' },
        { id: 'm3', eg: 'شغال فين؟', direction: 'يتسأل', must_say: '' },
      ],
      notes_admin: 'note',
      linked_episode: 'visita-apartamento',
      places: ['landlord'],
      must_have_phrases: [],
    });
    const input = parseEditorBrief(editor, {
      voiceKeys: new Set(['yassin', 'carlos']),
    });
    const h1 = briefContentHash(input);
    const h2 = briefContentHash(input);
    assert.equal(h1, h2);
    assert.equal(input.intro_eg, 'شفت إعلان');
    assert.equal(input.cast[1].voice_key, 'carlos');
  });

  it('simple list status maps draft / has_lesson / published', () => {
    assert.equal(simpleListStatus({ status: 'draft', lines: [] }), 'draft');
    assert.equal(
      simpleListStatus({
        status: 'draft',
        stages: { script: { status: 'ready' } },
      }),
      'has_lesson',
    );
    assert.equal(simpleListStatus({ status: 'published' }), 'published');
  });
});

describe('14h · lesson regen plan', () => {
  it('asks confirm when brief changed', () => {
    const plan = planLessonRun({
      brief_hash: 'bbb',
      script_brief_hash: 'aaa',
      has_script: true,
      audio_incomplete: true,
      confirm_rescript: false,
    });
    assert.equal(plan.action, 'need_confirm');
  });

  it('full chain when confirm after brief change', () => {
    const plan = planLessonRun({
      brief_hash: 'bbb',
      script_brief_hash: 'aaa',
      has_script: true,
      audio_incomplete: true,
      confirm_rescript: true,
    });
    assert.equal(plan.action, 'full');
  });

  it('audio_only when same brief and audio incomplete', () => {
    const plan = planLessonRun({
      brief_hash: 'aaa',
      script_brief_hash: 'aaa',
      has_script: true,
      audio_incomplete: true,
    });
    assert.equal(plan.action, 'audio_only');
  });

  it('full when no script yet', () => {
    const plan = planLessonRun({
      brief_hash: 'aaa',
      script_brief_hash: null,
      has_script: false,
      audio_incomplete: true,
    });
    assert.equal(plan.action, 'full');
  });
});

describe('14h · tokens key + audio skip + voices gate', () => {
  it('parseTokensOutput keeps key and caps at 5', () => {
    const data = {
      lines: [
        {
          line_index: 0,
          tokens: Array.from({ length: 7 }, (_, i) => ({
            surface: `w${i}`,
            lemma: `w${i}`,
            pos: 'noun',
            meaning_ar: 'م',
            key: true,
          })),
        },
      ],
    };
    const parsed = parseTokensOutput(data, [0]);
    assert.ok(parsed.lines);
    const keys = parsed.lines![0].tokens.filter((t) => t.key);
    assert.equal(keys.length, 5);
  });

  it('capKeyTokens is exported and stable', () => {
    const capped = capKeyTokens(
      [
        {
          line_index: 0,
          tokens: [
            {
              surface: 'a',
              lemma: 'a',
              pos: 'noun',
              meaning_ar: '',
              key: true,
            },
            {
              surface: 'b',
              lemma: 'b',
              pos: 'noun',
              meaning_ar: '',
              key: true,
            },
          ],
        },
      ],
      1,
    );
    assert.equal(capped[0].tokens.filter((t) => t.key).length, 1);
  });

  it('unchanged audio lines are never rebuilt (cost 0)', () => {
    const est = estimateAudioLines([
      { tl: 'ola', audio_key: 'x', audio_stale: false },
      { tl: 'mundo', audio_key: null, audio_stale: true },
    ]);
    assert.equal(est.lines[0].cost_chars, 0);
    assert.equal(est.build_chars, 5);
  });

  it('missing voice stops before ElevenLabs', () => {
    const gate = assertAudioVoicesReady(['yassin', 'carlos'], {
      env: { ELEVENLABS_API_KEY: 'k' },
      requireApiKey: true,
    });
    // Without LIBRARY_VOICE_* set, not ok
    assert.equal(gate.ok, false);
    assert.ok(gate.missing.length >= 1);
  });
});

describe('14h · wiring', () => {
  it('lesson route and job kind exist', () => {
    const route = readFileSync(
      join(root, 'app/api/v2/admin/library/episodes/[slug]/lesson/route.ts'),
      'utf8',
    );
    assert.match(route, /denyUnlessV2Admin/);
    assert.match(route, /startLessonGenerate/);
    assert.match(route, /runLessonJob/);

    const jobs = readFileSync(join(root, 'lib/v2/library/jobs.ts'), 'utf8');
    assert.match(jobs, /library_lesson/);

    const publish = readFileSync(
      join(root, 'lib/v2/library/publish.ts'),
      'utf8',
    );
    assert.match(publish, /فيه سكريبت/);
    assert.doesNotMatch(publish, /الـ brief معتمد/);

    const ui = readFileSync(
      join(root, 'components/v2/admin/LibraryEpisodeSimpleAdmin.tsx'),
      'utf8',
    );
    assert.match(ui, /ولّد الدرس/);
    assert.match(ui, /ولّد الصور/);
    assert.match(ui, /رجّع للأصل/);
  });

  it('publish switch disabled reason when audio missing is documented in UI', () => {
    const ui = readFileSync(
      join(root, 'components/v2/admin/LibraryEpisodeSimpleAdmin.tsx'),
      'utf8',
    );
    assert.match(ui, /library-publish-toggle/);
    assert.match(ui, /!publish\?\.ok/);
  });
});
