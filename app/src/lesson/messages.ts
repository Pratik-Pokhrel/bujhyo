import type { Failure } from '@/content/store';

import type { OpenedLesson } from './open';

/** What a message in place of a lesson or a list (LessonMessage.tsx) says. */
export type MessageText = { title: string; detail: string; problems?: readonly string[] };

/**
 * Why the lesson with this id cannot be played. What is wrong with its file is for the author,
 * so a published build leaves it out.
 */
export function messageFor(
  id: string,
  opened: Exclude<OpenedLesson, { status: 'ready' }>,
): MessageText {
  switch (opened.status) {
    case 'missing':
      return { title: 'Lesson not found', detail: `There is no lesson called "${id}".` };
    case 'newer':
      return {
        title: 'Update the app to see this lesson',
        detail: 'This lesson needs a newer version of the app.',
      };
    case 'invalid':
      return {
        title: "This lesson can't be opened",
        detail: 'The lesson file breaks the lesson rules.',
        problems: __DEV__ ? opened.problems : [],
      };
  }
}

const RECONNECT =
  "The lesson site can't be reached right now. Check your connection, sign in if the " +
  'Wi-Fi asks you to, then press Reload.';

/** Why a published lesson could not be fetched, and what the learner can do about it. */
export function unavailableMessage(reason: Failure): MessageText {
  switch (reason) {
    case 'unreachable':
      return {
        title: "This lesson isn't on your device yet",
        detail: RECONNECT,
      };
    case 'damaged':
      return {
        title: 'The download was damaged',
        detail:
          'It is not the lesson as it was published, so it was not used. ' +
          'Press Reload to try again.',
      };
    case 'storage':
      return {
        title: "The lesson can't be saved",
        detail: 'Your device may be out of space. Free some, then press Reload.',
      };
  }
}

/** For the home, course and bookmarks screens, which list the lessons. */
export const listLoading: MessageText = { title: 'Loading the lessons', detail: 'One moment.' };
export const listUnavailable: MessageText = {
  title: "The lessons can't be loaded",
  detail: RECONNECT,
};
export const courseMissing = (id: string): MessageText => ({
  title: 'Course not found',
  detail: `There is no course called "${id}".`,
});

/** "1 lesson", "5 lessons". */
export const counted = (count: number, thing: string) =>
  `${count} ${thing}${count === 1 ? '' : 's'}`;

/** "5 lessons", or "5 lessons, 2 done" once the learner finished some of them. */
export function lessonsDone(lessons: readonly { id: string }[], completed: readonly string[]) {
  const done = lessons.filter(({ id }) => completed.includes(id)).length;
  return `${counted(lessons.length, 'lesson')}${done === 0 ? '' : `, ${done} done`}`;
}
