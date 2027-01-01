/**
 * THE ADDRESS A REQUEST CAME IN ON, as a scheme and a host, or "" for a request that names no host.
 *
 * The shell and everything beside it goes byte for byte to every deployment, so no village's address can be
 * baked in: server/index.ts hands this to the crawler's files (server/routes/searchEngines.ts), the share tags
 * and the share cards. The scheme is server/lib/requestScheme.ts's reading.
 */
import type { Request } from "express";
import { requestScheme } from "./requestScheme";

export function requestOrigin(req: Pick<Request, "headers" | "protocol">): string {
  // The Host header, never X-Forwarded-Host, which the caller writes and a cache in front could keep
  // (R108; rememberDeploymentOrigin in server/index.ts has the detail).
  const host = String(req.headers.host ?? "").trim();
  return host ? `${requestScheme(req)}://${host}` : "";
}

/**
 * THE ADDRESS THIS SERVER GIVES AS ITS OWN, to an agent and to the person who connects one: FRONTEND_URL when it is set,
 * as it is written and without a closing slash, or else the address the request came in on.
 */
export function ownAddress(req: Pick<Request, "headers" | "protocol" | "get">): string {
  return (process.env.FRONTEND_URL || `${requestScheme(req)}://${req.get("host")}`).replace(/\/$/, "");
}
