import { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
  CustomDeckFoundSchema,
  CustomDeckGenerateSchema,
  CustomDeckQuotaSchema,
  CustomDeckSaveSchema,
  tokens,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';
import { formatCount } from '../lib/formatLocale';
import { Icon } from '../ui/Icon';
import { ScreenLoading } from '../ui/ScreenLoading';
import { latinFont, uiFont } from '../ui/type';
import { AudioChip } from './AudioChip';
import { cardsDeckHref } from './href';

const CHIP_KEYS = [
  'cards.chipWeather',
  'cards.chipKitchen',
  'cards.chipDoctor',
  'cards.chipMarket',
  'cards.chipBathroom',
  'cards.chipTransport',
] as const;

type FoundDeck = {
  id: string;
  title_tl?: string;
  title_ar?: string;
  word_count?: number;
};

type PreviewWord = {
  key: string;
  tl: string;
  ar?: string;
};

type Step = 'topic' | 'found' | 'generating' | 'preview' | 'error';

export function CreateDeckFlow() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [topic, setTopic] = useState('');
  const [step, setStep] = useState<Step>('topic');
  const [quotaRemaining, setQuotaRemaining] = useState<number | null>(null);
  const [found, setFound] = useState<FoundDeck[]>([]);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [titleAr, setTitleAr] = useState('');
  const [words, setWords] = useState<PreviewWord[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [errorEg, setErrorEg] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch('/api/v2/custom-decks/quota');
        if (!res.ok) return;
        const parsed = CustomDeckQuotaSchema.safeParse(await res.json());
        if (!cancelled && parsed.success && typeof parsed.data.remaining === 'number') {
          setQuotaRemaining(parsed.data.remaining);
        }
      } catch {
        /* quiet */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function goHome() {
    router.replace('/(tabs)/cards');
  }

  async function onFindOrGenerate(forceNew: boolean) {
    setErrorEg(null);
    const topicText = topic.trim();
    if (!topicText) return;

    if (!forceNew) {
      try {
        const res = await apiFetch('/api/v2/custom-decks/find', {
          method: 'POST',
          body: JSON.stringify({ topic: topicText }),
        });
        if (res.ok) {
          const parsed = CustomDeckFoundSchema.safeParse(await res.json());
          if (parsed.success && parsed.data.decks && parsed.data.decks.length > 0) {
            setFound(parsed.data.decks);
            setStep('found');
            return;
          }
        }
      } catch {
        /* fall through to generate */
      }
    }

    setStep('generating');
    try {
      const res = await apiFetch('/api/v2/custom-decks/generate', {
        method: 'POST',
        body: JSON.stringify({ topic: topicText }),
      });
      const parsed = CustomDeckGenerateSchema.safeParse(await res.json());
      const data = parsed.success ? parsed.data : {};
      if (typeof data.quota_remaining === 'number') {
        setQuotaRemaining(data.quota_remaining);
      }
      if (!res.ok || !data.ok || !data.draft_id || !data.words) {
        setErrorEg(data.message_eg ?? t('cards.createFailed'));
        setStep('error');
        return;
      }
      setDraftId(data.draft_id);
      setTitleAr(data.title_ar ?? topicText);
      setWords(
        data.words.map((w) => ({
          key: w.key,
          tl: w.tl,
          ar: w.ar,
        })),
      );
      setRemoved(new Set());
      setStep('preview');
    } catch {
      setErrorEg(t('cards.createFailed'));
      setStep('error');
    }
  }

  async function onSave() {
    if (!draftId) return;
    const remaining = words.filter((w) => !removed.has(w.key));
    if (remaining.length < 15) {
      setErrorEg(t('cards.saveMinWords'));
      return;
    }
    setPending(true);
    try {
      const res = await apiFetch('/api/v2/custom-decks/save', {
        method: 'POST',
        body: JSON.stringify({
          draft_id: draftId,
          removed_keys: [...removed],
        }),
      });
      const parsed = CustomDeckSaveSchema.safeParse(await res.json());
      const data = parsed.success ? parsed.data : {};
      if (!res.ok || !data.ok || !data.deck_id) {
        setErrorEg(data.message_eg ?? t('cards.saveFailed'));
        return;
      }
      router.replace(cardsDeckHref(`custom:${data.deck_id}`));
    } catch {
      setErrorEg(t('cards.saveFailed'));
    } finally {
      setPending(false);
    }
  }

  const remainingCount = words.filter((w) => !removed.has(w.key)).length;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.root, { paddingTop: insets.top + 8 }]}
    >
      <View style={styles.header}>
        <Pressable onPress={goHome} style={styles.backBtn}>
          <Icon name="arrow_forward" size={24} color={tokens.ink} />
        </Pressable>
        <Text style={[{ fontSize: 20, color: tokens.ink }, uiFont('bold')]}>
          {t('cards.createDeck')}
        </Text>
      </View>

      {step === 'topic' || step === 'error' ? (
        <View style={{ gap: 16 }}>
          <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
            {t('cards.createTopic')}
          </Text>
          <TextInput
            value={topic}
            onChangeText={(v) => setTopic(v.slice(0, 60))}
            placeholder={t('cards.createTopicPlaceholder')}
            placeholderTextColor={tokens.inkMuted}
            style={[styles.input, uiFont()]}
          />
          {quotaRemaining != null ? (
            <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
              {t('cards.quotaLeft', { count: formatCount(quotaRemaining) })}
            </Text>
          ) : null}
          <View style={styles.chips}>
            {CHIP_KEYS.map((key) => {
              const label = t(key);
              return (
                <Pressable
                  key={key}
                  onPress={() => setTopic(label)}
                  style={styles.chip}
                >
                  <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont()]}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {errorEg ? (
            <Text style={[styles.errorBox, uiFont()]}>{errorEg}</Text>
          ) : null}
          <Pressable
            disabled={!topic.trim()}
            onPress={() => void onFindOrGenerate(false)}
            style={[styles.primary, !topic.trim() && { opacity: 0.5 }]}
          >
            <Text style={[styles.primaryText, uiFont('bold')]}>
              {t('cards.createContinue')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {step === 'found' && found[0] ? (
        <View style={{ gap: 16 }}>
          <Text style={[{ fontSize: 16, color: tokens.ink }, uiFont()]}>
            {t('cards.foundDeck', {
              title: found[0].title_ar || found[0].title_tl || '',
              count: formatCount(found[0].word_count ?? 0),
            })}
          </Text>
          <Pressable
            style={styles.primary}
            onPress={() =>
              router.push(cardsDeckHref(`custom:${found[0]!.id}`))
            }
          >
            <Text style={[styles.primaryText, uiFont('bold')]}>
              {t('cards.addDeck')}
            </Text>
          </Pressable>
          <Pressable
            style={styles.secondary}
            onPress={() => void onFindOrGenerate(true)}
          >
            <Text style={[{ color: tokens.primary, fontSize: 14 }, uiFont('semibold')]}>
              {t('cards.makeAnyway')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {step === 'generating' ? (
        <ScreenLoading fullScreen={false} label={t('cards.preparingWords')} />
      ) : null}

      {step === 'preview' ? (
        <View style={{ gap: 12 }}>
          <Text style={[{ fontSize: 18, color: tokens.ink }, uiFont('bold')]}>
            {titleAr}
          </Text>
          <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
            {t('cards.previewLeft', { count: formatCount(remainingCount) })}
          </Text>
          {errorEg ? (
            <Text style={[styles.errorBox, uiFont()]}>{errorEg}</Text>
          ) : null}
          {words.map((w) => {
            const gone = removed.has(w.key);
            return (
              <View
                key={w.key}
                style={[styles.wordRow, gone && { opacity: 0.4 }]}
              >
                <AudioChip text={w.tl} />
                <View style={{ flex: 1 }}>
                  <Text style={[{ fontSize: 16, color: tokens.ink }, latinFont, { fontWeight: '600' }]}>
                    {w.tl}
                  </Text>
                  <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
                    {w.ar}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setRemoved((prev) => {
                      const next = new Set(prev);
                      if (next.has(w.key)) next.delete(w.key);
                      else next.add(w.key);
                      return next;
                    });
                  }}
                >
                  <Text style={[{ color: tokens.action, fontSize: 14 }, uiFont()]}>
                    {gone ? t('cards.restoreWord') : t('cards.removeWord')}
                  </Text>
                </Pressable>
              </View>
            );
          })}
          <Pressable
            disabled={pending || remainingCount < 15}
            onPress={() => void onSave()}
            style={[
              styles.primary,
              (pending || remainingCount < 15) && { opacity: 0.5 },
            ]}
          >
            <Text style={[styles.primaryText, uiFont('bold')]}>
              {t('cards.saveDeck')}
            </Text>
          </Pressable>
          <Pressable onPress={goHome}>
            <Text style={[{ textAlign: 'center', color: tokens.inkMuted }, uiFont()]}>
              {t('cards.cancel')}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: tokens.paper },
  root: { padding: 16, gap: 16, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: tokens.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.card,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: tokens.ink,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: tokens.paperDeep,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    borderRadius: 14,
    backgroundColor: tokens.sand,
    padding: 12,
    fontSize: 14,
    color: tokens.ink,
  },
  primary: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: tokens.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: tokens.paper, fontSize: 16 },
  secondary: {
    minHeight: 44,
    borderRadius: 14,
    backgroundColor: tokens.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    backgroundColor: tokens.card,
    borderWidth: 1,
    borderColor: tokens.line,
    padding: 12,
  },
});
