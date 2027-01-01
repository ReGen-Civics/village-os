/**
 * X-Forwarded-Proto values as a request can carry them, each with the scheme an address built from that request
 * opens with. Every place that builds one is asked with all of them (server/lib/requestScheme.ts).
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
