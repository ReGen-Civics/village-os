/**
 * ONE AFTER ANOTHER: two calls about the same thing, made at the same moment, run in the order they came.
 *
 * `inTurn(key, run)` runs at once when nothing with that key is under way in this process. Otherwise it waits until every earlier call
 * with the key has ended, whichever way it ended, and then runs. So the later call reads what the earlier one left, and each caller hears
 * the answer of its own run.
 *
 * A village is one process (docs/ARCHITECTURE.md). During a release two of them answer for a moment, and a call in one does not wait for a
 * call in the other: what holds between them is the row locks and the ledger keys, which are the same with a turn or without.
 *
 * `run` must not take the turn it is in: it would wait for itself.
 */
const last = new Map<string, Promise<void>>();

export function inTurn<T>(key: string, run: () => Promise<T>): Promise<T> {
  const before = last.get(key);
  const mine = before ? before.then(run) : run();
  const ended = mine.then(() => undefined, () => undefined);
  last.set(key, ended);
  void ended.then(() => { if (last.get(key) === ended) last.delete(key); });
  return mine;
}

/** How many keys have something under way, for the tests. */
export const turnsHeld = (): number => last.size;

/** One person's answers to one gathering, and their places in its line, given or taken back, a turn each. */
export const answerTurn = <T>(eventId: string, userId: string, run: () => Promise<T>): Promise<T> => inTurn(`answer:${eventId}:${userId}`, run);
