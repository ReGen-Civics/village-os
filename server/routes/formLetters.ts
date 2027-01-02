/**
 * WRITING BACK TO SOMEBODY WHO SENT A FORM, over HTTP (shared/formLetter.ts says who may; server/lib/formLetter.ts sends).
 *
 *   GET  /api/admin/submissions/letters      which forms this reader may write to, and the last letter written to each
 *   POST /api/admin/submissions/:id/write    { subject, body, nonce }: one letter, to the address on that form
 *
 * A PERSON'S PRESS, ALWAYS. The applicant doors' guard stands in front of these paths, as of every submissions door: an
 * agent account reads and writes nothing here, and no write through the connector passes. The path is on the
 * always-a-person list too (shared/agentAdmin.ts). An agent drafts into the letters queue instead
 * (`POST /api/agent-proposals/letters`), and a person sends from there. The one other way is the holder's own letters on their
 * quoted yes, through a door of its own that asks the same rule (server/routes/agentApplicantLetters.ts); it opens nothing here.
 *
 * Neither answer carries an address.
 */
import type { Express } from "express";
import { APPLICANT_LETTER_LIMITS, readApplicantLetter } from "../../shared/applicantLetter";
import { FORM_LETTER_WORDS, mayWriteToForm, type FormLettersRead } from "../../shared/formLetter";
import { formRefOf } from "../../shared/gateInbound";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { APPLICANT_DOOR_PREFIXES, applicantDoorGuard } from "../lib/applicantDoorGuard";
import type { AppDeps } from "../lib/appDeps";
import { answersFormsWith, formReplies, formWriterOf, sendFormLetter } from "../lib/formLetter";
import type { TellDeps } from "../lib/applicantUpdates";
import { refuse } from "../lib/refuse";
import { listFormSenders, readInbound } from "../repos/gateInbound";

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "isAdmin" | "overLimit" | "members" | "guardCapability" | "notify" | "projectName" | "deploymentOrigin"> & {
  postEmail(email: OutgoingEmail): Promise<PostResult>;
};

const LETTERS_PER_WINDOW = 20;
const WINDOW_MS = 10 * 60_000;

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, isAdmin, overLimit, members } = deps;
  app.use([...APPLICANT_DOOR_PREFIXES.submissions], applicantDoorGuard({ getPool, authedUser }));
  const writer = { getPool, isAdmin, answersForms: answersFormsWith(deps.guardCapability) };
  const tell: TellDeps = { getPool, members, notify: deps.notify, postEmail: deps.postEmail, projectName: deps.projectName, siteUrl: () => deps.deploymentOrigin() };

  app.get("/api/admin/submissions/letters", async (req, res) => {
    const user = await authedUser(req);
    if (!user || !(await isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    const who = await formWriterOf(writer, req, user);
    const pool = getPool();
    const out: FormLettersRead = {
      mayWrite: (await listFormSenders(pool)).filter((f) => f.hasAddress && mayWriteToForm(who, f)).map((f) => f.id),
      replies: await formReplies(pool, async (id) => (await members.byId(id))?.name ?? null),
    };
    res.set("Cache-Control", "private, no-store").json(out);
  });

  app.post("/api/admin/submissions/:id/write", async (req, res) => {
    const user = await authedUser(req);
    if (!user) return res.status(401).json({ error: "auth_required" });
    if (await overLimit(`form-write:${String(user.id)}`, LETTERS_PER_WINDOW, WINDOW_MS)) return refuse(res, 429, "form.letterTooMany", "That is a lot of letters in a few minutes. Wait a little, then send this one.");
    const form = await readInbound(getPool(), String(req.params.id ?? ""));
    const who = await formWriterOf(writer, req, user);
    // Both powers are asked before the form is looked for, so whoever lacks one learns nothing about which forms exist.
    if (!who.opens || !who.answers) return refuse(res, 403, "form.letterNotAllowed", FORM_LETTER_WORDS.notAllowed);
    if (!form) return refuse(res, 404, "common.notFound", "Not found");
    if (form.userId === who.userId) return refuse(res, 403, "form.letterOwn", FORM_LETTER_WORDS.own);
    if (!mayWriteToForm(who, form)) return refuse(res, 403, "form.letterNotAllowed", FORM_LETTER_WORDS.notAllowed);
    const read = readApplicantLetter(req.body);
    if (!read.ok) {
      if (read.problem === "subject") return refuse(res, 400, "form.letterSubject", "Give the letter a subject, up to {most} characters.", { most: APPLICANT_LETTER_LIMITS.subject });
      if (read.problem === "body") return refuse(res, 400, "form.letterBody", "Write the letter, up to {most} characters.", { most: APPLICANT_LETTER_LIMITS.body });
      return refuse(res, 400, "form.letterUnread", FORM_LETTER_WORDS.nonce);
    }
    const out = await sendFormLetter(tell, form, { id: who.userId, firstName: String(user.name ?? "").trim().split(/\s+/)[0] || null }, read.value);
    if (!out.ok) return refuse(res, 409, "form.letterNoAddress", FORM_LETTER_WORDS.noAddress);
    res.json({ success: true, letter: out.answer, again: out.again, ref: formRefOf(form.id) });
  });
}
