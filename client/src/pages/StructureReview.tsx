/**
 * /review/structure/:batchId: one arrival from an outside service, read as a
 * change to this village's chart, and accepted with the steward's decisions.
 *
 * ── WHY IT EXISTS ────────────────────────────────────────────────────────
 *
 * /review shows each proposal as its raw payload in a textarea, which is the
 * redaction path and stays. It cannot show a reorganisation. The first real
 * sync arrived as nineteen proposals and seventy-four changes, and the queue
 * could not drop one seat out of the structure, turn a seat that already exists
 * into an update of the live one, retire the old chart, or show what any of it
 * changed. This page does all four, and accepts into ONE org draft.
 *
 * ── WHAT IT READS AND WHAT IT COUNTS ─────────────────────────────────────
 *
 * The plan comes from `GET /api/review/batches/:batchId/structure`. Every count,
 * every refusal and the map are worked out here by `decideStructure`
 * (shared/structurePlan.ts), the same function the accept route runs, so the
 * button is enabled exactly when the server would accept.
 *
 * Nothing is decided for the steward: each seat named the same as a live seat
 * waits for a choice, and the primary action stays disabled until each has
 * one. The vendor's raw fields sit behind "What <source> sent" and nowhere
 * else, its `Notes` is never shown as a purpose, and holder names never come
 * from it: the page shows how many people hold a live seat, from this village.
 *
 * What the source has ARCHIVED never enters the change. It is listed apart,
 * folded away under "Archived in <source>", each with its reason, and one that
 * answers to a live circle or seat here says so as a note: the source archiving
 * something never retires anything in this village.
 *
 * ── HONEST ABOUT WHERE IT STOPS ──────────────────────────────────────────
 *
 * The primary action is "Accept into a draft", and it says so. Proposing the
 * change for adoption by a village vote is the next phase (built separately);
 * the stepper holds a sentence for it and never a button.
 *
 * ── AND WHAT HAPPENS AFTER ───────────────────────────────────────────────
 *
 * Once accepted, the page becomes "Your draft" (components/review/
 * StructureDraft.tsx): the draft the accept made, its preview, and the next
 * step as buttons. The read finds that draft through the accepted proposals,
 * so coming back to this address later shows it too, and never an empty
 * batch, which is what the founder saw on 2026-10-20 with a draft open and no
 * word about it anywhere.
 */
import { displayLocale } from "@/lib/displayLocale";
import { gardenGate } from "@/lib/gardenGate";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLingui, Trans } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural, t } from "@lingui/core/macro";
import { Link, useParams } from "wouter";
import Layout from "@/components/Layout";
import { authToken } from "@/lib/gameApi";
import StructureMap, { StructureMapList } from "@/components/review/StructureMap";
import StructureDraft, { type DraftAnswer } from "@/components/review/StructureDraft";
import type { CarryAnswer } from "@/components/review/CarryAcross";
import StructureSteps from "@/components/review/StructureSteps";
import { RoleFieldChanges } from "@/components/review/RoleFieldChanges";
import { structureMapModel, type MapView } from "@/lib/structureMapModel";
import {
  decideStructure,
  type ConflictChoice,
  type PlanSeat,
  type SourcePay,
  type SourcePayStanding,
  type StructureDecisions,
  type StructurePlan,
} from "@shared/structurePlan";
import { MODULES_BY_ID } from "@shared/modules";
import MicInput from "@/components/form/MicInput";

/** How each pay standing opens its line. The figure is information, never this village's pay. */
const PAY_LEAD: Record<SourcePayStanding, (source: string, label: string | null) => string> = {
  settled: (source) => t({ message: `Pay in ${source}`, context: "structure review, a role's pay line, opening: the source's pay is settled" }),
  pending: (source) => t({ message: `Pay in ${source}, still pending`, context: "structure review, a role's pay line, opening: the source's pay is pending" }),
  "agreed-not-paying": (source) => t({ message: `Pay in ${source}, agreed and not paying yet`, context: "structure review, a role's pay line, opening: agreed but not paying yet" }),
  other: (source, label) => (label ? t({ message: `Pay in ${source}, marked ${label}`, context: "structure review, a role's pay line, opening: a status the page does not know, as the source wrote it" }) : t({ message: `Pay in ${source}`, context: "structure review, a role's pay line, opening: the source's pay is settled" })),
};

const usd = (n: number): string =>
  new Intl.NumberFormat(displayLocale("en-US"), {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: Number.isInteger(n) ? 0 : 2,
  }).format(n);

/**
 * What the source holds a role to pay, in words for the steward reading the
 * structure. The source's target is one figure for the whole arrangement, so
 * the line says so. Pay itself is set on the role's own terms, here.
 */
export function sourcePayWords(p: SourcePay, source: string): string[] {
  const lead = p.standing ? PAY_LEAD[p.standing](source, p.statusLabel) : t({ message: `Pay in ${source}`, context: "structure review, a role's pay line, opening: the source's pay is settled" });
  const monthly = p.monthlyUsd !== null ? usd(p.monthlyUsd) : "";
  const what = [p.model, p.monthlyUsd !== null ? t({ message: `${monthly} a month for the whole arrangement`, context: "structure review, a role's pay line: the source's monthly figure covers the whole arrangement" }) : null]
    .filter((x): x is string => !!x)
    .join(", ");
  const out: string[] = [];
  if (what) out.push(`${lead}: ${what}`);
  else if (p.standing) out.push(lead);
  if (p.terms) {
    const terms = p.terms.length > 200 ? `${p.terms.slice(0, 199)}…` : p.terms;
    out.push(t({ message: `Pay terms in ${source}: ${terms}`, context: "structure review, a role's pay line: the terms the source wrote" }));
  }
  return out;
}

interface PlanAnswer {
  batchId: string;
  moduleId: string | null;
  receivedAt: string | null;
  title: string | null;
  /** What still waits, as a plan. Null when nothing in the batch waits. */
  plan: StructurePlan | null;
  /** How many proposals still wait. Absent from an older server. */
  waiting?: number;
  /** The draft this batch was accepted into, or null. Absent from an older server. */
  draft?: DraftAnswer | null;
  /** Whether this viewer may publish that draft, as the publish routes decide. */
  mayPublish?: boolean;
  /** Which publish route admits this viewer: a holder's, or the admin panel's. Absent from an older server. */
  publishDoor?: "power" | "admin" | null;
  /** Whether this viewer keeps the review queue. A holder who does not reads the draft only. Absent from an older server. */
  mayModerate?: boolean;
  /** Once the draft is live: who still sits on the old chart. Absent from an older server. */
  carry?: CarryAnswer | null;
}

interface DraftLine {
  reads: string;
  blocked: string | null;
}

type Load =
  | { state: "loading" }
  | { state: "refused" }
  | { state: "empty" }
  | { state: "failed"; why: string }
  | { state: "ready"; data: PlanAnswer };

const when = (iso: string | null): string => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return t({ message: "at a time it did not say", context: "structure review, header: when an arrival came, when its time is missing" });
  return d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
};

const VIEWS: Array<{ id: MapView; label: MessageDescriptor }> = [
  { id: "before", label: msg({ message: "Before", context: "structure review, map view switch: the chart as it is today" }) },
  { id: "after", label: msg({ message: "After", context: "structure review, map view switch: the chart as it would be" }) },
  { id: "changes", label: msg({ message: "What changes", context: "structure review, map view switch: what the change does" }) },
];

const card = "rounded-2xl border border-border bg-card text-card-foreground";
const pillBase = "text-[11px] font-bold tracking-wide uppercase rounded-full px-2.5 py-0.5 border whitespace-nowrap";

function StructureReview() {
  const { t } = useLingui();
  const params = useParams<{ batchId: string }>();
  const batchId = String(params?.batchId ?? "");
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [exclude, setExclude] = useState<Set<string>>(new Set());
  const [conflicts, setConflicts] = useState<Record<string, ConflictChoice>>({});
  const [retire, setRetire] = useState(false);
  const [view, setView] = useState<MapView>("changes");
  const [asList, setAsList] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [busy, setBusy] = useState<"preview" | "accept" | null>(null);
  const [preview, setPreview] = useState<{ lines: DraftLine[]; blocked: number } | null>(null);
  const [done, setDone] = useState<{ draftId: string; blockedLines: DraftLine[]; leftInQueue: number } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  // Which of the two this page shows when the batch has a draft: chosen by what
  // is left to decide unless the steward picks.
  const [mode, setMode] = useState<"auto" | "review" | "draft">("auto");
  const [notice, setNotice] = useState<string | null>(null);

  const headers = useCallback((): Record<string, string> => {
    const token = authToken();
    return token ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
  }, []);

  const read = useCallback(async (quiet = false) => {
    if (!quiet) setLoad({ state: "loading" });
    try {
      const r = await fetch(`/api/review/batches/${encodeURIComponent(batchId)}/structure`, { headers: headers() });
      if (r.status === 401 || r.status === 403) return setLoad({ state: "refused" });
      if (r.status === 404) return setLoad({ state: "empty" });
      if (!r.ok) return setLoad({ state: "failed", why: t({ message: `The server answered ${r.status}`, context: "structure review, the page could not load: the server refused it" }) });
      setLoad({ state: "ready", data: (await r.json()) as PlanAnswer });
    } catch {
      setLoad({ state: "failed", why: t({ message: "The server could not be reached", context: "structure review, the page could not load: no answer" }) });
    }
  }, [batchId, headers]);

  useEffect(() => {
    void read();
  }, [read]);

  const data = load.state === "ready" ? load.data : null;
  const plan = data?.plan ?? null;
  const draft = data?.draft ?? null;
  // Something in the batch still to decide. What the source archived and the notes are not.
  const decidable = !!plan && plan.circles.length + plan.seats.length > 0;
  const showDraft = !!draft && (mode === "draft" || (mode === "auto" && !decidable));
  const decisions: StructureDecisions = useMemo(
    () => ({ exclude: Array.from(exclude), conflicts, retireOldChart: retire }),
    [exclude, conflicts, retire],
  );
  const decided = useMemo(() => (plan ? decideStructure(plan, decisions) : null), [plan, decisions]);
  const model = useMemo(
    () => (plan && decided ? structureMapModel(plan, decided, decisions, view) : null),
    [plan, decided, decisions, view],
  );

  // Any change to the decisions makes an earlier preview stale.
  useEffect(() => setPreview(null), [decisions]);

  const source = (data?.moduleId && MODULES_BY_ID[data.moduleId]?.name) || t({ message: "The connected service", context: "structure review, the name used for an outside service whose name is not known" });

  if (data && draft && showDraft) {
    return (
      <Layout>
        <div className="sheet-night min-h-screen bg-background text-foreground">
          <div className="max-w-[1180px] mx-auto px-4 sm:px-5 pt-7 pb-16 grid gap-4">
            <p className="text-[11px] tracking-[0.16em] uppercase text-muted-foreground font-semibold">
              <Trans context="StructureReview, p">Review · From {source} · Arrived {when(data.receivedAt)}</Trans>
            </p>
            {notice && <p className={`${card} px-4 py-3 text-sm`} role="status" data-testid="notice">{notice}</p>}
            <StructureDraft
              draft={draft}
              plan={plan}
              waiting={data.waiting ?? 0}
              source={source}
              mayPublish={data.mayPublish === true}
              publishDoor={data.publishDoor === "power" ? "power" : "admin"}
              mayModerate={data.mayModerate !== false}
              carry={data.carry ?? null}
              batchId={batchId}
              headers={headers}
              onChanged={(said) => {
                setNotice(said);
                setDone(null);
                setMode("auto");
                void read(true);
              }}
              onReviewRest={decidable ? () => setMode("review") : undefined}
            />
          </div>
        </div>
      </Layout>
    );
  }

  if (load.state !== "ready" || !plan || !decided || !model || !data) {
    return (
      <Layout>
        <div className="sheet-night min-h-screen bg-background text-foreground">
          <div className="max-w-3xl mx-auto px-4 py-10">
            <div className={`${card} p-6`}>
              {load.state === "loading" && <p className="text-muted-foreground"><Trans context="StructureReview, p">Reading the change.</Trans></p>}
              {load.state === "refused" && (
                <p><Trans context="StructureReview, p">Reviewing structure changes is for whoever keeps the review queue. Ask a steward to open it for you.</Trans></p>
              )}
              {(load.state === "empty" || (load.state === "ready" && !plan)) && (
                <p>
                  <Trans context="StructureReview, p">Nothing in this arrival is waiting for a decision. <Link href="/governance/work" className="underline">Back to the review queue</Link></Trans>
                </p>
              )}
              {load.state === "failed" && (
                <>
                  <p><Trans context="StructureReview, p">The change did not load. {load.why}. There may be proposals waiting; this is not an empty queue.</Trans></p>
                  <button type="button" onClick={() => void read()} className="mt-4 rounded-full border border-border px-4 py-2 min-h-[44px]">
                    <Trans context="StructureReview, button">Try again
                  </Trans></button>
                </>
              )}
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  const liveCircleName = new Map(plan.live.circles.map((c) => [c.id, c.name]));
  const newCircleName = new Map(plan.circles.map((c) => [c.id, c.name]));
  const circleName = (id: string | null) => (id ? newCircleName.get(id) ?? liveCircleName.get(id) ?? id : t({ message: "the village", context: "structure review, a circle with no name, in a sentence: the village itself" }));
  const counts = decided.counts;
  const nRoles = (n: number) => t({ message: plural(n, { one: "# role", other: "# roles" }), context: "structure review, a count of roles" });
  const nCircles = (n: number) => t({ message: plural(n, { one: "# circle", other: "# circles" }), context: "structure review, a count of circles" });
  const nPeople = (n: number) => t({ message: plural(n, { one: "# person", other: "# people" }), context: "structure review, a count of people" });
  const nNotes = (n: number) => t({ message: plural(n, { one: "# note", other: "# notes" }), context: "structure review, a count of notes" });
  const settledOrOut = (s: PlanSeat) => exclude.has(s.key) || !!conflicts[s.key];
  const matchedIn = plan.seats.filter((s) => s.match && !exclude.has(s.key));
  const allKeys = [...plan.circles.map((c) => c.key), ...plan.seats.map((s) => s.key)];
  const allOut = allKeys.every((k) => exclude.has(k));
  const canAccept = decided.problems.length === 0 && busy === null && !done;

  const toggle = (key: string, keep: boolean) => {
    setExclude((prev) => {
      const next = new Set(prev);
      const circle = plan.circles.find((c) => c.key === key);
      if (keep) {
        next.delete(key);
        // Keeping a seat keeps the new circle it sits in, and that circle's own parents.
        const seat = plan.seats.find((s) => s.key === key);
        let at = seat ? plan.circles.find((c) => c.id === seat.circleId && c.status === "new") : circle;
        while (at) {
          next.delete(at.key);
          const parentId = at.parentId;
          at = parentId ? plan.circles.find((c) => c.id === parentId && c.status === "new") : undefined;
        }
      } else {
        next.add(key);
        // Leaving a new circle out leaves out what sits in it.
        if (circle && circle.status === "new") {
          const stack = [circle.id];
          while (stack.length) {
            const id = stack.pop()!;
            for (const s of plan.seats) if (s.circleId === id) next.add(s.key);
            for (const c of plan.circles) {
              if (c.parentId === id && c.status === "new" && !next.has(c.key)) {
                next.add(c.key);
                stack.push(c.id);
              }
            }
          }
        }
      }
      return next;
    });
    if (keep) setConflicts((prev) => prev);
  };

  const choose = (s: PlanSeat, choice: ConflictChoice | "out") => {
    if (choice === "out") {
      toggle(s.key, false);
      setConflicts((prev) => {
        const next = { ...prev };
        delete next[s.key];
        return next;
      });
      return;
    }
    setConflicts((prev) => ({ ...prev, [s.key]: choice }));
  };

  const jump = (rowKey: string) => {
    setHighlight(rowKey);
    const row = document.getElementById(`row-${rowKey}`);
    row?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  };

  const post = async (dryRun: boolean) => {
    setBusy(dryRun ? "preview" : "accept");
    setFailure(null);
    try {
      const r = await fetch(`/api/review/batches/${encodeURIComponent(batchId)}/structure/accept`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ ...decisions, dryRun }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) {
        setFailure(String(body?.error ?? t({ message: `The server answered ${r.status}`, context: "structure review, accepting failed: the server refused it" })));
        return;
      }
      if (dryRun) setPreview({ lines: body.lines ?? [], blocked: Number(body.blocked ?? 0) });
      else {
        setDone({ draftId: String(body.draftId), blockedLines: body.blockedLines ?? [], leftInQueue: (body.leftInQueue ?? []).length });
        // The page becomes "Your draft": read again, and the answer carries the draft just made.
        setNotice(t({ message: "Accepted into a draft. Nothing is live yet.", context: "structure review, the notice after the change was accepted into a draft" }));
        setMode("draft");
        void read(true);
      }
    } catch {
      setFailure(t({ message: "The server could not be reached. Nothing was accepted.", context: "structure review, accepting failed: no answer" }));
    } finally {
      setBusy(null);
    }
  };

  const newSeatsCount = plan.seats.filter((s) => !s.match).length;
  const newCircleCount = plan.circles.filter((c) => c.status === "new").length;
  const seatCount = plan.seats.length;
  const namedCount = plan.seats.filter((s) => s.match).length;
  const summary = namedCount
    ? t({ message: `${source} suggests ${plural(newCircleCount, { one: "# new circle", other: "# new circles" })} and ${plural(seatCount, { one: "# role", other: "# roles" })}, ${namedCount} of them named like a role this village already has. Nothing here is live. Read what changes on the map, settle the roles that already exist, then accept it into a draft.`, context: "structure review, header: the summary, when some roles are named like live ones" })
    : t({ message: `${source} suggests ${plural(newCircleCount, { one: "# new circle", other: "# new circles" })} and ${plural(seatCount, { one: "# role", other: "# roles" })}. Nothing here is live. Read what changes on the map, settle the roles that already exist, then accept it into a draft.`, context: "structure review, header: the summary, when no role is named like a live one" });

  const modelCircles = model.circles.length;
  const modelSeats = model.seats.length;
  const caption =
    view === "before"
      ? t({ message: `Today: ${plural(modelCircles, { one: "# circle", other: "# circles" })} and ${plural(modelSeats, { one: "# role", other: "# roles" })}.`, context: "structure review, map caption: the chart as it is today" })
      : view === "after"
        ? retire
          ? t({ message: "If this publishes: the new structure, with the old chart retired where nobody sits.", context: "structure review, map caption: the chart as it would be, old chart retired" })
          : t({ message: "If this publishes: the new structure beside today's chart.", context: "structure review, map caption: the chart as it would be, old chart kept" })
        : retire
          ? t({ message: "Green is new, gold takes over a live role, dashed retires or moves out.", context: "structure review, map caption: how to read the colours, old chart retired" })
          : t({ message: "Green is new, gold takes over a live role, dashed retires or moves out. Today's chart stays live beside it.", context: "structure review, map caption: how to read the colours, old chart kept" });

  // Seats grouped under the circle they would sit in.
  const groups: Array<{ key: string; circleKey: string | null; name: string; meta: string; purpose: string | null; seats: PlanSeat[]; problem: string | null }> = [];
  for (const c of plan.circles) {
    groups.push({
      key: `c-${c.key}`,
      circleKey: c.key,
      name: c.name || t({ message: "A circle with no name", context: "structure review, a circle the source sent without a name" }),
      meta: [c.parentId ? t({ message: `Inside ${circleName(c.parentId)}`, context: "structure review, a circle's line: the circle it sits inside" }) : null, c.status === "new" ? t({ message: "New circle", context: "structure review, a circle's line: it would be new" }) : t({ message: "Already a circle here", context: "structure review, a circle's line: the village already has it" })].filter(Boolean).join(" · "),
      purpose: c.purpose,
      seats: plan.seats.filter((s) => s.circleId === c.id),
      problem: c.problem,
    });
  }
  const grouped = new Set(groups.flatMap((g) => g.seats.map((s) => s.key)));
  const byLive = new Map<string, PlanSeat[]>();
  const unplaced: PlanSeat[] = [];
  for (const s of plan.seats) {
    if (grouped.has(s.key)) continue;
    if (s.circleId) byLive.set(s.circleId, [...(byLive.get(s.circleId) ?? []), s]);
    else unplaced.push(s);
  }
  for (const [id, seats] of Array.from(byLive.entries())) {
    groups.push({ key: `l-${id}`, circleKey: null, name: circleName(id), meta: t({ message: "A circle this village already has", context: "structure review, a circle's line: a live circle that new roles would join" }), purpose: null, seats, problem: null });
  }
  if (unplaced.length) groups.push({ key: "unplaced", circleKey: null, name: t({ message: "Not placed in a circle", context: "structure review, the group of roles the source put in no circle" }), meta: "", purpose: null, seats: unplaced, problem: null });

  // What the source said about a seat, in words, beside its aim.
  const sourceNotes = (s: PlanSeat): string[] => {
    const out: string[] = [];
    if (s.sourceStatus === "proposed") out.push(t({ message: `Proposed in ${source}`, context: "structure review, a role's note: the source calls it proposed" }));
    else if (s.sourceStatus === "vacant") out.push(t({ message: `Open role: nobody holds it in ${source}`, context: "structure review, a role's note: the source says nobody holds it" }));
    else if (s.sourceStatus === "other" && s.sourceStatusLabel) out.push(t({ message: `${source} marks it ${s.sourceStatusLabel}`, context: "structure review, a role's note: a status the page does not know, as the source wrote it" }));
    if (s.otherCircles.length) out.push(t({ message: `${source} also lists it under ${s.otherCircles.join(", ")}`, context: "structure review, a role's note: the source lists it in other circles too" }));
    if (s.circleUnresolvedAtSource) out.push(t({ message: `${source} names a circle for it that this read did not include`, context: "structure review, a role's note: its circle was not part of what was read" }));
    return out;
  };
  const archivedWhy = (a: StructurePlan["archived"][number]): string => {
    const base =
      a.reason === "archived"
        ? t({ message: `Archived in ${source}.`, context: "structure review, an archived item: the source archived it" })
        : a.circleName
          ? t({ message: `Its circle, ${a.circleName}, is archived in ${source}.`, context: "structure review, an archived item: the source archived the circle it sat in, which has a name" })
          : t({ message: `Its circle is archived in ${source}.`, context: "structure review, an archived item: the source archived the circle it sat in" });
    if (!a.liveMatch) return `${base} ${t({ message: "Not proposed.", context: "structure review, an archived item: it is not part of the change" })}`;
    return `${base} ${a.kind === "circle" ? t({ message: `This village still has a circle called ${a.liveMatch}, and it stays as it is.`, context: "structure review, an archived circle that matches a live circle" }) : t({ message: `This village still has a role called ${a.liveMatch}, and it stays as it is.`, context: "structure review, an archived role that matches a live role" })}`;
  };

  const pill = (s: PlanSeat) => {
    if (exclude.has(s.key)) return <span className={`${pillBase} text-muted-foreground border-border`}><Trans context="StructureReview, span">Left out</Trans></span>;
    if (!s.match) return <span className={`${pillBase} text-open border-current`}><Trans context="StructureReview, span">New role</Trans></span>;
    const c = conflicts[s.key];
    if (c?.choice === "update") return <span className={`${pillBase} text-notice border-current`}><Trans context="StructureReview, span">Updates live role</Trans></span>;
    if (c?.choice === "rename") return <span className={`${pillBase} text-open border-current`}><Trans context="StructureReview, span">Added as new</Trans></span>;
    return <span className={`${pillBase} text-destructive border-current`}><Trans context="StructureReview, span">Needs your call</Trans></span>;
  };

  return (
    <Layout>
      <div className="sheet-night min-h-screen bg-background text-foreground">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-5 pt-7 pb-40 grid gap-6">
          <header className="grid gap-2.5">
            <p className="text-[11px] tracking-[0.16em] uppercase text-muted-foreground font-semibold">
              <Trans context="StructureReview, p">Review · From {source} · Arrived {when(data.receivedAt)}</Trans>
            </p>
            <h1 className="font-display text-[clamp(28px,4vw,40px)] leading-tight">{data.title ?? t({ message: "A new shape for the village", context: "structure review, the page title when the source sent none" })}</h1>
            <p className="text-muted-foreground max-w-[68ch]">{summary}</p>
            {notice && <p className={`${card} px-4 py-3 text-sm text-foreground`} role="status" data-testid="notice">{notice}</p>}
            {draft && (
              <p className={`${card} px-4 py-3 text-sm flex flex-wrap gap-3 items-center justify-between`} data-testid="draft-banner">
                <span>{draft.status === "published" ? t({ message: "Part of this arrival is already in a draft, and it is live.", context: "structure review, banner: part of the arrival is in a draft that is live" }) : t({ message: "Part of this arrival is already in a draft, waiting to publish.", context: "structure review, banner: part of the arrival is in a draft that waits to publish" })}</span>
                <button type="button" onClick={() => setMode("draft")} className={choiceClass(false)}>
                  <Trans context="StructureReview, button">Open your draft
                </Trans></button>
              </p>
            )}
            {plan.notes.length > 0 && (
              <p className="text-sm text-muted-foreground">
                <Trans context="StructureReview, p">{nNotes(plan.notes.length)} in this arrival change no structure and stay in the{" "}
                <Link href="/governance/work" className="underline">review queue</Link>.
              </Trans></p>
            )}
          </header>

          <div className={`${card} flex flex-wrap`} role="list" aria-label={t({ message: "What this change does", context: "StructureReview, aria-label" })}>
            {[
              { n: counts.newCircles, label: t({ message: "New circles", context: "structure review, the count of circles that would be new" }), tone: "text-open" },
              { n: counts.newSeats, label: t({ message: "New roles", context: "structure review, the count of roles that would be new" }), tone: "text-open" },
              { n: counts.matched, label: t({ message: "Match live roles", context: "structure review, the count of roles named like a live role" }), tone: "text-notice" },
              { n: counts.retiringCircles, label: t({ message: "Old circles retiring", context: "structure review, the count of old circles that would retire" }), tone: "text-muted-foreground" },
              { n: counts.unsettled, label: t({ message: "Need your call", context: "structure review, the count of roles waiting for a choice" }), tone: "text-destructive" },
            ].map((s, i) => (
              <div key={s.label} role="listitem" className={`flex-[1_1_130px] px-4 py-3.5 grid gap-0.5 ${i ? "border-l border-border" : ""}`}>
                <b className={`font-display font-normal text-[32px] leading-none tabular-nums ${s.tone}`} data-testid={`count-${s.label}`}>
                  {s.n}
                </b>
                <span className="text-[11px] tracking-[0.12em] uppercase text-muted-foreground font-semibold">{s.label}</span>
              </div>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-start">
            <section className={`${card} p-4 grid gap-3 order-2 lg:order-1 lg:sticky lg:top-3`} aria-labelledby="h-map">
              <h2 id="h-map" className="sr-only"><Trans context="StructureReview, h2">The circle map</Trans></h2>
              <div className="flex flex-wrap justify-between gap-2.5 items-center">
                <div className="inline-flex flex-wrap gap-0.5 rounded-full border border-border p-[3px]" role="group" aria-label={t({ message: "Map view", context: "StructureReview, aria-label" })}>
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
                <label className="flex gap-2 items-center text-[13px] text-muted-foreground min-h-[40px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={retire}
                    onChange={(e) => setRetire(e.target.checked)}
                    className="w-[18px] h-[18px] accent-[var(--color-notice)]"
                  />
                  <Trans context="structure review, checkbox: retire the old chart in the same change">Retire the old chart in the same change</Trans>
                </label>
              </div>
              {asList ? (
                <StructureMapList model={model} onSeat={jump} />
              ) : (
                <StructureMap model={model} caption={caption} highlight={highlight} onSeat={jump} />
              )}
              <div className="flex flex-wrap gap-3.5 text-xs text-muted-foreground items-center">
                <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3 h-3 rounded-full bg-open" aria-hidden="true" /><Trans context="structure review, map legend: a new item">New</Trans></span>
                <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3 h-3 rounded-full bg-notice" aria-hidden="true" /><Trans context="structure review, map legend: an item that takes over a live role">Takes over a live role</Trans></span>
                <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3 h-3 rounded-full border border-dashed border-muted-foreground" aria-hidden="true" /><Trans context="structure review, map legend: an item that retires">Retiring</Trans></span>
                <span className="inline-flex items-center gap-1.5"><i className="inline-block w-3 h-3 rounded-full bg-muted-foreground" aria-hidden="true" /><Trans context="structure review, map legend: an item that stays as it is">Stays as it is</Trans></span>
                <button type="button" onClick={() => setAsList((v) => !v)} className="ml-auto underline underline-offset-2 min-h-[32px]">
                  {asList ? t({ message: "Show the map", context: "structure review, the button that goes back from the list to the map" }) : t({ message: "Show the map as a list", context: "structure review, the button that shows the map as a list" })}
                </button>
              </div>
              {retire && decided.retire.carryFirst.length > 0 && (
                <div className="text-sm grid gap-1" data-testid="carry-first">
                  <p className="font-semibold"><Trans context="StructureReview, p">Carry people first</Trans></p>
                  <p className="text-muted-foreground">
                    <Trans context="StructureReview, p">These old roles have people in them, so they stay until each person has a role in the new chart.
                  </Trans></p>
                  <ul className="list-disc pl-5 text-muted-foreground">
                    {decided.retire.carryFirst.map((s) => (
                      <li key={s.id}>
                        <Trans context="StructureReview, li">{s.name} in {circleName(s.circleId)}, {nPeople(s.holders)}</Trans>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <div className="grid gap-6 order-1 lg:order-2">
              <section className="grid gap-2.5" aria-labelledby="h-conf">
                <div className="flex flex-wrap justify-between items-baseline gap-2.5">
                  <h2 id="h-conf" className="font-display text-[22px]">
                    {t({ message: plural(matchedIn.length, { 0: "No roles already exist", one: "One role already exists", other: "# roles already exist" }), context: "structure review, heading: how many of the source's roles the village already has" })}
                  </h2>
                  <span className="text-[11px] tracking-[0.16em] uppercase text-muted-foreground font-semibold" data-testid="to-settle">
                    {counts.unsettled ? t({ message: `${counts.unsettled} to settle`, context: "structure review, how many roles still wait for a choice" }) : t({ message: "All settled", context: "structure review, every role has a choice" })}
                  </span>
                </div>
                {matchedIn.length > 0 && (
                  <p className="text-muted-foreground">
                    <Trans context="StructureReview, p">{source} names {nRoles(matchedIn.length)} this village already has. Choose what each one does before this can be accepted.
                  </Trans></p>
                )}
                <div className="grid gap-2.5">
                  {matchedIn.map((s) => {
                    const live = s.match!;
                    const choice = conflicts[s.key];
                    const otherTakes = plan.seats.some(
                      (o) => o.key !== s.key && o.match?.seatId === live.seatId && !exclude.has(o.key) && conflicts[o.key]?.choice === "update",
                    );
                    // Said in full, so nobody learns what a choice does by publishing it.
                    // "Update" writes every field the source sent onto the live role,
                    // its name included (UPDATE_FIELDS, shared/structurePlan.ts).
                    const liveName = live.name;
                    const theirName = s.name;
                    const theirCircle = circleName(s.circleId);
                    const renamed = theirName.trim() !== "" && theirName !== liveName;
                    const moves = !!s.circleId && s.circleId !== live.circleId;
                    const holdersWords = live.holders ? t({ message: plural(live.holders, { one: "# person holds it", other: "# people hold it" }), context: "structure review, a live role: how many people hold it" }) : t({ message: "nobody holds it", context: "structure review, a live role: nobody holds it" });
                    const updateSays = [
                      renamed ? t({ message: `${liveName} is renamed ${theirName}.`, context: "a live role takes the name an outside service sent" }) : null,
                      moves
                        ? renamed
                          ? t`It moves into ${theirCircle}.`
                          : t({ message: `${liveName} moves into ${theirCircle}.`, context: "a live role moves into the circle an outside service sent" })
                        : null,
                      t`${source}'s wording replaces ours wherever ${source} sent some, and the rest stays ours.`,
                      live.holders ? t`Whoever holds it keeps it.` : t`Nobody holds it yet.`,
                    ]
                      .filter(Boolean)
                      .join(" ");
                    return (
                      <div key={s.key} className={`${card} px-4 py-3.5 grid gap-2.5 border-notice/50`} data-testid={`conflict-${s.key}`}>
                        <div className="grid grid-cols-[1fr_auto_1fr] gap-2.5 items-center text-sm">
                          <div>
                            <b>{s.name}</b>
                            <small className="block text-muted-foreground text-xs">{source} · {circleName(s.circleId)}</small>
                          </div>
                          <span className="text-notice font-display text-xl" aria-hidden="true">⟷</span>
                          <div>
                            <b>{live.name}</b>
                            <small className="block text-muted-foreground text-xs">
                              <Trans context="StructureReview, small">Live today · {circleName(live.circleId)} · {holdersWords}</Trans>
                            </small>
                          </div>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label={t({ message: `What happens to ${s.name} in ${circleName(s.circleId)}`, context: "structure review, the group of choices for a role the village already has" })}>
                          {[
                            {
                              label: t`Update our role with this`,
                              says: updateSays,
                              on: choice?.choice === "update",
                              disabled: otherTakes && choice?.choice !== "update",
                              title: otherTakes ? t`Another role with this name already updates ${liveName}` : undefined,
                              pick: () => choose(s, { choice: "update" }),
                            },
                            {
                              label: t`Add it as a second role`,
                              says: t`${liveName} stays as it is. ${source}'s role is added beside it as a new role, under a name you type.`,
                              on: choice?.choice === "rename",
                              disabled: false,
                              title: undefined,
                              pick: () => choose(s, { choice: "rename", name: choice?.choice === "rename" ? choice.name : "" }),
                            },
                            {
                              label: t({ message: "Skip for now", context: "leave an outside service's role waiting, change nothing" }),
                              says: t`Nothing changes. ${liveName} stays as it is, and ${source}'s version waits in the queue for later.`,
                              on: false,
                              disabled: false,
                              title: undefined,
                              pick: () => choose(s, "out"),
                            },
                          ].map((o, i) => (
                            <button
                              key={o.label}
                              type="button"
                              aria-pressed={o.on}
                              aria-label={o.label}
                              aria-describedby={`opt-${s.key}-${i}`}
                              disabled={o.disabled}
                              title={o.title}
                              onClick={o.pick}
                              className={`${choiceClass(o.on)} rounded-xl text-left grid gap-0.5 py-2.5`}
                            >
                              <span className="font-semibold">{o.label}</span>
                              <span id={`opt-${s.key}-${i}`} className="text-xs text-muted-foreground font-normal">{o.says}</span>
                            </button>
                          ))}
                        </div>
                        {choice?.choice === "rename" && (
                          <label className="grid gap-1 text-sm">
                            <span><Trans context="StructureReview, span">A name of its own. A second role with the same name stays blocked.</Trans></span>
                            <MicInput
                              type="text"
                              value={choice.name}
                              maxLength={120}
                              onChange={(e) => choose(s, { choice: "rename", name: e.target.value })}
                              placeholder={`${s.name}, ${circleName(s.circleId)}`}
                              className="rounded-lg border border-border bg-background px-3 py-2 min-h-[44px]"
                            />
                          </label>
                        )}
                        <p className="text-[13px] text-muted-foreground">
                          {choice?.choice === "update"
                            ? t`When this is published: ${updateSays}`
                            : choice?.choice === "rename"
                              ? t`When this is published, a new role sits beside ${liveName}, under the name you type.`
                              : t`Pick one. Nothing is decided for you.`}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="grid gap-2.5" aria-labelledby="h-chg">
                <div className="flex flex-wrap justify-between items-baseline gap-2.5">
                  <h2 id="h-chg" className="font-display text-[22px]"><Trans context="StructureReview, h2">Everything in this change</Trans></h2>
                  <button
                    type="button"
                    className={choiceClass(false)}
                    onClick={() => setExclude(allOut ? new Set() : new Set(allKeys))}
                  >
                    {allOut ? t({ message: "Keep all", context: "structure review, the button that puts everything back in the change" }) : t({ message: "Leave all out", context: "structure review, the button that leaves everything out of the change" })}
                  </button>
                </div>
                <div className={card}>
                  {groups.map((g) => {
                    const c = g.circleKey ? plan.circles.find((x) => x.key === g.circleKey) : null;
                    return (
                      <div key={g.key} className="pt-1.5">
                        <div className="flex gap-2.5 items-start px-4 py-3 border-b border-border">
                          {c ? (
                            <input
                              type="checkbox"
                              checked={!exclude.has(c.key)}
                              onChange={(e) => toggle(c.key, e.target.checked)}
                              aria-label={t({ message: `Include the circle ${g.name}`, context: "structure review, checkbox: keep this circle in the change" })}
                              className="w-[18px] h-[18px] mt-1 accent-[var(--color-notice)]"
                            />
                          ) : (
                            <span className="w-[18px]" aria-hidden="true" />
                          )}
                          <span className={`w-3 h-3 rounded-full flex-none mt-1.5 ${c?.status === "new" ? "bg-open" : "bg-muted-foreground"}`} aria-hidden="true" />
                          <div className="min-w-0">
                            <h3 className="font-display text-[17px]">{g.name}</h3>
                            <p className="text-xs text-muted-foreground">
                              {[g.meta, nRoles(g.seats.length)].filter(Boolean).join(" · ")}
                            </p>
                            {g.purpose && <p className="text-xs text-muted-foreground mt-0.5">{g.purpose}</p>}
                            {c?.sourceStatus === "proposed" && (
                              <p className="text-xs text-notice mt-0.5"><Trans context="StructureReview, p">Proposed in {source}</Trans></p>
                            )}
                            {g.problem && <p className="text-xs text-destructive mt-0.5"><Trans context="StructureReview, p">{g.problem}. Leave it out to go ahead.</Trans></p>}
                            {c && (
                              <details className="text-xs text-muted-foreground mt-1">
                                <summary className="cursor-pointer min-h-[24px]"><Trans context="StructureReview, summary">What {source} sent</Trans></summary>
                                <pre className="whitespace-pre-wrap break-words bg-background rounded-lg p-2 mt-1.5 text-[11px]">
                                  {JSON.stringify(c.sent, null, 1)}
                                </pre>
                              </details>
                            )}
                          </div>
                        </div>
                        {g.seats.length === 0 && (
                          <p className="px-4 py-3 text-[13px] text-muted-foreground border-b border-border">
                            <Trans context="StructureReview, p">No roles in this circle yet. It arrives empty.
                          </Trans></p>
                        )}
                        {g.seats.map((s) => (
                          <div
                            key={s.key}
                            id={`row-${s.key}`}
                            onMouseEnter={() => setHighlight(s.key)}
                            className={`grid grid-cols-[auto_minmax(0,1fr)_auto] gap-3 items-start px-4 py-3 border-b border-border last:border-b-0 ${
                              highlight === s.key ? "bg-muted" : ""
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={!exclude.has(s.key)}
                              onChange={(e) => toggle(s.key, e.target.checked)}
                              aria-label={t({ message: `Include ${s.name}`, context: "structure review, checkbox: keep this role in the change" })}
                              className="w-[18px] h-[18px] mt-1 accent-[var(--color-notice)]"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold">
                                {conflicts[s.key]?.choice === "rename" && (conflicts[s.key] as { name: string }).name.trim()
                                  ? (conflicts[s.key] as { name: string }).name
                                  : s.name || t({ message: "A role with no name", context: "structure review, a role the source sent without a name" })}
                              </p>
                              {s.aim && <p className="text-[13px] text-muted-foreground">{s.aim}</p>}
                              {sourceNotes(s).map((n) => (
                                <p key={n} className="text-xs text-notice">{n}</p>
                              ))}
                              {s.sourcePay &&
                                sourcePayWords(s.sourcePay, source).map((n) => (
                                  <p key={n} className="text-xs text-muted-foreground">{n}</p>
                                ))}
                              {s.circleProblem && <p className="text-[13px] text-destructive">{s.circleProblem}</p>}
                              {s.problem && <p className="text-[13px] text-destructive">{s.problem}</p>}
                              {s.match && !settledOrOut(s) && (
                                <p className="text-[13px] text-muted-foreground"><Trans context="StructureReview, p">Settle it above.</Trans></p>
                              )}
                              {/* A move lists the live words it changes; a new role, or one added under its own name, lists what it writes. */}
                              {(!s.match || conflicts[s.key]?.choice === "update" || conflicts[s.key]?.choice === "rename") && (
                                <RoleFieldChanges
                                  payload={s.payload}
                                  match={conflicts[s.key]?.choice === "update" ? s.match : null}
                                  liveSeats={plan.live.seats}
                                />
                              )}
                              <details className="text-xs text-muted-foreground mt-1">
                                <summary className="cursor-pointer min-h-[24px]"><Trans context="StructureReview, summary">What {source} sent</Trans></summary>
                                <pre className="whitespace-pre-wrap break-words bg-background rounded-lg p-2 mt-1.5 text-[11px]">
                                  {JSON.stringify(s.sent, null, 1)}
                                </pre>
                              </details>
                            </div>
                            {pill(s)}
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
                {newSeatsCount === 0 && plan.seats.length === 0 && (
                  <p className="text-sm text-muted-foreground"><Trans context="StructureReview, p">This arrival carries circles and no roles.</Trans></p>
                )}
              </section>

              {(plan.archived ?? []).length > 0 && (
                <section className="grid gap-2" aria-labelledby="h-arch" data-testid="archived-at-source">
                  <details className={`${card} px-4 py-3`}>
                    <summary className="cursor-pointer min-h-[24px] text-sm text-muted-foreground">
                      <span id="h-arch"><Trans context="StructureReview, span">Archived in {source}</Trans></span> ·{" "}
                      {nCircles(plan.archived.filter((a) => a.kind === "circle").length)},{" "}
                      {nRoles(plan.archived.filter((a) => a.kind === "seat").length)}. <Trans context="structure review, archived items: they are left out of the change">Left out of this change.</Trans>
                    </summary>
                    <ul className="grid gap-2 mt-2">
                      {plan.archived.map((a) => (
                        <li key={a.key} className="text-[13px]">
                          <span className="font-semibold">{a.name || (a.kind === "circle" ? t({ message: "A circle with no name", context: "structure review, a circle the source sent without a name" }) : t({ message: "A role with no name", context: "structure review, a role the source sent without a name" }))}</span>
                          <span className="text-muted-foreground"> · {a.kind === "circle" ? t({ message: "Circle", context: "structure review, an archived item is a circle" }) : t({ message: "Role", context: "structure review, an archived item is a role" })} · {archivedWhy(a)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                </section>
              )}

              <StructureSteps
                stage="review"
                source={source}
                action={
                  <div className="flex flex-wrap gap-2.5 items-center">
                    <button
                      type="button"
                      disabled={!canAccept}
                      onClick={() => void post(false)}
                      className="rounded-full border border-notice bg-notice text-background px-4 py-2.5 min-h-[44px] font-semibold text-sm disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {busy === "accept" ? t({ message: "Accepting", context: "structure review, the accept button while it works" }) : t({ message: "Accept into a draft", context: "structure review, the accept button" })}
                    </button>
                    {!canAccept && !done && (
                      <span className="text-[13px] text-muted-foreground">
                        {counts.unsettled ? t({ message: "Settle each role that already exists first.", context: "structure review, why the accept button is off: roles still wait for a choice" }) : decided.problems[0] ?? ""}
                      </span>
                    )}
                  </div>
                }
              />

              {preview && (
                <section className={`${card} p-4 grid gap-2`} aria-labelledby="h-preview" data-testid="draft-preview">
                  <h2 id="h-preview" className="font-display text-[22px]"><Trans context="StructureReview, h2">The draft, as it would read</Trans></h2>
                  <p className="text-sm text-muted-foreground">
                    {preview.blocked
                      ? t({ message: plural(preview.blocked, { one: "# line is blocked. Each one says why.", other: "# lines are blocked. Each one says why." }), context: "structure review, the preview: some lines are blocked" })
                      : t({ message: "Nothing is blocked. Nothing was written: this is a preview.", context: "structure review, the preview: nothing is blocked" })}
                  </p>
                  <ul className="text-sm grid gap-1">
                    {preview.lines.map((l, i) => (
                      <li key={i}>
                        {l.reads}
                        {l.blocked && <span className="block text-destructive">{l.blocked}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {done && (
                <section className={`${card} p-4 grid gap-2`} aria-labelledby="h-done" data-testid="accepted">
                  <h2 id="h-done" className="font-display text-[22px]"><Trans context="StructureReview, h2">Accepted into a draft</Trans></h2>
                  <p className="text-sm text-muted-foreground">
                    <Trans context="StructureReview, p">It is not live yet. The draft publishes as one change, and it can be withdrawn from the review queue until then.</Trans>
                    {done.leftInQueue > 0 ? " " + t({ message: plural(done.leftInQueue, { one: "# proposal stays in the queue.", other: "# proposals stay in the queue." }), context: "structure review, after accepting: how many proposals stay in the queue" }) : ""}
                  </p>
                  {done.blockedLines.length > 0 && (
                    <ul className="text-sm grid gap-1">
                      {done.blockedLines.map((l, i) => (
                        <li key={i}>
                          {l.reads}
                          <span className="block text-destructive">{l.blocked}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Link href="/governance/work" className="underline"><Trans context="StructureReview, Link">Back to the review queue</Trans></Link>
                </section>
              )}
            </div>
          </div>
        </div>

        {/* Above the phone tab bar (--tabbar-h is 0 from md up), and it asks the
            shortcuts button to step out: this bar owns the bottom-right corner
            and its primary action sits there. */}
        <div data-hides-fab data-testid="action-bar" className="fixed inset-x-0 bottom-[var(--tabbar-h)] z-40 border-t border-border bg-background/95 backdrop-blur px-4 sm:px-5 pt-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))]">
          <div className="max-w-[1180px] mx-auto flex flex-wrap gap-3 items-center justify-between">
            <p className="text-sm" role="status" data-testid="bar-status">
              {done ? (
                <b className="text-open"><Trans context="StructureReview, b">Accepted into a draft</Trans></b>
              ) : counts.unsettled ? (
                <>
                  <b className="text-destructive">{t({ message: plural(counts.unsettled, { one: "# role needs your call", other: "# roles need your call" }), context: "structure review, the bottom bar: roles that wait for a choice" })}</b>
                  <span className="text-muted-foreground"> · {t({ message: plural(counts.kept, { one: "# change kept", other: "# changes kept" }), context: "structure review, the bottom bar: how many changes are kept" })}</span>
                </>
              ) : decided.problems.length ? (
                <b className="text-destructive">{decided.problems[0]}</b>
              ) : (
                <>
                  <b className="text-open"><Trans context="StructureReview, b">Ready</Trans></b>
                  <span className="text-muted-foreground">
                    {" "}· {t({ message: plural(counts.kept, { one: "# change in one draft", other: "# changes in one draft" }), context: "structure review, the bottom bar: how many changes the draft holds" })}
                    {retire && counts.retiringCircles ? " · " + t({ message: plural(counts.retiringCircles, { one: "retires # old circle", other: "retires # old circles" }), context: "structure review, the bottom bar: how many old circles the draft retires" }) : ""}
                  </span>
                </>
              )}
            </p>
            <div className="flex flex-wrap gap-2.5 items-center">
              {failure && <span className="text-sm text-destructive" role="alert">{failure}</span>}
              <button
                type="button"
                disabled={!canAccept}
                onClick={() => void post(true)}
                className="rounded-full border border-border bg-muted px-3.5 sm:px-[18px] py-2.5 min-h-[44px] font-semibold text-sm disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {busy === "preview" ? t({ message: "Previewing", context: "structure review, the preview button while it works" }) : t({ message: "Preview as a draft", context: "structure review, the preview button" })}
              </button>
              <button
                type="button"
                disabled={!canAccept}
                onClick={() => void post(false)}
                className="rounded-full border border-notice bg-notice text-background px-3.5 sm:px-[18px] py-2.5 min-h-[44px] font-semibold text-sm disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {busy === "accept" ? t({ message: "Accepting", context: "structure review, the accept button while it works" }) : t({ message: "Accept into a draft", context: "structure review, the accept button" })}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}

function choiceClass(on: boolean): string {
  return `rounded-full border px-3.5 py-2 min-h-[40px] text-[13px] font-medium bg-muted disabled:opacity-45 disabled:cursor-not-allowed ${
    on ? "border-notice text-notice" : "border-border text-foreground"
  }`;
}

// THE ADMIN GARDEN: a person in the garden opens this page inside its place; everybody else gets the page itself
// (client/src/lib/gardenGate.ts; shared/gardenOutsideGate.ts says why every gardened page ends this way).
export default gardenGate(StructureReview);
