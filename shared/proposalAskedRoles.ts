/**
 * WHO IS ASKED ABOUT A MEMBER'S ROLE PROPOSAL, BY ROLE (the lead, 7 Dec 2026: next-season proposals).
 *
 * A role proposal for next season asks a circle to consent (shared/roleProposalConsent.ts). By default the circle
 * is the one each proposed role sits in. A village can name the ROLES that consent instead, and the roles that
 * advise, with two dials:
 *
 *   org.role_proposal_consent_roles  the roles whose live holders are asked to consent or object, by id, or the
 *                                    word "anchor" for every role seated in the anchor circle. Blank keeps the
 *                                    default: the holders of the circles the proposed roles sit in.
 *   org.role_proposal_advise_roles   the roles whose live holders are sent the proposal to advise on. Advice is
 *                                    a comment: it never counts toward consent and never blocks.
 *
 * The rules, whichever way the dials read (`askedByRole`):
 *   - a person is asked once, however many listed roles they hold;
 *   - a person holding a consenting role and an advising role consents (consent wins);
 *   - the proposer is never asked about their own proposal, to consent or to advise.
 *
 * Roles are named by id, never people: the dials hold role ids from the org chart, and who holds those roles is
 * read live when a proposal is submitted. Seating stays a person's act: a holder of the power to place people in
 * roles records the adoption, as before.
 */

export const ROLE_PROPOSAL_CONSENT_ROLES_KEY = "org.role_proposal_consent_roles";
export const ROLE_PROPOSAL_ADVISE_ROLES_KEY = "org.role_proposal_advise_roles";
/**
 * The fewest yeses that consent a member's role proposal (the lead, 7 Dec 2026: "a minimum of 2 yesses (nobody can
 * vote on their own) and no no's"). 0 keeps today's rule: everyone asked says yes, or the window closes with no
 * objection and at least one yes. Above 0: consented the moment that many asked have said yes and nobody has
 * objected; any objection blocks it; silence never counts and no window closes it, so the circle can answer at its
 * meeting (shared/roleProposalConsent.ts `consentState`).
 */
export const ROLE_PROPOSAL_MIN_CONSENTS_KEY = "org.role_proposal_min_consents";
/**
 * WHY A MINIMUM OF YESES CANNOT BE STORED, or null when it can (the lead, 8 Dec 2026: "when a role proposal's minimum
 * yeses is set higher than the number of people asked, the settings page refuses the number and says why"). PURE.
 *
 * `asked` is the most people a round can ask now: the distinct live holders of the consenting roles (`byRole`), or,
 * with that dial blank, of every role seated in a circle, since a round asks the circles its proposed roles sit in. The
 * proposer is never asked, so a minimum above `sureYeses(asked)` is a round some holder's proposal can never pass
 * (finding 57, the lead, 8 Dec 2026). The same check runs when the consenting roles move and when a change set moves
 * either dial (server/lib/minYesCheck.ts). 0 stays allowed (today's rule), and so does any number
 * while nobody is asked at all: such a round has nobody to answer whatever the minimum says, and refusing would only
 * stop a village setting the number before it seats anybody. A value that is not a whole number is left to the
 * variable's own validation. The sentences are written at the dial write (server/lib/dialWrite.ts), one code each,
 * so the client's words (client/src/lib/serverWords/families/dial.ts) can be held to them.
 */
export type MinYesesRefusal = "roles" | "rolesOne" | "circle" | "circleOne";

/** The whole number a minimum of yeses asks for, or null when it asks for none (0, blank, or not a whole number). PURE. */
export function minYesesWanted(value: unknown): number | null {
  const n = Number(String(value ?? "").trim());
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * The most yeses EVERY round can reach when `asked` people hold the roles asked (the lead, 8 Dec 2026: "count only
 * distinct live holders, never the proposer"). A holder who proposes is never asked about their own proposal, and any
 * holder may propose, so a round asks one fewer than hold the roles. A lone holder is the exception: their own round
 * asks nobody and goes to a holder of the power (`no-other-holders`), so it has no minimum to miss, and a round from
 * anybody else asks that one person. PURE.
 */
export function sureYeses(asked: number): number {
  return asked >= 2 ? asked - 1 : Math.max(0, asked);
}

export function minYesesAboveAsked(value: unknown, asked: number, byRole: boolean): { kind: MinYesesRefusal; values: { asked: number; value: number; sure: number } } | null {
  const n = minYesesWanted(value);
  const sure = sureYeses(asked);
  if (n === null || asked <= 0 || n <= sure) return null;
  const kind: MinYesesRefusal = byRole ? (asked === 1 ? "rolesOne" : "roles") : asked === 1 ? "circleOne" : "circle";
  return { kind, values: { asked, value: n, sure } };
}

/** The word that names every role seated in the village's anchor circle, in the consenting roles' dial. */
export const ANCHOR_WORD = "anchor";

/** How many roles one dial may list: a consenting circle, never a roster. */
export const ASKED_ROLES_MAX = 20;
/**
 * The two dials that hold a list of role ids. They are `text` settings, but a list of role ids is not a line: seven
 * uuid ids are 258 characters, past the 255 a short text setting holds, and the lead was refused on Approve with
 * "Too long (255 characters maximum)" (8 Dec 2026). validateVariable holds these to this file's rule instead.
 */
export const ROLE_ID_LIST_KEYS: readonly string[] = [ROLE_PROPOSAL_CONSENT_ROLES_KEY, ROLE_PROPOSAL_ADVISE_ROLES_KEY];
/** The most a list of role ids may run: twenty of the longest ids the rule allows (64 characters), with room for separators. */
export const ROLE_IDS_TEXT_MAX = 1500;
const ROLE_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The role ids a dial holds, in order, each once. Commas, spaces and new lines all separate. PURE. */
export function roleIdsOf(value: unknown): string[] {
  const out: string[] = [];
  for (const part of String(value ?? "").split(/[\s,]+/)) {
    const id = part.trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Why a dial's value cannot be stored, or null when it can. Blank passes. PURE. */
export function askedRolesProblem(value: unknown): string | null {
  if (String(value ?? "").length > ROLE_IDS_TEXT_MAX) return `Too long (${ROLE_IDS_TEXT_MAX} characters maximum).`;
  const ids = roleIdsOf(value);
  const bad = ids.find((id) => !ROLE_ID.test(id));
  if (bad) return `"${bad.slice(0, 40)}" is not a role id. Paste role ids from the org chart, separated by commas.`;
  if (ids.length > ASKED_ROLES_MAX) return `List at most ${ASKED_ROLES_MAX} roles.`;
  return null;
}

/** One live holding: a member holding a role, and the circle that role sits in (null for a role in no circle). */
export interface Holding {
  userId: string;
  roleId: string;
  circleId: string | null;
}

/**
 * Who a proposal asks to consent, and who it sends to advise, from the live holdings of the listed roles. PURE.
 *
 * Each consenting person carries the circle of the first listed consenting role they hold (in the dial's order),
 * which is the circle an objection is written into; a role in no circle carries "". Advisers carry nothing: they
 * are never asked rows, so they never count.
 */
export function askedByRole(
  holdings: readonly Holding[],
  consentRoles: readonly string[],
  adviseRoles: readonly string[],
  proposerId: string,
): { consent: Array<{ userId: string; circleId: string }>; advise: string[] } {
  const consent: Array<{ userId: string; circleId: string }> = [];
  for (const roleId of consentRoles) {
    for (const h of holdings) {
      if (h.roleId !== roleId || h.userId === proposerId || consent.some((c) => c.userId === h.userId)) continue;
      consent.push({ userId: h.userId, circleId: h.circleId ?? "" });
    }
  }
  const advise: string[] = [];
  for (const roleId of adviseRoles) {
    for (const h of holdings) {
      if (h.roleId !== roleId || h.userId === proposerId || advise.includes(h.userId) || consent.some((c) => c.userId === h.userId)) continue;
      advise.push(h.userId);
    }
  }
  return { consent, advise };
}

/** The most an adviser's comment may run. */
export const ADVICE_MAX = 1000;

export const ADVICE_WORDS = {
  noticeTitle: (roles: string) => `You are asked to advise on a role proposal: ${roles}`,
  noticeBody: "Read it and leave your advice. Advice is shared with the circle and the member; it does not count toward consent.",
  notAdviser: "This proposal did not ask you to advise.",
  closed: "This proposal has been decided or withdrawn, so advice is closed.",
  empty: "Write your advice first.",
  tooLong: `Keep advice to ${ADVICE_MAX} characters.`,
} as const;

/** An adviser's comment, trimmed, or why it cannot be kept. PURE. */
export function parseAdvice(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return { ok: false, error: ADVICE_WORDS.empty };
  if (text.length > ADVICE_MAX) return { ok: false, error: ADVICE_WORDS.tooLong };
  return { ok: true, value: text };
}
