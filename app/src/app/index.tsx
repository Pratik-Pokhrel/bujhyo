import { Link } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DEV_SAMPLE_ID } from '@/lesson/source';
import { useTheme } from '@/theme/useTheme';

export default function HomeScreen() {
  const theme = useTheme();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
        Bujhyo?
      </Text>
      <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
        Computer science concepts, one step at a time.
      </Text>
      {/* Development builds only, until the course screens list real lessons (plan, Phase 4). */}
      {__DEV__ ? (
        <Link
          href={{ pathname: '/lesson/[id]', params: { id: DEV_SAMPLE_ID } }}
          style={[styles.link, { color: theme.accent }]}
        >
          Open the sample lesson
        </Link>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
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
  /** At least 48 high, like every touch target (plan, section 17). */
  link: {
    marginTop: 24,
    minHeight: 48,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '600',
  },
});
