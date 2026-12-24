/** What every block gets: its actor's state at the current step (computed from the lesson). */
export type BlockProps = { state: Readonly<Record<string, unknown>> };
