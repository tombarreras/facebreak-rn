// The local developer log (008 FR-024): exception text and error codes go here, never to the screen.
// console.warn writes to the device log (logcat, the Xcode console) only; nothing is sent anywhere.

/** The text of an unknown thrown value, for the log only. */
export function errorDetail(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}

/** Logs a developer detail under a scope, e.g. `logDeveloperDetail('share', error)`. */
export function logDeveloperDetail(scope: string, detail: unknown): void {
  console.warn(`[facebreak:${scope}] ${typeof detail === 'string' ? detail : errorDetail(detail)}`);
}
