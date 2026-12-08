/**
 * THE SERA BRIDGE BOARD, on the Saberra module card above the connection.
 *
 * A read-only status of the whole bridge as quests: the connection, members'
 * own lists from Sera, feedback to Sera, the review queue, the Needs Owner
 * queue, and the data agreement. Every number comes from
 * GET /api/saberra/bridge; the level counts only checks that are true in that
 * answer, and the tools are a checklist from Saberra's emails, labelled so.
 *
 * Lazy-loaded by `SaberraConfigPanel.tsx`, so the main bundle does not grow.
 */
import { useEffect, useState } from "react";
import {
  SERA_AGREEMENT,
  villageTime,
  SERA_TOOLS,
  agreementState,
  bridgeChecks,
  type BridgeAnswer,
} from "@shared/seraBridgeBoard";
import type { QuestFeedAnswer } from "@shared/seraQuestFeed";
import { droppedWords, syncHealth, syncHealthWords } from "@shared/seraSyncHealth";
import { API_BASE, authHeaders } from "./adminApi";
import { LevelRing, QuestCard, ToolBadges, type QuestState } from "./SaberraBridgeQuests";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";

const plural = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

function countdown(ms: number): string {
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (h >= 48) {
    const days = Math.floor(h / 24);
    return i18n._(msg({ message: `in ${days} days`, context: "sera bridge board, how long until it starts" }));
  }
  return h > 0 ? i18n._(msg({ message: `in ${h} h ${m} min`, context: "sera bridge board, how long until it starts" })) : i18n._(msg({ message: `in ${m} min`, context: "sera bridge board, how long until it starts" }));
}

const villageDate = (iso: string | null): string => villageTime(iso);

export function BridgeView({ a, now, onFeed }: { a: BridgeAnswer; now: number; onFeed?: (dryRun: boolean) => Promise<QuestFeedAnswer | string> }) {
  const { t } = useLingui();
  const [feed, setFeed] = useState<QuestFeedAnswer | string | null>(null);
  const [feeding, setFeeding] = useState(false);
  const press = async (dryRun: boolean) => {
    if (!onFeed) return;
    setFeeding(true);
    setFeed(await onFeed(dryRun));
    setFeeding(false);
  };
  const shown = feed && typeof feed !== "string" ? feed : a.questFeed?.last ?? null;
  const [showChecks, setShowChecks] = useState(false);
  const checks = bridgeChecks(a, now);
  const health = syncHealth(a.sync ?? null, now);
  const done = checks.filter((c) => c.done).length;
  const allDone = done === checks.length;
  const conn = [a.connection.mayCall, a.connection.addressSet, a.connection.held > 0].filter(Boolean).length;
  const list = [a.lists.linkedPeople > 0, a.lists.imported > 0, a.lists.listsOn > 0].filter(Boolean).length;
  const agree = agreementState(now);
  const lastImportTasks = a.lists.lastBatch ? plural(a.lists.lastBatch.tasks, "task") : "";
  const lastImportAt = a.lists.lastBatch ? villageDate(a.lists.lastBatch.at) : "";
  const membersOff = plural(a.feedback.membersOff ?? 0, "member");
  const notesHeld = a.feedback.notesHeld;
  const suggestionsWaiting = plural(a.reviewQueue.waiting, "suggestion");
  const ownerTasks = plural(a.needsOwner.waiting, "task");
  const startsIn = agree.phase === "before" ? countdown(agree.ms) : "";
  const st = (k: number, of: number): QuestState => (k >= of ? "done" : k > 0 ? "active" : "waiting");

  return (
    <section aria-labelledby="sera-bridge-title" className="space-y-4">
      <div className="flex items-center gap-4">
        <LevelRing done={done} of={checks.length} />
        <div>
          <h3 id="sera-bridge-title" className="font-semibold text-gray-900">
            <Trans context="SaberraBridgeBoard, h3">Organisational Memory{allDone ? ": complete" : ""}</Trans>
          </h3>
          <p className="text-xs text-gray-500">
            <Trans context="SaberraBridgeBoard, p">{plural(done, "check")} of {checks.length} done. Each check is a fact this village's server reads, never an estimate.
          </Trans></p>
        </div>
      </div>
      <div className="text-xs text-gray-600">
        <button
          type="button"
          aria-expanded={showChecks}
          aria-controls="sera-bridge-checks"
          onClick={() => setShowChecks((v) => !v)}
          className="min-h-[44px] inline-flex items-center gap-1 rounded px-1 text-teal-deep underline focus:outline-none focus:ring-2 focus:ring-teal-deep"
        >
          <span aria-hidden="true">{showChecks ? "▾" : "▸"}</span>
          {showChecks ? t({ message: "Hide the checks", context: "sera bridge board, toggle when open" }) : t({ message: "See the checks", context: "sera bridge board, toggle when closed" })}
        </button>
        {showChecks && (
          <ul id="sera-bridge-checks" className="mt-1 space-y-0.5">
            {checks.map((c) => (
              <li key={c.id}>
                <span aria-hidden="true">{c.done ? "✓" : "○"}</span> {c.label}
                <span className="sr-only">{c.done ? t({ message: ": done", context: "sera bridge board, spoken state of a check" }) : t({ message: ": not done", context: "sera bridge board, spoken state of a check" })}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <QuestCard title={t({ message: "Connection", context: "SaberraBridgeBoard, title" })} state={st(conn, 3)} steps={{ done: conn, of: 3 }}>
          <p><Trans context="SaberraBridgeBoard, p">Key {a.connection.mayCall ? "set" : "not set"}, address {a.connection.addressSet ? "set" : "not set"}.</Trans></p>
          <p><Trans context="SaberraBridgeBoard, p">{plural(a.connection.held, "fact")} held.</Trans></p>
          <p>
            {a.connection.privacySet
              ? t({ message: "Privacy connection set: a steward can remove a member's tasks in Sera.", context: "sera bridge board, connection card, privacy set" })
              : t({ message: "Removing a member's tasks in Sera needs a full-scope connection (not set).", context: "sera bridge board, connection card, privacy not set" })}
          </p>
          {a.connection.tokens?.length ? (
            <details className="mt-1">
              <summary className="cursor-pointer"><Trans context="SaberraBridgeBoard, summary">Which key each act uses</Trans></summary>
              <ul className="mt-1 space-y-0.5">
                {a.connection.tokens.map((tok) => (
                  <li key={tok.act}>
                    {tok.act}: {tok.uses === "sync" ? t({ message: "the routine sync key", context: "sera bridge board, which key an act uses" }) : tok.uses === "privacy" ? t({ message: "the privacy key", context: "sera bridge board, which key an act uses" }) : t({ message: "the connection key (no separate sync key)", context: "sera bridge board, which key an act uses" })}
                    {tok.set ? "" : t({ message: ", not set", context: "sera bridge board, a key that is not set" })}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </QuestCard>

        <QuestCard title={t({ message: "Members' lists from Sera", context: "SaberraBridgeBoard, title" })} state={a.lists.ready ? st(list, 3) : "building"} steps={a.lists.ready ? { done: list, of: 3 } : undefined}>
          {a.lists.ready ? (
            <>
              <p><Trans context="SaberraBridgeBoard, p">{plural(a.lists.linkedPeople, "member")} linked to Sera, {plural(a.lists.listsOn, "list")} turned on.</Trans></p>
              <p><Trans context="SaberraBridgeBoard, p">{plural(a.lists.imported, "task")} imported, {a.lists.importedOpen} still open.</Trans></p>
              <p>
                {a.lists.lastBatch
                  ? t({ message: `Last import: ${lastImportTasks}, ${lastImportAt}.`, context: "sera bridge board, lists card, last import" })
                  : t({ message: "No import yet. A steward imports from Admin, Players.", context: "sera bridge board, lists card, no import yet" })}
              </p>
            </>
          ) : (
            <p><Trans context="SaberraBridgeBoard, p">The list tables are not in this database yet.</Trans></p>
          )}
        </QuestCard>

        <QuestCard title={t({ message: "Sync health", context: "SaberraBridgeBoard, title" })} state={health.state === "ok" ? "done" : health.state === "never" ? "waiting" : "active"}>
          <p role={health.state === "stale" || health.state === "failed" ? "alert" : undefined}>{syncHealthWords(health)}</p>
          {droppedWords(a.sync ?? null) && <p>{droppedWords(a.sync ?? null)}</p>}
        </QuestCard>

        <QuestCard title={t({ message: "Linked to Sera", context: "SaberraBridgeBoard, title" })} state={!a.lists.ready ? "building" : a.lists.people?.length ? "done" : "waiting"}>
          {!a.lists.ready ? (
            <p><Trans context="SaberraBridgeBoard, p">The list tables are not in this database yet.</Trans></p>
          ) : a.lists.people?.length ? (
            <ul className="space-y-1">
              {a.lists.people.map((p, i) => (
                <li key={i}>
                  <Trans context="SaberraBridgeBoard, li"><span className="font-semibold">{p.name || "A member"}</span>: list {p.listOn ? "on" : "off"}, {plural(p.imported, "task")} imported,{" "}
                  {p.lastImportAt ? `last import ${villageDate(p.lastImportAt)}` : "no import yet"},{" "}
                  {p.lastSyncedAt ? `last synced ${villageDate(p.lastSyncedAt)}` : "not synced yet"}.
                </Trans></li>
              ))}
            </ul>
          ) : (
            <p><Trans context="SaberraBridgeBoard, p">Not linked yet. No member is linked to Sera; a steward links one in Admin, Players.</Trans></p>
          )}
        </QuestCard>

        <QuestCard title={t({ message: "Member feedback to Sera", context: "SaberraBridgeBoard, title" })} state={a.feedback.ready ? (a.feedback.sent > 0 ? "done" : "active") : "building"}>
          {a.feedback.ready ? (
            <>
              <p>
                <Trans context="SaberraBridgeBoard, p">{a.feedback.sent} sent, {a.feedback.queued} queued, {a.feedback.failed} failed.
              </Trans></p>
              <p>
                {a.feedback.membersOff
                  ? t({ message: `${membersOff} turned feedback off; nothing of theirs is sent.`, context: "sera bridge board, feedback card, members who turned it off" })
                  : t({ message: "Every member has feedback on.", context: "sera bridge board, feedback card, all on" })}
              </p>
              <p>
                {a.feedback.notesReleased
                  ? t({ message: "Notes are released to Sera.", context: "sera bridge board, feedback card, notes released" })
                  : t({ message: `Notes held until the agreement: ${notesHeld}.`, context: "sera bridge board, feedback card, notes held" })}
              </p>
            </>
          ) : (
            <p><Trans context="SaberraBridgeBoard, p">Being built. Remove and Redirect reasons will be sent from day one; notes are held until the agreement.</Trans></p>
          )}
        </QuestCard>

        <QuestCard title={t({ message: "Quest feed", context: "SaberraBridgeBoard, title" })} state={a.questFeed?.last ? "done" : "waiting"}>
          {shown ? (
            <p>
              <Trans context="SaberraBridgeBoard, p">{shown.dryRun ? "Dry run: " : `Last run ${villageDate(shown.at)}: `}
              {shown.read} read, {shown.queued} {shown.dryRun ? "would be queued" : "queued"}, {shown.alreadySeen} already seen,{" "}
              {shown.droppedForEmail} dropped by Sera for an email{shown.refusedHere ? `, ${shown.refusedHere} refused here` : ""}.
              {shown.status !== "ok" && ` (${shown.status}${shown.detail ? `: ${shown.detail}` : ""})`}</Trans>
            </p>
          ) : (
            <p><Trans context="SaberraBridgeBoard, p">No quest feed run yet.</Trans></p>
          )}
          {typeof feed === "string" && <p role="alert">{feed}</p>}
          <p><Trans context="SaberraBridgeBoard, p">{plural(a.questFeed?.waiting ?? 0, "quest")} from Sera waiting for a steward.</Trans></p>
          {onFeed && (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={feeding} onClick={() => press(true)} className="min-h-[44px] rounded px-2 text-teal-deep underline focus:outline-none focus:ring-2 focus:ring-teal-deep">
                <Trans context="SaberraBridgeBoard, button">Dry run
              </Trans></button>
              {feed && typeof feed !== "string" && feed.dryRun && feed.status === "ok" && (
                <button type="button" disabled={feeding} onClick={() => press(false)} className="min-h-[44px] rounded px-2 text-teal-deep underline focus:outline-none focus:ring-2 focus:ring-teal-deep">
                  <Trans context="SaberraBridgeBoard, button">Bring them into review
                </Trans></button>
              )}
            </div>
          )}
        </QuestCard>

        <QuestCard title={t({ message: "Review queue", context: "SaberraBridgeBoard, title" })} state={a.reviewQueue.waiting > 0 ? "active" : "done"}>
          <p>{a.reviewQueue.waiting > 0 ? t({ message: `${suggestionsWaiting} waiting.`, context: "sera bridge board, review queue card, how many wait" }) : t({ message: "Nothing waiting.", context: "sera bridge board, review queue card, none waiting" })}</p>
          {a.reviewQueue.waiting > 0 && (
            <a href="/governance/work" className="inline-flex items-center min-h-[44px] text-teal-deep underline focus:outline-none focus:ring-2 focus:ring-teal-deep rounded">
              <Trans context="SaberraBridgeBoard, a">Open the review queue
            </Trans></a>
          )}
        </QuestCard>

        <QuestCard title={t({ message: "Needs Owner", context: "SaberraBridgeBoard, title" })} state={!a.needsOwner.ready ? "building" : a.needsOwner.waiting > 0 ? "active" : "done"}>
          <p>
            {!a.needsOwner.ready
              ? t({ message: "The queue is not in this database yet.", context: "sera bridge board, needs owner card, no queue table" })
              : a.needsOwner.waiting > 0
                ? t({ message: `${ownerTasks} from Sera waiting for an owner.`, context: "sera bridge board, needs owner card, how many wait" })
                : t({ message: "No task is waiting for an owner.", context: "sera bridge board, needs owner card, none waiting" })}
          </p>
          {!!a.needsOwner.items?.length && (
            <ul className="space-y-0.5">
              {a.needsOwner.items.map((it, i) => {
                const role = it.role;
                return <li key={i}>{it.title}{role ? t({ message: `, for ${role}`, context: "sera bridge board, needs owner card, the role a task is for" }) : ""}</li>;
              })}
            </ul>
          )}
        </QuestCard>

        <QuestCard title={t({ message: "Data agreement", context: "SaberraBridgeBoard, title" })} state={agree.phase === "before" ? "active" : "done"}>
          <p>
            <Trans context="SaberraBridgeBoard, p">With {SERA_AGREEMENT.party}, {SERA_AGREEMENT.label}.
          </Trans></p>
          <p>{agree.phase === "before" ? t({ message: `Starts ${startsIn}.`, context: "sera bridge board, agreement card, when it starts" }) : t({ message: "The agreed time has passed. Notes release once it is signed.", context: "sera bridge board, agreement card, time passed" })}</p>
        </QuestCard>
      </ul>

      <div className="space-y-2">
        <h4 className="font-semibold text-gray-900 text-sm"><Trans context="SaberraBridgeBoard, h4">Sera tools</Trans></h4>
        <p className="text-xs text-gray-500"><Trans context="SaberraBridgeBoard, p">From Saberra's emails of Nov 2, not read from the service.</Trans></p>
        <ToolBadges tools={SERA_TOOLS} />
      </div>
    </section>
  );
}

export default function SaberraBridgeBoard({ password }: { password: string }) {
  const { t } = useLingui();
  const [a, setA] = useState<BridgeAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setTry] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/saberra/bridge`, { headers: authHeaders(password) })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const body = (await r.json()) as BridgeAnswer;
        if (live) setA(body);
      })
      .catch(() => live && setFailed(true));
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [password, attempt]);

  if (failed)
    return (
      <div aria-live="polite" className="text-xs text-amber-800 space-y-1">
        <p><Trans context="SaberraBridgeBoard, p">Organisational Memory could not be read just now. Check your connection, then try again.</Trans></p>
        <button type="button" className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs" onClick={() => { setFailed(false); setTry((n) => n + 1); }}><Trans context="SaberraBridgeBoard, button">Try again</Trans></button>
      </div>
    );
  if (!a) return <p className="text-xs text-gray-500"><Trans context="SaberraBridgeBoard, p">Reading Organisational Memory…</Trans></p>;
  const onFeed = async (dryRun: boolean): Promise<QuestFeedAnswer | string> => {
    try {
      const r = await fetch(`${API_BASE}/saberra/quest-feed`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ dryRun }),
      });
      const body = await r.json().catch(() => ({}));
      return r.ok ? (body as QuestFeedAnswer) : String(body?.error ?? t({ message: "The quest feed did not run.", context: "sera bridge board, error when the feed run fails" }));
    } catch {
      return t({ message: "Could not reach the village.", context: "sera bridge board, error when the village cannot be reached" });
    }
  };
  return <BridgeView a={a} now={now} onFeed={onFeed} />;
}
