import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { LessonMessage } from '@/lesson/LessonMessage';
import { LessonScreen } from '@/lesson/LessonScreen';
import { openLesson } from '@/lesson/open';
import { findLesson } from '@/lesson/source';

/** Back to where the learner came from, or to the home screen after a direct link. */
function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** /lesson/<id>: plays the lesson with that id, or says why it cannot. */
export default function LessonRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const opened = useMemo(() => openLesson(findLesson(id)), [id]);

  switch (opened.status) {
    case 'ready':
      return <LessonScreen key={opened.lesson.id} lesson={opened.lesson} onDone={leave} />;
    case 'missing':
      return (
        <LessonMessage
          title="Lesson not found"
          detail={`There is no lesson called "${id}".`}
          onLeave={leave}
        />
      );
    case 'newer':
      return (
        <LessonMessage
          title="Update the app to see this lesson"
          detail="This lesson needs a newer version of the app."
          onLeave={leave}
        />
      );
    case 'invalid':
      return (
        <LessonMessage
          title="This lesson can't be opened"
          detail="The lesson file breaks the lesson rules."
          problems={__DEV__ ? opened.problems : []}
          onLeave={leave}
        />
      );
  }
}
