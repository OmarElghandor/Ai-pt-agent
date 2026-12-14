'use client';

import { useMemo, useState } from 'react';
import type { Item } from '@/lib/v2/content/items';
import type { Question } from '@/lib/v2/content/lesson';
import {
  isClosedQuestionType,
  isOpenWriteType,
  isSpeakingType,
} from '@/lib/v2/generation/lesson/questionTypes';
import { BuildSentenceQuestion } from '@/components/v2/questions/BuildSentenceQuestion';
import { ChoiceQuestion } from '@/components/v2/questions/ChoiceQuestion';
import {
  ListenPickImage,
  listenPickImageCorrect,
} from '@/components/v2/questions/ListenPickImage';
import { SpeakQuestion } from '@/components/v2/questions/SpeakQuestion';
import { WriteQuestion } from '@/components/v2/questions/WriteQuestion';
import type { QuestionGradeResult } from '@/components/v2/questions/types';
import { LearnerAnswerBubble } from './LessonChatBubbles';
import { ChatCardFrame } from './ChatCardFrame';

function newAnswerId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `q_${Date.now()}`;
}

function postAnswer(body: Record<string, unknown>): void {
  void fetch('/api/v2/answers', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-timezone':
        typeof Intl !== 'undefined'
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : 'UTC',
    },
    body: JSON.stringify(body),
  }).catch(() => {});
}

/** Single day-question embed — mirrors QuestionSession type switch. */
export function ChatDayQuestion({
  day,
  question,
  items,
  index,
  total,
  onAnswered,
}: {
  day: number;
  question: Question;
  items: Item[];
  index: number;
  total: number;
  onAnswered: (correct: boolean) => void;
}) {
  const itemMap = useMemo(
    () => new Map(items.map((i) => [i.id, i])),
    [items],
  );
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [graded, setGraded] = useState(false);
  const [lastCorrect, setLastCorrect] = useState(false);
  const [draftText, setDraftText] = useState('');
  const type = String(question.type ?? 'choice');

  const finish = (correct: boolean) => {
    if (graded) return;
    setGraded(true);
    setLastCorrect(correct);
    onAnswered(correct);
  };

  const onSelect = (i: number) => {
    if (graded) return;
    setSelectedIndex(i);
    if (type === 'listen_pick_image') {
      const ok = listenPickImageCorrect(question, itemMap, i);
      postAnswer({
        kind: 'closed',
        answer_id: newAnswerId(),
        day,
        skill: question.skill ?? 'listening',
        option_index: i,
        correct: ok,
        question_id: question.id,
        question_type: type,
      });
      finish(ok);
      return;
    }
    if (isClosedQuestionType(type) || type === 'choice') {
      const legacyCorrect = (question as { correct?: unknown }).correct;
      const answer =
        typeof question.answer === 'number'
          ? question.answer
          : typeof legacyCorrect === 'number'
            ? legacyCorrect
            : 0;
      const ok = i === answer;
      postAnswer({
        kind: 'closed',
        answer_id: newAnswerId(),
        day,
        skill: question.skill ?? 'reading',
        option_index: i,
        correct_index: answer,
        question_id: question.id,
        question_type: type,
      });
      finish(ok);
    }
  };

  const handleImmediateGrade = (result: QuestionGradeResult) => {
    finish(Boolean(result.correct));
  };

  return (
    <ChatCardFrame className="p-4">
      <p className="mb-3 font-[family-name:var(--font-v2-arabic)] text-xs text-v2-ink-muted">
        السؤال {index + 1} من {total}
      </p>
      {type === 'listen_pick_image' ? (
        <ListenPickImage
          question={question}
          items={itemMap}
          graded={graded}
          selectedIndex={selectedIndex}
          onSelect={onSelect}
        />
      ) : type === 'build_sentence' ? (
        <BuildSentenceQuestion
          key={question.id}
          question={question}
          items={itemMap}
          graded={graded}
          selectedIndex={selectedIndex}
          onSelect={setSelectedIndex}
          onGrade={handleImmediateGrade}
        />
      ) : isOpenWriteType(type) ? (
        <WriteQuestion
          key={question.id}
          question={question}
          items={itemMap}
          graded={graded}
          selectedIndex={selectedIndex}
          onSelect={setSelectedIndex}
          draftText={draftText}
          onDraftText={setDraftText}
          onGrade={handleImmediateGrade}
        />
      ) : isSpeakingType(type) ? (
        <SpeakQuestion
          key={question.id}
          question={question}
          items={itemMap}
          graded={graded}
          selectedIndex={selectedIndex}
          onSelect={setSelectedIndex}
          draftText={draftText}
          onDraftText={setDraftText}
          onGrade={handleImmediateGrade}
        />
      ) : (
        <ChoiceQuestion
          question={question}
          items={itemMap}
          graded={graded}
          selectedIndex={selectedIndex}
          onSelect={onSelect}
        />
      )}
      {graded && draftText.trim() ? (
        <div className="mt-3">
          <LearnerAnswerBubble
            text={draftText.trim()}
            result={lastCorrect ? 'ممتاز! ✓' : 'قريبة — بص التصحيح'}
            nearMiss={!lastCorrect}
          />
        </div>
      ) : null}
    </ChatCardFrame>
  );
}
