/**
 * WHAT A CRAWLER ASKS FOR FIRST: robots.txt and sitemap.xml.
 *
 *   GET /robots.txt    what every crawler is asked to leave alone, the three pictures under /api/ it may fetch, and where the sitemap is
 *   GET /sitemap.xml   the public pages this village serves
 *
 * Both are written for each request. The shell and everything beside it goes
 * byte for byte to every deployment, so no village's address can be written
 * into a file ahead of time. Each answer is written on the village's one site
 * address once the village has one that requests arrive on, and until then on
 * the address its own request came in on (server/lib/pageAddress.ts). This
 * module hands that rule the site address at boot, so the pages name the same
 * address these two files do.
 *
 * Registered in server/index.ts where robots.txt always was, because Express
 * matches in registration order.
 */
import type { Express, Request } from "express";
import { brochurePageServed } from "../lib/brochurePages";
import { escapeHtml } from "../lib/comms/mailer";
import { effectiveLifecycle } from "../lib/modules";
import { namePagesAt, pageAddressNote, pageAddressOrigin, pageOrigin } from "../lib/pageAddress";
import { SHARE_CARD_PATH } from "../lib/pageMeta";
import { boolVar } from "../lib/variables";
import { pageBehindEntrance } from "../../shared/entrance";

export interface SearchEngineDeps {
  /** The address this request came in on: its Host header, never X-Forwarded-Host (server/index.ts, requestOrigin). */
  origin(req: Request): string;
  /** Where this module's log lines go. server/index.ts passes none, and they go to the console. */
  say?: (line: string) => void;
}

/** How long a cache may keep either file. */
const KEPT_AN_HOUR = "public, max-age=3600";

/**
 * Three pictures a page's head names are made by the server and served under
 * /api/: the village's share card (SHARE_CARD_PATH, server/routes/shareCard.ts),
 * a quest's poster (/api/og/quest/:id, server/routes/quests.ts) and the touch
 * icon (TOUCH_ICON_PATH, server/routes/touchIcon.ts). A page's head names the
 * card as og:image for any picture a card can be made from, a quest's page
 * names its poster, and the shell names the touch icon on every page. A
 * crawler that keeps to robots.txt fetches a picture only where the file lets
 * it, so these three addresses are open. A picture with no card keeps its own
 * address (server/lib/pageMeta.ts), and an upload's own address stays closed
 * with the rest of /api/.
 *
 * Each Allow is longer than the Disallow it sits inside, which is how the
 * standard (RFC 9309) chooses between two rules that match, and each stands
 * first for a crawler that takes the first rule that matches.
 */
const TOUCH_ICON_PATH = "/api/brand/touch-icon.png";
const SHARE_PICTURE_RULES: readonly string[] = [`Allow: ${SHARE_CARD_PATH}`, "Allow: /api/og/quest/", `Allow: ${TOUCH_ICON_PATH}`];

/**
 * The rules every crawler is given on every village. After the share pictures,
 * what no crawler fetches: the rest of the API, the member pages, the camp's
 * page, the password doors and the map artifact. The artifact is five
 * megabytes of self-contained page and it is an app, so a search index has no
 * use for it, and each fetch of it is bandwidth on the village's bill.
 */
const PRIVATE_RULES: readonly string[] = [
  ...SHARE_PICTURE_RULES,
  "Disallow: /api/",
  "Disallow: /admin",
  "Disallow: /profile",
  "Disallow: /messages",
  "Disallow: /wallet",
  "Disallow: /camp",
  "Disallow: /tokens",
  "Disallow: /set-password",
  "Disallow: /forgot-password",
  "Disallow: /verify-email",
  "Disallow: /grounds/",
];

/** robots.txt: the same rules for every crawler, and where the sitemap is. */
export function standingRobots(origin: string): string {
  return ["User-agent: *", ...PRIVATE_RULES, origin ? `Sitemap: ${origin}/sitemap.xml` : ""].filter(Boolean).join("\n") + "\n";
}

/*
 * The public pages, read off the footer nav in client/src/components/
 * Layout.tsx: what the village links to is what a crawler should find. The
 * member pages (/profile, /messages, /wallet, the admin pages, the password
 * doors) are left out on purpose, and robots.txt refuses them.
 */
const PUBLIC_PATHS = [
  "/", "/investor", "/steward", "/resident", "/prosperity", "/love-letter",
  "/visit", "/gratitude", "/work-with-us", "/governance", "/circles", "/roles",
  "/how-we-create", "/good-neighbor", "/team", "/game-mechanics", "/exit-policy",
  "/co-creators-guide", "/quests", "/housing", "/opportunities",
  "/master-plan",
];
/*
 * Two of the footer's links belong to modules. Each draws the not-found page
 * while its module is off, which is how every optional module ships, so each
 * is listed only while its module serves everyone.
 */
const GATED_PATHS: Array<[string, string]> = [["/network", "network"], ["/contribute", "commerce"]];

/** sitemap.xml: the public pages this village serves, on one origin. */
export function sitemapXml(origin: string): string {
  // A page behind the portal entrance is no page for a crawler, whichever of the two lists it is on.
  const behindEntrance = (p: string): boolean => boolVar("entrance.required") && pageBehindEntrance(p);
  const paths = [
    ...PUBLIC_PATHS.filter((p) => brochurePageServed(p) && !behindEntrance(p)),
    ...GATED_PATHS.filter(([p, id]) => effectiveLifecycle(id) === "public" && !behindEntrance(p)).map(([p]) => p),
  ];
  const urls = paths.map((p) => `  <url><loc>${escapeHtml(origin + p)}</loc></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function register(app: Express, deps: SearchEngineDeps): void {
  // The site address is read once, here, and the host's log says what was taken.
  const say = deps.say ?? ((line: string) => console.log(line));
  namePagesAt(pageAddressOrigin(), say);
  const note = pageAddressNote();
  if (note) say(note);

  /** The address both files are written on. */
  const address = (req: Request): string => pageOrigin(deps.origin(req));

  app.get("/robots.txt", (req, res) => {
    res.type("text/plain").set("Cache-Control", KEPT_AN_HOUR).send(standingRobots(address(req)));
  });

  app.get("/sitemap.xml", (req, res) => {
    res.type("application/xml").set("Cache-Control", KEPT_AN_HOUR).send(sitemapXml(address(req)));
  });
}
