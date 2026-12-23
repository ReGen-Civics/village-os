/**
 * LOOK AND NAMES (the Library's `look` view): how the village looks and what it calls things, one panel at a time.
 *
 *   no part   the list: every part by its name and one line on what it changes
 *   a part    that panel alone (SetupWizard.tsx, `LookPanels`), so a link lands on the one thing it names
 *
 * Until now these panels were drawn only by the setup journey, on two of the road's stones, so changing a menu word
 * after launch meant walking the road to launch. The road still draws them; this is where they live from day to day.
 *
 * A PANEL THAT HAS NOT ARRIVED IS NEVER A BLANK PAGE. Each panel draws nothing until its own read answers, and nothing at
 * all when it fails, so the line under it says "Opening." while the space is empty, and offers a retry once it has
 * been empty too long. library.css hides that line the moment the panel draws.
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { BTN_SECONDARY, H2, LABEL, LEDE, NOTE } from "@/components/journey/look";
import { LOOK_GROUPS, type LookGroup, type LookPart } from "./place";
import type { LibraryWords } from "./libraryWords";

// The setup journey's own panels, which live in Admin's chunk: fetched only when a part opens (./../SetupWizard.tsx).
const LookPanels = lazy(() => import("@/components/admin/SetupWizard").then((m) => ({ default: m.LookPanels })));

/** How long a part may stay empty before the page says it did not load. */
export const LOOK_WAIT_MS = 12_000;

export function LookPlace({ part, token, words, onOpenTab, onOpenPart }: { part: LookPart | null; token: string; words: LibraryWords; onOpenTab: (tab: string) => void; onOpenPart: (part: LookPart) => void }) {
  if (part) return <Part key={part} part={part} token={token} words={words} onOpenTab={onOpenTab} />;
  const w = words.look;
  return (
    <div className="library-page" data-library-view="look">
      <h3 className={H2}>{w.heading}</h3>
      <p className={LEDE}>{w.lede}</p>
      {(Object.keys(LOOK_GROUPS) as LookGroup[]).map((group) => (
        <section key={group} aria-labelledby={`library-look-${group}`} className="library-results">
          <h4 id={`library-look-${group}`} className={LABEL}>{w.groups[group]}</h4>
          <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
            {LOOK_GROUPS[group].map((key) => (
              <li key={key}>
                <button type="button" className="library-result h-full" data-look-door={key} onClick={() => onOpenPart(key)}>
                  <span className="font-semibold">{w.parts[key].name}</span>
                  <span className="library-result-where">{w.parts[key].line}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Part({ part, token, words, onOpenTab }: { part: LookPart; token: string; words: LibraryWords; onOpenTab: (tab: string) => void }) {
  const [tries, setTries] = useState(0);
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    const timer = window.setTimeout(() => setLate(true), LOOK_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [tries]);
  const w = words.look;
  return (
    <div className="library-page" data-library-view="look" data-look-part={part}>
      {/* The panels paint with Admin's light grey classes: this pair of scopes moves them onto the night's tokens, as the
          road does for the same panels (client/src/components/road/StoneControls.tsx). */}
      <div className="admin-root sheet-night min-w-0">
        <div className="garden library-look-panel min-w-0 rounded-2xl">
          <Suspense fallback={null}>
            <LookPanels key={tries} part={part} token={token} onOpenTab={onOpenTab} />
          </Suspense>
        </div>
        <div className="library-look-wait">
          {late ? (
            <div role="alert" className="library-alert">
              <p>{w.failed(w.parts[part].name)}</p>
              <button type="button" className={BTN_SECONDARY} onClick={() => setTries((n) => n + 1)}>
                {words.page.retry}
              </button>
            </div>
          ) : (
            <p className={NOTE} role="status">{w.opening}</p>
          )}
        </div>
      </div>
    </div>
  );
}
