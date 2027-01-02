/**
 * THE SEALED BOOKS, the village's side: writing a finished moon down, reading it
 * back against the ledger as it stands now, and handing a member their own lines.
 *
 * How a seal is made and checked is in shared/hyphaSeal.ts, which a browser runs
 * too. What is decided here:
 *
 *   WHEN. Only after a person, or a vote, closed the moon. The job closes none.
 *   It writes down what that moon's end already settled, and moves no value.
 *
 *   WHICH ROWS. Every ledger row from before the moon's end that no earlier seal
 *   holds. A row that reached the ledger late is in the next seal, with its own
 *   date, so no row is ever left out and none is sealed twice.
 *
 *   NAMES. A member's account is a code, new every moon. The village's own
 *   accounts are plain. Posting keys often hold a member's id, so they are codes
 *   as well, and their salts are never handed to anybody.
 *
 *   SOMEBODY WHO LEFT. Their salts are deleted (`forgetHyphaBooksFor`). The file
 *   has none of them in it, so it does not change and its seal still holds. Their
 *   rows are still compared with the ledger, all but the key, and the code is held
 *   to be one and the same account throughout.
 */
import { randomBytes, randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import {
  ABOUT_FILE,
  NO_SEAL_BEFORE,
  SEAL_FORMAT,
  accountCode,
  checkFile,
  headerText,
  keyCode,
  leavesOf,
  lineOf,
  pathsFor,
  readLine,
  rootOf,
  sealOf,
  sealWords,
  type MyMoon,
  type SealProblem,
  type SealedFile,
} from "../../../shared/hyphaSeal";
import * as repo from "../../repos/hyphaBooks";
import { gratitudeCyclesRepo } from "../../repos/gratitude";
import { withNamedLock } from "../../repos/namedLock";
import { memberAccount } from "../ledger";
import { isTombstone } from "../oauthAccounts";
import { stringVar } from "../variables";
import { inTransaction } from "./bridge";

export const sealOn = (): boolean => stringVar("hypha.seal") === "on";

const MEMBER = memberAccount("");
const salt = () => randomBytes(16).toString("hex");
const isoSecond = (seconds: number) => new Date(seconds * 1000).toISOString();

/** Plain only when it is one of the village's own and could not hold anybody's id. */
const namesNobody = (account: string): boolean => /^sys:[a-z]+(-[a-z]+)*$/.test(account);

export interface Sealed {
  id: string;
  moon: string;
  seal: string;
  rows: number;
  /** Rows dated before the moon this seal closes began, which reached the ledger after the last seal. */
  late: number;
}

/** One moon, written down and closed, in one transaction. */
async function sealMoon(pool: Pool, moon: { id: string; until: number }, before: repo.SealRow | null): Promise<Sealed> {
  return inTransaction(pool, async (conn) => {
    const rows = await repo.unsealedBefore(conn, moon.until);
    const accounts = Array.from(new Set(rows.flatMap((r) => [r.from, r.to]))).filter((a) => !namesNobody(a));
    const memberIds = accounts.filter((a) => a.startsWith(MEMBER)).map((a) => a.slice(MEMBER.length));
    const here = new Set((await repo.membersHeld(conn, memberIds)).filter((u) => !isTombstone(u)).map((u) => memberAccount(u.id)));
    // Somebody who already left gets a code like anybody, and nothing that says it was theirs is kept.
    const left = (account: string) => account.startsWith(MEMBER) && !here.has(account);

    const codes = new Map<string, { account: string; code: string; salt: string }>();
    for (const account of accounts) {
      const s = salt();
      codes.set(account, { account, code: await accountCode(s, account), salt: s });
    }
    const written = (account: string) => codes.get(account)?.code ?? account;

    const frozen: repo.FrozenRow[] = [];
    for (const r of rows) {
      const keySalt = salt();
      const line = lineOf({ id: r.id, at: isoSecond(r.seconds), from: written(r.from), to: written(r.to), token: r.token, amount: r.amount, key: await keyCode(keySalt, r.key) });
      frozen.push({ place: frozen.length, ledgerId: r.id, line, salt: salt(), leaf: "", keySalt: left(r.from) || left(r.to) ? null : keySalt });
    }
    const leaves = await leavesOf(frozen.map((f) => [f.salt, f.line]));
    frozen.forEach((f, i) => { f.leaf = leaves[i]; });

    const previous = before?.seal ?? NO_SEAL_BEFORE;
    const header = headerText({ moon: moon.id, until: new Date(moon.until).toISOString(), rows: rows.length, root: await rootOf(leaves), previous });
    const seal = await sealOf(header);
    const id = `seal-${randomUUID()}`;
    await repo.insertSeal(conn, { id, moon: moon.id, until: moon.until, rows: rows.length, header, seal, previous });
    await repo.insertFrozen(conn, id, frozen);
    await repo.insertCodes(conn, id, Array.from(codes.values()).filter((c) => !left(c.account)));
    return { id, moon: moon.id, seal, rows: rows.length, late: before ? rows.filter((r) => r.seconds * 1000 < before.until).length : 0 };
  });
}

/** Every moon somebody closed that is not sealed yet, oldest first. A second run beside this one does nothing. */
export async function sealFinishedMoons(pool: Pool, now: Date = new Date()): Promise<Sealed[]> {
  const run = await withNamedLock(pool, "hypha-seal", async () => {
    const done = await repo.allSeals(pool);
    let last: repo.SealRow | null = done[done.length - 1] ?? null;
    const closed = (await gratitudeCyclesRepo(pool).all())
      .filter((c) => c.status === "closed")
      .map((c) => ({ id: c.id, until: new Date(c.endsAt).getTime() }))
      // A moon closed out of order has its rows in a later seal already.
      .filter((c) => c.until <= now.getTime() && (!last || c.until > last.until))
      .sort((a, b) => a.until - b.until);
    const out: Sealed[] = [];
    for (const moon of closed) {
      const made = await sealMoon(pool, moon, last);
      out.push(made);
      last = await repo.sealById(pool, made.id);
    }
    return out;
  });
  return run.ran ? run.value : [];
}

// ── The file ────────────────────────────────────────────────────────────────

const fileOf = (s: repo.SealRow, rows: readonly repo.FrozenRow[]): SealedFile => ({
  format: SEAL_FORMAT,
  about: [...ABOUT_FILE],
  header: s.header,
  seal: s.seal,
  rows: rows.map((r) => [r.salt, r.line]),
});

export async function sealedFile(pool: Pool, id: string): Promise<SealedFile | null> {
  const s = await repo.sealById(pool, id);
  return s ? fileOf(s, await repo.frozenRows(pool, s.id)) : null;
}

// ── Reading it back ─────────────────────────────────────────────────────────

export interface MoonCheck {
  id: string;
  moon: string;
  /** What is wrong with the frozen file itself. */
  file: SealProblem[];
  /** Ledger rows that no longer say what was sealed, and ones that are gone. */
  changed: string[];
  missing: string[];
}

export interface BooksCheck {
  ok: boolean;
  moons: MoonCheck[];
  /** Rows dated before the last sealed moon ended that no seal holds. They go into the next one. */
  waiting: number;
}

/** What one sealed row no longer shares with the ledger row it was made from. */
async function sameAsLedger(
  frozen: repo.FrozenRow,
  now: repo.BooksLedgerRow,
  codes: { of: ReadonlyMap<string, string>; inUse: ReadonlySet<string> },
  seen: { code: Map<string, string>; account: Map<string, string> },
): Promise<boolean> {
  const was = readLine(frozen.line);
  if (!was) return false;
  const sameAccount = (code: string, account: string): boolean => {
    if (namesNobody(account)) return code === account;
    const known = codes.of.get(account);
    if (known) return known === code;
    // No salt: somebody who left. Their code must still stand for one account, and that account for one code.
    if (codes.inUse.has(code)) return false;
    if (!seen.code.has(code) && !seen.account.has(account)) {
      seen.code.set(code, account);
      seen.account.set(account, code);
    }
    return seen.code.get(code) === account && seen.account.get(account) === code && /^[0-9a-f]{32}$/.test(code);
  };
  return (
    was.id === now.id &&
    was.at === isoSecond(now.seconds) &&
    was.token === now.token &&
    was.amount === now.amount &&
    sameAccount(was.from, now.from) &&
    sameAccount(was.to, now.to) &&
    (frozen.keySalt === null || was.key === (await keyCode(frozen.keySalt, now.key)))
  );
}

/** Every seal against its own file, against the one before it, and against the ledger as it stands now. */
export async function checkBooks(pool: Pool): Promise<BooksCheck> {
  const seals = await repo.allSeals(pool);
  const moons: MoonCheck[] = [];
  let previous = NO_SEAL_BEFORE;
  for (const s of seals) {
    const frozen = await repo.frozenRows(pool, s.id);
    const got = await checkFile(fileOf(s, frozen));
    const file = [...got.problems];
    if (got.header && (got.header.previous !== previous || got.header.moon !== s.moon)) file.push("chain-broken");
    previous = s.seal;
    const live = new Map((await repo.ledgerRowsOfSeal(pool, s.id)).map((r) => [r.id, r]));
    const of = await repo.codesOfSeal(pool, s.id);
    const codes = { of, inUse: new Set(of.values()) };
    const seen = { code: new Map<string, string>(), account: new Map<string, string>() };
    const changed: string[] = [];
    const missing: string[] = [];
    for (const f of frozen) {
      const now = live.get(f.ledgerId);
      if (!now) missing.push(f.ledgerId);
      else if (!(await sameAsLedger(f, now, codes, seen))) changed.push(f.ledgerId);
    }
    moons.push({ id: s.id, moon: s.moon, file, changed, missing });
  }
  const last = seals[seals.length - 1];
  const waiting = last ? (await repo.unsealedBefore(pool, last.until)).length : 0;
  return { ok: moons.every((m) => !m.file.length && !m.changed.length && !m.missing.length), moons, waiting };
}

// ── A member's own ──────────────────────────────────────────────────────────

/** The newest moons a member is handed at once. Older ones stay in the file. */
const MOONS_AT_ONCE = 24;

export const sealedMoonsOf = async (pool: Pool, userId: string): Promise<number> => (await repo.codesOfAccount(pool, memberAccount(userId))).length;

/** Their lines, each with its way up to the seal, and the salts that show which code is theirs. Nobody else's. */
export async function myLines(pool: Pool, userId: string): Promise<MyMoon[]> {
  const account = memberAccount(userId);
  const out: MyMoon[] = [];
  for (const mine of await repo.codesOfAccount(pool, account, MOONS_AT_ONCE)) {
    const s = await repo.sealById(pool, mine.sealId);
    if (!s) continue;
    const rows = await repo.frozenRows(pool, s.id);
    const places = rows.flatMap((r, i) => {
      const line = readLine(r.line);
      return line && (line.from === mine.code || line.to === mine.code) ? [i] : [];
    });
    const paths = await pathsFor(rows.map((r) => r.leaf), places);
    out.push({
      moon: s.moon,
      header: s.header,
      seal: s.seal,
      publishedRef: s.publishedRef,
      account,
      codeSalt: mine.salt,
      lines: places.map((place, i) => ({ salt: rows[place].salt, line: rows[place].line, path: paths[i] })),
    });
  }
  return out;
}

/** For their own download: which code was theirs in each sealed moon. */
export async function exportHyphaBooks(pool: Pool, userId: string): Promise<unknown[]> {
  return (await repo.codesOfAccount(pool, memberAccount(userId))).map((c) => ({ moon: c.moon, code: c.code, salt: c.salt }));
}

/** When a member leaves. Their codes can no longer be tied to them, and every seal still holds. */
export const forgetHyphaBooksFor = (pool: Pool, userId: string): Promise<void> => repo.forgetCodesOf(pool, memberAccount(userId));

// ── Hypha ───────────────────────────────────────────────────────────────────

/** Seals no agreement on Hypha is known to carry, oldest first, with the line to put in its text. */
export async function sealsToPublish(pool: Pool): Promise<Array<{ id: string; moon: string; seal: string; words: string }>> {
  return (await repo.allSeals(pool)).filter((s) => !s.publishedRef).map((s) => ({ id: s.id, moon: s.moon, seal: s.seal, words: sealWords(s.moon, s.seal) }));
}

/**
 * The newest seal alone is enough for a record's text: it names every one before it. Null when it is already there
 * or there is none.
 */
export async function sealLineForRecord(pool: Pool): Promise<string | null> {
  const seals = await repo.allSeals(pool);
  const last = seals[seals.length - 1];
  return last && !last.publishedRef ? sealWords(last.moon, last.seal) : null;
}
