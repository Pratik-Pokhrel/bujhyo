import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, type ComponentProps } from 'react';

import { content } from '@/content';
import { useAnswer } from '@/content/useAnswer';
import { LessonMessage } from '@/lesson/LessonMessage';
import { LessonScreen } from '@/lesson/LessonScreen';
import { messageFor, unavailableMessage } from '@/lesson/messages';
import { openLesson } from '@/lesson/open';
import { completeLesson, setBookmark, useProgress } from '@/progress/progress';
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

/**
 * /lesson/<id>: plays the lesson with that id, or says why it cannot. In a development build,
 * /lesson/<id>?preview=1 plays the lesson file of preview mode; a published build ignores it.
 */
export default function LessonRoute() {
  const { id, preview: fromFiles } = useLocalSearchParams<{ id: string; preview?: string }>();
  const on = useProgress().bookmarks.includes(id);
  const learner: LearnerProps = {
    onFinish: () => completeLesson(id),
    bookmark: { on, onToggle: () => setBookmark(id, !on) },
  };

  // A lesson opened from "Preview lessons" is read from the files on the author's computer.
  if (__DEV__ && preview !== undefined && fromFiles !== undefined) {
    return <preview.PreviewLesson key={id} id={id} onLeave={leave} {...learner} />;
  }
  return <PublishedLesson key={id} id={id} {...learner} />;
}

/** What the lesson screen tells about the learner, and shows of it. */
type LearnerProps = Pick<ComponentProps<typeof LessonScreen>, 'onFinish' | 'bookmark'>;

/** Plays the lesson from the content store. */
function PublishedLesson({ id, ...learner }: { id: string } & LearnerProps) {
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
        {...learner}
        focusTitle={takesFocus}
      />
    );
  }
  return <LessonMessage {...messageFor(id, result)} onLeave={leave} focusTitle={takesFocus} />;
}
