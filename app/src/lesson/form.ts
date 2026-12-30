/**
 * The "try your own input" form of a simulated lesson (plan, Phase 3, Controls), without its
 * screen: what each field shows at first, and how the text a learner typed becomes params.
 * Pure functions that never throw. The form checks only what its controls state (numbers,
 * limits, list length, options); the simulator then checks the rest with its own messages.
 */
import type { Control } from '../schema/lesson.ts';

/** The text of each field, by param. A choice holds the chosen option. */
export type FormValues = Record<string, string>;

export type FormResult =
  | { ok: true; params: Record<string, unknown> }
  /** Messages for the learner, in plain words. */
  | { ok: false; problems: string[] };

/** The name of a field as the form shows it. */
export const controlLabel = (control: Control) => control.label ?? control.param;

/**
 * The options of a choice, each with the words the form shows for it: its label, or else its
 * value in capitals, "fifo" becoming "FIFO".
 */
export const choiceOptions = (control: Control) =>
  (control.options ?? []).map((option) =>
    typeof option === 'string' ? { value: option, label: option.toUpperCase() } : option,
  );

/** A whole number, such as 3 or -2; every simulator needs whole numbers. */
const NUMBER = /^-?\d+$/;

/** What each field shows at first: the lesson's own input. */
export function formValues(controls: readonly Control[], params: Readonly<Record<string, unknown>>): FormValues {
  const values: FormValues = {};
  for (const control of controls) {
    const value = params[control.param];
    values[control.param] = Array.isArray(value)
      ? Array.from(value, (item) => String(item)).join(', ')
      : value === undefined || value === null
        ? ''
        : String(value);
  }
  return values;
}

/** " from 1 to 5", " of at least 1", " of at most 5", or nothing when there are no limits. */
function range(control: Control): string {
  const { min, max } = control;
  if (min !== undefined && max !== undefined) return ` from ${min} to ${max}`;
  if (min !== undefined) return ` of at least ${min}`;
  if (max !== undefined) return ` of at most ${max}`;
  return '';
}

const wholeNumberProblem = (control: Control) =>
  `${controlLabel(control)} must be a whole number${range(control)}.`;

/** The line under a field that states its limits before anything is refused. */
export function fieldHelp(control: Control): string | undefined {
  if (control.type === 'numberList') {
    const most = control.maxLength === undefined ? '' : `, at most ${control.maxLength}`;
    return `Whole numbers${range(control)}, separated by commas${most}`;
  }
  if (control.type === 'number' && range(control) !== '') return `Whole number${range(control)}`;
  return undefined;
}

/** Whether two values read from JSON are the same. */
export function isDeepEqual(a: unknown, b: unknown): boolean {
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
    return Object.is(a, b);
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b, key) &&
        isDeepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    )
  );
}

/**
 * The messages for an input the simulator refused. A blank number field was left out, so the
 * simulator would name its own limits for it. It is run again with each blank field holding the
 * lesson's own value: if that changes what it says, the blank fields are part of the problem,
 * and the control's message for each comes before what the second run says. If not, they are
 * irrelevant to this input, and the first messages stand. A message only the second run gives
 * is left out: it comes from a value the learner did not enter.
 */
export function refusalMessages(
  controls: readonly Control[],
  values: Readonly<FormValues>,
  read: Readonly<Record<string, unknown>>,
  lessonParams: Readonly<Record<string, unknown>>,
  problems: string[],
  problemsOf: (params: Record<string, unknown>) => string[],
): string[] {
  const blank = controls.filter(
    ({ type, param }) =>
      type === 'number' && Object.hasOwn(values, param) && values[param].trim() === '',
  );
  if (blank.length === 0) return problems;
  const filled = { ...read };
  for (const { param } of blank) filled[param] = lessonParams[param];
  const others = problemsOf(filled);
  if (isDeepEqual(others, problems)) return problems;
  return [...blank.map(wholeNumberProblem), ...others.filter((other) => problems.includes(other))];
}

/** The number a field's text stands for; "-0" is 0, so it does not count as a changed input. */
const toNumber = (text: string) => Number(text) + 0;

const inRange = ({ min, max }: Control, value: number) =>
  (min === undefined || value >= min) && (max === undefined || value <= max);

/**
 * Turns the form into params: the lesson's params with each field's value in place of its
 * own. A field missing from `values` keeps the lesson's value.
 */
export function readForm(
  controls: readonly Control[],
  values: Readonly<FormValues>,
  params: Readonly<Record<string, unknown>>,
): FormResult {
  const problems: string[] = [];
  const read: Record<string, unknown> = { ...params };

  for (const control of controls) {
    if (!Object.hasOwn(values, control.param)) continue;
    const text = values[control.param].trim();
    const label = controlLabel(control);

    switch (control.type) {
      case 'number': {
        // A blank field leaves the param out, for the simulator to answer: not every
        // input needs it (a time slice matters only to round robin).
        if (text === '') {
          delete read[control.param];
        } else if (!NUMBER.test(text) || !inRange(control, Number(text))) {
          problems.push(wholeNumberProblem(control));
        } else {
          read[control.param] = toNumber(text);
        }
        break;
      }
      case 'numberList': {
        const items = text === '' ? [] : text.split(/[\s,]+/).filter((item) => item !== '');
        const wrong = items.filter((item) => !NUMBER.test(item));
        if (wrong.length > 0) {
          problems.push(
            `${label} must be whole numbers separated by commas; "${wrong[0]}" is not a whole number.`,
          );
        } else if (control.maxLength !== undefined && items.length > control.maxLength) {
          problems.push(`${label} can hold at most ${control.maxLength} numbers.`);
        } else if (items.some((item) => !inRange(control, Number(item)))) {
          problems.push(
            `Each number in ${label} must be a whole number${range(control)}.`,
          );
        } else {
          read[control.param] = items.map(toNumber);
        }
        break;
      }
      case 'choice': {
        const options = choiceOptions(control);
        if (!options.some((option) => option.value === text)) {
          const names = options.map((option) => option.label);
          const list = `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
          problems.push(`For ${label}, choose ${list}.`);
        } else {
          read[control.param] = text;
        }
        break;
      }
    }
  }

  return problems.length > 0 ? { ok: false, problems } : { ok: true, params: read };
}
