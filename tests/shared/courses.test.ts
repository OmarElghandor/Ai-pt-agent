import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_COURSE_ID,
  resolveActiveCourse,
  COURSE_REGISTRY,
} from '../../packages/shared/src/courses.ts';

describe('@a-z-talkie/shared courses', () => {
  it('defaults missing active_course to arz-pt-PT-portugal', () => {
    assert.equal(resolveActiveCourse(null), DEFAULT_COURSE_ID);
    assert.equal(resolveActiveCourse(undefined), DEFAULT_COURSE_ID);
    assert.equal(resolveActiveCourse('nope'), DEFAULT_COURSE_ID);
  });

  it('keeps a known course id', () => {
    assert.equal(resolveActiveCourse('arz-en'), 'arz-en');
  });

  it('registers existing pair as live portugal course', () => {
    const row = COURSE_REGISTRY.find((c) => c.id === DEFAULT_COURSE_ID);
    assert.ok(row);
    assert.equal(row?.pairId, 'arz-pt-PT');
    assert.equal(row?.status, 'live');
  });

  it('keeps arz-en in dev until Track C content exists', () => {
    const row = COURSE_REGISTRY.find((c) => c.id === 'arz-en');
    assert.equal(row?.status, 'dev');
  });
});
