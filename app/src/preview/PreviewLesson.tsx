import { useEffect, useRef, useState, type ComponentProps } from 'react';

import { LessonMessage } from '@/lesson/LessonMessage';
import { LessonScreen } from '@/lesson/LessonScreen';
import { messageFor, type MessageText } from '@/lesson/messages';
import { openLesson, type PlayableLesson } from '@/lesson/open';

import { fetchLessonFile, type LessonAnswer } from './client';

type View =
  | { kind: 'loading' }
  /** `load` counts the loads, so that each new version of the lesson opens afresh. */
  | { kind: 'lesson'; lesson: PlayableLesson; load: number; resumeAt?: number }
  | ({ kind: 'message' } & MessageText);

/** What to do at Finish, and the bookmark, go to the lesson screen as they are. */
type PreviewLessonProps = { id: string; onLeave: () => void } & Pick<
  ComponentProps<typeof LessonScreen>,
  'onFinish' | 'bookmark'
>;

/**
 * /lesson/<id>?preview=1 in a development build (plan, Phase 2: preview mode). It plays the lesson
 * file with that id from the preview server on the author's computer. Replay loads the file again:
 * when it changed, the lesson opens again at the same step and plays it, so saving the file
 * and pressing Replay shows the change. The answer counts only while the author is still where
 * they pressed Replay: after Next, Back or an answer it is dropped, so that it cannot throw them
 * back. When the file cannot be played, the message says why, and Reload tries again.
 */
export function PreviewLesson({ id, onLeave, ...learner }: PreviewLessonProps) {
  const [view, setView] = useState<View>({ kind: 'loading' });
  // Only the newest load may change the view: an older answer can arrive after it. Moving on in
  // the lesson also advances the count, so that a load still under way no longer counts.
  const loads = useRef(0);
  // The text of the file on screen, to tell whether it changed. Undefined while a message shows.
  const shownText = useRef<string | undefined>(undefined);
  // The step where Replay was last pressed, where the lesson opens again.
  const resumeAt = useRef<number | undefined>(undefined);

  const load = async () => {
    const ticket = ++loads.current;
    const answer = await fetchLessonFile(id);
    if (ticket !== loads.current) return;
    // Unchanged: the screen plays the step again by itself.
    if (answer.kind === 'file' && answer.text === shownText.current) return;
    const next = viewFor(id, answer, ticket, resumeAt.current);
    shownText.current = next.kind === 'lesson' && answer.kind === 'file' ? answer.text : undefined;
    setView(next);
  };

  // Once: another id makes another PreviewLesson, since the route keys it by id.
  useEffect(() => {
    void load();
  }, []);

  const replayed = (step: number) => {
    resumeAt.current = step;
    void load();
  };
  const moved = () => {
    loads.current++;
  };
  const reload = () => {
    setView({ kind: 'loading' });
    void load();
  };

  switch (view.kind) {
    case 'loading':
      return (
        <LessonMessage
          title="Loading the lesson"
          detail="From the preview server on your computer."
          onLeave={onLeave}
        />
      );
    case 'lesson':
      return (
        <LessonScreen
          key={view.load}
          lesson={view.lesson}
          resumeAt={view.resumeAt}
          onReplay={replayed}
          onMove={moved}
          onDone={onLeave}
          {...learner}
        />
      );
    case 'message':
      return (
        <LessonMessage
          title={view.title}
          detail={view.detail}
          problems={view.problems}
          onLeave={onLeave}
          onReload={reload}
        />
      );
  }
}

function viewFor(
  id: string,
  answer: LessonAnswer,
  load: number,
  resumeAt: number | undefined,
): View {
  switch (answer.kind) {
    case 'unreachable':
      return {
        kind: 'message',
        title: "Can't reach the preview server",
        detail:
          'Start it on your computer with "npm run preview" in the app folder, then press Reload. A phone must be on the same network as the computer.',
        problems: [`${answer.address ?? 'Unknown address'}: ${answer.reason}`],
      };
    case 'missing':
      return {
        kind: 'message',
        title: 'Lesson not found',
        detail: `No lesson file on the preview server has the id "${id}".`,
      };
    case 'broken':
      return {
        kind: 'message',
        title: "This lesson can't be opened",
        detail: 'The preview server cannot send the lesson file.',
        problems: [answer.problem],
      };
    case 'file': {
      const opened = openLesson(answer.data);
      return opened.status === 'ready'
        ? { kind: 'lesson', lesson: opened.lesson, load, resumeAt }
        : { kind: 'message', ...messageFor(id, opened) };
    }
  }
}
