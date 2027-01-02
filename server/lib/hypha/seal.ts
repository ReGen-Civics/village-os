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
 *   NAMES. A member's account is a code, new on every row, and a row holds its day
 *   and no hour, so the file never says which rows are one person's. The village's
 *   own accounts are plain. Posting keys often hold a member's id, so they are codes
 *   as well, and their salts are never handed to anybody.
 *
 *   SOMEBODY WHO LEFT. Their salts are deleted (`forgetHyphaBooksFor`). The file
 *   has none of them in it, so it does not change and its seal still holds. Their
 *   rows are still compared with the ledger, all but the key, and have to stand on
 *   an account of somebody who left.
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
  rowCode,
  sealOf,
  sealWords,
  type MyLines,
  type MyMoon,
  type RowWords,
  type SealProblem,
  type SealedFile,
  type Side,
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
const dayOf = (seconds: number) => isoSecond(seconds).slice(0, 10);
const wordsOf = (r: repo.BooksLedgerRow): RowWords => ({ id: r.id, at: isoSecond(r.seconds), source: r.source, description: r.description });
const SIDES: readonly Side[] = ["from", "to"];
const memberIdsIn = (accounts: Iterable<string>): string[] => Array.from(new Set(accounts)).filter((a) => a.startsWith(MEMBER)).map((a) => a.slice(MEMBER.length));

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
    const here = new Set((await repo.membersHeld(conn, memberIdsIn(rows.flatMap((r) => [r.from, r.to])))).filter((u) => !isTombstone(u)).map((u) => memberAccount(u.id)));
    // Somebody who already left gets codes like anybody, and nothing that says they were theirs is kept.
    const left = (account: string) => account.startsWith(MEMBER) && !here.has(account);

    const lines = new Map<string, number>();
    for (const r of rows) for (const side of SIDES) if (!namesNobody(r[side])) lines.set(r[side], (lines.get(r[side]) ?? 0) + 1);
    const given = new Map<string, number>();
    const made: Array<{ line: string; rowSalt: string; keySalt: string | null; ledgerId: string; order: string; sides: Array<Omit<repo.SideRow, "place">> }> = [];
    for (const r of rows) {
      const [rowSalt, keySalt] = [salt(), salt()];
      const sides: Array<Omit<repo.SideRow, "place">> = [];
      const written = async (side: Side): Promise<string> => {
        const account = r[side];
        if (namesNobody(account)) return account;
        const n = (given.get(account) ?? 0) + 1;
        given.set(account, n);
        const one = { side, account, n, of: lines.get(account)!, salt: salt() };
        if (!left(account)) sides.push(one);
        return accountCode(one.salt, account, one.n, one.of);
      };
      const row = await rowCode(rowSalt, wordsOf(r));
      const line = lineOf({ row, day: dayOf(r.seconds), from: await written("from"), to: await written("to"), token: r.token, amount: r.amount, key: await keyCode(keySalt, r.key, r.ref) });
      made.push({ line, rowSalt, keySalt: left(r.from) || left(r.to) ? null : keySalt, ledgerId: r.id, order: `${dayOf(r.seconds)} ${row}`, sides });
    }
    // Inside a day the order says nothing: it is the codes' own.
    made.sort((a, b) => (a.order < b.order ? -1 : 1));
    const frozen: repo.FrozenRow[] = made.map((m, place) => ({ place, ledgerId: m.ledgerId, line: m.line, salt: salt(), leaf: "", rowSalt: m.rowSalt, keySalt: m.keySalt }));
    const leaves = await leavesOf(frozen.map((f) => [f.salt, f.line]));
    frozen.forEach((f, i) => { f.leaf = leaves[i]; });

    const previous = before?.seal ?? NO_SEAL_BEFORE;
    const header = headerText({ moon: moon.id, until: new Date(moon.until).toISOString(), rows: rows.length, root: await rootOf(leaves), previous });
    const seal = await sealOf(header);
    const id = `seal-${randomUUID()}`;
    await repo.insertSeal(conn, { id, moon: moon.id, until: moon.until, rows: rows.length, header, seal, previous });
    await repo.insertFrozen(conn, id, frozen);
    await repo.insertSides(conn, id, made.flatMap((m, place) => m.sides.map((side) => ({ ...side, place }))));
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

/** Whose each side of a seal was, by place and side, and who of the accounts on its rows now is still here. */
interface Whose {
  sides: ReadonlyMap<string, repo.SideRow>;
  here: ReadonlySet<string>;
}
const at = (place: number, side: Side) => `${place}:${side}`;

/** Whether one side of a sealed row stands on the account it was sealed with. */
async function sameAccount(code: string, account: string, one: repo.SideRow | undefined, here: ReadonlySet<string>): Promise<boolean> {
  if (one) return one.account === account && code === (await accountCode(one.salt, one.account, one.n, one.of));
  if (namesNobody(account)) return code === account;
  // No salt: it was somebody who has left, so it has to be one of theirs still.
  return account.startsWith(MEMBER) && !here.has(account) && /^[0-9a-f]{32}$/.test(code);
}

/** Whether the parts only the village can open are what they were: the two accounts, the posting's key and what it refers to. */
async function restSame(frozen: repo.FrozenRow, now: repo.BooksLedgerRow, whose: Whose, skip: ReadonlySet<Side> = new Set()): Promise<boolean> {
  const was = readLine(frozen.line);
  if (!was) return false;
  for (const side of SIDES) {
    if (!skip.has(side) && !(await sameAccount(was[side], now[side], whose.sides.get(at(frozen.place, side)), whose.here))) return false;
  }
  return frozen.keySalt === null || was.key === (await keyCode(frozen.keySalt, now.key, now.ref));
}

/** Whether one sealed row still says what the ledger row it was made from says. */
async function sameAsLedger(frozen: repo.FrozenRow, now: repo.BooksLedgerRow, whose: Whose): Promise<boolean> {
  const was = readLine(frozen.line);
  return (
    !!was &&
    was.day === dayOf(now.seconds) &&
    was.token === now.token &&
    was.amount === now.amount &&
    (frozen.rowSalt === null || was.row === (await rowCode(frozen.rowSalt, wordsOf(now)))) &&
    (await restSame(frozen, now, whose))
  );
}

async function whoseIn(pool: Pool, sealId: string, live: Iterable<repo.BooksLedgerRow>): Promise<Whose> {
  const sides = new Map((await repo.sidesOfSeal(pool, sealId)).map((one) => [at(one.place, one.side), one]));
  const accounts = Array.from(live).flatMap((r) => [r.from, r.to]);
  const here = (await repo.membersNow(pool, memberIdsIn(accounts))).filter((u) => !isTombstone(u)).map((u) => memberAccount(u.id));
  return { sides, here: new Set(here) };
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
    const whose = await whoseIn(pool, s.id, live.values());
    const changed: string[] = [];
    const missing: string[] = [];
    for (const f of frozen) {
      const now = live.get(f.ledgerId);
      if (!now) missing.push(f.ledgerId);
      else if (!(await sameAsLedger(f, now, whose))) changed.push(f.ledgerId);
    }
    moons.push({ id: s.id, moon: s.moon, file, changed, missing });
  }
  const last = seals[seals.length - 1];
  const waiting = last ? (await repo.unsealedBefore(pool, last.until)).length : 0;
  return { ok: moons.every((m) => !m.file.length && !m.changed.length && !m.missing.length), moons, waiting };
}

// ── A member's own ──────────────────────────────────────────────────────────

/** The newest moons a member is handed at once. How many older ones there are is said with them. */
const MOONS_AT_ONCE = 24;

export const sealedMoonsOf = async (pool: Pool, userId: string): Promise<number> => (await repo.sealsOfAccount(pool, memberAccount(userId))).length;

/**
 * Their lines, each with its way up to the seal, the salts that show it is theirs, and the ledger's row as it stands
 * now. Nobody else's: the other account on a row and the posting's key are compared here, and only the answer goes.
 */
export async function myLines(pool: Pool, userId: string): Promise<MyLines> {
  const account = memberAccount(userId);
  const all = await repo.allSeals(pool);
  const theirs = await repo.sealsOfAccount(pool, account);
  const moons: MyMoon[] = [];
  for (const s of theirs.slice(0, MOONS_AT_ONCE)) {
    const rows = await repo.frozenRows(pool, s.id);
    const live = new Map((await repo.ledgerRowsOfSeal(pool, s.id)).map((r) => [r.id, r]));
    const whose = await whoseIn(pool, s.id, live.values());
    const mine = new Map<number, repo.SideRow[]>();
    for (const one of await repo.sidesOfSeal(pool, s.id, account)) mine.set(one.place, [...(mine.get(one.place) ?? []), one]);
    const held = rows.flatMap((row, i) => (mine.has(row.place) ? [{ row, i, sides: mine.get(row.place)! }] : []));
    const paths = await pathsFor(rows.map((r) => r.leaf), held.map((h) => h.i));
    const lines: MyMoon["lines"] = [];
    for (const [k, h] of Array.from(held.entries())) {
      const now = live.get(h.row.ledgerId);
      lines.push({
        salt: h.row.salt,
        line: h.row.line,
        path: paths[k],
        mine: h.sides.map(({ side, salt: theirSalt, n, of }) => ({ side, salt: theirSalt, n, of })),
        rowSalt: h.row.rowSalt,
        now: now ? { ...wordsOf(now), token: now.token, amount: now.amount, sides: SIDES.filter((side) => now[side] === account) } : null,
        restSame: !!now && (await restSame(h.row, now, whose, new Set(h.sides.map((one) => one.side)))),
      });
    }
    // The first agreement from this seal on. Each header on the way names the seal before it.
    const from = all.findIndex((x) => x.id === s.id);
    const carried = all.findIndex((x, i) => i >= from && !!x.publishedRef);
    const onHypha = carried < 0 ? null : { ref: all[carried].publishedRef!, moon: all[carried].moon, chain: all.slice(from + 1, carried + 1).map((x) => x.header) };
    moons.push({ moon: s.moon, header: s.header, seal: s.seal, onHypha, account, lines });
  }
  const has = new Set(theirs.map((s) => s.id));
  const last = all[all.length - 1];
  return {
    moons,
    without: all.filter((s) => !has.has(s.id)).map((s) => s.moon).reverse(),
    older: Math.max(0, theirs.length - MOONS_AT_ONCE),
    unsealed: last ? await repo.unsealedOfAccount(pool, account, last.until) : { late: 0, since: 0 },
  };
}

/** For their own download: each sealed line of theirs, and what shows that it is theirs. */
export const exportHyphaBooks = (pool: Pool, userId: string): Promise<unknown[]> => repo.exportSidesOf(pool, memberAccount(userId));

/** When a member leaves. Their codes can no longer be tied to them, and every seal still holds. */
export const forgetHyphaBooksFor = (pool: Pool, userId: string): Promise<void> => repo.forgetCodesOf(pool, memberAccount(userId), userId);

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
