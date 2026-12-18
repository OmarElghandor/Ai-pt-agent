import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { RoleplayList } from '../../src/talk/RoleplayList';

export default function RoleplayIndex() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={{ title: t('talk.roleplay') }} />
      <RoleplayList />
    </>
  );
}
