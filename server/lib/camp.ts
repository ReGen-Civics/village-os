/**
 * THE CAMP, SERVER SIDE: the pass a guest's device carries, the code that lets them in, what each reader is
 * sent, and what leaves when a person does. The contract is shared/camp.ts, the SQL server/repos/camp.ts.
 *
 * THE PASS. `<person id>.<version>.<expiry ms>.<HMAC-SHA256>`, HttpOnly, SameSite=Lax. The signature proves
 * this server wrote it, and the version must still be the row's: a host who gives somebody a new link moves
 * the version, and every device let in under the old one is out. A person whose yes is withdrawn is out at
 * once too, because every read asks the row.
 *
 * THE CODE. Six digits, kept only as a hash with the ask's own id in it, good for `CAMP_CODE_MINUTES` and
 * `CAMP_CODE_TRIES` tries. The door answers the same words whether or not the address is on the list.
 *
 * THE OPEN LINK. Its secret is 192 random bits, kept in the camp's own row, a host's to read and nobody else's, and
 * compared in constant time. The code somebody asks for by it is bound to that secret, their address and the name they
 * typed (`hashJoin`), so it proves those three together: once the link is closed or replaced it matches nothing.
 *
 * THE GUEST'S VIEW IS AN ALLOW-LIST. `guestView` names every field it sends. Nothing spreads a row into it,
 * so a column added to `camp_people` tomorrow reaches no guest until somebody writes it here.
 */
import crypto from "node:crypto";
import type { Pool } from "mysql2/promise";
import {
  CAMP_COOKIE,
  CAMP_CLEAR_DAYS,
  CAMP_FORGET_DAYS,
  CAMP_PASS_DAYS,
  comingOf,
  daysOf,
  isAside,
  isComing,
  mayEnter,
  perDay,
  runsOf,
  totalsOf,
  type CampFeedback,
  type CampHarvest,
  type CampOffer,
  type CampPerson,
  type CampPrivate,
  type CampRsvp,
  type CampVote,
  type Day,
  type DeskView,
  type GuestView,
  OPEN_LINK,
  WHO_FROM,
} from "../../shared/camp";
import { reachOf } from "../../shared/campContact";
import { campPictures } from "../../shared/campPictures";
import { emailKeyOf } from "../../shared/comms/address";
import { extrasFor } from "../repos/memberEmails";
import { hasAccountAt } from "../repos/portalEntries";
import { forgetLapsedGuestLists } from "../repos/agentWriteConfirmations";
import * as repo from "../repos/camp";
import type { CampRow, PersonRow } from "../repos/camp";

const PASS_MS = CAMP_PASS_DAYS * 86_400_000;

export const newId = (prefix: string): string => `${prefix}-${crypto.randomBytes(9).toString("hex")}`;

// ── The pass ────────────────────────────────────────────────────────────────

function mac(secret: string, label: string, value: string): string {
  const key = crypto.createHmac("sha256", secret).update(`village-os/${label}/v1`).digest();
  return crypto.createHmac("sha256", key).update(value).digest("base64url");
}
const same = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export function signPass(secret: string, personId: string, version: number, now: number): string {
  const body = `${personId}.${version}.${now + PASS_MS}`;
  return `${body}.${mac(secret, "camp-pass", body)}`;
}

export function readPass(secret: string, value: string | null | undefined, now: number): { personId: string; version: number } | null {
  if (!value || value.length > 300) return null;
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const [personId, version, exp, sig] = parts;
  if (!/^cp-[0-9a-f]{18}$/.test(personId) || !/^\d{1,9}$/.test(version) || !/^\d{1,16}$/.test(exp)) return null;
  if (Number(exp) <= now || !same(mac(secret, "camp-pass", `${personId}.${version}.${exp}`), sig)) return null;
  return { personId, version: Number(version) };
}

export const cookieHeader = (name: string, value: string, maxAgeMs: number, secure: boolean): string =>
  `${name}=${encodeURIComponent(value)}; Max-Age=${Math.max(0, Math.floor(maxAgeMs / 1000))}; Path=/api/camp; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
export const passCookie = (value: string, secure: boolean): string => cookieHeader(CAMP_COOKIE, value, value ? PASS_MS : 0, secure);

// ── The code ────────────────────────────────────────────────────────────────

export const makeCode = (): string => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
/** The row's version is in the hash, so a code made before an address was corrected or a link replaced matches nothing after. */
export const hashCode = (secret: string, askId: string, version: number, code: string): string => mac(secret, "camp-code", `${askId}.${version}.${code}`);
export const codeMatches = (secret: string, askId: string, version: number, code: string, hash: string): boolean => same(hashCode(secret, askId, version, code), hash);
/** What stands for a time's place where the place itself is not said: it tells nothing of it, not even that two are the same, and it changes with it. */
export const placeMark = (secret: string, b: { id: string; place: string }): string => mac(secret, "camp-place", `${b.id}.${b.place}`).slice(0, 12);
/** A code that proves an address a guest is adding. The address is in the hash, so it proves that one alone, and it opens no door. */
export const hashOwn = (secret: string, askId: string, version: number, emailKey: string, code: string): string => mac(secret, "camp-own-address", `${askId}.${version}.${emailKey}.${code}`);
export const ownMatches = (secret: string, askId: string, version: number, emailKey: string, code: string, hash: string): boolean => same(hashOwn(secret, askId, version, emailKey, code), hash);
/** A new secret for the camp's open link. */
export const makeJoin = (): string => crypto.randomBytes(24).toString("base64url");
/** Whether what a visitor brought is the open link's secret. A closed link has none, and matches nothing. */
export const joinMatches = (join: string, brought: unknown): boolean => join !== "" && typeof brought === "string" && same(join, brought);
/** A code asked for by the open link. The link's secret, the address and the name are all in the hash, each its own part of a list, so no two of them can be read as one. */
export const hashJoin = (secret: string, x: { askId: string; join: string; emailKey: string; name: string }, code: string): string => mac(secret, "camp-join", JSON.stringify([x.askId, x.join, x.emailKey, x.name, code]));
export const joinCodeMatches = (secret: string, x: { askId: string; join: string; emailKey: string; name: string }, code: string, hash: string): boolean => same(hashJoin(secret, x, code), hash);
/** An address as the hourly budgets count it, so no budget holds anybody's address. */
export const budgetOf = (secret: string, emailKey: string): string => mac(secret, "camp-budget", emailKey).slice(0, 24);

// ── What each reader is sent ────────────────────────────────────────────────

export const firstName = (p: Pick<PersonRow, "name" | "greet">): string => p.greet || p.name.split(" ")[0] || p.name;

export const rsvpOf = (p: PersonRow): CampRsvp => ({
  reply: p.reply,
  days: p.days,
  shareName: p.shareName,
  sleeping: p.sleeping,
  ride: p.ride,
  rideSeats: p.rideSeats,
  rideFrom: p.rideFrom,
  withCount: p.withCount,
  withNote: p.withNote,
  food: p.food,
  photos: p.photos,
  whatsapp: p.whatsapp,
  forHosts: p.forHosts,
});

/** The days a person is asked for: every day, unless the desk named some. */
export const daysFor = (p: Pick<PersonRow, "invitedDays">, all: readonly Day[]): Day[] => {
  const some = all.filter((d) => p.invitedDays.includes(d));
  return some.length ? some : [...all];
};

export const deskPerson = (p: PersonRow): CampPerson => ({
  id: p.id,
  name: p.name,
  greet: p.greet,
  role: p.role,
  note: p.note,
  group: p.group,
  sort: p.sort,
  seats: p.seats,
  decision: p.decision,
  decidedBy: p.decidedBy,
  decidedAt: p.decidedAt,
  proposal: p.proposal,
  lead: p.lead,
  invited: p.invited,
  invitedBy: p.invitedBy,
  invitedAt: p.invitedAt,
  emailed: p.emailed,
  emailedBy: p.emailedBy,
  emailedAt: p.emailedAt,
  emailUnsure: p.emailUnsure,
  kind: p.kind,
  kindBy: p.kindBy,
  kindAt: p.kindAt,
  reply: p.reply,
  days: p.days,
  invitedDays: p.invitedDays,
  hasEmail: p.email !== "",
  emailAddedAt: p.emailAddedAt,
  openedAt: p.openedAt,
});

export const privateOf = (p: PersonRow): CampPrivate => ({
  id: p.id,
  email: p.email,
  whatsapp: p.whatsapp,
  food: p.food,
  sleeping: p.sleeping,
  ride: p.ride,
  rideSeats: p.rideSeats,
  rideFrom: p.rideFrom,
  withCount: p.withCount,
  withNote: p.withNote,
  photos: p.photos,
  forHosts: p.forHosts,
});

interface Reader {
  person: PersonRow | null;
  /** A host reads names a guest kept to themselves, and words meant for the hosts. */
  host: boolean;
}

/** What people wrote, as one reader may see it. */
async function spoken(pool: Pool, camp: CampRow, people: readonly PersonRow[], reader: Reader): Promise<{ offers: CampOffer[]; feedback: CampFeedback[]; harvest: CampHarvest[] }> {
  const byId = new Map(people.map((p) => [p.id, p]));
  const meId = reader.person?.id ?? "";
  const by = (id: string | null): string => {
    const p = id ? byId.get(id) : undefined;
    return p && (reader.host || (p.shareName && mayEnter(p)) || p.id === meId) ? firstName(p) : "";
  };
  const [offers, interest, feedback, harvest] = await Promise.all([repo.offersOf(pool, camp.id), repo.interestOf(pool, camp.id), repo.feedbackOf(pool, camp.id), repo.harvestOf(pool, camp.id)]);
  const would = new Map<string, Set<string>>();
  for (const i of interest) (would.get(i.offerId) ?? would.set(i.offerId, new Set()).get(i.offerId)!).add(i.personId);
  return {
    offers: offers
      .filter((o) => o.state !== "merged" || reader.host || o.personId === meId)
      .map((o) => ({
        id: o.id,
        kind: o.kind,
        title: o.title,
        text: o.text,
        minutes: o.minutes,
        needs: o.needs,
        forBlock: o.forBlock,
        state: o.state,
        mergedInto: o.mergedInto,
        by: by(o.personId),
        mine: !!meId && o.personId === meId,
        interest: would.get(o.id)?.size ?? 0,
        interested: !!meId && !!would.get(o.id)?.has(meId),
        createdAt: o.createdAt,
      })),
    feedback: feedback
      .filter((f) => f.open || reader.host || (!!meId && f.personId === meId))
      .map((f) => ({ id: f.id, text: f.text, about: f.about, open: f.open, by: by(f.personId), mine: !!meId && f.personId === meId, answer: f.answer, createdAt: f.createdAt })),
    harvest: harvest.map((h) => ({ id: h.id, blockId: h.blockId, learned: h.learned, needed: h.needed, carried: h.carried, by: by(h.personId), mine: !!meId && h.personId === meId, createdAt: h.createdAt })),
  };
}

export async function guestView(pool: Pool, camp: CampRow, reader: Reader & { desk: boolean; name: string }, timezone: string): Promise<GuestView> {
  const all = daysOf(camp.startsOn, camp.endsOn);
  const people = await repo.peopleOf(pool, camp.id);
  // Only somebody who still has the yes is counted or named to the others.
  const coming = comingOf(people.filter(mayEnter));
  const [plan, blocks, answers, said] = await Promise.all([repo.dayPlans(pool, camp.id), repo.blocksOf(pool, camp.id), repo.answersOf(pool, camp.id), spoken(pool, camp, people, reader)]);
  const p = reader.person;
  const mineDays = p ? daysFor(p, all) : all;
  const w = camp.words;
  const confirmed = coming.reduce((n, c) => n + c.seats, 0);
  const enough = confirmed >= WHO_FROM;
  return {
    rev: camp.rev,
    title: camp.title,
    startsOn: camp.startsOn,
    endsOn: camp.endsOn,
    days: all,
    mineDays,
    coreFrom: camp.coreFrom,
    timezone,
    words: { doorLine: "", purpose: w.purpose, purposeEs: w.purposeEs, about: w.about, aboutEs: w.aboutEs, expect: w.expect, expectEs: w.expectEs, host: w.host, hostEs: w.hostEs, contact: w.contact, whatsapp: "", email: "", place: w.place, pictures: "" },
    pictures: campPictures(w.pictures, all),
    reach: reachOf(w),
    plan: plan.filter((d) => all.includes(d.day)),
    blocks: blocks.filter((b) => all.includes(b.day)),
    ...said,
    answers: answers.filter((a) => a.shown && a.answer).map((a) => ({ id: a.id, text: a.text, textEs: a.textEs, answer: a.answer, answerEs: a.answerEs })),
    confirmed: enough ? confirmed : 0,
    guests: enough ? people.filter((x) => x.shareName && mayEnter(x) && isComing(x) && !isAside(x)).map((x) => ({ name: firstName(x), days: x.days })) : [],
    perDay: perDay(all, coming),
    runs: runsOf(all, coming),
    me: p ? { name: firstName(p), seats: p.seats, hasEmail: p.email !== "", rsvp: rsvpOf(p), calendar: "" } : { name: reader.name, seats: 0, hasEmail: true, rsvp: { ...rsvpOf(NOBODY) }, calendar: "" },
    onList: !!p,
    host: reader.host,
    desk: reader.desk,
  };
}

const NOBODY = { reply: "", days: [], shareName: false, sleeping: "", ride: "", rideSeats: 0, rideFrom: "", withCount: 0, withNote: "", food: "", photos: "", whatsapp: "", forHosts: "" } as unknown as PersonRow;

export async function deskView(
  pool: Pool,
  camp: CampRow,
  reader: Reader & { userId: string },
  x: { timezone: string; mailReady: boolean; guestsCanOpen: boolean; openLink: string; nameOf(ids: string[]): Promise<Record<string, string>> },
): Promise<DeskView> {
  const all = daysOf(camp.startsOn, camp.endsOn);
  const people = await repo.peopleOf(pool, camp.id);
  const [votes, plan, blocks, answers, said] = await Promise.all([repo.votesOf(pool, camp.id), repo.dayPlans(pool, camp.id), repo.blocksOf(pool, camp.id), repo.answersOf(pool, camp.id), spoken(pool, camp, people, reader)]);
  const coming = comingOf(people);
  const byPerson: Record<string, Record<string, CampVote>> = {};
  const ids = new Set<string>();
  for (const v of votes) {
    (byPerson[v.personId] ??= {})[v.voterId] = v.vote;
    ids.add(v.voterId);
  }
  for (const p of people) for (const id of [p.decidedBy, p.invitedBy, p.emailedBy, p.kindBy]) if (id && id !== OPEN_LINK) ids.add(id);
  return {
    rev: camp.rev,
    id: camp.id,
    title: camp.title,
    startsOn: camp.startsOn,
    endsOn: camp.endsOn,
    days: all,
    coreFrom: camp.coreFrom,
    timezone: x.timezone,
    words: camp.words,
    desk: camp.desk,
    people: people.map(deskPerson),
    totals: totalsOf(people),
    perDay: perDay(all, coming),
    runs: runsOf(all, coming),
    votes: byPerson,
    names: await x.nameOf(Array.from(ids)),
    me: reader.userId,
    host: reader.host,
    plan,
    answers,
    blocks,
    ...said,
    mailReady: x.mailReady,
    guestsCanOpen: x.guestsCanOpen,
    ...(reader.host ? { openLink: x.openLink } : {}),
  };
}

// ── Leaving ─────────────────────────────────────────────────────────────────

/**
 * One guest leaves the list, with every answer, vote and code, and the village's record of the camp's emails to them
 * goes too (`repo.forgetCampMail`), unless another camp still has the address. What they offered or said to everyone
 * stays with no name on it.
 */
export async function removeGuest(pool: Pool, p: Pick<PersonRow, "id" | "campId" | "email">): Promise<boolean> {
  const gone = await repo.deletePerson(pool, p.campId, p.id);
  if (p.email) await forgetMailTo(pool, p.email);
  return gone;
}

/**
 * The village's record of the camp's emails to an address nobody on any list has now. Only the camp's own emails lose who
 * they went to. The address-book entry goes when the camp made it and nothing else in the village holds on to it.
 */
export async function forgetMailTo(pool: Pool, email: string): Promise<void> {
  const key = emailKeyOf(email);
  if (!key || (await repo.rowsAt(pool, key)).length > 0) return;
  await repo.blankCampMail(pool, key);
  if (!(await hasAccountAt(pool, key))) await repo.dropCampContact(pool, key);
}

/**
 * A member's account is erased, or an address asks to be forgotten. `emailKey` is an address the person has
 * PROVED is theirs. Their row on any camp's list goes, with every answer on it, and so does their address where a camp
 * asked for replies at it. For a member, the votes they gave go too and their name comes off what
 * they decided or sent. Safe to run twice.
 */
export async function forgetCampPerson(pool: Pool, who: { userId?: string | null; emailKey?: string | null }): Promise<number> {
  const mine = who.emailKey ? await repo.rowsAt(pool, who.emailKey) : [];
  for (const p of mine) {
    await removeGuest(pool, p);
    await repo.bump(pool, p.campId);
  }
  if (who.emailKey) await repo.forgetReplyAddress(pool, who.emailKey);
  if (who.userId) await repo.forgetStaff(pool, who.userId);
  return mine.length;
}

/** The guest list and everything written to the hosts only, for one camp. */
async function clearCamp(pool: Pool, id: string): Promise<number> {
  const people = await repo.peopleOf(pool, id);
  for (const p of people) await removeGuest(pool, p);
  await repo.clearLeftovers(pool, id);
  await repo.clearHostDetails(pool, id);
  await repo.bump(pool, id);
  return people.length;
}

/** The extra addresses a member confirmed (0430), as match keys: a camp may have invited them at one of those. */
export async function extraKeysOf(pool: Pool, userId: string): Promise<string[]> {
  return (await extrasFor(pool, userId)).filter((x) => x.verifiedAt).map((x) => emailKeyOf(x.email)).filter(Boolean);
}

/** Every address an account has proved it reads: its main one, and each extra. */
async function provedKeysOf(pool: Pool, user: { id: unknown; email?: unknown; emailVerifiedAt?: unknown }): Promise<string[]> {
  const main = user.emailVerifiedAt ? emailKeyOf(String(user.email ?? "")) : "";
  return Array.from(new Set([main, ...(await extraKeysOf(pool, String(user.id)))])).filter(Boolean);
}

/** What the camp holds about a member, for their own export: never the votes or the desk's notes about them. */
export async function exportCampPerson(pool: Pool, user: { id: unknown; email?: unknown; emailVerifiedAt?: unknown }): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (const key of await provedKeysOf(pool, user)) for (const p of await repo.rowsAt(pool, key)) out.push({ name: p.name, email: p.email || null, answer: rsvpOf(p), firstOpenedAt: p.openedAt, ...(await repo.wordsOf(pool, p.id)) });
  return out;
}

/** How long the village's record of its emails keeps an address a guest typed and never proved: long enough for a bounce or a spam report to count. */
const UNPROVED_DAYS = 2;

/** The day job: practical answers go `CAMP_FORGET_DAYS` after a camp's last day, and the guest list and words to the hosts `CAMP_CLEAR_DAYS` after it (the lead, 25 Dec 2026). */
export async function sweepCamp(pool: Pool): Promise<number> {
  let n = 0;
  await repo.dropSpentCodes(pool);
  for (const id of await repo.campsToTidy(pool, CAMP_FORGET_DAYS)) n += await repo.tidyCamp(pool, id);
  for (const id of await repo.campsToClear(pool, CAMP_CLEAR_DAYS)) n += await clearCamp(pool, id);
  for (const key of await repo.codedAddresses(pool, UNPROVED_DAYS)) await forgetMailTo(pool, key);
  await forgetLapsedGuestLists(pool); // last, so nothing about approvals keeps a camp from being cleared
  return n;
}
