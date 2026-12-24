import { useThanksInView } from "@/lib/thanksInView";
import { BTN_PRIMARY, CARD, HINT, WORLD } from "@/components/journey/look";
import Layout from "@/components/Layout";
import { useEffect, useRef, useState } from "react";
import { fetchConfigCached } from "@/lib/gameApi";
import FormFileField from "@/components/form/FormFileField";
import { KeptAnswers } from "@/components/form/NotYours";
import { whose } from "@/components/fireflyPath/draftKeyStart";
import { useFreshPageFor, useReader } from "@/components/fireflyPath/useReader";
import { NO_FILE, stillKept } from "@/lib/formFile";
import { dropWords, keepWords, ownWords, type OwnWords } from "@/lib/ownWords";
import { storageAvailable } from "@/lib/safeStorage";
import { useAuth } from "@/contexts/AuthContext";
import GuideChat from "@/components/GuideChat";
import NameYourGuide from "@/components/NameYourGuide";
import { guideAudience } from "@shared/guideName";
import { guideNameIn } from "@/lib/guideNameWords";
import { submitProposal } from "@/lib/proposals";
import PathConsentBox, { FORM_CONSENT_FIELD } from "@/components/comms/PathConsentBox";
import { usePageContent } from "@/hooks/usePageContent";
import { Emphasized } from "@/components/PageText";
import { WORK_WITH_US_PAGE } from "@shared/pageContent/workWithUs";
import {
  Handshake,
  MessageCircle,
  ClipboardList,
  CheckCircle2,
  ArrowRight,
  X,
} from "lucide-react";
import VoiceArea from "@/components/voice/VoiceArea";
import { useLingui, Trans } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { I18n, MessageDescriptor } from "@lingui/core";
import { Link, useSearch } from "wouter";
import { PARTNER_INTAKE_HREF, VENTURE_QUERY, VENTURE_KIND, intakeKindFromQuery } from "@shared/contributorRoutes";
import PartnerForm from "@/components/work/PartnerForm";
import ContributorRoutes, { useReplyPromise, useRouteWords } from "@/components/ContributorRoutes";
import Sprout from "@/components/motion/Sprout";
import MicInput from "@/components/form/MicInput";
import PlaceQuestions from "@/components/openProposal/PlaceQuestions";
import type { LocationChoice, WouldLive } from "@shared/proposalPlace";

// ── Shared proposal shape ────────────────────────────────────────────────────

interface Proposal {
  name: string;
  email: string;
  phone: string;
  background: string;
  work: string;
  serves: string;
  materialsCost: string;
  timeToImplement: string;
  needsFromUs: string;
  maintenance: string;
  reciprocity: string[];
  reciprocityDetail: string;
  attachment: string;
  attachmentName: string;
  /** The three questions on every proposal (shared/proposalPlace.ts), and the city and country under the first. */
  location: LocationChoice | "";
  experienceYears: number | null;
  wouldLive: WouldLive | "";
  place: string;
}

interface ReciprocityOption { value: string; title: string; desc: string }
interface WwuConfig {
  intro: string;
  assistantName: string;
  assistantGreeting: string;
  reciprocityOptions: ReciprocityOption[];
}

const EMPTY: Proposal = {
  name: "", email: "", phone: "", background: "",
  work: "", serves: "", materialsCost: "", timeToImplement: "",
  needsFromUs: "", maintenance: "", reciprocity: [], reciprocityDetail: "",
  attachment: "", attachmentName: "",
  location: "", experienceYears: null, wouldLive: "", place: "",
};

/** The offer on this device, kept as it is typed for whoever typed it (lib/ownWords.ts), and gone once it is in. */
const DRAFT_KEY = "amora-work-with-us-draft";
const blank = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

type ProposalField = { key: keyof Proposal; label: string; hint: string; required: boolean; rows?: number };
/** The questions in the reader's language. */
const PROPOSAL_FIELDS_MSG: { key: keyof Proposal; label: MessageDescriptor; hint: MessageDescriptor; required: boolean; rows?: number }[] = [
  { key: "work", label: msg({ message: "The work", context: "work with us: a question" }), hint: msg({ message: "Describe what you're proposing, in plain terms. What is it?", context: "work with us: help under a question" }), required: true, rows: 3 },
  { key: "serves", label: msg({ message: "How it serves the community", context: "work with us: a question" }), hint: msg({ message: "How would this serve the community, the land, the guests, the ecosystem, or the mission?", context: "work with us: help under a question" }), required: true, rows: 3 },
  { key: "materialsCost", label: msg({ message: "Cost of materials", context: "work with us: a question" }), hint: msg({ message: "What materials, supplies, or inputs are required, and what do they cost? Note anything the village may already have.", context: "work with us: help under a question" }), required: true, rows: 3 },
  { key: "timeToImplement", label: msg({ message: "Time to implement", context: "work with us: a question" }), hint: msg({ message: "How long from approval to completion? Note any phases, seasonality, or dependencies.", context: "work with us: help under a question" }), required: true, rows: 2 },
  { key: "needsFromUs", label: msg({ message: "What you'd need from us", context: "work with us: a question" }), hint: msg({ message: "Information or access, decisions and by when, meeting time, site access, utilities, equipment, or labor.", context: "work with us: help under a question" }), required: true, rows: 3 },
  { key: "maintenance", label: msg({ message: "Maintenance & longevity", context: "work with us: a question" }), hint: msg({ message: "What keeps it alive and well? Ongoing care, who's responsible, cost over time, expected lifespan.", context: "work with us: help under a question" }), required: true, rows: 3 },
];
function proposalFields(i18n: I18n): ProposalField[] {
  return PROPOSAL_FIELDS_MSG.map((f) => ({ ...f, label: i18n._(f.label), hint: i18n._(f.hint) }));
}


/*
 * SET UP FOR A VENTURE (the lead, 24 Nov 2026): /work-with-us?kind=venture, where every Start a venture link lands
 * (shared/contributorRoutes.ts). The venture's three questions come first, and each fills a key the proposal already
 * has, so the inbox, the email and the guide read a venture exactly as they read any offer: what the business is in
 * `work`, what it needs from the land and the village in `needsFromUs`, how it gives back in `serves`. The other
 * questions follow in their usual order. The proposal says `kind: "venture"` beside them.
 */
const VENTURE_FIRST: (keyof Proposal)[] = ["work", "needsFromUs", "serves"];

function useVentureFields(): ProposalField[] {
  const { t, i18n } = useLingui();
  const first: ProposalField[] = [
    {
      key: "work",
      label: t({ message: "What the business is", context: "work with us, set up for a venture: the first question" }),
      hint: t({ message: "What you would build and run on the land, who it is for, and how it earns its way.", context: "work with us, set up for a venture: help under the first question" }),
      required: true,
      rows: 3,
    },
    {
      key: "needsFromUs",
      label: t({ message: "What it needs from the land and the village", context: "work with us, set up for a venture: the second question" }),
      hint: t({ message: "Space, water, power, access, people, time or decisions, and by when.", context: "work with us, set up for a venture: help under the second question" }),
      required: true,
      rows: 3,
    },
    {
      key: "serves",
      label: t({ message: "How it gives back", context: "work with us, set up for a venture: the third question" }),
      hint: t({ message: "How the business gives back to the village, the land and the people around it.", context: "work with us, set up for a venture: help under the third question" }),
      required: true,
      rows: 3,
    },
  ];
  return [...first, ...proposalFields(i18n).filter((f) => !VENTURE_FIRST.includes(f.key))];
}

/*
 * THE FOUR OPTIONS A PAGE SHOWS WHEN THE CONFIG COULD NOT BE READ, and only then.
 * A village that deleted every option in Make it yours, Work With Us saves an
 * empty list, and an empty list is its answer: no options. This used to test
 * the list's LENGTH, so deleting all four brought these four straight back on
 * the public page, the exact words the founder had just removed.
 */
const RECIPROCITY_FALLBACK: { value: string; title: MessageDescriptor; desc: MessageDescriptor }[] = [
  { value: "Financial - Cash", /* i18n-ok: stored value, the server compares it */ title: msg({ message: "Financial: Cash", context: "work with us, the four ways to be paid when the config could not be read, name" }), desc: msg({ message: "A direct payment for your work, materials, or service: upfront, on milestones, or on completion.", context: "work with us, the four ways to be paid when the config could not be read, what it means" }) },
  { value: "Tokens", /* i18n-ok: stored value, the server compares it */ title: msg({ message: "Tokens", context: "work with us, the four ways to be paid when the config could not be read, name" }), desc: msg({ message: "You earn contribution tokens.", context: "work with us, the four ways to be paid when the config could not be read, what it means" }) },
  { value: "Joint Venture", /* i18n-ok: stored value, the server compares it */ title: msg({ message: "Joint Venture", context: "work with us, the four ways to be paid when the config could not be read, name" }), desc: msg({ message: "You operate autonomously, and the community holds a share, e.g. part of your revenue in exchange for space on the land.", context: "work with us, the four ways to be paid when the config could not be read, what it means" }) },
  { value: "Memorandum of Understanding", /* i18n-ok: stored value, the server compares it */ title: msg({ message: "Memorandum of Understanding", context: "work with us, the four ways to be paid when the config could not be read, name" }), desc: msg({ message: "A clear, living exchange of contribution, e.g. you grow vegetables, share some harvest, and add to the beauty of the land.", context: "work with us, the four ways to be paid when the config could not be read, what it means" }) },
];


// ── Page ─────────────────────────────────────────────────────────────────────

export default function WorkWithUs() {
  const { user } = useAuth();
  const who = useReader();
  const reader = whose(who?.email);
  useFreshPageFor(reader);
  const { t, i18n } = useLingui();
  // When they will hear back, said once they have sent (the lead, 24 Nov 2026).
  const replyPromise = useReplyPromise();
  // Which of the three kinds the page is set up for: ?kind=venture, ?kind=partner, or none for a general offer.
  const kind = intakeKindFromQuery(useSearch());
  const venture = kind === VENTURE_KIND;
  const partner = kind === "partner";
  const words = useRouteWords();
  /*
   * A generic stand-in until /api/game/config answers, and on a village that
   * has not named itself yet. This read "Amora" on every instance, so the
   * platform's first tenant's name was what every founder's page showed on
   * first paint, whatever they had called their own village.
   */
  const [projectName, setProjectName] = useState("this village");
  /* The intro's stand-in opens a sentence with the name, and a real village
   * name is already capitalised, so this is a no-op for every named village
   * and grammar for the stand-in. */
  const projectNameSentenceStart = projectName.charAt(0).toUpperCase() + projectName.slice(1);
  const [wwu, setWwu] = useState<WwuConfig | null>(null);
  const [wwuFailed, setWwuFailed] = useState(false);
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"ai" | "form">("form");
  const [submitted, setSubmitted] = useState(false);
  // On a phone the thank-you would open scrolled past its own end (lib/thanksInView.ts).
  const thanks = useThanksInView(submitted);
  const [form, setForm] = useState<Proposal>(EMPTY);
  /** The words that came back from last time: the page opens on the form that holds them. */
  const [back, setBack] = useState<OwnWords | null>(null);
  const cameBack = useRef(false);
  /** Something was typed or picked here, so there is something to keep, and whether this browser keeps it. */
  const changed = useRef(false);
  const [keeps, setKeeps] = useState(() => storageAvailable("local"));
  const [goneFile, setGoneFile] = useState<string | null>(null); // a saved draft's file the server no longer keeps
  // The reciprocity line and the thank-you are the village's own, from Admin,
  // Pages, Work With Us (shared/pageContent/workWithUs.ts).
  const page = usePageContent(WORK_WITH_US_PAGE);

  useEffect(() => {
    fetchConfigCached().then((c) => { if (c?.project?.name) setProjectName(c.project.name); });
    fetch("/api/work-with-us-config")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setWwu)
      .catch(() => setWwuFailed(true));
    fetch("/api/assistant/status")
      .then((r) => r.json())
      .then((d) => { setAiAvailable(!!d.available); setMode(d.available && !cameBack.current ? "ai" : "form"); })
      .catch(() => { setAiAvailable(false); setMode("form"); });
  }, []);

  // Their words from last time, once we know who is reading, then who they are. Neither takes the place of anything typed
  // meanwhile. An offer with no name on it is offered to somebody signed in only when it carries their address.
  useEffect(() => {
    if (!who) return;
    const kept = ownWords(DRAFT_KEY, reader, (w) => !reader || whose(String(w.email ?? "")) === reader);
    const was = { ...EMPTY, ...(kept?.words as Partial<Proposal> | undefined) };
    const dead = !!was.attachment && !stillKept(was.attachment, Date.now());
    if (dead) setGoneFile(was.attachmentName || null);
    const theirs = dead ? { ...was, ...NO_FILE } : was;
    setForm((f) => {
      const next = { ...theirs, ...Object.fromEntries(Object.entries(f).filter(([, v]) => !blank(v))) };
      return { ...next, name: next.name || who.name, email: next.email || who.email };
    });
    // Somebody who signs in elsewhere meanwhile still has these words before them, and so still has the way out.
    setBack((b) => kept ?? b);
    cameBack.current ||= !!kept;
    if (kept) setMode("form");
  }, [!who, reader]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kept as it is changed, never because it was read.
  useEffect(() => {
    if (changed.current && !submitted && who !== undefined) setKeeps(!!who && keepWords(DRAFT_KEY, reader, form));
  }, [form, submitted, who === undefined, !who, reader]); // eslint-disable-line react-hooks/exhaustive-deps

  // The village's list once it has answered, an empty one included. Nothing
  // while it is on its way, so a list the founder emptied never flashes the
  // compiled four first; the compiled four only when the read failed.
  const reciprocityFallback: ReciprocityOption[] = RECIPROCITY_FALLBACK.map((o) => ({ value: o.value, title: i18n._(o.title), desc: i18n._(o.desc) }));
  const reciprocityOptions: ReciprocityOption[] = wwu
    ? Array.isArray(wwu.reciprocityOptions) ? wwu.reciprocityOptions : reciprocityFallback
    : wwuFailed ? reciprocityFallback : [];
  // The village's own name for its guide, or "the village guide" (shared/guideName.ts), the neutral label
  // in the reader's language (client/src/lib/guideNameWords.ts). A typed name is never translated.
  // Ready once the document answers, so a named guide is never shown as the neutral label first.
  const audience = guideAudience(user);
  const guide = guideNameIn(wwu?.assistantName, audience, i18n);
  const assistantName = guide.name;
  const guideReady = wwu !== null || wwuFailed;

  const saveDraft = (next: Proposal) => {
    changed.current = true;
    setForm(next);
  };
  const forget = () => {
    changed.current = false;
    dropWords(DRAFT_KEY, reader, back);
    setBack(null);
  };
  /** The way out for somebody whose words these are not: everything goes, and the cursor is on the first answer. */
  const clear = () => {
    forget();
    setGoneFile(null);
    setForm({ ...EMPTY, name: who?.name ?? "", email: who?.email ?? "" });
    document.getElementById("work-name")?.focus();
  };

  const onSubmitted = () => {
    setSubmitted(true);
    forget();
  };

  if (submitted) {
    return (
      <Layout>
      <div className={WORLD}>
        <section className="py-24">
          <div className="container max-w-2xl mx-auto px-4 text-center">
            <Sprout size={72} className="mx-auto mb-6 text-open" />
            {/* A longer heading the village wrote steps down a size on a
                phone: at its 48-character limit it ran five lines at 320px. */}
            <h1 ref={thanks} tabIndex={-1} className={`focus:outline-none font-display ${Array.from(page?.thanks.fields.heading ?? "").length > 32 ? "text-3xl md:text-4xl" : "text-4xl"} text-foreground mb-4 break-words${page ? "" : " invisible"}`}>
              {page?.thanks.fields.heading || "\u00a0"}
            </h1>
            <p className="text-muted-foreground text-lg break-words">
              <Emphasized text={page?.thanks.fields.body ?? ""} />
            </p>
            <p className="mt-4 text-lg font-semibold text-foreground" data-route-promise="">{replyPromise}</p>
          </div>
        </section>
      </div>
      </Layout>
    );
  }

  return (
    <Layout>
    <div className={WORLD}>
      <section className="py-16">
        <div className="container max-w-3xl mx-auto px-4">
          <div className="flex items-center gap-3 mb-3">
            <Handshake className="w-6 h-6 text-notice" />
            <span className="text-notice font-medium text-sm tracking-widest uppercase"><Trans context="WorkWithUs, span">Work With Us</Trans></span>
          </div>
          <h1 className="font-display text-4xl leading-tight text-foreground sm:text-5xl mb-4" data-venture-heading={venture ? "" : undefined}>
            {venture ? t({ message: "Start a venture", context: "four ways to build: a venture" }) : partner ? t({ message: "Become a partner", context: "four ways to build: a partnership" }) : t({ message: `Build and grow alongside ${projectName}`, context: "work with us, heading" })}
          </h1>
          {partner ? (
            <p className="text-muted-foreground text-lg max-w-2xl leading-relaxed" data-partner-line="">{words.partner.line}</p>
          ) : venture ? (
            <p className="text-muted-foreground text-lg max-w-2xl leading-relaxed" data-venture-line="">
              {t({ message: `A venture is your own business on the land. You run it and keep its upside; ${projectName} shares in it through a lease or profit share.`, context: "work with us, set up for a venture: what a venture is, under the heading" })}
            </p>
          ) : (
          <p className="text-muted-foreground text-lg max-w-2xl leading-relaxed">
            {wwu?.intro ??
              t({ message: `Propose an idea, an offering, or a venture: a garden, a piece of infrastructure, a service, a craft, a program, or something we haven't imagined yet. ${projectNameSentenceStart} grows through the people who bring their gifts to it.`, context: "work with us, line under the heading when the village wrote none" })}
          </p>
          )}
          {kind ? (
            <dl className="mt-5 grid max-w-2xl gap-2 text-sm sm:grid-cols-2" data-kind-gives="">
              <div>
                <dt className="font-semibold text-foreground">{t({ message: "You bring", context: "four ways to build: the label before what you bring" })}</dt>
                <dd className="text-muted-foreground">{words[kind].bring}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">{t({ message: "You get back", context: "four ways to build: the label before what you get back" })}</dt>
                <dd className="text-muted-foreground">{words[kind].back}</dd>
              </div>
            </dl>
          ) : null}
          <KindChooser kind={kind} />
          <NextSteps signedIn={!!user} />
        </div>
      </section>

      {/* Mode toggle */}
      {!partner && (
      <div className="border-y border-border">
        <div className="container max-w-3xl mx-auto px-4 flex gap-2 py-3">
          {aiAvailable && guideReady && (
            <button
              onClick={() => setMode("ai")}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                mode === "ai" ? "bg-notice text-background" : "bg-card border border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              <MessageCircle className="w-4 h-4" /> {t({ message: `Talk it through with ${assistantName}`, context: "work with us: the button that opens a conversation with the village guide" })}
            </button>
          )}
          <button
            onClick={() => setMode("form")}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-medium transition-colors ${
              mode === "form" ? "bg-notice text-background" : "bg-card border border-border text-muted-foreground hover:bg-muted"
            }`}
          >
            <Trans context="WorkWithUs, button"><ClipboardList className="w-4 h-4" /> Fill the form yourself
          </Trans></button>
        </div>
      </div>
      )}

      <section className="py-12">
        <div className="container max-w-3xl mx-auto px-4">
          {!partner && <NameYourGuide guide={guide} audience={audience} ready={guideReady && !!aiAvailable} />}
          {partner ? <PartnerForm /> : mode === "ai" && aiAvailable ? (
            !guideReady ? null : <GuideChat
              kind="work-with-us"
              venture={venture}
              projectName={projectName}
              assistantName={assistantName}
              greeting={wwu?.assistantGreeting}
              empty={EMPTY}
              onSubmitted={onSubmitted}
              onFallback={() => { setAiAvailable(false); setMode("form"); }}
              onRefineInForm={(p) => { saveDraft({ ...EMPTY, ...form, ...p }); setMode("form"); }}
            />
          ) : (
            /* ProposalForm's one use of the name opens a sentence with it. */
            <ProposalForm venture={venture} reciprocityLede={page?.reciprocity.fields.lede ?? null} reciprocityOptions={reciprocityOptions} form={form} setForm={saveDraft} onClear={back ? clear : undefined} keeps={keeps} goneFile={goneFile} onSubmitted={onSubmitted} />
          )}
        </div>
      </section>

      <p className="text-center text-xs text-muted-foreground max-w-2xl mx-auto px-4 pb-12">
        <Trans context="WorkWithUs, p">This form is an invitation to propose and does not constitute an offer, agreement, or commitment.
        Any partnership is subject to mutual agreement and formal terms.
      </Trans></p>
    </div>
    </Layout>
  );
}

// ── What are you proposing, and what happens next ────────────────────────────

/**
 * THE THREE KINDS, as one choice at the top of the one intake (Rye, 30 Nov 2026). Each is a link to this same page with
 * its `?kind=`, so a bookmark, the back button and every other page's link all land on the kind they mean. The general
 * offer has no query.
 */
function KindChooser({ kind }: { kind: "venture" | "partner" | null }) {
  const { t } = useLingui();
  const words = useRouteWords();
  const choices: { key: "venture" | "partner" | "offer"; href: string; verb: string; line: string }[] = [
    { key: "venture", href: `/work-with-us?${VENTURE_QUERY}`, verb: words.venture.verb, line: words.venture.short },
    { key: "partner", href: PARTNER_INTAKE_HREF, verb: words.partner.verb, line: words.partner.short },
    {
      key: "offer",
      href: "/work-with-us",
      verb: t({ message: "Propose work or an idea", context: "work with us: the kind of proposal, a general offer" }),
      line: t({ message: "A garden, a service, a craft, a program, or something we haven't imagined.", context: "work with us: the kind of proposal, a general offer, in a few words" }),
    },
  ];
  const current = kind ?? "offer";
  return (
    <div className="mt-8" data-kind-chooser="">
      <h2 className="font-display text-xl text-foreground mb-3">{t({ message: "What are you proposing?", context: "work with us: the question above the three kinds" })}</h2>
      <ul className="grid gap-3 sm:grid-cols-3">
        {choices.map((c) => {
          const on = c.key === current;
          return (
            <li key={c.key}>
              <Link
                href={c.href}
                replace
                aria-current={on ? "page" : undefined}
                data-kind={c.key}
                className={`m-touch flex h-full min-h-11 flex-col gap-1 rounded-xl border p-4 focus-visible:outline-2 focus-visible:outline-ring ${on ? "border-notice bg-notice/10" : "border-border bg-card hover:border-notice"}`}
              >
                <span className="font-semibold text-foreground">{c.verb}</span>
                <span className="text-sm text-muted-foreground">{c.line}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <ContributorRoutes
        variant="links"
        except={["venture", "partner"]}
        heading={t({ message: "Looking for something else?", context: "work with us: the other two of the four ways to build" })}
        headingAs="p"
        className="mt-4"
      />
    </div>
  );
}

/**
 * WHAT HAPPENS NEXT, before anybody sends. Each line says only what is so: the proposal is read by people, no software
 * ranks or scores it, and nothing is agreed by sending. No reply time is promised here; it is said once the proposal has
 * gone (useReplyPromise), as the village decided on 24 Nov 2026.
 */
function NextSteps({ signedIn }: { signedIn: boolean }) {
  const { t } = useLingui();
  return (
    <div className={`${CARD} mt-8`} data-next-steps="">
      <h2 className="font-display text-xl text-foreground mb-3">{t({ message: "What happens next", context: "work with us: the heading over the steps" })}</h2>
      <ol className="grid gap-2 text-sm text-foreground list-decimal pl-5">
        <li>{t({ message: "You send your proposal. A person in the village reads it.", context: "work with us: what happens next, first step" })}</li>
        <li>{t({ message: "No software ranks or scores it.", context: "work with us: what happens next, second step" })}</li>
        <li>{t({ message: "They may write to the email you give, with questions or a next step.", context: "work with us: what happens next, third step" })}</li>
        <li>{t({ message: "Nothing is agreed until you and the village both say so.", context: "work with us: what happens next, fourth step" })}</li>
      </ol>
      {signedIn ? <p className={`${HINT} mt-3`}>{t({ message: "You are signed in, so your name and email are filled in for you.", context: "work with us: said to a signed-in reader" })}</p> : <p className={`${HINT} mt-3`}>{t({ message: "No account needed.", context: "partner form" })}</p>}
    </div>
  );
}

// ── The structured form ──────────────────────────────────────────────────────

function ProposalForm({
  venture = false, reciprocityLede, reciprocityOptions, form, setForm, onClear, keeps, goneFile, onSubmitted,
}: {
  /** Set up for a venture: the venture's three questions first, and `kind: "venture"` on what is sent. */
  venture?: boolean;
  /** Null until the page's words arrive. */
  reciprocityLede: string | null;
  reciprocityOptions: ReciprocityOption[];
  form: Proposal;
  setForm: (p: Proposal) => void;
  /** The way out, while these words came back from last time. */
  onClear?: () => void;
  /** Whether this browser keeps the answers as they are typed. */
  keeps: boolean;
  goneFile: string | null;
  onSubmitted: () => void;
}) {
  const { t, i18n } = useLingui();
  const ventureFields = useVentureFields();
  const fields = venture ? ventureFields : proposalFields(i18n);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [hp, setHp] = useState(""); // honeypot: real people never fill this
  // "Walk me through the next steps" (5.11). Kept out of the saved draft: a yes is given once, here.
  const [consent, setConsent] = useState(false);
  const [uploading, setUploading] = useState(false);
  // What the form holds when a file lands: words typed while it was on its way are kept.
  const latest = useRef(form);
  latest.current = form;

  const set = (key: keyof Proposal, value: any) => setForm({ ...form, [key]: value });
  const toggleRecip = (v: string) =>
    set("reciprocity", form.reciprocity.includes(v) ? form.reciprocity.filter((x) => x !== v) : [...form.reciprocity, v]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) { setError(t({ message: "Add your name and email so we know who we're speaking with.", context: "work with us: an error" })); return; }
    for (const f of fields) if (f.required && !String(form[f.key]).trim()) { setError(t({ message: `Answer this to continue: ${f.label}.`, context: "work with us: an error naming the question left blank" })); return; }
    // Only a village that offers options can ask for one. With none listed
    // the person describes the exchange in their own words below.
    if (reciprocityOptions.length > 0 && form.reciprocity.length === 0) { setError(t({ message: "Choose at least one form of reciprocity that fits.", context: "work with us: an error" })); return; }
    // The three questions on every proposal (the lead, 30 Nov 2026), in the words the role form says.
    if (!form.location) { setError(t({ message: "Choose where you live: nearby, planning to move nearby, or not planning to live nearby.", context: "proposal form check, the three questions" })); return; }
    if (form.experienceYears == null) { setError(t({ message: "Say how many years you've done this kind of work, from 0 to 20 or more.", context: "proposal form check, the three questions" })); return; }
    if (!form.wouldLive) { setError(t({ message: "Say whether you'd want to live in the village yourself.", context: "proposal form check, the three questions" })); return; }
    setError("");
    setSubmitting(true);
    // Sent in the shape every reviewer's read carries (shared/proposalPlace.ts): location {choice, place}, experienceYears, wouldLive.
    const { location, place, ...rest } = form;
    // A venture keeps the type the inbox already reads and says what it is beside it (shared/contributorRoutes.ts).
    const ok = await submitProposal("work-with-us", { ...rest, location: { choice: location, place: place.trim() }, ...(venture ? { kind: VENTURE_KIND } : {}), [FORM_CONSENT_FIELD]: consent }, hp);
    setSubmitting(false);
    if (ok) onSubmitted(); else setError(t({ message: "That didn't send. Try again.", context: "work with us: an error" }));
  };

  // The field key doubles as the control's id, so the label this helper
  // already renders is tied to the textarea it already renders. Six of these
  // go on the page and every one of them reached a screen reader unnamed.
  const field = (key: keyof Proposal, label: string, hint: string, required: boolean, rows = 3) => (
    <div>
      <label htmlFor={`work-${String(key)}`} className="block text-sm font-semibold text-foreground mb-1">
        {label} {required && <span className="text-destructive">*</span>}
      </label>
      <p className="text-xs text-muted-foreground mb-2">{hint}</p>
      <VoiceArea value={String(form[key])} onValue={(v) => set(key, v)} talk={{ label, purpose: hint }}>
      <textarea
        id={`work-${String(key)}`}
        value={String(form[key])}
        onChange={(e) => set(key, e.target.value)}
        rows={rows}
        className="w-full px-3 py-2 text-sm border border-border bg-background text-foreground rounded-lg outline-none focus:border-ring resize-y"
      />
      </VoiceArea>
    </div>
  );

  return (
    <form onSubmit={submit} className="bg-card rounded-2xl border border-border shadow-sm p-6 md:p-8 space-y-8">
      {/* About you */}
      <div>
        {onClear && <div className="mb-4"><KeptAnswers onClear={onClear} /></div>}
        <h2 className="font-display text-xl text-foreground mb-1"><Trans context="WorkWithUs, h2">About you</Trans></h2>
        <p className="text-sm text-muted-foreground mb-4"><Trans context="WorkWithUs, p">So we know who we're speaking with.</Trans></p>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="work-name" className="block text-sm font-semibold text-foreground mb-1"><Trans context="WorkWithUs, label">Name <span className="text-destructive">*</span></Trans></label>
            <MicInput id="work-name" autoComplete="name" type="text" value={form.name} onChange={(e) => set("name", e.target.value)} className="w-full px-3 py-2 text-sm border border-border bg-background text-foreground rounded-lg outline-none focus:border-ring" />
          </div>
          <div>
            <label htmlFor="work-email" className="block text-sm font-semibold text-foreground mb-1"><Trans context="WorkWithUs, label">Email <span className="text-destructive">*</span></Trans></label>
            <input id="work-email" autoComplete="email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} className="w-full px-3 py-2 text-sm border border-border bg-background text-foreground rounded-lg outline-none focus:border-ring" />
          </div>
          <div>
            <label htmlFor="work-phone" className="block text-sm font-semibold text-foreground mb-1"><Trans context="WorkWithUs, label">Phone / WhatsApp</Trans></label>
            <input id="work-phone" autoComplete="tel" type="text" value={form.phone} onChange={(e) => set("phone", e.target.value)} className="w-full px-3 py-2 text-sm border border-border bg-background text-foreground rounded-lg outline-none focus:border-ring" />
          </div>
          <div>
            <label htmlFor="work-background" className="block text-sm font-semibold text-foreground mb-1"><Trans context="WorkWithUs, label">What you do / where you're based</Trans></label>
            <MicInput id="work-background" type="text" value={form.background} onChange={(e) => set("background", e.target.value)} className="w-full px-3 py-2 text-sm border border-border bg-background text-foreground rounded-lg outline-none focus:border-ring" />
          </div>
        </div>
        {/* The three questions on every proposal (components/openProposal/PlaceQuestions.tsx), and the city and country. */}
        <div className="mt-6 grid gap-4" data-work-place="">
          <PlaceQuestions value={form} onChange={(next) => setForm(next)} idPrefix="work-about" />
          <div>
            <label htmlFor="work-place" className="block text-sm font-semibold text-foreground mb-1">{t({ message: "Your city and country (optional)", context: "about you, the place box under where you live" })}</label>
            <MicInput id="work-place" type="text" autoComplete="address-level2" value={form.place} onChange={(e) => set("place", e.target.value)} className="w-full px-3 py-2 text-sm border border-border bg-background text-foreground rounded-lg outline-none focus:border-ring" />
          </div>
        </div>
      </div>

      {/* The idea */}
      <div>
        <h2 className="font-display text-xl text-foreground mb-1">{venture ? t({ message: "Your venture", context: "work with us, set up for a venture: the heading over its questions" }) : t({ message: "Your proposal", context: "work with us, the heading over the questions" })}</h2>
        <p className="text-sm text-muted-foreground mb-4">{venture ? t({ message: "Start with the business. The questions after it help us see what it takes.", context: "work with us, set up for a venture: the line under Your venture" }) : t({ message: "Tell us about your idea. Specificity is a gift to both of us.", context: "work with us, the line under Your proposal" })}</p>
        <div className="space-y-5">
          {fields.map((f) => (
            <div key={f.key}>{field(f.key, f.label, f.hint, f.required, f.rows)}</div>
          ))}
        </div>
      </div>

      {/* Reciprocity */}
      <div>
        <h2 className="font-display text-xl text-foreground mb-1"><Trans context="WorkWithUs, h2">Reciprocity</Trans></h2>
        <p className={`text-sm text-muted-foreground mb-4 break-words${reciprocityLede === null ? " invisible" : ""}`}>
          <Emphasized text={reciprocityLede ?? "\u00a0"} />
          {reciprocityOptions.length > 0 && (
            <> <Trans context="WorkWithUs, reciprocity">Select any that fit.</Trans> <span className="text-destructive">*</span></>
          )}
        </p>
        {reciprocityOptions.length > 0 && (
        <div className="grid md:grid-cols-2 gap-3 mb-4">
          {reciprocityOptions.map((o) => {
            const on = form.reciprocity.includes(o.value);
            return (
              <button
                type="button"
                key={o.value}
                aria-pressed={on}
                onClick={() => toggleRecip(o.value)}
                className={`text-left rounded-xl border p-4 transition-colors ${
                  on ? "border-notice bg-notice/10" : "border-border hover:bg-muted"
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className={`w-4 h-4 rounded border flex items-center justify-center ${on ? "bg-notice border-notice" : "border-border"}`}>
                    {on && <CheckCircle2 className="w-3 h-3 text-background" />}
                  </span>
                  <span className="font-semibold text-foreground text-sm">{o.title}</span>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{o.desc}</p>
              </button>
            );
          })}
        </div>
        )}
        <label htmlFor="work-reciprocity" className="block text-sm font-semibold text-foreground mb-1"><Trans context="WorkWithUs, label">Tell us more about the exchange you're proposing</Trans></label>
        <p className="text-xs text-muted-foreground mb-2"><Trans context="WorkWithUs, p">Amounts, structure, percentages, a blend, or something we haven't listed.</Trans></p>
        <VoiceArea value={form.reciprocityDetail} onValue={(v) => set("reciprocityDetail", v)}
          talk={{
            label: t({ message: "What you offer in return", context: "voice field label: work with us reciprocity" }),
            purpose: t({ message: "The exchange you are proposing: amounts, structure, percentages, a blend, or something else.", context: "voice field purpose: work with us reciprocity" }),
          }}
        >
        <textarea id="work-reciprocity" value={form.reciprocityDetail} onChange={(e) => set("reciprocityDetail", e.target.value)} rows={3} className="w-full px-3 py-2 text-sm border border-border bg-background text-foreground rounded-lg outline-none focus:border-ring resize-y" />
        </VoiceArea>
      </div>

      {/* Optional attachment */}
      <div>
        <h2 className="font-display text-xl text-foreground mb-1"><Trans context="WorkWithUs, h2">Bring a file (optional)</Trans></h2>
        <p className="text-sm text-muted-foreground mb-1"><Trans context="WorkWithUs, p">A sketch, a photo, or your whole plan helps us see it.</Trans></p>
        <FormFileField value={form} gone={goneFile} onChange={(file) => setForm({ ...latest.current, ...file })} onBusy={setUploading} />
      </div>

      {/* Honeypot — hidden from people, tempting to bots */}
      <input
        type="text"
        value={hp}
        onChange={(e) => setHp(e.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="hidden"
      />

      <PathConsentBox checked={consent} onChange={setConsent} />

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <button type="submit" disabled={submitting || uploading} title={t({ message: "As a contractor you're making a proposal for the work you want to bring.", context: "work with us: the tooltip on the make proposal button" })} className={`${BTN_PRIMARY} w-full md:w-auto px-8`}>
        {submitting ? t({ message: "Sending…", context: "partner form" }) : t({ message: "Make proposal", context: "work with us: the button that sends a proposal" })} <ArrowRight className="w-4 h-4" />
      </button>
      <p className="text-xs text-muted-foreground" data-offer-kept={keeps ? "yes" : "no"}>
        {keeps ? <Trans context="WorkWithUs, p">Your answers save as you go, so you can come back and finish later.</Trans> : t({ message: "Only on this open page. It goes when you close it.", context: "unfinished proposals: this browser does not keep them" })}
      </p>
    </form>
  );
}
