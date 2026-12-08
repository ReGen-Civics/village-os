/**
 * Introductions: say what you seek, confirm what you could offer, and answer
 * the few good matches the village proposes. Designed at 390px first: one
 * column, 44px tap targets, the inbox above the fold because the yes is the
 * point of the page.
 *
 * Bodies render as TEXT (React escapes); there is no HTML pipeline here to
 * sanitize, the same posture Messages takes.
 */
import Layout from "@/components/Layout";
import ComingSoonPanel from "@/components/ComingSoonPanel";
import ModuleGate, { SignInDoors } from "@/components/modules/ModuleGate";
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { useAuth } from "@/contexts/AuthContext";
import { authToken } from "@/lib/gameApi";
import { actionError } from "@/lib/actionOutcome";
import { Check, EyeOff, Handshake, Pause, Plus, X } from "lucide-react";
import VoiceArea from "@/components/voice/VoiceArea";
import { useLingui, Trans } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import MicInput from "@/components/form/MicInput";

const headers = (): Record<string, string> => {
  const t = authToken();
  return t
    ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
};

/** Every tap target on this page clears 44px. */
const TAP = "min-h-[44px]";

type Tier = "public" | "members" | "incognito" | "private";

const TIER_GLOSS: Record<Tier, MessageDescriptor> = {
  public: msg({ message: "On the board for anyone the village admits", context: "introductions, who can see it: public" }),
  members: msg({ message: "On the board for signed-in members", context: "introductions, who can see it: members" }),
  incognito: msg({ message: "Matched quietly. Nobody sees your words or name unless you both say yes", context: "introductions, who can see it: incognito" }),
  private: msg({ message: "A note to yourself. Never matched, never shown", context: "introductions, who can see it: private" }),
};

const TIER_NAME: Record<Tier, MessageDescriptor> = {
  public: msg({ message: "Public", context: "introductions, name of who can see it: public" }),
  members: msg({ message: "Members", context: "introductions, name of who can see it: members" }),
  incognito: msg({ message: "Incognito", context: "introductions, name of who can see it: incognito" }),
  private: msg({ message: "Private", context: "introductions, name of who can see it: private" }),
};

const LIFECYCLE_NAME: Record<string, MessageDescriptor> = {
  active: msg({ message: "Active", context: "introductions, my intents, state of an intent: active" }),
  paused: msg({ message: "Paused", context: "introductions, my intents, state of an intent: paused" }),
  fulfilled: msg({ message: "Fulfilled", context: "introductions, my intents, state of an intent: fulfilled" }),
  expired: msg({ message: "Expired", context: "introductions, my intents, state of an intent: expired" }),
};

interface Intent {
  id: string;
  kind: "seek" | "offer";
  text: string;
  why: string | null;
  topics: string[];
  tier: Tier;
  lifecycle: string;
  inferredFrom: Array<{ source: string; label: string }> | null;
}

interface Opportunity {
  id: string;
  status: string;
  mine: { kind: string; text: string };
  theirs: {
    kind: string;
    text: string | null;
    why: string | null;
    topics: string[];
    incognito: boolean;
    counterpart: { userId: string; firstName: string | null } | null;
  };
  reasons: Array<{ index: number; text: string; source: string; aboutMe: boolean }>;
  myAccepted: boolean;
  theirAccepted: boolean;
  declined: { byMe: boolean } | null;
  conversationId: string | null;
}

interface Policy {
  consentAt: string | null;
  maxPerWeek: number;
  topics: string[] | null;
  pausedUntil: string | null;
}

interface BoardEntry {
  id: string;
  kind: "seek" | "offer";
  text: string;
  why: string | null;
  topics: string[];
  firstName: string | null;
}

interface Suggestion {
  source: string;
  label: string;
  text: string;
}

export default function Introductions() {
  const modules = useModules();
  const introductionsModule = useModule("introductions");
  if (modules.loaded && !introductionsModule) {
    return <ModuleGate moduleId="introductions" name="Introductions" />;
  }
  return <IntroductionsPage />;
}

function IntroductionsPage() {
  const { t } = useLingui();
  const { user } = useAuth();
  const [mine, setMine] = useState<Intent[]>([]);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [consentSentence, setConsentSentence] = useState("");
  const [canAct, setCanAct] = useState(false);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [board, setBoard] = useState<BoardEntry[]>([]);
  const [composing, setComposing] = useState(false);
  const [note, setNote] = useState("");

  const loadMine = useCallback(() => {
    if (!authToken()) return;
    fetch("/api/intents/mine", { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setMine(Array.isArray(d.intents) ? d.intents : []);
        setPolicy(d.policy ?? null);
        setConsentSentence(String(d.consentSentence ?? ""));
        setCanAct(!!d.canAct);
      })
      .catch(() => {});
    fetch("/api/intents/opportunities", { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setOpportunities(Array.isArray(d?.opportunities) ? d.opportunities : []))
      .catch(() => {});
  }, []);

  const loadSuggestions = useCallback(() => {
    if (!authToken()) return;
    fetch("/api/intents/suggestions", { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSuggestions(Array.isArray(d?.suggestions) ? d.suggestions : []))
      .catch(() => {});
  }, []);

  const loadBoard = useCallback(() => {
    fetch("/api/intents/board", { headers: headers() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setBoard(Array.isArray(d?.board) ? d.board : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadBoard();
    if (user) {
      loadMine();
      loadSuggestions();
    }
  }, [user, loadBoard, loadMine, loadSuggestions]);

  const say = (text: string) => {
    setNote(text);
    window.setTimeout(() => setNote(""), 4000);
  };

  if (!user) {
    // The module is public here (requireModule admitted the board), so the
    // page keeps its own chrome and offers sign-in inline. SignInToSee
    // carries a whole Layout of its own and belongs to the gate path only.
    return (
      <Layout>
        <div className="container max-w-2xl py-6 sm:py-10 space-y-6">
          <Header />
          <div className="rounded-xl border border-border bg-card p-6 text-center space-y-3">
            <p className="text-sm text-muted-foreground">
              <Trans context="Introductions, p">The rest of this page opens when you sign in: your own intents, offers to confirm, and the
              introductions waiting for you.
            </Trans></p>
            <SignInDoors next="/introductions" />
          </div>
          <Board entries={board} />
        </div>
      </Layout>
    );
  }

  const consented = !!policy?.consentAt;

  return (
    <Layout>
      <div className="container max-w-2xl py-6 sm:py-10 space-y-6">
        <Header />
        {note && (
          <p role="status" className="rounded-lg bg-teal-deep/10 text-teal-deep text-sm px-4 py-3">{note}</p>
        )}

        {!canAct && (
          <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            <Trans context="Introductions, div">Posting and answering introductions opens at the member stage, or during an active stay. The board below is
            yours to read meanwhile.
          </Trans></div>
        )}

        <Inbox opportunities={opportunities} onChanged={loadMine} onSay={say} />

        {canAct && (
          <ConsentCard
            sentence={consentSentence}
            consented={consented}
            onChange={async (consent) => {
              const r = await fetch("/api/intents/policy", {
                method: "PUT",
                headers: headers(),
                body: JSON.stringify({ consent }),
              });
              if (r.ok) {
                say(consent ? t({ message: "Thank you. Suggestions and richer matching are on", context: "introductions, note after the member agreed to matching" }) : t({ message: "Withdrawn. Your intents are paused", context: "introductions, note after the member withdrew consent" }));
                loadMine();
                loadSuggestions();
              }
            }}
          />
        )}

        {canAct && consented && suggestions.length > 0 && (
          <Suggestions
            suggestions={suggestions}
            onConfirm={async (s) => {
              const r = await fetch("/api/intents", {
                method: "POST",
                headers: headers(),
                body: JSON.stringify({
                  kind: "offer",
                  text: s.text,
                  inferredFrom: [{ source: s.source, label: s.label }],
                }),
              });
              if (r.ok) {
                say(t({ message: "Offer confirmed. It joins the pool", context: "introductions, note after a suggested offer was confirmed" }));
                loadMine();
                loadSuggestions();
              }
            }}
            onDismiss={(s) => setSuggestions((prev) => prev.filter((x) => x.source !== s.source))}
          />
        )}

        {canAct && (
          <section className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-foreground"><Trans context="Introductions, h2">My intents</Trans></h2>
              <button
                type="button"
                onClick={() => setComposing((v) => !v)}
                className={`inline-flex items-center gap-2 ${TAP} px-4 rounded-lg bg-teal-deep text-white font-semibold text-sm`}
              >
                <Trans context="Introductions, button"><Plus className="w-4 h-4" aria-hidden="true" />
                New
              </Trans></button>
            </div>
            {composing && (
              <Compose
                onDone={(created) => {
                  setComposing(false);
                  if (created) {
                    say(t({ message: "Posted. The matcher is looking", context: "introductions, note after a new intent was posted" }));
                    loadMine();
                  }
                }}
              />
            )}
            {mine.length === 0 && !composing && (
              <p className="text-sm text-muted-foreground">
                <Trans context="Introductions, p">Say what you seek in your own words. The village listens better than a form suggests.
              </Trans></p>
            )}
            <ul className="space-y-2">
              {mine.map((i) => (
                <MyIntent key={i.id} intent={i} onChanged={loadMine} onSay={say} />
              ))}
            </ul>
          </section>
        )}

        {canAct && (
          <PolicyLine
            policy={policy}
            onSave={async (patch) => {
              const r = await fetch("/api/intents/policy", {
                method: "PUT",
                headers: headers(),
                body: JSON.stringify(patch),
              });
              if (r.ok) {
                say(t({ message: "Saved", context: "introductions, note after the policy was saved" }));
                loadMine();
              }
            }}
          />
        )}

        <Board entries={board} />
      </div>
    </Layout>
  );
}

function Header() {
  return (
    <header>
      <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground flex items-center gap-2">
        <Trans context="Introductions, h1"><Handshake className="w-7 h-7 text-teal-deep" aria-hidden="true" />
        Introductions
      </Trans></h1>
      <p className="text-sm text-muted-foreground mt-1">
        <Trans context="Introductions, p">A few good introductions a week. Both people say yes before a conversation opens.
      </Trans></p>
    </header>
  );
}

function ConsentCard({
  sentence,
  consented,
  onChange,
}: {
  sentence: string;
  consented: boolean;
  onChange: (consent: boolean) => void;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-2">
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={consented}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-1 w-5 h-5 accent-teal-deep"
        />
        <span className="text-sm text-foreground">{sentence}</span>
      </label>
      <p className="text-xs text-muted-foreground pl-8">
        <Trans context="Introductions, p">Until you tick this, matching reads only the words you post here. Withdrawing pauses your intents and deletes
        nothing.
      </Trans></p>
    </section>
  );
}

function Suggestions({
  suggestions,
  onConfirm,
  onDismiss,
}: {
  suggestions: Suggestion[];
  onConfirm: (s: Suggestion) => void;
  onDismiss: (s: Suggestion) => void;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-3">
      <h2 className="font-display text-lg font-bold text-foreground"><Trans context="Introductions, h2">You could offer</Trans></h2>
      <p className="text-xs text-muted-foreground">
        <Trans context="Introductions, p">Drawn from your skills, roles, badges and finished quests. Nothing is posted unless you confirm it.
      </Trans></p>
      <ul className="space-y-2">
        {suggestions.map((s) => (
          <li key={s.source} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
            <span className="text-sm text-foreground">{s.label}</span>
            <span className="flex gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onConfirm(s)}
                className={`inline-flex items-center gap-1 ${TAP} px-3 rounded-lg bg-teal-deep text-white text-xs font-semibold`}
              >
                <Trans context="Introductions, button"><Check className="w-3.5 h-3.5" aria-hidden="true" />
                Confirm
              </Trans></button>
              <button
                type="button"
                onClick={() => onDismiss(s)}
                className={`inline-flex items-center ${TAP} px-3 rounded-lg border border-border text-xs`}
              >
                <Trans context="Introductions, button">Not now
              </Trans></button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Compose({ onDone }: { onDone: (created: boolean) => void }) {
  const { t } = useLingui();
  const [kind, setKind] = useState<"seek" | "offer">("seek");
  const [text, setText] = useState("");
  const [why, setWhy] = useState("");
  const [topics, setTopics] = useState("");
  const [tier, setTier] = useState<Tier>("members");
  const [weeks, setWeeks] = useState(4);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError("");
    const r = await fetch("/api/intents", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        kind,
        text,
        why: why || undefined,
        tier,
        topics: topics.split(",").map((t) => t.trim()).filter(Boolean),
        expiresWeeks: weeks,
      }),
    }).catch(() => null);
    setBusy(false);
    if (r?.ok) return onDone(true);
    const body = await r?.json().catch(() => null);
    setError(String(body?.error ?? t({ message: "That did not save. Try again in a moment", context: "introductions, error when a new intent fails to save" })));
  };

  return (
    <div className="rounded-lg border border-border p-3 space-y-3">
      <div className="flex gap-2" role="radiogroup" aria-label={t({ message: "Kind", context: "Introductions, aria-label" })}>
        {(["seek", "offer"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            aria-pressed={kind === k}
            className={`${TAP} px-4 rounded-lg text-sm font-semibold border ${
              kind === k ? "bg-teal-deep text-white border-teal-deep" : "border-border text-foreground"
            }`}
          >
            {k === "seek" ? t({ message: "I am seeking", context: "introductions, compose, kind button" }) : t({ message: "I can offer", context: "introductions, compose, kind button" })}
          </button>
        ))}
      </div>
      <VoiceArea value={text} onValue={setText}
        talk={{
          label: t({ message: "What you seek or offer", context: "voice field label: introductions request" }),
          purpose: t({ message: "What you are looking for, or what you could give a hand with, in your own words.", context: "voice field purpose: introductions request" }),
        }}
      >
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={500}
        rows={3}
        placeholder={kind === "seek" ? t({ message: "What are you looking for, in your own words?", context: "Introductions, placeholder" }) : t({ message: "What could you give a hand with?", context: "Introductions, placeholder" })}
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
      />
      </VoiceArea>
      <MicInput
        value={why}
        onChange={(e) => setWhy(e.target.value)}
        maxLength={300}
        placeholder={t({ message: "Why it matters to you (optional)", context: "Introductions, placeholder" })}
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
      />
      <MicInput
        value={topics}
        onChange={(e) => setTopics(e.target.value)}
        placeholder={t({ message: "Topics, separated by commas: food, land, music", context: "Introductions, placeholder" })}
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
      />
      <fieldset className="space-y-1">
        <legend className="text-xs font-semibold text-muted-foreground"><Trans context="Introductions, legend">Who can see it</Trans></legend>
        {(Object.keys(TIER_GLOSS) as Tier[]).map((tierKey) => (
          <label key={tierKey} className="flex items-start gap-2 text-sm cursor-pointer">
            {/* The tier names the choice; the gloss explains it. Wrapped in a
                <label> the two were read as one name, so picking a visibility
                meant hearing four sentences to find four words. */}
            <input
              type="radio"
              name="tier"
              checked={tier === tierKey}
              onChange={() => setTier(tierKey)}
              aria-label={i18n._(TIER_NAME[tierKey])}
              aria-describedby={`tier-${tierKey}-gloss`}
              className="mt-1 accent-teal-deep"
            />
            <span>
              <span className="font-semibold">{i18n._(TIER_NAME[tierKey])}</span>
              <span id={`tier-${tierKey}-gloss`} className="block text-xs text-muted-foreground">{i18n._(TIER_GLOSS[tierKey])}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground"><Trans context="Introductions, span">Rests after</Trans></span>
        <select
          value={weeks}
          onChange={(e) => setWeeks(Number(e.target.value))}
          className="rounded-lg border border-border bg-background px-2 py-1"
        >
          <option value={2}>{t({ message: "2 weeks", context: "introductions, compose, rests-after menu" })}</option>
          <option value={4}>{t({ message: "4 weeks", context: "introductions, compose, rests-after menu" })}</option>
          <option value={8}>{t({ message: "8 weeks", context: "introductions, compose, rests-after menu" })}</option>
        </select>
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || !text.trim()}
          onClick={submit}
          className={`${TAP} px-4 rounded-lg bg-teal-deep text-white text-sm font-semibold disabled:opacity-50`}
        >
          <Trans context="Introductions, button">Post it
        </Trans></button>
        <button type="button" onClick={() => onDone(false)} className={`${TAP} px-4 rounded-lg border border-border text-sm`}>
          <Trans context="Introductions, button">Cancel
        </Trans></button>
      </div>
    </div>
  );
}

function MyIntent({ intent, onChanged, onSay }: { intent: Intent; onChanged: () => void; onSay: (t: string) => void }) {
  const { t } = useLingui();
  // SWEEP. Pausing, resuming or retiring an intent swallowed every failure,
  // so a member could press Pause, watch the row stay active, and conclude
  // the control was decorative.
  const set = async (patch: Record<string, unknown>) => {
    const r = await fetch(`/api/intents/${intent.id}`, { method: "PUT", headers: headers(), body: JSON.stringify(patch) }).catch(
      () => null,
    );
    const wrong = actionError({ ok: !!r?.ok, error: null });
    if (wrong) onSay(wrong);
    onChanged();
  };
  const resting = intent.lifecycle !== "active";
  return (
    <li className="rounded-lg border border-border px-3 py-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm text-foreground">
            <span className="font-semibold">{intent.kind === "seek" ? t({ message: "Seeking", context: "introductions, my intents, label before the text" }) : t({ message: "Offering", context: "introductions, my intents, label before the text" })}:</span> {intent.text}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            <span>{i18n._(TIER_NAME[intent.tier])}</span>
            {intent.topics.length > 0 && <> · {intent.topics.join(", ")}</>}
            {resting && <> · {LIFECYCLE_NAME[intent.lifecycle] ? i18n._(LIFECYCLE_NAME[intent.lifecycle]) : intent.lifecycle}</>}
            {intent.inferredFrom?.length ? <> <Trans context="introductions, my intents, note on an offer taken from the member's record">· confirmed from your record</Trans></> : null}
          </p>
        </div>
        <span className="flex gap-1 shrink-0">
          {intent.lifecycle === "active" ? (
            <button
              type="button"
              title={t({ message: "Pause", context: "Introductions, title" })}
              aria-label={t({ message: `Pause: ${intent.text}`, context: "introductions, my intents, pause button accessible name" })}
              onClick={() => set({ lifecycle: "paused" })}
              className={`inline-flex items-center justify-center ${TAP} min-w-[44px] rounded-lg border border-border`}
            >
              <Pause className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => set({ lifecycle: "active" })}
              className={`inline-flex items-center ${TAP} px-3 rounded-lg border border-border text-xs`}
            >
              <Trans context="Introductions, button">Wake it
            </Trans></button>
          )}
          {intent.lifecycle === "active" && (
            <button
              type="button"
              title={t({ message: "Fulfilled", context: "Introductions, title" })}
              aria-label={t({ message: `Mark fulfilled: ${intent.text}`, context: "introductions, my intents, fulfilled button accessible name" })}
              onClick={() => set({ lifecycle: "fulfilled" })}
              className={`inline-flex items-center justify-center ${TAP} min-w-[44px] rounded-lg border border-border`}
            >
              <Check className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </span>
      </div>
    </li>
  );
}

function Inbox({
  opportunities,
  onChanged,
  onSay,
}: {
  opportunities: Opportunity[];
  onChanged: () => void;
  onSay: (t: string) => void;
}) {
  const open = opportunities.filter((o) => !["declined", "expired"].includes(o.status));
  if (!open.length) return null;
  return (
    <section className="rounded-xl border-2 border-teal-deep/40 bg-card p-4 space-y-3">
      <h2 className="font-display text-lg font-bold text-foreground"><Trans context="Introductions, h2">Introductions for you</Trans></h2>
      <ul className="space-y-3">
        {open.map((o) => (
          <OpportunityCard key={o.id} opp={o} onChanged={onChanged} onSay={onSay} />
        ))}
      </ul>
    </section>
  );
}

function OpportunityCard({
  opp,
  onChanged,
  onSay,
}: {
  opp: Opportunity;
  onChanged: () => void;
  onSay: (t: string) => void;
}) {
  const { t } = useLingui();
  const them = opp.theirs.incognito
    ? t({ message: "Someone here", context: "introductions, a match whose person is not named" })
    : opp.theirs.counterpart?.firstName ?? t({ message: "A member", context: "introductions, a match whose person has no first name" });
  const waitingFor = opp.theirs.incognito ? t({ message: "them", context: "introductions, a match waiting on an answer, stand-in for a person who is not named" }) : them;
  /*
   * SWEEP (the incomplete loop). Accept and decline printed their
   * confirmation on success and said NOTHING on failure, so a member who
   * tapped Accept on a dropped connection saw the same screen either way and
   * had no reason to try again.
   */
  const act = async (path: string, success: string) => {
    const r = await fetch(`/api/intents/opportunities/${opp.id}/${path}`, { method: "POST", headers: headers() }).catch(
      () => null,
    );
    const wrong = actionError({ ok: !!r?.ok, error: null });
    onSay(wrong ?? success);
    onChanged();
  };
  return (
    <li className="rounded-lg border border-border p-3 space-y-2">
      <p className="text-sm text-foreground">
        {opp.theirs.incognito ? (
          <Trans context="introductions, a match whose person is not named">Someone here is looking for what you offer.</Trans>
        ) : (
          <>
            <span className="font-semibold">{them}</span>{" "}
            {opp.theirs.kind === "seek" ? t({ message: "is seeking", context: "introductions, a match, after the person's name" }) : t({ message: "offers", context: "introductions, a match, after the person's name" })}: {opp.theirs.text}
          </>
        )}
      </p>
      {opp.reasons.length > 0 && (
        <ul className="space-y-1">
          {opp.reasons.map((r) => (
            <li key={r.index} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>· {r.text}</span>
              {r.aboutMe && (
                <button
                  type="button"
                  title={t({ message: "About me? Hide this sentence", context: "Introductions, title" })}
                  aria-label={t({ message: `Hide this sentence about you: ${r.text}`, context: "introductions, a match, hide-a-reason button accessible name" })}
                  onClick={() => act(`reasons/${r.index}/hide`, t({ message: "Hidden. It no longer shows to anyone", context: "introductions, note after a reason was hidden" }))}
                  className="inline-flex items-center gap-1 shrink-0 underline decoration-dotted"
                >
                  <Trans context="Introductions, button"><EyeOff className="w-3 h-3" aria-hidden="true" />
                  about me?
                </Trans></button>
              )}
            </li>
          ))}
        </ul>
      )}
      {opp.status === "opened" && opp.conversationId ? (
        <p className="text-sm">
          <Trans context="Introductions, p">You both said yes.{" "}
          <Link href={`/messages/${opp.conversationId}`} className="font-semibold text-teal-deep underline">
            Open the thread
          </Link>{" "}
          and say hello in your own words.
        </Trans></p>
      ) : opp.myAccepted ? (
        <p className="text-sm text-muted-foreground">
          <Trans context="Introductions, p">You said yes. Waiting for {waitingFor}.
        </Trans></p>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => act("accept", t({ message: "Your yes is in", context: "introductions, note after the member said yes" }))}
            className={`${TAP} px-4 rounded-lg bg-teal-deep text-white text-sm font-semibold`}
          >
            {opp.theirAccepted ? t({ message: "Yes, open the thread", context: "introductions, a match, accept button when the other person already said yes" }) : t({ message: "Yes, introduce us", context: "introductions, a match, accept button" })}
          </button>
          <button
            type="button"
            onClick={() => act("decline", t({ message: "Quietly closed", context: "introductions, note after the member declined" }))}
            className={`${TAP} px-4 rounded-lg border border-border text-sm`}
          >
            <Trans context="Introductions, button">Not now
          </Trans></button>
        </div>
      )}
    </li>
  );
}

function PolicyLine({
  policy,
  onSave,
}: {
  policy: Policy | null;
  onSave: (patch: Record<string, unknown>) => void;
}) {
  const { t } = useLingui();
  const [maxPerWeek, setMaxPerWeek] = useState(policy?.maxPerWeek ?? 2);
  const [topics, setTopics] = useState((policy?.topics ?? []).join(", "));
  useEffect(() => {
    setMaxPerWeek(policy?.maxPerWeek ?? 2);
    setTopics((policy?.topics ?? []).join(", "));
  }, [policy]);
  const paused = !!policy?.pausedUntil && new Date(policy.pausedUntil).getTime() > Date.now();
  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-3">
      <h2 className="font-display text-lg font-bold text-foreground"><Trans context="Introductions, h2">My policy line</Trans></h2>
      <label className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground"><Trans context="Introductions, span">Introductions a week, at most</Trans></span>
        <select
          value={maxPerWeek}
          onChange={(e) => setMaxPerWeek(Number(e.target.value))}
          className="rounded-lg border border-border bg-background px-2 py-1"
        >
          {[0, 1, 2, 3].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="text-muted-foreground"><Trans context="Introductions, span">Only about these topics (empty means anything)</Trans></span>
        <MicInput
          value={topics}
          onChange={(e) => setTopics(e.target.value)}
          placeholder={t({ message: "food, land", context: "Introductions, placeholder" })}
          className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() =>
            onSave({
              maxPerWeek,
              topics: topics.trim() ? topics.split(",").map((t) => t.trim()).filter(Boolean) : null,
            })
          }
          className={`${TAP} px-4 rounded-lg bg-teal-deep text-white text-sm font-semibold`}
        >
          <Trans context="Introductions, button">Save
        </Trans></button>
        {paused ? (
          <button
            type="button"
            onClick={() => onSave({ pauseDays: null })}
            className={`${TAP} px-4 rounded-lg border border-border text-sm`}
          >
            <Trans context="Introductions, button">Resume introductions
          </Trans></button>
        ) : (
          <button
            type="button"
            onClick={() => onSave({ pauseDays: 14 })}
            className={`${TAP} px-4 rounded-lg border border-border text-sm`}
          >
            <Trans context="Introductions, button">Pause for two weeks
          </Trans></button>
        )}
      </div>
    </section>
  );
}

function Board({ entries }: { entries: BoardEntry[] }) {
  const { t } = useLingui();
  // Nothing posted yet (UNFINISHED-AREAS 4): the area is coming, said plainly, in place of a page with no board.
  if (!entries.length) {
    return (
      <ComingSoonPanel
        title={t({ message: "Introductions", context: "coming soon: the introductions board" })}
        body={t({ message: "When members say what they seek and what they offer, it gathers here, and both people say yes before a conversation opens.", context: "coming soon: the introductions board" })}
      />
    );
  }
  return (
    <section className="rounded-xl border border-border bg-card p-4 space-y-3">
      <h2 className="font-display text-lg font-bold text-foreground"><Trans context="Introductions, h2">The board</Trans></h2>
      <ul className="space-y-2">
        {entries.map((b) => (
          <li key={b.id} className="rounded-lg border border-border px-3 py-2">
            <p className="text-sm text-foreground">
              <span className="font-semibold">
                {b.firstName ?? t({ message: "A member", context: "introductions, the board, a person with no first name" })} {b.kind === "seek" ? t({ message: "is seeking", context: "introductions, a match, after the person's name" }) : t({ message: "offers", context: "introductions, a match, after the person's name" })}:
              </span>{" "}
              {b.text}
            </p>
            {(b.why || b.topics.length > 0) && (
              <p className="text-xs text-muted-foreground mt-0.5">
                {b.why}
                {b.why && b.topics.length > 0 && " · "}
                {b.topics.join(", ")}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
