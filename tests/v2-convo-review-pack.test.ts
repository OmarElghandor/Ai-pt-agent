import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  packW1,
  packW2,
  packW3,
  SEED_PACKS,
  validateConvoReviewPack,
  type ConvoPack,
} from '@/lib/v2/convoReview';
import { windowItemsForPackBuild } from '@/lib/v2/convoReview/lexicon';

describe('v2 convo-review packs · CR1 seeds', () => {
  it('three seed packs validate', () => {
    assert.equal(SEED_PACKS.length, 3);
    for (const pack of [packW1(), packW2(), packW3()]) {
      const v = validateConvoReviewPack(pack);
      assert.equal(
        v.ok,
        true,
        `${pack.window_key}: ${v.fatals.map((f) => f.message).join('; ')}`,
      );
    }
  });

  it('old synthesized [6,5,4] fails coherence, window content, banned narration, hint-gives-answer, literal name', () => {
    const raw = readFileSync(
      path.join(
        process.cwd(),
        'tests/fixtures/convo-review/pack-6-5-4-synth.json',
      ),
      'utf8',
    );
    const pack = JSON.parse(raw) as ConvoPack;
    const v = validateConvoReviewPack(pack);
    assert.equal(v.ok, false);
    const codes = new Set(v.fatals.map((f) => f.code));
    for (const need of [
      'coherence',
      'window_content',
      'narration_banned',
      'hint_gives_answer',
      'literal_name',
    ]) {
      assert.ok(codes.has(need), `missing fatal ${need}; got ${[...codes]}`);
    }
  });

  it('window [6,5,4] input contains days 4–6 core+rw; recycle marked', () => {
    const items = windowItemsForPackBuild([6, 5, 4]);
    const primary = items.filter((i) => !i.recycle);
    const recycle = items.filter((i) => i.recycle);
    assert.ok(primary.some((i) => i.day === 4 && i.source === 'core'));
    assert.ok(primary.some((i) => i.day === 5 && i.source === 'core'));
    assert.ok(primary.some((i) => i.day === 6 && i.source === 'core'));
    assert.ok(primary.some((i) => i.day === 4 && i.source === 'real_world'));
    assert.ok(primary.some((i) => i.day === 5 && i.source === 'real_world'));
    assert.ok(primary.some((i) => i.day === 6 && i.source === 'real_world'));
    assert.ok(recycle.every((i) => i.day < 4));
    assert.ok(recycle.some((i) => i.day === 1));
    assert.ok(primary.every((i) => [4, 5, 6].includes(i.day)));
    // Must include known day-6 / day-4 ids
    const ids = new Set(primary.map((i) => i.id));
    assert.ok(ids.has('word.banana') || ids.has('phrase.how_much_does_it_cost'));
    assert.ok(ids.has('phrase.how_much_is_it') || ids.has('word.toast'));
  });

  it('unknown Portuguese word is fatal', () => {
    const pack: ConvoPack = {
      ...packW1(),
      beats: packW1().beats.map((b, i) =>
        i === 0
          ? {
              ...b,
              accepted: [{ tl: 'Bom dia xereta!' }],
            }
          : b,
      ),
    };
    const v = validateConvoReviewPack(pack);
    assert.equal(v.ok, false);
    assert.ok(v.fatals.some((f) => f.code === 'unknown_word'));
  });

  it('missing heard item in character lines is fatal', () => {
    const base = packW1();
    const pack: ConvoPack = {
      ...base,
      beats: base.beats.map((b) =>
        b.line_tl?.includes('Muito prazer')
          ? { ...b, line_tl: 'Bom dia!' }
          : b,
      ),
    };
    const v = validateConvoReviewPack(pack);
    assert.equal(v.ok, false);
    assert.ok(v.fatals.some((f) => f.code === 'missing_heard'));
  });

  it('narration that contains an accepted answer is fatal', () => {
    const base = packW1();
    const pack: ConvoPack = {
      ...base,
      beats: base.beats.map((b, i) =>
        i === 0
          ? {
              ...b,
              narration_eg: 'قول Bom dia! بالبرتغالي دلوقتي',
            }
          : b,
      ),
    };
    const v = validateConvoReviewPack(pack);
    assert.equal(v.ok, false);
    assert.ok(v.fatals.some((f) => f.code === 'narration_leaks_answer'));
  });

  it('Brazilian form in accepted is fatal', () => {
    const base = packW1();
    const pack: ConvoPack = {
      ...base,
      beats: base.beats.map((b, i) =>
        i === 1
          ? {
              ...b,
              accepted: [{ tl: 'O ônibus chegou.' }],
            }
          : b,
      ),
    };
    const v = validateConvoReviewPack(pack);
    assert.equal(v.ok, false);
    assert.ok(v.fatals.some((f) => f.code === 'brazilian'));
  });

  it('act without narration_eg is fatal', () => {
    const base = packW1();
    const pack: ConvoPack = {
      ...base,
      beats: base.beats.map((b) =>
        b.id === 'w1.s1.b1' ? { ...b, narration_eg: undefined } : b,
      ),
    };
    const v = validateConvoReviewPack(pack);
    assert.equal(v.ok, false);
    assert.ok(
      v.fatals.some(
        (f) => f.code === 'act_needs_narration' && f.beat_id === 'w1.s1.b1',
      ),
    );
  });
});

describe('v2 convo-review packs · Sonnet fixtures §7.2 fatals', () => {
  function loadSonnet(key: string): ConvoPack {
    return JSON.parse(
      readFileSync(
        path.join(
          process.cwd(),
          `tests/fixtures/convo-review/pack-${key}-sonnet.json`,
        ),
        'utf8',
      ),
    ) as ConvoPack;
  }

  function beatIds(
    v: ReturnType<typeof validateConvoReviewPack>,
    code: string,
  ): Set<string> {
    return new Set(
      v.fatals.filter((f) => f.code === code && f.beat_id).map((f) => f.beat_id!),
    );
  }

  it('[4-3-2] fails covers on b11/b16 and comeback_map on main beats', () => {
    const v = validateConvoReviewPack(loadSonnet('4-3-2'));
    assert.equal(v.ok, false);
    const covers = beatIds(v, 'covers_false');
    for (const id of ['w4.s2.b11', 'w4.s4.b16']) {
      assert.ok(covers.has(id), `expected covers_false on ${id}; got ${[...covers]}`);
    }
    assert.ok(
      v.fatals.some(
        (f) =>
          f.code === 'comeback_map' &&
          (f.beat_id === 'w4.s1.b1' || f.message.includes('w4.s1.b1')),
      ),
      'expected comeback_map pointing at main beats',
    );
    // Strip narration on listed acts → act_needs_narration
    const stripped = loadSonnet('4-3-2');
    for (const id of ['w4.s1.b7', 'w4.s4.b16', 'w4.cb.volto']) {
      const b = stripped.beats.find((x) => x.id === id);
      if (b) b.narration_eg = undefined;
    }
    const v2 = validateConvoReviewPack(stripped);
    const narr = beatIds(v2, 'act_needs_narration');
    for (const id of ['w4.s1.b7', 'w4.s4.b16', 'w4.cb.volto']) {
      assert.ok(narr.has(id), `expected act_needs_narration on ${id}`);
    }
  });

  it('[5-4-3] fails cast_role on supermarket staff (Manuel till, Inês/Tiago aisle)', () => {
    const v = validateConvoReviewPack(loadSonnet('5-4-3'));
    assert.equal(v.ok, false);
    const cast = beatIds(v, 'cast_role');
    for (const id of ['w5.s4.b14', 'w5.s4.b15', 'w5.s3.b9', 'w5.s3.b12']) {
      assert.ok(cast.has(id), `expected cast_role on ${id}; got ${[...cast]}`);
    }
  });

  it('[6-5-4] fails cast_role on Manuel fruit / Inês till / Tiago staff', () => {
    const v = validateConvoReviewPack(loadSonnet('6-5-4'));
    assert.equal(v.ok, false);
    const cast = beatIds(v, 'cast_role');
    for (const id of [
      'w6.s1.b1',
      'w6.s1.b3',
      'w6.s2.b4',
      'w6.s2.b6',
      'w6.s3.b8',
      'w6.s3.b9',
      'w6.cb.potato',
    ]) {
      assert.ok(cast.has(id), `expected cast_role on ${id}; got ${[...cast]}`);
    }
    const stripped = loadSonnet('6-5-4');
    for (const id of [
      'w6.s1.b3',
      'w6.s2.b6',
      'w6.s4.b15',
      'w6.cb.dar',
      'w6.cb.potato',
    ]) {
      const b = stripped.beats.find((x) => x.id === id);
      if (b) b.narration_eg = undefined;
    }
    const v2 = validateConvoReviewPack(stripped);
    const narr = beatIds(v2, 'act_needs_narration');
    for (const id of [
      'w6.s1.b3',
      'w6.s2.b6',
      'w6.s4.b15',
      'w6.cb.dar',
      'w6.cb.potato',
    ]) {
      assert.ok(narr.has(id), `expected act_needs_narration on ${id}`);
    }
  });

  it('packForCritic fills first accepted answers in scene order', async () => {
    const { packForCritic } = await import('@/lib/v2/convoReview/criticPack');
    const pack = loadSonnet('4-3-2');
    const shaped = packForCritic(pack);
    assert.ok(Array.isArray(shaped.scenes));
    assert.ok(shaped.scenes.length >= 2);
    const s1 = shaped.scenes[0]!;
    assert.ok(Array.isArray(s1.dialogue));
    assert.equal(s1.dialogue[0]?.is_scene_opener, true);
    assert.ok(typeof s1.dialogue[0]?.learner_says === 'string');
    assert.ok(s1.dialogue.length > 1);
    assert.equal(
      s1.dialogue[1]?.previous_learner_said,
      s1.dialogue[0]?.learner_says,
    );
  });

  it('packForCritic treats comebacks as standalone (clears previous_*)', async () => {
    const { packForCritic } = await import('@/lib/v2/convoReview/criticPack');
    const pack = loadSonnet('4-3-2');
    const shaped = packForCritic(pack);
    const cbs = shaped.scenes.flatMap((s) =>
      s.dialogue.filter((d) => d.is_comeback),
    );
    assert.ok(cbs.length >= 1, 'expected at least one comeback in fixture');
    for (const d of cbs) {
      assert.equal(d.is_comeback, true);
      assert.equal(d.previous_learner_said, null);
      assert.equal(d.previous_character_line, null);
      assert.equal(d.is_scene_opener, true);
    }
  });
});

describe('v2 convo-review packs · r2 fixtures §7.2 second round', () => {
  function loadR2(key: string): ConvoPack {
    return JSON.parse(
      readFileSync(
        path.join(
          process.cwd(),
          `tests/fixtures/convo-review/pack-${key}-r2.json`,
        ),
        'utf8',
      ),
    ) as ConvoPack;
  }

  it('[4-3-2] r2 fails premature_number, narration_banned, covers_false, missing_last_chance', () => {
    const v = validateConvoReviewPack(loadR2('4-3-2'));
    assert.equal(v.ok, false);
    const codes = new Set(v.fatals.map((f) => f.code));
    for (const need of [
      'premature_number',
      'narration_banned',
      'covers_false',
      'missing_last_chance',
    ]) {
      assert.ok(codes.has(need), `missing fatal ${need}; got ${[...codes]}`);
    }
    assert.ok(
      v.fatals.some(
        (f) => f.code === 'narration_banned' && f.beat_id === 'w4.s1.b8',
      ),
    );
    assert.ok(
      v.fatals.some(
        (f) => f.code === 'covers_false' && f.beat_id === 'w4.s2.b13',
      ),
    );
    for (const id of [
      'phrase.how_are_you_formal',
      'phrase.im_fine',
      'phrase.ill_be_back',
    ]) {
      assert.ok(
        v.fatals.some(
          (f) =>
            f.code === 'missing_last_chance' && f.message.includes(id),
        ),
        `expected missing_last_chance for ${id}`,
      );
    }
    // Milk beat keeps requires (strip → requires_missing)
    const milk = loadR2('4-3-2');
    const b3 = milk.beats.find((b) => b.id === 'w4.s1.b3');
    assert.ok(b3?.requires?.slot === 'drink');
    if (b3) b3.requires = undefined;
    const v2 = validateConvoReviewPack(milk);
    assert.ok(
      v2.fatals.some(
        (f) => f.code === 'requires_missing' && f.beat_id === 'w4.s1.b3',
      ),
    );
  });

  it('[6-5-4] r2 fails slot_continuation and last-chance / window gaps', () => {
    const v = validateConvoReviewPack(loadR2('6-5-4'));
    assert.equal(v.ok, false);
    assert.ok(
      v.fatals.some(
        (f) =>
          f.code === 'slot_continuation' && f.beat_id === 'w6.s2.b6',
      ),
    );
    assert.ok(
      v.fatals.some(
        (f) =>
          f.code === 'missing_last_chance' &&
          f.message.includes('phrase.excuse_me_pass'),
      ),
    );
    assert.ok(
      v.fatals.some(
        (f) =>
          f.message.includes('phrase.what_is_this') &&
          (f.code === 'missing_said_target' ||
            f.code === 'missing_newest_target' ||
            f.code === 'missing_last_chance'),
      ),
    );
  });

  it('[5-4-3] r2 milk beat has requires; strip → requires_missing', () => {
    const pack = loadR2('5-4-3');
    const milk = pack.beats.find(
      (b) =>
        b.targets.some((t) => t.item_id === 'phrase.with_milk') ||
        /com leite\s*\?/i.test(b.line_tl ?? ''),
    );
    assert.ok(milk, 'expected Com leite beat');
    assert.equal(milk!.requires?.slot, 'drink');
    assert.ok(milk!.requires?.slot_in?.some((v) => /café|chá|cha/i.test(v)));
    milk!.requires = undefined;
    const v = validateConvoReviewPack(pack);
    assert.ok(
      v.fatals.some(
        (f) => f.code === 'requires_missing' && f.beat_id === milk!.id,
      ),
    );
  });

  it('critic fail on comeback → buildConvoReviewPack ends flagged', async () => {
    const { buildConvoReviewPack } = await import(
      '@/lib/v2/convoReview/buildPack'
    );
    const seed = packW1();
    const generate = async () => ({
      data: {
        scenes: seed.scenes,
        beats: seed.beats,
        comebacks: seed.comebacks,
      },
      usage: {
        input_tokens: 1,
        output_tokens: 1,
        model: 'test',
        duration_ms: 1,
      },
    });
    const critic = async (pack: ConvoPack) => {
      const cb = pack.beats.find((b) => b.kind === 'comeback');
      const id = cb?.id ?? 'missing-cb';
      return {
        issues: [
          {
            level: 'fatal' as const,
            code: 'coherence',
            message: 'comeback continuity fail (mock)',
            beat_id: id,
          },
        ],
        entries: [{ id, ok: false, reason: 'mock fail' }],
        usage: {
          label: 'convo-review-critic',
          input_tokens: 0,
          output_tokens: 0,
          model: 'test',
          duration_ms: 0,
          cost_usd: 0,
        },
      };
    };
    const result = await buildConvoReviewPack({
      windowDays: [1],
      generate,
      critic,
    });
    assert.equal(result.pack.status, 'flagged');
    assert.ok(result.failed_checks.some((c) => /coherence|comeback/i.test(c)));
  });
});
