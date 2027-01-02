import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Manifest } from '@/content/manifest';
import { useLibrary } from '@/content/useLibrary';
import { LessonMessage } from '@/lesson/LessonMessage';
import { listLoading, listUnavailable } from '@/lesson/messages';
import { focusable, useTakeFocus } from '@/lesson/useTakeFocus';
import { useProgress } from '@/progress/progress';
import { useTheme } from '@/theme/useTheme';
import { LessonCard } from '@/ui/LessonCard';
import { TextLink } from '@/ui/TextLink';
import { usePageTitle } from '@/ui/usePageTitle';

/** Back to the home screen the learner came from, or to a new one after a direct link. */
const goHome = () => router.dismissTo('/');

/** /bookmarks: the lessons the learner keeps, or why they cannot be shown. */
export default function BookmarksRoute() {
  const { answer, loading, reload, reloadFocus, takesFocus } = useLibrary();
  usePageTitle('Bookmarks');

  if (answer === undefined) return <LessonMessage {...listLoading} onLeave={goHome} />;
  if (answer.kind === 'unavailable') {
    // The button stays while it loads again, so that focus is not lost with it.
    return (
      <LessonMessage
        {...(loading ? listLoading : listUnavailable)}
        onLeave={goHome}
        onReload={reload}
        reloadFocus={reloadFocus}
      />
    );
  }
  return <BookmarksScreen library={answer.library} focusTitle={takesFocus} />;
}

type BookmarksScreenProps = {
  library: Manifest;
  /** Focus moves to the title, when a Reload brought the list. */
  focusTitle: boolean;
};

function BookmarksScreen({ library, focusTitle }: BookmarksScreenProps) {
  const theme = useTheme();
  const title = useTakeFocus(focusTitle);
  // The newest first. A lesson that is no longer listed cannot be opened, so it is left out.
  const { bookmarks } = useProgress();
  const lessons = bookmarks
    .flatMap((id) => library.lessons.find((lesson) => lesson.id === id) ?? [])
    .reverse();

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <TextLink href="/" dismissTo label="All courses" />
        <Text
          ref={title}
          accessibilityRole="header"
          {...focusable}
          style={[styles.title, { color: theme.text }]}
        >
          Bookmarks
        </Text>
        {lessons.length === 0 ? (
          <Text style={[styles.note, { color: theme.textSecondary }]}>
            {bookmarks.length === 0
              ? 'Nothing here yet. To keep a lesson here, open it and press the bookmark at the ' +
                'top left.'
              : 'Your bookmarked lessons are not in the list right now.'}
          </Text>
        ) : (
          lessons.map((lesson) => <LessonCard key={lesson.id} lesson={lesson} library={library} />)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  /** One column, never wider than a phone held upright, centred on a wide screen. */
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 24, gap: 12 },
  title: { fontSize: 30, fontWeight: '300', letterSpacing: -0.3 },
  note: { fontSize: 16, lineHeight: 24 },
});
