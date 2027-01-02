/**
 * THE CONVERSATIONS, IN THE INVITER'S ORDER (the lead, 11 Dec 2026: "I should be able to select which one to send them
 * to do the interview first"). The decide panel's list before "Invite to the conversations": the role card's order to
 * begin with, and Earlier, Later and Make first on each conversation that may move. The final conversation stays last
 * (shared/conversationOrder.ts says why). Plain buttons, so a keyboard and a phone move them the same way; after a move
 * the focus stays on the conversation that moved, and a polite line says where it went.
 *
 * When the conversation that would come first has no booking link, the inviter reads it here, before the invitation
 * goes: the letter then tells the applicant someone will write with times.
 *
 * TWO PEOPLE WHO CAN SWAP ARE ONE QUESTION (23 Dec 2026): "Who talks with them first?", one choice each, with who holds the
 * role, how long and whether it can be booked. Five buttons said the same thing twice. Three or more keep the moves.
 */
import { useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { makeFirst, moveConversation, orderChanged } from "@shared/conversationOrder";
import { roleWithHolders } from "@shared/roleHolderLabel";
import { BTN_SECONDARY, HINT } from "@/components/journey/look";

export interface OrderRow {
  roleId: string;
  role: string;
  /** Who holds it now, by first name (shared/roleHolderLabel.ts). */
  holders?: string[];
  minutes: number;
  /** It has a way to book: a booking link of the role or of someone holding it. */
  booking?: boolean;
  final?: boolean;
}

const MOVE = `${BTN_SECONDARY} min-w-11 px-3`;

export default function ConversationOrder({ list, cardOrder, onChange, busy }: {
  list: readonly OrderRow[];
  /** The role card's order of the conversations that may move, to compare and to go back to. */
  cardOrder: readonly string[];
  onChange: (next: OrderRow[]) => void;
  busy: boolean;
}) {
  const { t } = useLingui();
  const [said, setSaid] = useState("");
  /** Where focus goes after a move: the moved conversation's row, by role. */
  const focusAfter = useRef<{ roleId: string; which: "up" | "down" | "row" } | null>(null);
  const rowRefs = useRef(new Map<string, HTMLLIElement>());
  const total = list.reduce((n, c) => n + c.minutes, 0);
  const movable = list.filter((c) => !c.final).length;
  const changed = orderChanged(list, cardOrder);
  const first = list.find((c) => !c.final);

  useEffect(() => {
    const f = focusAfter.current;
    if (!f) return;
    focusAfter.current = null;
    const row = rowRefs.current.get(f.roleId);
    const target = row?.querySelector<HTMLButtonElement>(`[data-order-move="${f.which}"]:not(:disabled)`) ?? row?.querySelector<HTMLButtonElement>("button:not(:disabled)") ?? row;
    target?.focus();
  }, [list]);

  const moved = (next: OrderRow[], roleId: string, which: "up" | "down" | "row") => {
    const at = next.findIndex((c) => c.roleId === roleId);
    const c = next[at];
    focusAfter.current = { roleId, which };
    setSaid(c ? t({ message: `${c.role} is now conversation ${at + 1}.`, context: "open proposal: our review, said after a conversation moved" }) : "");
    onChange(next);
  };

  const last = list.find((c) => c.final);
  if (movable === 2) {
    const inCardOrder = cardOrder.map((r) => list.find((c) => c.roleId === r)).filter((c): c is OrderRow => !!c);
    const finalRole = last ? roleWithHolders(last.role, last.holders) : "";
    const minutesOf = (c: OrderRow) => t({ message: `${c.minutes} minutes`, context: "open proposal: our review, a conversation's length" });
    return (
      <div className="mt-2 grid gap-3" data-conversation-order="pick">
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-foreground">{t({ message: "Who talks with them first?", context: "open proposal: our review, one choice between two conversations" })}</legend>
          {inCardOrder.map((c) => (
            <label key={c.roleId} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 ${first?.roleId === c.roleId ? "border-notice" : "border-border"}`} data-order-pick={c.roleId}>
              <input
                type="radio"
                name="op-first-talk"
                className="mt-0.5 size-5 shrink-0 accent-notice"
                checked={first?.roleId === c.roleId}
                disabled={busy}
                onChange={() => onChange(makeFirst(list, list.findIndex((x) => x.roleId === c.roleId)))}
              />
              <span className="min-w-0">
                <span className="block font-semibold text-foreground">{roleWithHolders(c.role, c.holders)}</span>
                <span className="block text-sm text-muted-foreground">
                  {minutesOf(c)}
                  {c.booking === false ? ` · ${t({ message: "no booking link", context: "open proposal: our review, beside a conversation nobody can book by a link" })}` : ""}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        {first && first.booking === false && <NoBooking role={first.role} />}
        <p className={HINT}>
          {last ? `${t({ message: `Then the other, and last the final approval with ${finalRole}.`, context: "open proposal: our review, what follows the first conversation" })} ` : ""}
          {t({ message: `${total} minutes in all`, context: "open proposal: our review, the conversations' total" })}
        </p>
      </div>
    );
  }

  return (
    <div data-conversation-order="">
      <ol className="mt-2 grid gap-6 text-foreground" data-review-conversations="">
        {list.map((c, i) => (
          <li
            key={c.roleId}
            ref={(el) => {
              if (el) rowRefs.current.set(c.roleId, el);
              else rowRefs.current.delete(c.roleId);
            }}
            tabIndex={-1}
            className="grid gap-2"
            data-order-role={c.roleId}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span>{i + 1}. {roleWithHolders(c.role, c.holders)}</span>
              <span className="shrink-0 text-sm text-muted-foreground">{t({ message: `${c.minutes} minutes`, context: "open proposal: our review, a conversation's length" })}</span>
            </div>
            {c.final ? (
              movable > 1 && <p className={HINT}>{t({ message: "The final approval, so it stays last.", context: "open proposal: our review, the final conversation is not moved" })}</p>
            ) : (
              movable > 1 && (
                <div className="flex flex-wrap gap-2" role="group" aria-label={t({ message: `Move ${c.role}`, context: "open proposal: our review, the moves of one conversation" })}>
                  <button
                    type="button"
                    className={MOVE}
                    disabled={busy || i === 0}
                    onClick={() => moved(moveConversation(list, i, -1), c.roleId, "up")}
                    aria-label={t({ message: `Move ${c.role} earlier`, context: "open proposal: our review, move a conversation up" })}
                    data-order-move="up"
                  >
                    <span aria-hidden="true">↑</span>
                    {t({ message: "Earlier", context: "open proposal: our review, move a conversation up (short)" })}
                  </button>
                  <button
                    type="button"
                    className={MOVE}
                    disabled={busy || !list[i + 1] || !!list[i + 1].final}
                    onClick={() => moved(moveConversation(list, i, 1), c.roleId, "down")}
                    aria-label={t({ message: `Move ${c.role} later`, context: "open proposal: our review, move a conversation down" })}
                    data-order-move="down"
                  >
                    <span aria-hidden="true">↓</span>
                    {t({ message: "Later", context: "open proposal: our review, move a conversation down (short)" })}
                  </button>
                  {i > 0 && (
                    <button
                      type="button"
                      className={MOVE}
                      disabled={busy}
                      onClick={() => moved(makeFirst(list, i), c.roleId, "row")}
                      aria-label={t({ message: `Make ${c.role} the first conversation`, context: "open proposal: our review, put a conversation first" })}
                      data-order-first=""
                    >
                      {t({ message: "Make first", context: "open proposal: our review, put a conversation first (short)" })}
                    </button>
                  )}
                </div>
              )
            )}
          </li>
        ))}
        <li className="text-sm text-muted-foreground">{t({ message: `${total} minutes in all`, context: "open proposal: our review, the conversations' total" })}</li>
      </ol>
      {movable > 1 && (
        <p className={`mt-2 ${HINT}`}>
          {changed
            ? t({ message: "This order is for this applicant only. The role card keeps its own.", context: "open proposal: our review, the order was changed" })
            : t({ message: "This is the role card's order. You may put another conversation first for this applicant.", context: "open proposal: our review, the order is the card's" })}
        </p>
      )}
      {changed && (
        <button
          type="button"
          className={`${BTN_SECONDARY} mt-2`}
          disabled={busy}
          onClick={() => {
            const byRole = new Map(list.map((c) => [c.roleId, c]));
            const back = [...cardOrder.map((r) => byRole.get(r)).filter((c): c is OrderRow => !!c), ...list.filter((c) => c.final)];
            setSaid(t({ message: "Back in the role card's order.", context: "open proposal: our review, said after the order went back" }));
            onChange(back);
          }}
          data-order-reset=""
        >
          {t({ message: "Back to the role card's order", context: "open proposal: our review, undo the new order" })}
        </button>
      )}
      {first && first.booking === false && <div className="mt-3"><NoBooking role={first.role} /></div>}
      <p className="sr-only" aria-live="polite" data-order-said="">{said}</p>
    </div>
  );
}

/** Said before the invitation goes: nobody can book with the first one, so somebody will write with times. */
function NoBooking({ role }: { role: string }) {
  const { t } = useLingui();
  return (
    <p className="rounded-lg border border-notice/60 p-3 text-sm text-foreground" data-order-no-booking="">
      {t({ message: `${role} has no booking link: the applicant will be told someone will write with times.`, context: "open proposal: our review, the first conversation's role has no booking link" })}
    </p>
  );
}
