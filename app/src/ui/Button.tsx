import { Pressable, StyleSheet, Text } from 'react-native';

import { useTheme } from '@/theme/useTheme';

type ButtonProps = {
  label: string;
  onPress: () => void;
  /** The main action on the screen, drawn filled. */
  primary?: boolean;
  disabled?: boolean;
  /**
   * Said by a screen reader after the label, such as why the button cannot be used yet.
   * Android and iOS only: react-native-web drops it, so on the web the same information must
   * be visible on screen (plan, section 17).
   */
  hint?: string;
};

/** A text button at least 48 by 48 density-independent pixels (plan, section 17). */
export function Button({ label, onPress, primary = false, disabled = false, hint }: ButtonProps) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary
          ? { backgroundColor: theme.accent, borderColor: theme.accent }
          : { backgroundColor: theme.background, borderColor: theme.outline },
        disabled ? styles.disabled : pressed ? styles.pressed : null,
      ]}
    >
      <Text style={[styles.label, { color: primary ? theme.onAccent : theme.accent }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.4 },
});
