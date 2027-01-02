import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/useTheme';
import { Button } from '@/ui/Button';

import { focusable, useTakeFocus } from './useTakeFocus';

type LessonMessageProps = {
  title: string;
  detail: string;
  /** What is wrong with the lesson file, shown to the author in development. */
  problems?: readonly string[];
  onLeave: () => void;
  /** Loads again, when another try could end differently. */
  onReload?: () => void;
  /** Tells whether the Reload button has the focus. */
  reloadFocus?: { onFocus: () => void; onBlur: () => void };
  /** Focus moves to the title, for a message that took the Reload button away. */
  focusTitle?: boolean;
};

/**
 * Shown where a lesson, a course or the bookmarks would be when there is none to show: it is still
 * loading, missing, too new or broken, or it cannot be had now (the site or the preview server does
 * not answer, the download is damaged, or it cannot be saved).
 */
export function LessonMessage({
  title,
  detail,
  problems = [],
  onLeave,
  onReload,
  reloadFocus,
  focusTitle = false,
}: LessonMessageProps) {
  const theme = useTheme();
  const heading = useTakeFocus(focusTitle);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Stays mounted while the words change, so a screen reader hears them change. */}
        <View
          testID="announcements"
          accessibilityLiveRegion="polite"
          collapsable={false}
          style={styles.words}
        >
          <Text
            ref={heading}
            accessibilityRole="header"
            {...focusable}
            style={[styles.title, { color: theme.text }]}
          >
            {title}
          </Text>
          <Text style={[styles.detail, { color: theme.textSecondary }]}>{detail}</Text>
          {problems.map((problem, index) => (
            <Text key={index} style={[styles.problem, { color: theme.text }]}>
              {problem}
            </Text>
          ))}
        </View>
        {onReload === undefined ? null : (
          <Button label="Reload" primary onPress={onReload} {...reloadFocus} />
        )}
        <Button label="Back" onPress={onLeave} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 24, gap: 12 },
  words: { gap: 12 },
  title: { fontSize: 28, fontWeight: '300', letterSpacing: -0.3 },
  detail: { fontSize: 17, lineHeight: 24 },
  problem: { fontSize: 14, fontFamily: 'monospace' },
});
