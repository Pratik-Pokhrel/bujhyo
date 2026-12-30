import { checkScene } from '../../schema/block-fields';
import { Lesson, MAX_STEPS, Step } from '../../schema/lesson';
import {
  MAX_FRAMES,
  MAX_PAGE,
  MAX_REQUESTS,
  readPageParams,
  replacePages,
  simulatePageReplacement,
  type PageInput,
  type PagePolicy,
} from '../pageReplacement';

/** Each request as "5F" (fault), "5F-2" (fault that removed page 2) or "5H" (hit). */
const trace = (input: PageInput) =>
  replacePages(input)
    .accesses.map(({ page, hit, evicted }) => `${page}${hit ? 'H' : 'F'}${evicted === null ? '' : `-${evicted}`}`)
    .join(' ');

const faults = (input: PageInput) => replacePages(input).faults;
const finalCells = (input: PageInput) => replacePages(input).accesses.at(-1)?.cells;

const simulated = (params: Record<string, unknown>) => {
  const result = simulatePageReplacement(params);
  if (!result.ok) throw new Error(`expected a lesson, got: ${result.problems.join('; ')}`);
  return result;
};

/** At most two sentences, 30 space-separated words and 170 characters (lesson rules, section 6). */
function expectCaptionFits(say: string) {
  expect(say.length).toBeLessThanOrEqual(170);
  expect(say.trim().split(/\s+/).length).toBeLessThanOrEqual(30);
  expect((say.match(/[.!?](\s|$)/g) ?? []).length).toBeLessThanOrEqual(2);
}

describe('the three examples solved by hand', () => {
  test('A: FIFO, 3 frames, the list of lesson 1: six faults', () => {
    const input: PageInput = { policy: 'fifo', frames: 3, refs: [5, 2, 4, 1, 2, 6, 2] };
    expect(trace(input)).toBe('5F 2F 4F 1F-5 2H 6F-2 2F-4');
    expect(faults(input)).toBe(6);
    // The same frames as the last step of the published lesson.
    expect(finalCells(input)).toEqual([1, 6, 2]);
  });

  test('B: LRU, 3 frames: a hit protects page 1, five faults (FIFO has six)', () => {
    const input: PageInput = { policy: 'lru', frames: 3, refs: [1, 2, 3, 1, 4, 1, 5, 1] };
    expect(trace(input)).toBe('1F 2F 3F 1H 4F-2 1H 5F-3 1H');
    expect(faults(input)).toBe(5);
    expect(finalCells(input)).toEqual([1, 4, 5]);
    expect(faults({ ...input, policy: 'fifo' })).toBe(6);
  });

  test('C: optimal, 3 frames, with a tie among pages never needed again', () => {
    const input: PageInput = { policy: 'opt', frames: 3, refs: [1, 2, 3, 4, 1, 2, 5] };
    // At 5, pages 1, 2 and 4 are never needed again: page 1 was loaded first.
    expect(trace(input)).toBe('1F 2F 3F 4F-3 1H 2H 5F-1');
    expect(faults(input)).toBe(5);
    expect(finalCells(input)).toEqual([5, 2, 4]);
  });
});

describe('worked examples from the sources', () => {
  // Silberschatz, Galvin and Gagne, Operating System Concepts, 10th ed., ch. 10 slides
  // ("First-In-First-Out (FIFO) Algorithm", "Optimal Algorithm", "Least Recently Used (LRU)
  // Algorithm"): https://www.os-book.com/OS10/slide-dir/PPTX-dir/ch10.pptx
  // This is the string as the slides print it, 22 requests.
  const sgg = [7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 0, 3, 2, 1, 2, 0, 1, 7, 0, 1];

  test('Silberschatz, 3 frames: FIFO 15 faults, optimal 9, LRU 12', () => {
    expect(faults({ policy: 'fifo', frames: 3, refs: sgg })).toBe(15);
    expect(faults({ policy: 'opt', frames: 3, refs: sgg })).toBe(9);
    expect(faults({ policy: 'lru', frames: 3, refs: sgg })).toBe(12);
  });

  // OSTEP, ch. 22 "Beyond Physical Memory: Policies", Figures 22.1, 22.2 and 22.5:
  // https://pages.cs.wisc.edu/~remzi/OSTEP/vm-beyondphys-policy.pdf
  const ostep = [0, 1, 2, 0, 1, 3, 0, 3, 1, 2, 1];

  test('OSTEP, optimal: 6 hits and 5 misses (54.5%)', () => {
    const input: PageInput = { policy: 'opt', frames: 3, refs: ostep };
    // OSTEP evicts 3 at the last miss and notes that 0 "would have been a fine choice too": both
    // are never used again, and here the earliest loaded, page 0, leaves.
    expect(trace(input)).toBe('0F 1F 2F 0H 1H 3F-2 0H 3H 1H 2F-0 1H');
    expect(replacePages(input).hits).toBe(6);
  });

  test('OSTEP, FIFO: the same evictions as Figure 22.2, 4 hits (36.4%)', () => {
    const input: PageInput = { policy: 'fifo', frames: 3, refs: ostep };
    expect(trace(input)).toBe('0F 1F 2F 0H 1H 3F-0 0F-1 3H 1F-2 2F-3 1H');
    expect(replacePages(input).hits).toBe(4);
  });

  test('OSTEP, LRU: evicts 2 and then 0, as Figure 22.5, matching optimal with 6 hits', () => {
    const input: PageInput = { policy: 'lru', frames: 3, refs: ostep };
    expect(trace(input)).toBe('0F 1F 2F 0H 1H 3F-2 0H 3H 1H 2F-0 1H');
    expect(replacePages(input).hits).toBe(6);
  });

  test("Belady's anomaly: with FIFO, 4 frames fault more than 3 (OSTEP aside, Silberschatz slide)", () => {
    const refs = [1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5];
    expect(faults({ policy: 'fifo', frames: 3, refs })).toBe(9);
    expect(faults({ policy: 'fifo', frames: 4, refs })).toBe(10);
    // LRU has the stack property: more frames never fault more.
    expect(faults({ policy: 'lru', frames: 4, refs })).toBeLessThanOrEqual(faults({ policy: 'lru', frames: 3, refs }));
  });

  test("Belady's anomaly, Wikipedia's figure: 9 faults with 3 frames, 10 with 4", () => {
    // https://en.wikipedia.org/wiki/B%C3%A9l%C3%A1dy%27s_anomaly
    const refs = [3, 2, 1, 0, 3, 2, 4, 3, 2, 1, 0, 4];
    expect(faults({ policy: 'fifo', frames: 3, refs })).toBe(9);
    expect(faults({ policy: 'fifo', frames: 4, refs })).toBe(10);
  });
});

describe('edge cases and rules', () => {
  test.each(['fifo', 'lru', 'opt'] as const)('one frame (%s): every change of page is a fault', (policy) => {
    expect(trace({ policy, frames: 1, refs: [3, 3, 4, 3] })).toBe('3F 3H 4F-3 3F-4');
  });

  test.each(['fifo', 'lru', 'opt'] as const)('more frames than pages (%s): only first requests fault', (policy) => {
    const input: PageInput = { policy, frames: 6, refs: [1, 2, 1, 3, 2, 1] };
    expect(trace(input)).toBe('1F 2F 1H 3F 2H 1H');
    expect(finalCells(input)).toEqual([1, 2, 3, null, null, null]);
  });

  test('a new page takes the lowest free frame, and a replacement keeps the frame', () => {
    const { accesses } = replacePages({ policy: 'fifo', frames: 2, refs: [7, 8, 9] });
    expect(accesses.map((access) => access.frame)).toEqual([0, 1, 0]);
    expect(accesses[2].cells).toEqual([9, 8]);
  });

  test('FIFO ignores hits; LRU counts them', () => {
    const refs = [1, 2, 1, 3];
    expect(trace({ policy: 'fifo', frames: 2, refs })).toBe('1F 2F 1H 3F-1');
    expect(trace({ policy: 'lru', frames: 2, refs })).toBe('1F 2F 1H 3F-2');
  });

  test('optimal removes the page needed furthest ahead, not one needed soon', () => {
    expect(trace({ policy: 'opt', frames: 2, refs: [1, 2, 3, 1, 1, 2] })).toBe('1F 2F 3F-2 1H 1H 2F-1');
  });
});

describe('reading the params', () => {
  const problems = (params: Record<string, unknown>) => {
    const read = readPageParams(params);
    return read.ok ? [] : read.problems;
  };

  test('accepts a valid input and copies the list', () => {
    const refs = [1, 2];
    const read = readPageParams({ policy: 'lru', frames: 2, refs });
    expect(read).toEqual({ ok: true, input: { policy: 'lru', frames: 2, refs: [1, 2] } });
    if (read.ok) expect(read.input.refs).not.toBe(refs);
  });

  test('an empty list asks for a request', () => {
    expect(problems({ policy: 'fifo', frames: 3, refs: [] })).toEqual(['Add at least one page request.']);
  });

  test('explains each broken value in words, without throwing', () => {
    expect(problems({})).toEqual([
      'Choose a policy: FIFO, LRU or optimal.',
      `The number of frames must be a whole number from 1 to ${MAX_FRAMES}.`,
      'The pages requested must be a list of numbers.',
    ]);
    for (const frames of [0, MAX_FRAMES + 1, 2.5, '3', Number.NaN]) {
      expect(problems({ policy: 'fifo', frames, refs: [1] })).toEqual([
        `The number of frames must be a whole number from 1 to ${MAX_FRAMES}.`,
      ]);
    }
    expect(problems({ policy: 'fifo', frames: 3, refs: Array(MAX_REQUESTS + 1).fill(1) })).toEqual([
      `Use at most ${MAX_REQUESTS} page requests.`,
    ]);
    expect(problems({ policy: 'fifo', frames: 3, refs: [-1, 1.5, MAX_PAGE + 1, '2'] })).toEqual([
      `Request 1 must be a whole number from 0 to ${MAX_PAGE}.`,
      `Request 2 must be a whole number from 0 to ${MAX_PAGE}.`,
      `Request 3 must be a whole number from 0 to ${MAX_PAGE}.`,
      `Request 4 must be a whole number from 0 to ${MAX_PAGE}.`,
    ]);
  });

  test('a list with a hole is caught', () => {
    // A sparse list on purpose: index 1 is a hole.
    const refs = [1, , 2] as unknown[];
    expect(problems({ policy: 'fifo', frames: 3, refs })).toEqual([
      `Request 2 must be a whole number from 0 to ${MAX_PAGE}.`,
    ]);
  });

  test('a broken input gives the reading problems, not a lesson', () => {
    expect(simulatePageReplacement({ policy: 'lfu', frames: 3, refs: [1] })).toEqual({
      ok: false,
      problems: ['Choose a policy: FIFO, LRU or optimal.'],
    });
  });
});

describe('the steps it plays', () => {
  test('example A plays like lesson 1: captions, cursor and frames', () => {
    const { actors, steps } = simulated({ policy: 'fifo', frames: 3, refs: [5, 2, 4, 1, 2, 6, 2] });
    expect(actors).toEqual([
      { id: 'refs', type: 'tape', label: 'Pages requested', items: [5, 2, 4, 1, 2, 6, 2] },
      { id: 'frames', type: 'memoryGrid', label: 'Memory (3 frames)', slots: 3, cells: [null, null, null] },
    ]);
    expect(steps.map((step) => step.say)).toEqual([
      'FIFO: when memory is full, the page that was loaded first leaves. Pages fill free frames from the left.',
      'Page 5 is not in memory: a page fault. It goes into free frame 1.',
      'Page 2 is not in memory: a page fault. It goes into free frame 2.',
      'Page 4 is not in memory: a page fault. It goes into free frame 3.',
      'Page 1 faults and memory is full. Page 5 was loaded first, so it leaves.',
      'Page 2 is already in frame 2: a hit. Nothing is loaded.',
      'Page 6 faults and memory is full. Page 2 was loaded first, so it leaves.',
      'Page 2 faults and memory is full. Page 4 was loaded first, so it leaves.',
      'Done: 6 page faults and 1 hit in 7 requests.',
    ]);
    expect(steps[4].set).toEqual({ refs: { cursor: 3 }, frames: { cells: [1, 2, 4], flash: [0] } });
    // A hit flashes nothing.
    expect(steps[5].set).toEqual({ refs: { cursor: 4 }, frames: { cells: [1, 2, 4] } });
    expect(steps[8].set).toEqual({ refs: { cursor: null } });
  });

  test('the LRU and optimal captions give their reasons, including the tie', () => {
    const lru = simulated({ policy: 'lru', frames: 3, refs: [1, 2, 3, 1, 4, 1, 5, 1] }).steps;
    expect(lru[5].say).toBe('Page 4 faults and memory is full. Page 2 was used least recently, so it leaves.');
    const opt = simulated({ policy: 'opt', frames: 3, refs: [1, 2, 3, 4, 1, 2, 5] }).steps;
    expect(opt[0].say).toBe(
      'Optimal: when memory is full, the page needed furthest ahead leaves. Of pages never needed again, the earliest loaded leaves.',
    );
    expect(opt[4].say).toBe('Page 4 faults and memory is full. Page 3 is never needed again, so it leaves.');
    expect(opt[7].say).toBe(
      'Page 5 faults and memory is full. Pages 1, 2 and 4 are never needed again; page 1 was loaded first and leaves.',
    );
    const ahead = simulated({ policy: 'opt', frames: 2, refs: [1, 2, 3, 1, 1, 2] }).steps;
    expect(ahead[3].say).toBe('Page 3 faults and memory is full. Page 2 is needed furthest ahead, so it leaves.');
  });

  test('one frame is named in the singular', () => {
    const { actors, steps } = simulated({ policy: 'lru', frames: 1, refs: [4] });
    expect(actors[1].label).toBe('Memory (1 frame)');
    expect(steps.at(-1)?.say).toBe('Done: 1 page fault and 0 hits in 1 request.');
  });

  test('the same params give the same steps, and the params are not changed', () => {
    const params = { policy: 'opt', frames: 3, refs: [1, 2, 3, 4, 1, 2, 5] };
    const copy = structuredClone(params);
    expect(simulatePageReplacement(params)).toEqual(simulatePageReplacement(copy));
    expect(params).toEqual(copy);
  });

  test('the longest input still plays as a whole lesson within the rules', () => {
    const { actors, steps } = simulated({
      policy: 'opt',
      frames: MAX_FRAMES,
      refs: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1],
    });
    expect(steps).toHaveLength(MAX_STEPS);
    expect(checkScene(actors, steps)).toEqual([]);
    const lesson = {
      id: 'os-pages-check', schema: 1, version: 1, minEngine: 1, status: 'draft', kind: 'scripted',
      course: 'os', title: 'Pages check', summary: 'The simulator output as a lesson.', minutes: 3,
      scene: { actors }, steps, mistake: 'Not a lesson.', recap: ['Not a lesson.'],
    };
    expect(Lesson.safeParse(lesson).success).toBe(true);
    steps.forEach((step) => expectCaptionFits(step.say));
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

  const inputs: PageInput[] = Array.from({ length: 400 }, () => {
    const pageCount = whole(1, MAX_PAGE + 1);
    return {
      policy: (['fifo', 'lru', 'opt'] as PagePolicy[])[whole(0, 2)],
      frames: whole(1, MAX_FRAMES),
      refs: Array.from({ length: whole(1, MAX_REQUESTS) }, () => whole(0, pageCount - 1)),
    };
  });

  /** A second, separate model of the same rules, kept simple on purpose. */
  function model({ policy, frames, refs }: PageInput) {
    const memory: { page: number; loaded: number; used: number }[] = [];
    return refs.map((page, time) => {
      const held = memory.find((slot) => slot.page === page);
      if (held) {
        held.used = time;
        return { hit: true, evicted: null as number | null };
      }
      if (memory.length < frames) {
        memory.push({ page, loaded: time, used: time });
        return { hit: false, evicted: null };
      }
      const nextUse = (p: number) => {
        const at = refs.slice(time + 1).indexOf(p);
        return at < 0 ? Infinity : at;
      };
      const ranked = [...memory].sort((a, b) =>
        policy === 'fifo'
          ? a.loaded - b.loaded
          : policy === 'lru'
            ? a.used - b.used
            : nextUse(b.page) - nextUse(a.page) || a.loaded - b.loaded,
      );
      const out = ranked[0];
      memory.splice(memory.indexOf(out), 1, { page, loaded: time, used: time });
      return { hit: false, evicted: out.page };
    });
  }

  test('matches a separate model of the rules at every request', () => {
    for (const input of inputs) {
      const { accesses, faults: count } = replacePages(input);
      expect(accesses.map(({ hit, evicted }) => ({ hit, evicted }))).toEqual(model(input));
      expect(count).toBe(accesses.filter((access) => !access.hit).length);
      for (const access of accesses) {
        expect(access.cells[access.frame]).toBe(access.page);
        // Never the same page in two frames.
        const held = access.cells.filter((cell) => cell !== null);
        expect(new Set(held).size).toBe(held.length);
      }
    }
  });

  test('plays steps that pass the lesson rules, the content checks and the caption rule', () => {
    for (const params of inputs) {
      const { actors, steps, replacement } = simulated(params);
      expect(steps).toHaveLength(replacement.accesses.length + 2);
      expect(steps.length).toBeLessThanOrEqual(MAX_STEPS);
      expect(checkScene(actors, steps)).toEqual([]);
      for (const step of steps) {
        expect(Step.safeParse(step).success).toBe(true);
        expectCaptionFits(step.say);
      }
    }
  });
});
