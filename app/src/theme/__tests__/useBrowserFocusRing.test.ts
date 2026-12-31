import { renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { useBrowserFocusRing } from '../useBrowserFocusRing';

// Jest runs as a phone, with no page: give the hook a stand-in that keeps the rules added.
type Rule = { textContent: string; remove: () => void };
const page = globalThis as unknown as { document?: unknown };
let rules: Rule[] = [];

beforeEach(() => {
  rules = [];
  page.document = {
    createElement: () => {
      const rule: Rule = {
        textContent: '',
        remove: () => void (rules = rules.filter((each) => each !== rule)),
      };
      return rule;
    },
    head: { appendChild: (rule: Rule) => void rules.push(rule) },
  };
});

afterEach(() => {
  delete page.document;
  jest.restoreAllMocks();
});

test('on the web, keeps one rule for the focus ring, in the colour of the set', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  const { rerender, unmount } = await renderHook(
    ({ color }: { color: string }) => useBrowserFocusRing(color),
    { initialProps: { color: '#111111' } },
  );
  expect(rules.map((rule) => rule.textContent)).toEqual([
    ':focus-visible { outline: 2px solid #111111; outline-offset: 2px; }',
  ]);

  await rerender({ color: '#222222' });
  expect(rules).toHaveLength(1);
  expect(rules[0].textContent).toContain('#222222');
  await unmount();
  expect(rules).toHaveLength(0);
});

test('on a phone, leaves everything alone', async () => {
  expect(Platform.OS).not.toBe('web');
  await renderHook(() => useBrowserFocusRing('#111111'));
  expect(rules).toHaveLength(0);
});
