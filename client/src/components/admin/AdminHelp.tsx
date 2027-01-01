/**
 * "What is this?" for the open admin tab.
 *
 * The words come from one file. The button is a real control, at least 44px,
 * and the answer stays on the page.
 */
import { useState } from "react";
import { whatIsThis } from "./adminWords";
import { replayTour } from "./AdminFeel";
import { Trans, useLingui } from "@lingui/react/macro";

/**
 * `quiet`: in the garden a room is already named by its place, and the tour speaks only at the Fire, so the help is one
 * line, a single "What is this room?" button that opens the same answer (phone pass, 7 Dec 2026: the full block stood
 * above every old room and pushed its own work half a screen down).
 */
export default function AdminHelp({ tab, quiet = false }: { tab: string; quiet?: boolean }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const words = whatIsThis(tab);
  const answer = open && (
    <div className="mt-2 rounded-xl border border-border bg-card p-4 text-card-foreground" role="region" aria-label={t({ message: `What is this? ${words.name}`, context: "admin help, the open answer, region label with the tab name" })}>
      <p className="text-sm font-medium">{words.name}</p>
      <p className="mt-1 text-base">{words.help}</p>
    </div>
  );
  if (quiet) {
    return (
      <section className="mb-3">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex min-h-11 items-center rounded-lg px-1 text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Trans context="AdminHelp, the one quiet line above a room in the garden: opens what the room is for">What is this room?</Trans>
        </button>
        {answer}
      </section>
    );
  }
  return (
    <section className="mb-4">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex min-h-[44px] items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Trans context="AdminHelp, button">What is this?
      </Trans></button>
      <button type="button" onClick={replayTour} className="ml-2 inline-flex min-h-[44px] items-center rounded-lg px-3 text-sm text-card-foreground underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Trans context="AdminHelp, button">Show the tour</Trans></button>
      {answer}
    </section>
  );
}
