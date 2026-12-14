/**
 * A DECISION WAITS TEN SECONDS, AND UNDO STOPS IT (the lead, 11 Dec 2026: "a few seconds of Undo after a
 * stamp-producing action"). Accepting or declining sends the decision letter and stamps the Gate's card, so the press
 * on the application's page (pages/OpenProposal.tsx) is held (lib/undoHold.ts): nothing is sent until the wait ends,
 * and Undo, or leaving the page, drops it. One subject per proposal, so pressing again replaces the press still waiting.
 * The page draws the Undo bar; inside the Gate the garden's header draws it.
 */
import { useLingui } from "@lingui/react/macro";
import { holdUndo } from "@/lib/undoHold";

/** The hold for one proposal: `hold("adopt" | "decline", run)`, named by who the decision is about. */
export function useDecideHold(p: { id: string; proposer?: string | null; agent?: { name: string } | null } | null) {
  const { t } = useLingui();
  return (kind: "adopt" | "decline", run: () => void) => {
    if (!p) return;
    const who = p.agent ? p.agent.name : (p.proposer ?? t({ message: "this proposal", context: "open proposal: the undo line when the proposer has no name" }));
    holdUndo(
      kind === "adopt"
        ? t({ message: `Accepting ${who}.`, context: "open proposal: the undo line while an accept waits, before its letter goes" })
        : t({ message: `Declining ${who}.`, context: "open proposal: the undo line while a decline waits, before its letter goes" }),
      run,
      `decide:${p.id}`,
    );
  };
}
