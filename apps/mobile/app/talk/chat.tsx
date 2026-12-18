import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FreeChatSession } from '../../src/talk/FreeChatSession';

export default function FreeChatScreen() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('talk.freeChat') }} />
      <FreeChatSession mode="free" />
    </>
  );
}
