/**
 * "Your draft": what /review/structure/:batchId shows once the batch has been
 * accepted. Read from the draft itself (`draft` on the structure read), never
 * from the waiting proposals, which after an accept are only the leftovers.
 *
 * ── WHY IT EXISTS ────────────────────────────────────────────────────────
 *
 * On 2026-10-20 the founder accepted a batch into a draft and the page went on
 * to show an empty batch: no word about the draft, where it was, or what to do
 * with it, and no screen anywhere that published a draft the queue made. This
 * view says what the draft holds, runs its preview ("Nothing is live yet. 36
 * changes, none blocked."), and puts the next step on the page as buttons:
 *
 *   Publish to the live chart   only for a viewer a publish route admits
 *                               (`mayPublish`), through the door the read
 *                               names (`publishDoor`: a holder of
 *                               `org.decide` publishes by power, an admin
 *                               before launch through the admin panel's),
 *                               behind a confirm that names what goes live;
 *   Withdraw the draft          the review queue's withdraw, which sends the
 *                               proposals back to the queue, for whoever
 *                               keeps the queue (`mayModerate`).
 *
 * A viewer who may not publish is told who can. Once published it says so,
 * with the way to the living map and the seats, and moves on to step four:
 * carrying the people on the old chart across (CarryAcross.tsx).
 */
import { useMemo, useState } from "react";
import { Link } from "wouter";
import StructureMap, { StructureMapList } from "@/components/review/StructureMap";
import StructureSteps from "@/components/review/StructureSteps";
import CarryAcross, { carryDone, carrySummary, type CarryAnswer } from "@/components/review/CarryAcross";
import { RoleFieldChanges } from "@/components/review/RoleFieldChanges";
import { structureMapModel, type MapView } from "@/lib/structureMapModel";
import { decideStructure, type PlanSeat, type StructureDecisions, type StructurePlan } from "@shared/structurePlan";
import { stayedBehind, type DraftCounts } from "@shared/structureDraft";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";

export interface DraftAnswer {
  id: string;
  title: string;
  status: "open" | "published" | "reverted" | "withdrawn";
  publishedAt: string | null;
  counts: DraftCounts;
  plan: StructurePlan;
  decisions: StructureDecisions;
  preview: { lines: number; blocked: number; blockedLines: Array<{ reads: string; blocked: string }> } | null;
}

const card = "rounded-2xl border border-border bg-card text-card-foreground";
const pillBase = "text-[11px] font-bold tracking-wide uppercase rounded-full px-2.5 py-0.5 border whitespace-nowrap";
const primary =
  "rounded-full border border-notice bg-notice text-background px-4 py-2.5 min-h-[44px] font-semibold text-sm disabled:opacity-45 disabled:cursor-not-allowed";
const secondary =
  "rounded-full border border-border bg-muted px-4 py-2.5 min-h-[44px] font-semibold text-sm disabled:opacity-45 disabled:cursor-not-allowed";

/** What a draft makes, in one phrase: "7 new circles, 26 new seats and 3 moved seats". */
export function draftPhrase(c: DraftCounts): string {
  const { circles, seats, moves, retiring, changes } = c;
  const parts = [
    circles ? i18n._(msg({ message: plural(circles, { one: "# new circle", other: "# new circles" }), context: "draft summary, how many circles a draft makes" })) : null,
    seats ? i18n._(msg({ message: plural(seats, { one: "# new role", other: "# new roles" }), context: "draft summary, how many roles a draft makes" })) : null,
    moves ? i18n._(msg({ message: plural(moves, { one: "# moved role", other: "# moved roles" }), context: "draft summary, how many roles a draft moves" })) : null,
    retiring ? i18n._(msg({ message: plural(retiring, { one: "# retirement", other: "# retirements" }), context: "draft summary, how many retirements a draft makes" })) : null,
  ].filter((p): p is string => !!p);
  if (!parts.length) return i18n._(msg({ message: plural(changes, { one: "# change", other: "# changes" }), context: "draft summary, how many changes a draft makes when it has no other parts" }));
  if (parts.length === 1) return parts[0];
  const head = parts.slice(0, -1).join(", ");
  const last = parts[parts.length - 1];
  return i18n._(msg({ message: `${head} and ${last}`, context: "draft summary, the last part of what a draft makes after the others" }));
}

const VIEWS: Array<{ id: MapView; label: MessageDescriptor }> = [
  { id: "after", label: msg({ message: "After", context: "structure draft, map view button: the chart after the draft publishes" }) },
  { id: "changes", label: msg({ message: "What changes", context: "structure draft, map view button: what the draft changes" }) },
  { id: "before", label: msg({ message: "Before", context: "structure draft, map view button: the chart today" }) },
];

export default function StructureDraft({
  draft,
  plan,
  waiting,
  source,
  mayPublish,
  publishDoor = "admin",
  mayModerate = true,
  headers,
  onChanged,
  onReviewRest,
  carry = null,
  batchId = "",
}: {
  draft: DraftAnswer;
  /** Who still sits on the old chart, once the draft is live. Null from an older server. */
  carry?: CarryAnswer | null;
  batchId?: string;
  /** What still waits in the batch, read as a plan, or null when nothing does. */
  plan: StructurePlan | null;
  /** How many proposals still wait in the batch. */
  waiting: number;
  source: string;
  mayPublish: boolean;
  /** Which publish route admits this viewer. An older server sends none, and its only door was the admin panel's. */
  publishDoor?: "power" | "admin";
  /** Whether this viewer keeps the review queue, which is what withdrawing asks. An older server sends none. */
  mayModerate?: boolean;
  headers: () => Record<string, string>;
  /** Read the batch again after a publish or a withdraw, with a sentence to show. */
  onChanged: (notice: string) => void;
  /** Offered when proposals in the batch still wait for a decision. */
  onReviewRest?: () => void;
}) {
  const { t } = useLingui();
  const [view, setView] = useState<MapView>("after");
  const [asList, setAsList] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"publish" | "withdraw" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const decided = useMemo(() => decideStructure(draft.plan, draft.decisions), [draft]);
  const model = useMemo(() => structureMapModel(draft.plan, decided, draft.decisions, view), [draft, decided, view]);

  const live = draft.status === "published";
  const counts = draft.counts;
  const what = draftPhrase(counts);
  const changes = counts.changes;
  const archivedCount = plan?.archived.length ?? 0;
  const blocked = draft.preview?.blocked ?? 0;
  const behind = stayedBehind(plan, waiting, source);

  const liveCircleName = new Map(draft.plan.live.circles.map((c) => [c.id, c.name]));
  const newCircleName = new Map(draft.plan.circles.map((c) => [c.id, c.name]));
  const circleName = (id: string | null) => (id ? newCircleName.get(id) ?? liveCircleName.get(id) ?? id : t({ message: "the village", context: "structure draft, the village named inside a sentence when a circle has no parent" }));

  const send = async (url: string): Promise<{ ok: boolean; body: any }> => {
    const r = await fetch(url, { method: "POST", headers: headers(), body: "{}" });
    return { ok: r.ok, body: await r.json().catch(() => ({})) };
  };

  const publish = async () => {
    setBusy("publish");
    setFailure(null);
    try {
      const id = encodeURIComponent(draft.id);
      const r = await send(publishDoor === "power" ? `/api/org/drafts/${id}/publish-by-power` : `/api/admin/org/drafts/${id}/publish`);
      if (!r.ok) {
        setFailure(String(r.body?.message ?? r.body?.error ?? t({ message: "The draft did not publish. Nothing changed.", context: "structure draft, failure publishing the draft" })));
        return;
      }
      setConfirming(false);
      onChanged(
        r.body?.reloaded === false
          ? t({ message: "Published. The map is still catching up, so reload in a moment to see the new shape.", context: "structure draft, notice after publishing: the map is catching up" })
          : t({ message: "Published. The new structure is the live chart now.", context: "structure draft, notice after publishing" }),
      );
    } catch {
      setFailure(t({ message: "The server could not be reached. Nothing was published.", context: "structure draft, failure publishing the draft: no connection" }));
    } finally {
      setBusy(null);
    }
  };

  const withdraw = async () => {
    setBusy("withdraw");
    setFailure(null);
    try {
      const r = await send(`/api/review/drafts/${encodeURIComponent(draft.id)}/withdraw`);
      if (!r.ok) {
        setFailure(String(r.body?.error ?? t({ message: "The draft was not withdrawn.", context: "structure draft, failure withdrawing the draft" })));
        return;
      }
      const n = Number(r.body?.reopened ?? 0);
      onChanged(t({ message: `Withdrawn. ${plural(n, { one: "Its proposal is", other: "# proposals are" })} back in the queue, ready to review again.`, context: "structure draft, notice after withdrawing: how many proposals are back in the queue" }));
    } catch {
      setFailure(t({ message: "The server could not be reached. The draft is still open.", context: "structure draft, failure withdrawing the draft: no connection" }));
    } finally {
      setBusy(null);
    }
  };

  const action = live ? (
    <>
      {carry && (
        <p className="text-sm" data-testid="carry-step-summary">
          {carrySummary(carry)}{" "}
          {!carryDone(carry) && (
            <a href="#carry" className="underline">
              <Trans context="StructureDraft, a">Go to the list
            </Trans></a>
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-2.5">
        <Link href="/map" className={primary + " inline-flex items-center"}><Trans context="StructureDraft, Link">See the living map</Trans></Link>
        <Link href="/roles" className={secondary + " inline-flex items-center"}><Trans context="StructureDraft, Link">See every role</Trans></Link>
      </div>
    </>
  ) : confirming ? (
    <div className={`${card} p-3.5 grid gap-2.5 border-notice/60`} role="group" aria-labelledby="h-confirm" data-testid="publish-confirm">
      <p id="h-confirm" className="font-semibold"><Trans context="StructureDraft, p">Publish this draft to the live chart?</Trans></p>
      <p className="text-sm text-muted-foreground">
        <Trans context="StructureDraft, p">This puts {what} on the live chart at once, as one change. People keep their roles, and nobody is unseated.
      </Trans></p>
      <div className="flex flex-wrap gap-2.5">
        <button type="button" className={primary} disabled={busy !== null} onClick={() => void publish()}>
          {busy === "publish"
            ? t({ message: "Publishing", context: "structure draft, button while the draft publishes" })
            : t({ message: "Yes, publish it now", context: "structure draft, button that publishes the draft" })}
        </button>
        <button type="button" className={secondary} disabled={busy !== null} onClick={() => setConfirming(false)}>
          <Trans context="StructureDraft, button">Not yet
        </Trans></button>
      </div>
    </div>
  ) : (
    <>
      <div className="flex flex-wrap gap-2.5">
        {mayPublish && (
          <button type="button" className={primary} disabled={busy !== null || blocked > 0} onClick={() => setConfirming(true)}>
            <Trans context="StructureDraft, button">Publish to the live chart
          </Trans></button>
        )}
        {mayModerate && (
          <button type="button" className={secondary} disabled={busy !== null} onClick={() => void withdraw()}>
            {busy === "withdraw"
              ? t({ message: "Withdrawing", context: "structure draft, button while the draft is withdrawn" })
              : t({ message: "Withdraw the draft", context: "structure draft, button that withdraws the draft" })}
          </button>
        )}
      </div>
      {mayPublish && blocked > 0 && (
        <p className="text-[13px] text-muted-foreground"><Trans context="StructureDraft, p">Publishing waits until no line is blocked. Withdraw it to change what it holds.</Trans></p>
      )}
      {!mayPublish && (
        <p className="text-[13px] text-muted-foreground" data-testid="who-publishes">
          <Trans context="StructureDraft, p">Publishing changes the live chart, so whoever holds the power to change the village's structure does it. Ask one of them to open this page and publish it.
        </Trans></p>
      )}
    </>
  );

  // The draft's seats under the circle they would sit in, read only.
  const groups: Array<{ key: string; name: string; meta: string; seats: PlanSeat[] }> = [];
  for (const c of draft.plan.circles) {
    const parentName = c.parentId ? circleName(c.parentId) : "";
    groups.push({
      key: `c-${c.key}`,
      name: c.name,
      meta: [c.parentId ? t({ message: `Inside ${parentName}`, context: "structure draft, a new circle's parent" }) : null, t({ message: "New circle", context: "structure draft, tag on a circle the draft creates" })].filter(Boolean).join(" · "),
      seats: draft.plan.seats.filter((s) => s.circleId === c.id),
    });
  }
  const placed = new Set(groups.flatMap((g) => g.seats.map((s) => s.key)));
  const byLive = new Map<string, PlanSeat[]>();
  const loose: PlanSeat[] = [];
  for (const s of draft.plan.seats) {
    if (placed.has(s.key)) continue;
    if (s.circleId) byLive.set(s.circleId, [...(byLive.get(s.circleId) ?? []), s]);
    else loose.push(s);
  }
  for (const [id, seats] of Array.from(byLive.entries())) {
    groups.push({ key: `l-${id}`, name: circleName(id), meta: t({ message: "A circle this village already has", context: "structure draft, tag on a circle that is already live" }), seats });
  }
  if (loose.length) groups.push({ key: "loose", name: t({ message: "Not placed in a circle", context: "structure draft, heading for roles outside any circle" }), meta: "", seats: loose });

  const jump = (rowKey: string) => {
    setHighlight(rowKey);
    document.getElementById(`draft-row-${rowKey}`)?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  };

  return (
    <div className="grid gap-6" data-testid="your-draft">
      <header className="grid gap-2.5">
        <h1 className="font-display text-[clamp(28px,4vw,40px)] leading-tight">{live ? t({ message: "Your draft is live", context: "structure draft, page heading once published" }) : t({ message: "Your draft", context: "structure draft, page heading while open" })}</h1>
        <p className="text-muted-foreground max-w-[68ch]">{draft.title}</p>
        <p className="text-base font-semibold" role="status" data-testid="draft-state">
          {live
            ? t({ message: `Published. The live chart now holds ${what}.`, context: "structure draft, state line once published" })
            : blocked
              ? t({ message: `Nothing is live yet. ${plural(changes, { one: "# change", other: "# changes" })}, ${blocked} blocked. Each one says why below.`, context: "structure draft, state line with some changes blocked" })
              : t({ message: `Nothing is live yet. ${plural(changes, { one: "# change", other: "# changes" })}, none blocked.`, context: "structure draft, state line with nothing blocked" })}
        </p>
        {behind && (
          <p className="text-sm text-muted-foreground" data-testid="stayed-behind">
            {behind}{" "}
            {(plan?.archived ?? []).length > 0 && (
              <a href="#draft-archived" className="underline" onClick={() => {
                const d = document.getElementById("draft-archived") as HTMLDetailsElement | null;
                if (d) d.open = true;
              }}>
                <Trans context="StructureDraft, a">See the list
              </Trans></a>
            )}
          </p>
        )}
        {onReviewRest && (
          <button type="button" className={`${secondary} justify-self-start`} onClick={onReviewRest}>
            <Trans context="StructureDraft, button">Review what is still waiting
          </Trans></button>
        )}
      </header>

      <div className={`${card} flex flex-wrap`} role="list" aria-label={t({ message: "What this draft holds", context: "StructureDraft, aria-label" })}>
        {[
          { n: counts.circles, id: "New circles", label: msg({ message: "New circles", context: "structure draft, count tile: circles the draft creates" }), tone: "text-open" }, // i18n-ok: id is the test id and the key, not shown
          { n: counts.seats, id: "New roles", label: msg({ message: "New roles", context: "structure draft, count tile: roles the draft creates" }), tone: "text-open" }, // i18n-ok: id is the test id and the key, not shown
          { n: counts.moves, id: "Moved roles", label: msg({ message: "Moved roles", context: "structure draft, count tile: live roles the draft moves" }), tone: "text-notice" }, // i18n-ok: id is the test id and the key, not shown
          ...(counts.retiring ? [{ n: counts.retiring, id: "Retiring", label: msg({ message: "Retiring", context: "structure draft, count tile: roles the draft retires" }), tone: "text-muted-foreground" }] : []), // i18n-ok: id is the test id and the key, not shown
        ].map((s, i) => (
          <div key={s.id} role="listitem" className={`flex-[1_1_130px] px-4 py-3.5 grid gap-0.5 ${i ? "border-l border-border" : ""}`}>
            <b className={`font-display font-normal text-[32px] leading-none tabular-nums ${s.tone}`} data-testid={`draft-count-${s.id}`}>
              {s.n}
            </b>
            <span className="text-[11px] tracking-[0.12em] uppercase text-muted-foreground font-semibold">{i18n._(s.label)}</span>
          </div>
        ))}
      </div>

      <StructureSteps
        stage={live ? (carry ? "carry" : "live") : "draft"}
        complete={!!carry && carryDone(carry)}
        source={source}
        action={action}
      />
      {failure && <p className="text-sm text-destructive" role="alert">{failure}</p>}

      {live && carry && <CarryAcross carry={carry} batchId={batchId} headers={headers} onChanged={onChanged} />}

      {!live && draft.preview && draft.preview.blockedLines.length > 0 && (
        <section className={`${card} p-4 grid gap-2`} aria-labelledby="h-blocked">
          <h2 id="h-blocked" className="font-display text-[22px]"><Trans context="StructureDraft, h2">What blocks it</Trans></h2>
          <ul className="text-sm grid gap-1">
            {draft.preview.blockedLines.map((l, i) => (
              <li key={i}>
                {l.reads}
                <span className="block text-destructive">{l.blocked}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!live && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-start">
          <section className={`${card} p-4 grid gap-3 lg:sticky lg:top-3`} aria-labelledby="h-draft-map">
            <h2 id="h-draft-map" className="sr-only"><Trans context="StructureDraft, h2">The draft on the circle map</Trans></h2>
            <div className="inline-flex flex-wrap gap-0.5 rounded-full border border-border p-[3px] justify-self-start" role="group" aria-label={t({ message: "Map view", context: "StructureDraft, aria-label" })}>
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={view === v.id}
                  onClick={() => setView(v.id)}
                  className={`rounded-full px-3.5 py-2 min-h-[40px] text-[13px] font-semibold ${
                    view === v.id ? "bg-muted text-foreground ring-1 ring-inset ring-ring" : "text-muted-foreground"
                  }`}
                >
                  {i18n._(v.label)}
                </button>
              ))}
            </div>
            {asList ? (
              <StructureMapList model={model} onSeat={jump} />
            ) : (
              <StructureMap
                model={model}
                caption={
                  view === "after"
                    ? t({ message: "The chart once this draft publishes.", context: "structure draft, map caption for the After view" })
                    : view === "before"
                      ? t({ message: "The chart today.", context: "structure draft, map caption for the Before view" })
                      : t({ message: "Green is new, gold is a live role that moves, dashed is where it leaves or what retires.", context: "structure draft, map caption for the What changes view" })
                }
                highlight={highlight}
                onSeat={jump}
              />
            )}
            <button type="button" onClick={() => setAsList((v) => !v)} className="justify-self-end text-xs text-muted-foreground underline underline-offset-2 min-h-[32px]">
              {asList ? t({ message: "Show the map", context: "structure draft, button back to the map from the list" }) : t({ message: "Show the map as a list", context: "structure draft, button that shows the map as a list" })}
            </button>
          </section>

          <section className="grid gap-2.5" aria-labelledby="h-draft-list">
            <h2 id="h-draft-list" className="font-display text-[22px]"><Trans context="StructureDraft, h2">Everything in this draft</Trans></h2>
            <div className={card}>
              {groups.map((g) => (
                <div key={g.key} className="pt-1.5">
                  <div className="px-4 py-3 border-b border-border">
                    <h3 className="font-display text-[17px]">{g.name}</h3>
                    <p className="text-xs text-muted-foreground">{[g.meta, plural(g.seats.length, { one: "# role", other: "# roles" })].filter(Boolean).join(" · ")}</p>
                  </div>
                  {g.seats.map((s) => {
                    const fromCircle = s.match ? circleName(s.match.circleId) : "";
                    const holders = s.match?.holders ?? 0;
                    return (
                    <div
                      key={s.key}
                      id={`draft-row-${s.key}`}
                      onMouseEnter={() => setHighlight(s.key)}
                      className={`grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-start px-4 py-3 border-b border-border last:border-b-0 ${
                        highlight === s.key ? "bg-muted" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold">{s.name || t({ message: "A role with no name", context: "structure draft, a role in the draft that has no name" })}</p>
                        {s.aim && <p className="text-[13px] text-muted-foreground">{s.aim}</p>}
                        {s.match && (
                          <p className="text-[13px] text-muted-foreground">
                            {holders
                              ? t({ message: `Our existing role moves here from ${fromCircle}. ${plural(holders, { one: "# person keeps it", other: "# people keep it" })}.`, context: "structure draft, a live role that moves here, with people who keep it" })
                              : t({ message: `Our existing role moves here from ${fromCircle}. Nobody holds it yet.`, context: "structure draft, a live role that moves here, nobody holds it" })}
                          </p>
                        )}
                        <RoleFieldChanges payload={s.payload} match={s.match} liveSeats={draft.plan.live.seats} />
                      </div>
                      {s.match ? (
                        <span className={`${pillBase} text-notice border-current`}><Trans context="StructureDraft, span">Moves here</Trans></span>
                      ) : (
                        <span className={`${pillBase} text-open border-current`}><Trans context="StructureDraft, span">New role</Trans></span>
                      )}
                    </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {(plan?.archived ?? []).length > 0 && (
        <details id="draft-archived" className={`${card} px-4 py-3`} data-testid="draft-archived">
          <summary className="cursor-pointer min-h-[24px] text-sm text-muted-foreground">
            {t({ message: `Archived in ${source}, still in the queue · ${plural(archivedCount, { one: "# item", other: "# items" })}. None of it is in the draft.`, context: "structure draft, summary of the archived items still in the queue" })}
          </summary>
          <ul className="grid gap-2 mt-2">
            {plan!.archived.map((a) => {
              const liveMatch = a.liveMatch ?? "";
              return (
              <li key={a.key} className="text-[13px]">
                <span className="font-semibold">{a.name || (a.kind === "circle"
                  ? t({ message: "A circle with no name", context: "structure draft, an archived circle that has no name" })
                  : t({ message: "A role with no name", context: "structure draft, an archived role that has no name" }))}</span>
                <span className="text-muted-foreground">
                  {" "}· {a.kind === "circle"
                    ? t({ message: "Circle", context: "structure draft, archived item kind: a circle" })
                    : t({ message: "Role", context: "structure draft, archived item kind: a role" })}
                  {a.liveMatch
                    ? ` · ${a.kind === "circle"
                      ? t({ message: `This village still has a circle called ${liveMatch}, and it stays as it is.`, context: "structure draft, an archived circle that matches a live circle" })
                      : t({ message: `This village still has a role called ${liveMatch}, and it stays as it is.`, context: "structure draft, an archived role that matches a live role" })}`
                    : ""}
                </span>
              </li>
              );
            })}
          </ul>
        </details>
      )}

      <Link href="/governance/work" className="underline justify-self-start"><Trans context="StructureDraft, Link">Back to the review queue</Trans></Link>
    </div>
  );
}
