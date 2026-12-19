import { useLocalSearchParams } from 'expo-router';
import { RoleplayCall } from '../../src/talk/RoleplayCall';

export default function RoleplayCallScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const sceneId = typeof id === 'string' ? id : '';
  return sceneId ? <RoleplayCall sceneId={sceneId} /> : null;
}
