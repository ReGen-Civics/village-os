/**
 * Which admin tabs exist, as data. Moved out of client/src/pages/Admin.tsx
 * unchanged.
 *
 * This is the file a module contributor has to edit to give their module an
 * admin tab, and until now that meant opening an 11,000-line page to add one
 * line to a list. It is the other half of the split client/src/lib/adminNav.ts
 * already describes: this is everything the panel CAN show, and
 * `filterNavByModules` there decides what this village DOES show. The two stay
 * separate on purpose, so keeping the pure filter testable without rendering
 * anything still costs nothing.
 *
 * It began as a verbatim extraction from that page. It is not one any more:
 * c9a4535 regrouped and reordered every row so the rail reads top to bottom
 * as the order a village is actually set up in, and renamed all of the groups
 * in the process. No tab KEY changed, so every deep link survives; the shape
 * around them did.
 */
import type { LucideIcon } from "lucide-react";
import { Activity, AlertTriangle, BarChart3, Calendar, Circle, Coins, Compass, DoorOpen, FileText, GraduationCap, Handshake, HardDrive, Heart, HelpCircle, Home, Inbox, KeyRound, LogOut, Mail, MapPin, MessageSquare, Moon, Palette, Scale, Sparkles, ToggleLeft, TrendingUp, Users, Users2 } from "lucide-react";
import type { TabBadge } from "@/lib/adminNav";
import { i18n } from "@lingui/core";
import { msg, t } from "@lingui/core/macro";
import { CONTENT_SECTIONS } from "./contentSections";

/**
 * The admin nav, as data.
 *
 * It used to be ~11k characters of hand-copied <button> blocks, which is why
 * it could only ever be one width: every one of the thirty-odd items would
 * have had to learn about collapsing separately. One list renders once, and
 * the rail below decides how wide to draw it.
 *
 * `setup` moves: a front door while the village is still being set up, an
 * ordinary settings row once it is done.
 */
/**
 * The group that holds the Module Library, named once.
 *
 * Seven "module is off" messages in Admin.tsx spelled the old group title
 * into their copy, so renaming the groups sent every one of them to a heading
 * that no longer existed: a founder read "top of The Game menu" while the
 * rail in front of them said something else. Interpolating this means the
 * next reorder cannot leave the copy behind.
 */
export const MODULES_GROUP_TITLE = msg({ message: "What your village runs", context: "admin menu, group heading" });

/** The group that holds Integrations, named once, for the same reason. */
export const CONNECTIONS_GROUP_TITLE = msg({ message: "Connections", context: "admin menu, group heading" });

export type NavItem = { key: string; label: string; icon: LucideIcon; badge?: TabBadge };
export type NavGroup = { title: string; items: NavItem[] };

/**
 * The Setup tab's row. In the garden that address opens the road to launch (the lead, 2 Dec 2026, item 40: Make this
 * yours folds into the road), so before launch the row is named for the road; with the garden off it opens the wizard
 * as it always did, under its old name. After setup it is "Project Settings" either way.
 */
export function setupRowLabel(setupComplete: boolean, garden: boolean): string {
  if (setupComplete) return t({ message: "Project Settings", context: "admin menu, page row for the setup tab once setup is done" });
  return garden ? t({ message: "The road to launch", context: "admin menu, page row for the setup tab before launch, garden on" }) : t({ message: "Make This Yours", context: "admin menu, page row for the setup tab before launch, garden off" });
}

export function navGroups(setupComplete: boolean, garden = false): NavGroup[] {
  return [
    {
      title: t({ message: "Today", context: "admin menu, group heading" }),
      items: [{ key: "home", label: t({ message: "Home", context: "admin menu, page row" }), icon: Home }],
    },
    ...(setupComplete ? [] : [{
      title: t({ message: "Start here", context: "admin menu, group heading" }),
      items: [{ key: "setup", label: setupRowLabel(false, garden), icon: Sparkles }],
    }]),
    {
      // FIRST, because the two BLOCKING items at the top of the launch
      // journey (admin-identities and founder-appointed) both point here, and
      // both used to sit at position four of a twenty-eight item bucket
      // called The Game. A founder cannot delegate anything until the people
      // exist, so the people come first.
      title: t({ message: "Who runs this village", context: "admin menu, group heading" }),
      items: [
        { key: "players", label: t({ message: "Players", context: "admin menu, page row" }), icon: Users },
        { key: "game-roles", label: t({ message: "Power groups", context: "admin menu, page row" }), icon: Users2 },
        { key: "org-chart", label: t({ message: "Org Chart", context: "admin menu, page row" }), icon: Users2 },
        // Proposals side by side (the lead, 20 Nov 2026): beside the chart, because it is about who could hold its roles.
        { key: "compare", label: t({ message: "Compare Proposals", context: "admin menu, page row" }), icon: Scale },
        { key: "role-discover", label: t({ message: "Role discovery", context: "admin menu, page row" }), icon: Compass },
        { key: "art-library", label: t({ message: "Art library", context: "admin menu, page row" }), icon: Palette },
        { key: "handover", label: t({ message: "The Handover", context: "admin menu, page row" }), icon: KeyRound },
        { key: "governance-weights", label: t({ message: "Voting Weights", context: "admin menu, page row" }), icon: Scale },
      ],
    },
    {
      // Everything the outside world reads. The village's own words about
      // itself, its law and its offers, gathered from two groups that were
      // called Content and Site Content and were never distinguishable.
      title: t({ message: "Make it yours", context: "admin menu, group heading" }),
      items: [
        ...CONTENT_SECTIONS.map(s => ({ ...s })),
        // Beside the pages and the menu's words: how often each menu entry was opened (wayfinding lane, 27 Nov 2026).
        { key: "menu-use", label: t({ message: "How The Menu Is Used", context: "admin menu, page row" }), icon: BarChart3 },
        { key: "work-with-us", label: t({ message: "Work With Us", context: "admin menu, page row" }), icon: Handshake },
        { key: "faqs", label: t({ message: "FAQs", context: "admin menu, page row" }), icon: HelpCircle },
        { key: "milestones", label: t({ message: "Build Progress", context: "admin menu, page row" }), icon: Activity },
        // The visit program is edited inside Pages, on the Visit page (cut C6, 27 Nov 2026).
        { key: "investor-summary", label: t({ message: "Investor Summary", context: "admin menu, page row" }), icon: BarChart3 },
      ],
    },
    {
      // INTEGRATIONS IS NOT A NOTIFICATION, and filing it under one was the
      // question that started this reorder. It holds the Stripe keys, the
      // session secret and the assistant key, and SEVEN of the seventeen
      // launch requirements point at it, more than any other tab. It was the
      // second row of a two-row group named after the other one. It leads
      // here, because a mail provider is one connection among several.
      //
      // Email Settings sat beside it until 2026-10-02, and is now the start of
      // Comms Settings, in the Comms group below. Its old key, `email-settings`,
      // still opens that screen (adminTabAliases.ts), so every link to it still lands.
      title: i18n._(CONNECTIONS_GROUP_TITLE),
      items: [{ key: "integrations", label: t({ message: "Integrations", context: "admin menu, page row" }), icon: KeyRound }],
    },
    {
      // What the village DOES. Module Library first: it is the master switch
      // for which of these exist at all, and the dials that shape them follow
      // immediately, because a founder who has just turned something on wants
      // to tune it in the same visit.
      title: i18n._(MODULES_GROUP_TITLE),
      items: [
        // A door, not a tab, since 2026-10-09: the admin Module Library is one
        // page with the public library, and choosing this row lands on
        // /modules (Admin.tsx redirects `?tab=modules`, deep links included).
        { key: "modules", label: t({ message: "Module Library", context: "admin menu, page row" }), icon: ToggleLeft },
        // Second in the group, and directly under the master switch, because
        // it is the answer the rest of the group is FOR (R1, lane N2): which
        // needs this village is taking on, how far it means to get on each,
        // and what does the meeting. It is also step 2 of the Setup Wizard, so
        // this row is where a founder comes back to it once setup is done.
        { key: "needs-admin", label: t({ message: "What This Village Is For", context: "admin menu, page row" }), icon: Heart },
        { key: "variables", label: t({ message: "Game Mechanics", context: "admin menu, page row" }), icon: Activity },
        { key: "season", label: t({ message: "Season", context: "admin menu, page row" }), icon: Circle },
        { key: "seasons-patterns", label: t({ message: "Season Shapes", context: "admin menu, page row" }), icon: Calendar },
        { key: "circles-map", label: t({ message: "Circles & Map", context: "admin menu, page row" }), icon: Circle },
        // Beside the map because it is the ground the map is drawn on: this
        // row is where a founder puts the project on the real Earth.
        { key: "land", label: t({ message: "Where The Land Is", context: "admin menu, page row" }), icon: MapPin },
        // Beside the map on purpose: a hamlet's homes are keyed by the same
        // structure key the map mints, and a gathering's structure keys are
        // what light the map's buildings.
        { key: "housing", label: t({ message: "Housing & Reservations", context: "admin menu, page row" }), icon: Home },
        { key: "events-admin", label: t({ message: "Calendar", context: "admin menu, page row" }), icon: Calendar },
        { key: "quests-admin", label: t({ message: "Quests", context: "admin menu, page row" }), icon: Sparkles },
        { key: "tools-admin", label: t({ message: "Tools", context: "admin menu, page row" }), icon: Handshake },
        // "Material Library", never "Library" (rooms audit, 1 Dec 2026): the Library is a place on the grounds.
        { key: "library-admin", label: t({ message: "Material Library", context: "admin menu, page row" }), icon: Inbox },
        { key: "badges-admin", label: t({ message: "Badges", context: "admin menu, page row" }), icon: GraduationCap },
        { key: "stays-admin", label: t({ message: "Stays & Payments", context: "admin menu, page row" }), icon: Home },
        { key: "exchange-admin", label: t({ message: "Exchange", context: "admin menu, page row" }), icon: TrendingUp },
        { key: "crowdpool-admin", label: t({ message: "Crowdpool", context: "admin menu, page row" }), icon: Coins },
        { key: "calls-admin", label: t({ message: "Calls", context: "admin menu, page row" }), icon: Calendar },
        { key: "intents-admin", label: t({ message: "Introductions", context: "admin menu, page row" }), icon: Handshake },
        { key: "health-admin", label: t({ message: "Village Health", context: "admin menu, page row" }), icon: Activity },
      ],
    },
    {
      // The desks that move value, and the two documents that say what
      // happens to a person's share. Departures sits here rather than under
      // people because opening one is a settlement before it is anything
      // else, and Cycle Close is after the Ledger on purpose: it is the one
      // admin act that releases value, so it follows reading what is held.
      title: t({ message: "Money and agreements", context: "admin menu, group heading" }),
      items: [
        { key: "tokens", label: t({ message: "Tokens", context: "admin menu, page row" }), icon: Coins },
        { key: "ledger", label: t({ message: "Ledger", context: "admin menu, page row" }), icon: BarChart3 },
        // The cash the village owes, and the record of each bank transfer
        // that paid it (0285, 2026-10-30). Beside the Ledger because it is the
        // other book a treasurer keeps, and it never touches the ledger.
        { key: "cash-payouts", label: t({ message: "Cash To Pay Out", context: "admin menu, page row" }), icon: Coins },
        // The pricing desk and the cash budget are one desk each, on the governance
        // Treasury (cut C5, 27 Nov 2026). Their old tab keys redirect there.
        { key: "cycles", label: t({ message: "Cycle Close", context: "admin menu, page row" }), icon: Moon },
        { key: "products", label: t({ message: "Payments", context: "admin menu, page row" }), icon: Handshake },
        { key: "resources-admin", label: t({ message: "How Resources Flow", context: "admin menu, page row" }), icon: Coins },
        { key: "exits-admin", label: t({ message: "Departures", context: "admin menu, page row" }), icon: LogOut },
        { key: "settings", label: t({ message: "Settings", context: "admin menu, money group: the page row for the money settings" }), icon: Coins },
      ],
    },
    {
      // The queues. Nothing here is setup, and all of it is a founder's
      // ordinary week, which is why it stopped being the first thing they
      // see. The guide's two surfaces are at the end of it, still together:
      // what she knows, and what she has asked for.
      title: t({ message: "Day to day", context: "admin menu, group heading" }),
      items: [
        { key: "submissions", label: t({ message: "All Forms", context: "admin menu, page row" }), icon: Inbox },
        { key: "portal-visitors", label: t({ message: "Portal Visitors", context: "admin menu, page row" }), icon: DoorOpen },
        { key: "feedback", label: t({ message: "Feedback", context: "admin menu, page row" }), icon: HelpCircle },
        // ONE queue for every flag a member raises, on the forum or in a
        // message (cut C7, 27 Nov 2026): the same job on the same card. The
        // two old keys, and Quest Claims (a link to the review list, cut C4),
        // keep their addresses in adminTabAliases.ts.
        { key: "reports", label: t({ message: "Reports", context: "admin menu, page row" }), icon: MessageSquare },
        // Whose: the guide's, written in her studio (POST /api/admin/assistant/studio). "Her" named nobody (QA pass 1, item 7).
        { key: "drafts", label: t({ message: "The Guide's Drafts", context: "admin menu, page row" }), icon: Inbox },
        { key: "brain", label: t({ message: "Village Brain", context: "admin menu, page row" }), icon: FileText },
        // What keeps failing, and what to do about each. Last in the queues
        // because it is the queue of last resort: everything on it either
        // retries on its own or is waiting for a person.
        { key: "failures", label: t({ message: "What's Failing", context: "admin menu, page row" }), icon: AlertTriangle },
      ],
    },
    {
      // Village Comms (the comms build spec 6): the village's email, after
      // the week's queues because keeping in touch is ordinary running. Sent
      // mail and Settings show whether or not the comms module is on (a village
      // sets up its sending first, and the post office records every email
      // either way); the other five follow the module (client/src/lib/adminNav.ts).
      title: t({ message: "Comms", context: "admin menu, group heading" }),
      items: [
        { key: "comms-overview", label: t({ message: "Overview", context: "admin menu, page row" }), icon: Activity },
        { key: "comms-journeys", label: t({ message: "Journeys", context: "admin menu, page row" }), icon: Calendar },
        { key: "comms-words", label: t({ message: "Words", context: "admin menu, page row" }), icon: FileText },
        { key: "comms-people", label: t({ message: "People", context: "admin menu, page row" }), icon: Users },
        { key: "comms-letters", label: t({ message: "Letters", context: "admin menu, page row" }), icon: Mail },
        { key: "comms-sent", label: t({ message: "Sent mail", context: "admin menu, page row" }), icon: Inbox },
        { key: "comms-settings", label: t({ message: "Settings", context: "admin menu, comms group: the page row for the comms settings" }), icon: KeyRound },
      ],
    },
    {
      // Reference material, visited rarely and on purpose.
      title: t({ message: "Library and files", context: "admin menu, group heading" }),
      items: [
        { key: "training-modules", label: t({ message: "Training Modules", context: "admin menu, page row" }), icon: GraduationCap },
        { key: "investor-vault", label: t({ message: "Investor Vault", context: "admin menu, page row" }), icon: FileText },
        { key: "uploaded-files", label: t({ message: "Uploaded Files", context: "admin menu, page row" }), icon: HardDrive },
      ],
    },
    ...(setupComplete ? [{
      title: t({ message: "Settings", context: "admin menu, group heading shown after setup is done" }),
      items: [{ key: "setup", label: setupRowLabel(true, garden), icon: Sparkles }],
    }] : []),
  ];
}
