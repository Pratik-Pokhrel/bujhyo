import { z } from 'zod';

import { choiceOptions } from '../lesson/form.ts';

/**
 * The rules for a valid lesson file. Used by the tests and the content build
 * (tools/build-content.mjs) now, and by the app once it loads lessons (plan,
 * Phase 2 and 4), so the build and the app read the same lesson format; only the
 * content build adds the stricter checks (checks.ts, block-fields.ts).
 *
 * Only add fields; never change what an existing field means. Old apps read new
 * lessons through `schema` and `minEngine` (plan, sections 9 and 22).
 */

/** The lesson format version this file describes. */
export const SCHEMA_VERSION = 1;

/** The highest lesson engine this app can play. Raise it when a block or simulator is added. */
export const ENGINE_VERSION = 4;

/** Teaching rules (plan, section 5): 6 to 14 steps, about 25 words per caption. */
export const MIN_STEPS = 6;
export const MAX_STEPS = 14;
const MAX_CAPTION = 170;
/** The longest label of a diagram part, in characters. */
export const MAX_LABEL = 40;

/** Text that is shown to the learner or kept as a record. It is checked, never trimmed. */
const Text = (max?: number) => {
  const text = max === undefined ? z.string() : z.string().max(max);
  return text.refine((value) => value.trim().length > 0, 'must not be blank');
};

const Id = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'use lowercase letters, digits and single hyphens');

export const BLOCK_TYPES = [
  'tape',
  'memoryGrid',
  'timeline',
  'table',
  'graph',
  'sequence',
  'stackQueue',
] as const;

export const SIMULATORS = ['cpuScheduling', 'pageReplacement', 'diskScheduling'] as const;

/**
 * One diagram part. Its other fields are its block's starting state: the content build
 * checks them (block-fields.ts), and the app ignores what it cannot use.
 */
export const Actor = z.looseObject({
  id: Id,
  type: z.enum(BLOCK_TYPES),
  label: Text(MAX_LABEL).optional(),
});

/** A predict question: the learner commits to an answer before seeing the result. */
export const Ask = z
  .object({
    q: Text(MAX_CAPTION),
    options: z.array(Text(60)).min(2).max(4),
    answer: z.number().int().nonnegative(),
    why: Text(MAX_CAPTION),
  })
  .refine((ask) => ask.answer < ask.options.length, {
    message: 'answer must be the index of one of the options',
    path: ['answer'],
  });

export const Step = z
  .object({
    say: Text(MAX_CAPTION).optional(),
    set: z.record(Id, z.unknown()).optional(),
    ask: Ask.optional(),
  })
  .refine((step) => step.say !== undefined || step.ask !== undefined, {
    message: 'a step needs a caption (say) or a question (ask)',
  });

export type Step = z.infer<typeof Step>;

const LessonBase = z.object({
  id: Id,
  schema: z.literal(SCHEMA_VERSION),
  version: z.number().int().positive(),
  minEngine: z.number().int().positive(),
  status: z.enum(['draft', 'published']),
  course: Id,
  title: Text(60),
  summary: Text(140),
  minutes: z.number().int().min(3).max(5),
  prerequisites: z.array(Id).default([]),
  /** What the lesson was checked against. Required before publishing. */
  checkedAgainst: z.string().optional(),
  mistake: Text(MAX_CAPTION),
  /** Plan, section 2: a lesson ends with a two-line recap. */
  recap: z.array(Text(MAX_CAPTION)).min(1).max(2),
});

const ScriptedLesson = LessonBase.extend({
  kind: z.literal('scripted'),
  scene: z.object({ actors: z.array(Actor).min(1).max(3) }),
  steps: z.array(Step).min(MIN_STEPS).max(MAX_STEPS),
});

/**
 * One field of the "try your own input" form: which param it changes and its limits. For a
 * number list, min and max apply to each number. `label` names the field on screen; without
 * it the param's name is shown. An option of a choice is its value, or its value with the
 * words the screen shows for it; without them the value is shown in capitals.
 */
export const Control = z.object({
  param: z.string().min(1),
  type: z.enum(['number', 'numberList', 'choice']).default('number'),
  label: Text(MAX_LABEL).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  maxLength: z.number().int().positive().optional(),
  options: z
    .array(z.union([Text(MAX_LABEL), z.object({ value: Text(MAX_LABEL), label: Text(MAX_LABEL) })]))
    .optional(),
});

export type Control = z.infer<typeof Control>;

/**
 * A simulated lesson has no written steps: a simulator computes them from `params`.
 * Each predict question is asked just before a step of the default input (`atStep`,
 * counted from 0 in the simulator's steps): it is a step of its own, so the step it is
 * pinned to reveals the answer. Questions are skipped once the learner changes the input.
 */
const SimulatedLesson = LessonBase.extend({
  kind: z.literal('simulated'),
  simulator: z.enum(SIMULATORS),
  params: z.record(z.string(), z.unknown()),
  controls: z.array(Control).default([]),
  questions: z
    .array(z.object({ atStep: z.number().int().nonnegative(), ask: Ask }))
    .default([]),
});

export const Lesson = z
  .discriminatedUnion('kind', [ScriptedLesson, SimulatedLesson])
  .superRefine((lesson, ctx) => {
    // Checked for drafts too: a broken control is a mistake at any stage.
    if (lesson.kind === 'simulated') {
      const params = new Set<string>();
      lesson.controls.forEach((control, index) => {
        if (params.has(control.param)) {
          ctx.addIssue({
            code: 'custom',
            path: ['controls', index, 'param'],
            message: `another control already changes "${control.param}"`,
          });
        }
        params.add(control.param);
        const options = choiceOptions(control);
        const repeats = (words: string[]) => new Set(words).size !== words.length;
        if (repeats(options.map((option) => option.value))) {
          ctx.addIssue({
            code: 'custom',
            path: ['controls', index, 'options'],
            message: 'a choice must not list an option twice',
          });
        } else if (repeats(options.map((option) => option.label))) {
          ctx.addIssue({
            code: 'custom',
            path: ['controls', index, 'options'],
            message: 'two options of a choice must not show the same words',
          });
        }
        if (!Object.hasOwn(lesson.params, control.param)) {
          ctx.addIssue({
            code: 'custom',
            path: ['controls', index, 'param'],
            message: `"${control.param}" is not one of the params`,
          });
        }
        if (control.min !== undefined && control.max !== undefined && control.min > control.max) {
          ctx.addIssue({
            code: 'custom',
            path: ['controls', index, 'min'],
            message: 'min must not be greater than max',
          });
        }
        if (control.type === 'choice' && (control.options ?? []).length < 2) {
          ctx.addIssue({
            code: 'custom',
            path: ['controls', index, 'options'],
            message: 'a choice needs at least two options',
          });
        }
      });
    }

    if (lesson.status !== 'published') return;

    if (!lesson.checkedAgainst || lesson.checkedAgainst.trim().length < 10) {
      ctx.addIssue({
        code: 'custom',
        path: ['checkedAgainst'],
        message: 'a published lesson must name what it was checked against (at least 10 characters)',
      });
    }

    if (lesson.kind === 'simulated' && lesson.controls.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['controls'],
        message: 'a published simulated lesson needs at least one control, to try your own input',
      });
    }

    const hasQuestion =
      lesson.kind === 'scripted'
        ? lesson.steps.some((step) => step.ask !== undefined)
        : lesson.questions.length > 0;
    if (!hasQuestion) {
      ctx.addIssue({
        code: 'custom',
        path: [lesson.kind === 'scripted' ? 'steps' : 'questions'],
        message: 'a published lesson needs at least one predict question',
      });
    }
  });

export type Lesson = z.infer<typeof Lesson>;

export const Course = z.object({
  id: Id,
  title: Text(60),
});

export const Courses = z.array(Course).min(1);

export type Course = z.infer<typeof Course>;
