/**
 * The other half of the Google round trip: what happens when Google sends the
 * member back.
 *
 * The callback route redirects to `/login?oauth=complete&next=...` with a
 * short-lived HttpOnly cookie set. This hook trades that cookie for a session
 * token, stores it where the rest of the app looks, and reloads onto the
 * destination. On failure it hands back a sentence a member can act on.
 *
 * WHY A FULL PAGE LOAD AND NOT A ROUTER PUSH. The session token lives in
 * localStorage and `AuthProvider` reads it in a synchronous initialiser at
 * mount. Writing the token and then navigating within the running app would
 * leave every consumer holding the pre-sign-in value until something forced a
 * re-read. The member has already crossed two redirects to get here, so one
 * more load costs nothing and starts the app in a clean signed-in state.
 */
import { useEffect, useState } from "react";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { TOKEN_KEY, useCatalyst } from "@/lib/gameApi";
import { afterSignIn } from "@/lib/internalPath";
import { writeStored } from "@/lib/safeStorage";
import { SIGN_IN_STORAGE_BLOCKED, sessionWriteRefused } from "@/lib/signInStorage";

export type GoogleReturnState =
  | { status: "none" }
  | { status: "working" }
  | { status: "failed"; message: string };

/**
 * Every refusal the server can send, in words a member can use.
 *
 * The server sends a short code and never a sentence, so the wording stays in
 * the client where the village's voice lives. Anything unrecognised falls back
 * to a plain sentence with a way forward, because a code a member cannot read
 * is the same as no message at all.
 */
function messageFor(reason: string, catalyst: string): string {
  switch (reason) {
    case "cancelled":
      return i18n._(msg({ message: "That sign-in was cancelled. You can try again, or sign in with your email and password.", context: "Google sign-in return, the member cancelled" }));
    case "email_unverified":
      return i18n._(msg({ message: "Google has not confirmed that email address belongs to you, so it cannot be used to sign in here. Use your email and password.", context: "Google sign-in return, the email is not verified at Google" }));
    case "already_linked_elsewhere":
      return i18n._(msg({ message: `This account is already connected to a different Google account. Sign in with your email and password, or ask ${catalyst} for help.`, context: "Google sign-in return, the account is linked to another Google account" }));
    case "account_unavailable":
      return i18n._(msg({ message: `That account cannot be signed into. Ask ${catalyst} for help.`, context: "Google sign-in return, the account is unavailable" }));
    case "not_configured":
      return i18n._(msg({ message: "Google sign-in is not set up on this village. Use your email and password.", context: "Google sign-in return, this village has no Google sign-in" }));
    case "invitation_required":
      return i18n._(msg({ message: "Joining this village is by invitation. Open the invitation link a member sent you, or send a request to join from the sign-up page.", context: "Google sign-in return, joining needs an invitation" }));
    case "invitation_used":
      return i18n._(msg({ message: "That invitation has already been used. Ask the person who sent it for a new one.", context: "Google sign-in return, the invitation was used" }));
    case "bad_state":
      return i18n._(msg({ message: "That sign-in link expired before it was finished. Start again.", context: "Google sign-in return, the sign-in link expired" }));
    case "rate_limited":
      // The only refusal here that a member fixes by WAITING, so the sentence
      // has to say so. The default below says "try again", which from this
      // address would fail again straight away.
      return i18n._(msg({ message: "Too many sign-in attempts from this connection. Wait a few minutes and try again, or sign in with your email and password.", context: "Google sign-in return, too many attempts, so wait" }));
    default:
      return i18n._(msg({ message: "Google sign-in did not finish. You can try again, or sign in with your email and password.", context: "Google sign-in return, any other reason it did not finish" }));
  }
}

export function useGoogleSignInReturn(): GoogleReturnState {
  const [state, setState] = useState<GoogleReturnState>({ status: "none" });
  // Two of the refusals send a member to ask for help, and this is the word
  // this village uses for whoever they would be asking.
  const catalyst = useCatalyst();

  /*
   * THE REFUSAL, IN ITS OWN EFFECT, and the reason is the dependency array.
   *
   * Two of these sentences name whoever a member should ask for help, and that
   * word arrives from `/api/game/config` a moment after mount. Reading it from
   * the exchange effect below would mean either a message frozen at the
   * platform default, or a dependency that re-runs a POST and a redirect every
   * time the config resolves. Setting state twice with a better sentence costs
   * nothing; running the exchange twice would not.
   */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("oauth") !== "error") return;
    setState({ status: "failed", message: messageFor(params.get("reason") ?? "", catalyst.aName) });
  }, [catalyst.aName]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("oauth") !== "complete") return;

    setState({ status: "working" });
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/auth/google/exchange", {
          method: "POST",
          // Explicit, even though same-origin is the default: the whole
          // exchange is the cookie, so a change of default elsewhere must not
          // quietly stop sending it.
          credentials: "same-origin",
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          if (alive) {
            setState({
              status: "failed",
              message: body?.error || i18n._(msg({ message: "That sign-in expired before it finished. Start again.", context: "Google sign-in return, the exchange was refused with no words" })),
            });
          }
          return;
        }
        const data = await res.json();
        // A blocked store used to throw into the catch below, which told the
        // member the village could not be reached. The village answered and
        // the round trip worked; the browser is the part that refused, and
        // that is what they need to hear. Nothing redirects on a refusal, so
        // the app never shows a signed-in page it cannot back up.
        if (sessionWriteRefused(writeStored("local", TOKEN_KEY, data.token))) {
          if (alive) setState({ status: "failed", message: SIGN_IN_STORAGE_BLOCKED });
          return;
        }
        // Checked again here, because this value came back through a URL a
        // member could edit, and this line loads whatever it is given.
        window.location.replace(afterSignIn(params.get("next")));
      } catch {
        if (alive) {
          setState({ status: "failed", message: i18n._(msg({ message: "Could not reach the village to finish signing in. Try again.", context: "Google sign-in return, the village did not answer" })) });
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return state;
}
