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
import { Component, type ReactNode } from "react";
import { Trans } from "@lingui/react/macro";
import { BTN_PRIMARY } from "@/components/journey/look";
import { reportCrash } from "@/lib/crashReport";
import { isChunkLoadError } from "@/lib/staleChunk";

interface Props {
  /** The room's own name, as its button in the row says it. */
  name: string;
  /** What is open now. When it changes, the room is drawn afresh. */
  of: string;
  /** Beside a room: its side tools, its bar for the thumb. */
  part?: boolean;
  children: ReactNode;
}

interface State {
  error: Error | null;
  of: string;
  tries: number;
}

export class RoomCatch extends Component<Props, State> {
  state: State = { error: null, of: this.props.of, tries: 0 };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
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
