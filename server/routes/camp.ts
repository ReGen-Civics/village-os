/**
 * THE CAMP: `/api/camp/**`, behind `requireModule("camp")`. The contract is shared/camp.ts, the views and the
 * pass server/lib/camp.ts, the SQL server/repos/camp.ts.
 *
 * THREE READERS, AND HOW EACH IS KNOWN.
 *   A guest    carries the pass their private link or an emailed code gave them, or is signed in as the member
 *              whose own address, proved, is the one on the row. They must still have the yes.
 *   The desk   `camp.desk`: reads the list, votes, marks what was said and sent, and keeps the answers.
 *   A host     `camp.host`: decides, writes the camp's words and dates, shapes the schedule, reads what guests
 *              told only the hosts, makes private links and sends the invitation.
 * Both powers come from the one gate. The desk's doors open to either, because the desk is where a host works.
 *
 * THE DOOR NAMES NOBODY. Asking for a code answers the same words for an address that is on the list and one
 * that is not, and answers before it does anything only a guest's address would need. Each connection, each guest
 * and each camp has an hourly budget, counted under a lock.
 *
 * ANYBODY MAY COME BY THE OPEN LINK while a host keeps one open (the lead, 31 Dec 2026: "just leave it open that people
 * can add themselves"). It is off until then, and nobody is written on the list before they have proved their address.
 *
 * NOTHING IS SENT BY ITSELF. A code goes when somebody asks for one. An invitation goes to one person when a
 * host presses send for that person. No job here writes to anybody.
 *
 * EVERY WRITE MOVES THE CAMP'S `rev`, which an open page asks for every few seconds.
 */
import type { Express, Request, Response } from "express";
import type { Pool, PoolConnection } from "mysql2/promise";
import {
  CAMP_AHEAD_DAYS,
  CAMP_ASK_COOKIE,
  CAMP_CODE_MINUTES,
  CAMP_CODE_TRIES,
  CAMP_COOKIE,
  CAMP_JOIN_PARAM,
  CAMP_KEY_PARAM,
  CAMP_LINK_DAYS,
  CAMP_MODULE,
  CAMP_PATH,
  DECISIONS,
  EMPTY_DESK_WORDS,
  EMPTY_WORDS,
  GROUPS,
  JOIN_MOST,
  LIMITS,
  OFFER_KINDS,
  OPEN_LINK,
  PROPOSALS,
  REPLIES,
  BLOCK_KINDS,
  VOTES,
  addDays,
  blockRefusal,
  cameByLink,
  cleanAddress,
  cleanDays,
  cleanRsvp,
  daysOf,
  fillMessage,
  isDay,
  line,
  mayEnter,
  mergeWords,
  oneOf,
  prose,
  readCampFile,
  readImport,
  type BlockRefusal,
  type CampFile,
  type CampBlock,
  type CampDoor,
  type Day,
  isComing,
} from "../../shared/camp";
import { contactProblem, withButtons } from "../../shared/campContact";
import { REPLIES_AT_ONCE, nameKey, readReplies } from "../../shared/campReplies";
import { campSchedule, readSchedule, timeName, TIMES_AT_ONCE } from "../../shared/campSchedule";
import { UNSEEN, campTexts, otherLanguageLeft, readTextChanges } from "../../shared/campTexts";
import { emailKeyOf } from "../../shared/comms/address";
import { backdropOf, cleanCode } from "../../shared/entrance";
import { calendarFile } from "../../shared/campCalendar";
import { ipBucket } from "../../shared/openProposals";
import type { AppDeps } from "../lib/appDeps";
import { invitationEmail } from "../lib/campInvitation";
import { budgetOf, extraKeysOf, codeMatches, cookieHeader, daysFor, deskView, firstName, forgetMailTo, guestView, hashCode, hashJoin, hashOwn, joinCodeMatches, joinMatches, makeCode, makeJoin, newId, ownMatches, passCookie, privateOf, readPass, removeGuest, rsvpOf, signPass, placeMark } from "../lib/camp";
import { signLink, verifyLink } from "../lib/comms/links";
import { cameThroughAnAgent } from "../lib/adminUncapped";
import { cookieValue } from "../lib/entrance";
import { effectiveLifecycle, requireModule } from "../lib/modules";
import { refusalWords, refuse } from "../lib/refuse";
import * as repo from "../repos/camp";
import type { CampRow, PersonPatch, PersonRow } from "../repos/camp";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** The entrance's own dials: its film, the copy for a phone, and the still image. The camp shows the same land, and adds no dial. */
const FILM = { video: "entrance.background_video", mobile: "entrance.background_video_mobile", poster: "entrance.background_poster" };

type Deps = Pick<AppDeps, "authedUser" | "getPool" | "mayAct" | "guardCapability" | "overLimit" | "clientIp" | "members"> & {
  secret: string;
  secureOf(req: Request): boolean;
  timezone(): string;
  projectName(): string;
  origin(): string;
  escapeHtml(s: string): string;
  mailReady(): boolean;
  stringVar(key: string): string;
  /** Whether an address is on the village's stop list: it asked for no email, or email to it came back. */
  stopped(emailKey: string): Promise<boolean>;
  sendEmail(o: { to: string[]; subject: string; html: string; text?: string; origin?: string; replyTo?: string }): Promise<{ sent: boolean; reason?: string }>;
  now?(): number;
};

type Handler = (req: Request, res: Response) => Promise<unknown>;

/** The longest address the village's record of its emails holds whole, so a longer one could not be forgotten. */
const MAIL_KEY = 191;

/** Marks that steer a line of text and draw nothing themselves. In a name anybody may type, they could garble the hosts' list. */
const TURNS = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;

/** The email that proves an address somebody typed at the open link. It carries no link, as below, and not the name they typed: whoever has the link could otherwise write to anybody through it. */
function joinEmail(es: boolean, x: { title: string; code: string }): { subject: string; lines: string[] } {
  return es
    ? { subject: `Su código para ${x.title}`, lines: [`Su código es ${x.code}. Sirve por ${CAMP_CODE_MINUTES} minutos.`, `Escríbalo en la página de ${x.title} donde lo pidió, para entrar en la lista de invitados.`, "Si usted no lo pidió, puede ignorar este correo. No agregamos nada sin el código."] }
    : { subject: `Your code for ${x.title}`, lines: [`Your code is ${x.code}. It works for ${CAMP_CODE_MINUTES} minutes.`, `Type it on the page of ${x.title} where you asked for it, to join the guest list.`, "If you did not ask for this, you can ignore it. Nothing is added without the code."] };
}

/** The email that proves an address a guest is adding. It carries no link: an address typed wrong must hand nobody the way in. */
function ownEmail(es: boolean, x: { title: string; code: string }): { subject: string; lines: string[] } {
  return es
    ? { subject: `Su correo para ${x.title}`, lines: [`Su código es ${x.code}. Sirve por ${CAMP_CODE_MINUTES} minutos.`, `Escríbalo en la página de ${x.title} para agregar este correo.`, "Si usted no lo pidió, puede ignorar este correo. No agregamos nada sin el código."] }
    : { subject: `Your email for ${x.title}`, lines: [`Your code is ${x.code}. It works for ${CAMP_CODE_MINUTES} minutes.`, `Type it on the page of ${x.title} to add this email.`, "If you did not ask for this, you can ignore it. Nothing is added without the code."] };
}

/** The email a code goes out in, in the language the page was being read in. The village keeps the subjects of its emails, so the code is never in one. */
function codeEmail(lang: "en" | "es", x: { name: string; title: string; code: string; link: string }): { subject: string; lines: string[]; ignore: string } {
  if (lang === "es") {
    return {
      subject: `Su entrada a ${x.title}`,
      lines: [`Hola, ${x.name}:`, `Aquí está su entrada a ${x.title}.`, `Su código es ${x.code}. Sirve por ${CAMP_CODE_MINUTES} minutos, en la página donde lo pidió.`, "Este enlace abre la página en cualquier dispositivo, así que guarde este correo:"],
      ignore: "Si usted no lo pidió, puede ignorar este correo. Nadie entra sin el código o el enlace.",
    };
  }
  return {
    subject: `Your way in to ${x.title}`,
    lines: [`Hi ${x.name},`, `Here is your way in to ${x.title}.`, `Your code is ${x.code}. It works for ${CAMP_CODE_MINUTES} minutes, on the page where you asked for it.`, "This link opens the page on any device, so keep this email:"],
    ignore: "If you did not ask for this, you can ignore it. Nobody gets in without the code or the link.",
  };
}

export function register(app: Express, deps: Deps): void {
  const { authedUser, getPool, mayAct, guardCapability, overLimit, clientIp, members, escapeHtml } = deps;
  const now = () => (deps.now ? deps.now() : Date.now());
  const pool = (): Pool => getPool();
  const body = (req: Request): Record<string, unknown> => (req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {});

  app.use("/api/camp", requireModule(CAMP_MODULE));

  // ── Who is asking ─────────────────────────────────────────────────────────

  /** A power without a refusal: the guest page asks what else its reader may do. */
  const holds = async (req: Request, cap: "camp.desk" | "camp.host"): Promise<boolean> => (await authedUser(req)) !== null && (await mayAct(req, cap)).ok;
  const isHost = (req: Request) => holds(req, "camp.host");
  const isDesk = async (req: Request) => (await isHost(req)) || (await holds(req, "camp.desk"));
  /** The desk's doors, for a planner or a host. A member who is neither is told so in words; a stranger is asked to sign in. */
  const staffOnly = async (req: Request, res: Response, cap: "camp.desk" | "camp.host"): Promise<boolean> => {
    if (cap === "camp.desk" && (await isHost(req))) return true;
    const refusal = (await authedUser(req)) ? { status: 403, body: { ...(cap === "camp.host" ? refusalWords("camp.hostsDoor", "That is for the people who host the camp.") : refusalWords("camp.deskDoor", "This desk is for the people planning the camp.")) } } : undefined;
    return guardCapability(req, res, cap, refusal);
  };

  /** The row behind this request, whether or not it still has the yes. */
  async function rowOf(req: Request, camp: CampRow): Promise<PersonRow | null> {
    const pass = readPass(deps.secret, cookieValue(req, CAMP_COOKIE), now());
    if (pass) {
      const p = await repo.personById(pool(), camp.id, pass.personId);
      if (p && p.passVersion === pass.version) return p;
    }
    const user = await authedUser(req);
    if (!user) return null;
    // An address opens a row only once the account has proved it holds that address: the main one first, then an extra.
    const openAt = async (key: string) => (await repo.peopleAt(pool(), camp.id, key)).filter(mayEnter);
    const main = user.email && user.emailVerifiedAt ? await openAt(emailKeyOf(String(user.email))) : [];
    if (main.length > 0) return main.length === 1 ? main[0] : null;
    const extra = (await Promise.all((await extraKeysOf(pool(), String(user.id))).map(openAt))).flat();
    return extra.length === 1 ? extra[0] : null;
  }
  const guestOf = async (req: Request, camp: CampRow): Promise<PersonRow | null> => {
    const p = await rowOf(req, camp);
    return p && mayEnter(p) ? p : null;
  };

  const noCamp = (res: Response) => refuse(res, 404, "camp.noCamp", "There is no camp to show yet.");
  const stranger = (res: Response) => refuse(res, 401, "camp.closed", "Open your private link, or ask for a code with the email you were invited at.");

  type GuestHandler = (req: Request, res: Response, x: { camp: CampRow; me: PersonRow }) => Promise<unknown>;
  /** A guest's own act. Writes have an hourly budget each, so a stuck page cannot fill the camp. */
  const asGuest = (h: GuestHandler, budget = 240): Handler => async (req, res) => {
    const camp = await repo.currentCamp(pool());
    if (!camp) return noCamp(res);
    const me = await guestOf(req, camp);
    if (!me) return stranger(res);
    if (await overLimit(`camp-guest:${me.id}`, budget, HOUR)) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    return h(req, res, { camp, me });
  };
  type StaffHandler = (req: Request, res: Response, x: { camp: CampRow; userId: string }) => Promise<unknown>;
  const asStaff = (cap: "camp.desk" | "camp.host", h: StaffHandler): Handler => async (req, res) => {
    if (!(await staffOnly(req, res, cap))) return;
    const user = await authedUser(req);
    // Far above what a person planning a camp does in an hour: it bounds a stuck page or a runaway script.
    if (await overLimit(`camp-desk:${String(user?.id ?? "")}`, 2000, HOUR)) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    const camp = await repo.currentCamp(pool());
    if (!camp) return noCamp(res);
    return h(req, res, { camp, userId: String(user?.id ?? "") });
  };
  /** Written: the page is told by the number it asks for. */
  const done = async (res: Response, camp: CampRow, extra: Record<string, unknown> = {}) => {
    await repo.bump(pool(), camp.id);
    return res.json({ ok: true, ...extra });
  };

  // ── The door ──────────────────────────────────────────────────────────────

  app.get("/api/camp/door", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const camp = await repo.currentCamp(pool());
    const desk = await isDesk(req);
    const inside = !!camp && (desk || !!(await guestOf(req, camp)));
    const door: CampDoor & { camp: boolean; mail: boolean } = { title: camp?.title ?? "", line: camp?.words.doorLine ?? "", inside, desk, camp: !!camp, mail: deps.mailReady(), film: backdropOf(deps.stringVar(FILM.video), deps.stringVar(FILM.mobile), deps.stringVar(FILM.poster)) };
    res.json(door);
  });

  const letIn = async (req: Request, res: Response, p: PersonRow) => {
    await repo.markOpened(pool(), p.id);
    res.setHeader("Set-Cookie", [passCookie(signPass(deps.secret, p.id, p.passVersion, now()), deps.secureOf(req)), cookieHeader(CAMP_ASK_COOKIE, "", 0, deps.secureOf(req))]);
    return res.json({ ok: true });
  };

  app.post("/api/camp/enter", async (req, res) => {
    if (await overLimit(`camp-enter:${ipBucket(clientIp(req))}`, 60, HOUR)) return refuse(res, 429, "camp.tooManyTries", "Too many tries from this connection. Try again in an hour.");
    const camp = await repo.currentCamp(pool());
    if (!camp) return noCamp(res);
    const got = verifyLink("camp_guest", String(body(req).key ?? ""), { now: now() });
    const p = got ? await repo.personById(pool(), camp.id, String(got.i ?? "")) : null;
    if (!p || p.passVersion !== Number(got?.v) || !mayEnter(p)) return refuse(res, 401, "camp.linkOver", "That link has run out or was replaced. Type your email below and we'll send you a new one.");
    return letIn(req, res, p);
  });

  app.post("/api/camp/code", async (req, res) => {
    const email = cleanAddress(body(req).email);
    if (!email) return refuse(res, 400, "camp.badAddress", "That email address does not look right.");
    if (await overLimit(`camp-code:${ipBucket(clientIp(req))}`, 12, HOUR)) return refuse(res, 429, "camp.tooManyTries", "Too many tries from this connection. Try again in an hour.");
    if (!deps.mailReady()) return refuse(res, 503, "camp.noMailForGuest", "Email is not set up here yet. Ask whoever invited you for your private link.");
    const camp = await repo.currentCamp(pool());
    if (!camp) return noCamp(res);
    const askId = newId("ca");
    // The same cookie and the same words whether or not the address is on the list, so this door names nobody.
    res.setHeader("Set-Cookie", cookieHeader(CAMP_ASK_COOKIE, askId, CAMP_CODE_MINUTES * 60_000, deps.secureOf(req)));
    const answer = { ok: true };
    const at = (await repo.peopleAt(pool(), camp.id, emailKeyOf(email))).filter(mayEnter);
    const p = at[0];
    // Answered now, for a guest and a stranger alike. What follows happens only for a guest, and nobody waits on it.
    res.json(answer);
    if (!p) return;
    try {
      if (await overLimit(`camp-code-person:${p.id}`, CODES_AN_HOUR, HOUR)) return;
      if (await overLimit(`camp-code-camp:${camp.id}`, CODES_AN_HOUR_IN_ALL, HOUR)) return;
      await sendCode(req, camp, p, askId);
    } catch {
      // The door has answered. A code that could not be made is asked for again.
    }
  });

  const CODES_AN_HOUR = 6;
  const CODES_AN_HOUR_IN_ALL = 300;
  async function sendCode(req: Request, camp: CampRow, p: PersonRow, askId: string): Promise<void> {
    const code = makeCode();
    await repo.insertCode(pool(), { id: askId, personId: p.id, hash: hashCode(deps.secret, askId, p.passVersion, code), minutes: CAMP_CODE_MINUTES });
    const link = linkFor(p);
    const mail = codeEmail(String(body(req).lang ?? "").toLowerCase().startsWith("es") ? "es" : "en", { name: firstName(p), title: camp.title, code, link });
    await deps.sendEmail({
      to: [p.email],
      origin: "camp.code",
      subject: mail.subject,
      text: [...mail.lines, link, mail.ignore].join("\n\n"),
      html: `${mail.lines.map((w) => `<p>${escapeHtml(w)}</p>`).join("")}<p><a href="${escapeHtml(link)}">${escapeHtml(camp.title)}</a></p><p>${escapeHtml(mail.ignore)}</p>`,
    });
    await leftMeanwhile(camp, p);
  }
  /** Somebody removed, or whose address was corrected, while an email was on its way: its record goes after them. */
  async function leftMeanwhile(camp: CampRow, p: PersonRow): Promise<void> {
    const still = await repo.personById(pool(), camp.id, p.id);
    if (still?.email !== p.email) await forgetMailTo(pool(), p.email);
  }

  app.post("/api/camp/code/check", async (req, res) => {
    if (await overLimit(`camp-code-check:${ipBucket(clientIp(req))}`, 40, HOUR)) return refuse(res, 429, "camp.tooManyTries", "Too many tries from this connection. Try again in an hour.");
    const typed = cleanCode(body(req).code);
    if (!typed) return refuse(res, 400, "camp.codeShape", "The code is 6 digits.");
    const wrong = () => refuse(res, 401, "camp.wrongCode", "That code didn't match. Check the newest email, or ask for a new code.");
    const askId = cookieValue(req, CAMP_ASK_COOKIE) ?? "";
    const camp = await repo.currentCamp(pool());
    const row = camp && /^ca-[0-9a-f]{18}$/.test(askId) ? await repo.codeById(pool(), askId) : null;
    if (!camp || !row || !row.live || !(await repo.spendTry(pool(), askId, CAMP_CODE_TRIES))) return wrong();
    if (row.personId === OPEN_LINK) return joins(req, res, { camp, askId, typed, hash: row.hash, wrong });
    const p = await repo.personById(pool(), camp.id, row.personId);
    if (!p || !mayEnter(p) || !codeMatches(deps.secret, askId, p.passVersion, typed, row.hash) || !(await repo.takeCode(pool(), askId))) return wrong();
    return letIn(req, res, p);
  });

  // ── The open link ─────────────────────────────────────────────────────────
  //
  // Whoever has it types a first name and an address, and gets a code there. NOTHING IS WRITTEN ABOUT THEM BEFORE THE
  // CODE IS TYPED BACK: the row that waits holds a hash of the link's secret, the address, the name and the code, and the
  // page sends the name and the address again with the code. So a link that was closed or replaced meanwhile makes the code
  // worthless, and a code proves the one address and name it was asked for.
  //
  // IT NAMES NOBODY, like the door. Every address gets the same answer, before anything is looked up. Somebody on the list
  // with the yes is let in by the code, as at the door. Somebody there without it is not let in and nothing about them
  // changes, and what they hear after the code is what anybody hears when the list has no more room.
  //
  // What it sends is counted for the connection, for the address and for the camp, each hour and each day, before the
  // list is looked at: a budget that is spent answers the same for everybody too.

  /** The secret that opens it now: the one a host opened, up to the camp's last day. */
  const openSecret = (camp: CampRow | null): string => (camp && camp.endsOn >= today() ? camp.join : "");
  const linkClosed = (res: Response) => refuse(res, 401, "camp.joinClosed", "That link is closed now. If you are already on the guest list, type your email below. If not, ask whoever gave you the link.");
  /** What somebody types at it: a name a host can read, on one line and with no mark that draws nothing or turns the line around, and an address the record of emails can hold whole. */
  const joiner = (req: Request): { name: string; email: string } => {
    const name = line(body(req).name, LIMITS.name).replace(TURNS, "");
    const email = cleanAddress(body(req).email);
    return { name: name.replace(UNSEEN, "") ? name : "", email: email.length > MAIL_KEY ? "" : email };
  };

  app.post("/api/camp/join", async (req, res) => {
    const from = ipBucket(clientIp(req));
    if (await overLimit(`camp-join:${from}`, 30, HOUR)) return refuse(res, 429, "camp.tooManyTries", "Too many tries from this connection. Try again in an hour.");
    const camp = await repo.currentCamp(pool());
    if (!camp) return noCamp(res);
    const join = openSecret(camp);
    if (!joinMatches(join, body(req).key)) return linkClosed(res);
    const { name, email } = joiner(req);
    if (!name) return refuse(res, 400, "camp.noName", "Who is it?");
    if (!email) return refuse(res, 400, "camp.badAddress", "That email address does not look right.");
    if (!deps.mailReady()) return refuse(res, 503, "camp.noMail", "Email is not set up here yet.");
    const emailKey = emailKeyOf(email);
    const to = budgetOf(deps.secret, emailKey);
    const budgets = [[`camp-join-day:${from}`, 90, DAY], [`camp-own-to:${to}`, 4, HOUR], [`camp-join-to-day:${to}`, 8, DAY], [`camp-join-camp:${camp.id}`, CODES_AN_HOUR_IN_ALL, HOUR], [`camp-join-camp-day:${camp.id}`, 300, DAY]] as const;
    for (const [bucket, max, ms] of budgets) if (await overLimit(bucket, max, ms)) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    const askId = newId("ca");
    res.setHeader("Set-Cookie", cookieHeader(CAMP_ASK_COOKIE, askId, CAMP_CODE_MINUTES * 60_000, deps.secureOf(req)));
    // Answered now, whoever's address it is. Nobody waits on what follows, or learns anything from how long it takes.
    res.json({ ok: true });
    try {
      const p = (await repo.peopleAt(pool(), camp.id, emailKey)).find(mayEnter);
      if (p) return void (await sendCode(req, camp, p, askId));
      // Somebody who asked the village for no email, or whose address bounced, is left alone, and nobody is told so here.
      if (await deps.stopped(emailKey)) return;
      const code = makeCode();
      await repo.insertCode(pool(), { id: askId, personId: OPEN_LINK, hash: hashJoin(deps.secret, { askId, join, emailKey, name }, code), minutes: CAMP_CODE_MINUTES });
      const mail = joinEmail(String(body(req).lang ?? "").toLowerCase().startsWith("es"), { title: camp.title, code });
      await deps.sendEmail({ to: [email], origin: "camp.code", subject: mail.subject, text: mail.lines.join("\n\n"), html: mail.lines.map((w) => `<p>${escapeHtml(w)}</p>`).join("") });
    } catch {
      // The door has answered. A code that could not be made is asked for again.
    }
  });

  /** The code from the open link, typed back. They are on the list from here, or let in where they already have the yes. */
  async function joins(req: Request, res: Response, x: { camp: CampRow; askId: string; typed: string; hash: string; wrong(): Response }): Promise<unknown> {
    const { camp, askId } = x;
    // A link closed meanwhile is said only to somebody whose code is right: a wrong one hears the same whoever is on the list.
    const join = camp.join;
    const { name, email } = joiner(req);
    const emailKey = emailKeyOf(email);
    if (!joinCodeMatches(deps.secret, { askId, join, emailKey, name }, x.typed, x.hash)) return x.wrong();
    if (!openSecret(camp)) return linkClosed(res);
    // One address is one person's way in, so the look and the write are one at a time, and the link is read again: a host
    // may have closed it while this waited.
    const did = await repo.alone(pool(), "address", async (db) => {
      if (openSecret(await repo.currentCamp(db)) !== join) return "closed";
      if (!(await repo.takeCode(db, askId))) return "wrong";
      const at = await repo.peopleAt(db, camp.id, emailKey);
      if (at.length > 0) return at.find(mayEnter) ?? "no";
      const all = await repo.peopleOf(db, camp.id);
      if (all.length >= LIMITS.people || all.filter(cameByLink).length >= JOIN_MOST) return "no";
      const id = newId("cp");
      // No member decided this: a host opened the link, and the link invited them.
      await repo.insertPerson(db, camp.id, id, { name, email, emailKey, group: "suggested", decision: "invite", decidedAt: true, invited: true, invitedBy: OPEN_LINK, invitedAt: true, sort: Math.max(0, ...all.map((p) => p.sort)) + 1 });
      await repo.bump(db, camp.id);
      return (await repo.personById(db, camp.id, id)) ?? "wrong";
    });
    if (did === null) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    if (did === "closed") return linkClosed(res);
    if (did === "wrong") return x.wrong();
    if (did === "no") return refuse(res, 409, "camp.askHost", "We can't add that email here. Ask whoever invited you.");
    return letIn(req, res, did);
  }

  /** A host opens it, and closes it again. Opened after it was closed it has a new secret, so the old link stays dead. */
  app.post("/api/camp/desk/open-link", asStaff("camp.host", async (_req, res, { camp }) => {
    if (!deps.mailReady()) return refuse(res, 503, "camp.noMail", "Email is not set up here yet.");
    if (camp.endsOn < today()) return refuse(res, 409, "camp.over", "This camp is over, so nobody can come by a link.");
    await repo.openJoin(pool(), camp.id, makeJoin());
    return done(res, camp);
  }));
  app.delete("/api/camp/desk/open-link", asStaff("camp.host", async (_req, res, { camp }) => {
    await repo.closeJoin(pool(), camp.id);
    return done(res, camp);
  }));

  app.post("/api/camp/leave", async (req, res) => { // limit-ok: it only clears this browser's own cookie, no database or mail work
    res.setHeader("Set-Cookie", passCookie("", deps.secureOf(req)));
    res.json({ ok: true });
  });

  // ── The guests' page ──────────────────────────────────────────────────────

  app.get("/api/camp/me", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const camp = await repo.currentCamp(pool());
    if (!camp) return noCamp(res);
    const person = await guestOf(req, camp);
    const [host, desk] = [await isHost(req), await isDesk(req)];
    if (!person && !desk) return stranger(res);
    const user = person ? null : await authedUser(req);
    const view = await guestView(pool(), camp, { person, host, desk, name: String(user?.name ?? "").split(" ")[0] }, deps.timezone());
    if (person && isComing(person) && rsvpOf(person).days.length && effectiveLifecycle(CAMP_MODULE) === "public") view.me.calendar = `/api/camp/calendar.ics?k=${encodeURIComponent(signLink("camp_calendar", { i: person.id, v: person.passVersion }, 2, { now: now() }))}`;
    res.json(view);
  });

  /**
   * One guest's own days as a calendar file, at an address, since an iPhone offers "Add to calendar" for that and only
   * downloads a file made in the page. The key opens this and nothing else, lets nobody in, and ends in two days or when a
   * host replaces the guest's link: it holds the camp's name, its page and those days, and never the place.
   */
  app.get("/api/camp/calendar.ics", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (await overLimit(`camp-calendar:${ipBucket(clientIp(req))}`, 120, HOUR)) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    const camp = await repo.currentCamp(pool());
    if (!camp) return noCamp(res);
    const got = verifyLink("camp_calendar", String(req.query.k ?? ""), { now: now() });
    const p = got ? await repo.personById(pool(), camp.id, String(got.i ?? "")) : null;
    const days = p && p.passVersion === Number(got?.v) && mayEnter(p) && isComing(p) ? rsvpOf(p).days.filter((d) => daysOf(camp.startsOn, camp.endsOn).includes(d)) : [];
    if (!days.length) return refuse(res, 401, "camp.calendarOver", "There are no days here any more. Open the camp's page and press the button again.");
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", 'inline; filename="camp.ics"');
    return res.send(calendarFile({ title: camp.title, url: `${deps.origin()}${CAMP_PATH}`, days }));
  });

  app.get("/api/camp/rev", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const camp = await repo.currentCamp(pool());
    if (!camp) return noCamp(res);
    if (!(await guestOf(req, camp)) && !(await isDesk(req))) return stranger(res);
    res.json({ rev: camp.rev });
  });

  app.put("/api/camp/me/rsvp", asGuest(async (req, res, { camp, me }) => {
    const next = cleanRsvp(body(req), daysFor(me, daysOf(camp.startsOn, camp.endsOn)), rsvpOf(me));
    await repo.updatePerson(pool(), camp.id, me.id, { ...next });
    return done(res, camp, { rsvp: next });
  }));

  // ── A guest's own address ────────────────────────────────────────────────
  //
  // For a guest who came by their private link and has no address on the list. It stands nowhere until its owner has
  // typed the code sent to it, since whoever holds an address on the list can ask for a way in. The village's record of
  // that email is kept two days like any other's, so a bounce or a spam report counts, and then the day job lets it go.
  const hasOne = (res: Response) => refuse(res, 409, "camp.hasAddress", "Your email is already here. Ask a host if it needs to change.");

  app.post("/api/camp/me/address", asGuest(async (req, res, { camp, me }) => {
    if (me.email) return hasOne(res);
    const email = cleanAddress(body(req).email);
    if (!email || email.length > MAIL_KEY) return refuse(res, 400, "camp.badAddress", "That email address does not look right.");
    if (!deps.mailReady()) return refuse(res, 503, "camp.noMail", "Email is not set up here yet.");
    // A form that writes to an address somebody types is counted for the guest, for the day and for the address.
    const budgets = [[`camp-own:${me.id}`, 6, HOUR], [`camp-own-day:${me.id}`, 12, DAY], [`camp-own-to:${budgetOf(deps.secret, emailKeyOf(email))}`, 4, HOUR], [`camp-code-camp:${camp.id}`, CODES_AN_HOUR_IN_ALL, HOUR]] as const;
    for (const [bucket, max, ms] of budgets) if (await overLimit(bucket, max, ms)) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    const askId = newId("ca");
    const code = makeCode();
    await repo.insertCode(pool(), { id: askId, personId: me.id, hash: hashOwn(deps.secret, askId, me.passVersion, emailKeyOf(email), code), minutes: CAMP_CODE_MINUTES });
    // Somebody who asked the village for no email, or whose address bounced, is left alone, and nobody is told so here.
    if (!(await deps.stopped(emailKeyOf(email)))) {
      const mail = ownEmail(String(body(req).lang ?? "").toLowerCase().startsWith("es"), { title: camp.title, code });
      const sent = await deps.sendEmail({ to: [email], origin: "camp.code", subject: mail.subject, text: mail.lines.join("\n\n"), html: mail.lines.map((w) => `<p>${escapeHtml(w)}</p>`).join("") }).catch(() => ({ sent: false }));
      if (!sent.sent) return refuse(res, 502, "camp.notSent", "The email did not go out. Try again in a minute.");
    }
    res.setHeader("Set-Cookie", cookieHeader(CAMP_ASK_COOKIE, askId, CAMP_CODE_MINUTES * 60_000, deps.secureOf(req)));
    return res.json({ ok: true });
  }));

  app.post("/api/camp/me/address/check", asGuest(async (req, res, { camp, me }) => {
    if (me.email) return hasOne(res);
    const [email, typed, askId] = [cleanAddress(body(req).email), cleanCode(body(req).code), cookieValue(req, CAMP_ASK_COOKIE) ?? ""];
    if (!typed) return refuse(res, 400, "camp.codeShape", "The code is 6 digits.");
    // Not a 401: they are inside, and only the code is wrong.
    const wrong = () => refuse(res, 400, "camp.wrongCode", "That code didn't match. Check the newest email, or ask for a new code.");
    const row = email && /^ca-[0-9a-f]{18}$/.test(askId) ? await repo.codeById(pool(), askId) : null;
    if (!row || !row.live || row.personId !== me.id || !(await repo.spendTry(pool(), askId, CAMP_CODE_TRIES))) return wrong();
    if (!ownMatches(deps.secret, askId, me.passVersion, emailKeyOf(email), typed, row.hash)) return wrong();
    // Proved, and still one person's way in, so the look and the write are one at a time. Whose it is already is not said.
    const did = await repo.alone(pool(), "address", async (db) => {
      if (!(await repo.takeCode(db, askId))) return "wrong";
      if ((await repo.peopleAt(db, camp.id, emailKeyOf(email))).length > 0) return "taken";
      return (await repo.addOwnAddress(db, me, email)) ? "added" : "wrong";
    });
    if (did === null) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    if (did === "taken") return refuse(res, 409, "camp.askHost", "We can't add that email here. Ask whoever invited you.");
    if (did === "wrong") return wrong();
    res.setHeader("Set-Cookie", cookieHeader(CAMP_ASK_COOKIE, "", 0, deps.secureOf(req)));
    return done(res, camp);
  }));

  app.delete("/api/camp/me/practical", asGuest(async (_req, res, { camp, me }) => {
    await repo.clearPractical(pool(), camp.id, me.id);
    return done(res, camp);
  }));

  const offerFields = (b: Record<string, unknown>, blocks: readonly CampBlock[]) => ({
    title: line(b.title, LIMITS.title),
    text: prose(b.text, LIMITS.text),
    minutes: typeof b.minutes === "number" && Number.isFinite(b.minutes) ? Math.min(600, Math.max(0, Math.round(b.minutes))) : 0,
    needs: line(b.needs, LIMITS.short),
    forBlock: blocks.some((x) => x.id === b.forBlock && x.kind === "open") ? String(b.forBlock) : null,
  });

  app.post("/api/camp/offers", asGuest(async (req, res, { camp, me }) => {
    const b = body(req);
    const f = offerFields(b, await repo.blocksOf(pool(), camp.id));
    if (!f.title) return refuse(res, 400, "camp.offerTitle", "Give it a name, so people know what they are saying yes to.");
    if ((await repo.offersOf(pool(), camp.id)).filter((o) => o.personId === me.id).length >= LIMITS.offersEach) {
      return refuse(res, 409, "camp.offersFull", "You have {count} on the board. Take one down to add another.", { count: LIMITS.offersEach });
    }
    const id = newId("co");
    await repo.insertOffer(pool(), camp.id, { id, personId: me.id, kind: oneOf(OFFER_KINDS, b.kind) ? b.kind : "offer", ...f });
    return done(res, camp, { id });
  }));

  app.patch("/api/camp/offers/:id", asGuest(async (req, res, { camp, me }) => {
    const o = await repo.offerById(pool(), camp.id, String(req.params.id));
    if (!o || o.personId !== me.id) return refuse(res, 404, "camp.offerGone", "That one is no longer on the board.");
    const f = offerFields({ ...o, ...body(req) }, await repo.blocksOf(pool(), camp.id));
    if (!f.title) return refuse(res, 400, "camp.offerTitle", "Give it a name, so people know what they are saying yes to.");
    await repo.updateOffer(pool(), camp.id, { id: o.id, ...f });
    return done(res, camp);
  }));

  app.post("/api/camp/offers/:id/interest", asGuest(async (req, res, { camp, me }) => {
    const o = await repo.offerById(pool(), camp.id, String(req.params.id));
    if (!o || o.state === "merged") return refuse(res, 404, "camp.offerGone", "That one is no longer on the board.");
    await repo.setInterest(pool(), o.id, me.id, body(req).on === true);
    return done(res, camp);
  }));

  app.post("/api/camp/feedback", asGuest(async (req, res, { camp, me }) => {
    const b = body(req);
    const text = prose(b.text, LIMITS.text);
    if (!text) return refuse(res, 400, "camp.noWords", "Write a few words for the hosts first.");
    if ((await repo.feedbackOf(pool(), camp.id)).filter((f) => f.personId === me.id).length >= LIMITS.feedbackEach) return refuse(res, 409, "camp.feedbackFull", "You have written a lot already. Take one down to add another.");
    const about = typeof b.about === "string" && (await repo.blocksOf(pool(), camp.id)).some((x) => x.id === b.about) ? b.about : "camp";
    const id = newId("cf");
    await repo.insertFeedback(pool(), camp.id, { id, personId: me.id, about, text, open: b.open === true });
    return done(res, camp, { id });
  }));

  app.post("/api/camp/harvest", asGuest(async (req, res, { camp, me }) => {
    const b = body(req);
    const h = { learned: prose(b.learned, LIMITS.note), needed: prose(b.needed, LIMITS.note), carried: prose(b.carried, LIMITS.note) };
    if (!h.learned && !h.needed && !h.carried) return refuse(res, 400, "camp.noHarvest", "Write at least one line.");
    if (!(await repo.blocksOf(pool(), camp.id)).some((x) => x.id === b.blockId)) return refuse(res, 404, "camp.blockGone", "That time is no longer on the schedule.");
    if ((await repo.harvestOf(pool(), camp.id)).filter((x) => x.personId === me.id).length >= LIMITS.harvestEach) return refuse(res, 409, "camp.harvestFull", "You have written {count} already. Take one down to add another.", { count: LIMITS.harvestEach });
    const id = newId("ch");
    if (!(await repo.insertHarvest(pool(), camp.id, { id, blockId: String(b.blockId), personId: me.id, ...h }))) return refuse(res, 404, "camp.blockGone", "That time is no longer on the schedule.");
    return done(res, camp, { id });
  }));

  /** A guest takes down their own; a host may take down anybody's. */
  const takeDown = (what: "offers" | "feedback" | "harvest"): Handler => async (req, res) => {
    if (await overLimit(`camp-take-down:${ipBucket(clientIp(req))}`, 240, HOUR)) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    const camp = await repo.currentCamp(pool());
    if (!camp) return noCamp(res);
    const host = await isHost(req);
    const me = await guestOf(req, camp);
    if (!me && !host) return stranger(res);
    const id = String(req.params.id);
    if (what === "offers") {
      const o = await repo.offerById(pool(), camp.id, id);
      if (!o || (!host && o.personId !== me?.id)) return refuse(res, 404, "camp.offerGone", "That one is no longer on the board.");
      await repo.deleteOffer(pool(), camp.id, id);
    } else {
      const own = host ? null : (me?.id ?? "");
      if (!(await (what === "feedback" ? repo.deleteFeedback : repo.deleteHarvest)(pool(), camp.id, id, own))) return refuse(res, 404, "camp.gone", "That one is already gone.");
    }
    return done(res, camp);
  };
  app.delete("/api/camp/offers/:id", takeDown("offers"));
  app.delete("/api/camp/feedback/:id", takeDown("feedback"));
  app.delete("/api/camp/harvest/:id", takeDown("harvest"));

  // ── The hosts shape the schedule ──────────────────────────────────────────

  const blockFrom = (b: Record<string, unknown>, id: string, before?: CampBlock): CampBlock => {
    const x = { ...before, ...b } as Record<string, unknown>;
    return {
      id,
      day: String(x.day ?? ""),
      start: x.start as number,
      end: x.end as number,
      title: line(x.title, LIMITS.title),
      titleEs: line(x.titleEs, LIMITS.title),
      text: prose(x.text, LIMITS.text),
      textEs: prose(x.textEs, LIMITS.text),
      place: line(x.place, LIMITS.place),
      kind: oneOf(BLOCK_KINDS, x.kind) ? x.kind : "held",
      offerId: before?.offerId ?? null,
    };
  };
  const badBlock = (res: Response, no: BlockRefusal) =>
    no === "day" ? refuse(res, 400, "camp.blockDay", "Choose one of the camp's days.") : no === "time" ? refuse(res, 400, "camp.blockTime", "The end has to come after the start.") : refuse(res, 400, "camp.blockTitle", "Give it a name.");

  app.post("/api/camp/desk/blocks", asStaff("camp.host", async (req, res, { camp }) => {
    const b = blockFrom(body(req), newId("cb"));
    const no = blockRefusal(b, daysOf(camp.startsOn, camp.endsOn));
    if (no) return badBlock(res, no);
    await repo.saveBlock(pool(), camp.id, b);
    return done(res, camp, { id: b.id });
  }));
  app.patch("/api/camp/desk/blocks/:id", asStaff("camp.host", async (req, res, { camp }) => {
    const before = (await repo.blocksOf(pool(), camp.id)).find((x) => x.id === req.params.id);
    if (!before) return refuse(res, 404, "camp.blockGone", "That time is no longer on the schedule.");
    const b = blockFrom(body(req), before.id, before);
    const no = blockRefusal(b, daysOf(camp.startsOn, camp.endsOn));
    if (no) return badBlock(res, no);
    if (!(await repo.changeBlock(pool(), camp.id, b))) return refuse(res, 404, "camp.blockGone", "That time is no longer on the schedule.");
    return done(res, camp);
  }));
  app.delete("/api/camp/desk/blocks/:id", asStaff("camp.host", async (req, res, { camp }) => {
    const b = (await repo.blocksOf(pool(), camp.id)).find((x) => x.id === req.params.id);
    if (!b) return refuse(res, 404, "camp.blockGone", "That time is no longer on the schedule.");
    if (b.offerId) await repo.setOfferState(pool(), camp.id, b.offerId, "open");
    await repo.deleteBlock(pool(), camp.id, b.id);
    return done(res, camp);
  }));

  /** An offer takes an open time, or gives it back (`blockId` null). What was there before goes back on the board. */
  app.post("/api/camp/desk/offers/:id/place", asStaff("camp.host", async (req, res, { camp }) => {
    const o = await repo.offerById(pool(), camp.id, String(req.params.id));
    if (!o || o.state === "merged") return refuse(res, 404, "camp.offerGone", "That one is no longer on the board.");
    const want = body(req).blockId;
    if (want == null) {
      await repo.unplaceOffer(pool(), camp.id, o.id);
      await repo.setOfferState(pool(), camp.id, o.id, "open");
      return done(res, camp);
    }
    const b = (await repo.blocksOf(pool(), camp.id)).find((x) => x.id === want);
    if (!b || b.kind !== "open") return refuse(res, 409, "camp.notOpen", "Choose an open time.");
    // The time takes it only while it still stands open: one removed in this very moment does not come back with it.
    if (!(await repo.placeOffer(pool(), camp.id, b.id, o.id))) return refuse(res, 409, "camp.notOpen", "Choose an open time.");
    if (b.offerId && b.offerId !== o.id) await repo.setOfferState(pool(), camp.id, b.offerId, "open");
    await repo.unplaceOffer(pool(), camp.id, o.id, b.id);
    await repo.setOfferState(pool(), camp.id, o.id, "placed");
    return done(res, camp);
  }));
  app.post("/api/camp/desk/offers/:id/merge", asStaff("camp.host", async (req, res, { camp }) => {
    const from = await repo.offerById(pool(), camp.id, String(req.params.id));
    const into = await repo.offerById(pool(), camp.id, String(body(req).into ?? ""));
    const live = (o: typeof from) => !!o && (o.state === "open" || o.state === "placed");
    if (!from || !into || from.id === into.id || !live(from) || !live(into)) return refuse(res, 409, "camp.notTwo", "Choose two that are both on the board.");
    await repo.moveInterest(pool(), from.id, into.id);
    // Whoever offered the first would come to the one it joined.
    if (from.personId && from.personId !== into.personId) await repo.setInterest(pool(), into.id, from.personId, true);
    await repo.unplaceOffer(pool(), camp.id, from.id);
    await repo.setOfferState(pool(), camp.id, from.id, "merged", into.id);
    return done(res, camp);
  }));
  app.post("/api/camp/desk/feedback/:id/answer", asStaff("camp.host", async (req, res, { camp, userId }) => {
    if (!(await repo.answerFeedback(pool(), camp.id, String(req.params.id), prose(body(req).answer, LIMITS.text), userId))) return refuse(res, 404, "camp.gone", "That one is already gone.");
    return done(res, camp);
  }));

  // ── The desk ──────────────────────────────────────────────────────────────

  app.get("/api/camp/desk", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!(await staffOnly(req, res, "camp.desk"))) return;
    const host = await isHost(req);
    const camp = await repo.currentCamp(pool());
    if (!camp) return refuse(res, 404, "camp.noCamp", "There is no camp to show yet.", undefined, { host });
    const user = await authedUser(req);
    res.json(
      await deskView(pool(), camp, { person: null, host, userId: String(user?.id ?? "") }, {
        timezone: deps.timezone(),
        mailReady: deps.mailReady(),
        guestsCanOpen: effectiveLifecycle(CAMP_MODULE) === "public",
        openLink: openSecret(camp) && `${deps.origin()}${CAMP_PATH}#${CAMP_JOIN_PARAM}=${openSecret(camp)}`,
        nameOf: async (ids) => {
          const out: Record<string, string> = {};
          for (const id of ids) out[id] = String((await members.byId(id))?.name ?? "").split(" ")[0];
          return out;
        },
      }),
    );
  });

  /** The village's own day, and whether a day is further ahead than a camp may be set. */
  const today = (): Day => new Intl.DateTimeFormat("en-CA", { timeZone: deps.timezone() || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now()));
  /** An address typed wrong is said so, and never quietly emptied. */
  const mistyped = (v: unknown): boolean => typeof v === "string" && v.trim() !== "" && cleanAddress(v) === "";
  const badReply = (desk: unknown): boolean => !!desk && typeof desk === "object" && mistyped((desk as Record<string, unknown>).replyTo);
  const tooFar = (day: Day): boolean => day > addDays(today(), CAMP_AHEAD_DAYS);

  /** The first camp, or the next one. The newest is the one the page shows. */
  app.post("/api/camp/desk/start", async (req, res) => {
    if (!(await staffOnly(req, res, "camp.host"))) return;
    const b = body(req);
    const title = line(b.title, 160);
    if (!title) return refuse(res, 400, "camp.campTitle", "Give the camp a name.");
    if (!isDay(b.startsOn) || !isDay(b.endsOn) || daysOf(b.startsOn, b.endsOn).length === 0 || daysOf(b.startsOn, b.endsOn).at(-1) !== b.endsOn) return refuse(res, 400, "camp.campDates", "Choose a first and last day, two weeks apart at most.");
    if (tooFar(b.endsOn)) return refuse(res, 400, "camp.tooFar", "Choose days within the next two years.");
    // A camp that is already over is cleared by the next daily job, with everybody on it.
    if (cameThroughAnAgent(req) && String(b.endsOn) < today()) return refuse(res, 400, "camp.campDates", "Choose a first and last day, two weeks apart at most.");
    // The pages show one camp. The next one waits for this one to end, so a guest list is out of the desk's reach for
    // the ninety days before it is cleared, and never longer.
    const wrong = contactProblem(b.words);
    if (wrong === "whatsapp") return refuse(res, 400, "camp.badWhatsapp", "Write the WhatsApp number with its country code first, like +506 0000 0000.");
    if (wrong === "email" || badReply(b.desk)) return refuse(res, 400, "camp.badAddress", "That email address does not look right.");
    const user = await authedUser(req);
    const id = newId("camp");
    const [startsOn, endsOn] = [b.startsOn, b.endsOn];
    const made = await repo.alone(pool(), "start", async (db) => {
      const running = await repo.currentCamp(db);
      if (running && running.endsOn >= today()) return false;
      await repo.insertCamp(db, { id, title, startsOn, endsOn, words: mergeWords(EMPTY_WORDS, withButtons(EMPTY_WORDS, b.words, cameThroughAnAgent(req))), desk: mergeWords(EMPTY_DESK_WORDS, b.desk), by: String(user?.id ?? "") });
      return true;
    });
    if (made === null) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    if (!made) return refuse(res, 409, "camp.running", "There is a camp already. Start the next one after its last day.");
    res.json({ ok: true, id });
  });

  app.put("/api/camp/desk/settings", asStaff("camp.host", async (req, res, { camp }) => {
    const b = body(req);
    const startsOn: Day = isDay(b.startsOn) ? b.startsOn : camp.startsOn;
    const endsOn: Day = isDay(b.endsOn) ? b.endsOn : camp.endsOn;
    const all = daysOf(startsOn, endsOn);
    if (all.length === 0 || all.at(-1) !== endsOn) return refuse(res, 400, "camp.campDates", "Choose a first and last day, two weeks apart at most.");
    if (tooFar(endsOn)) return refuse(res, 400, "camp.tooFar", "Choose days within the next two years.");
    const wrong = contactProblem(b.words);
    if (wrong === "whatsapp") return refuse(res, 400, "camp.badWhatsapp", "Write the WhatsApp number with its country code first, like +506 0000 0000.");
    if (wrong === "email" || badReply(b.desk)) return refuse(res, 400, "camp.badAddress", "That email address does not look right.");
    const core = "coreFrom" in b ? (typeof b.coreFrom === "string" && b.coreFrom ? b.coreFrom : null) : camp.coreFrom;
    if (core && !all.slice(0, Math.max(1, all.length - 2)).includes(core)) return refuse(res, 400, "camp.coreDays", "The core days have to fit inside the camp.");
    await repo.updateCamp(pool(), camp.id, { title: line(b.title, 160) || camp.title, startsOn, endsOn, coreFrom: core, words: mergeWords(camp.words, withButtons(camp.words, b.words)), desk: mergeWords(camp.desk, b.desk) });
    return done(res, camp);
  }));

  // ── The camp's words, one by one ─────────────────────────────────────────
  //
  // For the agent of whoever holds full access (shared/campTexts.ts says which texts, and which never). A change
  // names what stands there now, so the approval shows old and new, and words that moved since are left alone.
  const textsNow = async (db: Pool | PoolConnection, camp: CampRow) => {
    const [plan, blocks, answers] = [await repo.dayPlans(db, camp.id), await repo.blocksOf(db, camp.id), await repo.answersOf(db, camp.id)];
    return { plan, blocks, answers, ...campTexts({ title: camp.title, words: camp.words, desk: camp.desk, days: daysOf(camp.startsOn, camp.endsOn), plan, blocks, answers }) };
  };

  /** One agent's change: the camp's rows are held, `work` reads what stands, and all it writes is kept or none of it is. Null when the turn did not come. */
  const allOrNone = <D, R>(asked: CampRow, work: (conn: PoolConnection, camp: CampRow) => Promise<{ ok: false; refusal: R } | { ok: true; camp: CampRow; made: D }>) =>
    repo.alone(pool(), "words", async (db) => {
      const conn = db as PoolConnection;
      await conn.beginTransaction();
      try {
        await repo.holdWords(conn, asked.id);
        const did = await work(conn, (await repo.currentCamp(conn)) ?? asked);
        await (did.ok ? conn.commit() : conn.rollback());
        return did;
      } catch (e) {
        await conn.rollback();
        throw e;
      }
    });

  app.get("/api/camp/desk/words", asStaff("camp.host", async (_req, res, { camp }) => {
    res.setHeader("Cache-Control", "no-store");
    const { texts, shared } = await textsNow(pool(), camp);
    // A name two texts share is said, so nobody believes the whole camp was read.
    return res.json({ texts: texts.map((x) => ({ where: x.where, now: x.value })), sharedNames: shared });
  }));

  app.patch("/api/camp/desk/words", asStaff("camp.host", async (req, res, { camp: asked }) => {
    const did = await allOrNone(asked, async (conn, camp) => {
      const { plan, blocks, answers, texts } = await textsNow(conn, camp);
      const read = readTextChanges(body(req).changes, texts);
      if (!read.ok) return read;
      const next = { title: camp.title, words: { ...camp.words }, desk: { ...camp.desk } };
      const [days, times, answered] = [new Map(plan.map((x) => [x.day, x])), new Map(blocks.map((x) => [x.id, x])), new Map(answers.map((x) => [x.id, x]))];
      const touched = new Set<string>();
      for (const { home: h, now } of read.changes) {
        if (h.in === "title") next.title = now;
        else if (h.in === "words") next.words[h.key] = now;
        else if (h.in === "desk") next.desk[h.key] = now;
        else if (h.in === "day") days.set(h.day, { ...(days.get(h.day) ?? { day: h.day, text: "", textEs: "" }), [h.key]: now });
        else if (h.in === "time") times.set(h.id, { ...times.get(h.id)!, [h.key]: now });
        else answered.set(h.id, { ...answered.get(h.id)!, [h.key]: now });
        touched.add(h.in === "day" ? h.day : h.in === "time" || h.in === "answer" ? h.id : "camp");
      }
      if (touched.has("camp")) await repo.updateCamp(conn, camp.id, { startsOn: camp.startsOn, endsOn: camp.endsOn, coreFrom: camp.coreFrom, ...next });
      for (const id of Array.from(touched)) {
        const [d, b, a] = [days.get(id), times.get(id), answered.get(id)];
        if (d) await repo.setDayPlan(conn, camp.id, d);
        if (b) await repo.saveBlock(conn, camp.id, b);
        if (a) await repo.saveAnswer(conn, camp.id, a);
      }
      return { ok: true, camp, made: { changed: read.changes.length, otherLanguageLeft: otherLanguageLeft(read.changes, texts) } };
    });
    if (did === null) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    if (!did.ok) {
      const { code, where } = did.refusal;
      if (code === "moved") return refuse(res, 409, "camp.wordsMoved", "The words at {where} are not the ones you named. Read them again first. Nothing was changed.", { where });
      if (code === "empty") return refuse(res, 400, "camp.wordsEmpty", "Say what {where} should read. Only a person empties a text. Nothing was changed.", { where });
      if (code === "long") return refuse(res, 400, "camp.wordsLong", "That is too long for {where}. Nothing was changed.", { where });
      if (code === "unknown") return refuse(res, 400, "camp.wordsUnknown", "No words of the camp are called {where}. Nothing was changed.", { where });
      return refuse(res, 400, "camp.wordsNone", "Name the words to change, each with what it says and what it should say.");
    }
    return done(res, did.camp, did.made);
  }));

  // ── The camp's week, as one list ─────────────────────────────────────────
  //
  // For the same agent (shared/campSchedule.ts says what a time holds here, and what never). It sends the week as it
  // stands beside the whole new one, so the approval shows what changes, and a week somebody changed since is left alone.
  const markOf = (b: CampBlock): string => placeMark(deps.secret, b);
  app.get("/api/camp/desk/schedule", asStaff("camp.host", async (_req, res, { camp }) => {
    res.setHeader("Cache-Control", "no-store");
    return res.json({ times: campSchedule(await repo.blocksOf(pool(), camp.id), daysOf(camp.startsOn, camp.endsOn), markOf) });
  }));

  app.put("/api/camp/desk/schedule", asStaff("camp.host", async (req, res, { camp: asked }) => {
    const did = await allOrNone(asked, async (conn, camp) => {
      const [blocks, feedback, harvest] = [await repo.blocksOf(conn, camp.id), await repo.feedbackOf(conn, camp.id), await repo.harvestOf(conn, camp.id)];
      const read = readSchedule(req.body, blocks, daysOf(camp.startsOn, camp.endsOn), new Set([...feedback.map((f) => f.about), ...harvest.map((h) => h.blockId)]), markOf);
      if (!read.ok) return read;
      const { save, drop, kept } = read.plan;
      for (const b of drop) await repo.deleteBlock(conn, camp.id, b.id);
      for (const { before, time } of save) await repo.saveBlock(conn, camp.id, { ...(before ?? { id: newId("cb"), place: "", offerId: null }), ...time });
      const added = save.filter((x) => !x.before).length;
      // The card said it before the Yes: a time that goes takes its place with it, and a person writes it again.
      return { ok: true, camp, made: { kept, changed: save.length - added, added, removed: drop.length, placesGone: drop.filter((b) => b.place).map(timeName) } };
    });
    if (did === null) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    if (!did.ok) {
      const { code, when } = did.refusal;
      if (code === "moved") return refuse(res, 409, "camp.scheduleMoved", "The schedule is not the one you named. Read it again first. Nothing was changed.");
      if (code === "held") return refuse(res, 409, "camp.scheduleHeld", "Guests have put something in the time on {when}: a session, or words about it. A person changes that one by hand. Nothing was changed.", { when });
      if (code === "twice") return refuse(res, 400, "camp.scheduleTwice", "Two times on {when} have the same name, so nobody can tell which is which. Leave both as they are, or a person changes them by hand. Nothing was changed.", { when });
      if (code === "day") return refuse(res, 400, "camp.scheduleDay", "The time on {when} is not on one of the camp's days. Nothing was changed.", { when });
      if (code === "time") return refuse(res, 400, "camp.scheduleTime", "The time on {when} needs a start, and an end after it. Nothing was changed.", { when });
      if (code === "title") return refuse(res, 400, "camp.scheduleTitle", "Give the time on {when} a name. Nothing was changed.", { when });
      if (code === "long") return refuse(res, 400, "camp.scheduleLong", "A text of the time on {when} is too long. Nothing was changed.", { when });
      if (code === "field") return refuse(res, 400, "camp.scheduleField", "Send was as the list says it, and each new time with its day, start, end, kind, title, titleEs, text and textEs, and nothing else. The first that differs is {when}. Nothing was changed.", { when });
      if (code === "many") return refuse(res, 400, "camp.scheduleMany", "A week holds {count} times here at most. Nothing was changed.", { count: TIMES_AT_ONCE });
      return refuse(res, 400, "camp.scheduleNone", "Send the week as it stands as was, and the whole new week as now, and nothing else. Only a person empties a week.");
    }
    return done(res, did.camp, did.made);
  }));

  // ── Answers guests gave by email ─────────────────────────────────────────
  //
  // For the same agent, which reads the hosts' inbox (shared/campReplies.ts says what one holds, and that nothing else
  // fits). It writes what a host's own press on the days writes, and only where there is no answer yet: with the list
  // held, so a guest who answers in this very moment is never written over. Who was left out is named and never why.
  app.put("/api/camp/desk/replies", asStaff("camp.host", async (req, res, { camp: asked, userId }) => {
    const did = await allOrNone(asked, async (conn, camp) => {
      const all = daysOf(camp.startsOn, camp.endsOn);
      const read = readReplies(req.body, all);
      if (!read.ok) return read;
      const people = await repo.holdPeople(conn, camp.id);
      const notSaved: string[] = [];
      for (const { name, reply, days } of read.replies) {
        const [p, another] = people.filter((x) => nameKey(x.name) === nameKey(name));
        // Two of one name are both left alone, also where only one of them has a yes: the email may be the other's.
        if (!p || another || !mayEnter(p) || p.reply || !days.every((d) => daysFor(p, all).includes(d))) notSaved.push(name);
        else await repo.updatePerson(conn, camp.id, p.id, patchOf({ reply, days }, all, true, userId)!);
      }
      return { ok: true, camp, made: { saved: read.replies.length - notSaved.length, notSaved } };
    });
    if (did === null) return refuse(res, 429, "camp.slowDown", "That's a lot at once. Try again in a little while.");
    if (!did.ok) {
      const { code, n } = did.refusal;
      if (code === "day") return refuse(res, 400, "camp.repliesDay", "Answer {n} names a day that is not one of the camp's. Nothing was saved.", { n });
      if (code === "twice") return refuse(res, 400, "camp.repliesTwice", "Answer {n} has the same name as one before it. Nothing was saved.", { n });
      return refuse(res, 400, "camp.repliesShape", "Send replies as a list of 1 to {count} answers, each with name, reply and days, and nothing else. A reply is coming, with each day once, or cant, with no days. Nothing was saved.", { count: REPLIES_AT_ONCE });
    }
    return done(res, did.camp, did.made);
  }));

  app.put("/api/camp/desk/days/:day", asStaff("camp.desk", async (req, res, { camp }) => {
    const day = String(req.params.day);
    if (!daysOf(camp.startsOn, camp.endsOn).includes(day)) return refuse(res, 404, "camp.notADay", "That is not one of the camp's days.");
    const before = (await repo.dayPlans(pool(), camp.id)).find((d) => d.day === day);
    const b = body(req);
    await repo.setDayPlan(pool(), camp.id, { day, text: "text" in b ? prose(b.text, LIMITS.text) : (before?.text ?? ""), textEs: "textEs" in b ? prose(b.textEs, LIMITS.text) : (before?.textEs ?? "") });
    return done(res, camp);
  }));

  app.post("/api/camp/desk/answers", asStaff("camp.desk", async (req, res, { camp }) => {
    const b = body(req);
    const all = await repo.answersOf(pool(), camp.id);
    const before = all.find((a) => a.id === b.id);
    // A form sends only what was changed, so a question somebody removed meanwhile must not come back as those few words.
    if (b.id && !before) return refuse(res, 404, "camp.gone", "That one is already gone.");
    const x = { ...before, ...b } as Record<string, unknown>;
    const text = line(x.text, LIMITS.short);
    if (!text) return refuse(res, 400, "camp.noQuestion", "Write what guests ask first.");
    const id = before?.id ?? newId("cq");
    await repo.saveAnswer(pool(), camp.id, { id, text, textEs: line(x.textEs, LIMITS.short), answer: prose(x.answer, LIMITS.text), answerEs: prose(x.answerEs, LIMITS.text), shown: x.shown === true, sort: before?.sort ?? Math.max(0, ...all.map((a) => a.sort)) + 1 });
    return done(res, camp, { id });
  }));
  app.delete("/api/camp/desk/answers/:id", asStaff("camp.desk", async (req, res, { camp }) => {
    if (!(await repo.deleteAnswer(pool(), camp.id, String(req.params.id)))) return refuse(res, 404, "camp.gone", "That one is already gone.");
    return done(res, camp);
  }));

  // ── People ────────────────────────────────────────────────────────────────

  /** What the desk may change about somebody, and what takes a host: deciding, and their address. The core team holds a place without a vote, so moving anybody into it or out of it is deciding. */
  function patchOf(b: Record<string, unknown>, all: readonly Day[], host: boolean, userId: string, before?: PersonRow): PersonPatch | null {
    const p: PersonPatch = {};
    if (!host && oneOf(GROUPS, b.group) && (b.group === "core") !== (before?.group === "core")) return null;
    if ("name" in b) p.name = line(b.name, LIMITS.name);
    if ("greet" in b) p.greet = line(b.greet, 60);
    if ("role" in b) p.role = line(b.role, LIMITS.role);
    if ("note" in b) p.note = prose(b.note, LIMITS.note);
    if (oneOf(GROUPS, b.group)) p.group = b.group;
    if ("seats" in b) p.seats = Math.min(60, Math.max(1, Math.round(Number(b.seats)) || 1));
    if (oneOf(PROPOSALS, b.proposal)) p.proposal = b.proposal;
    if ("lead" in b) p.lead = line(b.lead, 40);
    if ("invitedDays" in b) p.invitedDays = cleanDays(b.invitedDays, all);
    for (const [k, by, when] of [["invited", "invitedBy", "invitedAt"], ["emailed", "emailedBy", "emailedAt"], ["kind", "kindBy", "kindAt"]] as const) {
      if (typeof b[k] !== "boolean") continue;
      if (k === "invited" && before && cameByLink(before)) continue; // how they came is not a tick to take away
      p[k] = b[k];
      p[by] = b[k] ? userId : null;
      p[when] = b[k];
      if (k === "emailed") p.emailTryAt = false; // somebody has said what happened
    }
    if ("reply" in b || "days" in b) {
      const days = cleanDays(b.days, all);
      const reply = oneOf(REPLIES, b.reply) ? b.reply : days.length ? "coming" : "";
      p.reply = reply;
      p.days = reply === "coming" ? days : [];
    }
    if (oneOf(DECISIONS, b.decision)) {
      if (!host) return null;
      p.decision = b.decision;
      p.decidedBy = b.decision ? userId : null;
      p.decidedAt = b.decision !== "";
    }
    if ("email" in b) {
      if (!host) return null;
      const email = cleanAddress(b.email);
      p.emailAddedAt = false; // a host's own word on the address from here
      p.email = email || null;
      p.emailKey = email ? emailKeyOf(email) : null;
    }
    return p;
  }

  /** One address is one person's way in, so two rows never share one. */
  const taken = async (camp: CampRow, p: PersonPatch, except = ""): Promise<boolean> => typeof p.emailKey === "string" && (await repo.peopleAt(pool(), camp.id, p.emailKey)).some((x) => x.id !== except);

  app.post("/api/camp/desk/people", asStaff("camp.desk", async (req, res, { camp, userId }) => {
    const host = await isHost(req);
    const p = patchOf(body(req), daysOf(camp.startsOn, camp.endsOn), host, userId);
    if (!p) return refuse(res, 403, "camp.hostsOnly", "Deciding, and changing somebody's email, is for the people who host the camp.");
    if (!p.name) return refuse(res, 400, "camp.noName", "Who is it?");
    if (host && mistyped(body(req).email)) return refuse(res, 400, "camp.badAddress", "That email address does not look right.");
    if (await taken(camp, p)) return refuse(res, 409, "camp.addressTaken", "Somebody else on the list has that email.");
    const all = await repo.peopleOf(pool(), camp.id);
    if (all.length >= LIMITS.people) return refuse(res, 409, "camp.listFull", "A camp holds {count} names.", { count: LIMITS.people });
    const id = newId("cp");
    await repo.insertPerson(pool(), camp.id, id, { ...p, sort: Math.max(0, ...all.map((x) => x.sort)) + 1 });
    return done(res, camp, { id });
  }));

  app.patch("/api/camp/desk/people/:id", asStaff("camp.desk", async (req, res, { camp, userId }) => {
    const before = await repo.personById(pool(), camp.id, String(req.params.id));
    if (!before) return refuse(res, 404, "camp.personGone", "They are no longer on the list.");
    const p = patchOf(body(req), daysOf(camp.startsOn, camp.endsOn), await isHost(req), userId, before);
    if (!p) return refuse(res, 403, "camp.hostsOnly", "Deciding, and changing somebody's email, is for the people who host the camp.");
    if ("name" in p && !p.name) return refuse(res, 400, "camp.noName", "Who is it?");
    if ("email" in p && mistyped(body(req).email)) return refuse(res, 400, "camp.badAddress", "That email address does not look right.");
    if (await taken(camp, p, before.id)) return refuse(res, 409, "camp.addressTaken", "Somebody else on the list has that email.");
    await repo.updatePerson(pool(), camp.id, before.id, p);
    // The address was wrong, or is somebody else's now: whoever was written to at the old one is let out and forgotten.
    if ("email" in p && before.email && p.email !== before.email) {
      await repo.newPass(pool(), camp.id, before.id);
      await forgetMailTo(pool(), before.email);
    }
    return done(res, camp);
  }));

  app.delete("/api/camp/desk/people/:id", asStaff("camp.host", async (req, res, { camp }) => {
    const p = await repo.personById(pool(), camp.id, String(req.params.id));
    if (!p || !(await removeGuest(pool(), p))) return refuse(res, 404, "camp.personGone", "They are no longer on the list.");
    return done(res, camp);
  }));

  app.put("/api/camp/desk/people/:id/vote", asStaff("camp.desk", async (req, res, { camp, userId }) => {
    const v = body(req).vote;
    if (v !== "" && !oneOf(VOTES, v)) return refuse(res, 400, "camp.badVote", "Up, down, or sit out.");
    if (!userId || !(await repo.personById(pool(), camp.id, String(req.params.id)))) return refuse(res, 404, "camp.personGone", "They are no longer on the list.");
    await repo.setVote(pool(), camp.id, String(req.params.id), userId, v);
    return done(res, camp);
  }));

  /** What guests told only the hosts, with the address each was invited at. */
  app.get("/api/camp/desk/private", asStaff("camp.host", async (_req, res, { camp }) => {
    res.setHeader("Cache-Control", "no-store");
    return res.json({ people: (await repo.peopleOf(pool(), camp.id)).map(privateOf) });
  }));

  function linkFor(p: PersonRow): string {
    return `${deps.origin()}${CAMP_PATH}#${CAMP_KEY_PARAM}=${encodeURIComponent(signLink("camp_guest", { i: p.id, v: p.passVersion }, CAMP_LINK_DAYS, { now: now() }))}`;
  }
  const invitee = async (camp: CampRow, id: string, res: Response): Promise<PersonRow | null> => {
    const p = await repo.personById(pool(), camp.id, id);
    if (!p) {
      refuse(res, 404, "camp.personGone", "They are no longer on the list.");
      return null;
    }
    if (!mayEnter(p)) {
      refuse(res, 409, "camp.noYes", "They have no yes yet, so there is nothing to open for them.");
      return null;
    }
    return p;
  };

  /** One person's private link, and with `fresh`, a new one that puts every older one out of use. */
  app.post("/api/camp/desk/people/:id/link", asStaff("camp.host", async (req, res, { camp }) => {
    let p = await invitee(camp, String(req.params.id), res);
    if (!p) return;
    if (body(req).fresh === true) {
      await repo.newPass(pool(), camp.id, p.id);
      // An address added through the old link goes with it, or whoever had that link could still ask for a way in. Read
      // after the pass has moved: from here the old link adds nothing more, so none slips in between.
      p = (await repo.personById(pool(), camp.id, p.id)) ?? p;
      if (p.emailAddedAt) {
        await repo.updatePerson(pool(), camp.id, p.id, { email: null, emailKey: null, emailAddedAt: false });
        await forgetMailTo(pool(), p.email);
      }
      p = (await repo.personById(pool(), camp.id, p.id))!;
    }
    res.setHeader("Cache-Control", "no-store");
    return res.json({ link: linkFor(p) });
  }));

  /** The invitation, to one person, on a host's press. */
  app.post("/api/camp/desk/people/:id/send", asStaff("camp.host", async (req, res, { camp, userId }) => {
    const p = await invitee(camp, String(req.params.id), res);
    if (!p) return;
    if (!p.email) return refuse(res, 409, "camp.noAddress", "There is no email for them yet.");
    if (!camp.desk.subject || !camp.desk.message) return refuse(res, 409, "camp.noEmailWords", "Write the email first, in Camp settings.");
    if (!deps.mailReady()) return refuse(res, 503, "camp.noMail", "Email is not set up here yet.");
    // Somebody who read the email before pressing sends the one they read, or nothing.
    const { again, subject, message } = body(req);
    if ((typeof subject === "string" && subject !== camp.desk.subject) || (typeof message === "string" && message !== camp.desk.message)) return refuse(res, 409, "camp.emailMoved", "The email has changed since you read it. Nothing was sent. Read it again first.");
    const unsure = () => refuse(res, 409, "camp.sendUnsure", "An email to them was started, and we don't know whether it went. Ask them, or send it again from Walk the list.");
    if (p.emailed && again !== true) return refuse(res, 409, "camp.alreadySent", "They have had this email. Press send again to send it once more.");
    // An invitation is the village writing first, so a person who asked it to stop, or whose address bounced, is left alone.
    if (await deps.stopped(emailKeyOf(p.email))) return refuse(res, 409, "camp.stopped", "They asked this village for no email, or email to them came back. Reach them another way.");
    if (await overLimit(`camp-send:${camp.id}`, 150, HOUR)) return refuse(res, 429, "camp.tooMuchMail", "That's a lot of email in an hour. Try again in a little while.");
    const link = linkFor(p);
    const filled = fillMessage(camp.desk.message, p, link, deps.projectName());
    const { text, html } = await invitationEmail(pool(), { origin: deps.origin(), village: deps.projectName(), subject: camp.desk.subject, title: camp.title, words: filled, link });
    // Claimed before it goes, so a second press while this one is on its way sends nothing.
    if (!(await repo.claimInvitation(pool(), camp.id, p.id, again === true))) {
      return again === true || (await repo.personById(pool(), camp.id, p.id))?.emailed ? refuse(res, 409, "camp.alreadySent", "They have had this email. Press send again to send it once more.") : unsure();
    }
    const sent = await deps.sendEmail({ to: [p.email], origin: "camp.invite", subject: camp.desk.subject, text, html, ...(camp.desk.replyTo ? { replyTo: camp.desk.replyTo } : {}) }).catch(() => ({ sent: false, reason: "failed" }));
    // The provider gave no answer in time, so nobody knows: it stays open, as when a server stops in between, and is never sent a second time unasked.
    if (!sent.sent && sent.reason === "failed") {
      await leftMeanwhile(camp, p);
      return unsure();
    }
    // Sent, or refused by the mail door: either way it is known now.
    await repo.updatePerson(pool(), camp.id, p.id, sent.sent ? { emailed: true, emailedBy: userId, emailedAt: true, emailTryAt: false } : { emailTryAt: false });
    await leftMeanwhile(camp, p);
    if (!sent.sent) return refuse(res, 502, "camp.notSent", "The email did not go out. Try again in a minute.");
    return done(res, camp);
  }));

  /** A camp file fills in what is still empty here, and never writes over a word, a day, an answer or a time. How many it filled. */
  async function fillFrom(camp: CampRow, file: CampFile, byAgent: boolean): Promise<number> {
    const [plans, answers, blocks] = await Promise.all([repo.dayPlans(pool(), camp.id), repo.answersOf(pool(), camp.id), repo.blocksOf(pool(), camp.id)]);
    const empty = (v: unknown) => (Array.isArray(v) ? v.length === 0 : !v);
    const words = withButtons(camp.words, Object.fromEntries(Object.entries(file.words).filter(([k]) => empty(camp.words[k as keyof typeof camp.words]))), byAgent);
    const desk = Object.fromEntries(Object.entries(file.desk).filter(([k]) => empty(camp.desk[k as keyof typeof camp.desk])));
    let n = Object.keys(words).length + Object.keys(desk).length;
    if (n > 0) await repo.updateCamp(pool(), camp.id, { title: camp.title, startsOn: camp.startsOn, endsOn: camp.endsOn, coreFrom: camp.coreFrom, words: mergeWords(camp.words, words), desk: mergeWords(camp.desk, desk) });
    for (const d of file.plan) {
      const now = plans.find((x) => x.day === d.day);
      if (now && (now.text || now.textEs)) continue;
      await repo.setDayPlan(pool(), camp.id, d);
      n++;
    }
    let sort = Math.max(0, ...answers.map((a) => a.sort));
    for (const a of file.answers) {
      if (answers.some((x) => x.text.toLowerCase() === a.text.toLowerCase())) continue;
      await repo.saveAnswer(pool(), camp.id, { id: newId("cq"), ...a, sort: ++sort });
      n++;
    }
    if (blocks.length === 0) {
      for (const b of file.blocks) {
        await repo.saveBlock(pool(), camp.id, { id: newId("cb"), ...b, offerId: null });
        n++;
      }
    }
    return n;
  }

  /** A pasted list. Somebody already here by name or address is updated only where the desk has nothing yet. */
  app.post("/api/camp/desk/import", asStaff("camp.host", async (req, res, { camp, userId }) => {
    const all = daysOf(camp.startsOn, camp.endsOn);
    // Pasted words, or a prepared camp as it is: an agent sends the file itself, so its approval card reads as a file.
    const b = body(req);
    const raw = b.file && typeof b.file === "object" ? JSON.stringify(b.file) : String(b.list ?? "");
    const agent = cameThroughAnAgent(req);
    // A guest's own answer, and the marks that say somebody wrote to them, are never an agent's to state here (30 Dec
    // 2026). An answer given by email has a door of its own, which says no more than that (`desk/replies`).
    const incoming = readImport(raw, all).map((r) => (agent ? { ...r, reply: "" as const, days: [], invited: false, emailed: false } : r));
    const file = readCampFile(raw, all);
    const filled = file ? await fillFrom(camp, file, agent) : 0;
    if (incoming.length === 0 && filled === 0) return refuse(res, 400, "camp.emptyList", "Nothing to bring in. Paste one person a line, as name, email.");
    const here = await repo.peopleOf(pool(), camp.id);
    let sort = Math.max(0, ...here.map((x) => x.sort));
    const used = new Set(here.filter((p) => p.email).map((p) => emailKeyOf(p.email)));
    let added = 0;
    let updated = 0;
    for (const r of incoming) {
      const key = r.email ? emailKeyOf(r.email) : "";
      const old = here.find((p) => (key && p.email && emailKeyOf(p.email) === key) || p.name.toLowerCase() === r.name.toLowerCase());
      if (old) {
        // Whoever holds an address can ask for a way in, so an agent never gives one to somebody already here (30 Dec 2026).
        if (!agent && !old.email && key && !used.has(key)) {
          used.add(key);
          await repo.updatePerson(pool(), camp.id, old.id, { email: r.email, emailKey: key });
          updated++;
        }
        continue;
      }
      if (here.length + added >= LIMITS.people) break;
      const id = newId("cp");
      // Two people at one address in the list: the first keeps it, because an address is one person's way in.
      const theirs = key !== "" && !used.has(key);
      if (theirs) used.add(key);
      await repo.insertPerson(pool(), camp.id, id, {
        ...r,
        email: theirs ? r.email : null,
        emailKey: theirs ? key : null,
        sort: ++sort,
        decidedBy: r.decision ? userId : null,
        decidedAt: r.decision !== "",
        invitedBy: r.invited ? userId : null,
        invitedAt: r.invited,
        emailedBy: r.emailed ? userId : null,
        emailedAt: r.emailed,
        days: r.reply === "coming" ? r.days : [],
      });
      added++;
    }
    return done(res, camp, { added, updated, filled });
  }));
}
