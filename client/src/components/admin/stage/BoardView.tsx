/**
 * THE VILLAGE BOARD, INSIDE THE STAGE (design STAGE.md 2.6, step 2 of 5.3).
 *
 * The board's own body (pages/ProjectHistory.tsx `VillageBoardBody`): the same `GET /api/journey/state`, the same
 * writes, the same views. Only the frame around them is the Stage's: the night look, the parts as tiles that each
 * name their source, and plain counts in place of the page's meter (Q11, the Stage only; the old page is unchanged).
 *
 * It is drawn for a person who may read the board today, whatever the story switch says (Q1, built as a reading of the
 * founder's rule): the board's read already asks for an admin, and drawing it inside Admin makes nothing public. The
 * story line above every Stage page says what visitors see.
 */
import { useState } from "react";
import { Link } from "wouter";
import { KitTextBox } from "@/components/kit/textBox";
import MicInput from "@/components/form/MicInput";
import { BTN_SECONDARY, EYEBROW, FIELD, HINT, LINK, TILE } from "@/components/journey/look";
import { PLAN_LIMITS } from "@shared/commandCentrePlan";
import { VillageBoardBody, type BoardViewId, type VillageBoard } from "@/pages/ProjectHistory";
import type { StageWords } from "./stageWords";

/** A tile of the board: one of the body's own views, or a part the Stage draws from the body's own state. */
type TileId = BoardViewId | "documents" | "links" | "progress";

const TILE_ORDER: readonly TileId[] = ["timeline", "kanban", "decisions", "discussion", "documents", "economics", "links", "progress"];

export interface BoardViewProps {
  password: string;
  words: StageWords;
  onOpenTab?: (tab: string) => void;
}

export default function BoardView({ password, words, onOpenTab }: BoardViewProps) {
  return <VillageBoardBody token={password} TextArea={KitTextBox} arrange={(b) => <BoardFrame b={b} words={words} onOpenTab={onOpenTab} />} />;
}

function BoardFrame({ b, words, onOpenTab }: { b: VillageBoard; words: StageWords; onOpenTab?: (tab: string) => void }) {
  const w = words.board;
  const [own, setOwn] = useState<"documents" | "links" | null>(null);
  const open: TileId = own ?? b.activeView;
  const pick = (id: TileId) => {
    if (id === "progress") return onOpenTab?.("milestones");
    if (id === "documents" || id === "links") return setOwn(id);
    setOwn(null);
    b.setActiveView(id);
  };
  const facts: Record<TileId, { name: string; source: string; count?: string }> = {
    timeline: { name: w.tiles.timeline, source: w.sources.plan },
    kanban: { name: w.tiles.kanban, source: w.sources.kanban },
    decisions: { name: w.tiles.decisions, source: w.sources.decisions, count: b.loading ? undefined : w.open(b.counts.openDecisions) },
    discussion: { name: w.tiles.discussion, source: w.sources.discussion, count: w.open(b.counts.openTopics) },
    documents: { name: w.tiles.documents, source: w.sources.documents, count: b.loading ? undefined : w.links(b.resources.length) },
    economics: { name: w.tiles.economics, source: w.sources.economics },
    links: { name: w.tiles.links, source: w.sources.links },
    progress: { name: w.tiles.progress, source: w.sources.progress },
  };

  return (
    <div className="flex min-w-0 flex-col gap-4" data-stage-board="">
      <section className="flex min-w-0 flex-col gap-2 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <p className={EYEBROW}>{w.eyebrow}</p>
        <h3 className="font-display text-2xl leading-tight text-foreground">{w.name}</h3>
        {b.planDraft ? (
          <div className="flex flex-col gap-1">
            <label htmlFor="stage-plan-intro" className="text-sm font-semibold text-foreground">{w.intro}</label>
            <KitTextBox id="stage-plan-intro" value={b.planDraft.intro} maxLength={PLAN_LIMITS.intro} onChange={(e) => b.setPlanDraft({ ...b.planDraft!, intro: e.target.value })} />
            <p className={HINT}>{Array.from(b.planDraft.intro).length}/{PLAN_LIMITS.intro}</p>
          </div>
        ) : b.plan.intro ? (
          <p className="text-base leading-relaxed text-muted-foreground">{b.fill(b.plan.intro)}</p>
        ) : null}
        {/* The meter's own counts, as numbers: no bar and no percentage (Q11). */}
        {!b.loading && b.planLoaded && b.counts.tasks > 0 ? (
          <p className="text-base text-foreground" data-stage-board-count="">{w.count(b.counts.confirmed, b.counts.tasks, b.counts.delivered)}</p>
        ) : null}
        <p className={HINT}>
          <Link href="/journey-to-launch" className={LINK}>{w.road}</Link>
        </p>
      </section>

      <nav aria-label={w.tilesLabel} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {TILE_ORDER.map((id) => {
          const f = facts[id];
          const here = open === id;
          return (
            <button
              key={id}
              type="button"
              data-stage-tile={id}
              aria-current={here ? "true" : undefined}
              onClick={() => pick(id)}
              className={`${TILE} flex min-h-[44px] flex-col items-start gap-1 text-left ${here ? "border-notice" : ""}`}
            >
              <span className="text-sm font-semibold text-foreground">{f.name}</span>
              <span className="text-xs text-muted-foreground">{f.source}</span>
              {f.count ? <span className="text-xs font-semibold text-foreground">{f.count}</span> : null}
            </button>
          );
        })}
      </nav>

      {/* The board's own views paint with the old page's light classes; Admin's night look (adminNight.css) moves them
          onto the night tokens, as it does for every old tab, and the garden's scope inside keeps the night whatever the
          visitor's mode, so nothing below is a dark ink on the night ground. */}
      <div className="admin-root sheet-night min-w-0">
      <section className="garden min-w-0 rounded-2xl border border-border bg-muted p-4 sm:p-6" data-stage-tile-open={open}>
        {open === "decisions" ? (
          <p className={`${HINT} mb-4`}>
            <Link href="/governance/decisions" className={LINK}>{w.villageDecisions}</Link>
          </p>
        ) : null}
        {own === "documents" ? <Documents b={b} words={words} /> : own === "links" ? <QuickLinks b={b} /> : b.mainContent}
      </section>
      </div>
    </div>
  );
}

/** The team's working documents: the board's own list and its own save, drawn on the night look. */
function Documents({ b, words }: { b: VillageBoard; words: StageWords }) {
  const w = words.board.documents;
  if (b.loading) return <p className={HINT}>{words.story.reading}</p>;
  if (!b.editingResources) {
    return (
      <div className="flex flex-col gap-3">
        <p className={HINT}>{w.note(b.signedInAs)}</p>
        {b.resources.length === 0 ? <p className={HINT}>{w.none}</p> : (
          <ul className="flex flex-wrap gap-2">
            {b.resources.map((r, i) => (
              <li key={`doc-${i}-${r.url}`}>
                <a href={r.url} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>{r.label || r.url}</a>
              </li>
            ))}
          </ul>
        )}
        <div>
          <button
            type="button"
            className={BTN_SECONDARY}
            onClick={() => {
              b.setResourceDraft(b.resources.length > 0 ? b.resources.map((r) => ({ ...r })) : [{ label: "", url: "" }]);
              b.setEditingResources(true);
            }}
          >
            {b.resources.length > 0 ? w.edit : w.add}
          </button>
        </div>
      </div>
    );
  }
  const set = (i: number, key: "label" | "url", v: string) => b.setResourceDraft(b.resourceDraft.map((row, j) => (j === i ? { ...row, [key]: v } : row)));
  return (
    <div className="flex flex-col gap-3">
      {b.resourceDraft.map((r, i) => (
        <div key={`doc-row-${i}`} className="flex flex-col gap-2 sm:flex-row">
          <MicInput type="text" value={r.label} placeholder={w.what} aria-label={w.nameFor(i + 1)} onChange={(e) => set(i, "label", e.target.value)} className={`${FIELD} sm:w-48`} />
          <input type="url" value={r.url} placeholder={w.addressHint} aria-label={w.addressFor(i + 1)} onChange={(e) => set(i, "url", e.target.value)} className={`${FIELD} flex-1`} />
          <button type="button" className={BTN_SECONDARY} onClick={() => b.setResourceDraft(b.resourceDraft.filter((_, j) => j !== i))}>{w.remove}</button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN_SECONDARY} onClick={() => b.setResourceDraft([...b.resourceDraft, { label: "", url: "" }])}>{w.addRow}</button>
        <button type="button" className={BTN_SECONDARY} onClick={() => b.saveResources()}>{w.save}</button>
        <button type="button" className={BTN_SECONDARY} onClick={() => b.setEditingResources(false)}>{w.cancel}</button>
      </div>
    </div>
  );
}

/** The board's quick links to the public pages, kept until the founder's drop of them lands (Settled, Stage Q10). */
function QuickLinks({ b }: { b: VillageBoard }) {
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {b.quickLinks.map((l) => (
        <li key={`ql-${l.url}`}>
          <a href={l.url} target="_blank" rel="noopener noreferrer" className={`${BTN_SECONDARY} w-full`}>
            <span aria-hidden="true">{l.emoji}</span> {l.title}
          </a>
        </li>
      ))}
    </ul>
  );
}
