import React, { createContext, useContext, useEffect, useState } from "react";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { TOKEN_KEY, authToken, clearAuthToken } from "@/lib/gameApi";
import { forgetExamplesCache } from "@/components/ExamplesBanner";
import { forgetChatDrafts } from "@/components/chat/draftStore";
import { gateHinted } from "@/lib/entranceStatus";
import { freshPage } from "@/lib/freshPage";
import { writeStored } from "@/lib/safeStorage";
import { signInStorageBlocked, canKeepSignedIn, sessionWriteRefused } from "@/lib/signInStorage";
import { hasAdminAccess, holdsAdminRole } from "@/lib/adminAccess";

export interface User {
  id: string;
  name: string;
  email: string;
  /** member (default) | admin | founder — founder is the master-admin tier. */
  role?: "member" | "admin" | "founder";
  /** The server's answer to "may this account open admin": its own role, or a live power group that carries admin access (client/src/lib/adminAccess.ts). */
  adminAccess?: boolean;
  /** Public name-tag for @mentions and audit views; emails never leak. */
  handle?: string;
  paths: string[];
  contributions: Array<{
    id: string;
    type: string;
    description: string;
    recognitionEarned: number;
    /** What an accepted proposal paid, token by token (server/lib/proposalAward.ts). */
    paid?: Array<{ token: string; name: string; amount: number }>;
    date: string;
  }>;
  quests: any[];
  recognitionBalance: number;
  joinedAt: string;
  bio: string;
  avatar: string | null;
  /** The member's own preferences; `locale` is their saved language (spec i18n US2.4). */
  prefs?: { locale?: string };
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  register: (name: string, email: string, password: string, paths: string[], invite?: string) => Promise<void>;
  updateProfile: (updates: Partial<Omit<User, "id" | "email" | "joinedAt">>) => Promise<void>;
}

/**
 * Whose session a token is, or nothing when it does not read: enough to tell two members apart, as
 * `tokenOwner` does (lib/offlineQueue.ts), without that module on every first page.
 */
function ownerOf(token: string): unknown {
  try {
    return JSON.parse(atob(token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))).userId;
  } catch {
    return null;
  }
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // Synchronous initializer, not an effect: consumers that key off the token
  // (ModuleProvider fetches the module manifest with it) would otherwise see
  // null on first render and fetch an anonymous manifest, flashing NotFound
  // on gated pages before the real one lands.
  // A browser blocking site data used to throw HERE, during the first render
  // of the provider every page mounts under, which is how one blocked setting
  // took the whole app down. A blocked store now reads as no session, which is
  // the truth: nothing was ever stored in it. The member is told why at the
  // moment they try to sign in. See client/src/lib/signInStorage.ts.
  // Through authToken(), which also moves a session still under the old key (R066).
  const [token, setToken] = useState<string | null>(() => authToken());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const storedToken = authToken();
    if (storedToken) {
      validateToken(storedToken);
    } else {
      setLoading(false);
    }
  }, []);

  /*
   * ANOTHER TAB CHANGED THE SESSION. Every request reads the stored token, so a page drawn for one
   * member is read again once the store holds no session or somebody else's. The same member signed in
   * again keeps the page as it is, with the new token, so nothing half written here is dropped.
   */
  useEffect(() => {
    if (!user) return;
    const heard = (e: StorageEvent) => {
      if (e.key !== TOKEN_KEY && e.key !== null) return;
      const now = authToken();
      if (now === token) return;
      if (now && ownerOf(now) === user.id) return setToken(now);
      forgetChatDrafts();
      freshPage();
    };
    window.addEventListener("storage", heard);
    return () => window.removeEventListener("storage", heard);
  }, [user, token]);

  async function validateToken(tk: string) {
    try {
      const res = await fetch("/api/profile", {
        headers: { Authorization: `Bearer ${tk}` },
      });
      if (res.ok) {
        const userData = await res.json();
        setUser(userData);
      } else if (res.status === 401 || res.status === 403) {
        // ONLY a genuine rejection clears the credential. A 500 or a 502
        // while the container restarts used to delete the member's only
        // stored token and sign them out for a server-side blip.
        // A removal that refuses leaves a dead token on disk, and the next
        // load re-validates it and lands right back here. Signing this tab
        // out is still the right move, so the result is read and not acted on.
        clearAuthToken();
        setToken(null);
        forgetExamplesCache();
        // An expired session is a sign-out too: its half-written chat messages leave with it.
        forgetChatDrafts();
      }
    } catch (err) {
      // A dropped connection says nothing about whether the token is valid.
      // Keep it: the next load with signal re-validates and signs them in.
      console.error("Token validation failed:", err);
    } finally {
      setLoading(false);
    }
  }

  async function login(email: string, password: string) {
    // Asked before the password is sent, so a blocked browser costs a member
    // a sentence and never a spent session. Rye's ruling, 2026-09-04: tell
    // them, and tell them how to fix it.
    if (!canKeepSignedIn()) throw new Error(signInStorageBlocked());
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || i18n._(msg({ message: "Login failed", context: "sign-in, error when the server gave no reason" })));
    }
    const data = await res.json();
    // Checked again, because a store can fill between the question and the
    // answer. Nothing below this line runs on a refusal, so no part of the
    // app is left believing the member is signed in.
    if (sessionWriteRefused(writeStored("local", TOKEN_KEY, data.token))) {
      throw new Error(signInStorageBlocked());
    }
    setToken(data.token);
    setUser(data.user);
    // Session-scoped caches that live outside React state have to be dropped
    // here: login is a pure SPA transition with no reload. /api/examples is
    // answered per viewer (preview-lifecycle modules are hidden from
    // non-admins), so an admin who signs in keeps the anonymous answer and
    // loses the banner on every module they are previewing.
    forgetExamplesCache();
  }

  async function register(name: string, email: string, password: string, paths: string[], invite?: string) {
    // Ahead of the request for a sharper reason than login has: registering
    // behind a blocked store would create an account the member cannot reach,
    // and then refuse them at the door of their own village.
    if (!canKeepSignedIn()) throw new Error(signInStorageBlocked());
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // The token from the invitation link somebody followed, when there was one.
      body: JSON.stringify({ name, email, password, paths, ...(invite ? { invite } : {}) }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || i18n._(msg({ message: "Registration failed", context: "sign-up, error when the server gave no reason" })));
    }
    const data = await res.json();
    if (sessionWriteRefused(writeStored("local", TOKEN_KEY, data.token))) {
      throw new Error(signInStorageBlocked());
    }
    setToken(data.token);
    setUser(data.user);
    forgetExamplesCache();
  }

  async function logout() {
    // Tell the server first: without this the token stays valid for its full
    // 30 days and anyone who copied it stays signed in. tokenVersion is the
    // only revocation lever, so this ends every session on every device.
    const tk = authToken();
    if (tk) {
      try {
        await fetch("/api/auth/logout", {
          // save-ok: sign-out must finish whether or not the server hears. A
          // refusal read here could only be reported by keeping somebody in a
          // session they asked to leave, which is the worse of the two.
          method: "POST",
          headers: { Authorization: `Bearer ${tk}` },
          // A line that hangs must not leave them signed in on a page they are walking away from.
          signal: AbortSignal.timeout?.(8_000),
        });
      } catch (err) {
        // Local sign-out still proceeds — an unreachable server must not
        // trap someone in a session they asked to leave.
        console.error("Logout request failed:", err);
      }
    }
    // Signing out never refuses. A store that will not take the removal is
    // no reason to hold somebody in a session they asked to leave.
    clearAuthToken();
    setToken(null);
    setUser(null);
    forgetExamplesCache();
    // Half-written chat messages stay with the person who wrote them (components/chat/draftStore.ts).
    forgetChatDrafts();
    // Where a village keeps an entrance it stands in front of this page now, so the page is read again.
    if (gateHinted()) freshPage();
  }

  async function updateProfile(updates: Partial<Omit<User, "id" | "email" | "joinedAt">>) {
    if (!token) throw new Error(i18n._(msg({ message: "Not authenticated", context: "profile save, error when no one is signed in" })));
    const res = await fetch("/api/profile", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(updates),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || i18n._(msg({ message: "Update failed", context: "profile save, error when the server gave no reason" })));
    }
    const updated = await res.json();
    setUser(updated);
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout, register, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

/** The auth context when one is mounted, undefined otherwise: for a field that only reads who is signed in. */
export function useOptionalAuth(): AuthContextType | undefined {
  return useContext(AuthContext);
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}

/**
 * Whether the signed-in person may reach an admin route, client-side.
 *
 * The MIRROR of `isAdmin` in server/index.ts, which is the authority: a valid
 * member token whose account role is 'admin' or 'founder', or whose holder sits
 * in a live power group that carries admin access. The server works the last
 * one out and sends it as `adminAccess`; `hasAdminAccess`
 * (client/src/lib/adminAccess.ts) is the one place the client reads all three.
 * The shared password authenticates nothing there.
 *
 * `useIsAdmin("account-role")` asks the narrower question, the account's own
 * role and nothing else. It is for a control whose route asks the capability
 * gate, which refuses a member whose admin access comes from a group, so the
 * wider answer would offer them an act the server refuses.
 *
 * It exists because the same expression was being hand-written wherever an
 * admin surface needed it, and a hand-kept copy of a rule is a promise nobody
 * checks. Adding a third role server-side should change one line here, not
 * however many call sites happen to spell it out.
 *
 * WHAT IT IS FOR, and this is the part worth reading: it gates the REQUEST, not
 * only the render. A panel mounted on a member-facing page that fetches an
 * admin route on mount hands every member a 401 in their console on a page they
 * open daily, and a call that cannot succeed should never be made. Gate `load`
 * on this as well as the JSX.
 *
 * `loading` is false while the session resolves, so a panel reading it goes
 * from "not admin" to "admin" on one re-render. Depend on it in the callback
 * that fetches and the fetch follows.
 *
 * ── IT READS THE CONTEXT DIRECTLY, AND FAILS CLOSED WITH NO PROVIDER ────────
 *
 * `useAuth` THROWS outside an AuthProvider, on purpose: a page that forgot the
 * provider is a wiring mistake and should say so loudly. This hook cannot
 * borrow that behaviour, and the reason is what it is for. These panels are
 * being mounted in trees they did not used to live in, so "no provider above
 * me" has to be an answer instead of an exception that takes the whole surface
 * down with it.
 *
 * Measured, not theorised: routing this through `useAuth` turned ten tests red
 * across three Admin files in CI. They render `SetupWizard` bare, the wizard
 * mounts the map panels at step 6, and one throw from a panel unmounted every
 * unrelated field on the page. A gate that can blank the screen it is guarding
 * is worse than the thing it guards against.
 *
 * FALSE IS THE SAFE ANSWER, not a convenient one. With no provider there is no
 * session to read, so the honest reply to "may this person administer" is no.
 * That is the same answer a signed-out visitor gets, and it renders nothing and
 * requests nothing. There is no path here where a missing provider grants
 * anything.
 */
export function useIsAdmin(scope: "admin-access" | "account-role" = "admin-access"): boolean {
  const context = useContext(AuthContext);
  const user = context?.user;
  return scope === "account-role" ? holdsAdminRole(user) : hasAdminAccess(user);
}
