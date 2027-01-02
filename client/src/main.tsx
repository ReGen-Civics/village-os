import { startTransition } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { fetchConfigCached } from "./lib/gameApi";
import { applyPaper } from "./lib/paperLook";
import { listenForThemeChanges } from "./lib/liveTheme";
import { installCrashReporting } from "./lib/crashReport";
import { installKeyboardRing } from "./lib/keyboardRing";
import { installStaleChunkRecovery } from "./lib/staleChunk";
import { installRouteGrowth } from "./lib/routeGrowth";
import { installSignedReads } from "./lib/signedReads";
import { installServerWords } from "./lib/serverWords/install";
import { afterFirstView, expectFirstPage } from "./lib/afterFirstView";
import "./index.css";
// Light mode as an old sea chart, where the village chose it (look.light_paper; lib/paperLook.ts).
import "./seaChart.css";

/**
 * SELF-HOSTED FONTS (was: a render-blocking Google Fonts <link> in index.html).
 *
 * Three reasons, each sufficient on its own:
 *  - Privacy: the old link sent every member's IP to Google on every page
 *    load. A German court (LG München, 2022) has already held that a GDPR
 *    violation — untenable for a platform sold as "your deployment, your
 *    data".
 *  - Reach: Google's font CDN is blocked in China. A village there simply
 *    could not load the typefaces.
 *  - Speed: two extra DNS+TLS handshakes to third parties before text could
 *    settle. Bundled woff2 rides the same origin with a content hash and a
 *    year-long cache, like every other asset.
 *
 * Latin subset only (covers Spanish: U+0000-00FF has á é í ó ú ñ ü). The old
 * link also fetched Cormorant Garamond in five variants that no font stack
 * used at the time. It came back later as a catalogue offering, below.
 *
 * Weights match what the Tailwind classes actually use (light..bold). Fonts
 * are declared with `font-display: swap` by @fontsource, so text renders in
 * the fallback immediately and never blocks on a font file.
 */
import "@fontsource/montserrat/latin-300.css";
import "@fontsource/montserrat/latin-400.css";
import "@fontsource/montserrat/latin-500.css";
import "@fontsource/montserrat/latin-600.css";
import "@fontsource/montserrat/latin-700.css";
import "@fontsource/raleway/latin-300.css";
import "@fontsource/raleway/latin-400.css";
import "@fontsource/raleway/latin-500.css";
import "@fontsource/raleway/latin-600.css";
import "@fontsource/raleway/latin-700.css";
import "@fontsource/kalam/latin-400.css";
import "@fontsource/kalam/latin-700.css";

/*
 * The FOUNDATION CATALOGUE beyond the defaults (shared/fontCatalog.ts) — the
 * fonts a village can pick in Admin → Typography. All OFL. Declaring a
 * @font-face costs nothing at runtime: the browser downloads a file only
 * when an element actually renders in that family, so unchosen offerings are
 * a few hundred bytes of CSS, not font traffic. Display faces carry
 * 400–700; the body face carries the full working range; accents 400+700;
 * Marcellus is a single-weight face by design.
 *
 * Three offerings carry exactly the cuts they are for, and no more. Cormorant
 * Garamond adds 300 and the 400 and 500 italics, so a heading set light and an
 * italic place line render in the real cuts instead of browser-faked ones.
 * Jost is a light body face set at 300 to 500, and carries 600 and 700 too
 * because buttons, tiles and labels across the app are set semibold; without
 * them the browser fakes the bold. Pinyon Script is a one-line
 * copperplate with a single weight.
 */
import "@fontsource/josefin-sans/latin-400.css";
import "@fontsource/josefin-sans/latin-500.css";
import "@fontsource/josefin-sans/latin-600.css";
import "@fontsource/josefin-sans/latin-700.css";
import "@fontsource/cormorant-garamond/latin-300.css";
import "@fontsource/cormorant-garamond/latin-400.css";
import "@fontsource/cormorant-garamond/latin-400-italic.css";
import "@fontsource/cormorant-garamond/latin-500.css";
import "@fontsource/cormorant-garamond/latin-500-italic.css";
import "@fontsource/cormorant-garamond/latin-600.css";
import "@fontsource/cormorant-garamond/latin-700.css";
import "@fontsource/playfair-display/latin-400.css";
import "@fontsource/playfair-display/latin-500.css";
import "@fontsource/playfair-display/latin-600.css";
import "@fontsource/playfair-display/latin-700.css";
import "@fontsource/marcellus/latin-400.css";
import "@fontsource/nunito-sans/latin-300.css";
import "@fontsource/nunito-sans/latin-400.css";
import "@fontsource/nunito-sans/latin-500.css";
import "@fontsource/nunito-sans/latin-600.css";
import "@fontsource/nunito-sans/latin-700.css";
import "@fontsource/jost/latin-300.css";
import "@fontsource/jost/latin-400.css";
import "@fontsource/jost/latin-500.css";
import "@fontsource/jost/latin-600.css";
import "@fontsource/jost/latin-700.css";
import "@fontsource/caveat/latin-400.css";
import "@fontsource/caveat/latin-700.css";
import "@fontsource/pinyon-script/latin-400.css";
import { warmFirstScreenFonts } from "./fontWarmup";

/*
 * Before the first render, not after it: React's first paint here waits on
 * /api/game/config, and these downloads should already be under way while it
 * does. fontWarmup.ts says which faces and why.
 */
warmFirstScreenFonts();

// Every read of the village's own API carries the sign-in, bare fetch or not
// (lib/signedReads.ts). Before the first read.
installSignedReads();
// A refusal the server sent with a code reads in the reader's language (lib/serverWords/). The words load on the first refusal.
installServerWords();
// Consume the preloaded config now, so it has usually resolved before the
// first render and useGameConfig/useBrandImages start with it (gameApi.ts).
// The village's light-mode paper rides on it (lib/paperLook.ts, seaChart.css). A failed
// read changes nothing: the paper the first-paint script put down stays.
void fetchConfigCached().then((c) => {
  if (c) applyPaper(c.lightPaper);
});
// A Look saved in Admin re-themes open pages without a reload (lib/liveTheme.ts).
listenForThemeChanges();
/*
 * The village's own sounds, if it loaded any (lib/sound.ts, gap G8), and the light a press spreads on a card
 * (lib/touchLight.ts). Both are asked for once the first view is drawn (lib/afterFirstView.ts). Each lives in a
 * shared file, and asked for at boot the two brought some fifty files in front of every first view, on the one
 * connection and the one thread the page itself was waiting on (page speed, 18 Dec 2026). A press before then
 * lands with no glow, and a village's first sound waits for the first view, as it must for the first touch anyway.
 */
afterFirstView(() => {
  void import("./lib/sound").then((m) => m.loadVillageSounds()).catch(() => undefined);
  void import("./lib/touchLight").then((m) => m.installTouchLight()).catch(() => undefined);
});

// A page that outlived a deploy reloads itself once for the new build (lib/staleChunk.ts).
installStaleChunkRecovery();
// Page to page: a root across the top and the new page arriving (lib/routeGrowth.ts). Never on the first page.
installRouteGrowth();
installKeyboardRing();
installCrashReporting();

// The extras wait for the page a visitor asked for to draw, and the page says when (lib/afterFirstView.ts).
expectFirstPage();
// The first draw is a transition, so React works in short slices and hands the thread back between them: on a phone
// the one long task that drew the whole shell became many short ones, and a tap during it is answered.
const root = createRoot(document.getElementById("root")!);
startTransition(() => root.render(<App />));

/*
 * Register the service worker, which exists to cache the Living Map artifact
 * and nothing else (client/public/sw.js explains why it stays that narrow).
 *
 * After the first view (lib/afterFirstView.ts), so it never competes with first
 * paint. The worker takes over the page as soon as it stands, and Safari's engine
 * then asks the network again for whatever the page draws next, so a picture the
 * page had already fetched came twice (23 Dec 2026).
 *
 * Wrapped because a registration failure is a missing optimisation and must never
 * be an error a member sees. Served over http in dev, where browsers refuse to
 * register on anything but localhost; the catch covers that too.
 *
 * Not on /reset, whose job is to unregister every worker: registering there
 * after `load` could put one back behind it on a slow phone. The home page it
 * lands on registers the current one again.
 */
if ("serviceWorker" in navigator && window.location.pathname !== "/reset") {
  afterFirstView(() => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* No caching this visit. The site is unaffected. */
    });
  });
}
