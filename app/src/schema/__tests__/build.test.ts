import { buildContent, canonicalJson, findDuplicateKeys, type HistoryFile, type SourceFile } from '../build';

const courses = [{ id: 'os', title: 'Operating systems' }];

function lesson(overrides: Record<string, unknown> = {}) {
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
    scene: { actors: [{ id: 'frames', type: 'memoryGrid', slots: 3 }] },
    steps: [
      // Not ASCII, so the size in bytes differs from the length of the string.
      { say: 'Café → one.' },
      { say: 'Two.' },
      { say: 'Three.' },
      { ask: { q: 'Which?', options: ['7', '0'], answer: 0, why: 'First in.' } },
      { say: 'Five.' },
      { say: 'Six.' },
    ],
    mistake: 'A common mistake.',
    recap: ['One line of recap.'],
    ...overrides,
  };
}

const source = (data: { id: string }, path = `os/${data.id}.json`): SourceFile => ({
  path,
  text: JSON.stringify(data),
});

const sha256 = (text: string) => `hash of ${text}`;

const build = (
  lessons: SourceFile[],
  history?: HistoryFile[],
  coursesText = JSON.stringify(courses),
) => buildContent({ courses: coursesText, lessons, history, sha256 });

describe('content build', () => {
  test('publishes a lesson under its versioned name with a full manifest entry', () => {
    const result = build([source(lesson({ version: 3 }))]);
    expect(result.errors).toEqual([]);
    expect(result.counts).toEqual({ files: 1, published: 1, drafts: 0 });

    const [output] = result.outputs ?? [];
    expect(output.name).toBe('lessons/os-sample.v3.json');
    expect(output.body).toBe(canonicalJson(lesson({ version: 3 })));
    const bytes = new TextEncoder().encode(output.body).length;
    expect(bytes).toBeGreaterThan(output.body.length);

    expect(result.manifest).toEqual({
      schema: 1,
      courses,
      lessons: [
        {
          id: 'os-sample',
          course: 'os',
          title: 'Sample lesson',
          summary: 'A lesson used only by the tests.',
          minutes: 4,
          kind: 'scripted',
          version: 3,
          minEngine: 1,
          prerequisites: [],
          file: 'lessons/os-sample.v3.json',
          bytes,
          sha256: sha256(output.body),
        },
      ],
    });
  });

  test('publishes the lesson as written, without the defaults of the schema', () => {
    const written = lesson({ prerequisites: undefined });
    const result = build([source(written)]);
    const body = JSON.parse(result.outputs?.[0].body ?? '{}');
    expect(body).not.toHaveProperty('prerequisites');
    expect(body.scene.actors[0].slots).toBe(3);
    expect(result.manifest?.lessons[0].prerequisites).toEqual([]);
  });

  test('writes object keys in sorted order at every level', () => {
    expect(canonicalJson({ b: [{ d: 1, c: 2 }], a: null })).toBe('{"a":null,"b":[{"c":2,"d":1}]}');
  });

  test('skips drafts', () => {
    const result = build([source(lesson({ status: 'draft' }))]);
    expect(result.counts).toEqual({ files: 1, published: 0, drafts: 1 });
    expect(result.outputs).toEqual([]);
    expect(result.manifest?.lessons).toEqual([]);
  });

  test('sorts the manifest by lesson id, not by folder', () => {
    const net = lesson({ id: 'z-lesson', course: 'net' });
    const os = lesson({ id: 'a-lesson' });
    const result = build(
      [source(net, 'net/z-lesson.json'), source(os)],
      undefined,
      JSON.stringify([...courses, { id: 'net', title: 'Networks' }]),
    );
    expect(result.manifest?.lessons.map((entry) => entry.id)).toEqual(['a-lesson', 'z-lesson']);
  });

  test('reports invalid JSON with its path, and builds nothing', () => {
    const result = build([source(lesson()), { path: 'os/broken.json', text: '{' }]);
    expect(result.errors).toEqual([
      expect.stringMatching(/^lessons\/os\/broken\.json: cannot read JSON/),
    ]);
    expect(result.manifest).toBeUndefined();
    expect(result.outputs).toBeUndefined();
  });

  test('orders problems the same way on every machine', () => {
    const result = build([
      { path: 'os/a.json', text: '{' },
      { path: 'os/B.json', text: '{' },
    ]);
    expect(result.errors.map((error) => error.split(':')[0])).toEqual([
      'lessons/os/B.json',
      'lessons/os/a.json',
    ]);
  });

  test('reports unknown fields in lessons and courses', () => {
    const result = build(
      [source(lesson({ titel: 'x' }))],
      undefined,
      JSON.stringify([{ ...courses[0], titel: 'x' }]),
    );
    expect(result.errors).toEqual([
      'courses.json: unknown field "0.titel" (check the spelling)',
      'lessons/os/os-sample.json: unknown field "titel" (check the spelling)',
    ]);
  });

  test('rejects a .json extension that is not lowercase', () => {
    const result = build([source(lesson(), 'os/os-sample.JSON')]);
    expect(result.errors).toEqual([
      'lessons/os/os-sample.JSON: file extension must be lowercase ".json"',
    ]);
  });
});

describe('comparison with published history', () => {
  const state = (overrides: Record<string, unknown> = {}) => source(lesson(overrides));
  const changed = state({ title: 'New title' });
  const republished =
    'lessons/os/os-sample.json: version 1 of "os-sample" was already published with different content; raise "version"';

  test('rejects new content under a published version', () => {
    expect(build([changed], [state()]).errors).toEqual([republished]);
  });

  test('accepts new content under a higher version', () => {
    expect(build([state({ version: 2, title: 'New title' })], [state()]).errors).toEqual([]);
  });

  test('rejects a version lower than the highest published one', () => {
    expect(build([state()], [state({ version: 2 })]).errors).toEqual([
      'lessons/os/os-sample.json: version went down from 2 to 1',
    ]);
    expect(build([state()], [state({ version: 3 }), state({ version: 2 })]).errors).toEqual([
      'lessons/os/os-sample.json: version went down from 3 to 1',
    ]);
  });

  test('counts only versions the commit contains as a version that went down', () => {
    const newer = state({ version: 2, title: 'Newer' });
    expect(build([state()], [{ ...newer, contained: false }, state()]).errors).toEqual([]);
    expect(build([state()], [{ ...newer, contained: true }, state()]).errors).toEqual([
      'lessons/os/os-sample.json: version went down from 2 to 1',
    ]);
  });

  test('rejects other content for a version published in a commit it does not contain', () => {
    expect(build([changed], [{ ...state(), contained: false }]).errors).toEqual([republished]);
  });

  test('ignores a change of key order', () => {
    const reordered = Object.fromEntries(Object.entries(lesson()).reverse());
    const result = build([source(reordered as ReturnType<typeof lesson>)], [state()]);
    expect(result.errors).toEqual([]);
    expect(result.manifest?.lessons[0].sha256).toBe(build([state()]).manifest?.lessons[0].sha256);
  });

  test('still rejects the change after a trip through draft', () => {
    const draft = state({ status: 'draft', title: 'New title' });
    expect(build([changed], [draft, state()]).errors).toEqual([republished]);
  });

  test('compares nothing when history holds only drafts', () => {
    expect(build([changed], [state({ status: 'draft' })]).errors).toEqual([]);
  });

  test('accepts the current content next to older versions', () => {
    const current = state({ version: 3, title: 'Third' });
    const history = [current, state({ version: 2, title: 'Second' }), state()];
    expect(build([current], history).errors).toEqual([]);
  });

  test('rejects a rewrite of a version published under looser rules', () => {
    expect(build([changed], [state({ minutes: 6 })]).errors).toEqual([republished]);
  });

  test('compares a state that fails the schema only with its own id and version', () => {
    const history = [state({ id: 'os-other', minutes: 6 }), state({ version: 0, minutes: 6 })];
    expect(build([changed], history).errors).toEqual([]);
  });

  test('counts the version of a state that fails the schema', () => {
    expect(build([state()], [state({ version: 2, minutes: 6 })]).errors).toEqual([
      'lessons/os/os-sample.json: version went down from 2 to 1',
    ]);
  });

  test('counts an added default as different content, but not a change of key order', () => {
    const before = [state({ prerequisites: undefined })];
    expect(build([state()], before).errors).toEqual([republished]);
    const reordered = Object.fromEntries(
      Object.entries(lesson({ prerequisites: undefined })).reverse(),
    );
    const now = source(reordered as ReturnType<typeof lesson>);
    expect(build([now], before).errors).toEqual([]);
  });

  test('ignores history states without a text id or a whole version', () => {
    const history = [
      state({ version: '2' }),
      state({ version: 1.5 }),
      state({ id: 5 }),
      { path: 'os/os-sample.json', text: 'null' },
    ];
    expect(build([changed], history).errors).toEqual([]);
  });

  test('skips history states that are not valid JSON', () => {
    expect(build([changed], [{ path: 'os/os-sample.json', text: '{' }]).errors).toEqual([]);
  });

  test('does not check a lesson that is a draft now', () => {
    const draft = state({ status: 'draft', title: 'New title' });
    expect(build([draft], [state({ version: 2 })]).errors).toEqual([]);
  });
});

describe('duplicated fields', () => {
  test('finds them at the top, inside a step and inside an array of objects', () => {
    expect(findDuplicateKeys('{"minutes": 4, "minutes": 5}')).toEqual(['minutes']);
    expect(findDuplicateKeys('{"steps": [{}, {"say": "a", "say": "b"}]}')).toEqual(['steps.1.say']);
    expect(findDuplicateKeys('[[{"a": [1, {}], "a": null}]]')).toEqual(['0.0.a']);
  });

  test('allows the same field in sibling objects, and braces inside text', () => {
    const text = '{"a": {"id": 1}, "b": {"id": "{\\"id\\": [,"}, "id": [true, -1.5e3]}';
    expect(findDuplicateKeys(text)).toEqual([]);
  });

  test('reads keys with escaped quotes and backslashes', () => {
    expect(findDuplicateKeys(String.raw`{"a\"b": 1, "a\\": 2, "a": 3}`)).toEqual([]);
    expect(findDuplicateKeys(String.raw`{"a\"b": 1, "a\"b": 2}`)).toEqual(['a"b']);
    // Two spellings of one key.
    expect(findDuplicateKeys(String.raw`{"a": 1, "\u0061": 2}`)).toEqual(['a']);
  });

  test('is reported for lessons and courses', () => {
    const text = source(lesson()).text.replace('"minutes":4', '"minutes":9,"minutes":4');
    const result = build(
      [{ path: 'os/os-sample.json', text }],
      undefined,
      '[{"id": "os", "title": "A", "title": "B"}]',
    );
    expect(result.errors).toEqual([
      'courses.json: duplicate field "0.title"',
      'lessons/os/os-sample.json: duplicate field "minutes"',
    ]);
  });
});

describe('byte-order mark', () => {
  const marked = (file: SourceFile) => ({ ...file, text: `\uFEFF${file.text}` });

  test('is ignored in lessons and courses, and is not published', () => {
    const plain = build([source(lesson())]);
    const result = build([marked(source(lesson()))], undefined, `\uFEFF${JSON.stringify(courses)}`);
    expect(result.errors).toEqual([]);
    expect(result.outputs).toEqual(plain.outputs);
    expect(result.manifest).toEqual(plain.manifest);
  });

  test('is ignored in history states', () => {
    const before = [marked(source(lesson()))];
    expect(build([source(lesson())], before).errors).toEqual([]);
    expect(build([source(lesson({ title: 'New title' }))], before).errors).toEqual([
      expect.stringContaining('already published with different content'),
    ]);
  });
});

describe('unusable course list', () => {
  test('reports a missing courses.json once, and builds nothing', () => {
    const result = buildContent({ courses: undefined, lessons: [], sha256 });
    expect(result.errors).toEqual(['courses.json: missing or unreadable']);
    expect(result.manifest).toBeUndefined();
    expect(result.outputs).toBeUndefined();
  });

  test.each([undefined, '{', '[]'])('does not blame lessons when courses.json is %s', (courses) => {
    const result = buildContent({ courses, lessons: [source(lesson())], sha256 });
    expect(result.errors.filter((error) => error.startsWith('lessons/'))).toEqual([]);
    expect(result.manifest).toBeUndefined();
  });
});
