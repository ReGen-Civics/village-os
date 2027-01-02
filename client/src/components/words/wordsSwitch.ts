/**
 * THE EDIT WORDS SWITCH, the part of it that ships in the first view (docs/EDIT_WORDS_SPEC.md 2.1 and 8.3).
 *
 * Two small facts, both read here and nowhere else:
 *   - whether the SERVER says this person may edit words. That answer is held once for the whole app by
 *     client/src/i18n/holderWords.ts (the viewer's own keys first, the desk only for a holder), so the menu row costs a
 *     member without the power no request at all, and a role name is never guessed from, and
 *   - whether the person turned the switch on, remembered for this visit only (this tab's session). A new visit starts
 *     off, so Edit words is always something an admin turns on (Rye, 9 Dec 2026: "I want it to be something I have to
 *     turn on first"). It is for admins only: a holder of the power who is not an admin sees none of it.
 *
 * It imports only the holder's answer, so the row in the menus and the root cost a first view a few hundred bytes. Every
 * screen is in EditWords, a lazy chunk the root fetches only while the switch is on.
 */
import { useSyncExternalStore } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { holderIs, useHolder } from "@/i18n/holderWords";
import { hasAdminAccess } from "@/lib/adminAccess";

const DEVICE_KEY = "village:edit-words";

// Until 9 Dec 2026 the switch was remembered on the DEVICE, so it came back on by itself on every visit. That old
// memory is dropped once, here, and the switch now lives in this tab's session.
try {
  window.localStorage.removeItem(DEVICE_KEY);
} catch {
  /* a blocked store holds nothing to drop */
}

let editing = readDevice();
const listeners = new Set<() => void>();
const say = () => listeners.forEach(l => l());

function readDevice(): boolean {
  try {
    return window.sessionStorage.getItem(DEVICE_KEY) === "1";
  } catch {
    return false;
  }
}
function writeDevice(on: boolean): void {
  try {
    if (on) window.sessionStorage.setItem(DEVICE_KEY, "1");
    else window.sessionStorage.removeItem(DEVICE_KEY);
  } catch {
    /* a blocked store: the switch still works for this visit */
  }
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/**
 * The sign-in, or nothing for a page drawn outside the app's sign-in (Admin's header and search drawn on their own): such
 * a page simply may not. useAuth is called on every render either way, so the hooks keep their order.
 */
function useSignIn(): ReturnType<typeof useAuth> | null {
  try {
    return useAuth(); // hook-order-ok: the only hook here, called on every render; useAuth reads the context before it can throw
  } catch {
    return null;
  }
}

/** Whether this person is an admin AND the server says they may edit words. False until it has said so. */
export function useCanEditWords(): boolean {
  const auth = useSignIn();
  const user = auth?.user ?? null;
  const token = user ? (auth?.token ?? null) : null;
  const holder = useHolder();
  return hasAdminAccess(user) && holderIs(token) && holder.may === "yes";
}

/** The keyboard shortcut that turns Edit words on and off: Ctrl Shift E, or Cmd Shift E on a Mac. */
export function isEditWordsShortcut(e: Pick<KeyboardEvent, "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): boolean {
  return e.code === "KeyE" && e.shiftKey && !e.altKey && (e.ctrlKey || e.metaKey);
}


/** Whether the switch is on, in this visit. */
export function useEditing(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => editing,
    () => false
  );
}

export function setEditing(on: boolean): void {
  if (editing === on) return;
  editing = on;
  writeDevice(on);
  say();
}

/** For tests: forget what the device remembers (unless told to keep it). */
export function forgetWordsSwitch(opts: { keepDevice?: boolean } = {}): void {
  editing = opts.keepDevice ? readDevice() : false;
  if (!opts.keepDevice) writeDevice(false);
  say();
}
