/**
 * RECEIVING: whether this member wants feedback, how they like it, and what
 * has arrived. Nobody can send them anything until they say yes here. What
 * arrives carries no author. Thanks and Not useful are the two answers a
 * member can give back, and tapping the chosen one again takes it back.
 */
import { useEffect, useState } from "react";
import {
  FEEDBACK_NOTE_MAX,
  FEEDBACK_STYLES,
  FEEDBACK_STYLE_LABELS,
  type FeedbackPrefs,
  type FeedbackReceived,
  type FeedbackResponse,
  type FeedbackStyle,
} from "@shared/journal";
import { getPrefs, problemText, putPrefs, receivedFeedback, respondFeedback } from "@/lib/journalApi";
import GrowingTextarea from "./GrowingTextarea";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, HINT, LABEL, dayLabel } from "./ui";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";

const RESPONSE_TEXT: Record<Exclude<FeedbackResponse, "none">, MessageDescriptor> = {
  thanks: msg({ message: "Thanks", context: "received feedback, answer button: thanks" }),
  "not-useful": msg({ message: "Not useful", context: "received feedback, answer button: not useful" }),
};

export default function FeedbackReceiving() {
  const { t, i18n } = useLingui();
  const [prefs, setPrefs] = useState<FeedbackPrefs>({ open: false, style: "gentle", note: "" });
  // True only once the member's own settings were READ. A failed read leaves
  // it false, so the defaults above can never be saved over the real row: a
  // member who had said Yes and tapped Save after a blip would otherwise be
  // closed to feedback with their note erased, and told it saved.
  const [loaded, setLoaded] = useState(false);
  const [prefsProblem, setPrefsProblem] = useState<string | null>(null);
  const [prefsTry, setPrefsTry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ ok: boolean; text: string } | null>(null);
  const [received, setReceived] = useState<FeedbackReceived[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setPrefsProblem(null);
    getPrefs()
      .then((p) => {
        if (!live) return;
        // No row yet is a real answer: the defaults ARE this member's settings.
        if (p) setPrefs({ open: !!p.open, style: p.style, note: p.note ?? "" });
        setLoaded(true);
      })
      .catch((err) => {
        if (!live) return;
        setPrefsProblem(problemText(err, t({ message: "Your feedback settings could not be read just now, so they cannot be changed yet.", context: "received feedback, settings failed to load" })));
      });
    return () => {
      live = false;
    };
  }, [prefsTry]);

  useEffect(() => {
    let live = true;
    receivedFeedback()
      .then((r) => live && setReceived(r))
      .catch((err) => {
        if (!live) return;
        setReceived([]);
        setProblem(problemText(err, t({ message: "What has arrived for you could not be read just now.", context: "received feedback, the received list failed to load" })));
      });
    return () => {
      live = false;
    };
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loaded) return;
    setSaving(true);
    setSaved(null);
    try {
      await putPrefs({ ...prefs, note: prefs.note.slice(0, FEEDBACK_NOTE_MAX) });
      setSaved({ ok: true, text: prefs.open ? t({ message: "Saved. People can now send you feedback.", context: "received feedback, settings saved, open" }) : t({ message: "Saved. Nobody can send you feedback.", context: "received feedback, settings saved, closed" }) });
    } catch (err) {
      setSaved({ ok: false, text: problemText(err, t({ message: "That did not save. Try again in a moment.", context: "received feedback, settings failed to save" })) });
    } finally {
      setSaving(false);
    }
  };

  const respond = async (id: string, response: FeedbackResponse) => {
    const before = received;
    setReceived((was) => (was ?? []).map((r) => (r.id === id ? { ...r, response } : r)));
    try {
      await respondFeedback(id, response);
    } catch (err) {
      setReceived(before);
      setProblem(problemText(err, t({ message: "Your answer did not reach the journal. Try again in a moment.", context: "received feedback, an answer failed to send" })));
    }
  };

  return (
    <section aria-labelledby="fb-receiving" className="space-y-4">
      <h2 id="fb-receiving" className="font-display text-xl font-bold text-foreground">
        <Trans context="FeedbackReceiving, h2">Receiving
      </Trans></h2>

      <form onSubmit={save} className={`${CARD} space-y-4`} aria-busy={!loaded && !prefsProblem}>
        {prefsProblem ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-destructive">
              {prefsProblem}
            </p>
            <button type="button" className={BTN_SECONDARY} onClick={() => setPrefsTry((n) => n + 1)}>
              <Trans context="FeedbackReceiving, button">Retry
            </Trans></button>
          </div>
        ) : (
          // Locked until the member's own settings have been read.
          <fieldset disabled={!loaded} className="space-y-4">
            <fieldset>
              <legend className={LABEL}><Trans context="FeedbackReceiving, legend">Do you want to receive feedback?</Trans></legend>
              <div className="mt-2 flex gap-2">
                {([
                  [true, t({ message: "Yes", context: "received feedback, 'Do you want to receive feedback?' answer yes" })],
                  [false, t({ message: "Not now", context: "received feedback, 'Do you want to receive feedback?' answer not now" })],
                ] as const).map(([v, label]) => (
                  <label
                    key={String(v)}
                    className={`relative inline-flex min-h-11 cursor-pointer items-center rounded-xl border px-4 font-semibold ${
                      prefs.open === v ? "border-teal-deep bg-teal-deep/10 text-foreground" : "border-border bg-card text-foreground"
                    }`}
                  >
                    <input
                      type="radio"
                      name="feedback-open"
                      checked={prefs.open === v}
                      onChange={() => setPrefs({ ...prefs, open: v })}
                      className="sr-only"
                    />
                    <span aria-hidden="true" className="key-ring ring-teal-deep" />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="fb-style" className={LABEL}>
                <Trans context="FeedbackReceiving, label">How should it be written?
              </Trans></label>
              <select
                id="fb-style"
                value={prefs.style}
                onChange={(e) => setPrefs({ ...prefs, style: e.target.value as FeedbackStyle })}
                className="mt-1 min-h-11 w-full rounded-lg border border-border bg-background px-3 text-foreground outline-none focus:ring-2 focus:ring-ring"
              >
                {FEEDBACK_STYLES.map((s) => (
                  <option key={s} value={s}>
                    {FEEDBACK_STYLE_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="fb-note" className={LABEL}>
                <Trans context="FeedbackReceiving, label">How I like to receive feedback
              </Trans></label>
              <p id="fb-note-hint" className={HINT}>
                <Trans context="FeedbackReceiving, p">Shown to the people who can write to you.
              </Trans></p>
              <div className="mt-1">
                <GrowingTextarea
                  id="fb-note"
                  aria-describedby="fb-note-hint"
                  value={prefs.note}
                  onValue={(note) => setPrefs({ ...prefs, note })}
                  minRows={2}
                  maxLength={FEEDBACK_NOTE_MAX}
                />
              </div>
              <p className="mt-1 text-right text-xs text-muted-foreground">
                {prefs.note.length} / {FEEDBACK_NOTE_MAX}
              </p>
            </div>
          </fieldset>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className={BTN_PRIMARY} disabled={saving || !loaded}>
            {saving ? t({ message: "Saving...", context: "received feedback, save button while saving" }) : t({ message: "Save", context: "received feedback, save the settings" })}
          </button>
          {saved && (
            <p role={saved.ok ? "status" : "alert"} className={`text-sm ${saved.ok ? "text-open" : "text-destructive"}`}>
              {saved.text}
            </p>
          )}
        </div>
      </form>

      <div>
        <h3 className="font-semibold text-foreground"><Trans context="FeedbackReceiving, h3">What has arrived</Trans></h3>
        {problem && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {problem}
          </p>
        )}
        {received !== null && received.length === 0 && !problem && (
          <p className={`${HINT} mt-2`}><Trans context="FeedbackReceiving, p">Nothing yet. Feedback arrives unsigned on Monday mornings, village time.</Trans></p>
        )}
        <ul className="mt-2 space-y-3">
          {(received ?? []).map((r) => (
            <li key={r.id} className={CARD}>
              <p className="whitespace-pre-wrap text-foreground">{r.message}</p>
              <p className="mt-2 text-xs text-muted-foreground"><Trans context="FeedbackReceiving, p">Arrived {dayLabel(r.deliveredAt)}</Trans></p>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t({ message: "Your answer to this feedback", context: "FeedbackReceiving, aria-label" })}>
                {(Object.keys(RESPONSE_TEXT) as Exclude<FeedbackResponse, "none">[]).map((resp) => (
                  <button
                    key={resp}
                    type="button"
                    aria-pressed={r.response === resp}
                    onClick={() => void respond(r.id, r.response === resp ? "none" : resp)}
                    className={`inline-flex min-h-11 items-center rounded-xl border px-4 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-deep ${
                      r.response === resp ? "border-teal-deep bg-teal-deep text-white" : "border-border bg-card text-foreground"
                    }`}
                  >
                    {i18n._(RESPONSE_TEXT[resp])}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
