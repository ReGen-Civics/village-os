/**
 * THE LITTLE DOWNLOAD ICON BESIDE A BUTTON, for a how-to guide a village has uploaded (Rye, 7-8 Dec 2026: "we should
 * have a little download icon next to the buttons on these in the site so that users can download the PDF's that share
 * how they work if they need more info on how to do it"; the icon is "page and arrow").
 *
 * TWO GUIDES, Fixes & features and Edit words. Each is a PDF the village uploads in Admin (shared/guidePdfs.ts), so the
 * link draws only while that guide is set and nothing is drawn for a village that has none.
 *
 * A LINK OF ITS OWN, BESIDE THE BUTTON AND NEVER INSIDE IT: a link nested in a button is invalid and a press would do
 * both. It is small to look at and 44 by 44 to press. It is an icon with no words of its own, so the Edit words tap layer
 * (words/wordsPointing.ts `tapKind`) lets it do what it does while the switch is on.
 *
 * THE MARK is lucide's `file-down`, drawn inline: a new lucide import costs every first view.
 */
import type { MouseEventHandler } from "react";
import { useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { useGameConfig } from "@/lib/gameApi";

export type GuideId = "fixes" | "editWords";

/** The guide's uploaded address on this village's uploads, or null while none is set. */
export function useGuidePdf(guide: GuideId): string | null {
  const images = useGameConfig()?.images;
  const url = guide === "fixes" ? images?.fixesGuidePdf : images?.editWordsGuidePdf;
  return typeof url === "string" && url !== "" ? url : null;
}

/** A page with an arrow down. Decorative: the link's label names it. */
export function GuideDownloadMark({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" data-guide-download-mark="" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M12 18v-6" />
      <path d="m9 15 3 3 3-3" />
    </svg>
  );
}

/** How the link is dressed: on a page, on a dark band, or as the round chip that stands beside a row in Scarlet's menu. */
export type GuideTone = "plain" | "band" | "chip";

const TONE: Record<GuideTone, string> = {
  plain: "text-muted-foreground hover:text-foreground",
  band: "text-white/90 hover:text-white hover:bg-white/10",
  chip: "text-card-foreground",
};

/**
 * The link, or nothing when this village set no PDF for the guide. A 44 by 44 target around a small mark; `chip` draws
 * the mark in a round card beside Scarlet's rows, the way their own marks stand.
 */
export function GuideDownloadLink({
  guide,
  tone = "plain",
  onClick,
  role,
  tabIndex,
  className = "",
}: {
  guide: GuideId;
  tone?: GuideTone;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  role?: "menuitem";
  tabIndex?: number;
  className?: string;
}) {
  const { t } = useLingui();
  const url = useGuidePdf(guide);
  if (!url) return null;
  const label =
    guide === "fixes"
      ? t(msg({ message: "Download the Fixes & features guide (PDF)", context: "guide download: the link beside the Fixes & features button" }))
      : t(msg({ message: "Download the Edit words guide (PDF)", context: "guide download: the link beside the Edit words switch" }));
  return (
    <a
      href={url}
      download
      aria-label={label}
      title={label}
      role={role}
      tabIndex={tabIndex}
      onClick={onClick}
      data-guide-download={guide}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${TONE[tone]} ${className}`}
    >
      {tone === "chip" ? (
        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card shadow-lg">
          <GuideDownloadMark className="size-4" />
        </span>
      ) : (
        <GuideDownloadMark className="size-4" />
      )}
    </a>
  );
}
