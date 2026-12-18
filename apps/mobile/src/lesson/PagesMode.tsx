import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';

export function PagesMode({
  steps,
  activeStepId,
  onOpenStep,
}: {
  day: number;
  steps: Array<{ id: string; title: string }>;
  activeStepId: string | null;
  onOpenStep: (stepId: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <ScrollView contentContainerStyle={styles.root}>
      <Text style={styles.hint}>{t('lesson.pagesHint')}</Text>
      {steps.map((step, i) => {
        const active = step.id === activeStepId;
        return (
          <Pressable
            key={step.id}
            style={[styles.row, active && styles.rowActive]}
            onPress={() => onOpenStep(step.id)}
          >
            <Text style={styles.index}>{i + 1}</Text>
            <Text style={styles.title}>{step.title}</Text>
            <Text style={styles.open}>{t('lesson.openStep')}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: 16, gap: 10 },
  hint: { fontSize: 13, color: tokens.inkMuted, marginBottom: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: tokens.panel,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  rowActive: {
    backgroundColor: tokens.primaryTint,
    borderWidth: 1,
    borderColor: tokens.primary,
  },
  index: {
    width: 28,
    height: 28,
    borderRadius: 14,
    textAlign: 'center',
    lineHeight: 28,
    backgroundColor: tokens.card,
    color: tokens.primary,
    fontWeight: '700',
    overflow: 'hidden',
  },
  title: { flex: 1, fontSize: 15, fontWeight: '600', color: tokens.ink },
  open: { fontSize: 13, color: tokens.primary, fontWeight: '700' },
});
