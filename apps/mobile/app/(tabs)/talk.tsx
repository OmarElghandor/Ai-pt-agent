import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { tokens } from '@a-z-talkie/shared';

export default function TalkTab() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <ScrollView contentContainerStyle={styles.root}>
      <Text style={styles.title}>{t('home.tabsTalk')}</Text>

      <HubCard
        title={t('talk.practice')}
        hint={t('talk.practiceHint')}
        onPress={() => router.push('/practice')}
      />
      <HubCard
        title={t('talk.freeChat')}
        hint={t('talk.freeChatHint')}
        onPress={() => router.push('/talk/chat')}
      />
      <HubCard
        title={t('talk.custom')}
        hint={t('talk.customHint')}
        onPress={() => router.push('/talk/custom')}
      />
      <HubCard
        title={t('talk.roleplay')}
        hint={t('talk.roleplayHint')}
        onPress={() => router.push('/roleplay')}
      />
    </ScrollView>
  );
}

function HubCard({
  title,
  hint,
  onPress,
}: {
  title: string;
  hint: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardHint}>{hint}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    padding: 24,
    backgroundColor: tokens.paper,
    gap: 12,
    flexGrow: 1,
  },
  title: { fontSize: 28, fontWeight: '800', color: tokens.ink, marginBottom: 8 },
  card: {
    backgroundColor: tokens.primaryTint,
    borderRadius: 16,
    padding: 18,
    gap: 4,
  },
  cardTitle: { fontSize: 18, fontWeight: '700', color: tokens.ink },
  cardHint: { fontSize: 14, color: tokens.inkMuted, lineHeight: 20 },
});
