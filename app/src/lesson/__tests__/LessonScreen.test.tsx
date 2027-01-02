import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, ScrollView } from 'react-native';

import * as motion from '@/blocks/motion';
import { colors } from '@/theme/colors';
import { setScheme } from '@/theme/scheme';

import sample from '../dev-sample.json';
import { LessonScreen, REPLAY_HOLD } from '../LessonScreen';
import { openLesson } from '../open';

const opened = openLesson(sample);
if (opened.status !== 'ready') throw new Error('the sample lesson should open');
const { lesson } = opened;

const ask = sample.steps[3].ask as { q: string; options: string[]; why: string };

// Its ScrollView mock shares these two methods between every ScrollView.
const scrollTo = jest.mocked(ScrollView.prototype.scrollTo);
const scrollToEnd = jest.mocked(ScrollView.prototype.scrollToEnd);

afterEach(() => {
  setScheme('light', { save: false });
  jest.restoreAllMocks();
  jest.useRealTimers();
  scrollTo.mockClear();
  scrollToEnd.mockClear();
});

async function renderLesson() {
  const onDone = jest.fn();
  await render(<LessonScreen lesson={lesson} onDone={onDone} />);
  return onDone;
}

const button = (name: string) => screen.getByRole('button', { name });
const press = async (name: string) => fireEvent.press(button(name));
const pressTimes = async (name: string, times: number) => {
  for (let time = 0; time < times; time++) await press(name);
};
/** The block drawing whose one-line description matches. */
const diagram = (name: string | RegExp) => screen.getByRole('image', { name });
/** The one part of the screen a screen reader announces when it changes. */
const announced = () => within(screen.getByTestId('announcements'));
const liveRegions = () =>
  JSON.stringify(screen.toJSON()).split('"accessibilityLiveRegion":"polite"').length - 1;
/** The content of the scroll view changed size, as it does when an answer adds lines. */
const resizeContent = async () =>
  fireEvent(screen.getByTestId('lesson-scroll'), 'contentSizeChange', 360, 900);

describe('the lesson screen', () => {
  test('starts on the first step with the title, the caption and the progress', async () => {
    await renderLesson();
    expect(screen.getByRole('header', { name: lesson.title })).toBeOnTheScreen();
    expect(screen.getByText(sample.steps[0].say as string)).toBeOnTheScreen();
    expect(screen.getByText('Step 1 of 8')).toBeOnTheScreen();
    expect(button('Back')).toBeDisabled();
  });

  test('draws every actor with its state at the current step', async () => {
    await renderLesson();
    expect(diagram('Pages requested: 7, 0, 1, 2, 0, 3, 0. Current: 7, item 1 of 7.')).toBeOnTheScreen();
    expect(diagram('Memory (3 frames): empty, empty, empty.')).toBeOnTheScreen();

    await press('Next');
    expect(diagram('Memory (3 frames): 7, empty, empty. Just changed: slot 1.')).toBeOnTheScreen();
  });

  test('Next and Back move one step at a time', async () => {
    await renderLesson();
    await press('Next');
    expect(screen.getByText(sample.steps[1].say as string)).toBeOnTheScreen();
    expect(screen.getByText('Step 2 of 8')).toBeOnTheScreen();
    expect(button('Back')).toBeEnabled();

    await press('Back');
    expect(screen.getByText(sample.steps[0].say as string)).toBeOnTheScreen();
    expect(diagram('Memory (3 frames): empty, empty, empty.')).toBeOnTheScreen();
  });

  test('announces the caption of a step', async () => {
    await renderLesson();
    expect(announced().getByText(sample.steps[0].say as string)).toBeOnTheScreen();
    // So that Android never flattens the live region away.
    expect(screen.getByTestId('announcements')).toHaveProp('collapsable', false);
    expect(liveRegions()).toBe(1);
  });

  test('announces the question on a question step, which has no caption', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    expect(announced().getByText(ask.q)).toBeOnTheScreen();
    expect(liveRegions()).toBe(1);
  });

  test('announces the verdict and the reason after an answer', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 0');
    expect(announced().getByText(`Not quite. ${ask.why}`)).toBeOnTheScreen();
    expect(liveRegions()).toBe(1);
  });

  test('announces the common mistake at the end of the lesson', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 7');
    await pressTimes('Next', 4);
    await press('Finish');
    expect(announced().getByText(sample.mistake)).toBeOnTheScreen();
    expect(liveRegions()).toBe(1);
  });

  test('shows the options in the order the lesson writes them', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    const shown = screen.getAllByRole('button', { name: /^Page \d$/ }).map((option) => option.props.accessibilityLabel);
    expect(shown).toEqual(['Page 7', 'Page 0', 'Page 1']);
  });

  test('a question blocks Next until it is answered', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    expect(screen.getByText(ask.q)).toBeOnTheScreen();
    expect(screen.getByText('Choose an answer to continue.')).toBeOnTheScreen();
    expect(button('Next')).toBeDisabled();

    await press('Next');
    expect(screen.getByText('Step 4 of 8')).toBeOnTheScreen();
  });

  test('a wrong answer is marked, with the right one and the reason', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 0');

    expect(screen.getByText(`Not quite. ${ask.why}`)).toBeOnTheScreen();
    expect(button('Page 0, Your answer')).toBeDisabled();
    expect(button('Page 7, Right answer')).toBeDisabled();
    expect(button('Page 1')).toBeDisabled();

    await press('Next');
    expect(screen.getByText(sample.steps[4].say as string)).toBeOnTheScreen();
  });

  test('a right answer says so', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 7');
    expect(screen.getByText(`Correct. ${ask.why}`)).toBeOnTheScreen();
    expect(button('Page 7, Your answer, right')).toBeOnTheScreen();
  });

  test('keeps the answer after Back and Next, and never takes a second one', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 1');
    await press('Back');
    await press('Next');

    expect(screen.getByText(`Not quite. ${ask.why}`)).toBeOnTheScreen();
    await press('Page 7, Right answer');
    expect(button('Page 1, Your answer')).toBeOnTheScreen();
  });

  test('Finish ends the lesson with the common mistake and the recap', async () => {
    const onDone = await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 7');
    await pressTimes('Next', 4);
    expect(screen.getByText('Step 8 of 8')).toBeOnTheScreen();

    await press('Finish');
    expect(screen.getByText('Lesson complete')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Common mistake' })).toBeOnTheScreen();
    expect(screen.getByText(sample.mistake)).toBeOnTheScreen();
    for (const line of sample.recap) expect(screen.getByText(line)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Replay' })).toBeNull();

    await press('Done');
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test('tells the caller at Finish, and shows a bookmark button only when given one', async () => {
    const onFinish = jest.fn();
    await render(<LessonScreen lesson={lesson} onDone={jest.fn()} onFinish={onFinish} />);
    expect(screen.queryByRole('togglebutton')).toBeNull();
    await pressTimes('Next', 3);
    await press('Page 7');
    await pressTimes('Next', 4);
    await press('Back');
    await press('Next');
    expect(onFinish).not.toHaveBeenCalled();
    await press('Finish');
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  test('puts the bookmark button before the step label, away from the top right', async () => {
    const bookmark = { on: false, onToggle: jest.fn() };
    await render(<LessonScreen lesson={lesson} onDone={jest.fn()} bookmark={bookmark} />);
    const page = JSON.stringify(screen.toJSON());
    const button = page.indexOf('"accessibilityLabel":"Bookmark"');
    expect(button).toBeGreaterThan(-1);
    expect(button).toBeLessThan(page.indexOf('"Step 1 of 8"'));
  });

  test('Back from the end shows the last step again', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 7');
    await pressTimes('Next', 4);
    await press('Finish');

    await press('Back');
    expect(screen.getByText('Step 8 of 8')).toBeOnTheScreen();
    expect(screen.getByText(sample.steps[7].say as string)).toBeOnTheScreen();
    expect(button('Finish')).toBeEnabled();
  });

  test('Replay jumps back to the state before the step, then moves to the step again', async () => {
    jest.useFakeTimers();
    await renderLesson();
    for (const image of screen.getAllByRole('image')) {
      await fireEvent.layout(image, { width: 400 });
    }
    await pressTimes('Next', 2);
    const moving = jest.spyOn(motion, 'useMovingValue');

    await press('Replay');
    // Step 3 starts from step 2's state: the cursor on the first page, slot 1 just filled.
    expect(diagram(/Current: 7, item 1 of 7\.$/)).toBeOnTheScreen();
    expect(diagram('Memory (3 frames): 7, empty, empty. Just changed: slot 1.')).toBeOnTheScreen();
    expect(moving).toHaveBeenCalledWith(screen.getByTestId('tape-cell-0').props.x, true);
    expect(moving).not.toHaveBeenCalledWith(expect.anything(), false);

    moving.mockClear();
    await act(async () => {
      jest.advanceTimersByTime(REPLAY_HOLD);
    });
    expect(diagram(/Current: 1, item 3 of 7\.$/)).toBeOnTheScreen();
    expect(diagram('Memory (3 frames): 7, 0, 1. Just changed: slots 2 and 3.')).toBeOnTheScreen();
    expect(moving).toHaveBeenCalledWith(screen.getByTestId('tape-cell-2').props.x, false);
  });

  test('Replay on the first step starts from the scene as the lesson sets it up', async () => {
    jest.useFakeTimers();
    await renderLesson();
    await press('Replay');
    // Before the first step the tape has no current page and the three slots are empty.
    expect(diagram('Pages requested: 7, 0, 1, 2, 0, 3, 0.')).toBeOnTheScreen();

    await act(async () => {
      jest.advanceTimersByTime(REPLAY_HOLD);
    });
    expect(diagram(/Current: 7, item 1 of 7\.$/)).toBeOnTheScreen();
  });

  test('Next during a replay goes straight to the next step', async () => {
    jest.useFakeTimers();
    await renderLesson();
    await pressTimes('Next', 2);
    await press('Replay');
    await press('Next');
    // The question step: its own state, not the replayed step's highlights.
    expect(diagram('Memory (3 frames): 7, 0, 1.')).toBeOnTheScreen();
  });

  test('Replay ends for good at Next, also when Back returns within the hold', async () => {
    jest.useFakeTimers();
    await renderLesson();
    await pressTimes('Next', 2);
    await press('Replay');
    await press('Next');
    await press('Back');
    expect(diagram('Memory (3 frames): 7, 0, 1. Just changed: slots 2 and 3.')).toBeOnTheScreen();
  });

  test('can open partway, and then plays that step as Replay does', async () => {
    jest.useFakeTimers();
    await render(<LessonScreen lesson={lesson} onDone={jest.fn()} resumeAt={2} />);
    expect(screen.getByText('Step 3 of 8')).toBeOnTheScreen();
    expect(screen.getByText(sample.steps[2].say as string)).toBeOnTheScreen();
    expect(button('Back')).toBeEnabled();
    // First the state before the step, then the step itself.
    expect(diagram('Memory (3 frames): 7, empty, empty. Just changed: slot 1.')).toBeOnTheScreen();

    await act(async () => {
      jest.advanceTimersByTime(REPLAY_HOLD);
    });
    expect(diagram('Memory (3 frames): 7, 0, 1. Just changed: slots 2 and 3.')).toBeOnTheScreen();
  });

  test('opening at a step past the end opens the last step', async () => {
    await render(<LessonScreen lesson={lesson} onDone={jest.fn()} resumeAt={99} />);
    expect(screen.getByText('Step 8 of 8')).toBeOnTheScreen();
    expect(button('Finish')).toBeEnabled();
  });

  test('opening at a question leaves it unanswered, so it still blocks Next', async () => {
    await render(<LessonScreen lesson={lesson} onDone={jest.fn()} resumeAt={3} />);
    expect(screen.getByText(ask.q)).toBeOnTheScreen();
    expect(button('Next')).toBeDisabled();
  });

  test('tells the caller about Replay, with the current step', async () => {
    const onReplay = jest.fn();
    await render(<LessonScreen lesson={lesson} onDone={jest.fn()} onReplay={onReplay} />);
    await pressTimes('Next', 2);
    await press('Replay');
    expect(onReplay).toHaveBeenCalledTimes(1);
    expect(onReplay).toHaveBeenCalledWith(2);
  });

  test('tells the caller when the learner moves on or answers, not on Replay or Done', async () => {
    const onMove = jest.fn();
    await render(<LessonScreen lesson={lesson} onDone={jest.fn()} onMove={onMove} />);
    const movesAfter = async (name: string) => {
      onMove.mockClear();
      await press(name);
      return onMove.mock.calls.length;
    };

    expect(await movesAfter('Next')).toBe(1);
    expect(await movesAfter('Back')).toBe(1);
    await pressTimes('Next', 3);
    expect(await movesAfter('Replay')).toBe(0);
    expect(await movesAfter('Page 7')).toBe(1);
    await pressTimes('Next', 4);
    await press('Finish');
    expect(await movesAfter('Done')).toBe(0);
  });

  test('brings the reason into view after an answer', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    await resizeContent();
    expect(scrollToEnd).not.toHaveBeenCalled();

    await press('Page 0');
    await resizeContent();
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
    expect(scrollToEnd).toHaveBeenCalledWith({ animated: true });

    await resizeContent();
    expect(scrollToEnd).toHaveBeenCalledTimes(1);
  });

  test('jumps to the reason when the phone asks for less motion', async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true);
    await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 0');
    await resizeContent();
    expect(scrollToEnd).toHaveBeenCalledWith({ animated: false });
  });

  test('goes back to the top, where the diagram is, when the step changes', async () => {
    await renderLesson();
    const top = { y: 0, animated: false };
    const goesToTop = async (name: string) => {
      scrollTo.mockClear();
      await press(name);
      expect(scrollTo).toHaveBeenCalledWith(top);
    };

    await goesToTop('Next');
    await goesToTop('Back');
    await pressTimes('Next', 3);
    await press('Page 7');
    await pressTimes('Next', 4);
    await goesToTop('Finish');
    await goesToTop('Back');
  });

  test('goes back to the top on Replay, so the replayed diagram is in view', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 0');
    await resizeContent();
    scrollTo.mockClear();

    await press('Replay');
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
  });

  test('Replay cancels a pending scroll to the reason', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 0');

    await press('Replay');
    await resizeContent();
    expect(scrollToEnd).not.toHaveBeenCalled();
  });

  test('Next cancels a pending scroll to the reason', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 0');

    await press('Next');
    await resizeContent();
    expect(scrollToEnd).not.toHaveBeenCalled();
  });

  test('does not scroll to the end on returning to an answered question', async () => {
    await renderLesson();
    await pressTimes('Next', 3);
    await press('Page 7');
    await resizeContent();
    scrollToEnd.mockClear();

    await press('Next');
    await resizeContent();
    await press('Back');
    await resizeContent();
    expect(scrollToEnd).not.toHaveBeenCalled();
  });

  test('with reduce motion, Next jumps and Replay holds the step before, then jumps', async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true);
    jest.useFakeTimers();
    await renderLesson();
    for (const image of screen.getAllByRole('image')) {
      await fireEvent.layout(image, { width: 400 });
    }
    const moving = jest.spyOn(motion, 'useMovingValue');

    await pressTimes('Next', 2);
    expect(moving).toHaveBeenCalledWith(screen.getByTestId('tape-cell-2').props.x, true);
    expect(moving).not.toHaveBeenCalledWith(expect.anything(), false);

    moving.mockClear();
    await press('Replay');
    expect(diagram(/Current: 7, item 1 of 7\.$/)).toBeOnTheScreen();

    await act(async () => {
      jest.advanceTimersByTime(REPLAY_HOLD);
    });
    expect(diagram(/Current: 1, item 3 of 7\.$/)).toBeOnTheScreen();
    expect(moving).toHaveBeenCalledWith(screen.getByTestId('tape-cell-2').props.x, true);
    expect(moving).not.toHaveBeenCalledWith(expect.anything(), false);
  });

  test('uses the dark colours when the phone is in dark mode', async () => {
    setScheme('dark', { save: false });
    await renderLesson();
    expect(screen.getByRole('header', { name: lesson.title })).toHaveStyle({
      color: colors.dark.text,
    });
  });
});
