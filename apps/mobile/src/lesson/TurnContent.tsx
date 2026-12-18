import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';
import type { LessonChatTurnDto } from '@a-z-talkie/shared';
import { asPlain } from './RichText';
import { PlaybackQueue } from '../audio/player';

type PackItem = {
  id: string;
  tl?: unknown;
  ar?: unknown;
  eg?: unknown;
  image_url?: string | null;
  audio_url?: string | null;
  type?: string;
};

function itemFromPack(pack: unknown, itemId: string | undefined): PackItem | null {
  if (!itemId || !pack || typeof pack !== 'object') return null;
  const items = (pack as { items?: PackItem[] }).items;
  if (!Array.isArray(items)) return null;
  return items.find((i) => i.id === itemId) ?? null;
}

function storyLines(story: unknown): Array<{ tl?: unknown; ar?: unknown; speaker?: string }> {
  if (!story || typeof story !== 'object') return [];
  const lines = (story as { lines?: unknown }).lines;
  return Array.isArray(lines) ? (lines as never) : [];
}

export function TurnContent({
  turn,
  pack,
  story,
  isCurrent,
  muted,
  onUnlock,
  onAnswered,
}: {
  turn: LessonChatTurnDto;
  pack: unknown;
  story: unknown;
  isCurrent: boolean;
  muted: boolean;
  onUnlock: () => void;
  onAnswered: (ok: boolean) => void;
}) {
  const { t } = useTranslation();
  const kind = turn.content.kind;
  const itemId =
    typeof turn.content.itemId === 'string' ? turn.content.itemId : undefined;
  const item = itemFromPack(pack, itemId);

  if (kind === 'story' || kind === 'story_test') {
    const lines = storyLines(story);
    return (
      <View style={styles.card}>
        {lines.slice(0, 12).map((line, i) => (
          <Text key={i} style={styles.tl}>
            {asPlain(line.tl)}
          </Text>
        ))}
        {isCurrent ? (
          <Pressable style={styles.btn} onPress={onUnlock}>
            <Text style={styles.btnText}>{t('lesson.storyDone')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (kind === 'item' || kind === 'phrase_in_use') {
    return (
      <View style={styles.card}>
        {item?.image_url ? (
          <Image source={{ uri: item.image_url }} style={styles.image} />
        ) : null}
        <Text style={styles.tl}>{asPlain(item?.tl)}</Text>
        <Text style={styles.ar}>{asPlain(item?.ar) || asPlain(item?.eg)}</Text>
        {item?.audio_url && !muted ? (
          <Pressable
            style={styles.btnGhost}
            onPress={() => {
              const q = new PlaybackQueue([
                {
                  id: `item-${item.id}`,
                  url: item.audio_url!,
                  kind: 'target',
                },
              ]);
              void q.start();
            }}
          >
            <Text style={styles.btnGhostText}>{t('lesson.playAudio')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (kind === 'micro_check' || kind === 'day_question') {
    const slide = turn.content.slide as
      | {
          prompt_tl?: unknown;
          prompt_eg?: unknown;
          options?: Array<{ id?: string; tl?: unknown; correct?: boolean }>;
          choices?: Array<{ id?: string; tl?: unknown; correct?: boolean }>;
        }
      | undefined;
    const prompt =
      asPlain(slide?.prompt_tl) ||
      asPlain(slide?.prompt_eg) ||
      asPlain(turn.content.prompt) ||
      t(kind === 'day_question' ? 'lesson.dayQuestion' : 'lesson.checkPick');
    const options = slide?.options ?? slide?.choices ?? [];
    return (
      <View style={styles.card}>
        <Text style={styles.tl}>{prompt}</Text>
        {isCurrent
          ? options.map((opt, i) => (
              <Pressable
                key={opt.id ?? i}
                style={styles.option}
                onPress={() => onAnswered(Boolean(opt.correct))}
              >
                <Text style={styles.optionText}>{asPlain(opt.tl) || `· ${i + 1}`}</Text>
              </Pressable>
            ))
          : null}
        {isCurrent && options.length === 0 ? (
          <Pressable style={styles.btn} onPress={() => onAnswered(true)}>
            <Text style={styles.btnText}>{t('lesson.advance')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (kind === 'pattern' || kind === 'tip' || kind === 'breather') {
    const text =
      asPlain(turn.content.eg) ||
      asPlain(turn.content.text) ||
      asPlain((turn.content.slide as { text?: unknown } | undefined)?.text) ||
      t('lesson.pattern');
    return (
      <View style={styles.card}>
        <Text style={styles.ar}>{text}</Text>
      </View>
    );
  }

  if (kind === 'find_image') {
    return (
      <View style={styles.card}>
        <Text style={styles.tl}>{t('lesson.findImage')}</Text>
        {isCurrent ? (
          <Pressable style={styles.btn} onPress={onUnlock}>
            <Text style={styles.btnText}>{t('lesson.findDone')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (kind === 'end_summary') {
    return (
      <View style={styles.card}>
        <Text style={styles.tl}>{t('lesson.endTitle')}</Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.meta}>{kind}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: tokens.card,
    borderColor: tokens.line,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  image: {
    width: '100%',
    height: 140,
    borderRadius: 12,
    backgroundColor: tokens.nested,
  },
  tl: { fontSize: 20, fontWeight: '700', color: tokens.ink },
  ar: { fontSize: 15, color: tokens.inkMuted, lineHeight: 22 },
  meta: { fontSize: 13, color: tokens.meta },
  btn: {
    marginTop: 4,
    backgroundColor: tokens.primary,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  btnText: { color: '#fff', fontWeight: '700' },
  btnGhost: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: tokens.primaryTint,
  },
  btnGhostText: { color: tokens.primary, fontWeight: '600', fontSize: 13 },
  option: {
    backgroundColor: tokens.panel,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  optionText: { fontSize: 16, color: tokens.ink, fontWeight: '600' },
});
