/**
 * WHAT A CRAWLER ASKS FOR FIRST: robots.txt and sitemap.xml.
 *
 *   GET /robots.txt    what every crawler is asked to leave alone, and where the sitemap is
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
 * What no crawler fetches on any village: the API, the member pages, the
 * password doors and the map artifact. The artifact is five megabytes of
 * self-contained page and it is an app, so a search index has no use for it,
 * and each fetch of it is bandwidth on the village's bill.
 */
const PRIVATE_RULES: readonly string[] = [
  "Disallow: /api/",
  "Disallow: /admin",
  "Disallow: /profile",
  "Disallow: /messages",
  "Disallow: /wallet",
  "Disallow: /tokens",
  "Disallow: /set-password",
  "Disallow: /forgot-password",
  "Disallow: /verify-email",
  "Disallow: /grounds/",
];

/** robots.txt: the private rules for every crawler, and where the sitemap is. */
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
  const paths = [
    ...PUBLIC_PATHS.filter((p) => brochurePageServed(p) && !(boolVar("entrance.required") && pageBehindEntrance(p))), // a page behind the portal entrance is no page for a crawler
    ...GATED_PATHS.filter(([, id]) => effectiveLifecycle(id) === "public").map(([p]) => p),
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
