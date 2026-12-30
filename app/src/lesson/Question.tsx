import { Pressable, StyleSheet, Text, View } from 'react-native';

import { glowStyle, type Theme } from '@/theme/colors';
import { useTheme } from '@/theme/useTheme';

import type { PlayableLesson } from './open';

export type Ask = NonNullable<PlayableLesson['steps'][number]['ask']>;

type QuestionProps = {
  ask: Ask;
  /** The option the learner chose, once they have answered. */
  chosen: number | undefined;
  onAnswer: (option: number) => void;
};

/** What an option shows after the answer. Never colour alone (plan, section 17). */
function optionTag(option: number, ask: Ask, chosen: number | undefined): string | undefined {
  if (chosen === undefined) return undefined;
  if (option === ask.answer) return option === chosen ? 'Your answer, right' : 'Right answer';
  return option === chosen ? 'Your answer' : undefined;
}

/**
 * A predict question (plan, section 5): the learner commits to an answer, then sees which one
 * is right and a one-line reason. The player keeps Next blocked until then.
 */
export function Question({ ask, chosen, onAnswer }: QuestionProps) {
  const theme = useTheme();
  const answered = chosen !== undefined;
  const right = chosen === ask.answer;

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.divider }]}>
      <Text style={[styles.question, { color: theme.text }]}>{ask.q}</Text>
      {ask.options.map((text, option) => (
        <Option
          key={option}
          text={text}
          tag={optionTag(option, ask, chosen)}
          tone={!answered ? 'open' : option === ask.answer ? 'right' : option === chosen ? 'wrong' : 'other'}
          disabled={answered}
          onPress={() => onAnswer(option)}
          theme={theme}
        />
      ))}
      {answered ? (
        <Text style={[styles.reason, { color: theme.text }]}>
          <Text style={[styles.verdict, { color: right ? theme.right : theme.wrong }]}>
            {right ? 'Correct.' : 'Not quite.'}
          </Text>{' '}
          {ask.why}
        </Text>
      ) : (
        <Text style={[styles.reason, { color: theme.textSecondary }]}>
          Choose an answer to continue.
        </Text>
      )}
    </View>
  );
}

type OptionProps = {
  text: string;
  tag: string | undefined;
  tone: 'open' | 'right' | 'wrong' | 'other';
  disabled: boolean;
  onPress: () => void;
  theme: Theme;
};

function Option({ text, tag, tone, disabled, onPress, theme }: OptionProps) {
  const marked = tone === 'right' || tone === 'wrong';
  const markColor = tone === 'right' ? theme.right : theme.wrong;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tag === undefined ? text : `${text}, ${tag}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        {
          backgroundColor: 'transparent',
          borderColor: marked ? markColor : theme.outline,
          borderWidth: marked ? 2.5 : 1.5,
        },
        // The right answer lights up in the dark set; its tag still says it in words.
        tone === 'right' ? glowStyle(theme.rightGlow, 14) : null,
        pressed && !disabled ? styles.pressed : null,
      ]}
    >
      <Text style={[styles.optionText, { color: theme.text }]}>{text}</Text>
      {tag === undefined ? null : (
        <Text style={[styles.tag, { color: markColor }]}>{tag}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  question: { fontSize: 18, fontWeight: '600', lineHeight: 25 },
  option: {
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  optionText: { fontSize: 17 },
  tag: { fontSize: 14, fontWeight: '700', marginTop: 2 },
  reason: { fontSize: 16, lineHeight: 23 },
  verdict: { fontWeight: '700' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
});
