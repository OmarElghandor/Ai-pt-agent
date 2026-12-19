import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens, type ComposerKind } from '@a-z-talkie/shared';
import { AudioChip } from '../cards/AudioChip';
import { MicBar } from '../practice/MicBar';
import { latinFont, uiFont } from '../ui/type';
import { AudioPrompt } from './AudioPrompt';
import { ImageGrid, type ImageCell } from './ImageGrid';

const ACCENTS = ['á', 'à', 'â', 'ã', 'é', 'ê', 'í', 'ó', 'ô', 'õ', 'ú', 'ç'];

type Option = { id: string; label: string; ar?: boolean };

export function ComposerTray({
  composerKind,
  promptAudio,
  imageCells,
  options,
  chips,
  selectedOption,
  setSelectedOption,
  onChipPick,
  composerText,
  setComposerText,
  submitText,
  submitOption,
  requestHint,
  tiles,
  tileOrder,
  setTileOrder,
  submitTiles,
  onCantSpeak,
  onMicTranscript,
  advance,
  nextLabel,
  footer,
}: {
  composerKind: ComposerKind;
  promptAudio: string;
  imageCells: ImageCell[];
  options: Option[];
  chips: Option[];
  selectedOption: string | null;
  setSelectedOption: (id: string | null) => void;
  onChipPick: (id: string) => void;
  composerText: string;
  setComposerText: (text: string) => void;
  submitText: (text: string) => void | Promise<void>;
  submitOption: (index: number) => void | Promise<void>;
  requestHint: () => void;
  tiles: string[];
  tileOrder: number[];
  setTileOrder: (next: number[] | ((prev: number[]) => number[])) => void;
  submitTiles: () => void;
  onCantSpeak: () => void;
  onMicTranscript: (text: string) => void;
  advance: () => void;
  nextLabel: string;
  footer: string;
}) {
  const { t } = useTranslation();

  return (
    <View style={styles.tray}>
      {composerKind === 'image_grid' ? (
        <View style={styles.block}>
          {promptAudio ? <AudioPrompt text={promptAudio} /> : null}
          <ImageGrid
            cells={imageCells.map(({ id, label, url }) => ({
              id,
              label: '',
              url,
            }))}
            onPick={(_, index) => void submitOption(index)}
          />
        </View>
      ) : null}

      {composerKind === 'choice' ? (
        <View style={styles.block}>
          {options.map((opt) => {
            const active = selectedOption === opt.id;
            return (
              <Pressable
                key={opt.id}
                onPress={() => setSelectedOption(opt.id)}
                style={[styles.choice, active ? styles.choiceOn : null]}
              >
                <View style={[styles.radio, active ? styles.radioOn : null]}>
                  {active ? <Text style={styles.check}>✓</Text> : null}
                </View>
                <Text
                  style={[
                    styles.choiceLabel,
                    opt.ar ? uiFont() : latinFont,
                  ]}
                >
                  {opt.label}
                </Text>
                {!opt.ar ? <AudioChip text={opt.label} /> : null}
              </Pressable>
            );
          })}
          <Pressable
            disabled={!selectedOption}
            onPress={() => {
              if (selectedOption != null) {
                void submitOption(Number(selectedOption));
              }
            }}
            style={[styles.primaryBtn, !selectedOption ? styles.disabled : null]}
          >
            <Text style={[styles.primaryBtnText, uiFont('bold')]}>
              {t('practice.confirm')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {composerKind === 'chips' ? (
        <View style={styles.chipGrid}>
          {chips.map((c) => {
            const latin = /^[a-z]/i.test(c.label);
            return (
              <Pressable
                key={c.id}
                onPress={() => {
                  setSelectedOption(c.id);
                  onChipPick(c.id);
                }}
                style={[
                  styles.chip,
                  selectedOption === c.id ? styles.chipOn : null,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    latin ? latinFont : uiFont('semibold'),
                  ]}
                >
                  {c.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {composerKind === 'text' ? (
        <View style={styles.block}>
          <View style={styles.accents}>
            {ACCENTS.map((ch) => (
              <Pressable
                key={ch}
                onPress={() => setComposerText(composerText + ch)}
                style={styles.accent}
              >
                <Text style={[styles.accentText, latinFont]}>{ch}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={composerText}
            onChangeText={setComposerText}
            multiline
            placeholder={t('practice.typePtPlaceholder')}
            placeholderTextColor={tokens.meta}
            style={[styles.input, latinFont]}
          />
          <View style={styles.rowBetween}>
            <Pressable onPress={requestHint}>
              <Text style={[styles.link, uiFont()]}>{t('practice.hintLink')}</Text>
            </Pressable>
            <Pressable
              disabled={!composerText.trim()}
              onPress={() => void submitText(composerText)}
              style={[
                styles.send,
                !composerText.trim() ? styles.disabled : null,
              ]}
            >
              <Text style={[styles.primaryBtnText, uiFont('bold')]}>
                {t('practice.sendAnswer')}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {composerKind === 'tiles' ? (
        <View style={styles.block}>
          <View style={styles.tileSelected}>
            {tileOrder.map((i) => (
              <View key={`s-${i}`} style={styles.tileOn}>
                <Text style={[styles.tileOnText, latinFont]}>{tiles[i]}</Text>
              </View>
            ))}
          </View>
          <View style={styles.tilePool}>
            {tiles.map((word, i) => (
              <Pressable
                key={i}
                disabled={tileOrder.includes(i)}
                onPress={() =>
                  setTileOrder((prev) =>
                    prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i],
                  )
                }
                style={[
                  styles.tile,
                  tileOrder.includes(i) ? styles.disabled : null,
                ]}
              >
                <Text style={[styles.tileText, latinFont]}>{word}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.rowBetween}>
            <Pressable onPress={() => setTileOrder([])}>
              <Text style={[styles.link, uiFont()]}>{t('practice.clear')}</Text>
            </Pressable>
            <Pressable onPress={requestHint}>
              <Text style={[styles.link, uiFont()]}>
                {t('practice.hintGrammar')}
              </Text>
            </Pressable>
            <Pressable
              disabled={!tileOrder.length}
              onPress={submitTiles}
              style={[styles.send, !tileOrder.length ? styles.disabled : null]}
            >
              <Text style={[styles.primaryBtnText, uiFont('bold')]}>
                {t('practice.confirmAnswer')}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {composerKind === 'mic' ? (
        <MicBar
          language="pt-PT"
          onTranscript={onMicTranscript}
          onError={() => undefined}
          onPreferType={onCantSpeak}
          preferTypeLabel={t('practice.cantSpeak')}
        />
      ) : null}

      {composerKind === 'next' ? (
        <Pressable onPress={advance} style={styles.primaryBtn}>
          <Text style={[styles.primaryBtnText, uiFont('bold')]}>{nextLabel}</Text>
        </Pressable>
      ) : null}

      {composerKind !== 'session_end' && composerKind !== 'round_end' ? (
        <Text style={[styles.footer, uiFont()]}>{footer}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tray: {
    borderTopWidth: 1,
    borderTopColor: tokens.line,
    backgroundColor: tokens.paper,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 8,
  },
  block: { gap: 8 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.paper,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  choiceOn: {
    borderWidth: 2,
    borderColor: tokens.primary,
    backgroundColor: tokens.primaryTint,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: tokens.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: tokens.primary, backgroundColor: tokens.primary },
  check: { color: tokens.paper, fontSize: 11, fontWeight: '700' },
  choiceLabel: { flex: 1, fontSize: 16, color: tokens.ink, writingDirection: 'ltr' },
  primaryBtn: {
    borderRadius: 16,
    backgroundColor: tokens.primary,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: tokens.paper, fontSize: 16 },
  disabled: { opacity: 0.5 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    minWidth: '47%',
    flexGrow: 1,
    borderRadius: 12,
    backgroundColor: tokens.panel,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: {
    backgroundColor: tokens.primaryTint,
    borderWidth: 2,
    borderColor: tokens.primary,
  },
  chipText: { fontSize: 14, color: tokens.ink },
  accents: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  accent: {
    minHeight: 44,
    minWidth: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: tokens.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentText: { fontSize: 14, fontWeight: '600', color: tokens.ink },
  input: {
    minHeight: 84,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.input,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: tokens.ink,
    textAlignVertical: 'top',
    writingDirection: 'ltr',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  link: { fontSize: 14, color: tokens.inkMuted },
  send: {
    borderRadius: 12,
    backgroundColor: tokens.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  tileSelected: {
    minHeight: 56,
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
  tileOn: {
    borderRadius: 8,
    backgroundColor: tokens.primaryTint,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tileOnText: { fontSize: 14, fontWeight: '600', color: tokens.primaryStrong },
  tilePool: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: tokens.line,
    backgroundColor: tokens.paper,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  tileText: { fontSize: 14, color: tokens.ink },
  footer: {
    marginTop: 4,
    textAlign: 'center',
    fontSize: 11,
    color: tokens.meta,
  },
});
