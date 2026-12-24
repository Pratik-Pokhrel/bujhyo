import type { Course, Lesson } from './lesson.ts';

/**
 * Checks a schema alone cannot do, because they compare a lesson with its file
 * or with other lessons (plan, section 9). Pure function: no file access.
 */

export type LessonFile = {
  /** Path relative to content/lessons, with forward slashes, e.g. "os/os-page-replacement-fifo.json". */
  path: string;
  lesson: Lesson;
};

export type CheckError = { path: string; message: string };

export function checkLessonSet(files: LessonFile[], courses: Course[]): CheckError[] {
  const errors: CheckError[] = [];
  const courseIds = new Set(courses.map((course) => course.id));
  const published = new Set(
    files.filter((file) => file.lesson.status === 'published').map((file) => file.lesson.id),
  );
  const seen = new Map<string, string>();

  for (const course of courses) {
    if (courses.filter((other) => other.id === course.id).length > 1) {
      errors.push({ path: 'courses.json', message: `course id "${course.id}" is used more than once` });
    }
  }

  for (const { path, lesson } of files) {
    const add = (message: string) => errors.push({ path, message });

    const earlier = seen.get(lesson.id);
    if (earlier) add(`lesson id "${lesson.id}" is also used by ${earlier}`);
    else seen.set(lesson.id, path);

    const expectedPath = `${lesson.course}/${lesson.id}.json`;
    if (path !== expectedPath) add(`file should be at lessons/${expectedPath}`);

    if (!courseIds.has(lesson.course)) add(`course "${lesson.course}" is not in courses.json`);

    if (lesson.prerequisites.includes(lesson.id)) add('a lesson cannot be its own prerequisite');

    if (lesson.status === 'published') {
      for (const prerequisite of lesson.prerequisites) {
        if (!published.has(prerequisite)) {
          add(`prerequisite "${prerequisite}" is not a published lesson`);
        }
      }
    }

    if (lesson.kind === 'scripted') {
      const actorIds = lesson.scene.actors.map((actor) => actor.id);
      const actors = new Set(actorIds);
      if (actors.size !== actorIds.length) add('two actors in the scene share an id');

      lesson.steps.forEach((step, index) => {
        for (const actorId of Object.keys(step.set ?? {})) {
          if (!actors.has(actorId)) {
            add(`step ${index + 1} changes "${actorId}", which is not an actor in the scene`);
          }
        }
      });
    }
  }

  return errors;
}
