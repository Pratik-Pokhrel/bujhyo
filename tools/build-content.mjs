#!/usr/bin/env node
/**
 * Validates every lesson and builds the files the app downloads.
 *
 *   node tools/build-content.mjs                     validate, then write content/dist
 *   node tools/build-content.mjs --check             validate only, write nothing
 *   node tools/build-content.mjs --starter           validate, then write the starter pack
 *   node tools/build-content.mjs --history <git-ref> also compare with every lesson version
 *                                                    published in the history of that ref
 *   node tools/build-content.mjs --root <dir>        use the content/ folder of another repository
 *
 * Run it from app/ with `npm run build:content`, `npm run check:content` or
 * `npm run build:starter`.
 * It imports the app's TypeScript code directly (Node 22.18+ strips the types), so
 * this build and the tests share one set of rules. The app will read lessons with the
 * same lesson format (app/src/schema/lesson.ts) once it loads them (plan, Phase 2
 * and 4), but only the content build is this strict. The rules live in
 * app/src/schema, which takes the block sizes from app/src/blocks/layout.ts and the
 * scene state from app/src/player/scene.ts. For simulated lessons they also use
 * app/src/lesson/form.ts, app/src/lesson/simulated.ts and app/src/simulators/. This file
 * only reads, writes and prints.
 *
 * The build checks the lesson format, rejects misspelled (unknown) and duplicated
 * fields, checks each block's fields and what every step shows, and checks the
 * lessons against each other and the course list. With --history origin/main, a
 * lesson version published on main can never get other content. That check relies
 * on main changing only through pull requests and never being force-pushed, which
 * the repository's protect-main ruleset enforces.
 *
 * Output (only lessons with status "published", each file as its author wrote it,
 * with the keys in a fixed order):
 *   content/dist/manifest.json              every published lesson, with its SHA-256
 *   content/dist/lessons/<id>.v<version>.json   one file per lesson version
 *
 * With --starter it writes one file instead, app/assets/starter/pack.json: the same
 * list and lessons, which the Android app contains so that its first start works
 * without a connection, and an id that changes when the list does, by which the app
 * knows that it was updated. It is committed, and only has to be written again before
 * an Android app is built, because an app that is online updates its lessons by itself.
 *
 * Exits with code 1 and lists every problem if any file is invalid, so a broken
 * lesson stops the pipeline before anything is published.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { buildContent } from '../app/src/schema/build.ts';

const toPosix = (p) => p.split(path.sep).join('/');

function fail(errors) {
  console.error(`Content check failed with ${errors.length} problem(s):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

function readArguments() {
  try {
    return parseArgs({
      options: {
        check: { type: 'boolean' },
        starter: { type: 'boolean' },
        history: { type: 'string' },
        root: { type: 'string' },
      },
    }).values;
  } catch (error) {
    return fail([`arguments: ${error.message}`]);
  }
}

const options = readArguments();
if (options.check && options.starter) {
  fail(['arguments: --check writes nothing and --starter writes a file, so use one of them']);
}
const root = path.resolve(options.root ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const contentDir = path.join(root, 'content');
const lessonsDir = path.join(contentDir, 'lessons');
const distDir = path.join(contentDir, 'dist');

// File and git problems. They are listed together with the problems in the lessons.
const ioErrors = [];

async function readText(file) {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    ioErrors.push(`${toPosix(path.relative(contentDir, file))}: cannot read file (${error.message})`);
    return undefined;
  }
}

async function readLessons() {
  let entries;
  try {
    entries = await readdir(lessonsDir, { withFileTypes: true, recursive: true });
  } catch (error) {
    ioErrors.push(`lessons: cannot read the folder content/lessons (${error.message})`);
    return [];
  }
  const lessons = [];
  for (const entry of entries) {
    // Any case is picked up here, so that "lesson.JSON" is reported and not skipped.
    if (!entry.isFile() || !/\.json$/i.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    const text = await readText(file);
    if (text !== undefined) lessons.push({ path: toPosix(path.relative(lessonsDir, file)), text });
  }
  return lessons;
}

function git(...args) {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/** Whether the checked-out commit contains `commit`. */
function isContained(commit) {
  try {
    git('merge-base', '--is-ancestor', commit, 'HEAD');
    return true;
  } catch (error) {
    if (error.status === 1) return false;
    throw error;
  }
}

/** Every state each lesson file has had in the history of `ref`. */
function readHistory(ref) {
  let commit;
  try {
    commit = git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`).trim();
  } catch {
    ioErrors.push(`--history: "${ref}" is not a commit that git can find`);
    return undefined;
  }
  try {
    if (git('rev-parse', '--is-shallow-repository').trim() === 'true') {
      ioErrors.push(
        '--history: this is a shallow clone, so earlier versions cannot be checked; fetch the full history first (git fetch --unshallow)',
      );
      return undefined;
    }
    // First parents only: these are the states the branch itself has had, and a merge
    // shows what it changed. This relies on main changing only through pull requests
    // and never being force-pushed, which the protect-main ruleset enforces.
    // The options keep a person's own git settings from hiding a state;
    // --diff-merges=first-parent and --no-color are safeguards current git does not need.
    const log = git(
      '-c',
      'log.showRoot=true',
      'log',
      '--no-show-signature',
      '--no-color',
      '--no-renames',
      '--first-parent',
      '--diff-merges=first-parent',
      '--format=%x01%H',
      '--name-only',
      '-z',
      '--diff-filter=AM',
      commit,
      '--',
      'content/lessons',
    );
    const states = [];
    let current;
    let contained;
    for (const entry of log.split('\0')) {
      const item = entry.replace(/^\n/, '');
      if (item.startsWith('\x01')) {
        current = item.slice(1);
        contained = isContained(current);
      } else if (item.endsWith('.json')) {
        states.push({
          path: item.replace(/^.*?content\/lessons\//, ''),
          text: git('cat-file', 'blob', `${current}:${item}`),
          contained,
        });
      }
    }
    return states;
  } catch (error) {
    ioErrors.push(`--history: cannot read the lessons in the history of "${ref}" (${error.message})`);
    return undefined;
  }
}

// A missing course list is reported by the build itself.
const courses = await readFile(path.join(contentDir, 'courses.json'), 'utf8').catch(() => undefined);
const lessons = await readLessons();
const history = options.history === undefined ? undefined : readHistory(options.history);

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

const { errors, counts, manifest, outputs } = buildContent({
  courses,
  lessons,
  history,
  sha256,
});
const problems = [...ioErrors, ...errors];
if (problems.length > 0) fail(problems);

console.log(
  `Content check passed: ${counts.files} lesson file(s), ${counts.published} published, ${counts.drafts} draft(s).`,
);

if (options.check) process.exit(0);

if (options.starter) {
  const starterDir = path.join(root, 'app', 'assets', 'starter');
  const files = Object.fromEntries(outputs.map(({ name, body }) => [name, body]));
  await mkdir(starterDir, { recursive: true });
  await writeFile(
    path.join(starterDir, 'pack.json'),
    `${JSON.stringify({ id: sha256(JSON.stringify(manifest)), manifest, files }, null, 2)}\n`,
  );
  console.log(`Wrote app/assets/starter/pack.json with ${outputs.length} lesson(s).`);
  process.exit(0);
}

await rm(distDir, { recursive: true, force: true });
await mkdir(path.join(distDir, 'lessons'), { recursive: true });
for (const { name, body } of outputs) await writeFile(path.join(distDir, name), body);
await writeFile(path.join(distDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote content/dist: manifest.json and ${outputs.length} lesson file(s).`);
