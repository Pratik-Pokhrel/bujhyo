import { Platform, StyleSheet, Switch, Text, View } from 'react-native';

import { setScheme, useScheme } from '@/theme/scheme';
import { useTheme } from '@/theme/useTheme';

/** Switches between the dark and the light colour set; the choice is saved on the device. */
export function ThemeSwitch() {
  const theme = useTheme();
  const dark = useScheme() === 'dark';

  return (
    <View style={styles.row}>
      {/* The switch carries the same words for a screen reader, so they are not read twice. */}
      <Text
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={[styles.label, { color: theme.textSecondary }]}
      >
        Dark theme
      </Text>
      <Switch
        accessibilityLabel="Dark theme"
        value={dark}
        onValueChange={(on) => setScheme(on ? 'dark' : 'light')}
        trackColor={{ false: theme.outline, true: theme.accent }}
        thumbColor={dark ? theme.onAccent : theme.surface}
        // react-native-web takes the thumb colour when on from its own prop, which React
        // Native's types do not list.
        {...(Platform.OS === 'web' ? ({ activeThumbColor: theme.onAccent } as object) : null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 14 },
});
