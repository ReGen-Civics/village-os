/**
 * THE ALERT TO EVERY ADMIN, once per admin (S32 ops rider).
 *
 * `notifyAdmins` in server/index.ts is this over the member list and `notify`. It lives here, a file of its own, so that it can be run
 * against the real notifications table (server/notifyFanout.db.test.ts) without booting the server.
 */
import type { NoticeAbout, NotifyInput } from "./notify";

/**
 * One alert to EVERY admin/founder. The shared dedupeKey is suffixed per recipient so "each admin hears it once" and "the event fires once"
 * stay separate concerns.
 *
 * `about.words` rides to each row beside the English; nothing about who is told, the key, the link or the title changes with it.
 */
export async function notifyAdminRows(
  deps: { members: () => Promise<ReadonlyArray<{ id: unknown; role?: unknown }>>; notify: (input: NotifyInput) => Promise<unknown> },
  type: string,
  title: string,
  dedupeKey: string,
  link = "/admin",
  except: readonly string[] = [],
  about: NoticeAbout = {},
): Promise<void> {
  const admins = (await deps.members()).filter((u) => (u.role === "admin" || u.role === "founder") && !except.includes(String(u.id)));
  for (const a of admins) {
    await deps.notify({ userId: a.id as string, type, title, link, dedupeKey: `${dedupeKey}:${a.id}`, actorUserId: about.actorUserId ?? null, ...(about.words ? { words: about.words } : {}) });
  }
}
