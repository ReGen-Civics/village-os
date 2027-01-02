/**
 * THE runOnce LEDGER'S ONE DOOR (server/index.ts `runOnce`): a one-shot data fixup runs, then its id is recorded in
 * the `data-migrations` document so it never runs again.
 *
 * WHY THE WRITE IS SERIALISED AND READS THE LEDGER AS IT STANDS (the coordinator, 7 Dec 2026). Several fixups run side
 * by side after the port is bound (`void runOnce(...)`, 0298's reason). Each used to write back the list it read
 * BEFORE its work, plus its own id. The document is replaced wholesale, so the last one to finish dropped every id the
 * others had recorded meanwhile, and those fixups ran again on every boot: the joining-words backfill logged its
 * counts on every boot from 1.4.45. Now each id is added to the list as it stands at the moment of writing, one write
 * at a time, so no write can drop another's id.
 *
 * WHY THE LEDGER IS READ HERE, BEFORE THE FIRST FIXUP (28 Dec 2026). `get()` answers from a cache, and an empty cache
 * looks like a village where nothing ever ran. Two fixups run at boot before `initStores` fills the caches, so they ran
 * on every boot, and the first one's write replaced the whole record with its own id, which made every later fixup run
 * again too. No fixup depends on the order of the boot now: the first call for a ledger reads it, and every other waits.
 *
 * A failure logs and boot carries on, as before; its id is not recorded, so it runs again next boot. A ledger that
 * cannot be read runs nothing, and the next fixup tries the read again. A second call with an id already running waits
 * for that run rather than starting the fixup again.
 */
export interface RunOnceLedger {
  /** Fill the cache `get()` answers from. */
  load(): Promise<unknown>;
  get(): { applied?: string[] };
  put(doc: { applied: string[] }): Promise<unknown>;
}

const writes = new WeakMap<RunOnceLedger, Promise<void>>();
const running = new WeakMap<RunOnceLedger, Map<string, Promise<void>>>();
const reads = new WeakMap<RunOnceLedger, Promise<unknown>>();

/** The ledger's one read, shared by every fixup of this process. A failed read is forgotten, so it is tried again. */
function readOnce(ledger: RunOnceLedger): Promise<unknown> {
  const begun = reads.get(ledger);
  if (begun) return begun;
  const read = ledger.load().catch((e) => {
    reads.delete(ledger);
    throw e;
  });
  reads.set(ledger, read);
  return read;
}

export function runOnceIn(
  ledger: RunOnceLedger,
  id: string,
  fn: () => void | Promise<void>,
  log: Pick<Console, "log" | "error"> = console,
): Promise<void> {
  const inFlight = running.get(ledger) ?? new Map<string, Promise<void>>();
  running.set(ledger, inFlight);
  const already = inFlight.get(id);
  if (already) return already;
  const run = runAndRecord(ledger, id, fn, log).finally(() => inFlight.delete(id));
  inFlight.set(id, run);
  return run;
}

async function runAndRecord(ledger: RunOnceLedger, id: string, fn: () => void | Promise<void>, log: Pick<Console, "log" | "error">): Promise<void> {
  try {
    await readOnce(ledger);
    if ((ledger.get().applied ?? []).includes(id)) return;
    await fn();
    const write = (writes.get(ledger) ?? Promise.resolve()).then(async () => {
      const now = ledger.get().applied ?? [];
      if (!now.includes(id)) await ledger.put({ applied: [...now, id] });
    });
    // The chain carries on past a failed write; this caller still hears its own failure.
    writes.set(
      ledger,
      write.catch(() => undefined),
    );
    await write;
    log.log(`[MIGRATION] applied ${id}`);
  } catch (e) {
    log.error(`[MIGRATION] ${id} failed (continuing)`, e);
  }
}
