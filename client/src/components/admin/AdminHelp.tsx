/**
 * "What is this room?" for the open admin tab: one quiet line that opens what the room is for (phone pass, 7 Dec 2026:
 * a full block stood above every room and pushed its own work half a screen down). The place already names the room.
 *
 * The words come from one file. The button is a real control, at least 44px, and the answer stays on the page.
 */
import { useState } from "react";
import { whatIsThis } from "./adminWords";
import { Trans, useLingui } from "@lingui/react/macro";

export default function AdminHelp({ tab }: { tab: string }) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const words = whatIsThis(tab);
  const answer = open && (
    <div className="mt-2 rounded-xl border border-border bg-card p-4 text-card-foreground" role="region" aria-label={t({ message: `What is this? ${words.name}`, context: "admin help, the open answer, region label with the tab name" })}>
      <p className="text-sm font-medium">{words.name}</p>
      <p className="mt-1 text-base">{words.help}</p>
    </div>
  );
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
