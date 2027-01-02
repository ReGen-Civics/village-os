/**
 * WHAT WAITS FOR AN ADDRESS TO BE PROVED, AND RUNS WHEN IT IS.
 *
 * Every door that proves the address of an account already here writes it through `usersRepo.update`
 * (server/repos/users.ts), so that one write calls this and no door has to remember to. An account MADE
 * already proved does not pass here: its arrival (server/lib/inviteDoor.ts) reads the proof it was made with.
 *
 * It runs after the row is committed and its connection given back. A failure here is logged and never
 * the person's: their address is confirmed either way. Each job is safe to run twice.
 */
type Job = (userId: string) => Promise<unknown>;
const jobs: Job[] = [];

/** Register what runs once an account's address is proved. Called once, at boot, by the feature that waits. */
export function whenAddressProved(run: Job): void {
  jobs.push(run);
}

/** This account's address was just proved. Never throws. */
export async function addressProved(userId: string): Promise<void> {
  for (const run of jobs) {
    try {
      await run(userId);
    } catch (err) {
      console.warn(`[address] what waited for ${userId}'s address did not finish: ${String((err as Error)?.message ?? err)}`);
    }
  }
}
