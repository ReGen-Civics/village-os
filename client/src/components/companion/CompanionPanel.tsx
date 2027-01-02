/**
 * THE COMPANION PANEL (plan 5.4; Wave 4, 2026-09-28). Lazy: `Companion.tsx`
 * imports it the first time somebody presses Ask.
 *
 * It talks to `POST /api/agent/ask` (server/routes/companion.ts) and says
 * what the server says. Three things it shows that a chat box would not:
 *
 *   WHERE AN ANSWER CAME FROM. A reply from the record says so in its own
 *   first sentence, and every reply lists what was read, in words.
 *
 *   THE LINE BEFORE A MODEL. When the server hands back `consent`, the panel
 *   shows its one line, naming the model provider and whoever holds the key,
 *   with "Agree" and "Not now". Agreeing records the yes to exactly that line
 *   and asks the last question again; nothing the member typed went to a
 *   model before that.
 *
 *   A WAY TO TAKE IT BACK. Once agreed, the panel says to whom and offers
 *   "Take back my yes".
 *
 * No number is shown and nothing is counted: the canvas's R55 line holds here.
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { X } from "lucide-react";
import { CANVAS_BLOCKS, type CanvasBlockId } from "@shared/governanceCanvas";
import { authToken } from "@/lib/gameApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n as coreI18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import BreathingLoader from "@/components/natural/BreathingLoader";
import ChatComposer from "@/components/chat/ChatComposer";
import { useChatDraft } from "@/components/chat/chatDraft";

const headers = (): Record<string, string> => {
  const t = authToken();
  // The server says the line before a model in the reader's language.
  const base = { "Content-Type": "application/json", "X-Village-Locale": coreI18n.locale };
  return t ? { ...base, Authorization: `Bearer ${t}` } : base;
};

/** The one line, as the server words it. */
export interface CompanionLine {
  provider: string;
  operator: string;
  source: string;
  sentence: string;
}

interface Consulted {
  ownRecord?: string[];
  references?: string[];
  readers?: string[];
}

interface Turn {
  role: "user" | "assistant";
  content: string;
  consulted?: Consulted;
  /** Which guide gave this answer, sent back so one guide is never handed what the other said. */
  guide?: string;
  /** A line the panel wrote itself (a refusal, a note). Never sent back to the server. */
  local?: boolean;
}

/** What each reader is called on the page. A key missing here is printed as it comes. */
const READ_FROM: Record<string, MessageDescriptor> = {
  "canvas.answers": msg({ message: "the village's canvas", context: "guide panel, what the guide read from, the canvas answers" }),
  "canvas.library": msg({ message: "Canvas Resources and the shelf", context: "guide panel, what the guide read from, the canvas library" }),
  "matrix.rows": msg({ message: "the Decision Matrix", context: "guide panel, what the guide read from, the matrix rows" }),
  "events.week": msg({ message: "the calendar", context: "guide panel, what the guide read from, this week's events" }),
  "record.decisions": msg({ message: "the decision record", context: "guide panel, what the guide read from, the decisions" }),
  "roles.all": msg({ message: "the roles", context: "guide panel, what the guide read from, every role" }),
  "seats.vacant": msg({ message: "the roles", context: "guide panel, what the guide read from, open roles" }),
  "circles.all": msg({ message: "the circles", context: "guide panel, what the guide read from, the circles" }),
  "quests.library": msg({ message: "the quests", context: "guide panel, what the guide read from, the quests" }),
  "badges.all": msg({ message: "the badges", context: "guide panel, what the guide read from, the badges" }),
};

/** A refusal in the member's words, by the status and the server's own sentence. */
export function askFailure(status: number | null, body: { error?: unknown; message?: unknown } | null): string {
  if (status === 401) return coreI18n._(msg({ message: "Sign in to ask.", context: "guide panel, shown when the reader is signed out" }));
  if (typeof body?.message === "string" && body.message) return body.message;
  if (status === 429 && typeof body?.error === "string") return body.error;
  if (status === 503) return coreI18n._(msg({ message: "The guide cannot answer in its own words right now: the model is not reachable or today's answers are used up. Ask again later.", context: "guide panel, shown when the model cannot answer" }));
  if (status === 502) return coreI18n._(msg({ message: "The model did not answer. Ask again in a moment.", context: "guide panel, shown when the model gave no answer" }));
  if (status === null) return coreI18n._(msg({ message: "That did not reach the server.", context: "guide panel, network failure" }));
  return typeof body?.error === "string" && body.error ? body.error : coreI18n._(msg({ message: "That did not work. Ask again in a moment.", context: "guide panel, shown when the ask failed for another reason" }));
}

/** Under this height (px) the panel drops its footnote. */
const SHORT_PANEL = 260;

export default function CompanionPanel({ block, onClose }: { block: CanvasBlockId | null; onClose: () => void }) {
  const { t, i18n } = useLingui();
  const name = block ? CANVAS_BLOCKS[block].name : null;
  const [turns, setTurns] = useState<Turn[]>([
    {
      role: "assistant",
      content: name
        ? t({ message: `Ask about ${name}. The guide reads what the village adopted for it and its last reading first, then the shelf.`, context: "guide panel, the first line when a block is chosen" })
        : t({ message: "Ask about the canvas. The guide reads what the village adopted and its readings first, then the shelf.", context: "guide panel, the first line with no block chosen" }),
    },
  ]);
  // One draft per block, kept in this tab: closing the panel and asking again opens on the same words.
  const [draft, setDraft] = useChatDraft(`canvas-companion:${block ?? "canvas"}`);
  const [busy, setBusy] = useState(false);
  /** The line waiting for a yes, if the last answer came back with one. */
  const [line, setLine] = useState<CompanionLine | null>(null);
  const [notNow, setNotNow] = useState(false);
  /** The member's standing yes, if any, as the server holds it. */
  const [agreed, setAgreed] = useState<{ provider: string; at: string } | null>(null);
  const [lineError, setLineError] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // A very short panel (a small phone with its keyboard up) keeps the conversation and the box, and lets the
  // footnote go until there is room again (QA round 3 on #1885, finding 5).
  const [short, setShort] = useState(false);
  useEffect(() => {
    const el = panel.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setShort(el.getBoundingClientRect().height < SHORT_PANEL));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    input.current?.focus();
    fetch("/api/agent/companion", { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setAgreed(d?.consent ? { provider: String(d.consent.provider), at: String(d.consent.at) } : null))
      .catch(() => setAgreed(null));
  }, []);

  const ask = async (thread: Turn[]) => {
    setBusy(true);
    try {
      const r = await fetch("/api/agent/ask", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          messages: thread.filter((t) => !t.local).map(({ role, content, guide }) => ({ role, content, guide })),
          block,
        }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        setTurns((t) => [...t, { role: "assistant", content: askFailure(r.status, d), local: true }]);
        return;
      }
      const reply: Turn = { role: "assistant", content: String(d?.reply ?? ""), consulted: d?.consulted, guide: d?.guide?.id };
      // The guide the member chose cannot be reached: who answered instead is said before the answer.
      const before: Turn[] = d?.note ? [{ role: "assistant", content: d.note, local: true }] : [];
      const extra: Turn[] = d?.draft
        ? [{ role: "assistant", content: t({ message: "The guide drafted an answer to a gathering for you. It waits for your yes in your profile.", context: "guide panel, note after the guide drafted an answer to a gathering" }), local: true }]
        : [];
      setTurns((t) => [...t, ...before, reply, ...extra]);
      setLine(d?.consent?.required ? d.consent : null);
      // Each answer that asks for a yes says "agree to the line below", so the
      // line comes back with it: "Not now" holds for that answer only (audit of
      // Wave 4; it used to hide the line until the panel was closed and opened).
      if (d?.consent?.required) setNotNow(false);
    } catch {
      setTurns((t) => [...t, { role: "assistant", content: askFailure(null, null), local: true }]);
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    const content = draft.trim();
    if (!content || busy) return;
    const thread: Turn[] = [...turns, { role: "user", content }];
    setTurns(thread);
    setDraft("");
    void ask(thread);
  };

  /** Yes to the line shown, then the last question again, now that a model may answer it. */
  const agree = async () => {
    if (!line) return;
    setLineError(null);
    try {
      const r = await fetch("/api/agent/companion/consent", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ provider: line.provider, operator: line.operator, source: line.source }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) {
        setLineError(askFailure(r.status, d));
        if (d?.disclosure) setLine(d.disclosure);
        return;
      }
      setLine(null);
      setAgreed(d?.consent ? { provider: String(d.consent.provider), at: String(d.consent.at) } : null);
      let last = -1;
      turns.forEach((t, i) => {
        if (t.role === "user") last = i;
      });
      if (last >= 0) void ask(turns.slice(0, last + 1));
    } catch {
      setLineError(askFailure(null, null));
    }
  };

  const takeBack = async () => {
    try {
      const r = await fetch("/api/agent/companion/consent", { method: "DELETE", headers: headers() });
      if (r.ok) setAgreed(null);
    } catch {
      // Nothing changed on the server, so the page says nothing changed.
    }
  };

  const readFrom = (c?: Consulted): string => {
    const read = (c?.readers ?? []).map((k) => (READ_FROM[k] ? i18n._(READ_FROM[k]) : k));
    const refs = c?.references ?? [];
    const parts: string[] = [];
    const readList = read.join("; ");
    const shelfList = refs.join("; ");
    if (read.length) parts.push(t({ message: `Read from ${readList}.`, context: "guide panel, footnote naming what the guide read from" }));
    if (refs.length) parts.push(t({ message: `Shelf: ${shelfList}.`, context: "guide panel, footnote naming the shelf pages the guide used" }));
    return parts.join(" ");
  };

  // On a phone the tab bar (z-50, portaled after #root) and the shortcut
  // button (z-[60]) sit over the bottom of the screen, so the panel docks
  // above the bar and layers at z-[70], the modal rule in MobileFab.tsx.
  // From md up the bar is gone and --tabbar-h is 0. It docks on the LEFT of a
  // phone, where the companions stand since 4 Dec 2026 (Rye: "agents on the
  // left and fab on the right"), and on the right from md up, as before.
  return (
    <div
      ref={panel}
      role="dialog"
      aria-label={name ? t({ message: `Ask about ${name}`, context: "guide panel title" }) : t`Ask about the canvas`}
      data-testid="companion-panel"
      data-hides-fab
      className="fixed bottom-[max(calc(var(--tabbar-h,0px)+0.5rem),calc(var(--kb,0px)+0.5rem))] md:bottom-[max(1rem,calc(var(--kb,0px)+0.5rem))] left-4 md:left-auto md:right-4 z-[70] w-[min(24rem,calc(100vw-2rem))] bg-white border border-stone-200 rounded-2xl shadow-2xl flex flex-col max-h-[min(70vh,calc(var(--vvh,100vh)_-_1rem_-_max(0px,var(--tabbar-h,0px)_+_0.5rem_-_var(--kb,0px))))] overflow-hidden wrap-anywhere"
    >
      <header className="px-4 py-3 border-b border-stone-100 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-stone-900">{name ? t({ message: `Ask about ${name}`, context: "guide panel title" }) : t`Ask about the canvas`}</p>
        <button type="button" onClick={onClose} aria-label={t({ message: "Close", context: "close the guide panel" })} className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-stone-600 hover:text-stone-900">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 space-y-3" aria-live="polite">
        {turns.map((t, i) => (
          <div
            key={i}
            className={`text-sm rounded-xl px-3 py-2 max-w-[90%] whitespace-pre-line ${
              t.role === "user" ? "ml-auto bg-teal-deep text-white" : "bg-stone-100 text-stone-900"
            }`}
          >
            {t.content}
            {t.role === "assistant" && readFrom(t.consulted) && (
              <p className="text-xs text-stone-600 mt-1.5 border-t border-stone-200 pt-1">{readFrom(t.consulted)}</p>
            )}
          </div>
        ))}
        {busy && <BreathingLoader size={16} label={t`The guide is reading`} />}
        {line && !notNow && (
          <div data-testid="companion-line" className="text-sm rounded-xl border border-teal-deep bg-white px-3 py-2 space-y-2">
            <p className="text-stone-900">{line.sentence}</p>
            {lineError && <p className="text-xs text-red-700">{lineError}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void agree()} className="min-h-[44px] text-sm font-medium rounded-lg px-3 text-white bg-teal-deep">
                <Trans>Agree and ask again</Trans>
              </button>
              <button type="button" onClick={() => setNotNow(true)} className="min-h-[44px] text-sm font-medium rounded-lg px-3 text-stone-800 border border-stone-300">
                <Trans context="decline the model consent line">Not now</Trans>
              </button>
            </div>
          </div>
        )}
      </div>
      {agreed && (
        <p className="px-4 pb-2 text-xs text-stone-600">
          <Trans>You agreed on {agreed.at.slice(0, 10)} that the guide may send your questions to {agreed.provider}.</Trans>{" "}
          <button type="button" onClick={() => void takeBack()} className="font-medium text-foreground underline">
            <Trans>Take back my yes</Trans>
          </button>
        </p>
      )}
      <ChatComposer
        id="companion-question"
        className="p-3 border-t border-stone-100"
        inputRef={input}
        within={panel}
        value={draft}
        onChange={setDraft}
        onSend={send}
        busy={busy}
        label={t({ message: "Your question", context: "guide question field" })}
        placeholder={name ? t({ message: `A question about ${name}`, context: "guide question placeholder" }) : t`A question about the canvas`}
        sendLabel={t({ message: "Ask", context: "send the question to the guide" })}
      />
      <p className={`px-4 pb-3 text-xs text-stone-600 ${short ? "hidden" : ""}`} data-companion-footnote="">
        <Trans>
          The guide never changes the canvas. To change an answer, suggest it under Say on the block.{" "}
          <Link href="/profile" className="text-foreground underline">Your profile</Link> holds anything it drafted for you.
        </Trans>
      </p>
    </div>
  );
}
