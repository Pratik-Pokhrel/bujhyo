/**
 * Simulator 1, CPU scheduling (plan, Phase 3): processes and a policy in, the steps of a
 * lesson out, in the same form a scripted lesson writes them (a table of the processes and a
 * timeline of the CPU), so the lesson screen plays both kinds the same way. Pure functions with
 * no screen code: the same params always give the same steps.
 *
 * Policies: first come, first served (fcfs), shortest job first without preemption (sjf) and
 * round robin (rr). Textbooks break ties differently, so the rules here are fixed, tested and
 * stated in the first caption:
 * - equal arrivals go by the lower process number;
 * - shortest job first gives an equal burst to the earlier arrival, then the lower number;
 * - round robin puts a process that arrives just as a slice ends ahead of the one preempted.
 * Turnaround = finish - arrival; waiting = turnaround - burst, the time spent ready but not
 * running.
 */
import { layoutTimeline, readTimeline, REFERENCE_WIDTH } from '../blocks/timelineLayout.ts';
import type { SceneActor } from '../player/scene.ts';
import { MAX_STEPS } from '../schema/lesson.ts';

export const CPU_POLICIES = ['fcfs', 'sjf', 'rr'] as const;
export type CpuPolicy = (typeof CPU_POLICIES)[number];

/** Limits on any input the simulator accepts. */
export const MAX_PROCESSES = 6;
export const MAX_ARRIVAL = 20;
export const MAX_BURST = 10;
export const MAX_QUANTUM = 10;
/** The most slices (bars on the chart) an input may need: one step each, plus the first and last. */
export const MAX_SLICES = MAX_STEPS - 2;

/** A checked input. Process i is shown as P(i + 1). `quantum` is there only for round robin. */
export type CpuInput = {
  policy: CpuPolicy;
  arrivals: number[];
  bursts: number[];
  quantum?: number;
};

/**
 * A stretch of time on the CPU: a process (its index) or null when the CPU is idle. Both lists
 * hold the processes waiting, in the order they wait (for round robin, the queue from its
 * front): `ready` just after this one was chosen, which says why it was chosen, and
 * `readyAtEnd` at `end`, once the arrivals up to then and a preempted process have joined.
 */
export type Slice = {
  process: number | null;
  start: number;
  end: number;
  ready: number[];
  readyAtEnd: number[];
};

export type ProcessResult = { finish: number; turnaround: number; waiting: number };

export type Schedule = {
  slices: Slice[];
  processes: ProcessResult[];
  averageWaiting: number;
  averageTurnaround: number;
};

export type CpuStep = { say: string; set?: Record<string, Record<string, unknown>> };

export type CpuLesson =
  | { ok: true; schedule: Schedule; actors: SceneActor[]; steps: CpuStep[] }
  /** Messages for the learner, in plain words. */
  | { ok: false; problems: string[] };

const POLICY_PROBLEM = 'Choose a policy: first come, first served, shortest job first or round robin.';

const isWholeIn = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high;

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

const name = (process: number) => `P${process + 1}`;

/** "P2", "P2 and P3", "P2, P3 and P4". */
function names(processes: readonly number[]): string {
  const all = processes.map(name);
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`;
}

/** A number as a caption shows it: at most two decimals. */
const shown = (value: number) => String(Number(value.toFixed(2)));

/** Checks the params of a lesson or a learner's input; never throws. */
export function readCpuParams(
  params: Readonly<Record<string, unknown>>,
): { ok: true; input: CpuInput } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const { policy, arrivals, bursts, quantum } = params;
  if (!(CPU_POLICIES as readonly unknown[]).includes(policy)) problems.push(POLICY_PROBLEM);
  if (!Array.isArray(arrivals)) problems.push('Arrival times must be a list of numbers.');
  if (!Array.isArray(bursts)) problems.push('Burst times must be a list of numbers.');

  if (Array.isArray(arrivals) && Array.isArray(bursts)) {
    if (arrivals.length !== bursts.length) {
      problems.push(
        `Each process needs an arrival time and a burst time: there are ${plural(arrivals.length, 'arrival time')} and ${plural(bursts.length, 'burst time')}.`,
      );
    } else if (arrivals.length === 0) {
      problems.push('Add at least one process.');
    } else if (arrivals.length > MAX_PROCESSES) {
      problems.push(`Use at most ${MAX_PROCESSES} processes.`);
    } else {
      // Array.from, because forEach would skip the holes of a sparse list.
      Array.from(arrivals).forEach((arrival, i) => {
        if (!isWholeIn(arrival, 0, MAX_ARRIVAL)) {
          problems.push(`${name(i)}'s arrival time must be a whole number from 0 to ${MAX_ARRIVAL}.`);
        }
      });
      Array.from(bursts).forEach((burst, i) => {
        if (!isWholeIn(burst, 1, MAX_BURST)) {
          problems.push(`${name(i)}'s burst time must be a whole number from 1 to ${MAX_BURST}.`);
        }
      });
    }
  }
  if (policy === 'rr' && !isWholeIn(quantum, 1, MAX_QUANTUM)) {
    problems.push(`The time slice must be a whole number from 1 to ${MAX_QUANTUM}.`);
  }
  if (problems.length > 0) return { ok: false, problems };

  const input: CpuInput = {
    policy: policy as CpuPolicy,
    arrivals: [...(arrivals as number[])],
    bursts: [...(bursts as number[])],
  };
  if (policy === 'rr') input.quantum = quantum as number;
  return { ok: true, input };
}

/** The time slice of a round robin input; readCpuParams always sets it. */
const quantumOf = ({ quantum }: CpuInput) => quantum ?? 1;

/** The processes by arrival, equal arrivals by the lower number. */
const byArrival = ({ arrivals }: CpuInput) =>
  arrivals.map((_, i) => i).sort((a, b) => arrivals[a] - arrivals[b] || a - b);

/** First come, first served, or shortest job first: each chosen process runs to the end. */
function runToEnd(input: CpuInput): Slice[] {
  const { arrivals, bursts, policy } = input;
  const order = byArrival(input);
  const done = new Set<number>();
  const slices: Slice[] = [];
  let time = 0;
  const waitingAt = (moment: number) => order.filter((i) => !done.has(i) && arrivals[i] <= moment);
  while (done.size < bursts.length) {
    const ready = waitingAt(time);
    if (ready.length === 0) {
      const next = Math.min(...order.filter((i) => !done.has(i)).map((i) => arrivals[i]));
      slices.push({ process: null, start: time, end: next, ready: [], readyAtEnd: waitingAt(next) });
      time = next;
      continue;
    }
    // `ready` is in arrival order, so the first of the shortest is also the earliest of them.
    const chosen =
      policy === 'fcfs'
        ? ready[0]
        : ready.reduce((best, i) => (bursts[i] < bursts[best] ? i : best));
    const start = time;
    time += bursts[chosen];
    done.add(chosen);
    slices.push({
      process: chosen,
      start,
      end: time,
      ready: ready.filter((i) => i !== chosen),
      readyAtEnd: waitingAt(time),
    });
  }
  return slices;
}

/** Round robin: the front of the queue runs for at most one time slice, then rejoins at the back. */
function roundRobin(input: CpuInput): Slice[] {
  const { arrivals, bursts } = input;
  const quantum = quantumOf(input);
  const order = byArrival(input);
  const left = [...bursts];
  const queue: number[] = [];
  const slices: Slice[] = [];
  let admitted = 0;
  let time = 0;
  const admitUpTo = (moment: number) => {
    while (admitted < order.length && arrivals[order[admitted]] <= moment) {
      queue.push(order[admitted]);
      admitted += 1;
    }
  };

  admitUpTo(time);
  while (queue.length > 0 || admitted < order.length) {
    const start = time;
    if (queue.length === 0) {
      time = arrivals[order[admitted]];
      admitUpTo(time);
      slices.push({ process: null, start, end: time, ready: [], readyAtEnd: [...queue] });
      continue;
    }
    const chosen = queue.shift() as number;
    const ready = [...queue];
    const run = Math.min(quantum, left[chosen]);
    time += run;
    left[chosen] -= run;
    // Arrivals up to the end of the slice join first, then the preempted process.
    admitUpTo(time);
    if (left[chosen] > 0) queue.push(chosen);
    slices.push({ process: chosen, start, end: time, ready, readyAtEnd: [...queue] });
  }
  return slices;
}

/** The schedule of a checked input. */
export function scheduleCpu(input: CpuInput): Schedule {
  const slices = input.policy === 'rr' ? roundRobin(input) : runToEnd(input);
  const finish = input.bursts.map(() => 0);
  for (const { process, end } of slices) if (process !== null) finish[process] = end;
  const processes = finish.map((end, i) => {
    const turnaround = end - input.arrivals[i];
    return { finish: end, turnaround, waiting: turnaround - input.bursts[i] };
  });
  const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    slices,
    processes,
    averageWaiting: average(processes.map((p) => p.waiting)),
    averageTurnaround: average(processes.map((p) => p.turnaround)),
  };
}

/**
 * The first caption: the policy and its tie rules. Every caption keeps to the lesson rules:
 * at most two sentences, 30 words and 170 characters.
 */
const INTRO: Record<CpuPolicy, (input: CpuInput) => string> = {
  fcfs: () =>
    'First come, first served: of the processes that have arrived, the earliest runs first, to the end. Equal arrivals go by the lower number.',
  sjf: () =>
    'Shortest job first: of the processes that have arrived, the shortest burst runs first, to the end. Ties go to the earlier arrival, then the lower number.',
  rr: (input) =>
    `Round robin: the front process runs at most one time slice (${quantumOf(input)}); if unfinished, it rejoins the queue's back. Arrivals by then join ahead; equal arrivals by lower number.`,
};

/** Why the process of a first come or shortest job slice was chosen. */
function reason(input: CpuInput, { process, ready }: Slice): string {
  const { arrivals, bursts } = input;
  const chosen = process as number;
  if (ready.length === 0) return ' as the only process ready';
  const arrived = arrivals[chosen];
  const lowerOrLowest = (others: number[]) => (others.length === 1 ? 'lower' : 'lowest');
  if (input.policy === 'fcfs') {
    const together = ready.filter((i) => arrivals[i] === arrived);
    return together.length > 0
      ? `: it arrived at ${arrived} with ${names(together)}, and has the ${lowerOrLowest(together)} number`
      : `: it arrived first of those ready, at ${arrived}`;
  }
  const burst = bursts[chosen];
  const tied = ready.filter((i) => bursts[i] === burst);
  if (tied.length === 0) return `: its burst of ${burst} is the shortest of those ready`;
  // A tied process arrived later, or at the same time and has a higher number.
  const later = tied.filter((i) => arrivals[i] > arrived);
  const together = tied.filter((i) => arrivals[i] === arrived);
  const ties = `: its burst of ${burst} ties`;
  if (together.length === 0) return `${ties} with ${names(tied)}, and it arrived earlier`;
  if (later.length === 0) {
    return `${ties} with ${names(tied)}, and it has the ${lowerOrLowest(together)} number`;
  }
  // Both kinds: each process is named once, so that the caption stays short enough.
  const number =
    together.length === 1
      ? `a lower number than ${names(together)}`
      : `the lowest number of ${names([chosen, ...together])}`;
  return `${ties}; it arrived before ${names(later)} and has ${number}`;
}

/** The caption of one slice. */
function caption(input: CpuInput, slices: readonly Slice[], index: number, finish: number[]): string {
  const slice = slices[index];
  const { process, start, end, ready } = slice;
  if (process === null) {
    const next = input.arrivals.flatMap((arrival, i) => (arrival === end ? [i] : []));
    return `No process is ready, so the CPU is idle until ${names(next)} ${next.length === 1 ? 'arrives' : 'arrive'} at ${end}.`;
  }
  if (input.policy !== 'rr') {
    return `At ${start}, ${name(process)} runs${reason(input, slice)}. It finishes at ${end}.`;
  }

  const again = index > 0 && slices[index - 1].process === process;
  const lead =
    ready.length > 0
      ? `At ${start}, ${name(process)} is at the front of the queue.`
      : again
        ? `At ${start}, no other process is ready, so ${name(process)} runs again.`
        : `At ${start}, ${name(process)} runs as the only process ready.`;
  if (finish[process] === end) return `${lead} It runs ${end - start} and finishes at ${end}.`;
  const left = input.bursts[process] - slices
    .slice(0, index + 1)
    .filter((s) => s.process === process)
    .reduce((sum, s) => sum + s.end - s.start, 0);
  // Alone in the queue when its slice ends, it has no back to go to.
  return slice.readyAtEnd.length === 1
    ? `${lead} It runs ${end - start}, with ${left} left.`
    : `${lead} It runs ${end - start} and goes to the back with ${left} left.`;
}

/** The footnote under the chart: who is waiting when this step's slice ends. */
function readyNote(policy: CpuPolicy, { end, readyAtEnd }: Slice): string {
  const waiting = readyAtEnd.map(name).join(', ');
  return policy === 'rr' ? `Queue at ${end}: ${waiting || 'empty'}` : `Ready at ${end}: ${waiting || 'none'}`;
}

const barsOf = (slices: readonly Slice[]) =>
  slices.map(({ process, start, end }) =>
    process === null
      ? { lane: 'CPU', start, end, text: 'idle', style: 'faint' }
      : { lane: 'CPU', start, end, text: name(process) },
  );

/** The CPU chart before its first bar; the axis already reaches the end of the last slice. */
const emptyChart = (slices: readonly Slice[]) => ({
  id: 'cpu',
  type: 'timeline',
  label: 'CPU',
  axis: [0, slices[slices.length - 1].end],
  lanes: ['CPU'],
  bars: [],
});

/**
 * Whether the finished chart would be too crowded to read on a small phone. The same check the
 * content build makes (schema/block-fields.ts): bar texts that do not fit inside their bars go
 * above them, where they must not run into one another. Fewer bars never crowd more, so the
 * last step's chart is the one to check.
 */
function isCrowded(slices: readonly Slice[]): boolean {
  const chart = { ...emptyChart(slices), bars: barsOf(slices) };
  return [1, 2].some(
    (fontScale) => layoutTimeline(readTimeline(chart), REFERENCE_WIDTH, fontScale).clashes.length > 0,
  );
}

/** Whether an input makes a lesson: a chart that is neither too long nor too crowded. */
function fits(input: CpuInput): boolean {
  const { slices } = scheduleCpu(input);
  return slices.length <= MAX_SLICES && !isCrowded(slices);
}

/** Whether some smaller set of the processes, at the same time slice, makes a lesson. */
function fitsWithFewer(input: CpuInput): boolean {
  // Bit i of `kept` keeps process i: every set but the empty one and the whole one.
  for (let kept = 1; kept < 2 ** input.bursts.length - 1; kept += 1) {
    const isKept = (_: number, i: number) => (kept & (1 << i)) !== 0;
    const arrivals = input.arrivals.filter(isKept);
    if (fits({ ...input, arrivals, bursts: input.bursts.filter(isKept) })) return true;
  }
  return false;
}

/**
 * What to suggest when the chart is too crowded, so that it can be followed: longer bursts for
 * fcfs and sjf. For round robin, a longer time slice if this input plays with the longest one;
 * else fewer processes, if a smaller set of them plays at this time slice; else both (one
 * process alone always plays with the longest time slice). A shorter idle gap is not
 * suggested: often no shorter gap makes the input play.
 */
function crowdedAdvice(input: CpuInput): string {
  if (input.policy !== 'rr') return 'Try longer bursts.';
  if (fits({ ...input, quantum: MAX_QUANTUM })) return 'Try a longer time slice.';
  return fitsWithFewer(input) ? 'Try fewer processes.' : 'Try fewer processes and a longer time slice.';
}

const COLUMNS = ['Process', 'Arrival', 'Burst', 'Left', 'Finish', 'Waiting'];
const LEFT = 3;
const FINISH = 4;
const WAITING = 5;

/**
 * The lesson steps for params, or the problems with them in plain words. An input that needs
 * more than MAX_SLICES slices, or whose chart would be too crowded to read on a small phone,
 * is refused with a message rather than shown badly.
 */
export function simulateCpuScheduling(params: Readonly<Record<string, unknown>>): CpuLesson {
  const read = readCpuParams(params);
  if (!read.ok) return read;
  const { input } = read;
  const schedule = scheduleCpu(input);
  const { slices, processes } = schedule;
  if (slices.length > MAX_SLICES) {
    return {
      ok: false,
      problems: [
        `This input needs ${slices.length} steps on the chart, and a lesson shows at most ${MAX_SLICES}. Try fewer processes, shorter bursts or a longer time slice, or more than one of these.`,
      ],
    };
  }

  if (isCrowded(slices)) {
    return {
      ok: false,
      problems: [
        `This input makes the CPU chart too crowded to read on a small phone. ${crowdedAdvice(input)}`,
      ],
    };
  }

  const bars = barsOf(slices);
  const left = [...input.bursts];
  const row = (i: number) => [
    name(i),
    input.arrivals[i],
    input.bursts[i],
    left[i],
    left[i] === 0 ? processes[i].finish : null,
    left[i] === 0 ? processes[i].waiting : null,
  ];
  const rows = () => input.bursts.map((_, i) => row(i));
  const finish = processes.map((p) => p.finish);

  const actors: SceneActor[] = [
    {
      id: 'processes',
      type: 'table',
      label: 'Processes',
      cols: COLUMNS,
      rows: rows(),
      footnote: 'Burst = CPU time needed; Turnaround = Finish − Arrival; Waiting = Turnaround − Burst',
    },
    emptyChart(slices),
  ];

  const steps: CpuStep[] = [{ say: INTRO[input.policy](input) }];
  slices.forEach((slice, index) => {
    const timeline = {
      bars: bars.slice(0, index + 1),
      flash: [index],
      footnote: readyNote(input.policy, slice),
    };
    const say = caption(input, slices, index, finish);
    const { process } = slice;
    if (process === null) {
      steps.push({ say, set: { cpu: timeline } });
      return;
    }
    left[process] -= slice.end - slice.start;
    const changed = left[process] === 0 ? [LEFT, FINISH, WAITING] : [LEFT];
    steps.push({
      say,
      set: {
        processes: {
          rows: rows(),
          flash: changed.map((column) => [process, column]),
          hlRows: [process],
          rowTag: { [process]: left[process] === 0 ? 'done' : 'running' },
        },
        cpu: timeline,
      },
    });
  });

  steps.push({
    say: `All done. Average waiting time: ${shown(schedule.averageWaiting)}; average turnaround time: ${shown(schedule.averageTurnaround)}.`,
    // The waiting times the average is taken over; the caption gives the averages.
    set: { processes: { hl: input.bursts.map((_, i) => [i, WAITING]) } },
  });

  return { ok: true, schedule, actors, steps };
}
