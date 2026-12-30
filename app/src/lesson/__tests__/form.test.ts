import { Control, type Control as ControlType } from '@/schema/lesson';

import { simulateCpuScheduling } from '@/simulators/cpuScheduling';

import {
  choiceOptions,
  controlLabel,
  fieldHelp,
  formValues,
  isDeepEqual,
  readForm,
  refusalMessages,
} from '../form';

const control = (fields: Record<string, unknown>): ControlType => Control.parse(fields);

const policy = control({ param: 'policy', type: 'choice', label: 'Policy', options: ['fifo', 'lru', 'opt'] });
const frames = control({ param: 'frames', label: 'Frames', min: 1, max: 5 });
const refs = control({
  param: 'refs',
  type: 'numberList',
  label: 'Pages requested',
  min: 0,
  max: 9,
  maxLength: 12,
});
const controls = [policy, frames, refs];
const params = { policy: 'fifo', frames: 3, refs: [5, 2, 4, 1, 2, 6, 2] };

describe('the form of a simulated lesson', () => {
  test('starts with the lesson’s own input, a list written with commas', () => {
    expect(formValues(controls, params)).toEqual({
      policy: 'fifo',
      frames: '3',
      refs: '5, 2, 4, 1, 2, 6, 2',
    });
  });

  test('shows an empty field for a param with no value', () => {
    expect(formValues([frames], { frames: undefined })).toEqual({ frames: '' });
    expect(formValues([frames], { frames: null })).toEqual({ frames: '' });
  });

  test('gives back the lesson’s own params when nothing changed', () => {
    expect(readForm(controls, formValues(controls, params), params)).toEqual({ ok: true, params });
  });

  test('turns typed text into numbers, and keeps the params without a control', () => {
    const result = readForm(
      [frames, refs],
      { frames: ' 4 ', refs: '1,2  3, 4 ,5' },
      { policy: 'lru', frames: 3, refs: [] },
    );
    expect(result).toEqual({ ok: true, params: { policy: 'lru', frames: 4, refs: [1, 2, 3, 4, 5] } });
  });

  test('keeps the lesson’s value for a field missing from the form', () => {
    expect(readForm(controls, { frames: '2' }, params)).toEqual({
      ok: true,
      params: { ...params, frames: 2 },
    });
  });

  test('reads an empty list as no numbers, for the simulator to answer', () => {
    expect(readForm([refs], { refs: '  ' }, params)).toEqual({ ok: true, params: { ...params, refs: [] } });
  });

  test('does not change the params it was given', () => {
    const own = { frames: 3 };
    readForm([frames], { frames: '4' }, own);
    expect(own).toEqual({ frames: 3 });
  });

  test('leaves a blank number out, for the simulator to answer', () => {
    expect(readForm([frames], { frames: '  ' }, params)).toEqual({
      ok: true,
      params: { policy: 'fifo', refs: params.refs },
    });
  });

  test('lets first come, first served run with a blank time slice, but not round robin', () => {
    const slice = control({ param: 'quantum', label: 'Time slice', min: 1, max: 10 });
    const run = (policy: string) => {
      const form = readForm([slice], { quantum: '' }, { policy, arrivals: [0], bursts: [2], quantum: 2 });
      if (!form.ok) throw new Error('the form should accept it');
      return simulateCpuScheduling(form.params);
    };
    expect(run('fcfs').ok).toBe(true);
    expect(run('rr')).toEqual({ ok: false, problems: ['The time slice must be a whole number from 1 to 10.'] });
  });

  test.each([
    ['2.5', 'Frames must be a whole number from 1 to 5.'],
    ['three', 'Frames must be a whole number from 1 to 5.'],
    ['0', 'Frames must be a whole number from 1 to 5.'],
    ['6', 'Frames must be a whole number from 1 to 5.'],
    ['1e1', 'Frames must be a whole number from 1 to 5.'],
    ['0x3', 'Frames must be a whole number from 1 to 5.'],
    ['3 4', 'Frames must be a whole number from 1 to 5.'],
  ])('refuses %j for a number field', (text, problem) => {
    expect(readForm([frames], { frames: text }, params)).toEqual({ ok: false, problems: [problem] });
  });

  test('says which limit a number has when only one is set', () => {
    const atLeast = control({ param: 'frames', label: 'Frames', min: 1 });
    const atMost = control({ param: 'frames', label: 'Frames', max: 5 });
    const none = control({ param: 'frames', label: 'Frames' });
    expect(readForm([atLeast], { frames: '0' }, params)).toEqual({
      ok: false,
      problems: ['Frames must be a whole number of at least 1.'],
    });
    expect(readForm([atMost], { frames: '9' }, params)).toEqual({
      ok: false,
      problems: ['Frames must be a whole number of at most 5.'],
    });
    expect(readForm([none], { frames: 'x' }, params)).toEqual({
      ok: false,
      problems: ['Frames must be a whole number.'],
    });
    expect(readForm([none], { frames: '-2' }, params)).toEqual({
      ok: true,
      params: { ...params, frames: -2 },
    });
  });

  test('refuses a list with something that is not a number, and names it', () => {
    expect(readForm([refs], { refs: '1, 2, x, 4' }, params)).toEqual({
      ok: false,
      problems: ['Pages requested must be whole numbers separated by commas; "x" is not a whole number.'],
    });
  });

  test('refuses a list that is too long or has a number out of range', () => {
    expect(readForm([refs], { refs: '1 2 3 4 5 6 7 8 9 0 1 2 3' }, params)).toEqual({
      ok: false,
      problems: ['Pages requested can hold at most 12 numbers.'],
    });
    expect(readForm([refs], { refs: '1, 2.5' }, params).ok).toBe(false);
    expect(readForm([refs], { refs: '1, 12' }, params)).toEqual({
      ok: false,
      problems: ['Each number in Pages requested must be a whole number from 0 to 9.'],
    });
    const atLeast = control({ param: 'refs', type: 'numberList', label: 'Pages', min: 0 });
    expect(readForm([atLeast], { refs: '-1' }, params)).toEqual({
      ok: false,
      problems: ['Each number in Pages must be a whole number of at least 0.'],
    });
  });

  test('accepts only one of the options of a choice', () => {
    expect(readForm([policy], { policy: 'lru' }, params)).toEqual({
      ok: true,
      params: { ...params, policy: 'lru' },
    });
    expect(readForm([policy], { policy: 'LRU' }, params)).toEqual({
      ok: false,
      problems: ['For Policy, choose FIFO, LRU or OPT.'],
    });
  });

  test('lists every field’s problem at once', () => {
    const result = readForm(controls, { policy: '', frames: '9', refs: 'a' }, params);
    expect(result.ok === false && result.problems).toHaveLength(3);
  });

  test('names a field by its label, or by its param without one', () => {
    expect(controlLabel(frames)).toBe('Frames');
    expect(controlLabel(control({ param: 'frames' }))).toBe('frames');
  });

  test('shows an option by its label, or in capitals without one', () => {
    const labelled = control({
      param: 'policy',
      type: 'choice',
      label: 'Policy',
      options: ['fifo', { value: 'opt', label: 'Optimal' }],
    });
    expect(choiceOptions(labelled)).toEqual([
      { value: 'fifo', label: 'FIFO' },
      { value: 'opt', label: 'Optimal' },
    ]);
    expect(readForm([labelled], { policy: 'opt' }, params)).toEqual({
      ok: true,
      params: { ...params, policy: 'opt' },
    });
    expect(readForm([labelled], { policy: 'Optimal' }, params)).toEqual({
      ok: false,
      problems: ['For Policy, choose FIFO or Optimal.'],
    });
  });

  test('states a field’s limits under it', () => {
    expect(fieldHelp(frames)).toBe('Whole number from 1 to 5');
    expect(fieldHelp(control({ param: 'frames', min: 1 }))).toBe('Whole number of at least 1');
    expect(fieldHelp(control({ param: 'frames', max: 5 }))).toBe('Whole number of at most 5');
    expect(fieldHelp(control({ param: 'frames' }))).toBeUndefined();
    expect(fieldHelp(refs)).toBe('Whole numbers from 0 to 9, separated by commas, at most 12');
    expect(fieldHelp(control({ param: 'refs', type: 'numberList' }))).toBe(
      'Whole numbers, separated by commas',
    );
    expect(fieldHelp(policy)).toBeUndefined();
  });

  test('shows the control’s limits for a blank field the simulator needs', () => {
    const pages = 'Add at least one page request.';
    const problemsOf = jest.fn(() => [pages]);
    const messages = refusalMessages(
      controls,
      { policy: 'fifo', frames: ' ', refs: '' },
      { policy: 'fifo', refs: [] },
      params,
      // What the simulator says with the frames left out.
      ['The number of frames must be a whole number from 1 to 6.', pages],
      problemsOf,
    );
    expect(messages).toEqual([
      'Frames must be a whole number from 1 to 5.',
      'Add at least one page request.',
    ]);
    // The second run has the lesson's own value in the blank field.
    expect(problemsOf).toHaveBeenCalledWith({ policy: 'fifo', frames: 3, refs: [] });
  });

  test('keeps the simulator’s messages when no number field is blank', () => {
    const problemsOf = jest.fn(() => []);
    const values = { frames: '2', refs: '' };
    expect(refusalMessages(controls, values, params, params, ['No pages.'], problemsOf)).toEqual([
      'No pages.',
    ]);
    expect(problemsOf).not.toHaveBeenCalled();
  });

  test('says nothing of a blank field the input does not need', () => {
    const slice = control({ param: 'quantum', label: 'Time slice', min: 1, max: 10 });
    const own = { policy: 'fcfs', arrivals: [0], bursts: [2], quantum: 2 };
    const problemsOf = (input: Record<string, unknown>) => {
      const run = simulateCpuScheduling(input);
      return run.ok ? [] : run.problems;
    };
    const form = readForm([slice], { quantum: '' }, { ...own, bursts: [99] });
    if (!form.ok) throw new Error('the form should accept it');
    const first = problemsOf(form.params);
    expect(refusalMessages([slice], { quantum: '' }, form.params, own, first, problemsOf)).toEqual([
      "P1's burst time must be a whole number from 1 to 10.",
    ]);
  });

  test('says nothing that comes only from a value filled into a blank field', () => {
    const slice = control({ param: 'quantum', label: 'Time slice', min: 1, max: 10 });
    // With the lesson's slice of 2 these need 15 steps; with a slice of 5 they play.
    const own = { policy: 'rr', arrivals: [0, 0, 0], bursts: [10, 10, 10], quantum: 2 };
    const problemsOf = (input: Record<string, unknown>) => {
      const run = simulateCpuScheduling(input);
      return run.ok ? [] : run.problems;
    };
    const form = readForm([slice], { quantum: '' }, own);
    if (!form.ok) throw new Error('the form should accept it');
    const first = problemsOf(form.params);
    expect(refusalMessages([slice], { quantum: '' }, form.params, own, first, problemsOf)).toEqual([
      'Time slice must be a whole number from 1 to 10.',
    ]);
  });

  test('reads "-0" as 0, in a number and in a list', () => {
    const zero = control({ param: 'frames', label: 'Frames', min: 0 });
    const result = readForm([zero, refs], { frames: '-0', refs: '-0, 1' }, params);
    if (!result.ok) throw new Error('should be accepted');
    expect(result.params.frames).toBe(0);
    expect(result.params.refs).toEqual([0, 1]);
    expect(isDeepEqual(result.params, { ...params, frames: 0, refs: [0, 1] })).toBe(true);
  });

  test('compares params by value', () => {
    expect(isDeepEqual({ a: [1, 2], b: 'x' }, { b: 'x', a: [1, 2] })).toBe(true);
    const others = [{ a: [1] }, { a: [2, 1] }, { a: { 0: 1, 1: 2 } }, { a: [1, 2], b: 1 }, null];
    for (const other of others) expect(isDeepEqual({ a: [1, 2] }, other)).toBe(false);
  });

  test('never throws, whatever is typed', () => {
    const pieces = ['1', '9', '-', '.', ',', ' ', 'x', '0', '12', '\n', 'e', '+'];
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    for (let run = 0; run < 300; run++) {
      const text = Array.from({ length: next() % 12 }, () => pieces[next() % pieces.length]).join('');
      const result = readForm(controls, { policy: 'fifo', frames: text.slice(0, 2), refs: text }, params);
      if (result.ok) {
        // A blank number field leaves its param out.
        if ('frames' in result.params) expect(Number.isFinite(result.params.frames)).toBe(true);
        for (const page of result.params.refs as number[]) expect(Number.isFinite(page)).toBe(true);
      } else {
        expect(result.problems.length).toBeGreaterThan(0);
      }
    }
  });
});
