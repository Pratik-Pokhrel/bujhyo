#!/usr/bin/env node
/**
 * Preview mode (plan, Phase 2): a small file server for the lesson files, so that in a
 * development build of the app, saving a lesson file and pressing Replay shows the change.
 *
 *   node tools/preview-server.mjs                serve content/lessons of this repository
 *   node tools/preview-server.mjs --root <dir>   serve the content/lessons folder of another one
 *   node tools/preview-server.mjs --host <ip>    listen on that address only, e.g. 127.0.0.1
 *
 * Run it from app/ with `npm run preview`, next to `npx expo start`. Development builds look
 * for it on the computer that serves the app (app/src/preview/client.ts), on the port in
 * app/src/preview/port.ts. By default it listens on every network address, so that a phone on
 * the same network can reach it; --host 127.0.0.1 keeps it to this computer.
 *
 * It needs nothing but Node, so preview mode adds no package. It reads the files again for
 * every request and sends each lesson as its author wrote it. It does not check the lessons:
 * the app checks a lesson as it opens it, and `npm run check:content` runs every check of the
 * content build.
 *
 * It answers GET requests with JSON that is never cached and that any origin may read, since
 * the web app runs on another port:
 *   /lessons        every lesson file: { lessons: [{ id, title, course, status, path }], problems }
 *   /lessons/<id>   the lesson with that id, as written. 422 when the file named <id>.json cannot
 *                   be read as JSON, else 409 when two files have the id, 404 when none has it.
 * No answer holds a path of this computer: paths are relative to content/lessons.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { PREVIEW_PORT } from '../app/src/preview/port.ts';

const toPosix = (p) => p.split(path.sep).join('/');
// Files saved with a byte-order mark are accepted, as by the content build.
const withoutMark = (text) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const textOrNothing = (value) => (typeof value === 'string' ? value : undefined);
// A blank id counts as none: the app has no address for a lesson without one.
const idOf = (data) =>
  isRecord(data) && typeof data.id === 'string' && data.id.trim() !== '' ? data.id : undefined;
// A system error's message names the full path of the file, so only its code is sent.
const reasonOf = (error) => error.code ?? error.message;

/**
 * Every .json file under lessonsDir, read now and sorted by path: { path, text, data } for a
 * file that is JSON, { path, problem } for one that is not. Paths are relative to lessonsDir.
 */
async function readLessonFiles(lessonsDir) {
  const entries = await readdir(lessonsDir, { withFileTypes: true, recursive: true });
  const files = [];
  for (const entry of entries) {
    // Any case, as in the content build, so that "lesson.JSON" is listed and not skipped.
    if (!entry.isFile() || !/\.json$/i.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    const relative = toPosix(path.relative(lessonsDir, file));
    let text;
    try {
      text = withoutMark(await readFile(file, 'utf8'));
    } catch (error) {
      files.push({ path: relative, problem: `cannot read file (${reasonOf(error)})` });
      continue;
    }
    try {
      files.push({ path: relative, text, data: JSON.parse(text) });
    } catch (error) {
      files.push({ path: relative, problem: `cannot read JSON (${error.message})` });
    }
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** The answer to /lessons. */
function listLessons(files) {
  const lessons = [];
  const problems = [];
  const pathsById = new Map();
  for (const file of files) {
    if (file.problem !== undefined) {
      problems.push(`${file.path}: ${file.problem}`);
      continue;
    }
    const id = idOf(file.data);
    if (id === undefined) {
      problems.push(`${file.path}: has no "id", so the app cannot open it`);
      continue;
    }
    lessons.push({
      id,
      title: textOrNothing(file.data.title),
      course: textOrNothing(file.data.course),
      status: textOrNothing(file.data.status),
      path: file.path,
    });
    pathsById.set(id, [...(pathsById.get(id) ?? []), file.path]);
  }
  for (const [id, paths] of pathsById) {
    if (paths.length > 1) problems.push(`the id "${id}" is used by ${paths.length} files: ${paths.join(', ')}`);
  }
  return { lessons, problems };
}

const errorBody = (message) => JSON.stringify({ error: message });

/** The answer to /lessons/<id>: the status and the body. */
function findLesson(files, id) {
  // A lesson file is named after its id (the content check requires it), so a file that cannot
  // be read still tells which lesson it holds: report its problem, even when another file has
  // the id, so that the other one is not played in its place.
  const unreadable = files.find(
    (file) =>
      file.problem !== undefined && path.posix.basename(file.path).slice(0, -'.json'.length) === id,
  );
  if (unreadable !== undefined) {
    return { status: 422, body: errorBody(`${unreadable.path}: ${unreadable.problem}`) };
  }
  const matches = files.filter((file) => file.problem === undefined && idOf(file.data) === id);
  if (matches.length === 1) return { status: 200, body: matches[0].text };
  if (matches.length > 1) {
    const paths = matches.map((file) => file.path).join(', ');
    return { status: 409, body: errorBody(`the id "${id}" is used by ${matches.length} files: ${paths}`) };
  }
  return { status: 404, body: errorBody(`no lesson file has the id "${id}"`) };
}

function send(response, status, body, headers = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    // Every request reads the files again, so an edited lesson is never served from a cache.
    'Cache-Control': 'no-store',
    // The web app runs on another port, which is another origin.
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  response.end(body);
}

/** The preview server for the lesson files under lessonsDir, not yet listening. */
export function createPreviewServer({ lessonsDir }) {
  return createServer(async (request, response) => {
    try {
      if (request.method !== 'GET') {
        send(response, 405, errorBody('only GET requests are answered'), { Allow: 'GET' });
        return;
      }
      // The query is ignored: a client may add one so that nothing on the way caches the answer.
      let pathname;
      try {
        ({ pathname } = new URL(request.url ?? '/', 'http://preview.invalid'));
      } catch {
        send(response, 400, errorBody('the address is not valid'));
        return;
      }
      if (pathname === '/lessons' || pathname === '/lessons/') {
        send(response, 200, JSON.stringify(listLessons(await readLessonFiles(lessonsDir))));
        return;
      }
      const match = /^\/lessons\/([^/]+)$/.exec(pathname);
      if (match === null) {
        send(response, 404, errorBody('not found: ask for /lessons or /lessons/<id>'));
        return;
      }
      let id;
      try {
        id = decodeURIComponent(match[1]);
      } catch {
        send(response, 400, errorBody('the lesson id in the address is not valid'));
        return;
      }
      // The id is only compared with the ids in the files, never used as a path.
      const { status, body } = findLesson(await readLessonFiles(lessonsDir), id);
      send(response, status, body);
    } catch (error) {
      send(response, 500, errorBody(`cannot read the lesson files (${reasonOf(error)})`));
    }
  });
}

/** The IPv4 addresses at which other devices on the network can reach this computer. */
function networkAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((info) => info !== undefined && info.family === 'IPv4' && !info.internal)
    .map((info) => info.address);
}

/** Whether something accepts connections on this port at that address. */
export function portAnswers(port, host) {
  return new Promise((resolve) => {
    const socket = connect({ port, host });
    const done = (answers) => {
      socket.destroy();
      resolve(answers);
    };
    socket.once('connect', () => done(true));
    // Refused, or no such address on this computer.
    socket.once('error', () => done(false));
    // On Windows a refused local connection can take about 2 seconds.
    socket.setTimeout(1000, () => done(false));
  });
}

/**
 * The addresses to ask before listening: the loopback addresses 127.0.0.1 and ::1, this
 * computer's IPv4 network addresses, and --host when it names one address. IPv6 network
 * addresses are not needed: a phone reaches the server at the IPv4 address Expo gives it and the
 * browser at localhost, so a forgotten server on one cannot serve either of them an old folder.
 */
export function probeHosts(host, addresses = networkAddresses()) {
  const hosts = ['127.0.0.1', '::1', ...addresses];
  if (host !== undefined && !['0.0.0.0', '::'].includes(host)) hosts.push(host);
  return [...new Set(hosts)];
}

function stop(message) {
  console.error(`Preview server: ${message}`);
  process.exit(1);
}

async function main() {
  let options;
  try {
    options = parseArgs({ options: { root: { type: 'string' }, host: { type: 'string' } } }).values;
  } catch (error) {
    stop(error.message);
  }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = path.resolve(options.root ?? path.join(here, '..'));
  const lessonsDir = path.join(root, 'content', 'lessons');
  const folder = await stat(lessonsDir).catch(() => undefined);
  if (!folder?.isDirectory()) stop(`there is no folder ${lessonsDir}`);

  const inUse = `port ${PREVIEW_PORT} is already in use. Is the preview server running in another terminal?`;
  // Windows lets one server listen on a single address and another on every address, on the same
  // port, and then the browser and a phone can get different folders. So before listening, ask
  // the loopback addresses (127.0.0.1 and ::1), this computer's IPv4 network addresses, and
  // --host when it names one address. A phone reaches the server at the IPv4 address Expo gives
  // it and the browser at localhost, so IPv6 network addresses need not be asked: a forgotten
  // server on one cannot serve either of them an old folder.
  const answers = await Promise.all(
    probeHosts(options.host).map((host) => portAnswers(PREVIEW_PORT, host)),
  );
  if (answers.includes(true)) stop(inUse);

  const server = createPreviewServer({ lessonsDir });
  server.on('error', (error) => stop(error.code === 'EADDRINUSE' ? inUse : error.message));
  server.listen(PREVIEW_PORT, options.host, () => {
    const hosts = options.host === undefined ? ['localhost', ...networkAddresses()] : [options.host];
    console.log(`Preview server: serving the lesson files in ${lessonsDir}`);
    for (const host of hosts) {
      const shown = host.includes(':') ? `[${host}]` : host;
      console.log(`  http://${shown}:${PREVIEW_PORT}/lessons`);
    }
    console.log('Start the app with `npx expo start` in another terminal. Stop this server with Ctrl+C.');
  });
}

// Started from the command line, not imported (the tests import createPreviewServer).
const started =
  import.meta.main ??
  (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url));
if (started) await main();
