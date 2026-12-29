import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { glowStyle } from '@/theme/colors';
import { useTheme } from '@/theme/useTheme';
import { ThemeSwitch } from '@/ui/ThemeSwitch';

// Required only in development, so a published app contains no preview code.
const preview: typeof import('@/preview/PreviewList') | undefined = __DEV__
  ? require('@/preview/PreviewList')
  : undefined;

export default function HomeScreen() {
  const theme = useTheme();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.column}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
            Bujhyo?
          </Text>
          {/* A short line of the accent under the name: the one bright mark on the screen. */}
          <View style={[styles.mark, { backgroundColor: theme.accent }, glowStyle(theme.glow, 14)]} />
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Computer science concepts, one step at a time.
          </Text>
          {/*
            In the page itself, not a screen corner: the corners are where phones and Expo Go
            put their own floating buttons, which would cover it.
          */}
          <View style={styles.setting}>
            <ThemeSwitch />
          </View>
          {/* The lessons of preview mode. Published builds list lessons from Phase 4. */}
          {__DEV__ && preview !== undefined ? <preview.PreviewList /> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  /** One column, never wider than a phone held upright, centred on a wide screen. */
  column: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  title: { fontSize: 44, fontWeight: '300', letterSpacing: -0.5 },
  mark: { width: 48, height: 4, borderRadius: 2, marginTop: 12 },
  subtitle: { marginTop: 14, fontSize: 17, lineHeight: 24 },
  setting: { marginTop: 20, flexDirection: 'row' },
});
