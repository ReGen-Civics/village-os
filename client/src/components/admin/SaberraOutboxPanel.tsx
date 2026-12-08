/**
 * What the organisational memory service would receive from the journal, on
 * the module's own setup card. Read only, and nothing on it sends anything.
 *
 * ── WHAT AN ADMIN SEES, AND WHAT THEY NEVER DO ───────────────────────────
 *
 * The kind, the date, the code-name, the length and the status of each item,
 * and the counts. NEVER THE WORDS. The founder's rule is that inside the
 * village an entry is its author's alone and no admin reads it, and showing
 * the swapped text here would break that as surely as showing the original:
 * the swap removes names, and it leaves every sentence the member wrote. So
 * the server never sends the words to this screen
 * (`GET /api/saberra/outbox`, built in server/lib/saberraOutbox.ts from a
 * SELECT that does not name the payload), and this panel has nothing it could
 * show by mistake.
 *
 * ── NOTHING IS SENT YET ──────────────────────────────────────────────────
 *
 * The service has not named where journal entries land, so the outbox is a
 * record of what would cross. The panel says that first, before any number,
 * so a founder never reads "12 waiting" as "12 about to go".
 *
 * Light-only, by the founder's ruling on the admin workspace: fixed light
 * inks, the same zone as every panel in this directory
 * (scripts/check-tailwind-gray.mjs LIGHT_SURFACES).
 */
import { useCallback, useEffect, useState } from "react";
import type { OutboxKind, OutboxStatus, OutboxView } from "@shared/saberraBridge";
import { API_BASE, authHeaders, refusal } from "./adminApi";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";

const KIND_WORDS: Record<OutboxKind, MessageDescriptor> = {
  journal_entry: msg({ message: "Journal entry", context: "sera outbox, kind of item" }),
  team_signal: msg({ message: "Team signal", context: "sera outbox, kind of item" }),
};

const STATUS_WORDS: Record<OutboxStatus, MessageDescriptor> = {
  queued: msg({ message: "Waiting", context: "sera outbox, status of an item" }),
  sent: msg({ message: "Sent", context: "sera outbox, status of an item" }),
  failed: msg({ message: "Will try again", context: "sera outbox, status of an item" }),
  held: msg({ message: "Withdrawn", context: "sera outbox, status of an item" }),
};

const STATUS_INK: Record<OutboxStatus, string> = {
  queued: "bg-gray-100 text-gray-700",
  sent: "bg-emerald-50 text-emerald-800",
  failed: "bg-amber-50 text-amber-800",
  held: "bg-gray-50 text-gray-500",
};

/** "1 entry", "3 entries". */

/** A read believed only in its own shape: counts, kinds and a list. */
function readable(d: unknown): d is OutboxView {
  const v = d as OutboxView | null;
  return (
    !!v &&
    typeof v === "object" &&
    !!v.counts &&
    typeof v.counts.queued === "number" &&
    !!v.byKind &&
    typeof v.pendingVendorDelete === "number" &&
    Array.isArray(v.items)
  );
}

export default function SaberraOutboxPanel({ password }: { password: string }) {
  const { t } = useLingui();
  const [view, setView] = useState<OutboxView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/saberra/outbox`, { headers: authHeaders(password) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setView(null);
        setProblem(refusal(d, i18n._(msg({ message: "What would be sent could not be read.", context: "sera outbox, refusal" }))));
        return;
      }
      if (!readable(d)) {
        setView(null);
        setProblem(i18n._(msg({ message: "What would be sent came back in a shape this screen cannot read.", context: "sera outbox, unreadable answer" })));
        return;
      }
      setView(d);
      setProblem(null);
    } catch {
      setView(null);
      setProblem(i18n._(msg({ message: "What would be sent could not be read, because the request did not reach the server.", context: "sera outbox, request failed" })));
    }
  }, [password]);

  useEffect(() => {
    void load();
  }, [load]);

  const queuedCount = view?.counts.queued ?? 0;
  const failedCount = view?.counts.failed ?? 0;
  const sentCount = view?.counts.sent ?? 0;
  const heldCount = view?.counts.held ?? 0;
  const journalCount = view?.byKind.journal_entry ?? 0;
  const signalCount = view?.byKind.team_signal ?? 0;
  const pendingDeletes = view?.pendingVendorDelete ?? 0;
  return (
    <section className="border-t border-gray-100 pt-4" aria-labelledby="saberra-outbox-heading">
      <h3 id="saberra-outbox-heading" className="font-semibold text-gray-900 mb-1">
        <Trans context="SaberraOutboxPanel, h3">What Saberra would receive
      </Trans></h3>
      <p className="text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 mb-3">
        <Trans context="SaberraOutboxPanel, p">Nothing is sent until Saberra names where journal entries land. Until then this is a record of
        what would cross.
      </Trans></p>
      <p className="text-xs text-gray-500 mb-3">
        <Trans context="SaberraOutboxPanel, p">Journal entries cross under code-names, with every member name swapped for that member's
        code-name. Private entries and feedback never cross. A team signal crosses only when at least
        two members answered. You see the kind, the date, the code-name, the length and the status of
        each item, and never the words: an entry stays its author's alone.
      </Trans></p>

      {problem && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{problem}</p>}
      {!view && !problem && <p className="text-sm text-gray-500"><Trans context="SaberraOutboxPanel, p">Reading what would be sent…</Trans></p>}

      {view && (
        <>
          {!view.journalOn && (
            <p className="text-sm text-amber-800 mb-3"><Trans context="SaberraOutboxPanel, p">The journal module is off, so nothing is being queued.</Trans></p>
          )}
          <ul className="text-sm text-gray-700 space-y-1 mb-3" aria-label={t({ message: "Counts", context: "SaberraOutboxPanel, aria-label" })}>
            <li>
              <span className="font-medium text-gray-900"><Trans context="SaberraOutboxPanel, span">Waiting: </Trans></span>
              {failedCount > 0
                ? t({ message: `${plural(queuedCount, { one: "# item", other: "# items" })}, and ${plural(failedCount, { one: "# item", other: "# items" })} to try again.`, context: "sera outbox, waiting line, with items that will be tried again" })
                : t({ message: plural(queuedCount, { one: "# item.", other: "# items." }), context: "sera outbox, waiting line" })}
            </li>
            <li>
              <span className="font-medium text-gray-900"><Trans context="SaberraOutboxPanel, span">Sent: </Trans></span>
              {t({ message: plural(sentCount, { one: "# item.", other: "# items." }), context: "sera outbox, sent line" })}
            </li>
            <li>
              <span className="font-medium text-gray-900"><Trans context="SaberraOutboxPanel, span">Withdrawn: </Trans></span>
              {t({ message: `${plural(heldCount, { one: "# item", other: "# items" })}, made private, deleted, or written by a member who left.`, context: "sera outbox, withdrawn line" })}
            </li>
            <li>
              <span className="font-medium text-gray-900"><Trans context="SaberraOutboxPanel, span">By kind: </Trans></span>
              {t({ message: `${plural(journalCount, { one: "# journal entry", other: "# journal entries" })} and ${plural(signalCount, { one: "# team signal", other: "# team signals" })}.`, context: "sera outbox, by kind line" })}
            </li>
            <li>
              {pendingDeletes === 0
                ? <><span className="font-medium text-gray-900"><Trans context="SaberraOutboxPanel, span">Members who left: </Trans></span><Trans context="SaberraOutboxPanel, li, no leavers waiting">none waiting. When a member leaves, their items here are cleared and their code-name waits for Saberra
                  to confirm a delete. Saberra has no delete endpoint yet, so it stays pending.
                </Trans></>
                : <><span className="font-medium text-gray-900"><Trans context="SaberraOutboxPanel, span">Members who left: </Trans></span>{t({ message: `${plural(pendingDeletes, { one: "# code-name kept, marked pending.", other: "# code-names kept, marked pending." })} When a member leaves, their items here are cleared and their code-name waits for Saberra to confirm a delete. Saberra has no delete endpoint yet, so it stays pending.`, context: "sera outbox, members who left line, with code-names waiting" })}</>}</li>
          </ul>

          {view.items.length === 0 ? (
            <p className="text-sm text-gray-500"><Trans context="SaberraOutboxPanel, p">Nothing would cross yet.</Trans></p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <caption className="sr-only"><Trans context="SaberraOutboxPanel, caption">The newest items, without their words</Trans></caption>
                <thead>
                  <tr className="text-xs text-gray-500 border-b border-gray-100">
                    <th scope="col" className="py-2 pr-3 font-medium"><Trans context="SaberraOutboxPanel, th">Kind</Trans></th>
                    <th scope="col" className="py-2 pr-3 font-medium"><Trans context="SaberraOutboxPanel, th">Date</Trans></th>
                    <th scope="col" className="py-2 pr-3 font-medium"><Trans context="SaberraOutboxPanel, th">Code-name</Trans></th>
                    <th scope="col" className="py-2 pr-3 font-medium"><Trans context="SaberraOutboxPanel, th">Length</Trans></th>
                    <th scope="col" className="py-2 font-medium"><Trans context="SaberraOutboxPanel, th">Status</Trans></th>
                  </tr>
                </thead>
                <tbody>
                  {view.items.map((item) => (
                    <tr key={item.id} className="border-b border-gray-50 text-gray-700">
                      <td className="py-2 pr-3">{KIND_WORDS[item.kind] ? i18n._(KIND_WORDS[item.kind]) : item.kind}</td>
                      <td className="py-2 pr-3 tabular-nums">{item.period}</td>
                      <td className="py-2 pr-3 font-mono text-xs">{item.codeName ?? t({ message: "the team", context: "sera outbox, code-name column when the item is a team signal" })}</td>
                      <td className="py-2 pr-3 tabular-nums">
                        {item.kind === "team_signal" ? t({ message: "numbers only", context: "sera outbox, length column for a team signal" }) : t({ message: plural(item.chars, { one: "# character", other: "# characters" }), context: "sera outbox, length column" })}
                      </td>
                      <td className="py-2">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-xs ${STATUS_INK[item.status] ?? STATUS_INK.queued}`}>
                          {STATUS_WORDS[item.status] ? i18n._(STATUS_WORDS[item.status]) : item.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
