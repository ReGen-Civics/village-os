/**
 * WHERE A ROW ON THE FIRE OPENS (design/FIRE.md 2.3, `fireDoorOf`): the page the waiting thing is decided on, one press,
 * never bare `/admin` (HALL D2: five kinds opened the bare admin from Home's list, which lands on the grounds in the
 * garden and on Home outside it, with the thing nowhere in sight).
 *
 * The review list's own `decideAt` is kept wherever it names a page. Only the bare `/admin` is replaced, by the Admin
 * tab that holds that queue today. shared/reviewInbox.ts keeps its doors, so Home with the garden off is unchanged.
 *
 * Pure: no React, no data.
 */
import type { InboxItem } from "@shared/reviewInbox";
import type { InboxSource } from "@shared/reviewInboxSources";

/**
 * The page a queue is worked on, for the queues whose `decideAt` is the bare `/admin`. Each is a tab that reads the
 * same route the review list reads for that queue:
 *   feedback   the Feedback tab (`GET /api/admin/feedback`), which in the garden opens the Fire's board of Fixes &
 *              features (place.ts `serves`, view `fixes`) and outside it the old tab, so one door lands on both
 *   assistant  the assistant's drafts (`GET /api/admin/drafts`, DraftQueueTab)
 *   letter     Players, where the letters an agent drafted are read and sent (LetterDraftsPanel inside AgentsPanel)
 *   suggestion no Admin page reads members' suggested edits (`GET /api/admin/suggestions/queue` has no caller), so the
 *              row opens the whole review list, where it is listed with its words
 */
export const BARE_ADMIN_DOOR: Partial<Record<InboxSource, string>> = {
  feedback: "/admin?tab=feedback",
  assistant: "/admin?tab=drafts",
  letter: "/admin?tab=players&agent=letters",
  suggestion: "/admin/review",
};

/** The whole review list: where any row is listed, and the door a row falls back to. */
export const WHOLE_LIST = "/admin/review";

const isBareAdmin = (at: string): boolean => {
  const [path, query = ""] = at.split("#")[0].split("?");
  return path === "/admin" && !new URLSearchParams(query).get("tab") && !new URLSearchParams(query).get("place");
};

/** The address a row opens. Same-site only: anything that is not a path inside this site opens the whole list. */
export function fireDoorOf(item: Pick<InboxItem, "source" | "decideAt" | "code">): string {
  const at = typeof item.decideAt === "string" ? item.decideAt : "";
  if (!at.startsWith("/") || at.startsWith("//")) return WHOLE_LIST;
  if (isBareAdmin(at)) return BARE_ADMIN_DOOR[item.source] ?? WHOLE_LIST;
  // A connector change opens its own page already searched for its code (InboxRow's `doorOf`, the same rule).
  if (item.source === "connector" && item.code) return `${at}${at.includes("?") ? "&" : "?"}find=${encodeURIComponent(item.code)}`;
  return at;
}

/** Whether an address is drawn inside Admin (`/admin?...`), so it opens through Admin's own address handling. */
export function opensInAdmin(address: string): boolean {
  const path = address.split(/[?#]/)[0];
  return path === "/admin";
}
