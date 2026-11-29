// Extract the first failing item from each tool's output, so a failing row names its cause
// (FR-018).

/** The first `file(line,col): error TSxxxx: message` line of `tsc --pretty false` output. */
export function firstTscError(output: string): string | undefined {
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (/^.+\(\d+,\d+\): error TS\d+:/.test(trimmed)) return trimmed;
  }
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (/^error TS\d+:/.test(trimmed)) return trimmed;
  }
  return undefined;
}

function relativeTo(file: string, repoRoot: string): string {
  const norm = (p: string) => p.replace(/\\/g, '/');
  const f = norm(file);
  const root = norm(repoRoot).replace(/\/$/, '');
  if (f.toLowerCase().startsWith(`${root.toLowerCase()}/`)) return f.slice(root.length + 1);
  return f;
}

/**
 * The first problem in ESLint's default (stylish) output, as `<file>:<line>:<col> <rule>: <message>`.
 * Errors come before warnings; a warning only counts when there is no error (--max-warnings 0).
 */
export function firstEslintProblem(output: string, repoRoot: string): string | undefined {
  let file: string | undefined;
  let firstWarning: string | undefined;
  for (const raw of output.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    if (line === '') continue;
    const problem = /^\s+(\d+):(\d+)\s+(error|warning)\s+(.+?)\s{2,}(\S+)$/.exec(line);
    if (problem && file) {
      const [, row, col, severity, message, rule] = problem;
      const text = `${relativeTo(file, repoRoot)}:${row}:${col} ${rule}: ${message}`;
      if (severity === 'error') return text;
      firstWarning ??= text;
      continue;
    }
    if (!/^\s/.test(line) && !line.startsWith('✖')) file = line.trim();
  }
  return firstWarning;
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, '&');
}

function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return match?.[1] === undefined ? undefined : decodeXml(match[1]);
}

export interface JestFailure {
  readonly fullName: string;
  readonly file?: string;
  readonly message: string;
}

/** The first failing test case in jest-junit XML. */
export function firstJestFailure(xml: string): JestFailure | undefined {
  const pattern = /<testcase\b([^>]*)>([\s\S]*?)<\/testcase>/g;
  for (const match of xml.matchAll(pattern)) {
    const [, attrs = '', body = ''] = match;
    const failure = /<(failure|error)\b[^>]*>([\s\S]*?)<\/\1>|<(failure|error)\b[^>]*\/>/.exec(body);
    if (!failure) continue;
    const classname = attribute(attrs, 'classname') ?? '';
    const name = attribute(attrs, 'name') ?? '';
    const fullName = classname && !name.startsWith(classname) ? `${classname} > ${name}` : name;
    const file = attribute(attrs, 'file');
    const message = decodeXml(failure[2] ?? '').trim().split(/\r?\n/)[0] ?? '';
    return { fullName, ...(file ? { file: file.replace(/\\/g, '/') } : {}), message };
  }
  return undefined;
}

/** `<file> imports "<module>"` for the first dependency-cruiser violation. */
export function firstDepcruiseViolation(violations: readonly unknown[]): string | undefined {
  const first = violations[0] as { from?: string; module?: string; to?: string } | undefined;
  if (!first) return undefined;
  return `${first.from ?? '?'} imports "${first.module ?? first.to ?? '?'}"`;
}
