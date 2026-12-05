/**
 * FIXES & FEATURES: THE FORM (the fix desk, spec 2.2; Rye, 4 Dec 2026: "when I click on that it asks to paste the
 * image (if not it will suggest to go back and get a screenshot) then choose if it's a fix or feature - there's some
 * guiding questions you ask where there's a dictation and mic option to answer those questions"). It began as the
 * fold of /feedback into the guide's panel (26 Nov 2026: "share with scarlet and that goes into our own queue").
 *
 * The steps, each one screen on a phone:
 *
 *   1. The picture. A pasted one is already shown, with the pen and arrow (ShotEditor). Otherwise: choose one, capture
 *      this screen on a computer, step aside to take one on a phone, or go on with no picture. A person with no
 *      picture is never sent away.
 *   2. Say it. One box with voice: what happened, or what they wish it did. No kind tiles here.
 *   3. The guide's questions, for a signed-in person, when the guide can answer (askGuide.ts): at most two, each with
 *      its own box with voice, each skippable by leaving it empty.
 *   4. The read-back: "Here is what I understood", a title they can change, the guide's sentences, the kind as a chip
 *      they can change, and "What goes with this" (ContextList.tsx), the exact page details that are sent. Then Send.
 *
 * THE FALLBACK IS TODAY'S FORM (step "form" below): the three kind tiles, the words, the screenshot, the guide's
 * read-back with a title from the first line (suggestTitle), the disclosure and Send. A visitor goes there straight
 * after the picture; a signed-in person goes there when the guide refuses, is absent, or is silent for eight seconds.
 * The form never shows an error for the guide's absence and never blocks a send on it.
 *
 * Send goes into the village's own queue (server/lib/feedback.ts) with the page's state captured at the press
 * (fixDeskContext.ts), and, from the read-back, what the person confirmed and their answers. The two honesty rules of
 * the old page hold: the disclosure is real and comes before Send, and the name stays in the village. The guide
 * repeats and suggests; it never ranks, sorts or weighs a report, and it never judges who sent it.
 *
 * The form and its drawing tools share one lazy chunk that loads when the door opens: a chunk of their own cost a
 * 4 KB block of the dist ceiling for code that only ever loads with this form.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { Bug, ImagePlus, Monitor } from "lucide-react";
import VoiceArea from "@/components/voice/VoiceArea";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { Seed } from "@/components/sacred/living";
import { Lotus } from "@/components/sacred/glyphs";
import Sprout from "@/components/motion/Sprout";
import { Face } from "@/components/profileDash/companionStanding";
import { authToken } from "@/lib/gameApi";
import { failureWords } from "@/lib/failureWords";
import { BTN_PRIMARY, BTN_SECONDARY, EYEBROW, FIELD, HINT, LABEL, NOTE, TILE } from "@/components/journey/look";
import type { CompanionLook } from "@shared/companionItems";
import {
  FEEDBACK_DETAIL_MAX,
  FEEDBACK_DETAIL_MIN,
  FEEDBACK_TITLE_MAX,
  FEEDBACK_TITLE_MIN,
  pageForHeard,
  suggestTitle,
  type FeedbackKind,
} from "@shared/feedbackItems";
import { pageTitleFor } from "@shared/pageTitles";
import ShotEditor, { captureScreen } from "./ShotEditor";
import MicInput from "@/components/form/MicInput";
import ContextList from "./ContextList";
import { askGuide, type GuideAnswer, type GuideReply } from "./askGuide";
import { contextForForm } from "./fixDeskContext";
import { blankSecretsInAddress, type ReportContext } from "@shared/fixDeskContext";
import { editableTarget, imageIn } from "./fixDeskPaste";

/*
 * THE FIX DESK'S PANEL RIDES IN THIS CHUNK (FixDeskRoot imports it from here). Imported from a file of its own, the
 * root's lazy import made the panel one of "the shell's own lazy pieces", and the build grouped it into "lazy-shell",
 * the file every page fetches after its first paint (vite.config.ts, lazyGroupPlan): every visitor would have paid
 * for "Your reports" whether they opened it or not. Here it loads only with the form.
 */
export { default as FixDeskPanel } from "./FixDeskPanel";

/** A computer whose browser offers its own "share this tab" picker. iOS Safari has none, nor does a phone's Chrome. */
function canCaptureScreen(): boolean {
  try {
    return typeof navigator.mediaDevices?.getDisplayMedia === "function" && !!window.matchMedia?.("(pointer: fine)").matches;
  } catch {
    return false;
  }
}

/** Where the form is: the four steps, the guide thinking between them, and today's form (the fallback). */
export type FormStep = "picture" | "say" | "thinking" | "ask" | "readback" | "form";

/** What Send carries beside the words, built from what the form holds. Pure, so the shape is tested without a page. */
export function reportFields(o: {
  kind: FeedbackKind;
  title: string;
  detail: string;
  hp: string;
  pageUrl: string;
  context: ReportContext | null;
  understood?: string;
  answers?: GuideAnswer[];
}): { plain: Record<string, string>; json: Record<string, unknown> } {
  // A code that grants something, carried in the page's path (a door code, a link made for one person, a share key), is
  // blanked before it leaves the browser (shared/fixDeskContext.ts, SECRET_PATH_SEGMENTS). The rest goes out whole.
  const plain: Record<string, string> = { kind: o.kind, title: o.title, detail: o.detail, hp: o.hp, pageUrl: blankSecretsInAddress(o.pageUrl) };
  const json: Record<string, unknown> = { ...plain };
  if (o.context) {
    plain.context = JSON.stringify(o.context);
    json.context = o.context;
  }
  if (o.understood) {
    plain.understood = o.understood;
    json.understood = o.understood;
  }
  const answered = (o.answers ?? []).filter((x) => x.a.trim()).map((x) => ({ q: x.q, a: x.a.trim() }));
  if (answered.length) {
    plain.answers = JSON.stringify(answered);
    json.answers = answered;
  }
  return { plain, json };
}

export default function GuideFeedback({
  guide,
  face,
  aside,
  onAside,
  onClose,
  context: given,
  shot: pasted,
  prefill,
  onReports,
}: {
  guide: string;
  face: { look: CompanionLook; url: string | null };
  /** Whether the panel stands aside now (the host hides it and keeps the draft). */
  aside?: false | "pill" | "hidden";
  /** Step the panel aside: "pill" while the member takes a phone screenshot, "hidden" while the browser captures. */
  onAside: (mode: false | "pill" | "hidden") => void;
  onClose: () => void;
  /** The page's state, captured at the press that opened the form (fixDeskContext.ts). */
  context?: ReportContext | null;
  /** A picture pasted onto the page: the form opens with it attached. */
  shot?: Blob | null;
  /** Words a door wrote for the person to start from (openGuideFeedbackWith). */
  prefill?: string;
  /** Opens "Your reports" (the fix desk's panel, for a signed-in person). */
  onReports?: () => void;
}) {
  const { t } = useLingui();
  // `buildersSeePicture` (spec 5.3): the village lets the people and tools its team fixes with see a report's picture.
  // Missing reads as false, which keeps today's promise that the screenshot stays here.
  const [cfg, setCfg] = useState<{ relayOn: boolean; villageName: string; hubName?: string | null; buildersSeePicture?: boolean } | null>(null);
  const [step, setStep] = useState<FormStep>("picture");
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [detail, setDetail] = useState(prefill ?? "");
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  // THE PICTURE, IN TWO HANDS (the fix desk's browser run, 4 Dec 2026). `shot` is what the editor shows while it is on
  // the screen; `held` is the picture the report carries, taken OUT of the editor (shrunk, marks drawn in) the moment the
  // person leaves the picture step. The editor gives its export handle back when it unmounts, so on the steps after the
  // picture there is no handle, and the guided path once sent no picture while its read-back promised one. Send uses
  // the held picture there, and every sentence about a screenshot is checked against what Send will carry.
  const [shot, setShot] = useState<Blob | null>(pasted ?? null);
  const [held, setHeld] = useState<File | null>(null);
  // Marks already drawn into the held picture, and the ones on the editor now: together, the marks the person made.
  const [heldMarks, setHeldMarks] = useState(0);
  // A picture that would not open is no picture (ShotEditor's onBroken): it is dropped everywhere, and this says so.
  const [shotBroken, setShotBroken] = useState(false);
  const attach = (b: Blob) => {
    setShotBroken(false);
    setHeld(null);
    setHeldMarks(0);
    setShot(b);
  };
  const dropPicture = (broken: boolean) => {
    setShot(null);
    setHeld(null);
    setHeldMarks(0);
    setMarks(0);
    setShotBroken(broken);
  };
  const [marks, setMarks] = useState(0);
  const [hp, setHp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<null | { shared: boolean; pictureSeen: boolean }>(null);
  const [reply, setReply] = useState<GuideReply | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const exportShot = useRef<(() => Promise<File | null>) | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const received = useRef<HTMLDivElement>(null);
  const capture = canCaptureScreen();
  // The page the panel stands over is the page the report is about.
  const [here] = useState(() => `${window.location.origin}${window.location.pathname}`);
  // Captured at the press by whoever opened the form; captured now when nothing was (the corner's `#feedback`).
  const [context] = useState<ReportContext>(() => given ?? contextForForm());
  // A session's token is what the guide's route reads: without one the guide cannot answer, and the form is today's.
  const [signedIn] = useState(() => !!authToken());

  useEffect(() => {
    fetch("/api/feedback/config")
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => c && setCfg(c))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (sent) received.current?.focus();
  }, [sent]);
  const backFromShot = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (aside === "pill") backFromShot.current?.focus();
  }, [aside]);

  const suggested = suggestTitle(detail);
  const shownTitle = titleTouched ? title : step === "readback" && reply ? reply.title : suggested;
  // The page by its name, as the browser tab says it (shared/pageTitles.ts), never a raw path where it has one.
  const path = pageForHeard(here);
  const page = path === "/" ? t({ message: "home", context: "guide feedback: the home page's name in the read-back, as in 'the home page'" }) : pageTitleFor(path) || path;
  const village = cfg?.villageName || t({ message: "your village", context: "feedback page: where it goes, before the village name loads" });
  const hub = cfg?.hubName || t({ message: "the platform's hub", context: "guide feedback: where the copy goes, when the hub gives no name" });
  const detailShort = detail.trim().length < FEEDBACK_DETAIL_MIN;
  // Whether they have typed anything yet (spoken words count): until then the words step says nothing about length.
  const [typed, setTyped] = useState(false);
  if (detail && !typed) setTyped(true);
  // An emptied title is fine (the server takes the guide's suggestion); one to three letters is not a title yet.
  const titleShort = shownTitle.trim().length > 0 && shownTitle.trim().length < FEEDBACK_TITLE_MIN;
  const onMarks = useCallback((n: number) => setMarks(n), []);
  const questions = reply?.questions ?? [];

  /**
   * Leave the picture step: take the picture out of the editor, marks and all, and hold it. The editor reopens on the
   * held picture if the person comes back, so what they drew stays. A picture the editor cannot export (one that never
   * opened) is held as none, so nothing promises it.
   */
  const leavePicture = async (to: FormStep) => {
    if (shot && exportShot.current) {
      const out = await exportShot.current();
      if (out) {
        setHeld(out);
        setShot(out);
        setHeldMarks((n) => n + marks);
      } else {
        setHeld(null);
      }
      setMarks(0);
    }
    setStep(to);
  };

  const takeScreen = async () => {
    setError("");
    onAside("hidden");
    // Two frames, so the panel is gone from the screen before the browser reads it.
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    try {
      const blob = await captureScreen();
      if (blob) attach(blob);
    } catch {
      setError(t({ message: "The screen was not shared. Choose a picture instead, or send it without one.", context: "guide feedback: when capturing the screen fails or is cancelled" }));
    } finally {
      onAside(false);
    }
  };

  /** From "Say it": the guide for a signed-in person, today's form for everyone else and whenever the guide is absent. */
  const understand = async () => {
    if (!signedIn) return setStep("form");
    setStep("thinking");
    const r = await askGuide({ words: detail, pagePath: context.path });
    if (!r) return setStep("form");
    setReply(r);
    setKind(r.kind);
    setAnswers(r.questions.map(() => ""));
    setStep(r.questions.length ? "ask" : "readback");
  };

  const guideAnswers = (): GuideAnswer[] => questions.map((q, i) => ({ q, a: answers[i] ?? "" }));

  /** From the questions: the guide hears the answers once more; if it is silent now, what it understood first stands. */
  const afterQuestions = async () => {
    const filled = guideAnswers().filter((x) => x.a.trim());
    if (filled.length) {
      setStep("thinking");
      const again = await askGuide({ words: detail, pagePath: context.path, answers: filled });
      if (again && reply) {
        setReply({ ...again, questions: reply.questions });
        setKind(again.kind);
      }
    }
    setStep("readback");
  };

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      const fromGuide = step === "readback" && reply;
      const { plain, json } = reportFields({
        kind,
        title: shownTitle.trim(),
        detail,
        hp,
        pageUrl: here,
        context,
        understood: fromGuide ? reply.understood : undefined,
        answers: fromGuide ? guideAnswers() : undefined,
      });
      // The editor on the screen (today's form draws one beside Send) exports what it shows now; on every other step the
      // picture taken out of the editor as the person left the picture step is the one that goes.
      const file = shot && exportShot.current ? await exportShot.current() : held;
      const token = authToken();
      const auth: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      let body: BodyInit;
      let headers: Record<string, string> = auth;
      if (file) {
        const form = new FormData();
        for (const [k, v] of Object.entries(plain)) form.append(k, v);
        form.append("screenshot", file, file.name);
        body = form;
      } else {
        body = JSON.stringify(json);
        headers = { ...auth, "Content-Type": "application/json" };
      }
      const r = await fetch("/api/feedback", { method: "POST", headers, body });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.message ?? d.error ?? t({ message: "Could not send that", context: "feedback page: when it fails" }));
      // What the form promised about the picture is what it says afterwards: the server records the same answer itself.
      setSent({ shared: !!d.shared, pictureSeen: !!file && cfg?.buildersSeePicture === true });
    } catch (e) {
      setError(failureWords(e));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setSent(null);
    setDetail("");
    setTyped(false);
    setTitle("");
    setTitleTouched(false);
    dropPicture(false);
    setReply(null);
    setAnswers([]);
    setStep("picture");
  };

  if (sent) {
    return (
      <div ref={received} tabIndex={-1} className="rounded-2xl border border-border bg-card p-6 text-center shadow-sm outline-none" data-feedback-received="">
        <Sprout size={56} className="mx-auto mb-3 text-open" />
        <p className="font-display text-2xl text-card-foreground">{t({ message: "Received, thank you.", context: "feedback page: after sending" })}</p>
        <p className={`${NOTE} mt-2`}>
          {sent.shared
            ? sent.pictureSeen
              ? t({ message: "Your village's team has it. A copy of your words reaches the platform team so a fix can land for every village. The people and tools the team fixes things with may see your screenshot, and it is never made public. Your name stays here.", context: "fix desk: after sending, shared, when the village's builders may see the picture" })
              : t({ message: "Your village's team has it. A copy of your words reaches the platform team so a fix can land for every village. Your name and your screenshot stay here.", context: "guide feedback: after sending, shared" })
            : t({ message: "Your village's team has it and will take it from here.", context: "feedback page: after sending" })}
          {!sent.shared && sent.pictureSeen
            ? ` ${t({ message: "The people and tools the team fixes things with may see your screenshot, and it is never made public. Your name stays here.", context: "fix desk: after sending, when the village's builders may see the picture" })}`
            : null}
        </p>
        {/* Only a signed-in person can be told anything: the route keeps who sent it, and the team's answers reach that person's notifications. */}
        {signedIn ? (
          <p className={`${NOTE} mt-2`} data-feedback-answer-line="">
            {t({ message: "When the team moves it on, you will hear in your notifications.", context: "fix desk: after sending, for a signed-in person" })}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={reset} className={BTN_SECONDARY}>
            {t({ message: "Send another", context: "feedback page: after sending" })}
          </button>
          {onReports ? (
            <button type="button" onClick={onReports} className={BTN_SECONDARY}>
              {t({ message: "Your reports", context: "fix desk: the door to the person's own reports" })}
            </button>
          ) : null}
          <button type="button" onClick={onClose} className={BTN_PRIMARY}>
            {t({ message: "Done", context: "guide feedback: closes the panel after sending" })}
          </button>
        </div>
      </div>
    );
  }

  const kinds: Array<{ k: FeedbackKind; label: string; icon: ReactNode }> = [
    { k: "bug", label: t({ message: "Something broke", context: "feedback page: the kind" }), icon: <Bug className="size-5" aria-hidden="true" /> },
    { k: "idea", label: t({ message: "An idea", context: "feedback page: the kind" }), icon: <Seed className="size-5" aria-hidden="true" /> },
    { k: "feedback", label: t({ message: "How it felt", context: "guide feedback: the kind, how something felt" }), icon: <Lotus className="size-5" aria-hidden="true" /> },
  ];
  const detailLabel =
    kind === "bug"
      ? t({ message: "What happened, and what did you expect?", context: "guide feedback: the words, for a bug" })
      : kind === "idea"
        ? t({ message: "What would help, and who would it serve?", context: "guide feedback: the words, for an idea" })
        : t({ message: "What did you notice, and how did it feel?", context: "guide feedback: the words, for how something felt" });
  const heardLine =
    kind === "bug"
      ? t({ message: `Something broke on the ${page} page.`, context: "guide feedback: what the guide heard, a bug and its page" })
      : kind === "idea"
        ? t({ message: `An idea, sent from the ${page} page.`, context: "guide feedback: what the guide heard, an idea and its page" })
        : t({ message: `How the ${page} page felt to you.`, context: "guide feedback: what the guide heard, feedback and its page" });

  // Whether Send will carry a picture: the editor's, where it is on the screen with Send (today's form) or on the
  // picture step, and the held one everywhere else. Every sentence about a screenshot reads this, never the handle.
  const editorOn = (step === "picture" || step === "form") && !!shot;
  const pictureGoes = editorOn || !!held;
  const markCount = heldMarks + marks;
  const shotLine = pictureGoes ? (
    <li>
      {markCount > 1
        ? t({ message: `With your screenshot, and ${markCount} marks on it.`, context: "guide feedback: what the guide heard, a marked screenshot" })
        : markCount === 1
          ? t({ message: "With your screenshot, and one mark on it.", context: "guide feedback: what the guide heard, a screenshot with one mark" })
          : t({ message: "With your screenshot.", context: "guide feedback: what the guide heard, a screenshot" })}
    </li>
  ) : null;

  const picturePicker = (
    <input
      ref={picker}
      type="file"
      accept="image/*"
      className="sr-only"
      tabIndex={-1}
      aria-hidden="true"
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) attach(f);
        e.target.value = "";
      }}
    />
  );
  /** Leave a picture that would not open behind, and go on without one. */
  const goOnWithout = () => {
    setShotBroken(false);
    if (step === "picture") setStep(signedIn ? "say" : "form");
  };

  const pictureTile = (
    <div className={`${TILE} space-y-3`}>
      <p className={LABEL}>{t({ message: "A screenshot, if it helps", context: "guide feedback: the screenshot's heading" })}</p>
      {shot ? (
        <>
          <ShotEditor
            source={shot}
            exportRef={exportShot}
            onMarks={onMarks}
            onRemove={() => dropPicture(false)}
            onBroken={() => dropPicture(true)}
          />
          <p className={HINT}>{t({ message: "Draw an arrow to the spot, or circle it with the pen.", context: "guide feedback: how to mark the screenshot" })}</p>
        </>
      ) : shotBroken ? (
        <div className="space-y-3" data-shot-broken="">
          <p role="alert" className="rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {t({ message: "That picture could not be opened, so it will not be sent.", context: "fix desk: a picture that does not decode is dropped from the report" })}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => picker.current?.click()} className={BTN_SECONDARY}>
              <ImagePlus className="size-4" aria-hidden="true" /> {t({ message: "Choose another picture", context: "fix desk: after a picture could not be opened" })}
            </button>
            <button type="button" onClick={goOnWithout} className={BTN_SECONDARY}>
              {t({ message: "Go on with no picture", context: "fix desk: the picture step, going on without one" })}
            </button>
          </div>
          {picturePicker}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {capture ? (
              <button type="button" onClick={takeScreen} className={BTN_SECONDARY}>
                <Monitor className="size-4" aria-hidden="true" /> {t({ message: "Capture this screen", context: "guide feedback: capture the screen on a computer" })}
              </button>
            ) : (
              <button type="button" onClick={() => onAside("pill")} className={BTN_SECONDARY}>
                {t({ message: "Step aside to take one", context: "guide feedback: hide the panel so the member can take a phone screenshot" })}
              </button>
            )}
            <button type="button" onClick={() => picker.current?.click()} className={BTN_SECONDARY}>
              <ImagePlus className="size-4" aria-hidden="true" /> {t({ message: "Choose a picture", context: "guide feedback: pick a screenshot from the device" })}
            </button>
          </div>
          {!capture ? (
            <p className={HINT}>{t({ message: "Step aside, take a screenshot with your phone, tap the way back, then choose it from your photos.", context: "guide feedback: how a phone screenshot works" })}</p>
          ) : (
            <p className={HINT}>{t({ message: "Or paste a picture you copied, right here.", context: "fix desk: on a computer, under the picture buttons" })}</p>
          )}
          {picturePicker}
        </>
      )}
    </div>
  );

  // Where it goes, before the button, in plain words. The platform's name comes from where the relay is set to send
  // (the hub's address, server/routes/feedback.ts), never from this code, so a fork says its own.
  // With a picture attached in a village whose builders may see it (spec 2.2 and 5.3), neither line says the screenshot
  // stays: they say who may see it. Every other case keeps today's sentence word for word.
  const pictureSeen = pictureGoes && cfg?.buildersSeePicture === true;
  const whereItGoes = (
    <p className="border-t border-border pt-3 text-sm text-muted-foreground" data-where-it-goes="">
      {cfg?.relayOn
        ? pictureSeen
          ? t({ message: `Where this goes: ${village}'s team, and a copy of the words to the platform team at ${hub}, so a bug fixed once is fixed for every village. The people and tools the team fixes things with may see your screenshot, and it is never made public. Your name stays here.`, context: "fix desk: where it goes, shared, naming the hub, when the village's builders may see the picture" })
          : t({ message: `Where this goes: ${village}'s team, and a copy of the words to the platform team at ${hub}, so a bug fixed once is fixed for every village. Your name and your screenshot stay here.`, context: "guide feedback: where it goes, shared, naming the hub" })
        : pictureSeen
          ? t({ message: `Where this goes: ${village}'s team. The people and tools the team fixes things with may see your screenshot, and it is never made public. Your name stays here.`, context: "fix desk: where it goes, when the village's builders may see the picture" })
          : t({ message: `Where this goes: ${village}'s team, and nowhere else.`, context: "feedback page: where it goes" })}
    </p>
  );
  const honeypot = (
    // Honeypot: people never see it, bots cannot resist it.
    <input type="text" value={hp} onChange={(e) => setHp(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true" className="pointer-events-none absolute h-0 w-0 opacity-0" />
  );
  // A failure is a sentence beside the act it stopped, and Send stays to try again.
  const errorLine = error ? (
    <p role="alert" className="rounded-xl border border-destructive bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
      {error}
    </p>
  ) : null;
  const sendButton = (
    <button type="button" onClick={send} disabled={busy || detailShort || titleShort} aria-disabled={busy || detailShort || titleShort} className={`${BTN_PRIMARY} w-full`}>
      {busy ? <BreathingLoader decorative size={16} /> : null} {t({ message: `Send to ${village}'s team`, context: "guide feedback: the button" })}
    </button>
  );
  const titleField = (
    <>
      <label htmlFor="guide-feedback-title" className={`${LABEL} mb-1.5 block`}>
        {t({ message: "Title", context: "guide feedback: the title field" })}
      </label>
      <MicInput
        id="guide-feedback-title"
        value={shownTitle}
        onChange={(e) => {
          setTitleTouched(true);
          setTitle(e.target.value);
        }}
        maxLength={FEEDBACK_TITLE_MAX}
        className={`${FIELD} min-h-11 text-base`}
      />
    </>
  );
  const back = (to: FormStep) => (
    <button type="button" onClick={() => setStep(to)} className={BTN_SECONDARY}>
      {t({ message: "Back", context: "fix desk: back to the form's previous step" })}
    </button>
  );

  return (
    <div
      className="space-y-5"
      data-guide-feedback=""
      data-step={step}
      // A picture pasted inside the form, outside its text boxes, becomes the screenshot while there is none. The
      // root's own listener leaves pastes inside this panel alone (fixDeskPaste.ts), so the two never both take one.
      onPaste={(e) => {
        if (shot || editableTarget(e.target) || (step !== "picture" && step !== "form")) return;
        const f = imageIn(e.nativeEvent);
        if (!f) return;
        e.preventDefault();
        attach(f);
      }}
    >
      {aside === "pill" ? (
        // The one thing drawn while the member takes their screenshot: a way back, low on the screen. `visible`
        // shows it inside the panel the dialog has made invisible. The wrapper is what is fixed: `.jw-btn` sets
        // `position: relative` and beat a `fixed` on the button itself, which drew it over the page's heading
        // at 375 (fold QA round 1).
        <div data-feedback-back-bar="" className="visible pointer-events-none fixed inset-x-0 bottom-[max(calc(env(safe-area-inset-bottom,0px)+1rem),1rem)] z-[71] flex justify-center">
          <button
            ref={backFromShot}
            type="button"
            onClick={() => onAside(false)}
            data-feedback-back=""
            className="jw-btn pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-notice bg-card px-4 text-sm font-semibold text-card-foreground shadow-sm"
          >
            {t({ message: "Back to my feedback", context: "guide feedback: the button that brings the panel back after a screenshot" })}
          </button>
        </div>
      ) : null}
      {/* The guide, in its circle, asking. */}
      <div className="flex items-center gap-3">
        <Face look={face.look} url={face.url} size="lg" />
        <div className="min-w-0">
          <p className={EYEBROW}>{t({ message: "Fixes & features", context: "fix desk: the eyebrow over its panels" })}</p>
          <h2 className="font-display text-2xl leading-tight text-foreground">{t({ message: `Tell ${guide} what you found`, context: "guide feedback: the heading, with the guide's name" })}</h2>
          <p className={`${HINT} mt-0.5`}>{t({ message: `In your words, to ${village}'s team.`, context: "guide feedback: under the heading" })}</p>
        </div>
      </div>

      {/* 1. The picture. */}
      {step === "picture" ? (
        <>
          {onReports && signedIn ? (
            <button type="button" onClick={onReports} className="jw-btn flex min-h-11 w-full items-center justify-between rounded-xl border border-border bg-card px-4 text-left text-sm font-semibold text-card-foreground hover:bg-muted" data-your-reports-door="">
              {t({ message: "Your reports", context: "fix desk: the door to the person's own reports" })}
              <span className="text-xs font-normal text-muted-foreground">{t({ message: "Where each one stands", context: "fix desk: under the door to the person's own reports" })}</span>
            </button>
          ) : null}
          {pictureTile}
          {shotBroken ? null : (
          <button type="button" onClick={() => void leavePicture(signedIn ? "say" : "form")} className={`${BTN_PRIMARY} w-full`}>
            {shot ? t({ message: "Next", context: "fix desk: on to the next step of the form" }) : t({ message: "Go on with no picture", context: "fix desk: the picture step, going on without one" })}
          </button>
          )}
        </>
      ) : null}

      {/* 2. Say it. */}
      {step === "say" ? (
        <>
          <div>
            <label htmlFor="guide-feedback-detail" className={`${LABEL} mb-1.5 block`}>
              {t({ message: "What happened, or what do you wish it did?", context: "fix desk: the one question, before the guide's" })}
            </label>
            <VoiceArea value={detail} onValue={setDetail}>
              <textarea id="guide-feedback-detail" value={detail} onChange={(e) => setDetail(e.target.value)} rows={4} maxLength={FEEDBACK_DETAIL_MAX} className={`${FIELD} text-base`} />
            </VoiceArea>
            {/* Why Next waits, said only once they have typed something still too short (the live test of 1.4.47: it
                scolded before a word was typed). The live region is always there, so the line is read when it appears. */}
            <p role="status" className={detailShort && typed ? `${HINT} mt-2` : undefined}>
              {detailShort && typed ? t({ message: "Add a little more detail, at least ten characters, so somebody can act on it.", context: "feedback page: why Send waits" }) : null}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {back("picture")}
            <button type="button" onClick={understand} disabled={detailShort} aria-disabled={detailShort} className={`${BTN_PRIMARY} flex-1`}>
              {t({ message: "Next", context: "fix desk: on to the next step of the form" })}
            </button>
          </div>
        </>
      ) : null}

      {/* The guide reads it. Eight seconds at most (askGuide.ts), then the form goes on without it. */}
      {step === "thinking" ? (
        <div className="flex items-center gap-3" role="status" data-guide-thinking="">
          <BreathingLoader decorative size={20} />
          <p className={NOTE}>{t({ message: `${guide} is reading what you wrote.`, context: "fix desk: while the guide reads the words" })}</p>
        </div>
      ) : null}

      {/* 3. The guide's questions, each skippable. */}
      {step === "ask" ? (
        <>
          {questions.map((q, i) => (
            <div key={i}>
              <label htmlFor={`fix-desk-question-${i}`} className={`${LABEL} mb-1.5 block`}>
                {q}
              </label>
              <VoiceArea value={answers[i] ?? ""} onValue={(v) => setAnswers((a) => a.map((x, j) => (j === i ? v : x)))}>
                <textarea
                  id={`fix-desk-question-${i}`}
                  value={answers[i] ?? ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    setAnswers((a) => a.map((x, j) => (j === i ? v : x)));
                  }}
                  rows={2}
                  maxLength={FEEDBACK_DETAIL_MAX}
                  className={`${FIELD} text-base`}
                />
              </VoiceArea>
            </div>
          ))}
          <p className={HINT}>{t({ message: "Leave a question empty to skip it.", context: "fix desk: under the guide's questions" })}</p>
          <div className="flex flex-wrap gap-2">
            {back("say")}
            <button type="button" onClick={afterQuestions} className={`${BTN_PRIMARY} flex-1`}>
              {t({ message: "Next", context: "fix desk: on to the next step of the form" })}
            </button>
          </div>
        </>
      ) : null}

      {/* 4. The read-back. */}
      {step === "readback" && reply ? (
        <>
          <div className="rounded-xl border border-notice/50 bg-card p-4" data-guide-understood="">
            <div className="mb-3 flex items-center gap-2.5">
              <Face look={face.look} url={face.url} size="sm" />
              <p className={EYEBROW}>{t({ message: "Here is what I understood", context: "fix desk: the guide's read-back heading" })}</p>
            </div>
            <p className="mb-3 whitespace-pre-wrap text-sm text-card-foreground">{reply.understood}</p>
            {shotLine ? <ul className="mb-3 list-none p-0 text-sm text-card-foreground">{shotLine}</ul> : null}
            {titleField}
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t({ message: "What kind of feedback", context: "feedback page: the kind" })}>
              {kinds.map(({ k, label }) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                  className={`jw-btn inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-medium ${kind === k ? "border-notice bg-notice/10 text-notice" : "border-border bg-card text-muted-foreground hover:bg-muted"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <ContextList context={context} />
          {honeypot}
          {whereItGoes}
          {titleShort ? <p className={HINT}>{t({ message: "Give it a short title first, at least four characters.", context: "feedback page: why Send waits" })}</p> : null}
          {errorLine}
          <div className="flex flex-wrap gap-2">{back("say")}</div>
          {sendButton}
        </>
      ) : null}

      {/* Today's form: the fallback, whole. */}
      {step === "form" ? (
        <>
          {/* What kind. */}
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={t({ message: "What kind of feedback", context: "feedback page: the kind" })}>
            {kinds.map(({ k, label, icon }) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                data-on={kind === k}
                onClick={() => setKind(k)}
                className={`jw-btn jw-pick flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-center text-sm font-medium ${
                  kind === k ? "border-notice bg-notice/10 text-notice" : "border-border bg-card text-muted-foreground hover:bg-muted"
                }`}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>

          {/* In their words. */}
          <div>
            <label htmlFor="guide-feedback-detail" className={`${LABEL} mb-1.5 block`}>
              {detailLabel}
            </label>
            <VoiceArea
              value={detail}
              onValue={setDetail}
              talk={{
                label: t({ message: "The details", context: "voice field label: feedback detail" }),
                purpose: t({ message: "For a bug: what you did, what you expected and what happened. For an idea: how it would work and who it serves. For how something felt: what you noticed, and how it felt.", context: "voice field purpose: feedback detail, three kinds" }),
              }}
            >
              <textarea id="guide-feedback-detail" value={detail} onChange={(e) => setDetail(e.target.value)} rows={4} maxLength={FEEDBACK_DETAIL_MAX} className={`${FIELD} text-base`} />
            </VoiceArea>
          </div>

          {/* A screenshot, if they want one. */}
          {pictureTile}

          {/* What the guide heard, once there is something to hear. */}
          {!detailShort ? (
            <div className="rounded-xl border border-notice/50 bg-card p-4" data-guide-heard="">
              <div className="mb-3 flex items-center gap-2.5">
                <Face look={face.look} url={face.url} size="sm" />
                <p className={EYEBROW}>{t({ message: `What ${guide} heard`, context: "guide feedback: the read-back's heading, with the guide's name" })}</p>
              </div>
              <ul className="mb-3 list-none space-y-1 p-0 text-sm text-card-foreground">
                <li>{heardLine}</li>
                {shotLine}
              </ul>
              {titleField}
              <p className={`${HINT} mt-1.5`}>
                {titleTouched
                  ? t({ message: "Passed on in your words. The team decides what happens next.", context: "guide feedback: what the guide does with it" })
                  : t({ message: "Suggested from your first line. Change it if you like.", context: "guide feedback: under the suggested title" })}
              </p>
            </div>
          ) : null}

          <ContextList context={context} />
          {honeypot}
          {whereItGoes}
          {detailShort ? (
            <p className={HINT}>{t({ message: "Add a little more detail, at least ten characters, so somebody can act on it.", context: "feedback page: why Send waits" })}</p>
          ) : titleShort ? (
            <p className={HINT}>{t({ message: "Give it a short title first, at least four characters.", context: "feedback page: why Send waits" })}</p>
          ) : null}
          {errorLine}
          {sendButton}
        </>
      ) : null}
    </div>
  );
}
