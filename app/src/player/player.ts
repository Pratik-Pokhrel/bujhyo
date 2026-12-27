/**
 * The lesson player: which step the learner is on, the answers given so far, and
 * whether the lesson is finished (plan, section 8 and Phase 2). It has no drawing
 * code: the lesson screen dispatches actions and draws whatever state comes back.
 *
 * Use it with React's useReducer:
 *   const reducer = useMemo(() => makePlayerReducer(lesson.steps), [lesson.steps]);
 *   const [player, dispatch] = useReducer(reducer, undefined, startPlayer);
 *
 * When an action changes nothing, the reducer returns the same state object, so
 * React skips the re-render.
 */

/** All the player needs to know about a step: whether it asks a question, and its options. */
export type PlayerStep = { ask?: { options: readonly unknown[] } };

export type PlayerState = {
  /** The current step, counted from 0. */
  step: number;
  /** The option chosen for each question, by step. Each question is answered once. */
  answers: Readonly<Record<number, number>>;
  /** True after Next on the last step. */
  finished: boolean;
  /** How many times Replay was pressed. The screen plays the current step again when it changes. */
  replays: number;
};

export type PlayerAction =
  | { type: 'next' }
  | { type: 'back' }
  | { type: 'replay' }
  | { type: 'answer'; option: number };

/**
 * The player at the first step, or at `step` when a lesson opens partway: preview mode opens a
 * lesson again at the same step after its file changed. No question is answered yet.
 */
export function startPlayer(step = 0): PlayerState {
  return { step, answers: {}, finished: false, replays: 0 };
}

export function makePlayerReducer(steps: readonly PlayerStep[]) {
  const last = steps.length - 1;

  // Predict before the key step (plan, section 5): the learner commits to an answer first.
  const waitingForAnswer = (state: PlayerState) =>
    steps[state.step]?.ask !== undefined && state.answers[state.step] === undefined;

  return function playerReducer(state: PlayerState, action: PlayerAction): PlayerState {
    switch (action.type) {
      case 'next':
        if (state.finished || waitingForAnswer(state)) return state;
        if (state.step >= last) return { ...state, finished: true };
        return { ...state, step: state.step + 1 };

      case 'back':
        // From the end of the lesson, Back shows the last step again.
        if (state.finished) return { ...state, finished: false };
        if (state.step === 0) return state;
        return { ...state, step: state.step - 1 };

      case 'replay':
        return { ...state, replays: state.replays + 1 };

      case 'answer': {
        const options = steps[state.step]?.ask?.options;
        const isOption =
          options !== undefined &&
          Number.isInteger(action.option) &&
          action.option >= 0 &&
          action.option < options.length;
        if (state.finished || !isOption || state.answers[state.step] !== undefined) return state;
        return { ...state, answers: { ...state.answers, [state.step]: action.option } };
      }

      default:
        return state;
    }
  };
}
