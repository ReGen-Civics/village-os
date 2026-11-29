/**
 * THE FOUNDER ROW ON THE JOURNEY TO LAUNCH, said so a founder can count.
 *
 * The row used to print the first three founders who could sign in and stop.
 * A village with four read as a village with three, and a founder who had
 * never signed in was simply missing, with nothing to say they held the role.
 * On 28 Nov 2026 that turned one village's count of real founders from three
 * into two on the way to its launch vote.
 *
 * The launch counts founders who can sign in (server/lib/launchRoll.ts), and
 * Rye ruled the same day that "there can be an unlimited number of founders".
 * So the row says the two numbers a founder needs before a vote: how many hold
 * the role, and how many of them can sign in. It names them, says when the
 * list is cut and by how many, and names each account that does not count yet
 * with the one thing that would make it count.
 *
 * PURE. The check hands it the launch roll's own two lists, so the row and the
 * roll cannot disagree about who is on it.
 */

export interface FounderAway {
  name: string;
  reason: "not_signed_in" | "left";
}

/** How many names a row prints before it says how many more there are. */
export const FOUNDER_ROW_NAMES = 3;

/** "A", "A and B", "A, B and C", and past the limit "A, B, C and 2 more". */
export function namesAndMore(names: readonly string[], limit = FOUNDER_ROW_NAMES): string {
  if (names.length === 0) return "";
  if (names.length <= limit) {
    return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  }
  return `${names.slice(0, limit).join(", ")} and ${names.length - limit} more`;
}

/** What puts one away founder on the roll, or why nothing will. */
function awaySentence(names: readonly string[], reason: FounderAway["reason"]): string {
  const who = namesAndMore(names);
  const one = names.length === 1;
  return reason === "not_signed_in"
    ? `${who} ${one ? "has" : "have"} never signed in, so ${one ? "that account is" : "those accounts are"} not on the roll yet. Signing in puts ${one ? "it" : "them"} there.`
    : `${who} ${one ? "has" : "have"} left the village, so ${one ? "that account does" : "those accounts do"} not count.`;
}

/**
 * The row's detail line.
 *
 * `onRoll` is every founder who can sign in, by name. `away` is every account
 * that holds the founder role and cannot be counted today.
 */
export function founderRowDetail(onRoll: readonly string[], away: readonly FounderAway[]): string {
  const total = onRoll.length + away.length;
  if (away.length === 0) {
    // Three or fewer, all able to sign in, reads as it always has.
    if (onRoll.length <= FOUNDER_ROW_NAMES) return `Founder: ${onRoll.join(", ")}`;
    return `${total} hold the founder role, and all of them can sign in: ${namesAndMore(onRoll)}.`;
  }
  const parts = [
    onRoll.length === 0
      ? `${total} hold the founder role, and none of them can sign in.`
      : `${total} hold the founder role, and ${onRoll.length} of them can sign in: ${namesAndMore(onRoll)}.`,
  ];
  const waiting = away.filter((a) => a.reason === "not_signed_in").map((a) => a.name);
  const gone = away.filter((a) => a.reason === "left").map((a) => a.name);
  if (waiting.length) parts.push(awaySentence(waiting, "not_signed_in"));
  if (gone.length) parts.push(awaySentence(gone, "left"));
  return parts.join(" ");
}
