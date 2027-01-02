import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { coursesWithLessons } from '@/content/courses';
import { useLibrary } from '@/content/useLibrary';
import { lessonsDone, listLoading, listUnavailable } from '@/lesson/messages';
import { focusable, useTakeFocus } from '@/lesson/useTakeFocus';
import { useProgress } from '@/progress/progress';
import { glowStyle } from '@/theme/colors';
import { useTheme } from '@/theme/useTheme';
import { Button } from '@/ui/Button';
import { LinkCard } from '@/ui/LinkCard';
import { secondLevel } from '@/ui/secondLevel';
import { TextLink } from '@/ui/TextLink';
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
            put their own floating buttons, which would cover it. Above the courses, so that a
            long list never hides the links.
          */}
          <View style={styles.links}>
            <TextLink href="/bookmarks" label="Bookmarks" />
            <TextLink href="/about" label="About" />
            <ThemeSwitch />
          </View>
          <CourseList />
          {/* A development build also lists the files on the author's computer. */}
          {__DEV__ && preview !== undefined ? <preview.PreviewList /> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** The courses that have lessons, or why they cannot be shown. */
function CourseList() {
  const theme = useTheme();
  const { answer, loading, reload, reloadFocus, takesFocus } = useLibrary();
  const { completed } = useProgress();
  const listed = answer?.kind === 'library';
  const heading = useTakeFocus(takesFocus && listed);
  const courses = listed ? coursesWithLessons(answer.library) : [];
  const note = [styles.note, { color: theme.textSecondary }];
  const message = answer === undefined || loading ? listLoading : listUnavailable;

  return (
    <View style={styles.courses}>
      <Text
        ref={heading}
        accessibilityRole="header"
        {...focusable}
        {...secondLevel}
        style={[styles.heading, { color: theme.text }]}
      >
        Courses
      </Text>
      {listed && courses.length === 0 ? (
        // An app too old to read any course of a newer list gets here.
        <Text style={note}>Update the app to see the lessons.</Text>
      ) : null}
      {listed ? (
        courses.map((course) => (
          <LinkCard
            key={course.id}
            href={{ pathname: '/course/[id]', params: { id: course.id } }}
            title={course.title}
          >
            <Text style={note}>{lessonsDone(course.lessons, completed)}</Text>
          </LinkCard>
        ))
      ) : (
        <>
          {/* Stays mounted while the words change, so a screen reader hears them change. */}
          <View
            testID="announcements"
            accessibilityLiveRegion="polite"
            collapsable={false}
            style={styles.words}
          >
            <Text style={[styles.message, { color: theme.text }]}>{message.title}</Text>
            <Text style={note}>{message.detail}</Text>
          </View>
          {/* Stays while it loads again, so that focus is not lost with it. */}
          {answer === undefined ? null : (
            <Button label="Reload" primary onPress={reload} {...reloadFocus} />
          )}
        </>
      )}
    </View>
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
  links: {
    marginTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: 24,
  },
  courses: { marginTop: 24, gap: 12 },
  heading: { fontSize: 20, fontWeight: '600' },
  words: { gap: 6 },
  message: { fontSize: 17, lineHeight: 24 },
  note: { fontSize: 15, lineHeight: 21 },
});
