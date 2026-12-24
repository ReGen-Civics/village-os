/**
 * ONE GARDEN READ (QA pass 9, improvement 1). Every read a garden page makes ends in one of four phases, and a page draws
 * a quiet line ("Nothing waits on you right now") ONLY on `ready`: a read that failed is said as failed, never as none.
 *
 * - `refused`: the server answered 401 or 403. The page says "Closed to you".
 * - `failed`: any other answer that is not OK, a network error, an answer of the wrong shape, or a read that hung past
 *   READ_TIMEOUT_MS (pass 9, P9-10: a hung read used to spin forever). The page says "<Thing> didn't load" with Try again.
 *
 * `gardenRead` makes one read; `ReadLine` draws the line for a read that did not come back ready, and nothing otherwise.
 * `RoomCatch`, at the foot, stands round a whole room: for one that draws straight from an answer it did not get.
 */
import { Component, type ReactNode } from "react";
import { Trans } from "@lingui/react/macro";
import { BTN_PRIMARY } from "@/components/journey/look";
import { reportCrash } from "@/lib/crashReport";
import { isChunkLoadError } from "@/lib/staleChunk";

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

interface RoomCatchProps {
  /** The room's own name, as its button in the row says it. */
  name: string;
  /** What is open now. When it changes, the room is drawn afresh. */
  of: string;
  /** Beside a room: its side tools, its bar for the thumb. */
  part?: boolean;
  children: ReactNode;
}

interface RoomCatchState {
  error: Error | null;
  of: string;
  tries: number;
}

/**
 * ONE ROOM THAT CANNOT BE DRAWN NEVER TAKES THE PLACE DOWN WITH IT (23 Dec 2026).
 *
 * A room that draws straight from an answer it did not get throws while it is drawn, and the nearest catch was the whole
 * site's (components/ErrorBoundary.tsx): Admin's header, the way back, the rooms beside it and Scarlet all gave way to
 * "This page didn't load". So the shell draws every room inside this: the room's own name, one sentence and Try again,
 * where the room would be, and everything round it stays.
 *
 *   - `of` is what is open now (the address). Another room, or another card in the same one, starts clean.
 *   - Try again draws the room afresh, so it asks the server again. The button keeps the keyboard when it fails again.
 *   - The crash is still told to the server, once, as the site's own catch tells it (lib/crashReport.ts).
 *   - A page file that a new version replaced is not this catch's: it goes on up to the site's, which reloads once
 *     (lib/staleChunk.ts), because no second try can fetch a file that is gone.
 *
 * It holds what a room does while it is DRAWN. A room that reads a refused answer and says nothing about it is that room's
 * own fault to mend: pages/Admin.arrival.test.tsx opens every one with its reads refused and lists the ones held here.
 */
export class RoomCatch extends Component<RoomCatchProps, RoomCatchState> {
  state: RoomCatchState = { error: null, of: this.props.of, tries: 0 };

  static getDerivedStateFromError(error: Error): Partial<RoomCatchState> {
    return { error };
  }

  static getDerivedStateFromProps(props: RoomCatchProps, state: RoomCatchState): Partial<RoomCatchState> | null {
    return props.of === state.of ? null : { error: null, of: props.of, tries: 0 };
  }

  componentDidCatch(error: Error) {
    if (!isChunkLoadError(error)) reportCrash(error, "boundary");
  }

  render() {
    const { error, tries } = this.state;
    if (!error) return this.props.children;
    if (isChunkLoadError(error)) throw error;
    return (
      <div role="alert" data-room-caught={this.props.name} className="rounded-xl border border-border bg-card p-4 text-card-foreground sm:p-6">
        <p className="font-display text-xl leading-tight">{this.props.name}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {this.props.part ? (
            <Trans context="admin garden, a part beside a room could not be drawn; its name stands above">This part did not load. Everything else is still here.</Trans>
          ) : (
            <Trans context="admin garden, one room could not be drawn; its name stands above">This room did not load. Everything else in Admin is still here.</Trans>
          )}
        </p>
        <button
          type="button"
          // After a try that failed too, the keyboard is back where it was; the page never moves for it.
          ref={(b) => { if (tries > 0) b?.focus({ preventScroll: true }); }}
          onClick={() => this.setState({ error: null, tries: tries + 1 })}
          className={`mt-4 ${BTN_PRIMARY}`}
        >
          <Trans context="admin garden, one room could not be drawn: draw it again">Try again</Trans>
        </button>
      </div>
    );
  }
}
