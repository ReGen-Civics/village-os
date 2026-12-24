/**
 * Confirming who you are with Google, for a member who has no password.
 *
 * Leaving the village and deleting an account both ask the member to prove it
 * is them. A member who joined through Google has no password, so a password
 * box is a control they can never use. This asks the server what this member
 * confirms with (`GET /api/auth/confirm-methods`) and draws the matching
 * control. The confirmation itself is a fresh Google sign-in that returns to
 * the action's one screen and leaves a five-minute, single-use, HttpOnly cookie
 * the page never reads (server/lib/identityConfirm.ts). The page only learns
 * THAT it happened, from `?google_confirm=<action>` on the return address.
 * Aligning is asked for on several pages, so its screen sends the member on to
 * the one they left, and the tab's own note says how it went (lib/confirmTrip.ts).
 *
 * A member with a password sees exactly the password box they always had.
 */
import { useEffect, useState } from "react";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { ITS_YOU, endTrip, setOut, tripFor } from "@/lib/confirmTrip";
import { authToken } from "@/lib/gameApi";
import { GoogleMark } from "./GoogleSignInButton";

export type ConfirmAction = "request-exit" | "delete-account" | "align";
export type ConfirmWith = "password" | "google" | "none";

export interface IdentityConfirmState {
  /** null until the server has answered. */
  confirmWith: ConfirmWith | null;
  /** True when Google sent the member back to this screen confirmed for this action. */
  confirmed: boolean;
  /** A sentence when the Google round trip did not finish. */
  returnError: string;
  /** Forget the confirmation on this screen, after the server spent or refused it. */
  reset(): void;
  /** As the member leaves for Google. */
  leave?(): void;
}

/** Every reason the callback sends back on this path, in words. */
const RETURN_REFUSALS: Record<string, MessageDescriptor> = {
  cancelled: msg({ message: "The Google confirmation was cancelled. Nothing has changed.", context: "confirm with Google, the member cancelled at Google" }),
  not_linked: msg({
    message: "That Google account is not the one connected to your account here. Confirm with the Google account you sign in with.",
    context: "confirm with Google, the Google account is not the one linked",
  }),
  has_password: msg({ message: "Your account has a password. Confirm with your password.", context: "confirm with Google, the account has a password" }),
  account_unavailable: msg({ message: "That account cannot be confirmed right now. Nothing has changed.", context: "confirm with Google, the account is unavailable" }),
  rate_limited: msg({ message: "Too many attempts from this connection. Wait a few minutes and try again.", context: "confirm with Google, too many attempts" }),
  bad_state: msg({ message: "The Google confirmation took too long to finish. Start again.", context: "confirm with Google, the round trip took too long" }),
  not_configured: msg({ message: "Google sign-in is not set up on this village.", context: "confirm with Google, this village has no Google sign-in" }),
};
const RETURN_FALLBACK = msg({ message: "The Google confirmation did not finish. Nothing has changed. Try again.", context: "confirm with Google, any other reason it did not finish" });
const returnWords = (reason: string): string => i18n._(RETURN_REFUSALS[reason] ?? RETURN_FALLBACK);

export const NO_WAY_TO_CONFIRM = msg({
  message: "Your account has no password, and this village has no other way to confirm it is you. Set a password, then come back.",
  context: "confirm with Google, the member has no way to confirm",
});

/** `act`: which act on this page asks, where aligning is asked for in several places. */
export function useIdentityConfirm(action: ConfirmAction, act = ""): IdentityConfirmState {
  const [confirmWith, setConfirmWith] = useState<ConfirmWith | null>(null);
  const [trip] = useState(() => (action === "align" ? tripFor(act) : null));
  const [confirmed, setConfirmed] = useState(!!trip?.ready);
  const [returnError, setReturnError] = useState(() => (trip?.why ? returnWords(trip.why) : ""));
  // Said once: a reload does not say it again.
  useEffect(() => {
    if (trip?.why) endTrip();
  }, [trip]);
  // By the Back button, a browser may bring this page out as it was kept. Somebody who turned round finds it as they left
  // it, with the reason. After any other end the act may have gone, so the page is loaded afresh to say where it stands.
  useEffect(() => {
    if (action !== "align" || confirmWith !== "google") return;
    const again = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      const why = tripFor(act)?.why;
      if (!why) return window.location.reload();
      setReturnError(returnWords(why));
      endTrip();
    };
    window.addEventListener("pageshow", again);
    return () => window.removeEventListener("pageshow", again);
  }, [action, act, confirmWith]);

  useEffect(() => {
    const token = authToken();
    if (!token) return;
    let alive = true;
    fetch("/api/auth/confirm-methods", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive) return;
        const w = d?.confirmWith;
        // An unreadable answer draws the password box, which is what these
        // screens drew for everybody before this existed.
        setConfirmWith(w === "google" || w === "none" ? w : "password");
      })
      .catch(() => {
        if (alive) setConfirmWith("password");
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const word = params.get("google_confirm");
    if (word === action) setConfirmed(true);
    else if (word === "error" && params.get("for") === action) {
      setReturnError(returnWords(params.get("reason") ?? ""));
    } else return;
    // Off the address bar, so a reload or a shared link does not claim a
    // confirmation the server has since spent.
    params.delete("google_confirm");
    params.delete("for");
    params.delete("reason");
    const rest = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
  }, [action]);

  return { confirmWith, confirmed, returnError, reset: () => setConfirmed(false), leave: action === "align" ? () => setOut(act) : undefined };
}

/**
 * A plain anchor and a full page navigation, like the sign-in button: this
 * starts a redirect to Google, so there is nothing for the router to do.
 */
export function ConfirmWithGoogleButton({ action, onLeave }: { action: ConfirmAction; onLeave?: () => void }) {
  // No destination is sent: the callback returns to the action's own screen.
  const href = `/api/auth/google/start?confirm=${action}`;
  return (
    <a
      href={href}
      onClick={onLeave}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-card-foreground hover:shadow-md transition-shadow"
    >
      <GoogleMark />
      <Trans context="confirm with Google, the button">Confirm with Google</Trans>
    </a>
  );
}

/** The control a member confirms with, in place of the bare password box. */
export function IdentityConfirmField({
  state,
  action,
  password,
  onPassword,
  placeholder,
  inputClassName,
  label,
}: {
  state: IdentityConfirmState;
  action: ConfirmAction;
  password: string;
  onPassword(value: string): void;
  placeholder: string;
  inputClassName: string;
  /** A visible label for the password box (red team U8). */
  label?: string;
}) {
  if (state.confirmWith === "google") {
    return state.confirmed ? (
      <p role="status" className="text-xs text-card-foreground">{i18n._(ITS_YOU)}</p>
    ) : (
      <ConfirmWithGoogleButton action={action} onLeave={state.leave} />
    );
  }
  if (state.confirmWith === "none") {
    return (
      <p className="text-xs text-muted-foreground">
        {i18n._(NO_WAY_TO_CONFIRM)}{" "}
        <a href="/forgot-password" className="underline">
          <Trans context="confirm with Google, link to set a password">Set a password</Trans>
        </a>
      </p>
    );
  }
  const id = `confirm-password-${action}`;
  const input = (
    <input
      id={id}
      type="password"
      autoComplete="current-password"
      aria-label={label ? undefined : placeholder}
      value={password}
      onChange={(e) => onPassword(e.target.value)}
      placeholder={placeholder}
      className={inputClassName}
    />
  );
  if (!label) return input;
  return (
    <span className="flex w-full flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold text-foreground">
        {label}
      </label>
      {input}
    </span>
  );
}

/** Whether the destructive button may be pressed yet. */
export function identityReady(state: IdentityConfirmState, password: string): boolean {
  if (state.confirmWith === "google") return state.confirmed;
  if (state.confirmWith === "none") return false;
  return Boolean(password);
}

/** The body field the route reads: a password for a password member, nothing otherwise. */
export function identityBody(state: IdentityConfirmState, password: string): { password?: string } {
  return state.confirmWith === "google" || state.confirmWith === "none" ? {} : { password };
}
