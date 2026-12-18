import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import {
  advanceDeckSessionQueue,
  DECK_SESSION_RELEARN,
  consumeConvoTag,
  remainingChips,
  resumeToTurnIndex,
  shouldShowReactOk,
  directionForUiLocale,
  directionForRtLang,
  pickTemplate,
  type LessonChatTurn,
} from '../../packages/shared/src/index.ts';

const sharedRoot = path.join(process.cwd(), 'packages/shared/src');

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, name.name);
    if (name.isDirectory()) out.push(...collectTsFiles(p));
    else if (name.name.endsWith('.ts')) out.push(p);
  }
  return out;
}

describe('MB2 · lifted shared logic', () => {
  it('shared src has no react-dom / next / @/ imports', () => {
    const files = collectTsFiles(sharedRoot);
    assert.ok(files.length > 5);
    for (const file of files) {
      const src = readFileSync(file, 'utf8');
      assert.equal(
        /from ['"]react['"]|from ['"]react-dom|from ['"]next\/|from ['"]@\//.test(
          src,
        ),
        false,
        `forbidden import in ${path.relative(process.cwd(), file)}`,
      );
    }
  });

  it('advanceDeckSessionQueue matches layer-B rules', () => {
    const next = advanceDeckSessionQueue({
      queue: ['a', 'b', 'c'],
      item_id: 'a',
      rating: 'again',
      againCounts: new Map(),
      plan: DECK_SESSION_RELEARN,
    });
    assert.ok(next.remaining.includes('a'));
    assert.equal(next.remaining[0], 'b');
  });

  it('consumeConvoTag parses a leading id', () => {
    const r = consumeConvoTag('[q1] Olá', ['q1', 'q2']);
    assert.equal(r.complete, true);
    assert.equal(r.tag, 'q1');
    assert.equal(r.rest, 'Olá');
  });

  it('lesson chat helpers work', () => {
    assert.equal(shouldShowReactOk(0), true);
    assert.equal(shouldShowReactOk(1), false);
    assert.deepEqual(
      remainingChips([{ id: 'ok' }, { id: 'why' }], ['why']).map((c) => c.id),
      ['ok'],
    );
    const turns = [
      { index: 0, stepId: 'a', stepTitle: 'A', transitionKey: 't0', teacher: [], content: { kind: 'item' }, chips: [] },
      { index: 1, stepId: 'b', stepTitle: 'B', transitionKey: 't1', teacher: [], content: { kind: 'item' }, chips: [], itemIndex: 0 },
    ] as LessonChatTurn[];
    assert.equal(resumeToTurnIndex(turns, { step_id: 'b', item_index: 0 }), 1);
    assert.ok(pickTemplate('open', new Set(), 0));
  });

  it('direction helpers', () => {
    assert.equal(directionForUiLocale('ar-EG'), 'rtl');
    assert.equal(directionForUiLocale('en'), 'ltr');
    assert.equal(directionForRtLang('eg'), 'rtl');
    assert.equal(directionForRtLang('tl'), 'ltr');
  });
});
