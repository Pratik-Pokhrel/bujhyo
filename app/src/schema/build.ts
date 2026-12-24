import { checkLessonSet, findUnknownKeys } from './checks.ts';
import type { LessonFile } from './checks.ts';
import { Courses, Lesson, SCHEMA_VERSION } from './lesson.ts';
import type { Course } from './lesson.ts';

/**
 * Turns the text of the content files into the files the app downloads.
 * Pure: tools/build-content.mjs does the file and git access.
 */

export type SourceFile = {
  /** Path relative to content/lessons, with forward slashes. */
  path: string;
  text: string;
};

export type HistoryFile = SourceFile & {
  /** False for a state from a commit that the checked-out one does not contain. Default true. */
  contained?: boolean;
};

export type BuildInput = {
  /** Text of courses.json, or undefined if it could not be read. */
  courses?: string;
  lessons: SourceFile[];
  /** Every earlier state of the lesson files; the same path may appear many times. */
  history?: HistoryFile[];
  sha256: (text: string) => string;
};

export type ManifestLesson = Pick<
  Lesson,
  | 'id'
  | 'course'
  | 'title'
  | 'summary'
  | 'minutes'
  | 'kind'
  | 'version'
  | 'minEngine'
  | 'prerequisites'
> & { file: string; bytes: number; sha256: string };

export type Manifest = { schema: number; courses: Course[]; lessons: ManifestLesson[] };

export type BuildResult = {
  /** Every problem, as "<file>: <message>". */
  errors: string[];
  counts: { files: number; published: number; drafts: number };
  /** Set only when there are no errors. */
  manifest?: Manifest;
  outputs?: { name: string; body: string }[];
};

/** JSON with one fixed key order at every level, so key order in the file changes nothing. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return item;
    const record = item as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, record[key]]),
    );
  });
}

/**
 * Fields written twice in one object, as dotted paths such as "steps.3.say".
 * JSON.parse silently keeps the last one. The text must already be valid JSON.
 */
export function findDuplicateKeys(text: string): string[] {
  // Strings, punctuation, and everything else (numbers, true, false, null).
  const tokens = text.match(/"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\]:,]|[^\s{}[\]:,"]+/g) ?? [];
  const duplicates: string[] = [];
  let position = 0;

  const walk = (prefix: string) => {
    const token = tokens[position++];
    if (token === '{') {
      const seen = new Set<string>();
      while (tokens[position] !== '}') {
        const key = JSON.parse(tokens[position]) as string;
        position += 2; // the key and the colon
        if (seen.has(key)) duplicates.push(`${prefix}${key}`);
        seen.add(key);
        walk(`${prefix}${key}.`);
        if (tokens[position] === ',') position++;
      }
      position++;
    } else if (token === '[') {
      for (let index = 0; tokens[position] !== ']'; index++) {
        walk(`${prefix}${index}.`);
        if (tokens[position] === ',') position++;
      }
      position++;
    }
  };

  walk('');
  return duplicates;
}

type Issue = { path: PropertyKey[]; message: string };

function formatIssues(issues: Issue[]): string[] {
  return issues.map((issue) => {
    const where = issue.path.length ? issue.path.join('.') : '(file)';
    return `${where}: ${issue.message}`;
  });
}

const unknownFields = (data: unknown, parsed: unknown) =>
  findUnknownKeys(data, parsed).map((key) => `unknown field "${key}" (check the spelling)`);

/** Code-unit order, so the result does not depend on the machine's language settings. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Windows tools may start a file with a byte-order mark, which JSON.parse rejects. */
const withoutMark = (text: string) => text.replace(/^\uFEFF/, '');

type PublishedState = {
  version: number;
  contained: boolean;
  /** Canonical JSON of the file as it was written. */
  body: string;
};

/**
 * Every published state of each lesson, by id. No schema check: a state was published
 * under the rules of its time. Skipped: invalid JSON, anything that is not an object,
 * a missing or non-string id, a non-integer version and a status other than "published".
 */
function publishedStates(files: HistoryFile[]): Map<string, PublishedState[]> {
  const states = new Map<string, PublishedState[]>();
  for (const { text, contained = true } of files) {
    let data: unknown;
    try {
      data = JSON.parse(withoutMark(text));
    } catch {
      continue;
    }
    if (typeof data !== 'object' || data === null) continue;
    const { id, version, status } = data as Record<string, unknown>;
    if (typeof id !== 'string' || typeof version !== 'number' || !Number.isInteger(version)) continue;
    if (status !== 'published') continue;

    const state = { version, contained, body: canonicalJson(data) };
    const known = states.get(id);
    if (known) known.push(state);
    else states.set(id, [state]);
  }
  return states;
}

export function buildContent({ courses, lessons, history = [], sha256 }: BuildInput): BuildResult {
  const errors: string[] = [];
  const report = (file: string, message: string) => errors.push(`${file}: ${message}`);

  const readJson = (file: string, raw: string): unknown => {
    const text = withoutMark(raw);
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch (error) {
      report(file, `cannot read JSON (${(error as Error).message})`);
      return undefined;
    }
    for (const key of findDuplicateKeys(text)) report(file, `duplicate field "${key}"`);
    return data;
  };

  if (courses === undefined) report('courses.json', 'missing or unreadable');

  // Stays undefined when the list cannot be used, so lessons are not blamed for it.
  let courseList: Course[] | undefined;
  const coursesData = courses === undefined ? undefined : readJson('courses.json', courses);
  if (coursesData !== undefined) {
    const result = Courses.safeParse(coursesData);
    if (result.success) {
      courseList = result.data;
      for (const message of unknownFields(coursesData, result.data)) {
        report('courses.json', message);
      }
    } else {
      for (const line of formatIssues(result.error.issues)) report('courses.json', line);
    }
  }

  const lessonFiles: LessonFile[] = [];
  /**
   * The text to publish for each file: the lesson as its author wrote it, not as parsed,
   * so a new default in the schema cannot change a published file. The app applies
   * defaults when it reads a lesson.
   */
  const bodies = new Map<string, string>();
  for (const { path, text } of [...lessons].sort((a, b) => compare(a.path, b.path))) {
    const file = `lessons/${path}`;
    if (!path.endsWith('.json')) {
      report(file, 'file extension must be lowercase ".json"');
      continue;
    }
    const data = readJson(file, text);
    if (data === undefined) continue;
    const result = Lesson.safeParse(data);
    if (!result.success) {
      for (const line of formatIssues(result.error.issues)) report(file, line);
      continue;
    }
    for (const message of unknownFields(data, result.data)) report(file, message);
    lessonFiles.push({ path, lesson: result.data });
    bodies.set(path, canonicalJson(data));
  }

  for (const { path, message } of checkLessonSet(lessonFiles, courseList)) {
    report(path === 'courses.json' ? path : `lessons/${path}`, message);
  }

  // A published file name includes the version and must never get new content.
  const states = publishedStates(history);
  for (const { path, lesson } of lessonFiles) {
    const earlier = states.get(lesson.id);
    if (!earlier || lesson.status !== 'published') continue;
    const body = bodies.get(path);
    if (earlier.some((old) => old.version === lesson.version && old.body !== body)) {
      report(
        `lessons/${path}`,
        `version ${lesson.version} of "${lesson.id}" was already published with different content; raise "version"`,
      );
    }
    // Only versions this commit already has: a branch that is merely behind main has not
    // lowered anything. The content rule above looks at every state.
    const highest = earlier
      .filter((old) => old.contained)
      .reduce((max, old) => Math.max(max, old.version), 0);
    if (lesson.version < highest) {
      report(`lessons/${path}`, `version went down from ${highest} to ${lesson.version}`);
    }
  }

  const published = lessonFiles
    .filter((file) => file.lesson.status === 'published')
    .sort((a, b) => compare(a.lesson.id, b.lesson.id));
  const counts = {
    files: lessons.length,
    published: published.length,
    drafts: lessonFiles.length - published.length,
  };
  if (errors.length > 0 || courseList === undefined) return { errors, counts };

  const encoder = new TextEncoder();
  const outputs: { name: string; body: string }[] = [];
  const manifestLessons: ManifestLesson[] = [];
  for (const { path, lesson } of published) {
    const body = bodies.get(path) as string;
    const name = `lessons/${lesson.id}.v${lesson.version}.json`;
    outputs.push({ name, body });
    manifestLessons.push({
      id: lesson.id,
      course: lesson.course,
      title: lesson.title,
      summary: lesson.summary,
      minutes: lesson.minutes,
      kind: lesson.kind,
      version: lesson.version,
      minEngine: lesson.minEngine,
      prerequisites: lesson.prerequisites,
      file: name,
      bytes: encoder.encode(body).length,
      sha256: sha256(body),
    });
  }

  const manifest = { schema: SCHEMA_VERSION, courses: courseList, lessons: manifestLessons };
  return { errors, counts, manifest, outputs };
}
