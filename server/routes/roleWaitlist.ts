/**
 * THE COMING-SOON WAITLIST'S ROUTES (the lead, Anchor session of 19 Nov 2026;
 * shared/roleWaitlist.ts holds the contract). Registered by
 * server/routes/roleEdit.ts, beside the role card's own reads.
 *
 *   POST   /api/roles/waitlist            anybody, rate limited by connection and by address
 *   GET    /api/admin/roles/waitlist      admins only: every sign-up, with the roles' names
 *   DELETE /api/admin/roles/waitlist/:id  admins only: one sign-up removed
 *
 * Nothing here chooses anyone. The one letter it sends is the confirmation of a sign-up, to the address that
 * joined, in the language it joined in (rehearsal finding 17, `JOINED_LETTER`). The answer to a sign-up says only
 * that it was kept, never whether the address was seen before, and never whether the letter went.
 */
import type { Express } from "express";
import { createHash } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { readWaitlistSignUp, WAITLIST_LIMITS, type WaitlistRow } from "../../shared/roleWaitlist";
import { addWaitlistSignUp, listWaitlist, removeWaitlistRow } from "../repos/roleWaitlist";
import { listOrgRoles } from "../lib/orgChart";
import { callerIp } from "../lib/clientIp";
import { JOINED_LETTER } from "../../shared/roleWaitlistLetters";
import { chooseApplicantLanguage } from "../../shared/applicantLanguage";
import type { ApplicantLanguage } from "../../shared/applicantWords";
import { parseAcceptLanguage } from "../lib/i18nShell";
import { stringVar } from "../lib/variables";
import { signLink } from "../lib/comms/links";
import { post, type PostOfficeDeps } from "../lib/comms/postOffice";
import { dressLetter } from "../lib/comms/villageLetter";
import { roleNamesForLetter } from "../lib/roleWords";

export interface WaitlistGate {
  authedUser(req: any): Promise<any | null>;
  isAdmin(req: any): Promise<boolean>;
  getPool(): Pool;
  overLimit(key: string, max: number, windowMs: number): Promise<boolean>;
  /** The post office and the village's name, for the letter confirming a sign-up. Absent, nothing is sent. */
  joinedLetter?: { postOffice: PostOfficeDeps; villageName(): string | null };
}

/** How long the link off the waitlist in the confirmation stays good, as in the waitlist's own letters. */
const LEAVE_LINK_DAYS = 365;

/**
 * THE CONFIRMATION OF ONE SIGN-UP (rehearsal finding 17): to the address that joined, in its language, through the
 * post office (its suppression list, Pause all and cap apply). Essential mail: it answers the person's own act. One a
 * day per address and set of roles, so a repeated press is one letter. Never throws: the sign-up is already kept.
 */
async function sendJoinedLetter(g: WaitlistGate, row: { id: string; emailKey: string; roleIds: string[]; consent: boolean }, lang: ApplicantLanguage, at: Date): Promise<void> {
  const out = g.joinedLetter;
  if (!out) return;
  try {
    const pool = g.getPool();
    const names = await roleNamesForLetter(pool, row.roleIds, lang);
    const roleNames = row.roleIds.map((id) => names.get(id) ?? "").filter(Boolean);
    if (!roleNames.length) return;
    const origin = out.postOffice.origin().replace(/\/$/, "");
    const village = String(out.villageName() ?? "").trim() || "the village";
    const leaveLink = `${origin}/email/a?t=${encodeURIComponent(signLink("waitlist_remove", { w: row.id, l: lang }, LEAVE_LINK_DAYS))}`;
    const words = JOINED_LETTER[lang]({ village, roleNames, consent: row.consent, leaveLink, rolesLink: `${origin}/roles` });
    const dressed = await dressLetter(pool, origin, words, { lang, comeAndPlay: false, villageName: village });
    await post(out.postOffice, {
      idempotencyKey: `waitlist-joined:${createHash("sha256").update(`${row.emailKey}|${[...row.roleIds].sort().join(",")}`).digest("hex").slice(0, 24)}:${at.toISOString().slice(0, 10)}`,
      kind: "essential",
      origin: "role_waitlist.joined",
      to: { email: row.emailKey },
      subject: words.subject,
      html: dressed.html,
      text: dressed.text,
      preheader: dressed.preheader,
    });
  } catch (e) {
    console.warn("[role-waitlist] the confirmation letter did not go", e);
  }
}

/** The language a sign-up's letter is written in: the page's, else the browser's, else the village's. */
function joinedLanguage(req: any): ApplicantLanguage {
  const chosen = typeof req.body?.locale === "string" ? req.body.locale : null;
  return chooseApplicantLanguage({ chosenOnSite: chosen, browser: parseAcceptLanguage(req.headers?.["accept-language"]), villageDefault: stringVar("village.default_locale") }).language;
}

export function registerRoleWaitlistRoutes(app: Express, g: WaitlistGate): void {
  app.post("/api/roles/waitlist", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (await g.overLimit(`role-waitlist:${callerIp(req)}`, WAITLIST_LIMITS.perWindow, WAITLIST_LIMITS.windowMs)) return res.status(429).json({ error: "too_many_asks" });
    const roles = await listOrgRoles(g.getPool());
    const soon = new Set(roles.filter((r) => r.active !== false && !r.isExample && r.comingSoon === true && r.futureVenture !== true).map((r) => r.id));
    const read = readWaitlistSignUp(req.body, (id) => soon.has(id));
    if (!read.ok) return res.status(400).json({ error: "invalid", field: read.field, message: read.problem });
    if (await g.overLimit(`role-waitlist-address:${read.value.emailKey}`, WAITLIST_LIMITS.perWindow, WAITLIST_LIMITS.windowMs)) return res.status(429).json({ error: "too_many_asks" });
    const user = await g.authedUser(req);
    const at = new Date();
    const id = await addWaitlistSignUp(g.getPool(), read.value, user?.id ? String(user.id) : null, at);
    await sendJoinedLetter(g, { id, ...read.value }, joinedLanguage(req), at);
    res.json({ ok: true });
  });

  app.get("/api/admin/roles/waitlist", async (req, res) => {
    if (!(await g.isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    const pool = g.getPool();
    const names = new Map((await listOrgRoles(pool)).map((r) => [r.id, r.name]));
    const rows: WaitlistRow[] = (await listWaitlist(pool)).map((r) => ({
      id: r.id,
      email: r.emailKey,
      whatsapp: r.whatsapp,
      roles: r.roleIds.map((id) => ({ id, name: names.get(id) ?? id })),
      member: r.userId !== null,
      consent: r.consent,
      createdAt: r.createdAt,
    }));
    res.set("Cache-Control", "no-store").json({ rows });
  });

  app.delete("/api/admin/roles/waitlist/:id", async (req, res) => {
    if (!(await g.isAdmin(req))) return res.status(401).json({ error: "auth_required" });
    const gone = await removeWaitlistRow(g.getPool(), String(req.params.id ?? ""));
    res.status(gone ? 200 : 404).json({ ok: gone });
  });
}
