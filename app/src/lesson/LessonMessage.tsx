import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/useTheme';
import { Button } from '@/ui/Button';

type LessonMessageProps = {
  title: string;
  detail: string;
  /** What is wrong with the lesson file, shown to the author in development. */
  problems?: readonly string[];
  onLeave: () => void;
  /** Loads the lesson again. Preview mode offers it, so the author can fix the file and retry. */
  onReload?: () => void;
};

/**
 * Shown where a lesson would play when there is none to show: it is missing, too new or broken,
 * or, in preview mode, still loading or out of reach because the preview server does not answer.
 */
export function LessonMessage({
  title,
  detail,
  problems = [],
  onLeave,
  onReload,
}: LessonMessageProps) {
  const theme = useTheme();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
          {title}
        </Text>
        <Text style={[styles.detail, { color: theme.textSecondary }]}>{detail}</Text>
        {problems.map((problem, index) => (
          <Text key={index} style={[styles.problem, { color: theme.text }]}>
            {problem}
          </Text>
        ))}
        {onReload === undefined ? null : <Button label="Reload" primary onPress={onReload} />}
        <Button label="Back" onPress={onLeave} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 24, gap: 12 },
  title: { fontSize: 28, fontWeight: '300', letterSpacing: -0.3 },
  detail: { fontSize: 17, lineHeight: 24 },
  problem: { fontSize: 14, fontFamily: 'monospace' },
});
