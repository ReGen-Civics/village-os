import { useLingui } from "@lingui/react/macro";
import Layout from "@/components/Layout";
import { useState } from "react";
import { m } from "framer-motion";
import { Mail, CheckCircle2 } from "lucide-react";
import { failureWords } from "@/lib/failureWords";
import { BTN_PRIMARY, CARD, FIELD, LABEL, LINK, WORLD } from "@/components/journey/look";

/**
 * Account recovery, member-side. The server answers identically whether or
 * not an account exists, so this page cannot be used to find out who is a
 * member — and the confirmation copy has to stay honest about that: it says
 * a link is on its way IF an account exists, and never claims delivery.
 */
export default function ForgotPassword() {
  const { t } = useLingui();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  /** The village has no email set up, so nothing went anywhere. True for every address alike. */
  const [noEmail, setNoEmail] = useState(false);
  // "Back to sign in" returns to the door the member came from. The admin card
  // links here with `?from=admin`, and the page picks between two fixed paths,
  // so nothing from the URL ever becomes the link. Taking a `next` path here
  // was refused by CodeQL, rightly: a browser drops tabs and newlines from a
  // URL, so `/<tab>/evil.example` passes a startsWith check and lands offsite.
  const signIn = new URLSearchParams(window.location.search).get("from") === "admin" ? "/admin" : "/login";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error ?? t({ message: "That didn't go through. Try again.", context: "forgot password: when it fails" }));
      setNoEmail(data.sendsEmail === false);
      setSent(true);
    } catch (err: any) {
      setError(failureWords(err, t({ message: "That didn't go through. Try again.", context: "forgot password: when it fails" })));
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
            className={`${CARD} max-w-md mx-auto`}
          >
            {sent && noEmail ? (
              <div className="text-center" role="status">
                <Mail className="w-12 h-12 text-notice mx-auto mb-4" aria-hidden="true" />
                <h1 className="font-display text-2xl font-bold text-foreground mb-2">{t({ message: "This village sends no email yet", context: "forgot password: the village has no email" })}</h1>
                <p className="text-muted-foreground">
                  {t({ message: "So no link can reach you. Ask an admin to set up email, then try again here.", context: "forgot password: the village has no email" })}
                </p>
                <p className="mt-3 text-muted-foreground">
                  {t({ message: "A founder who runs the village's server can use its emergency password.", context: "forgot password: the village has no email" })}{" "}
                  <a href="/claim" className={LINK}>{t({ message: "Open the emergency claim", context: "forgot password: the village has no email" })}</a>
                </p>
                <a href={signIn} className={`${LINK} mt-6 inline-flex min-h-11 items-center`}>
                  {t({ message: "Back to sign in", context: "forgot password: link back" })}
                </a>
              </div>
            ) : sent ? (
              <div className="text-center">
                <CheckCircle2 className="w-12 h-12 text-open mx-auto mb-4" aria-hidden="true" />
                <h1 className="font-display text-2xl font-bold text-foreground mb-2">{t({ message: "Check your email", context: "forgot password: after sending" })}</h1>
                <p className="text-muted-foreground">
                  {t({ message: "If an account exists for that address, a link to set a new password is on its way. It expires in an hour and works once.", context: "forgot password: after sending" })}
                </p>
                <a href={signIn} className={`${LINK} mt-6 inline-flex min-h-11 items-center`}>
                  {t({ message: "Back to sign in", context: "forgot password: link back" })}
                </a>
              </div>
            ) : (
              <>
                <div className="text-center mb-6">
                  <Mail className="w-12 h-12 text-notice mx-auto mb-4" aria-hidden="true" />
                  <h1 className="font-display text-2xl font-bold text-foreground mb-2">
                    {t({ message: "Set a new password", context: "forgot password: the heading" })}
                  </h1>
                  <p className="text-muted-foreground text-sm">
                    {t({ message: "Tell us the address you signed up with and we'll send you a link.", context: "forgot password: under the heading" })}
                  </p>
                </div>
                <form onSubmit={submit} className="space-y-4">
                  <div>
                    <label htmlFor="forgot-email" className={`${LABEL} mb-2 block`}>
                      {t({ message: "Email", context: "account forms: field label" })}
                    </label>
                    <input
                      id="forgot-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t({ message: "you@example.com", context: "forgot password, email field placeholder" })}
                      className={`${FIELD} w-full px-4 py-3`}
                      required
                    />
                  </div>
                  {error && (
                    <p role="alert" className="text-sm text-destructive">
                      {error}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className={`${BTN_PRIMARY} w-full py-3`}
                  >
                    {busy ? t({ message: "Sending…", context: "forgot password: the button while it works" }) : t({ message: "Send the link", context: "forgot password: the button" })}
                  </button>
                </form>
                <div className="mt-6 text-center">
                  <a href={signIn} className={`${LINK} inline-flex min-h-11 items-center text-sm`}>
                    {t({ message: "Back to sign in", context: "forgot password: link back" })}
                  </a>
                </div>
              </>
            )}
          </m.div>
        </div>
      </section>
    </Layout>
  );
}
