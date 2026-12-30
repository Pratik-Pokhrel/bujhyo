import { scheduleCpu, type CpuInput } from '@/simulators/cpuScheduling';
import { replacePages, type PagePolicy } from '@/simulators/pageReplacement';

import belady from '../../../../content/lessons/os/os-beladys-anomaly.json';
import lru from '../../../../content/lessons/os/os-page-replacement-lru.json';
import optimal from '../../../../content/lessons/os/os-page-replacement-optimal.json';
import roundRobin from '../../../../content/lessons/os/os-scheduling-round-robin.json';

/**
 * The examples of the published lessons, solved by hand. A question's answer is written in the
 * lesson, not computed, so a change to a simulator must not change these results unnoticed.
 */
type AskAt = { atStep: number; ask: { options: string[]; answer: number } };
const answers = (questions: AskAt[]) =>
  questions.map(({ atStep, ask }) => [atStep, ask.options[ask.answer]]);

test('LRU lesson: 6 faults, removing pages 4, 9 and 6', () => {
  const { frames, refs } = lru.params;
  const run = replacePages({ policy: 'lru', frames, refs });
  // Requests 7 4 9 7 6 7 4 8 7 4: the page removed at each (null: a hit or a free frame).
  expect(run.accesses.map((access) => access.evicted)).toEqual([
    null, null, null, null, 4, null, 9, 6, null, null,
  ]);
  expect(run.accesses.map((access) => access.hit)).toEqual([
    false, false, false, true, false, true, false, false, true, true,
  ]);
  // Request n is the simulator's step n, so the questions are at requests 5 and 8.
  expect(answers(lru.questions)).toEqual([[5, 'Page 4'], [8, 'Page 6']]);
  // The recap compares the policies.
  const faults = (policy: PagePolicy) => replacePages({ policy, frames, refs }).faults;
  expect([faults('lru'), faults('fifo'), faults('opt')]).toEqual([6, 7, 5]);
});

test('round robin lesson: P1 P2 P1 P3 P2 P1 P3', () => {
  const { slices, processes } = scheduleCpu(roundRobin.params as CpuInput);
  expect(slices.map(({ process, start, end }) => [process, start, end])).toEqual([
    [0, 0, 2], [1, 2, 4], [0, 4, 6], [2, 6, 8], [1, 8, 9], [0, 9, 10], [2, 10, 12],
  ]);
  // At 4, P3 arrives as P2's slice ends, and joins the queue ahead of it.
  expect(slices[1].readyAtEnd).toEqual([0, 2, 1]);
  expect(processes.map((process) => process.waiting)).toEqual([5, 5, 4]);
  expect(answers(roundRobin.questions)).toEqual([
    [1, 'It goes to the back of the queue'], [2, 'P3, the new arrival'], [5, 'At 9'],
  ]);
});

type Grid = { cells?: (number | null)[]; flash?: number[] };
type Steps = { ask?: unknown; set?: { refs?: { cursor: number } } & Record<string, unknown> }[];

test.each<[string, typeof optimal | typeof belady, string, PagePolicy, number, number]>([
  ['optimal', optimal, 'frames', 'opt', 3, 6],
  ['Belady, 3 frames', belady, 'f3', 'fifo', 3, 10],
  ['Belady, 4 frames', belady, 'f4', 'fifo', 4, 11],
])('%s lesson: every step matches the policy', (_, lesson, actor, policy, frames, faults) => {
  const refs = lesson.scene.actors[0].items as number[];
  const { accesses, faults: total } = replacePages({ policy, frames, refs });
  expect(total).toBe(faults);

  let cursor = -1;
  let shown = -1; // the last request whose result is on screen
  let cells: (number | null)[] = Array.from({ length: frames }, () => null);
  for (const step of lesson.steps as Steps) {
    cursor = step.set?.refs?.cursor ?? cursor;
    const grid = step.set?.[actor] as Grid | undefined;
    cells = grid?.cells ?? cells;
    // A question may point at a request before its result is shown.
    if (step.ask || cursor < 0) continue;
    expect(cells).toEqual(accesses[cursor].cells);
    const loaded = accesses.slice(shown + 1, cursor + 1).filter((access) => !access.hit);
    expect([...(grid?.flash ?? [])].sort()).toEqual(loaded.map(({ frame }) => frame).sort());
    shown = cursor;
  }
  expect(shown).toBe(refs.length - 1);
});

test('scripted lessons: the right answer of every question', () => {
  const chosen = (lesson: typeof optimal | typeof belady) =>
    lesson.steps.flatMap(({ ask }) => (ask ? [ask.options[ask.answer]] : []));
  expect(chosen(optimal)).toEqual(['Page 4', 'Page 2']);
  expect(chosen(belady)).toEqual(['Only 4 frames']);
});
