import { z } from 'zod';

/**
 * The rules for a valid lesson file. Used by the app, the tests and the content
 * build (tools/build-content.mjs), so a lesson is checked the same way everywhere.
 *
 * Only add fields; never change what an existing field means. Old apps read new
 * lessons through `schema` and `minEngine` (plan, section 9).
 */

/** The lesson format version this file describes. */
export const SCHEMA_VERSION = 1;

/** The highest lesson engine this app can play. Raise it when a block or simulator is added. */
export const ENGINE_VERSION = 1;

/** Teaching rules (plan, section 5): 6 to 14 steps, about 25 words per caption. */
export const MIN_STEPS = 6;
export const MAX_STEPS = 14;
const MAX_CAPTION = 170;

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

/** One diagram part. Block-specific fields are defined when each block is built. */
export const Actor = z.looseObject({
  id: Id,
  type: z.enum(BLOCK_TYPES),
  label: z.string().max(40).optional(),
});

/** A predict question: the learner commits to an answer before seeing the result. */
export const Ask = z
  .object({
    q: z.string().min(1).max(MAX_CAPTION),
    options: z.array(z.string().min(1).max(60)).min(2).max(4),
    answer: z.number().int().nonnegative(),
    why: z.string().min(1).max(MAX_CAPTION),
  })
  .refine((ask) => ask.answer < ask.options.length, {
    message: 'answer must be the index of one of the options',
    path: ['answer'],
  });

export const Step = z
  .object({
    say: z.string().min(1).max(MAX_CAPTION).optional(),
    set: z.record(Id, z.unknown()).optional(),
    ask: Ask.optional(),
  })
  .refine((step) => step.say !== undefined || step.ask !== undefined, {
    message: 'a step needs a caption (say) or a question (ask)',
  });

const LessonBase = z.object({
  id: Id,
  schema: z.literal(SCHEMA_VERSION),
  version: z.number().int().positive(),
  minEngine: z.number().int().positive(),
  status: z.enum(['draft', 'published']),
  course: Id,
  title: z.string().min(1).max(60),
  summary: z.string().min(1).max(140),
  minutes: z.number().int().min(1).max(10),
  prerequisites: z.array(Id).default([]),
  /** What the lesson was checked against. Required before publishing. */
  checkedAgainst: z.string().optional(),
  mistake: z.string().min(1).max(MAX_CAPTION),
  recap: z.array(z.string().min(1).max(MAX_CAPTION)).min(1).max(3),
});

const ScriptedLesson = LessonBase.extend({
  kind: z.literal('scripted'),
  scene: z.object({ actors: z.array(Actor).min(1).max(3) }),
  steps: z.array(Step).min(MIN_STEPS).max(MAX_STEPS),
});

const Control = z.object({
  param: z.string().min(1),
  type: z.enum(['number', 'numberList', 'choice']).default('number'),
  min: z.number().optional(),
  max: z.number().optional(),
  maxLength: z.number().int().positive().optional(),
  options: z.array(z.string()).optional(),
});

/**
 * A simulated lesson has no written steps: a simulator computes them from `params`.
 * Its predict questions are pinned to a step of the default input (`atStep`, counted
 * from 0) and are skipped once the learner changes the input.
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
    if (lesson.status !== 'published') return;

    if (!lesson.checkedAgainst || lesson.checkedAgainst.trim().length < 10) {
      ctx.addIssue({
        code: 'custom',
        path: ['checkedAgainst'],
        message: 'a published lesson must name what it was checked against (at least 10 characters)',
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
  title: z.string().min(1).max(60),
});

export const Courses = z.array(Course).min(1);

export type Course = z.infer<typeof Course>;
