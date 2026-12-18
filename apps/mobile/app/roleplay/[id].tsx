import { Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { RoleplayCall } from '../../src/talk/RoleplayCall';

export default function RoleplayCallScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const sceneId = typeof id === 'string' ? id : '';
  return (
    <>
      <Stack.Screen options={{ title: t('talk.roleplay'), headerShown: false }} />
      {sceneId ? <RoleplayCall sceneId={sceneId} /> : null}
    </>
  );
}
