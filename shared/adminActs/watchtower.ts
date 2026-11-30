/**
 * THE SUN WATCHTOWER: the village's vitals, one look (the lead, 29 Nov 2026: "clicking on this goes to the place where
 * all village vitals are found and they all link to their buildings to dig in deeper").
 *
 * Nothing here writes. Each vital is read through the route its own building reads, behind that building's gate, and
 * opens that building to dig in (client/src/components/admin/watchtower/). So the one row is a read.
 */
import { inPlace } from "./types";

export const WATCHTOWER_ACTS = inPlace("watchtower", [
  {
    id: "watchtower.vitals.read", parity: ["A1"], tab: "home", power: "admin",
    title: "The village's vitals",
    help: "The village's status at a glance: what needs you, applications, money, the season, the road to launch, mail, health and agents. Each one opens its own building.",
    synonyms: ["vitals", "status", "overview", "at a glance", "dashboard", "how is the village", "watchtower"],
  },
]);
