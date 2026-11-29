/**
 * WHAT THE LIBRARY HANDS THE SHELL (gardenMount/placeKit.ts, RELEASE-1 Releases 2, 3 and 8), loaded only when the
 * Library opens, in its own chunk:
 *
 *   View   one of the Library's own pages (place.ts names them)
 *   Rail   Find words, the shelves, and what a save does (design LIBRARY.md 2.3), on every Library page, the old
 *          rooms behind "More rooms" included, so a search is never more than one typed entry away
 *
 * The Rail and the View are parts of this one module, so the line typed in the rail reaches the page through one
 * shared store (findStore.ts) with no context across the shell. No `Dock`: the Library's acts sit on each card.
 */
import { useEffect, useId, useRef } from "react";
import type { PlaceViewProps } from "@/components/admin/gardenMount/placeKit";
import { FIELD, HINT, LABEL, LINK } from "@/components/journey/look";
import LibraryPlace, { SHELVES, shelfAnchor } from "./LibraryPlace";
import { setFindLine, useFindLine } from "./findStore";
import { libraryView } from "./place";
import { useLibraryWords } from "./libraryWords";
import "./library.css";

/** One of the Library's own pages. */
export function View({ view, params, token, onOpenTab, onOpenView }: PlaceViewProps) {
  return <LibraryPlace view={libraryView(view)} params={params} token={token} onOpenTab={onOpenTab} onOpenView={onOpenView} />;
}

export interface RailProps {
  tab: string | null;
  view: string | null;
  onOpenTab: (tab: string) => void;
  onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void;
}

/** Is the key press inside something a person types in? Then "/" is theirs. */
const typingIn = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));

/** The Library's rail: Find words, the shelves as jump links, and one sentence on what a save does. */
export function Rail({ view, onOpenView }: RailProps) {
  const words = useLibraryWords();
  const typed = useFindLine();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const onWords = view === "words";

  // "/" puts the cursor in Find words (design 2.13), unless the person is already typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || typingIn(e.target)) return;
      e.preventDefault();
      field.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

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
    <div className="library-rail" data-library-rail="">
      <form role="search" onSubmit={(e) => e.preventDefault()} className="library-find">
        <label htmlFor={id} className={LABEL}>
          {words.find.label}
        </label>
        <input
          ref={field}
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
