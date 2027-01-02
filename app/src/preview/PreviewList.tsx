import { Link } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/useTheme';
import { Button } from '@/ui/Button';

import { fetchLessonList, type ListAnswer } from './client';

/**
 * The lessons on the preview server, on the home screen of a development build (plan, Phase 2:
 * preview mode), under the courses. Its links carry `preview`, so that the lesson is read from the
 * files. Published builds have only the courses.
 */
export function PreviewList() {
  const theme = useTheme();
  const [answer, setAnswer] = useState<ListAnswer | undefined>(undefined);
  // Only the newest load may change the list: an older answer can arrive after it.
  const loads = useRef(0);

  const load = async () => {
    const ticket = ++loads.current;
    const next = await fetchLessonList();
    if (ticket === loads.current) setAnswer(next);
  };

  useEffect(() => {
    void load();
  }, []);

  const note = [styles.note, { color: theme.textSecondary }];
  const problem = [styles.problem, { color: theme.text }];

  let body: ReactNode;
  if (answer === undefined) {
    body = <Text style={note}>Asking the preview server for its lessons.</Text>;
  } else if (answer.kind === 'unreachable') {
    body = (
      <>
        <Text style={note}>
          {
            'Can\'t reach the preview server. Start it on your computer with "npm run preview" in the app folder, then press Refresh. A phone must be on the same network as the computer.'
          }
        </Text>
        <Text style={problem}>{`${answer.address ?? 'Unknown address'}: ${answer.reason}`}</Text>
      </>
    );
  } else if (answer.kind === 'broken') {
    body = <Text style={problem}>{answer.problem}</Text>;
  } else {
    const { lessons, problems } = answer.list;
    body = (
      <>
        {lessons.length === 0 ? (
          <Text style={note}>The preview server has no lesson files.</Text>
        ) : (
          lessons.map((lesson) => (
            <View key={lesson.path}>
              <Link
                href={{ pathname: '/lesson/[id]', params: { id: lesson.id, preview: '1' } }}
                style={[styles.link, { color: theme.accent }]}
              >
                {lesson.title?.trim() || lesson.id}
              </Link>
              <Text style={note}>{[lesson.course, lesson.status].filter(Boolean).join(', ')}</Text>
            </View>
          ))
        )}
        {problems.map((line, index) => (
          <Text key={index} style={problem}>
            {line}
          </Text>
        ))}
      </>
    );
  }

  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>
        Preview lessons
      </Text>
      {body}
      <Button label="Refresh" onPress={() => void load()} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', maxWidth: 640, marginTop: 32, gap: 12 },
  heading: { fontSize: 20, fontWeight: '600' },
  note: { fontSize: 15 },
  problem: { fontSize: 14, fontFamily: 'monospace' },
  /** At least 48 high, like every touch target (plan, section 17). */
  link: { minHeight: 48, paddingVertical: 12, fontSize: 16, fontWeight: '600' },
});
