/**
 * Season plans' client half (RC1): read your own plan and the village's page,
 * save a version, file it.
 *
 * Every call carries the member's token. The village page answers 401 to
 * anybody who does not hold terms.read, and the pages say "members read this"
 * in a sentence, so the status travels with the answer.
 */
import type { ConsentState } from "@shared/roleProposalConsent";
import { i18n as appI18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { authToken } from "@/lib/gameApi";
import type { ApplicationStatus } from "@shared/seatApplications";
import type { PlanCommitments, PlanWindowPayload } from "@shared/seasonPlans";
import type { PartSuggestions } from "@shared/seasonPartSuggestions";
import type { CardWords, SeasonalGoal, ServedGoal } from "@shared/seasonPlanWords";

export interface PlanSeasonOut {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string | null;
  /** The season is running already, on the village's own day. */
  begun?: boolean;
  goals: string[];
}

export interface PlanApplication {
  id: string;
  href: string;
  status: ApplicationStatus;
  statusWords: string;
  seats: Array<{ id: string; name: string }>;
  /** Where the circle's consent stands, on an application from a role proposal (village page only): counts, never names. */
  consent?: {
    state: ConsentState;
    words: string;
    asked: number;
    consented: number;
    objected: number;
    closesOn: string | null;
  };
}

export interface HeldSeat {
  id: string;
  name: string;
  termEndsOn: string | null;
  /** Ready to be re-chosen: its own date has come (`termOver`), or the season has turned while it still runs. */
  lapsed: boolean;
  termOver?: boolean;
  /** The application this seating came through, if any. */
  heldThrough?: string | null;
  /** On a role that runs by the moon: the day its own "carry on" opens. The season's is not offered for it. */
  moonAsksOn?: string;
  /** It carries a Power group, and what it lends is off until the role is re-chosen. */
  powersOff?: boolean;
  /** Somebody else was chosen for its place since the term was over, so there is nothing to carry on in. */
  placeTaken?: boolean;
  /** The commitment that application's agreement names, on the member's own read. Absent on an older server. */
  agreedPct?: number | null;
}

export interface MinePayload {
  season: PlanSeasonOut | null;
  window: PlanWindowPayload | null;
  plan: {
    version: number;
    aim: string | null;
    servesGoal: string | null;
    /** Every goal served, with how it helps. Absent from a server before the player card. */
    servesGoals?: ServedGoal[];
    seasonalGoals?: SeasonalGoal[];
    commitments: PlanCommitments;
    handingBack: string[];
    savedOn: string;
  } | null;
  filed: { version: number; filedOn: string | null } | null;
  changedSinceFiling?: boolean;
  /** They have asked for a role in this season, which counts as having filed. */
  sent?: boolean;
  heldSeats: HeldSeat[];
  applications: PlanApplication[];
  questsThisMoon: { done: number };
  /** False for a reader below the member rung: applying is not open to them yet. */
  mayApply?: boolean;
  /** Quests a moon and measures from the member's seats. Shown as suggestions, never saved for them. */
  suggestions?: PartSuggestions | null;
  /** The newest card words, carried from an earlier season until this one has its own. */
  cardWords?: CardWords | null;
  /** This moon's load, 1 (Healthy) to 5 (Heavy), or null when not set. */
  moonLoad?: MoonLoadOut | null;
}

export interface MoonLoadOut {
  cycleId: string;
  level: number;
}

export interface PlanCard {
  userId: string;
  name: string;
  handle: string | null;
  filed: boolean;
  /** They have asked for a role in this season, which counts as having filed. */
  sent?: boolean;
  filedOn: string | null;
  changedSinceFiling: boolean;
  seats: Array<{ id: string; name: string }>;
  handingBack: Array<{ id: string; name: string }>;
  applications: PlanApplication[];
  waiting: boolean;
  aim: string | null;
  servesGoal: string | null;
  servesGoals?: ServedGoal[];
  seasonalGoals?: SeasonalGoal[];
  questsThisMoon: { done: number; min: number | null; max: number | null };
  measures: Array<{ measure: string; target: string | null }>;
}

export interface VillagePayload {
  season: PlanSeasonOut | null;
  window: PlanWindowPayload | null;
  people: PlanCard[];
  filedCount: number;
  memberCount: number;
  notFiled: Array<{ userId: string; name: string; handle: string | null }>;
  /** Members who hold a role now, and how many of them have proposed for the season (an application, or every role handed back). */
  holderCount?: number;
  proposedCount?: number;
  /** The role holders who have not, by name, with the roles they hold. */
  notProposed?: Array<{ userId: string; name: string; handle: string | null; roles: string[] }>;
}

export interface PlanBody {
  aim: string;
  servesGoal: string | null;
  servesGoals?: ServedGoal[] | null;
  seasonalGoals?: SeasonalGoal[] | null;
  commitments: PlanCommitments;
  handingBack: string[];
}

export type PlanAnswer<T> = { ok: true; data: T } | { ok: false; status: number; error: string; field?: string };

const headers = (): Record<string, string> => {
  const t = authToken();
  return { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) };
};

async function call<T>(path: string, method: "GET" | "PUT" | "POST" = "GET", body?: unknown): Promise<PlanAnswer<T>> {
  try {
    const res = await fetch(path, { method, headers: headers(), ...(body !== undefined ? { body: JSON.stringify(body) } : method === "POST" ? { body: "{}" } : {}) });
    const out = await res.json().catch(() => null);
    if (!res.ok) {
      return { ok: false, status: res.status, error: String(out?.message ?? out?.error ?? appI18n._(msg({ message: "Something went wrong. Try again", context: "season plans: a read or save failed and the server gave no reason" }))), field: out?.field };
    }
    return { ok: true, data: out as T };
  } catch {
    return { ok: false, status: 0, error: appI18n._(msg({ message: "Nothing answered. Check your connection and try again", context: "season plans: a read or save got no answer from the network" })) };
  }
}

export const fetchMine = () => call<MinePayload>("/api/season-plans/mine");
export const saveMine = (body: PlanBody) => call<MinePayload>("/api/season-plans/mine", "PUT", body);
/**
 * The card's own editor: only the groups it names are saved, everything else
 * carries from the newest version. Leave a group out to keep it; null clears it.
 */
export interface CardBody {
  servesGoals?: ServedGoal[] | null;
  seasonalGoals?: SeasonalGoal[] | null;
  cardWords?: CardWords | null;
}
export const saveCard = (body: CardBody) => call<MinePayload>("/api/season-plans/mine/card", "PUT", body);
/** This moon's load, a whole number from 1 (Healthy) to 5 (Heavy). */
export const saveMoonLoad = (level: number) => call<{ moonLoad: MoonLoadOut }>("/api/season-plans/mine/load", "PUT", { level });
export const fileMine = () => call<MinePayload>("/api/season-plans/mine/file", "POST");
export const fetchVillage = (handle?: string) =>
  call<VillagePayload>(handle ? `/api/season-plans?handle=${encodeURIComponent(handle)}` : "/api/season-plans");
