import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { fetchLessonList, type LessonList, type ListAnswer } from '../client';
import { PreviewList } from '../PreviewList';

jest.mock('../client', () => ({
  ...jest.requireActual('../client'),
  fetchLessonList: jest.fn(),
}));
const fetchList = jest.mocked(fetchLessonList);

afterEach(() => {
  fetchList.mockReset();
});

const list = (lessons: LessonList['lessons'], problems: string[] = []): ListAnswer => ({
  kind: 'list',
  list: { lessons, problems },
});

async function renderList() {
  await renderRouter(
    { index: () => <PreviewList />, 'lesson/[id]': () => null },
    { initialUrl: '/' },
  );
}

describe('the preview lessons on the home screen', () => {
  test('lists each lesson by title, with its course and status, and opens it', async () => {
    fetchList.mockResolvedValue(
      list([
        { id: 'os-a', title: 'Lesson A', course: 'os', status: 'draft', path: 'os/os-a.json' },
        { id: 'os-b', course: 'os', path: 'os/os-b.json' },
      ]),
    );
    await renderList();
    expect(await screen.findByText('Lesson A')).toBeOnTheScreen();
    expect(screen.getByText('os, draft')).toBeOnTheScreen();
    // Without a title, the id names the lesson.
    expect(screen.getByText('os-b')).toBeOnTheScreen();
    expect(screen.getByText('os')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Lesson A'));
    expect(screen).toHavePathname('/lesson/os-a');
    // Says that the lesson is to be read from the files, not from the app's own copy.
    expect(screen).toHaveSearchParams({ id: 'os-a', preview: '1' });
  });

  test('names a lesson by its id when its title is blank', async () => {
    fetchList.mockResolvedValue(
      list([
        { id: 'os-empty', title: '', path: 'os/os-empty.json' },
        { id: 'os-spaces', title: '   ', path: 'os/os-spaces.json' },
      ]),
    );
    await renderList();
    expect(await screen.findByText('os-empty')).toBeOnTheScreen();
    expect(screen.getByText('os-spaces')).toBeOnTheScreen();
  });

  test('lists the files the app cannot open', async () => {
    fetchList.mockResolvedValue(list([], ['os/broken.json: cannot read JSON (oops)']));
    await renderList();
    expect(await screen.findByText('os/broken.json: cannot read JSON (oops)')).toBeOnTheScreen();
    expect(screen.getByText('The preview server has no lesson files.')).toBeOnTheScreen();
  });

  test('says how to start the preview server when it cannot be reached; Refresh asks again', async () => {
    fetchList
      .mockResolvedValueOnce({
        kind: 'unreachable',
        address: 'http://192.168.1.5:8090',
        reason: 'Network request failed',
      })
      .mockResolvedValueOnce(
        list([{ id: 'os-a', title: 'Lesson A', course: 'os', status: 'draft', path: 'os/os-a.json' }]),
      );
    await renderList();
    expect(await screen.findByText(/"npm run preview"/)).toBeOnTheScreen();
    expect(screen.getByText('http://192.168.1.5:8090: Network request failed')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findByText('Lesson A')).toBeOnTheScreen();
    expect(screen.queryByText(/"npm run preview"/)).toBeNull();
  });

  test('when two loads overlap, only the newer one counts', async () => {
    const answers: ((answer: ListAnswer) => void)[] = [];
    fetchList.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    await renderList();
    await fireEvent.press(screen.getByRole('button', { name: 'Refresh' }));

    const lessonNamed = (title: string) => list([{ id: 'os-a', title, path: 'os/os-a.json' }]);
    await act(async () => answers[1](lessonNamed('The newer answer')));
    await act(async () => answers[0](lessonNamed('The older answer')));
    expect(screen.getByText('The newer answer')).toBeOnTheScreen();
    expect(screen.queryByText('The older answer')).toBeNull();
  });

  test('says why the list cannot be read', async () => {
    fetchList.mockResolvedValue({ kind: 'broken', problem: 'cannot read the lesson files (gone)' });
    await renderList();
    expect(await screen.findByText('cannot read the lesson files (gone)')).toBeOnTheScreen();
  });
});
