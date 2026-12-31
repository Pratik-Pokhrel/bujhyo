import { Pressable, StyleSheet, Text } from 'react-native';

import { glowStyle } from '@/theme/colors';
import { useTheme } from '@/theme/useTheme';

type ButtonProps = {
  label: string;
  onPress: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  /** The main action on the screen, drawn filled and, in the dark set, glowing. */
  primary?: boolean;
  disabled?: boolean;
  /**
   * Said by a screen reader after the label, such as why the button cannot be used yet.
   * Android and iOS only: react-native-web drops it, so on the web the same information must
   * be visible on screen (plan, section 17).
   */
  hint?: string;
};

/**
 * A pill-shaped text button at least 48 by 48 density-independent pixels (plan, section 17).
 * The main one is filled with the accent; the others are outlined and stay quiet.
 */
export function Button({
  label,
  onPress,
  onFocus,
  onBlur,
  primary = false,
  disabled = false,
  hint,
}: ButtonProps) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={onPress}
      onFocus={onFocus}
      onBlur={onBlur}
      style={({ pressed }) => [
        styles.button,
        primary
          ? [
              { backgroundColor: theme.accent, borderColor: theme.accent },
              disabled ? null : glowStyle(theme.glow, pressed ? 8 : 18),
            ]
          : { backgroundColor: 'transparent', borderColor: theme.outline },
        disabled ? styles.disabled : pressed ? styles.pressed : null,
      ]}
    >
      <Text style={[styles.label, { color: primary ? theme.onAccent : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 16, fontWeight: '600', letterSpacing: 0.2 },
  pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  disabled: { opacity: 0.4 },
});
