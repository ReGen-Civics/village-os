/**
 * THE CONFIRMATION LETTER'S LATE ANSWER: an applicant was told their confirmation email was sent, and the provider then
 * reported that it did not arrive, or that it was marked as spam. The people who take applications through their steps are
 * told once for each application, and the Gate says it. Shared by the notice, the Gate's read and the Gate's page.
 *
 * TWO KINDS OF APPLICATION, and what is said of each differs:
 *   - one the village keeps with its address not confirmed has a card, so the card says it and the notice opens it;
 *   - one still waiting for its address has no card and nobody may open it. It is named by its roles and by when it is
 *     cleared, and by nothing else: no name, no address, no answer, no reference.
 */

/** What became of the letter: it did not arrive, or whoever has the address marked it as spam. */
export type LetterLost = "bounced" | "spam";

/** An application nobody may open yet, by its roles alone (never whose it is), and when it is cleared. */
export interface UnseenApplication {
  roles: string[];
  lost: LetterLost;
  /** When it is cleared unless its address answers (ISO). */
  clearsAt: string;
}

/** Every key the letter is sent under for one application: the first try, and each later one (server/lib/openProposalKept.ts). */
export const confirmLetterKey = (id: string): string => `open-proposal:${id}:confirm`;
export const confirmAgainPrefix = (id: string): string => `open-proposal:${id}:confirm-again:`;

/** The application a confirmation letter's key names, or null for any other letter. PURE. */
export function applicationOfConfirmKey(key: string): string | null {
  return /^open-proposal:([A-Za-z0-9_-]{1,64}):confirm(?:-again:[A-Za-z0-9]+)?$/.exec(key)?.[1] ?? null;
}

/**
 * What the ledger's word for the letter means here, or null when it may still arrive. `failed` counts only once the letter
 * had gone: a try that never left is the hourly retry's to make again. PURE.
 */
export function letterLostOf(status: string, went: boolean): LetterLost | null {
  if (status === "complained") return "spam";
  if (status === "bounced") return "bounced";
  return status === "failed" && went ? "bounced" : null;
}

const listed = (roles: readonly string[]): string => roles.join(", ");

export const LETTER_LOST_WORDS = {
  title: (spam: boolean, roles: readonly string[]) =>
    spam ? `The confirmation email for an application was marked as spam: ${listed(roles)}` : `The confirmation email for an application did not arrive: ${listed(roles)}`,
  /** It has a card: the village keeps it with its address not confirmed. */
  keptBody: "The address on it is still not confirmed, so other emails to it may not arrive. Open the application to read it.",
  /** Nobody may open it yet. */
  unseenBody: "Nobody has confirmed the address, so the application can't be opened. It is cleared 48 hours after it was sent unless they confirm.",
} as const;
