/**
 * THE SCHEME OF A REQUEST'S OWN ADDRESS: "http" or "https", and nothing else.
 *
 * The one reading every address built from a request takes its scheme from. A
 * proxy that ends TLS says in X-Forwarded-Proto how the visitor arrived, and a
 * chain of proxies says it as a list whose first value is the visitor's. With
 * no such header the connection itself answers: http in development.
 *
 * The header is text a caller can write, so it only ever chooses between the
 * two words, in either case and with spaces around it. A header that is there
 * and names neither reads as https, and so does a request that says nothing
 * at all.
 *
 * The host is a separate question, and each caller reads it from the Host
 * header itself, never from X-Forwarded-Host.
 */
type SchemeOf = { headers?: Record<string, unknown>; protocol?: string };

export function requestScheme(req: SchemeOf): "http" | "https" {
  const said = String(req.headers?.["x-forwarded-proto"] ?? req.protocol ?? "https").split(",")[0].trim().toLowerCase();
  return said === "http" ? "http" : "https";
}
