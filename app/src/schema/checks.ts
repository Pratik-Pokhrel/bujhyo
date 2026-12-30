import { choiceOptions, formValues, isDeepEqual, readForm } from '../lesson/form.ts';
import { stepsWithQuestions } from '../lesson/simulated.ts';
import { isSimulatorBuilt, simulate, SIMULATOR_ENGINE } from '../simulators/index.ts';
import { checkScene, engineNeeded } from './block-fields.ts';
import { ENGINE_VERSION } from './lesson.ts';
import type { Course, Lesson } from './lesson.ts';

/**
 * Checks a schema alone cannot do: they compare a lesson with its file or with other
 * lessons (plan, section 9), or work out what each step shows, written or computed by a
 * simulator (block-fields.ts). Pure function: no file access.
 */

export type LessonFile = {
  /** Path relative to content/lessons, with forward slashes, e.g. "os/os-page-replacement-fifo.json". */
  path: string;
  lesson: Lesson;
};

export type CheckError = { path: string; message: string };

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Keys that the schema dropped while parsing, as dotted paths such as "steps.4.sett".
 * The app ignores them so that old apps accept newer lessons; the content build
 * rejects them, because there they are almost always a spelling mistake.
 */
export function findUnknownKeys(input: unknown, parsed: unknown): string[] {
  const unknown: string[] = [];

  const walk = (raw: unknown, clean: unknown, prefix: string) => {
    if (Array.isArray(raw) && Array.isArray(clean)) {
      raw.forEach((item, index) => walk(item, clean[index], `${prefix}${index}.`));
    } else if (isPlainObject(raw) && isPlainObject(clean)) {
      for (const key of Object.keys(raw)) {
        if (Object.hasOwn(clean, key)) walk(raw[key], clean[key], `${prefix}${key}.`);
        else unknown.push(`${prefix}${key}`);
      }
    }
  };

  walk(input, parsed, '');
  return unknown;
}

/**
 * Loops in the prerequisite graph, each written from its first id in sorted order,
 * e.g. ["a", "b", "a"]. For each such first id the shortest loop is returned.
 */
function findPrerequisiteLoops(graph: Map<string, string[]>): string[][] {
  const loops: string[][] = [];

  for (const start of [...graph.keys()].sort()) {
    const visited = new Set<string>();
    const queue = [[start]];
    // The queue grows while it is read, which makes this a breadth-first search.
    search: for (const trail of queue) {
      const last = trail[trail.length - 1];
      for (const next of [...(graph.get(last) ?? [])].sort()) {
        // A lesson that lists itself is reported by its own check.
        if (next === start && last !== start) {
          loops.push([...trail, start]);
          break search;
        }
        // Ids before `start` are skipped: their loops were already reported.
        if (next > start && !visited.has(next)) {
          visited.add(next);
          queue.push([...trail, next]);
        }
      }
    }
  }

  return loops;
}

/** `courses` is undefined when the list could not be read; course checks are then skipped. */
export function checkLessonSet(files: LessonFile[], courses?: Course[]): CheckError[] {
  const errors: CheckError[] = [];
  const courseIds = new Set(courses?.map((course) => course.id));
  const published = new Set(
    files.filter((file) => file.lesson.status === 'published').map((file) => file.lesson.id),
  );
  const seen = new Map<string, string>();

  for (const id of courseIds) {
    if ((courses ?? []).filter((course) => course.id === id).length > 1) {
      errors.push({ path: 'courses.json', message: `course id "${id}" is used more than once` });
    }
  }

  for (const { path, lesson } of files) {
    const add = (message: string) => errors.push({ path, message });

    const earlier = seen.get(lesson.id);
    if (earlier) add(`lesson id "${lesson.id}" is also used by lessons/${earlier}`);
    else seen.set(lesson.id, path);

    const expectedPath = `${lesson.course}/${lesson.id}.json`;
    if (path !== expectedPath) add(`file should be at lessons/${expectedPath}`);

    if (courses && !courseIds.has(lesson.course)) add(`course "${lesson.course}" is not in courses.json`);

    if (lesson.prerequisites.includes(lesson.id)) add('a lesson cannot be its own prerequisite');

    if (lesson.status === 'published') {
      // The app and the lessons are built from the same commit, so no app could show this one.
      if (lesson.minEngine > ENGINE_VERSION) {
        add(
          `needs lesson engine ${lesson.minEngine}, but this app supports up to ${ENGINE_VERSION}`,
        );
      }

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
            add(`steps.${index}.set: "${actorId}" is not an actor in the scene`);
          }
        }
      });

      const needed = engineNeeded(lesson.scene.actors);
      if (lesson.minEngine < needed.engine) {
        add(`uses block "${needed.type}", which needs "minEngine": ${needed.engine} or higher`);
      }

      for (const problem of checkScene(lesson.scene.actors, lesson.steps)) add(problem);
    }

    if (lesson.kind === 'simulated') {
      if (lesson.minEngine < SIMULATOR_ENGINE) {
        add(`a simulated lesson needs "minEngine": ${SIMULATOR_ENGINE} or higher`);
      }
      const simulation = isSimulatorBuilt(lesson.simulator)
        ? simulate(lesson.simulator, lesson.params)
        : undefined;
      if (simulation === undefined) {
        if (lesson.status === 'published') add(`simulator "${lesson.simulator}" is not built yet`);
      } else if (!simulation.ok) {
        for (const problem of simulation.problems) add(`params: ${problem}`);
      } else {
        const needed = engineNeeded(simulation.actors);
        if (lesson.minEngine < needed.engine) {
          add(`uses block "${needed.type}", which needs "minEngine": ${needed.engine} or higher`);
        }
        const merged = stepsWithQuestions(simulation.steps, lesson.questions);
        if (!merged.ok) for (const problem of merged.problems) add(problem);
        else for (const problem of checkScene(simulation.actors, merged.steps)) add(problem);
      }
      // The form starts with the lesson's own input, so that input must fit its own limits,
      // and the untouched form must give it back.
      const form = readForm(lesson.controls, formValues(lesson.controls, lesson.params), lesson.params);
      if (!form.ok) {
        for (const problem of form.problems) add(`controls: the lesson's own input breaks a limit: ${problem}`);
      } else {
        for (const { param } of lesson.controls) {
          if (!isDeepEqual(form.params[param], lesson.params[param])) {
            add(`controls: the untouched form changes the lesson's "${param}"; use a control of its type`);
          }
        }
      }
      // A learner's first try of an option keeps the lesson's other values, so it must run
      // with them.
      if (simulation?.ok) {
        for (const [index, control] of lesson.controls.entries()) {
          if (control.type !== 'choice') continue;
          for (const { value } of choiceOptions(control)) {
            const tried = simulate(lesson.simulator, { ...lesson.params, [control.param]: value });
            if (tried && !tried.ok) {
              add(
                `controls.${index}: option "${value}" cannot run with the lesson's other values: ${tried.problems.join(' ')}`,
              );
            }
          }
        }
      }
    }
  }

  const graph = new Map(
    files.map((file) => [file.lesson.id, file.lesson.prerequisites] as const),
  );
  for (const loop of findPrerequisiteLoops(graph)) {
    errors.push({
      path: seen.get(loop[0]) as string,
      message: `prerequisites form a loop: ${loop.join(' -> ')}`,
    });
  }

  return errors;
}
