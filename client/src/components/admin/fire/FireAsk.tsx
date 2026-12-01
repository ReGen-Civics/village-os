/**
 * "WANT MORE TO DO HERE?" ON THE FIRE (6B item 4; the lead, 1 Dec 2026: "Yes for everyone, then they can use Scarlet to
 * plain language say what they're wanting and she'll say what powers they need to request").
 *
 * For every member, whatever waits. The door opens the village guide here, with the ask already in her box for the
 * member to finish in their own words. She answers from their own catalogue (server/routes/powerGuide.ts) and names the
 * powers or roles that fit; each one she names is a link to where it is asked for: /powers, or /roles. She never grants
 * anything and never raises a hand: the page says so, and the asking stays on /powers.
 *
 * When the guide cannot answer (no key, a limit), the box says so and the powers page is still one press away.
 */
import { useRef, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, FIELD, HINT } from "@/components/journey/look";
import { inboxHeaders } from "@/components/reviewInbox/useReviewInbox";
import { useGuideName } from "@/hooks/useGuideName";
import GrowingTextField from "@/components/form/GrowingTextField";
import { POWER_ASK_MAX, POWERS_PAGE, type PowerGuideAnswer } from "@shared/powerGuide";

type Turn = { role: "user"; content: string } | { role: "assistant"; content: string; answer: PowerGuideAnswer };

export default function FireAsk() {
  const { t } = useLingui();
  const guide = useGuideName().name;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  const start = () => {
    setOpen(true);
    if (!draft) setDraft(t({ message: "I'd like to do more here. I want to ", context: "the Fire, the ask already in the guide's box, for the member to finish" }));
    // The box takes the cursor at the end of the ask, so the member goes straight on in their own words.
    requestAnimationFrame(() => {
      const el = box.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const send = async () => {
    const words = draft.trim();
    if (!words || busy) return;
    const next: Turn[] = [...turns, { role: "user", content: words }];
    setTurns(next);
    setDraft("");
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/guide/powers", {
        method: "POST",
        headers: { ...inboxHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.map((x) => ({ role: x.role, content: x.content })) }),
      });
      const d = (await r.json().catch(() => ({}))) as Partial<PowerGuideAnswer> & { error?: string };
      if (!r.ok || typeof d.reply !== "string") {
        setError(typeof d.error === "string" && d.error ? d.error : t({ message: "The guide could not answer just now. Try again in a moment.", context: "the Fire, the guide's ask failed" }));
        setDraft(words);
        setTurns(turns);
        return;
      }
      setTurns([...next, { role: "assistant", content: d.reply, answer: d as PowerGuideAnswer }]);
    } catch {
      setError(t({ message: "The guide could not answer just now. Try again in a moment.", context: "the Fire, the guide's ask failed" }));
      setDraft(words);
      setTurns(turns);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <p className="fire-ask" data-fire-ask="">
        <button type="button" className="fire-ask-door" onClick={start}>
          <Trans context="the Fire, the door for every member: ask the guide which power or role fits">Want more to do here? Ask {guide} which power or role fits</Trans>
        </button>
      </p>
    );
  }

  return (
    <section className="fire-ask-panel space-y-3" data-fire-ask="open" aria-labelledby="fire-ask-title">
      <h3 id="fire-ask-title" className="font-display text-xl text-foreground">
        <Trans context="the Fire, the guide's ask: its heading">Ask {guide} which power or role fits</Trans>
      </h3>
      <p className={HINT}>
        <Trans context="the Fire, the guide's ask: what she does and does not do">Say what you want to do here, and {guide} names the powers or roles that fit and how each one opens. She never grants anything: you ask on the powers page, and the people who hold a power answer.</Trans>
      </p>
      {turns.length > 0 ? (
        <ol className="space-y-3" data-fire-ask-turns="">
          {turns.map((turn, i) =>
            turn.role === "user" ? (
              <li key={i} className="fire-ask-said">
                {turn.content}
              </li>
            ) : (
              <li key={i} className="fire-ask-reply space-y-2" data-fire-ask-reply="">
                <p className="text-base text-foreground">{turn.content}</p>
                {turn.answer.powers.length > 0 || turn.answer.roles.length > 0 ? (
                  <ul className="fire-foot" aria-label={t({ message: "What fits", context: "the Fire, the guide's ask: the powers and roles she named" })}>
                    {turn.answer.powers.map((p) => {
                      const label = p.label;
                      return (
                        <li key={p.key}>
                          <a href={POWERS_PAGE} className={CHIP_SOFT} data-fire-ask-power={p.key}>
                            {p.held ? <Trans context="the Fire, the guide's ask: a power the member holds">{label} (yours already)</Trans> : label}
                          </a>
                        </li>
                      );
                    })}
                    {turn.answer.roles.map((name) => (
                      <li key={name}>
                        <a href="/roles" className={CHIP_SOFT} data-fire-ask-role={name}>
                          {name}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ),
          )}
        </ol>
      ) : null}
      <label className="sr-only" htmlFor="fire-ask-box">
        <Trans context="the Fire, the guide's ask: the box's name for a screen reader">What you want to do here</Trans>
      </label>
      <GrowingTextField
        id="fire-ask-box"
        ref={box}
        className={FIELD}
        rows={3}
        maxLength={POWER_ASK_MAX}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
        }}
        data-fire-ask-box=""
      />
      {error ? (
        <p className={HINT} role="alert" data-fire-ask-error="">
          {error}
        </p>
      ) : null}
      <div className="fire-foot">
        <button type="button" className={BTN_PRIMARY} disabled={busy || !draft.trim()} onClick={() => void send()} data-fire-ask-send="">
          {busy ? <Trans context="the Fire, the guide's ask while she answers">{guide} is reading</Trans> : <Trans context="the Fire, the guide's ask: send">Ask {guide}</Trans>}
        </button>
        <a href={POWERS_PAGE} className={BTN_SECONDARY} data-fire-ask-powers="">
          <Trans context="the Fire, the guide's ask: the page where powers are asked for">Open the powers page</Trans>
        </a>
      </div>
    </section>
  );
}
