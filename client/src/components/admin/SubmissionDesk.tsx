/**
 * The submissions toolbar: the filter, named views, and a bulk action.
 *
 * One reason and one note cover every selected request. The reason is posted
 * once per request to the handling route. Redirect does not delete.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { REDIRECT_CHOICES, REMOVE_CHOICES, SCREEN_REASON_WORDS, type ScreenReason } from "@shared/memberTaskFeedback";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { FORM_TYPES, putSubmissionStatus } from "@/components/admin/submissionStatus";
import { readSavedViews, rememberView, type SavedView } from "./savedViews";
import { holdUndo } from "./adminUndo";
import { Trans, useLingui } from "@lingui/react/macro";

const TAP = "inline-flex min-h-[44px] items-center justify-center rounded-lg px-3 text-sm font-medium";

interface Row { id: string; type: string; data: Record<string, unknown> }

const PickContext = createContext<{ picked: Set<string>; toggle: (id: string) => void } | null>(null);

export function Pick({ id }: { id: string }) {
  const { t } = useLingui();
  const ctx = useContext(PickContext);
  if (!ctx) return null;
  return (
    <input
      type="checkbox"
      aria-label={t({ message: "Select this request", context: "SubmissionDesk, aria-label" })}
      className="mt-3 h-11 w-11 shrink-0"
      checked={ctx.picked.has(id)}
      onClick={(e) => e.stopPropagation()}
      onChange={() => ctx.toggle(id)}
    />
  );
}

function prettyType(value: string) {
  return value.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function feedbackId(): string {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `fb-${id}`.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
}

export default function SubmissionDesk({
  password, filter, onFilter, rows, onChanged, children,
}: {
  password: string;
  filter: string;
  onFilter: (next: string) => void;
  rows: Row[];
  onChanged: () => void;
  children: ReactNode;
}) {
  const { t } = useLingui();
  const [picked, setPicked] = useState<string[]>([]);
  const [views, setViews] = useState<SavedView[]>(() => readSavedViews());
  const [viewName, setViewName] = useState("");
  const [mode, setMode] = useState<"remove" | "redirect" | "done" | null>(null);
  const [reason, setReason] = useState<ScreenReason>("already_done");
  const [note, setNote] = useState("");
  const [to, setTo] = useState("");
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [roles, setRoles] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const chosen = new Set(picked);
  const targets = rows.filter((row) => chosen.has(row.id));

  useEffect(() => {
    let gone = false;
    fetch(`${API_BASE}/admin/submissions/hand-targets`, { headers: authHeaders(password) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (gone || !d) return;
        setPeople(Array.isArray(d.people) ? d.people : []);
        setRoles(Array.isArray(d.roles) ? d.roles : []);
      })
      .catch(() => {});
    return () => { gone = true; };
  }, [password]);

  const toggle = (id: string) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const run = async () => {
    if (busy || targets.length === 0) return;
    if (mode === "redirect" && !to) return;
    setBusy(true);
    setProblem(null);
    const [kind, who] = to.split(":");
    let done = 0;
    try {
      for (const row of targets) {
        const res = await fetch(`${API_BASE}/admin/submissions/${encodeURIComponent(row.id)}/handling`, {
          method: "POST",
          headers: authHeaders(password, { "Content-Type": "application/json" }),
          body: JSON.stringify({
            action: mode,
            feedbackId: feedbackId(),
            reason: mode === "done" ? null : reason,
            note: note.trim() || null,
            share: true,
            data: row.data,
            ...(mode === "redirect" ? (kind === "p" ? { toUserId: who } : { toRoleId: who }) : {}),
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(refusal(body, t({ message: "That reason did not save. The rest were left as they were.", context: "submission desk, reason did not save" })));
        if (mode === "remove") {
          const removed = await fetch(`${API_BASE}/admin/submissions/${encodeURIComponent(row.id)}`, { method: "DELETE", headers: authHeaders(password) });
          if (!removed.ok) throw new Error(t({ message: "The reason was kept, and that request is still here.", context: "submission desk, reason kept, request still here" }));
        } else {
          const status = mode === "done" ? "accepted" : "in-conversation";
          const moved = await putSubmissionStatus(password, row.id, status, row.type, {}, row as any);
          if (!moved) throw new Error(t({ message: "The reason was kept, and that request is still here.", context: "submission desk, reason kept, request still here" }));
        }
        done += 1;
      }
      setPicked([]);
      setMode(null);
      setNote("");
      onChanged();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : t({ message: "That did not finish.", context: "submission desk, bulk action did not finish" }));
      if (done > 0) onChanged();
    }
    setBusy(false);
  };

  return (
    <PickContext.Provider value={{ picked: chosen, toggle }}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xl font-bold text-gray-900"><Trans context="SubmissionDesk, h2">Form Submissions</Trans></h2>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          <select
            value={filter}
            onChange={(e) => onFilter(e.target.value)}
            aria-label={t({ message: "Form type", context: "SubmissionDesk, aria-label" })}
            className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-gray-200 px-3 text-base text-gray-900 sm:flex-none sm:text-sm"
          >
            <option value="all"><Trans context="submission desk, form type filter">All types</Trans></option>
            {FORM_TYPES.map((ft) => <option key={ft} value={ft}>{prettyType(ft)}</option>)}
          </select>
          <button type="button" onClick={onChanged} aria-label={t({ message: "Look again for new submissions", context: "submission desk, look again button, spoken name" })} className={`${TAP} border border-gray-200 bg-white text-gray-900`}><Trans context="SubmissionDesk, button">Look again</Trans></button>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="text-sm text-gray-700">
          <span className="sr-only"><Trans context="SubmissionDesk, span">Name this view</Trans></span>
          <input value={viewName} maxLength={40} placeholder={t({ message: "Name this view", context: "SubmissionDesk, placeholder" })} onChange={(e) => setViewName(e.target.value)} className="min-h-[44px] rounded-lg border border-gray-200 px-3 text-base text-gray-900" />
        </label>
        <button
          type="button"
          className={`${TAP} border border-gray-300 bg-white text-gray-900`}
          onClick={() => { setViews(rememberView(viewName, filter)); setViewName(""); }}
        >
          <Trans context="SubmissionDesk, button">Save this view
        </Trans></button>
        {views.map((view) => (
          <button key={view.name} type="button" className={`${TAP} border border-gray-200 bg-white text-gray-900`} onClick={() => onFilter(view.filter)}>
            {view.name}
          </button>
        ))}
      </div>
      {targets.length > 0 && (
        <div className="mb-4 rounded-xl border border-gray-200 bg-gray-50 p-3 max-sm:sticky max-sm:bottom-3 max-sm:z-30">
          <p className="text-sm text-gray-900"><Trans context="SubmissionDesk, p">{targets.length} selected. The reason you pick applies to every form you selected.</Trans></p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={`${TAP} bg-teal-deep text-white`} onClick={() => setMode("done")}><Trans context="SubmissionDesk, button">Done</Trans></button>
            <button type="button" className={`${TAP} border border-gray-300 bg-white text-gray-900`} onClick={() => { setMode("remove"); setReason("already_done"); }}><Trans context="SubmissionDesk, button">Remove</Trans></button>
            <button type="button" className={`${TAP} border border-gray-300 bg-white text-gray-900`} onClick={() => { setMode("redirect"); setReason("better_for_someone_else"); }}><Trans context="SubmissionDesk, button">Redirect</Trans></button>
            <button type="button" className={`${TAP} admin-nowrap border border-gray-300 bg-white text-gray-900`} onClick={() => setPicked(rows.map((row) => row.id))}><Trans context="SubmissionDesk, button">Select all</Trans></button>
          </div>
          {mode && mode !== "done" && (
            <fieldset className="mt-3">
              <legend className="text-sm font-medium text-gray-900">{mode === "remove" ? t({ message: "Why remove them?", context: "submission desk, question when removing" }) : t({ message: "Why hand them on?", context: "submission desk, question when handing on" })}</legend>
              <div className="mt-2 flex flex-wrap gap-1">
                {(mode === "remove" ? REMOVE_CHOICES : REDIRECT_CHOICES).map((c) => (
                  <label key={c} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-900">
                    <input type="radio" name="bulk-why" value={c} checked={reason === c} onChange={() => setReason(c)} />
                    {SCREEN_REASON_WORDS[c]}
                  </label>
                ))}
              </div>
              {mode === "redirect" && (
                <label className="mt-2 block text-sm text-gray-700">
                  <Trans context="submission desk, hand on field">Who should have these?</Trans>
                  <select className="mt-1 block min-h-[44px] w-full rounded-lg border border-gray-200 bg-white px-3 text-base text-gray-900" value={to} onChange={(e) => setTo(e.target.value)}>
                    <option value=""><Trans context="submission desk, hand on picker placeholder">Choose a person or a role</Trans></option>
                    {people.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name || t({ message: "A member", context: "submission desk, a person with no name in the picker" })}</option>)}
                    {roles.map((r) => <option key={r.id} value={`r:${r.id}`}>{r.name}</option>)}
                  </select>
                </label>
              )}
              <label className="mt-2 block text-sm text-gray-700">
                <Trans context="submission desk, note field">A note, if you want one</Trans>
                <textarea className="mt-1 block min-h-20 w-full rounded-lg border border-gray-200 px-3 py-2 text-base" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              <p className="mt-2 text-sm text-gray-700">
                {mode === "remove" ? t({ message: "This takes the selected requests out of the list.", context: "submission desk, what removing does" }) : t({ message: "This keeps them and marks them in conversation. Nothing is deleted.", context: "submission desk, what handing on does" })}
              </p>
            </fieldset>
          )}
          {mode && (
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={`${TAP} bg-teal-deep text-white disabled:opacity-40`} disabled={busy || (mode === "redirect" && !to)} onClick={() => holdUndo(t({ message: `Applying this to ${targets.length} requests.`, context: "submission desk, undo line while a bulk action waits" }), () => { void run(); }, `submissions:${targets.map((row) => row.id).join(",")}`)}>
                {mode === "done" ? t({ message: "Mark them done", context: "submission desk, apply button" }) : mode === "remove" ? t({ message: "Remove them", context: "submission desk, apply button" }) : t({ message: "Hand them on", context: "submission desk, apply button" })}
              </button>
              <button type="button" className={`${TAP} border border-gray-300 bg-white text-gray-900`} onClick={() => setMode(null)}><Trans context="SubmissionDesk, button">Cancel</Trans></button>
            </div>
          )}
          {problem && <p role="alert" className="mt-2 text-sm text-gray-900">{problem}</p>}
        </div>
      )}
      {children}
    </PickContext.Provider>
  );
}
