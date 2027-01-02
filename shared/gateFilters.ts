/**
 * THE GATE BOARD'S FILTERS, CHOSEN BY A PERSON (the lead, 30 Nov 2026: "let's also think of many different filters we
 * can add"; and the guardrail: "The platform never filters, ranks or hides anyone on them by itself").
 *
 *   - A filter only HIDES cards. It never reorders them: the order stays people's votes (shared/gateCards.ts).
 *   - Every filter starts OFF (`NO_FILTERS`), and nothing here ever turns one on. A filter is a reviewer's choice for
 *     what they look at now, never a default and never a rule.
 *   - A card the filter cannot judge (an answer the proposal was never asked, a fact the card does not carry) is hidden
 *     only while that filter is on, and the board says how many it shows of how many.
 *
 * The role and "waits on me" filters already stand on the board (gate/boardModel.ts, `waitsOnMeLonger`); these join them.
 * PURE: no clock but the one handed in, no I/O.
 */
import { TRACK, type TrackStage } from "./applicantOnboarding";

/** Where the applicant lives, as the form asks it (shared/proposalPlace.ts, the applicant lane). */
export const LOCATION_CHOICES = ["nearby", "moving", "not_nearby"] as const;
export type LocationChoice = (typeof LOCATION_CHOICES)[number];
export const WOULD_LIVE_CHOICES = ["yes", "later", "no"] as const;
export type WouldLive = (typeof WOULD_LIVE_CHOICES)[number];
/** Years of experience, in the lead's bands: 0 to 2, 3 to 5, 6 to 10, 10 and more. */
export const EXPERIENCE_BANDS = ["0-2", "3-5", "6-10", "10+"] as const;
export type ExperienceBand = (typeof EXPERIENCE_BANDS)[number];
/** How long ago a card arrived: this week, or older than so many days. */
export const ARRIVED_CHOICES = ["week", "older-14", "older-30", "older-60"] as const;
export type ArrivedChoice = (typeof ARRIVED_CHOICES)[number];
export type YesNo = "yes" | "no";

/** The band a number of years falls in; null for an answer never given. */
export function experienceBandOf(years: number | null | undefined): ExperienceBand | null {
  if (typeof years !== "number" || !Number.isFinite(years) || years < 0) return null;
  if (years <= 2) return "0-2";
  if (years <= 5) return "3-5";
  if (years <= 10) return "6-10";
  return "10+";
}

/** What one card carries for the filters. A fact the card does not carry is null or absent: never a guess. */
export interface GateCardFacts {
  stage: TrackStage | null;
  /** When it arrived (ISO), or null. */
  arrived: string | null;
  /** The circles of the roles it is for. */
  circles: readonly string[];
  /** This reader has voted on it (up or down). */
  votedByMe: boolean;
  comments: number;
  hasVoice: boolean | null;
  language: string | null;
  referencesGiven: boolean | null;
  booked: boolean | null;
  location: LocationChoice | null;
  experienceYears: number | null;
  wouldLive: WouldLive | null;
}

export interface GateFilters {
  circle?: string;
  step?: TrackStage;
  arrived?: ArrivedChoice;
  notVotedByMe?: true;
  hasComments?: true;
  hasVoice?: true;
  language?: string;
  referencesGiven?: YesNo;
  booked?: YesNo;
  location?: LocationChoice;
  experience?: ExperienceBand;
  wouldLive?: WouldLive;
}

/** Every filter off: what the board starts with, every time. */
export const NO_FILTERS: GateFilters = Object.freeze({});

/** How many filters are on. */
export const filtersOn = (f: GateFilters): number => Object.values(f).filter((v) => v !== undefined && v !== "").length;

const DAY = 86_400_000;

/** Whether a card stands with these filters. With none on, every card stands. */
export function keepsCard(card: GateCardFacts, f: GateFilters, now: number): boolean {
  if (f.circle && !card.circles.includes(f.circle)) return false;
  if (f.step && card.stage !== f.step) return false;
  if (f.arrived) {
    const at = Date.parse(card.arrived ?? "");
    if (Number.isNaN(at)) return false;
    const days = (now - at) / DAY;
    if (f.arrived === "week" ? days > 7 : days <= Number(f.arrived.split("-")[1])) return false;
  }
  if (f.notVotedByMe && card.votedByMe) return false;
  if (f.hasComments && card.comments <= 0) return false;
  if (f.hasVoice && card.hasVoice !== true) return false;
  if (f.language && card.language !== f.language) return false;
  if (f.referencesGiven && card.referencesGiven !== (f.referencesGiven === "yes")) return false;
  if (f.booked && card.booked !== (f.booked === "yes")) return false;
  if (f.location && card.location !== f.location) return false;
  if (f.experience && experienceBandOf(card.experienceYears) !== f.experience) return false;
  if (f.wouldLive && card.wouldLive !== f.wouldLive) return false;
  return true;
}

/** The steps, in the process's order, for the step filter's choices: the kanban's columns, so never Received, where nobody stands (`trackStates`). */
export const STEP_CHOICES: readonly TrackStage[] = TRACK.filter((s) => s !== "received");
