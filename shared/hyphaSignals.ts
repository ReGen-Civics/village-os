/** What a village may tell its space on Hypha, and how each piece stands. The rules are in server/lib/hypha/signals.ts. */

export const SIGNAL_KINDS = ["decision", "season", "moon", "quest"] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];

/** The dial each kind is switched with. */
export const SIGNAL_DIAL: Readonly<Record<SignalKind, string>> = {
  decision: "hypha.signal_decisions",
  season: "hypha.signal_seasons",
  moon: "hypha.signal_moons",
  quest: "hypha.signal_quests",
};

/**
 * before    it had already happened when its kind was switched on, so it is never sent
 * waiting   to be sent, or to be tried again
 * sent      Hypha holds it
 * gave_up   tried for days, or Hypha said it will never take it. A person may ask again
 */
export type SignalState = "before" | "waiting" | "sent" | "gave_up";

export interface SignalView {
  id: string;
  kind: SignalKind;
  state: Exclude<SignalState, "before">;
  title: string;
  attempts: number;
  lastError: string | null;
  url: string | null;
  createdAt: string;
}

export interface AdminSignals {
  on: boolean;
  moduleOn: boolean;
  /** The space named in the village's Hypha address, or null when it names none this can send to. */
  space: string | null;
  hasKey: boolean;
  kinds: Record<SignalKind, boolean>;
  signals: SignalView[];
}
