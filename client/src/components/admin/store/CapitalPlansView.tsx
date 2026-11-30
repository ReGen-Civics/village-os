/**
 * CAPITAL PLANS (Rye, 30 Nov 2026): the village's own planning documents, linked from the Store. Each row is a title, a
 * line about it, a link that opens in a new tab, who may see it, and when it was last saved and by whom. The figures
 * stay in the documents: the platform keeps the title and the link only.
 *
 * Reads and saves through `/api/admin/store/capital-plans` (server/routes/storeCapitalPlans.ts), as the person. The
 * server decides every row's audience and who may change the list (an admin, or the holder of role pay); this page
 * only draws what it is handed. Never investors (Rye: "Never investors").
 *
 * Saving changes only this list: nothing is sent and no value moves, so a save asks nothing first and offers Undo.
 */
import { useCallback, useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { KitTextBox } from "@/components/kit/textBox";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, EYEBROW, FIELD, H2, HINT, LEDE, LINK } from "@/components/journey/look";
import { PLAN_LIMITS, type CapitalPlan, type CapitalPlansAnswer, type PlanAudience } from "@shared/storeCapitalPlans";
import { dayText } from "./storeWords";

type Read = { phase: "loading" } | { phase: "failed"; message: string | null } | { phase: "ready"; answer: CapitalPlansAnswer };
type Draft = { id?: string; title: string; note: string; url: string; audience: PlanAudience };
const EMPTY: Draft = { title: "", note: "", url: "", audience: "store" };

/** The rows as the server takes them back: what a person sends, never the stamps. */
const asSent = (plans: readonly CapitalPlan[]) => plans.map(({ id, title, note, url, audience }) => ({ id, title, note, url, audience }));

export default function CapitalPlansView({ token }: { token: string }) {
  const { t, i18n } = useLingui();
  const [read, setRead] = useState<Read>({ phase: "loading" });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; alert?: boolean; undo?: CapitalPlan[] } | null>(null);

  const load = useCallback(() => {
    setRead({ phase: "loading" });
    fetch(`${API_BASE}/admin/store/capital-plans`, { headers: authHeaders(token) })
      .then(async (r) => {
        const body = await r.json().catch(() => null);
        if (r.ok && body && Array.isArray(body.plans)) setRead({ phase: "ready", answer: body as CapitalPlansAnswer });
        else setRead({ phase: "failed", message: body ? refusal(body, "") || null : null });
      })
      .catch(() => setRead({ phase: "failed", message: null }));
  }, [token]);
  useEffect(load, [load]);

  const audienceWords = (a: PlanAudience) =>
    a === "admins"
      ? t({ message: "Admins only", context: "the Store, Capital plans: who may see a plan" })
      : t({ message: "Everyone the Store opens for", context: "the Store, Capital plans: who may see a plan" });

  /** Save a whole list; `undo` is the list to put back when the person presses Undo. */
  const save = async (plans: Array<Partial<CapitalPlan>>, done: string, undo: CapitalPlan[] | undefined) => {
    if (read.phase !== "ready") return;
    setBusy(true);
    setSaid(null);
    try {
      const res = await fetch(`${API_BASE}/admin/store/capital-plans`, {
        method: "PUT",
        headers: authHeaders(token, { "Content-Type": "application/json" }),
        body: JSON.stringify({ revision: read.answer.revision, plans }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(body, t({ message: "The plans were not saved. Nothing changed.", context: "the Store, Capital plans: a save that failed" })));
      setRead({ phase: "ready", answer: body as CapitalPlansAnswer });
      setDraft(null);
      setSaid({ text: done, undo });
    } catch (e) {
      setSaid({ text: e instanceof Error ? e.message : String(e), alert: true });
    } finally {
      setBusy(false);
    }
  };

  const plans = read.phase === "ready" ? read.answer.plans : [];
  const mayChange = read.phase === "ready" && read.answer.mayChange;

  const submit = () => {
    if (!draft) return;
    const row = { id: draft.id, title: draft.title.trim(), note: draft.note.trim(), url: draft.url.trim(), audience: draft.audience };
    const next = draft.id ? asSent(plans).map((p) => (p.id === draft.id ? row : p)) : [...asSent(plans), row];
    save(next, draft.id ? t({ message: `Saved: ${row.title}.`, context: "the Store, Capital plans: after a plan was changed" }) : t({ message: `Added: ${row.title}.`, context: "the Store, Capital plans: after a plan was added" }), plans);
  };

  const takeOut = (p: CapitalPlan) => save(asSent(plans.filter((x) => x.id !== p.id)), t({ message: `Taken out: ${p.title}.`, context: "the Store, Capital plans: after a plan was taken out" }), plans);

  return (
    <div className="space-y-6" data-store-view="plans">
      <header className="space-y-2">
        <h2 className={H2}>{t({ message: "Capital plans", context: "the Store, Capital plans: the page heading" })}</h2>
        <p className={LEDE}>
          {t({ message: "The village's own planning documents. Each link opens in a new tab and is shown only to the people chosen for it. The figures stay in the documents.", context: "the Store, Capital plans: the lede" })}
        </p>
      </header>

      <section className={`${CARD} space-y-3`} aria-labelledby="store-plans-list" data-store-plans={read.phase}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 id="store-plans-list" className="font-display text-xl text-card-foreground">{t({ message: "The plans", context: "the Store, Capital plans: the list's heading" })}</h3>
          {mayChange && !draft && plans.length < PLAN_LIMITS.rows ? (
            <button type="button" className={BTN_SECONDARY} onClick={() => setDraft({ ...EMPTY })} data-store-plan-add="">
              {t({ message: "Add a plan", context: "the Store, Capital plans: a button" })}
            </button>
          ) : null}
        </div>
        {read.phase === "loading" ? (
          <p className={HINT} role="status">{t({ message: "Reading the plans.", context: "the Store, Capital plans: while reading" })}</p>
        ) : read.phase === "failed" ? (
          <div className="space-y-2">
            <p className="text-sm text-destructive" data-store-plans-failed="">
              {read.message && !/^[a-z_]+$/.test(read.message) ? read.message : t({ message: "The plans could not be read just now.", context: "the Store, Capital plans: a read that failed" })}
            </p>
            <button type="button" className={BTN_SECONDARY} onClick={load}>{t({ message: "Try again", context: "the Store, Capital plans: a button after a failed read" })}</button>
          </div>
        ) : plans.length === 0 ? (
          <p className="text-sm text-foreground" data-store-plans-empty="">
            {mayChange
              ? t({ message: "No plan is linked yet. Add the first one with its title and link.", context: "the Store, Capital plans: an empty list, for someone who may add" })
              : t({ message: "No plan is linked for you yet.", context: "the Store, Capital plans: an empty list" })}
          </p>
        ) : (
          plans.map((p) => (
            <div key={p.id} className="store-figure space-y-1" data-store-plan={p.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <a className={`${LINK} font-display text-xl`} href={p.url} target="_blank" rel="noopener noreferrer" data-store-plan-link="">
                  {p.title}
                </a>
                <span className={CHIP_SOFT} data-store-plan-audience={p.audience}>{audienceWords(p.audience)}</span>
              </div>
              {p.note ? <p className="text-sm text-foreground">{p.note}</p> : null}
              <p className={HINT}>{t({ message: `Last saved ${dayText(p.updatedAt, i18n.locale || "en")}, by ${p.updatedBy}.`, context: "the Store, Capital plans: when a plan was last saved and by whom" })}</p>
              {mayChange && !draft ? (
                <div className="flex flex-wrap items-start gap-3">
                  <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => setDraft({ id: p.id, title: p.title, note: p.note, url: p.url, audience: p.audience })}>
                    {t({ message: "Change", context: "the Store, Capital plans: a button on a plan" })}
                  </button>
                  <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => takeOut(p)} data-store-plan-out={p.id}>
                    {t({ message: "Take out", context: "the Store, Capital plans: a button on a plan" })}
                  </button>
                </div>
              ) : null}
            </div>
          ))
        )}
        {said ? (
          <div className="flex flex-wrap items-end gap-2" role={said.alert ? "alert" : "status"} data-store-plans-said="">
            <p className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>{said.text}</p>
            {said.undo && !busy ? (
              <button type="button" className={BTN_SECONDARY} onClick={() => save(asSent(said.undo!), t({ message: "Put back as it was.", context: "the Store, Capital plans: after Undo" }), undefined)} data-store-plans-undo="">
                {t({ message: "Undo", context: "the Store, Capital plans: a button" })}
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

      {draft ? (
        <form
          className={`${CARD} space-y-3`}
          aria-labelledby="store-plan-form"
          data-store-plan-form=""
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <h3 id="store-plan-form" className="font-display text-xl text-card-foreground">
            {draft.id ? t({ message: "Change a plan", context: "the Store, Capital plans: the form's heading" }) : t({ message: "Add a plan", context: "the Store, Capital plans: the form's heading" })}
          </h3>
          <label className="block space-y-1">
            <span className={EYEBROW}>{t({ message: "Title", context: "the Store, Capital plans: a field" })}</span>
            <KitTextBox rows={1} className={FIELD} value={draft.title} maxLength={PLAN_LIMITS.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required />
          </label>
          <label className="block space-y-1">
            <span className={EYEBROW}>{t({ message: "Link, starting https://", context: "the Store, Capital plans: a field" })}</span>
            <input type="url" inputMode="url" className={FIELD} value={draft.url} maxLength={PLAN_LIMITS.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} required />
          </label>
          <label className="block space-y-1">
            <span className={EYEBROW}>{t({ message: "A line about it (optional)", context: "the Store, Capital plans: a field" })}</span>
            <KitTextBox rows={2} className={FIELD} value={draft.note} maxLength={PLAN_LIMITS.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
          </label>
          <fieldset className="space-y-1">
            <legend className={EYEBROW}>{t({ message: "Who may see it", context: "the Store, Capital plans: a choice" })}</legend>
            {(["store", "admins"] as const).map((a) => (
              <label key={a} className="flex flex-wrap items-end gap-2 text-sm text-foreground">
                <input type="radio" name="store-plan-audience" checked={draft.audience === a} onChange={() => setDraft({ ...draft, audience: a })} />
                {audienceWords(a)}
              </label>
            ))}
            <p className={HINT}>{t({ message: "Investors never see a capital plan here.", context: "the Store, Capital plans: under who may see it" })}</p>
          </fieldset>
          <p className={HINT}>{t({ message: "Saving changes only this list. Nothing is sent and no value moves. You can undo it.", context: "the Store, Capital plans: above the save button" })}</p>
          <div className="flex flex-wrap items-start gap-3">
            <button type="submit" className={BTN_PRIMARY} disabled={busy || !draft.title.trim() || !draft.url.trim()} data-store-plan-save="">
              {t({ message: "Save the plan", context: "the Store, Capital plans: a button" })}
            </button>
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => setDraft(null)}>
              {t({ message: "Cancel", context: "the Store, Capital plans: a button" })}
            </button>
          </div>
        </form>
      ) : null}

      <section className={`${CARD} space-y-2`} aria-labelledby="store-plans-elsewhere">
        <h3 id="store-plans-elsewhere" className="font-display text-xl text-card-foreground">{t({ message: "Beside these", context: "the Store, Capital plans: a heading for doors to related pages" })}</h3>
        <p className="text-sm text-foreground">
          <a className={LINK} href="/journey-to-launch?view=economics">{t({ message: "The village's economics", context: "the Store, Capital plans: a door" })}</a>
          {" "}
          <span className={HINT}>{t({ message: "what comes in, goes out and is held, in one view.", context: "the Store, Capital plans: after the economics door" })}</span>
        </p>
        <p className="text-sm text-foreground">
          <a className={LINK} href="/admin?place=stage&view=board">{t({ message: "The board's working documents", context: "the Store, Capital plans: a door" })}</a>
          {" "}
          <span className={HINT}>{t({ message: "the founding team's own links, kept on the Stage.", context: "the Store, Capital plans: after the board door" })}</span>
        </p>
      </section>
    </div>
  );
}
