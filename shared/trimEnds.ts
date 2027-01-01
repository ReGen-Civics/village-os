/**
 * ONE CHARACTER TRIMMED FROM THE ENDS OF A STRING, IN ONE PASS.
 *
 * Several places drop the slashes from the end of an address or the hyphens
 * from the ends of a name. They share these helpers, which read inward from
 * the ends with two counters. The answer is the same as the `replace` each
 * place used before (shared/trimEnds.test.ts holds the two side by side).
 */

/** `s` without any `ch` at its end. `ch` is one character. */
export function trimEnd(s: string, ch: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === ch) end -= 1;
  return end === s.length ? s : s.slice(0, end);
}

/** `s` without any `ch` at its start or its end. `ch` is one character. */
export function trimEnds(s: string, ch: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === ch) end -= 1;
  let start = 0;
  while (start < end && s[start] === ch) start += 1;
  return start === 0 && end === s.length ? s : s.slice(start, end);
}

/** An address without its trailing slashes. */
export function withoutTrailingSlashes(address: string): string {
  return trimEnd(address, "/");
}
