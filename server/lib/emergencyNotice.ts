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
 * WHAT IT SAYS is what the claim did. It can open an account that was a founder's already, make somebody a founder, or
 * make a new founder account, and the last two are what the others most need to hear. A new account is not named: its
 * name is whatever the caller typed, and could be somebody else's.
 *
 * IN THE BELL ONLY: `emailCadenceFor` (server/lib/notify.ts) sends no email for a kind it does not name. One notice for
 * each admin and each use. A notice that cannot be written never holds back the link, which exists by then.
 */
import type { NotifyInput } from "./notify";

export async function tellAdminsOfEmergencyClaim(
  deps: {
    /** Everybody who can administer the village, by their account or by a circle that opens the admin panel. */
    admins(): Promise<ReadonlyArray<{ id: unknown }>>;
    notify(input: NotifyInput): Promise<unknown>;
  },
  /** The account the link is for. It is the notice's actor, so that erasing the account finds its name here. */
  account: { id: string; name: string; was: "founder" | "member" | "nobody" },
  at: number = Date.now(),
): Promise<void> {
  try {
    for (const admin of await deps.admins()) {
      await deps.notify({
        userId: String(admin.id),
        type: "emergency_password",
        title:
          account.was === "founder"
            ? "The server's emergency password was used"
            : "The server's emergency password made somebody a founder",
        body:
          account.was === "founder"
            ? `It made a link that sets the password of the founder account of ${account.name}. If nobody who runs the server did this, that account needs a new password, and ADMIN_PASSWORD has to change where the village is hosted.`
            : account.was === "member"
              ? `${account.name} is a founder now, and there is a link that sets the password of that account. If nobody who runs the server did this, that account must not stay a founder, and ADMIN_PASSWORD has to change where the village is hosted.`
              : "There is a new founder account, and a link that sets its password. If nobody who runs the server did this, that account must not stay, and ADMIN_PASSWORD has to change where the village is hosted.",
        link: "/admin",
        actorUserId: account.id,
        dedupeKey: `emergency-password:${at}:${admin.id}`,
        words:
          account.was === "founder"
            ? { key: "alert.emergencyPasswordUsed", params: { name: account.name } }
            : account.was === "member"
              ? { key: "alert.emergencyPasswordMadeFounder", params: { name: account.name } }
              : { key: "alert.emergencyPasswordNewFounder", params: {} },
      });
    }
  } catch (e) {
    console.error("[bootstrap] could not tell the admins that the emergency password was used", e);
  }
}
