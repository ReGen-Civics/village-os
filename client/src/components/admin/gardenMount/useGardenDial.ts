/**
 * WHETHER THIS PERSON IS IN THE GARDEN RIGHT NOW: one answer, read in one place.
 *
 * Two things decide it, and both are read here so that the mount on /admin,
 * the road's redirects and the old doors all give the same answer:
 *
 *   THE VILLAGE'S SWITCH   the dial `platform.admin_garden` (shared/gameVariables.ts,
 *                          its default in ADMIN_GARDEN_DEFAULT), read from the
 *                          same answer every dial is read from, `GET /api/admin/variables`.
 *   THIS PERSON'S CHOICE   "See the old admin dashboard" (the founder, 28 Nov 2026:
 *                          "Okay a 'see the old admin dashboard' button"). Kept in
 *                          this person's own browser, under their own key, until
 *                          they press "Return to the garden".
 *
 * A person is in the garden when the village's switch is on AND they have not
 * chosen the old admin. Nothing here decides who may do what: every page keeps
 * its own route and its own gate.
 *
 * WITH THE SWITCH OFF, ADMIN IS EXACTLY TODAY, and the garden's code is never
 * fetched for that village.
 *
 * The village's last answer is kept on the device, so the next visit opens on it
 * at once, garden or old admin, and the real answer replaces it as soon as it
 * arrives, in either direction. ONLY AN ANSWER IS KEPT. A read that fails or is
 * refused says nothing about the switch: the device goes on with what it was
 * last told, and a device that was never told says so (`phase`), which Admin draws
 * as the garden, the main admin (the founder, 1 Jan 2027). It used to be read as "off", so one failed request
 * put a person in the old admin and kept them there on the next visit too. A
 * reader the variables route refuses is never brought into the garden by it.
 *
 * KEEP THIS FILE SMALL AND FREE OF THE GARDEN'S LOOK. Pages outside Admin (the
 * road's redirects) ask the same question, so it imports nothing from the
 * garden's components and holds no words.
 */
import { useCallback, useEffect, useState } from "react";
import { storedText, writeStored } from "@/lib/safeStorage";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";

export const GARDEN_DIAL = "platform.admin_garden";
/** The village's last answer, kept on this device only. */
export const GARDEN_DIAL_KEPT = "admin.gardenDial";
/** This person's choice of the old admin dashboard, kept on this device under their own key. */
export const GARDEN_OLD_ADMIN_KEY = "admin.gardenOldAdmin";
/**
 * WHETHER THE GARDEN DRAWS THE MODULE LIBRARY IN PLACE (`?tab=modules` inside the Greenhouse). False until the
 * Greenhouse's own build draws it; that build sets this to true in the same change that empties LEAVES_ADMIN
 * (shared/gardenMounts.ts), and groundTabs.test.ts holds the two together.
 */
export const GARDEN_DRAWS_MODULES = true;

/** Said on `window` when a person's choice changes, so every reader on the page answers again at once. */
export const GARDEN_CHOICE_EVENT = "admin-garden-choice";

/** The key one person's choice is kept under: the same shape the garden keeps a person's lens under. */
export function oldAdminKey(personKey?: string): string {
  return personKey ? `${GARDEN_OLD_ADMIN_KEY}:${personKey}` : GARDEN_OLD_ADMIN_KEY;
}

/** Whether this person chose the old admin dashboard, on this device. */
export function oldAdminChosen(personKey?: string): boolean {
  return storedText("local", oldAdminKey(personKey)) === "1";
}

/**
 * Whether somebody on this device is on the old dashboard (chosen by them, or last told by the village's switch), for the
 * moments before it is known who is signed in. client/index.html asks the same of the same keys before the first paint.
 */
export function oldAdminOnDevice(): boolean {
  try {
    return storedText("local", GARDEN_DIAL_KEPT) === "0" || Object.keys(window.localStorage).some((k) => k.startsWith(GARDEN_OLD_ADMIN_KEY) && storedText("local", k) === "1");
  } catch {
    return false;
  }
}

/** Keep this person's choice and tell every reader on the page. */
export function chooseOldAdmin(personKey: string | undefined, old: boolean): void {
  writeStored("local", oldAdminKey(personKey), old ? "1" : "0");
  try {
    window.dispatchEvent(new CustomEvent(GARDEN_CHOICE_EVENT, { detail: { personKey: personKey ?? "", old } }));
  } catch {
    /* a page with no window has nobody to tell */
  }
}

/**
 * A LINK TO A GARDEN PLACE OPENS THE GARDEN (the lead, 8 Dec 2026: shared links to the applicant board must open the
 * new view, not the old dashboard; both dashboards stay for now). An address naming a place (`?place=gate&view=board`)
 * is only ever the garden's, so a person who chose the old admin and follows one is brought back to the garden: their
 * kept choice is set back. "See the old admin dashboard" still takes them out again, and it takes the place out of the
 * address too, so a reload keeps the old dashboard they chose.
 */
export function namesGardenPlace(search: string = typeof window === "undefined" ? "" : window.location.search): boolean {
  return !!new URLSearchParams(search).get("place");
}

/** The address with the garden's place and view taken out: what the old dashboard is shown at. */
export function withoutGardenPlace(search: string): string {
  const q = new URLSearchParams(search);
  q.delete("place");
  q.delete("view");
  const rest = q.toString();
  return rest ? `?${rest}` : "";
}

/** The one rule: the village's switch is on and this person has not chosen the old admin. */
export function inGardenNow(switchOn: boolean, oldChosen: boolean): boolean {
  return switchOn && !oldChosen;
}

/** The dial's value in the variables answer: true, false, or null when the answer does not carry it. */
export function gardenDialFrom(body: unknown): boolean | null {
  const categories = (body as { categories?: unknown } | null)?.categories;
  if (!Array.isArray(categories)) return null;
  for (const c of categories) {
    const variables = (c as { variables?: unknown } | null)?.variables;
    if (!Array.isArray(variables)) continue;
    for (const v of variables) {
      const row = v as { key?: unknown; value?: unknown; default?: unknown } | null;
      if (row?.key !== GARDEN_DIAL) continue;
      const value = row.value ?? row.default;
      return value === true || String(value) === "true";
    }
  }
  return null;
}

/** The village's switch. False until known, and when it cannot be read. */
export function useGardenDial(token: string | null): boolean {
  return useGardenDialState(token).on;
}

/**
 * What this page can draw: `ready` (the switch is known, or this device was told it before), `reading` (the first answer
 * is on its way), `failed` (it did not come), `refused` (the sign-in was not accepted).
 */
export type GardenPhase = "ready" | "reading" | "failed" | "refused";

/** The village's switch, and whether this page has heard the village's own answer yet (or its read failed). */
export function useGardenDialState(token: string | null): { on: boolean; known: boolean; phase: GardenPhase; retry: () => void } {
  const [known, setKnown] = useState(false);
  const [on, setOn] = useState<boolean>(() => storedText("local", GARDEN_DIAL_KEPT) === "1");
  const [phase, setPhase] = useState<GardenPhase>(() => (/^[01]$/.test(storedText("local", GARDEN_DIAL_KEPT) ?? "") ? "ready" : "reading"));
  const [tries, setTries] = useState(0);
  const retry = useCallback(() => {
    setPhase("reading");
    setTries((n) => n + 1);
  }, []);
  useEffect(() => {
    if (!token) return;
    let live = true;
    // Nothing is known from a read that failed, so nothing is kept from it.
    const missed = (why: GardenPhase) => {
      setPhase((was) => (was === "ready" ? was : why));
      setKnown(true);
    };
    fetch(`${API_BASE}/admin/variables`, { headers: authHeaders(token) })
      .then(async (r) => {
        const body = r.ok ? await r.json() : null;
        if (!live) return;
        if (!r.ok) return missed(r.status === 401 || r.status === 403 ? "refused" : "failed");
        const answer = gardenDialFrom(body);
        // An answer that does not carry the dial (an older server) is read as off.
        const next = answer === true;
        writeStored("local", GARDEN_DIAL_KEPT, next ? "1" : "0");
        setOn(next);
        setKnown(true);
        setPhase("ready");
      })
      .catch(() => {
        if (live) missed("failed");
      });
    return () => {
      live = false;
    };
  }, [token, tries]);
  return { on, known, phase, retry };
}

export interface InGarden {
  /** This person is in the garden right now: draw the garden. */
  inGarden: boolean;
  /** The village's switch is on (whatever this person chose). */
  switchOn: boolean;
  /** The village said off (now, or the last time this device heard): there is no garden to go back to. Not known is not off. */
  switchOff: boolean;
  /** This person chose the old admin dashboard on this device. */
  oldChosen: boolean;
  /** The village's own answer has arrived (or its read failed): `switchOn` is no longer the kept one. */
  known: boolean;
  /** What the page can draw now. Always `ready` for a person who chose the old admin: they wait for nothing. */
  phase: GardenPhase;
  /** Read the village's switch again. */
  retry: () => void;
  /** "See the old admin dashboard": this person leaves the garden, remembered on this device. */
  seeOldAdmin: () => void;
  /** "Return to the garden": this person comes back. */
  returnToGarden: () => void;
}

/**
 * The answer for one person. `personKey` is the same key the garden is given for them (their user id), so two
 * people on one device each keep their own choice.
 */
export function useInGarden(token: string | null, personKey?: string): InGarden {
  const { on: switchOn, known, phase, retry } = useGardenDialState(token);
  // A link to a garden place opens the garden: the old choice never shows first (namesGardenPlace above).
  // Answered in the same render a person becomes known, so nothing acts for a moment on somebody else's answer.
  const read = () => ({ who: personKey, old: oldAdminChosen(personKey) && !namesGardenPlace() });
  const [chosen, setChosen] = useState(read);
  const oldChosen = (chosen.who === personKey ? chosen : read()).old;
  useEffect(() => {
    if (namesGardenPlace() && oldAdminChosen(personKey)) chooseOldAdmin(personKey, false);
    const sync = () => setChosen({ who: personKey, old: oldAdminChosen(personKey) });
    sync();
    window.addEventListener(GARDEN_CHOICE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(GARDEN_CHOICE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [personKey]);
  const seeOldAdmin = useCallback(() => {
    // The old dashboard is never shown at a garden address, so a reload, or this hook on its next page, keeps the choice.
    if (namesGardenPlace()) window.history.replaceState(window.history.state, "", `${window.location.pathname}${withoutGardenPlace(window.location.search)}${window.location.hash}`);
    chooseOldAdmin(personKey, true);
  }, [personKey]);
  const returnToGarden = useCallback(() => chooseOldAdmin(personKey, false), [personKey]);
  return { inGarden: inGardenNow(switchOn, oldChosen), switchOn, switchOff: phase === "ready" && !switchOn, oldChosen, known, phase: oldChosen ? "ready" : phase, retry, seeOldAdmin, returnToGarden };
}
