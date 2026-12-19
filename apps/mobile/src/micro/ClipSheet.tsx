import { useEffect, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import {
  tokens,
  visibleArabic,
  type MicroClipView,
} from '@a-z-talkie/shared';
import { formatCount } from '../lib/formatLocale';
import { imageUri } from '../review/imageUri';
import { Icon } from '../ui/Icon';
import { latinFont, uiFont } from '../ui/type';
import { microLevelLabel } from './levelLabel';
import { PlaceholderBar } from './PlaceholderBar';
import { ScenePicture } from './ScenePicture';
import { TlWithHighlight } from './TlWithHighlight';
import { playClipLine, stopClipAudio } from './tts';

const ADVANCE_MS = 1500;

export { visibleArabic };

export function ClipSheet({
  clip,
  seriesTitle,
  clipIndex,
  clipTotal,
  initialRevealed = 0,
  initialListening = false,
  reviewMode = false,
  onClose,
  onReveal,
  onFinished,
  onSaveLine,
  onNext,
  onReviewCards,
  onNextReview,
}: {
  clip: MicroClipView;
  seriesTitle?: string;
  clipIndex?: number;
  clipTotal?: number;
  initialRevealed?: number;
  initialListening?: boolean;
  reviewMode?: boolean;
  onClose?: () => void;
  onReveal?: (count: number) => void;
  onFinished?: () => void;
  onSaveLine?: (itemId: string) => void;
  onNext?: () => void;
  onReviewCards?: () => void;
  onNextReview?: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [revealed, setRevealed] = useState(reviewMode ? 0 : initialRevealed);
  const [active, setActive] = useState(
    reviewMode
      ? 0
      : Math.min(initialRevealed, Math.max(0, clip.lines.length - 1)),
  );
  const [listening, setListening] = useState(
    reviewMode ? true : initialListening,
  );
  const [autoplay, setAutoplay] = useState(false);
  const [done, setDone] = useState(
    !reviewMode &&
      initialRevealed >= clip.lines.length &&
      clip.lines.length > 0,
  );
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoplayRef = useRef(autoplay);
  autoplayRef.current = autoplay;
  const revealedRef = useRef(revealed);
  revealedRef.current = revealed;
  const activeRef = useRef(active);
  activeRef.current = active;

  const arabicNow = visibleArabic(clip.lines, revealed);
  const mainUri = imageUri(clip.main_image_url);

  useEffect(() => {
    return () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      stopClipAudio();
    };
  }, []);

  useEffect(() => {
    if (done) return;
    void playActive(active);
    // Play when the active row changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, done]);

  async function playActive(index: number) {
    const line = clip.lines[index];
    if (!line) return;
    try {
      await playClipLine(line.tl);
    } catch {
      /* tts fail */
    }
  }

  function clearAdvance() {
    if (advanceTimer.current) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = null;
    }
  }

  function revealCurrent() {
    if (done) return;
    const currentActive = activeRef.current;
    const nextCount = Math.max(revealedRef.current, currentActive + 1);
    setRevealed(nextCount);
    if (!reviewMode) onReveal?.(nextCount);
    clearAdvance();
    if (nextCount >= clip.lines.length) {
      setDone(true);
      onFinished?.();
      return;
    }
    const go = () => {
      setActive(nextCount);
      if (autoplayRef.current) {
        advanceTimer.current = setTimeout(
          () => revealCurrent(),
          ADVANCE_MS + 800,
        );
      }
    };
    advanceTimer.current = setTimeout(go, ADVANCE_MS);
  }

  function onSheetTap() {
    if (autoplay) {
      setAutoplay(false);
      clearAdvance();
      return;
    }
    if (active < revealed) {
      void playActive(active);
      return;
    }
    revealCurrent();
  }

  function onRowTap(index: number) {
    if (index < revealed) {
      setActive(index);
      void playActive(index);
      return;
    }
    if (index === active) {
      revealCurrent();
    }
  }

  function showTl(index: number): boolean {
    if (!listening) return true;
    return index < revealed || (index === active && revealed > index);
  }

  const seriesLabel =
    seriesTitle && clipIndex != null && clipTotal != null
      ? t('micro.seriesProgress', {
          title: seriesTitle,
          n: formatCount(clipIndex + 1),
          total: formatCount(clipTotal),
        })
      : t('micro.quickClip');

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <View style={styles.topLeft}>
          {onClose ? (
            <Pressable
              accessibilityLabel={t('micro.close')}
              onPress={onClose}
              style={styles.closeBtn}
            >
              <Icon name="close" size={20} color={tokens.inkMuted} />
            </Pressable>
          ) : null}
          {reviewMode ? (
            <View style={styles.reviewChip}>
              <Text style={[styles.reviewChipText, uiFont('bold')]}>
                {t('micro.reviewChip')}
              </Text>
            </View>
          ) : null}
          <View style={styles.seriesPill}>
            <View style={styles.seriesDot} />
            <Text
              style={[styles.seriesPillText, uiFont('bold')]}
              numberOfLines={1}
            >
              {seriesLabel}
            </Text>
          </View>
        </View>
        <View style={styles.topRight}>
          {reviewMode ? (
            <View style={styles.listenOn}>
              <Icon name="hearing" size={16} color={tokens.paper} />
              <Text style={[styles.listenOnText, uiFont('bold')]}>
                {t('micro.listening')}
              </Text>
            </View>
          ) : (
            <Pressable
              onPress={() => setListening((v) => !v)}
              style={[styles.listenBtn, listening ? styles.listenOn : null]}
            >
              <Icon
                name="hearing"
                size={16}
                color={listening ? tokens.paper : tokens.inkMuted}
              />
              <Text
                style={[
                  styles.listenText,
                  uiFont('bold'),
                  listening ? styles.listenOnText : null,
                ]}
              >
                {t('micro.listening')}
              </Text>
            </Pressable>
          )}
          <Pressable
            accessibilityLabel={autoplay ? t('micro.pause') : t('micro.autoplay')}
            onPress={() => {
              setAutoplay((v) => !v);
              if (!autoplay) revealCurrent();
            }}
            style={[styles.playBtn, autoplay ? styles.listenOn : null]}
          >
            <Icon
              name={autoplay ? 'pause' : 'play_arrow'}
              size={16}
              fill
              color={autoplay ? tokens.paper : tokens.primary}
            />
          </Pressable>
        </View>
      </View>

      <Pressable onPress={onSheetTap} style={styles.heroBand}>
        <View style={styles.heroHead}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.titleTl, latinFont]}>{clip.title_tl}</Text>
            <Text style={[styles.titleAr, uiFont('semibold')]}>
              {clip.title_ar}
            </Text>
          </View>
          <View style={styles.levelChip}>
            <Text style={[styles.levelChipText, uiFont('bold')]}>
              {microLevelLabel(clip.level, t)}
            </Text>
          </View>
        </View>
        {clip.lines.length > 0 ? (
          <View style={styles.segments}>
            {clip.lines.map((_, i) => {
              const filled = i < revealed;
              const current = i === active && !done;
              return (
                <View
                  key={i}
                  style={[
                    styles.segment,
                    filled
                      ? styles.segmentFilled
                      : current
                        ? styles.segmentCurrent
                        : null,
                  ]}
                />
              );
            })}
          </View>
        ) : null}
      </Pressable>

      {clip.layout === 'rule' && clip.rule_card ? (
        <View style={styles.ruleCard}>
          <Text style={[styles.ruleTl, latinFont]}>
            {clip.rule_card.pattern_tl}
          </Text>
          {clip.rule_card.pattern_ar ? (
            <Text style={[styles.ruleAr, uiFont()]}>
              {clip.rule_card.pattern_ar}
            </Text>
          ) : null}
          {clip.rule_card.ending_table?.length ? (
            <View style={styles.ruleEnds}>
              {clip.rule_card.ending_table.map((row) => (
                <Text key={row.label} style={[styles.ruleEnd, latinFont]}>
                  {row.label}: {row.from} → {row.to}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      <Pressable
        onPress={onSheetTap}
        style={[styles.hero, clip.layout === 'pairs' ? styles.heroPairs : null]}
      >
        {clip.layout === 'scene' ? (
          <ScenePicture
            src={mainUri}
            pointerFrom={clip.pointer_from}
            lines={clip.lines.map((l, i) => ({
              box: l.box,
              label: l.region_label ?? undefined,
              active: i === active,
              revealed: i < revealed,
              index: i + 1,
            }))}
          />
        ) : clip.layout === 'pairs' ? (
          <View style={styles.pairsBanner}>
            {mainUri ? (
              <Image
                source={{ uri: mainUri }}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
              />
            ) : (
              <View
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: tokens.panel },
                ]}
              />
            )}
            <View style={styles.pairsScrim} />
            <View style={styles.pairsBannerInner}>
              <View>
                <Text style={[styles.pairsKicker, uiFont()]}>
                  {t('micro.quickClip')}
                </Text>
                <Text style={[styles.pairsTitle, uiFont('semibold')]}>
                  {clip.title_ar}
                </Text>
              </View>
              <Icon name="record_voice_over" size={20} color={tokens.paper} />
            </View>
          </View>
        ) : (
          <>
            {mainUri ? (
              <Image
                source={{ uri: mainUri }}
                style={styles.heroImg}
                resizeMode="stretch"
              />
            ) : (
              <View style={styles.heroMissing}>
                <Icon name="image" size={32} color={tokens.inkMuted} />
              </View>
            )}
            {mainUri ? (
              <View style={styles.heroBadge}>
                <Icon name="headphones" size={13} color={tokens.primaryFixed} />
                <Text style={[styles.heroBadgeText, uiFont()]}>
                  {t('micro.quickClips', {
                    count: formatCount(clip.lines.length),
                  })}
                </Text>
              </View>
            ) : null}
          </>
        )}
      </Pressable>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.linesWrap,
          { paddingBottom: done ? 140 : 32 },
        ]}
      >
        {done ? (
          <FinishedRows
            clip={clip}
            onSaveLine={reviewMode ? undefined : onSaveLine}
          />
        ) : (
          <View
            style={[
              styles.linesCard,
              clip.layout === 'pairs' ? styles.linesCardPairs : null,
            ]}
          >
            {clip.lines.map((line, i) => {
              const isActive = i === active;
              const isRevealed = i < revealed;
              const isFuture = i > active;
              const ar = arabicNow[i] ?? null;

              if (clip.layout === 'pairs') {
                return (
                  <Pressable
                    key={`${line.item_id}-${i}`}
                    onPress={() => onRowTap(i)}
                    onLongPress={() => {
                      if (ar) onSaveLine?.(line.item_id);
                    }}
                    style={[styles.pairRow, isFuture ? styles.dimmed : null]}
                  >
                    <View
                      style={[
                        styles.pairAr,
                        ar
                          ? styles.pairArOn
                          : isActive
                            ? styles.pairArActive
                            : null,
                      ]}
                    >
                      {ar ? (
                        <>
                          <Text style={[styles.pairArText, uiFont()]}>{ar}</Text>
                          <Icon name="check" size={18} color={tokens.paper} />
                        </>
                      ) : isActive && !isRevealed ? (
                        <View style={styles.tapChip}>
                          <Text style={[styles.tapChipText, uiFont('bold')]}>
                            {t('micro.tapRevealPairs')}
                          </Text>
                        </View>
                      ) : (
                        <PlaceholderBar
                          widthCh={Math.min(14, line.ar.length)}
                        />
                      )}
                    </View>
                    <View
                      style={[
                        styles.pairTl,
                        isActive || isRevealed
                          ? styles.pairTlOn
                          : styles.pairTlOff,
                      ]}
                    >
                      {showTl(i) ? (
                        <Text
                          style={[
                            styles.pairTlText,
                            latinFont,
                            isActive || isRevealed
                              ? { color: tokens.paper }
                              : null,
                          ]}
                        >
                          {line.tl}
                        </Text>
                      ) : (
                        <PlaceholderBar
                          widthCh={Math.min(14, line.tl.length)}
                          onPrimary={isActive}
                        />
                      )}
                      {listening && isActive && !isRevealed && !showTl(i) ? (
                        <View style={styles.listenOverlay}>
                          <Text
                            style={[styles.listenOverlayText, uiFont('bold')]}
                          >
                            {t('micro.tapRevealPairs')}
                          </Text>
                        </View>
                      ) : isFuture ? (
                        <Icon name="lock" size={18} color={tokens.inkMuted} />
                      ) : (
                        <Icon
                          name="volume_up"
                          size={18}
                          color={tokens.primaryFixed}
                        />
                      )}
                    </View>
                  </Pressable>
                );
              }

              const icon = imageUri(line.icon_url);
              return (
                <View
                  key={`${line.item_id}-${i}`}
                  style={[
                    styles.lineRow,
                    i < clip.lines.length - 1 ? styles.lineBorder : null,
                    isActive ? styles.lineActive : null,
                    isFuture ? styles.dimmed : null,
                  ]}
                >
                  <Pressable
                    onPress={() => onRowTap(i)}
                    onLongPress={() => {
                      if (ar) onSaveLine?.(line.item_id);
                    }}
                    style={styles.lineMain}
                  >
                    <View
                      style={[
                        styles.num,
                        isRevealed || isActive ? styles.numOn : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.numText,
                          uiFont('bold'),
                          isRevealed || isActive
                            ? { color: tokens.paper }
                            : null,
                        ]}
                      >
                        {formatCount(i + 1)}
                      </Text>
                    </View>
                    {icon ? (
                      <Image source={{ uri: icon }} style={styles.lineIcon} />
                    ) : (
                      <View style={styles.lineIconFallback}>
                        <Icon
                          name="chat_bubble"
                          size={16}
                          color={tokens.inkMuted}
                        />
                      </View>
                    )}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      {showTl(i) ? (
                        <TlWithHighlight
                          tl={line.tl}
                          highlight={
                            clip.layout === 'rule' ? line.highlight : null
                          }
                          style={styles.lineTl}
                        />
                      ) : (
                        <PlaceholderBar
                          widthCh={Math.min(18, line.tl.length)}
                        />
                      )}
                      <View style={styles.arRow}>
                        {ar ? (
                          <Text
                            style={[styles.lineAr, uiFont()]}
                            numberOfLines={1}
                          >
                            {ar}
                          </Text>
                        ) : isActive ? (
                          <View style={styles.tapChip}>
                            <Text style={[styles.tapChipText, uiFont('bold')]}>
                              {t('micro.tapReveal')}
                            </Text>
                          </View>
                        ) : (
                          <PlaceholderBar
                            widthCh={Math.min(16, line.ar.length)}
                          />
                        )}
                      </View>
                    </View>
                  </Pressable>
                  {isFuture ? (
                    <Icon name="lock" size={18} color={tokens.inkMuted} />
                  ) : (
                    <View style={styles.lineActions}>
                      <Pressable
                        accessibilityLabel={t('micro.listen')}
                        onPress={() => void playActive(i)}
                        style={styles.iconBtn}
                      >
                        <Icon
                          name="volume_up"
                          size={20}
                          color={tokens.primary}
                        />
                      </Pressable>
                      {ar ? (
                        <Pressable
                          accessibilityLabel={t('micro.save')}
                          onPress={() => onSaveLine?.(line.item_id)}
                          style={styles.iconBtn}
                        >
                          <Icon
                            name="favorite"
                            size={20}
                            fill
                            color={tokens.attention}
                          />
                        </Pressable>
                      ) : null}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}

        {clip.note && !done ? (
          <View style={styles.note}>
            <Icon name="lightbulb" size={20} color={tokens.grammarNoteText} />
            <Text style={[styles.noteText, uiFont()]}>{clip.note}</Text>
          </View>
        ) : null}
      </ScrollView>

      {done ? (
        <View
          style={[
            styles.endSheet,
            { paddingBottom: Math.max(16, insets.bottom) },
          ]}
        >
          <View style={styles.endHandle} />
          <View style={styles.endTitleRow}>
            <Icon name="check_circle" size={20} fill color={tokens.success} />
            <Text style={[styles.endTitle, uiFont('semibold')]}>
              {reviewMode
                ? t('micro.endReviewed', {
                    count: formatCount(clip.lines.length),
                  })
                : t('micro.endAdded', {
                    count: formatCount(clip.lines.length),
                  })}
            </Text>
          </View>
          <View style={styles.endActions}>
            {reviewMode ? (
              <>
                <Pressable
                  style={styles.endPrimary}
                  onPress={() => onReviewCards?.()}
                >
                  <Text style={[styles.endPrimaryText, uiFont('semibold')]}>
                    {t('micro.reviewCards')}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.endSecondary}
                  onPress={() => onNextReview?.()}
                >
                  <Text style={[styles.endSecondaryText, uiFont('semibold')]}>
                    {t('micro.nextReview')}
                  </Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable
                  style={styles.endPrimary}
                  onPress={() => onNext?.()}
                >
                  <Text style={[styles.endPrimaryText, uiFont('semibold')]}>
                    {t('micro.nextClip')}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.endSecondary}
                  onPress={() => {
                    setListening(true);
                    setRevealed(0);
                    setActive(0);
                    setDone(false);
                  }}
                >
                  <Text style={[styles.endSecondaryText, uiFont('semibold')]}>
                    {t('micro.replayListening')}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function FinishedRows({
  clip,
  onSaveLine,
}: {
  clip: MicroClipView;
  onSaveLine?: (itemId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: 8, opacity: 0.9 }}>
      <View style={styles.finishedHead}>
        <View style={styles.finishedHeadLeft}>
          <View style={styles.finishedCheck}>
            <Icon name="check_circle" size={20} fill color={tokens.success} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.finishedKicker, uiFont()]}>
              {t('micro.seriesClips')}
            </Text>
            <Text style={[styles.finishedTl, latinFont]} numberOfLines={1}>
              {clip.title_tl}
            </Text>
            <Text style={[styles.finishedAr, uiFont()]} numberOfLines={1}>
              {clip.title_ar}
            </Text>
          </View>
        </View>
        <Text style={[styles.congrats, uiFont('bold')]}>
          {t('micro.congrats', {
            done: formatCount(clip.lines.length),
            total: formatCount(clip.lines.length),
          })}
        </Text>
      </View>
      {clip.lines.map((line, i) => (
        <View key={`${line.item_id}-${i}`} style={styles.finishedRow}>
          <View style={styles.finishedRowLeft}>
            <View style={styles.finishedMini}>
              <Icon name="check" size={16} fill color={tokens.success} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.finishedLineTl, latinFont]} numberOfLines={1}>
                {line.tl}
              </Text>
              <Text style={[styles.finishedLineAr, uiFont()]} numberOfLines={1}>
                {line.ar}
              </Text>
            </View>
          </View>
          {onSaveLine ? (
            <Pressable
              accessibilityLabel={t('micro.save')}
              onPress={() => onSaveLine(line.item_id)}
              style={styles.iconBtn}
            >
              <Icon name="favorite" size={20} fill color={tokens.attention} />
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.paper },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: tokens.card,
  },
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: tokens.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewChip: {
    borderRadius: 999,
    backgroundColor: tokens.successPanel,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  reviewChipText: { fontSize: 10, color: tokens.successText },
  seriesPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 12,
    paddingVertical: 4,
    flexShrink: 1,
  },
  seriesDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: tokens.primary,
  },
  seriesPillText: { fontSize: 10, color: tokens.primaryStrong, flexShrink: 1 },
  listenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    backgroundColor: tokens.panel,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  listenOn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    backgroundColor: tokens.primary,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  listenText: { fontSize: 10, color: tokens.inkMuted },
  listenOnText: { fontSize: 10, color: tokens.paper },
  playBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: tokens.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBand: {
    backgroundColor: tokens.primary,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
  },
  heroHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleTl: {
    fontSize: 28,
    fontWeight: '700',
    color: tokens.paper,
    writingDirection: 'ltr',
  },
  titleAr: { marginTop: 2, fontSize: 14, color: tokens.primaryFixed },
  levelChip: {
    borderRadius: 999,
    backgroundColor: tokens.paper,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  levelChipText: { fontSize: 10, color: tokens.primary },
  segments: { flexDirection: 'row', gap: 6, marginTop: 16 },
  segment: {
    flex: 1,
    height: 6,
    borderRadius: 999,
    backgroundColor: tokens.primaryStrong,
  },
  segmentFilled: { backgroundColor: tokens.secondaryFixed },
  segmentCurrent: { backgroundColor: tokens.primaryFixed },
  ruleCard: {
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 12,
    backgroundColor: tokens.panel,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  ruleTl: {
    fontWeight: '600',
    color: tokens.ink,
    writingDirection: 'ltr',
  },
  ruleAr: { fontSize: 14, color: tokens.inkMuted },
  ruleEnds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  ruleEnd: {
    fontSize: 12,
    backgroundColor: tokens.nested,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    writingDirection: 'ltr',
  },
  hero: {
    width: '100%',
    aspectRatio: 4 / 3,
    maxHeight: 290,
    overflow: 'hidden',
    backgroundColor: tokens.paper,
  },
  heroPairs: {
    aspectRatio: undefined,
    maxHeight: 96,
    marginTop: 12,
    paddingHorizontal: 16,
  },
  heroImg: { width: '100%', height: '100%' },
  heroMissing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.panel,
  },
  heroBadge: {
    position: 'absolute',
    bottom: 8,
    start: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: tokens.ink,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  heroBadgeText: { fontSize: 10, color: tokens.paper },
  pairsBanner: {
    height: 80,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: tokens.panel,
  },
  pairsScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: tokens.overlayScrim,
  },
  pairsBannerInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  pairsKicker: { fontSize: 10, color: tokens.primaryFixed },
  pairsTitle: { fontSize: 14, color: tokens.paper },
  linesWrap: { paddingHorizontal: 16, paddingTop: 8, gap: 8 },
  linesCard: {
    overflow: 'hidden',
    borderRadius: 12,
    backgroundColor: tokens.card,
  },
  linesCardPairs: { gap: 8, padding: 8 },
  pairRow: { flexDirection: 'row', gap: 8 },
  pairAr: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 8,
    backgroundColor: tokens.panel,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  pairArOn: { backgroundColor: tokens.ink },
  pairArActive: {
    borderWidth: 2,
    borderColor: tokens.primary,
  },
  pairArText: { color: tokens.paper, flex: 1 },
  pairTl: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    overflow: 'hidden',
  },
  pairTlOn: { backgroundColor: tokens.primary },
  pairTlOff: { backgroundColor: tokens.panel },
  pairTlText: {
    fontWeight: '600',
    writingDirection: 'ltr',
    color: tokens.inkMuted,
    flex: 1,
  },
  listenOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.primary,
  },
  listenOverlayText: { fontSize: 11, color: tokens.paper },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingEnd: 8,
  },
  lineMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    minWidth: 0,
  },
  lineBorder: { borderBottomWidth: 1, borderBottomColor: tokens.divider },
  lineActive: { backgroundColor: tokens.primaryTint },
  dimmed: { opacity: 0.55 },
  num: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: tokens.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numOn: { backgroundColor: tokens.primary },
  numText: { fontSize: 13, color: tokens.inkMuted },
  lineIcon: { width: 32, height: 32, borderRadius: 6 },
  lineIconFallback: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: tokens.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineTl: { fontWeight: '600', color: tokens.ink },
  arRow: { marginTop: 2, flexDirection: 'row', alignItems: 'center' },
  lineAr: { fontSize: 14, color: tokens.inkMuted },
  tapChip: {
    borderRadius: 999,
    backgroundColor: tokens.primary,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  tapChipText: { fontSize: 10, color: tokens.paper },
  lineActions: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  note: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 12,
    backgroundColor: tokens.grammarNote,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noteText: { flex: 1, fontSize: 14, color: tokens.grammarNoteText },
  endSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    backgroundColor: tokens.card,
    padding: 16,
  },
  endHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: tokens.line,
    marginBottom: 12,
  },
  endTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 8,
  },
  endTitle: { fontSize: 16, color: tokens.ink, textAlign: 'center' },
  endActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  endPrimary: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: tokens.primary,
    paddingVertical: 12,
    alignItems: 'center',
  },
  endPrimaryText: { color: tokens.paper },
  endSecondary: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: tokens.panel,
    paddingVertical: 12,
    alignItems: 'center',
  },
  endSecondaryText: { color: tokens.ink },
  finishedHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    backgroundColor: tokens.panel,
    padding: 12,
    gap: 8,
  },
  finishedHeadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  finishedCheck: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: tokens.successPanel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishedKicker: { fontSize: 10, color: tokens.inkMuted },
  finishedTl: { fontSize: 14, color: tokens.ink, writingDirection: 'ltr' },
  finishedAr: { fontSize: 12, color: tokens.inkMuted },
  congrats: { fontSize: 10, color: tokens.success },
  finishedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    backgroundColor: tokens.card,
    padding: 10,
  },
  finishedRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  finishedMini: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: tokens.successPanel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishedLineTl: {
    fontSize: 14,
    color: tokens.ink,
    writingDirection: 'ltr',
  },
  finishedLineAr: { fontSize: 12, color: tokens.inkMuted },
});
