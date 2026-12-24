#!/usr/bin/env node
/**
 * Validates every lesson and builds the files the app downloads.
 *
 *   node tools/build-content.mjs           validate, then write content/dist
 *   node tools/build-content.mjs --check   validate only, write nothing
 *
 * Run it from app/ with `npm run build:content` or `npm run check:content`.
 * It imports the app's TypeScript schema directly (Node 22.18+ strips the types),
 * so the app, the tests and this build share one set of rules.
 *
 * Output (only lessons with status "published"):
 *   content/dist/manifest.json              every published lesson, with its SHA-256
 *   content/dist/lessons/<id>.v<version>.json   one file per lesson version, never changed
 *
 * Exits with code 1 and lists every problem if any file is invalid, so a broken
 * lesson stops the pipeline before anything is published.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkLessonSet } from '../app/src/schema/checks.ts';
import { Courses, Lesson, SCHEMA_VERSION } from '../app/src/schema/lesson.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = path.join(root, 'content');
const lessonsDir = path.join(contentDir, 'lessons');
const distDir = path.join(contentDir, 'dist');
const checkOnly = process.argv.includes('--check');

const errors = [];
const report = (file, message) => errors.push(`${file}: ${message}`);
const toPosix = (p) => p.split(path.sep).join('/');

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    report(toPosix(path.relative(contentDir, file)), `cannot read JSON (${error.message})`);
    return undefined;
  }
}

function formatIssues(issues) {
  return issues.map((issue) => {
    const where = issue.path.length ? issue.path.join('.') : '(file)';
    return `${where}: ${issue.message}`;
  });
}

async function findLessonFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}

const coursesData = await readJson(path.join(contentDir, 'courses.json'));
let courses = [];
if (coursesData !== undefined) {
  const result = Courses.safeParse(coursesData);
  if (result.success) courses = result.data;
  else for (const line of formatIssues(result.error.issues)) report('courses.json', line);
}

const lessonFiles = [];
for (const file of await findLessonFiles(lessonsDir)) {
  const relative = toPosix(path.relative(lessonsDir, file));
  const data = await readJson(file);
  if (data === undefined) continue;
  const result = Lesson.safeParse(data);
  if (!result.success) {
    for (const line of formatIssues(result.error.issues)) report(`lessons/${relative}`, line);
    continue;
  }
  lessonFiles.push({ path: relative, lesson: result.data });
}

for (const { path: file, message } of checkLessonSet(lessonFiles, courses)) {
  report(file === 'courses.json' ? file : `lessons/${file}`, message);
}

if (errors.length > 0) {
  console.error(`Content check failed with ${errors.length} problem(s):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const published = lessonFiles.filter(({ lesson }) => lesson.status === 'published');
const drafts = lessonFiles.length - published.length;
console.log(
  `Content check passed: ${lessonFiles.length} lesson file(s), ${published.length} published, ${drafts} draft(s).`,
);

if (checkOnly) process.exit(0);

await rm(distDir, { recursive: true, force: true });
await mkdir(path.join(distDir, 'lessons'), { recursive: true });

const manifestLessons = [];
for (const { lesson } of published.sort((a, b) => a.lesson.id.localeCompare(b.lesson.id))) {
  const body = JSON.stringify(lesson);
  const file = `lessons/${lesson.id}.v${lesson.version}.json`;
  await writeFile(path.join(distDir, file), body);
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
    file,
    bytes: Buffer.byteLength(body),
    sha256: createHash('sha256').update(body).digest('hex'),
  });
}

const manifest = { schema: SCHEMA_VERSION, courses, lessons: manifestLessons };
await writeFile(path.join(distDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote content/dist: manifest.json and ${manifestLessons.length} lesson file(s).`);
