/**
 * YOUR SEASON, SUMMED UP, ON YOUR PROFILE (idea 4, Rye 2026-10-30).
 *
 * Reachable any time after a season turns, at /profile#season-summary, which
 * is where the after-turn prompt (SeasonSummaryOffer) sends a member. Opens on
 * the most recently closed season; a member with more than one can pick.
 *
 * SHARING. "Save picture" downloads a PNG of the card; "Share" hands the same
 * PNG to the device's share sheet where the browser offers one; "Copy link"
 * copies the member's public profile address. The picture carries only what
 * the member ticked, and cash starts unticked (`SHARE_DEFAULTS`). There is no
 * public link onto these numbers: the server answers only the asker.
 *
 * Renders nothing until a season has closed.
 */
import { useEffect, useRef, useState } from "react";
import { authToken } from "@/lib/gameApi";
import { useAuth } from "@/contexts/AuthContext";
import { SHARE_DEFAULTS, type SeasonSummary, type ShareChoices } from "@shared/seasonSummary";
import { cardPng, drawSeasonCard, fontsReady, paletteFrom, seasonCardModel } from "@/lib/seasonCard";
import SeasonSummaryCard from "./SeasonSummaryCard";
import BeyondTheRoleRead from "@/components/beyond/BeyondTheRoleRead";
import { markSeasonSeen } from "./seen";
import { useTokenName } from "@/hooks/useTokenNames";
import { Trans, useLingui } from "@lingui/react/macro";

const headers = (): Record<string, string> => {
  const t = authToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
};

export const SEASON_SUMMARY_ANCHOR = "season-summary";

export default function SeasonSummarySection() {
  const { t } = useLingui();
  const { user } = useAuth();
  const [summary, setSummary] = useState<SeasonSummary | null>(null);
  const [season, setSeason] = useState<string>("");
  const [choices, setChoices] = useState<ShareChoices>(SHARE_DEFAULTS);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const thanks = useTokenName();
  const CHOICE_WORDS: Record<keyof ShareChoices, string> = {
    earnings: t({ message: "What I earned", context: "season summary section: tick box, share the tokens earned in the picture" }),
    gratitude: thanks,
    cash: t({ message: "Cash", context: "season summary section: tick box, share the cash in the picture" }),
  };

  useEffect(() => {
    let live = true;
    const q = season ? `?season=${encodeURIComponent(season)}` : "";
    fetch(`/api/me/season-summary${q}`, { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (live) setSummary(d?.summary ?? null);
      })
      .catch(() => {
        if (live) setSummary(null);
      });
    return () => {
      live = false;
    };
  }, [season]);

  // Arriving from the prompt: bring the card into view and count it as seen.
  useEffect(() => {
    if (!summary || !user) return;
    markSeasonSeen(String(user.id), summary.season.id);
    if (window.location.hash === `#${SEASON_SUMMARY_ANCHOR}`) {
      document.getElementById(SEASON_SUMMARY_ANCHOR)?.scrollIntoView({ block: "start" });
    }
  }, [summary, user]);

  if (!summary) return null;

  const picture = async (): Promise<Blob | null> => {
    // The article inside the wrapper carries the faces; the wrapper only the colours.
    const palette = paletteFrom(cardRef.current?.firstElementChild ?? cardRef.current);
    await fontsReady(palette);
    const canvas = drawSeasonCard(document.createElement("canvas"), seasonCardModel(summary, choices, thanks), palette);
    return cardPng(canvas);
  };
  // The constructor, because the client's typecheck refuses the `u` flag on a literal.
  const fileName = `${summary.season.name.replace(new RegExp("[^\\p{L}\\p{N}]+", "gu"), "-").toLowerCase() || "season"}-summary.png`;

  const save = async () => {
    setBusy(true);
    setNotice("");
    try {
      const blob = await picture();
      if (!blob) return setNotice(t({ message: "This browser could not make the picture.", context: "season summary section: saving the picture failed" }));
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(t({ message: "Saved. Post it wherever you like.", context: "season summary section: the picture was saved" }));
    } finally {
      setBusy(false);
    }
  };

  const link = summary.member.handle ? `${window.location.origin}/profile/${encodeURIComponent(summary.member.handle)}` : "";
  const canShareFiles = typeof navigator !== "undefined" && typeof navigator.canShare === "function";

  const seasonName = summary.season.name;
  const share = async () => {
    setBusy(true);
    setNotice("");
    try {
      const blob = await picture();
      if (!blob) return setNotice(t({ message: "This browser could not make the picture.", context: "season summary section: saving the picture failed" }));
      const file = new File([blob], fileName, { type: "image/png" });
      if (!navigator.canShare?.({ files: [file] })) return setNotice(t({ message: "This device cannot share a picture. Save it instead.", context: "season summary section: sharing the picture is not possible here" }));
      await navigator.share({ files: [file], title: t({ message: `${seasonName}, summed up`, context: "season summary section: the title handed to the share sheet, the season name first" }), ...(link ? { url: link } : {}) });
    } catch {
      /* the member closed the share sheet */
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setNotice(t({ message: "Link copied.", context: "season summary section: the profile link was copied" }));
    } catch {
      setNotice(link);
    }
  };

  return (
    <section id={SEASON_SUMMARY_ANCHOR} aria-label={t({ message: "Your season, summed up", context: "SeasonSummarySection, aria-label" })} className="scroll-mt-24 space-y-4">
      {summary.seasons.length > 1 && (
        <label className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Trans context="season summary section: label of the season picker">Season</Trans>
          <select
            value={season || summary.season.id}
            onChange={(e) => setSeason(e.target.value)}
            className="min-h-9 rounded-lg border border-border bg-background px-3 text-foreground"
          >
            {summary.seasons.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}{x.closed ? "" : ` ${t({ message: "(running)", context: "season summary section: after a season's name in the picker while it is still open" })}`}
              </option>
            ))}
          </select>
        </label>
      )}

      <div ref={cardRef} data-season-picture="">
        <SeasonSummaryCard summary={summary} choices={choices} />
      </div>

      <div className="rounded-2xl bg-card p-5 shadow-sm space-y-3">
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-card-foreground"><Trans context="SeasonSummarySection, legend">In the picture</Trans></legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {(Object.keys(CHOICE_WORDS) as Array<keyof ShareChoices>).map((k) => (
              <label key={k} className="flex min-h-9 items-center gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={choices[k]}
                  onChange={(e) => setChoices({ ...choices, [k]: e.target.checked })}
                  className="h-4 w-4"
                />
                {CHOICE_WORDS[k]}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            <Trans context="SeasonSummarySection, p">Cash stays out of the picture unless you tick it. Your work and badges are always in it.
          </Trans></p>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={save}
            className="min-h-11 rounded-full bg-notice px-5 text-sm font-semibold text-background disabled:opacity-40"
          >
            <Trans context="SeasonSummarySection, button">Save picture
          </Trans></button>
          {canShareFiles && (
            <button
              type="button"
              disabled={busy}
              onClick={share}
              className="min-h-11 rounded-full border border-border px-5 text-sm font-medium text-foreground disabled:opacity-40"
            >
              <Trans context="SeasonSummarySection, button">Share
            </Trans></button>
          )}
          {link && (
            <button
              type="button"
              onClick={copy}
              className="min-h-11 rounded-full border border-border px-5 text-sm font-medium text-foreground"
            >
              <Trans context="SeasonSummarySection, button">Copy link to my profile
            </Trans></button>
          )}
        </div>
        {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      </div>

      {/* Beyond the role, offered back (the lead, 1 Dec 2026). OUTSIDE the card's ref, so it is never in the picture. */}
      {(summary.beyond ?? []).map((b, i) => (
        <BeyondTheRoleRead key={i} answers={b.answers} mode="season" roles={b.roles} />
      ))}
    </section>
  );
}
