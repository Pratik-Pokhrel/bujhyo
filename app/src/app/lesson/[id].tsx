import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';

import { content } from '@/content';
import { LessonMessage } from '@/lesson/LessonMessage';
import { LessonScreen } from '@/lesson/LessonScreen';
import { messageFor, unavailableMessage } from '@/lesson/messages';
import { openLesson } from '@/lesson/open';

// Required only in development, so a published app contains no preview code.
const preview: typeof import('@/preview/PreviewLesson') | undefined = __DEV__
  ? require('@/preview/PreviewLesson')
  : undefined;

/**
 * The shortest time a Reload shows that it is loading, in milliseconds. Offline it fails at once,
 * and the same message would come back before the learner or a screen reader noticed anything.
 */
export const RELOAD_SHOWN = 500;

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

/** Plays the lesson from the content store: the saved copy, or else downloaded now. */
function PublishedLesson({ id }: { id: string }) {
  const { data: answer, isFetching, refetch } = useQuery({
    queryKey: ['lesson', id],
    queryFn: async ({ client, queryKey }) => {
      // There is an answer already, so this is a Reload. A first load is never held back.
      const again = client.getQueryData(queryKey) !== undefined;
      const [opening] = await Promise.all([
        content.open(id),
        again ? new Promise((resolve) => setTimeout(resolve, RELOAD_SHOWN)) : undefined,
      ]);
      return opening;
    },
    // The store works offline and keeps its own copies, so the query always runs, once per
    // visit: a lesson never changes while it is being played.
    networkMode: 'always',
    staleTime: Infinity,
    gcTime: 0,
  });
  // Whether the learner has pressed Reload: what then takes the button's place takes the focus.
  const [reloaded, setReloaded] = useState(false);
  const reload = () => {
    setReloaded(true);
    // A second press while it loads waits for that load instead of starting another.
    void refetch({ cancelRefetch: false });
  };
  const opened = useMemo(
    () => (answer?.kind === 'file' ? openLesson(answer.data) : undefined),
    [answer],
  );

  const loading = { title: 'Loading the lesson', detail: 'One moment.' };
  if (answer === undefined) return <LessonMessage {...loading} onLeave={leave} />;
  if (answer.kind === 'unavailable') {
    // The button stays while it loads again, so that focus is not lost with it.
    return (
      <LessonMessage
        {...(isFetching ? loading : unavailableMessage(answer.reason))}
        onLeave={leave}
        onReload={reload}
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
        focusTitle={reloaded}
      />
    );
  }
  return <LessonMessage {...messageFor(id, result)} onLeave={leave} focusTitle={reloaded} />;
}
