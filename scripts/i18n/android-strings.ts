// Android string-resource decoding (moved from 003's import-display.ts by 008, tasks T026; 003
// research §7): XML entities and aapt's whitespace, quote and backslash rules, so imported text is
// byte for byte what the native app shows. Used by `npm run i18n:import`.

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Decodes XML character and entity references. */
export function decodeXmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, ref: string) => {
    if (ref.startsWith('#x')) return String.fromCodePoint(Number.parseInt(ref.slice(2), 16));
    if (ref.startsWith('#')) return String.fromCodePoint(Number.parseInt(ref.slice(1), 10));
    const value = ENTITIES[ref];
    if (value === undefined) throw new Error(`unknown XML entity ${whole}`);
    return value;
  });
}

/**
 * The text of an Android string resource after aapt: double quotes delimit verbatim runs (the
 * quotes are removed); outside them, runs of whitespace become one space and leading and trailing
 * whitespace is dropped; backslash escapes \n \t \' \" \\ \@ \? \uXXXX are decoded.
 */
export function decodeAndroidString(raw: string): string {
  const text = decodeXmlEntities(raw);
  let out = '';
  let quoted = false;
  let pendingSpace = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (c === '\\') {
      const next = text.charAt(i + 1);
      let decoded: string;
      if (next === 'n') decoded = '\n';
      else if (next === 't') decoded = '\t';
      else if (next === 'u') {
        const hex = text.slice(i + 2, i + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error(`bad \\u escape in "${raw}"`);
        decoded = String.fromCharCode(Number.parseInt(hex, 16));
        i += 4;
      } else if (next === '') throw new Error(`trailing backslash in "${raw}"`);
      else decoded = next;
      i += 1;
      if (pendingSpace && out.length > 0) out += ' ';
      pendingSpace = false;
      out += decoded;
      continue;
    }
    if (c === '"') {
      if (pendingSpace && out.length > 0) out += ' ';
      pendingSpace = false;
      quoted = !quoted;
      continue;
    }
    if (quoted) {
      out += c;
      continue;
    }
    if (/\s/.test(c)) {
      pendingSpace = true;
      continue;
    }
    if (pendingSpace && out.length > 0) out += ' ';
    pendingSpace = false;
    out += c;
  }
  if (quoted) throw new Error(`unbalanced quotes in "${raw}"`);
  // Unquoted leading whitespace is never written and a trailing run stays pending, so both are dropped.
  return out;
}

/** name → decoded text of every <string> in a strings.xml file. */
export function parseStringsXml(xml: string): Map<string, string> {
  const strings = new Map<string, string>();
  const withoutComments = xml.replace(/<!--[\s\S]*?-->/g, '');
  const pattern = /<string\s+([^>]*?)(\/>|>([\s\S]*?)<\/string\s*>)/g;
  for (const match of withoutComments.matchAll(pattern)) {
    const name = /name="([^"]+)"/.exec(match[1] ?? '')?.[1];
    if (!name) continue;
    const body = match[2] === '/>' ? '' : (match[3] ?? '');
    if (/<[a-zA-Z]/.test(body)) throw new Error(`string ${name} contains markup, which the import does not support`);
    strings.set(name, decodeAndroidString(body));
  }
  return strings;
}

/** One <string> resource: name, decoded text and whether it is translatable. */
export interface StringResource {
  readonly name: string;
  readonly text: string;
  readonly translatable: boolean;
}

/** Every <string> of a strings.xml file in file order, with its translatable flag; comments dropped. */
export function parseStringResources(xml: string): StringResource[] {
  const resources: StringResource[] = [];
  const withoutComments = xml.replace(/<!--[\s\S]*?-->/g, '');
  const pattern = /<string\s+([^>]*?)(\/>|>([\s\S]*?)<\/string\s*>)/g;
  for (const match of withoutComments.matchAll(pattern)) {
    const attributes = match[1] ?? '';
    const name = /name="([^"]+)"/.exec(attributes)?.[1];
    if (!name) continue;
    const body = match[2] === '/>' ? '' : (match[3] ?? '');
    if (/<[a-zA-Z]/.test(body)) throw new Error(`string ${name} contains markup, which the import does not support`);
    resources.push({ name, text: decodeAndroidString(body), translatable: !/translatable="false"/.test(attributes) });
  }
  return resources;
}
