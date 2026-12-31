/**
 * The way in for somebody with no pass: type the address you were invited at, then the code from the email. The door
 * says the same thing for any address, so nobody learns here who is invited.
 *
 * Whoever opened the camp's open link says their first name too, and the code puts them on the guest list. A link that a
 * host has closed leaves them at the ordinary door, for somebody who is on the list already.
 */
import { useState } from "react";
import { Link } from "wouter";
import { Trans, useLingui } from "@lingui/react/macro";
import { CAMP_CODE_MINUTES, CAMP_PATH, LIMITS } from "@shared/camp";
import { CARD_FEATURED, H1, NOTE } from "@/components/journey/look";
import { campCall, CampRefused, whyNot, type DoorView } from "./campApi";
import { Box, Btn, Form, Line, type Act } from "./parts";
import { DOOR_FILM, look, OnFilm } from "./Welcome";

export default function CampDoorPanel({ door, link, notice, onNotice, signedIn, onIn }: { door: DoorView; /** What the open link carried, or empty. */ link: string; notice: string; onNotice(words: string): void; signedIn: boolean; onIn(): void }) {
  const { t, i18n } = useLingui();
  const l = look(door.film);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [asked, setAsked] = useState(0);
  const [name, setName] = useState("");
  const [closed, setClosed] = useState("");
  const join = link === closed ? "" : link;

  /** What went wrong is said here, above the field it is about. */
  const act: Act = async (go) => {
    onNotice("");
    try {
      await go();
      return true;
    } catch (e) {
      if (e instanceof CampRefused && e.code === "camp.joinClosed") {
        setClosed(link);
        setAsked(0);
      }
      onNotice(whyNot(e));
      return false;
    }
  };
  const ask = () => campCall("POST", join ? "/join" : "/code", { email, lang: i18n.locale, ...(join ? { key: join, name } : {}) });
  const sent = () => {
    setAsked((n) => n + 1);
    setCode("");
  };

  if (!door.camp) {
    return (
      <div className="container max-w-xl py-16 text-center">
        <h1 className={H1}>{t({ message: "Camp", context: "camp" })}</h1>
        <p className={`${NOTE} mt-4`}>{t({ message: "There is no camp to show yet.", context: "camp" })}</p>
      </div>
    );
  }
  return (
    <OnFilm film={door.film} stand={DOOR_FILM}>
      <div className="mx-auto max-w-xl">
      <p className={l.eyebrow}>{join ? t({ message: "Come and join us", context: "camp" }) : t({ message: "For invited guests", context: "camp" })}</p>
      <h1 className={`${l.h1} mt-2`}>{door.title}</h1>
      {door.line ? <p className={`${l.lede} mt-3`}>{door.line}</p> : null}
      <section data-on-film="" className={`${CARD_FEATURED} mt-6`} aria-label={t({ message: "Your way in", context: "camp" })}>
        {notice ? <p role="alert" className="mb-4 rounded-xl border border-destructive/60 p-3 text-destructive">{notice}</p> : null}
        {!asked && join ? (
          <Form act={act} go={ask} off={!name.trim() || !email.trim()} save={t({ message: "Send me a code", context: "camp" })} onDone={sent}>
            <p className={NOTE}>{t({ message: "We'll email you a code. Type it here, and you're on the guest list and the camp opens. Only the hosts see your email.", context: "camp" })}</p>
            <Line label={t({ message: "Your first name", context: "camp" })} name="name" required autoComplete="given-name" maxLength={LIMITS.name} value={name} onText={setName} />
            <Box label={t({ message: "Your email", context: "camp" })} type="email" name="email" required autoComplete="email" inputMode="email" value={email} onText={setEmail} />
          </Form>
        ) : !asked ? (
          <Form act={act} go={ask} off={!email.trim()} save={t({ message: "Send me my way in", context: "camp" })} onDone={sent}>
            <Box label={t({ message: "The email you were invited at", context: "camp" })} hint={t({ message: "We'll email you a code and your own link. No account needed.", context: "camp" })} type="email" name="email" required autoComplete="email" inputMode="email" value={email} onText={setEmail} />
          </Form>
        ) : (
          <Form
            act={act}
            go={() => campCall("POST", "/code/check", join ? { code, name, email } : { code })}
            off={code.replace(/\D/g, "").length !== 6}
            save={t({ message: "Open the camp", context: "camp" })}
            onDone={onIn}
            more={
              <>
                <Btn onClick={async () => { if (await act(ask)) sent(); }}>{t({ message: "Send it again", context: "camp" })}</Btn>
                <Btn onClick={() => { setAsked(0); onNotice(""); }}>{t({ message: "Use another address", context: "camp" })}</Btn>
              </>
            }
          >
            <p className={NOTE}>
              {asked > 1 ? t({ message: "Sent again. Use the newest email.", context: "camp" }) : join ? t({ message: `If ${email} can come in by this link, an email with a code is on its way.`, context: "camp" }) : t({ message: `If ${email} is on the guest list, an email is on its way with a code and your own link.`, context: "camp" })}
            </p>
            <Box
              label={t({ message: "Your 6-digit code", context: "camp" })}
              hint={t({ message: `The code works for ${CAMP_CODE_MINUTES} minutes. Nothing there? Look in spam, or check the address with whoever invited you.`, context: "camp" })}
              name="code"
              required
              autoFocus
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={9}
              value={code}
              onText={setCode}
            />
          </Form>
        )}
      </section>
      {signedIn || join ? null : (
        <p className={`${l.hint} mt-5`}>
          <Trans context="camp">Already a member? <Link href={`/login?next=${encodeURIComponent(CAMP_PATH)}`} className={l.link}>Sign in</Link> and the camp opens by itself.</Trans>
        </p>
      )}
      </div>
    </OnFilm>
  );
}
