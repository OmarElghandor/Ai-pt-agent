import { useLocalSearchParams } from 'expo-router';
import { FreeChatSession } from '../../../src/talk/FreeChatSession';

function first(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export default function CustomChatScreen() {
  const params = useLocalSearchParams<{ topic?: string; q?: string }>();
  const topic = first(params.topic);
  const q = first(params.q);
  return (
    <FreeChatSession
      mode="custom"
      bankTopicId={topic}
      initialTeachText={q}
    />
  );
}
