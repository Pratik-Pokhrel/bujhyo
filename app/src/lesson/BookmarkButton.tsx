import { Platform, Pressable, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme/useTheme';

type BookmarkButtonProps = { on: boolean; onToggle: () => void };

/** A toggle button to a screen reader: phones and the web say it in different props. */
const pressedState = (on: boolean) =>
  Platform.OS === 'web'
    ? ({ accessibilityRole: 'button', 'aria-pressed': on } as const)
    : ({ accessibilityRole: 'togglebutton', accessibilityState: { checked: on } } as const);

/** Keeps the lesson on the bookmarks screen, or takes it off. Filled when it is kept. */
export function BookmarkButton({ on, onToggle }: BookmarkButtonProps) {
  const theme = useTheme();

  return (
    <Pressable
      {...pressedState(on)}
      accessibilityLabel="Bookmark"
      onPress={onToggle}
      style={({ pressed }) => [styles.button, pressed ? styles.pressed : null]}
    >
      <Svg width={22} height={22} viewBox="0 0 24 24">
        <Path
          d="M6 3.5h12v17l-6-4.5-6 4.5z"
          fill={on ? theme.accent : 'none'}
          stroke={on ? theme.accent : theme.textSecondary}
          strokeWidth={1.8}
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  /**
   * 48 by 48, like every touch target (plan, section 17). The negative margins let it reach into
   * the empty space around the progress line instead of making that line taller.
   */
  button: {
    width: 48,
    height: 48,
    marginVertical: -15,
    marginLeft: -13,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
