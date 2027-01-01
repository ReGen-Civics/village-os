/**
 * THE CORNER: your companions, and help (phone doors v4; the lead approved it
 * 25 Nov 2026, https://claude.ai/artifact/ADtgLo9i5uu5DLNrRz2mXL). On a phone
 * it stands bottom LEFT just above the tab bar; from `md` up bottom right in the
 * corner itself. The file keeps its old name (it was the lotus of shortcuts),
 * so every hide rule keyed on `data-mobile-fab` in index.css still holds it.
 *
 * THE PHONE'S CORNER (Rye, 4 Dec 2026: "agents on the left and fab on the
 * right"). Below `md` the companions, their count and the guide anchor bottom
 * left as a whole, rows and all; from `md` up they sit bottom right.
 *
 * FIXES & FEATURES IS ONE OF ITS ROWS (Rye, 7 Dec 2026: "weave in the fixes and
 * features button into the Scarlet button so that when we click on that we see
 * the various character and the fixes and features button which needs a better
 * icon to say what it does"). The phone's own round button on the right is gone:
 * a tap on the companions shows the characters and, nearest the button, Fixes &
 * features with its wrench and spark (FixesMark).
 *
 * INSIDE ADMIN IT IS THE SAME CORNER (the ops request of 23 Dec 2026: "this fab
 * shouldn't be the wrench and star icon this should be the scarlet bird one and
 * then clicking on that would open the list that would show this button"). Admin
 * draws no Layout, so the app's root stands it there on a phone (FixDeskRoot,
 * `overAdmin`): bottom right, over Admin's own bar, the guide's macaw alone on
 * the button, and every row it has anywhere else.
 *
 * EDIT WORDS IS ANOTHER (Rye, 7-8 Dec 2026: "give both page edit and fixes and features buttons within the list when you
 * click on scarlet - do the same for mobile"). For a person who may edit words (and only for them: `useCanEditWords`) the
 * row above Fixes & features is the same switch the account menu, the drawer and the More sheet carry
 * (words/EditWordsMenuRow.tsx): a tap turns Edit words on or off and shuts the menu. Both rows carry a small link to
 * the village's own how-to PDF beside them when Admin has uploaded one (feedback/GuideDownload.tsx).
 *
 * ONE corner element. The lotus used to open a column of shortcuts that
 * repeated the menu, and the profile drew its companions in a corner of their
 * own just above it (#1646). Now the companions ARE the button, standing
 * together with a count of drafts waiting for a yes, and a tap opens:
 *
 *   Your companions   one row each; a row opens the companions panel. The
 *                     personal companion is not one of them: the guide's row
 *                     stands for it (below).
 *   {guide}           ONE row for the village guide (the lead, 27 Nov 2026:
 *                     "Scarlet is Maia and Maia admin all 3 can be scarlet"),
 *                     wearing the personal companion's face, the village's
 *                     macaw by default. It opens the guide's panel: the chat,
 *                     "How things work here" (/map/circles#ask), and for an
 *                     admin "Admin help" (/admin?helper=open, where the Admin
 *                     helper opens; it is never mounted over a member page).
 *                     And "Fixes & features" (the fold of /feedback, 26 Nov
 *                     2026; renamed 4 Dec): a bug, an idea or how something felt, with a
 *                     screenshot drawn on, into the village's own queue. So
 *                     the row opens the panel for everybody now, a visitor
 *                     too, whose help door leads to Work with us.
 *   Sign in           for a visitor.
 *
 * A member with no companions yet, and a visitor, see the guide's spiral in the
 * same spot. A page under Admin that draws the shell leaves the corner to the
 * app root's (components/feedback/FixDeskRoot.tsx; see the Admin branch below).
 *
 * THE FORM IS NOT HOSTED HERE since the hosting move (4 Dec 2026): the guide's
 * door and the round button only call `openGuideFeedback()`, and the app's
 * root opens the form on every page.
 * Everything a shortcut used to offer is a tab or a tile in More (MoreSheet).
 *
 * Ported from regen-civics WizardRadialMenu. Four things are carried over from
 * that implementation on purpose, because each one is a fix for a real failure:
 *
 *  1. pointer-events-none on the positioning container. Closed rows stay mounted
 *     at opacity 0 so the transition can run, which leaves this fixed box
 *     hundreds of pixels tall while nothing is visible. Without this, the box
 *     itself swallows every tap in its corner of the screen even when the
 *     menu is shut. Interactive children re-enable with pointer-events-auto.
 *  2. A hard floor under the bottom offset. Some iOS Safari cases (PWA mode,
 *     embedded web views, landscape) report env(safe-area-inset-bottom) as 0,
 *     and without a floor the FAB disappears behind the tab bar entirely.
 *     The offset rides the safe area so the overlap is the same on every
 *     device: the trigger's lower edge tucks about 1rem into the bar rather
 *     than floating a thumb's width above it.
 *  3. Layering: setup walk z-[80], a card opened from inside a modal z-[75]
 *     (the Gene Keys seal's), modal sheets z-[70], FAB z-[60], scrim z-[55],
 *     tab bar z-50. NOTHING ENFORCES THIS: a shadcn Dialog or Sheet that sets
 *     no tier lands at z-50, tab-bar level, under any modal it was opened
 *     from, and a phone tap shows nothing with no error (live 2026-10-30).
 *     The scrim has to sit between the FAB and the bar, not over both — and a
 *     modal has to clear all three, or the tab bar sits on top of the sheet's
 *     own buttons (the village map's node card shipped that way at z-50).
 *     Since the button shows at every width, the z-50 dialogs (shadcn's
 *     overlays, the hand-rolled aria-modal ones) would sit UNDER it on a desk,
 *     clickable through the backdrop. index.css hides the button while any
 *     modal is up, and a panel that owns this corner while open opts in with
 *     `data-hides-fab` (the launch guide on /journey-to-launch).
 *  4. Plain tap rows rather than a gesture-driven radial. The gesture version
 *     did not survive iOS Safari.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { LogIn, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { hasAdminAccess } from "@/lib/adminAccess";
import { FabTriggerIcon, isGuestRoute } from "@/config/mobileNav";
import { haptic } from "@/lib/haptics";
import { useGuideName } from "@/hooks/useGuideName";
import { CompanionsDialog, Face, Standing, STANDING, draftsWaiting, useCompanions, type GuideDoor } from "@/components/profileDash/companionStanding";
import { SCARLET_LOOK, type CompanionLook, type CompanionView } from "@shared/companionItems";
import { isBareRoute, normalisePath } from "./MobileTabBar";
import { useStepsOutWhileWriting } from "./whileWriting";
import { useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import { useEntranceStands } from "@/lib/entranceStatus";
import { FixesMark } from "@/components/feedback/FooterFixes";
import { GuideDownloadLink, type GuideId } from "@/components/feedback/GuideDownload";
import { EditWordsMark } from "@/components/words/EditWordsMark";
import { setEditing, useCanEditWords, useEditing } from "@/components/words/wordsSwitch";
import { openGuideFeedback } from "@/lib/guideFeedback";

/**
 * Tab bar is h-16 (4rem) of content plus the safe-area pad. Offsetting by that same pad + 3.5rem leaves the
 * trigger's lower edge exactly 0.5rem over the bar's top edge on EVERY phone: the safe area cancels, so a
 * notched phone and a plain one overlap identically instead of drifting apart. Anchored in the corner it
 * belongs in, not hovering a thumb's width above it. Carried as a variable so `md:` can take over from it:
 * from `md` up there is no bar to clear, and the button sits 1.5rem in from the corner itself.
 */
const FAB_BOTTOM = { "--fab-bottom": "max(calc(env(safe-area-inset-bottom, 0px) + 3.5rem), 3.5rem)" } as React.CSSProperties;

/**
 * The founding team's pages: the steward front door, the roles page that
 * opens on the founding section, the application and its status. Quiet,
 * professional, one act each, so the shortcuts button stays off them.
 */
const FOUNDING_ROUTES = ["/steward", "/roles", "/propose-a-role", "/application-status", "/role-applications"];

export function isFoundingRoute(location: string): boolean {
  const here = normalisePath(location);
  return FOUNDING_ROUTES.some((r) => here === r || here.startsWith(`${r}/`));
}

/** Springy easing so rows feel like they pop up out of the corner. */
const SPRING = "cubic-bezier(0.34, 1.4, 0.64, 1)";

/** Where the Admin helper opens from outside Admin (the Admin evolution lane's address). */
export const ADMIN_HELPER_HREF = "/admin?helper=open";
/** Where a member asks the concierge: the village map's search, focused (power/SearchBar.tsx reads the hash). */
export const ASK_GUIDE_HREF = "/map/circles#ask";

/** Inside Admin the shell's corner draws nothing: the app's root stands one for all of Admin (FixDeskRoot). */
export function isAdminRoute(location: string): boolean {
  const here = normalisePath(location);
  return here === "/admin" || here.startsWith("/admin/");
}

export type CornerRow = {
  key: string;
  label: string;
  sub?: string;
  href?: string;
  /** Opens the companions panel instead of navigating. */
  companion?: CompanionView;
  /** The guide's own row: opens the guide's panel (its chat, its help, Admin's helper for an admin). */
  guidePanel?: boolean;
  /** Fixes & features: opens the form over the page as it stands (the app's root hosts it). */
  fixes?: boolean;
  /** Edit words: a switch, drawn only for a person who may edit words (the same one the account menu carries). */
  editWords?: boolean;
  /** The how-to guide whose download link stands beside the row, once the village has uploaded its PDF. */
  download?: GuideId;
  /** The face the row wears, in a circle: a companion's, or the guide's. */
  face?: { look: CompanionLook; url: string | null };
};

/**
 * The page's `t` (useLingui), handed to the pure helpers below. Each sentence is a `msg` descriptor at its call site:
 * a `t({...})` called through an argument is invisible to Lingui's extraction, so those sentences never reached the
 * catalog and never turned Spanish. The value re-export below keeps the English precompile reading this file.
 */
type T = (d: MessageDescriptor) => string;
export { i18n as cornerWordsRuntime } from "@lingui/core";

const waitingWords = (n: number, t: T): string | undefined =>
  n === 0 ? undefined : n === 1 ? t(msg({ message: "One draft waits for your yes", context: "the corner: under a companion's name" })) : t(msg({ message: `${n} drafts wait for your yes`, context: "the corner: under a companion's name" }));

/**
 * The member's personal companion, which the guide's row stands for (the lead, 27 Nov 2026: "Scarlet is Maia and
 * Maia admin all 3 can be scarlet"): it starts as the village's own macaw and answers through the guide.
 */
export function personalCompanion(army: readonly CompanionView[] | null): CompanionView | null {
  return army?.find((c) => c.scope === "personal") ?? null;
}

/**
 * The corner's rows, for who is asking. Pure, so the order and the gates are tested without a page.
 *
 * ONE GUIDE ROW (the lead, 27 Nov 2026: "I should only see (4 my companions + scarlet) and members without
 * Companions would only see Scarlet"). The guide's help, the member's personal companion and Admin's helper used to
 * be three rows; they are one, named with the village guide's name and wearing the personal companion's face (the
 * village's macaw until the member picks another). A member's other companions keep a row each. A tap on the guide
 * opens its panel: the chat, "How things work here", and Admin's helper for an admin. A member with nothing to show
 * there goes straight to the guide's help, and a visitor to the guide on Work with us.
 */
export function cornerRows(o: { signedIn: boolean; admin: boolean; army: readonly CompanionView[] | null; guide: string; t: T; canEditWords?: boolean }): CornerRow[] {
  const rows: CornerRow[] = [];
  const personal = personalCompanion(o.army);
  // The guide's row opens its panel for everybody since "Share feedback" moved in (the fold of /feedback,
  // 26 Nov 2026): the guide's help, the feedback door, and Admin's helper for an admin sit there together.
  // It comes first in the list, above the other companions (Rye, 8 Dec 2026: "Have scarlet come first in the list").
  rows.push({
    key: "guide",
    label: o.guide,
    sub: (personal ? waitingWords(draftsWaiting([personal]), o.t) : undefined) ?? o.t(msg({ message: "Help, and how things work here", context: "the corner: under the guide's row" })),
    guidePanel: true,
    face: guideFace(o.army),
  });
  for (const c of o.army ?? []) {
    if (c === personal) continue;
    rows.push({ key: `companion-${c.id}`, label: c.name, sub: waitingWords(draftsWaiting([c]), o.t), companion: c, face: { look: c.look, url: c.lookUrl } });
  }
  // Fixes & features is woven into the companions' button (Rye, 7 Dec 2026: "weave in the fixes and features button
  // into the Scarlet button so that when we click on that we see the various character and the fixes and features
  // button"). It is the row nearest the button, for everybody, a visitor too; the phone's own round button is gone.
  // Edit words stands just above it (Rye, 7-8 Dec 2026), so Fixes & features stays the row nearest the button. In this list
  // it is for an admin who may edit words and nobody else (Rye, 8 Dec 2026: "have 'edit words' only show for admins").
  if (o.canEditWords && o.admin) {
    rows.push({
      key: "editWords",
      label: o.t(msg({ message: "Edit words", context: "the corner: the row that switches Edit words on or off" })),
      sub: o.t(msg({ message: "Tap any words to change them", context: "the corner: under the Edit words row" })),
      editWords: true,
      download: "editWords",
    });
  }
  rows.push({
    key: "fixes",
    label: o.t(msg({ message: "Fixes & features", context: "the corner: the row that opens the form for a fix or an idea" })),
    sub: o.t(msg({ message: "Report a problem or suggest an idea", context: "the corner: under the Fixes & features row" })),
    fixes: true,
    download: "fixes",
  });
  if (!o.signedIn) rows.push({ key: "signin", label: o.t(msg({ message: "Sign in", context: "the corner: a visitor's row" })), href: "/login" });
  return rows;
}

/**
 * The rows cut into runs: each run of rows with a how-to guide becomes one grid, so their download links line up in one
 * column, and every other row stands alone as before. Pure.
 */
export function segments(rows: readonly CornerRow[]): { grid: boolean; from: number; rows: CornerRow[] }[] {
  const out: { grid: boolean; from: number; rows: CornerRow[] }[] = [];
  rows.forEach((row, i) => {
    const grid = !!row.download;
    const last = out[out.length - 1];
    if (last && last.grid && grid) last.rows.push(row);
    else out.push({ grid, from: i, rows: [row] });
  });
  return out;
}

/** The face the guide wears: the member's personal companion's, or the village's macaw. Pure. */
export function guideFace(army: readonly CompanionView[] | null): { look: CompanionLook; url: string | null } {
  const personal = personalCompanion(army);
  return personal ? { look: personal.look, url: personal.lookUrl } : { look: SCARLET_LOOK, url: null };
}

/**
 * The doors the guide's panel opens on, pure: its help (on Work with us for a visitor), "Fixes &
 * features" for everyone (a bug, an idea or how something felt, with a screenshot; it read "Share
 * feedback" until 4 Dec 2026), and Admin's helper for an admin.
 */
export function guideDoors(o: { admin: boolean; signedIn?: boolean; t: T }): GuideDoor[] {
  const doors: GuideDoor[] = [
    { key: "ask", label: o.t(msg({ message: "How things work here", context: "the guide's panel: the door to the guide's help" })), sub: o.t(msg({ message: "Who to ask, and where things are", context: "the guide's panel: under the help door" })), href: o.signedIn === false ? "/work-with-us" : ASK_GUIDE_HREF },
    {
      key: "feedback",
      label: o.t(msg({ message: "Fixes & features", context: "the guide's panel: the door to the feedback form" })),
      sub: o.t(msg({ message: "A bug, an idea or how something felt, with a screenshot", context: "the guide's panel: under the feedback door" })),
      opens: "feedback",
    },
  ];
  if (o.admin) {
    doors.push({
      key: "admin",
      label: o.t(msg({ message: "Admin help", context: "the guide's panel: the door to Admin's helper, for an admin" })),
      sub: o.t(msg({ message: "Find any setting, or get a change drafted for you to save", context: "the corner: under the Admin helper's row" })),
      href: ADMIN_HELPER_HREF,
      admin: true,
    });
  }
  return doors;
}

/**
 * `overAdmin`: the corner as Admin's own, on a phone (FixDeskRoot). It holds the offset over whichever bar Admin has at
 * its foot (`--fab-bottom`), and the corner then stands bottom right, never tucks, and shows the guide's macaw alone.
 */
export default function MobileFab({ overAdmin }: { overAdmin?: React.CSSProperties } = {}) {
  const { t } = useLingui();
  useStepsOutWhileWriting();
  const [open, setOpen] = useState(false);
  const [location] = useLocation();
  const { user } = useAuth();
  // The same rule as AuthContext's useIsAdmin, read off the user the page already has (no hook to mock).
  const admin = hasAdminAccess(user);
  const { name: guideName } = useGuideName();
  const { army, reread } = useCompanions(!!user);
  const entrance = useEntranceStands(location, !!user);
  // Which panel is open: the companions', or the guide's (its chat, its help, Admin's helper for an admin). The
  // Fixes & features form is not hosted here: the app's root hosts it on every page (components/feedback/FixDeskRoot.tsx).
  const [panel, setPanel] = useState<false | "companions" | "guide">(false);
  // Whether the server says this person may edit words, and whether the switch is on (words/wordsSwitch.ts).
  const canEditWords = useCanEditWords();
  const editing = useEditing();
  const rows = cornerRows({ signedIn: !!user, admin, army, guide: guideName, t, canEditWords });
  const standing = overAdmin ? [] : (army ?? []).slice(0, STANDING);
  const waiting = draftsWaiting(army ?? []);
  // A link to /profile#companions (and the welcome tour) opens the panel once the companions are read.
  useEffect(() => {
    if (army?.length && !overAdmin && window.location.hash === "#companions") setPanel("companions");
  }, [army, overAdmin]);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Set when the menu was opened from the keyboard, so focus can move into it.
  const focusOnOpen = useRef(false);

  const menuItems = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="switch"]') ?? []);

  const toggle = useCallback((e?: React.MouseEvent) => {
    // "press" is 10ms, the number this line used to spell out. The util in
    // client/src/lib/haptics.ts holds the vocabulary now.
    haptic("press");
    // A click with detail 0 came from Enter or Space, not a pointer.
    focusOnOpen.current = !!e && e.detail === 0;
    setOpen((s) => !s);
  }, []);

  // Tap anywhere else to close.
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [open]);

  // Escape to close. Focus goes back to the trigger when it was inside the
  // menu, because the rows leave the tab order as the menu shuts. The open
  // menu is the top layer, so the key it spent closing itself goes no
  // further: BreakGlass listens on `window` and read the same press as
  // "decline the override".
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      const inside = !!menuRef.current?.contains(document.activeElement);
      setOpen(false);
      if (inside) triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Opened from the keyboard: land on the row nearest the trigger, which is
  // the last one, the way a menu button hands focus to its menu.
  useEffect(() => {
    if (!open || !focusOnOpen.current) return;
    focusOnOpen.current = false;
    const items = menuItems();
    items[items.length - 1]?.focus();
  }, [open]);

  // Arrow keys walk the rows; Home and End jump to either end. Only while the
  // menu is open: a shut menu's rows are invisible, and these keys belong to
  // the page again (they scroll it).
  const onMenuKey = (e: React.KeyboardEvent) => {
    if (!open) return;
    const items = menuItems();
    if (!items.length) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = at < 0 ? 0 : (at + 1) % items.length;
    else if (e.key === "ArrowUp") next = at < 0 ? items.length - 1 : (at - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    if (next < 0) return;
    e.preventDefault();
    items[next]?.focus();
  };

  /*
   * IT STEPS ASIDE WHILE A MEMBER READS DOWN THE PAGE. The trigger is a 56px
   * circle over whatever a page puts in its bottom-right corner: the living
   * map's key, a paragraph on /roles (QA pass and sweep, 2026-09-21). Reading
   * down is when that corner holds the thing being read, so it tucks away; a
   * scroll back up, the top of the page, a new page, or a keyboard reaching
   * it brings it back. Never while its menu is open, and never while companions stand in it: they are the
   * member's own, and they stay where they were left.
   */
  const [tucked, setTucked] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 64) {
        setTucked(false);
        last = y;
        return;
      }
      // Hysteresis, so a thumb resting on the glass does not flicker it.
      if (Math.abs(y - last) < 12) return;
      // Never away from a keyboard that has reached it: the scroll that focus itself causes used to
      // tuck it straight back, leaving the focus on nothing visible (QA, 25 Nov 2026).
      if (document.activeElement === triggerRef.current) {
        last = y;
        return;
      }
      setTucked(y > last);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => setTucked(false), [location]);
  // Companions stay put (the lead, 7 Dec 2026: the dock "vanishes when I scroll down; it should stay put").
  // Only the plain round button, with no companion standing in it, still steps aside while reading down.
  const hidden = tucked && !open && !overAdmin && standing.length === 0;

  const guidePanel = panel ? (
    <CompanionsDialog
      onClose={() => {
        setPanel(false);
        reread(); // a yes in the panel changes what waits; the count follows
        window.setTimeout(() => triggerRef.current?.focus(), 0);
      }}
      {...(panel === "guide"
        ? {
            title: guideName,
            doors: guideDoors({ admin: admin && !overAdmin, signedIn: !!user, t }), // Admin's own guide is on its bar
            companions: !!personalCompanion(army),
          }
        : {})}
    />
  ) : null;

  // The portal entrance in front of the page: it is the page then, with its own "I have an account: sign in", and
  // every row here leads behind it (1.3.75's live check: the corner drew over the entrance). The form still opens
  // there when the footer asks: the app's root hosts it (FixDeskRoot).
  if (entrance) return null;
  // The screens that render no tab bar render no FAB either: the trigger is a
  // 56px circle in the bottom-right, and on /login it sat over the right end
  // of the full-width sign-in button. Same list, same reason (mobileNav.ts).
  if (isBareRoute(location) || isGuestRoute(location, !!user)) return guidePanel;
  // The founding team's pages keep their own quiet register and their one act;
  // the button sat over their hero words on a phone (go-live pass, M4).
  if (isFoundingRoute(location)) return guidePanel;
  // Inside Admin the corner on a phone is the app root's (FixDeskRoot), on every Admin page alike, lifted over
  // Admin's own phone bar: /admin draws no Layout, so the shell's corner is never mounted on it, and one owner for
  // all of Admin means a page under /admin/ that does draw the shell never shows two.
  if (isAdminRoute(location) && !overAdmin) return guidePanel;
  // Bottom left on a phone and bottom right from `md` up; in Admin, whose phone corner is on the right, right always.
  const side = overAdmin
    ? { box: "right-4 md:hidden", menu: "right-0 items-end", row: "flex-row", words: "items-end text-right", away: "translate-x-5", main: "col-start-2 justify-self-end", guide: "col-start-1" }
    : { box: "left-4 md:left-auto md:right-6 md:bottom-6", menu: "left-0 md:left-auto md:right-0 items-start md:items-end", row: "flex-row-reverse md:flex-row", words: "items-start md:items-end text-left md:text-right", away: "-translate-x-5 md:translate-x-5", main: "col-start-1 justify-self-start md:col-start-2 md:justify-self-end", guide: "col-start-2 md:col-start-1" };

  return (
    <>
      {/* Focus scrim, between the tab bar (z-50) and the FAB (z-[60]). */}
      <div
        aria-hidden="true"
        className={`fixed inset-0 z-[55] bg-black/45 transition-opacity duration-300 ${
          open ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        style={{ backdropFilter: open ? "blur(2px)" : undefined }}
      />

      <div
        // Rides up clear of the living map's circle peek while one shows (index.css).
        data-mobile-fab
        // Bottom LEFT on a phone (Rye, 4 Dec 2026: "agents on the left and fab on the right"), bottom right from
        // `md` up, where it always stood. The offset is FAB_BOTTOM's.
        className={`fixed bottom-[var(--fab-bottom)] ${side.box} z-[60] flex flex-col items-end pointer-events-none print:hidden`}
        style={overAdmin ?? FAB_BOTTOM}
        data-admin-corner={overAdmin ? "" : undefined}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          ref={menuRef}
          role="menu"
          aria-label={t({ message: "Your companions and help", context: "the corner: the menu, read aloud" })}
          aria-hidden={!open}
          onKeyDown={onMenuKey}
          // THE SHUT MENU TAKES NO ROOM AND IS NOT DRAWN.
          //
          // It used to sit in flow above the trigger at opacity 0, so this
          // fixed box was as tall as every row. The rows depend on sign-in and
          // the brochure switch, which answer after first paint, and a row
          // arriving grew the box upward: Chrome scored that as a layout shift
          // on every page, 0.012 to 0.025 at 390 wide, for a menu nobody could
          // see. Out of flow it cannot move the box, and `invisible` keeps a
          // shut menu out of the shift count entirely. The visibility change
          // waits 400ms on the way out, past the rows' 300ms fade plus their
          // stagger, so closing still animates exactly as before.
          // On a phone the rows rise from the left edge, face nearest the edge; from `md` up from the right, as ever.
          className={`absolute bottom-full ${side.menu} mb-3 flex w-max flex-col gap-2.5 ${
            open ? "visible pointer-events-auto" : "invisible pointer-events-none"
          }`}
          style={{ transition: `visibility 0s linear ${open ? "0s" : "400ms"}` }}
        >
          {(() => {
          const drawRow = (a: CornerRow, i: number, gridRow?: number) => {
            // Nearest the trigger reveals first, so the stack springs upward.
            const delay = open ? `${(rows.length - 1 - i) * 38}ms` : `${i * 18}ms`;
            const shown = open ? "opacity-100 translate-x-0 scale-100" : `opacity-0 ${side.away} scale-90`;
            const base = `group/row flex ${side.row} items-center gap-2.5 outline-none focus-visible:opacity-100`;
            const cls = `${base} transition-[transform,opacity] duration-300 ${shown}`;
            const style: React.CSSProperties = { transitionDelay: delay, transitionTimingFunction: SPRING };

            const inner = (
              <>
                <span className={`flex max-w-[16rem] select-none flex-col ${side.words} rounded-xl border border-border bg-card px-3 py-1.5 shadow-lg transition-colors group-hover/row:bg-muted`}>
                  <span className="flex items-center gap-2 text-sm font-semibold text-card-foreground">
                    {a.label}
                    {a.editWords ? (
                      <span aria-hidden="true" className="ml-auto text-xs font-normal text-muted-foreground">
                        {editing ? t({ message: "On", context: "edit words: the switch's state, on" }) : t({ message: "Off", context: "edit words: the switch's state, off" })}
                      </span>
                    ) : null}
                  </span>
                  {a.sub ? <span className="text-xs text-muted-foreground">{a.sub}</span> : null}
                </span>
                {a.face ? (
                  // Every animal in the corner is a circle (the lead, 27 Nov 2026), the guide's macaw included.
                  <span className="flex shrink-0 rounded-full shadow-lg transition-transform duration-200 group-hover/row:scale-105 group-active/row:scale-95">
                    <Face look={a.face.look} url={a.face.url} size="md" />
                  </span>
                ) : a.fixes || a.editWords ? (
                  // Filled the way the form's own primary buttons are (BTN_PRIMARY in journey/look.ts), so it reads as
                  // the one call in the menu; the wrench and the spark say what it takes. Edit words wears its pencil
                  // on lines in the same round mark.
                  <span className="flex w-12 h-12 flex-shrink-0 items-center justify-center rounded-full border border-notice bg-notice text-background shadow-lg transition-transform duration-200 group-hover/row:scale-105 group-active/row:scale-95">
                    {a.editWords ? <EditWordsMark className="size-6" /> : <FixesMark className="size-6" />}
                  </span>
                ) : (
                  <span className="flex w-12 h-12 flex-shrink-0 items-center justify-center rounded-full border border-border bg-card text-card-foreground shadow-lg transition-transform duration-200 group-hover/row:scale-105 group-active/row:scale-95">
                    {a.key === "signin" ? <LogIn aria-hidden="true" className="size-5" /> : <FabTriggerIcon className="size-5" />}
                  </span>
                )}
              </>
            );

            const closeThenRun = () => {
              // "tick" is 6ms, the number this line used to spell out.
              haptic("tick");
              // Focus goes back to the trigger first, the way Escape does: the rows are about to hide.
              if (menuRef.current?.contains(document.activeElement)) triggerRef.current?.focus();
              setOpen(false);
              if (a.companion) setPanel("companions");
              else if (a.guidePanel) setPanel("guide");
              else if (a.fixes) openGuideFeedback();
              else if (a.editWords) setEditing(!editing);
            };

            if (a.href) {
              return (
                <Link key={a.key} href={a.href} onClick={closeThenRun} className={cls} style={style} role="menuitem" tabIndex={open ? 0 : -1}>
                  {inner}
                </Link>
              );
            }
            if (a.download) {
              // A row with a how-to guide: its main button and the download link are two siblings, never one inside the
              // other, and two cells of the guides' grid (below), so every download link stands in one column whatever
              // each label's width. On a phone the link stands right of the row; from `md` up (rows right-aligned) left.
              const cell = { ...style, gridRow };
              return [
                <button
                  key={a.key}
                  type="button"
                  onClick={closeThenRun}
                  className={`${cls} ${side.main}`}
                  style={cell}
                  role={a.editWords ? "switch" : "menuitem"}
                  aria-checked={a.editWords ? editing : undefined}
                  data-edit-words-row={a.editWords ? "" : undefined}
                  tabIndex={open ? 0 : -1}
                >
                  {inner}
                </button>,
                <span key={`${a.key}-guide`} className={`${side.guide} flex transition-[transform,opacity] duration-300 ${shown}`} style={cell}>
                  <GuideDownloadLink guide={a.download} tone="chip" role="menuitem" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />
                </span>,
              ];
            }
            return (
              <button key={a.key} type="button" onClick={closeThenRun} className={cls} style={style} role="menuitem" tabIndex={open ? 0 : -1}>
                {inner}
              </button>
            );
          };
          return segments(rows).map((seg) =>
            seg.grid ? (
              // The rows with a how-to guide share one two-column grid, so their download links line up (Rye, 8 Dec
              // 2026: "line them up"). A link draws nothing while its guide is not uploaded, and its column then is empty.
              <div key={`guides-${seg.from}`} className="grid grid-cols-[auto_auto] items-center gap-x-1 gap-y-2.5" data-guide-rows="">
                {seg.rows.map((a, j) => drawRow(a, seg.from + j, j + 1))}
              </div>
            ) : (
              seg.rows.map((a, j) => drawRow(a, seg.from + j))
            ),
          );
          })()}
        </div>

        {/* Trigger: the companions standing, or the guide's spiral for anybody without one yet. The ring
            lights up when open, so the state is clear without a label. */}
        <button
          ref={triggerRef}
          type="button"
          onClick={toggle}
          onFocus={() => setTucked(false)}
          data-fab-trigger
          // The welcome tour finds the companions by this id (CompanionWelcome.tsx).
          id={standing.length ? "companions" : undefined}
          // Named properties, never `all`: `all` also animates the visibility
          // this button inherits from the hide rule in index.css, which held
          // it on screen through a dialog's opening and late after it closed.
          // One alignment per branch: with both items-end and items-center on the button, the stylesheet's order
          // picked items-end and the bird sat on the circle's bottom edge (the lead, 26 Nov 2026: "centered").
          className={`relative flex justify-center transition-[transform,opacity,box-shadow] duration-300 motion-reduce:transition-none hover:scale-105 active:scale-95 ${
            standing.length ? "min-h-14 items-end rounded-full p-1.5 pb-2" : "w-14 h-14 items-center rounded-full shadow-xl"
          } ${hidden ? "pointer-events-none scale-0 opacity-0" : "pointer-events-auto"} ${open ? "scale-105" : ""}`}
          style={
            standing.length
              ? { boxShadow: open ? "0 0 0 4px color-mix(in srgb, var(--color-notice) 45%, transparent)" : undefined }
              : {
                  background: "linear-gradient(to top, var(--tone-brand-band, var(--mode-brand-band, #105e5d)), var(--tone-brand, var(--mode-brand, #157f7d)))",
                  boxShadow: open ? "0 0 0 4px rgba(236,177,99,0.45), 0 12px 32px rgba(0,0,0,0.4)" : "0 10px 24px rgba(0,0,0,0.35)",
                }
          }
          aria-label={
            open
              ? t({ message: "Close your companions and help", context: "the corner: the button while open, read aloud" })
              : standing.length === 0
                ? t({ message: "Open help", context: "the corner: the button with no companions, read aloud" })
                : waiting === 0
                  ? t({ message: `Your companions: ${(army ?? []).map((c) => c.name).join(", ")}, and help`, context: "the corner: the button, read aloud" })
                  : t({ message: `Your companions: ${(army ?? []).map((c) => c.name).join(", ")}. ${waiting} waiting for your yes. And help`, context: "the corner: the button, read aloud" })
          }
          aria-expanded={open}
          aria-haspopup="menu"
        >
          {standing.length ? (
            <>
              {standing.map((c, i) => (
                <Standing key={c.id} c={c} lead={i === 0} />
              ))}
              {waiting > 0 ? (
                <span aria-hidden="true" className="absolute -top-1 right-1 inline-flex min-w-5 items-center justify-center rounded-full bg-notice px-1.5 text-xs font-bold leading-5 text-background ring-2 ring-card">
                  {waiting}
                </span>
              ) : null}
              {/* The soft shadow they stand on. */}
              <span aria-hidden="true" className="absolute inset-x-2 bottom-0 -z-10 h-3 rounded-[50%] bg-black/25 blur-[3px]" />
            </>
          ) : (
            <span className="flex items-center justify-center">
              {/* The macaw at 40px in the 56px circle, its ink about 34px across (the lead, 26 Nov 2026: "a bit bigger"). */}
              {open ? <X className="size-8 text-cream" /> : <FabTriggerIcon className="size-10 text-cream drop-shadow-[0_1px_3px_rgba(0,0,0,0.35)]" />}
            </span>
          )}
        </button>
      </div>
      {guidePanel}
    </>
  );
}
