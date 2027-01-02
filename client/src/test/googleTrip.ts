/**
 * Google's part and the server's in a page's test: a confirmation that can be spent once, an act the server refuses until
 * somebody has been confirmed, and the server's own address for the way back.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { comeBack, endTrip } from "@/lib/confirmTrip";
import { confirmReturnUrl } from "../../../server/lib/identityConfirm";

export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const ASKS = { error: "reconfirm_required", message: "These terms carry money, so the village asks you to confirm it is you before you align." };

export function googleServer(confirmWith: "google" | "password" = "google") {
  /** Everything asked for that changes something, in order. */
  const sent: string[] = [];
  const it = {
    sent,
    /** The cookie Google's confirmation leaves, which no page can read. */
    cookie: false,
    /** Confirmed within the last fifteen minutes. */
    fresh: false,
    /** Nothing answers at all. */
    down: false,
    /** An act that asks who it is: refused until they are confirmed. */
    guarded: (then: () => Response | Promise<Response>) => (it.fresh ? then() : json(ASKS, 403)),
    async answer(url: string, init?: { method?: string; body?: string }): Promise<Response | null> {
      if (init?.method && init.method !== "GET") sent.push(`${init.method} ${url}`);
      if (it.down) throw new TypeError("Failed to fetch");
      if (url === "/api/auth/confirm-methods") return json({ confirmWith });
      if (url !== "/api/profile/alignments/confirm") return null;
      if (init?.method !== "POST") return json({ fresh: it.fresh, freshUntil: null, confirmWith });
      const known = confirmWith === "password" ? JSON.parse(init.body ?? "{}").password === "right horse battery" : it.cookie;
      it.cookie = false;
      if (!known) return json({ error: "That Google confirmation has already been used. Confirm with Google again.", message: "That Google confirmation has already been used. Confirm with Google again.", confirmWith }, 403);
      it.fresh = true;
      return json({ success: true, fresh: true, freshUntil: null, confirmWith });
    },
  };
  return it;
}

/** Presses "Confirm with Google" on the page that stands there. */
export async function leaveForGoogle(): Promise<void> {
  const link = await screen.findByRole("link", { name: "Confirm with Google" });
  const stay = (e: Event) => e.preventDefault();
  window.addEventListener("click", stay);
  fireEvent.click(link);
  window.removeEventListener("click", stay);
}

/** The server sends them back to its one screen, and that screen sends them on: the page they then open, in full. */
export function backFromGoogle(said: "yes" | "cancelled" | "not_linked" | "has_password"): string {
  window.history.replaceState(null, "", confirmReturnUrl("align", said === "yes" ? "google_confirm=align" : `google_confirm=error&for=align&reason=${said}`));
  const goOn = comeBack();
  if (goOn) window.history.replaceState(null, "", goOn);
  return window.location.pathname + window.location.search + window.location.hash;
}

/** The Back button, on a browser that kept the page as it was. The page stood there before they left, so it listens by now. */
export async function broughtOutAgain(): Promise<void> {
  await settle();
  window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
}

/** Long enough for anything a page would do by itself. */
export const settle = () => new Promise((r) => setTimeout(r, 260));

export async function standsReady(name: string): Promise<HTMLElement> {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => {
    if (document.activeElement !== button) throw new Error(`the focus is on ${document.activeElement?.outerHTML.slice(0, 120)}`);
  });
  return button;
}

export { endTrip };
