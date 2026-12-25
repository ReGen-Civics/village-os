/**
 * ONE ADDRESS FOR A VILLAGE'S PAGES.
 *
 * More than one address can reach the same village. Its host names the one it
 * means in FRONTEND_URL, the address its emails already link to. Whatever
 * names a page's own address is written there, whichever address the request
 * came in on: the canonical link and og:url, the Sitemap line of robots.txt,
 * and every address in sitemap.xml.
 *
 * BOTH OF THESE HOLD, or every byte keeps the address of its own request:
 *   1. The value is an https origin with nothing after it.
 *   2. A request has arrived on that address since this process started: its
 *      own Host header was that address's host. An address that never reaches
 *      this village is never named.
 *
 * Only the variable says what the address is. No header a caller writes is
 * read for it (server/index.ts, requestOrigin). A share picture keeps the
 * address its request came in on (server/lib/pageMeta.ts).
 */

/** FRONTEND_URL as an https origin, or null for any other shape. One trailing slash is allowed, as in the email links. */
export function pageAddressOrigin(env: Record<string, string | undefined> = process.env): string | null {
  const raw = String(env.FRONTEND_URL ?? "").trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname) return null;
  if (url.pathname !== "/" || url.search || url.hash || url.username || url.password) return null;
  return url.origin;
}

/** What the host's log says at boot: the address pages are named at, or that the value is not one pages take. Null with none set. */
export function pageAddressNote(env: Record<string, string | undefined> = process.env): string | null {
  const origin = pageAddressOrigin(env);
  if (origin) return `[page address] pages, robots.txt and sitemap.xml name ${origin} as this village's address, from the first request that arrives there (FRONTEND_URL)`;
  return String(env.FRONTEND_URL ?? "").trim()
    ? "[page address] FRONTEND_URL was passed over. Pages take it only as an https address with nothing after the host, so each page names the address it was asked on"
    : null;
}

/**
 * An address that is a scheme and a host and nothing more: http or https, then
 * a name or an address in brackets, then a port if it has one. A request's own
 * address is put together from two of its headers (server/index.ts,
 * requestOrigin), so it is held to this shape before its host is read.
 */
const SCHEME_AND_HOST = /^https?:\/\/(?:[a-z0-9._-]+|\[[0-9a-f:.]+\])(?::[1-9][0-9]{0,4})?$/i;

/**
 * The host of such an address as the URL parser reads it: lower case, no
 * default port. "" for an address with anything more in it, and for one that
 * does not parse.
 */
const hostOf = (origin: string): string => {
  if (!SCHEME_AND_HOST.test(origin)) return "";
  try {
    return new URL(origin).host;
  } catch {
    return "";
  }
};

/** Other addresses that each get one line in the log. Kept short, because anybody can ask on any name. */
const OTHER_ADDRESSES_SAID = 3;

let site: string | null = null;
let arrived = false;
let say: (line: string) => void = () => {};
const said = new Set<string>();

/** Called once at boot by the search engine routes (server/routes/searchEngines.ts). With null, every page keeps the address of its request. */
export function namePagesAt(origin: string | null, log: (line: string) => void = () => {}): void {
  site = origin;
  arrived = false;
  say = log;
  said.clear();
}

/**
 * The origin a page's own address is written on: the village's site address
 * once a request has arrived on it, and until then the origin of this request.
 *
 * A request has arrived when its own address is a scheme and the site
 * address's host, with nothing more in it. Hosts are compared, so a request
 * that came in as http counts. Once one has arrived, a request that carried no
 * address of its own is named at the site address too.
 */
export function pageOrigin(requestOrigin: string): string {
  if (!site) return requestOrigin;
  const asked = hostOf(requestOrigin);
  if (asked && asked === hostOf(site)) {
    arrived = true;
    return site;
  }
  if (!arrived) return requestOrigin;
  if (asked && said.size < OTHER_ADDRESSES_SAID && !said.has(asked)) {
    said.add(asked);
    // The host comes from the request's own header. An address that holds a line break has no host here, and
    // line breaks are taken out again where the line is written, so one request is one line of the log.
    const printed = asked.replace(/\n|\r/g, "");
    try {
      say(`[page address] a request on ${printed} was answered with ${site} as this village's address`);
    } catch {
      // The page is answered whether or not the line is written.
    }
  }
  return site;
}
