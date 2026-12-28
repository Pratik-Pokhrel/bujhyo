/**
 * The state of every diagram part ("actor") at a given step, computed from the lesson
 * alone (plan, Phase 2). Each actor starts from its own fields in the scene; then every
 * step up to and including step n merges its `set` changes into the actors it names.
 * The few fields that mark what changed (STEP_ONLY_FIELDS) last only for their own step.
 *
 * Going back is the same call with n - 1, so the animation is never the source of
 * truth: it is only how the screen travels from one computed state to the next. That
 * keeps Back, Replay, reduced motion and testing simple.
 *
 * The result shares arrays with the lesson data: treat it as read-only.
 */

/** A diagram part from the lesson's scene. Its other fields are its starting state. */
export type SceneActor = { id: string; type: string; [field: string]: unknown };

/** All a step contributes to the scene: changes per actor id. */
export type SceneStep = { set?: Readonly<Record<string, unknown>> };

export type ActorState = Readonly<Record<string, unknown>>;
export type SceneState = Readonly<Record<string, ActorState>>;

/**
 * Fields, by block type, that mark what changed at one step, such as the slots a memory
 * grid highlights. Every step starts without them, so a lesson sets them only on the steps
 * where something changes, and going back shows each step's own again.
 */
export const STEP_ONLY_FIELDS: ReadonlyMap<string, readonly string[]> = new Map([
  ['memoryGrid', ['flash']],
  ['timeline', ['flash', 'hl']],
  ['table', ['flash', 'hl', 'hlRows', 'cellTag', 'rowTag']],
]);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `fields` without the named ones; the same object when it has none of them. */
function without(fields: Record<string, unknown>, names: readonly string[]) {
  if (!names.some((name) => Object.hasOwn(fields, name))) return fields;
  return Object.fromEntries(Object.entries(fields).filter(([field]) => !names.includes(field)));
}

export function sceneAt(
  actors: readonly SceneActor[],
  steps: readonly SceneStep[],
  n: number,
): SceneState {
  // Maps, so that an id or type such as "constructor" can never reach an object built-in.
  const state = new Map<string, Record<string, unknown>>();
  const stepOnly = new Map<string, readonly string[]>();
  for (const { id, type, ...fields } of actors) {
    const names = STEP_ONLY_FIELDS.get(type) ?? [];
    stepOnly.set(id, names);
    // The scene's own value of such a field would never show; the content build rejects it.
    state.set(id, without(fields, names));
  }

  const lastStep = Math.min(n, steps.length - 1);
  for (let index = 0; index <= lastStep; index++) {
    for (const [actorId, names] of stepOnly) {
      state.set(actorId, without(state.get(actorId) as Record<string, unknown>, names));
    }
    for (const [actorId, change] of Object.entries(steps[index].set ?? {})) {
      const current = state.get(actorId);
      // The content build rejects both cases; the app stays tolerant and ignores them.
      if (current === undefined || !isPlainObject(change)) continue;
      state.set(actorId, { ...current, ...change });
    }
  }

  return Object.fromEntries(state);
}
