/**
 * A DECISION WAITS TEN SECONDS, AND UNDO STOPS IT (the lead, 11 Dec 2026: "a few seconds of Undo after a
 * stamp-producing action"). Inviting, not inviting, accepting and declining each send a letter and stamp the Gate's card, so the press
 * on the application's page (pages/OpenProposal.tsx) is held (lib/undoHold.ts): nothing is sent until the wait ends,
 * and Undo, or leaving the page, drops it. One subject per proposal, so pressing again replaces the press still waiting.
 * The page draws the Undo bar; inside the Gate the garden's header draws it.
 *
 * THE ANSWER FINDS ITS PERSON (23 Dec 2026). Next opens somebody else's page inside those ten seconds. The press keeps the
 * person, the words and the ticks it was made with, so the letter goes where it was meant to; what comes back must not be
 * written onto whoever is open by then, nor lost with the page that is gone. `useLanding` hands it to the page showing that
 * person now. When none does, a toast says whose it was, a refusal as plainly as a success, and that page says it in full,
 * with an invitation's link, the next time this reader opens it.
 */
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useLingui } from "@lingui/react/macro";
import { holdUndo } from "@/lib/undoHold";

/** What an act on a proposal answered. */
export interface Landed {
  ok: boolean;
  text: string;
  /** The invitation's link, when there is one to hand on. In memory only. */
  link?: string | null;
  /** The note that went with it. */
  note?: string;
}

/** The page on screen for a proposal, and an answer no page has said yet, each for one reader. */
const onScreen = new Map<string, (a: Landed) => void>();
const unsaid = new Map<string, Landed>();

/** Gives an act's answer to the page of the person it was about, wherever this reader has gone since the press. */
export function useLanding(id: string, reader: string | null | undefined, who: string, hear: (a: Landed) => void): (a: Landed) => void {
  const { t } = useLingui();
  const place = `${reader ?? ""}:${id}`;
  const latest = useRef(hear);
  latest.current = hear;
  useEffect(() => {
    const mine = (a: Landed) => latest.current(a);
    onScreen.set(place, mine);
    const late = unsaid.get(place);
    if (late) {
      unsaid.delete(place);
      mine(late);
    }
    return () => {
      if (onScreen.get(place) === mine) onScreen.delete(place);
    };
  }, [place]);
  return (a) => {
    const page = onScreen.get(place);
    if (page) return page(a);
    // The page that asked is gone. It still drops its kept note, and the answer waits for whoever opens it next.
    hear(a);
    unsaid.set(place, a);
    (a.ok ? toast.success : toast.error)(t({ message: `On ${who}'s page`, context: "open proposal: whose decision the line under it is about, said when the reader has gone on to somebody else's page" }), {
      description: a.text,
      duration: a.ok ? 10_000 : Infinity,
      closeButton: true,
      // Not at the foot, where the toasts are: that is where the Undo of a decision made since is counting down.
      position: "top-center",
    });
  };
}

type Named = { id: string; proposer?: string | null; agent?: { name: string } | null } | null;

/** Who a decision is about, by name. */
export function useWho(p: Named): string {
  const { t } = useLingui();
  return p?.agent ? p.agent.name : (p?.proposer ?? t({ message: "this proposal", context: "open proposal: the undo line when the proposer has no name" }));
}

/** The hold for one proposal: every letter pressed on its page waits, named by who it is about. */
export function useDecideHold(p: Named) {
  const { t } = useLingui();
  const who = useWho(p);
  return (kind: "invite" | "toCircle" | "adopt" | "decline" | "notInvite", run: () => void) => {
    if (!p) return;
    holdUndo(
      kind === "adopt"
        ? t({ message: `Accepting ${who}.`, context: "open proposal: the undo line while an accept waits, before its letter goes" })
        : kind === "decline"
          ? t({ message: `Declining ${who}.`, context: "open proposal: the undo line while a decline waits, before its letter goes" })
          : kind === "invite"
            ? t({ message: `Inviting ${who} to the conversations.`, context: "open proposal: the undo line while an invitation waits, before it goes" })
            : kind === "toCircle"
              ? t({ message: `Sending ${who}'s proposal to the circle.`, context: "open proposal: the undo line while our yes waits, on a role that names no conversations" })
              : t({ message: `Sending ${who} the not-invited letter.`, context: "open proposal: the undo line while the not-invited letter waits, before it goes" }),
      run,
      `decide:${p.id}`,
    );
  };
}
