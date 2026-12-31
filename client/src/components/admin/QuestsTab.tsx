/**
 * THE QUEST BOARD'S EDITOR, moved out of client/src/pages/Admin.tsx (2026-10-21).
 *
 * Moved whole, the way #377 moved its tabs, to make room in a file at its line
 * cap for the one thing this round adds: what a quest is worth and pays (0265).
 * The Gratitude reward box is gone with it, because no quest pays Gratitude
 * (Rye, 2026-10-21). Every quest carries a value from the moment it is
 * created, and the token amounts beside it are offered from the village's own
 * rules (`WorkValueEditor`).
 *
 * Admin is a light-only workspace by ruling (2026-09-04), so this file keeps
 * the fixed grays it was written in.
 *
 * STARTER QUESTS (Rye, sheet A8 / 19g, 2026-10-31). A fresh village opens on
 * starters that are standing examples, which nobody can claim and the save
 * and delete routes refuse. Each one carries Keep instead: it publishes that
 * starter as a real quest, with whatever the founder changed and the value
 * they set, and leaves the others standing. The note above the list clears
 * the ones nobody kept. This is the screen the Journey to Launch row
 * `starter-quests` links to.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { forgetExamplesCache } from "@/components/ExamplesBanner";
import { ChevronDown } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, FIELD } from "@/components/journey/look";
import WorkValueEditor, { draftFrom, draftToBody, usePayOptions, type WorkValueDraft } from "@/components/WorkValueEditor";
import QuestEnginePrice, { type EngineUse } from "@/components/valuation/QuestEnginePrice";
import { usePrefill } from "@/lib/profilePrefill";
import { linesToList, listToLines } from "@/lib/questBoard";
import QuestRootsEditor from "./QuestRootsEditor";
import QuestStepNeedsEditor from "./QuestStepNeedsEditor";
import QuestSafetyEditor from "@/components/admin/QuestSafetyEditor";

const DIFFICULTIES = ["Beginner", "Intermediate", "Advanced"]; // i18n-ok: the stored values ringFor compares exactly, not words shown

export default function QuestsTab({ password }: { password: string }) {
  const { t } = useLingui();
  const [quests, setQuests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Record<string, any>>({});
  const [adding, setAdding] = useState({ title: "", description: "", circle: "" });
  // What a new quest is worth and pays (0265). Every quest carries a value from
  // the moment it is created (Rye, 2026-10-21), and the token boxes open on the
  // village's standard amounts once the options arrive.
  const options = usePayOptions();
  const offered = options?.quest ?? null;
  const currency = options?.currency ?? "";
  const [addingPay, setAddingPay] = useState<WorkValueDraft>({ value: "", tokens: {} });
  // The rule's price, once "Use this price" is pressed (quest re-price Q3b).
  const [engineUse, setEngineUse] = useState<EngineUse | null>(null);
  useEffect(() => {
    if (!options) return;
    setAddingPay((p) => (Object.keys(p.tokens).length ? p : { ...draftFrom(null, options.quest, options.currency), value: p.value }));
  }, [options]);
  // A quest handed over from a ReGen Civics file (ProfileImport.tsx): in the form, unposted, until Post is pressed.
  const [fromProfile, setFromProfile] = useState<{ needLabel: string | null } | null>(null);
  usePrefill("quest", (q) => { setAdding((a) => ({ ...a, title: q.title })); setFromProfile({ needLabel: q.needLabel }); });
  const inputCls = `${FIELD} text-sm`;
  // Suggestions come from the board itself, so an admin reuses the circle
  // names already in play instead of coining a near-miss the chips ignore.
  const questCircles = useMemo(
    () => Array.from(new Set(quests.map((q) => q?.circle).filter(Boolean))).sort() as string[],
    [quests],
  );
  // A STARTER is an example the platform seeded, always an `ex-quest-` id
  // (STARTER_QUEST_IDS, server/repos/questExamples.ts). A quest the village
  // marked as an example itself is its own, and posting a quest never clears it.
  const isStarter = (q: any) => !!q?.isExample && String(q?.id ?? "").startsWith("ex-quest-");
  const starters = quests.filter(isStarter).length;
  const realCount = quests.filter((q) => !q?.isExample).length;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/quests`);
      const data = await res.json();
      setQuests(Array.isArray(data) ? data : []);
    } catch { setQuests([]); }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const call = async (path: string, body?: unknown, method = "POST") => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!res.ok) {
        const b = await res.json().catch(() => null);
        throw new Error(b?.error || t({ message: "That did not work", context: "admin quests, error toast when a save fails" }));
      }
      return await res.json();
    } catch (e: any) {
      toast.error(e?.message || t({ message: "That did not work", context: "admin quests, error toast when a save fails" }));
      return null;
    }
  };

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-bold text-foreground"><Trans context="QuestsTab, h2">Quests</Trans></h2>
        <p className="text-sm text-muted-foreground mt-1">
          <Trans context="QuestsTab, p">The board members see. Edits are live immediately, no deploy. A quest with claims in
          flight cannot be deleted until those claims are consented or declined.
        </Trans></p>
        {/* The Treasurer prices quests beside the engine (quest re-price Q3). */}
        <a href="/governance/treasury#prices" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"><Trans context="admin quests">Price the quests on the pricing desk</Trans></a>
      </div>

      <div className="bg-card border border-border rounded-xl p-5 mb-6">
        <h3 className="font-semibold text-foreground mb-3"><Trans context="QuestsTab, h3">Post a quest</Trans></h3>
        {fromProfile && <p className="text-xs text-muted-foreground mb-3"><Trans context="QuestsTab, p">From your ReGen Civics profile{fromProfile.needLabel ? `, a quest that grows ${fromProfile.needLabel}` : ""}. Nothing is posted until you press Post quest. Add what it asks for, and a reward if you want one.</Trans></p>}
        <div className="grid sm:grid-cols-4 gap-2 items-end">
          <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">Title</Trans>
            <input value={adding.title} onChange={(e) => setAdding({ ...adding, title: e.target.value })} className={`${inputCls} w-full mt-1`} />
          </label>
          <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">What it asks for</Trans>
            <input value={adding.description} onChange={(e) => setAdding({ ...adding, description: e.target.value })} className={`${inputCls} w-full mt-1`} />
          </label>
          {/* The state carried a circle from the day this form shipped and no
              field was ever bound to it, so every admin-posted quest landed
              with an empty circle: filtered off every chip on the board, and
              unplaceable on the map. */}
          <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">Circle</Trans>
            <input value={adding.circle} onChange={(e) => setAdding({ ...adding, circle: e.target.value })}
              list="quest-circles" placeholder={t({ message: "Which circle?", context: "QuestsTab, placeholder" })} className={`${inputCls} w-full mt-1`} />
            <datalist id="quest-circles">
              {questCircles.map((c) => <option key={c} value={c} />)}
            </datalist>
          </label>
          <button
            onClick={async () => {
              if (!adding.title.trim()) return toast.error(t({ message: "Give it a title", context: "admin quests, error when posting without a title" }));
              const pay = draftToBody(addingPay, offered ?? [], currency, { required: true });
              if (!pay.ok) return toast.error(pay.error);
              const d = await call("/admin/quests", { ...adding, valueMinor: pay.valueMinor, valueTokens: pay.valueTokens, cashMinor: pay.cashMinor });
              if (d) {
                forgetExamplesCache("quests");
                // Priced by the rule and left as it was: record the figure beside
                // its inputs, so the pricing desk shows this quest as set. A price
                // retyped after "Use this price" is the poster's own, as before.
                if (engineUse && addingPay.value === engineUse.value && d.id) {
                  const set = await call(`/quests/${encodeURIComponent(d.id)}/pay`, { work: engineUse.work, set: { totalMinor: engineUse.totalMinor } }, "PUT");
                  if (set?.state === "set") toast.success(t({ message: "Posted, priced by the village's rule", context: "quest editor" }));
                  else toast.success(t({ message: "Posted. The price was not recorded beside the rule, so set it on the pricing desk.", context: "quest editor" }));
                } else toast.success(t({ message: "Posted", context: "admin quests, toast after posting a quest" }));
                setEngineUse(null);
                setAdding({ title: "", description: "", circle: "" });
                setAddingPay(options ? draftFrom(null, options.quest, options.currency) : { value: "", tokens: {} });
                setFromProfile(null);
                load();
              }
            }}
            className={BTN_PRIMARY}
          >
            <Trans context="QuestsTab, button">Post quest
          </Trans></button>
        </div>
        <div className="mt-3">
          <QuestEnginePrice offered={offered} currency={currency} onUse={(next, use) => { setAddingPay(next); setEngineUse(use); }} />
        </div>
        <div className="mt-3 text-muted-foreground">
          <WorkValueEditor draft={addingPay} onChange={setAddingPay} offered={offered} currency={currency || null} cadence="once" inputClassName={inputCls} />
        </div>
      </div>

      {starters > 0 && (
        <div className="mb-6 rounded-xl border border-notice/50 bg-notice/10 px-4 py-3 text-sm text-foreground">
          <p className="font-medium"><Trans context="QuestsTab, p">{starters === 1 ? "1 starter quest is" : `${starters} starter quests are`} waiting for you</Trans></p>
          <p className="mt-1">
            <Trans context="QuestsTab, p">Nobody can claim a starter. Keep the ones that fit as real quests, then clear the rest.
            Posting a quest of your own clears every starter you have not kept.
          </Trans></p>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(t({ message: "Clear the starter quests you have not kept? They are removed for good.", context: "admin quests, confirm clearing the starters" }))) return;
              const r = await call("/admin/modules/quests/examples/clear");
              if (r) {
                forgetExamplesCache("quests", { confirmed: true });
                toast.success(t({ message: "Starters cleared", context: "admin quests, toast after clearing the starters" }));
                load();
              }
            }}
            className={`${BTN_SECONDARY} mt-2`}
          >
            <Trans context="QuestsTab, button">Clear the starters you have not kept
          </Trans></button>
        </div>
      )}

      {/* The board's example switch (the lead, 24 Nov 2026). Every quest
          marked as an example shows a stamp, cannot be taken, and the board
          reads "Quests coming soon" until a real one is open again. */}
      {realCount > 0 && (
        <div className="mb-6 rounded-xl border border-border bg-card px-4 py-3 text-sm" data-mark-all-examples>
          <p className="font-medium text-foreground">
            <Trans context="admin quests: the mark-all panel">Show the board as examples</Trans>
          </p>
          <p className="mt-1 text-muted-foreground">
            <Trans context="admin quests: the mark-all panel">
              Marks every quest as an example. Each card carries an Example stamp, nobody can take one, and the board says quests are coming soon. A quest with work in flight is left as it is. Bring a quest back with Keep as a real quest.
            </Trans>
          </p>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(t({ message: "Mark every quest on the board as an example? Nobody can take an example.", context: "admin quests: confirm marking all as examples" }))) return;
              const r = await call("/admin/quests/mark-examples", {});
              if (r) {
                const skipped = Array.isArray(r.skipped) ? r.skipped : [];
                const marked = Number(r.marked ?? 0);
                toast.success(t({ message: `${marked} marked as examples`, context: "admin quests: after marking all as examples" }));
                if (skipped.length) {
                  const names = skipped.map((x: any) => x.title).join(", ");
                  toast.message(t({ message: `Left as real, with work in flight: ${names}`, context: "admin quests: quests the mark-all left alone" }));
                }
                load();
              }
            }}
            className={`${BTN_SECONDARY} mt-2`}
          >
            <Trans context="admin quests: the mark-all button">Mark all current quests as examples</Trans>
          </button>
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-muted-foreground"><Trans context="QuestsTab, div">Loading…</Trans></div>
      ) : quests.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground"><Trans context="QuestsTab, div">No quests on the board yet.</Trans></div>
      ) : (
        <div className="space-y-3">
          {quests.map((q: any) => {
            const base = {
              ...q,
              stepsText: listToLines(q.steps),
              tipsText: listToLines(q.tips),
              payDraft: draftFrom(q, offered ?? [], currency),
              // 0383: the commitment it asks, as typed. "" is not sized.
              commitmentText: typeof q.commitmentPct === "number" ? String(q.commitmentPct) : "",
            };
            const d = draft[q.id] ?? base;
            const status = d.status ?? "Open"; // i18n-ok: the stored status value the server compares, not words shown
            // The dirty check projects every editable field, story layer
            // included, so a change buried in a collapsed section still
            // lights the Save button.
            const proj = (x: any, stepsText: string, tipsText: string) =>
              JSON.stringify({
                t: x.title, de: x.description, pv: x.payDraft, s: x.status, c: x.circle,
                su: x.subtitle ?? "", st: x.story ?? "", fs: x.firstStep ?? "",
                dv: x.deliverable ?? "", iu: x.imageUrl ?? "", im: x.impact ?? "",
                di: x.difficulty ?? "", du: x.duration ?? "", cp: x.commitmentText ?? "",
                sl: stepsText, tl: tipsText,
              });
            const dirty =
              proj(d, d.stepsText ?? "", d.tipsText ?? "") !==
              proj(base, base.stepsText, base.tipsText);
            return (
              <details key={q.id} open={!q.isExample} className="group rounded-xl border border-border bg-card p-4" data-quest-row={q.id}>
                {/* A STARTER IS ONE LINE UNTIL TAPPED (admin phone pass, 7 Dec 2026): eleven starters drawn as full
                    edit forms made this page 12,000px on a phone. The village's own quests open as before. On a fresh
                    fork the whole board is examples, so the row says so: without it the admin found out by editing one
                    and reading the 409 the edit route answers. */}
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="min-w-0 truncate font-medium text-foreground">{q.title}</span>
                    {q.isExample && <span className={CHIP_SOFT}><Trans context="ExamplesBanner, span">example</Trans></span>}
                  </span>
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                  <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">Title</Trans>
                    <input value={d.title ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, title: e.target.value } })} className={`${inputCls} w-full mt-1`} />
                  </label>
                  <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">What it asks for</Trans>
                    <input value={d.description ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, description: e.target.value } })} className={`${inputCls} w-full mt-1`} />
                  </label>
                  <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">Circle</Trans>
                    <input value={d.circle ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, circle: e.target.value } })}
                      list="quest-circles" className={`${inputCls} w-full mt-1`} />
                  </label>
                  <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">Status</Trans>
                    <select value={status} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, status: e.target.value } })} className={`${inputCls} w-full mt-1`}>
                      <option value="Open"><Trans context="admin quests, status option">Open</Trans></option>
                      <option value="Closed"><Trans context="admin quests, status option">Closed</Trans></option>
                    </select>
                  </label>
                </div>

                {/* What it is worth and pays (0265). A quest with no list of its
                    own opens on the standard amounts, which is what it is paid. */}
                <div className="mt-3 text-muted-foreground">
                  <WorkValueEditor
                    draft={d.payDraft}
                    onChange={(payDraft) => setDraft({ ...draft, [q.id]: { ...d, payDraft } })}
                    offered={offered}
                    currency={currency || null}
                    cadence="once"
                    inputClassName={inputCls}
                    hidePayLine
                  />
                </div>

                {/* The story layer (0068): everything a member reads on the
                    quest's own page. Collapsed by default so the board list
                    stays scannable; every field is optional and an empty one
                    simply does not render. */}
                <details className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
                  <summary className="text-xs font-semibold text-muted-foreground cursor-pointer select-none min-h-11 flex items-center">
                    <Trans context="QuestsTab, summary">Story, effort, steps, and poster
                  </Trans></summary>
                  <div className="grid sm:grid-cols-2 gap-2 mt-3">
                    {/* Difficulty, duration and impact were in the save payload
                        and in the dirty check from the day the story layer
                        shipped, with no field bound to any of them. The server
                        took all three and a founder had no door to reach them,
                        so every admin-posted quest kept whatever the seed left
                        behind. Difficulty is the load-bearing one: ringFor
                        reads it to place the quest on the board. */}
                    <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">Difficulty</Trans>
                      {/* A select, because the three words are a vocabulary
                          the board reads: QuestCard colours by them,
                          the Quests filter chips match on them exactly, and
                          ringFor compares against "Beginner" character for
                          character. A typed "beginner" would drop the colour
                          and move the quest out of Start here with nothing
                          said. */}
                      <select value={d.difficulty ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, difficulty: e.target.value } })} className={`${inputCls} w-full mt-1`}>
                        <option value=""><Trans context="admin quests, difficulty option">Not set</Trans></option>
                        <option value="Beginner"><Trans context="admin quests, difficulty option">Beginner</Trans></option>
                        <option value="Intermediate"><Trans context="admin quests, difficulty option">Intermediate</Trans></option>
                        <option value="Advanced"><Trans context="admin quests, difficulty option">Advanced</Trans></option>
                        {/* A stored value outside the three shows itself. A
                            select whose value matches no option renders blank,
                            which would read as "Not set" over a row that holds
                            something, and the founder would save the blank
                            believing they changed nothing. */}
                        {d.difficulty && !DIFFICULTIES.includes(d.difficulty) && (
                          <option value={d.difficulty}><Trans context="admin quests, difficulty option for a stored value outside the three">{d.difficulty} (not one of the three)</Trans></option>
                        )}
                      </select>
                    </label>
                    <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">Time it takes</Trans>
                      <input value={d.duration ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, duration: e.target.value } })} placeholder={t({ message: "90 minutes, Two mornings, Flexible", context: "QuestsTab, placeholder" })} className={`${inputCls} w-full mt-1`} />
                    </label>
                    {/* 0383: how much of a person it asks, 1 to 100. The Open work board sizes and orders by it. Nothing that pays reads it. */}
                    <label className="text-xs text-muted-foreground"><Trans context="admin quests: the percent of a person a quest asks">Commitment it asks (%)</Trans>
                      <input type="number" inputMode="numeric" min={1} max={100} step={5} value={d.commitmentText ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, commitmentText: e.target.value } })} placeholder={t({ message: "1 to 100", context: "admin quests: the commitment field placeholder" })} className={`${inputCls} w-full mt-1`} data-quest-commitment-pct={q.id} />
                    </label>
                    <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">Subtitle</Trans>
                      <input value={d.subtitle ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, subtitle: e.target.value } })} className={`${inputCls} w-full mt-1`} />
                    </label>
                    <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">First step</Trans>
                      <input value={d.firstStep ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, firstStep: e.target.value } })} className={`${inputCls} w-full mt-1`} />
                    </label>
                    <label className="text-xs text-muted-foreground sm:col-span-2"><Trans context="admin quests, field label">Why it matters</Trans>
                      <textarea value={d.story ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, story: e.target.value } })} rows={3} className={`${inputCls} w-full mt-1 resize-y`} />
                    </label>
                    {/* A textarea, because the quest page prints this as a
                        pull quote under Why it matters and the seeded ones run
                        to two full sentences. */}
                    <label className="text-xs text-muted-foreground sm:col-span-2"><Trans context="admin quests, field label">What changes because of it</Trans>
                      <textarea value={d.impact ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, impact: e.target.value } })} rows={2} className={`${inputCls} w-full mt-1 resize-y`} />
                    </label>
                    <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">Steps, one per line</Trans>
                      <textarea value={d.stepsText ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, stepsText: e.target.value } })} rows={4} className={`${inputCls} w-full mt-1 resize-y`} />
                    </label>
                    <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">Tips, one per line</Trans>
                      <textarea value={d.tipsText ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, tipsText: e.target.value } })} rows={4} className={`${inputCls} w-full mt-1 resize-y`} />
                    </label>
                    <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">What they'll share</Trans>
                      <input value={d.deliverable ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, deliverable: e.target.value } })} className={`${inputCls} w-full mt-1`} />
                    </label>
                    <label className="text-xs text-muted-foreground"><Trans context="admin quests, field label">Poster path</Trans>
                      <input value={d.imageUrl ?? ""} onChange={(e) => setDraft({ ...draft, [q.id]: { ...d, imageUrl: e.target.value } })} placeholder={t({ message: "/api/uploads/quest-01.webp", context: "QuestsTab, placeholder" })} className={`${inputCls} w-full mt-1`} />
                    </label>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    <Trans context="QuestsTab, p">Beginner places this quest in the board's Start here ring. Any other setting, and an empty one, place it under The village. A stage floor or a role requirement moves it to Further in whatever you pick.
                  </Trans></p>
                  <p className="mt-2 text-sm text-muted-foreground">
                    <Trans context="QuestsTab, p">A poster comes through the village's own upload, so its path starts with /api/uploads/. Leave it empty and the card paints a scene from the quest's circle.
                  </Trans></p>
                </details>
                {/* The roots it grows from (the five archetypes as roots): its
                    own Save, like safety below. */}
                {!q.isExample && (
                  <details className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
                    <summary className="text-xs font-semibold text-muted-foreground cursor-pointer select-none min-h-11 flex items-center">
                      <Trans context="admin quest roots">Roots it grows from</Trans>
                      {Array.isArray(q.archetypes) && q.archetypes.length ? ` (${q.archetypes.length})` : ""}
                    </summary>
                    <div className="mt-3">
                      <QuestRootsEditor
                        questId={q.id}
                        quest={q.title}
                        roots={Array.isArray(q.archetypes) ? q.archetypes : []}
                        suggested={q.archetypesSuggested === true}
                        password={password}
                      />
                    </div>
                  </details>
                )}
                {/* Which steps need their own submission (0439): its own Save, like the roots. */}
                {!q.isExample && (
                  <details className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
                    <summary className="text-xs font-semibold text-muted-foreground cursor-pointer select-none min-h-11 flex items-center">
                      <Trans context="admin quest step needs">Steps that need a photo, document or words</Trans>
                      {Array.isArray(q.stepNeeds) && q.stepNeeds.some(Boolean) ? ` (${q.stepNeeds.filter(Boolean).length})` : ""}
                    </summary>
                    <div className="mt-3">
                      <QuestStepNeedsEditor
                        key={JSON.stringify([q.id, q.steps ?? [], q.stepNeeds ?? []])}
                        questId={q.id}
                        quest={q.title}
                        steps={Array.isArray(q.steps) ? q.steps : []}
                        stepNeeds={Array.isArray(q.stepNeeds) ? q.stepNeeds : []}
                        password={password}
                      />
                    </div>
                  </details>
                )}
                {/* What it asks of the body (build days S5): its own Save, so a
                    safety change never rides an unrelated edit. */}
                {!q.isExample && (
                  <details className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2">
                    <summary className="text-xs font-semibold text-muted-foreground cursor-pointer select-none min-h-11 flex items-center">
                      <Trans context="admin quest safety">Safety on site: age, badges and note</Trans>
                    </summary>
                    <div className="mt-3">
                      <QuestSafetyEditor questId={q.id} quest={q.title} password={password} />
                    </div>
                  </details>
                )}
                {q.isExample ? (
                  <div className="flex flex-wrap items-center gap-3 mt-3">
                    <button
                      onClick={async () => {
                        // Required, the way posting a new quest requires it:
                        // a kept starter is a real quest from this moment.
                        const pay = draftToBody(d.payDraft, offered ?? [], currency, { required: true });
                        if (!pay.ok) return toast.error(pay.error);
                        const r = await call(`/admin/quests/${q.id}/keep`, {
                          title: d.title, description: d.description,
                          valueMinor: pay.valueMinor, valueTokens: pay.valueTokens, cashMinor: pay.cashMinor,
                          status: d.status, circle: d.circle,
                          subtitle: d.subtitle ?? "", story: d.story ?? "", firstStep: d.firstStep ?? "",
                          deliverable: d.deliverable ?? "", imageUrl: d.imageUrl ?? "",
                          difficulty: d.difficulty ?? "", duration: d.duration ?? "", impact: d.impact ?? "", commitmentPct: String(d.commitmentText ?? "").trim() || null,
                          steps: linesToList(d.stepsText ?? ""), tips: linesToList(d.tipsText ?? ""),
                        });
                        if (r) {
                          if (!r.startersLeft) forgetExamplesCache("quests", { confirmed: true });
                          toast.success(t({ message: "Kept. It is a real quest now", context: "admin quests, toast after keeping a starter" }));
                          setDraft({ ...draft, [q.id]: undefined });
                          load();
                        }
                      }}
                      className={BTN_PRIMARY}
                    >
                      <Trans context="QuestsTab, button">Keep as a real quest
                    </Trans></button>
                    <span className="text-xs text-muted-foreground"><Trans context="QuestsTab, span">Change anything above first, and set its value.</Trans></span>
                  </div>
                ) : (
                <div className="flex flex-wrap items-center gap-3 mt-3">
                  <button
                    disabled={!dirty}
                    onClick={async () => {
                      const pay = draftToBody(d.payDraft, offered ?? [], currency, { required: false });
                      if (!pay.ok) return toast.error(pay.error);
                      const r = await call(`/admin/quests/${q.id}`, {
                        title: d.title, description: d.description,
                        valueMinor: pay.valueMinor, valueTokens: pay.valueTokens, cashMinor: pay.cashMinor,
                        status: d.status, circle: d.circle,
                        subtitle: d.subtitle ?? "", story: d.story ?? "", firstStep: d.firstStep ?? "",
                        deliverable: d.deliverable ?? "", imageUrl: d.imageUrl ?? "",
                        difficulty: d.difficulty ?? "", duration: d.duration ?? "", impact: d.impact ?? "", commitmentPct: String(d.commitmentText ?? "").trim() || null,
                        steps: linesToList(d.stepsText ?? ""), tips: linesToList(d.tipsText ?? ""),
                      }, "PUT");
                      if (r) { toast.success(t({ message: "Saved", context: "admin quests, toast after saving a quest" })); setDraft({ ...draft, [q.id]: undefined }); load(); }
                    }}
                    className={BTN_PRIMARY}
                  >
                    <Trans context="QuestsTab, button">Save
                  </Trans></button>
                  <button
                    type="button"
                    data-mark-example={q.id}
                    onClick={async () => {
                      const r = await call(`/admin/quests/${encodeURIComponent(q.id)}`, { isExample: true }, "PUT");
                      if (r) { toast.success(t({ message: "Marked as an example", context: "admin quests: one quest marked as an example" })); setDraft({ ...draft, [q.id]: undefined }); load(); }
                    }}
                    className={BTN_SECONDARY}
                  >
                    <Trans context="admin quests: the per-quest example switch">Mark as example</Trans>
                  </button>
                  <button
                    onClick={async () => {
                      const title = q.title;
                      if (!window.confirm(t({ message: `Delete "${title}"? Members will no longer see it.`, context: "admin quests, confirm deleting a quest" }))) return;
                      const r = await call(`/admin/quests/${q.id}`, undefined, "DELETE");
                      if (r) { toast.success(t({ message: "Deleted", context: "admin quests, toast after deleting a quest" })); load(); }
                    }}
                    className="inline-flex min-h-11 items-center px-2 text-sm text-destructive hover:underline"
                  >
                    <Trans context="QuestsTab, button">Delete
                  </Trans></button>
                </div>
                )}
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
