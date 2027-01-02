/**
 * THE LIBRARY'S OWN PAGES (design LIBRARY.md 2.3 to 2.5, build steps 1 and 3).
 *
 *   words   The village's words: what Find words found (typed in the rail), each result opening as its card in place,
 *           then the six shelves, each a door to the room that saves those things today.
 *   look    Look and names: the look, the menu, the notices, the sounds, the characters, one panel at a time (LookPlace.tsx).
 *   word    One piece of words by its address (`&page=home&section=hero&field=headline`, `&list=<key>&row=<n>` for a
 *           list cell): the same card, for a link from anywhere.
 *
 * Every read is the person's own, through Admin's existing routes (libraryReads.ts). A shelf is a door to a room,
 * unchanged in what it saves; nothing is drawn twice on one screen.
 */
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { BTN_SECONDARY, CARD, H2, HINT, LEDE, LINK, NOTE } from "@/components/journey/look";
import { usePageVars } from "@/hooks/usePageContent";
import type { PageSpec, PageVars } from "@shared/pageContent/types";
import { fillVars } from "@shared/pageContent/resolve";
import { setFindLine, useFindLine } from "./findStore";
import { useLibraryReads, type LibraryReads } from "./libraryReads";
import { useLibraryWords, type LibraryWords } from "./libraryWords";
import { buildPageIndex, entryId, ownCount, storedPage, type WordEntry } from "@/lib/pageWords/wordIndex";
import { findWords, onlyPhrase } from "./wordMatch";
import WordCard from "./WordCard";
import { LibraryFrame } from "./frame";
import { LookPlace } from "./LookPlace";
import { LOOK_GROUPS, lookPart, type LookPart } from "./place";

export interface LibraryPlaceProps {
  view: string;
  params: Readonly<Record<string, string>>;
  token: string;
  onOpenTab: (tab: string) => void;
  onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void;
}

/** Open an address inside Admin, through Admin's own back-and-forward handling (it asks first over unsaved edits). */
export function openAdminAddress(search: string): void {
  window.history.pushState({}, "", `/admin${search}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/** The shelves, in the design's order (2.3): words before documents, the guide's brief beside the words. */
export const SHELVES = ["words", "languages", "documents", "pictures", "brief", "files"] as const;
export type ShelfKey = (typeof SHELVES)[number];
export const shelfAnchor = (key: ShelfKey) => `library-shelf-${key}`;

/** Which rooms each shelf opens: today's tabs, unchanged in what they save. */
export const SHELF_ROOMS: Record<ShelfKey, readonly string[]> = {
  words: ["pages", "paths-stages", "team", "faqs", "work-with-us", "investor-summary", "menu-use"],
  languages: [],
  documents: ["covenant", "confidentiality", "legal", "money", "training-modules"],
  pictures: [],
  brief: ["brain"],
  files: ["investor-vault", "uploaded-files"],
};

/** Which parts of Look and names each shelf opens, straight onto the panel. */
export const SHELF_PARTS: Partial<Record<ShelfKey, readonly LookPart[]>> = { words: LOOK_GROUPS.names, pictures: LOOK_GROUPS.look };

export default function LibraryPlace({ view, params, token, onOpenTab, onOpenView }: LibraryPlaceProps) {
  const words = useLibraryWords();
  const reads = useLibraryReads(token);
  const vars = usePageVars() ?? {};
  const openPart = (part: LookPart) => onOpenView("look", { part });
  return (
    <LibraryFrame>
      {view === "look" ? (
        <LookPlace part={lookPart(params.part)} token={token} words={words} onOpenTab={onOpenTab} onOpenPart={openPart} />
      ) : view === "word" ? (
        <OneWord params={params} reads={reads} vars={vars} token={token} words={words} onOpenView={onOpenView} />
      ) : (
        <Words params={params} reads={reads} vars={vars} token={token} words={words} onOpenTab={onOpenTab} onOpenPart={openPart} />
      )}
    </LibraryFrame>
  );
}

function useIndex(reads: LibraryReads) {
  const body = reads.content.phase === "ready" ? reads.content.body : null;
  const index = useMemo(() => (body ? buildPageIndex(reads.specs, body) : []), [body, reads.specs]);
  const specOf = useMemo(() => new Map(reads.specs.map((s) => [s.id, s] as const)), [reads.specs]);
  return { body, index, specOf };
}

/** Loading, refused or failed: said in the voice sheet's kinds (2.15), with one retry. */
function ReadState({ reads, words }: { reads: LibraryReads; words: LibraryWords }) {
  const w = words.page;
  if (reads.content.phase === "loading") return <p className={NOTE} role="status">{w.loading}</p>;
  if (reads.content.phase === "failed") {
    const refused = reads.content.status === 401 || reads.content.status === 403;
    return (
      <div role="alert" className="library-alert">
        <p>{refused ? w.refused : w.failed}</p>
        {refused ? null : (
          <button type="button" className={BTN_SECONDARY} onClick={reads.reload}>
            {w.retry}
          </button>
        )}
      </div>
    );
  }
  return null;
}

function firstLine(text: string, vars: PageVars): string {
  const filled = fillVars(text, vars).replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  return filled.length > 140 ? `${filled.slice(0, 139)}…` : filled;
}

function Words({ params, reads, vars, token, words, onOpenTab, onOpenPart }: { params: Readonly<Record<string, string>>; reads: LibraryReads; vars: PageVars; token: string; words: LibraryWords; onOpenTab: (tab: string) => void; onOpenPart: (part: LookPart) => void }) {
  // An address that carries a line (`&q=`) arrives with it typed.
  useEffect(() => {
    if (params.q) setFindLine(params.q);
  }, [params.q]);
  const typed = useFindLine();
  const query = useDeferredValue(typed.trim());
  const { body, index, specOf } = useIndex(reads);
  const found = useMemo(() => (query ? findWords(index, query, vars) : []), [index, query, vars]);
  const [open, setOpen] = useState<string | null>(null);
  // One exact match opens at once as its card, decided when a line is typed (or the words first arrive); a new line
  // closes what the last one opened. A save does not: the card stays open, with its Put back, after its words change.
  const loaded = !!body;
  useEffect(() => {
    const only = onlyPhrase(found);
    setOpen(only ? only.entry.id : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, loaded]);
  // The open card stays in the list even when its new words no longer hold the typed line.
  const matches = useMemo(() => {
    if (!open || found.some((m) => m.entry.id === open)) return found;
    const entry = index.find((e) => e.id === open);
    return entry ? [{ entry, score: 0, phrase: false }, ...found] : found;
  }, [found, open, index]);
  const w = words.find;

  return (
    <div className="library-page" data-library-view="words">
      <h3 className={H2}>{words.page.heading}</h3>
      <p className={LEDE}>{words.page.lede}</p>
      <ReadState reads={reads} words={words} />

      {query && body ? (
        <section aria-label={w.label} className="library-results" data-library-results="">
          <p className={NOTE} role="status">
            {found.length ? w.results(found.length, query) : w.nothing(query)}
          </p>
          <p className={HINT}>{w.scope}</p>
          {reads.keptFailed ? <p className={HINT}>{w.notSearched(w.investorPage)}</p> : null}
          {matches.length ? (
            <ol className="library-list">
              {matches.map(({ entry }) => {
                const spec = specOf.get(entry.at.pageId);
                const here = open === entry.id;
                return (
                  <li key={entry.id} data-library-result={entry.id}>
                    {here && spec ? (
                      <>
                        <WordCard entry={entry} spec={spec} stored={storedPage(body, spec)} vars={vars} token={token} words={words} onSaved={reads.saved} onReload={reads.reload} />
                        <button type="button" className={BTN_SECONDARY} onClick={() => setOpen(null)}>
                          {w.close}
                        </button>
                      </>
                    ) : (
                      <button type="button" className="library-result" onClick={() => setOpen(entry.id)} aria-label={`${w.open}: ${entry.pageLabel}, ${entry.field.label}`}>
                        <span className="library-result-where">
                          {entry.pageLabel} · {entry.sectionLabel} · {entry.rowLabel ? `${entry.rowLabel} · ` : ""}
                          {entry.field.label}
                        </span>
                        <span className="library-result-words">{firstLine(entry.now, vars)}</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : null}
        </section>
      ) : null}

      <Shelves words={words} index={index} ready={!!body} onOpenTab={onOpenTab} onOpenPart={onOpenPart} />
    </div>
  );
}

function Doors({ rooms, parts, words, onOpenTab, onOpenPart }: { rooms: readonly string[]; parts: readonly LookPart[]; words: LibraryWords; onOpenTab: (tab: string) => void; onOpenPart: (part: LookPart) => void }) {
  return (
    <div className="library-doors">
      {rooms.map((tab) => (
        <button key={tab} type="button" className={BTN_SECONDARY} data-library-door={tab} onClick={() => onOpenTab(tab)}>
          {words.rooms[tab] ?? tab}
        </button>
      ))}
      {parts.map((part) => (
        <button key={part} type="button" className={BTN_SECONDARY} data-library-door={`look.${part}`} onClick={() => onOpenPart(part)}>
          {words.look.parts[part].name}
        </button>
      ))}
    </div>
  );
}

function Shelves({ words, index, ready, onOpenTab, onOpenPart }: { words: LibraryWords; index: readonly WordEntry[]; ready: boolean; onOpenTab: (tab: string) => void; onOpenPart: (part: LookPart) => void }) {
  const s = words.shelves;
  const card = (key: ShelfKey, name: string, line: string, extra: ReactNode = null) => (
    <section key={key} id={shelfAnchor(key)} className={`${CARD} library-shelf`} aria-labelledby={`${shelfAnchor(key)}-h`} data-library-shelf={key}>
      <h3 id={`${shelfAnchor(key)}-h`} className={H2}>
        {name}
      </h3>
      <p className={NOTE}>{line}</p>
      {extra}
      {SHELF_ROOMS[key].length || SHELF_PARTS[key] ? <Doors rooms={SHELF_ROOMS[key]} parts={SHELF_PARTS[key] ?? []} words={words} onOpenTab={onOpenTab} onOpenPart={onOpenPart} /> : null}
    </section>
  );
  return (
    <div className="library-shelves">
      {card("words", s.words.name, s.words.line, ready ? <p className={HINT}>{s.words.fact(ownCount(index))}</p> : null)}
      {card(
        "languages",
        s.languages.name,
        s.languages.line,
        <>
          <div className="library-doors">
            <button type="button" className={BTN_SECONDARY} onClick={() => openAdminAddress("?tab=variables&variable=village.offer_locale.es")}>
              {s.languages.offer}
            </button>
            <button type="button" className={BTN_SECONDARY} onClick={() => openAdminAddress("?tab=variables&variable=village.default_locale")}>
              {s.languages.defaultLanguage}
            </button>
          </div>
          <p className={HINT}>{s.languages.adding}</p>
          <p className={HINT}>{s.languages.usted}</p>
        </>,
      )}
      {card(
        "documents",
        s.documents.name,
        s.documents.line,
        <p className="library-links">
          <a className={LINK} href="/season#aligned">
            {s.documents.aligned}
          </a>
          <a className={LINK} href="/governance">
            {s.documents.conflict}
          </a>
        </p>,
      )}
      {card("pictures", s.pictures.name, s.pictures.line)}
      {card("brief", s.brief.name, s.brief.line)}
      {card("files", s.files.name, s.files.line)}
    </div>
  );
}

/** The address's piece of words, as an entry id. */
export function idFromParams(p: Readonly<Record<string, string>>): string | null {
  if (!p.page || !p.section || !p.field) return null;
  const row = p.row !== undefined ? Number(p.row) : NaN;
  return entryId({ pageId: p.page, sectionId: p.section, key: p.field, ...(p.list && Number.isInteger(row) && row >= 0 ? { list: { key: p.list, index: row } } : {}) });
}

/** The address of one piece of words, for a door from anywhere. */
export function wordParams(e: WordEntry): Record<string, string> {
  return { page: e.at.pageId, section: e.at.sectionId, field: e.at.key, ...(e.at.list ? { list: e.at.list.key, row: String(e.at.list.index) } : {}) };
}

function OneWord({ params, reads, vars, token, words, onOpenView }: { params: Readonly<Record<string, string>>; reads: LibraryReads; vars: PageVars; token: string; words: LibraryWords; onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const { body, index, specOf } = useIndex(reads);
  const id = idFromParams(params);
  const entry = id ? index.find((e) => e.id === id) : undefined;
  const spec: PageSpec | undefined = entry ? specOf.get(entry.at.pageId) : undefined;
  return (
    <div className="library-page" data-library-view="word">
      <ReadState reads={reads} words={words} />
      {body && entry && spec ? (
        <WordCard entry={entry} spec={spec} stored={storedPage(body, spec)} vars={vars} token={token} words={words} onSaved={reads.saved} onReload={reads.reload} />
      ) : body ? (
        <p className={NOTE} role="status">
          {words.find.nothing(params.field ?? "")}
        </p>
      ) : null}
      <button type="button" className={BTN_SECONDARY} onClick={() => onOpenView("words")}>
        {words.page.heading}
      </button>
    </div>
  );
}

