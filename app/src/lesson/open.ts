import { blocks } from '@/blocks';
import { ENGINE_VERSION, Lesson, SCHEMA_VERSION } from '@/schema/lesson';

export type ScriptedLesson = Extract<Lesson, { kind: 'scripted' }>;

/** What the lesson screen can do with a lesson file. */
export type OpenedLesson =
  | { status: 'ready'; lesson: ScriptedLesson }
  /** No lesson has this id. */
  | { status: 'missing' }
  /** It needs a newer app: a newer format or lesson engine, a simulator, or a block not built yet. */
  | { status: 'newer' }
  /** The file breaks the lesson rules (schema/lesson.ts); each problem as "<path>: <message>". */
  | { status: 'invalid'; problems: string[] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isAbove = (value: unknown, highest: number) => typeof value === 'number' && value > highest;

/**
 * Checks a lesson file as it was read (undefined when there is none) before the screen plays
 * it. A lesson made for a newer app is recognised before the rules are applied, since a newer
 * format may break this app's rules (plan, section 7: "update the app to see this").
 */
export function openLesson(data: unknown): OpenedLesson {
  if (data === undefined) return { status: 'missing' };
  if (isRecord(data) && (isAbove(data.schema, SCHEMA_VERSION) || isAbove(data.minEngine, ENGINE_VERSION))) {
    return { status: 'newer' };
  }

  const parsed = Lesson.safeParse(data);
  if (!parsed.success) {
    return {
      status: 'invalid',
      problems: parsed.error.issues.map(
        (issue) => `${issue.path.join('.') || 'lesson'}: ${issue.message}`,
      ),
    };
  }

  const lesson = parsed.data;
  // Simulators come with a later lesson engine (plan, Phase 3).
  if (lesson.kind !== 'scripted') return { status: 'newer' };
  if (lesson.scene.actors.some((actor) => blocks[actor.type] === undefined)) {
    return { status: 'newer' };
  }
  return { status: 'ready', lesson };
}
