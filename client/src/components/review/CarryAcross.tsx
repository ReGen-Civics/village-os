/**
 * "Carry people across": step four of a structure change, once it is live.
 *
 * ── WHAT IT SHOWS ────────────────────────────────────────────────────────
 *
 * Every person still seated on the old chart, one row each: their first name,
 * the old seat and circle, a suggested seat on the new chart when there is
 * one, and a picker of the new chart's seats with "Keep this seat for now".
 * The list comes from shared/carryAcross.ts through the structure read.
 *
 * A suggestion is only ever a suggestion. It is marked "Suggested" with its
 * reason, and nothing moves until somebody presses the row's button. "Confirm
 * all suggested" moves only the rows on screen whose picker still holds the
 * suggestion, and only after an in-page confirm that lists each one.
 *
 * Each move is one request and one transaction on the server: the person is
 * seated in the new seat with the season's term, and the old seating ends.
 *
 * ── RETIRING THE OLD CHART ───────────────────────────────────────────────
 *
 * Once an old seat has nobody in it, "Retire the empty old chart" previews
 * one draft that rests every empty old seat and every old circle left with
 * nothing in it, bottom up. Seats somebody still holds are listed as still
 * held and are never in it. The draft publishes through the same publish
 * route and the same confirm as the structure draft.
 *
 * ── WHO MAY ACT ──────────────────────────────────────────────────────────
 *
 * Moving people follows `org.seat`, the seating door's power. A member without
 * it reads the list and is told who holds it.
 */
import { useMemo, useState } from "react";
import type { CarryPlan, CarryRow } from "@shared/carryAcross";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";

export interface CarryAnswer extends CarryPlan {
  draftId: string;
  retireDraft: {
    id: string;
    status: "open" | "published";
    reads: string[];
    blocked: number;
    blockedLines: Array<{ reads: string; blocked: string }>;
  } | null;
  mayCarry: boolean;
  whoCarries: string[];
  mayRetire: boolean;
  mayPublishRetire: boolean;
}

const card = "rounded-2xl border border-border bg-card text-card-foreground";
const pillBase = "text-[11px] font-bold tracking-wide uppercase rounded-full px-2.5 py-0.5 border whitespace-nowrap";
const primary =
  "rounded-full border border-notice bg-notice text-background px-4 py-2.5 min-h-[44px] font-semibold text-sm disabled:opacity-45 disabled:cursor-not-allowed";
const secondary =
  "rounded-full border border-border bg-muted px-4 py-2.5 min-h-[44px] font-semibold text-sm disabled:opacity-45 disabled:cursor-not-allowed";

const KEEP = "keep";
const WHY = {
  "same-name": msg({ message: "Same name", context: "carry step, why a role is suggested: the names match" }),
  "similar-name": msg({ message: "Similar name", context: "carry step, why a role is suggested: the names are close" }),
} as const;

/** "Ana and Rye", "Ana, Bo and Rye". */
export function nameList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  const head = names.slice(0, -1).join(", ");
  const last = names[names.length - 1];
  return i18n._(msg({ message: `${head} and ${last}`, context: "carry step, a list of first names: the last name after the others" }));
}

/** Where the carry step stands, in one sentence. */
export function carrySummary(carry: CarryAnswer): string {
  const n = carry.rows.length;
  if (n > 0) return i18n._(msg({ message: `${plural(n, { one: "# person still sits", other: "# people still sit" })} on the old chart.`, context: "carry step, state line while people are still on the old chart" }));
  if (carry.retireDraft?.status === "published") return i18n._(msg({ message: "Everyone is on the new chart, and the old chart is retired.", context: "carry step, state line once the old chart is retired" }));
  if (carry.retireDraft?.status === "open") return i18n._(msg({ message: "Everyone is on the new chart. The retire draft is waiting to publish.", context: "carry step, state line while the retire draft waits" }));
  if (carry.retire.seats.length + carry.retire.circles.length > 0) return i18n._(msg({ message: "Everyone is on the new chart. The empty old chart is ready to retire.", context: "carry step, state line when the old chart can be retired" }));
  return i18n._(msg({ message: "Everyone is on the new chart, and nothing on the old chart is left to retire.", context: "carry step, state line when nothing is left to retire" }));
}

/** The carry step is finished: nobody left to move and nothing left to retire. */
export function carryDone(carry: CarryAnswer): boolean {
  if (carry.rows.length > 0) return false;
  if (carry.retireDraft?.status === "open") return false;
  return carry.retireDraft?.status === "published" || carry.retire.seats.length + carry.retire.circles.length === 0;
}

export default function CarryAcross({
  carry,
  batchId,
  headers,
  onChanged,
}: {
  carry: CarryAnswer;
  batchId: string;
  headers: () => Record<string, string>;
  /** Read the batch again after an action, with a sentence to show. */
  onChanged: (notice: string) => void;
}) {
  const { t } = useLingui();
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [retirePreview, setRetirePreview] = useState<{ reads: string[]; blocked: number } | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);

  const base = `/api/review/batches/${encodeURIComponent(batchId)}/structure/carry`;
  const pickOf = (r: CarryRow): string => picks[r.seatingId] ?? r.suggestion?.seatId ?? "";
  const seatName = new Map(carry.newSeats.map((s) => [s.id, s.name]));
  const suggestedRows = carry.rows.filter((r) => r.suggestion && pickOf(r) === r.suggestion.seatId);
  const toRetire = carry.retire.seats.length + carry.retire.circles.length;
  const blockedCount = carry.retireDraft?.blocked ?? 0;
  const suggestedCount = suggestedRows.length;
  const keptCount = carry.kept.length;
  const retireSeats = carry.retire.seats.length;
  const retireCircles = carry.retire.circles.length;
  const draftChanges = carry.retireDraft?.reads.length ?? 0;

  const groups = useMemo(() => {
    const m = new Map<string, typeof carry.newSeats>();
    const noCircle = t({ message: "Not in a circle", context: "carry step, group heading in the new-role picker for roles outside any circle" });
    for (const s of carry.newSeats) {
      const k = s.circleName ?? noCircle;
      m.set(k, [...(m.get(k) ?? []), s]);
    }
    return Array.from(m.entries());
  }, [carry.newSeats, t]);

  const post = async (url: string, body: unknown): Promise<{ ok: boolean; body: any }> => {
    const r = await fetch(url, { method: "POST", headers: headers(), body: JSON.stringify(body) });
    return { ok: r.ok, body: await r.json().catch(() => ({})) };
  };

  /** One person, one request. Returns the server's refusal, or null. */
  const moveOne = async (r: CarryRow, toSeatId: string): Promise<string | null> => {
    const res = await post(`${base}/move`, { seatingId: r.seatingId, toSeatId });
    const person = r.person;
    return res.ok ? null : String(res.body?.error ?? t({ message: `${person} was not moved.`, context: "carry step, a move was refused and the server gave no reason" }));
  };

  const confirmRow = async (r: CarryRow) => {
    const to = pickOf(r);
    if (!to || to === KEEP) return;
    setBusy(r.seatingId);
    setFailure(null);
    try {
      const refused = await moveOne(r, to);
      if (refused) return setFailure(refused);
      const person = r.person;
      const seat = seatName.get(to) ?? t({ message: "the new role", context: "carry step, a role with no name, inside a sentence" });
      onChanged(t({ message: `${person} now sits in ${seat}. Their old role is ended, and its history is kept.`, context: "carry step, notice after one person was moved" }));
    } catch {
      setFailure(t({ message: "The server could not be reached. Nobody was moved.", context: "carry step, failure moving one person" }));
    } finally {
      setBusy(null);
    }
  };

  const confirmSuggested = async () => {
    const rows = suggestedRows;
    setBusy("all");
    setFailure(null);
    let moved = 0;
    const refused: string[] = [];
    try {
      for (const r of rows) {
        const why = await moveOne(r, r.suggestion!.seatId);
        if (why) refused.push(`${r.person}: ${why}`);
        else moved += 1;
      }
    } catch {
      refused.push(t({ message: "The server could not be reached.", context: "carry step, failure moving the suggested people" }));
    } finally {
      setBusy(null);
      setConfirmAll(false);
    }
    if (refused.length) setFailure(refused.join(" "));
    const refusedCount = refused.length;
    const movedLine = t({ message: `${plural(moved, { one: "# person moved", other: "# people moved" })} to their new role.`, context: "carry step, notice after the suggested people were moved: how many moved" });
    const refusedLine = refusedCount ? t({ message: `${plural(refusedCount, { one: "# move", other: "# moves" })} did not go through.`, context: "carry step, notice after the suggested people were moved: how many were refused" }) : "";
    onChanged(refusedLine ? `${movedLine} ${refusedLine}` : movedLine);
  };

  const previewRetire = async () => {
    setBusy("retire");
    setFailure(null);
    try {
      const r = await post(`${base}/retire`, { dryRun: true });
      if (!r.ok) return setFailure(String(r.body?.error ?? t({ message: "The preview did not load.", context: "carry step, failure reading the retire preview" })));
      setRetirePreview({ reads: r.body?.reads ?? [], blocked: Number(r.body?.blocked ?? 0) });
    } catch {
      setFailure(t({ message: "The server could not be reached.", context: "carry step, failure reading the retire preview: no connection" }));
    } finally {
      setBusy(null);
    }
  };

  const writeRetire = async () => {
    setBusy("retire");
    setFailure(null);
    try {
      const r = await post(`${base}/retire`, {});
      if (!r.ok) return setFailure(String(r.body?.error ?? t({ message: "The retire draft was not made.", context: "carry step, failure putting the retire list in a draft" })));
      setRetirePreview(null);
      onChanged(t({ message: "The retire draft is ready. Nothing is retired until it is published.", context: "carry step, notice after the retire draft was made" }));
    } catch {
      setFailure(t({ message: "The server could not be reached. No draft was made.", context: "carry step, failure putting the retire list in a draft: no connection" }));
    } finally {
      setBusy(null);
    }
  };

  const publishRetire = async () => {
    if (!carry.retireDraft) return;
    setBusy("publish");
    setFailure(null);
    try {
      const r = await post(`/api/admin/org/drafts/${encodeURIComponent(carry.retireDraft.id)}/publish`, {});
      if (!r.ok) return setFailure(String(r.body?.error ?? t({ message: "The draft did not publish. Nothing changed.", context: "carry step, failure publishing the retire draft" })));
      setConfirmPublish(false);
      onChanged(t({ message: "Published. The empty old chart is retired, and its history is kept.", context: "carry step, notice after the retire draft was published" }));
    } catch {
      setFailure(t({ message: "The server could not be reached. Nothing was published.", context: "carry step, failure publishing the retire draft: no connection" }));
    } finally {
      setBusy(null);
    }
  };

  const withdrawRetire = async () => {
    if (!carry.retireDraft) return;
    setBusy("withdraw");
    setFailure(null);
    try {
      const r = await post(`/api/review/drafts/${encodeURIComponent(carry.retireDraft.id)}/withdraw`, {});
      if (!r.ok) return setFailure(String(r.body?.error ?? t({ message: "The draft was not withdrawn.", context: "carry step, failure withdrawing the retire draft" })));
      onChanged(t({ message: "Withdrawn. Nothing on the old chart was retired.", context: "carry step, notice after the retire draft was withdrawn" }));
    } catch {
      setFailure(t({ message: "The server could not be reached. The draft is still open.", context: "carry step, failure withdrawing the retire draft: no connection" }));
    } finally {
      setBusy(null);
    }
  };

  const holders = nameList(carry.whoCarries);
  const holderCount = carry.whoCarries.length;
  const who = holderCount
    ? t({ message: `Moving people is for ${holders}, who ${plural(holderCount, { one: "holds", other: "hold" })} the power to seat people.`, context: "carry step, who may move people: the people who hold the power" })
    : t({ message: "Moving people is for whoever holds the power to seat people. Ask an admin of this village who that is.", context: "carry step, who may move people: nobody is named" });

  return (
    <section id="carry" className="grid gap-3 scroll-mt-4" aria-labelledby="h-carry" data-testid="carry-across">
      <h2 id="h-carry" className="font-display text-[22px]"><Trans context="CarryAcross, h2">Carry people across</Trans></h2>
      <p className="text-base font-semibold" role="status" data-testid="carry-state">{carrySummary(carry)}</p>
      {carry.rows.length > 0 && carry.mayCarry && (
        <p className="text-sm text-muted-foreground max-w-[68ch]">
          <Trans context="CarryAcross, p">Pick each person&apos;s role on the new chart and confirm it. They get the new role until the season ends, and their old
          role ends with its history kept.
        </Trans></p>
      )}
      {carry.kept.length > 0 && (
        <p className="text-sm text-muted-foreground" data-testid="carry-kept">
          {t({ message: `${plural(keptCount, { one: "# person kept their role", other: "# people kept their role" })} when it moved into the new chart, so they need nothing.`, context: "carry step, how many people kept their role when it moved" })}
        </p>
      )}
      {!carry.mayCarry && carry.rows.length > 0 && (
        <p className={`${card} px-4 py-3 text-sm`} data-testid="carry-read-only">
          <Trans context="CarryAcross, p">You can read this list. {who}</Trans>
        </p>
      )}

      {carry.mayCarry && suggestedRows.length > 0 && !confirmAll && (
        <button type="button" className={`${secondary} justify-self-start`} disabled={busy !== null} onClick={() => setConfirmAll(true)}>
          <Trans context="CarryAcross, button">Confirm all suggested ({suggestedRows.length})
        </Trans></button>
      )}
      {confirmAll && (
        <div className={`${card} p-3.5 grid gap-2.5 border-notice/60`} role="group" aria-labelledby="h-carry-all" data-testid="carry-confirm-all">
          <p id="h-carry-all" className="font-semibold">
            {t({ message: `Move ${plural(suggestedCount, { one: "# person", other: "# people" })} to their suggested role?`, context: "carry step, confirm question before moving the suggested people" })}
          </p>
          <ul className="text-sm grid gap-1">
            {suggestedRows.map((r) => (
              <li key={r.seatingId}>
                <Trans context="CarryAcross, li"><b>{r.person}</b>: {r.oldSeatName} to {r.suggestion!.seatName}</Trans>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2.5">
            <button type="button" className={primary} disabled={busy !== null} onClick={() => void confirmSuggested()}>
              {busy === "all"
                ? t({ message: "Moving", context: "carry step, button while the suggested people are being moved" })
                : t({ message: `Yes, move ${plural(suggestedCount, { one: "# person", other: "# people" })}`, context: "carry step, button that moves the suggested people" })}
            </button>
            <button type="button" className={secondary} disabled={busy !== null} onClick={() => setConfirmAll(false)}>
              <Trans context="CarryAcross, button">Not yet
            </Trans></button>
          </div>
        </div>
      )}
      {failure && <p className="text-sm text-destructive" role="alert">{failure}</p>}

      {carry.rows.length > 0 && (
        <ul className={card} aria-label={t({ message: "People on the old chart", context: "CarryAcross, aria-label" })}>
          {carry.rows.map((r) => {
            const pick = pickOf(r);
            const suggested = !!r.suggestion && pick === r.suggestion.seatId;
            const person = r.person;
            const whyWords = r.suggestion ? i18n._(WHY[r.suggestion.why]) : "";
            const suggestedSeat = r.suggestion?.seatName ?? "";
            return (
              <li
                key={r.seatingId}
                data-testid={`carry-row-${r.seatingId}`}
                className="px-4 py-3.5 border-b border-border last:border-b-0 grid gap-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-center"
              >
                <div className="min-w-0 grid gap-0.5">
                  <p className="flex flex-wrap items-center gap-2">
                    <b className="font-semibold">{r.person}</b>
                    {suggested && (
                      <span className={`${pillBase} text-notice border-current`} data-testid="suggested">
                        <Trans context="CarryAcross, span">Suggested · {whyWords}</Trans>
                      </span>
                    )}
                    {!suggested && pick && pick !== KEEP && <span className={`${pillBase} text-open border-current`}><Trans context="CarryAcross, span">Your pick</Trans></span>}
                  </p>
                  <p className="text-[13px] text-muted-foreground">
                    <Trans context="CarryAcross, p">Old role: {r.oldSeatName}
                    {r.oldCircleName ? ` · ${r.oldCircleName}` : ""}</Trans>
                  </p>
                  {!r.suggestion && (
                    <p className="text-[13px] text-muted-foreground">
                      {carry.mayCarry
                        ? t({ message: "No role on the new chart has a name like it. Pick one.", context: "carry step, a person with no suggested role, for someone who may move people" })
                        : t({ message: "No role on the new chart has a name like it.", context: "carry step, a person with no suggested role, read-only" })}
                    </p>
                  )}
                </div>
                {carry.mayCarry ? (
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] items-center min-w-0">
                    <select
                      aria-label={t({ message: `New role for ${person}`, context: "carry step, aria-label of the new-role picker for one person" })}
                      value={pick}
                      disabled={busy !== null}
                      onChange={(e) => setPicks((p) => ({ ...p, [r.seatingId]: e.target.value }))}
                      className="min-h-[44px] w-full min-w-0 rounded-xl border border-border bg-background px-3 text-sm"
                    >
                      <option value="">{t({ message: "Choose a role", context: "carry step, first option of the new-role picker" })}</option>
                      {groups.map(([circle, seats]) => (
                        <optgroup key={circle} label={circle}>
                          {seats.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                      <option value={KEEP}>{t({ message: "Keep this role for now", context: "carry step, last option of the new-role picker: leave the person where they are" })}</option>
                    </select>
                    <button
                      type="button"
                      className={primary}
                      disabled={busy !== null || !pick || pick === KEEP}
                      onClick={() => void confirmRow(r)}
                    >
                      {busy === r.seatingId
                        ? t({ message: "Moving", context: "carry step, button while one person is being moved" })
                        : t({ message: `Move ${person}`, context: "carry step, button that moves one person" })}
                    </button>
                    {pick === KEEP && (
                      <p className="text-[13px] text-muted-foreground sm:col-span-2">
                        <Trans context="CarryAcross, p">{r.person} stays in {r.oldSeatName} for now. A role somebody holds is never retired.
                      </Trans></p>
                    )}
                  </div>
                ) : (
                  r.suggestion && <p className="text-[13px] text-muted-foreground">{t({ message: `Suggested: ${suggestedSeat}`, context: "carry step, the suggested role for a person, read-only" })}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {carry.retire.stillHeld.length > 0 && toRetire > 0 && (
        <div className="grid gap-1.5" data-testid="carry-still-held">
          <h3 className="font-display text-[17px]"><Trans context="CarryAcross, h3">Still held</Trans></h3>
          <p className="text-[13px] text-muted-foreground"><Trans context="CarryAcross, p">These old roles stay until their people have a role on the new chart.</Trans></p>
          <ul className="text-sm grid gap-0.5">
            {carry.retire.stillHeld.map((s) => {
              const holders = s.holders;
              return (
              <li key={s.id}>
                {s.name} <span className="text-muted-foreground">· {t({ message: plural(holders, { one: "# person", other: "# people" }), context: "carry step, how many people still hold an old role" })}</span>
              </li>
              );
            })}
          </ul>
        </div>
      )}

      {toRetire > 0 && !carry.retireDraft && (
        <div className={`${card} p-4 grid gap-2.5`} data-testid="carry-retire">
          <h3 className="font-display text-[17px]"><Trans context="CarryAcross, h3">Retire the empty old chart</Trans></h3>
          <p className="text-sm text-muted-foreground">
            {carry.retire.circles.length
              ? t({ message: `${plural(retireSeats, { one: "# old role has nobody in it", other: "# old roles have nobody in them" })}, and ${plural(retireCircles, { one: "# old circle is", other: "# old circles are" })} left empty. Retiring rests them, keeps their history, and never unseats anybody.`, context: "carry step, what retiring the old chart covers: roles and circles" })
              : t({ message: `${plural(retireSeats, { one: "# old role has nobody in it", other: "# old roles have nobody in them" })}. Retiring rests them, keeps their history, and never unseats anybody.`, context: "carry step, what retiring the old chart covers: roles only" })}
          </p>
          {retirePreview ? (
            <>
              <ol className="text-sm grid gap-1 list-decimal pl-5" data-testid="carry-retire-preview">
                {retirePreview.reads.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ol>
              <div className="flex flex-wrap gap-2.5">
                <button type="button" className={primary} disabled={busy !== null || retirePreview.blocked > 0} onClick={() => void writeRetire()}>
                  {busy === "retire"
                    ? t({ message: "Saving", context: "carry step, button while the retire list is saved to a draft" })
                    : t({ message: "Put it in a draft", context: "carry step, button that saves the retire list to a draft" })}
                </button>
                <button type="button" className={secondary} disabled={busy !== null} onClick={() => setRetirePreview(null)}>
                  <Trans context="CarryAcross, button">Not yet
                </Trans></button>
              </div>
            </>
          ) : carry.mayRetire ? (
            <button type="button" className={`${secondary} justify-self-start`} disabled={busy !== null} onClick={() => void previewRetire()}>
              {busy === "retire"
                ? t({ message: "Reading", context: "carry step, button while the retire preview loads" })
                : t({ message: "Retire the empty old chart", context: "carry step, button that previews retiring the old chart" })}
            </button>
          ) : (
            <p className="text-[13px] text-muted-foreground"><Trans context="CarryAcross, p">A steward who works the review queue can put this in a draft.</Trans></p>
          )}
        </div>
      )}

      {carry.retireDraft?.status === "open" && (
        <div className={`${card} p-4 grid gap-2.5`} data-testid="carry-retire-draft">
          <h3 className="font-display text-[17px]"><Trans context="CarryAcross, h3">The retire draft</Trans></h3>
          <p className="text-sm font-semibold">
            {carry.retireDraft.blocked
              ? t({ message: `Nothing is retired yet. ${plural(draftChanges, { one: "# change", other: "# changes" })}, ${blockedCount} blocked.`, context: "carry step, retire draft summary with some changes blocked" })
              : t({ message: `Nothing is retired yet. ${plural(draftChanges, { one: "# change", other: "# changes" })}, none blocked.`, context: "carry step, retire draft summary with nothing blocked" })}
          </p>
          <ol className="text-sm grid gap-1 list-decimal pl-5">
            {carry.retireDraft.reads.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ol>
          {carry.retireDraft.blockedLines.length > 0 && (
            <ul className="text-sm grid gap-1">
              {carry.retireDraft.blockedLines.map((l, i) => (
                <li key={i}>
                  {l.reads}
                  <span className="block text-destructive">{l.blocked}</span>
                </li>
              ))}
            </ul>
          )}
          {confirmPublish ? (
            <div className={`${card} p-3.5 grid gap-2.5 border-notice/60`} role="group" aria-labelledby="h-retire-confirm" data-testid="carry-publish-confirm">
              <p id="h-retire-confirm" className="font-semibold"><Trans context="CarryAcross, p">Publish the retire draft?</Trans></p>
              <p className="text-sm text-muted-foreground">
                {t({ message: `This rests ${plural(draftChanges, { one: "# role or circle", other: "# roles and circles" })} at once, as one change. Nobody is unseated.`, context: "carry step, what publishing the retire draft does" })}
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button type="button" className={primary} disabled={busy !== null} onClick={() => void publishRetire()}>
                  {busy === "publish"
                    ? t({ message: "Publishing", context: "carry step, button while the retire draft publishes" })
                    : t({ message: "Yes, publish it now", context: "carry step, button that publishes the retire draft" })}
                </button>
                <button type="button" className={secondary} disabled={busy !== null} onClick={() => setConfirmPublish(false)}>
                  <Trans context="CarryAcross, button">Not yet
                </Trans></button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {carry.mayPublishRetire && (
                <button type="button" className={primary} disabled={busy !== null || carry.retireDraft.blocked > 0} onClick={() => setConfirmPublish(true)}>
                  <Trans context="CarryAcross, button">Publish to the live chart
                </Trans></button>
              )}
              {carry.mayRetire && (
                <button type="button" className={secondary} disabled={busy !== null} onClick={() => void withdrawRetire()}>
                  {busy === "withdraw"
                    ? t({ message: "Withdrawing", context: "carry step, button while the retire draft is withdrawn" })
                    : t({ message: "Withdraw the draft", context: "carry step, button that withdraws the retire draft" })}
                </button>
              )}
            </div>
          )}
          {!carry.mayPublishRetire && (
            <p className="text-[13px] text-muted-foreground"><Trans context="CarryAcross, p">Publishing changes the live chart, so an admin of this village does it.</Trans></p>
          )}
        </div>
      )}
    </section>
  );
}
