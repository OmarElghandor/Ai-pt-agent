import { useEffect, useState } from 'react';
import { I18nManager, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens, type LessonFormView, type Rt } from '@a-z-talkie/shared';
import { latinFont, uiFont } from '../ui/type';
import { AudioChip } from '../cards/AudioChip';
import { Icon } from '../ui/Icon';
import { playTalkTts } from '../talk/tts';
import { RichText } from './RichText';
import { DayQuestionCard } from './DayQuestionCard';
import {
  itemById,
  itemTl,
  plainText,
  type LessonBlock,
  type LessonItem,
  type LessonPage,
  type LessonQuestion,
} from './pack';

function cellText(
  cell: { ref: string } | Rt,
  items: LessonItem[],
  forms: Record<string, LessonFormView>,
): string {
  if (Array.isArray(cell)) return plainText(cell);
  const ref = cell.ref;
  if (forms[ref]?.tl) return forms[ref]!.tl;
  const item = itemById(items, ref);
  if (itemTl(item)) return itemTl(item);
  return '';
}

function BlockView({
  block,
  items,
  forms,
}: {
  block: LessonBlock;
  items: LessonItem[];
  forms: Record<string, LessonFormView>;
}) {
  const { t } = useTranslation();
  if (block.type === 'heading' && block.text) {
    return <RichText segments={block.text} style={{ fontSize: 18, color: tokens.ink }} />;
  }
  if (block.type === 'formula') {
    const pattern = itemById(items, block.pattern);
    const slots = pattern?.slots ?? [];
    const exampleIds = block.examples?.length
      ? block.examples
      : (pattern?.examples ?? []);
    return (
      <View style={{ gap: 10 }}>
        <View
          style={{
            flexDirection: I18nManager.isRTL ? 'row-reverse' : 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {slots.map((slot, index) => {
            if (slot.tl) {
              return (
                <Text
                  key={`${slot.tl}-${index}`}
                  style={[{ fontSize: 18, color: tokens.ink }, latinFont]}
                >
                  {slot.tl}
                </Text>
              );
            }
            const hole =
              slot.name_eg?.trim() || (slot.kind === 'number' ? 'رقم' : '…');
            return (
              <View
                key={`hole-${index}`}
                style={{
                  borderRadius: 999,
                  borderWidth: 1,
                  borderStyle: 'dashed',
                  borderColor: tokens.primary,
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                }}
              >
                <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont()]}>
                  {hole}
                </Text>
              </View>
            );
          })}
        </View>
        {exampleIds.map((ref) => {
          const item = itemById(items, ref);
          const tl = itemTl(item);
          if (!tl) return null;
          return (
            <View
              key={ref}
              style={{
                flexDirection: I18nManager.isRTL ? 'row-reverse' : 'row',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <AudioChip text={tl} />
              <Text style={[{ flex: 1, fontSize: 16, color: tokens.ink }, latinFont]}>
                {tl}
              </Text>
              {item?.ar ? (
                <Text style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}>
                  «{item.ar}»
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    );
  }
  if (block.type === 'examples') {
    return (
      <View style={{ gap: 8 }}>
        {(block.items ?? []).map((entry, i) => {
          const ref = typeof entry === 'string' ? entry : entry.ref;
          const item = itemById(items, ref);
          const tl = itemTl(item);
          return (
            <View
              key={`${ref}-${i}`}
              style={{
                borderRadius: 12,
                borderWidth: 1,
                borderColor: tokens.line,
                padding: 10,
                gap: 4,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[{ flex: 1, fontSize: 16, color: tokens.ink }, latinFont]}>
                  {tl}
                </Text>
                {tl ? <AudioChip text={tl} /> : null}
              </View>
              {item?.ar ? (
                <Text style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}>
                  {item.ar}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    );
  }
  if (block.type === 'cards') {
    const ids = (block.items ?? []).map((entry) =>
      typeof entry === 'string' ? entry : entry.ref,
    );
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {ids.map((id) => {
          const item = itemById(items, id);
          return (
            <View
              key={id}
              style={{
                borderRadius: 12,
                borderWidth: 1,
                borderColor: tokens.line,
                padding: 8,
                minWidth: '30%',
              }}
            >
              <Text style={[{ color: tokens.primary }, latinFont]}>{itemTl(item)}</Text>
              {item?.ar ? (
                <Text style={[{ fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
                  {item.ar}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    );
  }
  if (block.type === 'table') {
    return (
      <View style={{ borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: tokens.line }}>
        {(block.rows ?? []).map((row, ri) => (
          <View
            key={ri}
            style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: tokens.line }}
          >
            <View style={{ flex: 1, padding: 8 }}>
              {row.label ? <RichText segments={row.label} /> : null}
            </View>
            {(block.cells?.[ri] ?? []).map((cell, ci) => (
              <View key={ci} style={{ flex: 1, padding: 8 }}>
                <Text style={[{ color: tokens.ink }, latinFont]}>
                  {cellText(cell, items, forms)}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    );
  }
  if (block.type === 'tip') {
    const rule = block.kind === 'rule';
    return (
      <View
        style={{
          borderRadius: 16,
          backgroundColor: rule ? tokens.primary : tokens.attentionBg,
          padding: 12,
          gap: 6,
          flexDirection: rule ? 'row' : 'column',
          alignItems: rule ? 'flex-start' : undefined,
        }}
      >
        {rule ? <Icon name="auto_awesome" size={20} color={tokens.paper} /> : null}
        <View style={{ flex: 1, gap: 4 }}>
          {block.title ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {rule ? (
                <Text
                  style={[
                    { fontSize: 14, color: tokens.paper },
                    uiFont('semibold'),
                  ]}
                >
                  {t('lesson.rule')} ·
                </Text>
              ) : null}
              <RichText
                segments={block.title}
                forceColor={rule ? tokens.paper : undefined}
                style={{ fontSize: 14, color: rule ? tokens.paper : tokens.ink }}
              />
            </View>
          ) : null}
          {block.body ? (
            <RichText
              segments={block.body}
              forceColor={rule ? tokens.paper : undefined}
              style={{ fontSize: 14, color: rule ? tokens.paper : tokens.ink }}
            />
          ) : null}
        </View>
      </View>
    );
  }
  if (block.type === 'rules_list') {
    return (
      <View style={{ gap: 6 }}>
        {(block.items ?? []).map((line, i) =>
          Array.isArray(line) ? <RichText key={i} segments={line as Rt} /> : null,
        )}
      </View>
    );
  }
  if (block.type === 'vs_pairs') {
    return (
      <View style={{ gap: 8 }}>
        {(block.pairs ?? []).map((pair, i) => (
          <View key={i} style={{ gap: 4 }}>
            <Text style={[{ color: tokens.ink }, latinFont]}>
              {pair.left} · {pair.right}
            </Text>
            {pair.note ? <RichText segments={pair.note} /> : null}
          </View>
        ))}
      </View>
    );
  }
  if (block.type === 'dialogue') {
    return (
      <View style={{ gap: 6 }}>
        {(block.lines ?? []).map((line, i) =>
          typeof line === 'string' ? (
            <Text key={i}>{line}</Text>
          ) : (
            <Text key={i} style={[{ color: tokens.primary }, latinFont]}>
              {line.tl}
            </Text>
          ),
        )}
      </View>
    );
  }
  if (block.text) return <RichText segments={block.text} />;
  return null;
}

export function PatternPage({
  day,
  page,
  items,
  questions,
  forms,
  forceExamplesOpen,
  embedded = true,
}: {
  day: number;
  page: LessonPage;
  items: LessonItem[];
  questions: LessonQuestion[];
  forms: Record<string, LessonFormView>;
  forceExamplesOpen?: boolean;
  embedded?: boolean;
}) {
  const { t } = useTranslation();
  const [examplesOpen, setExamplesOpen] = useState(Boolean(forceExamplesOpen) || !embedded);
  useEffect(() => {
    if (forceExamplesOpen) setExamplesOpen(true);
  }, [forceExamplesOpen]);

  const blocks = page.blocks ?? [];
  const mainBlocks = blocks.filter(
    (b) => b.type !== 'examples' && b.type !== 'practice',
  );
  const exampleBlocks = blocks.filter((b) => b.type === 'examples');
  const quizIds = (page.check?.length ? page.check : page.quiz) ?? [];
  const quiz = quizIds
    .map((id) => questions.find((q) => q.id === id))
    .filter((q): q is LessonQuestion => Boolean(q))
    .slice(0, 3);

  return (
    <View style={{ padding: 12, gap: 12 }}>
      {!embedded && page.title ? (
        <RichText
          segments={page.title}
          style={{ fontSize: 22, color: tokens.ink }}
        />
      ) : null}
      {!embedded && page.subtitle ? (
        <RichText
          segments={page.subtitle}
          style={{ fontSize: 14, color: tokens.inkMuted }}
        />
      ) : null}
      <Text style={[{ fontSize: 12, color: tokens.primary }, uiFont('semibold')]}>
        {t('lesson.explain')}
      </Text>
      {mainBlocks.map((block) => (
        <BlockView key={block.id} block={block} items={items} forms={forms} />
      ))}
      {page.explain ? (
        <View
          style={{
            borderRadius: 16,
            backgroundColor: tokens.primaryTint,
            padding: 12,
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 8,
          }}
        >
          <Pressable
            onPress={() =>
              void playTalkTts({
                text: page.explain!.map((s) => s.text).join(''),
                lang: 'ar',
              })
            }
            accessibilityLabel={t('lesson.playAudio')}
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: tokens.card,
            }}
          >
            <Icon name="play_arrow" size={18} color={tokens.primary} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <RichText segments={page.explain} />
          </View>
        </View>
      ) : null}
      <Pressable
        onPress={() => setExamplesOpen((o) => !o)}
        style={{
          borderRadius: 999,
          borderWidth: 1,
          borderColor: tokens.primary,
          paddingVertical: 12,
          paddingHorizontal: 16,
          flexDirection: 'row',
          justifyContent: 'space-between',
        }}
      >
        <Text style={[{ fontSize: 16, color: tokens.primary }, uiFont()]}>
          {t('lesson.examples')}
        </Text>
        <Text style={{ color: tokens.primary }}>{examplesOpen ? '⌃' : '⌄'}</Text>
      </Pressable>
      {examplesOpen
        ? exampleBlocks.map((block) => (
            <BlockView key={block.id} block={block} items={items} forms={forms} />
          ))
        : null}
      {quiz.length ? (
        <View style={{ gap: 10 }}>
          <Text style={[{ fontSize: 14, color: tokens.ink }, uiFont('semibold')]}>
            {t('lesson.gotIt')}
          </Text>
          {quiz.map((q, i) => (
            <DayQuestionCard
              key={q.id}
              day={day}
              question={q}
              items={items}
              index={i}
              total={quiz.length}
              framed={false}
              hideCounter
              pageId={page.id}
              onAnswered={(ok) => {
                if (!ok) setExamplesOpen(true);
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
