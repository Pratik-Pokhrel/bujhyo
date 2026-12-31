import { useQuery, type QueryKey } from '@tanstack/react-query';
import { useRef, useState } from 'react';

/**
 * The shortest time a Reload shows that it is loading, in milliseconds. Offline it fails at once,
 * and the same message would come back before the learner or a screen reader noticed anything.
 */
export const RELOAD_SHOWN = 500;

type AnswerOptions<Answer> = {
  key: QueryKey;
  /** Asks the content store. Never rejects. */
  ask: () => Promise<Answer>;
  /** How long an answer nobody shows is kept, in milliseconds. */
  gcTime?: number;
};

/** An answer of the content store for a screen, with a Reload for when it is `unavailable`. */
export function useAnswer<Answer extends { kind: string }>({
  key,
  ask,
  gcTime,
}: AnswerOptions<Answer>) {
  /** True only while a press of Reload starts its load. */
  const pressing = useRef(false);
  const { data, isFetching, refetch } = useQuery({
    queryKey: key,
    queryFn: async () => {
      // Only a Reload is held back, never a first load or a newer list.
      const [answer] = await Promise.all([
        ask(),
        pressing.current ? new Promise((resolve) => setTimeout(resolve, RELOAD_SHOWN)) : undefined,
      ]);
      return answer;
    },
    // The store works offline and keeps its own copies, so the query always runs, and once: only
    // a Reload, or a refresh that brought a newer list, asks again.
    networkMode: 'always',
    staleTime: Infinity,
    gcTime,
  });
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);
  // A Reload that brought nothing is over: what comes later was not asked for by it. One that
  // a newer list cuts off and starts again is still loading.
  if (pressed && !isFetching && data?.kind === 'unavailable') setPressed(false);
  const reload = () => {
    setPressed(true);
    // Read by the load as it starts. A second press while it loads waits for that load instead
    // of starting another.
    pressing.current = true;
    void refetch({ cancelRefetch: false });
    pressing.current = false;
  };
  return {
    /** Undefined during the first load. */
    answer: data,
    loading: isFetching,
    reload,
    /** For the Reload button: React sends no blur when it removes it, so the last value holds. */
    reloadFocus: { onFocus: () => setFocused(true), onBlur: () => setFocused(false) },
    /**
     * What takes the Reload button's place takes the focus: a press of it brought that, or it
     * had the focus.
     */
    takesFocus: pressed || focused,
  };
}
