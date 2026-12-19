import { Image, StyleSheet, Text, View } from 'react-native';
import { tokens } from '@a-z-talkie/shared';
import { AudioChip } from '../cards/AudioChip';
import { latinFont, uiFont } from '../ui/type';
import { imageUri } from './imageUri';
import { useTranslation } from 'react-i18next';

export function SituationBox({ text }: { text: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.situation}>
      <Text style={[styles.kicker, uiFont('bold')]}>
        {t('practice.situationLabel')}
      </Text>
      <Text style={[styles.situationText, uiFont()]}>{text}</Text>
    </View>
  );
}

export function BlankSentence({ template }: { template: string }) {
  const parts = template.split('___');
  return (
    <Text style={[styles.blank, latinFont]}>
      {parts[0]}
      <Text style={styles.blankGap}>{'  ___  '}</Text>
      {parts[1] ?? ''}
    </Text>
  );
}

export function SlotLine({
  labels,
  filled,
}: {
  labels: string[];
  filled?: string[];
}) {
  return (
    <View style={styles.slots}>
      {labels.map((slot, i) => (
        <View key={i} style={styles.slot}>
          <Text style={[styles.slotText, latinFont]}>{filled?.[i] ?? slot}</Text>
        </View>
      ))}
    </View>
  );
}

export function QuotedMessage({ name, tl }: { name: string; tl: string }) {
  return (
    <View style={styles.quoted}>
      <Text style={[styles.name, latinFont]} numberOfLines={1}>
        {name}
      </Text>
      <View style={styles.quotedRow}>
        <AudioChip text={tl} />
        <Text style={[styles.tl, latinFont]}>{tl}</Text>
      </View>
    </View>
  );
}

export function ReadingCard({
  kind,
  lines,
  total,
}: {
  kind?: string;
  lines?: Array<{ tl?: string; price?: string; ar?: string }>;
  total?: string;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.receipt}>
      <View style={styles.receiptHead}>
        <Text style={[styles.kicker, latinFont]}>
          {kind === 'receipt' ? t('talk.receipt') : t('talk.reading')}
        </Text>
        <Text style={[styles.kicker, latinFont]}>Lisboa</Text>
      </View>
      {(lines ?? []).map((line, i) => (
        <View key={i} style={styles.receiptLine}>
          {line.tl ? <Text style={[styles.tl, latinFont]}>{line.tl}</Text> : null}
          {line.price ? (
            <Text style={[styles.tl, latinFont]}>{line.price}</Text>
          ) : null}
          {line.ar ? <Text style={uiFont()}>{line.ar}</Text> : null}
        </View>
      ))}
      {total ? (
        <View style={styles.receiptTotal}>
          <Text style={[styles.tlBold, latinFont]}>Total</Text>
          <Text style={[styles.tlBold, latinFont]}>{total}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function PictureSlot({ url }: { url?: string | null }) {
  const uri = imageUri(url);
  return (
    <View style={styles.picture}>
      {uri ? (
        <Image source={{ uri }} style={styles.pictureImg} resizeMode="cover" />
      ) : (
        <View style={styles.pictureEmpty} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  situation: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.nested,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  kicker: {
    fontSize: 10,
    fontWeight: '700',
    color: tokens.meta,
    textTransform: 'uppercase',
  },
  situationText: { marginTop: 4, fontSize: 14, color: tokens.ink, lineHeight: 22 },
  blank: {
    fontSize: 18,
    fontWeight: '600',
    color: tokens.ink,
    writingDirection: 'ltr',
  },
  blankGap: { color: tokens.primary, textDecorationLine: 'underline' },
  slots: {
    minHeight: 48,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: tokens.line,
    backgroundColor: tokens.input,
    padding: 12,
  },
  slot: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.paper,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  slotText: { fontSize: 14, color: tokens.ink },
  quoted: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.panel,
    padding: 12,
  },
  name: { fontSize: 12, fontWeight: '600', color: tokens.inkMuted },
  quotedRow: { marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
  tl: { fontSize: 14, color: tokens.ink, writingDirection: 'ltr' },
  tlBold: { fontSize: 16, fontWeight: '700', color: tokens.ink, writingDirection: 'ltr' },
  receipt: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 280,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.paper,
    padding: 14,
  },
  receiptHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 6,
  },
  receiptLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  receiptTotal: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 2,
    borderTopColor: tokens.line,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  picture: {
    alignSelf: 'center',
    width: 220,
    height: 220,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: tokens.panel,
  },
  pictureImg: { width: '100%', height: '100%' },
  pictureEmpty: { flex: 1, backgroundColor: tokens.nested },
});
