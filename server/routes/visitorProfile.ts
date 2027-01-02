/**
 * A VISITOR'S PROFILE: THE ROUTES (the contract is shared/visitorProfile.ts, the SQL is
 * server/repos/portalVisitors.ts and migration 0434). Registered by server/routes/entrance.ts,
 * which hands over its own code, cookie and list machinery, so a visitor signs back in by exactly
 * the rules the entrance uses.
 *
 *   POST   /api/visitor/sign-in                 { email }   a code to the address, when it has a visitor profile
 *   POST   /api/visitor/sign-in/code            { code }    the code: this device is the visitor again
 *   GET    /api/visitor/me                                  the profile
 *   PATCH  /api/visitor/me                      { name?, whatsapp?, link?, interest?, updates? }
 *   GET    /api/visitor/me/export                           everything kept, as a JSON file
 *   DELETE /api/visitor/me                      { confirm: "DELETE" }
 *   POST   /api/visitor/me/sign-out
 *   POST   /api/visitor/me/applications/:id/withdraw
 *   (edit: in place on the application's own form, /propose-a-role?edit=<ref>, since 8 Dec 2026)
 *   POST   /api/visitor/me/invitation           { note? }   a request for an invitation to full membership
 *   GET    /api/admin/visitors/invitations                  the requests waiting (intake.moderate)
 *   POST   /api/admin/visitors/invitations/promote  { ids }  make each a member (member.superVouch)
 *   POST   /api/admin/visitors/invitations/decline  { ids, words? }  (member.superVouch)
 *
 * WHO IS A VISITOR. The device's entry cookie names an entry; the entry's address must be verified
 * (the code or Google). Nothing here makes an account except a promotion, which is the act of
 * joining, done by somebody the village lets admit members.
 *
 * EMAIL. A sign-in code, and the promotion letter, both through the one mail door. Nothing else.
 */
import { signLink } from "../lib/comms/links";
import crypto from "node:crypto";
import type { Express, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import type { Capability } from "../../shared/capabilities";
import { emailKeyOf } from "../../shared/comms/address";
import { cleanCode, cleanLink, cleanWhatsapp, isInterest, isUpdatesAnswer, LINK_MAX } from "../../shared/entrance";
import { askAgainFrom, DELETE_WORD, INVITE_NOTE_MAX, mayRequestInvite, type InviteRequest, type VisitorProfile } from "../../shared/visitorProfile";
import { ipBucket } from "../../shared/openProposals";
import { cookieValue, endVisit, entryCookieHeader, readCodeStep, signCodeStep, signEntry } from "../lib/entrance";
import { makeSetPasswordToken } from "../lib/memberTokens";
import { commsSink } from "../lib/commsSink";
import { removeFromBrevo, type BrevoDeps } from "../lib/portalSync";
import { isAddressTaken } from "../repos/exactAddress";
import { codesSentTo, deletePortalCodesFor } from "../repos/portalCodes";
import { deletePortalEntriesFor, entryLook, journeysFor, portalEmailsFor, setUpdatesAnswer, viewsFor } from "../repos/portalEntries";
import {
  applicationsAt,
  decideInvite,
  deleteVisitorAt,
  entriesAt,
  latestVerifiedEntry,
  requestInvite,
  updateVisitorDetails,
  visitorAt,
  visitorById,
  waitingRequests,
  withdrawAllWaiting,
  withdrawByApplicant,
  latestUpdatesAnswer } from "../repos/portalVisitors";
import { stampDecided } from "../lib/applicationReview";
import { recordVouch } from "../repos/vouches";
import { welcomeMailWords } from "../../shared/welcomeMailWords";
import { languageForAddress } from "../lib/mailLanguage";
import { lookView, registerVisitorLook } from "./visitorLook";
import { readerLocale } from "../lib/contentTranslationRead";
import { roleNamesInLanguage } from "../lib/roleWords";
import { lookAt } from "../repos/visitorLooks";
import { carryLookToMember } from "../lib/carryVisitorLook";
import { handToProvedVisitor } from "../lib/unprovedAccount";
import { forgetVisitorAddress } from "../lib/forgetVisitorAddress";

/** The cookie that holds a sign-in waiting on its code: the entry the code was sent for, signed, short. */
export const SIGN_IN_COOKIE = "vos_visitor_signin";
const SIGN_IN_MS = 15 * 60 * 1000;
/** Every code that does not fit is answered this long after it was asked, so how long it took says nothing. */
export const WRONG_CODE_MS = 250;
const newEntryId = () => `pe-${crypto.randomBytes(10).toString("hex")}`;

export interface VisitorContext {
  getPool(): Pool;
  secret: string;
  now(): number;
  clientIp(req: Request): string;
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  guardCapability(req: Request, res: Response, cap: Capability): Promise<boolean>;
  authedUser(req: Request): Promise<any | null>;
  secureOf(req: Request): boolean;
  ownEntry(req: Request): string | null;
  mailReady(): boolean;
  sendNewCode(entryId: string, email: string): Promise<boolean>;
  redeemCode(entryId: string, typed: string): Promise<{ ok: true; signedIn: { token: string; user: unknown } | null } | { ok: false; status: number; body: Record<string, unknown> }>;
  listIfYes(entryId: string): Promise<void>;
  brevo: BrevoDeps;
  /** The roles by id, for naming an application's roles. */
  roleNames(): Promise<Map<string, string>>;
  accounts: {
    byEmail(email: string): Promise<any | null>;
    update(id: string, mutate: (m: any) => void): Promise<any | null>;
    add?(member: any): Promise<any>;
    makeHandle?(name: string): Promise<string>;
    /** A new member arrived: the host records the join and greets, as every door in does. Never rejects. */
    joined?(member: any): void;
    /** Ends what an agent holds for the account on both sides of the change, and the audit line (server/lib/unprovedAccount.ts). */
    endReachAround?<T>(userId: string, change: () => Promise<T>): Promise<T>;
    recordAudit?(text: string, userId: string): void;
  };
  /** The promotion letter, through the one mail door. */
  sendEmail(opts: { to: string[]; subject: string; html: string; text?: string; origin?: string }): Promise<{ sent: boolean; reason?: string }>;
  escapeHtml(s: string): string;
  projectName(): string;
  origin(): string;
  /** The uploads volume, for the visitor's photo (server/routes/visitorLook.ts). Absent, the look's routes are not served. */
  uploadsDir?: string;
}

const NOT_A_VISITOR = { error: "visitor_required", message: "Sign in with your email first: we send a code to it." };

export function registerVisitor(app: Express, ctx: VisitorContext): void {
  const pool = () => ctx.getPool();

  /** The verified visitor behind this device, or null. */
  async function visitorOf(req: Request): Promise<{ entryId: string; emailKey: string; email: string } | null> {
    const id = ctx.ownEntry(req);
    if (!id) return null;
    const e = await entryLook(pool(), id);
    if (!e || !e.verified || e.isTest) return null;
    return { entryId: id, emailKey: e.emailKey, email: e.email };
  }

  // The profile they fill out, as a member does: character, photo, bio (server/routes/visitorLook.ts).
  if (ctx.uploadsDir) registerVisitorLook(app, { getPool: ctx.getPool, now: ctx.now, overLimit: ctx.overLimit, uploadsDir: ctx.uploadsDir, visitorOf });

  // ── Signing back in ───────────────────────────────────────────────────────

  app.post("/api/visitor/sign-in", async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
    const key = emailKeyOf(email);
    if (!email || !email.includes("@")) return res.status(400).json({ error: "invalid", message: "That email address does not look right." });
    if (await ctx.overLimit(`visitor-sign-in:${ipBucket(ctx.clientIp(req))}`, 10, 60 * 60 * 1000)) {
      return res.status(429).json({ error: "slow_down", message: "Too many tries from this connection. Try again in an hour." });
    }
    // One answer for everybody, given before any letter is written: its words, its cookie and its time name nobody.
    const [known, sent] = await Promise.all([latestVerifiedEntry(pool(), key), codesSentTo(pool(), key, new Date(ctx.now() - 60 * 60 * 1000))]);
    const entry = ctx.mailReady() && sent < 6 ? known : null;
    res.setHeader("Set-Cookie", `${SIGN_IN_COOKIE}=${encodeURIComponent(signCodeStep(ctx.secret, known?.id ?? newEntryId(), ctx.now(), SIGN_IN_MS))}; Path=/api/visitor; HttpOnly; SameSite=Lax; Max-Age=${SIGN_IN_MS / 1000}${ctx.secureOf(req) ? "; Secure" : ""}`);
    res.json({ ok: true, message: "If this address has a visitor profile here, a 6-digit code is on its way to it." });
    if (entry) await ctx.sendNewCode(entry.id, entry.email).catch((e) => console.error("[visitor] a sign-in code was not sent", e instanceof Error ? e.message : "unknown"));
  });

  app.post("/api/visitor/sign-in/code", async (req, res) => {
    if (await ctx.overLimit(`visitor-sign-in-code:${ipBucket(ctx.clientIp(req))}`, 30, 60 * 60 * 1000)) {
      return res.status(429).json({ error: "slow_down", message: "Too many tries from this connection. Try again in an hour." });
    }
    // The pending sign-in, signed by us for this step alone (server/lib/entrance.ts `signCodeStep`) and for as long as it stands.
    const raw = cookieValue(req, SIGN_IN_COOKIE);
    const entryId = raw ? readCodeStep(ctx.secret, raw, ctx.now()) : null;
    if (!entryId) return res.status(401).json({ error: "sign_in_expired", message: "Ask for a new code: the last one has run out or was for another device." });
    const typed = cleanCode(req.body?.code);
    if (!typed) return res.status(400).json({ error: "invalid", message: "The code is 6 digits." });
    const asked = performance.now();
    const r = await ctx.redeemCode(entryId, typed);
    // One answer again for a code that does not fit, whatever the reason, and after the same wait.
    if (!r.ok) {
      await new Promise((done) => setTimeout(done, Math.max(0, WRONG_CODE_MS - (performance.now() - asked))));
      return res.status(400).json({ error: "wrong_code", message: "That code is not right, or it has run out. Check it, or ask for a new one." });
    }
    res.setHeader("Set-Cookie", [
      entryCookieHeader(signEntry(ctx.secret, entryId, ctx.now()), ctx.secureOf(req)),
      `${SIGN_IN_COOKIE}=; Path=/api/visitor; HttpOnly; SameSite=Lax; Max-Age=0`,
    ]);
    res.json({ ok: true, ...(r.signedIn ?? {}) });
  });

  // ── The profile ───────────────────────────────────────────────────────────

  async function profileOf(v: { emailKey: string }, locale: string | null = null): Promise<VisitorProfile | null> {
    const db = pool();
    const entry = await latestVerifiedEntry(db, v.emailKey);
    if (!entry) return null;
    const { ids, firstSeen, viaGoogle } = await entriesAt(db, v.emailKey);
    const names = await ctx.roleNames().catch(() => new Map<string, string>());
    const apps = await applicationsAt(db, v.emailKey);
    // Each role in the reader's language where the village accepted a translation of its name (the roles Spanish walk, 9 Dec 2026).
    const asked = Array.from(new Set(apps.flatMap((a) => a.roleIds))).filter((id) => names.has(id)).map((id) => ({ id, name: names.get(id)! }));
    const own = await roleNamesInLanguage(db, asked, locale).catch(() => new Map<string, string>());
    const journeys = await journeysFor(db, [v.emailKey]);
    const views = await viewsFor(db, ids, 200);
    const pages = Array.from(views.values())
      .flat()
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, 200)
      .map((w) => ({ path: w.path, at: w.at }));
    const vr = await visitorAt(db, v.emailKey);
    const again = askAgainFrom(vr?.decidedAt ?? null, vr?.inviteStatus ?? null);
    // The keep-in-touch answer: the newest one given at this address.
    const updates = await latestUpdatesAnswer(db, v.emailKey);
    return {
      name: entry.name,
      email: entry.email,
      whatsapp: entry.whatsapp,
      link: entry.link,
      interest: entry.interest,
      updates,
      verifiedAt: entry.verifiedAt.toISOString(),
      firstSeen: (firstSeen ?? entry.createdAt).toISOString(),
      viaGoogle,
      applications: apps.map((a) => ({
        id: a.id,
        roles: a.roleIds.map((id) => own.get(id) ?? names.get(id) ?? "A role"),
        status: a.status,
        sentAt: a.createdAt.toISOString(),
        decidedAt: a.decidedAt ? a.decidedAt.toISOString() : null,
        open: a.status === "unconfirmed" || a.status === "confirmed",
        ...(a.status === "confirmed" && a.id.startsWith("op-") ? { statusToken: signLink("application_status", { ref: a.id }, 1) } : {}),
      })),
      forms: journeys.get(v.emailKey)?.forms ?? [],
      pages,
      invite: vr?.inviteStatus
        ? {
            status: vr.inviteStatus,
            requestedAt: vr.requestedAt ? vr.requestedAt.toISOString() : null,
            note: vr.inviteNote,
            decidedAt: vr.decidedAt ? vr.decidedAt.toISOString() : null,
            declineWords: vr.declineWords,
            askAgainFrom: again ? again.toISOString() : null,
          }
        : null,
    };
  }

  app.get("/api/visitor/me", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const v = await visitorOf(req);
    if (!v) return res.status(401).json(NOT_A_VISITOR);
    const p = await profileOf(v, readerLocale(req));
    if (!p) return res.status(401).json(NOT_A_VISITOR);
    res.json({ profile: p });
  });

  app.patch("/api/visitor/me", async (req, res) => {
    const v = await visitorOf(req);
    if (!v) return res.status(401).json(NOT_A_VISITOR);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const d: { name?: string; whatsapp?: string | null; link?: string | null; interest?: string | null } = {};
    if (b.name !== undefined) {
      const name = typeof b.name === "string" ? b.name.replace(/\s+/g, " ").trim() : "";
      if (!name || name.length > 120) return res.status(400).json({ error: "invalid", field: "name", message: "Tell us your name." });
      d.name = name;
    }
    if (b.whatsapp !== undefined) {
      const w = cleanWhatsapp(b.whatsapp);
      if (w === false) return res.status(400).json({ error: "invalid", field: "whatsapp", message: "That WhatsApp number does not look right. Digits, spaces and a leading + are fine." });
      d.whatsapp = w;
    }
    if (b.link !== undefined) {
      const l = cleanLink(b.link);
      if (l === false) return res.status(400).json({ error: "invalid", field: "link", message: "That link does not look right. Paste a web address or a handle such as @yourname." });
      d.link = l ? l.slice(0, LINK_MAX) : null;
    }
    if (b.interest !== undefined) d.interest = isInterest(b.interest) ? b.interest : null;
    await updateVisitorDetails(pool(), v.emailKey, d);
    if (b.updates !== undefined) {
      if (!isUpdatesAnswer(b.updates)) return res.status(400).json({ error: "invalid", field: "updates", message: "Answer yes or no." });
      const words = typeof b.words === "string" ? b.words.trim().slice(0, 2000) : "Changed on the visitor profile.";
      await setUpdatesAnswer(pool(), v.entryId, b.updates, words);
      if (b.updates === "yes") await ctx.listIfYes(v.entryId);
      // A no takes the address off the village's email list too.
      else await removeFromBrevo(ctx.brevo, await portalEmailsFor(pool(), v.emailKey)).catch(() => null);
    }
    res.json({ profile: await profileOf(v, readerLocale(req)) });
  });

  app.get("/api/visitor/me/export", async (req, res) => {
    const v = await visitorOf(req);
    if (!v) return res.status(401).json(NOT_A_VISITOR);
    const p = await profileOf(v, readerLocale(req));
    const day = new Date(ctx.now()).toISOString().slice(0, 10);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="my-visit-${day}.json"`);
    res.setHeader("Cache-Control", "no-store");
    const look = await lookAt(pool(), v.emailKey);
    res.send(JSON.stringify({ exportedAt: new Date(ctx.now()).toISOString(), village: ctx.projectName(), profile: p, look: look ? { ...lookView(look), geneKeysChart: look.gk?.chart ?? null } : null }, null, 2));
  });

  app.delete("/api/visitor/me", async (req, res) => {
    const v = await visitorOf(req);
    if (!v) return res.status(401).json(NOT_A_VISITOR);
    if (req.body?.confirm !== DELETE_WORD) return res.status(400).json({ error: "confirm", message: `Type ${DELETE_WORD} to delete everything we keep about you.` });
    const db = pool();
    // Applications still waiting are withdrawn; the tidy job takes the name and address off them 90 days after,
    // as it does for every withdrawn or decided application (server/routes/openProposals.ts).
    const withdrawn = await withdrawAllWaiting(db, v.emailKey, new Date(ctx.now()));
    await removeFromBrevo(ctx.brevo, await portalEmailsFor(db, v.emailKey)).catch(() => null);
    // Saved drafts, the investor key and the address book go too (server/lib/forgetVisitorAddress.ts).
    await forgetVisitorAddress(db, v.emailKey);
    await deletePortalCodesFor(db, v.emailKey);
    await deleteVisitorAt(db, v.emailKey);
    const removed = await deletePortalEntriesFor(db, v.emailKey);
    endVisit(req, res);
    res.json({ ok: true, removed, withdrawn });
  });

  app.post("/api/visitor/me/sign-out", async (req, res) => { // limit-ok: it only clears this browser's own cookie, no database or mail work
    endVisit(req, res);
    res.json({ ok: true });
  });

  // ── Applications ──────────────────────────────────────────────────────────

  app.post("/api/visitor/me/applications/:id/withdraw", async (req, res) => {
    const v = await visitorOf(req);
    if (!v) return res.status(401).json(NOT_A_VISITOR);
    const ok = await withdrawByApplicant(pool(), String(req.params.id), v.emailKey, new Date(ctx.now()));
    if (!ok) return res.status(409).json({ error: "not_open", message: "That application is no longer waiting on a decision, so it cannot be withdrawn here." });
    // The applicant's own act, said in their story as the status page's withdraw is (the lead, 30 Nov 2026).
    await stampDecided({ getPool: pool, now: () => new Date(ctx.now()) }, String(req.params.id), "withdrawn", { byApplicant: true });
    res.json({ profile: await profileOf(v, readerLocale(req)) });
  });

  // Changing an application happens in place on its own form since 8 Dec 2026 (the lead: "they can edit EVERYTHING"):
  // /propose-a-role?edit=<ref>, through the application's own doors (server/routes/applicationReview.ts). The door
  // that withdrew it into a draft ("EDIT IS WITHDRAW AND SEND AGAIN", 25 Nov 2026) is gone with that ruling.

  // ── An invitation to full membership ──────────────────────────────────────

  app.post("/api/visitor/me/invitation", async (req, res) => {
    const v = await visitorOf(req);
    if (!v) return res.status(401).json(NOT_A_VISITOR);
    const p = await profileOf(v, readerLocale(req));
    if (!p) return res.status(401).json(NOT_A_VISITOR);
    if (!mayRequestInvite(p.invite, ctx.now())) {
      return res.status(409).json({ error: "already", message: p.invite?.status === "declined" ? "You can ask again after the date on your profile." : "Your request is already with us." });
    }
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, INVITE_NOTE_MAX) || null : null;
    await requestInvite(pool(), v.emailKey, note, new Date(ctx.now()));
    res.json({ profile: await profileOf(v, readerLocale(req)) });
  });

  // ── The admin half ────────────────────────────────────────────────────────

  app.get("/api/admin/visitors/invitations", async (req, res) => {
    if (!(await ctx.guardCapability(req, res, "intake.moderate"))) return;
    res.setHeader("Cache-Control", "no-store");
    const rows = await waitingRequests(pool());
    const requests: InviteRequest[] = [];
    for (const r of rows) {
      if (!r.entry) continue;
      requests.push({
        visitorId: r.id,
        name: r.entry.name,
        email: r.entry.email,
        note: r.inviteNote,
        requestedAt: (r.requestedAt ?? new Date(0)).toISOString(),
        interest: r.entry.interest,
        applications: r.applications,
        firstSeen: (r.firstSeen ?? r.entry.createdAt).toISOString(),
        hasAccount: !!(await ctx.accounts.byEmail(r.entry.email).catch(() => null)),
      });
    }
    res.json({ requests });
  });

  const idsOf = (req: Request): string[] => (Array.isArray(req.body?.ids) ? req.body.ids.filter((x: unknown) => typeof x === "string").slice(0, 100) : []);

  /**
   * PROMOTE: the act of joining, done by somebody the village lets admit members (`member.superVouch`,
   * the same key the super vouch asks). Each visitor's member account is made already verified (the
   * code or Google proved the address), or, when the address already has an account, that account is
   * the one admitted, once it is theirs (server/lib/unprovedAccount.ts). Admitted through a super vouch on the promoter's name, then one letter: a link to
   * set a password and fill out their profile.
   */
  app.post("/api/admin/visitors/invitations/promote", async (req, res) => {
    if (!(await ctx.guardCapability(req, res, "member.superVouch"))) return;
    const actor = await ctx.authedUser(req);
    if (!actor) return res.status(401).json({ error: "auth_required" });
    const results: Array<{ id: string; ok: boolean; message?: string; emailed?: boolean }> = [];
    for (const id of idsOf(req)) results.push({ id, ...(await promoteOne(id, String(actor.id))) });
    res.json({ results });
  });

  async function promoteOne(visitorId: string, actorId: string): Promise<{ ok: boolean; message?: string; emailed?: boolean }> {
    const db = pool();
    const vr = await visitorById(db, visitorId);
    if (!vr || vr.inviteStatus !== "requested") return { ok: false, message: "That request has already been answered." };
    const entry = await latestVerifiedEntry(db, vr.emailKey);
    if (!entry) return { ok: false, message: "That visitor's address is no longer verified here." };
    let member = await ctx.accounts.byEmail(entry.email).catch(() => null);
    if (!member) {
      if (!ctx.accounts.add || !ctx.accounts.makeHandle) return { ok: false, message: "Accounts cannot be made from here." };
      const userId = `user-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
      member = {
        id: userId,
        name: entry.name,
        email: emailKeyOf(entry.email),
        // No password yet: the letter carries a link to set one, as a Google member's account starts.
        passwordHash: "",
        handle: await ctx.accounts.makeHandle(entry.name),
        paths: [],
        contributions: [],
        quests: [],
        recognitionBalance: 0,
        joinedAt: new Date(ctx.now()).toISOString(),
        bio: "",
        avatar: null,
        // The visitor proved this address with a code or Google.
        emailVerifiedAt: entry.verifiedAt.toISOString(),
      };
      try {
        await ctx.accounts.add(member);
      } catch (err) {
        if (!isAddressTaken(err)) throw err;
        return { ok: false, message: "An account cannot be made at that address here. Ask them for another address they read." };
      }
      ctx.accounts.joined?.(member);
    } else {
      // An account that never proved this address passes to the visitor who did, before anybody is admitted on it.
      member = await handToProvedVisitor(db, { ...ctx.accounts, uploadsDir: ctx.uploadsDir }, member, { name: entry.name, email: entry.email, verifiedAt: entry.verifiedAt });
      if (!member) return { ok: false, message: "The account at that address changed just now. Try again." };
    }
    const memberId = String(member.id);
    await recordVouch(db, { id: `vch-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`, voucherUserId: actorId, vouchedUserId: memberId, kind: "super", note: "Promoted from a portal visitor's request" });
    if (!member.membershipGranted) {
      await ctx.accounts.update(memberId, (m: any) => {
        m.membershipGranted = true;
      });
      commsSink.fire({ type: "member_admitted", userId: memberId });
    }
    if (!(await decideInvite(db, visitorId, { status: "promoted", by: actorId, at: new Date(ctx.now()), userId: memberId }))) {
      return { ok: false, message: "That request was answered by somebody else just now." };
    }
    // What they filled out as a visitor becomes their own profile (server/lib/carryVisitorLook.ts).
    await carryLookToMember(db, vr.emailKey, memberId, ctx.accounts);
    const fresh = (await ctx.accounts.byEmail(entry.email).catch(() => null)) ?? member;
    const mail = await sendPromotionLetter(fresh, entry.name);
    return { ok: true, emailed: mail.sent };
  }

  async function sendPromotionLetter(member: any, name: string): Promise<{ sent: boolean }> {
    const village = ctx.escapeHtml(ctx.projectName());
    const token = makeSetPasswordToken(ctx.secret, String(member.id), Number(member.tokenVersion ?? 0));
    const setUrl = `${ctx.origin()}/set-password?token=${encodeURIComponent(token)}`;
    const profileUrl = `${ctx.origin()}/profile`;
    // In their language: the address book holds the one they entered the village in (shared/mailLanguage.ts).
    const W = welcomeMailWords(await languageForAddress(pool(), String(member.email), { member })).welcome;
    const firstPlain = String(name).split(" ")[0] || W.friend;
    const first = ctx.escapeHtml(firstPlain);
    try {
      const r = await ctx.sendEmail({
        to: [String(member.email)],
        origin: "visitor.promoted",
        subject: W.subject(ctx.projectName()),
        html: `<p>${W.hi(first)}</p>
<p>${W.member(village)}</p>
<p>${W.nextHtml(`<a href="${ctx.escapeHtml(setUrl)}">${W.setWords}</a>`, `<a href="${ctx.escapeHtml(profileUrl)}">${W.profileWords}</a>`)}</p>
<p>${W.ranOut}</p>`,
        text: `${W.hi(firstPlain)}\n\n${W.member(ctx.projectName())}\n\n${W.nextText(setUrl, profileUrl)}\n\n${W.ranOut}\n`,
      });
      return { sent: r.sent };
    } catch {
      return { sent: false };
    }
  }

  app.post("/api/admin/visitors/invitations/decline", async (req, res) => {
    if (!(await ctx.guardCapability(req, res, "member.superVouch"))) return;
    const actor = await ctx.authedUser(req);
    if (!actor) return res.status(401).json({ error: "auth_required" });
    const words = typeof req.body?.words === "string" ? req.body.words.trim().slice(0, 1000) || null : null;
    const results: Array<{ id: string; ok: boolean }> = [];
    for (const id of idsOf(req)) results.push({ id, ok: await decideInvite(pool(), id, { status: "declined", by: String(actor.id), at: new Date(ctx.now()), words }) });
    res.json({ results });
  });
}
