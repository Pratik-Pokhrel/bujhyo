/**
 * The simulators this app has, by the name a lesson file uses (schema/lesson.ts, SIMULATORS).
 * A simulator turns params into the scene and steps of a lesson, in the same form a scripted
 * lesson writes them, or into messages for the learner when the params are not usable.
 */
import type { SceneActor } from '../player/scene.ts';
import type { SIMULATORS } from '../schema/lesson.ts';
import { simulateCpuScheduling } from './cpuScheduling.ts';
import { simulatePageReplacement } from './pageReplacement.ts';

export type SimulatorName = (typeof SIMULATORS)[number];

export type SimulatedStep = { say: string; set?: Record<string, Record<string, unknown>> };

export type Simulation =
  | { ok: true; actors: SceneActor[]; steps: SimulatedStep[] }
  /** Messages for the learner, in plain words. */
  | { ok: false; problems: string[] };

type Simulator = (params: Readonly<Record<string, unknown>>) => Simulation;

/** The lesson engine that first plays simulated lessons. */
export const SIMULATOR_ENGINE = 4;

const SIMULATORS_BUILT: Partial<Record<SimulatorName, Simulator>> = {
  cpuScheduling: simulateCpuScheduling,
  pageReplacement: simulatePageReplacement,
};

/** Whether this app has the simulator. A lesson whose simulator is missing needs a newer app. */
export const isSimulatorBuilt = (name: SimulatorName) => Object.hasOwn(SIMULATORS_BUILT, name);

/**
 * Runs a simulator. Undefined when this app does not have it. Never throws: the simulators
 * check every input and answer with messages instead.
 */
export function simulate(
  name: SimulatorName,
  params: Readonly<Record<string, unknown>>,
): Simulation | undefined {
  const simulator = isSimulatorBuilt(name) ? SIMULATORS_BUILT[name] : undefined;
  if (simulator === undefined) return undefined;
  const result = simulator(params);
  return result.ok
    ? { ok: true, actors: result.actors, steps: result.steps }
    : { ok: false, problems: result.problems };
}
