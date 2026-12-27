import type { OpenedLesson } from './open';

/** What a lesson message (LessonMessage.tsx) says. */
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
