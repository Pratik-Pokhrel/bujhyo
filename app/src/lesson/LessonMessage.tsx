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
};

/** Shown instead of a lesson that cannot be played: missing, too new or broken. */
export function LessonMessage({ title, detail, problems = [], onLeave }: LessonMessageProps) {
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
        <Button label="Back" onPress={onLeave} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 24, gap: 12 },
  title: { fontSize: 24, fontWeight: '700' },
  detail: { fontSize: 17 },
  problem: { fontSize: 14, fontFamily: 'monospace' },
});
