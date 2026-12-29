import type { SceneActor } from '../../player/scene';
import { checkScene } from '../../schema/block-fields';
import { Lesson, MAX_STEPS, Step } from '../../schema/lesson';
import {
  MAX_ARRIVAL,
  MAX_BURST,
  MAX_PROCESSES,
  MAX_QUANTUM,
  MAX_SLICES,
  readCpuParams,
  scheduleCpu,
  simulateCpuScheduling,
  type CpuInput,
  type CpuPolicy,
  type Slice,
} from '../cpuScheduling';

/** The slices of a schedule as "P1 0-4", or "idle 9-10". */
const chart = (input: CpuInput) =>
  scheduleCpu(input).slices.map(
    ({ process, start, end }) => `${process === null ? 'idle' : `P${process + 1}`} ${start}-${end}`,
  );

const results = (input: CpuInput) => {
  const { processes, averageWaiting, averageTurnaround } = scheduleCpu(input);
  return {
    finish: processes.map((p) => p.finish),
    waiting: processes.map((p) => p.waiting),
    turnaround: processes.map((p) => p.turnaround),
    averageWaiting,
    averageTurnaround,
  };
};

/** The caption rule: at most two sentences, 30 words (every spaced token counts) and 170 characters. */
const expectCaptionsToFit = (steps: { say: string }[]) => {
  for (const { say } of steps) {
    const sentences = say.match(/[.!?](?=\s|$)/g)?.length ?? 0;
    const words = say.split(/\s+/).filter(Boolean).length;
    if (sentences > 2 || words > 30 || say.length > 170) {
      throw new Error(`${sentences} sentences, ${words} words, ${say.length} characters: ${say}`);
    }
  }
};

/** The simulator's output as a whole lesson file, so the lesson rules can check it. */
const asLesson = (actors: SceneActor[], steps: unknown[]) => ({
  id: 'os-cpu-check',
  schema: 1,
  version: 1,
  minEngine: 3,
  status: 'draft',
  kind: 'scripted',
  course: 'os',
  title: 'CPU check',
  summary: 'The simulator output, checked as a scripted lesson.',
  minutes: 3,
  scene: { actors },
  steps,
  mistake: 'Not a lesson.',
  recap: ['Not a lesson.'],
});

const simulated = (params: Record<string, unknown>) => {
  const result = simulateCpuScheduling(params);
  if (!result.ok) throw new Error(`expected a lesson, got: ${result.problems.join('; ')}`);
  return result;
};

describe('the three examples solved by hand', () => {
  // Turnaround = finish - arrival (OSTEP, Eq. 7.1 (section 7.2)); waiting = turnaround - burst, the time spent
  // in the ready queue (Silberschatz, 10th ed., ch. 5 slides, "Scheduling Criteria", slide 5.10).
  test('A: first come, first served, with a tie and an idle gap', () => {
    const input: CpuInput = { policy: 'fcfs', arrivals: [0, 1, 1, 10], bursts: [4, 3, 2, 2] };
    expect(chart(input)).toEqual(['P1 0-4', 'P2 4-7', 'P3 7-9', 'idle 9-10', 'P4 10-12']);
    expect(results(input)).toEqual({
      finish: [4, 7, 9, 12],
      waiting: [0, 3, 6, 0],
      turnaround: [4, 6, 8, 2],
      averageWaiting: 2.25,
      averageTurnaround: 5,
    });
  });

  test('B: shortest job first (non-preemptive), with a tie on burst', () => {
    const input: CpuInput = { policy: 'sjf', arrivals: [0, 1, 2, 3], bursts: [6, 4, 2, 4] };
    expect(chart(input)).toEqual(['P1 0-6', 'P3 6-8', 'P2 8-12', 'P4 12-16']);
    expect(results(input)).toEqual({
      finish: [6, 12, 8, 16],
      waiting: [0, 7, 4, 9],
      turnaround: [6, 11, 6, 13],
      averageWaiting: 5,
      averageTurnaround: 9,
    });
  });

  test('C: round robin, time slice 2, with an arrival as a slice ends', () => {
    const input: CpuInput = { policy: 'rr', arrivals: [0, 1, 2, 4], bursts: [5, 3, 1, 2], quantum: 2 };
    expect(chart(input)).toEqual([
      'P1 0-2',
      'P2 2-4',
      'P3 4-5',
      'P1 5-7',
      'P4 7-9',
      'P2 9-10',
      'P1 10-11',
    ]);
    expect(results(input)).toEqual({
      finish: [11, 10, 5, 9],
      waiting: [6, 6, 2, 3],
      turnaround: [11, 9, 3, 5],
      averageWaiting: 4.25,
      averageTurnaround: 7,
    });
  });
});

describe('worked examples from the sources the hand-solved ones were checked against', () => {
  test('Silberschatz, first come, first served: average waiting time 17', () => {
    const input: CpuInput = { policy: 'fcfs', arrivals: [0, 0, 0], bursts: [24, 3, 3] };
    expect(chart(input)).toEqual(['P1 0-24', 'P2 24-27', 'P3 27-30']);
    expect(results(input).waiting).toEqual([0, 24, 27]);
    expect(results(input).averageWaiting).toBe(17);
  });

  test('Silberschatz, shortest job first: average waiting time 7', () => {
    const input: CpuInput = { policy: 'sjf', arrivals: [0, 0, 0, 0], bursts: [6, 8, 7, 3] };
    expect(chart(input)).toEqual(['P4 0-3', 'P1 3-9', 'P3 9-16', 'P2 16-24']);
    expect(results(input).waiting).toEqual([3, 16, 9, 0]);
    expect(results(input).averageWaiting).toBe(7);
  });

  test('Silberschatz, round robin with a time slice of 4', () => {
    const input: CpuInput = { policy: 'rr', arrivals: [0, 0, 0], bursts: [24, 3, 3], quantum: 4 };
    expect(chart(input)).toEqual([
      'P1 0-4',
      'P2 4-7',
      'P3 7-10',
      'P1 10-14',
      'P1 14-18',
      'P1 18-22',
      'P1 22-26',
      'P1 26-30',
    ]);
    expect(results(input).waiting).toEqual([6, 4, 7]);
    expect(results(input).averageWaiting).toBeCloseTo(17 / 3, 10);
  });

  test('Cambridge, shortest job first with arrivals: waiting 0, 6, 3, 7', () => {
    // At 8, P2 and P4 both need 4; first come, first served breaks the tie.
    const input: CpuInput = { policy: 'sjf', arrivals: [0, 2, 4, 5], bursts: [7, 4, 1, 4] };
    expect(chart(input)).toEqual(['P1 0-7', 'P3 7-8', 'P2 8-12', 'P4 12-16']);
    expect(results(input).waiting).toEqual([0, 6, 3, 7]);
    expect(results(input).averageWaiting).toBe(4);
  });

  test('AlgoMaster, round robin with a time slice of 3 (P4 arrives as a slice ends)', () => {
    // https://algomaster.io/learn/operating-systems/round-robin
    const input: CpuInput = { policy: 'rr', arrivals: [0, 1, 2, 3], bursts: [8, 4, 2, 1], quantum: 3 };
    expect(chart(input)).toEqual(['P1 0-3', 'P2 3-6', 'P3 6-8', 'P4 8-9', 'P1 9-12', 'P2 12-13', 'P1 13-15']);
    expect(results(input).turnaround).toEqual([15, 12, 6, 6]);
    expect(results(input).waiting).toEqual([7, 8, 4, 5]);
  });

  test('AlgoMaster, round robin with a time slice of 1: too long to play, so scheduled only', () => {
    // https://algomaster.io/learn/operating-systems/round-robin
    const input: CpuInput = { policy: 'rr', arrivals: [0, 1, 2, 3], bursts: [8, 4, 2, 1], quantum: 1 };
    expect(chart(input)).toEqual([
      'P1 0-1',
      'P2 1-2',
      'P1 2-3',
      'P3 3-4',
      'P2 4-5',
      'P4 5-6',
      'P1 6-7',
      'P3 7-8',
      'P2 8-9',
      'P1 9-10',
      'P2 10-11',
      'P1 11-12',
      'P1 12-13',
      'P1 13-14',
      'P1 14-15',
    ]);
    expect(results(input)).toEqual({
      finish: [15, 11, 8, 6],
      waiting: [7, 6, 4, 2],
      turnaround: [15, 10, 6, 3],
      averageWaiting: 4.75,
      averageTurnaround: 8.5,
    });
    const refused = simulateCpuScheduling(input);
    expect(refused.ok ? '' : refused.problems[0]).toContain('needs 15 steps');
  });

  test('Illinois, round robin with a time slice of 2: average waiting 9.33, turnaround 16', () => {
    // https://courses.grainger.illinois.edu/cs241/sp2017/scheduler_example3.html
    // The source's chart, one digit per time unit: 00110022110022110011 (P0 is P1 here). No
    // process arrives as a slice ends, so this says nothing about that rule: AlgoMaster's does.
    const input: CpuInput = { policy: 'rr', arrivals: [0, 1, 3], bursts: [8, 8, 4], quantum: 2 };
    const units = scheduleCpu(input).slices.flatMap(({ process, start, end }) =>
      Array.from({ length: end - start }, () => String(process)),
    );
    expect(units.join('')).toBe('00110022110022110011');
    expect(results(input).waiting).toEqual([10, 11, 7]);
    expect(results(input).averageWaiting).toBeCloseTo(28 / 3, 10);
    expect(results(input).averageTurnaround).toBe(16);
  });
});

describe('edge cases and tie rules', () => {
  test.each(['fcfs', 'sjf', 'rr'] as const)('one process (%s), arriving after 0', (policy) => {
    const input: CpuInput = { policy, arrivals: [3], bursts: [5], quantum: 2 };
    const expected = policy === 'rr' ? ['idle 0-3', 'P1 3-5', 'P1 5-7', 'P1 7-8'] : ['idle 0-3', 'P1 3-8'];
    expect(chart(input)).toEqual(expected);
    expect(results(input)).toMatchObject({ finish: [8], waiting: [0], turnaround: [5] });
  });

  test('first come, first served: equal arrivals go by the lower number, in any listed order', () => {
    expect(chart({ policy: 'fcfs', arrivals: [0, 0], bursts: [3, 2] })).toEqual(['P1 0-3', 'P2 3-5']);
    expect(chart({ policy: 'fcfs', arrivals: [2, 0, 0], bursts: [1, 1, 1] })).toEqual([
      'P2 0-1',
      'P3 1-2',
      'P1 2-3',
    ]);
  });

  test('shortest job first: an equal burst goes to the earlier arrival, then the lower number', () => {
    // At 4, P2 (arrived 2) and P3 (arrived 1) both need 2: P3 arrived earlier.
    expect(chart({ policy: 'sjf', arrivals: [0, 2, 1], bursts: [4, 2, 2] })).toEqual([
      'P1 0-4',
      'P3 4-6',
      'P2 6-8',
    ]);
    expect(chart({ policy: 'sjf', arrivals: [0, 0], bursts: [2, 2] })).toEqual(['P1 0-2', 'P2 2-4']);
  });

  test('shortest job first does not preempt: a shorter arrival waits', () => {
    expect(chart({ policy: 'sjf', arrivals: [0, 1], bursts: [5, 1] })).toEqual(['P1 0-5', 'P2 5-6']);
  });

  test('round robin: a process arriving as a slice ends joins ahead of the preempted one', () => {
    expect(chart({ policy: 'rr', arrivals: [0, 2], bursts: [3, 1], quantum: 2 })).toEqual([
      'P1 0-2',
      'P2 2-3',
      'P1 3-4',
    ]);
  });

  test('round robin: a slice shorter than the time slice ends when the burst does', () => {
    expect(chart({ policy: 'rr', arrivals: [0, 0], bursts: [1, 3], quantum: 4 })).toEqual(['P1 0-1', 'P2 1-4']);
  });

  test('round robin: the CPU waits for a process that arrives after the queue empties', () => {
    expect(chart({ policy: 'rr', arrivals: [0, 6], bursts: [2, 2], quantum: 2 })).toEqual([
      'P1 0-2',
      'idle 2-6',
      'P2 6-8',
    ]);
  });
});

describe('reading the params', () => {
  test('accepts a valid input and ignores the time slice when the policy does not use it', () => {
    expect(readCpuParams({ policy: 'fcfs', arrivals: [0, 1], bursts: [2, 3] })).toEqual({
      ok: true,
      input: { policy: 'fcfs', arrivals: [0, 1], bursts: [2, 3] },
    });
    expect(readCpuParams({ policy: 'sjf', arrivals: [0], bursts: [2], quantum: 'x' })).toEqual({
      ok: true,
      input: { policy: 'sjf', arrivals: [0], bursts: [2] },
    });
    expect(readCpuParams({ policy: 'rr', arrivals: [0], bursts: [2], quantum: 3 })).toEqual({
      ok: true,
      input: { policy: 'rr', arrivals: [0], bursts: [2], quantum: 3 },
    });
  });

  test('a list with a hole in it is refused, not scheduled', () => {
    // The holes in these two lists are deliberate.
    expect(readCpuParams({ policy: 'fcfs', arrivals: [0, , 2], bursts: [1, 1, 1] })).toEqual({
      ok: false,
      problems: [`P2's arrival time must be a whole number from 0 to ${MAX_ARRIVAL}.`],
    });
    expect(readCpuParams({ policy: 'rr', arrivals: [0, 1, 2], bursts: [1, , 1], quantum: 2 })).toEqual({
      ok: false,
      problems: [`P2's burst time must be a whole number from 1 to ${MAX_BURST}.`],
    });
  });

  test('an empty list asks for a process', () => {
    expect(readCpuParams({ policy: 'fcfs', arrivals: [], bursts: [] })).toEqual({
      ok: false,
      problems: ['Add at least one process.'],
    });
  });

  test('explains each broken value in words, without throwing', () => {
    const problems = (params: Record<string, unknown>) => {
      const read = readCpuParams(params);
      return read.ok ? [] : read.problems;
    };
    expect(problems({ policy: 'lottery', arrivals: [0], bursts: [1] })).toEqual([
      'Choose a policy: first come, first served, shortest job first or round robin.',
    ]);
    expect(problems({ policy: 'fcfs', arrivals: 3, bursts: [1] })).toEqual([
      'Arrival times must be a list of numbers.',
    ]);
    expect(problems({ policy: 'fcfs', arrivals: [0, 1], bursts: [1] })).toEqual([
      'Each process needs an arrival time and a burst time: there are 2 arrival times and 1 burst time.',
    ]);
    expect(problems({ policy: 'fcfs', arrivals: Array(MAX_PROCESSES + 1).fill(0), bursts: Array(MAX_PROCESSES + 1).fill(1) })).toEqual([
      `Use at most ${MAX_PROCESSES} processes.`,
    ]);
    expect(problems({ policy: 'fcfs', arrivals: [-1, 1.5, MAX_ARRIVAL + 1], bursts: [0, MAX_BURST + 1, '2'] })).toEqual([
      `P1's arrival time must be a whole number from 0 to ${MAX_ARRIVAL}.`,
      `P2's arrival time must be a whole number from 0 to ${MAX_ARRIVAL}.`,
      `P3's arrival time must be a whole number from 0 to ${MAX_ARRIVAL}.`,
      `P1's burst time must be a whole number from 1 to ${MAX_BURST}.`,
      `P2's burst time must be a whole number from 1 to ${MAX_BURST}.`,
      `P3's burst time must be a whole number from 1 to ${MAX_BURST}.`,
    ]);
    for (const quantum of [undefined, 0, MAX_QUANTUM + 1, 2.5, Number.NaN]) {
      expect(problems({ policy: 'rr', arrivals: [0], bursts: [1], quantum })).toEqual([
        `The time slice must be a whole number from 1 to ${MAX_QUANTUM}.`,
      ]);
    }
  });

  test('an input too long to play is refused with a message', () => {
    const result = simulateCpuScheduling({ policy: 'rr', arrivals: [0, 0, 0], bursts: [10, 10, 10], quantum: 1 });
    expect(result).toEqual({
      ok: false,
      problems: [
        `This input needs 30 steps on the chart, and a lesson shows at most ${MAX_SLICES}. Try fewer processes, shorter bursts or a longer time slice, or more than one of these.`,
      ],
    });
  });

  test('a chart of 12 slices plays, and one of 13 is refused', () => {
    const twelve = simulated({ policy: 'rr', arrivals: [0, 0], bursts: [6, 6], quantum: 1 });
    expect(twelve.schedule.slices).toHaveLength(12);
    expect(twelve.steps).toHaveLength(MAX_STEPS);
    expect(simulateCpuScheduling({ policy: 'rr', arrivals: [0, 0], bursts: [7, 6], quantum: 1 })).toEqual({
      ok: false,
      problems: [
        'This input needs 13 steps on the chart, and a lesson shows at most 12. Try fewer processes, shorter bursts or a longer time slice, or more than one of these.',
      ],
    });
  });

  test.each([
    ['fcfs', 'no idle gap', [0, 0, 0, 0, 0, 0], [1, 1, 1, 1, 1, 10], undefined, 'longer bursts'],
    ['sjf', 'no idle gap', [0, 0, 0, 0, 0, 0], [1, 1, 1, 10, 10, 10], undefined, 'longer bursts'],
    // A shorter idle gap is never suggested: with [3, 1, 2, 2] and [2, 1] below, none would help.
    ['fcfs', 'an idle gap', [0, 0, 0, 0, 0, 20], [1, 1, 1, 1, 1, 10], undefined, 'longer bursts'],
    ['sjf', 'an idle gap', [3, 1, 2, 2], [1, 7, 7, 1], undefined, 'longer bursts'],
    ['rr', 'no idle gap', [0, 0, 0], [9, 9, 9], 8, 'a longer time slice'],
    ['rr', 'an idle gap', [2, 1], [7, 10], 3, 'a longer time slice'],
    ['rr', 'a long idle gap', [0, 20], [5, 5], 1, 'a longer time slice'],
    ['rr', 'refused at 9, plays at the longest slice', [9, 4], [1, 10], 9, 'a longer time slice'],
    // These stay too crowded with the longest time slice, so a longer one is not advised.
    ['rr', 'the longest slice already', [0, 0, 0, 0, 0, 20], [1, 1, 1, 1, 1, 10], 10, 'fewer processes'],
    ['rr', 'short bursts before a long one', [0, 0, 0, 0, 0, 0], [1, 1, 1, 1, 1, 10], 5, 'fewer processes'],
    ['rr', 'two long bursts cut up', [0, 0, 0, 0, 0], [5, 1, 1, 7, 10], 5, 'fewer processes'],
    ['rr', 'no slice from 3 to 10 plays', [0, 0, 0, 0, 0], [2, 1, 5, 9, 8], 3, 'fewer processes'],
    // P1 alone is still too crowded here, so the search has to go on to other sets.
    ['rr', 'a smaller set without P1 plays', [13, 11, 15, 0], [3, 1, 3, 3], 1, 'fewer processes'],
    ['rr', 'only P1 alone plays', [5, 7], [1, 8], 1, 'fewer processes'],
    ['rr', 'only P2 alone plays', [7, 5], [8, 1], 1, 'fewer processes'],
    // No smaller set of these processes plays at the same time slice either.
    ['rr', 'two late processes', [20, 16], [2, 2], 1, 'fewer processes and a longer time slice'],
    ['rr', 'three late processes', [20, 20, 20], [2, 2, 6], 1, 'fewer processes and a longer time slice'],
    ['rr', 'a late pair', [12, 20], [6, 2], 1, 'fewer processes and a longer time slice'],
  ])('a chart too crowded for a small phone (%s, %s) says what to change', (policy, _, arrivals, bursts, quantum, advice) => {
    expect(simulateCpuScheduling({ policy, arrivals, bursts, quantum })).toEqual({
      ok: false,
      problems: [`This input makes the CPU chart too crowded to read on a small phone. Try ${advice}.`],
    });
  });

  test('one process at the longest time slice always plays, whatever its arrival and burst', () => {
    const refused: string[] = [];
    for (let arrival = 0; arrival <= MAX_ARRIVAL; arrival += 1) {
      for (let burst = 1; burst <= MAX_BURST; burst += 1) {
        const params = { policy: 'rr', arrivals: [arrival], bursts: [burst], quantum: MAX_QUANTUM };
        if (!simulateCpuScheduling(params).ok) refused.push(`${arrival}, ${burst}`);
      }
    }
    expect(refused).toEqual([]);
  });

  test('a too long input that no single change fixes is told it may take more than one', () => {
    expect(simulateCpuScheduling({ policy: 'rr', arrivals: [11, 19, 16], bursts: [5, 4, 2], quantum: 1 })).toEqual({
      ok: false,
      problems: [
        'This input needs 13 steps on the chart, and a lesson shows at most 12. Try fewer processes, shorter bursts or a longer time slice, or more than one of these.',
      ],
    });
  });

  test.each([
    [[0, 0, 0], [9, 9, 9], 8],
    [[0, 20], [5, 5], 1],
  ])('the advised longer time slice does play (arrivals %j, bursts %j)', (arrivals, bursts, quantum) => {
    const params = { policy: 'rr', arrivals, bursts, quantum };
    const refused = simulateCpuScheduling(params);
    expect(refused.ok ? '' : refused.problems[0]).toContain('a longer time slice');
    expect(simulateCpuScheduling({ ...params, quantum: MAX_QUANTUM }).ok).toBe(true);
  });

  test('a broken input gives the reading problems, not a lesson', () => {
    expect(simulateCpuScheduling({})).toEqual({
      ok: false,
      problems: [
        'Choose a policy: first come, first served, shortest job first or round robin.',
        'Arrival times must be a list of numbers.',
        'Burst times must be a list of numbers.',
      ],
    });
  });
});

describe('the steps it plays', () => {
  const A = { policy: 'fcfs', arrivals: [0, 1, 1, 10], bursts: [4, 3, 2, 2] };
  const B = { policy: 'sjf', arrivals: [0, 1, 2, 3], bursts: [6, 4, 2, 4] };
  const C = { policy: 'rr', arrivals: [0, 1, 2, 4], bursts: [5, 3, 1, 2], quantum: 2 };

  test('one step to start, one per slice on the chart, and one with the averages', () => {
    expect(simulated(A).steps).toHaveLength(7);
    expect(simulated(B).steps).toHaveLength(6);
    expect(simulated(C).steps).toHaveLength(9);
  });

  test('the captions of example A state the rule, the tie and the idle gap', () => {
    expect(simulated(A).steps.map((step) => step.say)).toEqual([
      'First come, first served: of the processes that have arrived, the earliest runs first, to the end. Equal arrivals go by the lower number.',
      'At 0, P1 runs as the only process ready. It finishes at 4.',
      'At 4, P2 runs: it arrived at 1 with P3, and has the lower number. It finishes at 7.',
      'At 7, P3 runs as the only process ready. It finishes at 9.',
      'No process is ready, so the CPU is idle until P4 arrives at 10.',
      'At 10, P4 runs as the only process ready. It finishes at 12.',
      'All done. Average waiting time: 2.25; average turnaround time: 5.',
    ]);
  });

  test('the captions of example B name the shortest burst and the tie', () => {
    const says = simulated(B).steps.map((step) => step.say);
    expect(says[0]).toBe(
      'Shortest job first: of the processes that have arrived, the shortest burst runs first, to the end. Ties go to the earlier arrival, then the lower number.',
    );
    expect(says.slice(1, 5)).toEqual([
      'At 0, P1 runs as the only process ready. It finishes at 6.',
      'At 6, P3 runs: its burst of 2 is the shortest of those ready. It finishes at 8.',
      'At 8, P2 runs: its burst of 4 ties with P4, and it arrived earlier. It finishes at 12.',
      'At 12, P4 runs as the only process ready. It finishes at 16.',
    ]);
  });

  test('the captions of example C follow the queue', () => {
    expect(simulated(C).steps.map((step) => step.say)).toEqual([
      "Round robin: the front process runs at most one time slice (2); if unfinished, it rejoins the queue's back. Arrivals by then join ahead; equal arrivals by lower number.",
      'At 0, P1 runs as the only process ready. It runs 2 and goes to the back with 3 left.',
      'At 2, P2 is at the front of the queue. It runs 2 and goes to the back with 1 left.',
      'At 4, P3 is at the front of the queue. It runs 1 and finishes at 5.',
      'At 5, P1 is at the front of the queue. It runs 2 and goes to the back with 1 left.',
      'At 7, P4 is at the front of the queue. It runs 2 and finishes at 9.',
      'At 9, P2 is at the front of the queue. It runs 1 and finishes at 10.',
      'At 10, P1 runs as the only process ready. It runs 1 and finishes at 11.',
      'All done. Average waiting time: 4.25; average turnaround time: 7.',
    ]);
  });

  const footnotes = (params: Record<string, unknown>) =>
    simulated(params)
      .steps.slice(1, -1)
      .map((step) => step.set?.cpu?.footnote);

  test('the chart footnote shows who is waiting when each slice ends', () => {
    expect(footnotes(B)).toEqual(['Ready at 6: P2, P3, P4', 'Ready at 8: P2, P4', 'Ready at 12: P4', 'Ready at 16: none']);
    expect(footnotes(C)).toEqual([
      'Queue at 2: P2, P3, P1',
      'Queue at 4: P3, P1, P4, P2',
      'Queue at 5: P1, P4, P2',
      'Queue at 7: P4, P2, P1',
      'Queue at 9: P2, P1',
      'Queue at 10: P1',
      'Queue at 11: empty',
    ]);
  });

  test('a row is tagged as running until its process is done', () => {
    const tags = simulated(C)
      .steps.slice(1, -1)
      .map((step) => step.set?.processes?.rowTag);
    expect(tags).toEqual([
      { 0: 'running' },
      { 1: 'running' },
      { 2: 'done' },
      { 0: 'running' },
      { 3: 'done' },
      { 1: 'done' },
      { 0: 'done' },
    ]);
  });

  // Each reason for a first come or shortest job choice, with the step it is on.
  test.each([
    [
      'fcfs: tied with several',
      { policy: 'fcfs', arrivals: [0, 0, 0], bursts: [7, 3, 1] },
      1,
      'At 0, P1 runs: it arrived at 0 with P2 and P3, and has the lowest number. It finishes at 7.',
    ],
    [
      'fcfs: first of those ready, after an earlier process finished',
      { policy: 'fcfs', arrivals: [0, 1, 2], bursts: [4, 1, 1] },
      2,
      'At 4, P2 runs: it arrived first of those ready, at 1. It finishes at 5.',
    ],
    [
      'sjf: the shortest by only 1',
      { policy: 'sjf', arrivals: [0, 0], bursts: [2, 3] },
      1,
      'At 0, P1 runs: its burst of 2 is the shortest of those ready. It finishes at 2.',
    ],
    [
      'sjf: tied with one that arrived at the same time',
      { policy: 'sjf', arrivals: [0, 0], bursts: [2, 2] },
      1,
      'At 0, P1 runs: its burst of 2 ties with P2, and it has the lower number. It finishes at 2.',
    ],
    [
      'sjf: tied with several that arrived at the same time',
      { policy: 'sjf', arrivals: [0, 0, 0], bursts: [2, 2, 2] },
      1,
      'At 0, P1 runs: its burst of 2 ties with P2 and P3, and it has the lowest number. It finishes at 2.',
    ],
    [
      'sjf: tied only with later arrivals',
      { policy: 'sjf', arrivals: [0, 1, 2, 2], bursts: [8, 2, 2, 2] },
      2,
      'At 8, P2 runs: its burst of 2 ties with P3 and P4, and it arrived earlier. It finishes at 10.',
    ],
    [
      'sjf: mixed tie, P2 later and P4 at the same time',
      { policy: 'sjf', arrivals: [0, 3, 1, 1], bursts: [5, 2, 2, 2] },
      2,
      'At 5, P3 runs: its burst of 2 ties; it arrived before P2 and has a lower number than P4. It finishes at 7.',
    ],
    [
      'sjf: mixed tie, P1 later and P3 at the same time',
      { policy: 'sjf', arrivals: [2, 1, 1, 0], bursts: [3, 3, 3, 4] },
      2,
      'At 4, P2 runs: its burst of 3 ties; it arrived before P1 and has a lower number than P3. It finishes at 7.',
    ],
    // A process that is not tied is waiting too, so it must not be named or counted.
    [
      'sjf: tied at the same time, a longer burst also waiting',
      { policy: 'sjf', arrivals: [0, 1, 0, 0], bursts: [3, 2, 2, 2] },
      1,
      'At 0, P3 runs: its burst of 2 ties with P4, and it has the lower number. It finishes at 2.',
    ],
    [
      'sjf: tied with a later arrival, a longer burst also waiting',
      { policy: 'sjf', arrivals: [0, 1, 0, 0], bursts: [3, 2, 2, 2] },
      2,
      'At 2, P4 runs: its burst of 2 ties with P2, and it arrived earlier. It finishes at 4.',
    ],
    [
      'sjf: tied at the same time, a later and longer burst also waiting',
      { policy: 'sjf', arrivals: [1, 0, 0, 0], bursts: [3, 2, 2, 2] },
      2,
      'At 2, P3 runs: its burst of 2 ties with P4, and it has the lower number. It finishes at 4.',
    ],
    [
      'sjf: mixed tie with one later and two at the same time',
      { policy: 'sjf', arrivals: [1, 0, 0, 0, 0], bursts: [2, 2, 2, 2, 2] },
      2,
      'At 2, P3 runs: its burst of 2 ties; it arrived before P1 and has the lowest number of P3, P4 and P5. It finishes at 4.',
    ],
  ])('the reason given is true (%s)', (_, params, step, say) => {
    expect(simulated(params).steps[step].say).toBe(say);
  });

  test('the idle caption names every process that arrives next', () => {
    expect(simulated({ policy: 'fcfs', arrivals: [0, 5, 5], bursts: [2, 1, 1] }).steps[2].say).toBe(
      'No process is ready, so the CPU is idle until P2 and P3 arrive at 5.',
    );
    // P3 arrives later, at 9, so it is not named.
    expect(simulated({ policy: 'fcfs', arrivals: [0, 5, 9], bursts: [2, 1, 1] }).steps[2].say).toBe(
      'No process is ready, so the CPU is idle until P2 arrives at 5.',
    );
  });

  test('averages are shown with at most two decimals', () => {
    const { steps } = simulated({ policy: 'fcfs', arrivals: [0, 0, 0], bursts: [7, 3, 1] });
    expect(steps[steps.length - 1].say).toBe('All done. Average waiting time: 5.67; average turnaround time: 9.33.');
  });

  test('a process that is alone when its slice ends runs again', () => {
    const says = simulated({ policy: 'rr', arrivals: [0], bursts: [3], quantum: 2 }).steps.map((step) => step.say);
    expect(says[2]).toBe('At 2, no other process is ready, so P1 runs again. It runs 1 and finishes at 3.');
  });

  test('the first round robin caption gives the time slice of the input', () => {
    expect(simulated({ policy: 'rr', arrivals: [0], bursts: [5], quantum: 10 }).steps[0].say).toBe(
      "Round robin: the front process runs at most one time slice (10); if unfinished, it rejoins the queue's back. Arrivals by then join ahead; equal arrivals by lower number.",
    );
  });

  test('a process alone in the queue is not said to go to the back', () => {
    const says = simulated({ policy: 'rr', arrivals: [0], bursts: [5], quantum: 2 }).steps.map((step) => step.say);
    expect(says.slice(1, 4)).toEqual([
      'At 0, P1 runs as the only process ready. It runs 2, with 3 left.',
      'At 2, no other process is ready, so P1 runs again. It runs 2, with 1 left.',
      'At 4, no other process is ready, so P1 runs again. It runs 1 and finishes at 5.',
    ]);
  });

  test('the chart, the table and the queue at the end of example C', () => {
    const { actors, steps } = simulated(C);
    expect(actors).toEqual([
      {
        id: 'processes',
        type: 'table',
        label: 'Processes',
        cols: ['Process', 'Arrival', 'Burst', 'Left', 'Finish', 'Waiting'],
        rows: [
          ['P1', 0, 5, 5, null, null],
          ['P2', 1, 3, 3, null, null],
          ['P3', 2, 1, 1, null, null],
          ['P4', 4, 2, 2, null, null],
        ],
        footnote: 'Burst = CPU time needed; Turnaround = Finish − Arrival; Waiting = Turnaround − Burst',
      },
      { id: 'cpu', type: 'timeline', label: 'CPU', axis: [0, 11], lanes: ['CPU'], bars: [] },
    ]);
    // Step 2: P2 runs from 2 to 4; P4 arrives at 4 and joins the queue ahead of P2.
    expect(steps[2].set).toEqual({
      processes: {
        rows: [
          ['P1', 0, 5, 3, null, null],
          ['P2', 1, 3, 1, null, null],
          ['P3', 2, 1, 1, null, null],
          ['P4', 4, 2, 2, null, null],
        ],
        flash: [[1, 3]],
        hlRows: [1],
        rowTag: { 1: 'running' },
      },
      cpu: {
        bars: [
          { lane: 'CPU', start: 0, end: 2, text: 'P1' },
          { lane: 'CPU', start: 2, end: 4, text: 'P2' },
        ],
        flash: [1],
        footnote: 'Queue at 4: P3, P1, P4, P2',
      },
    });
    expect(steps[8].set).toEqual({
      processes: {
        hl: [
          [0, 5],
          [1, 5],
          [2, 5],
          [3, 5],
        ],
      },
    });
  });

  test('an idle gap is a faint bar, and a finished process fills its row', () => {
    const { steps } = simulated(A);
    expect(steps[3].set?.processes).toEqual({
      rows: [
        ['P1', 0, 4, 0, 4, 0],
        ['P2', 1, 3, 0, 7, 3],
        ['P3', 1, 2, 0, 9, 6],
        ['P4', 10, 2, 2, null, null],
      ],
      flash: [
        [2, 3],
        [2, 4],
        [2, 5],
      ],
      hlRows: [2],
      rowTag: { 2: 'done' },
    });
    expect(steps[4].set).toEqual({
      cpu: {
        bars: [
          { lane: 'CPU', start: 0, end: 4, text: 'P1' },
          { lane: 'CPU', start: 4, end: 7, text: 'P2' },
          { lane: 'CPU', start: 7, end: 9, text: 'P3' },
          { lane: 'CPU', start: 9, end: 10, text: 'idle', style: 'faint' },
        ],
        flash: [3],
        footnote: 'Ready at 10: P4',
      },
    });
  });

  test('the same params give the same steps, and the params are not changed', () => {
    const params = { policy: 'rr', arrivals: [0, 1, 2, 4], bursts: [5, 3, 1, 2], quantum: 2 };
    const copy = structuredClone(params);
    expect(simulateCpuScheduling(params)).toEqual(simulateCpuScheduling(copy));
    expect(params).toEqual(copy);
  });

  // Six processes: the longest tie lists, and many arriving at once.
  test.each([
    ['fcfs, all tied', { policy: 'fcfs', arrivals: [0, 0, 0, 0, 0, 0], bursts: [2, 2, 2, 2, 2, 2] }],
    ['sjf, all tied', { policy: 'sjf', arrivals: [0, 0, 0, 0, 0, 0], bursts: [2, 2, 2, 2, 2, 2] }],
    ['sjf, four later ties', { policy: 'sjf', arrivals: [0, 1, 2, 2, 2, 2], bursts: [8, 2, 2, 2, 2, 2] }],
    ['sjf, mixed ties', { policy: 'sjf', arrivals: [0, 1, 1, 1, 2, 2], bursts: [8, 2, 2, 2, 2, 2] }],
    ['rr, five arrive as a slice ends', { policy: 'rr', arrivals: [0, 4, 4, 4, 4, 4], bursts: [9, 1, 1, 1, 1, 1], quantum: 2 }],
    ['rr, the longest time slice', { policy: 'rr', arrivals: [20, 20, 20, 20, 20, 20], bursts: [10, 10, 10, 10, 10, 10], quantum: 10 }],
    ['fcfs, five arrive after an idle gap', { policy: 'fcfs', arrivals: [0, 20, 20, 20, 20, 20], bursts: [10, 10, 10, 10, 10, 10] }],
  ])('the captions of a crowded queue fit the caption rule (%s)', (_, params) => {
    const { actors, steps } = simulated(params);
    expectCaptionsToFit(steps);
    expect(checkScene(actors, steps)).toEqual([]);
    expect(Lesson.safeParse(asLesson(actors, steps)).success).toBe(true);
  });

  test('the longest mixed tie names each process once', () => {
    const { steps } = simulated({ policy: 'sjf', arrivals: [0, 1, 1, 1, 2, 2], bursts: [8, 2, 2, 2, 2, 2] });
    expect(steps[2].say).toBe(
      'At 8, P2 runs: its burst of 2 ties; it arrived before P5 and P6 and has the lowest number of P2, P3 and P4. It finishes at 10.',
    );
  });
});

describe('every input it accepts', () => {
  /** A small seeded random number generator (mulberry32), so a failure can be replayed. */
  const random = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const next = random(2026);
  const whole = (low: number, high: number) => low + Math.floor(next() * (high - low + 1));

  const inputs = Array.from({ length: 400 }, () => {
    const count = whole(1, MAX_PROCESSES);
    const policy = (['fcfs', 'sjf', 'rr'] as CpuPolicy[])[whole(0, 2)];
    return {
      policy,
      arrivals: Array.from({ length: count }, () => whole(0, whole(0, 1) === 0 ? 4 : MAX_ARRIVAL)),
      bursts: Array.from({ length: count }, () => whole(1, MAX_BURST)),
      quantum: whole(1, MAX_QUANTUM),
    };
  });

  /** Round robin again, one time unit at a time, straight from the stated rules. */
  const roundRobinByUnit = ({ arrivals, bursts, quantum }: CpuInput): Slice[] => {
    const left = [...bursts];
    const queue: number[] = [];
    const slices: Slice[] = [];
    let used = 0;
    for (let time = 0; ; time += 1) {
      // Arrivals at this moment join first, equal ones by the lower number.
      arrivals.forEach((arrival, i) => {
        if (arrival === time) queue.push(i);
      });
      const last = slices[slices.length - 1];
      const running = last ? last.process : null;
      if (running === null || left[running] === 0 || used === quantum) {
        // Then an unfinished process whose time slice is used up rejoins at the back.
        if (running !== null && left[running] > 0) queue.push(running);
        if (last && (running !== null || queue.length > 0)) last.readyAtEnd = [...queue];
        if (left.every((units) => units === 0)) return slices;
        const front = queue.shift();
        if (front !== undefined) {
          slices.push({ process: front, start: time, end: time, ready: [...queue], readyAtEnd: [] });
          used = 0;
        } else if (!last || running !== null) {
          slices.push({ process: null, start: time, end: time, ready: [], readyAtEnd: [] });
        }
      }
      const current = slices[slices.length - 1];
      current.end = time + 1;
      if (current.process !== null) {
        left[current.process] -= 1;
        used += 1;
      }
    }
  };

  test('round robin gives the same slices and queues as a model that steps one time unit at a time', () => {
    const roundRobinInputs = inputs.filter(({ policy }) => policy === 'rr');
    expect(roundRobinInputs.length).toBeGreaterThan(100);
    for (const input of roundRobinInputs) {
      expect({ input, slices: scheduleCpu(input).slices }).toEqual({ input, slices: roundRobinByUnit(input) });
    }
  });

  test('gives a schedule that runs every process for its burst, never early, and never idles needlessly', () => {
    for (const params of inputs) {
      const read = readCpuParams(params);
      if (!read.ok) throw new Error(read.problems.join('; '));
      const { input } = read;
      const { slices, processes } = scheduleCpu(input);
      const ran = input.bursts.map(() => 0);
      let time = 0;
      for (const { process, start, end } of slices) {
        expect(start).toBe(time);
        expect(end).toBeGreaterThan(start);
        time = end;
        const unfinished = input.arrivals.map((_, i) => i).filter((i) => ran[i] < input.bursts[i]);
        if (process === null) {
          // Idle only until the first unfinished process arrives.
          expect(unfinished.filter((i) => input.arrivals[i] < end)).toEqual([]);
          expect(unfinished.some((i) => input.arrivals[i] === end)).toBe(true);
          continue;
        }
        expect(input.arrivals[process]).toBeLessThanOrEqual(start);
        if (input.policy !== 'rr') {
          expect(end - start).toBe(input.bursts[process]);
          // Of those ready: the shortest burst (sjf), then the earliest arrival, then the lowest number.
          const length = (i: number) => (input.policy === 'sjf' ? input.bursts[i] : 0);
          const [first] = unfinished
            .filter((i) => input.arrivals[i] <= start)
            .sort((a, b) => length(a) - length(b) || input.arrivals[a] - input.arrivals[b] || a - b);
          expect(process).toBe(first);
        } else expect(end - start).toBeLessThanOrEqual(input.quantum as number);
        ran[process] += end - start;
      }
      expect(ran).toEqual(input.bursts);
      processes.forEach(({ finish, turnaround, waiting }, i) => {
        expect(turnaround).toBe(finish - input.arrivals[i]);
        expect(waiting).toBe(turnaround - input.bursts[i]);
        expect(waiting).toBeGreaterThanOrEqual(0);
      });
    }
  });

  test.each(['fcfs', 'sjf'] as const)('%s idles only until the next of two processes arrives', (policy) => {
    expect(chart({ policy, arrivals: [3, 5], bursts: [1, 2] })).toEqual(['idle 0-3', 'P1 3-4', 'idle 4-5', 'P2 5-7']);
  });

  test('gives only true reasons for each first come or shortest job choice', () => {
    // Ties are rare among the random inputs, so these add close arrivals and bursts of 2 or 3.
    const close = Array.from({ length: 200 }, () => {
      const count = whole(2, MAX_PROCESSES);
      return {
        policy: (['fcfs', 'sjf'] as CpuPolicy[])[whole(0, 1)],
        arrivals: Array.from({ length: count }, () => whole(0, 4)),
        bursts: Array.from({ length: count }, () => whole(2, 3)),
        quantum: 1,
      };
    });
    const seen = new Set<string>();
    for (const params of [...inputs, ...close]) {
      const { policy, arrivals, bursts } = params;
      const result = simulateCpuScheduling(params);
      if (policy === 'rr' || !result.ok) continue;
      const done = new Set<number>();
      let time = 0;
      for (const { say } of result.steps.slice(1, -1)) {
        const unfinished = arrivals.map((_, i) => i).filter((i) => !done.has(i));
        /** Whether a list such as "P2 and P4" names exactly these processes. */
        const names = (list: string, processes: number[]) => {
          const named = [...list.matchAll(/P(\d)/g)].map((match) => Number(match[1]) - 1);
          return processes.length > 0 && String(named.sort()) === String([...processes].sort());
        };

        const idle = say.match(/^No process is ready, so the CPU is idle until (.+) arrives? at (\d+)\.$/);
        if (idle) {
          const until = Number(idle[2]);
          const next = unfinished.filter((i) => arrivals[i] <= until);
          expect({ params, say, holds: names(idle[1], next) && next.every((i) => arrivals[i] === until) }).toEqual({
            params,
            say,
            holds: true,
          });
          time = until;
          seen.add('idle');
          continue;
        }

        const [, start, number, reason, end] = say.match(/^At (\d+), P(\d) runs(.+)\. It finishes at (\d+)\.$/) ?? [];
        const chosen = Number(number) - 1;
        const [arrived, burst] = [arrivals[chosen], bursts[chosen]];
        expect([Number(start), Number(end), done.has(chosen), arrived <= time]).toEqual([time, time + burst, false, true]);
        const others = unfinished.filter((i) => i !== chosen && arrivals[i] <= time);
        // Those the policy cannot tell apart from the chosen one, by when they arrived.
        const tied = others.filter((i) => (policy === 'sjf' ? bursts[i] === burst : arrivals[i] === arrived));
        const later = tied.filter((i) => arrivals[i] > arrived);
        const together = tied.filter((i) => arrivals[i] === arrived);
        const lower = (count: number) => (count === 1 ? 'lower' : 'lowest');
        const higher = together.every((i) => i > chosen);
        const firstCome = policy === 'fcfs' && others.every((i) => arrivals[i] >= arrived);
        const shortest = (said: string) =>
          policy === 'sjf' && Number(said) === burst && others.every((i) => bursts[i] >= burst);

        const forms: [string, RegExp, (said: string[]) => boolean][] = [
          ['only one ready', /^ as the only process ready$/, () => others.length === 0],
          [
            'first of those ready',
            /^: it arrived first of those ready, at (\d+)$/,
            ([at]) => firstCome && Number(at) === arrived && others.length > 0 && tied.length === 0,
          ],
          [
            'arrived together',
            /^: it arrived at (\d+) with (.+), and has the (lower|lowest) number$/,
            ([at, list, word]) =>
              firstCome && Number(at) === arrived && names(list, tied) && word === lower(tied.length) && higher,
          ],
          [
            'shortest',
            /^: its burst of (\d+) is the shortest of those ready$/,
            ([said]) => shortest(said) && others.length > 0 && tied.length === 0,
          ],
          [
            'ties with later',
            /^: its burst of (\d+) ties with (.+), and it arrived earlier$/,
            ([said, list]) => shortest(said) && names(list, later) && together.length === 0,
          ],
          [
            'ties at the same time',
            /^: its burst of (\d+) ties with (.+), and it has the (lower|lowest) number$/,
            ([said, list, word]) =>
              shortest(said) && names(list, together) && later.length === 0 && word === lower(together.length) && higher,
          ],
          [
            'mixed tie, one at the same time',
            /^: its burst of (\d+) ties; it arrived before (.+) and has a lower number than (.+)$/,
            ([said, before, other]) =>
              shortest(said) && names(before, later) && together.length === 1 && names(other, together) && higher,
          ],
          [
            'mixed tie, several at the same time',
            /^: its burst of (\d+) ties; it arrived before (.+) and has the lowest number of (.+)$/,
            ([said, before, among]) =>
              shortest(said) && names(before, later) && together.length > 1 && names(among, [chosen, ...together]) && higher,
          ],
        ];
        const form = forms.find(([, pattern]) => pattern.test(reason));
        const holds = form !== undefined && form[2](reason.match(form[1])!.slice(1));
        expect({ params, say, holds }).toEqual({ params, say, holds: true });
        seen.add(form![0]);
        done.add(chosen);
        time += burst;
      }
      expect(done.size).toBe(arrivals.length);
    }
    // The idle caption and all eight reasons were checked.
    expect(seen.size).toBe(9);
  });

  test('only gives advice that can be followed when it refuses an input', () => {
    type Params = (typeof inputs)[number];
    const plays = (params: Params) => simulateCpuScheduling(params).ok;
    /** Every smaller, non-empty set of the processes. */
    const smallerSets = (params: Params) =>
      Array.from({ length: 2 ** params.bursts.length - 2 }, (_, n) => {
        const isKept = (__: number, i: number) => ((n + 1) & (1 << i)) !== 0;
        return { ...params, arrivals: params.arrivals.filter(isKept), bursts: params.bursts.filter(isKept) };
      });
    const longest = (params: Params) => ({ ...params, quantum: MAX_QUANTUM });
    const followers: Record<string, (params: Params) => boolean> = {
      'Try longer bursts.': (params) => plays({ ...params, bursts: params.bursts.map(() => MAX_BURST) }),
      'Try a longer time slice.': (params) => plays(longest(params)),
      // A longer slice alone is not enough, or it would have been the advice.
      'Try fewer processes.': (params) => !plays(longest(params)) && smallerSets(params).some(plays),
      // Neither change is enough on its own; both together are.
      'Try fewer processes and a longer time slice.': (params) =>
        params.quantum < MAX_QUANTUM &&
        !plays(longest(params)) &&
        !smallerSets(params).some(plays) &&
        smallerSets(params).map(longest).some(plays),
      // For an input too long to play: one process alone with the longest time slice is enough.
      'Try fewer processes, shorter bursts or a longer time slice, or more than one of these.': (params) =>
        plays(longest({ ...params, arrivals: [params.arrivals[0]], bursts: [params.bursts[0]] })),
    };
    // Refused inputs that random ones rarely reach: neither fewer processes nor a longer time
    // slice is enough on its own.
    const hard: Params[] = [
      { policy: 'rr', arrivals: [20, 16], bursts: [2, 2], quantum: 1 },
      { policy: 'rr', arrivals: [20, 20, 20], bursts: [2, 2, 6], quantum: 1 },
      { policy: 'rr', arrivals: [12, 20], bursts: [6, 2], quantum: 1 },
      { policy: 'rr', arrivals: [11, 19, 16], bursts: [5, 4, 2], quantum: 1 },
    ];
    const seen = new Set<string>();
    for (const params of [...inputs, ...hard]) {
      const result = simulateCpuScheduling(params);
      if (result.ok) continue;
      const advice = result.problems[0].slice(result.problems[0].indexOf('Try '));
      const followed = followers[advice]?.(params) ?? false;
      expect({ params, advice, followed }).toEqual({ params, advice, followed: true });
      seen.add(advice);
    }
    // Every kind of advice was checked.
    expect([...seen].sort()).toEqual(Object.keys(followers).sort());
  });

  test('plays steps that pass the lesson rules and the content checks, or is refused with a message', () => {
    let played = 0;
    for (const params of inputs) {
      const result = simulateCpuScheduling(params);
      if (!result.ok) {
        expect(result.problems).toHaveLength(1);
        expect(result.problems[0]).toMatch(/^This input /);
        continue;
      }
      played += 1;
      const { actors, steps, schedule } = result;
      expect(steps).toHaveLength(schedule.slices.length + 2);
      expect(steps.length).toBeLessThanOrEqual(MAX_STEPS);
      expect(checkScene(actors, steps)).toEqual([]);
      expectCaptionsToFit(steps);
      // Each step on its own: a learner's short input may play fewer steps than a written lesson has.
      for (const step of steps) {
        const parsed = Step.safeParse(step);
        if (!parsed.success) throw new Error(JSON.stringify({ params, issues: parsed.error.issues }));
      }
    }
    // Most random inputs must play, or the limits are too tight to be useful.
    expect(played).toBeGreaterThan(inputs.length / 2);
  });
});
