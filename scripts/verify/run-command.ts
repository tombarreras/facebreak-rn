// Spawns one command for a check, streams its output to the check's log file, and enforces a
// timeout (contracts/verify-cli.md, Files written).
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export interface CommandOptions {
  readonly cwd: string;
  readonly logPath: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly timeoutMs?: number;
  /** Needed on Windows for .cmd/.bat files such as gradlew.bat. */
  readonly shell?: boolean;
  readonly input?: string;
}

export interface CommandResult {
  /** Exit code, or null when the process was killed or could not start. */
  readonly exitCode: number | null;
  readonly durationMs: number;
  readonly output: string;
  /** The last lines of the output, for failure messages. */
  readonly tail: string;
  readonly timedOut: boolean;
  /** Set when the process could not be started (for example ENOENT). */
  readonly spawnError?: string;
}

export function tailOf(text: string, lines = 20): string {
  return text.trimEnd().split(/\r?\n/).slice(-lines).join('\n');
}

function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // already gone
      }
    }
  }
}

export function runCommand(command: string, args: readonly string[], options: CommandOptions): Promise<CommandResult> {
  mkdirSync(dirname(options.logPath), { recursive: true });
  const started = Date.now();
  appendFileSync(options.logPath, `$ ${command} ${args.join(' ')}\n`);
  return new Promise((resolve) => {
    const chunks: string[] = [];
    let timedOut = false;
    let settled = false;
    const child = spawn(command, [...args], {
      cwd: options.cwd,
      env: options.env ?? process.env,
      shell: options.shell ?? false,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const onData = (data: Buffer) => {
      const text = data.toString('utf8');
      chunks.push(text);
      appendFileSync(options.logPath, text);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    if (options.input !== undefined) child.stdin.end(options.input);
    else child.stdin.end();

    const timer =
      options.timeoutMs !== undefined
        ? setTimeout(() => {
            timedOut = true;
            appendFileSync(options.logPath, `\n[verify] timed out after ${options.timeoutMs} ms, killing\n`);
            killTree(child.pid);
          }, options.timeoutMs)
        : undefined;

    const finish = (exitCode: number | null, spawnError?: string) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      const output = chunks.join('');
      appendFileSync(options.logPath, `\n[verify] exit code ${String(exitCode)}\n`);
      resolve({
        exitCode,
        durationMs: Date.now() - started,
        output,
        tail: tailOf(output),
        timedOut,
        ...(spawnError ? { spawnError } : {}),
      });
    };
    child.on('error', (error) => {
      appendFileSync(options.logPath, `\n[verify] could not start ${command}: ${error.message}\n`);
      finish(null, error.message);
    });
    child.on('close', (code) => finish(timedOut ? null : code));
  });
}
