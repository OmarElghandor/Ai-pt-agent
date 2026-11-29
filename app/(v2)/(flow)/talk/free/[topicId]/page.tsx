import { redirect } from 'next/navigation';

/**
 * Legacy free-talk URLs redirect to v6 chat.
 * Role-play stays on /roleplay (FreeTalkSession sceneMode).
 * Old tutor path remains in code for later cleanup.
 */
export default async function FreeTalkPage() {
  redirect('/talk/chat');
}
