/**
 * YOUR OWN LINE for what you gave before the Game began, on your own profile, and beside it the
 * switch that hides your standing and balances from other members (privacy `showHearts`).
 *
 * Draws nothing for a member with no line. The answer holds your lines and nothing that shows
 * another exists (server/routes/launchContributions.ts).
 */
import { useEffect, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { OwnContributionLine } from "@shared/launchContributions";
import { PRIVACY_URL } from "@shared/profileInventory";
import { HINT, TILE } from "@/components/journey/look";
import { gameFetch } from "@/lib/gameApi";

const STATE: Record<OwnContributionLine["state"], MessageDescriptor> = {
  before: msg({ message: "When the launch vote carries, you receive this.", context: "your own line for what you gave before" }),
  sending: msg({ message: "The launch vote has carried. This is on its way to you.", context: "your own line for what you gave before" }),
  sent: msg({ message: "Sent to your wallet.", context: "your own line for what you gave before" }),
  held: msg({ message: "This could not be sent. A founding member can tell you why.", context: "your own line for what you gave before" }),
};

export default function GivenBeforeLine() {
  const { t } = useLingui();
  const [lines, setLines] = useState<OwnContributionLine[]>([]);
  const [show, setShow] = useState<boolean | null>(null);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    let live = true;
    void (async () => {
      const mine = await gameFetch("/api/launch/contributions/mine").then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!live || !mine?.lines?.length) return;
      setLines(mine.lines);
      const privacy = await gameFetch(PRIVACY_URL).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (live && typeof privacy?.privacy?.showHearts === "boolean") setShow(privacy.privacy.showHearts);
    })();
    return () => {
      live = false;
    };
  }, []);

  const toggle = async (next: boolean) => {
    setFailed("");
    const ok = await gameFetch(PRIVACY_URL, { method: "PUT", body: JSON.stringify({ showHearts: next }) }).then((r) => r.ok).catch(() => false);
    if (ok) setShow(next);
    else setFailed(t({ message: "That did not save. Try again.", context: "your own line for what you gave before" }));
  };

  if (!lines.length) return null;
  return (
    <section className={`${TILE} flex flex-col gap-2`} aria-labelledby="given-before" data-given-before="">
      <h3 id="given-before" className="m-0 text-base font-semibold text-foreground">
        <Trans context="your own line for what you gave before">What you gave before the Game began</Trans>
      </h3>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {lines.map((l) => (
          <li key={`${l.tokenSlug}:${l.reason}`} className="flex flex-col gap-1">
            <span className="font-semibold text-foreground">
              {l.amount} {l.tokenName}
            </span>
            <span className="text-sm text-foreground">{l.reason}</span>
            <span className={HINT}>{i18n._(STATE[l.state])}</span>
          </li>
        ))}
      </ul>
      {show !== null ? (
        <label className="flex min-h-11 items-center gap-3 text-sm text-foreground">
          <input type="checkbox" className="size-5 accent-current" checked={show} onChange={(e) => void toggle(e.target.checked)} data-given-before-switch="" />
          <Trans context="your own line for what you gave before">Other members can see my balances and standing on my profile</Trans>
        </label>
      ) : null}
      {failed ? <p role="alert" className="m-0 text-sm text-destructive">{failed}</p> : null}
    </section>
  );
}
