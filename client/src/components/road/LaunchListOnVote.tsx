/**
 * THE WHOLE LIST, ON THE LAUNCH VOTE'S OWN PAGE, for the founding members who are asked to vote on it.
 *
 * Read only: the list is kept on the road's stone (ContributionsPanel). Your own line comes first, then
 * the other founders', because those are the ones a founder is most likely to be asked about. Once the vote
 * has carried, a line that has not been sent stands before every line that has. The list is read again
 * when the vote's own status moves: the last yes carries the vote in the same press, and every line then
 * stands somewhere new. A launch vote that ended without carrying says that nothing was sent. Draws
 * nothing for anybody the server does not hand the list to.
 */
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import type { FounderList } from "@shared/launchContributions";
import { roadStonePath } from "@shared/roadStones";
import { CHIP_SOFT, HINT, LINK_DOOR, TILE } from "@/components/journey/look";
import { gameFetch } from "@/lib/gameApi";
import { amountOf, sentSentence, standingOf, totalSentence } from "./launchListWords";
import WhoAndAmount from "./WhoAndAmount";

/** Past this many lines the vote itself is off the screen, so the list offers the way down to it. */
const LONG = 5;

export default function LaunchListOnVote({ ballotId, status }: { ballotId: string; status: string }) {
  const { t } = useLingui();
  const [list, setList] = useState<FounderList | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void gameFetch("/api/launch/contributions")
      .then(async (r) => {
        if (r.status === 403) return;
        const data = r.ok ? await r.json() : null;
        if (!live) return;
        setFailed(!data);
        if (data) setList(data);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [status]);

  if (failed) {
    return (
      <p role="alert" className="m-0 text-sm text-destructive">
        <Trans context="the list of contributions on the launch vote page">The list of what people gave before could not be read. Load the page again before you vote.</Trans>
      </p>
    );
  }
  if (!list?.lines.length) return null;

  const open = status === "open";
  // This vote's own list, and where its sending stands. An older vote's page has no list of its own to show.
  const stage = open ? "open" : list.shut?.ballotId === ballotId ? list.shut.code : null;
  if (stage === null) {
    return list.shut ? null : (
      <div className={`${TILE} flex flex-col gap-1`} data-launch-list="missed">
        <p className="m-0 text-sm text-foreground">
          <Trans context="the list of contributions on the launch vote page">This vote did not carry, so nothing on the list of what people gave before was sent. The list is open again for the next vote.</Trans>
        </p>
        <Link href={roadStonePath("honour")} className={LINK_DOOR}>
          <Trans context="the list of contributions on the launch vote page">Open the list</Trans>
        </Link>
      </div>
    );
  }

  const rank = (l: FounderList["lines"][number]) => (l.state === "sent" ? 3 : 0) + (l.mine ? 0 : l.founder ? 1 : 2);
  const lines = [...list.lines].sort((a, b) => rank(a) - rank(b));
  return (
    <section className={`${TILE} flex flex-col gap-2`} aria-labelledby="launch-list" data-launch-list={stage}>
      <h2 id="launch-list" className="m-0 text-base font-bold text-foreground">
        <Trans context="the list of contributions on the launch vote page">What people gave before the Game began</Trans>
      </h2>
      <p className="m-0 text-sm font-semibold text-foreground" data-launch-list-totals="">
        {totalSentence(list.summary)}
      </p>
      <p className="m-0 text-sm text-foreground" data-launch-list-says="">
        {stage === "carried"
          ? sentSentence(lines)
          : stage === "landing"
            ? t({ message: "This vote has passed and has not taken effect yet. Each line is sent when it does.", context: "the list of contributions on the launch vote page" })
            : t({ message: "Each line is sent when this vote carries, and what is sent cannot be taken back.", context: "the list of contributions on the launch vote page" })}{" "}
        <Trans context="the list of contributions on the launch vote page">Only founding members see this list.</Trans>
      </p>
      {/* On a phone the page keeps its own door to the answer under the thumb (YourTurn). */}
      {open && lines.length > LONG ? (
        <p className="m-0 hidden lg:block">
          <a href="#your-answer" className={LINK_DOOR}>
            <Trans context="the list of contributions on the launch vote page">Go to your answer</Trans>
          </a>
        </p>
      ) : null}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {lines.map((l) => {
          const standing = standingOf(l);
          return (
            <li key={l.id} className="flex flex-col gap-0.5 border-t border-border pt-2" data-launch-line={l.id}>
              <WhoAndAmount who={l} amount={amountOf(l.amount, l.tokenName)} />
              {l.mine || l.founder ? (
                <span className={`${CHIP_SOFT} self-start`} data-whose={l.mine ? "mine" : "founder"}>
                  {l.mine ? t({ message: "Your line", context: "the list of contributions on the launch vote page" }) : t({ message: "A founder", context: "the list of contributions on the launch vote page" })}
                </span>
              ) : null}
              <span className="break-words text-sm text-muted-foreground">{l.reason}</span>
              {standing ? <span className={`text-sm font-medium ${l.state === "held" ? "text-destructive" : "text-foreground"}`} data-launch-standing={l.state}>{standing}</span> : null}
            </li>
          );
        })}
      </ul>
      {open ? (
        <ul className={`${HINT} m-0 flex list-disc flex-col gap-1 border-t border-border pl-5 pt-2`} data-launch-list-know="">
          <li><Trans context="the list of contributions on the launch vote page">Tokens minted by hand are not on this list.</Trans></li>
          <li><Trans context="the list of contributions on the launch vote page">If somebody leaves while the vote is open, their line falls away, and less is sent than the launch document says.</Trans></li>
          <li><Trans context="the list of contributions on the launch vote page">If the vote is opened a second time, somebody who compares the two documents may work out one person's amount.</Trans></li>
        </ul>
      ) : null}
    </section>
  );
}
