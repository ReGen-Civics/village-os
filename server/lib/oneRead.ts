/**
 * ONE ANSWER ASKS EACH QUESTION ONCE.
 *
 * A page that works out the same thing for many rows asks the village-wide part again for every row: who may place
 * people, who holds the final call, what a role is called. The Gate's "who needs you" did that for every open proposal,
 * one after another, and on the live village it took seven and a half seconds for some fifty of them (27 Dec 2026).
 *
 * `oneRead(pool)` is the pool as ONE answer sees it. A SELECT asked before with the same values gets the answer it
 * already has. It is made for one answer and thrown away with it, so nothing is ever served that was read for somebody
 * else, or before this answer began. A read that failed is asked again. Anything that is no plain SELECT goes straight
 * to the pool and empties the memory, so nothing is read past a write.
 */
import type { Pool } from "mysql2/promise";

const PLAIN_SELECT = /^\s*select\b/i;
/** A SELECT that locks, writes somewhere, or answers something new each time. */
const NOT_PLAIN = /\bfor\s+(update|share)\b|\block\s+in\s+share\s+mode\b|\binto\s+(outfile|dumpfile|@)|\b(get_lock|release_lock|sleep|uuid|rand|last_insert_id|found_rows|row_count)\s*\(/i;

/** Every asker gets rows of its own, so one that changes or sorts them changes nobody else's. */
function ownRows(answer: unknown): unknown {
  if (!Array.isArray(answer) || !Array.isArray(answer[0])) return answer;
  const [rows, ...rest] = answer as [unknown[], ...unknown[]];
  return [rows.map((r) => (r && typeof r === "object" && !Array.isArray(r) ? { ...r } : r)), ...rest];
}

/** Keeps the promise, so two who ask at the same moment share one question; forgets it when it fails. */
function remember<T>(known: Map<string, Promise<T>>, key: string, ask: () => Promise<T>): Promise<T> {
  const had = known.get(key);
  if (had) return had;
  const answer = ask();
  known.set(key, answer);
  answer.catch(() => {
    if (known.get(key) === answer) known.delete(key);
  });
  return answer;
}

export function oneRead(pool: Pool): Pool {
  const known = new Map<string, Promise<unknown>>();
  const asker = (verb: "query" | "execute") => (...args: unknown[]): Promise<unknown> => {
    const ask = () => (pool as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[verb](...args);
    const [sql, values] = args;
    if (typeof sql !== "string" || !PLAIN_SELECT.test(sql) || NOT_PLAIN.test(sql)) {
      known.clear();
      return ask();
    }
    return remember(known, JSON.stringify([verb, sql, values ?? null]), ask).then(ownRows);
  };
  const own: Record<string, unknown> = {
    query: asker("query"),
    execute: asker("execute"),
    // Whoever takes a connection may write on it.
    getConnection: () => {
      known.clear();
      return pool.getConnection();
    },
  };
  return new Proxy(pool, {
    get(target, name) {
      if (typeof name === "string" && name in own) return own[name];
      const v = Reflect.get(target, name, target) as unknown;
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
}

/** The same for a question that is no SQL here, such as who holds a power: asked once for each name. */
export function askOnce<T>(ask: (name: string) => Promise<T>): (name: string) => Promise<T> {
  const known = new Map<string, Promise<T>>();
  return (name) => remember(known, name, () => ask(name));
}

/** A few at a time, each answer in its own place. The pool has eight connections, and one page never takes them all. */
export async function fewAtOnce<T, R>(items: readonly T[], atOnce: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const hand = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await work(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, atOnce), items.length) }, hand));
  return out;
}
