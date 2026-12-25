// Copyright 2018-2026 the Deno authors. MIT license.

export interface DBEntry {
  source: string;
  compressible?: boolean;
  charset?: string;
  extensions?: string[];
}

export function consumeToken(v: string): [token: string, rest: string] {
  const notPos = indexOf(v, isNotTokenChar);
  if (notPos === -1) {
    return [v, ""];
  }
  if (notPos === 0) {
    return ["", v];
  }
  return [v.slice(0, notPos), v.slice(notPos)];
}

export function consumeValue(v: string): [value: string, rest: string] {
  if (!v) {
    return ["", v];
  }
  if (v[0] !== `"`) {
    return consumeToken(v);
  }
  let value = "";
  for (let i = 1; i < v.length; i++) {
    const r = v[i];
    if (r === `"`) {
      return [value, v.slice(i + 1)];
    }
    const next = v[i + 1];
    if (r === "\\" && typeof next === "string" && isTSpecial(next)) {
      value += next;
      i++;
      continue;
    }
    if (r === "\r" || r === "\n") {
      return ["", v];
    }
    value += v[i];
  }
  return ["", v];
}

export function consumeMediaParam(
  v: string,
): [key: string, value: string, rest: string] {
  let rest = v.trimStart();
  if (!rest.startsWith(";")) {
    return ["", "", v];
  }
  rest = rest.slice(1);
  rest = rest.trimStart();
  let param: string;
  [param, rest] = consumeToken(rest);
  param = param.toLowerCase();
  if (!param) {
    return ["", "", v];
  }
  rest = rest.slice(1);
  rest = rest.trimStart();
  const [value, rest2] = consumeValue(rest);
  if (value === "" && rest2 === rest) {
    return ["", "", v];
  }
  rest = rest2;
  return [param, value, rest];
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function hexVal(code: number): number {
  if (code >= 0x30 && code <= 0x39) return code - 0x30;
  if (code >= 0x41 && code <= 0x46) return code - 0x37;
  if (code >= 0x61 && code <= 0x66) return code - 0x57;
  return -1;
}

export function decodePercentToBytes(v: string): Uint8Array | undefined {
  const bytes: number[] = [];
  for (let i = 0; i < v.length; i++) {
    if (v[i] === "%") {
      if (i + 2 >= v.length) {
        return undefined;
      }
      const hi = hexVal(v.charCodeAt(i + 1));
      const lo = hexVal(v.charCodeAt(i + 2));
      if (hi === -1 || lo === -1) {
        return undefined;
      }
      bytes.push((hi << 4) | lo);
      i += 2;
    } else {
      const code = v.charCodeAt(i);
      if (code < 0x80) {
        bytes.push(code);
      } else {
        const cp = v.codePointAt(i)!;
        for (const b of encoder.encode(String.fromCodePoint(cp))) {
          bytes.push(b);
        }
        if (cp > 0xffff) {
          i++;
        }
      }
    }
  }
  return new Uint8Array(bytes);
}

export function decode2331Bytes(v: string): Uint8Array | undefined {
  const firstQuote = v.indexOf("'");
  if (firstQuote === -1) {
    return undefined;
  }
  const secondQuote = v.indexOf("'", firstQuote + 1);
  if (secondQuote === -1) {
    return undefined;
  }
  const charset = v.slice(0, firstQuote).toLowerCase();
  if (charset !== "us-ascii" && charset !== "utf-8") {
    return undefined;
  }
  const raw = v.slice(secondQuote + 1);
  if (!raw) {
    return undefined;
  }
  return decodePercentToBytes(raw);
}

export function decode2331Encoding(v: string): string | undefined {
  const bytes = decode2331Bytes(v);
  return bytes ? decoder.decode(bytes) : undefined;
}

function indexOf<T>(s: Iterable<T>, fn: (s: T) => boolean): number {
  let i = -1;
  for (const v of s) {
    i++;
    if (fn(v)) {
      return i;
    }
  }
  return -1;
}

export function isIterator<T>(obj: unknown): obj is Iterable<T> {
  if (obj === null || obj === undefined) {
    return false;
  }
  // deno-lint-ignore no-explicit-any
  return typeof (obj as any)[Symbol.iterator] === "function";
}

export function isToken(s: string): boolean {
  if (!s) {
    return false;
  }
  return indexOf(s, isNotTokenChar) < 0;
}

function isNotTokenChar(r: string): boolean {
  return !isTokenChar(r);
}

function isTokenChar(r: string): boolean {
  const code = r.charCodeAt(0);
  return code > 0x20 && code < 0x7f && !isTSpecial(r);
}

export function isTSpecial(r: string): boolean {
  return r[0] ? `()<>@,;:\\"/[]?=`.includes(r[0]) : false;
}

const CHAR_CODE_SPACE = " ".charCodeAt(0);
const CHAR_CODE_TILDE = "~".charCodeAt(0);

export function needsEncoding(s: string): boolean {
  for (const b of s) {
    const charCode = b.charCodeAt(0);
    if (
      (charCode < CHAR_CODE_SPACE || charCode > CHAR_CODE_TILDE) && b !== "\t"
    ) {
      return true;
    }
  }
  return false;
}
