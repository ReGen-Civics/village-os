/**
 * THE EDIT WORDS SWITCH, the part of it that ships in the first view (docs/EDIT_WORDS_SPEC.md 2.1 and 8.3).
 *
 * Two small facts, both read here and nowhere else:
 *   - whether the SERVER says this person may edit words (it is asked once per sign-in, `GET /api/words-desk`: a 200 with
 *     `on` true is a yes; the 403, a 401 or `on` false is a no; a failed request is a no for now, never a guess from a
 *     role name), and
 *   - whether the person turned the switch on, remembered on this device.
 *
 * It imports nothing but the house's fetch helper, so the row in the menus and the root cost a first view a few hundred
 * bytes. Every screen is in EditWords, a lazy chunk the root fetches only while the switch is on.
 */
import { useEffect, useSyncExternalStore } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { gameFetch } from "@/lib/gameApi";

const DEVICE_KEY = "village:edit-words";

type Answer = "unknown" | "asking" | "yes" | "no";
let answer: Answer = "unknown";
let askedFor: string | null = null;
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

/** Ask the server once for this sign-in. A person who signs out and in again is asked again. */
function ask(token: string): void {
  if (askedFor === token) return;
  askedFor = token;
  answer = "asking";
  void (async () => {
    let next: Answer = "no";
    try {
      const res = await gameFetch("/api/words-desk");
      if (res.ok) {
        const body = (await res.json()) as { on?: unknown };
        next = body?.on === true ? "yes" : "no";
      }
    } catch {
      next = "no";
    }
    if (askedFor !== token) return;
    answer = next;
    say();
  })();
}

/** Whether the server says this person may edit words. False until it has said so. */
export function useCanEditWords(): boolean {
  const auth = useAuth();
  const token = auth.user ? (auth.token ?? null) : null;
  useEffect(() => {
    if (token) ask(token);
    else if (askedFor !== null) {
      askedFor = null;
      answer = "unknown";
      say();
    }
  }, [token]);
  const now = useSyncExternalStore(
    subscribe,
    () => answer,
    () => "unknown" as Answer
  );
  return !!token && now === "yes";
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

/** For tests: forget what the server said (and, unless told to keep it, what the device remembers). */
export function forgetWordsSwitch(opts: { keepDevice?: boolean } = {}): void {
  answer = "unknown";
  askedFor = null;
  editing = opts.keepDevice ? readDevice() : false;
  if (!opts.keepDevice) writeDevice(false);
  say();
}
