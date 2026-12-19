import { useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  lemmaDuplicatesSentence,
  sameText,
  shouldShowCardExample,
  tokens,
  type CardFace,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { getUiLocale } from '../lib/i18n';
import { RichText } from '../lesson/RichText';
import { latinFont, uiFont } from '../ui/type';
import { AudioChip } from './AudioChip';
import { TargetWord } from './TargetWord';
import { playCardTts } from './tts';

function verbLineSegments(line: string) {
  const eq = line.indexOf(' = ');
  if (eq < 0) {
    return [{ text: line, lang: 'tl' as const }];
  }
  const form = line.slice(0, eq);
  const rest = line.slice(eq + 3);
  const dot = rest.indexOf(' · ');
  if (dot < 0) {
    return [
      { text: form, lang: 'tl' as const },
      { text: ' = ', lang: 'tl' as const },
      { text: rest, lang: 'eg' as const },
    ];
  }
  return [
    { text: form, lang: 'tl' as const },
    { text: ' = ', lang: 'tl' as const },
    { text: rest.slice(0, dot), lang: 'eg' as const },
    { text: ' · ', lang: 'tl' as const },
    { text: rest.slice(dot + 3), lang: 'eg' as const },
  ];
}

function HighlightedTl({
  tl,
  highlight,
  blank,
}: {
  tl: string;
  highlight?: string;
  blank?: boolean;
}) {
  if (blank) {
    return (
      <Text style={[{ fontSize: 24, color: tokens.ink, textAlign: 'center' }, latinFont]}>
        {tl}
      </Text>
    );
  }
  const full = tl.includes('______') && highlight
    ? tl.replace('______', highlight)
    : tl;
  if (!highlight || !full.includes(highlight)) {
    return (
      <Text style={[{ fontSize: 20, color: tokens.ink, textAlign: 'center' }, latinFont]}>
        {full}
      </Text>
    );
  }
  const parts = full.split(highlight);
  return (
    <Text style={[{ fontSize: 20, color: tokens.ink, textAlign: 'center' }, latinFont]}>
      {parts.map((part, i) => (
        <Text key={`${i}-${part.slice(0, 8)}`}>
          {part}
          {i < parts.length - 1 ? (
            <Text style={{ color: tokens.primary }}>{highlight}</Text>
          ) : null}
        </Text>
      ))}
    </Text>
  );
}

export function FrontFace({
  face,
  showHint,
  targetLang,
  onFlip,
  onHint,
}: {
  face: CardFace | null;
  showHint: boolean;
  targetLang: string;
  onFlip: () => void;
  onHint: () => void;
}) {
  const { t } = useTranslation();
  if (!face) {
    return (
      <Text style={[{ color: tokens.inkMuted, textAlign: 'center' }, uiFont()]}>
        {t('cards.missingFace')}
      </Text>
    );
  }
  const sentence = face.sentence;
  const audioText = sentence?.blank
    ? sentence.tl.replace('______', sentence.highlight ?? '')
    : sentence?.tl ?? face.tl;

  if (sentence) {
    return (
      <View style={{ flex: 1, gap: 16 }}>
        {face.image_url ? (
          <Image
            source={{ uri: face.image_url }}
            style={{ width: '100%', height: 180, borderRadius: 16 }}
          />
        ) : null}
        <HighlightedTl
          tl={sentence.tl}
          highlight={sentence.highlight}
          blank={sentence.blank}
        />
        <View style={{ alignItems: 'center' }}>
          <AudioChip
            text={audioText}
            cacheKey={face.audio_sentence_key}
            targetLang={targetLang}
            showSlow
            size="default"
          />
        </View>
        {sentence.blank && sentence.ar ? (
          <Text style={[{ fontSize: 18, color: tokens.inkMuted, textAlign: 'center' }, uiFont()]}>
            {sentence.ar}
          </Text>
        ) : null}
        <View style={{ marginTop: 'auto', gap: 12, alignItems: 'center' }}>
          <Text style={[{ fontSize: 14, color: tokens.inkMuted, textAlign: 'center' }, uiFont()]}>
            {t('cards.frontHint')}
          </Text>
          <Pressable onPress={onFlip} style={styles.flip}>
            <Text style={[{ color: tokens.paper, fontSize: 16 }, uiFont('bold')]}>
              {t('cards.flip')}
            </Text>
          </Pressable>
          {showHint ? (
            <Text style={[{ fontSize: 12, color: tokens.action }, uiFont()]}>
              {t('cards.hintUsed')}
            </Text>
          ) : face.hint_tl ? (
            <Pressable onPress={onHint} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={[{ fontSize: 14, color: tokens.primary }, uiFont()]}>
                {t('cards.needHint')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, gap: 16 }}>
      <View style={{ alignItems: 'center', gap: 16, paddingTop: 16 }}>
        <TargetWord tl={face.tl} gender={face.gender} size="xl" />
        <AudioChip
          text={audioText}
          cacheKey={face.audio_word_key}
          targetLang={targetLang}
          showSlow
          size="default"
        />
        {showHint && face.hint_tl ? (
          <Pressable
            onPress={() =>
              void playCardTts({
                text: face.hint_tl!,
                targetLang,
              })
            }
          >
            <Text
              style={[
                {
                  fontSize: 20,
                  color: tokens.primary,
                  textAlign: 'center',
                  backgroundColor: tokens.attentionBg,
                  padding: 12,
                  borderRadius: 12,
                },
                latinFont,
              ]}
            >
              {face.hint_tl}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ marginTop: 'auto', gap: 12, alignItems: 'center' }}>
        <Text style={[{ fontSize: 14, color: tokens.inkMuted, textAlign: 'center' }, uiFont()]}>
          {t('cards.frontHint')}
        </Text>
        <Pressable onPress={onFlip} style={styles.flip}>
          <Text style={[{ color: tokens.paper, fontSize: 16 }, uiFont('bold')]}>
            {t('cards.flip')}
          </Text>
        </Pressable>
        {!showHint && face.hint_tl ? (
          <Pressable onPress={onHint} style={{ minHeight: 44, justifyContent: 'center' }}>
            <Text style={[{ fontSize: 14, color: tokens.primary }, uiFont()]}>
              {t('cards.needHint')}
            </Text>
          </Pressable>
        ) : showHint ? (
          <Text style={[{ fontSize: 12, color: tokens.action }, uiFont()]}>
            {t('cards.hintUsed')}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function BackFace({
  face,
  hintUsed,
  day,
  deckId,
  targetLang,
}: {
  face: CardFace | null;
  hintUsed: boolean;
  day: number | null;
  deckId?: string;
  targetLang: string;
}) {
  const { t } = useTranslation();
  const [picMsg, setPicMsg] = useState<string | null>(null);
  if (!face) return null;
  const imgSrc = face.image_url ?? null;

  async function reportWrongPicture() {
    if (!deckId || !face) return;
    const bare = deckId.replace(/^(custom|official):/, '');
    try {
      const res = await apiFetch(
        `/api/v2/custom-decks/${encodeURIComponent(bare)}/report`,
        {
          method: 'POST',
          body: JSON.stringify({
            reason: 'wrong_picture',
            item_id: face.item_id,
          }),
        },
      );
      if (!res.ok) throw new Error('report');
      setPicMsg(t('cards.pictureThanks'));
    } catch {
      setPicMsg(t('cards.reportFailed'));
    }
  }

  const sentence = face.sentence;
  if (sentence) {
    const mainTl = sentence.tl.includes('______')
      ? sentence.tl.replace('______', sentence.highlight ?? '')
      : sentence.tl;
    const headword = (face.lemma || '').trim();
    const isVerb = face.kind === 'verb' || Boolean(sentence.verb_line);
    const other = sentence.other_sentence;
    const showHeadword =
      Boolean(headword) &&
      !lemmaDuplicatesSentence(headword, mainTl) &&
      !lemmaDuplicatesSentence(headword, sentence.tl);
    const showMeaning =
      Boolean(face.ar?.trim()) &&
      !sameText(face.ar, sentence.ar) &&
      !lemmaDuplicatesSentence(face.ar, sentence.ar);
    const showEgNote =
      Boolean(face.context_eg?.trim()) &&
      !sameText(face.context_eg, sentence.ar) &&
      !sameText(face.context_eg, face.ar) &&
      !lemmaDuplicatesSentence(face.context_eg, sentence.ar);

    return (
      <View style={{ gap: 16 }}>
        {imgSrc ? (
          <Image
            source={{ uri: imgSrc }}
            style={{ width: '100%', height: 180, borderRadius: 16 }}
          />
        ) : (
          <View
            style={{
              height: 120,
              borderRadius: 16,
              backgroundColor: tokens.nested,
            }}
          />
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <AudioChip
            text={mainTl}
            cacheKey={face.audio_sentence_key}
            targetLang={targetLang}
          />
          <View style={{ flex: 1 }}>
            <HighlightedTl tl={mainTl} highlight={sentence.highlight} />
          </View>
        </View>
        {sentence.ar ? (
          <Text style={[{ fontSize: 18, color: tokens.ink, textAlign: 'center' }, uiFont()]}>
            {sentence.ar}
          </Text>
        ) : null}
        {isVerb && showHeadword ? (
          <View style={{ gap: 4, alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <AudioChip
                text={headword}
                cacheKey={face.audio_word_key}
                targetLang={targetLang}
              />
              <Text style={[{ fontSize: 24, color: tokens.primary, fontWeight: '700' }, latinFont]}>
                {headword}
              </Text>
            </View>
            {showMeaning ? (
              <Text style={[{ fontSize: 16, color: tokens.ink }, uiFont()]}>{face.ar}</Text>
            ) : null}
            {sentence.verb_line ? (
              <RichText
                segments={verbLineSegments(sentence.verb_line)}
                style={{ fontSize: 14, color: tokens.inkMuted, textAlign: 'center' }}
              />
            ) : null}
            {sentence.conj_table ? (
              <ConjMiniTable
                table={sentence.conj_table}
                person={sentence.person}
                tense={sentence.tense}
              />
            ) : null}
            {!sentence.conj_table && sentence.tense_table?.length ? (
              <LevelsTenseTable rows={sentence.tense_table} />
            ) : null}
          </View>
        ) : !isVerb && (showHeadword || showMeaning) ? (
          <View style={{ gap: 4, alignItems: 'center' }}>
            {showHeadword ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <AudioChip
                  text={headword}
                  cacheKey={face.audio_word_key}
                  targetLang={targetLang}
                />
                <TargetWord
                  tl={headword}
                  gender={face.gender}
                  size="lg"
                  nounTone="ink"
                />
              </View>
            ) : null}
            {showMeaning ? (
              <Text style={[{ fontSize: 16, color: tokens.ink }, uiFont()]}>{face.ar}</Text>
            ) : null}
          </View>
        ) : null}
        {showEgNote ? (
          <Text style={[{ fontSize: 14, color: tokens.inkMuted, textAlign: 'center' }, uiFont()]}>
            {face.context_eg}
          </Text>
        ) : null}
        {other ? (
          <View
            style={{
              gap: 6,
              borderRadius: 14,
              backgroundColor: tokens.paperDeep,
              padding: 12,
            }}
          >
            <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont('semibold')]}>
              {t('cards.otherExample')}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AudioChip text={other.tl} targetLang={targetLang} />
              <View style={{ flex: 1 }}>
                <HighlightedTl tl={other.tl} highlight={other.highlight} />
              </View>
            </View>
            {other.ar ? (
              <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
                {other.ar}
              </Text>
            ) : null}
          </View>
        ) : null}
        {hintUsed ? (
          <Text style={[{ fontSize: 12, color: tokens.action }, uiFont()]}>
            {t('cards.hintLocked')}
          </Text>
        ) : null}
        {day == null && deckId && imgSrc ? (
          <Pressable onPress={() => void reportWrongPicture()}>
            <Text style={[{ fontSize: 14, color: tokens.inkMuted, textDecorationLine: 'underline' }, uiFont()]}>
              {t('cards.wrongPicture')}
            </Text>
          </Pressable>
        ) : null}
        {picMsg ? (
          <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>{picMsg}</Text>
        ) : null}
      </View>
    );
  }

  const showWordMeta = face.kind === 'word' && Boolean(face.plural);
  const showExample = shouldShowCardExample(face);

  return (
    <View style={{ gap: 16 }}>
      <View style={{ alignItems: 'center', gap: 4 }}>
        <TargetWord tl={face.tl} gender={face.gender} size="lg" nounTone="ink" />
        {face.ar ? (
          <Text style={[{ fontSize: 20, color: tokens.ink }, uiFont()]}>{face.ar}</Text>
        ) : null}
        {hintUsed ? (
          <Text style={[{ fontSize: 12, color: tokens.action }, uiFont()]}>
            {t('cards.hintLocked')}
          </Text>
        ) : null}
      </View>
      {imgSrc ? (
        <Image
          source={{ uri: imgSrc }}
          style={{ width: '100%', height: 180, borderRadius: 16 }}
        />
      ) : (
        <View
          style={{
            height: 180,
            borderRadius: 16,
            backgroundColor: tokens.nested,
          }}
        />
      )}
      {face.kind === 'verb' && face.conjugation ? (
        <VerbPoster
          lemma={face.lemma ?? face.tl}
          rows={face.conjugation}
          targetLang={targetLang}
        />
      ) : null}
      {showWordMeta || showExample ? (
        <View style={{ gap: 12 }}>
          {face.plural ? (
            <RichText
              segments={[
                { text: t('cards.pluralLabel'), lang: getUiLocale() === 'en' ? 'tl' : 'eg' },
                { text: ' ', lang: 'tl' },
                { text: face.plural, lang: 'tl', bold: true },
              ]}
              style={{ fontSize: 14, color: tokens.ink }}
            />
          ) : null}
          {showExample ? (
            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <AudioChip text={face.example!} targetLang={targetLang} />
                <Text style={[{ flex: 1, fontSize: 14, color: tokens.ink }, latinFont]}>
                  {face.example}
                </Text>
              </View>
              {face.example_ar ? (
                <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
                  {face.example_ar}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
      {face.kind === 'phrase' ? <PhraseBack face={face} /> : null}
      {day == null && deckId && imgSrc ? (
        <Pressable onPress={() => void reportWrongPicture()}>
          <Text style={[{ fontSize: 14, color: tokens.inkMuted, textDecorationLine: 'underline' }, uiFont()]}>
            {t('cards.wrongPicture')}
          </Text>
        </Pressable>
      ) : null}
      {picMsg ? (
        <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>{picMsg}</Text>
      ) : null}
    </View>
  );
}

function PhraseBack({ face }: { face: CardFace }) {
  const { t } = useTranslation();
  const heard = face.role === 'heard';
  const hasSaidContext = Boolean(face.context_eg || face.replies_to_tl);
  const hasVariation = Boolean(face.variation_tl);
  if (!heard && !hasSaidContext && !hasVariation) return null;
  return (
    <View style={{ gap: 8 }}>
      {heard ? (
        <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont()]}>
          {t('cards.phraseHeard')}
        </Text>
      ) : (
        <>
          {face.context_eg ? (
            <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont()]}>
              {t('cards.phraseWhen', { note: face.context_eg })}
            </Text>
          ) : null}
          {face.replies_to_tl ? (
            <RichText
              segments={[
                {
                  text: t('cards.phraseHear'),
                  lang: getUiLocale() === 'en' ? 'tl' : 'eg',
                },
                { text: ' ', lang: 'tl' },
                { text: face.replies_to_tl, lang: 'tl', bold: true, group: 'a' },
              ]}
              style={{ fontSize: 14, color: tokens.ink }}
            />
          ) : null}
        </>
      )}
      {face.variation_tl ? (
        <RichText
          segments={[
            {
              text: t('cards.phraseAlt'),
              lang: getUiLocale() === 'en' ? 'tl' : 'eg',
            },
            { text: ' ', lang: 'tl' },
            { text: face.variation_tl, lang: 'tl', bold: true, group: 'a' },
          ]}
          style={{ fontSize: 14, color: tokens.ink }}
        />
      ) : null}
    </View>
  );
}

function VerbPoster({
  lemma,
  rows,
  targetLang,
}: {
  lemma: string;
  rows: NonNullable<CardFace['conjugation']>;
  targetLang: string;
}) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[{ fontSize: 14, color: tokens.inkMuted }, latinFont]}>{lemma}</Text>
        <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
          {t('cards.presentTense')}
        </Text>
      </View>
      {rows.map((row) => (
        <View
          key={row.person}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
        >
          <AudioChip text={row.tl} targetLang={targetLang} />
          <Text style={[{ width: 48, color: tokens.inkMuted }, latinFont]}>
            {row.label_tl ?? row.person}
          </Text>
          <Text style={[{ flex: 1, color: tokens.ink, fontWeight: '600' }, latinFont]}>
            {row.tl}
          </Text>
          {row.label_ar ? (
            <Text style={[{ color: tokens.inkMuted }, uiFont()]}>{row.label_ar}</Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function LevelsTenseTable({
  rows,
}: {
  rows: Array<{ person: string; tl: string; used: boolean }>;
}) {
  const label: Record<string, string> = {
    eu: 'eu',
    tu: 'tu',
    ele: 'ele/ela',
    nos: 'nós',
    eles: 'vocês',
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
      {rows.map((r) => (
        <Text
          key={r.person}
          style={[
            {
              width: '46%',
              textAlign: 'center',
              fontSize: 12,
              color: r.used ? tokens.primary : tokens.inkMuted,
              fontWeight: r.used ? '600' : '400',
            },
            latinFont,
          ]}
        >
          {label[r.person] ?? r.person} {r.tl}
        </Text>
      ))}
    </View>
  );
}

function ConjMiniTable({
  table,
  person,
  tense,
}: {
  table: NonNullable<NonNullable<CardFace['sentence']>['conj_table']>;
  person?: string;
  tense?: string;
}) {
  const tenseKey = tense === 'pret' ? 'perfeito' : 'presente';
  const personKey =
    person === 'nós' || person === 'nos'
      ? 'nós'
      : person === 'ele' || person === 'ela'
        ? 'ele'
        : 'eu';
  const cell = (
    tenseRow: 'presente' | 'perfeito',
    p: 'eu' | 'nós' | 'ele',
    value: string | undefined,
  ) => {
    const marked = tenseRow === tenseKey && p === personKey;
    return (
      <Text
        style={[
          {
            flex: 1,
            textAlign: 'center',
            color: marked ? tokens.primary : tokens.inkMuted,
            fontWeight: marked ? '600' : '400',
            fontSize: 12,
          },
          latinFont,
        ]}
      >
        {value ?? '—'}
      </Text>
    );
  };
  return (
    <View style={{ gap: 4, marginTop: 8 }}>
      <View style={{ flexDirection: 'row' }}>
        <Text style={{ flex: 1 }} />
        <Text style={[{ flex: 1, textAlign: 'center', color: tokens.inkMuted, fontSize: 12 }, latinFont]}>eu</Text>
        <Text style={[{ flex: 1, textAlign: 'center', color: tokens.inkMuted, fontSize: 12 }, latinFont]}>nós</Text>
        <Text style={[{ flex: 1, textAlign: 'center', color: tokens.inkMuted, fontSize: 12 }, latinFont]}>ele</Text>
      </View>
      <View style={{ flexDirection: 'row' }}>
        <Text style={[{ flex: 1, color: tokens.inkMuted, fontSize: 12 }, latinFont]}>pres.</Text>
        {cell('presente', 'eu', table.presente?.eu)}
        {cell('presente', 'nós', table.presente?.nós)}
        {cell('presente', 'ele', table.presente?.ele)}
      </View>
      <View style={{ flexDirection: 'row' }}>
        <Text style={[{ flex: 1, color: tokens.inkMuted, fontSize: 12 }, latinFont]}>perf.</Text>
        {cell('perfeito', 'eu', table.perfeito?.eu)}
        {cell('perfeito', 'nós', table.perfeito?.nós)}
        {cell('perfeito', 'ele', table.perfeito?.ele)}
      </View>
    </View>
  );
}

const styles = {
  flip: {
    width: '100%' as const,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: tokens.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
};
