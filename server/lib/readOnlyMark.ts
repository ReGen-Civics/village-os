/**
 * A READ THAT ONLY READS, OVER THE LOOPBACK (31 Dec 2026; the connector's `admin_read`, server/lib/agentMcp.ts).
 *
 * `admin_read` is announced to a client as a read, so nobody is asked before one. A GET is not always one: some
 * handlers settle, count or record something as they answer. So a read made for `admin_read` carries this mark, and
 * the server runs the whole request inside `runReadOnly` (server/db/readOnlyRequest.ts, the mark the admin live view
 * already runs under): the pool refuses every statement that is not a read.
 *
 * AND IT SAYS SO. A handler may swallow a failed write and answer anyway, and an answer whose own record was refused
 * is not one to hand on. So when any write was refused before the answer went out, the answer carries
 * `x-village-write-refused`, and the connector drops that answer and points the caller at `admin_request`.
 *
 * WHY A PLAIN HEADER IS SAFE: the mark only ever takes power away, as the plain member's mark does
 * (server/lib/readAsMember.ts). Nothing may open anything on it.
 */
import type { NextFunction, Request, Response } from "express";
import { noteWriteRefused, readOnlyReason, runReadOnly } from "../db/readOnlyRequest";

export const READ_ONLY_HEADER = "x-village-read-only";
export const WRITE_REFUSED_HEADER = "x-village-write-refused";

/** The headers that mark an internal request as one that may not write. */
export function readOnlyHeaders(): Record<string, string> {
  return { [READ_ONLY_HEADER]: "1" };
}

/** The same headers when the request being answered is itself marked, for a route that asks this server again; none otherwise. */
export function carriedReadOnlyHeaders(): Record<string, string> {
  return readOnlyReason() ? readOnlyHeaders() : {};
}

/** Whether a marked request had a write refused in it, by its answer's headers. */
export function writeWasRefused(headers: { get(name: string): string | null }): boolean {
  return headers.get(WRITE_REFUSED_HEADER) !== null;
}

/** After a nested call: a write refused in it counts as refused in the request that made it. */
export function carryWriteRefused(headers: { get(name: string): string | null } | undefined): void {
  if (headers && writeWasRefused(headers)) noteWriteRefused();
}

/** Runs a marked request with every write refused, and marks its answer when one was. Any other request is untouched. */
export function readOnlyMark() {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.headers[READ_ONLY_HEADER] === undefined) return next();
    let refused = false;
    const writeHead = res.writeHead;
    res.writeHead = function (this: Response, ...args: unknown[]) {
      if (refused && !res.headersSent) res.setHeader(WRITE_REFUSED_HEADER, "1");
      return (writeHead as (...a: unknown[]) => Response).apply(this, args);
    } as typeof res.writeHead;
    runReadOnly("a read made for an agent", () => next(), () => {
      refused = true;
    });
  };
}
