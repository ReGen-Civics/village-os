/**
 * What more than one place says about the list of what people gave before the Game began: the founders'
 * panel (ContributionsPanel), the launch vote's own page (LaunchListOnVote), and the question asked before
 * the vote opens, on the road and on the old launch page.
 *
 * It ships with the launch's own pieces (client/src/lib/launchPieces.ts), so no page draws it into a first
 * view. A member's own line (GivenBeforeLine) is on every profile and leaves this file alone.
 */
import { i18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import type { ContributionLine, ContributionSummary, FounderList } from "@shared/launchContributions";
import { displayLocale } from "@/lib/displayLocale";
import { send } from "./contributionCalls";

/** A number as the reader writes it: 12,500 is read apart from 125,000, and these are sent once, for good. */
export const numberOf = (n: number): string => n.toLocaleString(displayLocale("en"), { maximumFractionDigits: 8 });
/** An amount of whole tokens, with its token. */
export const amountOf = (n: number, token: string): string => `${numberOf(n)} ${token}`;

const totalsOf = (s: ContributionSummary): string => s.totals.map((x) => amountOf(x.amount, x.tokenName)).join(", ");

/** The total for each token and how many people it is for, or nothing for an empty list. */
export function totalSentence(s: ContributionSummary): string {
  const { people } = s;
  const totals = totalsOf(s);
  if (!totals) return "";
  return i18n._(msg({ message: plural(people, { one: `Total for # person: ${totals}`, other: `Total for # people: ${totals}` }), context: "launch contributions panel" }));
}

/** Who reads what, for a founder: true before the vote opens, while it is open and after it, because its document stays to be read. */
export const whoReadsIt = (): string =>
  i18n._(msg({ message: "In the launch vote, everyone who can vote in this village sees each person's name and what they receive. Only that person and the founding members can read why.", context: "launch contributions panel" }));

/** Where one line stands once the vote has passed. Nothing before that. */
export function standingOf(l: Pick<ContributionLine, "state" | "why">): string {
  if (l.state === "sent") return i18n._(msg({ message: "Sent", context: "launch contributions panel" }));
  if (l.state === "sending") {
    return l.why === "equity"
      ? i18n._(msg({ message: "Waiting. It is sent once the village has written what this token is a share of: Admin, Tokens, the meaning beside it.", context: "launch contributions panel" }))
      : i18n._(msg({ message: "On its way. It is tried again every few minutes until it is sent.", context: "launch contributions panel" }));
  }
  if (l.state === "held") {
    if (l.why === "left") return i18n._(msg({ message: "Could not be sent: they had left the village.", context: "launch contributions panel" }));
    return i18n._(msg({ message: "Could not be sent: this token changed after the vote.", context: "launch contributions panel" }));
  }
  return "";
}

/** After the vote has carried: how many lines have arrived. Every one of them has to. */
export function sentSentence(lines: ReadonlyArray<Pick<ContributionLine, "state">>): string {
  const all = lines.length;
  const sent = lines.filter((l) => l.state === "sent").length;
  return sent === all
    ? i18n._(msg({ message: plural(all, { one: "The one line on the list has been sent.", other: "All # lines on the list have been sent." }), context: "launch contributions panel" }))
    : i18n._(msg({ message: `Every line must read Sent. ${sent} of ${all} do.`, context: "launch contributions panel" }));
}

/**
 * What the list adds to the question asked before the launch vote opens. Read at the press, because another
 * founder may have changed the list since the page was drawn. Nothing where there is nothing to add, or where
 * the server does not hand this person the list.
 */
export async function listInTheQuestion(): Promise<string> {
  const r = await send("GET");
  if (r.status === 403) return "";
  const list = (r.ok ? r.data : null) as FounderList | null;
  if (!list?.summary) return i18n._(msg({ message: "The list of what people gave before could not be read, so this question cannot say what it sends.", context: "road to launch, confirm before opening the launch vote" }));
  const { people, none } = list.summary;
  const totals = totalsOf(list.summary);
  if (totals) {
    const sends = i18n._(
      msg({
        message: plural(people, {
          one: `When it carries, the list of what people gave before is sent to # person: ${totals}. What is sent cannot be taken back.`,
          other: `When it carries, the list of what people gave before is sent to # people: ${totals}. What is sent cannot be taken back.`,
        }),
        context: "road to launch, confirm before opening the launch vote",
      }),
    );
    // The press that opens the vote is the one that shows the names, whether it carries or not.
    const shows = i18n._(msg({ message: "Once it opens, everyone who can vote sees each person's name and what they receive.", context: "road to launch, confirm before opening the launch vote" }));
    return `${sends} ${shows}`;
  }
  return none ? "" : i18n._(msg({ message: "Nobody is on the list of what people gave before, so this vote sends nothing for it.", context: "road to launch, confirm before opening the launch vote" }));
}
