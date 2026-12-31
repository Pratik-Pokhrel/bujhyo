import { Link, router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { lessonsOf, startWith } from '@/content/courses';
import type { Manifest } from '@/content/manifest';
import { useLibrary } from '@/content/useLibrary';
import { LessonMessage } from '@/lesson/LessonMessage';
import { counted, courseMissing, listLoading, listUnavailable } from '@/lesson/messages';
import { focusable, useTakeFocus } from '@/lesson/useTakeFocus';
import { useTheme } from '@/theme/useTheme';
import { LinkCard } from '@/ui/LinkCard';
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
  usePageTitle(course.title);
  const note = [styles.note, { color: theme.textSecondary }];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Link href="/" dismissTo style={[styles.back, { color: theme.accent }]}>
          All courses
        </Link>
        <Text
          ref={title}
          accessibilityRole="header"
          {...focusable}
          style={[styles.title, { color: theme.text }]}
        >
          {course.title}
        </Text>
        <Text style={note}>{counted(lessons.length, 'lesson')}</Text>
        {lessons.map((lesson) => {
          const first = startWith(library, lesson);
          return (
            <LinkCard
              key={lesson.id}
              href={{ pathname: '/lesson/[id]', params: { id: lesson.id } }}
              title={lesson.title}
            >
              <Text style={[styles.summary, { color: theme.text }]}>{lesson.summary}</Text>
              <Text style={note}>{counted(lesson.minutes, 'minute')}</Text>
              {first.length === 0 ? null : (
                <Text style={note}>{`Start with: ${first.join(', ')}`}</Text>
              )}
            </LinkCard>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  /** One column, never wider than a phone held upright, centred on a wide screen. */
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: 24, gap: 12 },
  /** At least 48 high, like every touch target (plan, section 17). */
  back: {
    alignSelf: 'flex-start',
    minHeight: 48,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '600',
  },
  title: { fontSize: 30, fontWeight: '300', letterSpacing: -0.3 },
  summary: { fontSize: 16, lineHeight: 23 },
  note: { fontSize: 15, lineHeight: 21 },
});
