import { Text } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  tokens,
  type FindImageRound,
  type LessonChatTurnDto,
  type LessonFormView,
} from '@a-z-talkie/shared';
import { uiFont } from '../ui/type';
import { ChatCardFrame } from './ChatCardFrame';
import { StoryPlayer } from './StoryPlayer';
import { VocabSlide, type VocabSlideData } from './VocabSlide';
import { PatternPage } from './PatternPage';
import { FindImageGame } from './FindImageGame';
import { DayQuestionCard } from './DayQuestionCard';
import { EndSummaryCard } from './LessonChatCards';
import {
  asPack,
  asStory,
  type LessonPackView,
} from './pack';

export function TurnContent({
  turn,
  pack,
  story,
  findRounds,
  forms,
  day,
  targetLang,
  isCurrent,
  muted,
  learnerName,
  patternExamplesOpen,
  onStoryDone,
  onCheckAnswered,
  onFindDone,
  onQuestionAnswered,
}: {
  turn: LessonChatTurnDto;
  pack: unknown;
  story: unknown;
  findRounds: FindImageRound[];
  forms: Record<string, LessonFormView>;
  day: number;
  targetLang?: string;
  isCurrent: boolean;
  muted: boolean;
  learnerName?: string | null;
  patternExamplesOpen: boolean;
  onStoryDone: () => void;
  onCheckAnswered: (ok: boolean) => void;
  onFindDone: () => void;
  onQuestionAnswered: (ok: boolean) => void;
}) {
  const { t } = useTranslation();
  const view = asPack(pack);
  const storyView = asStory(story);
  const kind = turn.content.kind;

  if (kind === 'story' || kind === 'story_test') {
    return (
      <ChatCardFrame>
        <StoryPlayer
          story={storyView}
          embedded
          testMode={kind === 'story_test'}
          muted={muted}
          onDone={onStoryDone}
        />
      </ChatCardFrame>
    );
  }

  if (
    kind === 'item' ||
    kind === 'phrase_in_use' ||
    kind === 'micro_check' ||
    kind === 'tip' ||
    kind === 'breather'
  ) {
    const vocabPage = view.pages.find((p) => p.preset === 'vocab_flow');
    const slide = turn.content.slide as VocabSlideData | undefined;
    if (!slide) return null;
    return (
      <ChatCardFrame>
        <VocabSlide
          day={day}
          slide={slide}
          items={view.items}
          page={vocabPage}
          targetLang={targetLang}
          muted={muted}
          active={isCurrent}
          onCheckAnswered={kind === 'micro_check' ? onCheckAnswered : undefined}
        />
      </ChatCardFrame>
    );
  }

  if (kind === 'pattern') {
    const pageId = String(turn.content.pageId ?? '');
    const page = view.pages.find((p) => p.id === pageId);
    if (!page) return null;
    return (
      <ChatCardFrame>
        <PatternPage
          day={day}
          page={page}
          items={view.items}
          questions={view.questions}
          forms={forms}
          forceExamplesOpen={patternExamplesOpen}
        />
      </ChatCardFrame>
    );
  }

  if (kind === 'find_image') {
    return (
      <ChatCardFrame>
        <FindImageGame
          day={day}
          rounds={findRounds}
          situationEg={view.lesson?.situation?.eg}
          embedded
          muted={muted}
          onDone={onFindDone}
        />
      </ChatCardFrame>
    );
  }

  if (kind === 'day_question') {
    const qid = String(turn.content.questionId ?? '');
    const qIndex = Number(turn.content.questionIndex);
    const dayQuestions = view.questions.filter((x) => x.use !== 'practice');
    const q =
      (Number.isInteger(qIndex) ? dayQuestions[qIndex] : undefined) ??
      view.questions.find((x) => x.id === qid);
    if (!q) {
      return (
        <ChatCardFrame style={{ padding: 16 }}>
          <Text style={[{ color: tokens.inkMuted }, uiFont()]}>
            {t('lesson.questionMissing')}
          </Text>
        </ChatCardFrame>
      );
    }
    return (
      <DayQuestionCard
        key={`${q.id}-${qIndex}`}
        day={day}
        question={q}
        items={view.items}
        index={Number(turn.content.questionIndex) || 0}
        total={Number(turn.content.total) || 1}
        onAnswered={onQuestionAnswered}
      />
    );
  }

  if (kind === 'end_summary') {
    const words = view.items
      .filter((i) => i.type === 'word' || i.type === 'phrase' || i.type === 'set')
      .slice(0, 8)
      .map((i) => ({ tl: i.tl ?? '' }))
      .filter((w) => w.tl);
    return (
      <EndSummaryCard
        day={day}
        words={words}
        learnerName={learnerName}
      />
    );
  }

  return (
    <ChatCardFrame style={{ padding: 16 }}>
      <Text style={[{ color: tokens.meta }, uiFont()]}>{kind}</Text>
    </ChatCardFrame>
  );
}

export type { LessonPackView };
