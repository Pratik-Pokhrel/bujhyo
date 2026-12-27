import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/useTheme';

// Required only in development, so a published app contains no preview code.
const preview: typeof import('@/preview/PreviewList') | undefined = __DEV__
  ? require('@/preview/PreviewList')
  : undefined;

export default function HomeScreen() {
  const theme = useTheme();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          Bujhyo?
        </Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
          Computer science concepts, one step at a time.
        </Text>
        {/* The lessons of preview mode. Published builds list lessons from Phase 4. */}
        {__DEV__ && preview !== undefined ? <preview.PreviewList /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 36,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: 8,
    fontSize: 16,
    textAlign: 'center',
  },
});
