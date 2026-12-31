import fifo from '../../../../content/lessons/os/os-page-replacement-fifo.json';
import courses from '../../../../content/courses.json';
import { buildContent } from '@/schema/build';

import type { Disk } from '../disk.types';
import {
  createContentStore,
  type LibraryAnswer,
  type StarterPack,
  type StoreOptions,
} from '../store';

// The app is type-checked without Node's types, so what the test uses of Node is typed here.
const { createHash } = jest.requireActual<{
  createHash(name: 'sha256'): { update(text: string): { digest(encoding: 'hex'): string } };
}>('node:crypto');
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

type Site = Record<string, string>;
type LessonFile = Omit<typeof fifo, 'prerequisites'> & { prerequisites: string[] };

const lesson = (id: string, changes: Partial<LessonFile> = {}): LessonFile => ({
  ...fifo,
  id,
  ...changes,
});

/** The files the content build publishes for these lessons, by path. */
function publish(...lessons: LessonFile[]): Site {
  const { errors, manifest, outputs } = buildContent({
    courses: JSON.stringify(courses),
    lessons: lessons.map((each) => ({ path: `os/${each.id}.json`, text: JSON.stringify(each) })),
    sha256,
  });
  expect(errors).toEqual([]);
  return {
    'manifest.json': JSON.stringify(manifest),
    ...Object.fromEntries((outputs ?? []).map(({ name, body }) => [name, body])),
  };
}

/** A device's storage, which stays when the app is started again. */
function fakeDisk() {
  const files = new Map<string, string>();
  const disk: Disk = {
    read: async (name, fingerprint) => {
      // Like the phone's disk, which reads the part file when the file itself is missing.
      const text = files.get(name) ?? files.get(`${name}.part`);
      const whole = text !== undefined && (!fingerprint || sha256(text) === fingerprint);
      return whole ? text : undefined;
    },
    save: async (name, text, fingerprint) => {
      if (fingerprint && sha256(text) !== fingerprint) return false;
      files.set(name, text);
      return true;
    },
    list: async () => [...files.keys()],
    remove: async (name) => void files.delete(name),
  };
  return { files, disk };
}

/** One device and one site. `start()` starts the app on it again; `site` undefined is offline. */
function setUp(options: Partial<StoreOptions> = {}) {
  // `cached`: what an ordinary request gets instead of the site's file; a fresh one passes it.
  // `held`: files whose download does not finish.
  const world: { site: Site | undefined; cached: Site; held: Set<string>; asked: string[] } = {
    site: {},
    cached: {},
    held: new Set(),
    asked: [],
  };
  const { files, disk } = fakeDisk();
  const start = (more: Partial<StoreOptions> = {}) => {
    world.asked = [];
    return createContentStore({
      disk,
      network: {
        get: async (path, { fresh } = {}) => {
          world.asked.push(path);
          if (world.held.has(path)) return new Promise<never>(() => {});
          return (fresh ? undefined : world.cached[path]) ?? world.site?.[path];
        },
      },
      keepsAll: true,
      now: () => 1000,
      ...options,
      ...more,
    });
  };
  return { world, files, disk, start };
}

const title = async (answer: Promise<unknown>) =>
  ((await answer) as { data?: { title: string } }).data?.title;

describe('refresh', () => {
  test('downloads every lesson, and only new ones the next time', async () => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a'), lesson('os-b'));
    expect(await start().refresh()).toEqual({ ok: true, failed: [] });
    expect([...files.keys()].sort()).toEqual(['library.json', 'os-a.v1.json', 'os-b.v1.json']);

    world.site = publish(lesson('os-a'), lesson('os-b'), lesson('os-c'));
    await start().refresh();
    expect(world.asked).toEqual(['manifest.json', 'lessons/os-c.v1.json']);
  });

  test('replaces a changed lesson and deletes the old file and a withdrawn lesson', async () => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a', { title: 'Old' }), lesson('os-b'));
    await start().refresh();
    world.site = publish(lesson('os-a', { title: 'New', version: 2 }));
    const store = start();
    await store.refresh();
    expect([...files.keys()].sort()).toEqual(['library.json', 'os-a.v2.json']);
    expect(await title(store.open('os-a'))).toBe('New');
    expect(await store.open('os-b')).toEqual({ kind: 'missing' });
  });

  test('rejects a file with a wrong fingerprint and keeps the old copy', async () => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a', { title: 'Old' }));
    await start().refresh();

    const update = publish(lesson('os-a', { title: 'New', version: 2 }));
    world.site = { ...update, 'lessons/os-a.v2.json': `${update['lessons/os-a.v2.json']} ` };
    const store = start();
    expect(await store.refresh()).toEqual({ ok: true, failed: ['os-a'] });
    expect(files.has('os-a.v2.json')).toBe(false);
    expect(await title(store.open('os-a'))).toBe('Old');

    // The next start tries again.
    world.site = update;
    const next = start();
    expect(await next.refresh()).toEqual({ ok: true, failed: [] });
    expect(await title(next.open('os-a'))).toBe('New');
  });

  test.each<[string, Site | undefined]>([
    ['offline', undefined],
    ['a Wi-Fi login page', { 'manifest.json': '<html>Sign in</html>' }],
    ['a list with no readable lesson', { 'manifest.json': '{"courses":[],"lessons":[{}]}' }],
    ['an empty list', { 'manifest.json': '{"courses":[],"lessons":[]}' }],
  ])('%s: keeps everything saved', async (_, site) => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a'));
    await start().refresh();
    const before = new Map(files);
    world.site = site;
    expect(await start().refresh()).toEqual({ ok: false, reason: 'unreachable' });
    expect(files).toEqual(before);
  });

  test('records when it asked for the list, not when the downloads ended', async () => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a'), lesson('os-b'));
    // A clock that moves on with every request.
    await start({ now: () => 1000 + world.asked.length }).refresh();
    expect(world.asked).toHaveLength(3);
    expect(JSON.parse(files.get('library.json') as string).checkedAt).toBe(1000);
  });

  test('one unreadable entry does not spoil the others', async () => {
    const { world, start } = setUp();
    const site = publish(lesson('os-a'), lesson('os-b'));
    const manifest = JSON.parse(site['manifest.json']);
    // Its name would reach outside the lessons folder.
    manifest.lessons[1].file = '../../secrets.json';
    world.site = { ...site, 'manifest.json': JSON.stringify(manifest) };
    const store = start();
    await store.refresh();
    expect(world.asked).toEqual(['manifest.json', 'lessons/os-a.v1.json']);
    expect(await store.open('os-b')).toEqual({ kind: 'newer' });
  });

  test('one unreadable course does not spoil the others', async () => {
    const { world, files, start } = setUp();
    const site = publish(lesson('os-a'));
    const manifest = JSON.parse(site['manifest.json']);
    const courseCount = manifest.courses.length;
    manifest.courses.push({ id: 'later' });
    world.site = { ...site, 'manifest.json': JSON.stringify(manifest) };
    expect(await start().refresh()).toEqual({ ok: true, failed: [] });
    expect(JSON.parse(files.get('library.json') as string).courses).toHaveLength(courseCount);
  });

  test('an entry that turns unreadable keeps the saved lesson', async () => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a', { title: 'Old' }), lesson('os-b'));
    await start().refresh();
    const site = publish(lesson('os-a', { version: 2 }), lesson('os-b'));
    const manifest = JSON.parse(site['manifest.json']);
    manifest.lessons[0].minutes = 'five';
    world.site = { ...site, 'manifest.json': JSON.stringify(manifest) };
    await start().refresh();
    expect(files.has('os-a.v1.json')).toBe(true);
    world.site = undefined;
    expect(await title(start().open('os-a'))).toBe('Old');
  });

  test('a version for a newer app keeps the old one until the app is updated', async () => {
    const { world, start } = setUp({ engine: 2 });
    world.site = publish(lesson('os-a', { title: 'Old' }));
    await start().refresh();
    world.site = publish(lesson('os-a', { title: 'New', version: 2, minEngine: 3 }));
    expect(await start().refresh()).toEqual({ ok: true, failed: [] });

    const online = world.site;
    world.site = undefined;
    expect(await title(start().open('os-a'))).toBe('Old');

    world.site = online;
    const updated = start({ engine: 3 });
    await updated.refresh();
    expect(await title(updated.open('os-a'))).toBe('New');
  });

  const many = Array.from({ length: 10 }, (_, index) => `os-${index}`);

  test('downloads a library larger than one batch', async () => {
    const { world, files, start } = setUp();
    world.site = publish(...many.map((id) => lesson(id)));
    expect(await start().refresh()).toEqual({ ok: true, failed: [] });
    expect([...files.keys()]).toHaveLength(many.length + 1);
  });

  test('stops asking once a whole batch gets no answer', async () => {
    const { world, start } = setUp();
    const site = publish(...many.map((id) => lesson(id)));
    world.site = { 'manifest.json': site['manifest.json'] };
    expect(await start().refresh()).toEqual({ ok: true, failed: many });
    expect(world.asked).toEqual([
      'manifest.json',
      ...many.slice(0, 4).map((id) => `lessons/${id}.v1.json`),
    ]);
  });

  test('one file missing from the site does not stop the later downloads', async () => {
    const { world, files, start } = setUp();
    const ids = many.slice(0, 9);
    world.site = publish(...ids.slice(0, 3).map((id) => lesson(id)));
    await start().refresh();
    world.site = publish(...ids.map((id) => lesson(id)));
    delete world.site['lessons/os-3.v1.json'];
    expect(await start().refresh()).toEqual({ ok: true, failed: ['os-3'] });
    expect(files.has('os-8.v1.json')).toBe(true);
  });

  test('tidying keeps a part file that is the only copy of a lesson', async () => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a'));
    await start().refresh();
    // The app closed after the part file was written, before it was moved into place.
    files.set('os-a.v1.json.part', files.get('os-a.v1.json') as string);
    files.delete('os-a.v1.json');
    await start().refresh();
    world.site = undefined;
    expect(await title(start().open('os-a'))).toBe(fifo.title);
  });

  test('stops downloading once the device is full', async () => {
    const full = async () => Promise.reject(new Error('no space left on device'));
    const { world, disk, start } = setUp();
    world.site = publish(...many.map((id) => lesson(id)));
    const store = start({ disk: { ...disk, save: full } });
    expect(await store.refresh()).toEqual({ ok: true, failed: many });
    expect(world.asked).toEqual([
      'manifest.json',
      ...many.slice(0, 4).map((id) => `lessons/${id}.v1.json`),
    ]);
  });

  test('a damaged copy in a cache is passed by', async () => {
    const { world, start } = setUp();
    world.site = publish(lesson('os-a'));
    world.cached = { 'lessons/os-a.v1.json': '{"old":' };
    expect(await title(start().open('os-a'))).toBe(fifo.title);
  });

  test('tidying leaves a file alone that is being downloaded', async () => {
    const { world, files, start } = setUp({ keepsAll: false });
    world.site = publish(lesson('os-a'), lesson('os-b'));
    const store = start();
    await store.refresh();
    world.held.add('lessons/os-a.v1.json');
    void store.open('os-a');
    // What a half-written download leaves on a phone.
    files.set('os-a.v1.json.part', 'half');
    files.set('os-gone.v1.json', 'old');
    world.site = publish(lesson('os-b'));
    await store.refresh();
    expect(files.has('os-a.v1.json.part')).toBe(true);
    expect(files.has('os-gone.v1.json')).toBe(false);
  });

  test('does not download a lesson that needs a newer app', async () => {
    const { world, start } = setUp();
    world.site = publish(lesson('os-a', { minEngine: 3 }));
    const old = start({ engine: 2 });
    await old.refresh();
    expect(world.asked).toEqual(['manifest.json']);
    expect(await old.open('os-a')).toEqual({ kind: 'newer' });
    // After the app is updated the same lesson opens.
    expect(await title(start({ engine: 3 }).open('os-a'))).toBe(fifo.title);
  });

  test('two calls at once ask the site once', async () => {
    const { world, start } = setUp();
    world.site = publish(lesson('os-a'));
    const store = start();
    await Promise.all([store.refresh(), store.refresh(), store.open('os-a')]);
    expect(world.asked).toEqual(['manifest.json', 'lessons/os-a.v1.json']);
  });
});

describe('open', () => {
  test('a saved lesson opens offline, after a restart, without asking the site', async () => {
    const { world, start } = setUp();
    world.site = publish(lesson('os-a'));
    await start().refresh();
    world.site = undefined;
    expect(await title(start().open('os-a'))).toBe(fifo.title);
    expect(world.asked).toEqual([]);
  });

  test('does not wait for the rest of the library', async () => {
    const { world, start } = setUp();
    const ids = Array.from({ length: 10 }, (_, index) => `os-${index}`);
    world.site = publish(...ids.map((id) => lesson(id)));
    for (const id of ids.slice(0, 9)) world.held.add(`lessons/${id}.v1.json`);
    expect(await title(start().open('os-9'))).toBe(fifo.title);
    // The list, this lesson, and the first batch of the refresh that goes on behind.
    expect([...world.asked].sort()).toEqual(
      ['manifest.json', ...[0, 1, 2, 3, 9].map((n) => `lessons/os-${n}.v1.json`)].sort(),
    );
  });

  test('a saved file that is gone, while offline: says the site cannot be reached', async () => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a'));
    await start().refresh();
    files.delete('os-a.v1.json');
    world.site = undefined;
    expect(await start().open('os-a')).toEqual({ kind: 'unavailable', reason: 'unreachable' });
  });

  test('a sign-in page for the file and the list: says the site cannot be reached', async () => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a'));
    await start().refresh();
    files.delete('os-a.v1.json');
    const page = '<html>Sign in</html>';
    world.site = { 'manifest.json': page, 'lessons/os-a.v1.json': page };
    expect(await start().open('os-a')).toEqual({ kind: 'unavailable', reason: 'unreachable' });
  });

  test('keeps that the device is full when the list cannot be fetched', async () => {
    const full = async () => Promise.reject(new Error('no space left on device'));
    const { world, files, disk, start } = setUp();
    const site = publish(lesson('os-a'));
    world.site = site;
    await start().refresh();
    files.delete('os-a.v1.json');
    world.site = { 'lessons/os-a.v1.json': site['lessons/os-a.v1.json'] };
    const store = start({ disk: { ...disk, save: full } });
    expect(await store.open('os-a')).toEqual({ kind: 'unavailable', reason: 'storage' });
  });

  test('an unreadable entry whose saved copy is damaged needs a newer app', async () => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a'), lesson('os-b'));
    await start().refresh();
    const later = publish(lesson('os-a', { version: 2 }), lesson('os-b'));
    const manifest = JSON.parse(later['manifest.json']);
    manifest.lessons[0].minutes = 'five';
    world.site = { ...later, 'manifest.json': JSON.stringify(manifest) };
    files.set('os-a.v1.json', 'broken');
    expect(await start().open('os-a')).toEqual({ kind: 'newer' });
  });

  test('a file with the right fingerprint that is not JSON is damaged', async () => {
    const { world, start } = setUp();
    const site = publish(lesson('os-a'));
    const manifest = JSON.parse(site['manifest.json']);
    manifest.lessons[0].sha256 = sha256('not JSON');
    world.site = {
      'manifest.json': JSON.stringify(manifest),
      'lessons/os-a.v1.json': 'not JSON',
    };
    expect(await start().open('os-a')).toEqual({ kind: 'unavailable', reason: 'damaged' });
  });

  test('a saved list that cannot be read starts empty', async () => {
    const { world, disk, start } = setUp();
    world.site = publish(lesson('os-a'));
    await start().refresh();
    const read: Disk['read'] = async (name, fingerprint) => {
      if (name === 'library.json') throw new Error('unreadable');
      return disk.read(name, fingerprint);
    };
    expect(await title(start({ disk: { ...disk, read } }).open('os-a'))).toBe(fifo.title);
    expect(world.asked).toEqual(['manifest.json']);
  });

  test('offline with nothing saved: says so, and works once there is a connection', async () => {
    const { world, start } = setUp();
    world.site = undefined;
    const store = start();
    expect(await store.open('os-a')).toEqual({ kind: 'unavailable', reason: 'unreachable' });
    world.site = publish(lesson('os-a'));
    expect(await title(store.open('os-a'))).toBe(fifo.title);
  });

  test('a lesson published since the last refresh is found', async () => {
    const { world, start } = setUp();
    world.site = publish(lesson('os-a'));
    const store = start();
    await store.refresh();
    world.site = publish(lesson('os-a'), lesson('os-b'));
    expect(await title(store.open('os-b'))).toBe(fifo.title);
  });

  test('a copy damaged on the device is downloaded again', async () => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a'));
    await start().refresh();
    const whole = files.get('os-a.v1.json') as string;
    files.set('os-a.v1.json', whole.slice(0, 100));
    expect(await title(start().open('os-a'))).toBe(fifo.title);
    expect(files.get('os-a.v1.json')).toBe(whole);
  });

  test('a damaged download is not used', async () => {
    const { world, start } = setUp();
    const site = publish(lesson('os-a'));
    const changed = site['lessons/os-a.v1.json'].replace('FIFO', 'LIFO');
    world.site = { ...site, 'lessons/os-a.v1.json': changed };
    expect(await start().open('os-a')).toEqual({ kind: 'unavailable', reason: 'damaged' });
  });

  test('a damaged saved list starts empty instead of failing', async () => {
    const { world, files, start } = setUp();
    world.site = publish(lesson('os-a'));
    files.set('library.json', '{"courses":');
    expect(await title(start().open('os-a'))).toBe(fifo.title);
  });

  test('a full device is reported, not thrown', async () => {
    const full = async () => Promise.reject(new Error('no space left on device'));
    const { world, disk, start } = setUp();
    world.site = publish(lesson('os-a'));
    const store = start({ disk: { ...disk, save: full } });
    expect(await store.refresh()).toEqual({ ok: true, failed: ['os-a'] });
    expect(await store.open('os-a')).toEqual({ kind: 'unavailable', reason: 'storage' });
  });

  test('a device that does not keep every lesson downloads only the one opened', async () => {
    const { world, start } = setUp({ keepsAll: false });
    world.site = publish(lesson('os-a'), lesson('os-b'));
    const store = start();
    await store.refresh();
    expect(world.asked).toEqual(['manifest.json']);
    await store.open('os-b');
    await store.open('os-b');
    expect(world.asked).toEqual(['manifest.json', 'lessons/os-b.v1.json']);
  });
});

describe('list', () => {
  const ids = async (answer: Promise<LibraryAnswer>) => {
    const known = await answer;
    return known.kind === 'library' ? known.library.lessons.map(({ id }) => id) : known.kind;
  };

  test('gives the saved list without asking, and the newer one after a refresh', async () => {
    const { world, start } = setUp();
    world.site = publish(lesson('os-a'));
    await start().refresh();

    world.site = publish(lesson('os-a'), lesson('os-b'));
    const store = start();
    expect(await ids(store.list())).toEqual(['os-a']);
    expect(world.asked).toEqual([]);
    await store.refresh();
    expect(await ids(store.list())).toEqual(['os-a', 'os-b']);
  });

  test('fetches the list when none is saved, together with a refresh under way', async () => {
    const { world, start } = setUp({ keepsAll: false });
    world.site = publish(lesson('os-a'));
    const store = start();
    const [answer] = await Promise.all([store.list(), store.refresh()]);
    expect(answer).toMatchObject({
      kind: 'library',
      library: { courses: expect.arrayContaining([{ id: 'os', title: 'Operating systems' }]) },
    });
    expect(world.asked).toEqual(['manifest.json']);
  });

  test('is unavailable without a saved list and a connection, until there is one', async () => {
    const { world, start } = setUp();
    world.site = undefined;
    const store = start();
    expect(await store.list()).toEqual({ kind: 'unavailable' });
    world.site = publish(lesson('os-a'));
    expect(await ids(store.list())).toEqual(['os-a']);
  });
});

describe('the starter pack', () => {
  /** What the build puts in the app for these lessons (tools/build-content.mjs --starter). */
  const pack = (...lessons: LessonFile[]): StarterPack => {
    const { 'manifest.json': manifest, ...files } = publish(...lessons);
    return { id: sha256(manifest), manifest: JSON.parse(manifest), files };
  };

  test('opens its lessons on a first start without a connection, writing nothing', async () => {
    const { world, files, start } = setUp({ starter: pack(lesson('os-a'), lesson('os-b')) });
    world.site = undefined;
    const store = start();
    expect(await title(store.open('os-b'))).toBe(fifo.title);
    expect(await store.list()).toMatchObject({
      kind: 'library',
      library: { lessons: [{ id: 'os-a' }, { id: 'os-b' }], checkedAt: null },
    });
    expect(world.asked).toEqual([]);
    expect([...files.keys()]).toEqual([]);
    // A damaged copy on the device does not hide the one in the app.
    files.set('os-a.v1.json', 'broken');
    expect(await title(start().open('os-a'))).toBe(fifo.title);
  });

  test('a refresh downloads only what changed since the app was built', async () => {
    const starter = pack(lesson('os-a'), lesson('os-b', { title: 'Old' }), lesson('os-c'));
    const { world, files, start } = setUp({ starter });
    world.site = publish(
      lesson('os-a'),
      lesson('os-b', { title: 'New', version: 2 }),
      lesson('os-d'),
    );
    const store = start();
    expect(await store.refresh()).toEqual({ ok: true, failed: [] });
    expect(world.asked).toEqual([
      'manifest.json',
      'lessons/os-b.v2.json',
      'lessons/os-d.v1.json',
    ]);
    expect(await title(store.open('os-b'))).toBe('New');
    // Withdrawn since: gone here too.
    expect(await store.open('os-c')).toEqual({ kind: 'missing' });
    expect(JSON.parse(files.get('library.json') as string).starter).toBe(starter.id);

    // The same app, started again offline.
    world.site = undefined;
    const next = start();
    expect(await title(next.open('os-a'))).toBe(fifo.title);
    expect(await next.open('os-c')).toEqual({ kind: 'unavailable', reason: 'unreachable' });
  });

  test('does not replace newer saved lessons, also after an app update', async () => {
    const { world, start } = setUp({ starter: pack(lesson('os-a', { title: 'Old' })) });
    world.site = publish(lesson('os-a', { title: 'New', version: 2 }));
    await start().refresh();
    world.site = undefined;
    expect(await title(start().open('os-a'))).toBe('New');
    const updated = pack(lesson('os-a', { title: 'Old' }), lesson('os-b'));
    expect(await title(start({ starter: updated }).open('os-a'))).toBe('New');
    const newer = pack(lesson('os-a', { title: 'Newest', version: 3 }));
    expect(await title(start({ starter: newer }).open('os-a'))).toBe('Newest');
  });

  test('a listed version that needs a newer app does not hide the one in the pack', async () => {
    const { world, start } = setUp({ starter: pack(lesson('os-b')), engine: 2 });
    world.site = publish(lesson('os-a', { title: 'New', version: 2, minEngine: 4 }));
    await start().refresh();

    const updated = { starter: pack(lesson('os-a', { title: 'Old' })), engine: 3 };
    const online = world.site;
    world.site = undefined;
    expect(await title(start(updated).open('os-a'))).toBe('Old');

    world.site = online;
    const store = start(updated);
    expect(await store.refresh()).toEqual({ ok: true, failed: [] });
    expect(await title(store.open('os-a'))).toBe('Old');
    world.site = undefined;
    expect(await title(start(updated).open('os-a'))).toBe('Old');
  });

  test('a saved copy that needs a newer app gives way to the pack', async () => {
    const { world, start } = setUp({ starter: pack(lesson('os-b')) });
    world.site = publish(lesson('os-a', { title: 'New', version: 2, minEngine: 4 }));
    await start({ engine: 4 }).refresh();
    world.site = undefined;
    // An older app installed again: the file is on the device, but it cannot run it.
    const older = { starter: pack(lesson('os-a', { title: 'Old' })), engine: 3 };
    expect(await title(start(older).open('os-a'))).toBe('Old');
  });

  test('a listed version that was never downloaded does not hide the one in the pack', async () => {
    const { world, start } = setUp({ starter: pack(lesson('os-b')) });
    const site = publish(lesson('os-a', { title: 'New', version: 2 }));
    world.site = { 'manifest.json': site['manifest.json'] };
    expect(await start().refresh()).toEqual({ ok: true, failed: ['os-a'] });

    const updated = { starter: pack(lesson('os-a', { title: 'Old' })) };
    world.site = undefined;
    expect(await title(start(updated).open('os-a'))).toBe('Old');

    world.site = site;
    const store = start(updated);
    expect(await store.refresh()).toEqual({ ok: true, failed: [] });
    expect(await title(store.open('os-a'))).toBe('New');
  });

  test('stands in when the saved list is damaged', async () => {
    const { world, files, start } = setUp({ starter: pack(lesson('os-a')) });
    files.set('library.json', '{"courses":');
    world.site = undefined;
    expect(await title(start().open('os-a'))).toBe(fifo.title);
  });

  test('a saved list that cannot be read for once is not overwritten', async () => {
    const { world, disk, start } = setUp({ starter: pack(lesson('os-a')) });
    world.site = publish(lesson('os-a'), lesson('os-b'));
    await start().refresh();
    world.site = undefined;
    const read: Disk['read'] = async (name, fingerprint) => {
      if (name === 'library.json') throw new Error('unreadable');
      return disk.read(name, fingerprint);
    };
    expect(await title(start({ disk: { ...disk, read } }).open('os-a'))).toBe(fifo.title);
    expect(await title(start().open('os-b'))).toBe(fifo.title);
  });

  test('an app update while offline brings what its pack has that is newer', async () => {
    const { world, start } = setUp({
      starter: pack(lesson('os-a', { title: 'Old' })),
      engine: 2,
    });
    const later = lesson('os-later', { minEngine: 3 });
    world.site = publish(lesson('os-a', { title: 'Old' }), later);
    await start().refresh();

    world.site = undefined;
    const updated = start({
      starter: pack(lesson('os-a', { title: 'New', version: 2 }), later, lesson('os-added')),
      engine: 3,
    });
    expect(await title(updated.open('os-added'))).toBe(fifo.title);
    // Listed by the older app, which could not use it.
    expect(await title(updated.open('os-later'))).toBe(fifo.title);
    expect(await title(updated.open('os-a'))).toBe('New');
  });

  test('a listed version whose file is lost gives way to the older one in the pack', async () => {
    const { world, files, start } = setUp({ starter: pack(lesson('os-a', { title: 'Old' })) });
    const site = publish(lesson('os-a', { title: 'New', version: 2 }));
    world.site = site;
    await start().refresh();
    files.set('os-a.v2.json', 'broken');

    world.site = undefined;
    expect(await title(start().open('os-a'))).toBe('Old');
    // The newer version comes first as soon as it can be had.
    world.site = site;
    expect(await title(start().open('os-a'))).toBe('New');

    // The site answers, but the file is gone from it.
    files.set('os-a.v2.json', 'broken');
    world.site = { 'manifest.json': site['manifest.json'] };
    expect(await title(start().open('os-a'))).toBe('Old');
    // The list now names the pack's version; the next refresh brings the newer one back.
    world.site = site;
    const store = start();
    await store.refresh();
    expect(await title(store.open('os-a'))).toBe('New');
  });

  test.each<[string, () => Site]>([
    [
      'needs a newer app',
      () => publish(lesson('os-a', { version: 3, minEngine: 4 }), lesson('os-b')),
    ],
    [
      'this app cannot read',
      () => {
        const site = publish(lesson('os-a', { version: 3 }), lesson('os-b'));
        const manifest = JSON.parse(site['manifest.json']);
        manifest.lessons[0].minutes = 'five';
        return { ...site, 'manifest.json': JSON.stringify(manifest) };
      },
    ],
  ])('a lost file, and the site has a version that %s: the pack’s plays', async (_, later) => {
    const starter = pack(lesson('os-a', { title: 'Old' }), lesson('os-b'));
    const { world, files, start } = setUp({ starter, engine: 3 });
    world.site = publish(lesson('os-a', { title: 'New', version: 2 }), lesson('os-b'));
    await start().refresh();
    files.set('os-a.v2.json', 'broken');

    world.site = later();
    const store = start();
    expect(await title(store.open('os-a'))).toBe('Old');
    expect(await store.refresh()).toEqual({ ok: true, failed: [] });
    const { lessons } = JSON.parse(files.get('library.json') as string);
    expect(lessons).toContainEqual(expect.objectContaining({ id: 'os-a', version: 1 }));
    world.site = undefined;
    expect(await title(start().open('os-a'))).toBe('Old');
  });

  test('on a full device its lessons still open, offline and online', async () => {
    const full = async () => Promise.reject(new Error('no space left on device'));
    const { world, disk, start } = setUp({ starter: pack(lesson('os-a')) });
    const app = () => start({ disk: { ...disk, save: full } });
    world.site = undefined;
    expect(await title(app().open('os-a'))).toBe(fifo.title);

    world.site = publish(lesson('os-a'));
    const online = app();
    expect(await online.refresh()).toEqual({ ok: true, failed: [] });
    expect(await title(online.open('os-a'))).toBe(fifo.title);
    expect(world.asked).toEqual(['manifest.json']);
  });
});
