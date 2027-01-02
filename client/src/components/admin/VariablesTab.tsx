/**
 * Admin then Game Mechanics: the dial editor, and the Integrate DAO panel
 * that sits above it.
 *
 * MOVED OUT OF client/src/pages/Admin.tsx. The monolith ratchet
 * (scripts/check-file-lines.mjs) says that page may only ever get smaller,
 * and Wave A's thresholds lane had just added the stalemate warning to this
 * tab, which pushed the page fourteen lines over its baseline and turned the
 * gate red for every lane after it.
 *
 * NOTHING IN THE BODY CHANGED. The two functions below are the bytes that
 * stood in the page, moved by script so a diff can check the claim. Three
 * things and only these three are different:
 *
 *   - the imports at the top of this file, which the page used to hold for
 *     both of these functions
 *   - `export default` on VariablesTab, so the page can reach it
 *   - the page's two-line section marker, folded into these words
 *
 * IntegrateDaoPanel travelled with the tab when this was extracted, because
 * the tab was its only caller. It is gone now: main collapsed the two token
 * panels into one on Rye's ruling, and the note where it stood says why.
 *
 * Both functions stay at the top level of this module. A component declared
 * inside another component is a new component type on every render of the
 * parent, so React unmounts and remounts the subtree and every piece of state
 * in it is lost. The SetupWizard cost a session to that shape once already.
 *
 * The import in Admin.tsx is static rather than lazy on purpose. Admin is
 * itself a React.lazy route (docs/ARCHITECTURE.md section 3.19 rule 1), so
 * these bytes already sit outside the first-paint bundle, and a second lazy
 * boundary inside a lazy page buys a chunk request for nothing.
 *
 * THE SIXTEEN `text-gray-*` CLASSES CAME ACROSS UNCHANGED, and
 * scripts/tailwind-gray-baseline.json records the move: 16 off Admin.tsx and
 * 16 onto this file, with the guard's total held where it was. Converting them
 * to semantic tokens would have been a visible change to a screen this move
 * promised not to change, and it would have left one tab reading in a
 * different neutral from the twenty around it while the cards they sit in stay
 * gray-bordered. That conversion is a design call for whoever owns the admin
 * palette, taken across the whole page at once. The ratchet still only turns
 * down, so this file cannot grow a seventeenth.
 */
import { useState, useEffect, useCallback, useRef } from "react";
import SaveBar, { saveEach, type SaveResult } from "@/components/SaveBar";
import { dropSent } from "@/lib/keepTyped";
import { stalemateWarningFor } from "@shared/ballotSubjects";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { ProposeInstead, dialHomeOf, proposesInstead, type DialHome } from "@/components/dials/dialDoors";
import { Trans, useLingui } from "@lingui/react/macro";
import { plural, select } from "@lingui/core/macro";
import { legacyChoice } from "@shared/choiceValue";

/*
 * IntegrateDaoPanel USED TO LIVE HERE and is deleted rather than kept
 * unused. Rye, on the merged tree: "there looks to be 2 modules for
 * imputing tokens and contracts." It took a token NAME and wrote the
 * address into a variable with no contract read, while the Bridge lists
 * what the account actually holds and reads name, symbol and decimals off
 * the contract before binding, which is what catches a token minted to
 * carry your exact name. The safer path survived. Deleting it here rather
 * than leaving it exported-but-uncalled is the point: an unreferenced
 * panel is a second way in that nobody is testing.
 */

/** What an admin does that ends the settling scroll: the page is theirs again. */
const ADMIN_MOVES = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/** The categories Game Mechanics lists first, in this order. The rest keep the order the server sent. */
// i18n-ok: a category key the server sends and the sort compares against; the heading that shows it is drawn from the server's own label
export const FIRST_CATEGORIES: readonly string[] = ["Connector"];

export function orderCategories<T>(entries: Array<[string, T]>): Array<[string, T]> {
  const rank = (c: string) => {
    const i = FIRST_CATEGORIES.indexOf(c);
    return i === -1 ? FIRST_CATEGORIES.length : i;
  };
  return entries
    .map((e, i) => ({ e, i }))
    .sort((a, b) => rank(a.e[0]) - rank(b.e[0]) || a.i - b.i)
    .map((x) => x.e);
}

export default function VariablesTab({ password }: { password: string }) {
  const { t } = useLingui();
  const [vars, setVars] = useState<any[]>([]);
  /** One row per module holding settings, as the variables route reports them. */
  const [moved, setMoved] = useState<Array<{ id: string; name: string; core?: boolean; lifecycle: string; keys: string[] }>>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  /** A save the server answered "propose instead", by dial: its sentence, kept on the dial with the way to propose. */
  const [toPropose, setToPropose] = useState<Record<string, string>>({});
  // A deep link to one dial: /admin?tab=variables&variable=<key>. The review
  // queue sends an admin straight to the change limit it names, and the dial
  // is scrolled to and marked once the list has loaded.
  const [focusKey] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get("variable");
    } catch {
      return null;
    }
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/variables`, { headers: authHeaders(password) });
      const data = await res.json();
      // Server shape: { categories: [{ name, variables: [...] }], … }
      const flat = Array.isArray(data)
        ? data
        : (data.categories ?? []).flatMap((c: any) => c.variables ?? []);
      setVars(flat);
      setMoved(Array.isArray(data) ? [] : (data.moduleSettings ?? []));
    } catch { setVars([]); setMoved([]); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);
  /*
   * SCROLLED TO ONCE. Every Save reloads the list, and a scroll tied to each
   * load jumped the admin back to this dial after saving any other one. The key
   * then leaves the address, so a refresh opens the tab at its top. The Hypha
   * panel above loads on its own clock and pushes the list down when it does,
   * so the dial is kept centred while the page settles, until the admin
   * scrolls, types or clicks, or three seconds pass.
   */
  const scrolledToFocus = useRef(false);
  useEffect(() => {
    if (loading || !focusKey || scrolledToFocus.current) return;
    const dial = document.getElementById(`variable-${focusKey}`);
    if (!dial) return;
    scrolledToFocus.current = true;
    const centre = () => dial.scrollIntoView?.({ block: "center" });
    centre();
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("variable");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // The address is a convenience; the dial is already marked and in view.
    }
    if (typeof ResizeObserver === "undefined") return;
    const shifts = new ResizeObserver(centre);
    const stop = () => {
      shifts.disconnect();
      window.clearTimeout(timer);
      for (const e of ADMIN_MOVES) window.removeEventListener(e, stop);
    };
    const timer = window.setTimeout(stop, 3000);
    for (const e of ADMIN_MOVES) window.addEventListener(e, stop, { passive: true });
    shifts.observe(document.body);
    return stop;
  }, [loading, focusKey]);

  /*
   * Every changed dial, saved from the floating bar, each to its own route.
   * Fail-loud by design: the server names exactly what is wrong (bounds, type,
   * unknown key), the bar shows it verbatim beside the dial's name, and that
   * dial keeps its typed value while the ones that landed let go.
   */
  const changedDials = vars.filter((v) => drafts[v.key] !== undefined && drafts[v.key] !== v.value);
  const saveAll = async (): Promise<SaveResult> => {
    setSaving("all");
    const { result, failedKeys } = await saveEach(changedDials.map((v) => ({
      key: v.key,
      label: String(v.label ?? v.key),
      run: async () => {
        const res = await fetch(`${API_BASE}/admin/variables/${encodeURIComponent(v.key)}`, {
          method: "PUT",
          headers: authHeaders(password, { "Content-Type": "application/json" }),
          body: JSON.stringify({ value: drafts[v.key] }),
        });
        const body = res.ok ? null : await res.json().catch(() => ({}));
        // A dial the village now decides is refused with `proposeInstead`: its card keeps the sentence and the door.
        setToPropose((p) => {
          const { [v.key]: _gone, ...rest } = p;
          return body && proposesInstead(body) ? { ...rest, [v.key]: refusal(body, t({ message: "Invalid value", context: "Game Mechanics, a dial's value was refused with no reason given" })) } : rest;
        });
        if (res.ok) return null;
        return refusal(body, t({ message: "Invalid value", context: "Game Mechanics, a dial's value was refused with no reason given" }));
      },
    })));
    setDrafts(dropSent(drafts, (k) => failedKeys.has(k)));
    setSaving(null);
    load();
    return result;
  };

  // Search across everything a founder might remember a dial by: its label,
  // key, description, category, unit — even a choice's wording. Every
  // space-separated term must match somewhere, so "gratitude cap" narrows
  // rather than widens.
  const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (v: any): boolean => {
    if (terms.length === 0) return true;
    const hay = [
      v.label, v.key, v.description, v.category, v.unit ?? "", v.value ?? "",
      ...(Array.isArray(v.choices) ? v.choices.map((c: any) => `${c.label} ${c.hint ?? ""}`) : []),
    ].join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  };
  /*
   * A dial a module owns is edited on that module's card and is not listed
   * twice (Rye, 2026-09-15). The server tags every dial with its owning
   * modules, so this filter reads an answer rather than deciding one, and an
   * untagged payload (an older server, or the flat array shape) leaves every
   * dial here where it has always been.
   *
   * THE SEARCH STILL FINDS THEM (the Admin Garden overseer's Greenhouse design,
   * D2, 28 Nov 2026). It used to run over this page's dials alone, so "vote"
   * found 3 of the 45 dials that say it and the count beside it divided by
   * every dial. A match a module owns is listed under the cards with a link to
   * where it is changed (`dialHomeOf`): its module's card, or, for a dial only
   * core modules own, the proposal page. The count is every match over every dial.
   */
  const matched = terms.length ? vars.filter(matches) : [];
  const total = vars.length;
  const filtered = vars.filter((v) => !(v.modules ?? []).length).filter(matches);
  const elsewhere: Array<{ v: any; home: DialHome }> = matched.flatMap((v) => {
    const home = dialHomeOf(v.key, v.modules, moved);
    return home ? [{ v, home }] : [];
  });
  const byCategory: Record<string, any[]> = {};
  /*
   * THE CONNECTOR COMES FIRST (the lead, 2026-11-11: "move this box to the top
   * of the Game Mechanics part in Admin"). The server sends categories in
   * registry order; this puts the one named here ahead of the rest and leaves
   * every other category where the server put it.
   */
  for (const v of filtered) (byCategory[v.category] ??= []).push(v);
  const categoryEntries = orderCategories(Object.entries(byCategory));

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-bold text-gray-900"><Trans context="VariablesTab, h2">Game Mechanics</Trans></h2>
        <p className="text-sm text-gray-500 mt-1">
          <Trans context="VariablesTab, p">The rules of your village's game, live-editable. Only changed values are
          stored, so platform defaults keep flowing to you as the foundation
          evolves. Every value is validated against its bounds before it lands.
        </Trans></p>
      </div>
      {/*
        WHERE THE MODULE DIALS WENT. Every setting a module reads is set up on
        that module's own card now, including the Hypha Bridge panel that used
        to sit at the top of this tab: a village configures a module before it
        turns it on, and a dial that lives beside the switch is a dial somebody
        can find. This list is the signpost, one line per module, and it names
        the count so a founder can tell an empty card from a full one.
      */}
      {moved.length > 0 && (
        <div className="mb-6 border border-gray-200 rounded-xl px-4 py-3">
          <p className="text-sm font-medium text-gray-900"><Trans context="VariablesTab, p">Settings that live on a module card</Trans></p>
          <p className="text-xs text-gray-600 mt-0.5 mb-2">
            <Trans context="VariablesTab, p">Open the module in the Module Library and its settings are on the card, whether the
            module is on or off.
          </Trans></p>
          <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-1">
            {moved.map((m) => (
              <li key={m.id} className="text-sm text-gray-900">
                <a href={`/modules/${m.id}`} className="font-medium text-teal-deep underline">
                  {m.name}
                </a>{" "}
                {t({ message: `${plural(m.keys.length, { one: "# setting", other: "# settings" })}${select(m.lifecycle, { off: ", module off", other: "" })}`, context: "VariablesTab, li, how many settings a module holds, and whether the module is off" })}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mb-6">
        <div className="relative max-w-md">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t({ message: "Search dials: a word from the name, key or description", context: "VariablesTab, placeholder" })}
            aria-label={t({ message: "Search game variables", context: "VariablesTab, aria-label" })}
            className="w-full border border-gray-200 rounded-xl pl-3 pr-9 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-deep/30"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label={t({ message: "Clear search", context: "VariablesTab, aria-label" })}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-gray-600 text-sm px-1"
            >
              ✕
            </button>
          )}
        </div>
        {search && !loading && (
          <p className="text-xs text-gray-500 mt-1.5" role="status">
            {matched.length === 0
              // village-ok: "gratitude" and "quest" are variable KEY prefixes here
              // (gratitude.pool_per_cycle, quest.consent_cap_mode), not the name a
              // village gives its recognition token. A village that renames the token
              // keeps its keys, so useTokenName() would print a word that matches
              // nothing in this search box.
              ? t({ message: `Nothing matches "${search}". Try one word, or part of a key like "gratitude" or "quest".`, context: "Game Mechanics search: no dial matches what was typed" })
              : t({ message: plural(matched.length, { one: `# of ${total} dials matches`, other: `# of ${total} dials match` }), context: "Game Mechanics search: every match over every dial" })}
          </p>
        )}
      </div>
      {elsewhere.length > 0 && (
        <section aria-labelledby="dials-elsewhere" className="mb-8 rounded-xl border border-border px-4 py-3" data-dials-elsewhere>
          <h3 id="dials-elsewhere" className="text-sm font-medium text-foreground">
            {t({ message: plural(elsewhere.length, { one: "# match is changed on another page", other: "# matches are changed on other pages" }), context: "Game Mechanics search: the matches a module owns" })}
          </h3>
          <ul className="mt-2 space-y-2">
            {elsewhere.map(({ v, home }) => (
              <li key={v.key} className="text-sm">
                <a href={home.href} className="font-medium text-teal-deep underline">{v.label}</a>
                <span className="block text-xs text-muted-foreground">
                  {home.kind === "card"
                    ? t({ message: `Set on the ${home.moduleName} card`, context: "Game Mechanics search: where a module's dial is set" })
                    : t({ message: "Changed by a proposal on How we work together", context: "Game Mechanics search: a dial no page edits, changed by a proposal" })}
                  <span className="font-mono">{` · ${v.key}`}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {loading ? <div className="text-center py-12 text-muted-foreground"><Trans context="VariablesTab, div">Loading...</Trans></div> : (
        <div className="space-y-8">
          {categoryEntries.map(([cat, list]) => (
            <div key={cat}>
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-3">{cat}</h3>
              <div className="space-y-3">
                {list.map((v) => {
                  const draft = v.type === "choice" ? legacyChoice(v.choices, drafts[v.key] ?? v.value) : (drafts[v.key] ?? v.value);
                  /*
                   * The founder's ruling of 2026-09-02 (Q11): a village may
                   * set a bar above 97 and the Game warns it, in words, that
                   * the closer to 100 it goes the likelier a stalemate is.
                   * It is read off the value being TYPED, not the value
                   * saved, so the warning arrives before the Save.
                   */
                  const ceiling = stalemateWarningFor(v.key, draft);
                  return (
                    <div
                      key={v.key}
                      id={`variable-${v.key}`}
                      aria-current={v.key === focusKey ? "true" : undefined}
                      className={`border rounded-xl px-4 py-3 ${v.key === focusKey ? "border-teal-deep ring-2 ring-teal-deep/30" : "border-gray-200"}`}
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex-1 min-w-[220px]">
                          <div className="font-medium text-gray-900 text-sm">
                            {v.label}
                            {v.isDefault && (
                              <span className="ml-2 text-[10px] uppercase tracking-wide bg-gray-100 text-muted-foreground px-1.5 py-0.5 rounded"><Trans context="VariablesTab, span">platform default</Trans></span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 mt-0.5 max-w-xl">{v.description}</p>
                          <p className="text-[11px] text-muted-foreground mt-0.5 font-mono">
                            {v.key}
                            {v.min !== undefined && v.max !== undefined && ` · ${v.min}-${v.max}`}
                            {v.unit ? ` ${v.unit}` : ""}
                          </p>
                        </div>
                        {v.type === "boolean" ? (
                          <select
                            value={draft}
                            onChange={(e) => setDrafts((d) => ({ ...d, [v.key]: e.target.value }))}
                            className="text-sm border border-gray-200 rounded-lg px-2 py-1.5 bg-white"
                          >
                            <option value="true">{t({ message: "on", context: "Game Mechanics, a dial's choice: switched on" })}</option>
                            <option value="false">{t({ message: "off", context: "Game Mechanics, a dial's choice: switched off" })}</option>
                          </select>
                        ) : v.type === "choice" ? (
                          <select
                            value={draft}
                            onChange={(e) => setDrafts((d) => ({ ...d, [v.key]: e.target.value }))}
                            className="text-sm border border-gray-200 rounded-lg px-2 py-1.5 bg-white max-w-[220px]"
                          >
                            {(v.choices ?? []).map((c: any) => (
                              <option key={c.value} value={c.value}>{c.label}</option>
                            ))}
                          </select>
                        ) : v.type === "longtext" ? (
                          /* A paragraph gets a paragraph-shaped box. Full
                             width on its own row, because a 40-character
                             input for 4,000 characters of process text is a
                             control that hides what it holds. */
                          <textarea
                            value={draft}
                            rows={6}
                            aria-label={v.label}
                            onChange={(e) => setDrafts((d) => ({ ...d, [v.key]: e.target.value }))}
                            className="text-sm border border-gray-200 rounded-lg px-3 py-2 w-full font-sans"
                          />
                        ) : (
                          <input
                            type={v.type === "text" ? "text" : "number"}
                            value={draft}
                            step={v.type === "decimal" || v.type === "percentage" ? "0.01" : "1"}
                            onChange={(e) => setDrafts((d) => ({ ...d, [v.key]: e.target.value }))}
                            className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 w-40"
                          />
                        )}
                        {!v.isDefault && (
                          <button
                            onClick={() => setDrafts((d) => ({ ...d, [v.key]: String(v.default) }))}
                            title={t({ message: `Back to the platform default (${v.default})`, context: "Game Mechanics, tooltip on the reset button of a dial" })}
                            className="text-xs text-gray-500 hover:text-gray-700 border border-gray-200 rounded-lg px-2.5 py-1.5"
                          >
                            <Trans context="VariablesTab, button">Reset
                          </Trans></button>
                        )}
                      </div>
                      {ceiling && (
                        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-3" role="status">
                          {ceiling}
                        </p>
                      )}
                      {toPropose[v.key] && <ProposeInstead dialKey={v.key} sentence={toPropose[v.key]} />}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      <SaveBar count={changedDials.length} onSave={saveAll} onDiscard={() => { setDrafts({}); setToPropose({}); }} />
    </div>
  );
}
