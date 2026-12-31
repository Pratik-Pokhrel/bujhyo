import type { LibraryAnswer } from './store';

/** Day and time in English, like the rest of the app, on the clock of this device. */
const moment = (time: number) =>
  // Without dateStyle and timeStyle: the engine on Android does not have them everywhere.
  new Date(time).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

/** When the site last answered with its list of lessons, in words for the about screen. */
export function lastChecked(answer: LibraryAnswer | undefined): string {
  if (answer === undefined) return 'Loading the lessons.';
  if (answer.kind === 'unavailable') {
    return "The lesson site can't be reached, so there are no lessons on this device yet.";
  }
  const { checkedAt } = answer.library;
  if (checkedAt === null) return 'Not checked for new lessons yet. These came with the app.';
  return `Last checked for new lessons: ${moment(checkedAt)}.`;
}
