import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { tokens, type PlayMode } from '@a-z-talkie/shared';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { formatCount, formatPadCount } from '../lib/formatLocale';
import { nativeLearnerHref } from '../home/href';
import { readPlayMode } from './prefs';
import type { DayStepView, DayStepsView } from './loadPlay';

type Status = 'done' | 'current' | 'locked';

function isCounted(step: DayStepView): boolean {
  if (typeof step.counted === 'boolean') return step.counted;
  return step.kind !== 'practice';
}

function stepIcon(kind: DayStepView['kind'], status: Status): string {
  if (status === 'done') return 'check_circle';
  if (status === 'locked') return 'lock';
  if (kind === 'questions') return 'quiz';
  if (kind === 'find_image') return 'image_search';
  return 'menu_book';
}

export function DayMap({
  day,
  steps,
  doneIds,
  nextStepId,
}: {
  day: number;
  steps: DayStepsView;
  doneIds: string[];
  nextStepId: string | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [playMode, setPlayMode] = useState<PlayMode>('chat');
  useEffect(() => {
    void readPlayMode().then(setPlayMode);
  }, []);

  const doneSet = useMemo(() => new Set(doneIds), [doneIds]);
  const display = steps.displaySteps;

  function hrefForStep(step: DayStepView): string | null {
    if (!step.href) return null;
    if (playMode === 'pages') return step.href;
    return `/day/${day}/chat`;
  }

  let markedCurrent = false;
  const rows = display.map((step, i) => {
    const prev = display[i - 1];
    const prevDone = !prev || doneSet.has(prev.id);
    if (doneSet.has(step.id)) return { step, status: 'done' as Status };
    if (nextStepId && step.id === nextStepId) {
      markedCurrent = true;
      return { step, status: 'current' as Status };
    }
    if (step.kind === 'questions') {
      const unlocked = steps.questionsAfterId
        ? doneSet.has(steps.questionsAfterId)
        : prevDone;
      if (!unlocked) return { step, status: 'locked' as Status };
    }
    if (
      (step.kind === 'page' || step.kind === 'find_image') &&
      prev &&
      !prevDone
    ) {
      if (
        prev.kind === 'page' ||
        prev.kind === 'questions' ||
        prev.kind === 'find_image'
      ) {
        return { step, status: 'locked' as Status };
      }
    }
    if (!markedCurrent && (prevDone || i === 0)) {
      markedCurrent = true;
      return { step, status: 'current' as Status };
    }
    if (!prevDone) return { step, status: 'locked' as Status };
    if (!markedCurrent) {
      markedCurrent = true;
      return { step, status: 'current' as Status };
    }
    return { step, status: 'locked' as Status };
  });

  const counted = display.filter(isCounted);
  const countedDone = counted.filter((s) => doneSet.has(s.id)).length;
  const totalMinutes =
    steps.totalCountedMinutes ||
    counted.reduce((sum, s) => sum + (s.minutes ?? 0), 0);
  const remainingMinutes = rows
    .filter((r) => r.status !== 'done' && isCounted(r.step))
    .reduce((sum, r) => sum + (r.step.minutes ?? 0), 0);
  const currentRow = rows.find((r) => r.status === 'current') ?? null;
  const currentHref = currentRow ? hrefForStep(currentRow.step) : null;

  return (
    <View style={{ flex: 1, backgroundColor: tokens.paper, paddingTop: insets.top }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: tokens.line,
        }}
      >
        <Pressable
          onPress={() => router.replace('/(tabs)')}
          accessibilityLabel={t('lesson.dayMapBack')}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="arrow_forward" size={24} color={tokens.ink} />
        </Pressable>
        <Text style={[{ fontSize: 18, color: tokens.primary }, uiFont('semibold')]}>
          {t('lesson.dayStations')}
        </Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 120 }}>
        <View
          style={{
            borderRadius: 16,
            backgroundColor: tokens.paperDeep,
            padding: 16,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                borderRadius: 999,
                backgroundColor: tokens.primary,
                paddingHorizontal: 12,
                paddingVertical: 4,
              }}
            >
              <Icon name="map" size={16} color={tokens.paper} />
              <Text style={[{ fontSize: 12, color: tokens.paper }, uiFont()]}>
                {t('lesson.dayPlan', { day: formatCount(day) })}
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                borderRadius: 999,
                backgroundColor: tokens.card,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Icon name="schedule" size={16} color={tokens.primary} />
              <Text style={[{ fontSize: 10, color: tokens.inkMuted }, uiFont('semibold')]}>
                {t('lesson.dayMinutes', { minutes: formatCount(totalMinutes) })}
              </Text>
            </View>
          </View>
          <Text style={[{ fontSize: 24, color: tokens.primary }, uiFont('bold')]}>
            {steps.situation?.eg ?? t('lesson.dayHeading', { day: formatCount(day) })}
          </Text>
          {steps.situation?.tl ? (
            <Text
              style={[
                { fontSize: 14, color: tokens.action, writingDirection: 'ltr' },
                latinFont,
              ]}
            >
              {steps.situation.tl} · Dia {day}
            </Text>
          ) : null}
          <Text style={[{ fontSize: 14, color: tokens.inkMuted }, uiFont()]}>
            {t('lesson.dayStationsBlurb', { count: formatCount(counted.length) })}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1, flexDirection: 'row', gap: 2, height: 8 }}>
              {counted.map((step) => (
                <View
                  key={step.id}
                  style={{
                    flex: 1,
                    borderRadius: 999,
                    backgroundColor: doneSet.has(step.id)
                      ? tokens.action
                      : tokens.line,
                  }}
                />
              ))}
            </View>
            <Text style={[{ fontSize: 12, color: tokens.ink }, uiFont('semibold')]}>
              {t('lesson.stationsDone', {
                done: formatCount(countedDone),
                total: formatCount(counted.length),
              })}
            </Text>
          </View>
        </View>

        <View>
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 24,
              bottom: 32,
              end: 21,
              width: 4,
              borderRadius: 999,
              backgroundColor: tokens.line,
            }}
          />
          {rows.map(({ step, status }, index) => {
            const href = hrefForStep(step);
            const locked = status === 'locked' || !href;
            const pillBg =
              status === 'done'
                ? tokens.primaryFixed
                : status === 'current'
                  ? tokens.action
                  : tokens.line;
            const pillColor =
              status === 'done'
                ? tokens.primaryStrong
                : status === 'current'
                  ? tokens.paper
                  : tokens.inkMuted;
            return (
              <Pressable
                key={step.id}
                disabled={locked}
                onPress={() => {
                  const native = nativeLearnerHref(href);
                  if (native) router.push(native);
                }}
                style={{
                  flexDirection: 'row',
                  gap: 12,
                  opacity: locked ? 0.7 : 1,
                  marginBottom: 16,
                }}
              >
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor:
                      status === 'locked'
                        ? tokens.paperDeep
                        : status === 'current'
                          ? tokens.action
                          : tokens.primary,
                    borderWidth: status === 'current' ? 4 : 0,
                    borderColor: tokens.actionTint,
                  }}
                >
                  {status === 'current' ? (
                    <Text style={[{ color: tokens.paper }, uiFont('bold')]}>
                      {formatPadCount(index + 1)}
                    </Text>
                  ) : (
                    <Icon
                      name={stepIcon(step.kind, status)}
                      size={20}
                      color={status === 'locked' ? tokens.inkMuted : tokens.paper}
                      fill={status === 'done'}
                    />
                  )}
                </View>
                <View
                  style={{
                    flex: 1,
                    borderRadius: 16,
                    padding: 16,
                    backgroundColor:
                      status === 'locked' ? tokens.paperDeep : tokens.card,
                    borderWidth: status === 'current' ? 2 : 0,
                    borderColor: tokens.action,
                  }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Text
                      style={[
                        {
                          fontSize: 10,
                          color: status === 'current' ? tokens.action : tokens.inkMuted,
                        },
                        uiFont('bold'),
                      ]}
                    >
                      {status === 'current'
                        ? `${t('lesson.stationCurrent')} 🎯`
                        : t('lesson.stationN', { n: formatPadCount(index + 1) })}
                    </Text>
                    <View
                      style={{
                        borderRadius: 999,
                        backgroundColor: pillBg,
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                      }}
                    >
                      <Text
                        style={[{ fontSize: 10, color: pillColor }, uiFont('semibold')]}
                      >
                        {status === 'done'
                          ? t('lesson.statusDone')
                          : status === 'current'
                            ? t('lesson.statusCurrent')
                            : t('lesson.statusLocked')}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={[
                      { marginTop: 4, fontSize: 18, color: tokens.primary },
                      uiFont('bold'),
                    ]}
                  >
                    {step.title}
                  </Text>
                  {step.subtitle ? (
                    <Text style={[{ fontSize: 10, color: tokens.inkMuted }, latinFont]}>
                      {step.subtitle}
                    </Text>
                  ) : null}
                  <Text
                    style={[
                      { marginTop: 8, fontSize: 12, color: tokens.inkMuted },
                      uiFont(),
                    ]}
                  >
                    {t('lesson.minutes', { minutes: formatCount(step.minutes ?? 0) })}
                  </Text>
                  {status === 'current' ? (
                    <View
                      style={{
                        marginTop: 12,
                        borderRadius: 999,
                        backgroundColor: tokens.action,
                        paddingVertical: 12,
                        paddingHorizontal: 16,
                        alignItems: 'center',
                        flexDirection: 'row',
                        justifyContent: 'center',
                        gap: 8,
                      }}
                    >
                      <Text style={[{ color: tokens.paper }, uiFont('bold')]}>
                        {t('lesson.continueStep', {
                          minutes: formatCount(step.minutes ?? 0),
                        })}
                      </Text>
                      <Icon name="arrow_back" size={20} color={tokens.paper} />
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      {currentRow && currentHref ? (
        <View
          style={{
            position: 'absolute',
            start: 0,
            end: 0,
            bottom: 0,
            borderTopWidth: 1,
            borderTopColor: tokens.line,
            backgroundColor: tokens.card,
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: Math.max(16, insets.bottom),
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <View style={{ minWidth: 0 }}>
            <Text style={[{ fontSize: 10, color: tokens.inkMuted }, uiFont()]}>
              {t('lesson.timeLeft')}
            </Text>
            <Text style={[{ fontSize: 12, color: tokens.action }, uiFont('bold')]}>
              {t('lesson.remainingMinutes', {
                minutes: formatCount(remainingMinutes),
              })}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              const native = nativeLearnerHref(currentHref);
              if (native) router.push(native);
            }}
            style={{
              flex: 1,
              borderRadius: 999,
              backgroundColor: tokens.action,
              paddingVertical: 12,
              paddingHorizontal: 16,
              alignItems: 'center',
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <Text style={[{ color: tokens.paper }, uiFont('bold')]}>
                {playMode === 'pages'
                  ? t('lesson.continueStep', {
                      minutes: formatCount(currentRow.step.minutes ?? 0),
                    })
                  : t('lesson.startChat')}
              </Text>
              <Icon name="arrow_back" size={20} color={tokens.paper} />
            </View>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
