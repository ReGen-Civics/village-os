/**
 * Messages: the inbox and the thread view.
 *
 * Designed at 390px first. The thread is a full-height column with the header
 * pinned to the top and the composer pinned above the keyboard, every tap
 * target is at least 44px, and the back arrow lives in the header because a
 * phone has no other way back. The wide layout is the same column, centred.
 *
 * Bodies render as TEXT (React escapes) — there is no HTML pipeline here to
 * sanitize, the same posture the forum takes.
 */
import Layout from "@/components/Layout";
import NotFound from "@/pages/NotFound";
import ModuleGate, { SignInToSee } from "@/components/modules/ModuleGate";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useRoute, useSearch } from "wouter";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { useAuth } from "@/contexts/AuthContext";
import { authToken, useGameConfig } from "@/lib/gameApi";
import { isMemberView, type AdmissionView } from "@/lib/newcomer";
import MessagesMembersOnly from "@/components/messages/MessagesMembersOnly";
import { toast } from "sonner";
import { reportFeedback } from "@/lib/reportFeedback";
import { actionError } from "@/lib/actionOutcome";
import {
  ArrowLeft, Bell, BellOff, LogOut, Pencil, Plus, Search, Send, Trash2,
  ListChecks, Scroll, UserMinus, UserPlus, X,
} from "lucide-react";
import { MushroomNetwork, SunLeaf, TreeCrown } from "@/components/sacred/living";
import {
  canManageMembers,
  canRename,
  groupMessagesByDay,
  initialsOf,
  inboxUnreadTotal,
  isWorkThread,
  memberSummary,
  relativeTime,
  sortInbox,
  splitInbox,
  threadTitle,
  unreadBadge,
  workHref,
  workLabel,
  type ConversationMemberView,
  type InboxConversation,
  type ThreadMessage,
} from "@/lib/messaging";
import VoiceArea from "@/components/voice/VoiceArea";
import { Trans, useLingui } from "@lingui/react/macro";
import MicInput from "@/components/form/MicInput";

const headers = (): Record<string, string> => {
  const t = authToken();
  return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
};

/**
 * The global rule in index.css covers CSS transitions; it cannot reach a
 * scrollIntoView call, which is a script API. Jumping instead of gliding is
 * the whole point for someone who asked for less motion.
 */
function scrollBehavior(): ScrollBehavior {
  if (typeof window === "undefined" || !window.matchMedia) return "auto";
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

/** Every tap target on this page clears 44px. */
const TAP = "min-h-[44px]";

export default function Messages() {
  const [, params] = useRoute("/messages/:id");
  const modules = useModules();
  const messagingModule = useModule("messaging");
  // The framework decides existence. ModuleGate keeps the ordinary 404 for
  // off and preview, and offers sign-in when the module is members-only and
  // the visitor simply is not signed in yet (R36).
  const { user } = useAuth();
  const cfg = useGameConfig();
  if (modules.loaded && !messagingModule) return <ModuleGate moduleId="messaging" name="Messages" />;
  // A newcomer (signed in, not admitted yet) is told on the page itself, before any inbox or "New" button is
  // drawn: the server already refuses them a message (`message.send`), and the page used to invite them to
  // "message anyone here" first. Until the ladder arrives a member admitted by stage alone reads as a newcomer,
  // so the page waits for it rather than flashing the refusal at them.
  if (user && !isMemberView(user as AdmissionView, cfg?.stages ?? null)) {
    if (!cfg) return <Layout><div className="container max-w-2xl py-6 sm:py-10" aria-busy="true" /></Layout>;
    return <MessagesMembersOnly />;
  }
  return params?.id ? <ThreadView id={params.id} /> : <Inbox />;
}


// ── Inbox ────────────────────────────────────────────────────────────────────

function Inbox() {
  const { t } = useLingui();
  const { user } = useAuth();
  const [conversations, setConversations] = useState<InboxConversation[]>([]);
  /* A failed inbox read is not an empty inbox (whole-app QA, 25 Nov 2026): it used to say "No conversations yet". */
  const [inboxFailed, setInboxFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [composing, setComposing] = useState(false);
  // `?new=1` opens the composer: the shortcuts button's "New conversation".
  const search = useSearch();
  const [, navigate] = useLocation();
  useEffect(() => {
    if (new URLSearchParams(search).get("new") === "1") {
      setComposing(true);
      navigate("/messages", { replace: true });
    }
  }, [search, navigate]);

  const load = useCallback(() => {
    // Signed out, the inbox is the sign-in card below and the route would
    // answer 401. Asking anyway was a failed request the browser logged on
    // every signed-out visit, so a visitor with no session does not ask.
    if (!authToken()) {
      setLoading(false);
      return;
    }
    fetch("/api/messages", { headers: headers() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { setConversations(Array.isArray(d?.conversations) ? d.conversations : []); setInboxFailed(false); })
      .catch(() => setInboxFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const ordered = useMemo(() => sortInbox(conversations), [conversations]);
  const { work, people } = useMemo(() => splitInbox(ordered), [ordered]);
  const total = useMemo(() => inboxUnreadTotal(conversations), [conversations]);
  const now = new Date();

  // The card this component used to carry inline is the shared one now
  // (ModuleGate renders it too, for visitors who cannot even see the module).
  if (!user) return <SignInToSee moduleId="messaging" name="Messages" next="/messages" />;

  return (
    <Layout>
      <div className="container max-w-2xl py-6 sm:py-10">
        <header className="flex items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground"><Trans context="Messages, h1">Messages</Trans></h1>
            <p className="text-sm text-muted-foreground">
              {total > 0 ? t({ message: `${total} waiting for you`, context: "messages, inbox, count of conversations waiting" }) : t({ message: "All caught up", context: "messages, inbox, nothing waiting" })}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setComposing(true)}
            className={`inline-flex items-center gap-2 ${TAP} px-4 rounded-lg bg-teal-deep text-white font-semibold text-sm`}
          >
            <Trans context="Messages, button"><Plus className="w-4 h-4" aria-hidden="true" />
            New
          </Trans></button>
        </header>

        {composing && <NewConversation onClose={() => setComposing(false)} />}

        {loading && <p className="text-sm text-muted-foreground py-8 text-center"><Trans context="Messages, p">Loading your conversations…</Trans></p>}

        {!loading && inboxFailed && (
          <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3">
            <p className="text-sm text-foreground"><Trans context="messages: the inbox read failed">Your conversations didn't load. They are safe; try again in a moment.</Trans></p>
            <button type="button" onClick={load} className="jw-btn inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"><Trans context="messages: retry the inbox read">Try again</Trans></button>
          </div>
        )}

        {!loading && !inboxFailed && !ordered.length && (
          <div className="rounded-xl border border-border bg-card p-8 text-center">
            <MushroomNetwork className="w-7 h-7 mx-auto mb-3 text-muted-foreground" aria-hidden="true" />
            <p className="font-semibold text-foreground mb-1"><Trans context="Messages, p">No conversations yet</Trans></p>
            <p className="text-sm text-muted-foreground"><Trans context="Messages, p">Tap New to message anyone here.</Trans></p>
          </div>
        )}

        {/* The quests and tasks this member shares with others, each its own chat. */}
        {work.length > 0 && (
          <section aria-labelledby="shared-work-heading" className="mb-6">
            <h2 id="shared-work-heading" className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-2 px-1">
              <Trans context="Messages, h2">Shared work
            </Trans></h2>
            <InboxList list={work} viewerId={user.id} now={now} />
          </section>
        )}

        {work.length > 0 && people.length > 0 && (
          <h2 className="text-xs font-bold uppercase tracking-wide text-muted-foreground mb-2 px-1"><Trans context="Messages, h2">Conversations</Trans></h2>
        )}
        <InboxList list={people} viewerId={user.id} now={now} />
      </div>
    </Layout>
  );
}

/** One run of conversation rows. Shared work rows say what they are about. */
function InboxList({ list, viewerId, now }: { list: InboxConversation[]; viewerId: string; now: Date }) {
  const { t } = useLingui();
  if (!list.length) return null;
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card overflow-hidden">
      {list.map((c) => {
        const title = c.title || threadTitle(c, viewerId);
        const badge = unreadBadge(c.unreadCount);
        const work = isWorkThread(c);
        return (
          <li key={c.id}>
            <Link
              href={`/messages/${c.id}`}
              className={`flex items-center gap-3 px-4 py-3 ${TAP} hover:bg-muted/50 transition-colors`}
            >
              <span
                className="shrink-0 w-11 h-11 rounded-full bg-teal-deep/10 text-teal-deep grid place-items-center font-semibold text-sm"
                aria-hidden="true"
              >
                {c.kind === "direct" ? (
                  initialsOf(title)
                ) : work ? (
                  c.contextType === "task" ? <ListChecks className="w-5 h-5" /> : <Scroll className="w-5 h-5" />
                ) : (
                  <MushroomNetwork className="w-5 h-5" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2">
                  <span className={`truncate ${c.unreadCount ? "font-bold" : "font-semibold"} text-foreground`}>
                    {title}
                  </span>
                  {c.kind !== "direct" && (
                    <span className="text-xs text-muted-foreground shrink-0">{c.memberCount}</span>
                  )}
                  <span className="ml-auto text-xs text-muted-foreground shrink-0">
                    {relativeTime(c.lastMessageAt, now)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm text-muted-foreground">
                    {work && <span className="font-medium">{workLabel(c)} · </span>}
                    {c.preview || t({ message: "No messages yet", context: "messages, inbox row of a conversation with no messages" })}
                  </span>
                  {badge && (
                    <span className="ml-auto shrink-0 min-w-[22px] h-[22px] px-1.5 rounded-full bg-teal-deep text-white text-xs font-bold grid place-items-center">
                      {badge}
                    </span>
                  )}
                  {c.muted && <BellOff className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-label={t({ message: "Muted", context: "Messages, aria-label" })} />}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

interface PersonResult {
  userId: string;
  name: string;
  handle: string | null;
}

/** Search people, pick one for a direct thread or several for a named group. */
function NewConversation({ onClose }: { onClose: () => void }) {
  const { t } = useLingui();
  const [, navigate] = useLocation();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PersonResult[]>([]);
  const [chosen, setChosen] = useState<PersonResult[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const id = setTimeout(() => {
      fetch(`/api/messages/people?q=${encodeURIComponent(query.trim())}`, { headers: headers() })
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => setResults(Array.isArray(d) ? d : []))
        .catch(() => setResults([]));
    }, 200);
    return () => clearTimeout(id);
  }, [query]);

  const toggle = (p: PersonResult) => {
    setChosen((prev) => (prev.some((x) => x.userId === p.userId) ? prev.filter((x) => x.userId !== p.userId) : [...prev, p]));
    setQuery("");
    setResults([]);
  };

  const start = async () => {
    setError("");
    setBusy(true);
    try {
      const isGroup = chosen.length > 1;
      const res = await fetch(isGroup ? "/api/messages/groups" : "/api/messages/direct", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify(
          isGroup ? { name: name.trim(), memberIds: chosen.map((c) => c.userId) } : { userId: chosen[0]?.userId },
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? t({ message: "That didn't go through. Try again.", context: "messages, new conversation, error when starting fails" }));
        return;
      }
      onClose();
      navigate(`/messages/${data.id}`);
    } finally {
      setBusy(false);
    }
  };

  const needsName = chosen.length > 1;
  const ready = chosen.length > 0 && (!needsName || !!name.trim());

  return (
    <div className="rounded-xl border border-border bg-card p-4 mb-5">
      <h2 className="font-semibold text-foreground mb-3"><Trans context="Messages, h2">Start a conversation</Trans></h2>

      {!!chosen.length && (
        <ul className="flex flex-wrap gap-2 mb-3">
          {chosen.map((c) => (
            <li key={c.userId}>
              <button
                type="button"
                onClick={() => toggle(c)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full bg-teal-deep/10 text-teal-deep text-sm font-medium"
              >
                {c.name}
                <span aria-hidden="true">×</span>
                <span className="sr-only"><Trans context="Messages, span">Remove {c.name}</Trans></span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <label className="block relative mb-3">
        <span className="sr-only"><Trans context="Messages, span">Search for a member by name or handle</Trans></span>
        <Search
          className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <MicInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t({ message: "Search by name or handle", context: "Messages, placeholder" })}
          className={`w-full ${TAP} pl-9 pr-3 rounded-lg border border-border bg-background text-foreground`}
        />
      </label>

      {!!results.length && (
        <ul className="divide-y divide-border rounded-lg border border-border mb-3 overflow-hidden">
          {results.map((p) => (
            <li key={p.userId}>
              <button
                type="button"
                onClick={() => toggle(p)}
                className={`w-full text-left flex items-center gap-3 px-3 ${TAP} hover:bg-muted/50`}
              >
                <span className="w-8 h-8 rounded-full bg-teal-deep/10 text-teal-deep grid place-items-center text-xs font-semibold" aria-hidden="true">
                  {initialsOf(p.name)}
                </span>
                <span className="text-sm text-foreground">{p.name}</span>
                {p.handle && <span className="text-xs text-muted-foreground">@{p.handle}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {needsName && (
        <label className="block mb-3">
          <span className="block text-sm font-medium text-foreground mb-1"><Trans context="Messages, span">Name this group</Trans></span>
          <MicInput
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t({ message: "Water crew", context: "Messages, placeholder" })}
            maxLength={120}
            className={`w-full ${TAP} px-3 rounded-lg border border-border bg-background text-foreground`}
          />
        </label>
      )}

      {error && <p role="alert" className="text-sm text-destructive mb-3">{error}</p>}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={!ready || busy}
          onClick={start}
          className={`inline-flex items-center ${TAP} px-5 rounded-lg bg-teal-deep text-white font-semibold text-sm disabled:opacity-50`}
        >
          {busy ? t({ message: "Starting…", context: "messages, new conversation, start button while working" }) : t({ message: "Start", context: "messages, new conversation, start button" })}
        </button>
        <button type="button" onClick={onClose} className={`inline-flex items-center ${TAP} px-4 rounded-lg border border-border text-sm`}>
          <Trans context="Messages, button">Cancel
        </Trans></button>
      </div>
    </div>
  );
}

/**
 * Add people to a group thread. Same search as starting a conversation, with
 * one difference that matters: members already present are filtered OUT of the
 * results rather than shown and refused. Re-adding somebody who is already
 * there is a no-op the server accepts, so offering it would be a control that
 * looks like it did nothing.
 */
function AddMembers({
  present,
  onAdd,
  onCancel,
}: {
  present: string[];
  onAdd: (ids: string[]) => Promise<boolean>;
  onCancel: () => void;
}) {
  const { t } = useLingui();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PersonResult[]>([]);
  const [chosen, setChosen] = useState<PersonResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const id = setTimeout(() => {
      fetch(`/api/messages/people?q=${encodeURIComponent(query.trim())}`, { headers: headers() })
        .then((r) => (r.ok ? r.json() : []))
        .then((d) => setResults(Array.isArray(d) ? d.filter((p: PersonResult) => !present.includes(p.userId)) : []))
        .catch(() => setResults([]));
    }, 200);
    return () => clearTimeout(id);
  }, [query, present]);

  const submit = async () => {
    if (!chosen.length || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!(await onAdd(chosen.map((c) => c.userId)))) {
        setError(t({ message: "That didn't go through. The group may be full.", context: "messages, add members, error when adding fails" }));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-border bg-card p-3 mb-3">
      {!!chosen.length && (
        <ul className="flex flex-wrap gap-2 mb-2">
          {chosen.map((c) => (
            <li key={c.userId}>
              <button
                type="button"
                onClick={() => setChosen((prev) => prev.filter((x) => x.userId !== c.userId))}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full bg-teal-deep/10 text-teal-deep text-sm font-medium"
              >
                {c.name}
                <X className="w-3 h-3" aria-hidden="true" />
                <span className="sr-only"><Trans context="Messages, span">Remove {c.name} from the list</Trans></span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <label className="block relative mb-2">
        <span className="sr-only"><Trans context="Messages, span">Search for someone to add</Trans></span>
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <MicInput
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t({ message: "Search by name or handle", context: "Messages, placeholder" })}
          className={`w-full ${TAP} pl-9 pr-3 rounded-lg border border-border bg-background text-foreground`}
        />
      </label>

      {!!results.length && (
        <ul className="divide-y divide-border rounded-lg border border-border mb-2 overflow-hidden">
          {results.map((p) => (
            <li key={p.userId}>
              <button
                type="button"
                onClick={() => {
                  setChosen((prev) => (prev.some((x) => x.userId === p.userId) ? prev : [...prev, p]));
                  setQuery("");
                  setResults([]);
                }}
                className={`w-full text-left flex items-center gap-3 px-3 ${TAP} hover:bg-muted/50`}
              >
                <span className="w-8 h-8 rounded-full bg-teal-deep/10 text-teal-deep grid place-items-center text-xs font-semibold" aria-hidden="true">
                  {initialsOf(p.name)}
                </span>
                <span className="text-sm text-foreground">{p.name}</span>
                {p.handle && <span className="text-xs text-muted-foreground">@{p.handle}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && <p role="alert" className="text-sm text-destructive mb-2">{error}</p>}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={!chosen.length || busy}
          onClick={submit}
          className={`inline-flex items-center ${TAP} px-4 rounded-lg bg-teal-deep text-white font-semibold text-sm disabled:opacity-50`}
        >
          {busy ? t({ message: "Adding…", context: "messages, add members, add button while working" }) : t({ message: "Add", context: "messages, add members, add button" })}
        </button>
        <button type="button" onClick={onCancel} className={`inline-flex items-center ${TAP} px-3 rounded-lg border border-border text-sm`}>
          <Trans context="Messages, button">Cancel
        </Trans></button>
      </div>
    </div>
  );
}

// ── Thread ───────────────────────────────────────────────────────────────────

interface ThreadData {
  id: string;
  kind: "direct" | "group" | "crew";
  name: string | null;
  title: string;
  role: "owner" | "member";
  muted: boolean;
  lastReadSeq: number;
  latestSeq: number;
  members: ConversationMemberView[];
  messages: ThreadMessage[];
  contextType?: string | null;
  contextId?: string | null;
}

function ThreadView({ id }: { id: string }) {
  const { t } = useLingui(); const them = t({ message: "them", context: "messages, thread, stand-in for a member's name inside a sentence" });
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const [thread, setThread] = useState<ThreadData | null>(null);
  const [gone, setGone] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [adding, setAdding] = useState(false);
  const bottom = useRef<HTMLDivElement | null>(null);

  const load = useCallback(
    (markRead: boolean) => {
      fetch(`/api/messages/${id}`, { headers: headers() })
        .then((r) => {
          // 404 covers both "no such conversation" and "not yours", on
          // purpose: the server will not tell anyone which it was.
          if (r.status === 404) {
            setGone(true);
            return null;
          }
          // Anything else that is not ok has to land somewhere too. 404 was the only
          // handled failure, so a 401, a 500 or a thrown fetch all returned null into
          // `if (!d) return`, `thread` stayed at its first-paint null, and the page
          // said "Loading the conversation" for as long as anyone waited. Not
          // reachable today only because the module gate answers 404 first. It
          // becomes reachable the moment messaging is switched on.
          if (!r.ok) {
            setLoadFailed(true);
            return null;
          }
          return r.json();
        })
        .then((d: ThreadData | null) => {
          if (!d) return;
          setThread(d);
          if (markRead && d.latestSeq > d.lastReadSeq) {
            fetch(`/api/messages/${id}/read`, {
              // save-ok: a read receipt, and the cursor it moves is re-read on
              // the next open. Nothing on this screen claims it landed.
              method: "POST",
              headers: headers(),
              body: JSON.stringify({ seq: d.latestSeq }),
            }).catch(() => {});
          }
        })
        .catch(() => {});
    },
    [id],
  );

  useEffect(() => load(true), [load]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: scrollBehavior(), block: "end" });
  }, [thread?.messages?.length]);

  const send = async () => {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch(`/api/messages/${id}/messages`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? t({ message: "That didn't send. Try again.", context: "messages, thread, error when a message fails to send" }));
        return;
      }
      setDraft("");
      load(true);
    } finally {
      setSending(false);
    }
  };

  /*
   * SWEEP (the incomplete loop). One helper, six call sites, and the boolean
   * dropped at every one of them. Handing a conversation on, removing a
   * member and deleting a message all sit behind a confirm dialog, so a
   * refusal read as "I pressed yes and the screen did not change" on exactly
   * the acts where being wrong matters most. A throw here was an unhandled
   * rejection on top.
   *
   * The word is said HERE rather than at the six call sites: two of them
   * already read the boolean to decide where to navigate, and neither said
   * anything either, so one place covers all eight paths and cannot drift.
   * Success stays silent on purpose. The thread reloads and the member can
   * see it, which is the rule this helper was already following.
   */
  const act = async (path: string, init: RequestInit) => {
    const res = await fetch(`/api/messages/${id}${path}`, { headers: headers(), ...init }).catch(() => null);
    const said = res ? (await res.clone().json().catch(() => ({})))?.error ?? null : null;
    const wrong = actionError({ ok: !!res?.ok, error: said });
    if (wrong) {
      toast.error(wrong);
      return false;
    }
    load(false);
    return true;
  };

  /**
   * Reporting does not go through act().
   *
   * act() reloads the thread and answers a boolean, which is right for edits
   * and removals: the screen changes and the member can see it worked. A
   * report changes NOTHING on screen by design, so the boolean was the only
   * evidence it had happened and every caller dropped it. This one speaks.
   */
  const report = async (messageId: string, reason: string) => {
    let outcome: { ok: boolean; status: number; fresh?: boolean; error?: string | null };
    try {
      const res = await fetch(`/api/messages/${id}/messages/${messageId}/report`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      outcome = { ok: res.ok, status: res.status, fresh: data?.fresh, error: data?.message ?? data?.error ?? null };
    } catch {
      // Offline or a dropped connection. Nothing was filed, and the member
      // needs to know that much.
      outcome = { ok: false, status: 0 };
    }
    const said = reportFeedback(outcome);
    if (said.tone === "success") toast.success(said.message);
    else toast.error(said.message);
  };

  if (gone) return <NotFound />;
  if (!thread && loadFailed) {
    return (
      <Layout>
        <div className="container max-w-2xl py-24 text-center">
          <h1 className="font-display text-2xl font-bold text-foreground mb-3"><Trans context="Messages, h1">This conversation didn't load.</Trans></h1>
          <p className="text-muted-foreground mb-8"><Trans context="Messages, p">Reload to try again.</Trans></p>
          <Link href="/messages" className="text-teal-deep font-medium"><Trans context="Messages, Link">← Back to messages</Trans></Link>
        </div>
      </Layout>
    );
  }
  if (!user || !thread) {
    return (
      <Layout>
        <div className="container py-16 text-center text-sm text-muted-foreground"><Trans context="Messages, div">Loading the conversation…</Trans></div>
      </Layout>
    );
  }

  const days = groupMessagesByDay(thread.messages, new Date());
  const subtitle =
    thread.kind === "direct" ? t({ message: "Direct message", context: "messages, thread subtitle of a one-to-one conversation" }) : memberSummary(thread.members, user.id);
  const workThread = isWorkThread(thread);
  const workPage = workThread ? workHref(thread) : null;

  return (
    <Layout>
      {/*
        A column that owns the viewport minus the site header. The message list
        is the only thing that scrolls, so the composer stays reachable with a
        thumb and the keyboard never pushes it off the screen.
      */}
      <div className="container max-w-2xl px-0 sm:px-4">
        <div className="flex flex-col h-[calc(100dvh-4rem)] sm:h-[calc(100dvh-8rem)] sm:my-6 sm:rounded-xl sm:border sm:border-border bg-card overflow-hidden">
          <header className="shrink-0 flex items-center gap-2 px-2 sm:px-4 py-2 border-b border-border bg-card">
            <Link
              href="/messages"
              className={`shrink-0 grid place-items-center w-11 ${TAP} rounded-lg hover:bg-muted`}
              aria-label={t({ message: "Back to all messages", context: "Messages, aria-label" })}
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </Link>
            <button
              type="button"
              onClick={() => setShowMembers((v) => !v)}
              className="min-w-0 flex-1 text-left py-1"
              aria-expanded={showMembers}
            >
              <span className="block truncate font-semibold text-foreground">{thread.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
            </button>
            <button
              type="button"
              onClick={() => act("", { method: "PATCH", body: JSON.stringify({ muted: !thread.muted }) })}
              className={`shrink-0 grid place-items-center w-11 ${TAP} rounded-lg hover:bg-muted`}
              aria-label={thread.muted ? t({ message: "Unmute this conversation", context: "Messages, aria-label" }) : t({ message: "Mute this conversation", context: "Messages, aria-label" })}
            >
              {thread.muted ? <BellOff className="w-5 h-5" aria-hidden="true" /> : <Bell className="w-5 h-5" aria-hidden="true" />}
            </button>
          </header>

          {showMembers && (
            <div className="shrink-0 border-b border-border px-4 py-3 bg-muted/30">
              <ul className="flex flex-wrap gap-2 mb-3">
                {thread.members
                  .filter((m) => !m.left)
                  .map((m) => (
                    <li
                      key={m.userId}
                      className="inline-flex items-center gap-1.5 min-h-[32px] pl-2.5 pr-1 rounded-full bg-card border border-border text-sm"
                    >
                      <span className="w-5 h-5 rounded-full bg-teal-deep/10 text-teal-deep grid place-items-center text-[10px] font-semibold" aria-hidden="true">
                        {initialsOf(m.name)}
                      </span>
                      {m.name ?? t({ message: "A member", context: "messages, thread members list, a member with no name" })}
                      {m.role === "owner" && <span className="text-xs text-muted-foreground"><Trans context="Messages, span">owner</Trans></span>}
                      {/* Owner-only, and never against yourself: the server
                          refuses both, and drawing a control that always 400s
                          teaches people the app is broken. */}
                      {canManageMembers(thread) && m.userId !== user.id && (
                        <span className="inline-flex">
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(t({ message: `Hand this conversation to ${m.name ?? them}? You stay in it as a member.`, context: "messages, thread, confirm before handing the conversation to another member" }))) {
                                act("/owner", { method: "POST", body: JSON.stringify({ userId: m.userId }) });
                              }
                            }}
                            className="grid place-items-center w-8 h-8 rounded-full hover:bg-muted"
                            title={t({ message: `Make ${m.name ?? them} the owner`, context: "messages, thread, tooltip of the make-owner button" })}
                          >
                            <TreeCrown className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="sr-only"><Trans context="Messages, span">Make {m.name ?? "them"} the owner</Trans></span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(t({ message: `Remove ${m.name ?? them} from this conversation?`, context: "messages, thread, confirm before removing a member" }))) {
                                act(`/members/${m.userId}`, { method: "DELETE" });
                              }
                            }}
                            className="grid place-items-center w-8 h-8 rounded-full hover:bg-muted text-destructive"
                            title={t({ message: `Remove ${m.name ?? them}`, context: "messages, thread, tooltip of the remove-member button" })}
                          >
                            <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="sr-only"><Trans context="Messages, span">Remove {m.name ?? "them"}</Trans></span>
                          </button>
                        </span>
                      )}
                    </li>
                  ))}
              </ul>

              {adding && (
                <AddMembers
                  present={thread.members.filter((m) => !m.left).map((m) => m.userId)}
                  onCancel={() => setAdding(false)}
                  onAdd={async (ids) => {
                    const ok = await act("/members", { method: "POST", body: JSON.stringify({ userIds: ids }) });
                    if (ok) setAdding(false);
                    return ok;
                  }}
                />
              )}

              <div className="flex flex-wrap gap-2">
                {canManageMembers(thread) && !adding && (
                  <button
                    type="button"
                    onClick={() => setAdding(true)}
                    className={`inline-flex items-center gap-1.5 ${TAP} px-3 rounded-lg border border-border text-sm`}
                  >
                    <Trans context="Messages, button"><UserPlus className="w-4 h-4" aria-hidden="true" />
                    Add people
                  </Trans></button>
                )}
                {canRename(thread) && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = window.prompt(t({ message: "Name this conversation", context: "messages, thread, prompt for a conversation name" }), thread.name ?? "");
                      if (next && next.trim()) act("", { method: "PATCH", body: JSON.stringify({ name: next.trim() }) });
                    }}
                    className={`inline-flex items-center ${TAP} px-3 rounded-lg border border-border text-sm`}
                  >
                    <Trans context="Messages, button">Rename
                  </Trans></button>
                )}
                {workThread ? (
                  workPage && (
                    <Link href={workPage} className={`inline-flex items-center ${TAP} px-3 rounded-lg border border-border text-sm`}>
                      <Trans context="Messages, Link">Open the {workLabel(thread).toLowerCase()}</Trans>
                    </Link>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(t({ message: "Leave this conversation?", context: "messages, thread, confirm before leaving" }))) return;
                      if (await act("/leave", { method: "POST" })) navigate("/messages");
                    }}
                    className={`inline-flex items-center gap-1.5 ${TAP} px-3 rounded-lg border border-border text-sm text-destructive`}
                  >
                    <Trans context="Messages, button"><LogOut className="w-4 h-4" aria-hidden="true" />
                    Leave
                  </Trans></button>
                )}
              </div>
              {workThread && (
                <p className="text-xs text-muted-foreground mt-2">
                  <Trans context="Messages, p">Everyone on this {workLabel(thread).toLowerCase()} is in this chat while they are on it. Mute it to quiet it.
                </Trans></p>
              )}
              {canManageMembers(thread) && (
                <p className="text-xs text-muted-foreground mt-2">
                  <Trans context="Messages, p">You own this conversation, so you can add people, remove them, and hand it on.
                </Trans></p>
              )}
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-3 sm:px-4 py-4">
            {!thread.messages.length && (
              <p className="text-center text-sm text-muted-foreground py-10">
                <Trans context="Messages, p">No messages yet. Say the first thing.
              </Trans></p>
            )}
            {days.map((day) => (
              <section key={day.label} aria-label={day.label}>
                <h2 className="text-center text-xs font-medium text-muted-foreground my-3">{day.label}</h2>
                <ul className="space-y-2">
                  {day.messages.map((m) => (
                    <li key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[85%] sm:max-w-[75%] ${m.mine ? "items-end" : "items-start"} flex flex-col`}>
                        {!m.mine && thread.kind !== "direct" && (
                          <span className="text-xs text-muted-foreground px-1 mb-0.5">{m.author.name ?? t({ message: "A member", context: "messages, thread, author of a message with no name" })}</span>
                        )}
                        <div
                          className={`rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap break-words ${
                            m.deleted
                              ? "bg-muted text-muted-foreground italic"
                              : m.mine
                                ? "bg-teal-deep text-white"
                                : "bg-muted text-foreground"
                          }`}
                        >
                          {m.deleted ? t({ message: "This message was deleted", context: "messages, thread, stand-in for a deleted message" }) : m.body}
                        </div>
                        <span className="flex items-center gap-2 text-[11px] text-muted-foreground px-1 mt-0.5">
                          {relativeTime(m.createdAt, new Date())}
                          {/* The edit marker is public and permanent. A
                              message that can change after it was read, with
                              no sign it changed, is worse than one that
                              cannot change at all. */}
                          {m.editedAt && !m.deleted && <span title={t({ message: "This message was edited", context: "Messages, title" })}><Trans context="Messages, span">edited</Trans></span>}
                          {m.mine && !m.deleted && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = window.prompt(t({ message: "Edit this message", context: "messages, thread, prompt to edit a message" }), m.body);
                                if (next !== null && next.trim() && next.trim() !== m.body) {
                                  act(`/messages/${m.id}`, { method: "PATCH", body: JSON.stringify({ body: next.trim() }) });
                                }
                              }}
                              className="inline-flex items-center gap-1 py-2 hover:text-foreground"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                              <span className="sr-only"><Trans context="Messages, span">Edit this message</Trans></span>
                            </button>
                          )}
                          {m.mine && !m.deleted && (
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(t({ message: "Delete this message?", context: "messages, thread, confirm before deleting a message" }))) {
                                  act(`/messages/${m.id}`, { method: "DELETE" });
                                }
                              }}
                              className="inline-flex items-center gap-1 py-2 hover:text-destructive"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                              <span className="sr-only"><Trans context="Messages, span">Delete this message</Trans></span>
                            </button>
                          )}
                          {!m.mine && !m.deleted && (
                            <button
                              type="button"
                              onClick={() => {
                                const reason = window.prompt(t({ message: "What is wrong with this message?", context: "messages, thread, prompt for the reason when reporting a message" }));
                                if (reason !== null) {
                                  void report(m.id, reason);
                                }
                              }}
                              className="inline-flex items-center gap-1 py-2 hover:text-destructive"
                            >
                              <SunLeaf className="w-3 h-3" aria-hidden="true" />
                              <span className="sr-only"><Trans context="Messages, span">Report this message</Trans></span>
                            </button>
                          )}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <div ref={bottom} />
          </div>

          {error && <p role="alert" className="shrink-0 px-4 py-2 text-sm text-destructive border-t border-border">{error}</p>}

          <form
            className="shrink-0 flex items-end gap-2 p-2 sm:p-3 border-t border-border bg-card safe-area-pb"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <label className="flex-1">
              <span className="sr-only"><Trans context="Messages, span">Write a message</Trans></span>
              <VoiceArea value={draft} onValue={setDraft}>
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={1}
                maxLength={4000}
                placeholder={t({ message: "Write a message", context: "Messages, placeholder" })}
                className="w-full min-h-[44px] max-h-32 px-3 py-2.5 rounded-2xl border border-border bg-background text-foreground resize-none"
              />
              </VoiceArea>
            </label>
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              className={`shrink-0 grid place-items-center w-11 ${TAP} rounded-full bg-teal-deep text-white disabled:opacity-50`}
              aria-label={t({ message: "Send", context: "Messages, aria-label" })}
            >
              <Send className="w-5 h-5" aria-hidden="true" />
            </button>
          </form>
        </div>
      </div>
    </Layout>
  );
}
