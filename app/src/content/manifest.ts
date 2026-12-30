import { z } from 'zod';

/**
 * The list of published lessons as the app reads it (schema/build.ts writes it). It is looser
 * than what the build writes: an app installed today has to read the lists of later years, so
 * unknown fields are ignored and an entry it cannot use does not spoil the others.
 */

/** The published name of a lesson file. A file with this name never changes. */
export const lessonFile = ({ id, version }: { id: string; version: number }) =>
  `${id}.v${version}.json`;

/** Part of a file name on the device, so nothing but these characters. */
const Id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

const ListedLesson = z
  .object({
    id: Id,
    course: z.string(),
    title: z.string(),
    summary: z.string(),
    minutes: z.number(),
    version: z.number().int().positive(),
    minEngine: z.number().int().positive(),
    prerequisites: z.array(z.string()).default([]),
    file: z.string(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .refine((lesson) => lesson.file === `lessons/${lessonFile(lesson)}`);

export type ListedLesson = z.infer<typeof ListedLesson>;

const Course = z.object({ id: z.string(), title: z.string() });

/** Courses and lessons are read one by one, so here they are only lists. */
const Lists = z.object({ courses: z.array(z.unknown()), lessons: z.array(z.unknown()) });

export type Manifest = {
  courses: z.infer<typeof Course>[];
  lessons: ListedLesson[];
};

/** A list as published. `skipped`: the ids of lessons whose entry this app cannot read. */
export type Published = Manifest & { skipped: string[] };

function readList(data: unknown): Published | undefined {
  const parsed = Lists.safeParse(data);
  if (!parsed.success) return undefined;
  const courses = parsed.data.courses.flatMap((entry) => {
    const course = Course.safeParse(entry);
    return course.success ? [course.data] : [];
  });
  const lessons = new Map<string, ListedLesson>();
  const unread = new Set<string>();
  for (const entry of parsed.data.lessons) {
    const lesson = ListedLesson.safeParse(entry);
    if (lesson.success) {
      lessons.set(lesson.data.id, lesson.data);
      continue;
    }
    const named = z.object({ id: Id }).safeParse(entry);
    if (named.success) unread.add(named.data.id);
  }
  // No lesson this app can read: more likely a broken list than an empty library.
  if (lessons.size === 0) return undefined;
  const skipped = [...unread].filter((id) => !lessons.has(id));
  return { courses, lessons: [...lessons.values()], skipped };
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The published list, or undefined when the text is not one (a Wi-Fi login page, for example). */
export const readManifest = (text: string): Published | undefined => readList(readJson(text));

/**
 * The list of lessons on this device. `checkedAt`: when the site was asked for it (ms since
 * 1970); null only in memory, for a list that came with the app. `starter`: the id of the pack
 * in the app that last fetched the list.
 */
export type Library = Manifest & { checkedAt: number | null; starter?: string };

const Saved = z.object({ checkedAt: z.number(), starter: z.string().optional() });

export function readLibrary(text: string): Library | undefined {
  const data = readJson(text);
  const list = readList(data);
  const own = Saved.safeParse(data);
  if (!list || !own.success) return undefined;
  return { courses: list.courses, lessons: list.lessons, ...own.data };
}
