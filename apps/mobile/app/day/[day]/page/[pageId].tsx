import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  findImageStepVisible,
  tokens,
  type LessonFormView,
  type LessonPlayResponse,
} from '@a-z-talkie/shared';
import { ScreenLoading } from '../../../../src/ui/ScreenLoading';
import { PagesShell } from '../../../../src/lesson/PagesShell';
import { clientErrorMessage } from '../../../../src/lib/errors';
import { StoryPlayer } from '../../../../src/lesson/StoryPlayer';
import { PatternPage } from '../../../../src/lesson/PatternPage';
import { VocabSlide, type VocabSlideData } from '../../../../src/lesson/VocabSlide';
import { fetchLessonPlay } from '../../../../src/lesson/loadPlay';
import { asPack, asStory, plainText } from '../../../../src/lesson/pack';
import { markStepDone } from '../../../../src/lesson/progress';
import { nativeLearnerHref } from '../../../../src/home/href';

export default function DayPageScreen() {
  const { day: dayRaw, pageId } = useLocalSearchParams<{
    day: string;
    pageId: string;
  }>();
  const day = Number(dayRaw);
  const { t } = useTranslation();
  const router = useRouter();
  const [payload, setPayload] = useState<LessonPlayResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [slideIndex, setSlideIndex] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPayload(await fetchLessonPlay(day));
    } catch (err) {
      setError(clientErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [day]);

  useEffect(() => {
    void load();
  }, [load]);

  const pack = payload ? asPack(payload.pack) : null;
  const page = pack?.pages.find((p) => p.id === pageId);
  const vocabSlides = useMemo(() => {
    if (!payload?.turns) return [] as VocabSlideData[];
    return payload.turns
      .filter((turn) => turn.stepId === pageId)
      .map((turn) => turn.content.slide as VocabSlideData | undefined)
      .filter((slide): slide is VocabSlideData => Boolean(slide));
  }, [payload, pageId]);

  if (loading) return <ScreenLoading />;
  if (error || !payload || !pack || !page) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <Text>{t('lesson.loadError')}</Text>
      </View>
    );
  }

  const pages = pack.pages.filter((p) => p.preset !== 'scene');
  const pageIndex = pages.findIndex((p) => p.id === page.id);
  const nextPage = pages[pageIndex + 1];
  const nextHref = nextPage
    ? `/day/${day}/page/${nextPage.id}`
    : findImageStepVisible(pack.items)
      ? `/day/${day}/find-image`
      : `/day/${day}/questions`;

  const goNext = () => {
    markStepDone(day, page.id, {}, payload.target_lang);
    const native = nativeLearnerHref(nextHref);
    if (native) router.push(native);
  };

  const isStory = page.preset === 'story';
  const isVocab = page.preset === 'vocab_flow';
  const isPattern =
    page.preset === 'pattern' ||
    page.preset === 'compare' ||
    page.preset === 'conjugation';

  return (
    <PagesShell
      day={day}
      title={plainText(page.title) || page.pill || t('lesson.pages')}
      footer={
        <View style={{ padding: 16 }}>
          <Pressable
            onPress={goNext}
            style={{
              borderRadius: 12,
              backgroundColor: tokens.primary,
              padding: 14,
              alignItems: 'center',
            }}
          >
            <Text style={{ color: tokens.paper, fontWeight: '700' }}>
              {nextPage ? t('lesson.nextPage') : t('lesson.dayQuestions')}
            </Text>
          </Pressable>
        </View>
      }
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        {isStory ? (
          <StoryPlayer
            story={asStory(payload.story)}
            testMode={page.role === 'test'}
            onDone={goNext}
          />
        ) : null}
        {isVocab ? (
          <View>
            {vocabSlides[slideIndex] ? (
              <VocabSlide
                day={day}
                slide={vocabSlides[slideIndex]!}
                items={pack.items}
                page={page}
                targetLang={payload.target_lang}
                active
                onCheckAnswered={() => {}}
              />
            ) : null}
            <Pressable
              onPress={() => {
                if (slideIndex + 1 < vocabSlides.length) setSlideIndex((i) => i + 1);
                else goNext();
              }}
              style={{ margin: 16, padding: 12, alignItems: 'center' }}
            >
              <Text style={{ color: tokens.primary }}>{t('lesson.advance')}</Text>
            </Pressable>
          </View>
        ) : null}
        {isPattern ? (
          <PatternPage
            day={day}
            page={page}
            items={pack.items}
            questions={pack.questions}
            forms={(payload.forms ?? {}) as Record<string, LessonFormView>}
            embedded={false}
          />
        ) : null}
        {!isStory && !isVocab && !isPattern ? (
          <PatternPage
            day={day}
            page={page}
            items={pack.items}
            questions={pack.questions}
            forms={(payload.forms ?? {}) as Record<string, LessonFormView>}
            embedded={false}
          />
        ) : null}
      </ScrollView>
    </PagesShell>
  );
}
