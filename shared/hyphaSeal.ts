/**
 * THE SEALED BOOKS: how a finished moon's ledger rows become one short code,
 * and how anybody checks it.
 *
 * Everything here runs the same in the village's server, in a member's browser
 * and in an outsider's own script. It reads what it is handed and nothing else:
 * no database, no network, no clock. The only tool it needs is SHA-256, which
 * every browser and every Node has.
 *
 *   row     one ledger row as a line of text, with a salt of its own
 *   leaf    sha256 of "leaf", the salt and the line
 *   root    the leaves joined two by two until one is left
 *   header  six lines: the format, the moon, the moment it covers up to, how
 *           many rows, the root, and the seal before this one
 *   seal    sha256 of the header. This is the code that goes on Hypha
 *
 * WHAT IT PROVES. A seal that was put somewhere the village cannot change (a
 * Hypha agreement) shows that the rows in the file are the rows the village had
 * on the day it was sealed: none changed, none taken out, none added. It does
 * not show that a row was right when it was written, or who stands behind a
 * code. A seal nobody put anywhere else proves only that the village agrees
 * with itself.
 *
 * NAMES. A member's account is written as a code. The salt that makes the code
 * is never in the file, so a person who knows a member's id cannot find them in
 * it. The village's own accounts are written plainly, because they name no one.
 */

export const SEAL_FORMAT = "village-books/1";
/** What stands in for the seal before the first one. */
export const NO_SEAL_BEFORE = "0".repeat(64);
/** The most rows a browser is asked to check at once. */
export const MAX_SEAL_ROWS = 500_000;

const HEX64 = /^[0-9a-f]{64}$/;
const CHUNK = 2_000;

/** One row as the seal holds it. `from`, `to` and `key` are already codes. */
export interface SealedRow {
  id: string;
  /** To the second, UTC. */
  at: string;
  from: string;
  to: string;
  token: string;
  /** Ledger units, as digits. */
  amount: string;
  /** A salted code of the posting's own key. */
  key: string;
}

export interface SealHeader {
  moon: string;
  /** Rows from before this moment that no earlier seal holds. */
  until: string;
  rows: number;
  root: string;
  previous: string;
}

/** What the village hands out. `rows` are [salt, line], in the order they were sealed. */
export interface SealedFile {
  format: string;
  about: string[];
  header: string;
  seal: string;
  rows: Array<[string, string]>;
}

/** One line with the way from it up to the root: hashes to join, and the side each stands on. */
export interface RowProof {
  salt: string;
  line: string;
  path: Array<["left" | "right", string]>;
}

export type SealProblem =
  | "not-a-sealed-file"
  | "header-unreadable"
  | "seal-differs"
  | "row-count-differs"
  | "row-unreadable"
  | "row-twice"
  | "root-differs"
  | "chain-broken";

export interface FileCheck {
  ok: boolean;
  problems: SealProblem[];
  header: SealHeader | null;
  /** The seal as worked out here, to compare with the one on Hypha. */
  seal: string | null;
}

// ── Hashing ─────────────────────────────────────────────────────────────────

/** SHA-256 in lowercase hex. Throws where the browser has no Web Crypto, which is a page not served over https. */
export async function sha256(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("This browser cannot check a seal here");
  const bytes = new Uint8Array(await subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Many at once, a few thousand at a time so a phone stays awake. */
async function hashAll(texts: readonly string[]): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < texts.length; i += CHUNK) out.push(...(await Promise.all(texts.slice(i, i + CHUNK).map(sha256))));
  return out;
}

/** An account's code: thirty-two characters nobody can turn back without the salt. */
export const accountCode = async (salt: string, account: string): Promise<string> => (await sha256(`account\n${salt}\n${account}`)).slice(0, 32);
/** A posting key's code. Keys often hold a member's id, so they are never written plainly. */
export const keyCode = async (salt: string, key: string): Promise<string> => (await sha256(`key\n${salt}\n${key}`)).slice(0, 32);

const leafText = (salt: string, line: string) => `leaf\n${salt}\n${line}`;
export const leavesOf = (rows: ReadonlyArray<readonly [string, string]>): Promise<string[]> => hashAll(rows.map(([salt, line]) => leafText(salt, line)));

/** One level up. A leaf with no neighbour goes up as it is, so no two lists of rows share a root. */
async function levelUp(level: readonly string[]): Promise<string[]> {
  const pairs: string[] = [];
  for (let i = 0; i + 1 < level.length; i += 2) pairs.push(`node\n${level[i]}\n${level[i + 1]}`);
  const up = await hashAll(pairs);
  if (level.length % 2) up.push(level[level.length - 1]);
  return up;
}

export async function rootOf(leaves: readonly string[]): Promise<string> {
  if (!leaves.length) return sha256("no rows");
  let level: readonly string[] = leaves;
  while (level.length > 1) level = await levelUp(level);
  return level[0];
}

/** The way up for the rows at these places, all read in one climb. */
export async function pathsFor(leaves: readonly string[], places: readonly number[]): Promise<Array<RowProof["path"]>> {
  const paths = places.map((): RowProof["path"] => []);
  const at = [...places];
  let level: readonly string[] = leaves;
  while (level.length > 1) {
    at.forEach((i, k) => {
      const other = i % 2 ? i - 1 : i + 1;
      if (other < level.length) paths[k].push([i % 2 ? "left" : "right", level[other]]);
      at[k] = Math.floor(i / 2);
    });
    level = await levelUp(level);
  }
  return paths;
}

// ── Lines and headers ───────────────────────────────────────────────────────

export const lineOf = (r: SealedRow): string => JSON.stringify([r.id, r.at, r.from, r.to, r.token, r.amount, r.key]);

/** A line read back, or null when it is not one this format writes. */
export function readLine(line: string): SealedRow | null {
  try {
    const v: unknown = JSON.parse(line);
    if (!Array.isArray(v) || v.length !== 7 || v.some((x) => typeof x !== "string")) return null;
    const [id, at, from, to, token, amount, key] = v as string[];
    const row = { id, at, from, to, token, amount, key };
    // Written back the same, so two spellings of one row are never both good.
    return /^[1-9][0-9]*$/.test(amount) && lineOf(row) === line ? row : null;
  } catch {
    return null;
  }
}

export const headerText = (h: SealHeader): string =>
  [SEAL_FORMAT, `moon: ${h.moon}`, `until: ${h.until}`, `rows: ${h.rows}`, `root: ${h.root}`, `previous: ${h.previous}`].join("\n");

export function readHeader(text: unknown): SealHeader | null {
  if (typeof text !== "string") return null;
  const m = /^village-books\/1\nmoon: ([^\n]+)\nuntil: ([^\n]+)\nrows: (0|[1-9][0-9]*)\nroot: ([0-9a-f]{64})\nprevious: ([0-9a-f]{64})$/.exec(text);
  return m ? { moon: m[1], until: m[2], rows: Number(m[3]), root: m[4], previous: m[5] } : null;
}

export const sealOf = (header: string): Promise<string> => sha256(header);

/** What goes in the text of a Hypha agreement, on a line of its own. */
export const sealWords = (moon: string, seal: string): string => `Village books, ${moon}. Seal: ${seal}`;

/** The first seal written in a piece of text, for comparing what stands on Hypha with what was worked out here. */
export const sealIn = (text: string): string | null => /(?:^|[^0-9a-f])([0-9a-f]{64})(?![0-9a-f])/.exec(text.toLowerCase())?.[1] ?? null;

// ── Checking ────────────────────────────────────────────────────────────────

const bad = (problem: SealProblem): FileCheck => ({ ok: false, problems: [problem], header: null, seal: null });

/** A file against itself. Compare `seal` with the one on Hypha to check it against the world. */
export async function checkFile(raw: unknown): Promise<FileCheck> {
  const f = raw as Partial<SealedFile> | null;
  if (!f || typeof f !== "object" || f.format !== SEAL_FORMAT || !Array.isArray(f.rows) || f.rows.length > MAX_SEAL_ROWS) return bad("not-a-sealed-file");
  const header = readHeader(f.header);
  if (!header) return bad("header-unreadable");
  const seal = await sealOf(f.header!);
  const problems = new Set<SealProblem>();
  if (seal !== f.seal) problems.add("seal-differs");
  if (header.rows !== f.rows.length) problems.add("row-count-differs");
  const seen = new Set<string>();
  for (const pair of f.rows as unknown[]) {
    const ok = Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "string" && typeof pair[1] === "string";
    const row = ok ? readLine(String((pair as string[])[1])) : null;
    if (!row) {
      problems.add("row-unreadable");
      continue;
    }
    if (seen.has(row.id)) problems.add("row-twice");
    seen.add(row.id);
  }
  if (!problems.has("row-unreadable") && (await rootOf(await leavesOf(f.rows))) !== header.root) problems.add("root-differs");
  return { ok: problems.size === 0, problems: Array.from(problems), header, seal };
}

/** Files in order, oldest first: each good on its own, each naming the one before it. */
export async function checkChain(files: readonly unknown[]): Promise<FileCheck[]> {
  const out: FileCheck[] = [];
  for (const f of files) {
    const got = await checkFile(f);
    const before = out[out.length - 1];
    if (before && got.header && got.header.previous !== before.seal) got.problems.push("chain-broken");
    out.push({ ...got, ok: got.problems.length === 0 });
  }
  return out;
}

/** One line against a seal: is this row in the books this header closes? */
export async function checkRow(header: string, seal: string, proof: RowProof): Promise<boolean> {
  const h = readHeader(header);
  if (!h || !HEX64.test(seal) || (await sealOf(header)) !== seal || !readLine(proof.line)) return false;
  if (!Array.isArray(proof.path) || proof.path.length > 64) return false;
  let at = await sha256(leafText(proof.salt, proof.line));
  for (const [side, other] of proof.path) {
    if (!HEX64.test(other)) return false;
    at = await sha256(side === "left" ? `node\n${other}\n${at}` : `node\n${at}\n${other}`);
  }
  return at === h.root;
}

// ── What a member is handed ─────────────────────────────────────────────────

export interface MyMoon {
  moon: string;
  header: string;
  seal: string;
  /** The Hypha agreement that carries this seal, when a steward has said which. */
  publishedRef: string | null;
  /** This member's own account, and the salt that makes their code from it. */
  account: string;
  codeSalt: string;
  lines: RowProof[];
}

/** What their browser found: how many lines were handed over, and which of them hold. */
export interface MyCheck {
  lines: number;
  good: number;
  /** Rows that are theirs and hold, newest moon first. */
  rows: Array<{ moon: string; id: string; at: string; token: string; amount: string; came: boolean }>;
}

/** Every line handed to a member, checked in their own browser: in the seal, and written with their code. */
export async function checkMine(moons: readonly MyMoon[]): Promise<MyCheck> {
  const out: MyCheck = { lines: 0, good: 0, rows: [] };
  for (const m of moons) {
    const mine = await accountCode(m.codeSalt, m.account);
    for (const proof of m.lines) {
      out.lines += 1;
      const row = readLine(proof.line);
      if (!row || (row.from !== mine && row.to !== mine) || !(await checkRow(m.header, m.seal, proof))) continue;
      out.good += 1;
      out.rows.push({ moon: m.moon, id: row.id, at: row.at, token: row.token, amount: row.amount, came: row.to === mine });
    }
  }
  return out;
}

/** Said in the file itself, so it can be checked by somebody who has nothing else. */
export const ABOUT_FILE: readonly string[] = [
  "These are a village's ledger rows up to the moment in the header, closed with one seal.",
  "A member's account is written as a code. The village's own accounts start with sys: and name no one.",
  "Each row is [salt, line]. A line holds, in order: row id, time, from, to, token, amount in the token's smallest unit, key code.",
  "Leaf: sha256 of the word leaf, the salt and the line, with a line break between each.",
  "Root: join neighbours two by two, sha256 of the word node, the left one and the right one, with a line break between each. One left over goes up as it is. Stop at one.",
  "Seal: sha256 of the header exactly as written. The header names the root and the seal before it.",
  "Compare the seal with the one in the village's agreement on Hypha. If they are the same, these rows are as they were the day it was published.",
  "It does not show that a row was right when it was written, or who a code is.",
];
