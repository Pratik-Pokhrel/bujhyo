import { checkLessonSet, type LessonFile } from '../checks';
import { Lesson, MAX_STEPS, MIN_STEPS, type Course } from '../lesson';

const say = (text: string) => ({ say: text });

function scripted(overrides: Record<string, unknown> = {}) {
  return {
    id: 'os-sample',
    schema: 1,
    version: 1,
    minEngine: 1,
    status: 'published',
    kind: 'scripted',
    course: 'os',
    title: 'Sample lesson',
    summary: 'A lesson used only by the tests.',
    minutes: 4,
    prerequisites: [],
    checkedAgainst: 'Course textbook, chapter 9, traced by hand',
    scene: { actors: [{ id: 'frames', type: 'memoryGrid', label: 'Memory', slots: 3 }] },
    steps: [
      say('One.'),
      { say: 'Two.', set: { frames: { cells: [7, null, null] } } },
      say('Three.'),
      { ask: { q: 'Which page leaves?', options: ['7', '0'], answer: 0, why: 'It arrived first.' } },
      say('Five.'),
      say('Six.'),
    ],
    mistake: 'A common mistake.',
    recap: ['One line of recap.'],
    ...overrides,
  };
}

function simulated(overrides: Record<string, unknown> = {}) {
  const { scene, steps, ...base } = scripted();
  return {
    ...base,
    kind: 'simulated',
    simulator: 'pageReplacement',
    params: { policy: 'fifo', frames: 3, refs: [7, 0, 1, 2] },
    controls: [{ param: 'frames', min: 1, max: 5 }],
    questions: [{ atStep: 3, ask: { q: 'Which page leaves?', options: ['7', '0'], answer: 0, why: 'Oldest.' } }],
    ...overrides,
  };
}

const errorsOf = (data: unknown) => {
  const result = Lesson.safeParse(data);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe('lesson schema', () => {
  test('accepts a valid scripted lesson', () => {
    expect(errorsOf(scripted())).toEqual([]);
  });

  test('accepts a valid simulated lesson', () => {
    expect(errorsOf(simulated())).toEqual([]);
  });

  test('accepts a draft without checkedAgainst or a question', () => {
    const steps = scripted().steps.map((step, index) => (index === 3 ? say('Four.') : step));
    expect(errorsOf(scripted({ status: 'draft', checkedAgainst: undefined, steps }))).toEqual([]);
  });

  test('rejects a published lesson that names no source', () => {
    expect(errorsOf(scripted({ checkedAgainst: undefined }))).toEqual([
      expect.stringContaining('checked against'),
    ]);
    expect(errorsOf(scripted({ checkedAgainst: 'book' }))).toEqual([
      expect.stringContaining('checked against'),
    ]);
  });

  test('rejects a published scripted lesson with no predict question', () => {
    const steps = scripted().steps.map((step, index) => (index === 3 ? say('Four.') : step));
    expect(errorsOf(scripted({ steps }))).toEqual([expect.stringContaining('predict question')]);
  });

  test('rejects a published simulated lesson with no predict question', () => {
    expect(errorsOf(simulated({ questions: [] }))).toEqual([
      expect.stringContaining('predict question'),
    ]);
  });

  test(`rejects fewer than ${MIN_STEPS} or more than ${MAX_STEPS} steps`, () => {
    const { steps } = scripted();
    expect(errorsOf(scripted({ steps: steps.slice(0, MIN_STEPS - 1) }))).not.toEqual([]);
    const tooMany = [...steps, ...Array.from({ length: MAX_STEPS }, () => say('More.'))];
    expect(errorsOf(scripted({ steps: tooMany }))).not.toEqual([]);
  });

  test('rejects an answer that points past the options', () => {
    const steps: unknown[] = [...scripted().steps];
    steps[3] = { ask: { q: 'Which?', options: ['a', 'b'], answer: 2, why: 'Because.' } };
    expect(errorsOf(scripted({ steps }))).toEqual([expect.stringContaining('index of one of the options')]);
  });

  test('rejects a step with neither a caption nor a question', () => {
    const steps: unknown[] = [...scripted().steps];
    steps[0] = { set: { frames: {} } } as never;
    expect(errorsOf(scripted({ steps }))).toEqual([expect.stringContaining('caption')]);
  });

  test('rejects bad ids, unknown kinds, blocks and simulators', () => {
    expect(errorsOf(scripted({ id: 'OS Sample' }))).not.toEqual([]);
    expect(errorsOf(scripted({ kind: 'video' }))).not.toEqual([]);
    expect(
      errorsOf(scripted({ scene: { actors: [{ id: 'x', type: 'pieChart' }] } })),
    ).not.toEqual([]);
    expect(errorsOf(simulated({ simulator: 'bankers' }))).not.toEqual([]);
  });

  test('rejects a future schema version', () => {
    expect(errorsOf(scripted({ schema: 2 }))).not.toEqual([]);
  });
});

describe('lesson set checks', () => {
  const courses: Course[] = [{ id: 'os', title: 'Operating systems' }];
  const file = (data: Record<string, unknown>, path?: string): LessonFile => {
    const lesson = Lesson.parse(data);
    return { path: path ?? `${lesson.course}/${lesson.id}.json`, lesson };
  };

  test('accepts a consistent set', () => {
    const first = file(scripted({ id: 'os-first' }));
    const second = file(scripted({ id: 'os-second', prerequisites: ['os-first'] }));
    expect(checkLessonSet([first, second], courses)).toEqual([]);
  });

  test('rejects a file name that does not match the id or course', () => {
    const [error] = checkLessonSet([file(scripted(), 'os/other-name.json')], courses);
    expect(error.message).toContain('lessons/os/os-sample.json');
  });

  test('rejects duplicate ids', () => {
    const errors = checkLessonSet([file(scripted()), file(scripted(), 'os/os-sample.json')], courses);
    expect(errors.map((e) => e.message)).toContainEqual(expect.stringContaining('also used by'));
  });

  test('rejects an unknown course', () => {
    const errors = checkLessonSet([file(scripted({ course: 'networks' }))], courses);
    expect(errors.map((e) => e.message)).toContainEqual(expect.stringContaining('not in courses.json'));
  });

  test('rejects a step that changes an actor missing from the scene', () => {
    const steps: unknown[] = [...scripted().steps];
    steps[1] = { say: 'Two.', set: { cache: { cells: [] } } };
    const errors = checkLessonSet([file(scripted({ steps }))], courses);
    expect(errors.map((e) => e.message)).toEqual([expect.stringContaining('"cache"')]);
  });

  test('rejects a published lesson whose prerequisite is missing or a draft', () => {
    const draft = file(scripted({ id: 'os-draft', status: 'draft' }));
    const lesson = file(scripted({ prerequisites: ['os-draft', 'os-missing'] }));
    const errors = checkLessonSet([draft, lesson], courses).map((e) => e.message);
    expect(errors).toEqual([
      expect.stringContaining('"os-draft"'),
      expect.stringContaining('"os-missing"'),
    ]);
  });

  test('rejects a lesson that lists itself as a prerequisite', () => {
    const errors = checkLessonSet([file(scripted({ prerequisites: ['os-sample'] }))], courses);
    expect(errors.map((e) => e.message)).toContainEqual(expect.stringContaining('own prerequisite'));
  });
});
