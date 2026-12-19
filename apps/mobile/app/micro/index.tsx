import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MicroTopicsHome } from '../../src/micro/MicroTopicsHome';

export default function MicroTopicsRoute() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('micro.title') }} />
      <MicroTopicsHome />
    </>
  );
}
