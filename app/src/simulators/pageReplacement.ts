/**
 * Simulator 2, page replacement (plan, Phase 3): a policy, a number of frames and the pages
 * requested in, the steps of a lesson out, in the form a scripted lesson writes them (a tape of
 * the requests and a memory grid of the frames, the blocks of lesson 1). Pure functions with no
 * screen code: the same params always give the same steps.
 *
 * Policies: first in, first out (fifo), least recently used (lru) and optimal (opt). The rules,
 * stated in the first caption:
 * - a page that is not in memory is a page fault; it goes into the lowest free frame, or, when
 *   memory is full, into the frame of the page the policy removes;
 * - FIFO removes the page that was loaded first (a hit does not change the order);
 * - LRU removes the page whose last use is longest ago (a hit counts as a use);
 * - optimal removes the page whose next use is furthest ahead. Only pages that are never used
 *   again can tie, and textbooks leave the choice open, so the earliest loaded of them leaves.
 *   The choice never changes the number of faults, as none of them is requested again.
 */
import type { SceneActor } from '../player/scene.ts';
import { MAX_STEPS } from '../schema/lesson.ts';

export const PAGE_POLICIES = ['fifo', 'lru', 'opt'] as const;
export type PagePolicy = (typeof PAGE_POLICIES)[number];

/** Limits on any input the simulator accepts. */
export const MAX_FRAMES = 6;
/** One step per request, plus the first and the last step. */
export const MAX_REQUESTS = MAX_STEPS - 2;
/** Page numbers are single digits, so every value is easy to read in its cell. */
export const MAX_PAGE = 9;

export type PageInput = { policy: PagePolicy; frames: number; refs: number[] };

/**
 * One request: the page, whether it was a hit, the frame it is in afterwards, the page it
 * replaced (null when it was a hit or a free frame was used), and every frame afterwards.
 */
export type Access = {
  page: number;
  hit: boolean;
  frame: number;
  evicted: number | null;
  cells: (number | null)[];
};

export type Replacement = { accesses: Access[]; faults: number; hits: number };

export type PageStep = { say: string; set?: Record<string, Record<string, unknown>> };

export type PageLesson =
  | { ok: true; replacement: Replacement; actors: SceneActor[]; steps: PageStep[] }
  /** Messages for the learner, in plain words. */
  | { ok: false; problems: string[] };

const POLICY_PROBLEM = 'Choose a policy: FIFO, LRU or optimal.';

const isWholeIn = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= low && value <= high;

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** "page 2", "pages 2 and 3", "pages 2, 3 and 4". */
function pages(list: readonly number[]): string {
  if (list.length === 1) return `page ${list[0]}`;
  return `pages ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Checks the params of a lesson or a learner's input; never throws. */
export function readPageParams(
  params: Readonly<Record<string, unknown>>,
): { ok: true; input: PageInput } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const { policy, frames, refs } = params;
  if (!(PAGE_POLICIES as readonly unknown[]).includes(policy)) problems.push(POLICY_PROBLEM);
  if (!isWholeIn(frames, 1, MAX_FRAMES)) {
    problems.push(`The number of frames must be a whole number from 1 to ${MAX_FRAMES}.`);
  }
  if (!Array.isArray(refs)) {
    problems.push('The pages requested must be a list of numbers.');
  } else if (refs.length === 0) {
    problems.push('Add at least one page request.');
  } else if (refs.length > MAX_REQUESTS) {
    problems.push(`Use at most ${MAX_REQUESTS} page requests.`);
  } else {
    // Every index, so a list with holes is caught too.
    for (let i = 0; i < refs.length; i++) {
      if (!isWholeIn(refs[i], 0, MAX_PAGE)) {
        problems.push(`Request ${i + 1} must be a whole number from 0 to ${MAX_PAGE}.`);
      }
    }
  }
  if (problems.length > 0) return { ok: false, problems };
  return {
    ok: true,
    input: { policy: policy as PagePolicy, frames: frames as number, refs: [...(refs as number[])] },
  };
}

/** The page a policy removes from full memory at request `time`. */
function victim(input: PageInput, resident: number[], loadedAt: Map<number, number>, usedAt: Map<number, number>, time: number): number {
  const byLoad = [...resident].sort((a, b) => (loadedAt.get(a) as number) - (loadedAt.get(b) as number));
  if (input.policy === 'fifo') return byLoad[0];
  if (input.policy === 'lru') {
    return resident.reduce((best, page) =>
      (usedAt.get(page) as number) < (usedAt.get(best) as number) ? page : best,
    );
  }
  const next = (page: number) => {
    const at = input.refs.indexOf(page, time + 1);
    return at < 0 ? Infinity : at;
  };
  const furthest = Math.max(...resident.map(next));
  // byLoad is in loading order, so the first of the furthest is the earliest loaded.
  return byLoad.find((page) => next(page) === furthest) as number;
}

/** What happens at each request of a checked input. Works for any length of request list. */
export function replacePages(input: PageInput): Replacement {
  const cells: (number | null)[] = Array.from({ length: input.frames }, () => null);
  const loadedAt = new Map<number, number>();
  const usedAt = new Map<number, number>();
  const accesses: Access[] = [];
  input.refs.forEach((page, time) => {
    const found = cells.indexOf(page);
    if (found >= 0) {
      usedAt.set(page, time);
      accesses.push({ page, hit: true, frame: found, evicted: null, cells: [...cells] });
      return;
    }
    let frame = cells.indexOf(null);
    let evicted: number | null = null;
    if (frame < 0) {
      const resident = cells as number[];
      evicted = victim(input, resident, loadedAt, usedAt, time);
      frame = cells.indexOf(evicted);
      loadedAt.delete(evicted);
      usedAt.delete(evicted);
    }
    cells[frame] = page;
    loadedAt.set(page, time);
    usedAt.set(page, time);
    accesses.push({ page, hit: false, frame, evicted, cells: [...cells] });
  });
  const faults = accesses.filter((access) => !access.hit).length;
  return { accesses, faults, hits: accesses.length - faults };
}

const INTRO: Record<PagePolicy, string> = {
  fifo: 'FIFO: when memory is full, the page that was loaded first leaves. Pages fill free frames from the left.',
  lru: 'LRU: when memory is full, the page used least recently leaves. Pages fill free frames from the left.',
  opt: 'Optimal: when memory is full, the page needed furthest ahead leaves. Of pages never needed again, the earliest loaded leaves.',
};

/** Why the evicted page of a request was chosen, as the second sentence of its caption. */
function reason(input: PageInput, access: Access, time: number, resident: number[]): string {
  const page = access.evicted as number;
  if (input.policy === 'fifo') return `Page ${page} was loaded first, so it leaves.`;
  if (input.policy === 'lru') return `Page ${page} was used least recently, so it leaves.`;
  const never = resident.filter((other) => input.refs.indexOf(other, time + 1) < 0);
  if (never.length === 0) return `Page ${page} is needed furthest ahead, so it leaves.`;
  if (never.length === 1) return `Page ${page} is never needed again, so it leaves.`;
  return `${capital(pages(never))} are never needed again; page ${page} was loaded first and leaves.`;
}

/** The caption of request `time`. */
function caption(input: PageInput, accesses: readonly Access[], time: number): string {
  const access = accesses[time];
  if (access.hit) return `Page ${access.page} is already in frame ${access.frame + 1}: a hit. Nothing is loaded.`;
  if (access.evicted === null) {
    return `Page ${access.page} is not in memory: a page fault. It goes into free frame ${access.frame + 1}.`;
  }
  // The pages in memory just before this request, in frame order.
  const before = time === 0 ? [] : (accesses[time - 1].cells as number[]);
  return `Page ${access.page} faults and memory is full. ${reason(input, access, time, before)}`;
}

/**
 * The lesson steps for params, or the problems with them in plain words: one step to start, one
 * per request, and one with the totals.
 */
export function simulatePageReplacement(params: Readonly<Record<string, unknown>>): PageLesson {
  const read = readPageParams(params);
  if (!read.ok) return read;
  const { input } = read;
  const replacement = replacePages(input);
  const { accesses } = replacement;

  const actors: SceneActor[] = [
    { id: 'refs', type: 'tape', label: 'Pages requested', items: [...input.refs] },
    {
      id: 'frames',
      type: 'memoryGrid',
      label: `Memory (${plural(input.frames, 'frame')})`,
      slots: input.frames,
      cells: Array.from({ length: input.frames }, () => null),
    },
  ];

  const steps: PageStep[] = [{ say: INTRO[input.policy], set: { refs: { cursor: 0 } } }];
  accesses.forEach((access, time) => {
    steps.push({
      say: caption(input, accesses, time),
      set: {
        refs: { cursor: time },
        // A hit changes no frame, so nothing flashes.
        frames: access.hit ? { cells: access.cells } : { cells: access.cells, flash: [access.frame] },
      },
    });
  });
  steps.push({
    say: `Done: ${plural(replacement.faults, 'page fault')} and ${plural(replacement.hits, 'hit')} in ${plural(accesses.length, 'request')}.`,
    set: { refs: { cursor: null } },
  });

  return { ok: true, replacement, actors, steps };
}
