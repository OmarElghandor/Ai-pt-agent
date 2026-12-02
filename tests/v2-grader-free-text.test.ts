import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  noFreeTextCorrection,
  parseFreeTextCorrection,
  validateFreeTextCorrection,
  type FreeTextCorrection,
} from '@/lib/v2/grader';
import { scrubNoteEg } from '@/lib/v2/grader/freeText';

function okCase(
  answer: string,
  payload: Record<string, unknown>,
): FreeTextCorrection {
  const check = validateFreeTextCorrection(payload, answer);
  assert.equal(check.ok, true);
  if (!check.ok) throw new Error('unreachable');
  return check.value;
}

describe('v2 grader · free-text correction (K1)', () => {
  it('eu Prefero noite → prefiro + à noite', () => {
    const out = okCase('eu Prefero noite', {
      has_error: true,
      severity: 'error',
      corrected_tl: 'Eu prefiro à noite.',
      changes: [
        { from: 'Prefero', to: 'prefiro' },
        { from: 'noite', to: 'à noite' },
      ],
      main_error: {
        from: 'Prefero',
        to: 'prefiro',
        type: 'grammar/verb_form',
      },
      note_eg: 'بنقول prefiro مش prefero — من الفعل preferir',
      ar: 'أنا أفضل في الليل.',
    });
    assert.equal(out.has_error, true);
    assert.equal(out.severity, 'error');
    assert.equal(out.corrected_tl, 'Eu prefiro à noite.');
    assert.equal(out.main_error?.from, 'Prefero');
    assert.equal(out.main_error?.to, 'prefiro');
    assert.equal(out.main_error?.type, 'grammar/verb_form');
  });

  it('digits instead of words → no error', () => {
    const out = okCase('Eu vou ao ginásio 3 vezes por semana', {
      has_error: false,
      severity: 'none',
      corrected_tl: '',
      changes: [],
      main_error: null,
      note_eg: '',
      ar: '',
    });
    assert.deepEqual(out, noFreeTextCorrection());
  });

  it('gosto comer → gosto de', () => {
    const out = okCase('Eu gosto comer koshari', {
      has_error: true,
      severity: 'error',
      corrected_tl: 'Eu gosto de comer koshari.',
      changes: [{ from: 'gosto comer', to: 'gosto de comer' }],
      main_error: {
        from: 'gosto comer',
        to: 'gosto de comer',
        type: 'grammar/preposition',
      },
      note_eg: 'بنقول gosto de مش gosto لوحدها',
      ar: 'أحب أكل الكشري.',
    });
    assert.match(out.corrected_tl, /gosto de comer/);
    assert.equal(out.main_error?.type, 'grammar/preposition');
  });

  it('messy spelling → corrected sentence', () => {
    const out = okCase('Nao meu casa é pocenuo', {
      has_error: true,
      severity: 'error',
      corrected_tl: 'Não, a minha casa é pequena.',
      changes: [
        { from: 'Nao', to: 'Não' },
        { from: 'meu casa', to: 'a minha casa' },
        { from: 'pocenuo', to: 'pequena' },
      ],
      main_error: {
        from: 'meu casa',
        to: 'a minha casa',
        type: 'grammar/agreement',
      },
      note_eg: 'casa مؤنث — بنقول a minha casa',
      ar: 'لا، بيتي صغير.',
    });
    assert.equal(out.corrected_tl, 'Não, a minha casa é pequena.');
  });

  it('agreement: pequeno → pequena', () => {
    const out = okCase('a minha casa é pequeno', {
      has_error: true,
      severity: 'error',
      corrected_tl: 'A minha casa é pequena.',
      changes: [{ from: 'pequeno', to: 'pequena' }],
      main_error: {
        from: 'pequeno',
        to: 'pequena',
        type: 'grammar/agreement',
      },
      note_eg: 'casa مؤنث — pequena مش pequeno',
      ar: 'بيتي صغير.',
    });
    assert.equal(out.main_error?.type, 'grammar/agreement');
  });

  it('conjugation: Eu vai → Eu vou', () => {
    const out = okCase('Eu vai trabalhar', {
      has_error: true,
      severity: 'error',
      corrected_tl: 'Eu vou trabalhar.',
      changes: [{ from: 'vai', to: 'vou' }],
      main_error: {
        from: 'vai',
        to: 'vou',
        type: 'grammar/verb_form',
      },
      note_eg: 'مع eu بنقول vou مش vai',
      ar: 'سأذهب للعمل.',
    });
    assert.equal(out.main_error?.type, 'grammar/verb_form');
  });

  it('Brazilian voce → Onde moras?', () => {
    const out = okCase('Voce mora onde?', {
      has_error: true,
      severity: 'error',
      corrected_tl: 'Onde moras?',
      changes: [
        { from: 'Voce mora', to: 'moras' },
        { from: 'mora onde', to: 'Onde moras' },
      ],
      main_error: {
        from: 'Voce',
        to: 'tu',
        type: 'vocabulary/brazilian',
      },
      note_eg: 'في البرتغال بنكلم بـ tu — Onde moras؟',
      ar: 'أين تسكن؟',
    });
    assert.equal(out.main_error?.type, 'vocabulary/brazilian');
    assert.equal(out.corrected_tl, 'Onde moras?');
  });

  it('rejects identical corrected_tl after normalisation', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl: 'eu prefero noite',
        changes: [{ from: 'a', to: 'b' }],
        main_error: {
          from: 'a',
          to: 'b',
          type: 'grammar/verb_form',
        },
        note_eg: 'اختبار',
        ar: 'اختبار',
      },
      'Eu Prefero noite!',
    );
    assert.equal(check.ok, true);
    if (check.ok) assert.equal(check.value.has_error, false);
  });

  it('rejects CJK in corrected_tl', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl: 'Eu prefiro 你好',
        changes: [{ from: 'x', to: 'y' }],
        main_error: {
          from: 'x',
          to: 'y',
          type: 'grammar/verb_form',
        },
        note_eg: 'اختبار',
        ar: 'اختبار',
      },
      'eu Prefero',
    );
    assert.equal(check.ok, false);
  });

  it('rejects Brazilian leak in corrected_tl', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl: 'Eu pego o ônibus.',
        changes: [{ from: 'autocarro', to: 'ônibus' }],
        main_error: {
          from: 'autocarro',
          to: 'ônibus',
          type: 'vocabulary/brazilian',
        },
        note_eg: 'اختبار',
        ar: 'اختبار',
      },
      'Eu pego o autocarro',
    );
    assert.equal(check.ok, false);
    if (!check.ok) assert.equal(check.reason, 'brazilian');
  });

  it('parseFreeTextCorrection reads JSON from model text', () => {
    const text = `Here you go:
\`\`\`json
{"has_error":true,"severity":"accent","corrected_tl":"Vou à escola.","changes":[{"from":"a","to":"à"}],"main_error":{"from":"a","to":"à","type":"spelling/accent"},"note_eg":"انتبه للعلامة: à","ar":"أذهب إلى المدرسة."}
\`\`\``;
    const check = parseFreeTextCorrection(text, 'Vou a escola');
    assert.equal(check.ok, true);
    if (check.ok) {
      assert.equal(check.value.severity, 'accent');
      assert.equal(check.value.main_error?.type, 'spelling/accent');
    }
  });

  it('drops subject-pronoun-only change Eu vou → Vou', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl: 'Vou da escola para casa.',
        changes: [{ from: 'Eu vou', to: 'Vou' }],
        main_error: {
          from: 'Eu vou',
          to: 'Vou',
          type: 'grammar/sentence_structure',
        },
        note_eg: 'ممكن من غير eu',
        ar: 'أذهب من المدرسة إلى المنزل.',
      },
      'Eu vou da escola para casa.',
    );
    assert.equal(check.ok, true);
    if (check.ok) assert.equal(check.value.has_error, false);
  });

  it('drops Nour bleed into corrected_tl', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl:
          'Olá, Omar! Eu sou a Nour. De onde é que tu vens? Eu estou no Cairo, no Egito.',
        changes: [{ from: 'em Cairo', to: 'no Cairo' }],
        main_error: {
          from: 'em Cairo',
          to: 'no Cairo',
          type: 'grammar/preposition',
        },
        note_eg: 'بنقول no Cairo مش em Cairo',
        ar: 'مرحبا',
      },
      'Eu estou em Cairo, Egito.',
      {
        character_tl: 'Olá, Omar! Eu sou a Nour. Onde é que tu vens?',
      },
    );
    assert.equal(check.ok, true);
    if (check.ok) assert.equal(check.value.has_error, false);
  });

  it('keeps spelling fix that also appears in Nour (esqerda → esquerda)', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl: 'Vira à esquerda na rua.',
        changes: [{ from: 'esqerda', to: 'esquerda' }],
        main_error: {
          from: 'esqerda',
          to: 'esquerda',
          type: 'spelling/spelling',
        },
        note_eg: 'بنقول esquerda مش esqerda',
        ar: 'انعطف يساراً في الشارع.',
      },
      'Vira à esqerda na rua.',
      {
        character_tl: 'Vai em frente e vira à esquerda na rua.',
        chatLenient: true,
      },
    );
    assert.equal(check.ok, true);
    if (check.ok) {
      assert.equal(check.value.has_error, true);
      assert.equal(check.value.corrected_tl, 'Vira à esquerda na rua.');
    }
  });

  it('drops long rewrite of Sim.', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl:
          'Da escola para casa: vais em frente e depois viras à esquerda. É perto da escola?',
        changes: [{ from: 'Sim', to: 'É perto' }],
        main_error: {
          from: 'Sim',
          to: 'É perto',
          type: 'vocabulary/wrong_word',
        },
        note_eg: 'قول الجملة كاملة',
        ar: 'نعم',
      },
      'Sim.',
      {
        character_tl:
          'Da escola para casa: vais em frente e depois viras à esquerda. É perto da escola?',
      },
    );
    assert.equal(check.ok, true);
    if (check.ok) assert.equal(check.value.has_error, false);
  });

  it('drops invented content words (ao lado) not in the learner line', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl: 'ao lado do banco em frente ao café',
        changes: [{ from: 'de banco', to: 'ao lado do banco' }],
        main_error: {
          from: 'de',
          to: 'ao lado do',
          type: 'vocabulary/wrong_word',
        },
        note_eg: 'بنقول ao lado لما يبقى جنب',
        ar: 'جنب البنك قدام الكافيه',
      },
      'de banco em frente de cafe',
      { chatLenient: true },
    );
    assert.equal(check.ok, true);
    if (check.ok) assert.equal(check.value.has_error, false);
  });

  it('keeps function-word fixes without new content words', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl: 'O banco está em frente ao café',
        changes: [
          { from: 'de banco', to: 'O banco está' },
          { from: 'de cafe', to: 'ao café' },
        ],
        main_error: {
          from: 'de',
          to: 'ao',
          type: 'grammar/preposition',
        },
        note_eg: 'بنقول em frente ao',
        ar: 'البنك قدام الكافيه',
      },
      'de banco em frente de cafe',
      { chatLenient: true },
    );
    assert.equal(check.ok, true);
    if (check.ok) {
      assert.equal(check.value.has_error, true);
      assert.equal(check.value.corrected_tl, 'O banco está em frente ao café');
    }
  });

  it('drops person drift eu → tu forms', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl: 'Tu vais à esquerda e depois em frente.',
        changes: [{ from: 'Eu vou', to: 'Tu vais' }],
        main_error: {
          from: 'Eu vou',
          to: 'Tu vais',
          type: 'grammar/verb_form',
        },
        note_eg: 'بنقول vais',
        ar: 'تذهب',
      },
      'Eu vou esquerda depois em frente.',
    );
    assert.equal(check.ok, true);
    if (check.ok) assert.equal(check.value.has_error, false);
  });

  it('keeps Eu é → Eu sou conjugation swap (chatLenient)', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl: 'Eu sou do Egito, mas moro em Lisboa.',
        changes: [{ from: 'Eu é', to: 'Eu sou' }],
        main_error: {
          from: 'é',
          to: 'sou',
          type: 'grammar/verb_form',
        },
        note_eg: 'بنقول sou مش é لما نتكلم عن نفسنا.',
        ar: 'أنا من مصر، لكنني أعيش في لشبونة.',
      },
      'Eu é do Egito, mas moro em Lisboa.',
      { chatLenient: true },
    );
    assert.equal(check.ok, true);
    if (check.ok) {
      assert.equal(check.value.has_error, true);
      assert.equal(
        check.value.corrected_tl,
        'Eu sou do Egito, mas moro em Lisboa.',
      );
    }
  });

  it('keeps a clean minimal edit', () => {
    const out = okCase('Eu amo o vida no Cairo.', {
      has_error: true,
      severity: 'error',
      corrected_tl: 'Eu amo a vida no Cairo.',
      changes: [{ from: 'o vida', to: 'a vida' }],
      main_error: {
        from: 'o vida',
        to: 'a vida',
        type: 'grammar/agreement',
      },
      note_eg: 'vida مؤنث — بنقول a vida',
      ar: 'أنا أحب الحياة في القاهرة.',
    });
    assert.equal(out.has_error, true);
    assert.equal(out.corrected_tl, 'Eu amo a vida no Cairo.');
  });

  it('drops no-op change À → À', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'accent',
        corrected_tl: 'À noite vejo televisão.',
        changes: [{ from: 'À', to: 'À' }],
        main_error: { from: 'À', to: 'À', type: 'spelling/accent' },
        note_eg: 'انتبه للعلامة: à',
        ar: 'في المساء أشاهد التلفاز.',
      },
      'À noite vejo televisão',
    );
    assert.equal(check.ok, true);
    if (check.ok) assert.equal(check.value.has_error, false);
  });

  it('drops has_error with empty changes', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl: 'Eu gosto muito de Lisboa.',
        changes: [],
        main_error: null,
        note_eg: 'الجملة صح',
        ar: 'أحب لشبونة كثيراً.',
      },
      'Eu gosto de Lisboa',
      { chatLenient: true },
    );
    assert.equal(check.ok, true);
    if (check.ok) assert.equal(check.value.has_error, false);
  });

  it('scrubNoteEg clears pronunciation notes', () => {
    assert.equal(scrubNoteEg('الـ à بتنطق زي a', false), '');
    assert.equal(scrubNoteEg('فيه همزة على الـ a', true), '');
    assert.equal(scrubNoteEg('sounds like ah', false), '');
    assert.equal(scrubNoteEg('انتبه للعلامة: à', false), 'انتبه للعلامة: à');
    assert.equal(scrubNoteEg('بنقول prefiro مش prefero', false), 'بنقول prefiro مش prefero');
  });

  it('clears pronunciation note_eg but keeps valid card', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'accent',
        corrected_tl: 'Vou à escola.',
        changes: [{ from: 'a', to: 'à' }],
        main_error: {
          from: 'a',
          to: 'à',
          type: 'spelling/accent',
        },
        note_eg: 'الـ à بتنطق زي حرف a الطويل',
        ar: 'أذهب إلى المدرسة.',
      },
      'Vou a escola',
      { chatLenient: true },
    );
    assert.equal(check.ok, true);
    if (check.ok) {
      assert.equal(check.value.has_error, true);
      assert.equal(check.value.note_eg, '');
      assert.equal(check.value.corrected_tl, 'Vou à escola.');
    }
  });

  it('clears Cyrillic note_eg but keeps valid card', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'error',
        corrected_tl: 'O café é à direita.',
        changes: [{ from: 'a', to: 'à' }],
        main_error: {
          from: 'a',
          to: 'à',
          type: 'grammar/preposition',
        },
        note_eg: 'بنقول à справа',
        ar: 'المقهى على اليمين.',
      },
      'O café é a direita',
      { chatLenient: true },
    );
    assert.equal(check.ok, true);
    if (check.ok) {
      assert.equal(check.value.has_error, true);
      assert.equal(check.value.note_eg, '');
      assert.equal(check.value.corrected_tl, 'O café é à direita.');
    }
  });

  it('coerces invalid severity to error when real changes exist', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'grammar/preposition',
        corrected_tl: 'O café é à direita.',
        changes: [{ from: 'a', to: 'à' }],
        main_error: {
          from: 'a',
          to: 'à',
          type: 'grammar/preposition',
        },
        note_eg: 'بنقول à مش a',
        ar: 'المقهى على اليمين.',
      },
      'O café é a direita',
      { chatLenient: true },
    );
    assert.equal(check.ok, true);
    if (check.ok) {
      assert.equal(check.value.has_error, true);
      assert.equal(check.value.severity, 'error');
      assert.equal(check.value.corrected_tl, 'O café é à direita.');
    }
  });

  it('coerces invalid severity for viro a esquerda', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'grammar/preposition',
        corrected_tl: 'Então eu viro à esquerda?',
        changes: [{ from: 'a', to: 'à' }],
        main_error: {
          from: 'a',
          to: 'à',
          type: 'grammar/preposition',
        },
        note_eg: 'à قبل esquerda',
        ar: 'إذن أنعطف يساراً؟',
      },
      'Então eu viro a esquerda?',
      { chatLenient: true },
    );
    assert.equal(check.ok, true);
    if (check.ok) {
      assert.equal(check.value.has_error, true);
      assert.equal(check.value.severity, 'error');
    }
  });

  it('drops invalid severity when changes are empty/no-op', () => {
    const check = validateFreeTextCorrection(
      {
        has_error: true,
        severity: 'grammar/preposition',
        corrected_tl: 'O café é a direita.',
        changes: [{ from: 'a', to: 'a' }],
        main_error: null,
        note_eg: '',
        ar: '',
      },
      'O café é a direita',
      { chatLenient: true },
    );
    assert.equal(check.ok, true);
    if (check.ok) assert.equal(check.value.has_error, false);
  });
});
