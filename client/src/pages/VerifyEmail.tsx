import Layout from "@/components/Layout";
import { BTN_PRIMARY, CARD, FIELD, H2, RING, WORLD } from "@/components/journey/look";
import { useEffect, useState } from "react";
import { m } from "framer-motion";
import { CheckCircle2, MailCheck } from "lucide-react";
import { ShowPasswordButton } from "@/components/auth/ShowPasswordButton";
import { authToken, gameFetch } from "@/lib/gameApi";
import { Trans, useLingui } from "@lingui/react/macro";

/**
 * Confirm the address an account was made with (R104). Reached only from the
 * letter sign-up sends, carrying `?token=`.
 *
 * The link alone confirms nothing. The server also asks for this account's
 * own credential: the session this browser holds for it, or its password. A
 * letter can reach somebody whose address a stranger signed up with, and one
 * click from them must not confirm a password they never set. So a browser
 * that is signed in to the account confirms in one step, and any other
 * browser (a phone's home-screen app keeps its own storage, so the letter
 * often opens somewhere that is not signed in) asks for the password.
 */
type Stage =
  | { kind: "working" }
  | { kind: "ask_password"; error?: string }
  | { kind: "done" }
  | { kind: "already" }
  | { kind: "failed"; error: string };

export default function VerifyEmail() {
  const { t } = useLingui();
  const token = new URLSearchParams(window.location.search).get("token") ?? "";
  const signedIn = !!authToken();
  const [stage, setStage] = useState<Stage>(token ? { kind: "working" } : { kind: "failed", error: t({ message: "This link is incomplete. Open the link from your email again.", context: "confirm email page, error when the link has no token" }) });
  const [pw, setPw] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState<string>("");

  const redeem = async (password?: string) => {
    setBusy(true);
    try {
      const res = await gameFetch("/api/auth/verify-email", {
        method: "POST",
        body: JSON.stringify(password ? { token, password } : { token }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setStage({ kind: "done" });
      else if (data.code === "used") setStage({ kind: "already" });
      else if (data.code === "credential_required") setStage({ kind: "ask_password" });
      else if (data.code === "wrong_password") setStage({ kind: "ask_password", error: data.error });
      else setStage({ kind: "failed", error: data.error || t({ message: "That did not work. Try again.", context: "confirm email page, error when confirming failed" }) });
    } catch {
      setStage({ kind: "failed", error: t({ message: "Could not reach the village. Try again.", context: "confirm email page, error when the village did not answer" }) });
    }
    setBusy(false);
  };

  useEffect(() => {
    if (!token) return;
    // Signed in here: the session is the credential, so try straight away.
    // Not signed in: there is nothing to send yet but the password.
    if (signedIn) void redeem();
    else setStage({ kind: "ask_password" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resend = async () => {
    setBusy(true);
    try {
      const res = await gameFetch("/api/auth/verify-email/send", { method: "POST", body: "{}" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setResent(data.error || t({ message: "That did not work. Try again.", context: "confirm email page, error when sending a new link failed" }));
      else if (data.already) setStage({ kind: "already" });
      else setResent(data.emailed ? t({ message: "A new link is on its way to your inbox.", context: "confirm email page, line after asking for a new link" }) : t({ message: "The village could not send the letter just now. Try again later.", context: "confirm email page, line after asking for a new link" }));
    } catch {
      setResent(t({ message: "Could not reach the village. Try again.", context: "confirm email page, error when the village did not answer" }));
    }
    setBusy(false);
  };

  return (
    <Layout>
      <section className={`${WORLD} py-24`}>
        <div className="container">
          <m.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className={`${CARD} mx-auto max-w-md`}
          >
            {stage.kind === "done" || stage.kind === "already" ? (
              <div className="text-center">
                <div className={`${RING} mx-auto mb-4 size-14`}>
                  <CheckCircle2 className="size-7" aria-hidden="true" />
                </div>
                <h1 className={`${H2} mb-2`}><Trans context="VerifyEmail, h1">Address confirmed</Trans></h1>
                <p className="text-muted-foreground mb-6">
                  {stage.kind === "done" ? t({ message: "Thank you. This address is now confirmed as yours.", context: "confirm email page, line after confirming" }) : t({ message: "This address was already confirmed. There is nothing more to do.", context: "confirm email page, line when already confirmed" })}
                </p>
                <a href="/profile" className={BTN_PRIMARY}>
                  <Trans context="VerifyEmail, a">Go to your profile
                </Trans></a>
              </div>
            ) : (
              <>
                <div className={`${RING} mx-auto mb-6`}>
                  <MailCheck className="size-5" aria-hidden="true" />
                </div>
                <h1 className={`${H2} mb-2 text-center`}><Trans context="VerifyEmail, h1">Confirm your address</Trans></h1>
                {stage.kind === "working" && <p className="text-sm text-muted-foreground text-center"><Trans context="VerifyEmail, p">Confirming…</Trans></p>}
                {stage.kind === "ask_password" && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (pw) void redeem(pw);
                    }}
                    className="space-y-4"
                  >
                    <p className="text-sm text-muted-foreground text-center mb-4">
                      <Trans context="VerifyEmail, p">Enter the password for this account. If you did not make an account here, close this page: nothing has changed.
                    </Trans></p>
                    <label htmlFor="verify-email-password" className="sr-only"><Trans context="VerifyEmail, label">Password</Trans></label>
                    <div className="relative">
                      <input
                        id="verify-email-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        value={pw}
                        onChange={(e) => setPw(e.target.value)}
                        placeholder={t({ message: "Password", context: "VerifyEmail, placeholder" })}
                        autoFocus
                        className={`${FIELD} min-h-11 py-3 pl-4 pr-12`}
                      />
                      <ShowPasswordButton shown={showPassword} onToggle={() => setShowPassword((v) => !v)} />
                    </div>
                    {stage.error && <p role="alert" className="text-sm text-destructive">{stage.error}</p>}
                    <button
                      type="submit"
                      disabled={busy || !pw}
                      className={`${BTN_PRIMARY} w-full`}
                    >
                      {busy ? t({ message: "Confirming…", context: "confirm email page, button while working" }) : t({ message: "Confirm my address", context: "confirm email page, button" })}
                    </button>
                  </form>
                )}
                {stage.kind === "failed" && (
                  <div className="text-center space-y-4">
                    <p role="alert" className="text-sm text-destructive">{stage.error}</p>
                    {signedIn && (
                      <button
                        type="button"
                        onClick={() => void resend()}
                        disabled={busy}
                        className={BTN_PRIMARY}
                      >
                        <Trans context="VerifyEmail, button">Send me a new link
                      </Trans></button>
                    )}
                    {resent && <p className="text-sm text-muted-foreground">{resent}</p>}
                  </div>
                )}
              </>
            )}
          </m.div>
        </div>
      </section>
    </Layout>
  );
}
