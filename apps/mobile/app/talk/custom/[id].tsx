import { useLocalSearchParams } from 'expo-router';
import { FreeChatSession } from '../../../src/talk/FreeChatSession';

export default function CustomChatByIdScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return (
    <FreeChatSession
      mode="custom"
      bankTopicId={typeof id === 'string' ? id : undefined}
    />
  );
}
