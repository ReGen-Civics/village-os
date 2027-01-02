/**
 * THE GUIDE'S SEAT IN THE GARDEN: five facts two components share without importing each other.
 *
 * Admin's helper host (../AdminHelperHost.tsx) owns the guide: her conversation's wiring, the changes she prepared
 * and the one save bar. The garden's frame owns where she sits: a slot beside what you see, closed, docked or
 * expanded, kept per person (../garden/frame.tsx). The host is part of Admin's own chunk and must not pull the
 * garden's code into it, and the garden must not know how the guide is wired. So they meet here:
 *
 *   the seat      where the garden says she stands, and the way to move her. Offered by the garden's side
 *                 (./GardenGuide.tsx, `useGuideInGarden`), which is mounted for as long as the garden is.
 *   the slot      the element the frame gives her, while it is drawn (`GuideSlot`). The host draws her into it.
 *   present       whether the village's dock is on, as the host last heard it. Off, the frame keeps her slot shut.
 *   asked         a person asked for her (the header's "Ask your guide", Ctrl+/, "Open the guide"). Only then does she
 *                 take the keyboard: a page that opens with her already in its panel keeps it.
 *   first meeting whether this is a new village's first evening, as the garden found. Her first words are then the welcome.
 *
 * One page, one garden, one host: these are single values, never lists. Nothing here is kept between visits.
 */
import { useSyncExternalStore } from "react";

/** Where she stands in the garden's frame. The same three words as the frame's own (../garden/frame.tsx). */
export type GuideSeatState = "closed" | "docked" | "expanded";

let seatState: GuideSeatState | null = null;
let seatMove: ((next: GuideSeatState) => void) | null = null;
let slot: HTMLElement | null = null;
let present = false;
let asked = 0;
let askWaits = false;
let firstMeeting = false;

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The garden's side says where she stands and how to move her. `null` when the garden goes. */
export function offerGuideSeat(state: GuideSeatState | null, move: ((next: GuideSeatState) => void) | null): void {
  if (seatState === state && seatMove === move) return;
  seatState = state;
  seatMove = move;
  tell();
}

/** Move her: open her at the side, let the conversation lead, or close her. Nothing happens with no garden around. */
export function moveGuideSeat(next: GuideSeatState): void {
  if (seatState === "closed" && next !== "closed") wantGuide();
  seatMove?.(next);
}

function wantGuide(): void {
  asked += 1;
  askWaits = true;
  tell();
}

/** A person asked for her by name: she is opened where she was closed, and either way her box takes the keyboard. */
export function askForGuide(): void {
  if (seatState === "closed") moveGuideSeat("docked");
  else wantGuide();
}

/** Grows each time a person asks for her. */
export function useGuideAsked(): number {
  return useSyncExternalStore(subscribe, () => asked, () => 0);
}

/** Whether a person's ask is still to be answered with the keyboard; answering it once spends it. */
export function takeGuideAsk(): boolean {
  const was = askWaits;
  askWaits = false;
  return was;
}

/** The element the frame gives her. A ref callback: React hands it the element, and `null` when the slot goes. */
export function setGuideSlot(el: HTMLElement | null): void {
  if (slot === el) return;
  slot = el;
  tell();
}

/** The host says whether the village's dock is on. */
export function setGuidePresent(on: boolean): void {
  if (present === on) return;
  present = on;
  tell();
}

/** Where the garden says she stands, or `null` with no garden mounted. */
export function useGuideSeatState(): GuideSeatState | null {
  return useSyncExternalStore(subscribe, () => seatState, () => null);
}

/** The frame's slot for her, while it is drawn. */
export function useGuideSlot(): HTMLElement | null {
  return useSyncExternalStore(subscribe, () => slot, () => null);
}

/** Whether the village's dock is on, as the host last heard it. */
export function useGuidePresent(): boolean {
  return useSyncExternalStore(subscribe, () => present, () => false);
}

/** The garden's side says this is a new village's first evening (../gardenMount/useFirstEvening.ts): her first words are the welcome. */
export function setFirstMeeting(on: boolean): void {
  if (firstMeeting === on) return;
  firstMeeting = on;
  tell();
}

/** Whether this is a new village's first evening, as the garden said. */
export function useFirstMeeting(): boolean {
  return useSyncExternalStore(subscribe, () => firstMeeting, () => false);
}

/** For tests: back to a page with no garden and no host. */
export function resetGuideSeatForTests(): void {
  seatState = null;
  seatMove = null;
  slot = null;
  present = false;
  asked = 0;
  askWaits = false;
  firstMeeting = false;
  tell();
}
