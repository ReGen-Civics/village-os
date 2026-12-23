/**
 * THE OFFER BUILDER'S STATE (MEMBER-2 to MEMBER-6): pure moves on an `OfferDraft`, so every rule about what the
 * person may do next is testable without a page. Figures are never computed here; the builder asks the contract
 * (`checkOffer`, `partValue`, `offerValue`) for every number it shows.
 */
import { PREFERRED_LOTS_MAX, roleTakesFigure, type AppraisedKind, type CampaignSettings, type CashPart, type GoodsPart, type Offer, type OfferPart, type OfferPlace, type RolePart } from "@shared/crowdpool";
import { OFFER_WORDS_MAX } from "@shared/crowdpoolRoutes";
import { sendableEmail, type CrowdpoolRole, type OfferDraft } from "./api";

/** The maker's own holder ref on every offer, as ENGINE reads it (`self`). Household and organisation members get `h2`, `h3`... */
export const MAKER_REF = "self";

let seq = 0;
/** A part or holder id unique within this page. */
export function localId(prefix: string): string {
  seq += 1;
  return `${prefix}-${Date.now().toString(36)}-${seq}`;
}

export function emptyDraft(settings: Pick<CampaignSettings, "mode">): OfferDraft {
  const place: OfferPlace = settings.mode === "lots" ? { kind: "lot", categoryId: "", preferredLotIds: [], assignedLotId: null } : { kind: "seat" };
  return { seatKind: "person", holders: [{ ref: MAKER_REF }], place, parts: [], holderLabels: {}, holderEmails: {}, showName: false, displayName: "" };
}

/** Whether the person has chosen a lot category yet. Until then the builder asks for one before anything else. */
export function categoryChosen(place: OfferPlace): boolean {
  return place.kind !== "lot" || place.categoryId !== "";
}

/**
 * R51 (Rye, 15 Dec 2026): each category on the campaign page opens the builder with it chosen. The campaign page links
 * to the builder with this parameter; the builder applies it once the co-founder gate is passed, then takes it off.
 */
export const ASKED_CATEGORY_PARAM = "category";

/** The builder's address with a category asked for (R51). */
export function categoryHref(builderHref: string, categoryId: string): string {
  return `${builderHref}?${ASKED_CATEGORY_PARAM}=${encodeURIComponent(categoryId)}`;
}

/** The category the address asks for, when it is one of the campaign's (by lots only); null otherwise. */
export function askedCategory(search: string, settings: Pick<CampaignSettings, "mode" | "categories">): string | null {
  const asked = new URLSearchParams(search).get(ASKED_CATEGORY_PARAM);
  if (asked === null || settings.mode !== "lots") return null;
  return settings.categories.some((c) => c.id === asked) ? asked : null;
}

export function chooseCategory(d: OfferDraft, categoryId: string): OfferDraft {
  if (d.place.kind === "lot" && d.place.categoryId === categoryId) return d;
  // A new category clears the ranked lots: a lot is ranked inside its own category only.
  return { ...d, place: { kind: "lot", categoryId, preferredLotIds: [], assignedLotId: null } };
}

export function choosePlaceKind(d: OfferDraft, settings: Pick<CampaignSettings, "mode">, kind: "place" | "none"): OfferDraft {
  if (kind === "none") return d.place.kind === "none" ? d : { ...d, place: { kind: "none" } };
  if (d.place.kind !== "none") return d;
  return { ...d, place: emptyDraft(settings).place };
}

/** Whether one more lot can be ranked: at most `PREFERRED_LOTS_MAX` (research REC-16). */
export function canRankMore(place: OfferPlace): boolean {
  return place.kind === "lot" && place.preferredLotIds.length < PREFERRED_LOTS_MAX;
}

/** Ranks a lot last. A fourth lot, or a lot already ranked, changes nothing. */
export function rankLot(d: OfferDraft, lotId: string): OfferDraft {
  const p = d.place;
  if (p.kind !== "lot" || !canRankMore(p) || p.preferredLotIds.includes(lotId)) return d;
  return { ...d, place: { ...p, preferredLotIds: [...p.preferredLotIds, lotId] } };
}

export function unrankLot(d: OfferDraft, lotId: string): OfferDraft {
  const p = d.place;
  if (p.kind !== "lot") return d;
  return { ...d, place: { ...p, preferredLotIds: p.preferredLotIds.filter((id) => id !== lotId) } };
}

/** Moves a ranked lot one step up (-1) or down (+1). */
export function moveLot(d: OfferDraft, lotId: string, by: -1 | 1): OfferDraft {
  const p = d.place;
  if (p.kind !== "lot") return d;
  const i = p.preferredLotIds.indexOf(lotId);
  const j = i + by;
  if (i < 0 || j < 0 || j >= p.preferredLotIds.length) return d;
  const ids = [...p.preferredLotIds];
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return { ...d, place: { ...p, preferredLotIds: ids } };
}

export function setSeatKind(d: OfferDraft, seatKind: OfferDraft["seatKind"]): OfferDraft {
  if (seatKind === d.seatKind) return d;
  // A person offers alone: other people and their roles leave with the choice.
  if (seatKind === "person") {
    const parts = d.parts.filter((p) => p.kind !== "role" || p.holderRef === MAKER_REF);
    return { ...d, seatKind, holders: [{ ref: MAKER_REF }], holderLabels: {}, holderEmails: {}, parts };
  }
  return { ...d, seatKind };
}

export function addHolder(d: OfferDraft, label: string, email = ""): OfferDraft {
  let n = 2;
  while (d.holders.some((h) => h.ref === `h${n}`)) n += 1;
  const ref = `h${n}`;
  return { ...d, holders: [...d.holders, { ref }], holderLabels: { ...d.holderLabels, [ref]: label }, holderEmails: { ...d.holderEmails, [ref]: email } };
}

/** K16: the address a person named on the offer confirms from. */
export function setHolderEmail(d: OfferDraft, ref: string, email: string): OfferDraft {
  return { ...d, holderEmails: { ...d.holderEmails, [ref]: email } };
}

export function renameHolder(d: OfferDraft, ref: string, label: string): OfferDraft {
  return { ...d, holderLabels: { ...d.holderLabels, [ref]: label } };
}

/** Removes a person and the roles they hold. The maker stays. */
export function removeHolder(d: OfferDraft, ref: string): OfferDraft {
  if (ref === MAKER_REF) return d;
  const { [ref]: _gone, ...labels } = d.holderLabels;
  const { [ref]: _goneEmail, ...emails } = d.holderEmails;
  return { ...d, holders: d.holders.filter((h) => h.ref !== ref), holderLabels: labels, holderEmails: emails, parts: d.parts.filter((p) => p.kind !== "role" || p.holderRef !== ref) };
}

/**
 * A role part copied off the role card, so a later edit to the card never changes an offer on the table (contract
 * `RolePart`). It starts at the card's least commitment (or half a person when the card sets none) and at the
 * campaign's most years, which a person can lower.
 */
export function newRolePart(role: CrowdpoolRole | null, holderRef: string, settings: Pick<CampaignSettings, "maxYears">): RolePart {
  // Walk 3 W12: with no role given the part starts with none chosen (`roleId` ""): the person picks one, nothing is
  // saved for it until they do (`offerBody`), and Send waits for the choice.
  const min = role === null ? null : role.commitmentMin;
  return {
    id: localId("role"),
    kind: "role",
    roleId: role === null ? "" : role.roleId,
    holderRef,
    commitmentPct: min !== null && Number.isFinite(min) ? Math.min(100, Math.max(10, Math.ceil(min / 10) * 10)) : 50,
    years: Math.max(1, Math.floor(settings.maxYears)),
    band: role === null ? null : role.band,
    commitmentMin: min,
  };
}

/** K44 a: a cash part of 0, which would count 0. Send waits until it has an amount or is removed. */
export function cashIsZero(part: { kind: string; amountMinor?: number }): boolean {
  return part.kind === "cash" && part.amountMinor === 0;
}

/** Walk 3 W12: a role part whose role is not chosen yet. */
export function roleUnchosen(part: { kind: string; roleId?: string }): boolean {
  return part.kind === "role" && part.roleId === "";
}

/**
 * R55 (Rye, 22 Dec 2026: "Members propose a figure"): whether this role is worth what its person proposes, because its
 * card lists no pay in the campaign's currency. A role whose pay this reader may not read (`bandHidden`) is priced by
 * the server, so the page never asks a figure for it.
 */
export function roleByFigure(part: OfferPart, settings: Pick<CampaignSettings, "currency">, hiddenRoleIds: readonly string[]): boolean {
  return part.kind === "role" && !roleUnchosen(part) && !hiddenRoleIds.includes(part.roleId) && roleTakesFigure(part, settings);
}

/** L3: more words about a part than an offer keeps. Nothing is cut: Send waits until the person trims them. */
export function wordsTooLong(part: OfferPart): boolean {
  return part.kind !== "role" && part.kind !== "cash" && part.unit.length > OFFER_WORDS_MAX;
}

/**
 * A part the person puts the value on, with none put yet. A steward values down and never up (K18), so a thing sent
 * at 0 could never count, and a role sent with no figure needs two stewards to value it. Send waits for the figure.
 */
export function figureMissing(part: OfferPart, settings: Pick<CampaignSettings, "currency">, hiddenRoleIds: readonly string[]): boolean {
  if (part.kind === "cash") return false;
  if (part.kind === "role" && !roleByFigure(part, settings, hiddenRoleIds)) return false;
  return (part.statedValueMinor ?? 0) === 0;
}

/** The same role part moved to another role card: the band and minimum come with the new card, and a figure proposed
 * for the role before goes with it. */
export function switchRole(part: RolePart, role: CrowdpoolRole): RolePart {
  const fresh = newRolePart(role, part.holderRef, { maxYears: part.years });
  return { ...part, roleId: role.roleId, band: role.band, statedValueMinor: null, commitmentMin: role.commitmentMin, commitmentPct: Math.max(part.commitmentPct, fresh.commitmentPct) };
}

export function newCashPart(): CashPart {
  return { id: localId("cash"), kind: "cash", amountMinor: 0, years: 1 };
}

export function newGoodsPart(kind: AppraisedKind): GoodsPart {
  return { id: localId(kind), kind, mode: "give", quantity: 1, unit: "", statedValueMinor: 0, years: 1 };
}

export function addPart(d: OfferDraft, part: OfferPart): OfferDraft {
  return { ...d, parts: [...d.parts, part] };
}

export function updatePart(d: OfferDraft, id: string, change: (p: OfferPart) => OfferPart): OfferDraft {
  return { ...d, parts: d.parts.map((p) => (p.id === id ? change(p) : p)) };
}

export function removePart(d: OfferDraft, id: string): OfferDraft {
  return { ...d, parts: d.parts.filter((p) => p.id !== id) };
}

/** Where this browser remembers the offer it is building for a campaign, so a return finds it (research REC-19). */
export const draftPointerKey = (slug: string) => `crowdpool-offer:${slug}`;

/**
 * The draft as the contract reads it (K16, v1.2.2): the maker is known by the account they write with, and each other
 * person named by whether they confirmed their address, as the server last said (`holderVerified`). ENGINE sends each
 * one a link from the draft, on every save, and refuses Send while anybody named is unconfirmed (49f5b6f9), so the
 * builder's check refuses it too: Send waits with a sentence that says why.
 */
export function asContractOffer(
  d: Pick<OfferDraft, "seatKind" | "holders" | "place" | "parts" | "heldUnits" | "holderVerified"> & Partial<Pick<OfferDraft, "holderEmails">>,
): Pick<Offer, "seatKind" | "holders" | "place" | "parts" | "heldUnits"> {
  // K33 (v1.2.12): whether an address is on file for each person, from the one the maker typed, never the address
  // itself; the contract refuses Send (HOLDER_UNREACHABLE) for anyone with no account, no confirmation and no address.
  // A caller holding no typed addresses (the status page, which only shortlists) says nothing, which refuses nobody.
  const emails = d.holderEmails;
  return {
    seatKind: d.seatKind,
    place: d.place,
    parts: d.parts,
    heldUnits: d.heldUnits,
    holders: d.holders.map((h) =>
      h.ref === MAKER_REF
        ? { ref: h.ref, accountRef: MAKER_REF }
        : { ref: h.ref, verifiedEmail: d.holderVerified?.[h.ref] === true, ...(emails === undefined ? {} : { hasAddress: sendableEmail(emails[h.ref]) !== null }) },
    ),
  };
}

/**
 * Takes the server's word on who has confirmed into the draft, for the people still on it. Not an edit: nothing is
 * saved because of it. Returns the same draft when nothing changed.
 */
export function withConfirmations(d: OfferDraft, verified: Record<string, boolean>): OfferDraft {
  const next: Record<string, boolean> = {};
  for (const h of d.holders) if (h.ref !== MAKER_REF && h.ref in verified) next[h.ref] = verified[h.ref] === true;
  const before = d.holderVerified ?? {};
  const same = Object.keys(next).length === Object.keys(before).length && Object.entries(next).every(([k, v]) => before[k] === v);
  return same ? d : { ...d, holderVerified: next };
}
