import { BTN_PRIMARY, BTN_SECONDARY, WORLD } from "@/components/journey/look";
import { useThanksInView } from "@/lib/thanksInView";
import Layout from "@/components/Layout";
import { useShareNames } from "@/components/ContributionWord";
import { Link } from "wouter";
import { m } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowLeft, MessageCircle, ClipboardList } from "lucide-react";
import { Seed, SeedGlint } from "@/components/sacred/living";
import { fetchConfigCached } from "@/lib/gameApi";
import { useTokenInUse, useTokenNameFor } from "@/hooks/useTokenNameFor";
import GuideChat from "@/components/GuideChat";
import { useGuideName } from "@/hooks/useGuideName";
import { sendProposal, assistantAvailable } from "@/lib/proposals";
import type { IdeaHold, IdeaReceipt } from "@shared/questIdeas";
import FormFileField from "@/components/form/FormFileField";
import { byReader, bySomebody, DRAFT_DAYS, keptNames, knownHere, whose } from "@/components/fireflyPath/draftKeyStart";
import { useFreshPageFor, useReader } from "@/components/fireflyPath/useReader";
import { NO_FILE, stillKept } from "@/lib/formFile";
import { readStoredJson, removeStored, storedText, writeStored, writeStoredJson } from "@/lib/safeStorage";
import GrowingField from "@/components/form/GrowingField";
import VoiceArea from "@/components/voice/VoiceArea";
import { APPLY_TEXT } from "@shared/applyLimits";

/** Each answer here (shared/applyLimits.ts): kept whole, counted under its box, and held at send when over. */
const QUEST_PROSE_MAX = APPLY_TEXT.questProse;
import { useLingui, Trans } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { useReplyPromise } from "@/components/ContributorRoutes";
import Sprout from "@/components/motion/Sprout";
import MicInput from "@/components/form/MicInput";

interface QuestProposal {
  title: string;
  name: string;
  email: string;
  whatYouWantToDo: string;
  resourcesBringing: string;
  resourcesNeeded: string;
  compensation: string;
  timelineMilestones: string;
  /** The one file they attached (lib/formFile.ts), or empty. */
  attachment: string;
  attachmentName: string;
}

const EMPTY: QuestProposal = {
  title: "", name: "", email: "", whatYouWantToDo: "",
  resourcesBringing: "", resourcesNeeded: "", compensation: "", timelineMilestones: "",
  attachment: "", attachmentName: "",
};

const QUIET = "min-h-11 underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring";

/**
 * The words on this device, saved as they are typed and removed once the idea is in: one draft for each reader we know, one
 * for anybody else. The bare name is from before the name always said who wrote.
 */
const DRAFT_KEY = "propose-quest-draft";
const draftKeyFor = (reader: string) => `${DRAFT_KEY}:${byReader(reader)}`;

interface KeptQuest {
  key: string;
  form: QuestProposal;
  gone: string | null;
}

/**
 * This reader's own draft, else the newest one with their address on it: for DRAFT_DAYS, whole strings only, with a file the
 * server no longer keeps taken off it and named. Signed out, the newest of nobody's: none that bears an address we have known
 * here, and no bare one where somebody we know has an idea of their own. That one stays where it is until a reader with its
 * address on it comes. `asks`: a reader we know, asking for what nobody we knew wrote here.
 */
function keptDraft(reader: string, asks = ""): KeptQuest | null {
  const names = keptNames(`${DRAFT_KEY}:`);
  const signedOut = names.filter((n) => !bySomebody(n)).map((n) => `${DRAFT_KEY}:${n}`);
  let newest: (KeptQuest & { at: number }) | null = null;
  for (const key of [draftKeyFor(reader), ...signedOut, DRAFT_KEY]) {
    const read = readStoredJson("local", key);
    if (read.status !== "value" || !read.value || typeof read.value !== "object") continue;
    const raw = read.value as Record<string, unknown>;
    const at = Date.parse(String(raw.savedAt));
    if (!(Date.now() - at < DRAFT_DAYS * 86_400_000)) {
      removeStored("local", key);
      continue;
    }
    const form = { ...EMPTY };
    for (const k of Object.keys(EMPTY) as (keyof QuestProposal)[]) {
      const v = raw[k];
      if (typeof v === "string") form[k] = v;
    }
    if (reader ? key !== draftKeyFor(reader) && whose(form.email) !== reader : knownHere(form.email) || (key === DRAFT_KEY && names.some((n) => bySomebody(n) && !(asks && n.startsWith(byReader(asks)))))) continue;
    if (newest && newest.at >= at) continue;
    const dead = !!form.attachment && !stillKept(form.attachment, Date.now());
    newest = { key, at, form: dead ? { ...form, ...NO_FILE } : form, gone: dead ? form.attachmentName || null : null };
    if (key === draftKeyFor(reader)) break;
  }
  return newest;
}

/** A receipt that says the idea was held in the inbox. */
type Held = Extract<IdeaReceipt, { queued: false }>;

/**
 * WHY A HELD IDEA IS HELD, and what its sender can do about it.
 *
 * An idea past an allowance, or carrying an email address, is stored in the
 * team's inbox and never reaches the review queue (server/lib/publicForms.ts).
 * This page used to say "Your Quest idea is in." for those too, so a person
 * waited on a queue their idea was never in. Keyed by the server's own union,
 * so a hold-back added there without words here is a compile error.
 */
const HELD_WHY: Record<IdeaHold, (held: Held, team: string) => MessageDescriptor> = {
  over_allowance: (h, team) => {
    const allowance = h.allowance;
    if (h.member) {
      return allowance != null
        ? msg({ message: `You already have ${allowance} Quest ideas waiting for a steward, which is as many as one person can have in the review queue at once. When a steward decides on one of yours, send this one again.`, context: "propose a quest, why an idea was held in the inbox: a member is over the allowance, count known" })
        : msg({ message: "You already have several Quest ideas waiting for a steward, which is as many as one person can have in the review queue at once. When a steward decides on one of yours, send this one again.", context: "propose a quest, why an idea was held in the inbox: a member is over the allowance, count unknown" });
    }
    return allowance != null
      ? msg({ message: `${allowance} ideas from visitors are already waiting for a steward, which is as many as the review queue holds from people who are not signed in. If you have an account with ${team}, sign in and send it again. Otherwise, try again in a few days.`, context: "propose a quest, why an idea was held in the inbox: a visitor is over the allowance, count known" })
      : msg({ message: `Several ideas from visitors are already waiting for a steward, which is as many as the review queue holds from people who are not signed in. If you have an account with ${team}, sign in and send it again. Otherwise, try again in a few days.`, context: "propose a quest, why an idea was held in the inbox: a visitor is over the allowance, count unknown" });
  },
  contained_an_email: () =>
    msg({ message: "Its words carry an email address. A Quest can end up on the public board, so an idea with an address in it stays out of the review queue. Take the address out of the title and your answers, and send it again. The Email field is fine: only the team reads it.", context: "propose a quest, why an idea was held in the inbox: it carried an email address" }),
  empty_payload: () =>
    msg({ message: "It arrived with nothing to title it by. Add a title, or a first line saying what you want to do, and send it again.", context: "propose a quest, why an idea was held in the inbox: it had nothing to title it by" }),
  identifier_too_long: (_h, team) =>
    msg({ message: `It could not be filed for review. Send it again, and if the same thing happens, tell the ${team} team through the contact form.`, context: "propose a quest, why an idea was held in the inbox: it could not be filed" }),
  not_filed: () => msg({ message: "The review queue could not take it just now. Send it again in a little while.", context: "propose a quest, why an idea was held in the inbox: the queue could not take it" }),
};

export default function ProposeQuest() {
  const { t } = useLingui();
  // When they will hear back, said once they have sent (the lead, 24 Nov 2026).
  const replyPromise = useReplyPromise();
  const who = useReader();
  const reader = whose(who?.email);
  const left = useFreshPageFor(reader);
  // The example compensation names the village's pay tokens, never the
  // recognition token: Gratitude never pays work (Rye, 2026-11-01: "Gratitude
  // ONLY for the recognition token and NOT for the credit or earned equity
  // tokens"). Registry names by slug, so a village's rename reaches it.
  // i18n-ok: fallback shown only until the village's own name for the token loads; the guard reads it as a literal
  const creditsName = useTokenNameFor("credits", "Credits");
  // The village's own word for the contribution token, never the registry's "Earned Equity" (the lead, 19 Nov 2026).
  const equityName = useShareNames().equity;
  // Only the pay tokens this village uses are offered as examples (gap G12).
  const creditsInUse = useTokenInUse("credits");
  const equityInUse = useTokenInUse("earned-equity");
  const tokenExamples = [creditsInUse ? creditsName : null, equityInUse ? equityName : null].filter(Boolean).join(", ");
  /*
   * A generic stand-in until /api/game/config answers, and on a village that
   * has not named itself yet. This read "Amora" on every instance, so the
   * platform's first tenant's name was what every founder's page showed on
   * first paint, whatever they had called their own village. The word is
   * chosen for the sentences that interpolate it, which already carry their
   * own article: "the {projectName} team will reach out".
   *
   * S3 pages lane: a previous pass fixed only the loading-state flash. Three
   * PERMANENT sentences still shipped the literal, and unlike a flash they
   * were what a founder's member read after the config had landed: the
   * confirmation screen shown once a proposal is accepted, the label on the
   * "what do you need" field, and the fine print under the submit button.
   */
  const [projectName, setProjectName] = useState("village");
  // The guide's name is the village's own (workWithUs.assistantName), and an
  // unnamed guide reads "the village guide" (shared/guideName.ts).
  const guide = useGuideName();
  const assistantName = guide.name;
  const [aiAvailable, setAiAvailable] = useState(false);
  const [mode, setMode] = useState<"ai" | "form">("form");
  /** The words that came back from last time, and the ones this browser holds now. `looked`: they have been read back, so saving may begin. */
  const [kept, setKept] = useState<KeptQuest | null>(null);
  /** An idea written here before we knew this reader, offered while they have none of their own. */
  const [before, setBefore] = useState<KeptQuest | null>(null);
  const keptLine = useRef<HTMLDivElement>(null);
  const [looked, setLooked] = useState(false);
  const [saved, setSaved] = useState(false);
  const here = useRef<string | null>(null);
  const [form, setForm] = useState<QuestProposal>(EMPTY);
  const [attaching, setAttaching] = useState(false);
  const [clearing, setClearing] = useState<"top" | "foot" | null>(null); // the first press asks, the second clears
  const [hp, setHp] = useState(""); // honeypot: real people never fill this
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // On a phone the thank-you would open scrolled past its own end (lib/thanksInView.ts).
  const thanks = useThanksInView(submitted);
  // Where the idea went, as the server said. Null reads as queued: an older server says nothing.
  const [idea, setIdea] = useState<IdeaReceipt | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchConfigCached().then((c) => { if (c?.project?.name) setProjectName(c.project.name); });
    assistantAvailable().then((ok) => { setAiAvailable(ok); if (ok && here.current === null) setMode("ai"); }); // words already begun here open on the form that holds them
  }, []);

  // Their words from last time, once we know who is reading, then who they are. Neither takes the place of anything typed meanwhile.
  const bring = (back: KeptQuest | null) => {
    if (!who) return;
    // Begun here before we knew them: under their name from now on, so it goes out of the next person's sight with them.
    const mine = draftKeyFor(reader);
    if (back && reader && back.key !== mine && writeStored("local", mine, storedText("local", back.key) ?? "").status === "saved") {
      removeStored("local", back.key);
      back.key = mine;
    }
    setForm((f) => {
      const next = { ...f };
      for (const k of Object.keys(EMPTY) as (keyof QuestProposal)[]) next[k] = f[k] || back?.form[k] || "";
      return { ...next, name: next.name || who.name, email: next.email || who.email };
    });
    setKept(back);
    if (back) setMode("form");
    here.current = back ? "" : null;
    setBefore(!back && reader ? keptDraft("", reader) : null);
  };
  useEffect(() => {
    if (!who || left) return;
    bring(keptDraft(reader));
    setLooked(true);
  }, [!who, reader]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k: keyof QuestProposal, v: string) =>
    setForm((p) => ({ ...p, [k]: v }));

  // Saved as they go, once there is something of theirs to keep: a prefilled name and email alone are not. Dated by the last change: words that come back are none.
  const begun = [form.title, form.whatYouWantToDo, form.resourcesBringing, form.resourcesNeeded, form.compensation, form.timelineMilestones, form.attachment].some((v) => v.trim());
  const landed = submitted && (!idea || idea.queued);
  useEffect(() => {
    if (!looked || left) return;
    const words = JSON.stringify(form);
    if (landed || !begun) {
      for (const key of [draftKeyFor(reader), ...(kept ? [kept.key] : [])]) removeStored("local", key);
      setKept(null);
      here.current = null;
    } else if (here.current === "") {
      here.current = words;
      setSaved(true);
    } else if (here.current !== words) {
      here.current = words;
      setSaved(writeStoredJson("local", draftKeyFor(reader), { ...form, savedAt: new Date().toISOString() }).status === "saved");
    }
  }, [looked, form, begun, landed, reader, kept, left]);

  /** Every answer goes, from the form and from this browser. `own`: the name and address on it are theirs, and stay. */
  const clear = (own: boolean) => {
    setForm((p) => ({ ...EMPTY, name: own ? p.name : who?.name ?? "", email: own ? p.email : who?.email ?? "" }));
    setClearing(null);
    document.getElementById(own ? "quest-what" : "quest-name")?.focus();
  };
  /** The way to clear them, asked twice in its own place. The cursor goes to the answer that keeps them. */
  const clearPress = (at: "top" | "foot", ask: string) =>
    clearing !== at ? (
      <button type="button" onClick={() => setClearing(at)} className={QUIET}>{ask}</button>
    ) : (
      <>
        <button type="button" autoFocus onClick={() => setClearing(null)} className={`${QUIET} mr-4`}>
          {t({ message: "Keep them", context: "propose a quest: the way back from emptying the form" })}
        </button>
        <button type="button" onClick={() => clear(at === "foot")} className={`${QUIET} font-semibold text-destructive`}>
          {t({ message: "Yes, clear every answer", context: "propose a quest: the second press that empties the form" })}
        </button>
      </>
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!form.name.trim() || !form.email.trim() || !form.whatYouWantToDo.trim()) {
      setError(t({ message: "Add your name, email, and what you'd like to do.", context: "propose a quest, form error when a required field is empty" }));
      return;
    }
    // Every word stays in its box; a box over its limit holds the send and says how much to trim (never cut).
    if ([form.whatYouWantToDo, form.resourcesBringing, form.resourcesNeeded, form.compensation, form.timelineMilestones].some((v) => v.length > QUEST_PROSE_MAX)) {
      setError(t({ message: "One answer is longer than its box holds. Trim the answer marked under its box, then send.", context: "propose a quest, form error when an answer is too long" }));
      return;
    }
    setSubmitting(true);
    const answer = await sendProposal("quest-proposal", form, hp);
    setSubmitting(false);
    if (answer.ok) {
      setIdea(answer.idea);
      setSubmitted(true);
    } else setError(t({ message: "That didn't send. Try again.", context: "propose a quest, form error when sending failed" }));
  };

  // Somebody signed out here: nothing of theirs is drawn while the page is read again.
  if (left) return <Layout>{null}</Layout>;

  if (submitted && idea && !idea.queued) {
    return (
      <Layout>
      <div className={WORLD}>
        <section className="py-24 min-h-[60vh]">
          <div className="container">
            <div className="m-arrive max-w-xl mx-auto text-center bg-card border border-border rounded-2xl p-10 shadow-sm">
              <Sprout size={72} className="mx-auto mb-6 text-open" />
              <h1 ref={thanks} tabIndex={-1} className="font-display text-3xl font-bold text-foreground mb-3 focus:outline-none">
                <Trans context="ProposeQuest, h1">Your Quest idea is saved, and held back from review.
              </Trans></h1>
              <p className="text-muted-foreground mb-3">
                <Trans context="ProposeQuest, p">It is in the {projectName} team's inbox. It is not in the queue a steward reads to put
                Quests on the board.
              </Trans></p>
              <p className="text-foreground mb-8">{i18n._(HELD_WHY[idea.held](idea, projectName))}</p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  onClick={() => {
                    setIdea(null);
                    setSubmitted(false);
                    setMode("form");
                  }}
                  className={BTN_PRIMARY}
                >
                  <Trans context="ProposeQuest, button">Change it and send again
                </Trans></button>
                <Link href="/quests" className={BTN_SECONDARY}>
                    <Trans context="ProposeQuest, a">Back to Quests
                  </Trans>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </div>
      </Layout>
    );
  }

  if (submitted) {
    return (
      <Layout>
      <div className={WORLD}>
        <section className="py-24 min-h-[60vh]">
          <div className="container">
            <div className="m-arrive max-w-xl mx-auto text-center bg-card border border-border rounded-2xl p-10 shadow-sm">
              <Sprout size={72} className="mx-auto mb-6 text-open" />
              <h1 ref={thanks} tabIndex={-1} className="font-display text-3xl font-bold text-foreground mb-3 focus:outline-none">
                <Trans context="ProposeQuest, h1">Your Quest idea is in.
              </Trans></h1>
              <p className="text-muted-foreground mb-8">
                <Trans context="ProposeQuest, p">Thank you for bringing your gift. The {projectName} team will reach out
                to explore it with you. Every Quest starts as someone caring enough to
                imagine it.
              </Trans></p>
              <p className="-mt-5 mb-8 font-semibold text-foreground" data-route-promise="">{replyPromise}</p>
              <div className="flex flex-wrap justify-center gap-3">
                <Link href="/quests" className={BTN_PRIMARY}>
                    <Trans context="ProposeQuest, a">Back to Quests
                  </Trans>
                </Link>
                <button
                  onClick={() => {
                    setForm((p) => ({
                      ...p,
                      title: "",
                      whatYouWantToDo: "",
                      resourcesBringing: "",
                      resourcesNeeded: "",
                      compensation: "",
                      timelineMilestones: "",
                      ...NO_FILE,
                    }));
                    setSubmitted(false);
                  }}
                  className={BTN_SECONDARY}
                >
                  <Trans context="ProposeQuest, button">Propose another
                </Trans></button>
              </div>
            </div>
          </div>
        </section>
      </div>
      </Layout>
    );
  }

  const field =
    "w-full px-4 py-3 rounded-xl border border-border bg-background text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring";

  return (
    <Layout>
    <div className={WORLD}>
      {/* Hero */}
      <section className="py-16">
        <div className="container">
          <m.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-2xl mx-auto text-center"
          >
            <Link href="/quests" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6">
                <Trans context="ProposeQuest, a"><ArrowLeft className="w-4 h-4" />
                Back to Quests
              </Trans>
            </Link>
            <div className="w-16 h-16 rounded-full bg-notice/15 flex items-center justify-center mx-auto mb-6">
              <Seed className="w-8 h-8 text-notice" />
            </div>
            <h1 className="font-display text-4xl leading-tight text-foreground sm:text-5xl mb-4">
              <Trans context="ProposeQuest, h1">Propose a Quest
            </Trans></h1>
            <p className="text-xl text-muted-foreground">
              <Trans context="ProposeQuest, p">Tell us about the Quest you want to create. Anyone can propose one, and
              the {projectName} team will reach out to explore it with you.
            </Trans></p>
          </m.div>
        </div>
      </section>

      {before && !begun && (
        <div className="container max-w-2xl mx-auto pb-6 text-sm text-foreground" data-quest-before="">
          {t({ message: "Did you write here before you signed in?", context: "words this browser keeps from before we knew the reader" })}{" "}
          <button
            type="button"
            onClick={() => {
              flushSync(() => bring(before));
              keptLine.current?.focus(); // the press is gone, and their words stand under this line
            }}
            className={QUIET}
          >
            {t({ message: "Show what was written", context: "words this browser keeps from before we knew the reader" })}
          </button>
        </div>
      )}

      {/* Talk it through, or fill it in yourself */}
      {aiAvailable && guide.loaded && (
        <div>
          <div className="container max-w-2xl mx-auto flex flex-wrap gap-2 pb-6">
            <button
              onClick={() => setMode("ai")}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                mode === "ai" ? "bg-notice text-background" : "bg-card border border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              <Trans context="ProposeQuest, button"><MessageCircle className="w-4 h-4" /> Talk it through with {assistantName}</Trans>
            </button>
            <button
              onClick={() => setMode("form")}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                mode === "form" ? "bg-notice text-background" : "bg-card border border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              <Trans context="ProposeQuest, button"><ClipboardList className="w-4 h-4" /> Fill the form yourself
            </Trans></button>
          </div>
        </div>
      )}

      {mode === "ai" && aiAvailable && guide.loaded && (
        <section className="pb-24">
          <div className="container max-w-2xl mx-auto">
            <GuideChat
              kind="quest-proposal"
              projectName={projectName}
              assistantName={assistantName}
              empty={EMPTY}
              onSubmitted={(receipt, sent) => {
                // A held idea comes back into the form, so it can be changed and sent again.
                if (receipt && !receipt.queued) setForm((f) => ({ ...EMPTY, ...f, ...sent }));
                setIdea(receipt);
                setSubmitted(true);
              }}
              onFallback={() => { setAiAvailable(false); setMode("form"); }}
              onRefineInForm={(p) => { setForm({ ...EMPTY, ...form, ...p }); setMode("form"); }}
            />
          </div>
        </section>
      )}

      {/* Form */}
      <section className={`pb-24 ${mode === "ai" && aiAvailable ? "hidden" : ""}`}>
        <div className="container">
          <m.form
            onSubmit={submit}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="max-w-2xl mx-auto bg-card border border-border rounded-2xl shadow-sm p-6 md:p-8 space-y-6"
          >
            {/* Honeypot — visually hidden */}
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={hp}
              onChange={(e) => setHp(e.target.value)}
              className="hidden"
              aria-hidden="true"
            />

            {kept && (
              <div ref={keptLine} tabIndex={-1} className="text-sm text-foreground outline-none" data-quest-back="">
                {t({ message: "We kept your words from last time.", context: "propose a quest: over the form, when words came back" })}{" "}
                {clearPress("top", t({ message: "Not yours? Clear them.", context: "a form that opened with words kept from last time" }))}
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="quest-name" className="block text-sm font-medium text-foreground mb-2">
                  <Trans context="ProposeQuest, label">Your name <span className="text-destructive">*</span></Trans>
                </label>
                <MicInput
                  id="quest-name"
                  autoComplete="name"
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => set("name", e.target.value)}
                  placeholder={t({ message: "Your full name", context: "ProposeQuest, placeholder" })}
                  className={field}
                />
              </div>
              <div>
                <label htmlFor="quest-email" className="block text-sm font-medium text-foreground mb-2">
                  <Trans context="ProposeQuest, label">Email <span className="text-destructive">*</span></Trans>
                </label>
                <input
                  id="quest-email"
                  autoComplete="email"
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => set("email", e.target.value)}
                  placeholder={t({ message: "your@email.com", context: "ProposeQuest, placeholder" })}
                  className={field}
                />
              </div>
            </div>

            <div>
              <label htmlFor="quest-title" className="block text-sm font-medium text-foreground mb-2">
                <Trans context="ProposeQuest, label">Quest title <span className="text-muted-foreground font-normal">(optional)</span></Trans>
              </label>
              <MicInput
                id="quest-title"
                type="text"
                value={form.title}
                onChange={(e) => set("title", e.target.value)}
                placeholder={t({ message: "Give your idea a short name", context: "ProposeQuest, placeholder" })}
                className={field}
              />
            </div>

            <div>
              <label htmlFor="quest-what" className="block text-sm font-medium text-foreground mb-2">
                <Trans context="ProposeQuest, label">What do you want to do? <span className="text-destructive">*</span></Trans>
              </label>
              <VoiceArea value={form.whatYouWantToDo} onValue={(v) => set("whatYouWantToDo", v)} limit={QUEST_PROSE_MAX}
                talk={{
                  label: t({ message: "Your quest", context: "voice field label: propose quest description" }),
                  purpose: t({ message: "The quest you want to do: what you would create, and what it brings to the village.", context: "voice field purpose: propose quest description" }),
                }}
              >
              <GrowingField
                id="quest-what"
                required
                mic={false}
                minRows={4}
                value={form.whatYouWantToDo}
                onChange={(v) => set("whatYouWantToDo", v)}
                placeholder={t({ message: "Describe the Quest: what you'd create, and what it brings to the village.", context: "ProposeQuest, placeholder" })}
                className={field}
              />
              </VoiceArea>
            </div>

            <div>
              <label htmlFor="quest-bringing" className="block text-sm font-medium text-foreground mb-2">
                <Trans context="ProposeQuest, label">What resources are you bringing?
              </Trans></label>
              <VoiceArea value={form.resourcesBringing} onValue={(v) => set("resourcesBringing", v)} limit={QUEST_PROSE_MAX}>
              <GrowingField
                id="quest-bringing"
                mic={false}
                minRows={3}
                value={form.resourcesBringing}
                onChange={(v) => set("resourcesBringing", v)}
                placeholder={t({ message: "Your skills, time, tools, materials, funding, relationships…", context: "ProposeQuest, placeholder" })}
                className={field}
              />
              </VoiceArea>
            </div>

            <div>
              <label htmlFor="quest-needed" className="block text-sm font-medium text-foreground mb-2">
                <Trans context="ProposeQuest, label">What do you need from {projectName}?
              </Trans></label>
              <VoiceArea value={form.resourcesNeeded} onValue={(v) => set("resourcesNeeded", v)} limit={QUEST_PROSE_MAX}>
              <GrowingField
                id="quest-needed"
                mic={false}
                minRows={3}
                value={form.resourcesNeeded}
                onChange={(v) => set("resourcesNeeded", v)}
                placeholder={t({ message: "Land access, materials, budget, people, introductions, space…", context: "ProposeQuest, placeholder" })}
                className={field}
              />
              </VoiceArea>
            </div>

            <div>
              <label htmlFor="quest-compensation" className="block text-sm font-medium text-foreground mb-2">
                <Trans context="ProposeQuest, label">What compensation, if any, do you want?
              </Trans></label>
              <VoiceArea value={form.compensation} onValue={(v) => set("compensation", v)} limit={QUEST_PROSE_MAX}>
              <GrowingField
                id="quest-compensation"
                mic={false}
                minRows={2}
                value={form.compensation}
                onChange={(v) => set("compensation", v)}
                placeholder={tokenExamples ? t({ message: `${tokenExamples}, cash, revenue share, a joint venture, or nothing. It's a gift, totally up to you.`, context: "propose a quest, compensation box placeholder, with the village's pay tokens first" }) : t({ message: "cash, revenue share, a joint venture, or nothing. It's a gift, totally up to you.", context: "propose a quest, compensation box placeholder" })}
                className={field}
              />
              </VoiceArea>
            </div>

            <div>
              <label htmlFor="quest-timeline" className="block text-sm font-medium text-foreground mb-2">
                <Trans context="ProposeQuest, label">Timeline &amp; payment milestones, if any
              </Trans></label>
              <VoiceArea value={form.timelineMilestones} onValue={(v) => set("timelineMilestones", v)} limit={QUEST_PROSE_MAX}>
              <GrowingField
                id="quest-timeline"
                mic={false}
                minRows={3}
                value={form.timelineMilestones}
                onChange={(v) => set("timelineMilestones", v)}
                placeholder={t({ message: "Rough phases, dates, and any milestone-based payments you'd propose.", context: "ProposeQuest, placeholder" })}
                className={field}
              />
              </VoiceArea>
            </div>

            <div>
              <p className="mb-1 text-sm font-medium text-foreground">
                {t({ message: "Bring a file (optional)", context: "propose a quest, the file field" })}
              </p>
              <FormFileField value={form} gone={kept?.gone} onChange={(file) => setForm((p) => ({ ...p, ...file }))} onBusy={setAttaching} />
            </div>

            {error && (
              <p role="alert" className="text-sm text-destructive">{error}</p>
            )}

            <button
              type="submit"
              disabled={submitting || attaching}
              className={`${BTN_PRIMARY} w-full`}
            >
              <SeedGlint className="w-5 h-5" />
              {submitting ? t({ message: "Sending…", context: "propose a quest, submit button while sending" }) : t({ message: "Send your Quest proposal", context: "propose a quest, submit button" })}
            </button>
            {begun && (
              <div className="flex flex-wrap items-center justify-center gap-x-3 text-sm text-muted-foreground" data-quest-kept={saved ? "yes" : "no"}>
                {saved && t({ message: "Your words save on this device as you go.", context: "propose a quest, under the send button" })}
                {clearPress("foot", t({ message: "Clear them", context: "propose a quest: empties the form and what this device keeps" }))}
              </div>
            )}
            <p className="text-xs text-muted-foreground text-center">
              <Trans context="ProposeQuest, p">Your proposal goes straight to the {projectName} team. No idea is too small. The
              village is built from them.
            </Trans></p>
          </m.form>
        </div>
      </section>
    </div>
    </Layout>
  );
}
