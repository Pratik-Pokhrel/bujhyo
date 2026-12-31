import pack from '../../../assets/starter/pack.json';
import { coursesWithLessons, lessonsOf, startWith } from '../courses';
import { readManifest, type Manifest } from '../manifest';

const lesson = (id: string, prerequisites: string[] = [], course = 'os') => ({
  id,
  course,
  title: `Title of ${id}`,
  summary: 'A summary.',
  minutes: 4,
  version: 1,
  minEngine: 1,
  prerequisites,
  file: `lessons/${id}.v1.json`,
  sha256: '0'.repeat(64),
});
const library = (...lessons: Manifest['lessons']): Manifest => ({
  courses: [
    { id: 'net', title: 'Networks' },
    { id: 'db', title: 'Databases' },
    { id: 'os', title: 'Operating systems' },
  ],
  lessons,
});
const order = (list: Manifest, course = 'os') => lessonsOf(list, course).map(({ id }) => id);

test('lists the courses that have lessons, in the order of the list', () => {
  const list = library(lesson('os-a'), lesson('net-a', [], 'net'), lesson('os-b'));
  expect(coursesWithLessons(list).map(({ title, lessons }) => [title, lessons.length])).toEqual([
    ['Networks', 1],
    ['Operating systems', 2],
  ]);
});

test('a lesson comes after the lessons to start with, however deep', () => {
  const list = library(
    lesson('os-a', ['os-c']),
    lesson('os-b'),
    lesson('os-c', ['os-d']),
    lesson('os-d'),
  );
  expect(order(list)).toEqual(['os-d', 'os-c', 'os-a', 'os-b']);
});

test('lessons to start with that are elsewhere or unknown do not change the order', () => {
  const list = library(
    lesson('os-a', ['net-a', 'os-gone']),
    lesson('os-b'),
    lesson('net-a', [], 'net'),
  );
  expect(order(list)).toEqual(['os-a', 'os-b']);
  expect(startWith(list, list.lessons[0])).toEqual(['Title of net-a']);
});

test('lessons that wait for each other are all listed, once', () => {
  const list = library(
    lesson('os-a', ['os-b']),
    lesson('os-b', ['os-a']),
    lesson('os-c', ['os-c']),
  );
  expect(order(list).sort()).toEqual(['os-a', 'os-b', 'os-c']);
});

test('the published lessons: Belady’s anomaly comes after the policies it compares', () => {
  const list = readManifest(JSON.stringify(pack.manifest)) as Manifest;
  const ids = order(list);
  expect(ids).toHaveLength(list.lessons.length);
  for (const { id, prerequisites } of list.lessons) {
    for (const first of prerequisites) expect(ids.indexOf(first)).toBeLessThan(ids.indexOf(id));
  }
  expect(ids.indexOf('os-beladys-anomaly')).toBeGreaterThan(ids.indexOf('os-page-replacement-lru'));
});
