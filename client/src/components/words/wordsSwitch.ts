/**
 * THE EDIT WORDS SWITCH, the part of it that ships in the first view (docs/EDIT_WORDS_SPEC.md 2.1 and 8.3).
 *
 * Two small facts, both read here and nowhere else:
 *   - whether the SERVER says this person may edit words. That answer is held once for the whole app by
 *     client/src/i18n/holderWords.ts (the viewer's own keys first, the desk only for a holder), so the menu row costs a
 *     member without the power no request at all, and a role name is never guessed from, and
 *   - whether the person turned the switch on, remembered on this device.
 *
 * It imports only the holder's answer, so the row in the menus and the root cost a first view a few hundred bytes. Every
 * screen is in EditWords, a lazy chunk the root fetches only while the switch is on.
 */
import { useSyncExternalStore } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { holderIs, useHolder } from "@/i18n/holderWords";

const DEVICE_KEY = "village:edit-words";

let editing = readDevice();
const listeners = new Set<() => void>();
const say = () => listeners.forEach(l => l());

function readDevice(): boolean {
  try {
    return window.localStorage.getItem(DEVICE_KEY) === "1";
  } catch {
    return false;
  }
}
function writeDevice(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(DEVICE_KEY, "1");
    else window.localStorage.removeItem(DEVICE_KEY);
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

/** Whether the server says this person may edit words. False until it has said so. */
export function useCanEditWords(): boolean {
  const auth = useAuth();
  const token = auth.user ? (auth.token ?? null) : null;
  const holder = useHolder();
  return holderIs(token) && holder.may === "yes";
}

/** Whether the switch is on, on this device. */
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
