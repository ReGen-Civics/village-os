/**
 * THE DIALS VIEW: every dial in the registry in one list, found by plain question and by kind, saved from one bar
 * (design GREENHOUSE.md, 2.6 and step 5 of 5.3). In the garden it is what Game Mechanics' address opens
 * (`?tab=variables`), and `&variable=<key>` opens that dial's card, owned by a module or not (D4).
 *
 * It reads `GET /api/admin/variables`, the read Game Mechanics makes, and writes through `PUT
 * /api/admin/variables/:key` (dialSave.ts). The dials no module owns, the dials a module owns and the core
 * modules' dials that had no editor anywhere are the same cards here (D2, D3).
 *
 * `useDials` is shared with the module leaf, so a module's dials there are these same cards.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { dropSent } from "@/lib/keepTyped";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { isMetaSetting } from "@shared/ballotSubjects";
import { BTN_SECONDARY, EYEBROW, H2, HINT, LEDE } from "@/components/journey/look";
import { KitTextBox } from "@/components/kit/textBox";
import { ADMIN_HEADER_ID } from "@/components/admin/AdminHelperHost";
import { cardPath, changedDials, dialsByKind, dialsByModule, findDials, flattenDials, type DialRow, type VariablesAnswer } from "./dials";
import { saveDials } from "./dialSave";
import DialCard, { dialAnchor } from "./DialCard";
import { goView, paramOf, useGreenhouseSearch } from "./greenhouseNav";
import type { GreenhouseWords } from "./greenhouseWords";
import { useNarrow } from "./useNarrow";

/**
 * Admin's own header is sticky at the top, so Find a dial sticks just under it (`--gh-header`, greenhouse.css): measured,
 * since the header's height changes with the width and the words in it.
 */
function useHeaderOffset(target: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const header = document.getElementById(ADMIN_HEADER_ID);
    const el = target.current;
    if (!header || !el) return;
    const set = () => el.style.setProperty("--gh-header", `${header.getBoundingClientRect().height}px`);
    set();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(set);
    watch.observe(header);
    return () => watch.disconnect();
  }, [target]);
}

/** The one read of every dial, its drafts and its save, for a view or a leaf. */
export function useDials(password: string) {
  const [answer, setAnswer] = useState<VariablesAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  /** The server's refusal of a dial's last save, by key: said on its card until the value is typed again. */
  const [refused, setRefused] = useState<Record<string, string>>({});
  const load = useCallback(() => {
    fetch(`${API_BASE}/admin/variables`, { headers: authHeaders(password) })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: VariablesAnswer) => {
        setAnswer(d);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [password]);
  useEffect(() => load(), [load]);
  const dials = useMemo(() => flattenDials(answer), [answer]);
  const moduleNames = useMemo(() => new Map((answer?.moduleSettings ?? []).map((m) => [m.id, m.name])), [answer]);
  const draft = useCallback((key: string, value: string) => {
    setDrafts((d) => ({ ...d, [key]: value }));
    setRefused((r) => {
      if (!(key in r)) return r;
      const { [key]: _gone, ...rest } = r;
      return rest;
    });
  }, []);
  const save = async (): Promise<SaveResult> => {
    const { result, failedKeys, refusals } = await saveDials(password, dials, drafts);
    setDrafts(dropSent(drafts, (k) => failedKeys.has(k)));
    setRefused(refusals);
    load();
    return result;
  };
  // The bar a proposal must clear before it opens for the vote, as the village set it (read, never typed).
  const supportNeeded = dials.find((d) => d.key === "governance.proposal_support_threshold")?.value ?? null;
  return { answer, dials, moduleNames, failed, load, drafts, draft, discard: () => {
      setDrafts({});
      setRefused({});
    }, save, refused, changed: changedDials(dials, drafts), token: password, supportNeeded };
}

export type DialsState = ReturnType<typeof useDials>;

/** The cards for a set of dials, one open at a time by default, with the path line each one names. */
export function DialCards({ list, state, words, launched, openKey, setOpenKey, showOwners }: { list: readonly DialRow[]; state: DialsState; words: GreenhouseWords; launched: boolean | null; openKey: string | null; setOpenKey: (k: string | null) => void; showOwners?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      {list.map((d) => (
        <DialCard
          key={d.key}
          dial={d}
          draft={state.drafts[d.key]}
          onDraft={state.draft}
          open={openKey === d.key}
          onToggle={(k) => setOpenKey(openKey === k ? null : k)}
          path={cardPath(d, { launched, isMetaSetting })}
          owners={showOwners && d.modules?.length ? d.modules.map((id) => state.moduleNames.get(id) ?? id).join(", ") : undefined}
          words={words}
          propose={{ token: state.token, supportNeeded: state.supportNeeded }}
          refused={state.refused[d.key]}
        />
      ))}
    </div>
  );
}

const CHIP = "inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 text-sm";
const chip = (on: boolean) => `${CHIP} ${on ? "border-notice bg-card text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`;

export default function DialsView({ password, words, launched, onOpenView }: { password: string; words: GreenhouseWords; launched: boolean | null; onOpenView: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const w = words.dials;
  const narrow = useNarrow();
  const state = useDials(password);
  const search = useGreenhouseSearch();
  const kind = paramOf(search, "kind");
  const byModule = paramOf(search, "module");
  const focus = paramOf(search, "variable");
  const [query, setQuery] = useState(() => paramOf(window.location.search, "q") ?? "");
  const [openKey, setOpenKey] = useState<string | null>(focus);
  const field = useRef<HTMLTextAreaElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  useHeaderOffset(bar);

  // Typing in the shelf's finder opens this view with the words; the cursor carries on where it was.
  useEffect(() => {
    if (!query || !field.current) return;
    field.current.focus();
    const end = field.current.value.length;
    field.current.setSelectionRange(end, end);
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "/" puts the cursor in the finder (design 2.14).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || t?.isContentEditable) return;
      e.preventDefault();
      field.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const found = useMemo(() => findDials(query, state.dials, state.moduleNames), [query, state.dials, state.moduleNames]);
  const firstFound = found[0]?.key ?? null;
  // The first answer is open already, so there is no pick to press.
  useEffect(() => {
    // Set only when it moved: the same answer set again on every keystroke is a draw queued behind each one, which a
    // held key can pile up until React stops the page (components/form/fieldName.ts tells the story).
    if (query.trim() && openKey !== firstFound) setOpenKey(firstFound);
    // `openKey` is read, never followed: a card the person closed stays closed until the words change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, firstFound]);

  // A deep link to one dial: opened and brought into view once the list is drawn.
  const scrolled = useRef(false);
  useEffect(() => {
    if (!focus || scrolled.current || state.dials.length === 0) return;
    scrolled.current = true;
    setOpenKey(focus);
    requestAnimationFrame(() => document.getElementById(dialAnchor(focus))?.scrollIntoView?.({ block: "center" }));
  }, [focus, state.dials.length]);

  const total = state.dials.length;
  const kinds = useMemo(() => dialsByKind(state.dials), [state.dials]);
  const modules = useMemo(() => dialsByModule(state.answer), [state.answer]);
  const filtered = useMemo(() => {
    if (byModule) return state.dials.filter((d) => d.modules?.includes(byModule));
    if (kind) return state.dials.filter((d) => d.category === kind);
    return state.dials;
  }, [state.dials, kind, byModule]);

  const setFilter = (params: { kind?: string; module?: string }) => goView(onOpenView, "dials", params, { replace: true });

  return (
    <div className="flex max-w-3xl flex-col gap-6" data-greenhouse-dials="">
      <header className="flex flex-col gap-2">
        <h2 className={H2}>{w.heading}</h2>
        <p className={LEDE}>{w.lede}</p>
      </header>

      <div ref={bar} className="gh-find-bar flex flex-col gap-2 py-2">
        <label htmlFor="gh-find" className="text-sm font-semibold text-foreground">{w.find}</label>
        {/* PASS-2: becomes the shared growing text box with voice (KitTextBox already; the swap is the kit's one file) */}
        <KitTextBox
          id="gh-find"
          ref={field}
          rows={1}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
          placeholder={narrow ? w.placeholderNarrow : w.placeholder}
          autoComplete="off"
        />
        <p role="status" className={HINT} data-greenhouse-match="">
          {total === 0 ? "" : query.trim() ? (found.length ? w.matches(found.length, total) : w.none(query.trim())) : w.total(total)}
        </p>
      </div>

      {state.failed && !state.answer ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className={HINT}>{w.failed}</p>
          <button type="button" onClick={state.load} className={BTN_SECONDARY}>{words.shelf.retry}</button>
        </div>
      ) : !state.answer ? (
        <BreathingLoader label={w.loading} />
      ) : query.trim() ? (
        <DialCards list={found} state={state} words={words} launched={launched} openKey={openKey} setOpenKey={setOpenKey} showOwners />
      ) : (
        <>
          <nav aria-label={w.byKind} className="flex flex-col gap-2">
            <h3 className={EYEBROW}>{w.byKind}</h3>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setFilter({})} className={chip(!kind && !byModule)} aria-pressed={!kind && !byModule}>{w.every}</button>
              {kinds.map(([cat, list]) => (
                <button key={cat} type="button" data-greenhouse-kind={cat} onClick={() => setFilter({ kind: cat })} className={chip(kind === cat)} aria-pressed={kind === cat}>
                  {cat} <span className="text-xs text-muted-foreground">{list.length}</span>
                </button>
              ))}
            </div>
            {modules.length > 0 && (
              <>
                <h3 className={EYEBROW}>{w.byModule}</h3>
                <div className="flex flex-wrap gap-2">
                  {modules.map((m) => (
                    <button key={m.id} type="button" data-greenhouse-kind-module={m.id} onClick={() => setFilter({ module: m.id })} className={chip(byModule === m.id)} aria-pressed={byModule === m.id}>
                      {m.name} <span className="text-xs text-muted-foreground">{m.count}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </nav>
          {dialsByKind(filtered).map(([cat, list]) => (
            <section key={cat} aria-labelledby={`gh-kind-${cat}`} className="flex flex-col gap-2">
              <h3 id={`gh-kind-${cat}`} className={EYEBROW}>{cat}</h3>
              <DialCards list={list} state={state} words={words} launched={launched} openKey={openKey} setOpenKey={setOpenKey} showOwners />
            </section>
          ))}
        </>
      )}

      <SaveBar count={state.changed.length} onSave={state.save} onDiscard={state.discard} what={w.what} />
    </div>
  );
}
