import type { ListedLesson, Manifest } from './manifest';

/**
 * What the home, course and bookmarks screens show of the library, worked out from the list
 * alone.
 */

export type CourseLessons = { id: string; title: string; lessons: ListedLesson[] };

/** Every course that has lessons, in the order of the list. */
export const coursesWithLessons = (library: Manifest): CourseLessons[] =>
  library.courses
    .map((course) => ({ ...course, lessons: lessonsOf(library, course.id) }))
    .filter((course) => course.lessons.length > 0);

/**
 * The lessons of a course in an order to learn them in: each comes after the lessons of the
 * course to start with, and the order of the list decides the rest.
 */
export function lessonsOf(library: Manifest, course: string): ListedLesson[] {
  const own = new Map(
    library.lessons.filter((lesson) => lesson.course === course).map((each) => [each.id, each]),
  );
  // A Set keeps the order in which lessons were added. The content build refuses lessons that
  // wait for each other; if a list had them, `seen` still ends the search.
  const ordered = new Set<ListedLesson>();
  const seen = new Set<string>();
  const add = (id: string) => {
    const lesson = own.get(id);
    if (lesson === undefined || seen.has(id)) return;
    seen.add(id);
    lesson.prerequisites.forEach(add);
    ordered.add(lesson);
  };
  for (const id of own.keys()) add(id);
  return [...ordered];
}

/** The titles of the lessons to start with, from any course. One that is not listed is left out. */
export const startWith = (library: Manifest, { prerequisites }: ListedLesson): string[] =>
  prerequisites.flatMap((id) => library.lessons.find((lesson) => lesson.id === id)?.title ?? []);
