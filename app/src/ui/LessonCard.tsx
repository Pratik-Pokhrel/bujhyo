import { StyleSheet, Text } from 'react-native';

import { startWith } from '@/content/courses';
import type { ListedLesson, Manifest } from '@/content/manifest';
import { counted } from '@/lesson/messages';
import { useProgress } from '@/progress/progress';
import { useTheme } from '@/theme/useTheme';

import { LinkCard } from './LinkCard';

type LessonCardProps = {
  lesson: ListedLesson;
  library: Manifest;
  /** Says that the lesson is bookmarked. Left out where every lesson is. */
  showBookmark?: boolean;
};

/** A lesson in a list: what it is about, how long it takes, and whether the learner did it. */
export function LessonCard({ lesson, library, showBookmark = false }: LessonCardProps) {
  const theme = useTheme();
  const { completed, bookmarks } = useProgress();
  const first = startWith(library, lesson);
  const marks = [
    completed.includes(lesson.id) ? 'Done' : '',
    showBookmark && bookmarks.includes(lesson.id) ? 'Bookmarked' : '',
  ].filter(Boolean);
  const note = [styles.note, { color: theme.textSecondary }];

  return (
    <LinkCard
      href={{ pathname: '/lesson/[id]', params: { id: lesson.id } }}
      title={lesson.title}
    >
      <Text style={[styles.summary, { color: theme.text }]}>{lesson.summary}</Text>
      <Text style={note}>{counted(lesson.minutes, 'minute')}</Text>
      {first.length === 0 ? null : <Text style={note}>{`Start with: ${first.join(', ')}`}</Text>}
      {marks.length === 0 ? null : (
        <Text style={[styles.note, styles.mark, { color: theme.right }]}>{marks.join(', ')}</Text>
      )}
    </LinkCard>
  );
}

const styles = StyleSheet.create({
  summary: { fontSize: 16, lineHeight: 23 },
  note: { fontSize: 15, lineHeight: 21 },
  mark: { fontWeight: '600' },
});
