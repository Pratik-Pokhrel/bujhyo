import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';

import { setScheme } from '@/theme/scheme';

import sample from '../dev-sample.json';
import { LessonScreen } from '../LessonScreen';
import { openLesson, type PlayableLesson } from '../open';

const simulatedFile = {
  id: 'os-fifo-simulated',
  schema: 1,
  version: 1,
  minEngine: 4,
  status: 'draft',
  kind: 'simulated',
  course: 'os',
  title: 'FIFO with your own pages',
  summary: 'Change the pages and watch FIFO choose.',
  minutes: 4,
  simulator: 'pageReplacement',
  params: { policy: 'fifo', frames: 3, refs: [5, 2, 4, 1, 2, 6, 2] },
  controls: [
    { param: 'policy', type: 'choice', label: 'Policy', options: ['fifo', 'lru', 'opt'] },
    { param: 'frames', label: 'Frames', min: 1, max: 5 },
    { param: 'refs', type: 'numberList', label: 'Pages requested', min: 0, max: 9, maxLength: 12 },
  ],
  questions: [
    {
      atStep: 6,
      ask: { q: 'Which page leaves?', options: ['Page 2', 'Page 4'], answer: 0, why: 'It was loaded first.' },
    },
  ],
  mistake: 'FIFO removes the oldest arrival, not the least recently used page.',
  recap: ['FIFO evicts the oldest arrival.'],
};

function open(data: unknown): PlayableLesson {
  const opened = openLesson(data);
  if (opened.status !== 'ready') throw new Error(`should open, got ${opened.status}`);
  return opened.lesson;
}

afterEach(() => {
  setScheme('light', { save: false });
});

const button = (name: string) => screen.getByRole('button', { name });
const press = async (name: string) => fireEvent.press(button(name));
const field = (name: string) => screen.getByLabelText(name);

/** Plays the simulated lesson to its end, answering its question. */
async function toTheEnd() {
  await render(<LessonScreen lesson={open(simulatedFile)} onDone={jest.fn()} />);
  for (let step = 0; step < 6; step++) await press('Next');
  await press('Page 2');
  for (let step = 0; step < 3; step++) await press('Next');
  await press('Finish');
}

describe('try your own input', () => {
  test('plays a simulated lesson like a scripted one, with its question', async () => {
    await render(<LessonScreen lesson={open(simulatedFile)} onDone={jest.fn()} />);
    expect(screen.getByText('Step 1 of 10')).toBeOnTheScreen();
    for (let step = 0; step < 6; step++) await press('Next');
    expect(screen.getByText('Which page leaves?')).toBeOnTheScreen();
    expect(button('Next')).toBeDisabled();
  });

  test('keeps the answer off the screen until the question is answered', async () => {
    await render(<LessonScreen lesson={open(simulatedFile)} onDone={jest.fn()} />);
    for (let step = 0; step < 6; step++) await press('Next');
    // Memory as it was before page 6 is loaded, and no caption about it.
    expect(screen.getByRole('image', { name: 'Memory (3 frames): 1, 2, 4.' })).toBeOnTheScreen();
    expect(screen.queryByText(/^Page 6 faults/)).toBeNull();

    await press('Page 2');
    await press('Next');
    expect(screen.getByText(/^Page 6 faults and memory is full\./)).toBeOnTheScreen();
    expect(screen.getByRole('image', { name: 'Memory (3 frames): 1, 6, 4. Just changed: slot 2.' })).toBeOnTheScreen();
  });

  test('shows the form at the end, filled with the lesson’s own input', async () => {
    await toTheEnd();
    expect(screen.getByRole('header', { name: 'Try your own input' })).toBeOnTheScreen();
    expect(field('Frames').props.value).toBe('3');
    expect(field('Pages requested').props.value).toBe('5, 2, 4, 1, 2, 6, 2');
    expect(screen.getByRole('radio', { name: 'FIFO' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'LRU' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'OPT' })).not.toBeChecked();
  });

  test('plays the lesson again from the first step with the learner’s input', async () => {
    await toTheEnd();
    await fireEvent.changeText(field('Frames'), '4');
    await press('Run my input');

    expect(screen.getByText('With your own input')).toBeOnTheScreen();
    expect(screen.getByText('Step 1 of 9')).toBeOnTheScreen();
    expect(screen.getByRole('image', { name: 'Memory (4 frames): empty, empty, empty, empty.' })).toBeOnTheScreen();
    // The question belongs to the lesson's own input.
    expect(screen.queryByText('Step 1 of 10')).toBeNull();
    for (let step = 0; step < 8; step++) await press('Next');
    expect(screen.queryByText('Which page leaves?')).toBeNull();
    expect(screen.getByText('Done: 5 page faults and 2 hits in 7 requests.')).toBeOnTheScreen();
  });

  test('a chosen option changes the policy', async () => {
    await toTheEnd();
    await fireEvent.press(screen.getByRole('radio', { name: 'LRU' }));
    expect(screen.getByRole('radio', { name: 'LRU' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'FIFO' })).not.toBeChecked();
    // Not by colour alone: a dot marks the chosen one.
    expect(within(screen.getByRole('radio', { name: 'LRU' })).getByTestId('radio-dot')).toBeOnTheScreen();
    expect(within(screen.getByRole('radio', { name: 'FIFO' })).queryByTestId('radio-dot')).toBeNull();
    await press('Run my input');
    expect(screen.getByText(/^LRU: /)).toBeOnTheScreen();
  });

  test('keeps the learner’s last input in the form for the next try', async () => {
    await toTheEnd();
    await fireEvent.changeText(field('Pages requested'), '1, 2, 1');
    await press('Run my input');
    for (let step = 0; step < 4; step++) await press('Next');
    await press('Finish');
    expect(field('Pages requested').props.value).toBe('1, 2, 1');
  });

  test('only the lesson itself counts as finished, and the bookmark button stays', async () => {
    const onFinish = jest.fn();
    const bookmark = { on: true, onToggle: jest.fn() };
    const lesson = open(simulatedFile);
    await render(
      <LessonScreen lesson={lesson} onDone={jest.fn()} onFinish={onFinish} bookmark={bookmark} />,
    );
    for (let step = 0; step < 6; step++) await press('Next');
    await press('Page 2');
    for (let step = 0; step < 3; step++) await press('Next');
    await press('Finish');
    expect(onFinish).toHaveBeenCalledTimes(1);

    await fireEvent.changeText(field('Pages requested'), '1, 2, 1');
    await press('Run my input');
    for (let step = 0; step < 4; step++) await press('Next');
    await press('Finish');
    expect(onFinish).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('togglebutton', { name: 'Bookmark' }));
    expect(bookmark.onToggle).toHaveBeenCalledTimes(1);
  });

  test('a limit the lesson sets shows a message and keeps the lesson where it is', async () => {
    await toTheEnd();
    await fireEvent.changeText(field('Frames'), '9');
    await press('Run my input');
    expect(screen.getByText('Frames must be a whole number from 1 to 5.')).toBeOnTheScreen();
    expect(screen.getByText('Lesson complete')).toBeOnTheScreen();
  });

  test('a problem the simulator finds shows its message', async () => {
    await toTheEnd();
    await fireEvent.changeText(field('Pages requested'), '');
    await press('Run my input');
    expect(screen.getByText('Add at least one page request.')).toBeOnTheScreen();
  });

  test('clears the messages once an input is accepted', async () => {
    await toTheEnd();
    await fireEvent.changeText(field('Frames'), 'x');
    await press('Run my input');
    expect(screen.getByTestId('form-problems')).toBeOnTheScreen();
    await fireEvent.changeText(field('Frames'), '2');
    await press('Run my input');
    expect(screen.queryByTestId('form-problems')).toBeNull();
  });

  test('Done after a try still leaves the lesson', async () => {
    const onDone = jest.fn();
    await render(<LessonScreen lesson={open(simulatedFile)} onDone={onDone} />);
    for (let step = 0; step < 6; step++) await press('Next');
    await press('Page 2');
    for (let step = 0; step < 3; step++) await press('Next');
    await press('Finish');
    await fireEvent.changeText(field('Frames'), '4');
    await press('Run my input');
    for (let step = 0; step < 8; step++) await press('Next');
    await press('Finish');
    await press('Done');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('a scripted lesson, or one without controls, has no form', async () => {
    await render(<LessonScreen lesson={open(sample)} onDone={jest.fn()} />);
    expect(screen.queryByRole('header', { name: 'Try your own input' })).toBeNull();

    await render(<LessonScreen lesson={open({ ...simulatedFile, controls: [] })} onDone={jest.fn()} />);
    for (let step = 0; step < 6; step++) await press('Next');
    await press('Page 2');
    for (let step = 0; step < 3; step++) await press('Next');
    await press('Finish');
    expect(screen.getByText('Lesson complete')).toBeOnTheScreen();
    expect(screen.queryByRole('header', { name: 'Try your own input' })).toBeNull();
  });

  test('goes back to the lesson’s own input, not the last try', async () => {
    await toTheEnd();
    await fireEvent.changeText(field('Pages requested'), '1, 2, 1');
    await fireEvent.press(screen.getByRole('radio', { name: 'LRU' }));
    await press('Run my input');
    for (let step = 0; step < 4; step++) await press('Next');
    await press('Finish');
    await fireEvent.changeText(field('Frames'), 'x');
    await press('Run my input');

    await press("Use the lesson's input");
    expect(field('Pages requested').props.value).toBe('5, 2, 4, 1, 2, 6, 2');
    expect(field('Frames').props.value).toBe('3');
    expect(screen.getByRole('radio', { name: 'FIFO' })).toBeChecked();
    expect(screen.queryByTestId('form-problems')).toBeNull();
  });

  test('a tap works while the keyboard is open', async () => {
    await toTheEnd();
    expect(screen.getByTestId('lesson-scroll').props.keyboardShouldPersistTaps).toBe('handled');
  });

  test('moves focus to the title once per try, not on the first open', async () => {
    // React Native's Jest setup already makes it a mock, shared by the tests above.
    const focus = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);
    focus.mockClear();
    await toTheEnd();
    expect(focus).not.toHaveBeenCalled();
    await fireEvent.changeText(field('Frames'), '4');
    await press('Run my input');
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    await press('Next');
    expect(focus).toHaveBeenCalledTimes(1);
    for (let step = 0; step < 7; step++) await press('Next');
    await press('Finish');
    await press('Run my input');
    expect(focus).toHaveBeenCalledTimes(2);
  });

  test('running the lesson’s own input plays the lesson itself again, question and all', async () => {
    await toTheEnd();
    await fireEvent.changeText(field('Frames'), '4');
    await press('Run my input');
    for (let step = 0; step < 8; step++) await press('Next');
    await press('Finish');
    await press("Use the lesson's input");
    const focus = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);
    focus.mockClear();
    await press('Run my input');

    // A fresh run too, so focus moves to its title.
    expect(focus).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Step 1 of 10')).toBeOnTheScreen();
    expect(screen.queryByText('With your own input')).toBeNull();
    for (let step = 0; step < 6; step++) await press('Next');
    expect(screen.getByText('Which page leaves?')).toBeOnTheScreen();
    expect(button('Next')).toBeDisabled();
  });

  test('a blank field shows the lesson’s limits, beside other problems', async () => {
    await toTheEnd();
    await fireEvent.changeText(field('Frames'), '');
    await press('Run my input');
    expect(screen.getByText('Frames must be a whole number from 1 to 5.')).toBeOnTheScreen();
    expect(screen.queryByText(/from 1 to 6/)).toBeNull();

    await fireEvent.changeText(field('Pages requested'), '');
    await press('Run my input');
    expect(screen.getByText('Frames must be a whole number from 1 to 5.')).toBeOnTheScreen();
    expect(screen.getByText('Add at least one page request.')).toBeOnTheScreen();
    expect(screen.queryByText(/from 1 to 6/)).toBeNull();
  });

  test('states the limits under the fields', async () => {
    await toTheEnd();
    const list = 'Whole numbers from 0 to 9, separated by commas, at most 12';
    expect(screen.getByText('Whole number from 1 to 5')).toBeOnTheScreen();
    expect(screen.getByText(list)).toBeOnTheScreen();
    expect(field('Pages requested').props.accessibilityHint).toBe(list);
    expect(field('Frames').props.accessibilityHint).toBe('Whole number from 1 to 5');
  });

  test('a chosen pill keeps the size of the others', async () => {
    await toTheEnd();
    const box = (name: string) => {
      const style = StyleSheet.flatten(screen.getByRole('radio', { name }).props.style);
      return [style.borderWidth, style.paddingHorizontal, style.paddingVertical];
    };
    // The same border in both states: unlike widths snap unalike on some screens.
    expect(box('FIFO')).toEqual(box('LRU'));
  });

  test('Space chooses a radio on the web, and other keys do not', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web');
    try {
      await toTheEnd();
      const preventDefault = jest.fn();
      const lru = () => screen.getByRole('radio', { name: 'LRU' });
      await fireEvent(lru(), 'keyDown', { key: 'a', preventDefault });
      expect(lru()).not.toBeChecked();
      await fireEvent(lru(), 'keyDown', { key: ' ', preventDefault });
      expect(lru()).toBeChecked();
      expect(preventDefault).toHaveBeenCalledTimes(1);
    } finally {
      os.restore();
    }
  });

  test('gives the list field a keyboard that can type separators', async () => {
    await toTheEnd();
    expect(field('Pages requested').props.keyboardType).toBe('numbers-and-punctuation');
    expect(field('Frames').props.keyboardType).toBe('number-pad');
  });

  test('uses the text keyboard for a list where there is no iOS number keyboard', async () => {
    const select = jest
      .spyOn(Platform, 'select')
      .mockImplementation((specifics) => (specifics as { default?: unknown }).default);
    try {
      await toTheEnd();
      expect(field('Pages requested').props.keyboardType).toBe('default');
    } finally {
      select.mockRestore();
    }
  });

  test('on the web a radio group is one tab stop, and the arrows choose in it', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web');
    try {
      await toTheEnd();
      const radio = (name: string) => screen.getByRole('radio', { name });
      const stops = () => ['FIFO', 'LRU', 'OPT'].map((name) => radio(name).props.tabIndex);
      const preventDefault = jest.fn();
      const key = (name: string, pressed: string) =>
        fireEvent(radio(name), 'keyDown', { key: pressed, preventDefault });

      expect(stops()).toEqual([0, -1, -1]);
      await key('FIFO', 'ArrowRight');
      expect(radio('LRU')).toBeChecked();
      expect(stops()).toEqual([-1, 0, -1]);
      await key('LRU', 'ArrowDown');
      expect(radio('OPT')).toBeChecked();
      await key('OPT', 'ArrowRight');
      expect(radio('FIFO')).toBeChecked();
      await key('FIFO', 'ArrowLeft');
      expect(radio('OPT')).toBeChecked();
      await key('OPT', 'ArrowUp');
      expect(radio('LRU')).toBeChecked();
      expect(preventDefault).toHaveBeenCalledTimes(5);
      await key('LRU', 'Tab');
      expect(preventDefault).toHaveBeenCalledTimes(5);
      // Modified keys are the browser's, such as Alt+Left for Back.
      for (const [modifier, pressed] of [
        ['altKey', 'ArrowLeft'],
        ['ctrlKey', 'ArrowRight'],
        ['metaKey', 'ArrowLeft'],
        ['ctrlKey', ' '],
      ]) {
        await fireEvent(radio('LRU'), 'keyDown', { key: pressed, [modifier]: true, preventDefault });
      }
      expect(radio('LRU')).toBeChecked();
      expect(preventDefault).toHaveBeenCalledTimes(5);
      await key('LRU', 'ArrowLeft');
      expect(radio('FIFO')).toBeChecked();
    } finally {
      os.restore();
    }
  });

  test('on the web each field points at its help line', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web');
    try {
      await toTheEnd();
      for (const [name, help] of [
        ['Frames', 'Whole number from 1 to 5'],
        ['Pages requested', 'Whole numbers from 0 to 9, separated by commas, at most 12'],
      ]) {
        const id = screen.getByText(help).props.nativeID;
        expect(id).toBeTruthy();
        expect(field(name).props['aria-describedby']).toBe(id);
      }
      expect(field('Frames').props['aria-describedby']).not.toBe(
        field('Pages requested').props['aria-describedby'],
      );
    } finally {
      os.restore();
    }
  });
});
