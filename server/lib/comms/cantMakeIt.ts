/**
 * "CAN'T MAKE IT", from an email (the comms build spec 5.7): the signed
 * `cant_make_it` link in a confirmation or a reminder opens the action page,
 * which names the gathering and its date, and one press gives the seat back.
 *
 * The press calls `withdrawRsvpInTurn`, the same door the calendar's own button
 * uses: it frees the seat under the gathering's row lock and hands it to the
 * next person waiting, and its trigger stops the person's reminders. A member
 * and a guest are the same here, because the link carries the person key
 * (`p`: a user id or `guest:<contactId>`), the gathering (`e`) and, for an
 * evening of a series, its date (`o`). Ids only, never an address.
 *
 * Nothing acts on GET: `describe` only reads. Pressing twice gives the seat
 * back once; the second press finds no seat and says the same thing.
 *
 * Gated on the events module like the rest of `/api/events`: with the
 * calendar off, the link reaches nothing.
 */
import type { Pool } from "mysql2/promise";
import type { ActionDescription, ActionOutcome } from "../../../shared/comms/preferences";
import { getCalendarRow } from "../calendar";
import { withdrawRsvpInTurn } from "../gatherings";
import { villageTimezone } from "../villageReaders";
import { rsvpStatusOf } from "../../repos/eventComms";
import type { ActionHandler } from "./actions";
import { notEnded, occurrenceOf, snapshotOf, type GatheringSnapshot } from "./gatheringVars";
import type { LinkPayload } from "./links";
import type { MailLanguage } from "../../../shared/mailLanguage";
import { pageWords, whenIn } from "./pageWords";
import { hintsOfPerson } from "./linkPerson";
import { usersRepo } from "../../repos/users";
import { refusalWords } from "../refuse";

export interface CantMakeItDeps {
  getPool(): Pool;
  /** True while the events module serves anybody. */
  eventsOn(): boolean;
  /** The village's IANA zone. Absent: the zone the seasons turn on. */
  timezone?(): string;
  /** Members by id, to find a member's own language for the page. Optional: without it the page answers in the village's language. */
  members?: { byId(id: string): Promise<any | null> };
}

interface Target {
  eventId: string;
  personKey: string;
  occurrenceKey: string;
}

const targetOf = (payload: LinkPayload): Target | null => {
  const eventId = typeof payload.e === "string" ? payload.e : "";
  const personKey = typeof payload.p === "string" ? payload.p : "";
  const occurrenceKey = typeof payload.o === "string" ? payload.o : "";
  return eventId && personKey ? { eventId, personKey, occurrenceKey } : null;
};

const GIVE_BACK = "cant";

const freeOutcome = (g: GatheringSnapshot, when: string, description: ActionDescription | null, lang?: MailLanguage): ActionOutcome => ({
  ok: true,
  title: pageWords(lang).seatBackTitle,
  paragraphs: [pageWords(lang).seatBackNote(g.title, when)],
  description,
});

export function cantMakeItAction(deps: CantMakeItDeps): ActionHandler {
  const zone = () => (deps.timezone ? deps.timezone() : villageTimezone()) || "UTC";

  /** The evening the link names, or null when the calendar is off or the gathering is gone. */
  async function load(payload: LinkPayload, lang?: MailLanguage): Promise<{ t: Target; g: GatheringSnapshot; when: string } | null> {
    if (!deps.eventsOn()) return null;
    const t = targetOf(payload);
    if (!t) return null;
    const row = await getCalendarRow(deps.getPool(), t.eventId);
    if (!row || row.removedAt) return null;
    const occ = occurrenceOf(row, t.occurrenceKey, zone());
    if (!occ) return null;
    const g = snapshotOf(row, occ);
    return { t, g, when: whenIn(lang, g.startsAt, zone(), null, g.allDay) };
  }

  async function describe(payload: LinkPayload, lang?: MailLanguage): Promise<ActionDescription | null> {
    const found = await load(payload, lang);
    if (!found) return null;
    const { t, g, when } = found;
    const w = pageWords(lang);
    const base = { purpose: "cant_make_it" as const, input: null };
    if (g.status === "cancelled" || g.occurrenceCancelled) {
      return { ...base, title: w.cancelledTitle(g.title), paragraphs: [w.cancelledNote(when)], choices: [], current: null };
    }
    if (!notEnded(g, new Date())) {
      return { ...base, title: w.endedTitle(g.title), paragraphs: [w.endedNote(when)], choices: [], current: null };
    }
    const status = await rsvpStatusOf(deps.getPool(), t.eventId, t.personKey, g.occurrenceKey);
    if (status !== "going") {
      return {
        ...base,
        title: w.noSeatTitle,
        paragraphs: [w.noSeatNote(g.title, when), w.noSeatAdvice],
        choices: [],
        current: null,
      };
    }
    return {
      ...base,
      title: w.cantTitle(g.title),
      paragraphs: [w.whenAlone(when), w.cantNote],
      choices: [{ value: GIVE_BACK, label: w.cantGive, primary: true }],
      current: null,
    };
  }

  return {
    purpose: "cant_make_it",
    describe: (payload, ctx) => describe(payload, ctx?.lang),
    async hints(payload) {
      const t = targetOf(payload);
      return t ? hintsOfPerson({ getPool: deps.getPool, members: deps.members ?? { byId: (id) => usersRepo(deps.getPool()).byId(id) } }, t.personKey) : null;
    },
    async act(payload, body, ctx) {
      const found = await load(payload, ctx?.lang);
      if (!found) return { ok: false, status: 404, ...refusalWords("comms.gatheringIsnTCalendarAny", "This gathering isn't on the calendar any more.") };
      if (body.choice !== GIVE_BACK) return { ok: false, status: 400, ...refusalWords("comms.pressGiveMySeatBack", "Press Give my seat back to free it.") };
      const { t, g, when } = found;
      // At a draft the seat is still theirs to give back: the gathering can go on the calendar again.
      if (g.status === "cancelled") {
        return { ok: false, status: 409, ...refusalWords("comms.cancelledNothingDo", "{title} is cancelled. Nothing to do.", { title: g.title }) };
      }
      const status = await rsvpStatusOf(deps.getPool(), t.eventId, t.personKey, g.occurrenceKey);
      // A second press finds the seat already free, and says so the same way. It goes through the same door, which returns a fee still
      // held for a seat that is gone. Once the evening is over that fee is the settlement's. A maybe or a declined is left as it is.
      if (status === "going" || (status === null && notEnded(g, new Date()))) await withdrawRsvpInTurn(deps.getPool(), t.eventId, t.personKey, g.occurrenceKey);
      return { ok: true, outcome: freeOutcome(g, when, await describe(payload, ctx?.lang), ctx?.lang) };
    },
  };
}
