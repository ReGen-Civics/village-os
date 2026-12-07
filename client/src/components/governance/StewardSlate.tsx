/**
 * WHO A LAUNCH PROPOSAL NAMES FOR THE STEWARD'S SEAT, AND WHAT EACH OF THEM
 * SAID BACK.
 *
 * Rye, 2026-09-24, choosing between two designs: "is whoever is clicking the
 * 'launch village' button then selects from a list of members in the proposal
 * to carry the steward role so then it's there in the proposal to be voted on.
 * I like this second route better." And: "founders only for this first season
 * (after that anyone can raise their hand for a steward role and fill it if
 * voted in), and show the declines".
 *
 * ── TWO THINGS THIS PANEL IS HONEST ABOUT, AND THEY ARE THE WHOLE POINT ────
 *
 * ONE PERSON CHOSE THIS LIST. The village is voting on somebody else's
 * choice, and the heading says whose. A slate that appeared without a name
 * attached would read as the village's own decision, which it is not until the
 * vote carries.
 *
 * EVERY DECLINE IS VISIBLE TO EVERYBODY. Not to an administrator, not to the
 * person who declined: to the village. This village does not run secret
 * ballots and the decision page already shows every vote and every weight, so
 * hiding "I was asked to hold every power here and said no" would be the one
 * thing on the page a member could not see. It is also the fact a village most
 * needs before it votes: a slate whose members have all declined seats nobody.
 *
 * ── WHY DECLINING IS HERE AND ACCEPTING IS NOT ────────────────────────────
 *
 * Accepting lives on the vote (`VoteWidget`), because the acceptance is
 * carried on the vote row and there is no row until somebody votes. Declining
 * cannot wait for that: being named for nineteen powers you do not want is
 * exactly the state somebody should be able to answer the moment they read it,
 * and a decline is recorded on the nomination's own row.
 */
import { CircleCheck, CircleSlash, Clock } from "lucide-react";
import type { StewardSlate as StewardSlateData } from "./governanceApi";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";

const ANSWER_STYLE: Record<StewardSlateData["members"][number]["answer"], string> = {
  accepted: "border-open bg-open/10 text-open",
  declined: "border-border bg-muted text-muted-foreground",
  waiting: "border-border bg-card text-muted-foreground",
};

const ANSWER_ICON: Record<StewardSlateData["members"][number]["answer"], typeof CircleCheck> = {
  accepted: CircleCheck,
  declined: CircleSlash,
  waiting: Clock,
};

/**
 * ONE SENTENCE PER STATE, keyed by the union the server sends.
 *
 * A `Record` keyed by the union and not by `string`, which is the house rule
 * for a lookup table beside a server union: a state added on the server with no
 * sentence here becomes a compile error instead of a blank space where a
 * sentence belonged.
 */
const ANSWER_WORD: Record<StewardSlateData["members"][number]["answer"], MessageDescriptor> = {
  accepted: msg({ message: "accepted", context: "steward slate, beside a name: this person accepted" }),
  declined: msg({ message: "declined", context: "steward slate, beside a name: this person declined" }),
  waiting: msg({ message: "has not answered yet", context: "steward slate, beside a name: this person has not answered" }),
};

export default function StewardSlate({
  slate,
  onAnswer,
  busy,
  refused = false,
}: {
  slate: StewardSlateData;
  onAnswer: (accept: boolean) => Promise<void>;
  busy: boolean;
  /** The vote carried and was refused at the carry, so nobody was seated. */
  refused?: boolean;
}) {
  const { t } = useLingui();
  const mine = slate.members.find((m) => m.mine) ?? null;
  const accepted = slate.members.filter((m) => m.answer === "accepted").length;
  const declined = slate.members.filter((m) => m.answer === "declined").length;
  const total = slate.members.length;

  const proposedBy = slate.proposedBy;
  const opening = proposedBy
    ? t({ message: `${proposedBy} opened this vote and chose this list. Voting yes is voting for it as well as for starting the Game.`, context: "steward slate, who chose the list" })
    : t({ message: "This list was chosen when the vote opened. Voting yes is voting for it as well as for starting the Game.", context: "steward slate, the list was chosen when the vote opened" });

  if (slate.members.length === 0) {
    return (
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="text-base font-bold text-foreground"><Trans context="StewardSlate, h2">The steward role</Trans></h2>
        <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
          <Trans context="StewardSlate, p">This proposal names nobody for the steward role, so the village starts with it empty. That stops nothing:
          decisions land at their landing time either way, and the village can vote anybody into the role whenever it
          likes.
        </Trans></p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="text-base font-bold text-foreground"><Trans context="StewardSlate, h2">Who carries the steward role</Trans></h2>
      <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
        <Trans context="StewardSlate, p">{opening}{" "}
        Each person answers for themselves, and carrying the role for this first season means holding all{" "}
        {slate.powerCount} of the powers this village has to give.
      </Trans></p>

      <ul className="mt-4 space-y-2">
        {slate.members.map((m) => {
          const Icon = ANSWER_ICON[m.answer];
          return (
            <li
              key={m.id}
              className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 ${ANSWER_STYLE[m.answer]}`}
            >
              <span className="text-sm font-semibold text-foreground">
                {m.name}
                {m.mine && <span className="ml-1 text-xs font-normal text-muted-foreground"><Trans context="StewardSlate, span">(you)</Trans></span>}
              </span>
              <span className="flex items-center gap-1.5 text-sm">
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{i18n._(ANSWER_WORD[m.answer])}</span>
              </span>
            </li>
          );
        })}
      </ul>

      {/* THE COUNT THE VILLAGE IS ACTUALLY VOTING ON, said in words so nobody
          has to add up a list of chips. A slate everybody declined is the one
          state a member most needs before they vote, and it is one sentence. */}
      <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
        {refused
          ? t({ message: "This vote carried and the Game has not started, so nobody was seated. The vote is opened again to seat anybody.", context: "steward slate, count line, a carried vote that was refused" })
          : accepted === 0 && declined === slate.members.length
          ? t({ message: "Everybody named has declined, so this vote seats nobody and the role starts empty.", context: "steward slate, count line, everybody declined" })
          : accepted === 0
            ? t({ message: "Nobody has accepted yet. Whoever accepts before this vote closes is seated when it carries.", context: "steward slate, count line, nobody accepted yet" })
            : t({ message: plural(accepted, { one: `# of ${total} has accepted. Whoever has accepted when this vote carries is seated.`, other: `# of ${total} have accepted. Whoever has accepted when this vote carries is seated.` }), context: "steward slate, count line, how many of those named have accepted" })}
      </p>

      {mine && slate.open && (
        <div className="mt-4 border-t border-border pt-4">
          {mine.answer === "declined" ? (
            <>
              <p className="text-sm text-muted-foreground leading-relaxed">
                <Trans context="StewardSlate, p">You declined the steward role, and the village can see that. You can change your mind until this vote
                closes.
              </Trans></p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onAnswer(true)}
                className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-lg border-2 border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground hover:border-border hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                {busy && <BreathingLoader decorative size={16} />}
                <span><Trans context="StewardSlate, span">I have changed my mind</Trans></span>
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground leading-relaxed">
                <Trans context="StewardSlate, p">This proposal names you. Accepting happens with your vote, above. If you do not want the role, say so
                here and the village sees your answer.
              </Trans></p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onAnswer(false)}
                className="mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-lg border-2 border-destructive bg-card px-4 py-2.5 text-sm font-semibold text-destructive hover:bg-destructive/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                {busy && <BreathingLoader decorative size={16} />}
                <span><Trans context="StewardSlate, span">Decline the steward role</Trans></span>
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
