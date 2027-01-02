/**
 * PREVIOUS, NEXT AND ALL PROPOSALS FOR THE ROLE, above "Next act" and under the proposal (the lead, 11 Dec 2026). The
 * order is the board's (neighboursOf in boardModel.ts). Each is a real link to the Gate's own address, carrying the role so a
 * refresh keeps the same list; inside the Gate a plain click opens it in place. At either end the link stands
 * disabled, never hidden. "3 of 12" sits between them. The ← and → keys move too, when no field has focus (the top row
 * only, so one press moves once).
 *
 * ONCE A PERSON IS DECIDED the board no longer lists them, so they have no place in it and no "3 of 12"; the row stays,
 * with the two people they stood between, because the next thing a reader wants is the next person (23 Dec 2026).
 *
 * Reads what the board reads, the desk and people's votes. A reader the desk refuses sees no row.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import type { GateCardsRead } from "@shared/gateCards";
import { gameFetch } from "@/lib/gameApi";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";
import type { DeskApplication } from "./comingInModel";
import { neighboursOf, type Neighbours } from "./boardModel";
import { viewDoor } from "./cardDoor";
import "./gate.css";
import { NO_ROLE_CARD, ROLE_CARD_PARAM, roleNameParts } from "./RoleCards";

type OpenView = (view: string, params?: Readonly<Record<string, string>>) => void;

async function readJson(path: string): Promise<unknown> {
  try {
    const res = await gameFetch(path, { method: "GET", cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** The people beside this one: on the board, or, once the board no longer lists them, where they stood (`gone`). */
export type Beside = Neighbours & { gone?: true };

/**
 * This proposal's neighbours on the board, read again whenever the proposal or the role changes and after every act on its
 * page (`version`, ApplicationPath.tsx). Null until read, or when the board never showed it to this reader.
 */
export function useNeighbours(ref: string | null, role: string | null, version = 0): Beside | null {
  const [n, setN] = useState<Beside | null>(null);
  // A new person starts with no row; the same one, read again after an act, keeps theirs until the answer is in.
  useEffect(() => setN(null), [ref, role]);
  useEffect(() => {
    let live = true;
    if (!ref) return;
    void (async () => {
      const [desk, votes] = await Promise.all([readJson("/api/admin/open-proposals"), readJson("/api/admin/gate-cards")]);
      const rows = desk && typeof desk === "object" && Array.isArray((desk as { proposals?: unknown }).proposals) ? ((desk as { proposals: DeskApplication[] }).proposals) : null;
      if (!live || !rows) return;
      const read = votes && typeof votes === "object" && (votes as GateCardsRead).cards ? (votes as GateCardsRead) : null;
      const now = neighboursOf(rows, read, ref, role);
      // The nearest ones still on the board: whoever stood right beside them may have been decided too.
      const here = new Set(rows.map((r) => r.id));
      const near = (refs: string[]) => refs.find((r) => here.has(r)) ?? null;
      setN((was) => now ?? (was ? { ...was, prev: near(was.refs.slice(0, was.index).reverse()), next: near(was.refs.slice(was.index + 1)), gone: true } : null));
    })();
    return () => {
      live = false;
    };
  }, [ref, role, version]);
  return n;
}

/** The Gate's address of a proposal, with the role whose list it is in. */
export const proposalAddress = (ref: string, role: string | null): string => viewAddress("gate", "application", role ? { id: ref, role } : { id: ref });
/** The board, opened on the role's card and at this proposal. */
export const boardParams = (roleName: string | null, ref: string): Record<string, string> => ({ [ROLE_CARD_PARAM]: roleName ?? NO_ROLE_CARD, card: ref });
export const boardAddress = (roleName: string | null, ref: string): string => viewAddress("gate", "board", boardParams(roleName, ref));

export default function ProposalSteps({ n, at, onOpenView, keys = false }: { n: Beside | null; at: "top" | "bottom"; onOpenView?: OpenView; keys?: boolean }) {
  const { t } = useLingui();
  const role = n?.roleId ?? null;
  const toParams = (ref: string): Record<string, string> => (role ? { id: ref, role } : { id: ref });

  useEffect(() => {
    if (!keys || !n) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.closest("[role=radiogroup],[role=slider],[role=tablist],[role=listbox],[role=menu]"))) return;
      const to = e.key === "ArrowLeft" ? n.prev : n.next;
      if (!to) return;
      e.preventDefault();
      if (onOpenView) onOpenView("application", toParams(to));
      else window.location.assign(proposalAddress(to, role));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!n) return null;
  // Said by its name alone, as the board's role card says it ("Chef", never "Chef (Its Circle)"); the address keeps the whole.
  const shortName = n.roleName ? roleNameParts(n.roleName).name : null;
  const roleName = shortName ?? t({ message: "proposals naming no role", context: "admin gate application, the list of proposals that name no role" });
  const step = (to: string | null, label: string, which: "prev" | "next") =>
    to ? (
      <a className="gate-retry" {...viewDoor("application", toParams(to), onOpenView)} rel={which} data-proposal-step={which}>
        {label}
      </a>
    ) : (
      <a className="gate-retry" aria-disabled="true" role="link" data-proposal-step={which}>
        {label}
      </a>
    );
  return (
    <nav
      className="gate-steps"
      aria-label={t({ message: `Proposals for ${roleName}`, context: "admin gate application, the row that moves between one role's proposals" })}
      data-proposal-steps={at}
    >
      {step(n.prev, t({ message: "← Previous", context: "admin gate application, open the proposal above this one on the board" }), "prev")}
      {n.gone ? <span /> : (
        <span className="gate-steps-place" data-proposal-place="">
          {t({ message: `${n.index + 1} of ${n.refs.length}`, context: "admin gate application, where this proposal stands in its role's list" })}
        </span>
      )}
      {step(n.next, t({ message: "Next →", context: "admin gate application, open the proposal below this one on the board" }), "next")}
      <a className="gate-retry gate-steps-all" {...viewDoor("board", boardParams(n.roleName, n.refs[n.index]), onOpenView)} data-proposal-all="">
        {shortName
          ? t({ message: `All proposals for ${shortName}`, context: "admin gate application, back to the board on this role's card" })
          : t({ message: "All proposals naming no role", context: "admin gate application, back to the board on the card of proposals naming no role" })}
      </a>
    </nav>
  );
}
