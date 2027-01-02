/**
 * X-Forwarded-Proto values as a request can carry them, each with the scheme an address built from that request
 * opens with. The function (server/lib/requestScheme.ts) and the places a test can call are asked with all of them:
 * requestOrigin, ownAddress and the connector's sign-in address, feedOrigin, the icon routes and the private circle
 * calendar.
 *
 * `null` is a request that carries no such header, asked over plain http as in development.
 */
export type ForwardedCase = readonly [header: string | null, scheme: "http" | "https"];

/** What a proxy sends, or a connection with no proxy in front. */
export const ORDINARY_PROTOCOLS: readonly ForwardedCase[] = [
  [null, "http"],
  ["https", "https"],
  ["http", "http"],
  ["https, http", "https"],
  ["https,http", "https"],
  ["http, https", "http"],
];

/** Anything else a caller can write there. */
export const ODD_PROTOCOLS: readonly ForwardedCase[] = [
  ["HTTPS", "https"],
  ["Http", "http"],
  ["", "https"],
  [", http", "https"],
  ["ftp", "https"],
  ["https:", "https"],
  ["other.example", "https"],
  ["http://other.example/x?", "https"],
  ["https://other.example/x?", "https"],
  ["https://other.example/#, https", "https"],
];

/** The headers a request with this value carries. */
export const forwardedHeaders = (header: string | null): Record<string, string> => (header === null ? {} : { "x-forwarded-proto": header });
