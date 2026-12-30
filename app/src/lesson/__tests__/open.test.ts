import { ENGINE_VERSION, SCHEMA_VERSION } from '@/schema/lesson';

import sample from '../dev-sample.json';
import { openLesson, tryInput, type PlayableLesson } from '../open';

const simulated = {
  id: 'os-fifo-simulated',
  schema: 1,
  version: 1,
  minEngine: 4,
  status: 'draft',
  kind: 'simulated',
  course: 'os',
  title: 'FIFO with your own pages',
  summary: 'Change the pages and watch FIFO choose.',
  minutes: 4,
  simulator: 'pageReplacement',
  params: { policy: 'fifo', frames: 3, refs: [5, 2, 4, 1, 2, 6, 2] },
  controls: [{ param: 'frames', label: 'Frames', min: 1, max: 5 }],
  questions: [
    {
      atStep: 6,
      ask: { q: 'Which page leaves?', options: ['Page 2', 'Page 4'], answer: 0, why: 'It was loaded first.' },
    },
  ],
  mistake: 'FIFO removes the oldest arrival, not the least recently used page.',
  recap: ['FIFO evicts the oldest arrival.'],
};

describe('openLesson', () => {
  test('opens a lesson that follows the rules', () => {
    const opened = openLesson(sample);
    expect(opened.status).toBe('ready');
    expect(opened.status === 'ready' && opened.lesson.title).toBe(sample.title);
  });

  test('says a lesson is missing when nothing was found', () => {
    expect(openLesson(undefined)).toEqual({ status: 'missing' });
  });

  test('says a lesson needs a newer app before applying the rules it may break', () => {
    // A later engine may add fields this app does not know.
    expect(
      openLesson({ id: 'x', minEngine: ENGINE_VERSION + 1, steps: 'a later format' }),
    ).toEqual({ status: 'newer' });
    expect(openLesson({ ...sample, schema: SCHEMA_VERSION + 1 })).toEqual({ status: 'newer' });
  });

  test('opens a simulated lesson with the steps its simulator computes', () => {
    const opened = openLesson(simulated);
    if (opened.status !== 'ready') throw new Error(`should open, got ${opened.status}`);
    const { lesson } = opened;
    // The intro, one step per page request, the totals and the question's own step.
    expect(lesson.steps).toHaveLength(10);
    expect(lesson.scene.actors.map((actor) => actor.id)).toEqual(['refs', 'frames']);
    expect(lesson.steps[9].say).toBe('Done: 6 page faults and 1 hit in 7 requests.');
    expect(lesson.simulated).toEqual({
      simulator: 'pageReplacement',
      params: simulated.params,
      lessonParams: simulated.params,
      controls: [{ param: 'frames', type: 'number', label: 'Frames', min: 1, max: 5 }],
    });
  });

  test('asks each predict question in a step of its own, before the step it is pinned to', () => {
    const opened = openLesson(simulated);
    if (opened.status !== 'ready') throw new Error('should open');
    const { steps } = opened.lesson;
    const asked = steps.flatMap((step, index) => (step.ask ? [index] : []));
    expect(asked).toEqual([6]);
    // No caption and no change of the blocks, which would give the answer away.
    expect(steps[6]).toEqual({ ask: simulated.questions[0].ask });
    expect(steps[7].say).toMatch(/^Page 6 faults and memory is full\./);
  });

  test('keeps the simulator’s step numbers with more than one question, in any order', () => {
    const ask = simulated.questions[0].ask;
    const opened = openLesson({ ...simulated, questions: [{ atStep: 6, ask }, { atStep: 2, ask }] });
    if (opened.status !== 'ready') throw new Error('should open');
    const { steps } = opened.lesson;
    expect(steps.flatMap((step, index) => (step.ask ? [index] : []))).toEqual([2, 7]);
    expect(steps[8].say).toMatch(/^Page 6 faults/);
  });

  test('says what is wrong when the simulator cannot use the lesson’s params', () => {
    expect(openLesson({ ...simulated, params: { ...simulated.params, frames: 9 } })).toEqual({
      status: 'invalid',
      problems: ['params: The number of frames must be a whole number from 1 to 6.'],
    });
  });

  test('says a question is pinned outside the steps it can predict, or onto another question', () => {
    const ask = simulated.questions[0].ask;
    for (const atStep of [0, 9]) {
      expect(openLesson({ ...simulated, questions: [{ atStep, ask }] })).toEqual({
        status: 'invalid',
        problems: ['questions.0.atStep: must be from 1 to 8'],
      });
    }
    expect(
      openLesson({ ...simulated, questions: [{ atStep: 2, ask }, { atStep: 2, ask }] }),
    ).toEqual({
      status: 'invalid',
      problems: ['questions.1.atStep: another question is already on step 2'],
    });
  });

  test('says the lesson’s own input gives too few or too many steps', () => {
    const ask = simulated.questions[0].ask;
    const of = (refs: number[]) =>
      openLesson({
        ...simulated,
        params: { ...simulated.params, refs },
        questions: [{ atStep: 1, ask }],
      });
    expect(of([1])).toEqual({
      status: 'invalid',
      problems: [
        "questions: the lesson's own input gives 4 steps with its questions; a lesson needs 6 to 14",
      ],
    });
    expect(of([1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2]).status).toBe('invalid');
    expect(of([1, 2, 3]).status).toBe('ready');
    // With no questions, the params are what is wrong.
    const params = { ...simulated.params, refs: [1] };
    expect(openLesson({ ...simulated, params, questions: [] })).toEqual({
      status: 'invalid',
      problems: ["params: the lesson's own input gives 3 steps; a lesson needs 6 to 14"],
    });
  });

  test('says a simulated lesson needs a newer app when its simulator is not built yet', () => {
    expect(openLesson({ ...simulated, simulator: 'diskScheduling' })).toEqual({ status: 'newer' });
  });

  test('says a lesson needs a newer app when one of its blocks is not built yet', () => {
    // Graph is a block type the rules know, but this app does not draw yet.
    const scene = { actors: [{ id: 'states', type: 'graph' }] };
    expect(openLesson({ ...sample, scene })).toEqual({ status: 'newer' });
  });

  test('lists what breaks the rules, with where it is', () => {
    const opened = openLesson({ ...sample, minutes: 9, title: ' ' });
    expect(opened.status).toBe('invalid');
    expect(opened.status === 'invalid' && opened.problems).toEqual([
      expect.stringMatching(/^title: /),
      expect.stringMatching(/^minutes: /),
    ]);
  });
});

describe('tryInput', () => {
  const opened = openLesson(simulated);
  if (opened.status !== 'ready') throw new Error('should open');
  const { lesson } = opened;

  test('computes the lesson again for the learner’s input, without the questions', () => {
    const tried = tryInput(lesson, { ...simulated.params, frames: 4 });
    if (!tried.ok) throw new Error('should be accepted');
    expect(tried.lesson.steps.some((step) => step.ask !== undefined)).toBe(false);
    expect(tried.lesson.scene.actors[1].label).toBe('Memory (4 frames)');
    expect(tried.lesson.steps.at(-1)?.say).toBe('Done: 5 page faults and 2 hits in 7 requests.');
    expect(tried.lesson.simulated?.params).toEqual({ ...simulated.params, frames: 4 });
    expect(tried.lesson.simulated?.lessonParams).toEqual(simulated.params);
    expect(tried.lesson.title).toBe(lesson.title);
    expect(tried.lesson.simulated?.controls).toBe(lesson.simulated?.controls);
  });

  test('gives the simulator’s messages when it cannot use the input', () => {
    expect(tryInput(lesson, { ...simulated.params, refs: [] })).toEqual({
      ok: false,
      problems: ['Add at least one page request.'],
    });
  });

  test('refuses a lesson that has no simulator', () => {
    const scripted = openLesson(sample);
    if (scripted.status !== 'ready') throw new Error('should open');
    expect(tryInput(scripted.lesson, {})).toEqual({
      ok: false,
      problems: ['This lesson has no simulator.'],
    });
  });

  test('refuses a simulator this app does not have', () => {
    const disk: PlayableLesson = {
      ...lesson,
      simulated: { ...(lesson.simulated as NonNullable<PlayableLesson['simulated']>), simulator: 'diskScheduling' },
    };
    expect(tryInput(disk, {})).toEqual({ ok: false, problems: ['This app cannot run this lesson yet.'] });
  });
});
