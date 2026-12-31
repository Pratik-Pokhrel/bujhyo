import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { content } from '@/content';
import { useAnswer } from '@/content/useAnswer';
import { LessonMessage } from '@/lesson/LessonMessage';
import { LessonScreen } from '@/lesson/LessonScreen';
import { messageFor, unavailableMessage } from '@/lesson/messages';
import { openLesson } from '@/lesson/open';
import { usePageTitle } from '@/ui/usePageTitle';

// Required only in development, so a published app contains no preview code.
const preview: typeof import('@/preview/PreviewLesson') | undefined = __DEV__
  ? require('@/preview/PreviewLesson')
  : undefined;

/** Back to where the learner came from, or to the home screen after a direct link. */
function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** /lesson/<id>: plays the lesson with that id, or says why it cannot. */
export default function LessonRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();

  // A development build plays the lesson files on the author's computer (preview mode).
  if (__DEV__ && preview !== undefined) {
    return <preview.PreviewLesson key={id} id={id} onLeave={leave} />;
  }
  return <PublishedLesson key={id} id={id} />;
}

/** Plays the lesson from the content store. */
function PublishedLesson({ id }: { id: string }) {
  const { answer, loading, reload, reloadFocus, takesFocus } = useAnswer({
    key: ['lesson', id],
    ask: () => content.open(id),
    // Asked again on every visit. A lesson never changes while it is being played.
    gcTime: 0,
  });
  const opened = useMemo(
    () => (answer?.kind === 'file' ? openLesson(answer.data) : undefined),
    [answer],
  );

  usePageTitle(opened?.status === 'ready' ? opened.lesson.title : undefined);

  const wait = { title: 'Loading the lesson', detail: 'One moment.' };
  if (answer === undefined) return <LessonMessage {...wait} onLeave={leave} />;
  if (answer.kind === 'unavailable') {
    // The button stays while it loads again, so that focus is not lost with it.
    return (
      <LessonMessage
        {...(loading ? wait : unavailableMessage(answer.reason))}
        onLeave={leave}
        onReload={reload}
        reloadFocus={reloadFocus}
      />
    );
  }
  const result = opened ?? ({ status: answer.kind === 'newer' ? 'newer' : 'missing' } as const);
  if (result.status === 'ready') {
    return (
      <LessonScreen
        key={result.lesson.id}
        lesson={result.lesson}
        onDone={leave}
        focusTitle={takesFocus}
      />
    );
  }
  return <LessonMessage {...messageFor(id, result)} onLeave={leave} focusTitle={takesFocus} />;
}
