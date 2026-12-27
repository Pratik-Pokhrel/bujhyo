import { checkLessonSet, findUnknownKeys } from '@/schema/checks';
import { Lesson } from '@/schema/lesson';

import sample from '../dev-sample.json';

// The tests of the lesson screen and of preview mode play this copy of the FIFO lesson, so that
// editing the real lesson never changes them.
describe('the sample lesson', () => {
  test('passes the lesson rules and every check of the content build', () => {
    const lesson = Lesson.parse(sample);
    expect(findUnknownKeys(sample, lesson)).toEqual([]);
    expect(checkLessonSet([{ path: `${lesson.course}/${lesson.id}.json`, lesson }])).toEqual([]);
  });

  test('is never published', () => {
    expect(sample.status).toBe('draft');
  });
});
