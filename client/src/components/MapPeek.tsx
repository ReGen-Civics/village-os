import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { useModule } from "@/modules/ModuleProvider";
import { Trans, useLingui } from "@lingui/react/macro";

/**
 * A window onto the Living Map, on the landing page.
 *
 * Most people who arrive never find the map, because it is one entry in a
 * menu and a menu entry cannot show you painted land. A moving picture of the
 * village can, so this is a framed peek that opens the real thing.
 *
 * ── WHY IT DOES NOT JUST EMBED THE MAP ───────────────────────────────────
 * The artifact is four megabytes. Loading it for every arrival, including the
 * ones who scroll past, would put the landing page's weight up by an order of
 * magnitude and spend a rural phone's data on something nobody asked for.
 * This repo already measures that: the CI bundle budget caps the whole of
 * dist at 6 MB, and one visit here would exceed it.
 *
 * So the peek is lazy on three conditions, all of which must hold:
 *  - the map module is on for this viewer (no dead frame on a fresh fork),
 *  - the card has actually scrolled into view,
 *  - the connection has not asked us to be careful (`saveData`, or 2g/3g).
 * When any fails, the same card renders as a still invitation that costs
 * nothing. Either way the click goes to the real map.
 *
 * The frame is inert: `pointer-events: none` and `tabIndex={-1}`, so the peek
 * cannot swallow a scroll on a phone or trap focus on the way down the page.
 * It is a picture that happens to be alive; the whole card is the link.
 *
 * ── A CLEAN VIEW OF THE MAP AS IT STANDS (the lead, 27 Nov 2026) ─────────
 * "it's actually not reflecting the latest map ... we shouldn't show those big
 * annoying buttons ... a really nice clean view of the map as it currently
 * stands with the building scale properly". Two causes, two fixes:
 *  - The frame had no shell. The artifact draws its own sample village until a
 *    shell pushes the village's config, so the peek showed the sample: its
 *    EXAMPLE numbers and another village's buildings. The peek now answers the
 *    artifact's `grounds-ready` with the same push the Living Map sends
 *    (components/map/configPush.ts, loaded only once the frame is live).
 *  - The artifact had no peek mode, so its whole HUD and its quest seals drew
 *    in a small window. `#peek` now takes every control, card, seal and name
 *    off and shrinks the buildings to the frame (docs/prototypes/grounds-v0.html,
 *    THE PEEK). `skipIntro` keeps the welcome card out of it.
 */

/** The peek's address: the map's own page, drawn clean, with no welcome card. */
export const PEEK_SRC = "/grounds/index.html#peek&skipIntro";
export default function MapPeek() {
  const { t } = useLingui();
  const mapModule = useModule("map");
  const hostRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const [live, setLive] = useState(false);

  /*
   * The village's own map, pushed into the frame when the artifact says it is
   * ready. Only a message from THIS frame, on this origin, is answered.
   */
  useEffect(() => {
    if (!live) return;
    const blankSent = { current: false };
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const win = frameRef.current?.contentWindow;
      if (!win || ev.source !== win) return;
      if (!ev.data || typeof ev.data !== "object" || ev.data.type !== "grounds-ready") return;
      blankSent.current = false;
      void import("@/components/map/configPush").then((m) => m.pushVillageConfig(win, { blankSent, land: m.readLand() }));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [live]);

  useEffect(() => {
    if (!mapModule) return;
    const el = hostRef.current;
    if (!el) return;

    /*
     * Respect a metered connection. `connection` is unavailable on Safari, in
     * which case the peek loads: guessing "expensive" for every iOS visitor
     * would disable the feature for most phones on the strength of a missing
     * API.
     */
    const conn = (navigator as any).connection;
    // effectiveType is "slow-2g", "2g", "3g" or "4g"; the first three all skip.
    const frugal = Boolean(conn?.saveData) || /^(slow-2g|2g|3g)$/.test(String(conn?.effectiveType ?? ""));
    if (frugal) return;
    // A moving map is decoration, and decoration yields to this preference.
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    if (typeof IntersectionObserver !== "function") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) { setLive(true); io.disconnect(); }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [mapModule?.id]);

  // Nothing to advertise on a fork whose map is off.
  if (!mapModule) return null;

  return (
    <section className="py-16 bg-background">
      <div className="container max-w-5xl">
        <div className="text-center mb-8">
          <h2 className="font-display text-3xl font-bold text-foreground mb-2">
            <Trans context="MapPeek, h2">See the village
          </Trans></h2>
          <p className="text-muted-foreground max-w-xl mx-auto">
            {/* It promised every building traced to something true, the same
                promise the map's own guide made over sample data, and both
                were taken back on 2026-10-02. The map says how it moves. */}
            <Trans context="landing page, map preview, line under the heading">The village drawn as a map you can walk. Step in and tap any building to open its door.</Trans>
          </p>
        </div>

        {/* asChild: the anchor below IS the link (and keeps the ref that watches for the card in view), never a link inside a link. */}
        <Link href="/map" asChild>
          <a
            ref={hostRef as any}
            className="group block relative rounded-2xl overflow-hidden border border-border shadow-lg
                       aspect-[16/9] bg-teal-deep/10 focus:outline-none focus-visible:ring-2
                       focus-visible:ring-teal-deep"
            aria-label={t({ message: "Open the Living Map", context: "MapPeek, aria-label" })}
          >
            {live ? (
              <iframe
                ref={frameRef}
                src={PEEK_SRC}
                title=""
                aria-hidden="true"
                tabIndex={-1}
                loading="lazy"
                className="pointer-events-none absolute inset-0 h-full w-full border-0"
              />
            ) : (
              // The still card. Costs nothing and says the same thing.
              <div className="absolute inset-0 bg-gradient-to-br from-teal-deep/25 via-teal-deep/10 to-amber/20" />
            )}

            {/* A scrim so the label stays legible over painted land. Deeper at the label's
                own height (QA audit, 24 Nov 2026: a pale sky under a thin scrim measured 2.5:1). */}
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/55 to-transparent p-5 pt-10">
              <span className="inline-flex items-center gap-2 text-white font-medium">
                <Trans context="MapPeek, span">Open the Living Map
                <span aria-hidden="true" className="transition-transform group-hover:translate-x-1">
                  &rarr;
                </span></Trans>
              </span>
            </div>
          </a>
        </Link>
      </div>
    </section>
  );
}
