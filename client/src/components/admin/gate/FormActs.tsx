/**
 * THE FORMS DESK'S ACTS, ON THE GATE'S CARD (the coordinator's audit of old and new screens, 2 Dec 2026: the Enquiries,
 * Join requests and Investors cards could only move a form one step on; Decline, Redirect, Remove, Tomorrow, Next week
 * and accepting a membership letter or a request to join lived only in the All forms room).
 *
 * A "Decide" box on the card holds the one status system (admin/formActs.ts, Rye no. 34) exactly as the All forms room
 * draws it (admin/SubmissionHandling.tsx `oneSystem`): the same routes, the same power and the same confirm steps.
 *
 *   Accept, Decline      the handling route marks it done, then the status route moves it; for a request to join the
 *                        status helper answers the request itself (the invitation, or a kind no). Each waits ten
 *                        seconds for Undo first (adminUndo.ts).
 *   Tomorrow, Next week  under review, and out of sight on this device until then (adminSnooze.ts).
 *   Redirect, Remove     a reason first, and an optional note, kept by the handling route and told to Sera when the
 *                        person's switch is on and the form is one of Sera's tasks; then in conversation, handed to a
 *                        person or a role, or taken out of the list. Each waits for Undo too.
 *
 * Every route here asks `intake.moderate`, the power the board's `mayMove` reads, so the box is drawn only for a reader
 * who holds it. Accepting an investor interest form stays "Let them in" (InboundBoard.tsx), which asks its own question.
 */
import { useEffect, useRef, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { REDIRECT_CHOICES, REMOVE_CHOICES, SCREEN_REASON_WORDS, type ScreenReason } from "@shared/memberTaskFeedback";
import type { InboundCard } from "@shared/gateInbound";
import { INVESTOR_INTEREST_FORM } from "@shared/investorInterest";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { putSubmissionStatus } from "@/components/admin/submissionStatus";
import { holdUndo } from "@/components/admin/adminUndo";
import { nextWeek, snoozeUntil, tomorrow } from "@/components/admin/adminSnooze";
import { FORM_ACTS, statusAlready, type FormAct } from "@/components/admin/formActs";
import GrowingTextField from "@/components/form/GrowingTextField";

type Mode = "remove" | "redirect";
type Targets = { people: { id: string; name: string }[]; roles: { id: string; name: string }[] };

/** Whether the box offers Accept: every kind but investor interest, whose acceptance is "Let them in". */
export const acceptsHere = (type: string): boolean => type !== INVESTOR_INTEREST_FORM;

function feedbackId(): string {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `fb-${id}`.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
}

export interface FormActsProps {
  card: InboundCard;
  first: string;
  /** The bearer the admin routes take. */
  token: string;
  /** Say what happened, in the board's live line. */
  onSaid: (line: string) => void;
  /** Read the board again. */
  onChanged: () => void;
}

export default function FormActs({ card, first, token, onSaid, onChanged }: FormActsProps) {
  const { t } = useLingui();
  const [mode, setMode] = useState<Mode | null>(null);
  const [reason, setReason] = useState<ScreenReason>("already_done");
  const [note, setNote] = useState("");
  const [to, setTo] = useState("");
  const [share, setShare] = useState(true);
  const [targets, setTargets] = useState<Targets | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const loaded = useRef(false);

  // The person's own switch and who a form can be handed to, read once, the first time a reason is asked.
  useEffect(() => {
    if (!mode || loaded.current) return;
    loaded.current = true;
    let gone = false;
    fetch(`${API_BASE}/member-tasks/me/feedback`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!gone && d && typeof d.on === "boolean") setShare(d.on); })
      .catch(() => undefined);
    fetch(`${API_BASE}/admin/submissions/hand-targets`, { headers: authHeaders(token) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!gone) setTargets({ people: Array.isArray(d?.people) ? d.people : [], roles: Array.isArray(d?.roles) ? d.roles : [] }); })
      .catch(() => { if (!gone) setTargets({ people: [], roles: [] }); });
    return () => { gone = true; };
  }, [mode, token]);

  const failed = t({ message: "That did not save. Nothing was changed.", context: "admin gate inbound, a decision that did not save" });
  const kept = t({ message: "The reason was kept, and the form is still here.", context: "admin gate inbound, the reason saved and the form not moved" });

  const postReason = async (action: "remove" | "redirect" | "done", extra: Record<string, unknown> = {}) => {
    const res = await fetch(`${API_BASE}/admin/submissions/${encodeURIComponent(card.id)}/handling`, {
      method: "POST",
      headers: authHeaders(token, { "Content-Type": "application/json" }),
      body: JSON.stringify({ action, feedbackId: feedbackId(), reason: action === "done" ? null : reason, note: note.trim() || null, share, seraTaskId: card.seraTaskId ?? null, ...extra }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(refusal(data, failed));
    return data as { sentence?: string };
  };

  /** Accept, Decline, Tomorrow or Next week: the one status system, as the All forms room presses it. */
  const settle = async (act: FormAct) => {
    if (busy) return;
    const effect = FORM_ACTS[act];
    setBusy(true);
    setProblem(null);
    try {
      const saved = effect.handling === "done" ? await postReason("done") : {};
      if (effect.status && !statusAlready(card.status, act)) {
        const moved = await putSubmissionStatus(token, card.id, effect.status, card.type);
        if (!moved) throw new Error(effect.handling ? kept : failed);
      }
      if (effect.snooze) snoozeUntil(card.id, effect.snooze === "tomorrow" ? tomorrow() : nextWeek());
      onSaid(
        act === "accept"
          ? t({ message: `Done. ${first}'s form is accepted.`, context: "admin gate inbound, said after Accept" })
          : act === "decline"
            ? t({ message: `Done. ${first}'s form is declined.`, context: "admin gate inbound, said after Decline" })
            : act === "tomorrow"
              ? t({ message: `${first}'s form is out of sight on this device until tomorrow.`, context: "admin gate inbound, said after Tomorrow" })
              : t({ message: `${first}'s form is out of sight on this device for a week.`, context: "admin gate inbound, said after Next week" }),
      );
      if (saved.sentence) setProblem(saved.sentence);
      onChanged();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : failed);
    }
    setBusy(false);
  };

  /** Redirect or Remove, once the reason is chosen. */
  const finish = async (action: Mode) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const [kind, id] = to.split(":");
      const saved = await postReason(action, action === "redirect" ? (kind === "p" ? { toUserId: id } : { toRoleId: id }) : {});
      if (action === "remove") {
        const res = await fetch(`${API_BASE}/admin/submissions/${encodeURIComponent(card.id)}`, { method: "DELETE", headers: authHeaders(token) });
        if (!res.ok) throw new Error(refusal(await res.json().catch(() => null), kept));
      } else if (!statusAlready(card.status, "redirect")) {
        const moved = await putSubmissionStatus(token, card.id, "in-conversation", card.type);
        if (!moved) throw new Error(kept);
      }
      setMode(null);
      setNote("");
      onSaid(
        action === "remove"
          ? t({ message: `Done. ${first}'s form is out of the list. The reason stays here.`, context: "admin gate inbound, said after Remove" })
          : t({ message: `Done. ${first}'s form is handed on and in conversation.`, context: "admin gate inbound, said after Redirect" }),
      );
      if (saved.sentence) setProblem(saved.sentence);
      onChanged();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : failed);
    }
    setBusy(false);
  };

  const key = `submission:${card.id}`;
  const flipShare = async () => {
    const next = !share;
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch(`${API_BASE}/member-tasks/me/feedback`, { method: "PUT", headers: authHeaders(token, { "Content-Type": "application/json" }), body: JSON.stringify({ on: next }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(data, t({ message: "That switch did not save.", context: "admin gate inbound, the Sera switch did not save" })));
      setShare(Boolean(data.on));
    } catch (err) {
      setProblem(err instanceof Error ? err.message : t({ message: "That switch did not save.", context: "admin gate inbound, the Sera switch did not save" }));
    }
    setBusy(false);
  };
  const open = (m: Mode) => {
    setMode(mode === m ? null : m);
    setReason(m === "redirect" ? "better_for_someone_else" : "already_done");
    setProblem(null);
  };
  const choices = mode === "redirect" ? REDIRECT_CHOICES : REMOVE_CHOICES;
  const ready = mode === "remove" || (mode === "redirect" && !!to);

  return (
    <details className="gate-move gate-decide" data-gate-decide={card.id}>
      <summary className="gate-open" aria-label={t({ message: `Decide on ${first}'s form`, context: "admin gate inbound, the box of the forms desk's acts" })}>
        <Trans context="admin gate inbound, the box of the forms desk's acts, short">Decide</Trans>
      </summary>
      <div className="gate-decide-body">
        <div className="gate-card-acts" role="group" aria-label={t({ message: `What to do with ${first}'s form`, context: "admin gate inbound, the forms desk's acts' group" })}>
          {acceptsHere(card.type) ? (
            <button type="button" className="gate-open" disabled={busy} data-gate-decide-act="accept" onClick={() => holdUndo(t({ message: "Accepting this.", context: "SubmissionHandling, the one status system: the undo line" }), () => { void settle("accept"); }, key)}>
              <Trans context="SubmissionHandling, the one status system: button">Accept</Trans>
            </button>
          ) : null}
          <button type="button" className="gate-open" disabled={busy} data-gate-decide-act="decline" onClick={() => holdUndo(t({ message: "Declining this.", context: "SubmissionHandling, the one status system: the undo line" }), () => { void settle("decline"); }, key)}>
            <Trans context="SubmissionHandling, the one status system: button">Decline</Trans>
          </button>
          <button type="button" className="gate-open" disabled={busy} data-gate-decide-act="tomorrow" onClick={() => void settle("tomorrow")}>
            <Trans context="SubmissionHandling, button">Tomorrow</Trans>
          </button>
          <button type="button" className="gate-open" disabled={busy} data-gate-decide-act="next-week" onClick={() => void settle("next-week")}>
            <Trans context="SubmissionHandling, button">Next week</Trans>
          </button>
          <button type="button" className="gate-open" disabled={busy} aria-expanded={mode === "redirect"} data-gate-decide-act="redirect" onClick={() => open("redirect")}>
            <Trans context="SubmissionHandling, button">Redirect</Trans>
          </button>
          <button type="button" className="gate-open" disabled={busy} aria-expanded={mode === "remove"} data-gate-decide-act="remove" onClick={() => open("remove")}>
            <Trans context="SubmissionHandling, button">Remove</Trans>
          </button>
        </div>
        <p className="gate-small">
          <Trans context="SubmissionHandling, the one status system: what the buttons do">Accept and Decline mark it done. Tomorrow and Next week keep it under review.</Trans>
          {card.type === "membership-request" ? (
            <> <Trans context="admin gate inbound, what accepting a request to join does">Accepting a request to join sends them an invitation; declining sends a short, kind no.</Trans></>
          ) : null}
        </p>
        {mode ? (
          <div className="gate-next" data-gate-decide-reason={mode}>
            <fieldset className="gate-decide-why">
              <legend className="gate-role">
                {mode === "remove" ? <Trans context="admin gate inbound, the reason's question for Remove">Why remove it?</Trans> : <Trans context="admin gate inbound, the reason's question for Redirect">Why hand it on?</Trans>}
              </legend>
              <div className="gate-card-acts">
                {choices.map((c) => (
                  <label key={c} className="gate-open">
                    <input type="radio" name={`gate-why-${card.id}`} value={c} checked={reason === c} onChange={() => setReason(c)} /> {SCREEN_REASON_WORDS[c]}
                  </label>
                ))}
              </div>
            </fieldset>
            {mode === "redirect" ? (
              <label className="gate-small gate-field">
                <Trans context="admin gate inbound, Redirect: who should have it">Who should have this?</Trans>
                {targets && targets.people.length === 0 && targets.roles.length === 0 ? (
                  <span className="gate-small"> <Trans context="admin gate inbound, Redirect: nobody to hand it to">No one is available to hand this to yet.</Trans></span>
                ) : null}
                <select className="gate-input" value={to} onChange={(e) => setTo(e.target.value)} data-gate-decide-to="">
                  <option value="">{t({ message: "Choose a person or a role", context: "admin gate inbound, Redirect: the empty choice" })}</option>
                  {targets?.people.length ? (
                    <optgroup label={t({ message: "A person", context: "SubmissionHandling, label" })}>
                      {targets.people.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.name || t({ message: "A member", context: "admin gate inbound, Redirect: a person with no name" })}</option>)}
                    </optgroup>
                  ) : null}
                  {targets?.roles.length ? (
                    <optgroup label={t({ message: "A role", context: "SubmissionHandling, label" })}>
                      {targets.roles.map((r) => <option key={r.id} value={`r:${r.id}`}>{r.name}</option>)}
                    </optgroup>
                  ) : null}
                </select>
              </label>
            ) : null}
            <label className="gate-small gate-field">
              <Trans context="admin gate inbound, the optional note">A note, if you want one</Trans>
              <GrowingTextField className="gate-input" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} data-gate-decide-note="" />
            </label>
            <p className="gate-small" data-gate-decide-does="">
              {mode === "remove" ? (
                <Trans context="admin gate inbound, what Remove does">This takes the form out of the list. The reason stays here.</Trans>
              ) : (
                <Trans context="admin gate inbound, what Redirect does">This keeps the form and marks it in conversation. Nothing is deleted.</Trans>
              )}{" "}
              {share ? <Trans context="admin gate inbound, Sera is told">Sera is told when this is one of Sera's tasks.</Trans> : <Trans context="admin gate inbound, Sera is not told">Sera is not told.</Trans>}
            </p>
            <label className="gate-small gate-check">
              <input type="checkbox" checked={share} disabled={busy} onChange={() => void flipShare()} data-gate-decide-share="" />{" "}
              <Trans context="admin gate inbound, the switch to tell Sera">Tell Sera, so it can learn from this reason</Trans>
            </label>
            <p className="gate-small">
              <button
                type="button"
                className="gate-retry gate-go"
                disabled={busy || !ready}
                data-gate-decide-confirm={mode}
                onClick={() => holdUndo(mode === "remove" ? t({ message: "Removing this form.", context: "admin gate inbound, the undo line for Remove" }) : t({ message: "Handing this on.", context: "admin gate inbound, the undo line for Redirect" }), () => { void finish(mode); }, key)}
              >
                {mode === "remove" ? <Trans context="admin gate inbound, Remove's press">Remove it</Trans> : <Trans context="admin gate inbound, Redirect's press">Hand it on</Trans>}
              </button>{" "}
              <button type="button" className="gate-retry" onClick={() => setMode(null)} data-gate-decide-cancel="">
                <Trans context="admin gate inbound, close the reason">Cancel</Trans>
              </button>
            </p>
          </div>
        ) : null}
        {problem ? <p className="gate-small" role="status" data-gate-decide-said="">{problem}</p> : null}
      </div>
    </details>
  );
}
