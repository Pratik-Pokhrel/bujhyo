/**
 * The parts of opening a simulated lesson that the app and the content build share: relative
 * imports only, so tools/build-content.mjs can load this file directly.
 */
import { MAX_STEPS, MIN_STEPS, type Lesson, type Step } from '../schema/lesson.ts';
import type { SimulatedStep } from '../simulators/index.ts';

type Question = Extract<Lesson, { kind: 'simulated' }>['questions'][number];

/**
 * The simulator's steps with a question step inserted before the step each predict question
 * names (`atStep`, counted from 0 in the simulator's steps), so the question shows with the
 * state before it and the next step reveals the answer. Or what is wrong with the questions:
 * the lesson with its questions must still have a lesson's number of steps.
 */
export function stepsWithQuestions(
  steps: readonly SimulatedStep[],
  questions: readonly Question[],
): { ok: true; steps: Step[] } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const asked = new Map<number, Question['ask']>();
  questions.forEach(({ atStep, ask }, index) => {
    if (atStep < 1 || atStep >= steps.length) {
      problems.push(`questions.${index}.atStep: must be from 1 to ${steps.length - 1}`);
    } else if (asked.has(atStep)) {
      problems.push(`questions.${index}.atStep: another question is already on step ${atStep}`);
    } else {
      asked.set(atStep, ask);
    }
  });
  if (problems.length > 0) return { ok: false, problems };

  const merged: Step[] = steps.flatMap((step, index) => {
    const ask = asked.get(index);
    return ask === undefined ? [{ ...step }] : [{ ask }, { ...step }];
  });
  if (merged.length < MIN_STEPS || merged.length > MAX_STEPS) {
    return {
      ok: false,
      problems: [
        `${questions.length > 0 ? 'questions' : 'params'}: the lesson's own input gives ${merged.length} steps${
          questions.length > 0 ? ' with its questions' : ''
        }; a lesson needs ${MIN_STEPS} to ${MAX_STEPS}`,
      ],
    };
  }
  return { ok: true, steps: merged };
}
