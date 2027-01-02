/**
 * THE LETTERS SCREEN, over HTTP (role journey L13). An admin's, and the welcoming role's.
 *
 *   GET  /api/admin/letter-drafts              the drafted letters waiting, with where each would go
 *   PUT  /api/admin/letter-drafts/:id          a person edits the subject and the words
 *   POST /api/admin/letter-drafts/:id/send     a person sends it, through the village's mail door
 *   POST /api/admin/letter-drafts/:id/discard  a person throws it away
 *
 * THE LETTERS TO APPLICANTS: the connector drafts a first reply or a decision letter, each naming
 * its application (`parseLetter`, shared/agentProposals.ts). So a person holding the role that welcomes people (Rye,
 * 29 Nov 2026: "full ability to ... send replies"; server/lib/onboardingRole.ts) reads, edits, sends and discards the
 * letters that name an application, beside the admins. A letter naming none stays an admin's. Never an agent.
 *
 * One more since 25 Dec 2026: a reply to somebody who sent a form (`sub-`). It is handled only by a person who could write
 * to that sender themselves (shared/formLetter.ts), so it is no road around who opens a form.
 *
 * SENDING IS A PERSON'S ACT. The connector drafts into the queue and has no tool
 * for any route here; these paths are on the always-a-person list
 * (shared/agentAdmin.ts), so they cannot be reached through `admin_request`
 * even if an admin lists them. A send goes through the same post office as
 * every other mail, and an address on the suppression list gets nothing: the
 * person is told, and the letter stays waiting until they discard it.
 */
import { APPLICANT_DOOR_PREFIXES, applicantDoorGuard } from "../lib/applicantDoorGuard";
import type { Express } from "express";
import type { AppDeps } from "../lib/appDeps";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { recordEvent } from "../lib/events";
import { recipientFor } from "../lib/letterRecipient";
import { isSuppressed } from "../lib/comms/suppressions";
import { editWaitingLetter, listAllWaitingLetters, proposalById, resolveProposal, type StoredProposal } from "../repos/agentProposals";
import { plainLetterHtml } from "../lib/letterHtml";
import { SEND_WORDS, letterTitle, parseLetterEdit, splitLetterTitle } from "../../shared/agentProposals";
import { kindOfRef } from "../../shared/applicationReview";
import { formLetterKey, formLetterNonce, isFormRef } from "../../shared/formLetter";
import { formIdOf } from "../../shared/gateInbound";
import { answersFormsWith, formToWriteTo, recordFormLetter } from "../lib/formLetter";
import { welcomesPeople, welcomesPeopleToRead } from "../lib/onboardingRole";
import { isApplicant, type ReviewDeps } from "../lib/applicationReview";
import { stampFirstReply } from "../lib/applicationReview";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "isAdmin" | "overLimit" | "members" | "guardCapability"> & {
  postEmail: (email: OutgoingEmail) => Promise<PostResult>;
  escapeHtml: (s: string) => string;
};

const WENT: ReadonlySet<PostResult["status"]> = new Set<PostResult["status"]>(["sending", "sent", "delivered", "duplicate"]);

export function register(app: Express, deps: Deps): void {
  // Applicants' data and decisions: no agent account, and no write through the connector (server/lib/applicantDoorGuard.ts).
  app.use([...APPLICANT_DOOR_PREFIXES.letterDrafts], applicantDoorGuard(deps));
  const { authedUser, getPool, isAdmin, overLimit, members, postEmail, escapeHtml } = deps;

  const formWriter = { getPool, isAdmin, answersForms: answersFormsWith(deps.guardCapability) };

  /** A letter that names an application, which the welcoming role may handle (`kindOfRef`: op- or sa-). */
  const toAnApplicant = (p: Pick<StoredProposal, "applicationRef">): boolean => !!p.applicationRef && kindOfRef(p.applicationRef) !== null;

  /**
   * The admin, or a person holding the welcoming role (`all: false`, applicants' letters only), or null after
   * answering 401.
   */
  async function admin(req: any, res: any, read = false): Promise<{ user: any; all: boolean } | null> {
    const all = await isAdmin(req);
    const user = await authedUser(req);
    // A read admits the holder's own agent through the connector (the lead, 30 Nov 2026: "yes" to "every person's own
    // agent reads what that person may read"); an edit, a send or a discard never does, and an agent ACCOUNT is refused
    // before this by the applicant door (applicantDoorGuard).
    const welcomes = read ? welcomesPeopleToRead(getPool(), user) : welcomesPeople(req, getPool(), user);
    if (!user || (!all && !(await welcomes))) {
      res.status(401).json({ error: "auth_required" });
      return null;
    }
    return { user, all };
  }

  /**
   * Whether this reader may handle this letter. One to somebody who sent a form asks the one rule for that
   * (shared/formLetter.ts), of an admin too; any other is an admin's, or the welcoming role's where it names an application.
   */
  const handles = async (req: any, who: { user: any; all: boolean }, p: StoredProposal): Promise<boolean> =>
    isFormRef(p.applicationRef) ? !!(await formToWriteTo(formWriter, req, who.user, String(p.applicationRef))) : who.all || (await mayHandle(p, String(who.user.id)));

  /** The waiting letter by id, when this reader may handle it; a letter they may not reads as missing. */
  const waitingLetter = async (req: any, who: { user: any; all: boolean }): Promise<StoredProposal | null> => {
    const p = await proposalById(getPool(), String(req.params.id ?? ""));
    return p && p.kind === "letter" && p.status === "waiting" && (await handles(req, who, p)) ? p : null;
  };

  /**
   * A letter the welcoming role may handle: one that names an application, and never the reader's own (review of
   * train 154, blocker 2): every other step of the process refuses a person their own application, and so do these.
   */
  const mayHandle = async (p: Pick<StoredProposal, "applicationRef">, readerId: string): Promise<boolean> => {
    if (!toAnApplicant(p)) return false;
    const own = await isApplicant({ getPool, members } as unknown as ReviewDeps, String(p.applicationRef), readerId).catch(() => true);
    return !own;
  };

  app.get("/api/admin/letter-drafts", async (req, res) => {
    const who = await admin(req, res, true);
    if (!who) return;
    const pool = getPool();
    const all = await listAllWaitingLetters(pool);
    const letters: typeof all = [];
    for (const l of all) if (await handles(req, who, l)) letters.push(l);
    const out = [];
    for (const l of letters) {
      const to = l.applicationRef ? await recipientFor(pool, members, l.applicationRef) : null;
      const { kind, subject } = splitLetterTitle(l.title);
      out.push({
        id: l.id,
        kind,
        subject,
        body: l.body ?? "",
        applicationRef: l.applicationRef,
        createdAt: l.createdAt,
        to: to ? { email: to.email, name: to.name } : null,
        suppressed: to ? await isSuppressed(pool, to.email) : false,
      });
    }
    res.set("Cache-Control", "no-store").json({ letters: out });
  });

  app.put("/api/admin/letter-drafts/:id", async (req, res) => {
    const who = await admin(req, res);
    if (!who) return;
    const edit = parseLetterEdit(req.body);
    if (!edit.ok) return res.status(400).json({ error: "bad_request", message: edit.error });
    const p = await waitingLetter(req, who);
    if (!p) return res.status(404).json({ error: "not_found" });
    const { kind } = splitLetterTitle(p.title);
    if (!(await editWaitingLetter(getPool(), p.id, letterTitle(kind, edit.subject), edit.text))) return res.status(409).json({ error: "not_waiting" });
    res.json({ success: true, message: SEND_WORDS.edited });
  });

  app.post("/api/admin/letter-drafts/:id/send", async (req, res) => {
    const who = await admin(req, res);
    if (!who) return;
    const { user } = who;
    if (await overLimit(`letter-send:${String(user.id)}`, 30, 10 * 60_000)) return res.status(429).json({ error: "too_many" });
    const pool = getPool();
    const p = await waitingLetter(req, who);
    if (!p || !p.applicationRef) return res.status(404).json({ error: "not_found" });
    const formId = formIdOf(p.applicationRef);
    const to = await recipientFor(pool, members, p.applicationRef);
    if (!to) return res.status(409).json({ error: "no_address", message: SEND_WORDS.noAddress });
    // The suppression list is asked here, for every kind of address, because the letter goes out as a reply to the applicant.
    if (await isSuppressed(pool, to.email)) return res.status(409).json({ error: "suppressed", message: SEND_WORDS.suppressed });
    const { kind, subject } = splitLetterTitle(p.title);
    const text = p.body ?? "";
    const firstName = to.name ? to.name.trim().split(/\s+/)[0] : "";
    const sent = await postEmail({
      // A letter to a form's sender is filed under the form, where its card and its story look for it.
      idempotencyKey: formId ? formLetterKey(formId, formLetterNonce(p.id)) : `letter-draft:${p.id}`,
      kind: "essential",
      origin: formId ? "form.personal" : "role.letter",
      to: { email: to.email, ...(firstName ? { name: firstName } : {}), ...(to.userId ? { userId: to.userId } : {}) },
      subject,
      html: plainLetterHtml(text), // every address a link (server/lib/letterHtml.ts)
      text,
    });
    if (!WENT.has(sent.status)) return res.status(503).json({ error: "not_sent", message: SEND_WORDS.notSent });
    await resolveProposal(pool, p.id, "sent", String(user.id));
    // A FIRST REPLY SENT FROM LETTERS IS THE FIRST REPLY (the lead, 30 Nov 2026): the review records it, with the person
    // who sent it, so the path stops asking for a reply that already went. Its own letter is this one: nothing more goes.
    if (kind === "first_reply" && kindOfRef(p.applicationRef) === "open") {
      await stampFirstReply({ getPool, now: () => new Date() }, p.applicationRef, String(user.id)).catch((e) => console.warn("[letters] the first reply was sent and not recorded for %s", p.applicationRef, e));
    }
    if (formId) await recordFormLetter(pool, formId, p.id, String(user.id)).catch((e) => console.warn("[letters] a letter to a form's sender was sent and not recorded for %s", p.applicationRef, e));
    await recordEvent(pool, {
      kind: "letter_sent",
      text: formId ? "A drafted letter to somebody who sent a form was sent by a person." : "A drafted letter to an applicant was sent by a person.",
      actorUserId: String(user.id),
      actorKind: "human",
      entityType: formId ? "submission" : "application",
      entityRef: formId ?? p.applicationRef,
      audience: "admin",
    });
    res.json({ success: true, message: SEND_WORDS.sent });
  });

  app.post("/api/admin/letter-drafts/:id/discard", async (req, res) => {
    const who = await admin(req, res);
    if (!who) return;
    const p = await waitingLetter(req, who);
    if (!p) return res.status(404).json({ error: "not_found" });
    if (!(await resolveProposal(getPool(), p.id, "dismissed", String(who.user.id)))) return res.status(409).json({ error: "not_waiting" });
    res.json({ success: true });
  });
}
