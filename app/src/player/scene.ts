/**
 * The state of every diagram part ("actor") at a given step, computed from the lesson
 * alone (plan, Phase 2). Each actor starts from its own fields in the scene; then every
 * step up to and including step n merges its `set` changes into the actors it names.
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

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function sceneAt(
  actors: readonly SceneActor[],
  steps: readonly SceneStep[],
  n: number,
): SceneState {
  // A Map, so that an id such as "constructor" can never reach an object built-in.
  const state = new Map<string, Record<string, unknown>>();
  for (const { id, type: _type, ...fields } of actors) state.set(id, fields);

  const lastStep = Math.min(n, steps.length - 1);
  for (let index = 0; index <= lastStep; index++) {
    for (const [actorId, change] of Object.entries(steps[index].set ?? {})) {
      const current = state.get(actorId);
      // The content build rejects both cases; the app stays tolerant and ignores them.
      if (current === undefined || !isPlainObject(change)) continue;
      state.set(actorId, { ...current, ...change });
    }
  }

  return Object.fromEntries(state);
}
