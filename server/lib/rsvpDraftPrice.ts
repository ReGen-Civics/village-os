/**
 * THE PRICE ON AN ASSISTANT'S RSVP DRAFT, and the yes that carries it back.
 *
 * A draft waits on two cards: "Drafts waiting for your yes" in Your agent, and the companion that brought it. When the yes would take a
 * fee from this member, the draft's read carries `price`: the amount, the token, its name and the finished sentence in the member's
 * language. It is `seatPriceInEcho` (server/lib/agentRsvpEcho.ts), the function an agent's echo uses, so the same answer names the same
 * price wherever it is asked. A draft whose yes takes nothing carries no `price` at all.
 *
 * The card shows the sentence and its yes sends `price` back as it was. `draftYesStands` works the price out again and compares.
 */
import type { Pool } from "mysql2/promise";
import type { CompanionItemView } from "../../shared/companionItems";
import { seatPriceIfGoingSentence, type NamedSeatPrice } from "../../shared/seatPriceWords";
import type { MemberDraftRow } from "./agentProfile";
import { seatPriceInEcho } from "./agentRsvpEcho";
import { sameSeatPrice, seatPriceFor, seatPriceShown } from "./eventSeats";
import { languageOfMember } from "./mailLanguage";

type Member = { id: string | number } & object;
type Waiting = Pick<MemberDraftRow, "kind" | "payload" | "status">;

const priceOf = (pool: Pool, member: Member, payload: Record<string, unknown>, status: string): Promise<NamedSeatPrice | undefined> =>
  seatPriceInEcho(pool, {
    eventId: String(payload.eventId),
    userId: String(member.id),
    status,
    occurrenceKey: typeof payload.occurrenceKey === "string" ? payload.occurrenceKey : null,
    lang: languageOfMember(member),
  });

/** What a yes to this draft would take from its member now, or undefined when it would take nothing, or when the draft was decided. Reads only. */
export async function priceOfDraft(pool: Pool, draft: Waiting, member: Member): Promise<NamedSeatPrice | undefined> {
  return draft.kind === "event_rsvp" && draft.status === "proposed" ? priceOf(pool, member, draft.payload, String(draft.payload.status)) : undefined;
}

/**
 * Whether the yes stands: what it would take now is what the card showed. `shown` is the `price` the card sends back. A request with
 * none is a yes to an answer that takes nothing, so it is asked again whenever there is a fee.
 *
 * Somebody who took the place on another page since the card was drawn has nothing left to pay. Their yes stands while the gathering
 * still asks what the card showed.
 */
export async function draftYesStands(pool: Pool, draft: Waiting, member: Member, shown: unknown): Promise<boolean> {
  if (draft.payload.status !== "going") return true;
  const agreed = seatPriceShown(shown);
  const now = await priceOfDraft(pool, draft, member);
  if (now) return sameSeatPrice(agreed, seatPriceShown(now));
  return !agreed || sameSeatPrice(agreed, await seatPriceFor(pool, String(draft.payload.eventId)));
}

/**
 * The companions' cards, each open RSVP draft with its price.
 *
 * This card lets a member change the answer before the yes, so a draft that says maybe or declined holds the price too, and says it is
 * what going takes. The sentence joins the card's own line about the draft, which the page already draws.
 */
export async function namePricesOnCompanions<C extends { drafts: CompanionItemView[] }>(pool: Pool, member: Member, companions: C[]): Promise<C[]> {
  for (const c of companions) {
    for (const it of c.drafts) {
      if (it.kind !== "rsvp" || it.status !== "open" || !it.payload) continue;
      const price = await priceOf(pool, member, it.payload, "going");
      if (!price) continue;
      it.price = price;
      const sentence = it.payload.status === "going" ? price.priceSentence : seatPriceIfGoingSentence(languageOfMember(member), price.seatPrice, price.seatTokenName);
      it.detail = [it.detail, sentence].filter(Boolean).join("\n");
    }
  }
  return companions;
}
