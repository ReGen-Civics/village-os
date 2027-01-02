/**
 * RUNNING THE SEASON TURN BY HAND: the sweep in ./seasonTurn, run at once by an act that may have been the last thing a
 * role was waiting for.
 *
 * The seasons route, the doors a holder aligns through and the seat application route are separate modules registered
 * from server/index.ts, so the last of them hands its sweep to this list and the others call it, the way the scheduler's
 * `registerJob` keeps its jobs. A failure is logged and never fails the act: the hourly job runs the same sweep.
 *
 * Its own file, importing nothing, so a door can run the sweep without carrying everything the sweep reads.
 */
const onSaved: Array<() => Promise<unknown>> = [];

export function whenSeasonsSaved(fn: () => Promise<unknown>): void {
  onSaved.push(fn);
}

export async function seasonSaved(): Promise<void> {
  for (const fn of onSaved) {
    try {
      await fn();
    } catch (e: any) {
      console.error("[season-turn] the sweep after a season save failed:", e?.message ?? e);
    }
  }
}

/** The longest an align waits for the sweep before it answers anyway. */
export const START_NOW_MS = 5_000;

/**
 * THE LAST AGREEMENT STARTS THE ROLE, and the answer waits for it. A village can ask for up to three agreements before a
 * role starts (./roleStartAgreements), each aligned with through its own door, and any of them can come last. Only the
 * confidentiality door ran the sweep, and it answered while the sweep was still running: the profile read itself again
 * at once, found no role yet, and said so until a reload. After the other two the role waited for the hour.
 *
 * A slow sweep is left to finish on its own, with the hourly job still behind it.
 */
export async function startWaitingRoles(withinMs = START_NOW_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    seasonSaved(),
    new Promise<void>((done) => {
      timer = setTimeout(done, withinMs);
    }),
  ]);
  clearTimeout(timer);
}
