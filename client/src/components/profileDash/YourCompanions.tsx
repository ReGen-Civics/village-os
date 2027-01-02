/**
 * YOUR COMPANIONS: the army, each pet, today's questions, the drafts waiting
 * for a yes, and one companion's chat (approved design, 2026-10-30,
 * "Your companions", desktop and phone; the contract, section 8).
 *
 * Everything here reads and writes the caller's own rows through
 * /api/me/companions (server/routes/companions.ts). A yes never moves anything
 * from this file: it asks the server, which opens the draft's own door as the
 * member, and the card says what that door said.
 *
 * EVERY PART IS THE MEMBER'S: the name and look of each pet, how many
 * questions each may ask a day (up to the village's ceiling), which ones rest,
 * and the order of the army ("Customize this section").
 */
import { displayLocale } from "@/lib/displayLocale";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { gameFetch } from "@/lib/gameApi";
import {
  DRAFT_KIND_LABEL,
  PET_KINDS,
  PET_TINTS,
  type CompanionItemView,
  type CompanionLook,
  type CompanionsPayload,
  type CompanionView,
} from "@shared/companionItems";
import CompanionPet, { PetDrawing } from "./CompanionPet";
import { NATURE_ART, natureArtUrl } from "@shared/natureArt";
import { BTN_GOLD, BTN_LINE, H2, KICKER, LINK, PANEL, RAISED } from "./dashUi";
// A value import of the runtime, so the build compiles the messages held outside a component (config/navWords.ts says why).
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import ChatComposer from "@/components/chat/ChatComposer";
import { useChatDraft } from "@/components/chat/chatDraft";
import MicInput from "@/components/form/MicInput";

const API = "/api/me/companions";

interface ChatLine {
  id: number;
  speaker: "member" | "companion";
  body: string;
}

async function send(path: string, method: string, body?: unknown): Promise<{ ok: boolean; status: number; json: any }> {
  let r: Response;
  try {
    r = await gameFetch(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    // Offline, or the connection dropped: status 0, so the caller can say so instead of a bare "did not send".
    return { ok: false, status: 0, json: null };
  }
  let json: any = null;
  try {
    json = await r.json();
  } catch {
    json = null;
  }
  return { ok: r.ok, status: r.status, json };
}

/** What a yes made, counted, in the member's language ("2 RSVPs", "1 thank-you sent"). One whole message per kind. */
function doneCount(kind: string, n: number): string {
  const ctx = "companions card, foot line: how many of one kind of thing a yes made this week";
  switch (kind) {
    case "rsvp": return i18n._(msg({ message: plural(n, { one: "# RSVP", other: "# RSVPs" }), context: ctx }));
    case "token_payment": return i18n._(msg({ message: plural(n, { one: "# payment sent", other: "# payments sent" }), context: ctx }));
    case "budget_spend": return i18n._(msg({ message: plural(n, { one: "# budget spend", other: "# budget spends" }), context: ctx }));
    case "gratitude_note": return i18n._(msg({ message: plural(n, { one: "# thank-you sent", other: "# thank-yous sent" }), context: ctx }));
    case "message": return i18n._(msg({ message: plural(n, { one: "# message sent", other: "# messages sent" }), context: ctx }));
    case "quest": return i18n._(msg({ message: plural(n, { one: "# quest proposed", other: "# quests proposed" }), context: ctx }));
    case "email": return i18n._(msg({ message: plural(n, { one: "# email opened", other: "# emails opened" }), context: ctx }));
    case "cash_payment": return i18n._(msg({ message: plural(n, { one: "# cash line marked paid", other: "# cash lines marked paid" }), context: ctx }));
    case "purchase": return i18n._(msg({ message: plural(n, { one: "# purchase", other: "# purchases" }), context: ctx }));
    case "ask": return i18n._(msg({ message: plural(n, { one: "# ask", other: "# asks" }), context: ctx }));
    default: return `${n} ${kind}`; // i18n-ok: a kind this build does not know, shown as its key so nothing is hidden
  }
}

/**
 * Why a chat message did not send (the lead, 7 Dec 2026: "That did not send." and nothing else). The server's own
 * sentence when it sent one; its short codes named; and when no answer came back at all, whether it was the
 * connection or the village taking too long. The chat panel turns the kind into words; the words typed stay.
 */
export type ChatFailure =
  | { kind: "said"; said: string }
  | { kind: "budget" | "model" | "offline" | "slow" | "signedOut" }
  | { kind: "other"; status: number };

export function chatFailure(r: { status: number; json: any }): ChatFailure {
  const said = typeof r.json?.error === "string" ? r.json.error.trim() : "";
  if (said === "assistant-unavailable") return { kind: "budget" };
  if (said === "assistant-error") return { kind: "model" };
  if (said && /\s/.test(said)) return { kind: "said", said };
  if (r.status === 0) return { kind: "offline" };
  if (r.status === 502 || r.status === 503 || r.status === 504) return { kind: "slow" };
  if (r.status === 401) return { kind: "signedOut" };
  return { kind: "other", status: r.status };
}


function doneLine(c: CompanionView): string {
  if (c.doneThisWeek.length === 0) return i18n._(msg({ message: "Nothing done with your yes this week yet.", context: "companions card, foot line: nothing was done this week" }));
  const done = c.doneThisWeek.map((d) => doneCount(d.kind, d.count)).join(", ");
  return i18n._(msg({ message: `Done this week with your yes: ${done}.`, context: "companions card, foot line: what was done this week, as a list of counts" }));
}

/** An engine that is not connected yet, inside a sentence or a chip. */
const engineNotConnected = (engine: string) => i18n._(msg({ message: `${engine}, not connected yet`, context: "companions: an engine that is not connected yet, after a comma" }));
const engineNotConnectedChip = (engine: string) => i18n._(msg({ message: `${engine} · not connected yet`, context: "companions: an engine's chip when it is not connected yet" }));

/** A due date as the member reads it: "Fri 31 Oct". A bare day, read as that day wherever the reader is. */
function dueWords(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(displayLocale("en-GB"), { weekday: "short", day: "numeric", month: "short" });
}

const INPUT = "min-h-11 w-full rounded-xl border border-dash-edge bg-background px-3 text-[15px] text-foreground";

export default function YourCompanions({ chatFirst = false }: { chatFirst?: boolean } = {}) {
  const { t } = useLingui();
  const [data, setData] = useState<CompanionsPayload | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [lookFor, setLookFor] = useState<CompanionView | null>(null);
  const [customizing, setCustomizing] = useState(false);

  const load = useCallback(async () => {
    const r = await send(API, "GET");
    if (r.status === 403 || r.status === 401) {
      setFailed(r.json?.error ?? i18n._(msg({ message: "Companions open when you become a member of the village.", context: "companions section: shown to someone who is not a member yet" })));
      return;
    }
    if (!r.ok) {
      setFailed(i18n._(msg({ message: "Your companions could not be read just now.", context: "companions section: the read failed" })));
      return;
    }
    setFailed(null);
    setData(r.json as CompanionsPayload);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const army = useMemo(() => (data?.companions ?? []).filter((c) => c.status === "active").sort((a, b) => a.sortOrder - b.sortOrder), [data]);
  const current = army.find((c) => c.id === selected) ?? army[0] ?? null;
  const openQ = army.reduce((n, c) => n + c.questions.filter((q) => q.status === "open").length, 0);
  const openD = army.reduce((n, c) => n + c.drafts.filter((d) => d.status === "open").length, 0);

  if (failed) {
    return (
      <section aria-labelledby="comp-h" className={`${PANEL} p-5 sm:p-7`}>
        <p className={KICKER}><Trans context="YourCompanions, p">Your companions</Trans></p>
        <h2 id="comp-h" className={H2}>
          <Trans context="YourCompanions, h2">Companions
        </Trans></h2>
        <p className="m-0 mt-2 text-sm text-muted-foreground">{failed}</p>
      </section>
    );
  }
  if (!data) {
    return (
      <section aria-labelledby="comp-h" aria-busy="true" className={`${PANEL} p-5 sm:p-7`}>
        <p className={KICKER}><Trans context="YourCompanions, p">Your companions</Trans></p>
        <h2 id="comp-h" className={H2}>
          <Trans context="YourCompanions, h2">Your companions are waking up
        </Trans></h2>
      </section>
    );
  }

  return (
    <section id="companions" aria-labelledby="comp-h" className={`${PANEL} @container flex scroll-mt-28 flex-col gap-4 p-4 sm:gap-[22px] sm:p-7`}>
      {/* Opened from the corner, the chat comes first and everything else below it (the lead, 7 Dec 2026: "right at
          the top when I open Scarlet, not underneath all the other notifications and options"). */}
      {chatFirst && current ? <ChatPanel key={`chat-${current.id}`} c={current} consent={data.consent} onChanged={load} /> : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <p id={openQ + openD > 0 ? undefined : "comp-h"} className={KICKER}><Trans context="YourCompanions, p">Your companions · {army.length}</Trans></p>
          {/* D-09: a heading that reads "0 questions and 0 drafts" shouts a zero. At zero the kicker names the section. */}
          {openQ + openD > 0 ? (
            <h2 id="comp-h" data-companions-waiting="" className={H2}>
              {t({ message: `${plural(openQ, { one: "# question", other: "# questions" })} and ${plural(openD, { one: "# draft", other: "# drafts" })} wait for you`, context: "YourCompanions, h2" })}
            </h2>
          ) : null}
          <p className="m-0 text-sm text-muted-foreground">
            <Trans context="YourCompanions, p">Nothing moves until you say yes.<span className="max-sm:hidden"> Each companion asks at most {data.ceiling} questions a day.</span></Trans>
          </p>
        </div>
        <div className="flex gap-2.5 max-sm:hidden">
          {current ? (
            <button type="button" className={BTN_LINE} onClick={() => setLookFor(current)}>
              <Trans context="YourCompanions, button">Change a look
            </Trans></button>
          ) : null}
          <button type="button" className={BTN_LINE} aria-expanded={customizing} onClick={() => setCustomizing((v) => !v)}>
            <Trans context="YourCompanions, button">Customize this section
          </Trans></button>
        </div>
      </div>

      {customizing ? <Customize data={data} onSaved={load} onClose={() => setCustomizing(false)} /> : null}

      <div role="list" aria-label={t({ message: "Your companions", context: "YourCompanions, aria-label" })} className="flex gap-2.5 overflow-x-auto pb-1 @sm:grid @sm:grid-cols-2 @sm:gap-3.5 @sm:overflow-visible @5xl:grid-cols-4">
        {army.map((c) => {
          const on = c.id === current?.id;
          const q = c.questions.filter((i) => i.status === "open").length;
          const d = c.drafts.filter((i) => i.status === "open").length;
          return (
            <div role="listitem" key={c.id} className="flex min-w-0 flex-none @sm:flex-auto">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => setSelected(c.id)}
                className={`flex w-full min-w-0 items-center gap-3.5 rounded-[18px] p-3 text-left @max-sm:w-28 @max-3xl:flex-col @max-3xl:gap-1.5 @max-3xl:text-center @3xl:p-3.5 ${
                  on ? "border-2 border-dash-gold bg-dash-next" : "border border-dash-edge bg-dash-raised"
                }`}
              >
                <span className="flex h-14 w-14 flex-none items-center justify-center rounded-full bg-dash-chip @3xl:h-[84px] @3xl:w-[84px]">
                  <span className="@3xl:hidden">
                    <CompanionPet look={c.look} url={c.lookUrl} size={48} />
                  </span>
                  <span className="@max-3xl:hidden">
                    <CompanionPet look={c.look} url={c.lookUrl} size={72} />
                  </span>
                </span>
                <span className="flex w-full min-w-0 flex-col gap-1 hyphens-auto [overflow-wrap:anywhere]">
                  <span className="font-display text-sm font-semibold text-foreground @3xl:text-2xl">{c.name}</span>
                  <span className="text-[13px] text-foreground/80 @max-sm:hidden">{c.scopeLine}</span>
                  <span className="rounded-full border border-dash-edge bg-dash-chip px-2.5 py-0.5 text-xs text-foreground/80 @max-sm:hidden @3xl:self-start">
                    {c.engineConnected ? c.engine : engineNotConnectedChip(c.engine)}
                  </span>
                  <span className="text-xs text-dash-gold-lit @sm:text-[13px]">
                    <span className="@sm:hidden">{q + d > 0 ? t({ message: `${q + d} waiting`, context: "companions army, small card: how many items wait for the member" }) : t({ message: "all clear", context: "companions army, small card: nothing waits" })}</span>
                    <span className="@max-sm:hidden">
                      {t({ message: `${plural(q, { one: "# question", other: "# questions" })} · ${plural(d, { one: "# draft", other: "# drafts" })}`, context: "companions army, wide card: how many questions and drafts wait" })}
                    </span>
                  </span>
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {current ? (
        <div className="flex flex-wrap items-start gap-4 sm:gap-5">
          <CompanionCard key={current.id} c={current} ceiling={data.ceiling} onChanged={load} onLook={() => setLookFor(current)} />
          {chatFirst ? null : <ChatPanel key={`chat-${current.id}`} c={current} consent={data.consent} onChanged={load} />}
        </div>
      ) : (
        <p className="m-0 text-sm text-muted-foreground"><Trans context="YourCompanions, p">Every companion is resting. Wake one in Customize this section.</Trans></p>
      )}

      {lookFor ? <LookEditor c={lookFor} onClose={() => setLookFor(null)} onSaved={load} /> : null}
    </section>
  );
}

// ── One companion's card ─────────────────────────────────────────────────

function CompanionCard({ c, ceiling, onChanged, onLook }: { c: CompanionView; ceiling: number; onChanged: () => Promise<void>; onLook: () => void }) {
  const { t } = useLingui();
  const shownToday = c.questions.length;
  const openDrafts = c.drafts.filter((d) => d.status === "open").length;
  return (
    <div className={`${RAISED} flex min-w-0 flex-[999_1_640px] flex-col gap-3.5 p-4 sm:gap-[18px] sm:p-6`}>
      <div className="flex items-center gap-3 @3xl:gap-4">
        <span className="flex h-[72px] w-[72px] flex-none items-center justify-center rounded-full border-2 border-dash-gold-edge bg-dash-chip @3xl:h-24 @3xl:w-24">
          <span className="@3xl:hidden">
            <CompanionPet look={c.look} url={c.lookUrl} size={64} />
          </span>
          <span className="@max-3xl:hidden">
            <CompanionPet look={c.look} url={c.lookUrl} size={84} />
          </span>
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="m-0 font-display text-[26px] font-semibold text-foreground [overflow-wrap:anywhere] @3xl:text-[30px]">{c.name}</h3>
          <p className="m-0 text-[13px] text-foreground/80 @3xl:text-sm">
            {c.scopeLine} · {c.engineConnected ? c.engine : engineNotConnected(c.engine)}
          </p>
          <button type="button" onClick={onLook} className={`${LINK} self-start bg-transparent p-0 text-[13px] @3xl:hidden`}>
            <Trans context="YourCompanions, button">Rename or restyle
          </Trans></button>
        </div>
        <button type="button" onClick={onLook} className={`${BTN_LINE} @max-3xl:hidden`}>
          <Trans context="YourCompanions, button">Rename or restyle
        </Trans></button>
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <h4 className="m-0 font-body text-xs uppercase tracking-[0.14em] text-dash-gold-lit sm:text-[13px]">
          <Trans context="YourCompanions, h4">Today's questions · {shownToday} of {Math.min(c.dailyCap, ceiling)}</Trans>
        </h4>
        {c.heldCount > 0 ? <span className="text-xs text-muted-foreground sm:text-[13px]">{t({ message: plural(c.heldCount, { one: "# more waits for tomorrow", other: "# more wait for tomorrow" }), context: "YourCompanions, span" })}</span> : null}
      </div>
      {c.questions.length === 0 ? <p className="m-0 text-sm text-muted-foreground"><Trans context="YourCompanions, p">No questions today.</Trans></p> : null}
      {c.questions.map((it, i) => (
        <QuestionRow key={it.id} it={it} n={i + 1} of={Math.min(c.dailyCap, ceiling)} name={c.name} onChanged={onChanged} />
      ))}

      <h4 className="m-0 mt-1.5 font-body text-xs uppercase tracking-[0.14em] text-dash-gold-lit sm:text-[13px]">
        <Trans context="companions card, heading over the drafts">Drafts waiting for your yes · {openDrafts}</Trans>
      </h4>
      {c.drafts.length === 0 ? <p className="m-0 text-sm text-muted-foreground"><Trans context="YourCompanions, p">No drafts waiting.</Trans></p> : null}
      {c.drafts.map((it) => (
        <DraftRow key={it.id} it={it} name={c.name} onChanged={onChanged} />
      ))}

      <p className="m-0 border-t border-dash-edge pt-3 text-xs text-muted-foreground sm:text-[13px]">{doneLine(c)}</p>
    </div>
  );
}

function cardClass(it: CompanionItemView): string {
  const warm = it.blocking && it.status === "open";
  return `m-0 flex flex-col gap-2 rounded-2xl border p-3.5 sm:gap-2.5 sm:px-[18px] sm:py-4 ${warm ? "border-dash-gold-edge bg-dash-next" : "border-dash-edge bg-card"} ${
    it.status === "open" ? "" : "opacity-80"
  }`;
}

function QuestionRow({ it, n, of, name, onChanged }: { it: CompanionItemView; n: number; of: number; name: string; onChanged: () => Promise<void> }) {
  const { t } = useLingui();
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (path: string, body?: unknown) => {
    setBusy(true);
    setError("");
    const r = await send(`/api/me/companion-items/${encodeURIComponent(it.id)}/${path}`, "POST", body);
    setBusy(false);
    if (!r.ok) return setError(r.json?.error ?? t({ message: "That did not go through.", context: "companions, a question: the answer did not go through" }));
    await onChanged();
  };
  const inputId = `ans-${it.id}`;
  return (
    <article className={cardClass(it)}>
      <p className={`m-0 text-[11px] uppercase tracking-[0.12em] sm:text-xs ${it.blocking ? "text-dash-gold-lit" : "text-foreground/80"}`}>
        {it.blocking ? (
          <Trans context="companions, a question's kicker, when someone is waiting on it">Question {n} of {of} · someone is waiting on this</Trans>
        ) : (
          <Trans context="YourCompanions, p">Question {n} of {of}</Trans>
        )}
      </p>
      <p className="m-0 text-base leading-snug text-foreground sm:text-[17px]">{it.title}</p>
      {it.body ? <p className="m-0 text-sm text-foreground/80">{it.body}</p> : null}
      <p className="m-0 text-xs leading-normal text-muted-foreground sm:text-[13px]">{it.source}</p>
      {it.status === "open" ? (
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="flex flex-[1_1_280px] flex-col gap-1.5">
            <label htmlFor={inputId} className="text-[13px] text-foreground/80">
              <Trans context="YourCompanions, label">Your answer
            </Trans></label>
            <MicInput id={inputId} type="text" value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={1000} className={INPUT} />
          </div>
          <button type="button" disabled={busy || !answer.trim()} onClick={() => act("answer", { answer })} className={`${BTN_GOLD} max-sm:flex-1`}>
            <Trans context="YourCompanions, button">Answer
          </Trans></button>
          <button type="button" disabled={busy} onClick={() => act("decline")} className={BTN_LINE}>
            <Trans context="YourCompanions, button">Not mine
          </Trans></button>
        </div>
      ) : (
        <p className="m-0 text-sm text-dash-cash">
          {it.status === "answered"
            ? t({ message: `Answered. ${name} has it.`, context: "companions, a question: it was answered" })
            : it.status === "declined"
              ? t({ message: `Handed back. ${name} was told.`, context: "companions, a question: the member handed it back" })
              : t({ message: `This question ${it.status}.`, context: "companions, a question: any other state, named" })}
        </p>
      )}
      {error ? (
        <p role="alert" className="m-0 text-sm text-notice">
          {error}
        </p>
      ) : null}
    </article>
  );
}

const FIELD_LABEL: Record<string, MessageDescriptor> = {
  status: msg({ message: "Your answer (going, maybe or declined)", context: "companions, a draft's editable field: an RSVP answer" }),
  amountMinor: msg({ message: "Amount", context: "companions, a draft's editable field: an amount" }),
  amount: msg({ message: "Amount", context: "companions, a draft's editable field: an amount" }),
  note: msg({ message: "Note", context: "companions, a draft's editable field: a note" }),
  message: msg({ message: "Your words", context: "companions, a draft's editable field: the member's words" }),
  body: msg({ message: "Message", context: "companions, a draft's editable field: a message body" }),
  title: msg({ message: "Title", context: "companions, a draft's editable field: a title" }),
  description: msg({ message: "What it is", context: "companions, a draft's editable field: a description" }),
  firstStep: msg({ message: "First step", context: "companions, a draft's editable field: the first step" }),
  subject: msg({ message: "Subject", context: "companions, a draft's editable field: an email subject" }),
  text: msg({ message: "Text", context: "companions, a draft's editable field: free text" }),
};
const NUMERIC = new Set(["amountMinor", "amount"]);

function DraftRow({ it, name, onChanged }: { it: CompanionItemView; name: string; onChanged: () => Promise<void> }) {
  const { t } = useLingui();
  const [editing, setEditing] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const startEdit = () => {
    const f: Record<string, string> = {};
    for (const k of it.editable) f[k] = it.payload?.[k] === undefined || it.payload?.[k] === null ? "" : String(it.payload[k]);
    setFields(f);
    setEditing(true);
  };
  const yes = async (withEdits: boolean) => {
    setBusy(true);
    setError("");
    const edits = withEdits ? Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, NUMERIC.has(k) ? Number(v) : v])) : undefined;
    const r = await send(`/api/me/companion-items/${encodeURIComponent(it.id)}/confirm`, "POST", { edits, price: it.price });
    setBusy(false);
    if (!r.ok) setError(r.json?.error ?? t({ message: "That door said no.", context: "companions, a draft: the door the yes opens refused it" }));
    else if (typeof r.json?.mailto === "string") window.location.href = r.json.mailto;
    // A refused yes reads the card again too: the price may be another one now.
    await onChanged();
  };
  const no = async () => {
    setBusy(true);
    const r = await send(`/api/me/companion-items/${encodeURIComponent(it.id)}/decline`, "POST");
    setBusy(false);
    if (!r.ok) return setError(r.json?.error ?? t({ message: "That did not go through.", context: "companions, a draft: the decline did not go through" }));
    await onChanged();
  };
  const due = it.dueOn ? dueWords(it.dueOn) : "";
  return (
    <article className={cardClass(it)}>
      <p className="m-0 text-[11px] uppercase tracking-[0.12em] text-foreground/80 sm:text-xs">
        {it.kind ? DRAFT_KIND_LABEL[it.kind] : t({ message: "Draft", context: "companions, a draft's kicker when it has no kind" })}
        {it.dueOn ? ` · ${t({ message: `due ${due}`, context: "companions, a draft's kicker: when it is due" })}` : ""}
      </p>
      <p className="m-0 text-base font-medium leading-snug text-foreground sm:text-[17px]">{it.title}</p>
      {it.detail ? <p className="m-0 whitespace-pre-line text-sm leading-normal text-foreground/80">{it.detail}</p> : null}
      {it.onYes ? (
        <p className="m-0 rounded-xl bg-dash-chip px-3 py-2.5 text-[13px] leading-normal text-foreground/80">
          <strong className="font-semibold text-foreground"><Trans context="YourCompanions, strong">On yes: </Trans></strong>
          {it.onYes}
        </p>
      ) : null}
      <p className="m-0 text-xs leading-normal text-muted-foreground sm:text-[13px]">{it.source}</p>
      {it.status === "open" && editing ? (
        <div className="flex flex-col gap-2.5">
          {it.editable.map((k) => (
            <label key={k} className="flex flex-col gap-1.5 text-[13px] text-foreground/80">
              {FIELD_LABEL[k] ? i18n._(FIELD_LABEL[k]) : k}
              <MicInput
                type={NUMERIC.has(k) ? "number" : "text"}
                step={NUMERIC.has(k) ? 1 : undefined}
                min={NUMERIC.has(k) ? 1 : undefined}
                value={fields[k] ?? ""}
                onChange={(e) => setFields({ ...fields, [k]: e.target.value })}
                className={INPUT}
              />
            </label>
          ))}
          <div className="flex flex-wrap gap-2.5">
            <button type="button" disabled={busy} onClick={() => yes(true)} className={`${BTN_GOLD} max-sm:basis-full`}>
              <Trans context="YourCompanions, button">Yes, with my changes
            </Trans></button>
            <button type="button" disabled={busy} onClick={() => setEditing(false)} className={`${BTN_LINE} max-sm:flex-1`}>
              <Trans context="YourCompanions, button">Keep it as it was
            </Trans></button>
          </div>
        </div>
      ) : it.status === "open" ? (
        <div className="flex flex-wrap gap-2.5">
          <button type="button" disabled={busy} onClick={() => yes(false)} className={`${BTN_GOLD} max-sm:basis-full`}>
            {it.yesLabel ?? t({ message: "Yes", context: "companions, a draft: the yes button when the draft names none" })}
          </button>
          {it.editable.length > 0 ? (
            <button type="button" disabled={busy} onClick={startEdit} className={`${BTN_LINE} max-sm:flex-1`}>
              <Trans context="YourCompanions, button">Edit first
            </Trans></button>
          ) : null}
          <button type="button" disabled={busy} onClick={no} className={`${BTN_LINE} max-sm:flex-1`}>
            <Trans context="YourCompanions, button">No
          </Trans></button>
        </div>
      ) : (
        <p className="m-0 text-sm text-dash-cash">
          {it.status === "confirmed"
            ? t({ message: "Done. It went through its own door, with this source.", context: "companions, a draft: the yes went through" })
            : it.status === "declined"
              ? t({ message: `Declined. Nothing happened, and ${name} was told.`, context: "companions, a draft: the member declined it" })
              : t({ message: `This draft ${it.status}.`, context: "companions, a draft: any other state, named" })}
        </p>
      )}
      {error ? (
        <p role="alert" className="m-0 text-sm text-notice">
          {error}
        </p>
      ) : null}
    </article>
  );
}

// ── The chat ─────────────────────────────────────────────────────────────

function ChatPanel({ c, consent, onChanged }: { c: CompanionView; consent: CompanionsPayload["consent"]; onChanged: () => Promise<void> }) {
  const { t } = useLingui();
  const [lines, setLines] = useState<ChatLine[]>([]);
  // Kept per companion in this tab, so a long message survives switching companions or leaving the page.
  const [text, setText] = useChatDraft(`companion:${c.id}`);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(Boolean(consent?.given));
  // The line the chat itself asked for. A member whose guide is Sera, or a role companion set to
  // the outside service, is asked a different line than the page's village line; agreeing to the
  // page's line never satisfied the chat, so the member was asked again on every send.
  const [asked, setAsked] = useState<NonNullable<CompanionsPayload["consent"]>["disclosure"] | null>(null);
  const line = asked ?? consent?.disclosure ?? null;

  useEffect(() => {
    setAgreed(Boolean(consent?.given));
  }, [consent?.given]);
  useEffect(() => {
    let live = true;
    void send(`${API}/${encodeURIComponent(c.id)}/chat`, "GET").then((r) => {
      if (live && r.ok) setLines(r.json?.messages ?? []);
    });
    return () => {
      live = false;
    };
  }, [c.id]);

  const agree = async () => {
    if (!line) return;
    const d = line;
    const r = await send(`${API}/consent`, "POST", {
      provider: d.provider,
      operator: d.operator,
      source: d.source,
      ...(d.source === "saberra" ? { companionName: c.name } : {}),
    });
    if (r.ok) {
      setAgreed(true);
      setAsked(null);
    }
    else setNote(r.json?.error ?? t({ message: "That did not save.", context: "companions chat: the member's agreement did not save" }));
  };

  const say = async () => {
    const words = text.trim();
    if (!words) return;
    setBusy(true);
    setNote("");
    const r = await send(`${API}/${encodeURIComponent(c.id)}/chat`, "POST", { message: words });
    setBusy(false);
    if (r.status === 409 && r.json?.error === "consent_required") {
      const want = r.json?.consent;
      if (want && typeof want.provider === "string") setAsked({ ...want });
      setAgreed(false);
      return;
    }
    if (!r.ok) {
      const f = chatFailure(r);
      const name = c.name;
      return setNote(
        f.kind === "said"
          ? f.said
          : f.kind === "budget"
            ? t({ message: `${name} has used up today's share of the village's thinking. Try again tomorrow, or ask a steward to raise it.`, context: "companions chat: the day's budget is spent" })
            : f.kind === "model"
              ? t({ message: `${name}'s thinking service did not answer. Your words are still here: send again in a minute.`, context: "companions chat: the model call failed" })
              : f.kind === "offline"
                ? t({ message: "The village could not be reached. Check your connection, then send again. Your words are still here.", context: "companions chat: no connection" })
                : f.kind === "slow"
                  ? t({ message: `${name} took too long to answer. Your words are still here: send again, or ask something shorter.`, context: "companions chat: the server timed out" })
                  : f.kind === "signedOut"
                    ? t({ message: "You were signed out. Sign in again, then send. Your words are still here.", context: "companions chat: signed out" })
                    : t({ message: `That did not send (the village answered ${"status" in f ? f.status : 0}). Your words are still here: try again.`, context: "companions chat: the message did not send, with the status" }),
      );
    }
    setText("");
    setLines(r.json?.messages ?? []);
    if (r.json?.refusal) setNote(r.json.refusal);
    if (r.json?.drafted) await onChanged();
  };

  const inputId = `chat-in-${c.id}`;
  return (
    <aside aria-labelledby={`chat-h-${c.id}`} className={`${RAISED} flex min-w-0 flex-[1_1_360px] flex-col gap-3 p-4 sm:gap-3.5 sm:p-5`}>
      <div className="flex items-center gap-2.5">
        <CompanionPet look={c.look} url={c.lookUrl} size={40} />
        <h3 id={`chat-h-${c.id}`} className="m-0 font-display text-[22px] font-semibold text-foreground sm:text-2xl">
          <Trans context="YourCompanions, h3">Talk to {c.name}</Trans>
        </h3>
      </div>
      <p className="m-0 rounded-xl border border-dash-edge px-3 py-2.5 text-[13px] leading-normal text-foreground/80">
        {/* One line only (the lead, 26 Nov 2026). Where the words go is still said before the member agrees, below. The
            guide is the member's own companion alone: a role's companion called itself the Village Guide too. */}
        {c.scope === "personal" ? (
          <Trans context="YourCompanions, p">{c.name} is your Village Guide</Trans>
        ) : c.scope === "role" ? (
          <Trans context="YourCompanions, what a role's companion is for">{c.name} helps you with this role.</Trans>
        ) : (
          <Trans context="YourCompanions, what a quest's or a project's companion is for">{c.name} helps you with this work.</Trans>
        )}
      </p>
      {!consent ? (
        <p className="m-0 text-sm text-muted-foreground"><Trans context="YourCompanions, p">{c.chatEngine} has no key in this village yet, so companions cannot talk in their own words.</Trans></p>
      ) : !agreed ? (
        <div className="flex flex-col gap-2 rounded-xl bg-dash-chip p-3">
          <p className="m-0 text-[13px] leading-normal text-foreground">{(line ?? consent.disclosure).sentence}</p>
          <button type="button" onClick={agree} className={`${BTN_GOLD} self-start`}>
            <Trans context="YourCompanions, button">Yes, that is fine
          </Trans></button>
        </div>
      ) : null}
      <div className="flex flex-col gap-2.5" aria-live="polite">
        {lines.length === 0 ? <p className="m-0 text-sm text-muted-foreground"><Trans context="YourCompanions, p">Nothing said yet.</Trans></p> : null}
        {lines.map((m) => (
          <p
            key={m.id}
            className={`m-0 max-w-[88%] rounded-[14px] px-3.5 py-2.5 text-sm leading-normal text-foreground ${m.speaker === "member" ? "self-end bg-dash-next" : "self-start bg-dash-chip"}`}
          >
            <span className="sr-only">{m.speaker === "member" ? `${t({ message: "You", context: "companions chat, screen reader: a line the member wrote" })}: ` : `${c.name}: `}</span>
            {m.body}
          </p>
        ))}
      </div>
      {/* The shared chat box (components/chat/ChatComposer.tsx): it grows to two thirds of the screen, takes speech, and keeps its draft. */}
      <ChatComposer
        id={inputId}
        value={text}
        onChange={setText}
        onSend={() => void say()}
        label={<Trans context="YourCompanions, label">Message {c.name}</Trans>}
        labelClassName="mb-1.5 block text-[13px] text-foreground/80"
        maxLength={1000}
        busy={busy}
        disabled={!consent || !agreed}
        placeholder={t({ message: "Ask, or tell it what to draft", context: "YourCompanions, placeholder" })}
        fieldClassName="rounded-xl border border-dash-edge bg-background px-3 py-2.5 text-base leading-normal pointer-fine:text-[15px] text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        sendLabel={t({ message: "Send", context: "YourCompanions, button" })}
        sendText={<Trans context="YourCompanions, button">Send</Trans>}
        sendClassName={`${BTN_GOLD} shrink-0 disabled:opacity-50`}
        // A reply landed above: with the keyboard still up (iOS keeps it after a tap on Send), Send stays in sight.
        follow={lines.length}
      />
      {note ? (
        <p role="status" className="m-0 text-[13px] text-notice">
          {note}
        </p>
      ) : null}
      <p className="m-0 text-xs leading-normal text-muted-foreground"><Trans context="YourCompanions, p">Anything {c.name} drafts in chat lands in its card and waits for your yes.</Trans></p>
    </aside>
  );
}

// ── The look ─────────────────────────────────────────────────────────────

interface StudioPortrait {
  archetypeKey: string;
  url: string | null;
}

function LookEditor({ c, onClose, onSaved }: { c: CompanionView; onClose: () => void; onSaved: () => Promise<void> }) {
  const { t } = useLingui();
  const [name, setName] = useState(c.name);
  const [look, setLook] = useState<CompanionLook>(c.look);
  const [tab, setTab] = useState<"choose" | "forge" | "upload" | "nature">(c.look.source);
  const [portraits, setPortraits] = useState<StudioPortrait[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (tab === "choose" || tab === "nature" || portraits) return;
    void send("/api/me/portraits", "GET").then((r) => setPortraits(r.ok ? ((r.json?.portraits ?? []) as StudioPortrait[]).filter((p) => p.url) : []));
  }, [tab, portraits]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const save = async () => {
    setError("");
    const r = await send(`${API}/${encodeURIComponent(c.id)}`, "PATCH", { name, look });
    if (!r.ok) return setError(r.json?.error ?? t({ message: "That did not save.", context: "companions, the look editor: the look did not save" }));
    await onSaved();
    onClose();
  };
  const chosenUrl = look.source === "forge" || look.source === "upload" ? (portraits?.find((p) => p.archetypeKey === look.portraitKey)?.url ?? c.lookUrl) : null;

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-background/80 p-4 pb-28 sm:items-center sm:pb-4">
      <div role="dialog" aria-modal="true" aria-labelledby="look-h" className={`${PANEL} flex w-full max-w-[460px] flex-col gap-4 p-5`}>
        <div className="flex items-center justify-between">
          <button type="button" onClick={onClose} className={`${LINK} min-h-11 bg-transparent p-0 text-sm`}>
            <Trans context="YourCompanions, button">Back
          </Trans></button>
          <p id="look-h" className={KICKER}>
            {c.scopeLine}
          </p>
        </div>
        <div className="flex flex-col items-center gap-2">
          <span className="flex h-[140px] w-[140px] items-center justify-center rounded-full border-2 border-dash-gold-edge bg-dash-chip">
            <CompanionPet look={look} url={chosenUrl} size={120} />
          </span>
          <label htmlFor={`look-name-${c.id}`} className="text-[13px] text-foreground/80">
            <Trans context="YourCompanions, label">Name
          </Trans></label>
          <MicInput
            id={`look-name-${c.id}`}
            type="text"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            className="min-h-11 w-[220px] rounded-xl border border-dash-edge bg-card px-3 text-center font-display text-[22px] font-semibold text-foreground"
          />
        </div>
        <div role="tablist" aria-label={t({ message: "How to get a look", context: "YourCompanions, aria-label" })} className="grid grid-cols-4 gap-1.5 rounded-[14px] border border-dash-edge bg-card p-1">
          {(["choose", "nature", "forge", "upload"] as const).map((which) => (
            <button
              key={which}
              type="button"
              role="tab"
              aria-selected={tab === which}
              onClick={() => setTab(which)}
              className={`min-h-11 rounded-[10px] ${tab === which ? "bg-dash-gold font-semibold text-dash-gold-ink" : "bg-transparent text-foreground"}`}
            >
              {which === "choose"
                ? t({ message: "Choose", context: "companions, the look editor: tab for choosing a pet" })
                : which === "nature"
                  ? t({ message: "Painted", context: "companions, the look editor: tab for painted nature art" })
                  : which === "forge"
                    ? t({ message: "Forge", context: "companions, the look editor: tab for a forged portrait" })
                    : t({ message: "Upload", context: "companions, the look editor: tab for an uploaded portrait" })}
            </button>
          ))}
        </div>
        {tab === "nature" ? (
          <div className="grid max-h-[320px] grid-cols-4 gap-2 overflow-y-auto pr-1" data-nature-looks="">
            {NATURE_ART.map((art) => {
              const on = look.source === "nature" && look.art === art.slug;
              return (
                <button
                  key={art.slug}
                  type="button"
                  aria-label={`${art.name} (${art.es})`}
                  title={art.name}
                  aria-pressed={on}
                  onClick={() => setLook({ source: "nature", art: art.slug })}
                  className={`flex min-h-[76px] items-center justify-center rounded-2xl p-1 ${on ? "border-2 border-dash-gold bg-dash-next" : "border border-dash-edge bg-dash-raised"}`}
                >
                  <img src={natureArtUrl(art.slug, "sm")} alt="" loading="lazy" className="h-14 w-14 rounded-full object-cover" />
                </button>
              );
            })}
          </div>
        ) : tab === "choose" ? (
          <div className="grid grid-cols-4 gap-2">
            {PET_KINDS.flatMap((kind, i) =>
              PET_TINTS.map((_, j) => PET_TINTS[(i + j) % PET_TINTS.length]).map((tint) => {
                const on = look.source === "choose" && look.pet === kind && look.tint === tint;
                return (
                  <button
                    key={`${kind}-${tint}`}
                    type="button"
                    aria-label={`${tint} ${kind}`}
                    aria-pressed={on}
                    onClick={() => setLook({ source: "choose", pet: kind, tint })}
                    className={`flex min-h-[76px] items-center justify-center rounded-2xl ${on ? "border-2 border-dash-gold bg-dash-next" : "border border-dash-edge bg-dash-raised"}`}
                  >
                    <PetDrawing kind={kind} tint={tint} size={56} />
                  </button>
                );
              }),
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {portraits === null ? <p className="m-0 text-sm text-muted-foreground"><Trans context="YourCompanions, p">Reading your portraits.</Trans></p> : null}
            {portraits && portraits.length === 0 ? <p className="m-0 text-sm text-muted-foreground"><Trans context="YourCompanions, p">You have no portraits yet.</Trans></p> : null}
            <div className="grid grid-cols-4 gap-2">
              {(portraits ?? []).map((p) => {
                const on = look.source === tab && look.portraitKey === p.archetypeKey;
                const portraitKey = p.archetypeKey;
                return (
                  <button
                    key={p.archetypeKey}
                    type="button"
                    aria-label={t({ message: `Your ${portraitKey} portrait`, context: "companions, the look editor: a portrait button, screen reader" })}
                    aria-pressed={on}
                    onClick={() => setLook({ source: tab, portraitKey: p.archetypeKey })}
                    className={`flex min-h-[76px] items-center justify-center rounded-2xl ${on ? "border-2 border-dash-gold bg-dash-next" : "border border-dash-edge bg-dash-raised"}`}
                  >
                    <img src={p.url ?? ""} alt="" className="h-14 w-14 rounded-full object-cover" />
                  </button>
                );
              })}
            </div>
            <p className="m-0 text-[13px] text-foreground/80">
              {tab === "forge"
                ? <Trans context="YourCompanions, portrait choice note when forging">Forging spends one of your portrait grants. Make one in{" "}
                  <Link href="/profile/characters" className={LINK}>
                    the portrait studio
                  </Link>
                  , the same one your characters use, then choose it here.
                </Trans>
                : <Trans context="YourCompanions, portrait choice note when uploading">An upload costs nothing. Make one in{" "}
                  <Link href="/profile/characters" className={LINK}>
                    the portrait studio
                  </Link>
                  , the same one your characters use, then choose it here.
                </Trans>}
            </p>
          </div>
        )}
        {c.scope === "role" ? <p className="m-0 text-[13px] text-muted-foreground"><Trans context="YourCompanions, p">The look is yours. When the role passes on, the next holder picks their own.</Trans></p> : null}
        {error ? (
          <p role="alert" className="m-0 text-sm text-notice">
            {error}
          </p>
        ) : null}
        <button type="button" onClick={save} className={`${BTN_GOLD} min-h-12 text-base`}>
          <Trans context="YourCompanions, button">Keep this look
        </Trans></button>
      </div>
    </div>
  );
}

// ── Customize this section ───────────────────────────────────────────────

function Customize({ data, onSaved, onClose }: { data: CompanionsPayload; onSaved: () => Promise<void>; onClose: () => void }) {
  const { t } = useLingui();
  const [error, setError] = useState("");
  const all = [...data.companions].sort((a, b) => a.sortOrder - b.sortOrder);
  const patch = async (c: CompanionView, body: Record<string, unknown>) => {
    setError("");
    const r = await send(`${API}/${encodeURIComponent(c.id)}`, "PATCH", body);
    if (!r.ok) setError(r.json?.error ?? t({ message: "That did not save.", context: "companions, customize: the change did not save" }));
    await onSaved();
  };
  const move = async (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= all.length) return;
    const order = all.map((c) => c.id);
    [order[i], order[j]] = [order[j], order[i]];
    for (let k = 0; k < order.length; k++) {
      const c = all.find((x) => x.id === order[k])!;
      if (c.sortOrder !== k) await send(`${API}/${encodeURIComponent(c.id)}`, "PATCH", { sortOrder: k });
    }
    await onSaved();
  };
  return (
    <div className={`${RAISED} flex flex-col gap-3 p-4`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="m-0 font-display text-xl font-semibold text-foreground"><Trans context="YourCompanions, h3">Customize this section</Trans></h3>
        <button type="button" onClick={onClose} className={BTN_LINE}>
          <Trans context="YourCompanions, button">Done
        </Trans></button>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {all.map((c, i) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-dash-edge bg-card p-3">
            <CompanionPet look={c.look} url={c.lookUrl} size={36} />
            <span className="min-w-[140px] flex-1 text-sm text-foreground">
              {c.name} <span className="text-muted-foreground">· {c.scopeLine}</span>
            </span>
            <label className="flex items-center gap-2 text-[13px] text-foreground/80">
              <Trans context="companions, customize: how many questions a companion may ask in a day">Questions a day</Trans>
              <select
                value={c.dailyCap}
                onChange={(e) => patch(c, { dailyQuestionCap: Number(e.target.value) })}
                className="min-h-11 rounded-lg border border-dash-edge bg-background px-2 text-foreground"
              >
                {Array.from({ length: data.ceiling + 1 }, (_, n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {c.scope !== "personal" ? (
              <label className="flex items-center gap-2 text-[13px] text-foreground/80">
                <Trans context="companions, customize: which engine a companion speaks through">Engine</Trans>
                <select
                  value={c.provider}
                  onChange={(e) => patch(c, { provider: e.target.value })}
                  className="min-h-11 rounded-lg border border-dash-edge bg-background px-2 text-foreground"
                >
                  <option value="village">{c.chatEngine}</option>
                  <option value="saberra">{c.outsideConnected ? c.outsideEngine : engineNotConnected(c.outsideEngine)}</option>
                </select>
              </label>
            ) : (
              <span className="text-[13px] text-foreground/80"><Trans context="YourCompanions, span">Speaks through the guide you chose: {c.engine}</Trans></span>
            )}
            <label className="flex min-h-11 items-center gap-2 text-[13px] text-foreground/80">
              <input type="checkbox" checked={c.status === "resting"} onChange={(e) => patch(c, { status: e.target.checked ? "resting" : "active" })} />
              <Trans context="companions, customize: tick to let a companion rest">Resting</Trans>
            </label>
            <span className="flex gap-1">
              <button type="button" aria-label={t({ message: `Move ${c.name} earlier`, context: "companions, customize: move a companion up the list, screen reader" })} disabled={i === 0} onClick={() => move(i, -1)} className={`${BTN_LINE} px-3`}>
                ↑
              </button>
              <button type="button" aria-label={t({ message: `Move ${c.name} later`, context: "companions, customize: move a companion down the list, screen reader" })} disabled={i === all.length - 1} onClick={() => move(i, 1)} className={`${BTN_LINE} px-3`}>
                ↓
              </button>
            </span>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="m-0 text-sm text-notice">
          {error}
        </p>
      ) : null}
    </div>
  );
}
