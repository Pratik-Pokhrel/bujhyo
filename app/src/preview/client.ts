import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { z } from 'zod';

import { PREVIEW_PORT } from './port';

/**
 * Asks the preview server (tools/preview-server.mjs) on the author's computer for lesson files
 * (plan, Phase 2: preview mode). Development builds only.
 */

/** How long to wait for an answer from the preview server, in milliseconds. */
export const PREVIEW_TIMEOUT = 5000;

/** A lesson in the list from the preview server. Fields that are not text are left out. */
const ListedLesson = z.object({
  id: z.string(),
  /** Where the file is, relative to content/lessons. */
  path: z.string(),
  title: z.string().optional(),
  course: z.string().optional(),
  status: z.string().optional(),
});
const LessonList = z.object({
  lessons: z.array(ListedLesson),
  /** Files the app cannot open, each as "<path>: <reason>". */
  problems: z.array(z.string()),
});
const ErrorAnswer = z.object({ error: z.string() });

export type ListedLesson = z.infer<typeof ListedLesson>;
export type LessonList = z.infer<typeof LessonList>;

/** The preview server did not answer. */
export type Unreachable = { kind: 'unreachable'; address: string | undefined; reason: string };

export type ListAnswer =
  | { kind: 'list'; list: LessonList }
  | { kind: 'broken'; problem: string }
  | Unreachable;

export type LessonAnswer =
  /** The file as its author wrote it, and what it holds. */
  | { kind: 'file'; text: string; data: unknown }
  /** No lesson file has the id. */
  | { kind: 'missing' }
  /** The file cannot be used, for example because it is not valid JSON. */
  | { kind: 'broken'; problem: string }
  | Unreachable;

/** The host in a dev server address such as "192.168.1.5:8081" or "[fe80::1]:8081". */
export function hostOf(address: string | undefined): string | undefined {
  if (!address) return undefined;
  const bracketed = /^\[([^\]]+)\]/.exec(address);
  if (bracketed) return bracketed[1];
  return address.split(/[:/]/)[0] || undefined;
}

/**
 * The preview server's address: the computer this build was loaded from. On the web that is
 * the page's own host; in Expo Go or a development build it is the host of the dev server,
 * which only `npx expo start` sets.
 */
export function previewAddress(): string | undefined {
  const host = hostOf(
    Platform.OS === 'web' ? globalThis.location?.host : Constants.expoConfig?.hostUri,
  );
  if (host === undefined) return undefined;
  return `http://${host.includes(':') ? `[${host}]` : host}:${PREVIEW_PORT}`;
}

type Answer = { kind: 'answer'; status: number; text: string } | Unreachable;

async function ask(pathname: string): Promise<Answer> {
  const address = previewAddress();
  if (address === undefined) {
    return { kind: 'unreachable', address, reason: 'the address of this computer is not known' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PREVIEW_TIMEOUT);
  try {
    // The files change while the author works, so nothing may come from a cache.
    const response = await fetch(`${address}${pathname}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    return { kind: 'answer', status: response.status, text: await response.text() };
  } catch (error) {
    const reason = controller.signal.aborted
      ? `no answer within ${PREVIEW_TIMEOUT / 1000} seconds`
      : error instanceof Error
        ? error.message
        : String(error);
    return { kind: 'unreachable', address, reason };
  } finally {
    clearTimeout(timer);
  }
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The reason the preview server gave for an answer that is not 200. */
function reasonFor(answer: { status: number; text: string }): string {
  const parsed = ErrorAnswer.safeParse(readJson(answer.text));
  return parsed.success ? parsed.data.error : `the preview server answered ${answer.status}`;
}

/** Every lesson file on the preview server. */
export async function fetchLessonList(): Promise<ListAnswer> {
  const answer = await ask('/lessons');
  if (answer.kind === 'unreachable') return answer;
  if (answer.status !== 200) return { kind: 'broken', problem: reasonFor(answer) };
  const parsed = LessonList.safeParse(readJson(answer.text));
  return parsed.success
    ? { kind: 'list', list: parsed.data }
    : { kind: 'broken', problem: 'the list from the preview server cannot be read' };
}

/** The lesson file with this id, read again now. */
export async function fetchLessonFile(id: string): Promise<LessonAnswer> {
  const answer = await ask(`/lessons/${encodeURIComponent(id)}`);
  if (answer.kind === 'unreachable') return answer;
  if (answer.status === 404) return { kind: 'missing' };
  if (answer.status !== 200) return { kind: 'broken', problem: reasonFor(answer) };
  try {
    return { kind: 'file', text: answer.text, data: JSON.parse(answer.text) };
  } catch (error) {
    return { kind: 'broken', problem: `cannot read JSON (${(error as Error).message})` };
  }
}
