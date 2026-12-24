/**
 * THE PORTAL ENTRANCE'S STATUS ON THIS DEVICE, asked once per page load and shared by everyone who needs it: the
 * gate that draws the portal (components/EntranceGate.tsx), the front door's "in use" reads
 * (lib/areasInUseReads.ts) and the guide's name (hooks/useGuideName.ts), which must not ask the server anything the
 * entrance would refuse. Entering reloads the
 * page, which asks again.
 */
import { useEffect, useState } from "react";
import { ENTRANCE_EARLY_READ, ENTRANCE_HINT_ATTR, ENTRANCE_HINT_OUTSIDE, GATE_HINT_COOKIE, pageBehindEntrance, type EntranceStatus } from "@shared/entrance";
import { setVillageWords } from "@/i18n/villageWords";
import { authToken } from "@/lib/gameApi";

let statusRead: Promise<EntranceStatus | null> | null = null;

const askStatus = (): Promise<EntranceStatus | null> =>
  fetch("/api/entrance", { credentials: "same-origin" })
    .then((r) => (r.ok ? (r.json() as Promise<EntranceStatus>) : null))
    .catch(() => null);

/**
 * The read the page's own script started before the bundle ran (client/index.html, shared/entrance.ts), taken once.
 * Null when the page started none: a member, a village with no entrance, an older shell.
 */
function earlyRead(): Promise<EntranceStatus | null> | undefined {
  const w = globalThis as unknown as Record<string, Promise<EntranceStatus | null> | undefined>;
  const p = w[ENTRANCE_EARLY_READ];
  w[ENTRANCE_EARLY_READ] = undefined;
  return p;
}

/** The entrance's status, or null when it could not be read. */
export function readEntranceStatus(): Promise<EntranceStatus | null> {
  if (!statusRead) {
    const early = earlyRead();
    // An early read that failed is asked once more, the ordinary way.
    statusRead = (early ? early.then((s) => s ?? askStatus(), askStatus) : askStatus()).then((s) => {
      // The village's own sentences at the entrance come with the answer that draws it.
      for (const [locale, words] of Object.entries(s?.words ?? {})) setVillageWords(locale, words);
      return s;
    });
  }
  return statusRead;
}

/**
 * Whether the page itself said the entrance stands in front of it for this device, and no sign-in is stored: the
 * entrance is very likely this visit's page. A hint for what to fetch first, never the gate (shared/entrance.ts).
 */
export function entranceLikely(): boolean {
  return typeof document !== "undefined" && document.documentElement.getAttribute(ENTRANCE_HINT_ATTR) === ENTRANCE_HINT_OUTSIDE && !authToken();
}

/** The same, for the page at `location`: a few pages stand in front of the entrance (signing in, the legal pages). */
export const entranceAhead = (location: string): boolean => entranceLikely() && pageBehindEntrance(location);

/** Whether the server said, on this page's own response, that the village keeps an entrance. */
export function gateHinted(): boolean {
  try {
    return document.cookie.split(";").some((c) => c.trim() === `${GATE_HINT_COOKIE}=1`);
  } catch {
    return true;
  }
}

/**
 * Whether this device may ask past the portal: no entrance kept, or one it has entered whose short look is not over.
 * Unreadable: no. A signed-in member is always past it; callers ask only for a visitor.
 *
 * A look the server has closed (`look.over`) is NOT past it: the device entered, so `entered` is true, but every read
 * past the entrance answers 401 `code_required` until the code comes. The QA visitor's console on 9 Dec 2026 held
 * five such 401s on /roles (the guide's name, the front door's four "in use" reads), each asked because this said yes.
 */
export async function pastTheEntrance(): Promise<boolean> {
  if (!gateHinted()) return true;
  const status = await readEntranceStatus();
  return !!status && (!status.required || (status.entered && !status.look?.over));
}

/**
 * Whether the portal entrance stands in front of this page for this visitor (or may, while its status is read), so
 * a piece of the shell that leads behind it can step aside: the entrance is the page then, and it carries its own
 * way in. False for a member, on a page in front of the entrance, and wherever the village keeps none.
 */
export function useEntranceStands(location: string, signedIn: boolean): boolean {
  const behind = !signedIn && pageBehindEntrance(location) && gateHinted();
  const [past, setPast] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    if (!behind) return;
    let live = true;
    void pastTheEntrance().then((p) => live && setPast(p));
    return () => {
      live = false;
    };
  }, [behind]);
  return behind && past !== true;
}

/** For tests: forget the status. */
export function forgetEntranceStatusRead(): void {
  statusRead = null;
}

/**
 * Whether this device is a visitor with a profile (a verified address at the entrance, shared/visitorProfile.ts),
 * for the header's "Your visit" link. Asks nothing while the village keeps no entrance, and nothing for a member.
 */
export function useVerifiedVisitor(signedIn: boolean): boolean {
  const [visitor, setVisitor] = useState(false);
  useEffect(() => {
    if (signedIn || !gateHinted()) return;
    let live = true;
    void readEntranceStatus().then((s) => live && setVisitor(!!s?.verifiedVisitor));
    return () => {
      live = false;
    };
  }, [signedIn]);
  return visitor && !signedIn;
}

/**
 * Whether the village keeps an entrance, for an admin's words about who a public module reaches (the lead,
 * 7 Dec 2026): "Nobody reaches it without passing the entrance" is true only while it does. False until read.
 */
export function useEntranceKept(): boolean {
  const [kept, setKept] = useState(false);
  useEffect(() => {
    let live = true;
    void readEntranceStatus().then((s) => live && setKept(!!s?.required));
    return () => {
      live = false;
    };
  }, []);
  return kept;
}
