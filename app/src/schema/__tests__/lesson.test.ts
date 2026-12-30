import { checkLessonSet, findUnknownKeys, type LessonFile } from '../checks';
import { Course, ENGINE_VERSION, Lesson } from '../lesson';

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

  // Limits are tested with written-out numbers.
  // From the plan: 6 to 14 steps, captions (say) of about 25 words -> 170 characters,
  // 3 to 5 minutes, 2 to 4 options, lesson titles of 60, summaries of 140, a source of at
  // least 10 characters, 1 to 3 actors and a two-line recap.
  // This project's own choices: 170 characters for q, why, mistake and recap lines,
  // option text of 60, actor labels of 40 and course titles of 60.
  const accepts = (overrides: Record<string, unknown>) => errorsOf(scripted(overrides)).length === 0;
  const many = <T>(length: number, item: (index: number) => T) =>
    Array.from({ length }, (_, index) => item(index));

  test('accepts 6 to 14 steps, not 5 or 15', () => {
    const steps = (length: number) =>
      many(length, (index) => (index === 3 ? scripted().steps[3] : say('A step.')));
    expect([5, 6, 14, 15].map((n) => accepts({ steps: steps(n) }))).toEqual([
      false, true, true, false,
    ]);
  });

  test('accepts a caption of 170 characters, not 171', () => {
    const steps = (length: number) => [say('a'.repeat(length)), ...scripted().steps.slice(1)];
    expect([170, 171].map((n) => accepts({ steps: steps(n) }))).toEqual([true, false]);
  });

  test('accepts 2 to 4 answer options, not 1 or 5', () => {
    const steps = (length: number) => [
      { ask: { q: 'Which?', options: many(length, String), answer: 0, why: 'Because.' } },
      ...scripted().steps.slice(1),
    ];
    expect([1, 2, 4, 5].map((n) => accepts({ steps: steps(n) }))).toEqual([
      false, true, true, false,
    ]);
  });

  test('accepts 1 or 2 recap lines, not 0 or 3', () => {
    expect([0, 1, 2, 3].map((n) => accepts({ recap: many(n, () => 'A line.') }))).toEqual([
      false, true, true, false,
    ]);
  });

  const question = (ask: Record<string, unknown>) => [
    { ask: { q: 'Which?', options: ['a', 'b'], answer: 0, why: 'Because.', ...ask } },
    ...scripted().steps.slice(1),
  ];

  test('accepts option text of 60 characters, not 61', () => {
    const steps = (length: number) => question({ options: ['a'.repeat(length), 'b'] });
    expect([60, 61].map((n) => accepts({ steps: steps(n) }))).toEqual([true, false]);
  });

  test('accepts questions, reasons, mistakes and recap lines of 170 characters, not 171', () => {
    const fields: ((value: string) => Record<string, unknown>)[] = [
      (q) => ({ steps: question({ q }) }),
      (why) => ({ steps: question({ why }) }),
      (mistake) => ({ mistake }),
      (line) => ({ recap: [line] }),
    ];
    for (const field of fields) {
      expect([170, 171].map((n) => accepts(field('a'.repeat(n))))).toEqual([true, false]);
    }
  });

  test('needs a source of at least 10 characters to publish', () => {
    expect([9, 10].map((n) => accepts({ checkedAgainst: 'a'.repeat(n) }))).toEqual([false, true]);
  });

  test('accepts course titles of 60 characters, not 61', () => {
    const titled = (length: number) => Course.safeParse({ id: 'os', title: 'a'.repeat(length) });
    expect([60, 61].map((n) => titled(n).success)).toEqual([true, false]);
  });

  test('rejects text made only of spaces', () => {
    const blank = '   ';
    const overrides = [
      { title: blank },
      { summary: blank },
      { mistake: blank },
      { recap: [blank] },
      { steps: [say(blank), ...scripted().steps.slice(1)] },
      { steps: question({ q: blank }) },
      { steps: question({ why: blank }) },
      { steps: question({ options: [blank, 'b'] }) },
      { scene: { actors: [{ id: 'frames', type: 'memoryGrid', label: blank }] } },
    ];
    for (const override of overrides) {
      expect(errorsOf(scripted(override))).toEqual(['must not be blank']);
    }
    expect(Course.safeParse({ id: 'os', title: blank }).success).toBe(false);
  });

  test('needs whole numbers for version, minEngine and minutes', () => {
    expect([0, 1.5, 1].map((version) => accepts({ version }))).toEqual([false, false, true]);
    expect([0, 1.5, 1].map((minEngine) => accepts({ minEngine }))).toEqual([false, false, true]);
    expect(accepts({ minutes: 3.5 })).toBe(false);
  });

  test('needs a whole answer index of 0 or more', () => {
    expect([-1, 0.5, 0].map((answer) => accepts({ steps: question({ answer }) }))).toEqual([
      false, false, true,
    ]);
  });

  test('needs a whole atStep of 0 or more', () => {
    const at = (atStep: number) =>
      errorsOf(simulated({ questions: [{ ...simulated().questions[0], atStep }] })).length === 0;
    expect([-1, 0.5, 0].map(at)).toEqual([false, false, true]);
  });

  test('checks the fields of a control', () => {
    // An empty name is among the params, so only the name rule can reject it.
    const control = (fields: Record<string, unknown>) =>
      simulated({ params: { frames: 3, '': 1 }, controls: [{ param: 'frames', ...fields }] });
    expect(errorsOf(control({ maxLength: 1 }))).toEqual([]);
    expect(errorsOf(control({ maxLength: 0 }))).not.toEqual([]);
    expect(errorsOf(control({ param: '' }))).not.toEqual([]);
    expect(errorsOf(control({ options: ['fifo'] }))).toEqual([]);
    expect(errorsOf(control({ options: [1] }))).not.toEqual([]);
    expect(Lesson.parse(control({}))).toMatchObject({ controls: [{ type: 'number' }] });
  });

  test('applies the id pattern to every id', () => {
    const places: ((id: string) => Record<string, unknown>)[] = [
      (id) => ({ id }),
      (course) => ({ course }),
      (id) => ({ prerequisites: [id] }),
      (id) => ({ scene: { actors: [{ id, type: 'tape' }] } }),
      (id) => ({ steps: [{ say: 'A.', set: { [id]: {} } }, ...scripted().steps.slice(1)] }),
    ];
    for (const place of places) {
      expect(accepts(place('os-page-2'))).toBe(true);
      for (const bad of ['OS', 'os--x', '-os', 'os-', 'os_x']) {
        expect([bad, accepts(place(bad))]).toEqual([bad, false]);
      }
    }
  });

  test('does not count spaces around the source towards its 10 characters', () => {
    expect(accepts({ checkedAgainst: '        ab' })).toBe(false);
    expect(accepts({ checkedAgainst: '  abcdefghij  ' })).toBe(true);
  });

  test('accepts only the statuses draft and published', () => {
    expect(accepts({ status: 'Published' })).toBe(false);
  });

  test('accepts only the known control types', () => {
    const controls = [{ param: 'frames', type: 'slider' }];
    expect(errorsOf(simulated({ controls }))).not.toEqual([]);
  });

  test('needs params for a simulated lesson', () => {
    // Without controls, nothing else looks at the params.
    expect(errorsOf(simulated({ params: undefined, controls: [] }))).not.toEqual([]);
  });

  test('keeps the spaces around text as written', () => {
    expect(Lesson.parse(scripted({ title: ' Spaced ' })).title).toBe(' Spaced ');
  });

  test('accepts 1 to 3 actors, not 0 or 4', () => {
    const actors = (length: number) => [
      ...scripted().scene.actors,
      ...many(3, (index) => ({ id: `extra-${index}`, type: 'tape' })),
    ].slice(0, length);
    const steps = many(6, (index) => (index === 3 ? scripted().steps[3] : say('A step.')));
    expect([0, 1, 3, 4].map((n) => accepts({ steps, scene: { actors: actors(n) } }))).toEqual([
      false, true, true, false,
    ]);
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

  test('allows only 3 to 5 minutes', () => {
    expect(errorsOf(scripted({ minutes: 2 }))).not.toEqual([]);
    expect(errorsOf(scripted({ minutes: 3 }))).toEqual([]);
    expect(errorsOf(scripted({ minutes: 5 }))).toEqual([]);
    expect(errorsOf(scripted({ minutes: 6 }))).not.toEqual([]);
  });

  test('accepts titles up to 60, summaries up to 140 and actor labels up to 40 characters', () => {
    expect(errorsOf(scripted({ title: 'a'.repeat(60) }))).toEqual([]);
    expect(errorsOf(scripted({ title: 'a'.repeat(61) }))).not.toEqual([]);
    expect(errorsOf(scripted({ summary: 'a'.repeat(140) }))).toEqual([]);
    expect(errorsOf(scripted({ summary: 'a'.repeat(141) }))).not.toEqual([]);
    const labelled = (label: string) =>
      scripted({ scene: { actors: [{ id: 'frames', type: 'memoryGrid', label }] } });
    expect(errorsOf(labelled('a'.repeat(40)))).toEqual([]);
    expect(errorsOf(labelled('a'.repeat(41)))).not.toEqual([]);
  });

  test('gives a simulated lesson empty controls and questions by default', () => {
    const lesson = Lesson.parse(
      simulated({ status: 'draft', controls: undefined, questions: undefined }),
    );
    expect(lesson).toMatchObject({ controls: [], questions: [] });
  });

  test('rejects a published simulated lesson that leaves out its questions', () => {
    expect(errorsOf(simulated({ questions: undefined }))).toEqual([
      expect.stringContaining('predict question'),
    ]);
  });

  test('rejects a control for a param that does not exist, even in a draft', () => {
    const controls = [{ param: 'frame', min: 1, max: 5 }];
    expect(errorsOf(simulated({ controls }))).toEqual(['"frame" is not one of the params']);
    expect(errorsOf(simulated({ controls, status: 'draft' }))).toEqual([
      '"frame" is not one of the params',
    ]);
  });

  test('rejects a control whose min is greater than its max', () => {
    expect(errorsOf(simulated({ controls: [{ param: 'frames', min: 5, max: 1 }] }))).toEqual([
      'min must not be greater than max',
    ]);
    expect(errorsOf(simulated({ controls: [{ param: 'frames', min: 3, max: 3 }] }))).toEqual([]);
  });
});

describe('unknown keys', () => {
  const unknownIn = (data: unknown) => findUnknownKeys(data, Lesson.parse(data));

  test('reports misspelled fields with their path', () => {
    const steps: Record<string, unknown>[] = [...scripted().steps];
    steps[4] = { say: 'Five.', sett: { frames: {} } };
    expect(unknownIn(scripted({ steps, prerequisite: ['os-first'], titel: 'x' }))).toEqual([
      'steps.4.sett',
      'prerequisite',
      'titel',
    ]);
  });

  test('looks inside questions and controls', () => {
    const steps: Record<string, unknown>[] = [...scripted().steps];
    steps[3] = {
      ask: { q: 'Which?', options: ['a', 'b'], answer: 0, why: 'Because.', hint: 'x' },
    };
    expect(unknownIn(scripted({ steps }))).toEqual(['steps.3.ask.hint']);
    expect(unknownIn(simulated({ controls: [{ param: 'frames', mn: 1 }] }))).toEqual([
      'controls.0.mn',
    ]);
  });

  test('keeps extra actor fields and anything inside set and params', () => {
    const steps: Record<string, unknown>[] = [...scripted().steps];
    steps[1] = { say: 'Two.', set: { frames: { anything: { at: 'all' } } } };
    const scene = {
      actors: [{ id: 'frames', type: 'memoryGrid', slots: 3, items: [{ deep: 1 }] }],
    };
    expect(unknownIn(scripted({ steps, scene }))).toEqual([]);
    expect(unknownIn(simulated({ params: { frames: 3, extra: { nested: true } } }))).toEqual([]);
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
    const files = [file(scripted(), 'os/first.json'), file(scripted(), 'os/second.json')];
    const errors = checkLessonSet(files, courses);
    expect(errors.map((e) => e.message)).toContain(
      'lesson id "os-sample" is also used by lessons/os/first.json',
    );
  });

  test('rejects an unknown course', () => {
    const errors = checkLessonSet([file(scripted({ course: 'networks' }))], courses);
    expect(errors.map((e) => e.message)).toContainEqual(expect.stringContaining('not in courses.json'));
  });

  test('rejects a step that changes an actor missing from the scene', () => {
    const steps: unknown[] = [...scripted().steps];
    steps[1] = { say: 'Two.', set: { cache: { cells: [] } } };
    const errors = checkLessonSet([file(scripted({ steps }))], courses);
    expect(errors.map((e) => e.message)).toEqual([
      'steps.1.set: "cache" is not an actor in the scene',
    ]);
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
    expect(errors.map((e) => e.message)).toEqual(['a lesson cannot be its own prerequisite']);
  });

  test('reports each prerequisite loop once, on its first lesson', () => {
    const lesson = (id: string, ...prerequisites: string[]) =>
      file(scripted({ id, prerequisites }));
    const files = [
      lesson('os-c', 'os-a'),
      lesson('os-b', 'os-c'),
      lesson('os-a', 'os-b'),
      lesson('os-e', 'os-d'),
      lesson('os-d', 'os-e'),
      lesson('os-f', 'os-a'),
    ];
    const expected = [
      { path: 'os/os-a.json', message: 'prerequisites form a loop: os-a -> os-b -> os-c -> os-a' },
      { path: 'os/os-d.json', message: 'prerequisites form a loop: os-d -> os-e -> os-d' },
    ];
    expect(checkLessonSet(files, courses)).toEqual(expected);
    expect(checkLessonSet([...files].reverse(), courses)).toEqual(expected);
  });

  test('checks block fields and what every step shows', () => {
    const steps: unknown[] = [...scripted().steps];
    steps[1] = { say: 'Two.', set: { frames: { cells: [7, 0, 1, 2], flsh: [0] } } };
    const errors = checkLessonSet([file(scripted({ steps }))], courses);
    expect(errors.map((e) => e.message)).toEqual([
      'unknown field "steps.1.set.frames.flsh" (check the spelling)',
      'steps.1: "frames" has 4 cells but only 3 slots',
    ]);
  });

  test('rejects two actors with the same id', () => {
    const actor = { id: 'frames', type: 'memoryGrid', slots: 3 };
    const errors = checkLessonSet([file(scripted({ scene: { actors: [actor, actor] } }))], courses);
    expect(errors.map((e) => e.message)).toEqual(['two actors in the scene share an id']);
  });

  test('reports a duplicated course id once', () => {
    const twice = [...courses, ...courses, ...courses];
    expect(checkLessonSet([], twice)).toEqual([
      { path: 'courses.json', message: 'course id "os" is used more than once' },
    ]);
  });

  test('rejects a published lesson that needs a newer engine, but not a draft', () => {
    const minEngine = ENGINE_VERSION + 1;
    const errors = checkLessonSet([file(scripted({ minEngine }))], courses);
    expect(errors.map((e) => e.message)).toEqual([
      `needs lesson engine ${minEngine}, but this app supports up to ${ENGINE_VERSION}`,
    ]);
    expect(checkLessonSet([file(scripted({ minEngine, status: 'draft' }))], courses)).toEqual([]);
  });

  test('rejects a lesson whose blocks need a higher minEngine, draft or not', () => {
    const chart = { id: 'cpu', type: 'timeline', axis: [0, 4], lanes: ['CPU'] };
    const scene = { actors: [{ id: 'frames', type: 'memoryGrid', slots: 3 }, chart] };
    const message = 'uses block "timeline", which needs "minEngine": 2 or higher';
    for (const status of ['published', 'draft']) {
      const errors = checkLessonSet([file(scripted({ scene, status }))], courses);
      expect(errors.map((e) => e.message)).toEqual([message]);
    }
    expect(checkLessonSet([file(scripted({ scene, minEngine: 2 }))], courses)).toEqual([]);
  });

  test('asks the highest engine of all blocks: a table needs 3', () => {
    const table = { id: 'procs', type: 'table', cols: ['Process'], rows: [['P1']] };
    const chart = { id: 'cpu', type: 'timeline', axis: [0, 4], lanes: ['CPU'] };
    const frames = { id: 'frames', type: 'memoryGrid', slots: 3 };
    const scene = { actors: [frames, chart, table] };
    const errors = checkLessonSet([file(scripted({ scene, minEngine: 2 }))], courses);
    expect(errors.map((e) => e.message)).toEqual([
      'uses block "table", which needs "minEngine": 3 or higher',
    ]);
    expect(checkLessonSet([file(scripted({ scene, minEngine: 3 }))], courses)).toEqual([]);
  });
});

describe('simulated lesson checks', () => {
  const courses: Course[] = [{ id: 'os', title: 'Operating systems' }];
  const messagesOf = (data: Record<string, unknown>) => {
    const lesson = Lesson.parse(data);
    return checkLessonSet([{ path: `os/${lesson.id}.json`, lesson }], courses).map((e) => e.message);
  };
  /** A simulated lesson the content build accepts: 7 steps: the simulator's 6 and a question before step 3. */
  const good = (overrides: Record<string, unknown> = {}) =>
    simulated({
      minEngine: 4,
      checkedAgainst: 'FIFO traced by hand, step by step',
      controls: [
        { param: 'frames', label: 'Frames', min: 1, max: 5 },
        { param: 'refs', type: 'numberList', label: 'Pages', min: 0, max: 9, maxLength: 12 },
      ],
      ...overrides,
    });

  test('accepts a simulated lesson whose input, question and controls fit', () => {
    expect(messagesOf(good())).toEqual([]);
  });

  test('needs the lesson engine that plays simulated lessons', () => {
    expect(messagesOf(good({ minEngine: 3 }))).toEqual([
      'a simulated lesson needs "minEngine": 4 or higher',
    ]);
  });

  test('runs the simulator on the lesson’s own params', () => {
    const controls = [{ param: 'frames' }];
    expect(messagesOf(good({ params: { policy: 'fifo', frames: 3, refs: [] }, controls }))).toEqual([
      'params: Add at least one page request.',
    ]);
  });

  test('checks where the questions are pinned', () => {
    const ask = { q: 'Which page leaves?', options: ['7', '0'], answer: 0, why: 'Oldest.' };
    for (const atStep of [0, 6]) {
      expect(messagesOf(good({ questions: [{ atStep, ask }] }))).toEqual([
        'questions.0.atStep: must be from 1 to 5',
      ]);
    }
    expect(messagesOf(good({ questions: [{ atStep: 1, ask }, { atStep: 1, ask }] }))).toEqual([
      'questions.1.atStep: another question is already on step 1',
    ]);
  });

  test('needs the lesson’s own input to fit the limits of its controls', () => {
    expect(messagesOf(good({ controls: [{ param: 'frames', label: 'Frames', min: 4, max: 5 }] }))).toEqual([
      "controls: the lesson's own input breaks a limit: Frames must be a whole number from 4 to 5.",
    ]);
  });

  test('refuses to publish a lesson whose simulator is not built, but keeps it as a draft', () => {
    const disk = { simulator: 'diskScheduling', controls: [{ param: 'frames' }] };
    expect(messagesOf(good(disk))).toEqual(['simulator "diskScheduling" is not built yet']);
    expect(messagesOf(good({ ...disk, status: 'draft' }))).toEqual([]);
  });

  test('refuses to publish a lesson whose own input gives too few steps', () => {
    const data = good({ params: { policy: 'fifo', frames: 3, refs: [1] }, questions: [{ atStep: 1, ask: simulated().questions[0].ask }] });
    expect(messagesOf(data)).toEqual([
      "questions: the lesson's own input gives 4 steps with its questions; a lesson needs 6 to 14",
    ]);
  });

  test('rejects two controls for one param, and an option listed twice', () => {
    expect(errorsOf(good({ controls: [{ param: 'frames' }, { param: 'frames' }] }))).toEqual([
      'another control already changes "frames"',
    ]);
    const options = ['fifo', { value: 'fifo', label: 'First in' }];
    expect(errorsOf(good({ controls: [{ param: 'policy', type: 'choice', options }] }))).toEqual([
      'a choice must not list an option twice',
    ]);
  });

  test('rejects two options that show the same words', () => {
    const same = [
      ['fifo', { value: 'lru', label: 'FIFO' }],
      [{ value: 'a', label: 'Same' }, { value: 'b', label: 'Same' }],
    ];
    for (const options of same) {
      expect(errorsOf(good({ controls: [{ param: 'policy', type: 'choice', options }] }))).toEqual([
        'two options of a choice must not show the same words',
      ]);
    }
  });

  test('needs the untouched form to give back the lesson’s own params', () => {
    const controls = [{ param: 'frames', type: 'numberList' }];
    expect(messagesOf(good({ controls }))).toEqual([
      'controls: the untouched form changes the lesson\'s "frames"; use a control of its type',
    ]);
  });

  test('refuses a choice option that cannot run with the lesson’s other values', () => {
    const controls = [{ param: 'policy', type: 'choice', options: ['fifo', 'lfu'] }];
    expect(messagesOf(good({ controls }))).toEqual([
      'controls.0: option "lfu" cannot run with the lesson\'s other values: Choose a policy: FIFO, LRU or optimal.',
    ]);
    const labelled = [
      { param: 'policy', type: 'choice', options: ['fifo', { value: 'opt', label: 'Optimal' }] },
    ];
    expect(messagesOf(good({ controls: labelled }))).toEqual([]);
  });

  test('refuses an option that only the lesson’s other values rule out', () => {
    // Round robin is a real policy, but this lesson has no time slice for it.
    const data = good({
      simulator: 'cpuScheduling',
      params: { policy: 'fcfs', arrivals: [0, 1, 2], bursts: [3, 2, 1] },
      controls: [{ param: 'policy', type: 'choice', options: ['fcfs', 'rr'] }],
      questions: [{ atStep: 1, ask: simulated().questions[0].ask }],
    });
    expect(messagesOf(data)).toEqual([
      'controls.0: option "rr" cannot run with the lesson\'s other values: The time slice must be a whole number from 1 to 10.',
    ]);
  });

  test('needs a control before a simulated lesson is published', () => {
    expect(errorsOf(good({ controls: [] }))).toEqual([
      'a published simulated lesson needs at least one control, to try your own input',
    ]);
    expect(errorsOf(good({ controls: [], status: 'draft' }))).toEqual([]);
  });

  test('a choice needs at least two options', () => {
    expect(errorsOf(good({ controls: [{ param: 'policy', type: 'choice', options: ['fifo'] }] }))).toEqual([
      'a choice needs at least two options',
    ]);
    expect(errorsOf(good({ controls: [{ param: 'policy', type: 'choice' }] }))).toEqual([
      'a choice needs at least two options',
    ]);
  });
});
