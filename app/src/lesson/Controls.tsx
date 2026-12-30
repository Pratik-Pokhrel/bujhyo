import { useId, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Control } from '@/schema/lesson';
import { CELL_FONT_FAMILY } from '@/blocks/text';
import { useTheme } from '@/theme/useTheme';
import { Button } from '@/ui/Button';

import {
  choiceOptions,
  controlLabel,
  fieldHelp,
  formValues,
  readForm,
  refusalMessages,
  type FormValues,
} from './form';
import { tryInput, type PlayableLesson } from './open';

type ControlsProps = {
  /** A simulated lesson: its controls, and the input its steps were computed from. */
  lesson: PlayableLesson & { simulated: NonNullable<PlayableLesson['simulated']> };
  /** Called with the lesson for the learner's input, once the simulator accepts it. */
  onTry: (lesson: PlayableLesson) => void;
};

/**
 * "Try your own input" (plan, section 5): a small form made from the lesson's controls. What
 * the learner types is checked against the limits the lesson sets, then by the simulator; a
 * problem shows as a message under the form and never stops the lesson.
 */
export function Controls({ lesson, onTry }: ControlsProps) {
  const theme = useTheme();
  const { controls, params, lessonParams } = lesson.simulated;
  const [values, setValues] = useState<FormValues>(() => formValues(controls, params));
  const [problems, setProblems] = useState<string[]>([]);

  const change = (param: string, value: string) => {
    setValues((current) => ({ ...current, [param]: value }));
  };

  const refill = () => {
    setValues(formValues(controls, lessonParams));
    setProblems([]);
  };

  const run = () => {
    const form = readForm(controls, values, params);
    if (!form.ok) {
      setProblems(form.problems);
      return;
    }
    const tried = tryInput(lesson, form.params);
    if (!tried.ok) {
      const problemsOf = (params: Record<string, unknown>) => {
        const again = tryInput(lesson, params);
        return again.ok ? [] : again.problems;
      };
      setProblems(
        refusalMessages(controls, values, form.params, lessonParams, tried.problems, problemsOf),
      );
      return;
    }
    setProblems([]);
    onTry(tried.lesson);
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.divider }]}>
      <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>
        Try your own input
      </Text>
      {controls.map((control) => (
        <Field
          key={control.param}
          control={control}
          value={values[control.param] ?? ''}
          onChange={(value) => change(control.param, value)}
        />
      ))}
      {problems.length === 0 ? null : (
        <View testID="form-problems" style={styles.problems}>
          {problems.map((problem, index) => (
            <Text key={index} style={[styles.problem, { color: theme.wrong }]}>
              {problem}
            </Text>
          ))}
        </View>
      )}
      <Button label="Run my input" primary onPress={run} />
      <Button label="Use the lesson's input" onPress={refill} />
    </View>
  );
}

/** What the radio key handler reads of a web key event. */
type RadioKey = {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  preventDefault: () => void;
};

type FieldProps = { control: Control; value: string; onChange: (value: string) => void };

function Field({ control, value, onChange }: FieldProps) {
  const theme = useTheme();
  const label = controlLabel(control);
  const helpId = useId();
  const radios = useRef<(React.ComponentRef<typeof View> | null)[]>([]);

  if (control.type === 'choice') {
    const options = choiceOptions(control);
    // On the web a radio group is one tab stop: the chosen radio, or else the first.
    const tabStop = Math.max(0, options.findIndex((option) => option.value === value));
    /** The keys of a radio group on the web: Space chooses, the arrows choose a neighbour. */
    const onKey = (index: number, event: RadioKey) => {
      // A modified key is the browser's: Alt+Left goes back a page.
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, ' ': 0, Spacebar: 0 }[
        event.key
      ];
      if (step === undefined) return;
      event.preventDefault(); // else the page scrolls
      const next = (index + step + options.length) % options.length;
      onChange(options[next].value);
      (radios.current[next] as unknown as { focus?: () => void } | null)?.focus?.();
    };
    return (
      <View style={styles.field}>
        <Text style={[styles.label, { color: theme.textSecondary }]}>
          {label}
        </Text>
        <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.options}>
          {options.map((option, index) => {
            const selected = option.value === value;
            return (
              <Pressable
                key={option.value}
                ref={(node) => {
                  radios.current[index] = node;
                }}
                accessibilityRole="radio"
                aria-checked={selected}
                onPress={() => onChange(option.value)}
                // react-native-web turns Space into a press only for buttons (Enter it
                // does for a radio too), and knows nothing of a radio group's arrows.
                {...(Platform.OS === 'web'
                  ? // `object`: React Native types only its native key events.
                    ({
                      tabIndex: index === tabStop ? 0 : -1,
                      onKeyDown: (event: RadioKey) => onKey(index, event),
                    } as object)
                  : null)}
                style={[
                  styles.option,
                  selected
                    ? { backgroundColor: theme.accentFill, borderColor: theme.accent }
                    : { borderColor: theme.outline },
                ]}
              >
                {/* A ring with a dot when chosen: never colour alone (plan, section 17). */}
                <View
                  testID={`radio-${option.value}`}
                  style={[styles.ring, { borderColor: selected ? theme.accent : theme.outline }]}
                >
                  {selected ? (
                    <View testID="radio-dot" style={[styles.dot, { backgroundColor: theme.accent }]} />
                  ) : null}
                </View>
                <Text style={[styles.optionText, { color: theme.text }]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  const list = control.type === 'numberList';
  const help = fieldHelp(control);
  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={help}
        // react-native-web drops the hint, so the web field points at the help line.
        {...(Platform.OS === 'web' && help !== undefined
          ? ({ 'aria-describedby': helpId } as object)
          : null)}
        value={value}
        onChangeText={onChange}
        // Only iOS has a number keyboard with a comma; elsewhere only the text keyboard does.
        keyboardType={
          list
            ? Platform.select({ ios: 'numbers-and-punctuation' as const, default: 'default' as const })
            : 'number-pad'
        }
        autoCorrect={false}
        autoCapitalize="none"
        style={[
          styles.input,
          { color: theme.text, borderColor: theme.outline, backgroundColor: theme.background },
        ]}
      />
      {help === undefined ? null : (
        <Text nativeID={helpId} style={[styles.help, { color: theme.textSecondary }]}>
          {help}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 14 },
  heading: { fontSize: 17, fontWeight: '600' },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600' },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 17,
    fontFamily: CELL_FONT_FAMILY,
  },
  help: { fontSize: 13 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ring: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  optionText: { fontSize: 15, fontWeight: '600' },
  problems: { gap: 4 },
  problem: { fontSize: 15, lineHeight: 21 },
});
