import { MAX_CELLS, MAX_VALUE_LENGTH } from '../blocks/layout.ts';
import { sceneAt, STEP_ONLY_FIELDS } from '../player/scene.ts';
import type { ActorState, SceneActor, SceneStep } from '../player/scene.ts';
import { MAX_LABEL } from './lesson.ts';
import type { BLOCK_TYPES } from './lesson.ts';

/**
 * The fields of each built block (plan, section 10), and the content build's checks on
 * them: every value where the lesson writes it, then the state of every actor at every
 * step, computed the way the app computes it (player/scene.ts). Only the content build
 * is this strict. The app ignores what a block cannot use, so an older app still shows
 * a newer lesson.
 *
 * Add a block here when it is built: a lesson file can use only the blocks listed here.
 */

type BlockType = (typeof BLOCK_TYPES)[number];

/** Problems with one value, each as "<path>: <message>". */
type FieldCheck = (path: string, value: unknown) => string[];

/** A problem in the state at a step, and the fields whose values make it. */
type LastingProblem = { problem: string; fields: readonly string[] };

type BlockRules = {
  /** The fields the block reads, besides `label`. */
  fields: Readonly<Record<string, FieldCheck>>;
  /**
   * Problems in the state shown at a step, which last until a later step changes them. Each
   * is reported when it first shows, and again at every step that writes a field behind it.
   */
  state: (state: ActorState) => LastingProblem[];
  /** Problems with the step-only fields, which show at the step that sets them and no longer. */
  stepState?: (state: ActorState) => string[];
};

const isWhole = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value);

const isIndex = (value: unknown): value is number => isWhole(value) && value >= 0;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * What is wrong with a value in a cell, if anything. It must be a number or a string, short
 * enough to be drawn inside the cell, or null for an empty one.
 */
function cellProblem(value: unknown): string | undefined {
  if (value === null) return undefined;
  if (typeof value === 'string') {
    if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) {
      return 'must not contain line breaks, tabs or other control characters';
    }
    // Default-ignorable characters, such as a zero-width space, draw nothing on their own.
    if (value.replace(/\p{DI}/gu, '').trim() === '') {
      return 'must not be blank; write null for an empty cell';
    }
    if (value.length <= MAX_VALUE_LENGTH) return undefined;
  } else if (Number.isFinite(value) && String(value).length <= MAX_VALUE_LENGTH) {
    return undefined;
  }
  return `must be a number or a string of at most ${MAX_VALUE_LENGTH} characters, or null for an empty cell`;
}

const cellValues: FieldCheck = (path, value) => {
  if (!Array.isArray(value) || value.length > MAX_CELLS) {
    return [`${path}: must be a list of at most ${MAX_CELLS} values`];
  }
  return value.flatMap((item, index) => {
    const problem = cellProblem(item);
    return problem === undefined ? [] : [`${path}.${index}: ${problem}`];
  });
};

const label: FieldCheck = (path, value) =>
  typeof value === 'string' && value.trim() !== '' && value.length <= MAX_LABEL
    ? []
    : [`${path}: must be text of at most ${MAX_LABEL} characters, not blank`];

const BLOCKS: Partial<Record<BlockType, BlockRules>> = {
  tape: {
    fields: {
      items: cellValues,
      cursor: (path, value) =>
        value === null || isIndex(value)
          ? []
          : [`${path}: must be the index of an item, counted from 0, or null for no cursor`],
    },
    state: ({ items, cursor }) => {
      if (items === undefined) return [{ problem: 'is a tape without "items"', fields: ['items'] }];
      if (!Array.isArray(items) || !isIndex(cursor) || cursor < items.length) return [];
      const problem = `cursor ${cursor} points past the last item (the tape has ${plural(items.length, 'item')}, counted from 0)`;
      return [{ problem, fields: ['cursor', 'items'] }];
    },
  },
  memoryGrid: {
    fields: {
      slots: (path, value) =>
        isWhole(value) && value >= 1 && value <= MAX_CELLS
          ? []
          : [`${path}: must be a whole number from 1 to ${MAX_CELLS}`],
      cells: cellValues,
      flash: (path, value) =>
        Array.isArray(value) &&
        value.every((index) => isIndex(index)) &&
        new Set(value).size === value.length
          ? []
          : [`${path}: must be a list of different slot indexes, counted from 0`],
    },
    state: ({ slots, cells }) => {
      if (slots === undefined) {
        return [{ problem: 'is a memory grid without "slots"', fields: ['slots'] }];
      }
      if (!isWhole(slots) || !Array.isArray(cells) || cells.length <= slots) return [];
      const problem = `has ${plural(cells.length, 'cell')} but only ${plural(slots, 'slot')}`;
      return [{ problem, fields: ['cells', 'slots'] }];
    },
    stepState: ({ slots, flash }) => {
      if (!isWhole(slots) || !Array.isArray(flash)) return [];
      const outside = flash.filter((index) => isIndex(index) && index >= slots);
      if (outside.length === 0) return [];
      return [
        `flash ${outside.join(', ')} points past the last slot (the grid has ${plural(slots, 'slot')}, counted from 0)`,
      ];
    },
  },
};

/** The blocks a lesson file can use. */
export const BUILT_BLOCKS = Object.keys(BLOCKS) as BlockType[];

const rulesFor = (type: string): BlockRules | undefined =>
  Object.hasOwn(BLOCKS, type) ? BLOCKS[type as BlockType] : undefined;

/**
 * Every problem in the scene of a scripted lesson, as "<path>: <message>" or as an
 * unknown field. Changes to an actor that is not in the scene are left to checkLessonSet.
 */
export function checkScene(actors: readonly SceneActor[], steps: readonly SceneStep[]): string[] {
  const problems: string[] = [];
  const types = new Map(actors.map((actor) => [actor.id, actor.type]));
  // An id used twice does not say which actor a step changes or what it shows, so only the
  // actors' own fields are checked for it. checkLessonSet reports the id itself.
  const shared = new Set(
    actors.map((actor) => actor.id).filter((id, index, ids) => ids.indexOf(id) < index),
  );

  const checkField = (rules: BlockRules, path: string, field: string, value: unknown) => {
    if (Object.hasOwn(rules.fields, field)) problems.push(...rules.fields[field](path, value));
    else problems.push(`unknown field "${path}" (check the spelling)`);
  };

  // Every value where the lesson writes it: first in the scene, then in the steps.
  actors.forEach(({ id: _id, type, label: _label, ...fields }, index) => {
    const where = `scene.actors.${index}`;
    const rules = rulesFor(type);
    if (rules === undefined) {
      problems.push(`${where}: block "${type}" is not built yet`);
      return;
    }
    for (const [field, value] of Object.entries(fields)) {
      const path = `${where}.${field}`;
      if (STEP_ONLY_FIELDS.get(type)?.includes(field)) {
        problems.push(`${path}: "${field}" lasts for one step only, so set it in that step`);
      } else {
        checkField(rules, path, field, value);
      }
    }
  });

  steps.forEach((step, index) => {
    for (const [actorId, change] of Object.entries(step.set ?? {})) {
      const type = types.get(actorId);
      if (type === undefined || shared.has(actorId)) continue;
      const where = `steps.${index}.set.${actorId}`;
      if (!isPlainObject(change)) {
        problems.push(`${where}: must be an object with the fields to change`);
        continue;
      }
      const rules = rulesFor(type);
      // A block that is not built is reported once, on its actor.
      if (rules === undefined) continue;
      for (const [field, value] of Object.entries(change)) {
        const path = `${where}.${field}`;
        if (field === 'id' || field === 'type') {
          problems.push(`${path}: a step cannot change an actor's ${field}`);
        } else if (field === 'label') {
          problems.push(...label(path, value));
        } else {
          checkField(rules, path, field, value);
        }
      }
    }
  });

  // What the learner sees: each actor's state at every step. A problem that lasts is reported
  // at the first step of every unbroken run of steps that shows it, and at every step whose own
  // changes write a field behind it, so that one run finds every place to fix. A highlight exists
  // only at the step that sets it, so its problems are reported at every step that shows them.
  const previous = new Map<string, readonly string[]>();
  steps.forEach((step, index) => {
    const scene = sceneAt(actors, steps, index);
    for (const { id, type } of actors) {
      const rules = rulesFor(type);
      if (rules === undefined || shared.has(id)) continue;
      const change = step.set?.[id];
      const writes = (field: string) => isPlainObject(change) && Object.hasOwn(change, field);
      const lasting = rules.state(scene[id]);
      const due = lasting
        .filter(({ problem, fields }) => !previous.get(id)?.includes(problem) || fields.some(writes))
        .map(({ problem }) => problem);
      previous.set(
        id,
        lasting.map(({ problem }) => problem),
      );
      for (const problem of [...due, ...(rules.stepState?.(scene[id]) ?? [])]) {
        problems.push(`steps.${index}: "${id}" ${problem}`);
      }
    }
  });

  return problems;
}
