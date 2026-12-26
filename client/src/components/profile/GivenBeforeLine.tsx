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
import { HINT, TICK, TILE } from "@/components/journey/look";
import { displayLocale } from "@/lib/displayLocale";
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
  const [busy, setBusy] = useState(false);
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
    setBusy(true);
    setFailed("");
    const ok = await gameFetch(PRIVACY_URL, { method: "PUT", body: JSON.stringify({ showHearts: next }) }).then((r) => r.ok).catch(() => false);
    setBusy(false);
    if (ok) setShow(next);
    else setFailed(t({ message: "That did not save. Try again.", context: "your own line for what you gave before" }));
  };

  if (!lines.length) return null;
  return (
    <section className={`${TILE} mb-4 flex flex-col gap-3`} aria-labelledby="given-before" data-given-before="">
      <h3 id="given-before" className="m-0 text-base font-semibold text-foreground">
        <Trans context="your own line for what you gave before">What you gave before the Game began</Trans>
      </h3>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {lines.map((l, i) => (
          <li key={i} className="flex flex-col gap-0.5" data-given-before-line={l.state}>
            <span className="font-semibold text-foreground">
              {l.amount.toLocaleString(displayLocale("en"), { maximumFractionDigits: 8 })} {l.tokenName}
            </span>
            <span className="break-words text-sm text-foreground">{l.reason}</span>
            <span className={HINT}>{i18n._(STATE[l.state])}</span>
          </li>
        ))}
      </ul>
      {/* True before the vote opens, while it is open and after it: its document stays to be read. */}
      <p className={`${HINT} m-0`} data-given-before-readers="">
        <Trans context="your own line for what you gave before">In the launch vote, everyone who can vote in this village sees your name and what you receive. Only you and the founding members can read why.</Trans>
      </p>
      {show !== null ? (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 border-t border-border pt-3 text-sm text-foreground">
          <input type="checkbox" className={TICK} checked={show} disabled={busy} onChange={(e) => void toggle(e.target.checked)} data-given-before-switch="" />
          <Trans context="your own line for what you gave before">Other members can see my balances and standing on my profile</Trans>
        </label>
      ) : null}
      {failed ? <p role="alert" className="m-0 text-sm text-destructive">{failed}</p> : null}
    </section>
  );
}
