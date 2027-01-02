/**
 * THE VILLAGE'S OWN ONBOARDING PATH, in the Org chart tab (Admin, Onboarding path).
 *
 * The path a new holder gets opens from this document: the village's phases and
 * steps, each circle's defaults, and which role holds each owner key
 * (onboarding, access, memory, appointer). A path already opened keeps the
 * steps it was opened with; a step's link is looked up live, so a mended
 * address reaches paths already open.
 *
 * TWO WAYS TO EDIT ONE DOCUMENT (Phase B, 11 Nov 2026). The form writes the
 * phases, steps, owners, check-in days and the switch, field by field, so a
 * steward never has to read JSON to move a step to day 3. The whole document
 * stays one disclosure away for what the form does not draw (each circle's own
 * steps) and for pasting a village's seed. Both edit the same text, so the
 * floating save bar counts one set of changes, and saving checks every row on
 * the server and names the one that is wrong.
 *
 * The switch is OFF until a founder ticks it and saves: onboarding needs the
 * circle's consent. Its own file because OrgChartTab carries one line for it.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { toast } from "sonner";
import { API_BASE, authHeaders, refusal } from "./adminApi";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { keepTyped } from "@/lib/keepTyped";
import { docChangeCount } from "@/lib/unsavedChanges";
// Types only: a value import of shared/onboardingPath here makes it a chunk two
// lazy pages share, and that regroups the first page's chunks (guard-boot-set).
import type { OwnerKey } from "@shared/onboardingPath";

/** Every word of the editor, said through `t`, so a language switch redraws it. A hook, read once at the top of the component. */
function usePathEditorWords() {
  const { t } = useLingui();
  return {
    heading: t({ message: "Onboarding path", context: "onboarding path editor, heading and the save bar's name for it" }),
    intro: t({ message: "The path every newly seated holder sees on their profile: the first fourteen days as a strip of days, then any later phases as a list. Each step has a title, who it waits on, the day it is due (day 1 is the day the role starts), when it is done and, if you like, a link: a page of this site such as /training/steward, or an https address. Paths already opened keep the steps they opened with.", context: "onboarding path editor, the paragraph under the heading" }),
    on: t({ message: "Switched on: new holders get this path. Tick only once the circle has consented.", context: "onboarding path editor, the switch that turns the path on" }),
    title: t({ message: "Title on the profile", context: "onboarding path editor, field for the path's title on the profile" }),
    owners: t({ message: "Who holds each part", context: "onboarding path editor, the group of role owners" }),
    ownersHint: t({ message: "The name of the role, exactly as it reads on the org chart. Its holders tick the steps that wait on it.", context: "onboarding path editor, hint under who holds each part" }),
    checkins: t({ message: "Check-in days", context: "onboarding path editor, field for check-in days" }),
    checkinsHint: t({ message: "Days the holder files a short check-in, separated by commas (for example 14).", context: "onboarding path editor, hint under check-in days" }),
    phases: t({ message: "Phases and steps", context: "onboarding path editor, the phases and steps section" }),
    phaseName: t({ message: "Name", context: "onboarding path editor, a phase's name field" }),
    fromDay: t({ message: "From day", context: "onboarding path editor, a phase's first day field" }),
    toDay: t({ message: "To day", context: "onboarding path editor, a phase's last day field" }),
    stepTitle: t({ message: "Title", context: "onboarding path editor, a step's title field" }),
    owner: t({ message: "Waits on", context: "onboarding path editor, who a step waits on" }),
    dueDay: t({ message: "Due by day", context: "onboarding path editor, a step's due day field" }),
    doneWhen: t({ message: "Done when", context: "onboarding path editor, a step's done-when field" }),
    linkLabel: t({ message: "Link words (optional)", context: "onboarding path editor, a step's link words field" }),
    linkHref: t({ message: "Link address (optional)", context: "onboarding path editor, a step's link address field" }),
    version: t({ message: "Version of that document (optional, such as v2, 3 Dec 2026)", context: "onboarding path editor, a step's document version field" }),
    addStep: t({ message: "Add a step", context: "onboarding path editor, button that adds a step" }),
    addPhase: t({ message: "Add a phase", context: "onboarding path editor, button that adds a phase" }),
    noPhases: t({ message: "No phases yet, so new holders get the platform's three neutral steps. Add a phase to write your own.", context: "onboarding path editor, shown when the village has no phases" }),
    json: t({ message: "The whole document (JSON), for each circle's own steps or to paste a seed", context: "onboarding path editor, the disclosure for the whole JSON document" }),
    label: t({ message: "Onboarding path document (JSON)", context: "onboarding path editor, name of the JSON text box" }),
    badJsonForm: t({ message: "The document below is not valid JSON, so the form is paused until it reads again.", context: "onboarding path editor, shown when the JSON box does not parse" }),
    notSaved: t({ message: "The onboarding path did not save.", context: "onboarding path editor, a save that failed" }),
    badJson: t({ message: "That is not valid JSON.", context: "onboarding path editor, a JSON error on save" }),
    failed: t({ message: "The onboarding path did not load.", context: "onboarding path editor, a load that failed" }),
    phase: (n: number) => t({ message: `Phase ${n}`, context: "onboarding path editor, a phase's heading" }),
    step: (n: number) => t({ message: `Step ${n}`, context: "onboarding path editor, a step's heading" }),
    removeStep: (n: number) => t({ message: `Remove step ${n}`, context: "onboarding path editor, button that removes a step" }),
    removePhase: (n: number) => t({ message: `Remove phase ${n}`, context: "onboarding path editor, button that removes a phase" }),
    ownerNames: {
      holder: t({ message: "The new holder", context: "onboarding path editor, who a step waits on: the new holder" }),
      buddy: t({ message: "Their buddy", context: "onboarding path editor, who a step waits on: their buddy" }),
      onboarding: t({ message: "Onboarding", context: "onboarding path editor, who a step waits on: the role that holds onboarding" }),
      access: t({ message: "Access", context: "onboarding path editor, who a step waits on: the role that holds access" }),
      memory: t({ message: "Memory", context: "onboarding path editor, who a step waits on: the role that holds memory" }),
      appointer: t({ message: "Appointer", context: "onboarding path editor, who a step waits on: the role that holds appointer" }),
    } satisfies Record<OwnerKey, string>,
  };
}

/** Every owner key, in the platform's order; the record is keyed by the union, so the compiler holds this list whole. */
const OWNER_KEY_SET = { holder: true, buddy: true, onboarding: true, access: true, memory: true, appointer: true } satisfies Record<OwnerKey, true>;
const OWNER_KEYS = Object.keys(OWNER_KEY_SET) as OwnerKey[];
/** The owner keys that name a role (holder and buddy are people). */
export const ROLE_OWNER_KEYS = OWNER_KEYS.filter((k) => k !== "holder" && k !== "buddy");

type Doc = Record<string, unknown>;
type Step = { key?: string; kind?: string; title?: string; owner?: string; dueDay?: number; doneWhen?: string; version?: string; link?: { label?: string; href?: string } };
type PhaseRow = { key?: string; name?: string; fromDay?: number; toDay?: number; items?: Step[] };

const asPhases = (d: Doc | null): PhaseRow[] => (Array.isArray(d?.phases) ? (d!.phases as PhaseRow[]) : []);
const num = (v: string): number | undefined => (v.trim() === "" ? undefined : Math.trunc(Number(v)));

/** The check-in days typed as "7, 14" become [7, 14]; anything that is not a whole day is dropped. */
export function readDays(text: string): number[] {
  return text
    .split(/[,\s]+/)
    .map((x) => Math.trunc(Number(x)))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 365);
}

/** A step's link from its two fields: both empty means no link at all. */
export function linkFrom(label: string, href: string): { label: string; href: string } | undefined {
  return label.trim() === "" && href.trim() === "" ? undefined : { label, href };
}

// A JSON document in a text box reads in a fixed-width face.
const JSON_BOX = "mt-1 w-full rounded-lg border border-border bg-background p-3 font-mono text-xs text-foreground"; // design-ok: JSON document box
const FIELD = "mt-1 w-full min-h-11 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground";
const LABEL = "block text-sm font-medium text-card-foreground";
const SMALL_BTN = "inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm text-foreground hover:bg-muted";

export default function OnboardingPathEditor({ password }: { password: string }) {
  const WORDS = usePathEditorWords();
  const [text, setText] = useState("");
  // What the server holds, so the floating save bar knows when this differs.
  const [savedText, setSavedText] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [, setBusy] = useState(false);
  const parsed = (() => {
    try {
      const d = JSON.parse(text);
      return d && typeof d === "object" && !Array.isArray(d) ? (d as Doc) : null;
    } catch {
      return null;
    }
  })();
  /** One field changed: the form writes the whole document back to the one text both editors share. */
  const write = (next: Doc) => setText(JSON.stringify(next, null, 2));
  const phases = asPhases(parsed);
  const setPhases = (next: PhaseRow[]) => parsed && write({ ...parsed, phases: next });
  const setPhase = (i: number, patch: Partial<PhaseRow>) => setPhases(phases.map((p, k) => (k === i ? { ...p, ...patch } : p)));
  const setStep = (i: number, j: number, patch: Partial<Step>) =>
    setPhase(i, { items: (phases[i].items ?? []).map((s, k) => (k === j ? { ...s, ...patch } : s)) });
  const owners = (parsed?.owners && typeof parsed.owners === "object" ? parsed.owners : {}) as Record<string, string>;
  const [checkinText, setCheckinText] = useState<string | null>(null);
  const checkinShown = checkinText ?? (Array.isArray(parsed?.checkins) ? (parsed!.checkins as number[]).join(", ") : "");

  useEffect(() => {
    let live = true;
    void fetch(`${API_BASE}/admin/onboarding-path`, { headers: authHeaders(password) })
      .then(async (res) => {
        const out = await res.json().catch(() => ({}));
        if (!live) return;
        if (res.ok) {
          setText(JSON.stringify(out.doc ?? {}, null, 2));
          setSavedText(JSON.stringify(out.doc ?? {}, null, 2));
          setLoaded(true);
        } else toast.error(refusal(out, WORDS.failed));
      })
      .catch(() => live && toast.error(WORDS.failed));
    return () => {
      live = false;
    };
  }, [password]);

  async function save(): Promise<SaveResult> {
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch {
      return { ok: false, reason: WORDS.badJson };
    }
    setBusy(true);
    const res = await fetch(`${API_BASE}/admin/onboarding-path`, {
      method: "PUT",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify({ doc }),
    });
    const out = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) {
      const now = JSON.stringify(out.doc ?? doc, null, 2);
      setText(keepTyped(text, now));
      setSavedText(now);
      setCheckinText(keepTyped(checkinText, null));
      return { ok: true };
    }
    return { ok: false, reason: refusal(out, WORDS.notSaved) };
  }

  const form = loaded && parsed;
  return (
    <section aria-labelledby="onb-editor-h" data-onboarding-editor="" className="rounded-xl border border-border bg-card p-4">
      <h3 id="onb-editor-h" className="font-semibold text-card-foreground">{WORDS.heading}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{WORDS.intro}</p>
      <label className="mt-3 flex min-h-11 items-center gap-2 text-sm font-medium text-card-foreground">
        <input
          type="checkbox"
          checked={parsed?.enabled === true}
          disabled={!form}
          onChange={(e) => parsed && write({ ...parsed, enabled: e.target.checked })}
          className="h-5 w-5"
        />
        {WORDS.on}
      </label>
      {loaded && !parsed ? (
        <p role="status" className="mt-2 text-sm text-destructive">{WORDS.badJsonForm}</p>
      ) : null}

      {form ? (
        <div className="mt-3 flex flex-col gap-4">
          <label className={LABEL}>
            {WORDS.title}
            <input className={FIELD} value={typeof parsed.title === "string" ? parsed.title : ""} maxLength={80} onChange={(e) => write({ ...parsed, title: e.target.value })} />
          </label>

          <fieldset className="rounded-lg border border-border p-3">
            <legend className="px-1 text-sm font-semibold text-card-foreground">{WORDS.owners}</legend>
            <p className="text-xs text-muted-foreground">{WORDS.ownersHint}</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {ROLE_OWNER_KEYS.map((k) => (
                <label key={k} className={LABEL}>
                  {WORDS.ownerNames[k]}
                  <input
                    className={FIELD}
                    value={owners[k] ?? ""}
                    maxLength={120}
                    data-owner={k}
                    onChange={(e) => write({ ...parsed, owners: { ...owners, [k]: e.target.value } })}
                  />
                </label>
              ))}
            </div>
          </fieldset>

          <label className={LABEL}>
            {WORDS.checkins}
            <input
              className={FIELD}
              value={checkinShown}
              inputMode="numeric"
              onChange={(e) => {
                setCheckinText(e.target.value);
                write({ ...parsed, checkins: readDays(e.target.value) });
              }}
            />
            <span className="mt-1 block text-xs font-normal text-muted-foreground">{WORDS.checkinsHint}</span>
          </label>

          <div>
            <p className="text-sm font-semibold text-card-foreground">{WORDS.phases}</p>
            {phases.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">{WORDS.noPhases}</p> : null}
            <ol className="mt-2 flex flex-col gap-4">
              {phases.map((ph, i) => (
                <li key={i} data-phase-row={i} className="rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-end gap-3">
                    <p className="w-full text-sm font-semibold text-card-foreground">{WORDS.phase(i + 1)}</p>
                    <label className={`${LABEL} min-w-0 flex-[2_1_14rem]`}>
                      {WORDS.phaseName}
                      <input className={FIELD} value={ph.name ?? ""} maxLength={80} onChange={(e) => setPhase(i, { name: e.target.value })} />
                    </label>
                    <label className={`${LABEL} w-24`}>
                      {WORDS.fromDay}
                      <input className={FIELD} type="number" min={1} max={365} value={ph.fromDay ?? ""} onChange={(e) => setPhase(i, { fromDay: num(e.target.value) })} />
                    </label>
                    <label className={`${LABEL} w-24`}>
                      {WORDS.toDay}
                      <input className={FIELD} type="number" min={1} max={365} value={ph.toDay ?? ""} onChange={(e) => setPhase(i, { toDay: num(e.target.value) })} />
                    </label>
                    <button type="button" className={SMALL_BTN} onClick={() => setPhases(phases.filter((_, k) => k !== i))}>
                      {WORDS.removePhase(i + 1)}
                    </button>
                  </div>
                  <ol className="mt-3 flex flex-col gap-3">
                    {(ph.items ?? []).map((st, j) => (
                      <li key={j} data-step-row={`${i}-${j}`} className="rounded-lg bg-muted p-3">
                        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{WORDS.step(j + 1)}</p>
                        <div className="mt-1 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_6rem]">
                          <label className={LABEL}>
                            {WORDS.stepTitle}
                            <input className={FIELD} value={st.title ?? ""} maxLength={160} onChange={(e) => setStep(i, j, { title: e.target.value })} />
                          </label>
                          <label className={LABEL}>
                            {WORDS.owner}
                            <select className={FIELD} value={OWNER_KEYS.includes(st.owner as OwnerKey) ? st.owner : "holder"} onChange={(e) => setStep(i, j, { owner: e.target.value })}>
                              {OWNER_KEYS.map((k) => (
                                <option key={k} value={k}>
                                  {k === "holder" || k === "buddy" ? WORDS.ownerNames[k] : owners[k] || WORDS.ownerNames[k]}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className={LABEL}>
                            {WORDS.dueDay}
                            <input className={FIELD} type="number" min={1} max={365} value={st.dueDay ?? ""} onChange={(e) => setStep(i, j, { dueDay: num(e.target.value) })} />
                          </label>
                        </div>
                        <label className={`${LABEL} mt-2`}>
                          {WORDS.doneWhen}
                          <input className={FIELD} value={st.doneWhen ?? ""} maxLength={200} onChange={(e) => setStep(i, j, { doneWhen: e.target.value })} />
                        </label>
                        <div className="mt-2 grid gap-3 sm:grid-cols-2">
                          <label className={LABEL}>
                            {WORDS.linkLabel}
                            <input className={FIELD} value={st.link?.label ?? ""} maxLength={60} onChange={(e) => setStep(i, j, { link: linkFrom(e.target.value, st.link?.href ?? "") })} />
                          </label>
                          <label className={LABEL}>
                            {WORDS.linkHref}
                            <input className={FIELD} value={st.link?.href ?? ""} maxLength={500} onChange={(e) => setStep(i, j, { link: linkFrom(st.link?.label ?? "", e.target.value) })} />
                          </label>
                        </div>
                        <label className={`${LABEL} mt-2`}>
                          {WORDS.version}
                          {/* 40 is VERSION_MAX in shared/onboardingPath.ts (a type-only import here keeps it out of this chunk). */}
                          <input /* textbox-ok: a document version such as v2, typed as a short code, never spoken */ className={FIELD} value={st.version ?? ""} maxLength={40} onChange={(e) => setStep(i, j, { version: e.target.value === "" ? undefined : e.target.value })} />
                        </label>
                        <button
                          type="button"
                          className={`${SMALL_BTN} mt-2`}
                          onClick={() => setPhase(i, { items: (ph.items ?? []).filter((_, k) => k !== j) })}
                        >
                          {WORDS.removeStep(j + 1)}
                        </button>
                      </li>
                    ))}
                  </ol>
                  <button
                    type="button"
                    className={`${SMALL_BTN} mt-3`}
                    onClick={() => setPhase(i, { items: [...(ph.items ?? []), { title: "", owner: "holder", dueDay: ph.toDay ?? 14, doneWhen: "" }] })}
                  >
                    {WORDS.addStep}
                  </button>
                </li>
              ))}
            </ol>
            <button
              type="button"
              className={`${SMALL_BTN} mt-3`}
              onClick={() => {
                const from = phases.length ? Math.min(365, (phases[phases.length - 1].toDay ?? 14) + 1) : 1;
                setPhases([...phases, { name: "", fromDay: from, toDay: Math.min(365, from + 13), items: [] }]);
              }}
            >
              {WORDS.addPhase}
            </button>
          </div>
        </div>
      ) : null}

      <details className="mt-4" open={loaded && !parsed}>
        <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-card-foreground">{WORDS.json}</summary>
        <label className="mt-1 block text-sm font-medium text-card-foreground">
          {WORDS.label}
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setCheckinText(null);
            }}
            disabled={!loaded}
            rows={16}
            spellCheck={false}
            className={JSON_BOX}
          />
        </label>
      </details>
      <SaveBar count={loaded ? docChangeCount(savedText, text) : 0} onSave={save} onDiscard={() => { setText(savedText); setCheckinText(null); }} what={WORDS.heading} />
    </section>
  );
}
