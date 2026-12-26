/**
 * Where the lesson screen finds a lesson by its id. For now that is only the sample below, in
 * development builds. Preview mode (plan, Phase 2) and the content store (Phase 4) add the
 * real lessons.
 */

/** The id of the sample lesson, a copy of the FIFO draft for trying the lesson screen. */
export const DEV_SAMPLE_ID = 'dev-sample';

// Required only in development, so a published app never contains the sample.
const devLessons: readonly unknown[] = __DEV__ ? [require('./dev-sample.json')] : [];

const hasId = (data: unknown, id: string) =>
  typeof data === 'object' && data !== null && (data as { id?: unknown }).id === id;

/** The lesson file with this id, as it was read and not yet checked; undefined when there is none. */
export function findLesson(id: string): unknown {
  return devLessons.find((data) => hasId(data, id));
}
