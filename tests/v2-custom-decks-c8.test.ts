import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

describe('C8 · promote wiring', () => {
  it('promote module keeps same item ids and marks source promoted', () => {
    const src = readFileSync(
      path.join(process.cwd(), 'lib/v2/decks/promote.ts'),
      'utf8',
    );
    assert.match(src, /item_ids:\s*\[\.\.\.\(src\.item_ids/);
    assert.match(src, /status:\s*'promoted'/);
    assert.match(src, /status:\s*'official'/);
    assert.match(src, /visibility:\s*'hidden'/);
  });

  it('admin promote routes exist', () => {
    const promote = readFileSync(
      path.join(
        process.cwd(),
        'app/api/v2/admin/custom-decks/[id]/promote/route.ts',
      ),
      'utf8',
    );
    assert.match(promote, /createOfficialDraftFromCustom/);
    const official = readFileSync(
      path.join(
        process.cwd(),
        'app/api/v2/admin/official-decks/[id]/route.ts',
      ),
      'utf8',
    );
    assert.match(official, /publishOfficialDeck/);
    assert.match(official, /enqueueDeckImages/);
    // Official deck images: enqueue jobs + after() drain (survives Vercel response).
    assert.match(official, /drainDeckImageJobs/);
    assert.match(official, /after\(async \(\) =>/);
    assert.doesNotMatch(official, /void drainDeckImageJobs/);
    // Drain also when jobs were already pending (stuck queued).
    assert.match(
      official,
      /result\.enqueued > 0 \|\| result\.pending > 0/,
    );
    assert.match(official, /drain=\$\{started \? 'start' : 'skip'\}/);
  });
});

describe('C8 · deck image enqueue is job-based', () => {
  it('enqueueDeckImages skips ready keys and creates image jobs', () => {
    const src = readFileSync(
      path.join(process.cwd(), 'lib/v2/decks/images.ts'),
      'utf8',
    );
    assert.match(src, /Jobs only — never generates/);
    assert.match(src, /statusByKey\.get\(c\.key\) !== 'ready'/);
    assert.match(src, /V2JobModel\(\)\.create/);
    assert.match(src, /pending:/);
    assert.match(src, /countPendingOfficialImageJobs/);
    assert.match(src, /activeImageJobForKey/);
    assert.doesNotMatch(src, /await generateContentImage/);
  });

  it('bulk official drain starts on pending as well as enqueued', () => {
    const bulk = readFileSync(
      path.join(
        process.cwd(),
        'app/api/v2/admin/flashcards/images/bulk/route.ts',
      ),
      'utf8',
    );
    assert.match(
      bulk,
      /result\.totals\.enqueued > 0 \|\| result\.totals\.pending > 0/,
    );
    const bulkLib = readFileSync(
      path.join(process.cwd(), 'lib/v2/decks/bulkImages.ts'),
      'utf8',
    );
    assert.match(bulkLib, /pending:/);
    assert.match(bulkLib, /pending \+= r\.pending/);
  });
});

