import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';

/** Stub until MB7 week review. */
export default function WeekReviewStub() {
  const { week } = useLocalSearchParams<{ week?: string }>();
  const { t } = useTranslation();
  return (
    <View style={styles.root}>
      <Text style={styles.title}>
        {t('home.weekReview', { week: week ?? '—' })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 24, backgroundColor: tokens.paper, gap: 8 },
  title: { fontSize: 22, fontWeight: '700', color: tokens.ink },
});
