import { redirect } from 'next/navigation';

/** «اتكلّم» → free-chat v6. */
export default async function TalkPracticePage() {
  redirect('/talk/chat');
}
