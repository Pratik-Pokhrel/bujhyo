import { lastChecked } from '../lastChecked';
import type { LibraryAnswer } from '../store';

const checkedAt = (time: number | null): LibraryAnswer => ({
  kind: 'library',
  library: { courses: [], lessons: [], checkedAt: time },
});

test.each([
  ['in the afternoon', new Date(2026, 11, 31, 14, 5), /31 December 2026.* 2:05\s?pm\.$/i],
  ['in the morning', new Date(2027, 0, 2, 9, 30), /2 January 2027.* 9:30\s?am\.$/i],
])('names the day and the time on this device, %s', (_, time, words) => {
  const said = lastChecked(checkedAt(time.getTime()));
  expect(said).toMatch(/^Last checked for new lessons: /);
  expect(said).toMatch(words);
});

test('says when the lessons are still those that came with the app', () => {
  expect(lastChecked(checkedAt(null))).toBe(
    'Not checked for new lessons yet. These came with the app.',
  );
});

test('says when it loads, and when there is no list at all', () => {
  expect(lastChecked(undefined)).toBe('Loading the lessons.');
  expect(lastChecked({ kind: 'unavailable' })).toMatch(/^The lesson site can't be reached/);
});
