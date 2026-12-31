import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react-native';

import HomeScreen from '@/app/index';
import { fetchLessonList } from '@/preview/client';

jest.mock('@/preview/client', () => ({
  ...jest.requireActual('@/preview/client'),
  fetchLessonList: jest.fn(),
}));
jest.mock('@/content', () => ({
  content: { list: jest.fn(async () => ({ kind: 'unavailable' })) },
}));
const fetchList = jest.mocked(fetchLessonList);

beforeEach(() => {
  fetchList.mockResolvedValue({
    kind: 'unreachable',
    address: 'http://192.168.1.5:8090',
    reason: 'Network request failed',
  });
});

afterEach(() => {
  fetchList.mockReset();
});

test('home screen shows the app name', async () => {
  await render(<HomeScreen />);
  expect(screen.getByRole('header', { name: 'Bujhyo?' })).toBeTruthy();
});

test('in development, the home screen lists the lessons of preview mode', async () => {
  await render(<HomeScreen />);
  expect(screen.getByRole('header', { name: 'Preview lessons' })).toBeOnTheScreen();
  expect(await screen.findByText(/^Can't reach the preview server\./)).toBeOnTheScreen();
});

test('a published build has no preview lessons and asks no preview server', async () => {
  const build = globalThis as unknown as { __DEV__: boolean };
  const development = build.__DEV__;
  const queries = new QueryClient();
  build.__DEV__ = false;
  try {
    const { unmount } = await render(
      <QueryClientProvider client={queries}>
        <HomeScreen />
      </QueryClientProvider>,
    );
    expect(screen.getByRole('header', { name: 'Bujhyo?' })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Courses' })).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Preview lessons' })).toBeNull();
    expect(fetchList).not.toHaveBeenCalled();
    await unmount();
  } finally {
    // Its clean-up timer would keep Jest running.
    queries.clear();
    build.__DEV__ = development;
  }
});
