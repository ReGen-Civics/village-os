/**
 * The Forum (S24-S26): threads by category, @mentions on handles, thread
 * follows, community reporting, and the decision primitive. Bodies render as
 * TEXT (React escapes) — there is no HTML pipeline to sanitize.
 */
import Layout from "@/components/Layout";
import BylineChips from "@/components/badges/BylineChips";
import ModuleGate from "@/components/modules/ModuleGate";
import { useEffect, useMemo, useState } from "react";
import { Link, useRoute } from "wouter";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { useAuth } from "@/contexts/AuthContext";
import { authToken } from "@/lib/gameApi";
import { Calendar, ExternalLink, Lock, MessageCircle, Pin, Plus, Bell } from "lucide-react";
import { CouncilCircle, SeedPin, SunLeaf } from "@/components/sacred/living";
import { Image } from "@/components/Image";
import { ExampleChip, ExamplesBanner, forgetExamplesCache } from "@/components/ExamplesBanner";
import { ExampleRefusal, readRefusal } from "@/components/ExampleRefusal";
import { toast } from "sonner";
import { REPORT_FAILED, reportFeedback } from "@/lib/reportFeedback";
import VoiceArea from "@/components/voice/VoiceArea";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { useLingui, Trans } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { failureWords } from "@/lib/failureWords";
import MicInput from "@/components/form/MicInput";

const headers = (): Record<string, string> => {
  const t = authToken();
  return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
};

// The stored kind stays English (the server's key); the badge shows its words.
const KIND_WORD: Record<string, MessageDescriptor> = {
  decision: msg({ message: "decision", context: "forum, thread kind badge for a decision" }),
  event: msg({ message: "event", context: "forum, thread kind badge for an event" }),
  announcement: msg({ message: "announcement", context: "forum, thread kind badge for an announcement" }),
};
const kindWord = (kind: string): string => (KIND_WORD[kind] ? i18n._(KIND_WORD[kind]) : kind);

const KIND_BADGE: Record<string, string> = {
  decision: "bg-purple-50 text-purple-700 border border-purple-200",
  event: "bg-sky-50 text-sky-700 border border-sky-200",
  announcement: "bg-amber/20 text-amber-800",
};

export default function Forum() {
  const [, params] = useRoute("/forum/:id");
  const modules = useModules();
  const forumModule = useModule("forum");
  if (modules.loaded && !forumModule) return <ModuleGate moduleId="forum" name="Forum & Decisions" />;
  return params?.id ? <ThreadView id={params.id} /> : <ThreadList />;
}

function ThreadList() {
  const { t } = useLingui();
  const { user } = useAuth();
  const feedModule = useModule("feed");
  const [categories, setCategories] = useState<any[]>([]);
  // Null until the list answers, and a failed read is said as one (whole-app QA, 25 Nov 2026): both used to read "No threads yet".
  const [threads, setThreads] = useState<any[] | null>(null);
  const [threadsFailed, setThreadsFailed] = useState(false);
  const [category, setCategory] = useState("");
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState({ title: "", body: "", category: "", kind: "discussion" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => {
    const qs = category ? `?category=${category}` : "";
    fetch(`/api/forum/threads${qs}`, { headers: headers() })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => { setThreads(Array.isArray(d) ? d : []); setThreadsFailed(false); })
      .catch(() => setThreadsFailed(true));
  };

  useEffect(() => {
    fetch("/api/forum/categories", { headers: headers() })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setCategories(Array.isArray(d) ? d : []))
      .catch(() => {});
  }, []);
  useEffect(load, [category]);

  // The in-flight guard the reply and decide buttons already had. Without it
  // an impatient second click on a slow network started a second thread, and
  // the author had no way to tell which of the two the village would answer.
  const post = () => {
    if (busy) return;
    setError("");
    setBusy(true);
    fetch("/api/forum/threads", { method: "POST", headers: headers(), body: JSON.stringify(draft) })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.message ?? d.error ?? t({ message: "That didn't send. Try again.", context: "forum, error when a new thread fails to send" }));
        setComposing(false);
        setDraft({ title: "", body: "", category: "", kind: "discussion" });
        // The server has just retired this module's examples; drop the label
        // now rather than leaving it over the member's own new thread. The
        // feed goes with it (RETIRE_TOGETHER), which the helper knows.
        forgetExamplesCache("forum");
        load();
      })
      .catch((e) => setError(failureWords(e)))
      .finally(() => setBusy(false));
  };

  return (
    <Layout>
      <section className="py-6 md:py-12 bg-gradient-to-b from-teal-deep/5 to-background">
        <div className="container text-center">
          <h1 className="font-display text-4xl font-bold text-foreground mb-3"><Trans context="Forum, h1">Village Forum</Trans></h1>
          <p className="text-muted-foreground"><Trans context="Forum, p">Conversations, questions, and the decisions we make together.</Trans></p>
          {/* The feed is the other lens over this same table (RETIRES_WITH in
              ExamplesBanner says so), and it had one door in the whole client.
              Gated: the feed module ships off and its page 404s until a village
              turns it on. */}
          {feedModule && (
            <p className="text-sm text-muted-foreground mt-2">
              <Trans context="Forum, p">For the day to day of it, open the{" "}
              <Link href="/feed" className="text-teal-deep font-medium hover:underline">Village Feed</Link>.
            </Trans></p>
          )}
          <ExamplesBanner moduleId="forum" noun="thread" />
        </div>
      </section>
      <section className="py-4 md:py-8 bg-background">
        <div className="container max-w-3xl space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setCategory("")}
              className={`text-xs px-3 py-1.5 rounded-full ${!category ? "bg-teal-deep text-white" : "bg-muted text-muted-foreground"}`}>
              <Trans context="Forum, button">All
            </Trans></button>
            {categories.map((c) => (
              <button key={c.id} onClick={() => setCategory(c.id)}
                className={`text-xs px-3 py-1.5 rounded-full ${category === c.id ? "bg-teal-deep text-white" : "bg-muted text-muted-foreground"}`}>
                {c.label}
              </button>
            ))}
            {user && (
              <button onClick={() => setComposing(!composing)}
                className="ml-auto inline-flex items-center gap-1.5 text-sm bg-teal-deep text-white rounded-lg px-3 py-1.5 font-medium">
                <Trans context="Forum, button"><Plus className="w-4 h-4" /> New thread
              </Trans></button>
            )}
          </div>

          {composing && (
            <div className="bg-card border border-border rounded-xl p-4 space-y-2">
              <div className="flex gap-2">
                <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                  className="text-sm border border-border rounded-lg px-2 py-2 bg-white">
                  <option value="">{t({ message: "Category…", context: "forum, new thread form, category menu prompt" })}</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
                <select value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}
                  className="text-sm border border-border rounded-lg px-2 py-2 bg-white">
                  <option value="discussion">{t({ message: "Discussion", context: "forum, new thread form, kind menu" })}</option>
                  <option value="decision">{t({ message: "Decision (proposal)", context: "forum, new thread form, kind menu" })}</option>
                  <option value="event">{t({ message: "Event", context: "forum, new thread form, kind menu" })}</option>
                  <option value="announcement">{t({ message: "Announcement", context: "forum, new thread form, kind menu" })}</option>
                </select>
              </div>
              <MicInput value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                placeholder={t({ message: "Title", context: "Forum, placeholder" })} className="w-full text-sm border border-border rounded-lg px-3 py-2" />
              <VoiceArea value={draft.body} onValue={(v) => setDraft((d) => ({ ...d, body: v }))}
                talk={{
                  label: t({ message: "Your post", context: "voice field label: new forum post" }),
                  purpose: t({ message: "A post for the village forum: what you want to say, ask or propose, in your own words.", context: "voice field purpose: new forum post" }),
                }}
              >
              <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={4}
                placeholder={t({ message: "Say it. Mention people with @handle.", context: "Forum, placeholder" })}
                className="w-full text-sm border border-border rounded-lg px-3 py-2" />
              </VoiceArea>
              {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
              <button onClick={post} disabled={busy || !draft.body.trim() || !draft.category}
                className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40">
                {busy ? t({ message: "Posting…", context: "forum, new thread form, post button while sending" }) : t({ message: "Post", context: "forum, new thread form, post button" })}
              </button>
            </div>
          )}

          <div className="space-y-2">
            {(threads ?? []).map((row) => (
              <Link key={row.id} href={`/forum/${row.id}`}
                className={`block bg-card border border-border rounded-xl px-4 py-3 hover:border-teal/40 transition-colors ${row.hidden ? "opacity-50" : ""}`}>
                <div className="flex items-center gap-2">
                  {row.pinned && <Pin className="w-3.5 h-3.5 text-amber-600" />}
                  {row.locked && <Lock className="w-3.5 h-3.5 text-gray-400" />}
                  <span className="font-semibold text-foreground text-sm">{row.title}</span>
                  {/* Per row, not only in the hero banner: the forum and the
                      feed share this table and this category, the "All" tab
                      sends no category at all, and the two retire together but
                      the banner above names one module. A row that says it is
                      an example is the only marker that cannot go stale. */}
                  {row.isExample && <ExampleChip />}
                  {KIND_BADGE[row.kind] && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${KIND_BADGE[row.kind]}`}>{kindWord(row.kind)}</span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                  <span>{row.author.name}</span>
                  <span className="inline-flex items-center gap-1"><MessageCircle className="w-3 h-3" />{row.replyCount}</span>
                  <span>{new Date(row.lastActivityAt).toLocaleDateString()}</span>
                  {row.eventStartsAt && (
                    <span className="inline-flex items-center gap-1 text-teal-deep font-medium">
                      <Calendar className="w-3 h-3" />
                      {new Date(row.eventStartsAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                    </span>
                  )}
                </div>
              </Link>
            ))}
            {threads === null && threadsFailed && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3">
                <p className="text-sm text-foreground"><Trans context="forum: the thread list read failed">The threads didn't load. Try again in a moment.</Trans></p>
                <button type="button" onClick={load} className="jw-btn inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"><Trans context="forum: retry the thread list read">Try again</Trans></button>
              </div>
            )}
            {threads !== null && threads.length === 0 && (
              /* "Start the first one" points at the New thread button, which
                 renders on `user` above. A signed-out reader was being sent
                 to a control that is not on their page, so they get the fact
                 and nothing else. */
              <p className="text-center text-sm text-muted-foreground py-12">
                {user ? t({ message: "No threads yet. Start the first one.", context: "forum, empty list for a member" }) : t({ message: "No threads yet.", context: "forum, empty list for a visitor" })}
              </p>
            )}
          </div>
        </div>
      </section>
    </Layout>
  );
}

function ThreadView({ id }: { id: string }) {
  const { t } = useLingui();
  const { user } = useAuth();
  const [thread, setThread] = useState<any>(null);
  const [gone, setGone] = useState(false);
  // 410 had a state and nothing else did, so every other way the fetch could
  // come back empty landed on the same `thread === null` as the first paint and
  // the page said "Loading..." forever. A 404 from an old link held it there for
  // as long as anyone was willing to wait.
  const [miss, setMiss] = useState<"" | "notfound" | "failed">("");
  const [reply, setReply] = useState("");
  const [outcome, setOutcome] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  // F1: which post is open for editing ("thread" or a reply id), and its
  // working text. One at a time — an editor open on six posts at once is
  // how someone saves the wrong one.
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  // Which reply the composer is answering. The POST route has always accepted
  // parentReplyId and the page never sent it, so no member could answer one
  // another: the only nested replies in existence came from the seed.
  const [replyingTo, setReplyingTo] = useState<string | null>(null);

  const load = () => {
    fetch(`/api/forum/threads/${id}`, { headers: headers() })
      .then(async (r) => {
        if (r.status === 410) { setGone(true); return null; }
        if (r.status === 404) { setMiss("notfound"); return null; }
        if (!r.ok) { setMiss("failed"); return null; }
        return r.json();
      })
      .then((d) => { if (d) { setThread(d); setMiss(""); } })
      .catch(() => setMiss("failed"));
  };
  useEffect(load, [id]);

  // Replies arrive flat and time-ordered, each carrying the one it answers.
  // Drawn as a single column, an answer to the first reply sat below the
  // twentieth and read as an unrelated remark.
  //
  // Three ways a reply could otherwise disappear, all handled: a parent
  // hidden from this viewer is filtered out server-side, so its visible
  // children point at an id that is not here and come back to the root; the
  // walk descends only from the root, so any reply a loop made unreachable
  // is appended afterwards; and depth is clamped for the indent alone,
  // because the server puts no limit on how deep a chain runs.
  const threaded = useMemo(() => {
    const all: any[] = thread?.replies ?? [];
    const present = new Set(all.map((r) => r.id));
    const kids = new Map<string, any[]>();
    for (const r of all) {
      const parent = r.parentReplyId && r.parentReplyId !== r.id && present.has(r.parentReplyId) ? r.parentReplyId : "";
      if (!kids.has(parent)) kids.set(parent, []);
      kids.get(parent)!.push(r);
    }
    const out: { r: any; depth: number }[] = [];
    const walk = (parent: string, depth: number) => {
      for (const r of kids.get(parent) ?? []) {
        out.push({ r, depth });
        walk(r.id, depth + 1);
      }
    };
    walk("", 0);
    if (out.length < all.length) {
      const shown = new Set(out.map((x) => x.r.id));
      for (const r of all) if (!shown.has(r.id)) out.push({ r, depth: 0 });
    }
    return out;
  }, [thread]);

  // In-flight guard: without it an impatient double-tap posts the reply
  // twice, or races the decision primitive's record-once gate into a
  // confusing 409. One action at a time per thread view.
  // A refusal renders beside the control that was pressed. The shared status
  // slot at the foot of the page is teal and also says "Done.", so a refusal
  // landing there read as a confirmation several screens from the button.
  const [refusal, setRefusal] = useState<{ where: string; message: string } | null>(null);

  const act = (path: string, body: any, where = "actions") => {
    if (busy) return;
    setBusy(true);
    setStatus("");
    setRefusal(null);
    fetch(path, { method: "POST", headers: headers(), body: JSON.stringify(body) })
      .then(async (r) => {
        const { ok, data: d, refusal: refused } = await readRefusal(r);
        if (refused) { setRefusal({ where, message: refused }); return; }
        if (!ok) throw new Error(d?.message ?? d?.error ?? t({ message: "That didn't go through. Try again.", context: "forum, error when a reply or action fails" }));
        setStatus(t({ message: "Done.", context: "forum, status line after an action went through" }));
        setReply("");
        setReplyingTo(null);
        setOutcome("");
        load();
      })
      .catch((e) => setStatus(failureWords(e)))
      .finally(() => setBusy(false));
  };

  /**
   * Reporting does not go through act().
   *
   * act() prints "Done." into the shared status slot at the FOOT of the
   * thread, which on a long thread is several screens from the flag the
   * member pressed, and "Done." says nothing about what a report sets in
   * motion. A report is the one action here where the whole value to the
   * member is knowing it landed and that somebody will come back to them.
   * The example refusal keeps its inline slot, since that one belongs beside
   * the control that was refused.
   */
  const report = async () => {
    if (busy) return;
    setBusy(true);
    setStatus("");
    setRefusal(null);
    try {
      const r = await fetch(`/api/forum/threads/${id}/report`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ severity: "soft" }),
      });
      const { ok, data, refusal: refused } = await readRefusal(r);
      if (refused) {
        setRefusal({ where: "actions", message: refused });
        return;
      }
      const said = reportFeedback({ ok, status: r.status, error: data?.message ?? data?.error ?? null });
      if (said.tone === "success") toast.success(said.message);
      else toast.error(said.message);
    } catch {
      toast.error(i18n._(REPORT_FAILED));
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = (kind: "threads" | "replies", postId: string) => {
    if (busy) return;
    setBusy(true);
    setStatus("");
    fetch(`/api/forum/${kind}/${postId}`, {
      method: "PATCH", headers: headers(), body: JSON.stringify({ body: draft }),
    })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.message ?? d.error ?? t({ message: "That didn't save. Try again.", context: "forum, error when an edit fails to save" }));
        setEditing(null);
        setDraft("");
        load();
      })
      .catch((e) => setStatus(failureWords(e)))
      .finally(() => setBusy(false));
  };

  if (gone) {
    return (
      <Layout>
        <div className="container max-w-2xl py-24 text-center text-muted-foreground">
          <Trans context="forum, a thread hidden by moderation">This thread was hidden by moderation.</Trans>
          <div className="mt-4"><Link href="/forum" className="text-teal-deep font-medium"><Trans context="Forum, Link">← Back to the forum</Trans></Link></div>
        </div>
      </Layout>
    );
  }
  if (!thread && miss) {
    return (
      <Layout>
        <div className="container max-w-2xl py-24 text-center">
          <h1 className="font-display text-2xl font-bold text-foreground mb-3">
            {miss === "failed"
              ? t({ message: "This thread didn't load.", context: "forum, thread page heading when the read failed" })
              : t({ message: "That thread isn't in the forum.", context: "forum, thread page heading when the thread is missing" })}
          </h1>
          <p className="text-muted-foreground mb-8">
            {miss === "failed"
              ? t({ message: "Reload to try again.", context: "forum, thread page line when the read failed" })
              : t({ message: "It may have been removed, or the link may be old.", context: "forum, thread page line when the thread is missing" })}
          </p>
          <Link href="/forum" className="text-teal-deep font-medium"><Trans context="Forum, Link">← Back to the forum</Trans></Link>
        </div>
      </Layout>
    );
  }
  if (!thread) return <Layout><div className="container py-24 text-center text-muted-foreground"><Trans context="Forum, div">Loading…</Trans></div></Layout>;

  const decided = thread.kind === "decision" && thread.meta?.status === "decided";
  // A thread opened by link or from the feed carried no label at all: the
  // only marker was on the list behind it, so the member learned this was an
  // example by pressing Reply and reading a refusal. The flag is read from
  // the ROW, because the module-level banner would otherwise sit over a real
  // thread whenever the module still has examples elsewhere — and `row` below
  // stops the module answer vetoing the row's own truth.
  const isExample = thread.isExample === true;
  // By SEEDED ID, never by kind. ex-feed-3 is seeded as an announcement, so a
  // kind === "post" test files a feed example under the forum: the wrong
  // trigger sentence, and no label at all once the forum alone has cleared.
  const isFeedRow = String(thread.id).startsWith("ex-feed-");
  const exampleModule = isFeedRow ? "feed" : "forum";
  const exampleNoun = isFeedRow ? "post" : "thread";
  // An event carries structure the body cannot: when, where, and how to say
  // you are coming. Render it the way decisions get their outcome card.
  const eventMeta = thread.kind === "event" && thread.meta?.startsAt ? thread.meta : null;
  const fmtWhen = (startsAt: string, endsAt?: string) => {
    const s = new Date(startsAt);
    const day = s.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
    const clock = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    const from = clock(s);
    const until = endsAt ? clock(new Date(endsAt)) : "";
    return endsAt ? t({ message: `${day}, ${from} to ${until}`, context: "forum, an event's date with start and end times" }) : `${day}, ${from}`;
  };

  return (
    <Layout>
      <section className="py-10 bg-background">
        <div className="container max-w-3xl space-y-5">
          <Link href="/forum" className="text-xs text-muted-foreground hover:text-foreground"><Trans context="Forum, Link">← All threads</Trans></Link>
          {isExample && <ExamplesBanner moduleId={exampleModule} noun={exampleNoun} row />}
          <div className="bg-card border border-border rounded-2xl p-6">
            <div className="flex items-center gap-2 mb-1">
              {thread.pinnedAt && <Pin className="w-4 h-4 text-amber-600" />}
              {thread.lockedAt && <Lock className="w-4 h-4 text-gray-400" />}
              <h1 className="font-display text-xl font-bold text-foreground">{thread.title ?? t({ message: "Post", context: "forum, heading of a thread that has no title" })}</h1>
              {KIND_BADGE[thread.kind] && (
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${KIND_BADGE[thread.kind]}`}>{kindWord(thread.kind)}</span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mb-4">
              {thread.author.name}{thread.author.handle ? ` (@${thread.author.handle})` : ""}
              <BylineChips userId={thread.author.id} />
              {" · "}{new Date(thread.createdAt).toLocaleString()}
            </p>
            {thread.imageUrl && <Image src={thread.imageUrl} alt={thread.title} ratio={16 / 9} className="rounded-xl mb-4" />}
            {/* F1: edit your own words. The marker below is public and
                permanent — see the PATCH route's rule 2. */}
            {editing === "thread" ? (
              <div className="space-y-2">
                <VoiceArea value={draft} onValue={setDraft}>
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  rows={6}
                  className="w-full text-sm border border-border rounded-lg px-3 py-2 bg-background"
                />
                </VoiceArea>
                <div className="flex gap-2">
                  <button
                    onClick={() => saveEdit("threads", thread.id)}
                    disabled={!draft.trim()}
                    className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40"
                  >
                    <Trans context="Forum, button">Save edit
                  </Trans></button>
                  <button onClick={() => setEditing(null)} className="text-sm text-muted-foreground px-3"><Trans context="Forum, button">Cancel</Trans></button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-foreground whitespace-pre-wrap">{thread.body}</p>
            )}
            {thread.editedAt && !editing && (
              <p className="text-[11px] text-muted-foreground mt-1.5 italic">
                <Trans context="Forum, p">edited {new Date(thread.editedAt).toLocaleString()}</Trans>
              </p>
            )}
            {user?.id === thread.author.id && !thread.lockedAt && editing !== "thread" && (
              <button
                onClick={() => { setEditing("thread"); setDraft(thread.body); }}
                className="text-xs text-muted-foreground hover:text-teal-deep mt-2"
              >
                <Trans context="Forum, button">Edit
              </Trans></button>
            )}
            {(thread.tags ?? []).length > 0 && (
              <div className="flex gap-1.5 mt-3">
                {thread.tags.map((tagName: string) => (
                  <span key={tagName} className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full">#{tagName}</span>
                ))}
              </div>
            )}
            {decided && (
              <div className="mt-4 rounded-xl border border-purple-200 bg-purple-50 p-4">
                <p className="text-xs font-semibold text-purple-700 uppercase tracking-wide mb-1"><Trans context="Forum, p">Decided</Trans></p>
                <p className="text-sm text-purple-900 whitespace-pre-wrap">{thread.meta.outcome}</p>
              </div>
            )}
            {eventMeta && (
              <div className="mt-4 rounded-xl border border-teal/30 bg-teal/5 p-4 space-y-2">
                <p className="flex items-center gap-2 text-sm text-foreground">
                  <Calendar className="w-4 h-4 text-teal-deep shrink-0" />
                  {fmtWhen(eventMeta.startsAt, eventMeta.endsAt)}
                </p>
                {eventMeta.location && (
                  <p className="flex items-center gap-2 text-sm text-foreground">
                    <SeedPin className="w-4 h-4 text-teal-deep shrink-0" />
                    {eventMeta.location}
                  </p>
                )}
                {eventMeta.ctaUrl && (
                  <a
                    href={eventMeta.ctaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 mt-1 text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium hover:bg-teal-deep-dark"
                  >
                    {eventMeta.ctaLabel || t({ message: "Respond", context: "forum, event card, button to respond" })}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}
            {/* Subscribe and report are guarded server-side, so on an example
                these controls exist only to be refused. Hiding them says the
                same thing without making the member press one to find out. */}
            {user && !isExample && (
              <div className="flex gap-3 mt-4 text-xs">
                <button onClick={() => act(`/api/forum/threads/${id}/subscribe`, {})} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
                  <Trans context="Forum, button"><Bell className="w-3.5 h-3.5" /> Follow
                </Trans></button>
                <button onClick={() => void report()} className="inline-flex items-center gap-1 text-muted-foreground hover:text-red-500">
                  <Trans context="Forum, button"><SunLeaf className="w-3.5 h-3.5" /> Report
                </Trans></button>
              </div>
            )}
            {refusal?.where === "actions" && <ExampleRefusal message={refusal.message} className="mt-3" />}
          </div>

          <div className="space-y-3">
            {threaded.map(({ r, depth }) => (
              <div
                key={r.id}
                style={{ marginLeft: Math.min(depth, 4) * 20 }}
                className={`bg-card border border-border rounded-xl px-4 py-3 ${r.hidden ? "opacity-50" : ""} ${depth > 0 ? "border-l-2 border-l-teal-deep/30" : ""}`}
              >
                <p className="text-xs text-muted-foreground mb-1">
                  {r.author.name}{r.author.handle ? ` (@${r.author.handle})` : ""}
                  <BylineChips userId={r.author.id} />
                  {" · "}{new Date(r.createdAt).toLocaleString()}
                </p>
                {editing === r.id ? (
                  <div className="space-y-2">
                    <VoiceArea value={draft} onValue={setDraft}>
                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      rows={4}
                      className="w-full text-sm border border-border rounded-lg px-3 py-2 bg-background"
                    />
                    </VoiceArea>
                    <div className="flex gap-2">
                      <button
                        onClick={() => saveEdit("replies", r.id)}
                        disabled={!draft.trim()}
                        className="text-sm bg-teal-deep text-white rounded-lg px-3 py-1.5 font-medium disabled:opacity-40"
                      >
                        <Trans context="Forum, button">Save edit
                      </Trans></button>
                      <button onClick={() => setEditing(null)} className="text-sm text-muted-foreground px-2"><Trans context="Forum, button">Cancel</Trans></button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-foreground whitespace-pre-wrap">{r.body}</p>
                )}
                <div className="flex items-center gap-3 mt-1">
                  {r.editedAt && (
                    <span className="text-[11px] text-muted-foreground italic">
                      <Trans context="Forum, span">edited {new Date(r.editedAt).toLocaleString()}</Trans>
                    </span>
                  )}
                  {user?.id === r.author.id && !r.hidden && !thread.lockedAt && editing !== r.id && (
                    <button
                      onClick={() => { setEditing(r.id); setDraft(r.body); }}
                      className="text-xs text-muted-foreground hover:text-teal-deep"
                    >
                      <Trans context="Forum, button">Edit
                    </Trans></button>
                  )}
                  {user && !r.hidden && !thread.lockedAt && !isExample && (
                    <button
                      onClick={() => { setReplyingTo(replyingTo === r.id ? null : r.id); setReply(""); }}
                      className="text-xs text-muted-foreground hover:text-teal-deep"
                    >
                      {replyingTo === r.id ? t({ message: "Cancel", context: "forum, reply button while the reply box is open" }) : t({ message: "Reply", context: "forum, button that opens a reply box under a reply" })}
                    </button>
                  )}
                </div>
                {replyingTo === r.id && (
                  <div className="mt-2 space-y-2 border-t border-border pt-2">
                    <VoiceArea value={reply} onValue={setReply}>
                    <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2}
                      placeholder={t({ message: `Answering ${r.author.name}…`, context: "forum, placeholder of the box that answers a reply" })}
                      className="w-full text-sm border border-border rounded-lg px-3 py-2" />
                    </VoiceArea>
                    <button
                      onClick={() => act(`/api/forum/threads/${id}/replies`, { body: reply, parentReplyId: r.id }, "reply")}
                      disabled={busy || !reply.trim()}
                      className="text-sm bg-teal-deep text-white rounded-lg px-3 py-1.5 font-medium disabled:opacity-40"
                    >
                      <Trans context="Forum, button">Reply
                    </Trans></button>
                    {refusal?.where === "reply" && <ExampleRefusal message={refusal.message} />}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* One composer at a time: this and the inline one share `reply`,
              so both on screen would mirror each other's typing. */}
          {user && !thread.lockedAt && !isExample && !replyingTo && (
            <div className="bg-card border border-border rounded-xl p-4 space-y-2">
              <VoiceArea value={reply} onValue={setReply}>
              <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={3}
                placeholder={t({ message: "Reply… mention people with @handle.", context: "Forum, placeholder" })}
                className="w-full text-sm border border-border rounded-lg px-3 py-2" />
              </VoiceArea>
              <button onClick={() => act(`/api/forum/threads/${id}/replies`, { body: reply }, "reply")} disabled={busy || !reply.trim()}
                className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40">
                <Trans context="Forum, button">Reply
              </Trans></button>
              {refusal?.where === "reply" && <ExampleRefusal message={refusal.message} />}
            </div>
          )}
          {thread.lockedAt && !decided && (
            <p className="text-center text-xs text-muted-foreground"><Trans context="Forum, p">This thread is locked.</Trans></p>
          )}

          {user && thread.kind === "decision" && !decided && !isExample && (
            <div className="bg-card border border-purple-200 rounded-xl p-4 space-y-2">
              <p className="text-xs font-semibold text-purple-700 flex items-center gap-1.5"><Trans context="Forum, p"><CouncilCircle className="w-3.5 h-3.5" /> Record the outcome</Trans></p>
              <VoiceArea value={outcome} onValue={setOutcome}>
              <textarea value={outcome} onChange={(e) => setOutcome(e.target.value)} rows={2}
                placeholder={t({ message: "What was decided, and by what process?", context: "Forum, placeholder" })}
                className="w-full text-sm border border-border rounded-lg px-3 py-2" />
              </VoiceArea>
              <button onClick={() => act(`/api/forum/threads/${id}/decide`, { outcome }, "decide")} disabled={busy || !outcome.trim()}
                className="text-sm bg-purple-700 text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40">
                <Trans context="Forum, button">Record decision
              </Trans></button>
              {refusal?.where === "decide" && <ExampleRefusal message={refusal.message} />}
            </div>
          )}

          {status && <p className="text-xs text-teal-deep">{status}</p>}
        </div>
      </section>
    </Layout>
  );
}

