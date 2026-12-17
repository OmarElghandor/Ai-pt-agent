/**
 * Harden lesson gen: questions soft-ship (00 §7) + tool-miss classification.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyJobError } from '@/lib/v2/generation/batches/failures';
import {
  isToolChoiceMissError,
  recoverJsonFromToolMiss,
} from '@/lib/generation/openaiCompatibleClient';

describe('harden lesson gen · tool-miss classification', () => {
  it('classifyJobError: required tool miss → parse_error', () => {
    const c = classifyJobError(
      new Error(
        "Model response did not contain a call to the required tool 'submit_page'.",
      ),
    );
    assert.equal(c.kind, 'content');
    assert.equal(c.code, 'parse_error');
  });

  it('classifyJobError: AI_ToolChoiceViolationError name in message → parse_error', () => {
    const err = new Error('boom');
    err.name = 'AI_ToolChoiceViolationError';
    const c = classifyJobError(err);
    assert.equal(c.kind, 'content');
    assert.equal(c.code, 'parse_error');
  });

  it('isToolChoiceMissError detects SDK-style messages', () => {
    assert.equal(
      isToolChoiceMissError(
        new Error(
          "Model response did not contain a call to the required tool 'submit_questions'.",
        ),
      ),
      true,
    );
    assert.equal(isToolChoiceMissError(new Error('timeout')), false);
  });

  it('recoverJsonFromToolMiss extracts JSON from content text parts', () => {
    const err = {
      name: 'AI_ToolChoiceViolationError',
      message: 'no tool',
      content: [
        {
          type: 'text',
          text: 'Here is the page:\n{"page":{"blocks":[{"id":"b1"}]},"taught_eg":"تمام"}',
        },
      ],
    };
    const data = recoverJsonFromToolMiss(err);
    assert.ok(data && typeof data === 'object');
    assert.ok('page' in (data as object));
  });
});

describe('harden lesson gen · questions soft-ship contracts', () => {
  it('runQuestions demotes content fatals; jobs.ts does not throw on fatals', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const runQ = fs.readFileSync(
      path.join(
        process.cwd(),
        'lib/v2/generation/lesson/jobs/runQuestions.ts',
      ),
      'utf8',
    );
    assert.match(runQ, /fatals:\s*\[\]/);
    assert.match(runQ, /00 §7/);
    assert.match(runQ, /using template prompts/);

    const jobs = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/jobs.ts'),
      'utf8',
    );
    const questionsCase = jobs.slice(
      jobs.indexOf("case 'questions'"),
      jobs.indexOf("case 'micro'"),
    );
    assert.match(questionsCase, /never fails on content|content issues demoted/);
    assert.doesNotMatch(
      questionsCase,
      /if \(result\.fatals\?\.length\) \{\s*throw/,
    );
  });

  it('openaiCompatibleClient retries tool miss; runPage catches call failures', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const client = fs.readFileSync(
      path.join(process.cwd(), 'lib/generation/openaiCompatibleClient.ts'),
      'utf8',
    );
    assert.match(client, /isToolChoiceMissError/);
    assert.match(client, /retrying once/);
    assert.match(client, /recoverJsonFromToolMiss/);

    const runPage = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/lesson/jobs/runPage.ts'),
      'utf8',
    );
    assert.match(runPage, /tool\/call fail/);
    assert.match(runPage, /if \(attempts < 2\) continue/);
  });
});

describe('simplify lessons row · retry-failed day + UI', () => {
  it('retryFailedForDay requeues failed/blocked; route exists', async () => {
    const ctrl = await import('@/lib/v2/generation/batches/control');
    assert.equal(typeof ctrl.retryFailedForDay, 'function');

    const fs = await import('node:fs');
    const path = await import('node:path');
    const src = fs.readFileSync(
      path.join(process.cwd(), 'lib/v2/generation/batches/control.ts'),
      'utf8',
    );
    const fn = src.slice(
      src.indexOf('export async function retryFailedForDay'),
      src.indexOf('export async function pauseDayGeneration'),
    );
    assert.match(fn, /requeueFailedAndUnblock/);
    assert.match(fn, /failed.*blocked|blocked.*failed/);

    assert.ok(
      fs.existsSync(
        path.join(
          process.cwd(),
          'app/api/v2/admin/lessons/[day]/retry-failed/route.ts',
        ),
      ),
    );
  });

  it('lessons list row keeps Generate / Regenerate / صلح الفاشل only', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const page = fs.readFileSync(
      path.join(process.cwd(), 'app/(v2)/v2-admin/lessons/page.tsx'),
      'utf8',
    );
    assert.match(page, /: 'Regenerate'/);
    assert.match(page, /صلح الفاشل/);
    assert.match(page, /retryFailedDay/);
    assert.match(page, /lessons\/\$\{day\}\/retry-failed/);
    // Removed as list-row button labels (helpers may still mention them in errors).
    assert.doesNotMatch(page, /: 'Generate questions'/);
    assert.doesNotMatch(page, /: 'Regenerate story'/);
    assert.doesNotMatch(page, /: 'Generate images'/);
    assert.doesNotMatch(page, />Rerun stale</);
    assert.doesNotMatch(page, /: 'Warm audio'/);
    assert.doesNotMatch(page, />Preview</);
    assert.doesNotMatch(page, />Publish</);
  });
});
