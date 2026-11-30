/**
 * THE INVESTOR GATE, SERVER SIDE (the lead, 27 Nov 2026; the contract is shared/investorInterest.ts,
 * the SQL server/repos/investorAccess.ts and migration 0440).
 *
 *   GET  /api/investor/access     whether this reader sees the whole investor page, what the village
 *                                 already holds about them for the form, and their newest request
 *   GET  /api/investor/page       the page itself for a reader let in: its spec and default words
 *                                 (server/lib/investorJourney.ts) and its labels in the reader's language
 *                                 (server/lib/investorPageWords.ts); 403 for anybody else
 *   GET  /api/admin/page-specs/kept   the specs only the server holds, for Admin, Pages (an administrator)
 *   POST /api/investor/interest   { name, email, whatsapp?, link?, ...answers, consent, website? }
 *
 * And two things server/index.ts asks of it:
 *
 *   - `allowed(req)`: the investor summary, the packet request and the investor page's own words in
 *     the content store (`INVESTOR_SECTION`, and its translation) are refused to anybody it says no to.
 *   - `decided(row, status, actor)`: the submissions desk's status route tells it when an interest
 *     answer is accepted or moved on to declined, and access follows the decision.
 *
 * A VILLAGE TURNS IT ON. The dial `investors.gate` (shared/gameVariables.ts) is off by default, and
 * off, every reader is let in and the investor page is the public page it always was.
 *
 * WHO IS LET IN. An administrator always (the page has to be edited). Otherwise a row in
 * `investor_access` for the signed-in account, or for the visitor's address when the entrance proved
 * it (its code, or Google). An address somebody only typed is never let in: matching a typed address
 * to a person is the hole the membership desk closed, and it stays closed here.
 *
 * EMAIL. One: the team's alert for a new answer, to the investor inbox, which is the alert every
 * investor form already sends (`/api/forms/submit`). Nothing is sent to the person who asked.
 */
import { APPLICANT_DOOR_PREFIXES, applicantDoorGuard } from "../lib/applicantDoorGuard";
import type { Express, Request } from "express";
import type { Pool } from "mysql2/promise";
import { cleanLink, cleanWhatsapp, LINK_MAX } from "../../shared/entrance";
import { CONSENT_MAX, cleanAnswers, contactProblem, INVESTOR_INTEREST_FORM, INVESTOR_PAGE_ID, type InvestorAccessState, type InvestorIdentity } from "../../shared/investorInterest";
import { ipBucket } from "../../shared/openProposals";
import { pageSectionKey } from "../../shared/pageContent/types";
import { keptPageSpecs } from "../../shared/pageContent";
import { INVESTOR_JOURNEY } from "../lib/investorJourney";
import { investorWordsFor } from "../lib/investorPageWords";
import { noSharedCache, readerLocale } from "../lib/contentTranslationRead";
import { emailKeyOf } from "../../shared/comms/address";
import { cookieValue, readEntry } from "../lib/entrance";
import { entryLook } from "../repos/portalEntries";
import { latestVerifiedEntry } from "../repos/portalVisitors";
import { accessKeyOf, grantAccess, hasAccess, listAccess, repointAccess, revokeAccess, revokeAccessByKey, revokeAccessOpenedBy, type AccessHolder } from "../repos/investorAccess";
import { recordEvent } from "../lib/events";

export interface InvestorAccessDeps {
  getPool(): Pool;
  /** The dial `investors.gate`: whether this village keeps the investor page for the readers it accepts. */
  gateOn(): boolean;
  /** The secret the entry cookie is signed under (the entrance's). */
  secret: string;
  now?: () => number;
  authedUser(req: Request): Promise<any | null>;
  isAdmin(req: Request): Promise<boolean>;
  clientIp(req: Request): string;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  /** The submissions table: one INSERT for a new answer, and the rows to find this reader's newest. */
  submissions: { insert(entry: any): Promise<unknown>; all(): any[] };
  /** The team's alert for a new answer, the one every investor form already sends. Never rejects. */
  alert(entry: any): void;
  /** The one capability gate (server/index.ts `guardCapability`). Answers the refusal itself and returns false. */
  guardCapability(req: Request, res: any, cap: "intake.moderate"): Promise<boolean>;
  /** A member's name, for a key on an account. Null when there is nobody by that id. */
  nameOf(userId: string): Promise<string | null>;
}

/** The refusal a reader without access gets from the summary and the packet. */
export const INVESTOR_ONLY = { error: "investor_only", message: "This part of the investor page opens once the team has read your interest form." };

/** The investor page's own words in the content store (shared/pageContent/journeys.ts, `INVESTOR_JOURNEY`). */
export const INVESTOR_SECTION = pageSectionKey({ id: INVESTOR_PAGE_ID });

/** Answers a visitor may send in an hour from one connection. */
const PER_HOUR = 5;

export interface InvestorAccess {
  allowed(req: Request): Promise<boolean>;
  /** Access after a status change on the desk: true let in, false taken back, null nothing to do or nobody to let in. */
  decided(row: any, status: string, actorId: string | null): Promise<{ letIn: boolean | null; holder: InvestorIdentity | null } | null>;
  /** An answer was deleted on the desk: the key its acceptance opened closes with it. True when one closed. */
  answerDeleted(row: any): Promise<boolean>;
}

/** Who accepting this answer lets in: their account, or the address the entrance proved. Null for nobody. */
function holderOfAnswer(row: any): AccessHolder | null {
  if (!row) return null;
  if (row.userId) return { kind: "account", userId: String(row.userId) };
  if (row.data?.identity === "visitor" && typeof row.data?.provenEmail === "string") return { kind: "visitor", emailKey: row.data.provenEmail };
  return null;
}

const sameHolder = (a: AccessHolder | null, b: AccessHolder) => !!a && accessKeyOf(a) === accessKeyOf(b);

export function register(app: Express, deps: InvestorAccessDeps): InvestorAccess {
  // The applicant doors' one guard, on this module's own admin prefix, before any route (server/lib/applicantDoorGuard.ts).
  app.use([...APPLICANT_DOOR_PREFIXES.investorAccess], applicantDoorGuard({ getPool: () => deps.getPool(), authedUser: deps.authedUser }));
  const { guardCapability } = deps;
  const now = deps.now ?? (() => Date.now());
  const pool = () => deps.getPool();

  /** Who is reading: the account, and the visitor behind this device's entry cookie. */
  async function readerOf(req: Request) {
    const user = await deps.authedUser(req).catch(() => null);
    const id = readEntry(deps.secret, cookieValue(req), now());
    const e = id ? await entryLook(pool(), id).catch(() => null) : null;
    const visitor = e && !e.isTest ? { emailKey: e.emailKey, email: e.email, name: e.name, proven: e.verified } : null;
    return { user, visitor };
  }

  const holdersOf = (r: Awaited<ReturnType<typeof readerOf>>): AccessHolder[] => {
    const out: AccessHolder[] = [];
    if (r.user?.id) out.push({ kind: "account", userId: String(r.user.id) });
    if (r.visitor?.proven) out.push({ kind: "visitor", emailKey: r.visitor.emailKey });
    return out;
  };

  async function allowed(req: Request): Promise<boolean> {
    if (!deps.gateOn()) return true;
    if (await deps.isAdmin(req).catch(() => false)) return true;
    const holders = holdersOf(await readerOf(req));
    return holders.length ? hasAccess(pool(), holders) : false;
  }

  /** The newest answer this reader sent: by account, or by the visitor's proven address. */
  function newestRequest(r: Awaited<ReturnType<typeof readerOf>>) {
    const userId = r.user?.id ? String(r.user.id) : "";
    const proven = r.visitor?.proven ? r.visitor.emailKey : "";
    const mine = deps
      .submissions.all()
      .filter((s) => s.type === INVESTOR_INTEREST_FORM && ((userId && String(s.userId ?? "") === userId) || (proven && s.data?.provenEmail === proven)))
      .sort((a, b) => Date.parse(String(b.submittedAt)) - Date.parse(String(a.submittedAt)));
    return mine[0] ? { sentAt: new Date(mine[0].submittedAt).toISOString(), status: String(mine[0].status ?? "new") } : null;
  }

  app.get("/api/investor/access", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const r = await readerOf(req);
    const access = await allowed(req);
    let prefill: InvestorAccessState["prefill"] = { name: "", email: "", whatsapp: "", link: "", locked: false };
    if (r.user?.email) {
      prefill = { name: String(r.user.name ?? ""), email: String(r.user.email), whatsapp: "", link: "", locked: true };
    } else if (r.visitor?.proven) {
      const v = await latestVerifiedEntry(pool(), r.visitor.emailKey).catch(() => null);
      prefill = { name: v?.name ?? r.visitor.name, email: v?.email ?? r.visitor.email, whatsapp: v?.whatsapp ?? "", link: v?.link ?? "", locked: true };
    } else if (r.visitor) {
      // Typed at the entrance and not proven yet: filled in, still the person's to change.
      prefill = { name: r.visitor.name, email: r.visitor.email, whatsapp: "", link: "", locked: false };
    }
    const state: InvestorAccessState = { access, prefill, request: newestRequest(r) };
    res.json(state);
  });

  app.get("/api/investor/page", async (req, res) => {
    noSharedCache(res);
    if (!(await allowed(req))) return res.status(403).json(INVESTOR_ONLY);
    res.json({ spec: INVESTOR_JOURNEY, words: investorWordsFor(readerLocale(req)) });
  });

  app.get("/api/admin/page-specs/kept", async (req, res) => {
    if (!(await deps.isAdmin(req).catch(() => false))) return res.status(401).json({ error: "auth_required" });
    res.json({ specs: keptPageSpecs() });
  });

  app.post("/api/investor/interest", async (req, res) => {
    if (await deps.overLimit(`investor-interest:${ipBucket(deps.clientIp(req))}`, PER_HOUR, 60 * 60 * 1000)) {
      return res.status(429).json({ error: "slow_down", message: "Too many forms from this connection. Please try again in an hour." });
    }
    const b = (req.body ?? {}) as Record<string, unknown>;
    // A field no person sees: a bot fills it. Thank it, keep nothing.
    if (typeof b.website === "string" && b.website.trim()) return res.json({ ok: true });
    const r = await readerOf(req);
    const identity: InvestorIdentity = r.user?.id ? "account" : r.visitor?.proven ? "visitor" : "unverified";
    // What the village already holds wins over what was typed.
    const name = identity === "account" ? String(r.user.name ?? "") : identity === "visitor" ? r.visitor!.name : typeof b.name === "string" ? b.name.replace(/\s+/g, " ").trim() : "";
    const email = identity === "account" ? String(r.user.email ?? "") : identity === "visitor" ? r.visitor!.email : typeof b.email === "string" ? b.email.trim() : "";
    const problem = contactProblem(name, email);
    if (problem) return res.status(400).json({ error: "invalid", field: problem, message: problem === "name" ? "Tell us your name." : "That email address does not look right." });
    const whatsapp = cleanWhatsapp(b.whatsapp);
    if (whatsapp === false) return res.status(400).json({ error: "invalid", field: "whatsapp", message: "That WhatsApp number does not look right. Digits, spaces and a leading + are fine." });
    const link = cleanLink(b.link);
    if (link === false) return res.status(400).json({ error: "invalid", field: "link", message: "That link does not look right. Paste a web address or a handle such as @yourname." });
    const consent = typeof b.consent === "string" ? b.consent.trim().slice(0, CONSENT_MAX) : "";
    const entry: any = {
      id: `${now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: INVESTOR_INTEREST_FORM,
      status: "new",
      rewarded: false,
      submittedAt: new Date(now()).toISOString(),
      data: {
        name,
        email,
        ...(whatsapp ? { whatsapp } : {}),
        ...(link ? { link: link.slice(0, LINK_MAX) } : {}),
        ...cleanAnswers(b),
        // Decided here, never by the form: who accepting this answer would let in.
        identity,
        ...(identity === "visitor" ? { provenEmail: emailKeyOf(r.visitor!.emailKey) } : {}),
        // The words the person read under the form, kept with what they agreed to.
        consentWords: consent,
      },
    };
    if (identity === "account") {
      entry.userId = String(r.user.id);
      entry.userName = String(r.user.name ?? "");
    }
    await deps.submissions.insert(entry);
    deps.alert(entry);
    res.json({ ok: true, id: entry.id });
  });

  /*
   * ACCEPTING ONLY UNLOCKS THE PAGE (the lead, 27 Nov 2026: "it just unlocks the investor page, sending a member invite
   * would only come if they make an investment"). This writes one `investor_access` row, or removes it, and nothing
   * else: no invitation, no account, no email, no notice. An invitation to join is a separate act, later, when an
   * investment is made.
   */
  async function decided(row: any, status: string, actorId: string | null) {
    if (!row || row.type !== INVESTOR_INTEREST_FORM) return null;
    const holder = holderOfAnswer(row);
    const named: InvestorIdentity | null = holder ? (holder.kind === "account" ? "account" : "visitor") : null;
    if (!holder) return { letIn: null, holder: null };
    if (status === "accepted") {
      await grantAccess(pool(), holder, String(row.id), actorId, new Date(now()));
      return { letIn: true, holder: named };
    }
    if (status === "declined") return { letIn: (await revokeAccess(pool(), holder)) ? false : null, holder: named };
    return { letIn: null, holder: named };
  }

  /*
   * WHO HOLDS A KEY, READ FROM THE KEYS (Rye, 30 Nov 2026). The Stage used to read the holders off the accepted answers,
   * which cannot see a key whose answer is gone. Admin-only, as the answers it sits beside are.
   */
  app.get("/api/admin/investor-access", async (req, res) => {
    noSharedCache(res);
    if (!(await deps.isAdmin(req).catch(() => false))) return res.status(401).json({ error: "auth_required" });
    const keys = await listAccess(pool());
    const named = await Promise.all(keys.map(async (k) => ({ ...k, name: k.userId ? await deps.nameOf(k.userId).catch(() => null) : null })));
    res.json({ keys: named });
  });

  /*
   * CLOSE ONE KEY, by its name. The holder of letting in (`intake.moderate`) holds closing too. Nothing is sent to the
   * person: they find the page closed on their next visit, as when the desk moves their answer to no.
   */
  app.delete("/api/admin/investor-access/:key", async (req, res) => {
    if (!(await guardCapability(req, res, "intake.moderate"))) return; // the same holder as letting in
    const key = String(req.params.key ?? "");
    if (!(await revokeAccessByKey(pool(), key))) return res.status(404).json({ error: "not_found", message: "Nobody holds that key now." });
    const actor = await deps.authedUser(req).catch(() => null);
    void recordEvent(pool(), {
      kind: "audit",
      text: `investor:key-closed:${key}`,
      actorUserId: actor?.id ? String(actor.id) : null,
      entityType: "investor_access",
      entityRef: key,
      audience: "admin",
    });
    res.json({ ok: true, closed: key });
  });

  /*
   * DELETING ONE ANSWER NEVER SHUTS OUT SOMEONE ANOTHER ANSWER LET IN (the coordinator, 30 Nov 2026). The key keeps the
   * first answer that opened it (`grantAccess`), so when that answer goes and another accepted answer still names the
   * same person, the key stays and now names that answer. Only when no accepted answer is left does the key close.
   */
  async function answerDeleted(row: any): Promise<boolean> {
    if (!row || row.type !== INVESTOR_INTEREST_FORM) return false;
    const holder = holderOfAnswer(row);
    const still = holder
      ? deps.submissions.all().find(
          (s) => s && String(s.id) !== String(row.id) && s.type === INVESTOR_INTEREST_FORM && s.status === "accepted" && sameHolder(holderOfAnswer(s), holder),
        )
      : null;
    if (still) {
      await repointAccess(pool(), String(row.id), String(still.id));
      return false;
    }
    return revokeAccessOpenedBy(pool(), String(row.id));
  }

  return { allowed, decided, answerDeleted };
}
