/**
 * WHO ASKED TO READ THE INVESTOR PAGE, AND WHO HOLDS A KEY (design STAGE.md 2.7), from the answers the forms desk
 * already reads (`GET /api/admin/submissions?type=investor-interest`). Pure.
 *
 * Nobody is scored, ranked or counted: the groups keep the order people asked in, oldest first.
 *
 * WHO HOLDS A KEY is the server's own test (`decided`, server/routes/investorAccess.ts): an accepted answer whose
 * sender had an account, or an address the entrance proved. An answer from an address nobody proved lets nobody in,
 * so it is never offered "Let them in". Until a read of the keys themselves exists (Q5, held for Rye), this is read
 * from the accepted answers and the page says so.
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
}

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
  return { id: row.id, name, firstName: name.split(/\s+/)[0] || name, reached: reachedOf(row), asked: String(row.submittedAt ?? ""), status: String(row.status ?? "new"), answers };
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
}

export function investorGroups(rows: readonly InterestRow[]): InvestorGroups {
  const ordered = rows
    .filter((r) => r && r.type === INVESTOR_INTEREST)
    .slice()
    .sort((a, b) => String(a.submittedAt ?? "").localeCompare(String(b.submittedAt ?? "")));
  const g: InvestorGroups = { asking: [], holding: [], acceptedNobody: [], declined: [] };
  for (const row of ordered) {
    const one = interestOf(row);
    if (one.status === "accepted") (namesAHolder(row) ? g.holding : g.acceptedNobody).push(one);
    else if (one.status === "declined") g.declined.push(one);
    else g.asking.push(one);
  }
  return g;
}
