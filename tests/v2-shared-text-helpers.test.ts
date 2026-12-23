import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  brazilianRegenNote,
  checkArScript,
  checkPtScript,
  findBrazilianLeak,
  findForbiddenScript,
  splitReactionAr,
} from '@/lib/v2/text/portugueseGuards';
import { normalizeAr } from '@/lib/v2/text/normalizeAr';
import {
  isMostlyArabic,
  matchesAcceptedForm,
  shouldFireFreeTextCorrection,
} from '@/lib/v2/grader/shouldFire';
import { capitalizeLearnerName } from '@/lib/v2/chat/learnerContext';

describe('shared text/grader helpers extracted from lib/v2/convo', () => {
  it('findBrazilianLeak flags BR forms and ignores EU Portuguese', () => {
    assert.equal(findBrazilianLeak('Você quer café?'), 'você');
    assert.equal(findBrazilianLeak('Que legal!'), 'legal');
    assert.equal(findBrazilianLeak('Eu vou de ônibus'), 'ônibus');
    assert.equal(findBrazilianLeak('Queres um café?'), null);
    assert.match(brazilianRegenNote('legal'), /legal/);
  });

  it('script guards catch forbidden/mixed scripts', () => {
    assert.equal(findForbiddenScript('Olá mundo'), null);
    assert.equal(findForbiddenScript('Olá 你好'), 'cjk');
    assert.equal(findForbiddenScript('Привет'), 'cyrillic');
    assert.equal(checkPtScript('مرحبا'), 'pt_not_latin');
    assert.equal(checkPtScript('Bom dia!'), null);
    assert.equal(checkArScript('أهلا بيك'), null);
    assert.equal(checkArScript('Hello أهلا'), 'ar_not_arabic');
    assert.deepEqual(splitReactionAr('Bom dia!\nAR: صباح الخير'), {
      reaction: 'Bom dia!',
      ar: 'صباح الخير',
    });
  });

  it('normalizeAr folds hamza, ta marbuta, ya, diacritics, and digits', () => {
    assert.equal(normalizeAr('إِزَّاي أقول؟'), 'ازاي اقول');
    assert.equal(normalizeAr('قهوة على'), 'قهوه علي');
    assert.equal(normalizeAr('٢٠٢٦'), '2026');
  });

  it('shouldFireFreeTextCorrection skips empty, Arabic-mostly, and explanation turns', () => {
    assert.equal(shouldFireFreeTextCorrection({ learnerText: '   ' }), false);
    assert.equal(shouldFireFreeTextCorrection({ learnerText: 'أنا تمام' }), false);
    assert.equal(
      shouldFireFreeTextCorrection({ learnerText: 'ليه à مش a؟' }),
      false,
    );
    assert.equal(isMostlyArabic('ليه à مش a؟'), true);
    assert.equal(
      shouldFireFreeTextCorrection({ learnerText: 'Eu quer um café' }),
      true,
    );
    assert.equal(
      shouldFireFreeTextCorrection({
        learnerText: 'obrigado',
        exactAccepted: true,
      }),
      false,
    );
    assert.equal(
      matchesAcceptedForm('Cafe, por favor!', ['café por favor']),
      true,
    );
  });

  it('capitalizeLearnerName trims and uppercases first character', () => {
    assert.equal(capitalizeLearnerName('omar'), 'Omar');
    assert.equal(capitalizeLearnerName('  sara '), 'Sara');
    assert.equal(capitalizeLearnerName(''), '');
  });
});
