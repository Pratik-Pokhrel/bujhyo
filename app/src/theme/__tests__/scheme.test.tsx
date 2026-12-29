import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { colors } from '../colors';
import { DEFAULT_SCHEME, getScheme, loadScheme, SCHEME_KEY, setScheme } from '../scheme';
import { useTheme } from '../useTheme';
import { ThemeSwitch } from '@/ui/ThemeSwitch';

/** Shows the background colour of the theme in use, so a test can see which set is drawn. */
function Probe() {
  return <Text testID="probe">{useTheme().background}</Text>;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  setScheme(DEFAULT_SCHEME, { save: false });
});

test('the app opens dark, whatever the phone is set to', () => {
  expect(DEFAULT_SCHEME).toBe('dark');
  expect(getScheme()).toBe('dark');
});

test('a choice shows at once everywhere and is saved for the next start', async () => {
  await render(<Probe />);
  expect(screen.getByTestId('probe')).toHaveTextContent(colors.dark.background);

  await act(() => setScheme('light'));
  expect(screen.getByTestId('probe')).toHaveTextContent(colors.light.background);
  expect(await AsyncStorage.getItem(SCHEME_KEY)).toBe('light');
});

test('a choice made with save off is not saved', async () => {
  setScheme('light', { save: false });
  expect(getScheme()).toBe('light');
  expect(await AsyncStorage.getItem(SCHEME_KEY)).toBeNull();
});

test('at start the saved choice is read', async () => {
  await AsyncStorage.setItem(SCHEME_KEY, 'light');
  await loadScheme();
  expect(getScheme()).toBe('light');
});

test('anything else saved leaves the default', async () => {
  await AsyncStorage.setItem(SCHEME_KEY, 'purple');
  await loadScheme();
  expect(getScheme()).toBe('dark');
});

test('storage that cannot be read leaves the default and does not throw', async () => {
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('storage is broken'));
  await expect(loadScheme()).resolves.toBeUndefined();
  expect(getScheme()).toBe('dark');
});

test('a save that fails changes the colours anyway', async () => {
  jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disk full'));
  setScheme('light');
  expect(getScheme()).toBe('light');
  // The rejected save is caught; nothing is left unhandled.
  await act(async () => {});
});

test('the switch on the home screen turns the dark set off and on', async () => {
  await render(
    <>
      <ThemeSwitch />
      <Probe />
    </>,
  );
  const toggle = screen.getByRole('switch', { name: 'Dark theme' });
  expect(toggle).toBeChecked();

  // A switch reports its new value, not a press.
  await fireEvent(toggle, 'valueChange', false);
  expect(screen.getByRole('switch', { name: 'Dark theme' })).not.toBeChecked();
  expect(screen.getByTestId('probe')).toHaveTextContent(colors.light.background);
  expect(await AsyncStorage.getItem(SCHEME_KEY)).toBe('light');

  await fireEvent(screen.getByRole('switch', { name: 'Dark theme' }), 'valueChange', true);
  expect(screen.getByTestId('probe')).toHaveTextContent(colors.dark.background);
  expect(await AsyncStorage.getItem(SCHEME_KEY)).toBe('dark');
});
