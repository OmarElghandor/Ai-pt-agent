import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  groupChatBubbles,
  visibleBubbleGroups,
} from '../lib/v2/chat/groupBubbles';
import {
  chatLineTag,
  createIncrementalPtParser,
  dropGarbageLines,
  extractPtOnly,
  filterNonTeachReply,
  isGarbageChatLine,
  parsePtLine,
  parsePtReply,
  stripPtTransliteration,
} from '../lib/v2/chat/parsePtSpans';
import {
  stripArabicFromPt,
  toTtsSegments,
} from '../lib/v2/chat/ttsSegments';
import {
  NOUR_OMNI_SPEAKER,
  NOUR_PT_VOICE,
} from '../lib/v2/chat/voices';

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

  it('filterNonTeachReply returns empty when only MIX lines', () => {
    const raw = 'بنقول <pt>à</pt> مش a.';
    assert.equal(parsePtReply(raw)[0]?.kind, 'mix');
    assert.equal(filterNonTeachReply(raw, false), '');
  });

  it('isGarbageChatLine drops parenthesised Latin and untagged Latin in Arabic', () => {
    assert.equal(isGarbageChatLine('(curriglia)أ'), true);
    assert.equal(isGarbageChatLine('الكلمة curriglia دي'), true);
    assert.equal(isGarbageChatLine('<pt>Queria</pt> = عايز (بأدب)'), false);
    assert.equal(isGarbageChatLine('<pt>Posso pagar com cartão?</pt>'), false);
    assert.equal(isGarbageChatLine('هنبني الجملة كده:'), false);
  });

  it('dropGarbageLines keeps Build glosses and drops junk', () => {
    const raw = [
      'هنبني الجملة كده:',
      '<pt>Queria</pt> = عايز بأدب',
      '(curriglia)أ',
      '<pt>Queria pedir uns dias de férias.</pt>',
      'عايز تجربها؟',
    ].join('\n');
    const out = dropGarbageLines(raw);
    assert.doesNotMatch(out, /curriglia/);
    assert.match(out, /هنبني/);
    assert.match(out, /Queria pedir/);
    assert.match(out, /عايز تجربها/);
  });
});

describe('toTtsSegments', () => {
  it('splits mixed lines into ordered eg / pt / eg segments', () => {
    const line = parsePtLine('الـ <pt>à</pt> دي معناها على');
    assert.equal(line.kind, 'mix');
    const segs = toTtsSegments(line);
    assert.equal(segs.length, 3);
    assert.equal(segs[0]!.kind, 'eg');
    assert.match(segs[0]!.text, /الـ/);
    assert.equal(segs[0]!.voiceId, NOUR_OMNI_SPEAKER);
    assert.equal(segs[1]!.kind, 'pt');
    assert.equal(segs[1]!.text, 'à');
    assert.equal(segs[1]!.voiceId, NOUR_PT_VOICE);
    assert.equal(segs[2]!.kind, 'eg');
    assert.match(segs[2]!.text, /دي معناها على/);
  });

  it('strips lone Arabic letters inside <pt> for TTS only', () => {
    const line = parsePtLine('<pt>à على</pt>');
    assert.equal(stripArabicFromPt('à على'), 'à');
    const segs = toTtsSegments(line);
    assert.equal(segs.length, 1);
    assert.equal(segs[0]!.kind, 'pt');
    assert.equal(segs[0]!.text, 'à');
    // Display span keeps original text
    assert.ok(line.spans[0]!.text.includes('على') || line.spans[0]!.text.includes('à'));
  });

  it('promotes untagged Latin to pt segments', () => {
    const line = parsePtLine('Olá amigo');
    const segs = toTtsSegments(line);
    assert.equal(segs.length, 1);
    assert.equal(segs[0]!.kind, 'pt');
    assert.equal(segs[0]!.text, 'Olá amigo');
  });

  it('drops empty PT segments after Arabic strip', () => {
    const line = parsePtLine('هنا <pt>ب</pt> تمام');
    const segs = toTtsSegments(line);
    assert.ok(segs.every((s) => s.text.trim().length > 0));
    assert.ok(!segs.some((s) => s.kind === 'pt' && !/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(s.text)));
  });
});

describe('groupChatBubbles', () => {
  it('groups build replies into build / sentence / note', () => {
    const lines = parsePtReply(
      [
        'هنبني الجملة كده:',
        '<pt>Queria</pt> = عايز بأدب',
        '<pt>pedir</pt> = أطلب',
        '<pt>Queria pedir uns dias de férias.</pt>',
        'ليه «há»؟',
        'عايز تجربها؟',
      ].join('\n'),
    );
    const groups = groupChatBubbles(lines);
    assert.equal(groups.length, 3);
    assert.equal(groups[0]!.kind, 'build');
    assert.equal(groups[0]!.lines.length, 3);
    assert.equal(groups[1]!.kind, 'sentence');
    assert.equal(groups[1]!.lines[0]!.kind, 'pt');
    assert.equal(groups[2]!.kind, 'note');
    assert.equal(groups[2]!.lines.length, 2);
  });

  it('merges consecutive PT chat lines into one group', () => {
    const lines = parsePtReply(
      [
        '<pt>Chove bastante, sim.</pt>',
        '<pt>Por isso levo um casaco.</pt>',
        '<pt>É melhor estar preparado, não é?</pt>',
      ].join('\n'),
    );
    const groups = groupChatBubbles(lines);
    assert.equal(groups.length, 1);
    assert.equal(groups[0]!.kind, 'pt');
    assert.equal(groups[0]!.lines.length, 3);
  });

  it('never returns more than 3 groups', () => {
    const lines = parsePtReply(
      [
        '<pt>Olá!</pt>',
        'تمام؟',
        '<pt>Como estás?</pt>',
        'قوليلي.',
        '<pt>Trabalhaste?</pt>',
        'إيه رأيك؟',
      ].join('\n'),
    );
    const groups = groupChatBubbles(lines);
    assert.ok(groups.length <= 3);
  });

  it('visibleBubbleGroups clips lines inside a group', () => {
    const lines = parsePtReply(
      [
        '<pt>Linha um.</pt>',
        '<pt>Linha dois.</pt>',
        '<pt>Linha três.</pt>',
      ].join('\n'),
    );
    const partial = visibleBubbleGroups(lines, 2);
    assert.equal(partial.length, 1);
    assert.equal(partial[0]!.lines.length, 2);
  });
});
