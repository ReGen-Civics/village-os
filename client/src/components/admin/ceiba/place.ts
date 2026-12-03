/**
 * THE CEIBA: the road to launch, as the garden's own place (the overseer, 29 Nov 2026: "the fourteen stones are the
 * Ceiba's own views").
 *
 *   road        the stone list: the fourteen stones in order, each with where it stands. The door opens it.
 *   <stone>     one stone's page (host, claim, ... vote): what it is for, and every control that sits on it.
 *
 * The fourteen stone views are opened by their address and from the trail on the page's rail, so the place's row
 * holds one button and the rail holds the stones (a row of fifteen would say the trail twice). With the garden off,
 * a view opens on the road's own page (`whenOff`), which sends a person off the garden to the old launch page.
 *
 * The keys are the stones' ids (shared/roadStones.ts), held equal by ./place.test.ts.
 */
export { i18n as ceibaPlaceRuntime } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [
    { key: "road", label: msg({ message: "The road", context: "road to launch, back to the road" }) },
    { key: "host", label: msg({ message: "Host", context: "road to launch, stone name" }), hidden: true },
    { key: "claim", label: msg({ message: "Claim", context: "road to launch, stone name" }), hidden: true },
    { key: "name", label: msg({ message: "Name it", context: "road to launch, stone name" }), hidden: true },
    { key: "purpose", label: msg({ message: "Say what it is for", context: "road to launch, stone name" }), hidden: true },
    { key: "modules", label: msg({ message: "Choose what runs", context: "road to launch, stone name" }), hidden: true },
    { key: "agreements", label: msg({ message: "Agree how you decide and part", context: "road to launch, stone name" }), hidden: true },
    { key: "people", label: msg({ message: "Bring your first people", context: "road to launch, stone name" }), hidden: true },
    { key: "seating", label: msg({ message: "Seat the people", context: "road to launch, stone name" }), hidden: true }, // voice-ok: the stone's name as the plan gives it, a verb
    { key: "connect", label: msg({ message: "Connect", context: "road to launch, stone name" }), hidden: true },
    { key: "money", label: msg({ message: "Set the money", context: "road to launch, stone name" }), hidden: true },
    { key: "honour", label: msg({ message: "Honour what came before", context: "road to launch, stone name" }), hidden: true },
    { key: "rehearse", label: msg({ message: "Rehearse", context: "road to launch, stone name" }), hidden: true },
    { key: "handover", label: msg({ message: "Hand over", context: "road to launch, stone name" }), hidden: true },
    { key: "vote", label: msg({ message: "The vote", context: "road to launch, stone name" }), hidden: true },
  ],
  first: "road",
  subtitle: msg({ message: "The road to launch: fourteen stones to the vote that starts the Game", context: "admin garden, the Ceiba's line under its name" }),
  whenOff: "/admin/road/{view}",
  // ONE SETUP JOURNEY (the lead, 2 Dec 2026, item 40): in the garden the old Setup tab's address opens the road, marked
  // so the road opens the right stone (client/src/components/road/roadDoor.ts). With the garden off it opens as it did.
  serves: { setup: { view: "road", params: { from: "setup" } } },
};
