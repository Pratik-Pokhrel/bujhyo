/**
 * Where a published build finds a lesson by its id: the content store (plan, Phase 4), which
 * is not built yet, so for now it finds none. Development builds play the lesson files on the
 * author's computer instead (preview mode, preview/PreviewLesson.tsx).
 */

/** The lesson file with this id, as it was read and not yet checked; undefined when there is none. */
export function findLesson(_id: string): unknown {
  return undefined;
}
