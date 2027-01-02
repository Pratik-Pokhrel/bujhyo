import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { lessonsOf } from '@/content/courses';
import type { Manifest } from '@/content/manifest';
import { useLibrary } from '@/content/useLibrary';
import { LessonMessage } from '@/lesson/LessonMessage';
import { courseMissing, lessonsDone, listLoading, listUnavailable } from '@/lesson/messages';
import { focusable, useTakeFocus } from '@/lesson/useTakeFocus';
import { useProgress } from '@/progress/progress';
import { useTheme } from '@/theme/useTheme';
import { LessonCard } from '@/ui/LessonCard';
import { TextLink } from '@/ui/TextLink';
import { usePageTitle } from '@/ui/usePageTitle';

/** Back to the home screen the learner came from, or to a new one after a direct link. */
const goHome = () => router.dismissTo('/');

/** /course/<id>: the lessons of that course, or why they cannot be shown. */
export default function CourseRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { answer, loading, reload, reloadFocus, takesFocus } = useLibrary();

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
  const course = answer.library.courses.find((each) => each.id === id);
  if (course === undefined) {
    return <LessonMessage {...courseMissing(id)} onLeave={goHome} focusTitle={takesFocus} />;
  }
  return <CourseScreen course={course} library={answer.library} focusTitle={takesFocus} />;
}

type CourseScreenProps = {
  course: { id: string; title: string };
  library: Manifest;
  /** Focus moves to the title, when a Reload brought the course. */
  focusTitle: boolean;
};

function CourseScreen({ course, library, focusTitle }: CourseScreenProps) {
  const theme = useTheme();
  const title = useTakeFocus(focusTitle);
  const lessons = lessonsOf(library, course.id);
  const { completed } = useProgress();
  usePageTitle(course.title);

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
          {course.title}
        </Text>
        <Text style={[styles.note, { color: theme.textSecondary }]}>
          {lessonsDone(lessons, completed)}
        </Text>
        {lessons.map((lesson) => (
          <LessonCard key={lesson.id} lesson={lesson} library={library} showBookmark />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  /** One column, never wider than a phone held upright, centred on a wide screen. */
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 24, gap: 12 },
  title: { fontSize: 30, fontWeight: '300', letterSpacing: -0.3 },
  note: { fontSize: 15, lineHeight: 21 },
});
