/**
 * THE WHOLE LIST, ON THE LAUNCH VOTE'S OWN PAGE, for the founding members who are asked to vote on it.
 *
 * Read only: the list is kept on the road's stone (ContributionsPanel). Your own line comes first, then
 * the other founders', because those are the ones a founder is most likely to be asked about. After the
 * vote carries the page says how many read sent. Draws nothing for anybody the server does not hand
 * the list to.
 */
import { useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n } from "@lingui/core";
import { plural } from "@lingui/core/macro";
import type { FounderList } from "@shared/launchContributions";
import { HINT, TILE } from "@/components/journey/look";
import { gameFetch } from "@/lib/gameApi";
import { STATE_WORDS } from "./launchListWords";

export default function LaunchListOnVote() {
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
        if (data) setList(data);
        else setFailed(true);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  if (failed) return <p role="alert" className="m-0 text-sm text-destructive"><Trans context="the list of contributions on the launch vote page">The list of what people gave before could not be read. Read the page again before you vote.</Trans></p>;
  if (!list?.lines.length) return null;
  const rank = (l: FounderList["lines"][number]) => (l.mine ? 0 : l.founder ? 1 : 2);
  const lines = [...list.lines].sort((a, b) => rank(a) - rank(b));
  const carried = list.shut?.code === "carried";
  const sent = lines.filter((l) => l.state === "sent").length;
  const all = lines.length;
  return (
    <section className={`${TILE} flex flex-col gap-2`} aria-labelledby="launch-list" data-launch-list="">
      <h2 id="launch-list" className="m-0 text-base font-semibold text-foreground">
        <Trans context="the list of contributions on the launch vote page">What people gave before the Game began</Trans>
      </h2>
      <p className="m-0 text-sm text-foreground" data-launch-list-totals="">
        {t({ message: plural(list.summary.people, { one: "Total for # person:", other: "Total for # people:" }), context: "launch contributions panel" })}{" "}
        {list.summary.totals.map((x) => `${x.amount} ${x.tokenName}`).join(", ")}
      </p>
      {carried ? (
        <p className="m-0 text-sm font-medium text-foreground" data-launch-list-sent="">
          {t({ message: `Every line must read sent. ${sent} of ${all} do.`, context: "the list of contributions on the launch vote page" })}
        </p>
      ) : (
        <p className={`${HINT} m-0`}>
          <Trans context="the list of contributions on the launch vote page">Each line is sent when this vote carries, and what is sent cannot be taken back. Only founding members see this list.</Trans>
        </p>
      )}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {lines.map((l) => {
          const state = STATE_WORDS[l.state];
          return (
            <li key={l.id} className="flex flex-col gap-1 border-t border-border pt-2" data-launch-line={l.id}>
              <span className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium text-foreground">
                  {l.name}
                  {l.mine ? <span className={HINT}>{" · "}<Trans context="the list of contributions on the launch vote page">Your line</Trans></span> : null}
                  {!l.mine && l.founder ? <span className={HINT}>{" · "}<Trans context="the list of contributions on the launch vote page">A founder</Trans></span> : null}
                </span>
                <span className="font-semibold text-foreground">
                  {l.amount} {l.tokenName}
                </span>
              </span>
              <span className="text-sm text-foreground">{l.reason}</span>
              {state ? (
                <span className="text-sm font-medium text-foreground">
                  {i18n._(state)}
                  {l.state === "held" && l.why ? `. ${l.why}` : ""}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className={`${HINT} m-0`}>
        <Trans context="the list of contributions on the launch vote page">A mint made by hand is not on this list. If a line falls away while the vote is open, less is sent than the launch document says. If the vote is opened a second time, somebody who compares the two documents may work out one person's amount.</Trans>
      </p>
    </section>
  );
}
