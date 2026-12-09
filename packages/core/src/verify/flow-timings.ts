// End-to-end flow attempt timings (010 research R-5, A-12; data-model.md "Flow attempt timing";
// contracts/flow-timings.md): the phase breakdown read from Maestro's command metadata and the
// verdicts over a run's timings. Pure: no Node, React Native or Expo import.

export type FlowAttemptStatus = 'pass' | 'fail' | 'timeout';

export interface FlowPhases {
  /** Process start to the first command's start (driver start-up). */
  readonly driverMs: number;
  /** The first launchApp command (includes clearState). */
  readonly launchMs: number;
  /** The first wait for id `main-screen` (else the first wait for any element): the cold start. */
  readonly coldStartMs: number;
  /** durationMs minus the three above, never negative. */
  readonly restMs: number;
}

export interface FlowAttemptTiming {
  readonly attempt: number;
  /** ISO 8601 time the `maestro test` process started. */
  readonly startedAt: string;
  /** Wall clock of the `maestro test` process, including a harness timeout. */
  readonly durationMs: number;
  readonly status: FlowAttemptStatus;
  readonly phases?: FlowPhases;
}

export interface FlowTimings {
  readonly flow: string;
  readonly attempts: readonly FlowAttemptTiming[];
}

/** artifacts/e2e/<dir>/timings.json */
export interface TimingsFile {
  readonly platform: 'android' | 'ios';
  /** The harness ceiling in force for that platform. */
  readonly limitMs: number;
  readonly flows: readonly FlowTimings[];
}

/** US4's target: every flow attempt under 3 minutes. */
export const FLOW_TARGET_MS = 3 * 60_000;

/** The main-screen testID the first wait of every flow looks for (contracts/test-build-launch.md). */
export const MAIN_SCREEN_ID = 'main-screen';

interface MaestroCommand {
  readonly key: string;
  readonly body: unknown;
  readonly startMs: number;
  readonly durationMs: number;
}

type Rec = Record<string, unknown>;
const isRecord = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Maestro's `commands-*.json` rows: `{ command: { <name>Command: {...} }, metadata: { timestamp, duration } }`. */
function readCommands(value: unknown): MaestroCommand[] | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const out: MaestroCommand[] = [];
  for (const row of value) {
    if (!isRecord(row) || !isRecord(row.command) || !isRecord(row.metadata)) return undefined;
    const [key] = Object.keys(row.command);
    const { timestamp, duration } = row.metadata;
    if (key === undefined || !isTime(timestamp)) return undefined;
    out.push({ key, body: row.command[key], startMs: timestamp, durationMs: isTime(duration) ? duration : 0 });
  }
  return out;
}

const isLaunch = (c: MaestroCommand) => /^launchApp/i.test(c.key);
const isWait = (c: MaestroCommand) => /^(assertCondition|extendedWaitUntil|waitUntil|assertVisible)/i.test(c.key);

/** Whether a selector anywhere in the command names the id (`id` or `idRegex`). */
function selectsId(body: unknown, id: string): boolean {
  if (Array.isArray(body)) return body.some((b) => selectsId(b, id));
  if (!isRecord(body)) return false;
  return Object.entries(body).some(([k, v]) => ((k === 'id' || k === 'idRegex') && v === id) || selectsId(v, id));
}

/**
 * The phase breakdown of one attempt, or undefined when the metadata is empty or malformed (A-12:
 * the attempt's durationMs is still recorded). `startedAtMs` is when the maestro process started.
 */
export function flowPhases(commands: unknown, durationMs: number, startedAtMs: number): FlowPhases | undefined {
  const list = readCommands(commands);
  if (!list || !isTime(durationMs) || !isTime(startedAtMs)) return undefined;
  const first = Math.min(...list.map((c) => c.startMs));
  const driverMs = Math.max(0, Math.round(first - startedAtMs));
  const launchMs = Math.round(list.find(isLaunch)?.durationMs ?? 0);
  const waits = list.filter(isWait);
  const coldStartMs = Math.round((waits.find((c) => selectsId(c.body, MAIN_SCREEN_ID)) ?? waits[0])?.durationMs ?? 0);
  const restMs = Math.max(0, Math.round(durationMs - driverMs - launchMs - coldStartMs));
  return { driverMs, launchMs, coldStartMs, restMs };
}

const attemptsOf = (timings: TimingsFile | readonly FlowTimings[]) => ('flows' in timings ? timings.flows : timings).flatMap((f) => f.attempts);

/** True when every attempt of every flow took strictly less than `limitMs`. */
export function allUnder(timings: TimingsFile | readonly FlowTimings[], limitMs: number): boolean {
  return attemptsOf(timings).every((a) => a.durationMs < limitMs);
}

/** `2 min 22 s` */
export function minutesSeconds(ms: number): string {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)} min ${total % 60} s`;
}

/**
 * The step-summary line (contracts/flow-timings.md):
 * `iOS flows: 3 flows, 3 attempts, longest 2 min 22 s, all under 3 min: yes`.
 */
export function timingsLine(label: string, timings: TimingsFile): string {
  const attempts = attemptsOf(timings);
  const longest = Math.max(0, ...attempts.map((a) => a.durationMs));
  const n = timings.flows.length;
  return `${label} flows: ${n} flow${n === 1 ? '' : 's'}, ${attempts.length} attempt${attempts.length === 1 ? '' : 's'}, longest ${minutesSeconds(longest)}, all under 3 min: ${allUnder(timings, FLOW_TARGET_MS) ? 'yes' : 'no'}`;
}
