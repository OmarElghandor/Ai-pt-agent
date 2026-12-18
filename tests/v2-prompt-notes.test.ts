import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  appendPromptNote,
  getDaySpec,
  type DaySpec,
} from '../lib/v2/generation/lesson/daySpec';

function withNote(
  job: keyof NonNullable<DaySpec['prompt_notes']>,
  note: string,
): DaySpec {
  const base = getDaySpec('pt-PT', 8);
  return {
    ...base,
    prompt_notes: { ...base.prompt_notes, [job]: note },
  };
}

describe('appendPromptNote · per job', () => {
  const jobs = [
    'story',
    'items',
    'pages',
    'questions',
    'micro',
    'real_world',
  ] as const;

  for (const job of jobs) {
    it(`${job}: note in the spec appears in the prompt`, () => {
      const unique = `UNIQUE_NOTE_${job}_xyz`;
      const spec = withNote(job, unique);
      const out = appendPromptNote(`STAGE: ${job.toUpperCase()}`, spec, job);
      assert.match(out, new RegExp(`DAY_PROMPT_NOTES \\(${job}\\):`));
      assert.ok(out.includes(unique), `missing ${unique} in:\n${out}`);
    });
  }

  it('empty note leaves the prompt unchanged', () => {
    const spec = withNote('story', '   ');
    const base = 'STAGE: STORY';
    assert.equal(appendPromptNote(base, spec, 'story'), base);
  });

  it('day 8 story note is appended for the story job', () => {
    const spec = getDaySpec('pt-PT', 8);
    const out = appendPromptNote('STAGE: STORY ONLY', spec, 'story');
    assert.match(out, /DAY_PROMPT_NOTES \(story\):/);
    assert.match(out, /Manuel/);
  });

  it('day 2 pages note is appended for the pages (outline) job', () => {
    const spec = getDaySpec('pt-PT', 2);
    assert.ok(spec.prompt_notes.pages?.trim());
    const out = appendPromptNote('STAGE: OUTLINE ONLY', spec, 'pages');
    assert.match(out, /DAY_PROMPT_NOTES \(pages\):/);
    assert.ok(out.includes(spec.prompt_notes.pages!.trim()));
  });
});

describe('jobs call appendPromptNote', () => {
  it('runStory wires appendPromptNote for story', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(
        new URL('../lib/v2/generation/lesson/jobs/runStory.ts', import.meta.url),
        'utf8',
      ),
    );
    assert.match(src, /appendPromptNote\(\s*user,\s*spec,\s*'story'\s*\)/);
  });

  it('runItems wires appendPromptNote for items', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(
        new URL('../lib/v2/generation/lesson/jobs/runItems.ts', import.meta.url),
        'utf8',
      ),
    );
    assert.match(src, /appendPromptNote\(\s*user,\s*daySpec,\s*'items'\s*\)/);
  });

  it('runOutline wires appendPromptNote for pages', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(
        new URL(
          '../lib/v2/generation/lesson/jobs/runOutline.ts',
          import.meta.url,
        ),
        'utf8',
      ),
    );
    assert.match(src, /appendPromptNote\(\s*user,\s*daySpec,\s*'pages'\s*\)/);
  });

  it('runQuestions wires appendPromptNote for questions', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(
        new URL(
          '../lib/v2/generation/lesson/jobs/runQuestions.ts',
          import.meta.url,
        ),
        'utf8',
      ),
    );
    assert.match(
      src,
      /appendPromptNote\(\s*user,\s*daySpec,\s*'questions'\s*\)/,
    );
  });

  it('runMicro wires appendPromptNote for micro', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(
        new URL('../lib/v2/generation/lesson/jobs/runMicro.ts', import.meta.url),
        'utf8',
      ),
    );
    assert.match(src, /appendPromptNote\(\s*user,\s*spec,\s*'micro'\s*\)/);
  });

  it('runRealWorld wires appendPromptNote for real_world', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync(
        new URL(
          '../lib/v2/generation/lesson/jobs/runRealWorld.ts',
          import.meta.url,
        ),
        'utf8',
      ),
    );
    assert.match(
      src,
      /appendPromptNote\(\s*user,\s*daySpec,\s*'real_world'\s*\)/,
    );
  });
});
