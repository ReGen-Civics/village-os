/**
 * ASK TO JOIN.
 *
 * Rye's ruling, 2026-09-09: somebody without an invitation "can look around at
 * everything but the sign in process is gated by them making a request for
 * membership that then sits in admin for a team to then talk to these people,
 * they're directed to the community calls/events page to get to know the
 * community more."
 *
 * The request lands in the admin submissions queue as `membership-request`,
 * beside everything else a stranger sends, where whoever works the queue can
 * write back. Sending it makes no account and grants nothing, and the page says
 * where to go next rather than leaving somebody at a thank-you with nowhere to
 * stand.
 *
 * The honeypot is `hp`, the house pattern. ReserveHome.tsx says why the name
 * matters.
 *
 * A REQUEST FROM SOMEBODY SIGNED IN NAMES THEIR ACCOUNT. This page sent no
 * token, and `authedUser` reads `Authorization: Bearer` alone, so a guest who
 * asked while signed in left a row naming nobody: the desk could not find the
 * account and the bell could not tell them the answer. It now sends the token
 * when there is one, the way LoveLetter.tsx does, and the row carries their
 * `userId`. A stranger sends no header and is stored exactly as before.
 *
 * Naming the account does not make accepting the request an admission. Only an
 * accepted Love Letter signing, enough vouches, or a steward's super vouch
 * writes membership (server/index.ts, server/routes/vouches.ts), and the
 * signing is the member's own half by the ruling in server/lib/vouches.ts.
 * Whether a yes to a request should admit an account is a governance question,
 * and it is left for a ruling.
 */
import { useEffect, useRef, useState } from "react";
import { ArrowRight, CalendarDays } from "lucide-react";

import Layout from "@/components/Layout";
import { BTN_PRIMARY, H1, LINK, WORLD } from "@/components/journey/look";
import PathConsentBox, { FORM_CONSENT_FIELD } from "@/components/comms/PathConsentBox";
import { useVillageName } from "@/hooks/useVillageName";
import { authToken } from "@/lib/gameApi";
import { useLingui, Trans } from "@lingui/react/macro";
import VoiceArea from "@/components/voice/VoiceArea";
import Sprout from "@/components/motion/Sprout";
import { useModuleOn } from "@/modules/ModuleProvider";
import MicInput from "@/components/form/MicInput";

const FIELD =
  "w-full rounded-lg border border-border bg-background px-4 py-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function RequestMembership() {
  const villageName = useVillageName();
  const { t } = useLingui();
  // The calls doors open only while the calendar does (whole-app QA, 25 Nov 2026): events ships off.
  const eventsOn = useModuleOn("events");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [why, setWhy] = useState("");
  const [heardFrom, setHeardFrom] = useState("");
  const [hp, setHp] = useState("");
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  // The thank-you replaces the form, so the button that sent it is gone and
  // focus would fall to <body>. A live region mounted with its words already
  // in it is not reliably read either. Focus goes to the thanks instead.
  const thanks = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (sent) thanks.current?.focus();
  }, [sent]);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setError("");
    try {
      const token = authToken();
      const res = await fetch("/api/forms/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          type: "membership-request",
          hp,
          data: { name: name.trim(), email: email.trim(), why: why.trim(), heardFrom: heardFrom.trim(), [FORM_CONSENT_FIELD]: consent },
        }),
      });
      if (res.status === 429) {
        setError(t({ message: "Too many requests from this connection. Wait a few minutes and try again.", context: "request to join form, error when rate limited" }));
        return;
      }
      if (!res.ok) {
        setError(t({ message: "That did not send. Try again in a moment.", context: "request to join form, error when the send failed" }));
        return;
      }
      setSent(true);
    } catch {
      setError(t({ message: "That did not send. Check your connection and try again.", context: "request to join form, error when offline" }));
    } finally {
      setSending(false);
    }
  };

  const firstName = name.trim().split(/\s+/)[0] ?? "";

  return (
    <Layout>
      {/* The night world (public launch QA, 24 Nov 2026): the sheet's look, same words. */}
      <div className={`${WORLD} py-16`}>
        <div className="container max-w-2xl">
          {sent ? (
            <section aria-live="polite" className="rounded-2xl border border-border bg-card p-8 shadow-sm">
              <Sprout size={64} className="text-open" />
              <h1 ref={thanks} tabIndex={-1} className="mt-4 font-display text-3xl font-bold text-card-foreground outline-none">
                <Trans context="RequestMembership, h1">Thank you{firstName ? `, ${firstName}` : ""}.
              </Trans></h1>
              <p className="mt-3 text-muted-foreground">
                <Trans context="RequestMembership, p">Your request is with the people who look after joining {villageName}. Someone will write to you at{" "}
                <span className="font-medium text-card-foreground break-words">{email.trim()}</span>.
              </Trans></p>
              {eventsOn && (
              <>
              <p className="mt-3 text-muted-foreground">
                <Trans context="RequestMembership, p">The best way to get to know the village while you wait is to come along to a community call or an event.
              </Trans></p>
              <a
                href="/events"
                className={`mt-6 ${BTN_PRIMARY} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
              >
                <Trans context="RequestMembership, a"><CalendarDays className="h-5 w-5" aria-hidden="true" />
                See calls and events
              </Trans></a>
              </>
              )}
            </section>
          ) : (
            <>
              <div className="mb-8">
                <h1 className={H1}><Trans context="RequestMembership, h1">Ask to join {villageName}</Trans></h1>
                <p className="mt-3 text-muted-foreground">
                  <Trans context="RequestMembership, p">Everybody here arrives because somebody already in the village knows them. If nobody has invited you
                  yet, tell us a little about yourself and someone will be in touch.
                </Trans></p>
                <p className="mt-3 text-muted-foreground">
                  <Trans context="RequestMembership, p">Already have an invitation link? Open it, and it takes you straight to making your account.
                </Trans></p>
              </div>

              <form onSubmit={submit} className="space-y-6 rounded-2xl border border-border bg-card p-8 shadow-sm">
                {error && (
                  <p role="alert" className="rounded-lg border border-border bg-muted p-4 text-sm text-foreground">
                    {error}
                  </p>
                )}
                <div>
                  <label htmlFor="request-name" className="mb-2 block text-sm font-semibold text-card-foreground">
                    <Trans context="RequestMembership, label">Name
                  </Trans></label>
                  <MicInput
                    id="request-name"
                    name="name"
                    autoComplete="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={FIELD}
                  />
                </div>
                <div>
                  <label htmlFor="request-email" className="mb-2 block text-sm font-semibold text-card-foreground">
                    <Trans context="RequestMembership, label">Email
                  </Trans></label>
                  <input
                    id="request-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={FIELD}
                  />
                </div>
                <div>
                  <label htmlFor="request-why" className="mb-2 block text-sm font-semibold text-card-foreground">
                    <Trans context="RequestMembership, label">What draws you to {villageName}?
                  </Trans></label>
                  <VoiceArea
                    value={why}
                    onValue={setWhy}
                    talk={{
                      label: t({ message: "What draws you here", context: "voice field label: join request" }),
                      purpose: t({ message: "Why you want to join the village and what you hope to bring and find here.", context: "voice field purpose: join request" }),
                    }}
                  >
                  <textarea
                    id="request-why"
                    name="why"
                    required
                    rows={5}
                    value={why}
                    onChange={(e) => setWhy(e.target.value)}
                    className={FIELD}
                  />
                  </VoiceArea>
                </div>
                <div>
                  <label htmlFor="request-heard" className="mb-2 block text-sm font-semibold text-card-foreground">
                    <Trans context="RequestMembership, label">How did you hear about us? <span className="font-normal text-muted-foreground">(optional)</span></Trans>
                  </label>
                  <MicInput
                    id="request-heard"
                    name="heard-from"
                    value={heardFrom}
                    onChange={(e) => setHeardFrom(e.target.value)}
                    className={FIELD}
                  />
                </div>
                <PathConsentBox checked={consent} onChange={setConsent} />
                {/* The honeypot. Named `hp` so no autofill heuristic fills it; see ReserveHome.tsx. */}
                <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", top: 0 }}>
                  <input type="text" name="hp" tabIndex={-1} autoComplete="off" value={hp} onChange={(e) => setHp(e.target.value)} />
                </div>
                <button
                  type="submit"
                  disabled={sending}
                  className={`${BTN_PRIMARY} w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
                >
                  {sending ? t({ message: "Sending...", context: "request to join form, submit button while sending" }) : t({ message: "Send my request", context: "request to join form, submit button" })}
                  {!sending && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
                </button>
              </form>

              {eventsOn && (
              <p className="mt-6 text-center text-muted-foreground">
                <Trans context="RequestMembership, p">Want to meet us first?{" "}
                <a href="/events" className={LINK}>
                  Come to a community call or an event
                </a>
                .
              </Trans></p>
              )}
              {/* Somebody who already knows the role they want can propose for it, no account needed (sheet 19i). */}
              <p className="mt-3 text-center text-muted-foreground">
                <Trans context="RequestMembership, p">Know the role you'd take on next season?{" "}
                <a href="/propose-a-role" className={LINK}>
                  Propose a role
                </a>
                .
              </Trans></p>
              {/* The draft board: every open role by character, a shortlist, then apply (pages/RoleDraft.tsx). */}
              <p className="mt-3 text-center text-muted-foreground">
                <a href="/roles/select" className={LINK}>
                  {t({ message: "Find your roles", context: "join page link" })}
                </a>
              </p>
            </>
          )}
        </div>
      </div>
    </Layout>
  );
}
