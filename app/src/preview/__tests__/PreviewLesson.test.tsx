import { act, fireEvent, render, screen } from '@testing-library/react-native';

import sample from '@/lesson/dev-sample.json';
import { REPLAY_HOLD } from '@/lesson/LessonScreen';

import { fetchLessonFile, type LessonAnswer } from '../client';
import { PreviewLesson } from '../PreviewLesson';

jest.mock('../client', () => ({
  ...jest.requireActual('../client'),
  fetchLessonFile: jest.fn(),
}));
const fetchFile = jest.mocked(fetchLessonFile);

afterEach(() => {
  fetchFile.mockReset();
  jest.useRealTimers();
});

/** The lesson file as the preview server sends it. */
const file = (data: object): LessonAnswer => ({
  kind: 'file',
  text: JSON.stringify(data, null, 2),
  data,
});
/** The sample with another caption on step 3. */
const edited = {
  ...sample,
  steps: sample.steps.map((step, index) =>
    index === 2 ? { ...step, say: 'Pages 0 and 1 fill the last two frames.' } : step,
  ),
};

/** A promise that the test settles. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

async function renderPreview() {
  const onLeave = jest.fn();
  await render(<PreviewLesson id="dev-sample" onLeave={onLeave} />);
  return onLeave;
}

const button = (name: string) => screen.getByRole('button', { name });
const press = async (name: string) => fireEvent.press(button(name));
const pressTimes = async (name: string, times: number) => {
  for (let time = 0; time < times; time++) await press(name);
};
const diagram = (name: string) => screen.getByRole('image', { name });

describe('a lesson in preview mode', () => {
  test('loads the lesson file from the preview server, then plays it', async () => {
    const answer = deferred<LessonAnswer>();
    fetchFile.mockReturnValue(answer.promise);
    await renderPreview();
    expect(screen.getByRole('header', { name: 'Loading the lesson' })).toBeOnTheScreen();
    expect(fetchFile).toHaveBeenCalledWith('dev-sample');

    await act(async () => answer.resolve(file(sample)));
    expect(screen.getByRole('header', { name: sample.title })).toBeOnTheScreen();
    expect(screen.getByText('Step 1 of 8')).toBeOnTheScreen();
  });

  test('Replay loads the file again; when it has not changed, the step just plays again', async () => {
    fetchFile.mockResolvedValue(file(sample));
    await renderPreview();
    await screen.findByText('Step 1 of 8');
    await pressTimes('Next', 3);
    await press('Page 7');
    await press('Next');

    await press('Replay');
    expect(fetchFile).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Step 5 of 8')).toBeOnTheScreen();
    // The same lesson stayed open: the answer is still there.
    await press('Back');
    expect(screen.getByText('Correct.')).toBeOnTheScreen();
  });

  test('when the file changed, Replay opens it again at the same step and plays that step', async () => {
    jest.useFakeTimers();
    fetchFile.mockResolvedValueOnce(file(sample)).mockResolvedValueOnce(file(edited));
    await renderPreview();
    await act(async () => {});
    await pressTimes('Next', 2);

    await press('Replay');
    expect(screen.getByText('Pages 0 and 1 fill the last two frames.')).toBeOnTheScreen();
    expect(screen.getByText('Step 3 of 8')).toBeOnTheScreen();
    // It plays the step: first the state before it, then the step.
    expect(diagram('Memory (3 frames): 7, empty, empty. Just changed: slot 1.')).toBeOnTheScreen();
    await act(async () => {
      jest.advanceTimersByTime(REPLAY_HOLD);
    });
    expect(diagram('Memory (3 frames): 7, 0, 1. Just changed: slots 2 and 3.')).toBeOnTheScreen();
  });

  test('a file that breaks the rules shows its problems; Reload opens the fixed file at the step', async () => {
    fetchFile
      .mockResolvedValueOnce(file(sample))
      .mockResolvedValueOnce(file({ ...sample, minutes: 9 }))
      .mockResolvedValueOnce(file(edited));
    await renderPreview();
    await screen.findByText('Step 1 of 8');
    await pressTimes('Next', 2);

    await press('Replay');
    expect(screen.getByRole('header', { name: "This lesson can't be opened" })).toBeOnTheScreen();
    expect(screen.getByText(/^minutes: /)).toBeOnTheScreen();

    await press('Reload');
    expect(await screen.findByText('Pages 0 and 1 fill the last two frames.')).toBeOnTheScreen();
    expect(screen.getByText('Step 3 of 8')).toBeOnTheScreen();
  });

  test('Reload shows that it is loading', async () => {
    const later = deferred<LessonAnswer>();
    fetchFile.mockResolvedValueOnce({ kind: 'missing' }).mockReturnValueOnce(later.promise);
    await renderPreview();
    await screen.findByRole('header', { name: 'Lesson not found' });

    await press('Reload');
    expect(screen.getByRole('header', { name: 'Loading the lesson' })).toBeOnTheScreen();
    await act(async () => later.resolve(file(sample)));
    expect(screen.getByText('Step 1 of 8')).toBeOnTheScreen();
  });

  test('says when the preview server cannot be reached, with the address it tried', async () => {
    fetchFile.mockResolvedValue({
      kind: 'unreachable',
      address: 'http://192.168.1.5:8090',
      reason: 'Network request failed',
    });
    await renderPreview();
    expect(
      await screen.findByRole('header', { name: "Can't reach the preview server" }),
    ).toBeOnTheScreen();
    expect(screen.getByText(/"npm run preview"/)).toBeOnTheScreen();
    expect(screen.getByText('http://192.168.1.5:8090: Network request failed')).toBeOnTheScreen();
  });

  test('says when no lesson file has the id, and Back leaves', async () => {
    fetchFile.mockResolvedValue({ kind: 'missing' });
    const onLeave = await renderPreview();
    expect(await screen.findByRole('header', { name: 'Lesson not found' })).toBeOnTheScreen();
    expect(
      screen.getByText('No lesson file on the preview server has the id "dev-sample".'),
    ).toBeOnTheScreen();

    await press('Back');
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  test('says why the preview server cannot send the file', async () => {
    fetchFile.mockResolvedValue({ kind: 'broken', problem: 'os/x.json: cannot read JSON (oops)' });
    await renderPreview();
    expect(
      await screen.findByRole('header', { name: "This lesson can't be opened" }),
    ).toBeOnTheScreen();
    expect(screen.getByText('os/x.json: cannot read JSON (oops)')).toBeOnTheScreen();
  });

  test('asks for a newer app when the lesson needs one', async () => {
    fetchFile.mockResolvedValue(file({ id: 'dev-sample', minEngine: 99 }));
    await renderPreview();
    expect(
      await screen.findByRole('header', { name: 'Update the app to see this lesson' }),
    ).toBeOnTheScreen();
  });

  test('when two loads overlap, only the newer one counts', async () => {
    const first = deferred<LessonAnswer>();
    const second = deferred<LessonAnswer>();
    fetchFile
      .mockResolvedValueOnce(file(sample))
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    await renderPreview();
    await screen.findByText('Step 1 of 8');
    await pressTimes('Next', 2);

    await press('Replay');
    await press('Replay');
    await act(async () => second.resolve(file(edited)));
    expect(screen.getByText('Pages 0 and 1 fill the last two frames.')).toBeOnTheScreen();

    await act(async () => first.resolve(file({ ...sample, title: 'An older answer' })));
    expect(screen.queryByRole('header', { name: 'An older answer' })).toBeNull();
    expect(screen.getByText('Pages 0 and 1 fill the last two frames.')).toBeOnTheScreen();
  });

  test.each<[string, LessonAnswer]>([
    ['a changed file', file(edited)],
    ['no server', { kind: 'unreachable', address: undefined, reason: 'Network request failed' }],
  ])('Next before Replay is answered drops the answer: %s', async (_, late) => {
    const answer = deferred<LessonAnswer>();
    fetchFile.mockResolvedValueOnce(file(sample)).mockReturnValueOnce(answer.promise);
    await renderPreview();
    await screen.findByText('Step 1 of 8');
    await press('Next');

    await press('Replay');
    await press('Next');
    await act(async () => answer.resolve(late));
    expect(screen.getByText('Step 3 of 8')).toBeOnTheScreen();
    expect(screen.getByText(sample.steps[2].say as string)).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Loading the lesson' })).toBeNull();
    expect(screen.queryByRole('header', { name: "Can't reach the preview server" })).toBeNull();
  });

  test('an answer chosen before Replay is answered stays', async () => {
    const answer = deferred<LessonAnswer>();
    fetchFile.mockResolvedValueOnce(file(sample)).mockReturnValueOnce(answer.promise);
    await renderPreview();
    await screen.findByText('Step 1 of 8');
    await pressTimes('Next', 3);

    await press('Replay');
    await press('Page 7');
    await act(async () => answer.resolve(file(edited)));
    expect(button('Page 7, Your answer, right')).toBeOnTheScreen();
  });

  test('when the changed file has fewer steps, Replay at the last step opens the new last step', async () => {
    const shorter = { ...sample, steps: sample.steps.slice(0, 6) };
    fetchFile.mockResolvedValueOnce(file(sample)).mockResolvedValueOnce(file(shorter));
    await renderPreview();
    await screen.findByText('Step 1 of 8');
    await pressTimes('Next', 3);
    await press('Page 7');
    await pressTimes('Next', 4);
    expect(screen.getByText('Step 8 of 8')).toBeOnTheScreen();

    await press('Replay');
    expect(await screen.findByText('Step 6 of 6')).toBeOnTheScreen();
  });

  test('after a broken file, Reload shows the lesson again when the file is back as it was', async () => {
    fetchFile
      .mockResolvedValueOnce(file(sample))
      .mockResolvedValueOnce({ kind: 'broken', problem: 'os/x.json: cannot read JSON (oops)' })
      .mockResolvedValueOnce(file(sample));
    await renderPreview();
    await screen.findByText('Step 1 of 8');
    await press('Replay');
    expect(screen.getByRole('header', { name: "This lesson can't be opened" })).toBeOnTheScreen();

    await press('Reload');
    expect(screen.getByRole('header', { name: sample.title })).toBeOnTheScreen();
  });

  test('Done at the end of the lesson leaves', async () => {
    fetchFile.mockResolvedValue(file(sample));
    const onLeave = await renderPreview();
    await screen.findByText('Step 1 of 8');
    await pressTimes('Next', 3);
    await press('Page 7');
    await pressTimes('Next', 4);
    await press('Finish');
    await press('Done');
    expect(onLeave).toHaveBeenCalledTimes(1);
  });
});
