/**
 * EVERY ADMIN HEARS THAT THE SERVER'S EMERGENCY PASSWORD WAS USED: `POST /api/admin/bootstrap` once a village has a
 * founder (server/routes/authRecovery.ts, `mayClaim`).
 *
 * The lead, asked on 29 December 2026 "May the village show the two new notices, for crowdpool offers and the emergency
 * password?", with "admins see a notice each time it's used" beside it: "Yes, both".
 *
 * WHY. The founder at that address gets a letter, but only where the village sends email, and the record is read by no
 * screen. The founder concerned is an admin too, so they are told like everybody else.
 *
 * IN THE BELL ONLY: `emailCadenceFor` (server/lib/notify.ts) sends no email for a kind it does not name. One notice for
 * each admin and each use. A notice that cannot be written never holds back the link, which exists by then.
 */
import type { NotifyInput } from "./notify";

export async function tellAdminsOfEmergencyClaim(
  deps: { members(): Promise<ReadonlyArray<{ id: unknown; role?: unknown }>>; notify(input: NotifyInput): Promise<unknown> },
  /** The founder account the link is for. Passed as the notice's actor, so that erasing the account finds its name here. */
  account: { id: string; name: string },
  at: number = Date.now(),
): Promise<void> {
  try {
    for (const admin of await deps.members()) {
      if (admin.role !== "admin" && admin.role !== "founder") continue;
      await deps.notify({
        userId: String(admin.id),
        type: "emergency_password",
        title: "The server's emergency password was used",
        body: `It made a link that sets the password of the founder account of ${account.name}. If nobody who runs the server did this, that account needs a new password, and ADMIN_PASSWORD has to change where the village is hosted.`,
        link: "/admin",
        actorUserId: account.id,
        dedupeKey: `emergency-password:${at}:${admin.id}`,
        words: { key: "alert.emergencyPasswordUsed", params: { name: account.name } },
      });
    }
  } catch (e) {
    console.error("[bootstrap] could not tell the admins that the emergency password was used", e);
  }
}
