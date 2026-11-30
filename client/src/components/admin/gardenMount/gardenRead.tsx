/**
 * ONE GARDEN READ (QA pass 9, improvement 1). Every read a garden page makes ends in one of four phases, and a page draws
 * a quiet line ("Nothing waits on you right now") ONLY on `ready`: a read that failed is said as failed, never as none.
 *
 * - `refused`: the server answered 401 or 403. The page says "Closed to you".
 * - `failed`: any other answer that is not OK, a network error, an answer of the wrong shape, or a read that hung past
 *   READ_TIMEOUT_MS (pass 9, P9-10: a hung read used to spin forever). The page says "<Thing> didn't load" with Try again.
 *
 * `gardenRead` makes one read; `ReadLine` draws the line for a read that did not come back ready, and nothing otherwise.
 */
import type { ReactNode } from "react";
import { Trans } from "@lingui/react/macro";

export type GardenRead<T> = { phase: "loading" } | { phase: "ready"; data: T } | { phase: "refused" } | { phase: "failed" };
export type GardenReadDone<T> = Exclude<GardenRead<T>, { phase: "loading" }>;

/** How long a read may take before it is given up as failed. */
export const READ_TIMEOUT_MS = 15_000;

/**
 * One read. `shape` turns the body into what the page needs, or null when the answer is not what was asked for (an
 * empty `{}` where a list belongs is a failed read, never an empty list).
 */
export async function gardenRead<T = unknown>(
  url: string,
  headers: Record<string, string>,
  shape: (body: unknown) => T | null = (b) => b as T,
  timeoutMs: number = READ_TIMEOUT_MS,
): Promise<GardenReadDone<T>> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await Promise.race([
      fetch(url, { headers, signal: ctl.signal }),
      new Promise<never>((_, reject) => ctl.signal.addEventListener("abort", () => reject(new Error("timeout")))),
    ]);
    if (res.status === 401 || res.status === 403) return { phase: "refused" };
    if (!res.ok) return { phase: "failed" };
    const data = shape(await res.json());
    return data === null || data === undefined ? { phase: "failed" } : { phase: "ready", data };
  } catch {
    return { phase: "failed" };
  } finally {
    clearTimeout(timer);
  }
}

/** The data of a ready read, or null for every other phase. */
export const readyData = <T,>(read: GardenRead<T>): T | null => (read.phase === "ready" ? read.data : null);

/** The line for a read that did not come back ready: "<Thing> didn't load" with Try again, or "Closed to you". */
export function ReadLine({ read, thing, onRetry, className, retryClassName }: {
  read: GardenRead<unknown>;
  thing: ReactNode;
  onRetry?: () => void;
  className?: string;
  retryClassName?: string;
}) {
  if (read.phase === "failed") {
    return (
      <div className={className} role="alert" data-read-failed="">
        <p><Trans context="admin garden, a read that failed">{thing} didn't load.</Trans></p>
        {onRetry ? <button type="button" className={retryClassName} onClick={onRetry}><Trans context="admin garden, try a failed read again">Try again</Trans></button> : null}
      </div>
    );
  }
  if (read.phase === "refused") {
    return <p className={className} data-read-refused=""><Trans context="admin garden, a read refused to this reader">Closed to you.</Trans></p>;
  }
  return null;
}
