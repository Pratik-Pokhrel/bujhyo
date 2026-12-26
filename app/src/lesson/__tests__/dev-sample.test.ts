import { checkLessonSet, findUnknownKeys } from '@/schema/checks';
import { Lesson } from '@/schema/lesson';

import sample from '../dev-sample.json';
import { DEV_SAMPLE_ID, findLesson } from '../source';

describe('the sample lesson', () => {
  test('passes the lesson rules and every check of the content build', () => {
    const lesson = Lesson.parse(sample);
    expect(findUnknownKeys(sample, lesson)).toEqual([]);
    expect(checkLessonSet([{ path: `${lesson.course}/${lesson.id}.json`, lesson }])).toEqual([]);
  });

  test('is never published', () => {
    expect(sample.status).toBe('draft');
  });

  test('is found by its id in development, and nothing else is', () => {
    expect(sample.id).toBe(DEV_SAMPLE_ID);
    expect(findLesson(DEV_SAMPLE_ID)).toEqual(sample);
    expect(findLesson('os-page-replacement-fifo')).toBeUndefined();
  });
});
