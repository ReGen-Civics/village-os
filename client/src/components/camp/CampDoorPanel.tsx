/**
 * The way in for somebody with no pass: type the address you were invited at, then the code from the email. The door
 * says the same thing for any address, so nobody learns here who is invited.
 */
import { useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { CAMP_CODE_MINUTES, CAMP_PATH } from "@shared/camp";
import { BTN_PRIMARY, BTN_SECONDARY, CARD_FEATURED, EYEBROW, FIELD, H1, HINT, LABEL, LEDE, LINK, NOTE } from "@/components/journey/look";
import { campCall, CampRefused, type DoorView } from "./campApi";

export default function CampDoorPanel({ door, notice, signedIn, onIn }: { door: DoorView; notice: string; signedIn: boolean; onIn(): void }) {
  const { t, i18n } = useLingui();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(notice);
  const [again, setAgain] = useState(false);

  const run = async (go: () => Promise<unknown>, then: () => void) => {
    setBusy(true);
    setProblem("");
    try {
      await go();
      then();
    } catch (e) {
      setProblem(e instanceof CampRefused ? e.message : t({ message: "That did not work. Try again in a moment.", context: "camp" }));
    } finally {
      setBusy(false);
    }
  };
  const ask = (repeat: boolean) =>
    run(() => campCall("POST", "/code", { email, lang: i18n.locale }), () => {
      setAsked(true);
      setAgain(repeat);
      setCode("");
    });

  if (!door.camp) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <h1 className={H1}><Trans context="camp">Camp</Trans></h1>
        <p className={`${NOTE} mt-4`}><Trans context="camp">There is no camp to show yet.</Trans></p>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-xl py-10 sm:py-16">
      <p className={EYEBROW}><Trans context="camp">For invited guests</Trans></p>
      <h1 className={`${H1} mt-2`}>{door.title}</h1>
      {door.line ? <p className={`${LEDE} mt-4`}>{door.line}</p> : null}
      <section className={`${CARD_FEATURED} mt-8`} aria-label={t({ message: "Your way in", context: "camp" })}>
        {problem ? <p role="alert" className="mb-4 rounded-xl border border-destructive/60 p-3 text-destructive">{problem}</p> : null}
        {!asked ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(false);
            }}
          >
            <label className="block">
              <span className={LABEL}><Trans context="camp">The email you were invited at</Trans></span>
              <input type="email" name="email" required autoComplete="email" inputMode="email" className={`${FIELD} mt-1`} value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <button className={`${BTN_PRIMARY} mt-4 w-full sm:w-auto`} disabled={busy || !email.trim()}><Trans context="camp">Send me my way in</Trans></button>
            <p className={`${HINT} mt-4`}><Trans context="camp">We'll email you a code and your own link. No account needed.</Trans></p>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => campCall("POST", "/code/check", { code }), onIn);
            }}
          >
            <p className={NOTE}>
              {again ? <Trans context="camp">Sent again. Use the newest email.</Trans> : <Trans context="camp">If {email} is on the guest list, an email is on its way with a code and your own link.</Trans>}
            </p>
            <label className="mt-4 block">
              <span className={LABEL}><Trans context="camp">Your 6-digit code</Trans></span>
              <input type="text" name="code" required autoFocus autoComplete="one-time-code" inputMode="numeric" maxLength={9} className={`${FIELD} mt-1 text-2xl tracking-widest`} value={code} onChange={(e) => setCode(e.target.value)} />
            </label>
            <button className={`${BTN_PRIMARY} mt-4 w-full sm:w-auto`} disabled={busy || code.replace(/\D/g, "").length !== 6}><Trans context="camp">Open the camp</Trans></button>
            <p className={`${HINT} mt-4`}>
              <Trans context="camp">The code works for {CAMP_CODE_MINUTES} minutes. Nothing there? Look in spam, or check the address with whoever invited you.</Trans>
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void ask(true)}><Trans context="camp">Send it again</Trans></button>
              <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => { setAsked(false); setProblem(""); }}><Trans context="camp">Use another address</Trans></button>
            </div>
          </form>
        )}
      </section>
      {signedIn ? null : (
        <p className={`${HINT} mt-6`}>
          <Trans context="camp">Already a member? <Link href={`/login?next=${encodeURIComponent(CAMP_PATH)}`} className={LINK}>Sign in</Link> and the camp opens by itself.</Trans>
        </p>
      )}
    </div>
  );
}
