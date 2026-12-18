import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyFlushResults } from '../../packages/shared/src/offline/answerQueueLogic.ts';

describe('offline answer queue FIFO', () => {
  it('stops after first failure and keeps order', () => {
    const q = [
      { id: '1', path: '/a', body: {}, enqueuedAt: 't1' },
      { id: '2', path: '/a', body: {}, enqueuedAt: 't2' },
      { id: '3', path: '/a', body: {}, enqueuedAt: 't3' },
    ];
    const left = applyFlushResults(q, ['ok', 'fail', 'ok']);
    assert.deepEqual(
      left.map((x) => x.id),
      ['2', '3'],
    );
  });

  it('clears when all succeed', () => {
    const q = [
      { id: '1', path: '/a', body: {}, enqueuedAt: 't1' },
      { id: '2', path: '/a', body: {}, enqueuedAt: 't2' },
    ];
    assert.deepEqual(applyFlushResults(q, ['ok', 'ok']), []);
  });
});
