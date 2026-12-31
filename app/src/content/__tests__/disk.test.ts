import { Directory, File, Paths } from 'expo-file-system';

import fifo from '../../../../content/lessons/os/os-page-replacement-fifo.json';
import courses from '../../../../content/courses.json';
import { openLesson } from '@/lesson/open';
import { buildContent } from '@/schema/build';

import { createDisk as createPhoneDisk } from '../disk.native';
import type { Disk } from '../disk.types';
import { readManifest } from '../manifest';
import { STARTER } from '../starter.native';
import { createContentStore } from '../store';

// The app is type-checked without Node's types, so what the test uses of Node is typed here.
const { createHash, webcrypto } = jest.requireActual<{
  createHash(name: 'sha256'): { update(text: string): { digest(encoding: 'hex'): string } };
  webcrypto: Crypto;
}>('node:crypto');
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

// By path, because "../disk" means the phone's file under Jest.
const { createDisk: createWebDisk } = jest.requireActual<{ createDisk(): Disk }>('../disk.ts');

beforeAll(() => {
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
  // The file system of the tests keeps files in memory but invents their digests.
  jest.spyOn(File.prototype, 'digest').mockImplementation(async function (this: File) {
    return sha256(this.textSync());
  });
});
afterAll(() => jest.restoreAllMocks());

/** Not only ASCII, since a fingerprint is of bytes. */
const text = '{"title":"Belady’s anomaly, बुझ्यो"}';

describe.each<[string, () => Disk]>([
  ['phone', createPhoneDisk],
  ['web', createWebDisk],
])('%s', (_, createDisk) => {
  test('saves, replaces, lists and removes files', async () => {
    const disk = createDisk();
    expect(await disk.read('a.json')).toBeUndefined();
    expect(await disk.save('a.json', 'first')).toBe(true);
    expect(await disk.save('a.json', text, sha256(text))).toBe(true);
    expect(await disk.read('a.json')).toBe(text);
    expect(await disk.list()).toEqual(['a.json']);
    await disk.remove('a.json');
    await disk.remove('a.json');
    expect(await disk.list()).toEqual([]);
  });

  test('a wrong fingerprint is neither saved nor read', async () => {
    const disk = createDisk();
    await disk.save('b.json', text, sha256(text));
    expect(await disk.save('b.json', `${text} `, sha256(text))).toBe(false);
    expect(await disk.list()).toEqual(['b.json']);
    expect(await disk.read('b.json', sha256(text))).toBe(text);
    expect(await disk.read('b.json', sha256('other'))).toBeUndefined();
  });
});

test('on a phone the files stay for the next start, in the app’s own folder', async () => {
  await createPhoneDisk().save('kept.json', text);
  expect(await createPhoneDisk().read('kept.json')).toBe(text);
  expect(new File(Paths.document, 'content', 'kept.json').exists).toBe(true);
  await createPhoneDisk().remove('kept.json');
});

test('on a phone a file left under its part name by a cut-off move is read', async () => {
  new Directory(Paths.document, 'content').create({ intermediates: true, idempotent: true });
  const part = new File(Paths.document, 'content', 'library.json.part');
  part.create({ overwrite: true });
  await part.write(text);
  const disk = createPhoneDisk();
  expect(await disk.read('library.json')).toBe(text);
  expect(await disk.read('library.json', sha256(text))).toBe(text);
  expect(await disk.read('library.json', sha256('other'))).toBeUndefined();
  part.delete();
});

test('the store works on the phone’s disk, through restarts and an update', async () => {
  const folder = new Directory(Paths.document, 'content');
  let site: Record<string, string> | undefined;
  const publish = (version: number, title: string) => {
    const { manifest, outputs } = buildContent({
      courses: JSON.stringify(courses),
      lessons: [{ path: `os/${fifo.id}.json`, text: JSON.stringify({ ...fifo, version, title }) }],
      sha256,
    });
    site = {
      'manifest.json': JSON.stringify(manifest),
      ...Object.fromEntries((outputs ?? []).map(({ name, body }) => [name, body])),
    };
  };
  const start = () =>
    createContentStore({
      disk: createPhoneDisk(),
      network: { get: async (path) => site?.[path] },
      keepsAll: true,
    });
  const openOffline = async () => {
    const online = site;
    site = undefined;
    const answer = await start().open(fifo.id);
    site = online;
    return answer;
  };
  const name = `${fifo.id}.v1.json`;

  publish(1, 'Old');
  expect(await start().refresh()).toEqual({ ok: true, failed: [] });
  expect(await openOffline()).toMatchObject({ kind: 'file', data: { title: 'Old' } });

  // A move cut off halfway: only the part file is left.
  await new File(folder, name).move(new File(folder, `${name}.part`));
  expect(new File(folder, name).exists).toBe(false);
  await start().refresh();
  expect(await openOffline()).toMatchObject({ kind: 'file', data: { title: 'Old' } });

  publish(2, 'New');
  await start().refresh();
  expect(folder.list().map((entry) => entry.name).sort()).toEqual(
    [`${fifo.id}.v2.json`, 'library.json'].sort(),
  );
  expect(await openOffline()).toMatchObject({ kind: 'file', data: { title: 'New' } });
  folder.delete();
});

test('every lesson in the app’s own starter pack opens on a first start offline', async () => {
  const listed = readManifest(JSON.stringify(STARTER?.manifest));
  expect(listed?.skipped).toEqual([]);
  expect(listed?.lessons.map((lesson) => lesson.file)).toEqual(Object.keys(STARTER?.files ?? {}));

  // The store does not check these: the pack is part of the app.
  const entries = (STARTER?.manifest as { lessons: { file: string; bytes: number }[] }).lessons;
  for (const { file, bytes } of entries) {
    const body = STARTER?.files[file] ?? '';
    expect(new TextEncoder().encode(body)).toHaveLength(bytes);
    expect(sha256(body)).toBe(listed?.lessons.find((lesson) => lesson.file === file)?.sha256);
  }

  const store = createContentStore({
    disk: createPhoneDisk(),
    network: { get: async () => undefined },
    keepsAll: true,
    starter: STARTER,
  });
  for (const lesson of listed?.lessons ?? []) {
    const answer = await store.open(lesson.id);
    expect(answer.kind === 'file' && openLesson(answer.data)).toMatchObject({ status: 'ready' });
  }
});
