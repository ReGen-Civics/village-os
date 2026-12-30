import Layout from "@/components/Layout";
import { KeyRound, ArrowRight, Mail} from "lucide-react";
import { Canopy } from "@/components/sacred/living";
import { useState } from "react";
import { ShowPasswordButton } from "@/components/auth/ShowPasswordButton";
import { claimLinkHere } from "@/lib/claimLink";
import { Trans, useLingui } from "@lingui/react/macro";
import { BTN_PRIMARY, CARD, FIELD, HINT, LABEL, LINK, RING, TILE, WORLD } from "@/components/journey/look";
import MicInput from "@/components/form/MicInput";

/**
 * The founder's way in on day one, and the way back in after a lockout.
 *
 * WHY THIS PAGE EXISTS. `POST /api/admin/bootstrap` is the only route that can
 * create a village's first founder, and until now the only way to call it was a
 * shell. That stranded the one person who can do anything, twice: once for an
 * operator who read `emailed: true` on a deployment with no mail provider, and
 * once for this deployment's own founder, who never set a password and so fell
 * into the gap `forgot-password` leaves open (server/index.ts:8613 sends only
 * when `user.passwordHash` already exists, so an account that never had one
 * gets the reassuring same-answer and no email, forever).
 *
 * Thirteen villages are about to do this for the first time, on their own
 * hardware, without anyone in the room. A curl command in a runbook is not a
 * product. This is.
 *
 * WHAT IT DOES NOT DO. It does not store the bootstrap password, does not put
 * it in a URL, and does not send it anywhere except the one endpoint that has
 * to check it. The server answers with a claim link rather than a session, so
 * the founder's real credential is set by them, on their own device, and never
 * travels through an operator or through us.
 *
 * The page is deliberately blunt about failure. Every refusal this endpoint can
 * return means something specific and actionable, and answering all of them
 * with "something went wrong" is how the last two lockouts lasted days.
 */
export default function Bootstrap() {
  const { t } = useLingui();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [claimUrl, setClaimUrl] = useState("");
  const [signIn, setSignIn] = useState(false);
  const [note, setNote] = useState("");
  const [emailed, setEmailed] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setHint("");
    setClaimUrl("");
    setSignIn(false);
    setNote("");
    setLoading(true);
    try {
      const res = await fetch("/api/admin/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          name: name.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}) as Record<string, unknown>);

      if (!res.ok) {
        setError(String(data?.error ?? t({ message: `The server answered ${res.status}.`, context: "bootstrap page, a refusal with no sentence" })));
        // Each refusal has one cause and one next step. Saying which is the
        // whole point of this page.
        if (res.status === 503) {
          setHint(
            t({
              message: "This deployment has no bootstrap password set. Add ADMIN_PASSWORD to the environment with a value of your own, redeploy, and come back to this page.",
              context: "bootstrap page, hint when no bootstrap password is set",
            }),
          );
        } else if (res.status === 401) {
          setHint(
            t({
              message: "That is not this deployment's bootstrap password. It is the ADMIN_PASSWORD variable in your hosting environment, not your account password and not the shared word from any other village.",
              context: "bootstrap page, hint when the bootstrap password is wrong",
            }),
          );
        } else if (res.status === 403) {
          setHint(
            t({
              message: "This village already has a founder, so the shared password has spent its power. To recover an account you have lost, set BREAK_GLASS_ADMIN_EMAIL in the environment to the address you are typing above, redeploy, and try once more.",
              context: "bootstrap page, hint when the village already has a founder",
            }),
          );
        } else if (res.status === 409) {
          setHint(
            t({
              message: "That address belongs to a standing example identity, which can never sign in. Use a real address of your own.",
              context: "bootstrap page, hint when the address is an example identity",
            }),
          );
        } else if (res.status === 429) {
          setHint(t({ message: "Five attempts an hour, per address. Wait a little and try again.", context: "bootstrap page, hint when too many attempts" }));
        }
        return;
      }

      // The server tells the truth about whether mail actually left, because a
      // deployment with no mail provider is the state every new village boots
      // in, and a bare `emailed: true` is what stranded an operator for two
      // days.
      setEmailed(Boolean(data?.emailed));
      if (typeof data?.claimUrl === "string") setClaimUrl(data.claimUrl);
      // Founder now, with a password they set before: there is nothing to send, and the next step is to sign in.
      const nothingToSend = typeof data?.claimUrl !== "string" && !data?.emailed;
      setSignIn(nothingToSend && data?.success === true);
      // An answer that is not the village's own, such as a host's waiting page, says nothing about anybody.
      if (nothingToSend && data?.success !== true) setError(t({ message: "The request did not reach the server.", context: "bootstrap page, the request did not arrive" }));
      if (typeof data?.emailNote === "string" && data.emailNote) setNote(data.emailNote);
    } catch (err) {
      setError(err instanceof Error ? err.message : t({ message: "The request did not reach the server.", context: "bootstrap page, the request did not arrive" }));
      setHint(t({ message: "Check that the village is running and that you are on the right address.", context: "bootstrap page, hint when the request did not arrive" }));
    } finally {
      setLoading(false);
    }
  }

  const done = Boolean(claimUrl) || emailed || signIn;

  return (
    <Layout>
      <div className={`${WORLD} py-16`}>
        <div className="mx-auto w-full max-w-lg px-4">
          <div className={CARD}>
            <div className="mb-6 flex flex-col items-center text-center">
              <span className={`mb-4 ${RING}`}>
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <h1 className="font-display text-3xl text-card-foreground"><Trans context="Bootstrap, h1">Claim this village</Trans></h1>
              <p className={`mt-2 ${HINT}`}>
                <Trans context="Bootstrap, p">For the first founder of a new village, and for a founder who has lost their way
                back in.
              </Trans></p>
            </div>

            {done ? (
              <div className="space-y-4" role="status">
                <div className={TILE}>
                  <p className="flex items-start gap-2 text-sm font-medium text-open">
                    <Canopy className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {signIn ? (
                        <Trans context="Bootstrap, span">You are this village&rsquo;s founder. Sign in with the password you have.</Trans>
                      ) : (
                        <Trans context="Bootstrap, span">You are this village&rsquo;s founder. One step left: set a password.</Trans>
                      )}
                    </span>
                  </p>
                </div>

                {signIn && (
                  <a href="/login" className={`inline-flex min-h-11 items-center text-sm ${LINK}`}>
                    <Trans context="Bootstrap, a">Sign in</Trans>
                  </a>
                )}

                {emailed && (
                  <p className="text-sm text-muted-foreground">
                    <Trans context="Bootstrap, p">A link is on its way to <strong>{email}</strong>. It expires in an hour and
                    works once.
                  </Trans></p>
                )}

                {note && (
                  <div className={TILE}>
                    <p className="text-sm text-muted-foreground">{note}</p>
                  </div>
                )}

                {claimUrl && (
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-card-foreground">
                      <Trans context="Bootstrap, p">Open this now, on this device:
                    </Trans></p>
                    {/* On THIS address: the server builds the link from FRONTEND_URL,
                        which may not answer yet (lib/claimLink.ts). */}
                    <a
                      href={claimLinkHere(claimUrl, window.location.origin)}
                      className={`block break-all ${TILE} text-sm ${LINK}`}
                    >
                      {claimLinkHere(claimUrl, window.location.origin)}
                    </a>
                    <p className="text-xs text-muted-foreground">
                      <Trans context="Bootstrap, p">It expires in an hour and works once. If it expires, come back to this page
                      and run it again.
                    </Trans></p>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label
                    htmlFor="bootstrap-email"
                    className={`mb-1.5 block ${LABEL}`}
                  >
                    <Trans context="Bootstrap, label">Your email
                  </Trans></label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <input
                      id="bootstrap-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={`${FIELD} py-2.5 pl-9 pr-3`}
                      placeholder={t({ message: "you@example.com", context: "Bootstrap, placeholder" })}
                    />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    <Trans context="Bootstrap, p">The address that becomes this village&rsquo;s founder. If you already have an
                    account here, use that address. The existing account is promoted in place.
                  </Trans></p>
                </div>

                <div>
                  <label
                    htmlFor="bootstrap-name"
                    className={`mb-1.5 block ${LABEL}`}
                  >
                    <Trans context="Bootstrap, label">Your name <span className="font-normal text-muted-foreground">(optional)</span></Trans>
                  </label>
                  <MicInput
                    id="bootstrap-name"
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={`${FIELD} px-3 py-2.5`}
                    placeholder={t({ message: "How the village should greet you", context: "Bootstrap, placeholder" })}
                  />
                </div>

                <div>
                  <label
                    htmlFor="bootstrap-password"
                    className={`mb-1.5 block ${LABEL}`}
                  >
                    <Trans context="Bootstrap, label">This village&rsquo;s bootstrap password
                  </Trans></label>
                  <div className="relative">
                    <KeyRound
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <input
                      id="bootstrap-password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="off"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={`${FIELD} py-2.5 pl-9 pr-12`}
                      placeholder={t({ message: "From your hosting environment", context: "Bootstrap, placeholder" })}
                    />
                    <ShowPasswordButton shown={showPassword} onToggle={() => setShowPassword((v) => !v)} />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    <Trans context="Bootstrap, field note">This is the <code className="font-mono">ADMIN_PASSWORD</code> variable where
                    this village is hosted, also called its emergency password. It is not your account
                    password, is never stored here and never appears in a link.</Trans>
                  </p>
                </div>

                {error && (
                  <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4" role="alert">
                    <p className="text-sm font-medium text-destructive">{error}</p>
                    {hint && <p className="mt-1.5 text-sm text-foreground">{hint}</p>}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className={`${BTN_PRIMARY} w-full`}
                >
                  {loading ? t({ message: "Checking...", context: "bootstrap page, claim button while it works" }) : t({ message: "Claim this village", context: "bootstrap page, claim button" })}
                  {!loading && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              </form>
            )}
          </div>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            <Trans context="Bootstrap, p">This page only ever creates the first founder, or recovers the account named in
            BREAK_GLASS_ADMIN_EMAIL. Once a village has a founder, the shared password stops
            authenticating anyone else.
          </Trans></p>
        </div>
      </div>
    </Layout>
  );
}
