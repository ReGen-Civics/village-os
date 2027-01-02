/**
 * A guest who came by their private link adds their own email, once: how the hosts write to them, and their way back in
 * when the link is lost. It stands nowhere until they have typed the code sent to it (server/routes/camp.ts).
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { CAMP_CODE_MINUTES } from "@shared/camp";
import { CARD, CARD_FEATURED, H2, NOTE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { Box, Btn, Form, LANDS, type Act } from "./parts";

export default function YourEmail({ next, act }: { next: boolean; act: Act }) {
  const { t, i18n } = useLingui();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [asked, setAsked] = useState(false);
  const ask = () => campCall("POST", "/me/address", { email, lang: i18n.locale });
  const sent = () => {
    setAsked(true);
    setCode("");
  };
  return (
    <section id="email" className={`${next ? CARD_FEATURED : CARD} ${LANDS}`} aria-labelledby="email-h">
      <h2 id="email-h" className={H2}>{t({ message: "Add your email", context: "camp" })}</h2>
      <p className={`${NOTE} mt-1 max-w-2xl`}>{t({ message: "It's how the hosts write to you, and your way back in if you lose your link. Only the hosts see it.", context: "camp" })}</p>
      {asked ? (
        <Form
          x="mt-4 max-w-xl"
          act={act}
          go={() => campCall("POST", "/me/address/check", { email, code })}
          said={t({ message: "Your email is added. Thank you.", context: "camp" })}
          off={code.replace(/\D/g, "").length !== 6}
          save={t({ message: "Add my email", context: "camp" })}
          onDone={() => setAsked(false)}
          more={
            <>
              <Btn onClick={async () => { if (await act(ask)) sent(); }}>{t({ message: "Send it again", context: "camp" })}</Btn>
              <Btn onClick={() => setAsked(false)}>{t({ message: "Use another address", context: "camp" })}</Btn>
            </>
          }
        >
          <p className={NOTE}>{t({ message: `We sent a code to ${email}.`, context: "camp" })}</p>
          <Box
            label={t({ message: "Your 6-digit code", context: "camp" })}
            hint={t({ message: `The code works for ${CAMP_CODE_MINUTES} minutes. Nothing there? Look in spam, or check the address.`, context: "camp" })}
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
      ) : (
        <Form x="mt-4 max-w-xl" act={act} go={ask} off={!email.trim()} save={t({ message: "Send me a code", context: "camp" })} onDone={sent}>
          <Box label={t({ message: "Your email", context: "camp" })} type="email" name="email" required autoComplete="email" inputMode="email" value={email} onText={setEmail} />
        </Form>
      )}
    </section>
  );
}
