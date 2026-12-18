import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CustomTopics } from '../../../src/talk/CustomTopics';

export default function CustomTopicsScreen() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('talk.custom') }} />
      <CustomTopics />
    </>
  );
}
