/**
 * WHAT THE LIBRARY HANDS THE SHELL (gardenMount/placeKit.ts, RELEASE-1 Releases 2, 3 and 8), loaded only when the
 * Library opens, in its own chunk:
 *
 *   View   one of the Library's own pages (place.ts names them)
 *   Rail   Find words, the shelves, and what a save does (design LIBRARY.md 2.3), on every Library page, the old
 *          rooms behind "More rooms" included, so a search is never more than one typed entry away. Inside one part of
 *          Look and names it is the list of parts instead, so the next part is one press
 *
 * The Rail and the View are parts of this one module, so the line typed in the rail reaches the page through one
 * shared store (findStore.ts) with no context across the shell. No `Dock`: the Library's acts sit on each card.
 */
import { useEffect, useId, useRef } from "react";
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { FIELD, HINT, LABEL, LINK } from "@/components/journey/look";
import MicInput from "@/components/form/MicInput";
import LibraryPlace, { SHELVES, shelfAnchor } from "./LibraryPlace";
import { setFindLine, useFindLine } from "./findStore";
import { libraryView, LOOK_PARTS, lookPart, type LookPart } from "./place";
import { useLibraryWords } from "./libraryWords";
import "./library.css";

/** One of the Library's own pages. */
export function View({ view, params, token, onOpenTab, onOpenView }: PlaceViewProps) {
  return <LibraryPlace view={libraryView(view)} params={params} token={token} onOpenTab={onOpenTab} onOpenView={onOpenView} />;
}

export interface RailProps {
  tab: string | null;
  view: string | null;
  params?: Readonly<Record<string, string>>;
  onOpenTab: (tab: string) => void;
  onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void;
}

/**
 * The Library's rail: Find words, the shelves as jump links, and one sentence on what a save does. The design's "/" key
 * (2.13) is not taken: Admin's Find anything already answers "/" on every page, and one key opens one thing.
 */
export function Rail(props: RailProps) {
  const part = props.view === "look" ? lookPart(props.params?.part) : null;
  return part ? <PartsRail part={part} onOpenView={props.onOpenView} /> : <FindRail {...props} />;
}

/** A part's button: the place's own row of pages, drawn the same (AdminGardenShell.tsx). */
const partButton = (here: boolean) =>
  `inline-flex min-h-[44px] w-full items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-sm font-medium ${here ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground"}`;

/** The parts of Look and names, the open one marked: a column beside the work, one sideways line above it on a phone. */
function PartsRail({ part, onOpenView }: { part: LookPart; onOpenView: RailProps["onOpenView"] }) {
  const { look } = useLibraryWords();
  const line = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const here = line.current?.querySelector<HTMLElement>("[aria-current]");
    if (line.current && here) line.current.scrollLeft = here.offsetLeft - (line.current.clientWidth - here.offsetWidth) / 2;
  }, [part]);
  return (
    <nav aria-label={look.heading} className="library-rail" data-library-parts="">
      <ul ref={line} className="library-parts relative m-0 flex list-none gap-2 overflow-x-auto p-0">
        <li>
          <button type="button" className={partButton(false)} onClick={() => onOpenView("look")}>
            <span aria-hidden="true">←</span>
            {look.all}
          </button>
        </li>
        {LOOK_PARTS.map((key) => (
          <li key={key}>
            <button type="button" className={partButton(key === part)} aria-current={key === part ? "page" : undefined} data-look-part-door={key} onClick={() => onOpenView("look", { part: key })}>
              {look.parts[key].name}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function FindRail({ view, onOpenView }: RailProps) {
  const words = useLibraryWords();
  const typed = useFindLine();
  const id = useId();
  const onWords = view === "words";

  const type = (next: string) => {
    setFindLine(next);
    // Typed on another Library page (an old room, one card): the results are on the words page.
    if (!onWords && next.trim()) onOpenView("words");
  };
  const jump = (anchor: string) => {
    if (!onWords) onOpenView("words");
    requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView({ block: "start" }));
  };

  return (
    <div className="library-rail" data-library-rail={view ?? ""}>
      <form role="search" onSubmit={(e) => e.preventDefault()} className="library-find">
        <label htmlFor={id} className={LABEL}>
          {words.find.label}
        </label>
        <MicInput
          id={id}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={typed}
          placeholder={words.find.placeholder}
          onChange={(e) => type(e.target.value)}
          className={FIELD}
          data-library-find=""
        />
      </form>
      <nav aria-label={words.find.shelves} className="library-rail-shelves">
        <p className={LABEL}>{words.find.shelves}</p>
        <ul>
          {SHELVES.map((key) => (
            <li key={key}>
              <a href={`#${shelfAnchor(key)}`} className={LINK} onClick={(e) => { e.preventDefault(); jump(shelfAnchor(key)); }}>
                {words.shelves[key].name}
              </a>
            </li>
          ))}
        </ul>
        <p className={LABEL}>{words.find.changesHeading}</p>
        <p className={HINT}>{words.find.changesLine}</p>
      </nav>
    </div>
  );
}
