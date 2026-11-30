/**
 * THE TWO LINKS THAT PASS THE ENTRANCE BY A TOKEN OF THEIR OWN, loaded by components/EntranceGate.tsx only when the
 * address carries one, so no page's first view pays for them.
 */
import { EVENT_PASS_PARAM } from "@shared/entrance";
import { forgetEntranceStatusRead } from "@/lib/entranceStatus";

/**
 * An invited guest's link (`/events?pass=`, server/lib/comms/gatheringVars.ts): the pass is traded
 * for a cookie that opens that one gathering, and the page loads again without it in the address.
 */
export function takeEventPass(): void {
  const params = new URLSearchParams(window.location.search);
  const pass = params.get(EVENT_PASS_PARAM);
  if (!pass) return;
  params.delete(EVENT_PASS_PARAM);
  const rest = params.toString();
  const clean = window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash;
  // Whatever the answer, the page loads again: a pass that held opens the gathering, and one that
  // ran out leaves the guest at the entrance, where the status says so.
  void fetch("/api/entrance/event-pass", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pass }) })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => window.location.replace(clean));
}

/**
 * A saved application's private resume link (`/propose-a-role#resume=`, shared/applicationDrafts.ts) opened on a
 * device that has not entered (the lead, 30 Nov 2026): the link passes the entrance by its token, as the confirm and
 * status links do (server/routes/entrance.ts, /api/entrance/resume-pass). The token is traded for this device's
 * entry, once per token in this tab, and the page loads again with the link intact. Answers true while that is under
 * way; a token that does not hold leaves the visitor at the entrance. */
const RESUME_TRIED = "vos_resume_pass";

export function takeResumePass(): Promise<boolean> {
  const m = /^#resume=([A-Za-z0-9_-]{43})$/.exec(window.location.hash);
  if (!m || !window.location.pathname.startsWith("/propose-a-role")) return Promise.resolve(false);
  let tried: string | null = null;
  try {
    tried = window.sessionStorage.getItem(RESUME_TRIED);
    window.sessionStorage.setItem(RESUME_TRIED, m[1]);
  } catch {
    // A tab that keeps no session storage tries once per load, which is all a reload loop needs to end.
  }
  if (tried === m[1]) return Promise.resolve(false);
  return fetch("/api/entrance/resume-pass", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: m[1] }) })
    .then((r) => {
      if (!r.ok) return false;
      forgetEntranceStatusRead();
      window.location.reload();
      return true;
    })
    .catch(() => false);
}
