import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { LessonMessage } from '@/lesson/LessonMessage';
import { LessonScreen } from '@/lesson/LessonScreen';
import { messageFor } from '@/lesson/messages';
import { openLesson } from '@/lesson/open';
import { findLesson } from '@/lesson/source';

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
  return <PublishedLesson id={id} />;
}

function PublishedLesson({ id }: { id: string }) {
  const opened = useMemo(() => openLesson(findLesson(id)), [id]);

  if (opened.status === 'ready') {
    return <LessonScreen key={opened.lesson.id} lesson={opened.lesson} onDone={leave} />;
  }
  return <LessonMessage {...messageFor(id, opened)} onLeave={leave} />;
}
