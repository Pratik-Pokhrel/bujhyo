/**
 * Runs tools/build-content.mjs against temporary git repositories.
 * Run it from app/ with `npm run test:tools`.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'build-content.mjs');

// Variables such as GIT_DIR would point git at another repository.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
);

const lesson = (overrides = {}) => ({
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
  checkedAgainst: 'Course textbook, chapter 9, traced by hand',
  scene: { actors: [{ id: 'frames', type: 'memoryGrid', slots: 3 }] },
  steps: [
    { say: 'One.' },
    { say: 'Two.' },
    { say: 'Three.' },
    { ask: { q: 'Which?', options: ['7', '0'], answer: 0, why: 'First in.' } },
    { say: 'Five.' },
    { say: 'Six.' },
  ],
  mistake: 'A common mistake.',
  recap: ['One line of recap.'],
  ...overrides,
});

/** A temporary repository with a course list, removed when the test ends. */
function repository(t) {
  const folder = mkdtempSync(path.join(tmpdir(), 'content-build-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const root = path.join(folder, 'repo');
  mkdirSync(root);

  // The tests must not depend on the git settings of whoever runs them.
  const gitconfig = path.join(folder, 'gitconfig');
  writeFileSync(gitconfig, '');
  const isolated = { ...env, GIT_CONFIG_GLOBAL: gitconfig, GIT_CONFIG_NOSYSTEM: '1' };

  const git = (...args) =>
    execFileSync(
      'git',
      [
        ...['-c', 'user.name=test', '-c', 'user.email=test@example.invalid'],
        ...['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main'],
        ...args,
      ],
      { cwd: root, env: isolated, stdio: 'pipe' },
    );
  const write = (file, data) => {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  };
  const commit = (message) => {
    git('add', '--all');
    git('commit', '--message', message);
  };
  const publish = (overrides, message = 'lesson') => {
    write('content/lessons/os/os-sample.json', lesson(overrides));
    commit(message);
  };
  const run = (...args) => runIn(root, ...args);
  const runIn = (folderToCheck, ...args) => {
    const result = spawnSync(
      process.execPath,
      ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', script, '--root', folderToCheck, ...args],
      { encoding: 'utf8', env: isolated },
    );
    return { status: result.status, output: result.stdout + result.stderr };
  };

  git('init');
  write('content/courses.json', [{ id: 'os', title: 'Operating systems' }]);
  return { folder, root, git, write, commit, publish, run, runIn };
}

const republished = /version 1 of "os-sample" was already published with different content/;

test('finds a published lesson changed in place, even after a later commit', (t) => {
  const repo = repository(t);
  repo.publish();
  repo.publish({ title: 'New title' });
  repo.write('README.md', 'Unrelated.');
  repo.commit('unrelated');

  const { status, output } = repo.run('--check', '--history', 'HEAD');
  assert.equal(status, 1, output);
  assert.match(output, republished);
});

test('finds a change made by way of a draft', (t) => {
  const repo = repository(t);
  repo.publish();
  repo.publish({ status: 'draft', title: 'New title' });
  repo.publish({ title: 'New title' });

  const { status, output } = repo.run('--check', '--history', 'HEAD');
  assert.equal(status, 1, output);
  assert.match(output, republished);
});

test('lets a branch edit a lesson that main has not published, also after merging it', (t) => {
  const repo = repository(t);
  repo.publish({ status: 'draft' });
  repo.git('checkout', '-b', 'feature');
  repo.publish({}, 'publish');
  repo.publish({ title: 'New title' }, 'edit');

  const onBranch = repo.run('--check', '--history', 'main');
  assert.equal(onBranch.status, 0, onBranch.output);

  // The first text was never on main itself, so it was never deployed.
  repo.git('checkout', 'main');
  repo.git('merge', '--no-ff', 'feature', '--message', 'merge');
  const merged = repo.run('--check', '--history', 'main');
  assert.equal(merged.status, 0, merged.output);
});

/** main publishes v1, a branch forks without touching a lesson, then main publishes v2. */
function behindMain(t) {
  const repo = repository(t);
  repo.publish();
  repo.git('checkout', '-b', 'feature');
  repo.write('README.md', 'Unrelated.');
  repo.commit('unrelated');
  repo.git('checkout', 'main');
  repo.publish({ version: 2, title: 'Second' });
  repo.git('checkout', 'feature');
  return repo;
}

test('passes a branch that is only behind main, before and after merging it', (t) => {
  const repo = behindMain(t);
  const behind = repo.run('--check', '--history', 'main');
  assert.equal(behind.status, 0, behind.output);

  repo.git('merge', '--no-ff', 'main', '--message', 'merge');
  const merged = repo.run('--check', '--history', 'main');
  assert.equal(merged.status, 0, merged.output);

  // Now the branch contains version 2, so going back is its own doing.
  repo.publish();
  const lowered = repo.run('--check', '--history', 'main');
  assert.equal(lowered.status, 1, lowered.output);
  assert.match(lowered.output, /version went down from 2 to 1/);
});

test('rejects a branch that publishes other content under a version main has used', (t) => {
  const repo = behindMain(t);
  repo.publish({ version: 2, title: 'Another second' });

  const { status, output } = repo.run('--check', '--history', 'main');
  assert.equal(status, 1, output);
  assert.match(output, /version 2 of "os-sample" was already published with different content/);
});

test('reports a history that cannot be compared with the checked-out commit', (t) => {
  const repo = repository(t);
  repo.publish();
  // A branch without commits has no HEAD to compare with.
  repo.git('checkout', '--orphan', 'empty');

  const { status, output } = repo.run('--check', '--history', 'main');
  assert.equal(status, 1, output);
  assert.match(output, /--history: cannot read the lessons in the history of "main"/);
});

test('sees what was published by a merge commit', (t) => {
  const repo = repository(t);
  repo.publish({ status: 'draft' });
  repo.git('checkout', '-b', 'feature');
  repo.publish();
  repo.git('checkout', 'main');
  repo.git('merge', '--no-ff', 'feature', '--message', 'merge');
  repo.publish({ title: 'New title' });

  const { status, output } = repo.run('--check', '--history', 'main');
  assert.equal(status, 1, output);
  assert.match(output, republished);
});

test('sees a lesson that started as a copy, even with copy detection on', (t) => {
  const repo = repository(t);
  repo.git('config', 'diff.renames', 'copies');
  repo.publish();
  // Git only looks for copies of files that the same commit changes.
  repo.write('content/lessons/os/os-other.json', lesson({ id: 'os-other' }));
  repo.publish({ version: 2 }, 'copy');
  repo.write('content/lessons/os/os-other.json', lesson({ id: 'os-other', title: 'New title' }));
  repo.commit('edit the copy');

  const { status, output } = repo.run('--check', '--history', 'HEAD');
  assert.equal(status, 1, output);
  assert.match(output, /version 1 of "os-other" was already published with different content/);
});

test('sees the first commit, even with log.showRoot off', (t) => {
  const repo = repository(t);
  repo.git('config', 'log.showRoot', 'false');
  repo.publish();
  repo.publish({ title: 'New title' });

  const { status, output } = repo.run('--check', '--history', 'HEAD');
  assert.equal(status, 1, output);
  assert.match(output, republished);
});

test('writes nothing with --check, and otherwise the manifest and lesson files', (t) => {
  const repo = repository(t);
  repo.publish({ version: 2 });
  const dist = path.join(repo.root, 'content', 'dist');

  const checked = repo.run('--check');
  assert.equal(checked.status, 0, checked.output);
  assert.equal(existsSync(dist), false);

  const built = repo.run();
  assert.equal(built.status, 0, built.output);
  const manifest = JSON.parse(readFileSync(path.join(dist, 'manifest.json'), 'utf8'));
  const [entry] = manifest.lessons;
  assert.equal(entry.file, 'lessons/os-sample.v2.json');
  const body = readFileSync(path.join(dist, entry.file));
  assert.equal(entry.sha256, createHash('sha256').update(body).digest('hex'));
});

test('writes the starter pack with --starter: the published list and the same bytes', (t) => {
  const repo = repository(t);
  repo.publish();
  repo.write('content/lessons/os/os-draft.json', lesson({ id: 'os-draft', status: 'draft' }));

  const { status, output } = repo.run('--starter');
  assert.equal(status, 0, output);
  assert.equal(existsSync(path.join(repo.root, 'content/dist')), false);
  const pack = JSON.parse(
    readFileSync(path.join(repo.root, 'app/assets/starter/pack.json'), 'utf8'),
  );

  repo.run();
  const dist = (name) => readFileSync(path.join(repo.root, 'content/dist', name), 'utf8');
  assert.deepEqual(pack.manifest, JSON.parse(dist('manifest.json')));
  assert.deepEqual(pack.files, {
    'lessons/os-sample.v1.json': dist('lessons/os-sample.v1.json'),
  });

  // The app tells an updated pack by its id.
  assert.equal(pack.id, createHash('sha256').update(JSON.stringify(pack.manifest)).digest('hex'));
  repo.publish({ version: 2, title: 'New title' });
  repo.run('--starter');
  const next = JSON.parse(
    readFileSync(path.join(repo.root, 'app/assets/starter/pack.json'), 'utf8'),
  );
  assert.notEqual(next.id, pack.id);
});

test('rejects --check together with --starter', (t) => {
  const repo = repository(t);
  repo.publish();

  const { status, output } = repo.run('--check', '--starter');
  assert.equal(status, 1, output);
  assert.match(output, /arguments: --check writes nothing and --starter writes a file/);
  assert.equal(existsSync(path.join(repo.root, 'app/assets/starter/pack.json')), false);
});

// A published file never changes, so its format must not change by accident.
test('publishes exactly these bytes for a lesson', (t) => {
  const repo = repository(t);
  repo.publish();
  const built = repo.run();
  assert.equal(built.status, 0, built.output);

  const dist = path.join(repo.root, 'content', 'dist');
  const body = readFileSync(path.join(dist, 'lessons', 'os-sample.v1.json'), 'utf8');
  assert.equal(
    body,
    '{"checkedAgainst":"Course textbook, chapter 9, traced by hand","course":"os","id":"os-sample","kind":"scripted","minEngine":1,"minutes":4,"mistake":"A common mistake.","recap":["One line of recap."],"scene":{"actors":[{"id":"frames","slots":3,"type":"memoryGrid"}]},"schema":1,"status":"published","steps":[{"say":"One."},{"say":"Two."},{"say":"Three."},{"ask":{"answer":0,"options":["7","0"],"q":"Which?","why":"First in."}},{"say":"Five."},{"say":"Six."}],"summary":"A lesson used only by the tests.","title":"Sample lesson","version":1}',
  );
  const manifest = JSON.parse(readFileSync(path.join(dist, 'manifest.json'), 'utf8'));
  assert.equal(manifest.lessons[0].sha256, 'bfdd5b1d485a149e58b3fa0368df11676c8118ae370d3f21ecb44cb567c52f69');
});

test('removes files left by an earlier build', (t) => {
  const repo = repository(t);
  repo.publish();
  repo.write('content/dist/lessons/old.v1.json', '{}');

  const built = repo.run();
  assert.equal(built.status, 0, built.output);
  assert.equal(existsSync(path.join(repo.root, 'content', 'dist', 'lessons', 'old.v1.json')), false);
});

test('reports a shallow clone, which hides earlier versions', (t) => {
  const repo = repository(t);
  repo.publish();
  repo.publish({ title: 'New title' });
  const clone = path.join(repo.folder, 'clone');
  repo.git('clone', '--depth', '1', pathToFileURL(repo.root).href, clone);

  const { status, output } = repo.runIn(clone, '--check', '--history', 'HEAD');
  assert.equal(status, 1, output);
  assert.match(output, /--history: this is a shallow clone, so earlier versions cannot be checked/);
});

test('accepts a published lesson that was deleted later', (t) => {
  const repo = repository(t);
  repo.write('content/lessons/os/os-other.json', lesson({ id: 'os-other' }));
  repo.publish();
  rmSync(path.join(repo.root, 'content/lessons/os/os-other.json'));
  repo.commit('delete');

  const { status, output } = repo.run('--check', '--history', 'HEAD');
  assert.equal(status, 0, output);
});

test('accepts a published lesson that moved to another course with a new version', (t) => {
  const repo = repository(t);
  repo.publish();
  rmSync(path.join(repo.root, 'content/lessons/os/os-sample.json'));
  repo.write('content/courses.json', [
    { id: 'os', title: 'Operating systems' },
    { id: 'net', title: 'Networks' },
  ]);
  // The folder follows the course, so a move changes the content and needs a new version.
  repo.write('content/lessons/net/os-sample.json', lesson({ course: 'net', version: 2 }));
  repo.commit('move');

  const { status, output } = repo.run('--check', '--history', 'HEAD');
  assert.equal(status, 0, output);
});

test('reports a lesson file whose extension is not lowercase', (t) => {
  const repo = repository(t);
  repo.write('content/lessons/os/os-sample.JSON', lesson());

  const { status, output } = repo.run('--check');
  assert.equal(status, 1, output);
  assert.match(output, /lessons\/os\/os-sample\.JSON: file extension must be lowercase "\.json"/);
});

test('reports a missing lessons folder without a stack trace', (t) => {
  const repo = repository(t);

  const { status, output } = repo.run('--check');
  assert.equal(status, 1, output);
  assert.match(output, /- lessons: cannot read the folder content\/lessons/);
  assert.doesNotMatch(output, /^\s+at /m);
});

test('rejects an unknown option', (t) => {
  const repo = repository(t);
  repo.publish();

  const { status, output } = repo.run('--chek');
  assert.equal(status, 1, output);
  assert.match(output, /arguments: Unknown option '--chek'/);
});

test('lists a bad history ref together with the problems in the lessons', (t) => {
  const repo = repository(t);
  repo.publish({ title: '' });

  const { status, output } = repo.run('--check', '--history', 'no-such-ref');
  assert.equal(status, 1, output);
  assert.match(output, /failed with 2 problem/);
  assert.match(output, /--history: "no-such-ref" is not a commit/);
  assert.match(output, /lessons\/os\/os-sample\.json: title/);
});

const simulatedLesson = (refs) =>
  lesson({
    kind: 'simulated',
    minEngine: 4,
    scene: undefined,
    steps: undefined,
    simulator: 'pageReplacement',
    params: { policy: 'fifo', frames: 3, refs },
    controls: [{ param: 'frames', min: 1, max: 5 }],
    questions: [{ atStep: 3, ask: { q: 'Which?', options: ['7', '0'], answer: 0, why: 'First in.' } }],
  });

test('accepts a simulated lesson that its simulator can run', (t) => {
  const repo = repository(t);
  repo.write('content/lessons/os/os-sample.json', simulatedLesson([7, 0, 1, 2]));

  const { status, output } = repo.run('--check');
  assert.equal(status, 0, output);
});

test('rejects a simulated lesson whose params the simulator refuses', (t) => {
  const repo = repository(t);
  repo.write('content/lessons/os/os-sample.json', simulatedLesson([]));

  const { status, output } = repo.run('--check');
  assert.equal(status, 1, output);
  assert.match(output, /os-sample\.json: params: Add at least one page request\./);
});
