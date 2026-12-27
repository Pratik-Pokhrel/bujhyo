/**
 * Runs tools/preview-server.mjs against temporary lesson folders.
 * Run it from app/ with `npm run test:tools`.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createPreviewServer, portAnswers, probeHosts } from './preview-server.mjs';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'preview-server.mjs');

const lesson = (overrides = {}) => ({
  id: 'os-a',
  status: 'draft',
  course: 'os',
  title: 'Lesson A',
  ...overrides,
});

/** A temporary folder, removed when the test ends. */
function temporaryFolder(t) {
  const folder = mkdtempSync(path.join(tmpdir(), 'preview-server-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

/**
 * A preview server for a temporary content/lessons folder that holds `files` (path: data or
 * text). Both are gone when the test ends.
 */
async function serve(t, files = {}) {
  const lessonsDir = path.join(temporaryFolder(t), 'content', 'lessons');
  mkdirSync(lessonsDir, { recursive: true });
  const write = (file, data) => {
    const target = path.join(lessonsDir, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  };
  for (const [file, data] of Object.entries(files)) write(file, data);
  return { write, get: await listen(t, lessonsDir) };
}

/** Starts a preview server for lessonsDir on a free port; returns a function that asks it. */
async function listen(t, lessonsDir) {
  const server = createPreviewServer({ lessonsDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  const { port } = server.address();
  return (pathname, init) => fetch(`http://127.0.0.1:${port}${pathname}`, init);
}

/** Runs the server from the command line, as `npm run preview` does. */
function run(...args) {
  return spawnSync(
    process.execPath,
    ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', script, ...args],
    { encoding: 'utf8', timeout: 20_000 },
  );
}

test('lists every lesson file by path, with its id, title, course and status', async (t) => {
  const { get } = await serve(t, {
    'os/os-b.json': lesson({ id: 'os-b', title: 'Lesson B' }),
    'os/os-a.json': lesson({ status: 'published' }),
    'db/db-x.json': lesson({ id: 'db-x', course: 'db', title: 'Lesson X' }),
    'os/notes.txt': 'Not a lesson file.',
  });

  const response = await get('/lessons');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    lessons: [
      { id: 'db-x', title: 'Lesson X', course: 'db', status: 'draft', path: 'db/db-x.json' },
      { id: 'os-a', title: 'Lesson A', course: 'os', status: 'published', path: 'os/os-a.json' },
      { id: 'os-b', title: 'Lesson B', course: 'os', status: 'draft', path: 'os/os-b.json' },
    ],
    problems: [],
  });
});

test('every answer is JSON, never cached, and readable from the web app', async (t) => {
  const { get } = await serve(t, { 'os/os-a.json': lesson() });

  for (const pathname of ['/lessons', '/lessons/os-a', '/lessons/nothing', '/other']) {
    const response = await get(pathname);
    assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8', pathname);
    assert.equal(response.headers.get('cache-control'), 'no-store', pathname);
    assert.equal(response.headers.get('access-control-allow-origin'), '*', pathname);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff', pathname);
  }
});

test('lists the files the app cannot open as problems', async (t) => {
  const { get } = await serve(t, {
    'os/broken.json': '{ "id": ',
    'os/no-id.json': { title: 'No id' },
    'os/no-id-blank.json': lesson({ id: '  ' }),
    'os/no-id-empty.json': lesson({ id: '' }),
    'os/os-a.json': lesson(),
    'db/os-a.json': lesson({ course: 'db' }),
    'os/os-c.JSON': lesson({ id: 'os-c', title: 7 }),
  });

  const { lessons, problems } = await (await get('/lessons')).json();
  assert.deepEqual(
    lessons.map((entry) => entry.path),
    ['db/os-a.json', 'os/os-a.json', 'os/os-c.JSON'],
  );
  // A field of the wrong type is left out of the list; the app reports it when it opens the lesson.
  assert.deepEqual(lessons[2], { id: 'os-c', course: 'os', status: 'draft', path: 'os/os-c.JSON' });
  assert.equal(problems.length, 5);
  assert.match(problems[0], /^os\/broken\.json: cannot read JSON \(.+\)$/);
  assert.deepEqual(
    problems.slice(1, 4),
    ['no-id-blank', 'no-id-empty', 'no-id'].map(
      (name) => `os/${name}.json: has no "id", so the app cannot open it`,
    ),
  );
  assert.equal(problems[4], 'the id "os-a" is used by 2 files: db/os-a.json, os/os-a.json');
});

test('sends a lesson as its author wrote it, without a byte-order mark', async (t) => {
  const text = '{ "id": "os-a",\n    "title": "Lesson A" }\n';
  const { get } = await serve(t, { 'os/os-a.json': `\uFEFF${text}` });

  const response = await get('/lessons/os-a');
  assert.equal(response.status, 200);
  assert.equal(await response.text(), text);
});

test('reads the files again for every request, so an edit shows at once', async (t) => {
  const { get, write } = await serve(t, { 'os/os-a.json': lesson() });
  assert.equal((await (await get('/lessons/os-a')).json()).title, 'Lesson A');

  write('os/os-a.json', lesson({ title: 'Lesson A, edited' }));
  assert.equal((await (await get('/lessons/os-a')).json()).title, 'Lesson A, edited');
  assert.equal((await (await get('/lessons')).json()).lessons[0].title, 'Lesson A, edited');
});

test('ignores a query, which a client may add against caches', async (t) => {
  const { get } = await serve(t, { 'os/os-a.json': lesson() });
  assert.equal((await get('/lessons/os-a?_=1735300000000')).status, 200);
  assert.equal((await get('/lessons?_=1735300000000')).status, 200);
});

test('answers 404 when no file has the id', async (t) => {
  const { get } = await serve(t, { 'os/os-a.json': lesson() });

  const response = await get('/lessons/os-b');
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'no lesson file has the id "os-b"' });
});

test('answers 422 with the reason when the file named after the id is not JSON', async (t) => {
  const { get } = await serve(t, { 'os/os-a.json': '{ "id": "os-a", ' });

  const response = await get('/lessons/os-a');
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /^os\/os-a\.json: cannot read JSON \(.+\)$/);
});

test('reports the broken file named after the id, not another file with that id', async (t) => {
  const { get } = await serve(t, {
    'os/os-broken.json': '{ "id": ',
    'os/os-copy.json': lesson({ id: 'os-broken' }),
  });

  const response = await get('/lessons/os-broken');
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /^os\/os-broken\.json: cannot read JSON \(.+\)$/);
});

test('matches the .json of a broken file in any case', async (t) => {
  const { get } = await serve(t, { 'os/os-up.JSON': '{ "id": ' });

  const response = await get('/lessons/os-up');
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /^os\/os-up\.JSON: cannot read JSON/);
});

test('answers 409 when two files have the id', async (t) => {
  const { get } = await serve(t, {
    'os/os-a.json': lesson(),
    'os/copy-of-os-a.json': lesson(),
  });

  const response = await get('/lessons/os-a');
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    error: 'the id "os-a" is used by 2 files: os/copy-of-os-a.json, os/os-a.json',
  });
});

test('decodes the id and only compares it with the ids in the files', async (t) => {
  const { get } = await serve(t, { 'os/os-é.json': lesson({ id: 'os-é' }) });

  assert.equal((await get(`/lessons/${encodeURIComponent('os-é')}`)).status, 200);
  // An id that looks like a path names no file.
  const outside = await get(`/lessons/${encodeURIComponent('../os/os-é.json')}`);
  assert.equal(outside.status, 404);
  assert.equal((await get('/lessons/%E0%A4%A')).status, 400);
});

test('answers only GET requests, and only for /lessons', async (t) => {
  const { get } = await serve(t, { 'os/os-a.json': lesson() });

  const post = await get('/lessons', { method: 'POST', body: '{}' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET');
  for (const pathname of ['/', '/lessons/os/os-a.json', '/content/lessons/os/os-a.json']) {
    assert.equal((await get(pathname)).status, 404, pathname);
  }
});

test('answers 500 when the lessons folder is gone', async (t) => {
  const folder = temporaryFolder(t);
  const get = await listen(t, path.join(folder, 'content', 'lessons'));

  const response = await get('/lessons');
  assert.equal(response.status, 500);
  const body = await response.text();
  assert.equal(JSON.parse(body).error, 'cannot read the lesson files (ENOENT)');
  // Any device on the network can read the answer, so it names no folder of this computer.
  for (const part of [folder, JSON.stringify(folder).slice(1, -1), path.basename(folder)]) {
    assert.ok(!body.includes(part), body);
  }
});

test('answers 400 when the address cannot be parsed', async (t) => {
  const { get } = await serve(t);
  const { port } = new URL((await get('/lessons')).url);

  // fetch would read "//" as the start of another address, so it is sent as it is.
  const { status, body } = await new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path: '//' }, (response) => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => (text += chunk));
      response.on('end', () => resolve({ status: response.statusCode, body: text }));
    })
      .on('error', reject)
      .end();
  });
  assert.equal(status, 400);
  assert.deepEqual(JSON.parse(body), { error: 'the address is not valid' });
});

test('asks this computer, its network addresses and --host whether the port is taken', () => {
  const addresses = ['192.168.1.5', '10.0.0.2'];
  const own = ['127.0.0.1', '::1', ...addresses];

  assert.deepEqual(probeHosts(undefined, addresses), own);
  assert.deepEqual(probeHosts('0.0.0.0', addresses), own);
  assert.deepEqual(probeHosts('::', addresses), own);
  assert.deepEqual(probeHosts('192.168.1.5', addresses), own);
  assert.deepEqual(probeHosts('127.0.0.1', addresses), own);
  assert.deepEqual(probeHosts('172.16.0.9', addresses), [...own, '172.16.0.9']);
});

test('tells whether something accepts connections on a port', async (t) => {
  const server = createServer((socket) => socket.destroy());
  t.after(() => server.close());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  assert.equal(await portAnswers(port, '127.0.0.1'), true);

  await new Promise((resolve) => server.close(resolve));
  assert.equal(await portAnswers(port, '127.0.0.1'), false);
});

test('from the command line, stops when the folder has no content/lessons', (t) => {
  const result = run('--root', temporaryFolder(t));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^Preview server: there is no folder .+lessons$/m);
});

test('from the command line, stops on an unknown option', () => {
  const result = run('--port', '1');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^Preview server: .*'--port'/m);
});
