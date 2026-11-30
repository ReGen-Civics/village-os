/**
 * WHO ASKED TO READ THE INVESTOR PAGE, AND WHO HOLDS A KEY (design STAGE.md 2.7), from the answers the forms desk
 * already reads (`GET /api/admin/submissions?type=investor-interest`). Pure.
 *
 * Nobody is scored, ranked or counted: the groups keep the order people asked in, oldest first.
 *
 * WHO HOLDS A KEY is the server's own test (`decided`, server/routes/investorAccess.ts): an accepted answer whose
 * sender had an account, or an address the entrance proved. An answer from an address nobody proved lets nobody in,
 * so it is never offered "Let them in". The keys themselves are read too (`GET /api/admin/investor-access`, Rye's
 * yes of 30 Nov 2026), so a key whose answer is gone is shown and can be closed; when that read is not there, the
 * holders are read from the accepted answers and the page says so.
 */

export const INVESTOR_INTEREST = "investor-interest";

export interface InterestRow {
  id: string;
  type?: string;
  status?: string;
  submittedAt?: string;
  userId?: string | null;
  userName?: string | null;
  data?: { name?: unknown; email?: unknown; identity?: unknown; provenEmail?: unknown; [k: string]: unknown } | null;
}

export type Reached = "account" | "proven" | "unproven";

export interface Interest {
  id: string;
  name: string;
  firstName: string;
  reached: Reached;
  asked: string;
  status: string;
  /** Their answers, in their own words: every field they filled beyond their name and contact. */
  answers: [string, string][];
  /** Who accepting this answer lets in, as `account:<id>` or `visitor:<address>`; null for nobody. */
  holder: string | null;
}

/** One key to the investor page, as `GET /api/admin/investor-access` sends it. */
export interface AccessKeyRow {
  key: string;
  kind: "account" | "visitor";
  userId: string | null;
  emailKey: string | null;
  submissionId: string | null;
  grantedAt: string;
  name: string | null;
}

/** The person a key lets in, in the same words as `Interest.holder`. */
export const keyHolder = (k: AccessKeyRow): string => (k.kind === "account" ? `account:${k.userId ?? ""}` : `visitor:${k.emailKey ?? ""}`);

const holderOf = (row: InterestRow): string | null =>
  row.userId ? `account:${row.userId}` : namesAHolder(row) ? `visitor:${String(row.data?.provenEmail)}` : null;

/** Whether accepting this answer lets a person in: the same test the server applies. */
export function namesAHolder(row: InterestRow): boolean {
  if (row.userId) return true;
  return row.data?.identity === "visitor" && typeof row.data?.provenEmail === "string" && row.data.provenEmail !== "";
}

const reachedOf = (row: InterestRow): Reached => (row.userId ? "account" : namesAHolder(row) ? "proven" : "unproven");

/** Fields that say who the person is or how the form was kept, never their answers. */
const NOT_ANSWERS = new Set(["name", "email", "identity", "provenEmail", "consentWords", "website", "userId", "userName"]);

export function interestOf(row: InterestRow): Interest {
  const name = String(row.userName || row.data?.name || "").trim() || String(row.data?.email ?? "");
  const answers = Object.entries(row.data ?? {})
    .filter(([k, v]) => !NOT_ANSWERS.has(k) && v !== null && v !== undefined && String(v).trim() !== "")
    .map(([k, v]) => [k.replace(/[-_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(), Array.isArray(v) ? v.join(", ") : String(v)] as [string, string]);
  return { id: row.id, name, firstName: name.split(/\s+/)[0] || name, reached: reachedOf(row), asked: String(row.submittedAt ?? ""), status: String(row.status ?? "new"), answers, holder: holderOf(row) };
}

export interface InvestorGroups {
  /** Waiting for an answer: anything not accepted or declined. */
  asking: Interest[];
  /** Accepted, and naming a person the server lets in. */
  holding: Interest[];
  /** Accepted from an address nobody proved: the yes stands and opens the page to nobody. */
  acceptedNobody: Interest[];
  /** Answered no. */
  declined: Interest[];
  /** Accepted and naming a person, whose key has since been closed (only when the keys were read). */
  keyClosed: Interest[];
  /** Keys no accepted answer names, such as one whose answer was deleted (only when the keys were read). */
  keysAlone: AccessKeyRow[];
  /** Whether the holders were read from the keys themselves. */
  fromKeys: boolean;
}

/** The groups. With `keys` (the keys read from the server), holding means holding a key now. */
export function investorGroups(rows: readonly InterestRow[], keys: readonly AccessKeyRow[] | null = null): InvestorGroups {
  const ordered = rows
    .filter((r) => r && r.type === INVESTOR_INTEREST)
    .slice()
    .sort((a, b) => String(a.submittedAt ?? "").localeCompare(String(b.submittedAt ?? "")));
  const g: InvestorGroups = { asking: [], holding: [], acceptedNobody: [], declined: [], keyClosed: [], keysAlone: [], fromKeys: keys !== null };
  const open = keys ? new Set(keys.map(keyHolder)) : null;
  const named = new Set<string>();
  for (const row of ordered) {
    const one = interestOf(row);
    if (one.status === "accepted" && one.holder) {
      named.add(one.holder);
      (open === null || open.has(one.holder) ? g.holding : g.keyClosed).push(one);
    } else if (one.status === "accepted") g.acceptedNobody.push(one);
    else if (one.status === "declined") g.declined.push(one);
    else g.asking.push(one);
  }
  if (keys) g.keysAlone = keys.filter((k) => !named.has(keyHolder(k)));
  return g;
}
