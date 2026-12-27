import { makePlayerReducer, startPlayer, type PlayerAction, type PlayerState } from '../player';

// The player only needs to know which steps ask a question, and how many options it has.
const ask = (...options: string[]) => ({ ask: { options } });
const steps = [{}, {}, ask('Page 7', 'Page 0', 'Page 1'), {}, {}];
const reduce = makePlayerReducer(steps);
const run = (...actions: PlayerAction[]): PlayerState => actions.reduce(reduce, startPlayer());

const next: PlayerAction = { type: 'next' };
const back: PlayerAction = { type: 'back' };
const replay: PlayerAction = { type: 'replay' };
const answer = (option: number): PlayerAction => ({ type: 'answer', option });

describe('the lesson player', () => {
  test('starts on the first step with nothing answered', () => {
    expect(startPlayer()).toEqual({ step: 0, answers: {}, finished: false, replays: 0 });
  });

  test('can start partway, with nothing answered, and a question there still blocks Next', () => {
    const atQuestion = startPlayer(2);
    expect(atQuestion).toEqual({ step: 2, answers: {}, finished: false, replays: 0 });
    expect(reduce(atQuestion, next)).toBe(atQuestion);
    expect(reduce(atQuestion, back).step).toBe(1);
  });

  test('Next moves forward one step and Back moves back one', () => {
    expect(run(next).step).toBe(1);
    expect(run(next, next, back).step).toBe(1);
  });

  test('Back on the first step changes nothing', () => {
    const start = startPlayer();
    expect(reduce(start, back)).toBe(start);
  });

  test('a question blocks Next until it is answered', () => {
    const atQuestion = run(next, next);
    expect(atQuestion.step).toBe(2);
    expect(reduce(atQuestion, next)).toBe(atQuestion);

    const answered = reduce(atQuestion, answer(1));
    expect(answered.answers).toEqual({ 2: 1 });
    expect(reduce(answered, next).step).toBe(3);
  });

  test('an answer is given once: a second answer changes nothing', () => {
    const answered = run(next, next, answer(0));
    expect(reduce(answered, answer(2))).toBe(answered);
  });

  test('an answer must be one of the options', () => {
    const atQuestion = run(next, next);
    for (const option of [-1, 3, 1.5]) {
      expect(reduce(atQuestion, answer(option))).toBe(atQuestion);
    }
  });

  test('an answer on a step without a question changes nothing', () => {
    const start = startPlayer();
    expect(reduce(start, answer(0))).toBe(start);
  });

  test('going back keeps the answers, so an answered question no longer blocks', () => {
    const returned = run(next, next, answer(2), next, back);
    expect(returned.step).toBe(2);
    expect(returned.answers).toEqual({ 2: 2 });
    expect(reduce(returned, next).step).toBe(3);
  });

  test('Next on the last step finishes the lesson', () => {
    const atLast = run(next, next, answer(0), next, next);
    expect(atLast).toMatchObject({ step: 4, finished: false });
    expect(reduce(atLast, next)).toMatchObject({ step: 4, finished: true });
  });

  test('Next after finishing changes nothing, and Back returns to the last step', () => {
    const finished = run(next, next, answer(0), next, next, next);
    expect(reduce(finished, next)).toBe(finished);
    expect(reduce(finished, back)).toMatchObject({ step: 4, finished: false });
  });

  test('an answer after finishing changes nothing', () => {
    const finished = run(next, next, answer(0), next, next, next);
    expect(reduce(finished, answer(0))).toBe(finished);
  });

  test('Replay keeps the step and counts, so the screen can play the step again', () => {
    const replayed = run(next, replay, replay);
    expect(replayed).toMatchObject({ step: 1, replays: 2, finished: false });
  });

  test('never changes the state it is given', () => {
    const atQuestion = Object.freeze(run(next, next));
    expect(() => [next, back, replay, answer(1)].forEach((action) => reduce(atQuestion, action))).not.toThrow();
    expect(atQuestion).toEqual({ step: 2, answers: {}, finished: false, replays: 0 });
  });

  test('a lesson without steps finishes on the first Next', () => {
    expect(makePlayerReducer([])(startPlayer(), next).finished).toBe(true);
  });
});
