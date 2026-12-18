import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FreeChatSession } from '../../../src/talk/FreeChatSession';

export default function CustomChatScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: t('talk.custom') }} />
      <FreeChatSession mode="custom" bankTopicId={typeof id === 'string' ? id : undefined} />
    </>
  );
}
