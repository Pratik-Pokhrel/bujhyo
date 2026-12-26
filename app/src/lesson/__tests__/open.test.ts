import { ENGINE_VERSION, SCHEMA_VERSION } from '@/schema/lesson';

import sample from '../dev-sample.json';
import { openLesson } from '../open';

const simulated = {
  id: 'os-fifo-simulated',
  schema: 1,
  version: 1,
  minEngine: 1,
  status: 'draft',
  kind: 'simulated',
  course: 'os',
  title: 'FIFO with your own pages',
  summary: 'Change the pages and watch FIFO choose.',
  minutes: 4,
  simulator: 'pageReplacement',
  params: { frames: 3 },
  mistake: 'FIFO removes the oldest arrival, not the least recently used page.',
  recap: ['FIFO evicts the oldest arrival.'],
};

describe('openLesson', () => {
  test('opens a lesson that follows the rules', () => {
    const opened = openLesson(sample);
    expect(opened.status).toBe('ready');
    expect(opened.status === 'ready' && opened.lesson.title).toBe(sample.title);
  });

  test('says a lesson is missing when nothing was found', () => {
    expect(openLesson(undefined)).toEqual({ status: 'missing' });
  });

  test('says a lesson needs a newer app before applying the rules it may break', () => {
    // A later engine may add fields this app does not know.
    expect(
      openLesson({ id: 'x', minEngine: ENGINE_VERSION + 1, steps: 'a later format' }),
    ).toEqual({ status: 'newer' });
    expect(openLesson({ ...sample, schema: SCHEMA_VERSION + 1 })).toEqual({ status: 'newer' });
  });

  test('says a simulated lesson needs a newer app, as no simulator is built yet', () => {
    expect(openLesson(simulated)).toEqual({ status: 'newer' });
  });

  test('says a lesson needs a newer app when one of its blocks is not built yet', () => {
    // Timeline is a block type the rules know, but this app does not draw yet.
    const scene = { actors: [{ id: 'gantt', type: 'timeline' }] };
    expect(openLesson({ ...sample, scene })).toEqual({ status: 'newer' });
  });

  test('lists what breaks the rules, with where it is', () => {
    const opened = openLesson({ ...sample, minutes: 9, title: ' ' });
    expect(opened.status).toBe('invalid');
    expect(opened.status === 'invalid' && opened.problems).toEqual([
      expect.stringMatching(/^title: /),
      expect.stringMatching(/^minutes: /),
    ]);
  });
});
