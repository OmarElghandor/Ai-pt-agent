import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { PracticeSession } from '../src/practice/PracticeSession';

export default function PracticeScreen() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('practice.title') }} />
      <PracticeSession />
    </>
  );
}
