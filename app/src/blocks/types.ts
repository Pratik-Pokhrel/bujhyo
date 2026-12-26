/** What every block gets. */
export type BlockProps = {
  /** Its actor's state at the current step (computed from the lesson). */
  state: Readonly<Record<string, unknown>>;
  /**
   * Show this state at once instead of moving to it, as with reduce motion on. The lesson
   * screen uses it when Replay jumps back to the step before.
   */
  instant?: boolean;
};
