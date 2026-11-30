import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  chatLineTag,
  createIncrementalPtParser,
  extractPtOnly,
  filterNonTeachReply,
  parsePtLine,
  parsePtReply,
  stripPtTransliteration,
} from '../lib/v2/chat/parsePtSpans';

describe('chat <pt> span parser', () => {
  it('classifies all-PT, Egyptian, and mixed lines', () => {
    assert.equal(parsePtLine('<pt>Olá, tudo bem?</pt>').kind, 'pt');
    assert.equal(parsePtLine('إزيك؟').kind, 'eg');
    assert.equal(
      parsePtLine('الـ <pt>à</pt> هنا زي «على».').kind,
      'mix',
    );
    assert.equal(chatLineTag('mix'), '[MIX]');
  });

  it('parses tagged replies in order', () => {
    const parts = parsePtReply(
      '<pt>Vira à direita.</pt>\nهنا الـ <pt>à</pt> زي «على».\n<pt>Depois segue em frente!</pt>',
    );
    assert.equal(parts.length, 3);
    assert.equal(parts[0].kind, 'pt');
    assert.equal(parts[1].kind, 'mix');
    assert.equal(parts[2].kind, 'pt');
  });

  it('promotes untagged Latin to PT and closes unclosed tags', () => {
    const line = parsePtLine('بنقول <pt>preciso مش مكتمل');
    assert.ok(line.spans.some((s) => s.kind === 'pt' && s.text.includes('preciso')));
    const latin = parsePtLine('Olá amigo');
    assert.equal(latin.kind, 'pt');
  });

  it('strips Arabic-letter transliteration after PT', () => {
    assert.equal(
      stripPtTransliteration('<pt>quanto</pt> (كوانتو) custa?'),
      '<pt>quanto</pt> custa?',
    );
    assert.equal(
      stripPtTransliteration('quanto (كوانتو)'),
      'quanto',
    );
  });

  it('extracts detagged PT-only text', () => {
    assert.equal(
      extractPtOnly(
        '<pt>No Cairo?</pt>\nالقاهرة بتاخد <pt>o</pt>.\n<pt>Moras lá?</pt>',
      ),
      'No Cairo? o Moras lá?',
    );
  });

  it('emits lines incrementally while streaming', () => {
    const s = createIncrementalPtParser();
    assert.deepEqual(s.push('<pt>Vira à '), []);
    const first = s.push('direita.</pt>\nهنا ');
    assert.equal(first.length, 1);
    assert.equal(first[0].kind, 'pt');
    assert.equal(first[0].text, 'Vira à direita.');
    assert.deepEqual(s.push('الـ <pt>à</pt> زي «على».'), []);
    const second = s.flush();
    assert.equal(second.length, 1);
    assert.ok(second[0].kind === 'eg' || second[0].kind === 'mix');
  });

  it('filterNonTeachReply drops MIX on non-teach, keeps PT and pure EG', () => {
    const raw =
      '<pt>Sim, vira à direita.</pt>\n«يمين» بتيجي <pt>à direita</pt>.\nتمام كده.';
    const filtered = filterNonTeachReply(raw, false);
    const lines = parsePtReply(filtered);
    assert.equal(lines.some((l) => l.kind === 'mix'), false);
    assert.ok(lines.some((l) => l.kind === 'pt'));
    assert.ok(lines.some((l) => l.kind === 'eg'));
    assert.match(filtered, /Sim, vira à direita/);
    assert.match(filtered, /تمام كده/);
    assert.doesNotMatch(filtered, /يمين/);
  });

  it('filterNonTeachReply leaves MIX on teach turns', () => {
    const raw =
      '<pt>Quanto custa isto?</pt>\nكلمة <pt>isto</pt> دي معناها «ده».';
    assert.equal(filterNonTeachReply(raw, true), raw);
  });

  it('filterNonTeachReply falls back when only MIX lines', () => {
    const raw = 'بنقول <pt>à</pt> مش a.';
    assert.equal(parsePtReply(raw)[0]?.kind, 'mix');
    assert.equal(filterNonTeachReply(raw, false), raw);
  });
});
