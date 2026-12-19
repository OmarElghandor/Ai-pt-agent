import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

const root = process.cwd();

function src(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

describe('mobile micro parity', () => {
  it('topics route renders MicroTopicsHome', () => {
    const page = src('apps/mobile/app/micro/index.tsx');
    assert.match(page, /MicroTopicsHome/);
  });

  it('series route is the clip player, not a stub list', () => {
    const page = src('apps/mobile/app/micro/[series]/index.tsx');
    assert.match(page, /MicroSeriesPlayer/);
    assert.doesNotMatch(page, /MicroSeriesScreen/);
  });

  it('player posts progress actions and gates unrevealed Arabic', () => {
    const player = src('apps/mobile/src/micro/MicroSeriesPlayer.tsx');
    const sheet = src('apps/mobile/src/micro/ClipSheet.tsx');
    assert.match(player, /action: 'start'/);
    assert.match(player, /action: 'reveal'/);
    assert.match(player, /action: 'finish'/);
    assert.match(player, /action: 'review'/);
    assert.match(player, /action: 'save_line'/);
    assert.match(sheet, /visibleArabic|showAr/);
    assert.match(sheet, /PlaceholderBar/);
    assert.doesNotMatch(player, /revealed_count: revealed \+ 1/);
  });

  it('does not keep the old stub progress body', () => {
    const stub = src('apps/mobile/src/library/MicroSeries.tsx');
    assert.doesNotMatch(stub, /finished,/);
    assert.match(stub, /MicroSeriesPlayer|Redirect|redirect/i);
  });
});
