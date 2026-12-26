/**
 * WHAT `GET /api/admin/road` ANSWERS, as types the server and the road's pages
 * both read. Types only: the view itself is built in server/lib/roadView.ts,
 * whose header says what each state means and what holds the vote back.
 */
import type { Placed, RoadSource, RoadStoneId } from "./roadStones";

export type RoadItemState = "done" | "declined" | "carried" | "partly" | "planted" | "open" | "unknown" | "door";

export interface RoadItem {
  source: RoadSource;
  /** The item's own id in its own source, unchanged. A module need is `<module>/<need>`. */
  id: string;
  stone: RoadStoneId;
  /** How it came to sit there (shared/roadStones.ts). "fallback" means no table knew it. */
  placed: Placed["placed"];
  title: string;
  state: RoadItemState;
  /** True when this item, as it stands, holds the launch vote back. Only a launch row can. */
  blocks: boolean;
  /** One sentence of live detail, where the source has one. */
  detail: string;
  /** Where it is done, as an address a screen links to. */
  fixAt: string | null;
  /** A launch row: blocking, recommended or optional. A seed or a need: required, recommended or optional. */
  weight: "blocking" | "required" | "recommended" | "optional";
  /** The module a need or a module's seed belongs to. */
  module?: string;
  /** A seed's launch row, when it has one. */
  row?: string;
  /** A wizard step's boxes, as `<group>.<key>` of the brand record. */
  fields?: string[];
  /** A launch row that is also a wizard step (shared/roadStones.ts WIZARD_STEP_ROWS): the step it carries. */
  wizard?: string;
  /** A launch row: why it matters, in the registry's own words. */
  why?: string;
  /** A launch row: the words on its fix link. */
  fixLabel?: string;
  /** A launch row a person attests (`manual:`): it takes "mark done" and "take that back". */
  manual?: boolean;
  /** A launch row a founder may decline on the record. */
  declinable?: boolean;
  /** A launch row: the instant a person confirmed or declined it. */
  answeredAt?: string;
  /** A seed: what the setup game says under it. */
  seed?: {
    /** What planting it grants. */
    grants: string;
    cost: string;
    undo: string;
    /** How it is planted by hand, where it can be. */
    byHand: string | null;
    /** A keystone: after launch it takes a second founder's yes. */
    keystone: boolean;
    /** Set on the hosting service, before the village can start. */
    hosting: boolean;
  };
}

export type RoadConditionId = "door" | "opener" | "stones" | "governance" | "roll" | "stewards" | "season" | "handover" | "claimed" | "signed" | "honour";

/** A fact about the stone itself that no row carries. */
export interface RoadCondition {
  id: RoadConditionId;
  title: string;
  met: boolean;
  blocks: boolean;
  proof: string;
  brief: string;
  fixAt: string | null;
  /**
   * True when the stone is not walked until this is met, though the vote does
   * not wait on it: the person reading has signed the membership agreement and
   * been accepted (the Claim stone). It is about the reader, so it counts in no
   * number of the road's.
   */
  holdsStone?: boolean;
}

export interface RoadStone {
  id: RoadStoneId;
  /** Its place on the road, from 1. */
  n: number;
  state: "walked" | "current" | "ahead";
  /** How many things here still hold the vote back. */
  blocking: number;
  /** How many recommended launch rows here are still open. */
  recommended: number;
  /** How many seeds here that the village needs are not planted. */
  seedsOpen: number;
  items: RoadItem[];
  conditions: RoadCondition[];
}

export interface RoadView {
  stones: RoadStone[];
  /** How many of the fourteen are walked. */
  walked: number;
  total: number;
  /** The stone to stand on now, or null when the vote has carried. */
  current: RoadStoneId | null;
  /** Everything that still holds the vote back, across the road. */
  blocking: number;
  recommended: number;
  /** The launch page's own three numbers, so a screen can show they agree. */
  rows: { blockingOpen: number; recommendedOpen: number; carriedByVote: number };
  vote: { carried: boolean; open: boolean; canOpen: boolean };
  /** The checklist is a record and its answers no longer change. */
  frozen: boolean;
}
