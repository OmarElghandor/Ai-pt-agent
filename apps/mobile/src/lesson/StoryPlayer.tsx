import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { formatCount } from '../lib/formatLocale';
import { playStoryLineAudio, stopLessonAudio } from './audio';
import {
  isLearnerSpeaker,
  speakerName,
  type StoryView,
} from './pack';

const SPEEDS = [1, 0.7] as const;

export function StoryPlayer({
  story,
  embedded = false,
  testMode = false,
  muted = false,
  onDone,
}: {
  story: StoryView | null;
  embedded?: boolean;
  testMode?: boolean;
  muted?: boolean;
  onDone?: () => void;
}) {
  const { t } = useTranslation();
  const lines = story?.lines ?? [];
  const [index, setIndex] = useState(0);
  const [wantPlay, setWantPlay] = useState(true);
  const [showMeaning, setShowMeaning] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(0);
  const gen = useRef(0);

  const line = lines[index];
  const total = lines.length;
  const speed = SPEEDS[speedIdx] ?? 1;

  useEffect(() => {
    setShowMeaning(false);
  }, [index]);

  useEffect(() => {
    if (!line || !wantPlay || muted) return;
    const my = ++gen.current;
    void playStoryLineAudio({
      storyId: story?.id,
      lineIndex: index,
      speaker: line.speaker,
      text: line.tl,
      version: story?.version,
      speed: speed < 1 ? 'slow' : 'normal',
      recordedUrl:
        speed < 1 ? line.audio?.slow ?? line.audio?.normal : line.audio?.normal,
    }).then(() => {
      if (my !== gen.current || !wantPlay) return;
      if (index + 1 >= total) {
        setWantPlay(false);
        onDone?.();
      } else {
        setIndex((i) => i + 1);
      }
    });
    return () => {
      gen.current += 1;
      stopLessonAudio();
    };
  }, [index, wantPlay, muted, line?.tl, story?.id]);

  if (!lines.length) {
    return (
      <View style={{ padding: 16, gap: 12, alignItems: 'center' }}>
        <Text style={[{ color: tokens.inkMuted, fontSize: 14 }, uiFont()]}>
          {t('lesson.storyMissing')}
        </Text>
        {embedded && onDone ? (
          <Pressable
            onPress={onDone}
            style={{
              borderRadius: 999,
              backgroundColor: tokens.primary,
              paddingHorizontal: 20,
              paddingVertical: 8,
            }}
          >
            <Text style={[{ color: tokens.paper }, uiFont('semibold')]}>
              {t('lesson.storyContinue')}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const scene = story?.image?.url ?? null;
  const learner = line ? isLearnerSpeaker(line.speaker, story?.cast) : false;
  const name = line ? speakerName(line.speaker, story?.cast) : '';

  return (
    <View>
      <View
        style={{
          width: '100%',
          aspectRatio: 4 / 3,
          backgroundColor: tokens.paperDeep,
        }}
      >
        {scene ? (
          <Image
            source={{ uri: scene }}
            style={{ width: '100%', height: '100%' }}
            resizeMode="contain"
          />
        ) : null}
        {testMode ? (
          <Text
            style={[
              {
                position: 'absolute',
                top: 12,
                alignSelf: 'center',
                fontSize: 12,
                color: tokens.inkMuted,
              },
              uiFont(),
            ]}
          >
            {t('lesson.storyTestHint')}
          </Text>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 16, paddingBottom: 20, paddingTop: 16, gap: 8 }}>
        <Text style={[{ fontSize: 13, color: tokens.inkMuted }, uiFont()]}>
          {learner ? t('lesson.youSay') : t('lesson.theySpeak', { name })}
        </Text>
        {line ? (
          <Pressable onPress={() => !testMode && setShowMeaning(true)}>
            <Text style={[{ fontSize: 20, color: tokens.primary }, latinFont]}>
              {line.tl}
            </Text>
            {showMeaning && !testMode && line.ar ? (
              <Text style={[{ marginTop: 6, fontSize: 16, color: tokens.ink }, uiFont()]}>
                {line.ar}
              </Text>
            ) : !testMode ? (
              <Text style={[{ marginTop: 6, fontSize: 13, color: tokens.inkMuted }, uiFont()]}>
                {t('lesson.storyMeaningHint')}
              </Text>
            ) : null}
          </Pressable>
        ) : null}
        <Text style={[{ marginTop: 8, fontSize: 12, color: tokens.inkMuted }, uiFont()]}>
          {t('lesson.storyLineOf', {
            current: formatCount(index + 1),
            total: formatCount(total),
          })}
        </Text>
        <View
          style={{
            height: 6,
            borderRadius: 999,
            backgroundColor: tokens.line,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              height: 6,
              width: `${((index + 1) / Math.max(1, total)) * 100}%`,
              backgroundColor: tokens.primary,
            }}
          />
        </View>
        <View
          style={{
            marginTop: 12,
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 16,
          }}
        >
          <Pressable
            onPress={() => setSpeedIdx((i) => (i + 1) % SPEEDS.length)}
            accessibilityLabel={t('lesson.storySpeed')}
            style={{
              minHeight: 44,
              minWidth: 56,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: tokens.line,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={[{ color: tokens.primary }, latinFont]}>
              {speed === 1 ? '1×' : '0.7×'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setWantPlay((v) => !v)}
            accessibilityLabel={wantPlay ? t('lesson.storyPause') : t('lesson.storyPlay')}
            style={{
              width: 56,
              height: 56,
              borderRadius: 28,
              backgroundColor: tokens.action,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon
              name={wantPlay ? 'pause' : 'play_arrow'}
              size={28}
              color={tokens.paper}
            />
          </Pressable>
        </View>
        {embedded ? (
          <Pressable
            onPress={() => {
              gen.current += 1;
              stopLessonAudio();
              setWantPlay(false);
              onDone?.();
            }}
            style={{
              marginTop: 8,
              minHeight: 44,
              borderRadius: 12,
              backgroundColor: tokens.action,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: 8,
            }}
          >
            <Icon name="arrow_downward" size={18} color={tokens.paper} />
            <Text style={[{ color: tokens.paper, fontSize: 16 }, uiFont('semibold')]}>
              {t('lesson.storyDone')}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
