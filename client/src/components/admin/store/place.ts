/**
 * THE STORE'S OWN PAGES, declared to the garden (gardenMount/placeKit.ts, RELEASE-1 "Release 2"). Read at once by the
 * shell: no React, no data. Each view's address is `/admin?place=store&view=<view>`; the door opens the command centre
 * (`now`, the address it always had), and the three panels that were Now are `books`.
 *
 * Budgets and Mint join the views when their steps land (design/STORE.md 5.3). Until then every old tab
 * stays behind "More rooms", and no `serves` is named: Now replaces no old tab whole.
 */
import { msg } from "@lingui/core/macro";
// The runtime as a value the build keeps, as garden/places.ts does: the build compiles the messages only of a file
// that imports it, and without this line the view names reach the bundle uncompiled and the build fails.
export { i18n as storePlaceRuntime } from "@lingui/core";
import type { PlaceMeta } from "@/components/admin/gardenMount/placeKit";

export const PLACE: PlaceMeta = {
  views: [
    { key: "now", label: msg({ message: "Command centre", context: "the Store, a page: its vitals, what needs you, money in and out, its rooms" }) },
    { key: "books", label: msg({ message: "Held, owed, promised", context: "the Store, a page: what the village holds, owes and has promised" }) },
    { key: "record", label: msg({ message: "The record", context: "the Store, a page: what moved, by whom and when" }) },
    { key: "investors", label: msg({ message: "Investors", context: "the Store, a page: who holds a key to the investor page, and what an investor may see" }) },
    { key: "plans", label: msg({ message: "Capital plans", context: "the Store, a page: links to the village's own planning documents" }) },
    // Rye, 4 Dec 2026: "token sending is in the store with a list of which accounts did what changes and how many total tokens".
    { key: "fix-thanks", label: msg({ message: "Thanks for fixes", context: "the Store, a page: who is owed thanks for the fixes they reported, and sending it" }) },
    // The crowdpool program (Rye, 12 Dec 2026): "When the crowdpooling module is on, a room inside the store in admin to govern the entire process".
    { key: "crowdpool", label: msg({ message: "Crowdpool", context: "the Store, a page: the village's crowdpool campaign, from its settings to the last delivery" }) },
    // Opened by address only: one person's money (`&id=<userId>`), from Find a person or a record row.
    { key: "person", label: msg({ message: "One person", context: "the Store, a page: one person's money" }), hidden: true },
    // Opened by address only: one Moon recap's pay road (`&id=<recapId>`), two people's moves.
    { key: "pay", label: msg({ message: "Pay", context: "the Store, a page: one recap's road from the work to paid" }), hidden: true },
  ],
  first: "now",
  subtitle: msg({ message: "Money: what the village holds, owes and has promised", context: "the Store, the line under its name" }),
  rail: msg({ message: "Find", context: "admin garden, a phone: the button that opens a place's own finder and side tools" }),
};

/** The Store's view keys, as the address names them. */
export type StoreView = "now" | "books" | "record" | "investors" | "person" | "pay" | "plans" | "fix-thanks" | "crowdpool";

export function storeView(view: string): StoreView {
  return view === "books" || view === "record" || view === "investors" || view === "person" || view === "pay" || view === "plans" || view === "fix-thanks" || view === "crowdpool" ? view : "now";
}
