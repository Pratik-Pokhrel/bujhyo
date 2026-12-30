import { blocks } from '@/blocks';
import type { SceneActor } from '@/player/scene';
import { ENGINE_VERSION, Lesson, SCHEMA_VERSION, type Control, type Step } from '@/schema/lesson';
import { simulate, type SimulatorName } from '@/simulators';

import { stepsWithQuestions } from './simulated';

export type SimulatedLesson = Extract<Lesson, { kind: 'simulated' }>;

/**
 * A lesson as the lesson screen plays it: a scripted lesson as written, or a simulated one
 * with the steps its simulator computed. `simulated` is there for a simulated lesson, so the
 * screen can offer "try your own input".
 */
export type PlayableLesson = {
  id: string;
  title: string;
  mistake: string;
  recap: string[];
  scene: { actors: SceneActor[] };
  steps: Step[];
  simulated?: {
    simulator: SimulatorName;
    /** The input the steps were computed from. */
    params: Record<string, unknown>;
    /** The lesson's own input, which the form can go back to. */
    lessonParams: Record<string, unknown>;
    controls: Control[];
  };
};

/** What the lesson screen can do with a lesson file. */
export type OpenedLesson =
  | { status: 'ready'; lesson: PlayableLesson }
  /** No lesson has this id. */
  | { status: 'missing' }
  /** It needs a newer app: a newer format or lesson engine, a simulator, or a block not built yet. */
  | { status: 'newer' }
  /** The file breaks the lesson rules (schema/lesson.ts); each problem as "<path>: <message>". */
  | { status: 'invalid'; problems: string[] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isAbove = (value: unknown, highest: number) => typeof value === 'number' && value > highest;

/**
 * Checks a lesson file as it was read (undefined when there is none) before the screen plays
 * it. A lesson made for a newer app is recognised before the rules are applied, since a newer
 * format may break this app's rules (plan, section 7: "update the app to see this").
 */
export function openLesson(data: unknown): OpenedLesson {
  if (data === undefined) return { status: 'missing' };
  if (isRecord(data) && (isAbove(data.schema, SCHEMA_VERSION) || isAbove(data.minEngine, ENGINE_VERSION))) {
    return { status: 'newer' };
  }

  const parsed = Lesson.safeParse(data);
  if (!parsed.success) {
    return {
      status: 'invalid',
      problems: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'lesson'}: ${issue.message}`,
      ),
    };
  }

  const lesson = parsed.data;
  if (lesson.kind === 'simulated') return openSimulated(lesson);
  if (!allBuilt(lesson.scene.actors)) return { status: 'newer' };
  return { status: 'ready', lesson };
}

/** Whether this app has every block of the scene; `blocks` lists only those built. */
const allBuilt = (actors: readonly { type: string }[]) =>
  actors.every((actor) => Object.hasOwn(blocks, actor.type));

/**
 * A simulated lesson with the steps of its own input, and each predict question asked just
 * before the step it is pinned to. The content build runs the same checks, so in a built lesson
 * they pass.
 */
function openSimulated(lesson: SimulatedLesson): OpenedLesson {
  const simulation = simulate(lesson.simulator, lesson.params);
  if (simulation === undefined) return { status: 'newer' };
  if (!simulation.ok) {
    return { status: 'invalid', problems: simulation.problems.map((problem) => `params: ${problem}`) };
  }
  if (!allBuilt(simulation.actors)) return { status: 'newer' };

  const merged = stepsWithQuestions(simulation.steps, lesson.questions);
  if (!merged.ok) return { status: 'invalid', problems: merged.problems };
  const { steps } = merged;

  return {
    status: 'ready',
    lesson: {
      ...playable(lesson, simulation.actors, steps),
      simulated: {
        simulator: lesson.simulator,
        params: lesson.params,
        lessonParams: lesson.params,
        controls: lesson.controls,
      },
    },
  };
}

const playable = (
  lesson: Lesson,
  actors: SceneActor[],
  steps: Step[],
): Omit<PlayableLesson, 'simulated'> => ({
  id: lesson.id,
  title: lesson.title,
  mistake: lesson.mistake,
  recap: lesson.recap,
  scene: { actors },
  steps,
});

/**
 * The lesson again with the learner's own input: its steps carry no predict questions, which
 * belong to the lesson's own input. The simulator's messages when it cannot use the input.
 */
export function tryInput(
  lesson: PlayableLesson,
  params: Record<string, unknown>,
): { ok: true; lesson: PlayableLesson } | { ok: false; problems: string[] } {
  if (lesson.simulated === undefined) return { ok: false, problems: ['This lesson has no simulator.'] };
  const simulation = simulate(lesson.simulated.simulator, params);
  if (simulation === undefined) return { ok: false, problems: ['This app cannot run this lesson yet.'] };
  if (!simulation.ok) return simulation;
  return {
    ok: true,
    lesson: {
      ...lesson,
      scene: { actors: simulation.actors },
      steps: simulation.steps.map((step) => ({ ...step })),
      simulated: { ...lesson.simulated, params },
    },
  };
}
