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
 * NAMES. A member's account is written as a code, and every row has codes of its
 * own, so the file never says which rows belong to one person. The salts that
 * make the codes are never in the file, so a person who knows a member's id
 * cannot find them in it. A row holds the day and not the hour. Its own id, its
 * second, its source and its words are in one code together. The village's own
 * accounts are written plainly, because they name no one.
 *
 * HOW MANY. A member's code also holds which of their lines in that moon it is,
 * and out of how many. So a line that is missing from what they are handed is
 * missed by their own browser.
 */

export const SEAL_FORMAT = "village-books/1";
/** What stands in for the seal before the first one. */
export const NO_SEAL_BEFORE = "0".repeat(64);
/** The most rows a browser is asked to check at once. */
export const MAX_SEAL_ROWS = 500_000;

const HEX64 = /^[0-9a-f]{64}$/;
const CHUNK = 2_000;

/** One row as the seal holds it. `row`, `key` and a member's `from` and `to` are already codes. */
export interface SealedRow {
  /** A salted code of what the ledger row says beside the rest: its id, its second, its source and its description. */
  row: string;
  /** The day, UTC. */
  day: string;
  from: string;
  to: string;
  token: string;
  /** Ledger units, as digits. */
  amount: string;
  /** A salted code of the posting's own key and what it refers to. The village alone can open it. */
  key: string;
}

/** What a ledger row says that the file holds only as one code. */
export interface RowWords {
  id: string;
  /** To the second, UTC. */
  at: string;
  source: string;
  description: string | null;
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

/** An account's code on one row: thirty-two characters nobody can turn back without the salt. `n` of `of` is which of the account's lines in that moon it is. */
export const accountCode = async (salt: string, account: string, n: number, of: number): Promise<string> => (await sha256(`account\n${salt}\n${account}\n${n} of ${of}`)).slice(0, 32);
/** A posting key's code. Keys often hold a member's id, so they are never written plainly. */
export const keyCode = async (salt: string, key: string, ref: string | null): Promise<string> => (await sha256(`key\n${salt}\n${JSON.stringify([key, ref])}`)).slice(0, 32);
/** The code of what a row says beside its token, its amount, its day and its two accounts. */
export const rowCode = async (salt: string, w: RowWords): Promise<string> => (await sha256(`row\n${salt}\n${JSON.stringify([w.id, w.at, w.source, w.description])}`)).slice(0, 32);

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

export const lineOf = (r: SealedRow): string => JSON.stringify([r.row, r.day, r.from, r.to, r.token, r.amount, r.key]);

/** A line read back, or null when it is not one this format writes. */
export function readLine(line: string): SealedRow | null {
  try {
    const v: unknown = JSON.parse(line);
    if (!Array.isArray(v) || v.length !== 7 || v.some((x) => typeof x !== "string")) return null;
    const [code, day, from, to, token, amount, key] = v as string[];
    const row = { row: code, day, from, to, token, amount, key };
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
    if (seen.has(row.row)) problems.add("row-twice");
    seen.add(row.row);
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

export type Side = "from" | "to";

/** A ledger row as it stands now, as far as it is this member's. */
export interface RowNow extends RowWords {
  token: string;
  amount: string;
  /** The sides of it that are theirs. */
  sides: Side[];
}

export interface MyLine extends RowProof {
  /** The sides that were theirs, and what makes each code from their account. */
  mine: Array<{ side: Side; salt: string; n: number; of: number }>;
  /** Opens the row's own code. Null when somebody who left was named in its words, which were then rewritten. */
  rowSalt: string | null;
  /** The ledger's row now, or null when it is gone. */
  now: RowNow | null;
  /** The village's word that what this member may not be shown, the other account and the posting's key, is as it was. */
  restSame: boolean;
}

export interface MyMoon {
  moon: string;
  header: string;
  seal: string;
  /**
   * The Hypha agreement that carries this seal or a later one, when a steward has said which. `chain` is every
   * header after this one up to the one that agreement carries, each naming the seal before it.
   */
  onHypha: { ref: string; moon: string; chain: string[] } | null;
  /** This member's own account. */
  account: string;
  lines: MyLine[];
}

/** Everything a member's check is made from. */
export interface MyLines {
  moons: MyMoon[];
  /** Sealed moons the village has no line of theirs in. */
  without: string[];
  /** Older moons that hold lines of theirs and are not in this answer. */
  older: number;
  /** Rows of theirs in the ledger now that no seal holds: from a moon that is sealed already, and from after it. */
  unsealed: { late: number; since: number };
}

/**
 *   same      in the seal, and the ledger says the same now
 *   partly    the same as far as it can still be compared
 *   changed   the ledger says something else now
 *   gone      the ledger has no such row now
 *   unproven  the line handed over is not in the seal, or is not theirs
 */
export type LineState = "same" | "partly" | "changed" | "gone" | "unproven";

export interface MyCheck {
  lines: number;
  count: Record<LineState, number>;
  /** Lines the seal says are theirs and that were not handed over. */
  missing: number;
  /** Their lines, newest moon first. */
  rows: Array<{ moon: string; row: string; day: string; token: string; amount: string; came: boolean; state: LineState }>;
  /** For each moon, the seal to look for on Hypha and where, or null when no agreement is known to carry it. */
  seals: Array<{ moon: string; onHypha: { ref: string; moon: string; seal: string } | null }>;
  /** Nothing they could be shown has changed, and every line of theirs was there to look at. */
  ok: boolean;
}

/** One line against the ledger's row as it stands now. */
async function againstLedger(line: MyLine, was: SealedRow): Promise<LineState> {
  const now = line.now;
  if (!now) return "gone";
  const sides = (s: readonly Side[]) => [...s].sort().join();
  const same =
    line.restSame && was.token === now.token && was.amount === now.amount && was.day === now.at.slice(0, 10) && sides(now.sides) === sides(line.mine.map((m) => m.side));
  if (!same) return "changed";
  if (line.rowSalt === null) return "partly";
  return was.row === (await rowCode(line.rowSalt, now)) ? "same" : "changed";
}

/** The seal an agreement on Hypha should carry for this moon, worked out from header to header, or null when the chain does not hold. */
async function sealOnHypha(m: MyMoon): Promise<MyCheck["seals"][number]["onHypha"]> {
  if (!m.onHypha || !Array.isArray(m.onHypha.chain)) return null;
  let seal = m.seal;
  let moon = m.moon;
  for (const text of m.onHypha.chain) {
    const h = readHeader(text);
    if (h?.previous !== seal) return null;
    seal = await sealOf(text);
    moon = h.moon;
  }
  return moon === m.onHypha.moon ? { ref: m.onHypha.ref, moon, seal } : null;
}

/**
 * Every line handed to a member, checked in their own browser: that it is in the seal and written with their code,
 * that none of theirs is missing, and that the ledger still says the same.
 */
export async function checkMine(mine: Pick<MyLines, "moons">): Promise<MyCheck> {
  const out: MyCheck = { lines: 0, count: { same: 0, partly: 0, changed: 0, gone: 0, unproven: 0 }, missing: 0, rows: [], seals: [], ok: false };
  for (const m of mine.moons) {
    const seen = new Set<number>();
    let all = 0;
    for (const line of m.lines) {
      out.lines += 1;
      const row = readLine(line.line);
      let theirs = !!row && line.mine.length > 0 && (await checkRow(m.header, m.seal, line));
      for (const s of line.mine) theirs &&= row![s.side] === (await accountCode(s.salt, m.account, s.n, s.of));
      const state: LineState = theirs ? await againstLedger(line, row!) : "unproven";
      out.count[state] += 1;
      if (!theirs) continue;
      for (const s of line.mine) {
        seen.add(s.n);
        all = Math.max(all, s.of);
      }
      out.rows.push({ moon: m.moon, row: row!.row, day: row!.day, token: row!.token, amount: row!.amount, came: line.mine.some((s) => s.side === "to"), state });
    }
    for (let n = 1; n <= all; n++) if (!seen.has(n)) out.missing += 1;
    out.seals.push({ moon: m.moon, onHypha: await sealOnHypha(m) });
  }
  out.ok = out.lines > 0 && !out.missing && !out.count.changed && !out.count.gone && !out.count.unproven;
  return out;
}

/** Said in the file itself, so it can be checked by somebody who has nothing else. */
export const ABOUT_FILE: readonly string[] = [
  "These are a village's ledger rows up to the moment in the header, closed with one seal.",
  "A member's account is written as a code, and it is another code on every row, so nothing here says which rows are one person's. The village's own accounts start with sys: and name no one.",
  "Amounts and days are plain. Somebody who already knows of one payment can find that row, and no other row through it.",
  "Each row is [salt, line]. A line holds, in order: row code, day, from, to, token, amount in the token's smallest unit, key code.",
  "Leaf: sha256 of the word leaf, the salt and the line, with a line break between each.",
  "Root: join neighbours two by two, sha256 of the word node, the left one and the right one, with a line break between each. One left over goes up as it is. Stop at one.",
  "Seal: sha256 of the header exactly as written. The header names the root and the seal before it.",
  "Compare the seal with the one in the village's agreement on Hypha. If they are the same, these rows are as they were the day it was published.",
  "It does not show that a row was right when it was written, or who a code is.",
];
