/**
 * THE ENTRANCE TO THE PORTAL (the lead, 24 Nov 2026): "a beautiful entrance to entering the portal
 * of the game". One calm screen in front of the roles, the game and the village's inner life,
 * shown to a visitor who is not signed in and has not entered on this device. The contract and the
 * lists of what it stands in front of are shared/entrance.ts; components/EntranceGate.tsx decides
 * when it shows.
 *
 * Name and email are asked for; a WhatsApp number and a website or social link are offered. Then, on
 * a step of its own, one question with two buttons: "Do you want us to email you updates, and news of
 * opportunities?" Yes, No, or leaving without answering are all kept as they are, and only a
 * yes ever reaches a list (the lead, 24 Nov 2026: two buttons, no box to tick). The question and its
 * yes name email in so many words (the lead, 10 Dec 2026): the visitor profile reads the answer back
 * as "Updates and opportunities by email", and a QA visitor who pressed Yes here to go on did not
 * recognise that as having asked for email.
 *
 * TWO DOORS (the lead, 24 Nov 2026, "a short look, then the code"): the form, or "Continue with
 * Google", which proves the address on the spot. While the village can send email, the form's
 * address gets a 6-digit code; the visitor goes in at once and is told so plainly, and the code is
 * asked for after a short look (components/EntranceGate.tsx, pages/EntranceCode.tsx). The email
 * field suggests a likely typo (`gmial.com`); a throwaway inbox and a domain that takes no mail are
 * refused by the server with a sentence. The human check is Cloudflare Turnstile while the village has it set
 * up, and otherwise a field no person sees plus the time the form was on screen. After the answer the
 * page reloads onto the page the visitor first asked for (`next`; `/roles` lands on `/roles`), so every read on it starts again with the entry.
 *
 * "What draws you here?" is optional and offers five plain answers (shared/entrance.ts, `INTERESTS`);
 * nothing ranks or sorts a visitor by it.
 *
 * THE PRIVACY LINE IS FOR LEGAL REVIEW (Costa Rica, Law 8968: informed consent, a stated purpose, a
 * way to ask for deletion). The words the visitor saw are posted with the form and kept beside the
 * entry, so the record shows what each person agreed to.
 */
import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from "react";
import { ArrowRight, DoorOpen, Mail } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import Layout from "@/components/Layout";
import { useVillageName } from "@/hooks/useVillageName";
import { useVillageLinks } from "@/lib/gameApi";
import EntranceBackdrop, { GLASS, GLASS_PANEL, HERO, ON_VIDEO, VIDEO_WORLD, useReducedMotion } from "@/components/EntranceBackdrop";
import type { EntranceBackdrop as EntranceBackdropValue } from "@shared/entrance";
import { BTN_PRIMARY, BTN_SECONDARY, CARD_FEATURED, EYEBROW, FIELD, H1, HINT, LABEL, LEDE, LINK, STATEMENT, WORLD } from "@/components/journey/look";
import GoogleSignInButton from "@/components/auth/GoogleSignInButton";
import { crowdpoolIsOn, INTERESTS, OPENED_ROLE_META, portalDestination, safeNext, type EntranceProblem, type Interest, type UpdatesAnswer } from "@shared/entrance";
import { firstDrawDone } from "@/lib/afterFirstView";
import { useModule } from "@/modules/ModuleProvider";

/**
 * The film behind the entrance, for the code step (EntranceCode.tsx), handed over as a value of this file's own: the
 * build then keeps the film in this file, where a file for it alone was one more request for every first visitor.
 */
export const FILM = { Backdrop: EntranceBackdrop, GLASS, VIDEO_WORLD };

declare global {
  interface Window {
    turnstile?: {
      render(el: HTMLElement, opts: { sitekey: string; callback: (token: string) => void; "expired-callback"?: () => void; "error-callback"?: () => void; theme?: string; language?: string }): string;
      reset(id?: string): void;
      remove(id?: string): void;
    };
  }
}

/**
 * The role whose own address this visitor opened, by the name the server wrote into the page (server/routes/roleShare.ts),
 * or "" on every other page. The tag names its address too, so a visitor who moves on from it is not told of it again.
 */
export function openedRole(doc: Document = document, at: string = window.location.pathname): string {
  const tag = doc.querySelector<HTMLMetaElement>(`meta[name="${OPENED_ROLE_META}"]`);
  return tag?.dataset.at === at ? tag.content.trim() : "";
}

/**
 * "COME IN" IS ALWAYS ON A PHONE'S FIRST SCREEN (23 Dec 2026). Over the village's film the welcome can be taller than a
 * phone's screen between its bars: Spanish, a long village name, the line about the public site, the role whose link was
 * opened. So on a short phone the door keeps the foot of the screen, just above the tab bar, on a band of the shade's
 * own colour, and the words pass under it; the ring, which is only a drawing, makes room. A taller screen is as it was.
 *
 * Here and not in index.css: that sheet is every page's first download, and only the entrance needs this.
 */
const SHORT_PHONE = `@media (max-width: 767px) and (max-height: 740px) {
  .entrance-hero { padding-bottom: var(--tabbar-h) }
  .entrance-ring { display: none }
  .entrance-come-in { position: sticky; bottom: var(--tabbar-h); margin: 0 -1rem; padding: 1.5rem 1rem 1rem; background: linear-gradient(to top, #0a1614 70%, #0a161400) }
}`; // theme-ok: the shade over the village's own film, as HERO's

type MicField = typeof import("@/components/form/MicInput").default;

/**
 * THE NAME FIELD, AND ITS VOICE BUTTON A MOMENT LATER. The entrance is the first thing a first visitor
 * sees, and the standard one-line field (components/form/MicInput.tsx) shares a file with the long
 * box and everything that box reaches. So the page draws a plain field at once, and the standard field
 * takes its place after the first view (lib/afterFirstView.ts): the same props, the same look, the same
 * height. A field somebody is typing in is never swapped under them: it changes when they leave it.
 */
function NameField(props: InputHTMLAttributes<HTMLInputElement>) {
  const [Mic, setMic] = useState<MicField | null>(null);
  const plain = useRef<HTMLInputElement | null>(null);
  const waiting = useRef<MicField | null>(null);
  useEffect(() => {
    let live = true;
    void firstDrawDone()
      .then(() => import("@/components/form/MicInput"))
      .then((m) => {
        if (!live) return;
        if (plain.current && document.activeElement === plain.current) waiting.current = m.default;
        else setMic(() => m.default);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (Mic) return <Mic {...props} />;
  return (
    // textbox-ok: stands in for MicInput until the first view is drawn, then MicInput takes its place
    <input
      ref={plain}
      {...props}
      onBlur={(e) => {
        props.onBlur?.(e);
        const arrived = waiting.current;
        if (arrived) setMic(() => arrived);
      }}
    />
  );
}

const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SRC}"]`);
  return new Promise((resolve, reject) => {
    const s = existing ?? document.createElement("script");
    s.addEventListener("load", () => resolve());
    s.addEventListener("error", () => reject(new Error("turnstile")));
    if (!existing) {
      s.src = TURNSTILE_SRC;
      s.async = true;
      document.head.appendChild(s);
    }
  });
}

/**
 * WHEN THE HUMAN CHECK IS FETCHED (page speed, 18 Dec 2026). The check is Cloudflare's script, a frame and a challenge:
 * about a megabyte and a half and a second of a phone's one thread, and it used to start with the page, in front of a
 * visitor still reading the welcome a screen above the form. It starts now at the visitor's first touch, key or focus,
 * or when the form is near the screen and the first view is drawn (lib/afterFirstView.ts), whichever is first. The
 * check takes a moment to settle and a person takes longer than that to type a name and an address, so it is ready
 * before Enter. With no IntersectionObserver it starts at once, as it did.
 */
const CHECK_WAKE_EVENTS = ["pointerdown", "keydown", "focusin", "touchstart", "click"] as const; // click: a screen reader's press can come as that alone
/** How far below the screen the form may be when the check starts: about a screen, so a scroll never outruns it. */
const CHECK_NEAR_MARGIN = "100% 0px";

export function whenCheckNeeded(el: Element, start: () => void, win: Window & { IntersectionObserver?: typeof IntersectionObserver } = window, drawn: () => Promise<void> = firstDrawDone): () => void {
  let done = false;
  let seen: IntersectionObserver | null = null;
  const stop = () => {
    for (const e of CHECK_WAKE_EVENTS) win.removeEventListener(e, go, true);
    seen?.disconnect();
  };
  function go() {
    if (done) return;
    done = true;
    stop();
    start();
  }
  const Observer = win.IntersectionObserver;
  if (typeof Observer !== "function") {
    go();
    return stop;
  }
  for (const e of CHECK_WAKE_EVENTS) win.addEventListener(e, go, { capture: true, passive: true });
  const watching = new Observer((entries) => {
    if (entries.some((x) => x.isIntersecting)) void drawn().then(go);
  }, { rootMargin: CHECK_NEAR_MARGIN });
  seen = watching;
  watching.observe(el);
  return () => {
    done = true;
    stop();
  };
}

/** The Turnstile widget, rendered once the script arrives. Answers its token through `onToken`. */
function HumanCheck({ siteKey, onToken, locale }: { siteKey: string; onToken: (token: string) => void; locale: string }) {
  const { t } = useLingui();
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    return whenCheckNeeded(box.current, () => setWanted(true));
  }, []);
  useEffect(() => {
    if (!wanted) return;
    let id: string | undefined;
    let live = true;
    loadTurnstile()
      .then(() => {
        if (!live || !box.current || !window.turnstile) return;
        id = window.turnstile.render(box.current, {
          sitekey: siteKey,
          callback: onToken,
          "expired-callback": () => onToken(""),
          "error-callback": () => setFailed(true),
          theme: "auto",
          language: locale,
        });
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [wanted, siteKey, onToken, locale]);
  return (
    <div className="flex flex-col gap-2">
      <div ref={box} className="min-h-16" />
      {failed && (
        <p role="alert" className={HINT}>
          {t({ message: "The check that you are a person did not load. Reload the page to try again.", context: "portal entrance: the human check failed to load" })}
        </p>
      )}
    </div>
  );
}

export default function Entrance({ next, siteKey, privacyContact = "", codes = false, backdrop = null }: { next: string; siteKey: string | null; privacyContact?: string; codes?: boolean; backdrop?: EntranceBackdropValue | null }) {
  const { t, i18n } = useLingui();
  const village = useVillageName();
  const { contactEmail, siteUrl } = useVillageLinks();
  /** Who to write to about what is kept: the village's own privacy contact, else its contact address. */
  const contact = privacyContact.trim() || contactEmail;
  const ids = useId();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [link, setLink] = useState("");
  /** Where to go once in: set when the entry is kept, which opens the keep-in-touch step. */
  const [goTo, setGoTo] = useState<string | null>(null);
  /** The address a code went to, when one did. */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [interest, setInterest] = useState<Interest | null>(null);
  // With crowdpooling on, a living-here reason leads to it once inside (MEMBER-9, Q25). `/api/modules` is open
  // before the Portal, so this knows; off, or unknown, every destination is what it was.
  const crowdpoolOn = crowdpoolIsOn(useModule("crowdpool"));
  const [website, setWebsite] = useState("");
  const [token, setToken] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ field: EntranceProblem | null; message: string } | null>(null);
  const shownAt = useRef(Date.now());
  const privacy = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const fieldId = (f: string) => `${ids}-${f}`;
  /** "Did you mean": looked up once an address has been typed. It says nothing when it cannot be fetched, or when the address has changed since. */
  const suggest = (field: HTMLInputElement) => {
    const typed = field.value.trim();
    if (!typed) return;
    void import("@shared/emailCheck").then(
      ({ suggestEmail }) => field.value.trim() === typed && setSuggestion(suggestEmail(typed)),
      () => undefined,
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (siteKey && !token) {
      setError({ field: null, message: t({ message: "Finish the check that you are a person first.", context: "portal entrance: the human check is not done yet" }) });
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/entrance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          whatsapp,
          link,
          interest,
          next,
          locale: i18n.locale,
          turnstileToken: token,
          website,
          shownAt: shownAt.current,
          consentWords: Array.from(privacy.current?.querySelectorAll("p, li") ?? []).map((p) => p.textContent ?? "").join("\n\n"),
        }),
      });
      const body = (await res.json().catch(() => null)) as { next?: string | null; field?: EntranceProblem; message?: string; code?: { sentTo: string } | null } | null;
      if (!res.ok) {
        setError({ field: body?.field ?? null, message: body?.message ?? t({ message: "That did not go through. Try again in a moment.", context: "portal entrance: a generic failure" }) });
        if (siteKey && window.turnstile) window.turnstile.reset();
        setToken("");
        return;
      }
      // The entry is kept and the cookie set; the keep-in-touch question is the next step.
      setSentTo(body?.code?.sentTo ?? null);
      setGoTo(portalDestination(safeNext(body?.next) ?? safeNext(next) ?? "/", interest, crowdpoolOn));
    } catch {
      setError({ field: null, message: t({ message: "That did not go through. Check your connection and try again.", context: "portal entrance: the network failed" }) });
    } finally {
      setSending(false);
    }
  };

  const interestWords: Record<Interest, string> = {
    seeder: t({ message: 'Becoming a "Founding Seeder"', context: "portal entrance: what draws you, a founding seeder" }),
    home: t({ message: "A home here", context: "portal entrance: what draws you, a home" }),
    visit: t({ message: "Visiting", context: "portal entrance: what draws you, a visit" }),
    role: t({ message: "A role on our team", context: "portal entrance: what draws you, a role" }),
    curious: t({ message: "Just curious", context: "portal entrance: what draws you, curiosity" }),
  };

  const siteHost = hostOf(siteUrl);
  const role = openedRole();
  const reduceMotion = useReducedMotion();
  /** "Come in": down to the glass card, the first field ready to type in. */
  const comeIn = (e: React.MouseEvent) => {
    e.preventDefault();
    const field = document.getElementById(fieldId("name")) as HTMLInputElement | null;
    field?.closest("[data-entrance]")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    field?.focus({ preventScroll: true });
  };

  /** The welcome: on the card, or on the video's first screen when the village set a video. */
  const intro = (onVideo: boolean) => (
    <header className={onVideo ? "flex flex-col gap-3 sm:gap-4" : "flex flex-col gap-4"}>
      <span className={onVideo ? ON_VIDEO.ring : "inline-flex size-12 items-center justify-center rounded-full border-2 border-notice text-notice"} aria-hidden="true">
        <DoorOpen className="size-6" />
      </span>
      <p className={onVideo ? ON_VIDEO.eyebrow : EYEBROW}>{t({ message: "The portal", context: "portal entrance: eyebrow" })}</p>
      <h1 className={onVideo ? ON_VIDEO.h1 : H1}>{t({ message: `Welcome to ${village}`, context: "portal entrance: heading, with the village's name" })}</h1>
      {role && (
        <p className={`${onVideo ? "text-lg text-white" : "text-lg text-foreground"} font-semibold leading-snug`} data-opened-role="">
          {t({ message: `${role} is just inside.`, context: "portal entrance: the visitor opened the link of one role, naming the role" })}
        </p>
      )}
      <p className={onVideo ? ON_VIDEO.lede : LEDE}>
        {t({
          message: 'Just inside are the village\'s roles, its "game" and the work of building it together. We share a lot about who we are and how we co-create, so we\'d like to know a bit about you too!',
          context: "portal entrance: what is inside, and what is asked",
        })}
      </p>
      {siteHost && (
        <p className={onVideo ? ON_VIDEO.hint : HINT}>
          {t({ message: "To know more about us, visit", context: "portal entrance: before the link to the village's public site" })}{" "}
          <a href={siteUrl} className={onVideo ? ON_VIDEO.link : LINK}>
            {siteHost}
          </a>
          .{" "}
          {t({ message: "This is our game, where we co-create the village.", context: "portal entrance: what this site is, after the link to the public site" })}
        </p>
      )}
    </header>
  );


  if (goTo) return <KeepInTouch village={village} goTo={goTo} sentTo={sentTo} />;

  const invalid = (f: EntranceProblem) => (error?.field === f ? { "aria-invalid": true, "aria-describedby": `${ids}-error` } : {});
  const signIn = `/login?next=${encodeURIComponent(next)}`;

  return (
    <Layout headerScrollsOnPhone atTheDoor>
      <div className={backdrop ? `${WORLD} ${VIDEO_WORLD}` : WORLD}>
        {backdrop && <style>{SHORT_PHONE}</style>}
        {backdrop && <EntranceBackdrop backdrop={backdrop} />}
        {backdrop && (
          <div className={HERO} data-entrance-hero="">
            <div className="container flex max-w-2xl flex-col gap-4 sm:gap-6">
              {intro(true)}
              <div className="entrance-come-in">
                <a href={`#${fieldId("name")}`} onClick={comeIn} className={`${BTN_PRIMARY} text-base`} data-entrance-come-in="">
                  {t({ message: "Come in", context: "portal entrance: the first screen's door down to the form, over the village's video" })}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        )}
        <section className={backdrop ? `container flex max-w-2xl flex-col gap-8 py-12 sm:py-16 ${GLASS}` : "container flex max-w-2xl flex-col gap-8 py-12 sm:py-20"} data-entrance="">
          {!backdrop && intro(false)}

          <form onSubmit={submit} noValidate className={`${backdrop ? GLASS_PANEL : CARD_FEATURED} flex flex-col gap-6`} aria-labelledby={`${ids}-form-heading`}>
            <h2 id={`${ids}-form-heading`} className="sr-only">
              {t({ message: "Enter the portal", context: "portal entrance: the form's name for screen readers" })}
            </h2>
            {error && (
              <p id={`${ids}-error`} ref={errorRef} tabIndex={-1} role="alert" className="rounded-xl border border-destructive/60 bg-muted p-4 text-sm text-foreground outline-none">
                {error.message}
              </p>
            )}

            <div className="flex flex-col gap-2">
              <label htmlFor={fieldId("name")} className={LABEL}>
                {t({ message: "Name or Nickname", context: "portal entrance: name field" })}
              </label>
              <NameField id={fieldId("name")} name="name" autoComplete="name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={`${FIELD} min-h-11`} {...invalid("name")} />
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor={fieldId("email")} className={LABEL}>
                {t({ message: "Your email", context: "portal entrance: email field" })}
              </label>
              <input id={fieldId("email")} name="email" type="email" autoComplete="email" inputMode="email" required maxLength={320} value={email} onChange={(e) => { setEmail(e.target.value); setSuggestion(null); }} onBlur={(e) => suggest(e.currentTarget)} className={`${FIELD} min-h-11`} {...invalid("email")} />
              {suggestion && (
                <p className={HINT}>
                  {t({ message: "Did you mean", context: "portal entrance: before a suggested email address" })}{" "}
                  <button type="button" className={LINK} onClick={() => { setEmail(suggestion); setSuggestion(null); }}>
                    {suggestion}
                  </button>
                  ?
                </p>
              )}
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-2">
                <label htmlFor={fieldId("whatsapp")} className={LABEL}>
                  {t({ message: "WhatsApp number", context: "portal entrance: optional WhatsApp field" })}{" "}
                  <span className="font-normal text-muted-foreground">{t({ message: "(optional)", context: "portal entrance: marks a field as optional" })}</span>
                </label>
                <input id={fieldId("whatsapp")} name="whatsapp" type="tel" autoComplete="tel" inputMode="tel" maxLength={40} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} className={`${FIELD} min-h-11`} {...invalid("whatsapp")} />
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <label htmlFor={fieldId("link")} className={LABEL}>
                  {t({ message: "Website or social link", context: "portal entrance: optional link field" })}{" "}
                  <span className="font-normal text-muted-foreground">{t({ message: "(optional)", context: "portal entrance: marks a field as optional" })}</span>
                </label>
                <input id={fieldId("link")} name="link" autoComplete="url" inputMode="url" maxLength={500} value={link} onChange={(e) => setLink(e.target.value)} className={`${FIELD} min-h-11`} {...invalid("link")} />
              </div>
            </div>

            <fieldset className="flex flex-col gap-3">
              <legend className={`${LABEL} mb-3`}>
                {t({ message: "What draws you here?", context: "portal entrance: the optional interest question" })}{" "}
                <span className="font-normal text-muted-foreground">{t({ message: "(optional)", context: "portal entrance: marks a field as optional" })}</span>
              </legend>
              <div className="flex flex-wrap gap-2">
                {INTERESTS.map((k) => (
                  <label
                    key={k}
                    className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 py-2 text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring ${interest === k ? "border-notice bg-notice text-background" : "border-border bg-muted text-foreground hover:border-notice"}`}
                  >
                    <input type="radio" name="interest" value={k} checked={interest === k} onChange={() => setInterest(k)} className="sr-only" />
                    {interestWords[k]}
                  </label>
                ))}
              </div>
            </fieldset>

            {/* A field no person sees or fills: the fallback check's half (shared/entrance.ts). */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
              <label htmlFor={fieldId("website")}>{t({ message: "Leave this empty", context: "portal entrance: a hidden field only bots fill" })}</label>
              <input id={fieldId("website")} name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>

            {siteKey && <HumanCheck siteKey={siteKey} onToken={setToken} locale={i18n.locale} />}

            {/* The lead's own words (24 Nov 2026), as a list since 25 Nov at the lead's ask. For legal review (Law 8968). */}
            <div ref={privacy} className={`${HINT} flex flex-col gap-2`} data-privacy="">
              <p>{t({ message: "Hi friend:", context: "portal entrance: the privacy list, its greeting" })}</p>
              <ul className="flex list-disc flex-col gap-1 pl-5">
                <li>{t({ message: "We keep what you type here, so it's saved for you.", context: "portal entrance: the privacy list, what you type" })}</li>
                <li>
                  {t({
                    message: `We note which pages you open while you explore, so we know who is visiting ${village} and can follow up with you.`,
                    context: "portal entrance: the privacy list, the pages opened, with the village's name",
                  })}
                </li>
                {codes && (
                  <li>
                    {t({
                      message: "We email you a code to confirm your address, which you need to do if you want to go further in the process and stay in touch.",
                      context: "portal entrance: the privacy list, the code by email, shown only while the village sends codes",
                    })}
                  </li>
                )}
                <li>{t({ message: "If you say yes to updates on the next step, we also add you to our email list, kept with an email service.", context: "portal entrance: the privacy list, the email list" })}</li>
                <li>{t({ message: "We never sell any of it.", context: "portal entrance: the privacy list, never sold" })}</li>
                <li>
                  {contact
                    ? t({ message: `To see it or have it deleted, write to ${contact}.`, context: "portal entrance: the privacy line, how to see or delete it, with the village's privacy contact" })
                    : t({ message: "To see it or have it deleted, ask anyone at the village.", context: "portal entrance: the privacy line, how to see or delete it, when the village has no contact address" })}
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <button type="submit" className={`${BTN_PRIMARY} text-base`} disabled={sending} aria-busy={sending}>
                {sending ? t({ message: "Opening the way", context: "portal entrance: the button while sending" }) : t({ message: "Enter", context: "portal entrance: the main button" })}
                <ArrowRight className="size-5" aria-hidden="true" />
              </button>
              <a href={signIn} className={BTN_SECONDARY}>
                {t({ message: "I have an account: sign in", context: "portal entrance: the second act, for members" })}
              </a>
            </div>
            <p className={HINT}>
              {t({ message: "Been here before?", context: "portal entrance: before the returning visitor's link" })}{" "}
              <a href={`/visitor/sign-in?next=${encodeURIComponent(next)}`} className={LINK} data-visitor-return="">
                {t({ message: "Sign back in with a code", context: "portal entrance: a returning visitor signs in by email code" })}
              </a>
            </p>
            <GoogleSignInButton next={next} portal />
          </form>

        </section>
      </div>
    </Layout>
  );
}

/** The site's host for the visible link text (`amora.example`), or "" when the village has no site. */
function hostOf(url: string): string {
  try {
    return url ? new URL(url).host.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
}

/**
 * The keep-in-touch step: one question, two buttons, after the entry is kept. Either answer is
 * stored with the words shown, and either one opens the way on to the page first asked for.
 */
export function KeepInTouch({ village, goTo, sentTo = null }: { village: string; goTo: string; sentTo?: string | null }) {
  const { t } = useLingui();
  const ids = useId();
  const question = useRef<HTMLHeadingElement>(null);
  const [sending, setSending] = useState<UpdatesAnswer | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // The step replaces the form in place; start it at the top, where its question is.
    window.scrollTo({ top: 0 });
    question.current?.focus({ preventScroll: true });
  }, []);

  const answer = async (a: UpdatesAnswer) => {
    if (sending) return;
    setSending(a);
    setFailed(false);
    try {
      const res = await fetch("/api/entrance/updates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer: a, words: question.current?.textContent ?? "" }),
      });
      if (!res.ok) {
        setFailed(true);
        return;
      }
      // A full load, so every read on the next page starts again with the entry in hand.
      window.location.assign(goTo);
    } catch {
      setFailed(true);
    } finally {
      setSending(null);
    }
  };

  return (
    <Layout atTheDoor>
      <div className={WORLD}>
        <section className="container flex max-w-2xl flex-col gap-8 py-12 sm:py-20" data-entrance-updates="">
          <section className={`${CARD_FEATURED} flex flex-col gap-6`} aria-labelledby={`${ids}-q`}>
            <span className="inline-flex size-12 items-center justify-center rounded-full border-2 border-notice text-notice" aria-hidden="true">
              <Mail className="size-6" />
            </span>
            {sentTo && (
              <p className={LEDE} data-code-sent="">
                {t({
                  message: `We have sent a 6-digit code to ${sentTo}. Have a look around. You will need the code to keep exploring.`,
                  context: "portal entrance: told up front that a code was emailed, before the keep-in-touch question",
                })}
              </p>
            )}
            <h1 id={`${ids}-q`} ref={question} tabIndex={-1} className={`${STATEMENT} outline-none`}>
              {t({ message: `Do you want us to email you updates, and news of opportunities from ${village}?`, context: "portal entrance: the keep-in-touch question, its own step after entering" })}
            </h1>
            {failed && (
              <p role="alert" className="rounded-xl border border-destructive/60 bg-muted p-4 text-sm text-foreground">
                {t({ message: "That did not go through. Try again in a moment.", context: "portal entrance: a generic failure" })}
              </p>
            )}
            <div className="flex flex-col gap-3 sm:flex-row">
              <button type="button" className={`${BTN_PRIMARY} text-base`} disabled={!!sending} aria-busy={sending === "yes"} onClick={() => void answer("yes")} data-answer="yes">
                {t({ message: "Yes, email me", context: "portal entrance: the keep-in-touch answer yes, naming email" })}
              </button>
              <button type="button" className={`${BTN_SECONDARY} text-base`} disabled={!!sending} aria-busy={sending === "no"} onClick={() => void answer("no")} data-answer="no">
                {t({ message: "No", context: "portal entrance: the keep-in-touch answer no" })}
              </button>
            </div>
          </section>
        </section>
      </div>
    </Layout>
  );
}
