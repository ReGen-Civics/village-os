/**
 * WHAT SHOULD HYPHA DO FOR THIS VILLAGE? The module's setup, on its own page.
 *
 * One line for each part, always in view: what the village chose and how it
 * stands. Opening a line says what the part does and what it still waits for,
 * and draws that part's own screen, which is fetched then and not before. Every
 * part starts at its quiet choice but one: a new token is made for both places,
 * and nothing crosses before somebody links a token and sets the bridge live.
 *
 * How a part stands is the server's answer (server/lib/hypha/parts.ts), the same
 * one the module's readiness reads, so the two can never disagree.
 */
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentType, type LazyExoticComponent, type ReactNode } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { partInUse, partState, type HyphaPart, type HyphaPartId, type HyphaParts, type PartNeed, type PartState } from "@shared/hyphaParts";
import { ProposeInstead, proposesInstead } from "@/components/dials/dialDoors";
import { ask } from "@/components/hypha/bridgeApi";
import { CHIP, CHIP_SOFT, HINT, LABEL, LINK_DOOR, TILE } from "@/components/journey/look";
import { API_BASE, authHeaders, refusal, sendJson } from "./adminApi";

type SectionId = HyphaPartId | "launch" | "readings";

const PART: Record<Exclude<SectionId, "readings">, LazyExoticComponent<ComponentType>> = {
  launch: lazy(() => import("@/components/hypha/parts/LaunchPart")),
  tokens: lazy(() => import("@/components/hypha/parts/TokensPart")),
  decisions: lazy(() => import("@/components/hypha/parts/DecisionsPart")),
  people: lazy(() => import("@/components/hypha/parts/PeoplePart")),
  books: lazy(() => import("@/components/hypha/parts/BooksPart")),
  signals: lazy(() => import("@/components/hypha/parts/SignalsPart")),
  automatic: lazy(() => import("@/components/hypha/parts/AutomaticPart")),
};
const HyphaReadings = lazy(() => import("@/components/hypha/HyphaReadings"));

/** The settings each section holds. A link to one of them lands on its section. */
const KEYS: Record<SectionId, readonly string[]> = {
  launch: ["hypha.org_url", "hypha.space_id"],
  tokens: ["hypha.tokens_home", "hypha.bridge_mode", "hypha.bridge_paused"],
  decisions: ["hypha.decisions_home", "hypha.decisions_confirm"],
  people: ["hypha.people"],
  books: ["hypha.seal"],
  signals: ["hypha.signals", "hypha.signal_decisions", "hypha.signal_seasons", "hypha.signal_moons", "hypha.signal_quests"],
  automatic: ["hypha.delivery"],
  readings: ["hypha.founder_base_address", "hypha.treasury_address"],
};
const SECTIONS = Object.keys(KEYS) as SectionId[];

/**
 * Every setting this screen holds. EXPORTED because the module's page also draws
 * a plain list of its settings, and two editors for one setting on one page is
 * the disagreement this screen was built to end.
 */
export const HYPHA_PANEL_KEYS: string[] = Object.values(KEYS).flat();

const WORDS: Record<SectionId, { name: MessageDescriptor; does: MessageDescriptor }> = {
  launch: {
    name: msg({ message: "Launch on Hypha", context: "Hypha setup, a section" }),
    does: msg({ message: "Makes your space there and gets your stewards voting, one step at a time.", context: "Hypha setup, what a section does" }),
  },
  tokens: {
    name: msg({ message: "Tokens", context: "Hypha setup, a section" }),
    does: msg({ message: "Lets members hold village tokens in their own wallets on Hypha, and bring them home.", context: "Hypha setup, what a section does" }),
  },
  decisions: {
    name: msg({ message: "Decisions", context: "Hypha setup, a section" }),
    does: msg({ message: "Records the village's rule changes on Hypha, or holds their vote there.", context: "Hypha setup, what a section does" }),
  },
  people: {
    name: msg({ message: "People", context: "Hypha setup, a section" }),
    does: msg({ message: "Ties each member to their own Hypha account, once a steward has looked.", context: "Hypha setup, what a section does" }),
  },
  books: {
    name: msg({ message: "Books", context: "Hypha setup, a section" }),
    does: msg({ message: "Seals each closed moon's ledger, so anybody can check that no row changed since.", context: "Hypha setup, what a section does" }),
  },
  signals: {
    name: msg({ message: "Signals", context: "Hypha setup, a section" }),
    does: msg({ message: "Posts short notes on your space's board, with no names and no amounts.", context: "Hypha setup, what a section does" }),
  },
  automatic: {
    name: msg({ message: "Automatic delivery", context: "Hypha setup, a section" }),
    does: msg({ message: "Lets a contract of the village's own make members' moves, in place of a vote on each list.", context: "Hypha setup, what a section does" }),
  },
  readings: {
    name: msg({ message: "Readings", context: "Hypha setup, a section" }),
    does: msg({ message: "Your token contracts, supply and treasury as Base reports them, and outcomes that matched no proposal.", context: "Hypha setup, what a section does" }),
  },
};

const CHOICE: Record<HyphaPart["choice"], MessageDescriptor> = {
  village: msg({ message: "In the village", context: "Hypha setup, where a part lives now" }),
  both: msg({ message: "Both places", context: "Hypha setup, where a part lives now" }),
  hypha: msg({ message: "On Hypha", context: "Hypha setup, where a part lives now" }),
  off: msg({ message: "Off", context: "Hypha setup, whether a part is on" }),
  on: msg({ message: "On", context: "Hypha setup, whether a part is on" }),
  people: msg({ message: "Off", context: "Hypha setup, whether a part is on" }),
  automatic: msg({ message: "On", context: "Hypha setup, whether a part is on" }),
};

const STANDS: Record<Exclude<PartState, "unused">, MessageDescriptor> = {
  waiting: msg({ message: "Not ready yet", context: "Hypha setup, how a chosen part stands" }),
  ready: msg({ message: "Ready. The module is off", context: "Hypha setup, how a chosen part stands" }),
  preview: msg({ message: "Ready. Members are not let in yet", context: "Hypha setup, how a chosen part stands" }),
  working: msg({ message: "Working", context: "Hypha setup, how a chosen part stands" }),
};

const NEED: Record<PartNeed, MessageDescriptor> = {
  address: msg({ message: "Your space's address. Set it under Launch on Hypha.", context: "Hypha setup, what a part waits for" }),
  number: msg({ message: "Your space's number. Set it under Launch on Hypha.", context: "Hypha setup, what a part waits for" }),
  link: msg({ message: "A token made on Hypha and linked below.", context: "Hypha setup, what a part waits for" }),
  live: msg({ message: "The bridge set to live, here.", context: "Hypha setup, what a part waits for" }),
  paused: msg({ message: "The pause to end.", context: "Hypha setup, what a part waits for" }),
  stopped: msg({ message: "Somebody to look at a token that stopped.", context: "Hypha setup, what a part waits for" }),
  key: msg({ message: "The key Hypha gives your space.", context: "Hypha setup, what a part waits for" }),
  refused: msg({ message: "Somebody to look at a note that did not go.", context: "Hypha setup, what a part waits for" }),
  contract: msg({ message: "A delivery contract that passed every check below.", context: "Hypha setup, what a part waits for" }),
};

const OFF = { value: "off", name: msg({ message: "Off", context: "Hypha setup, a choice" }) };
const ON = { value: "on", name: msg({ message: "On", context: "Hypha setup, a choice" }) };

/** The choices drawn here. The other parts' screens hold their own. */
const DIALS: Record<string, { asks: MessageDescriptor; choices: ReadonlyArray<{ value: string; name: MessageDescriptor; means: MessageDescriptor }> }> = {
  "hypha.bridge_mode": {
    asks: msg({ message: "May members move tokens to Hypha?", context: "Hypha setup, a question" }),
    choices: [
      { ...OFF, means: msg({ message: "Nobody can. What is there can still come home.", context: "Hypha setup, what a choice means" }) },
      { value: "shadow", name: msg({ message: "Practice", context: "Hypha setup, a choice" }), means: msg({ message: "You see every step and nothing moves.", context: "Hypha setup, what a choice means" }) },
      { value: "live", name: msg({ message: "Live", context: "Hypha setup, a choice" }), means: msg({ message: "Members can move the tokens you allow below.", context: "Hypha setup, what a choice means" }) },
    ],
  },
  "hypha.bridge_paused": {
    asks: msg({ message: "Pause every new move?", context: "Hypha setup, a question" }),
    choices: [
      { value: "false", name: msg({ message: "No", context: "Hypha setup, a choice" }), means: msg({ message: "Moves go on as set above.", context: "Hypha setup, what a choice means" }) },
      { value: "true", name: msg({ message: "Pause", context: "Hypha setup, a choice" }), means: msg({ message: "No new move and no new list. Tokens can still come home.", context: "Hypha setup, what a choice means" }) },
    ],
  },
  "hypha.people": {
    asks: msg({ message: "May members link their own account?", context: "Hypha setup, a question" }),
    choices: [
      { ...OFF, means: msg({ message: "Only a steward links accounts. It is on by itself while tokens or decisions need it.", context: "Hypha setup, what a choice means" }) },
      { ...ON, means: msg({ message: "Members ask on their profile, and a steward says yes.", context: "Hypha setup, what a choice means" }) },
    ],
  },
  "hypha.seal": {
    asks: msg({ message: "Seal each moon after it closes?", context: "Hypha setup, a question" }),
    choices: [
      { ...OFF, means: msg({ message: "Nothing is sealed.", context: "Hypha setup, what a choice means" }) },
      { ...ON, means: msg({ message: "Each closed moon is sealed within the hour, and the ones before it too.", context: "Hypha setup, what a choice means" }) },
    ],
  },
  "hypha.signals": {
    asks: msg({ message: "Post on your space's board?", context: "Hypha setup, a question" }),
    choices: [
      { ...OFF, means: msg({ message: "Nothing is posted.", context: "Hypha setup, what a choice means" }) },
      { ...ON, means: msg({ message: "What you pick below is posted, from now on.", context: "Hypha setup, what a choice means" }) },
    ],
  },
  "hypha.delivery": {
    asks: msg({ message: "Who makes members' moves on Hypha?", context: "Hypha setup, a question" }),
    choices: [
      { value: "people", name: msg({ message: "People", context: "Hypha setup, a choice" }), means: msg({ message: "The stewards vote on each list.", context: "Hypha setup, what a choice means" }) },
      { value: "automatic", name: msg({ message: "Automatic", context: "Hypha setup, a choice" }), means: msg({ message: "The village's own contract makes them, under a cap the stewards set. Nobody outside has reviewed that contract.", context: "Hypha setup, what a choice means" }) },
    ],
  },
};

export default function HyphaModulePanel({ password, vars, onVariableSaved, focusKey = null }: {
  password: string;
  /** The setting rows the module's page already loaded. */
  vars: any[];
  /** Read them again. A press here changes rows that page also draws. */
  onVariableSaved: () => void;
  /** The setting a `#setting-<key>` link names. The part that holds it opens. */
  focusKey?: string | null;
}) {
  const { t, i18n } = useLingui();
  const [view, setView] = useState<HyphaParts | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<SectionId | null>(null);
  /** Counts the choices saved here, so the open part's own screen is drawn afresh. */
  const [saves, setSaves] = useState(0);
  const last = useRef("");
  const soon = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(soon.current), []);
  // The link lands on the part's button (Landing below) and lets go of its key. What it opened stays open.
  useEffect(() => {
    const holds = focusKey && SECTIONS.find((id) => KEYS[id].includes(focusKey));
    if (holds) setOpen(holds);
  }, [focusKey]);

  const load = useCallback(async () => {
    const got = await ask<HyphaParts>(fetch(`${API_BASE}/admin/hypha/parts`, { headers: authHeaders(password) }));
    const ok = got.ok && Array.isArray(got.body?.parts);
    setFailed(!ok);
    if (!ok) return;
    setView(got.body);
    // The Go live card reads the same answer and listens for this.
    const now = JSON.stringify(got.body);
    if (last.current && last.current !== now) window.dispatchEvent(new Event("module:saved"));
    last.current = now;
  }, [password]);
  useEffect(() => { void load(); }, [load]);

  /** A press inside a part may have changed how it stands. Its own screen says what happened; this only reads again. */
  const lookSoon = () => {
    clearTimeout(soon.current);
    soon.current = setTimeout(() => void load(), 2000);
  };

  const saved = () => { setSaves((n) => n + 1); onVariableSaved(); void load(); };

  const parts = view?.parts ?? [];
  const used = parts.filter(partInUse).length;
  const waiting = parts.filter((p) => partInUse(p) && p.needs.length > 0).length;

  return (
    <section aria-labelledby="hypha-setup" className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div>
        <h3 id="hypha-setup" className="font-display text-2xl font-bold text-foreground"><Trans context="Hypha setup, heading">What should Hypha do for this village?</Trans></h3>
        <p role="status" className={`${HINT} mt-1`}>
          {!view
            ? failed
              ? t({ message: "How each part stands didn't load. You can still open one.", context: "Hypha setup, when the parts would not load" })
              : t({ message: "Reading how each part stands…", context: "Hypha setup, while the parts load" })
            : used === 0
              ? t({ message: "Nothing yet. Everything stays in the village until you open a part and choose.", context: "Hypha setup, when no part is used" })
              : waiting > 0
                ? t({ message: `Parts in use: ${used}. Not ready yet: ${waiting}.`, context: "Hypha setup, how many parts are used and how many wait" })
                : t({ message: `Parts in use: ${used}.`, context: "Hypha setup, how many parts are used" })}
          {failed && <> <button type="button" onClick={() => void load()} className={LINK_DOOR}><Trans context="Hypha setup, button">Try again</Trans></button></>}
        </p>
        {view && !view.moduleOn && used > 0 && (
          <p className={`${HINT} mt-1`}><Trans context="Hypha setup, while the module is off">The module is off, so no part does anything yet. What crossed before can still come home.</Trans></p>
        )}
        {view?.moduleOn && !view.open && used > 0 && (
          <p className={`${HINT} mt-1`}><Trans context="Hypha setup, while the module is in preview">Members are not let into the module yet, so nothing is posted, recorded or sent on. Closed moons are sealed already, if you chose that.</Trans></p>
        )}
      </div>

      <ul className="space-y-2">
        {SECTIONS.map((id) => {
          const part = parts.find((p) => p.id === id) ?? null;
          const shown = open === id;
          const state = part && partState(part, { moduleOn: !!view?.moduleOn, open: !!view?.open });
          const Part = id === "readings" ? null : PART[id];
          return (
            <li key={id} data-section={id}>
              <Landing keys={KEYS[id]}>
                <button type="button" aria-expanded={shown} aria-controls={`hypha-part-${id}`} onClick={() => setOpen(shown ? null : id)}
                  className={`${TILE} flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 text-left hover:border-notice/60`}>
                  <span className="font-semibold text-foreground">{i18n._(WORDS[id].name)}</span>
                  {part && <span className={partInUse(part) ? CHIP : CHIP_SOFT} data-testid={`choice-${id}`}>{i18n._(CHOICE[part.choice])}</span>}
                  {state && state !== "unused" && <span className={state === "waiting" ? "text-sm text-foreground" : HINT} data-state={state}>{i18n._(STANDS[state])}</span>}
                  {id === "launch" && view?.spaceSlug && <span className={HINT}>{view.spaceSlug}</span>}
                  <span className={`${HINT} w-full`}>{i18n._(WORDS[id].does)}</span>
                </button>
                {shown && (
                  <div id={`hypha-part-${id}`} className="space-y-5 px-1 pb-4 pt-4" onClick={lookSoon}>
                    {part && part.needs.length > 0 && (
                      <div role="note" className="rounded-lg border border-notice/60 px-4 py-3 text-sm text-foreground">
                        <p className={LABEL}><Trans context="Hypha setup, over what a part waits for">It still needs</Trans></p>
                        <ul className="list-disc pl-5">{part.needs.map((n) => <li key={n}>{i18n._(NEED[n])}</li>)}</ul>
                      </div>
                    )}
                    {KEYS[id].filter((k) => DIALS[k]).map((k) => <Dial key={k} dialKey={k} row={vars.find((v) => v.key === k)} password={password} onSaved={saved} />)}
                    <Suspense fallback={<p className={HINT}><Trans context="Hypha setup, while a part's screen loads">Opening…</Trans></p>}>
                      {Part ? <Part key={saves} /> : <HyphaReadings password={password} vars={vars} onVariableSaved={onVariableSaved} />}
                    </Suspense>
                  </div>
                )}
              </Landing>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What a link to a setting looks for (ModuleSettingsSection.tsx): the section that holds it, so the focus lands on its button. */
function Landing({ keys, children }: { keys: readonly string[]; children: ReactNode }) {
  return <>{keys.reduceRight<ReactNode>((inside, key) => <div id={`module-setting-${key}`}>{inside}</div>, children)}</>;
}

/** One question and its choices, saved through the same door as every other setting. */
function Dial({ dialKey, row, password, onSaved }: { dialKey: string; row: { value?: string } | undefined; password: string; onSaved: () => void }) {
  const { t, i18n } = useLingui();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<{ sentence: string; propose: boolean } | null>(null);
  const { asks, choices } = DIALS[dialKey];
  if (!row) return null;

  const choose = async (value: string) => {
    setBusy(true);
    try {
      const res = await sendJson(`${API_BASE}/admin/variables/${encodeURIComponent(dialKey)}`, password, { value });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setRefused(null);
        toast.success(t({ message: "Saved", context: "Hypha setup, toast after a choice" }));
        onSaved();
      } else {
        setRefused({ sentence: refusal(body, t({ message: "That was refused, and nothing changed.", context: "Hypha setup, a choice the server refused without a reason" })), propose: proposesInstead(body) });
      }
    } catch {
      setRefused({ sentence: t({ message: "That did not reach the server, so nothing changed.", context: "Hypha setup, a choice that never arrived" }), propose: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset disabled={busy} className={TILE}>
      <legend className={`${LABEL} px-1`}>{i18n._(asks)}</legend>
      {choices.map((c) => (
        <label key={c.value} className="flex min-h-11 items-start gap-2 py-1 text-sm text-foreground">
          <input type="radio" name={dialKey} className="mt-0.5 size-5 shrink-0 accent-notice" checked={String(row.value) === c.value} onChange={() => void choose(c.value)} />
          <span><strong>{i18n._(c.name)}</strong><br /><span className={HINT}>{i18n._(c.means)}</span></span>
        </label>
      ))}
      {refused && (refused.propose ? <ProposeInstead dialKey={dialKey} sentence={refused.sentence} /> : <p role="alert" className="mt-2 text-sm text-destructive">{refused.sentence}</p>)}
    </fieldset>
  );
}
