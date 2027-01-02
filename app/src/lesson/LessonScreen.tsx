import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { blocks, type BlockType } from '@/blocks';
import { useReduceMotion } from '@/blocks/motion';
import { makePlayerReducer, startPlayer } from '@/player/player';
import { sceneAt } from '@/player/scene';
import { glowStyle } from '@/theme/colors';
import { useTheme } from '@/theme/useTheme';
import { Button } from '@/ui/Button';

import { BookmarkButton } from './BookmarkButton';
import { Controls } from './Controls';
import { isDeepEqual } from './form';
import type { PlayableLesson } from './open';
import { Question } from './Question';
import { focusable, useTakeFocus } from './useTakeFocus';

/**
 * How long Replay shows the state before the current step, in milliseconds, before moving to
 * the current step again: long enough to see where the step starts from.
 */
export const REPLAY_HOLD = 600;

type LessonScreenProps = {
  lesson: PlayableLesson;
  /** Done, at the end of the lesson. */
  onDone: () => void;
  /**
   * Called on Finish after the last step of the lesson itself, not of the learner's own input,
   * and again each time the lesson is played to its end.
   */
  onFinish?: () => void;
  /** Whether the lesson is bookmarked. Without it, the screen shows no bookmark button. */
  bookmark?: { on: boolean; onToggle: () => void };
  /**
   * Opens the lesson at this step, counted from 0, and plays the step as Replay does. Preview
   * mode uses it to show a lesson again after its file changed. A step past the end means the
   * last step.
   */
  resumeAt?: number;
  /** Focus moves to the title when the lesson appears, for one that a Reload brought. */
  focusTitle?: boolean;
  /** Called on Replay with the current step: preview mode then loads the lesson file again. */
  onReplay?: (step: number) => void;
  /**
   * Called when the learner presses Next or Back or chooses an answer: preview mode then drops
   * a Replay load that has not been answered yet.
   */
  onMove?: () => void;
};

/**
 * The lesson screen (plan, figure 1): title, blocks, caption, question, progress and controls.
 * The player (player/player.ts) decides which step shows. The state of the blocks at that step
 * is computed from the lesson (player/scene.ts), and the blocks only animate towards it, so
 * Back, Replay and reduced motion never depend on what is on screen.
 */
export function LessonScreen(props: LessonScreenProps) {
  // What the form was last run with. A changed input plays as the learner's own, and the
  // preview hooks stay with the lesson file; the lesson's own input plays the lesson itself
  // again. Each run is a fresh player, from the first step.
  const [tried, setTried] = useState<{ own: PlayableLesson | null; run: number }>({
    own: null,
    run: 0,
  });
  const onTry = (lesson: PlayableLesson) => {
    const { simulated } = lesson;
    const unchanged =
      simulated !== undefined && isDeepEqual(simulated.params, simulated.lessonParams);
    setTried(({ run }) => ({ own: unchanged ? null : lesson, run: run + 1 }));
  };

  if (tried.own !== null) {
    return (
      <LessonPlayer
        key={tried.run}
        lesson={tried.own}
        onDone={props.onDone}
        bookmark={props.bookmark}
        onTry={onTry}
        rerun
        ownInput
      />
    );
  }
  return (
    <LessonPlayer
      key={tried.run}
      {...props}
      resumeAt={tried.run === 0 ? props.resumeAt : undefined}
      rerun={tried.run > 0}
      onTry={onTry}
    />
  );
}

type LessonPlayerProps = LessonScreenProps & {
  /** Called with the lesson for the learner's own input (simulated lessons only). */
  onTry: (lesson: PlayableLesson) => void;
  /** The steps come from the learner's own input. */
  ownInput?: boolean;
  /** This player was started by the form. */
  rerun?: boolean;
};

function LessonPlayer({
  lesson,
  onDone,
  onFinish,
  bookmark,
  resumeAt,
  onReplay,
  onMove,
  onTry,
  ownInput = false,
  rerun = false,
  focusTitle = false,
}: LessonPlayerProps) {
  const theme = useTheme();
  const { steps } = lesson;
  // Running an input mounts this player afresh, and a Reload replaces the message with it:
  // focus would be left behind on the old page, so the title takes it.
  const title = useTakeFocus(rerun || focusTitle);
  const reducer = useMemo(() => makePlayerReducer(steps), [steps]);
  const [player, dispatch] = useReducer(reducer, resumeAt, (step?: number) =>
    startPlayer(step === undefined ? 0 : Math.max(0, Math.min(step, steps.length - 1))),
  );

  // Replay jumps the blocks back to the state before this step, holds it, then lets them move
  // to this step again. `settled` is the replay count whose hold has ended. Next and Back end a
  // hold at once: it belongs to the step Replay was pressed on. A lesson opened partway starts
  // in a hold of its own, so that the step plays.
  const [settled, setSettled] = useState(
    resumeAt === undefined ? player.replays : player.replays - 1,
  );
  useEffect(() => {
    if (player.replays === settled) return;
    const timer = setTimeout(() => setSettled(player.replays), REPLAY_HOLD);
    return () => clearTimeout(timer);
  }, [player.replays, settled]);
  const rewound = player.replays !== settled && !player.finished;

  // After an answer, the verdict and reason may sit below the screen: once they are laid out,
  // scroll to them. A new step, and a replay, start from the top, where the diagram is.
  const scroll = useRef<ScrollViewInstance>(null);
  const showReason = useRef(false);
  const reduceMotion = useReduceMotion();

  // Before the first step, the scene shows its starting state (sceneAt with -1).
  const shownStep = rewound ? player.step - 1 : player.step;
  const scene = useMemo(
    () => sceneAt(lesson.scene.actors, steps, shownStep),
    [lesson.scene.actors, steps, shownStep],
  );

  const step = steps[player.step];
  const { ask } = step;
  const chosen: number | undefined = player.answers[player.step];
  const waiting = ask !== undefined && chosen === undefined;
  const lastStep = player.step === steps.length - 1;

  const toTop = () => {
    showReason.current = false;
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const move = (type: 'next' | 'back') => {
    setSettled(player.replays);
    toTop();
    dispatch({ type });
    onMove?.();
    if (type === 'next' && lastStep) onFinish?.();
  };
  const replay = () => {
    toTop();
    dispatch({ type: 'replay' });
    onReplay?.(player.step);
  };
  const answer = (option: number) => {
    showReason.current = true;
    dispatch({ type: 'answer', option });
    onMove?.();
  };
  const revealReason = () => {
    if (!showReason.current) return;
    showReason.current = false;
    scroll.current?.scrollToEnd({ animated: !reduceMotion });
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView
        ref={scroll}
        testID="lesson-scroll"
        style={styles.screen}
        contentContainerStyle={styles.scroll}
        onContentSizeChange={revealReason}
        // Else the first tap with the keyboard open only closes it, and "Run my input" is lost.
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.column, styles.content]}>
          <View style={styles.progressRow}>
            {/* On the left: Expo Go puts its own floating button in the top right corner. */}
            {bookmark === undefined ? null : <BookmarkButton {...bookmark} />}
            <Progress
              label={
                player.finished ? 'Lesson complete' : `Step ${player.step + 1} of ${steps.length}`
              }
              share={player.finished ? 1 : (player.step + 1) / steps.length}
            />
          </View>
          <Text
            ref={title}
            accessibilityRole="header"
            {...focusable}
            style={[styles.title, { color: theme.text }]}
          >
            {lesson.title}
          </Text>
          {ownInput ? (
            <Text style={[styles.own, { color: theme.textSecondary }]}>With your own input</Text>
          ) : null}
          <View style={styles.blocks}>
            {lesson.scene.actors.map((actor) => {
              // openLesson lets through only lessons whose blocks are all built.
              const Block = blocks[actor.type as BlockType];
              return Block === undefined ? null : (
                <Block key={actor.id} state={scene[actor.id]} instant={rewound} />
              );
            })}
          </View>
          {/*
            The only live region: it stays on screen while the lesson plays, so a screen reader
            hears what changes in it. Running an input mounts a new one, and focus moves to the
            title instead.
            Without collapsable={false}, Android could flatten the view and its live region away.
          */}
          <View
            testID="announcements"
            accessibilityLiveRegion="polite"
            collapsable={false}
            style={styles.words}
          >
            {player.finished ? (
              <LessonEnd lesson={lesson} onTry={onTry} />
            ) : (
              <>
                {step.say === undefined ? null : (
                  <Text style={[styles.caption, { color: theme.text }]}>{step.say}</Text>
                )}
                {ask === undefined ? null : (
                  <Question ask={ask} chosen={chosen} onAnswer={answer} />
                )}
              </>
            )}
          </View>
        </View>
      </ScrollView>
      <View style={[styles.bar, { borderTopColor: theme.divider }]}>
        <View style={[styles.column, styles.barContent]}>
          <View style={styles.controls}>
            <Button
              label="Back"
              disabled={player.step === 0 && !player.finished}
              onPress={() => move('back')}
            />
            {player.finished ? (
              <View style={styles.main}>
                <Button label="Done" primary onPress={onDone} />
              </View>
            ) : (
              <>
                <Button label="Replay" onPress={replay} />
                <View style={styles.main}>
                  <Button
                    label={lastStep ? 'Finish' : 'Next'}
                    primary
                    disabled={waiting}
                    hint={waiting ? 'Answer the question first.' : undefined}
                    onPress={() => move('next')}
                  />
                </View>
              </>
            )}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

/**
 * How far through the lesson the learner is: a thin line in the accent and the words for it.
 * The line only repeats the words, so it says nothing to a screen reader.
 */
function Progress({ label, share }: { label: string; share: number }) {
  const theme = useTheme();

  return (
    <>
      <View
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={[styles.track, { backgroundColor: theme.divider }]}
      >
        <View
          style={[
            styles.fill,
            { width: `${Math.round(share * 100)}%`, backgroundColor: theme.accent },
            glowStyle(theme.glow, 8),
          ]}
        />
      </View>
      <Text style={[styles.progress, { color: theme.textSecondary }]}>{label}</Text>
    </>
  );
}

/**
 * The end of a lesson: the common mistake and the recap (plan, section 2), then, for a
 * simulated lesson with controls, "try your own input" (plan, section 5).
 */
function LessonEnd({
  lesson,
  onTry,
}: {
  lesson: PlayableLesson;
  onTry: (lesson: PlayableLesson) => void;
}) {
  const theme = useTheme();
  const card = [styles.card, { backgroundColor: theme.surface, borderColor: theme.divider }];

  return (
    <View style={styles.end}>
      <View style={card}>
        <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>
          Common mistake
        </Text>
        <Text style={[styles.body, { color: theme.text }]}>{lesson.mistake}</Text>
      </View>
      <View style={card}>
        <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>
          Recap
        </Text>
        {lesson.recap.map((line, index) => (
          <Text key={index} style={[styles.body, { color: theme.text }]}>
            {line}
          </Text>
        ))}
      </View>
      {lesson.simulated === undefined || lesson.simulated.controls.length === 0 ? null : (
        <Controls lesson={{ ...lesson, simulated: lesson.simulated }} onTry={onTry} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1 },
  /** One column, never wider than a phone held upright, centred on a wide screen. */
  column: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  content: { padding: 16, gap: 18 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  track: { flex: 1, height: 3, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
  progress: { fontSize: 13, fontVariant: ['tabular-nums'] },
  title: { fontSize: 30, fontWeight: '300', letterSpacing: -0.3 },
  own: { fontSize: 15, marginTop: -10 },
  blocks: { gap: 20 },
  words: { gap: 16 },
  caption: { fontSize: 19, fontWeight: '300', lineHeight: 27 },
  end: { gap: 12 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 6 },
  heading: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 24 },
  bar: { borderTopWidth: 1 },
  barContent: { paddingHorizontal: 16, paddingVertical: 12 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  /** Next or Done takes the rest of the row. */
  main: { flexGrow: 1 },
});
