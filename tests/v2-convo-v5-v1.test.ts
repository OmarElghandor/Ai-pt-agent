import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  parseTutorSegments,
  parseTutorSegmentBody,
  visibleTutorStreamText,
} from '@/lib/v2/convo/tutor/parseSegments';
import { buildTutorPrompt } from '@/lib/v2/convo/tutor/buildTutorPrompt';
import { FREE_TALK_PERSONA_ID } from '@/lib/v2/convo/tutor/types';
import { requirePersona, clearPersonasCache } from '@/lib/v2/convo/topics';
import { reduceFreeTalkStream } from '@/components/v2/convo/freeTalkStreamReduce';
import type { ConvoTurnStreamEvent } from '@/lib/v2/convo/turn';

describe('conversations v5 V1 · tutor segments', () => {
  it('parses EG:/PT: segments into one bilingual reply', () => {
    const raw = [
      'EG: عشان نقول يمين بنقول',
      'PT: à direita 👉',
      'EG: جرّب تقولها:',
      'PT: O café é à direita?',
      'AR: لكي نقول يمين نقول إلى اليمين. جرب أن تقولها.',
      'GOALS: dir.direita',
    ].join('\n');

    const parsed = parseTutorSegments(raw);
    assert.equal(parsed.decision, 'ok');
    assert.equal(parsed.segments.length, 4);
    assert.equal(parsed.segments[0]?.type, 'eg');
    assert.equal(parsed.segments[1]?.type, 'tl');
    assert.equal(parsed.segments[1]?.text, 'à direita 👉');
    assert.match(parsed.pt, /à direita/);
    assert.match(parsed.eg, /يمين/);
    assert.deepEqual(parsed.reported_goal_ids, ['dir.direita']);
  });

  it('visible stream hides AR and GOALS', () => {
    const visible = visibleTutorStreamText(
      'EG: أهلاً\nPT: Olá!\nAR: مرحبا\nGOALS: -',
    );
    assert.match(visible, /Olá/);
    assert.doesNotMatch(visible, /GOALS/);
    assert.doesNotMatch(visible, /مرحبا/);
  });

  it('parseTutorSegmentBody tolerates plain PT without labels', () => {
    const segs = parseTutorSegmentBody('Olá! Tudo bem?');
    // Without labels the body parser returns empty; parseTutorSegments falls back.
    assert.equal(segs.length, 0);
    const parsed = parseTutorSegments('Olá! Tudo bem?\nAR: مرحبا\nGOALS: -');
    assert.equal(parsed.segments.length, 1);
    assert.equal(parsed.segments[0]?.type, 'tl');
  });

  it('buildTutorPrompt has six labelled parts PERSONA…ANSWER', () => {
    clearPersonasCache();
    const persona = requirePersona(FREE_TALK_PERSONA_ID);
    const built = buildTutorPrompt({
      personaJson: JSON.stringify(persona),
      topicTitle: 'Direções',
      facts: ['Moro em Amadora'],
      eventLine: 'learner replied',
      nowLine: 'move: teach · item: à direita',
      lastExchanges: [],
      learnerAnswer: 'olá',
    });
    assert.equal(built.parts.length, 6);
    assert.deepEqual(
      built.parts.map((p) => p.label),
      [
        'PERSONA',
        'THREAD',
        'EVENT',
        'NOW',
        'LAST 3 EXCHANGES',
        'ANSWER',
      ],
    );
    assert.match(persona.style, /Egyptian|egyptian|مصр/i);
  });

  it('Nour persona is bilingual (no “never switches to Arabic”)', () => {
    clearPersonasCache();
    const nour = requirePersona('nour');
    assert.doesNotMatch(nour.style, /Never switches to Arabic/i);
    assert.match(nour.who, /Egyptian Arabic|bilingual|Egyptian/i);
  });

  it('mixed segments reduce to one character bubble', () => {
    let state = {
      bubbles: [] as import('@/components/v2/convo/types').TalkBubble[],
      streamBubbleId: null as string | null,
      correctionIndex: 0,
    };
    const events: ConvoTurnStreamEvent[] = [
      { type: 'reaction_reset', text: 'à direita' },
      {
        type: 'bubble_ar',
        ar: 'لكي نقول يمين',
        pt: 'à direita. O café é à direita?',
        segments: [
          { type: 'eg', text: 'عشان نقول يمين بنقول' },
          { type: 'tl', text: 'à direita 👉' },
          { type: 'tl', text: 'O café é à direita?' },
        ],
      },
    ];
    for (const event of events) {
      state = reduceFreeTalkStream(state, event, {
        newId: (p) => `${p}-1`,
      });
    }
    const chars = state.bubbles.filter((b) => b.role === 'character');
    assert.equal(chars.length, 1);
    const bubble = chars[0]!;
    assert.ok(bubble.role === 'character');
    assert.ok(bubble.segments?.length === 3);
    assert.equal(bubble.final, true);
    // One bubble — not a separate coach card.
    assert.equal(
      state.bubbles.filter((b) => b.role === 'coach').length,
      0,
    );
  });

  it('role-play coach note path still accepted by stream types', () => {
    // Scenes emit coach_eg on bubble_ar; reducer still nests it.
    let state = {
      bubbles: [] as import('@/components/v2/convo/types').TalkBubble[],
      streamBubbleId: null as string | null,
      correctionIndex: 0,
    };
    state = reduceFreeTalkStream(
      state,
      {
        type: 'bubble_ar',
        ar: 'من فضلك',
        pt: 'Um café, se faz favor.',
        coach_eg: 'قول الطلب بأدب',
      },
      { newId: (p) => `${p}-scene` },
    );
    const bubble = state.bubbles[0];
    assert.ok(bubble?.role === 'character');
    assert.equal(bubble.coachEg, 'قول الطلب بأدب');
    assert.equal(bubble.tl, 'Um café, se faz favor.');
  });
});
