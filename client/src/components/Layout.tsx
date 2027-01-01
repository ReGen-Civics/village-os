import { Link, useLocation } from "wouter";
import { announceMobileMenu } from "@/lib/mobileMenuState";
import { lateExtra } from "@/lib/lateExtra";
import { m, AnimatePresence } from "framer-motion";
import { TreePine, Menu, X, User, LogOut, ChevronDown, ExternalLink } from "lucide-react";
import { useState, useRef, useEffect, lazy, Suspense } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { LanguagePicker } from "@/i18n/LanguagePicker";
import ThemeSwitch, { useLogoMask } from "@/components/ThemeSwitch";
import { useAuth } from "@/contexts/AuthContext";
import { menuRolesAllow } from "@/lib/adminAccess";
import { useModules } from "@/modules/ModuleProvider";
// A member's bell and counts load on their own: a visitor who is not signed in never draws them, so they stay off the first page's scripts (MAX_BOOT_JS_KB).
const NotificationBell = lazy(() => import("@/components/NotificationBell"));
const WaitingCount = lazy(() => import("@/components/nav/WaitingCount")); // the account button's dot (nav/WaitingCount.tsx)
import { anyTreasuryDoor, useTreasuryDoors } from "@/components/treasury/useTreasuryDoors";
import { altOr, useGameConfig } from "@/lib/gameApi";
import { isGroup, navMenuId, navWord, ownWord, platformWords, type NavLink, type NavGroup } from "@/config/nav";
import { currentFor, litFor } from "@/config/navBearings";
import { isGuestRoute } from "@/config/mobileNav";
import { usePlacedMenu, useVillageMenu } from "@/hooks/useVillageMenu";
import { useSiteMenuWords } from "@/hooks/useSiteMenuWords";
import { useTokenName } from "@/hooks/useTokenNames";
import MobileTabBar, { isBareRoute } from "./mobile/MobileTabBar";
import EditWordsRow from "./words/EditWordsMenuRow"; // Edit words: one row, drawn only for a person the server says may edit words
const MobileFab = lateExtra(() => import("./mobile/MobileFab")); // the corner: companions and help (phone doors v4), fixed, so it arrives after the page and shifts nothing
const MoreSheet = lazy(() => import("./mobile/MoreSheet")); // the phone's one menu, opened by the bar's More and the header's menu button (27 Nov 2026)
const PathsSheet = lazy(() => import("./mobile/PathsSheet")); // the village's paths, opened by the phone header's Paths (27 Nov 2026)
const MemberMoments = lazy(() => import("./MemberMoments")); // nothing on arrival, so off the first page (MemberMoments.tsx)
import NextStepTrail from "./NextStepTrail";
import { SITE_FOOTER_SIGNOFF } from "@shared/pageContent/site";
import { UPSTREAM_SOURCE_URL, servedVillageSourceUrl } from "@shared/sourceUrl";
import { storyPageShown } from "@/lib/brochure";
import { MachineTranslationNote } from "@/i18n/machineTranslation";
import { useNewcomerShows } from "@/lib/newcomer";
import FooterBlurb from "@/components/FooterBlurb";
import { FooterFixes } from "@/components/feedback/FooterFixes";
import FooterJoin from "@/components/FooterJoin";
import MenuIcon from "@/components/nav/MenuIcon";
import LitRule from "@/components/nav/LitRule";
import MenuRows from "@/components/nav/MenuRows";
import NavDropdown from "@/components/nav/NavDropdown";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import { useCrumbLeafValue } from "@/components/nav/crumbLeaf";
import AccountCount from "@/components/nav/AccountCount";
import { MenuFirefly, MenuFolderNames, MenuWaitingFor, folderWord } from "@/components/nav/menuFolders";
import { Firefly, FireflyPicker, SeasonMark } from "@/components/nav/joyDoors";
import SearchSlot from "@/components/search/SearchSlot";
import VisitorLink, { useVerifiedVisitor } from "@/components/VisitorLink";
import { openGuideFeedback } from "@/lib/guideFeedback";

interface LayoutProps {
  children: React.ReactNode;
  /**
   * On a phone the header scrolls away with the page instead of following it (the entrance gate, the lead,
   * 26 Nov 2026: "Header is following me on mobile"). A wide screen keeps it sticky.
   */
  headerScrollsOnPhone?: boolean;
  /**
   * The portal entrance is the page (pages/Entrance.tsx), whatever address was opened: the phone's tab bar is not drawn,
   * because every place it offers leads back to the same form, and on a short phone the bar covered the first
   * screen's one door (the visitor audit, 27 Dec 2026). The bar's band is given back to the page with it. It is at the
   * door too, so what `atTheDoor` leaves out is left out as well.
   */
  atEntrance?: boolean;
  /**
   * The entrance or a step after it (keep in touch, the code). The next step's strip and the breadcrumb belong to the
   * page behind the door: both lead back to it, and above it they pushed "Come in" off a small phone's first screen
   * (23 Dec 2026, every shared link but `/` and `/roles`). So neither is drawn, nor the corner's button.
   */
  atTheDoor?: boolean;
}

export default function Layout({ children, headerScrollsOnPhone = false, atEntrance = false, atTheDoor = atEntrance }: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pathsOpen, setPathsOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [openMobileGroup, setOpenMobileGroup] = useState<string | null>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const [location] = useLocation();
  const { user, token, logout, loading: authLoading } = useAuth();
  const forGuest = isGuestRoute(location, !!user); // an invited guest with no account meets no member's bar
  const bare = isBareRoute(location) || forGuest;
  const visitor = useVerifiedVisitor(!!user); // a visitor with a profile, and no member account
  const { t, i18n } = useLingui();
  // Named, so the catalog reads "Your account, {firstName}" and not "{0}".
  const firstName = user?.name.split(" ")[0] ?? "";
  // The shell's identity — logo, name, outside links, footer copy — comes
  // from the live config, never from literals: this is what makes a fork's
  // shell the fork's without touching a component. While config is loading
  // the logo boxes reserve their height (64px header / 90px footer) so the
  // page never shifts on first paint, and outside links simply don't render.
  const cfg = useGameConfig();
  const logoMask = useLogoMask(cfg?.images?.logo);
  // The footer's sign-off is the village's own words (Admin, Pages, Whole site),
  // served inside the config. Unknown until the config answers.
  const signoff = cfg ? (cfg.site?.footerSignoff ?? SITE_FOOTER_SIGNOFF) : undefined;
  const siteUrl = String(cfg?.project?.siteUrl ?? "").trim();
  const eventsUrl = String(cfg?.project?.eventsUrl ?? "").trim();
  const villageName = String(cfg?.project?.name ?? "").trim();
  const villageSource = servedVillageSourceUrl(cfg?.villageSourceUrl); // https only; "" hides the link (shared/sourceUrl.ts)
  // One subscription for the whole shell instead of thirteen useModule calls.
  // The nav is data now (config/nav.ts), and a list cannot call a hook per row.
  const { modules, loaded: modulesLoaded } = useModules();
  const moduleOn = (id?: string) => !id || modules.some((m) => m.id === id);
  const lifecycleOf = (id?: string) => modules.find((m) => m.id === id)?.lifecycle;

  // A link survives when its module is on AND the viewer holds one of its
  // roles. Both absent means everyone sees it. `menuRolesAllow` reads the
  // roles (client/src/lib/adminAccess.ts): a signed-out viewer filters out by
  // the same test, and admin access through a power group opens an admin entry.
  const tokenName = useTokenName("Recognition"); // i18n-ok: token kind key
  // Asked of the gate once per sign-in (GET /api/treasury/doors); unknown or refused shows nothing.
  const treasuryOpen = anyTreasuryDoor(useTreasuryDoors(user ? token : null));
  // The brochure pages are the first village's own story (shared/brochure.ts).
  // A village that does not serve them gets none of their menu entries or
  // footer links, and a page it switched off on its own (Admin, Pages, "Show
  // this page") loses its entry and its link the same way. While the config
  // loads they stay out rather than flash in.
  const storyShown = (href: string) => storyPageShown(cfg, href);
  // The village's own menu (gap G5, shared/menuDoc.ts): labels, hidden entries, group names and its module entries' places, laid over the menu once (config/navPlaces.ts). Gates still decide who sees what.
  const menu = useVillageMenu(), { nav: NAV_PLACED, account: ACCOUNT_PLACED } = usePlacedMenu(menu.places);
  const siteMenu = useSiteMenuWords(cfg?.site?.menu, cfg?.paths); // the village's story-page names, translated where it has
  // The front door (24 Nov 2026): a newcomer is not offered a member's working areas (config/nav.ts, `newcomers`).
  const { shows: forNewcomer, showsHref, newcomer } = useNewcomerShows();
  const visible = (item: NavLink) =>
    !menu.hidden.includes(item.href) &&
    forNewcomer(item) &&
    moduleOn(item.module) &&
    (!item.unlessModule || !moduleOn(item.unlessModule)) &&
    (!item.brochure || storyShown(item.story ?? item.href)) &&
    menuRolesAllow(item.roles, user) &&
    (item.signedIn === undefined || item.signedIn === !!user) &&
    (!item.door || (item.door === "treasury" && !!user && treasuryOpen));

  // An entry named after a token carries the village's word for it, and its
  // href stays put. Substituted HERE, once, because both the desktop dropdown
  // and the mobile drawer render their items through groupItems.
  const withTokenLabel = (link: NavLink): NavLink => {
    const own = menu.labels[link.href];
    if (own) return { ...link, label: own };
    if (link.token) return { ...link, label: tokenName };
    // A story page carries the village's own name for it (Admin, Pages, Whole site).
    const named = link.brochure ? siteMenu?.[link.story ?? link.href] : undefined;
    return platformWords(link, i18n, named?.subtitle, named?.label);
  };
  // The footer keeps its own wording for a story page until the village renames it; the commitment page follows the village's word,
  // drawn in the reader's language where it only repeats the platform's (10 Dec 2026: it read "Sign the Love Letter" in Spanish).
  const storyName = (href: string) => siteMenu?.[href]?.label ?? "";
  const footerName = (href: string, fallback: string) =>
    cfg?.site?.menuChanged?.includes(href) ? ownWord(storyName(href), fallback, i18n) : navWord(fallback, i18n);

  // Groups collapse to nothing when every child is filtered out, so a fork with
  // its optional modules off never renders an empty dropdown.
  const groupItems = (group: NavGroup) => group.items.filter(visible).map(withTokenLabel);
  // A group that `leads` for newcomers comes first for them (the lead, 27 Nov 2026: "having join be first").
  const ordered = newcomer ? [...NAV_PLACED.filter((e) => isGroup(e) && e.leads === "newcomers"), ...NAV_PLACED.filter((e) => !(isGroup(e) && e.leads === "newcomers"))] : NAV_PLACED;
  const navEntries = ordered.filter((e) => (isGroup(e) ? groupItems(e).length > 0 : visible(e))).map((e) =>
    isGroup(e) ? { ...e, label: menu.groups[e.label] || navWord(e.label, i18n) } : withTokenLabel(e),
  );
  // Where the page sits in the menu this reader sees, the village's renames and hidden entries included (config/navBearings.ts).
  const lit = litFor(location, visible, menu, (g) => navWord(g, i18n), NAV_PLACED);
  const leaf = useCrumbLeafValue(); // the page's own name for the breadcrumb (nav/crumbLeaf.tsx)
  const accountItems = ACCOUNT_PLACED.filter(visible).map((l) => ({ ...l, label: menu.labels[l.href] || navWord(l.label, i18n) }));
  // One firefly on one entry new since this member last looked (nav/menuJoys.tsx), and Govern's waiting dot.
  // Chosen only once the modules, the config, the sign-in and the newcomer answer are all in (the menu's QA, round 1).
  const [firefly, setFirefly] = useState<string | null>(null);
  const fireflyReady = modulesLoaded && !!cfg && !authLoading && !!user && !newcomer;
  const waitingFor = user && !newcomer ? String(user.id) : null;
  // The folder the lit entry sits in, when it draws as one (two or more visible links), for the full breadcrumb.
  const litSub = lit?.item.sub && NAV_PLACED.filter(isGroup).some((g) => g.items.filter((i) => visible(i) && i.sub === lit.item.sub).length > 1) ? lit.item.sub : null;
  // A breadcrumb step with no page of its own opens the menu there: the group's dropdown when the bar shows, else the menu.
  const openMenuAt = () => {
    const trigger = lit?.group ? document.querySelector<HTMLButtonElement>(`[data-wayfinding="menu"] button[aria-controls="${navMenuId(lit.group)}"]`) : null;
    if (trigger && trigger.offsetParent) { trigger.click(); trigger.focus(); } else { setOpenMobileGroup(lit?.group ?? null); setMobileMenuOpen(true); }
  };

  // Footer-only modules. A gated footer link would be a dead end on a fresh
  // fork, because every one of these pages renders NotFound with its module
  // off and every optional module ships off.
  const commerceModule = moduleOn("commerce");
  const networkModule = moduleOn("network");
  const crowdpoolModule = moduleOn("crowdpool");
  const staysModule = moduleOn("stays");
  const toolsModule = moduleOn("tools");
  const libraryModule = moduleOn("library");
  const hiddenMapModule = moduleOn("hidden-map");
  const healthModule = moduleOn("health");
  const mapModule = moduleOn("map");

  // A click anywhere else closes the account menu. Without this the only way
  // out was to click the trigger again, and the menu covered the page beneath.
  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) setAccountOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [accountOpen]);

  // The bottom tab bar's "More" slot opens this same drawer rather than being a
  // second, separately-maintained menu. No scrolling: the header is sticky, so
  // the drawer is already in view wherever the person is on the page. An earlier
  // version scrolled to the top first and the smooth scroll fought the drawer's
  // height animation, jumping the page a few hundred pixels down instead.
  //
  // More sits at the far end of the page and the drawer opens at the top, so a
  // keyboard user who pressed it was left on More and the next Tab left the
  // page (measured on all 69 routes with the bar). Opening from More now hands
  // focus to the drawer's first item. Escape closes the drawer from anywhere
  // and gives focus to the menu button, the control that owns it.
  const menuButton = useRef<HTMLButtonElement>(null);
  const focusDrawer = useRef(false);
  const focusDrawerIfAsked = () => {
    if (!focusDrawer.current) return;
    const first = document.getElementById("mobile-menu")?.querySelector<HTMLElement>("a[href], button");
    if (!first) return;
    focusDrawer.current = false;
    first.focus();
  };
  useEffect(() => {
    const openMenu = () => {
      focusDrawer.current = true;
      setMobileMenuOpen(true);
      // Covers More pressed while the drawer is already open, when the state
      // does not change and the effect below does not run again.
      requestAnimationFrame(focusDrawerIfAsked);
    };
    window.addEventListener("open-mobile-menu", openMenu);
    // "village:open-menu" (the search lane's empty state, 27 Nov 2026): the bar's first dropdown where the bar shows,
    // else the same menu More opens. Announced while mounted, so a page can tell whether anything will answer.
    const w = window as Window & { __openMenuReady?: boolean };
    const openAny = () => {
      const first = document.querySelector<HTMLButtonElement>('[data-wayfinding="menu"] button[aria-controls]');
      if (first?.offsetParent) { first.click(); first.focus(); } else openMenu();
    };
    window.addEventListener("village:open-menu", openAny);
    w.__openMenuReady = true;
    window.dispatchEvent(new CustomEvent("village:open-menu-ready", { detail: true }));
    return () => { window.removeEventListener("open-mobile-menu", openMenu); window.removeEventListener("village:open-menu", openAny); delete w.__openMenuReady; window.dispatchEvent(new CustomEvent("village:open-menu-ready", { detail: false })); };
  }, []);
  // The bar's More button reads this for its aria-expanded (lib/mobileMenuState.ts).
  useEffect(() => announceMobileMenu(mobileMenuOpen), [mobileMenuOpen]);
  const litGroup = lit?.group ?? null; // the drawer opens on the page's branch, as More does
  useEffect(() => { if (mobileMenuOpen && litGroup) setOpenMobileGroup((g) => g ?? litGroup); }, [mobileMenuOpen, litGroup]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    focusDrawerIfAsked();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMobileMenuOpen(false);
      setOpenMobileGroup(null);
      menuButton.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileMenuOpen]);

  // The footer's Join column (FooterJoin.tsx): first for a signed-out reader, after Community for a signed-in one.
  const joinColumn = <FooterJoin storyShown={storyShown} footerName={footerName} commerce={commerceModule} crowdpool={crowdpoolModule && showsHref("/campaigns")} />;

  return (
    <MenuFolderNames.Provider value={menu.folders}><MenuFirefly.Provider value={firefly}><MenuWaitingFor.Provider value={waitingFor}>
    <div className="flex flex-col min-h-screen" style={atEntrance ? ({ "--tabbar-h": "0px" } as React.CSSProperties) : undefined}>
      {/*
       * Skip link. Measured before it existed: 40 to 63 focus stops between the
       * first Tab and the page content, on every route, because the header nav
       * and its dropdowns come first. A keyboard or switch user paid that toll
       * on every navigation.
       *
       * Visually hidden until focused rather than display:none, because a
       * display:none link is not focusable and the skip link would not exist
       * for exactly the people it is for.
       */}
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-white focus:text-teal-deep focus:font-semibold focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-teal-deep"
      >
        <Trans context="site header">Skip to content</Trans>
      </a>

      {/* Navigation, inside the page's banner landmark: there was no <header>
          on any route, so a screen reader's landmark list had no banner. The
          header carries the sticky positioning now (a sticky child of a
          header only as tall as itself would scroll away with it). The
          contents keep their indentation so this stays a four-line change. */}
      {/* The class stays one literal: designConsistency.test.ts reads it as the site header's known position. On a
          phone, `data-header-scrolls-on-phone` lets the header scroll away (index.css). */}
      <header className="sticky top-0 z-50 print:hidden" data-header-scrolls-on-phone={headerScrollsOnPhone ? "" : undefined}>
      <nav className="bg-teal-deep text-white shadow-lg" aria-label={t({ message: "Main", context: "site header: the navigation's name, read aloud" })}>
        <div className="container py-4 flex items-center justify-between">
          {/* One anchor, not two. wouter's Link renders the <a> itself, so a
              nested <a> is invalid markup: the browser closes the outer one
              early and leaves an EMPTY focusable link as the first stop in
              the tab order on every page, so a keyboard or screen-reader user
              meets an unnamed link before anything else on the site.

              THE HOME LINK IS NEVER EMPTY, BECAUSE AN EMPTY ONE IS NOT A LINK.

              A village with no uploaded logo used to get a bare 64px spacer
              here. An empty flex child gives the anchor a width of ZERO:
              measured 0px on the live deployment, with a click at the centre
              of the header landing on the surrounding div and never on the
              link. On a phone that left the entire header with no visible
              character in it. Every one of the thirteen deployments starts
              in that state and the one that is live is in it now.

              So the name is the wordmark. It is set in the village's own
              display face, so a village that has chosen a font gets its own
              lettering, and it re-themes with the rest of the shell rather
              than being a second thing to upload.

              The third branch is the one a falsiness check cannot tell apart
              from the second: config still in flight is not the same fact as
              a village with no name. While cfg is null nothing is known yet,
              so the box holds a width as well as its 64px height, and the
              home link stays clickable THROUGH the load instead of only
              after it. */}
          <Link
            href="/"
            aria-label={villageName ? t({ message: `${villageName} home`, context: "Layout, aria-label" }) : t({ message: "Home", context: "Layout, aria-label" })}
            className="flex items-center gap-2 hover:opacity-80 transition-opacity"
            style={{ minHeight: "64px" }}
          >
            {cfg?.images?.logo ? (
              /* `.village-logo`: in light mode index.css repaints the mark in the band's ink, through its own shape as a mask (useLogoMask). */
              <span className="village-logo" {...logoMask}>
                <img src={cfg.images.logo} alt={altOr(cfg.images.logoAlt, villageName || "Village logo")} style={{ height: "64px", width: "auto" }} draggable={false} />
              </span>
            ) : villageName ? (
              /* A flex item of the link above, which is already `items-center`
                 inside a 64px box, so the wordmark sits on the same baseline
                 the logo would have. A long name wraps to two lines, a step
                 smaller on a narrow screen, never pushing the menu off (25 Nov 2026). */
              <span className="font-display text-lg leading-tight min-[360px]:text-xl sm:text-2xl font-semibold tracking-wide text-white line-clamp-2 break-words max-w-[60vw] lg:max-w-[16rem]">
                {villageName}
              </span>
            ) : (
              <span
                aria-hidden="true"
                style={{ height: "64px", width: "7rem", display: "inline-block" }}
              />
            )}
          </Link>

          {/* Desktop Menu.
              Shown from `lg`. The old bar carried seventeen top-level links,
              measured ~1250px, and could only render from `xl`: every viewport
              between 768px and ~1310px got no desktop nav at all, and below xl
              some pages scrolled sideways. Six grouped entries fit in roughly
              half the width. This breakpoint and the mobile button's below are
              a matched pair and must always move together, or some viewport
              gets no navigation at all. */}
          <div className="hidden lg:flex items-center gap-2 xl:gap-6" data-wayfinding="menu">
            {navEntries.map((entry) =>
              isGroup(entry) ? (
                <NavDropdown
                  key={entry.label}
                  group={entry}
                  items={groupItems(entry)}
                  open={openGroup === entry.label}
                  setOpen={(v) => setOpenGroup(v ? entry.label : null)}
                  lifecycleOf={lifecycleOf}
                  lit={lit}
                  opens={newcomer ? entry.opens : null}
                  waitingFor={entry.href === "/governance" ? waitingFor : null}
                />
              ) : (
                <Link
                  key={entry.href}
                  href={entry.href}
                  aria-current={currentFor(lit, entry.href)}
                  className={`relative inline-flex min-h-6 items-center gap-1.5 text-white hover:underline transition-colors text-sm whitespace-nowrap rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-teal-deep ${currentFor(lit, entry.href) ? "font-semibold" : ""}`}
                >
                  <MenuIcon href={entry.href} fallback={entry.icon} bare />{entry.label}
                  {currentFor(lit, entry.href) ? <LitRule /> : null}
                </Link>
              )
            )}

            {/* The language selector (spec i18n US2; mock approved by Rye 2026-11-06). */}
            <SearchSlot place="desktop" /><ThemeSwitch /><LanguagePicker villageDefault={cfg?.defaultLocale ?? null} />

            {user ? (
              <div className="flex items-center gap-3">
                <Suspense fallback={<span aria-hidden="true" className="inline-block size-9 pointer-coarse:size-11 pointer-coarse:-m-1 max-md:size-11 max-md:-m-1" />}><NotificationBell memberId={user.id} /></Suspense>
                {/* The profile link and sign out used to sit side by side with
                    twelve pixels between them, and sign out was a bare icon
                    with no background of its own: at a glance the arrow read
                    as part of the name pill, so the bar said "Rye→". One stray
                    click ended the session on every device, because
                    tokenVersion is the only revocation lever there is. Sign
                    out now lives inside this menu, under a divider. */}
                <div
                  className="relative"
                  ref={accountRef}
                  onKeyDown={(e) => { if (e.key === "Escape") setAccountOpen(false); }}
                >
                  <button
                    type="button"
                    onClick={() => setAccountOpen((v) => !v)}
                    aria-expanded={accountOpen}
                    aria-haspopup="true"
                    aria-controls="account-menu"
                    // Named for a screen reader at every width (the visible name hides between lg and xl), and with the
                    // waiting count when one shows, so the name says what the dot says (nav/WaitingCount.tsx).
                    className="relative flex items-center gap-2 px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded-lg text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-teal-deep"
                  >
                    <User aria-hidden="true" className="w-4 h-4" /><span className="sr-only">{t({ message: `Your account, ${firstName}`, context: "site header" })}</span>
                    {/* Icon only from lg to xl. Between 1024px and 1280px the
                        bar is at its fullest, and a member's first name was
                        what pushed the village name out of the header (it read
                        "A..." at 1024px with the bell beside it). */}
                    <span aria-hidden="true" className="lg:hidden xl:inline">{user.name.split(" ")[0]}</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${accountOpen ? "rotate-180" : ""}`} />
                    {waitingFor ? <Suspense fallback={null}><WaitingCount who={waitingFor} variant="dot" /></Suspense> : null}
                  </button>
                  <AnimatePresence>
                    {accountOpen && (
                      <m.div
                        id="account-menu"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.15 }}
                        className="absolute top-full right-0 mt-2 w-60 bg-card border border-border rounded-xl shadow-sm overflow-hidden z-50"
                      >
                        <p data-menu-eyebrow="" className="pl-11 pr-4 pt-3 pb-1 text-xs font-semibold uppercase tracking-widest text-notice"><SeasonMark /><Trans context="the phone's More sheet: heading">Yours</Trans></p>
                        <MenuRows links={accountItems} here={lit?.href} gutter={<span aria-hidden="true" className="size-5 shrink-0" />} rowClassName="flex min-h-11 w-full items-center gap-2 px-4 py-2 text-left text-sm text-foreground hover:bg-muted" listClassName="ml-4 border-l-2 border-border [&_a]:pl-3" renderLink={(item) => (
                          <Link
                            href={item.href}
                            className="flex min-h-11 items-center gap-2 px-4 py-2 text-sm text-foreground hover:bg-muted transition-colors"
                            onClick={() => setAccountOpen(false)}
                          >
                            <MenuIcon href={item.href} fallback={item.icon} />{item.label}<AccountCount count={item.count} who={user.id} /><Firefly href={item.href} />
                          </Link>
                        )} />
                        <EditWordsRow variant="menu" onDone={() => setAccountOpen(false)} />
                        <button
                          type="button"
                          onClick={() => { setAccountOpen(false); logout(); }}
                          className="w-full flex min-h-11 items-center gap-2 px-4 py-2 text-sm text-coral hover:bg-muted transition-colors text-left border-t border-border"
                          // "Everywhere" is honest, not decorative: tokenVersion
                          // is the only revocation lever, so this ends the
                          // session on every device the member is signed in on.
                          title={t({ message: "Sign out everywhere", context: "site header" })}
                        >
                          <LogOut aria-hidden="true" className="size-5 shrink-0" />
                          <Trans context="site header">Sign out everywhere</Trans>
                        </button>
                      </m.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            ) : visitor ? <VisitorLink place="header" /> : (
              <Link href="/login" className="flex items-center gap-2 px-3 py-1.5 bg-black/10 hover:bg-black/20 rounded-lg text-sm transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-teal-deep">
                <User className="w-4 h-4" />
                <Trans context="site header">Sign in</Trans>
              </Link>
            )}

            {siteUrl && (
              /* Edged, never gold (D-01): it leaves the app, so it is not the
                 page's main act, and the arrow says it opens elsewhere. */
              <a
                href={siteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 px-3 py-2 border border-white/50 text-white rounded-lg font-medium hover:bg-white/10 transition-colors text-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-teal-deep"
              >
                <Trans context="site header">Main Site</Trans>
                <ExternalLink aria-hidden="true" className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          {/* Mobile Menu Button (bell beside it when signed in). On a phone the bar reads Paths, the bell, Menu (the
              lead, 27 Nov 2026: "one button for paths ... and another button for menu to then open up the same thing
              that the bottom right more button opens up"): Menu opens the very sheet More opens (MoreSheet), so the
              two doors can never show different menus, and a visitor with no More tab still has one. */}
          <div className="lg:hidden flex items-center gap-1 min-[360px]:gap-2 text-white">
            <SearchSlot place="phone" /><span className="hidden md:contents"><ThemeSwitch /><LanguagePicker villageDefault={cfg?.defaultLocale ?? null} /></span>
            {forGuest ? null : <button
              type="button"
              onClick={() => { setMobileMenuOpen(false); setPathsOpen(true); }}
              aria-haspopup="dialog"
              aria-expanded={pathsOpen}
              data-header-paths=""
              className="md:hidden inline-flex min-h-11 items-center rounded-full border border-white/40 px-4 text-sm font-semibold text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white"
            >
              <Trans context="site header: the phone's Paths button">Paths</Trans>
            </button>}
            {user && <Suspense fallback={<span aria-hidden="true" className="inline-block size-9 pointer-coarse:size-11 pointer-coarse:-m-1 max-md:size-11 max-md:-m-1" />}><NotificationBell memberId={user.id} /></Suspense>}
            {/* Icon-only, so it needs a spoken name and a state. On a phone it opens More's sheet (MoreSheet). */}
            <button
              ref={menuButton}
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label={mobileMenuOpen ? t({ message: "Close menu", context: "site header" }) : t({ message: "Open menu", context: "site header" })}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-menu"
              data-header-menu=""
              className="text-white inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg -m-2 focus-visible:outline-2 focus-visible:outline-white"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <m.div
              id="mobile-menu"
              data-wayfinding="menu"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              // bg-teal-band, not bg-teal-deep: this drawer carries the
              // amber accent below as small TEXT, and shared/brandTokens.ts
              // only guarantees that pairing (--tone-sun-on-band vs
              // --tone-brand-band) against band. Checked across all 54
              // CHARACTER_CARDS x seed combinations: sun-on-band against
              // brand (teal-deep) fails 46 of them (worst 2.11:1); against
              // band it holds for all of them (brandTokens.test.ts's own
              // "accent on band" assertion). white text only gets safer on
              // the darker surface (band's own contrast floor for white is
              // 5.36:1 worst case vs brand's 4.50:1), so nothing else in
              // this drawer is put at risk by the change.
              className="max-md:hidden lg:hidden bg-teal-band/95 border-t border-white/10 overflow-hidden"
            >
              <div className="container py-4 space-y-1">
                {navEntries.map((entry) =>
                  isGroup(entry) ? (
                    <div key={entry.label}>
                      <button
                        type="button"
                        onClick={() => setOpenMobileGroup(openMobileGroup === entry.label ? null : entry.label)}
                        aria-expanded={openMobileGroup === entry.label}
                        aria-current={lit?.group === entry.label ? "true" : undefined}
                        className={`flex min-h-11 items-center justify-between w-full text-white hover:underline transition-colors text-sm py-2 ${lit?.group === entry.label ? "font-semibold" : ""}`}
                      >
                        <span className="relative">{entry.label}{lit?.group === entry.label ? <LitRule /> : null}</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${openMobileGroup === entry.label ? "rotate-180" : ""}`} />
                      </button>
                      <AnimatePresence>
                        {openMobileGroup === entry.label && (
                          <m.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: "auto" }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden pl-3 border-l border-white/20 ml-1"
                          >
                            <MenuRows links={groupItems(entry)} here={lit?.href} opens={newcomer ? entry.opens : null} gutter={<span aria-hidden="true" className="size-5 shrink-0" />} rowClassName="flex min-h-11 w-full items-center gap-2 py-1.5 text-left text-sm text-white hover:underline" listClassName="ml-1 border-l border-white/20 pl-3" renderLink={(item) => (
                              <Link
                                href={item.href}
                                aria-current={currentFor(lit, item.href)}
                                className={`flex min-h-11 items-center gap-2 transition-colors text-sm py-1.5 ${item.accent ? "text-amber-on-band hover:underline" : "text-white hover:underline"} ${currentFor(lit, item.href) ? "font-semibold underline decoration-2 underline-offset-4" : ""}`}
                                onClick={() => { setMobileMenuOpen(false); setOpenMobileGroup(null); }}
                              >
                                <MenuIcon href={item.href} fallback={item.icon} />{item.label}
                                {lifecycleOf(item.module) === "preview" ? " (preview)" : ""}<Firefly href={item.href} />
                              </Link>
                            )} />
                          </m.div>
                        )}
                      </AnimatePresence>
                    </div>
                  ) : (
                    <Link
                      key={entry.href}
                      href={entry.href}
                      aria-current={currentFor(lit, entry.href)}
                      className={`flex items-center gap-2 text-white hover:underline transition-colors text-sm py-2 ${currentFor(lit, entry.href) ? "font-semibold underline decoration-2 underline-offset-4" : ""}`}
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <MenuIcon href={entry.href} fallback={entry.icon} bare />{entry.label}
                    </Link>
                  )
                )}

                {/* The account block sits under a rule of its own, so sign out
                    is never the neighbour of an ordinary destination. These
                    links also close the drawer now: the old pair did not, so
                    tapping "My Profile" navigated with the menu still open
                    over the page. */}
                <div className="pt-2 mt-2 border-t border-white/10 space-y-1">
                  {!user && visitor && <VisitorLink place="menu" onClick={() => setMobileMenuOpen(false)} />}
                  {user ? (
                    <>
                      <MenuRows links={accountItems} here={lit?.href} gutter={<span aria-hidden="true" className="size-5 shrink-0" />} rowClassName="flex min-h-11 w-full items-center gap-2 py-2 text-left text-sm text-white hover:underline" listClassName="ml-1 border-l border-white/20 pl-3" renderLink={(item) => (
                        <Link
                          href={item.href}
                          className="flex min-h-11 items-center gap-2 text-white hover:underline transition-colors text-sm py-2"
                          onClick={() => setMobileMenuOpen(false)}
                        >
                          <MenuIcon href={item.href} fallback={item.icon} />{item.href === "/profile" && !menu.labels[item.href] ? t({ message: `My Profile (${user.name.split(" ")[0]})`, context: "site menu, the drawer's profile link with the member's first name" }) : item.label}
                          <AccountCount count={item.count} who={user.id} /><Firefly href={item.href} />
                        </Link>
                      )} />
                      <EditWordsRow variant="drawer" onDone={() => setMobileMenuOpen(false)} />
                      <button
                        onClick={() => { setMobileMenuOpen(false); logout(); }}
                        className="flex min-h-11 items-center text-white hover:opacity-80 transition-opacity text-sm py-2 text-left"
                      >
                        <Trans context="site header">Sign out everywhere</Trans>
                      </button>
                    </>
                  ) : (
                    <Link
                      href="/login"
                      className="block text-white hover:underline transition-colors text-sm py-2"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Trans context="site header">Sign in or join</Trans>
                    </Link>
                  )}
                </div>

                {siteUrl && (
                  <a
                    href={siteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 flex min-h-11 items-center justify-center gap-1.5 px-4 py-2 border border-white/50 text-white rounded-lg font-medium hover:bg-white/10 transition-colors"
                  >
                    <Trans context="site header">Main Site</Trans>
                    <ExternalLink aria-hidden="true" className="w-4 h-4" />
                  </a>
                )}
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </nav>
      </header>

      {/* Main Content */}
      {/* R47: the Trail, a member's one next step, on every page. */}
      {/* The site's chrome stays off paper (calendar/print.css): the header and footer here, the path strip too. */}
      {atTheDoor ? null : <div className="contents print:hidden"><NextStepTrail /></div>}
      {/* The shortcuts button floats over the page's bottom-right corner on a
          phone. The page ends with room for it, so it never sits on the last
          words (go-live pass, M4). Founding pages draw no button (MobileFab). */}
      <main id="main" tabIndex={-1} className="flex-1 min-h-svh max-md:pb-[var(--fab-clear)]">
        {/* Below its menu entry, a page gets the trail back up (nav/Breadcrumbs.tsx); an entry's own page gets none. */}
        {lit && !lit.exact && !atTheDoor ? <Breadcrumbs group={lit.group} groupHref={lit.groupHref} folder={litSub ? folderWord(litSub, menu.folders, i18n) : null} item={{ href: lit.item.href, label: withTokenLabel(lit.item).label }} leaf={leaf} onOpen={openMenuAt} /> : null}
        {children}
        <MachineTranslationNote />
      </main>

      {/* Footer */}
      <footer className="bg-teal-deep text-white py-16 print:hidden">
        <div className="container">
          <div className="grid md:grid-cols-3 lg:grid-cols-6 gap-12 mb-12">
            {/* Brand */}
            <div className="md:col-span-1">
              {/* The box is reserved WHILE THE CONFIG LOADS and only then, which
                  is the same three-way distinction the header link makes above.
                  It used to be unconditional, so a village that has uploaded no
                  heart mark published a 154x90 hole in its own footer, above
                  the blurb, forever. The header's defect was a link nobody
                  could click; this one is only dead space, but it comes from
                  the same place: `null` config and "no mark uploaded" are
                  different facts and the box was treating them as one. */}
              {cfg === null ? (
                <div aria-hidden="true" style={{ height: "90px" }} className="mb-4" />
              ) : cfg.images?.heartLogo ? (
                <div className="flex items-center gap-2 mb-4">
                  <img
                    src={cfg.images.heartLogo}
                    alt={altOr(cfg.images.heartLogoAlt, villageName || "Village mark")}
                    style={{ height: "90px", width: "auto" }}
                    draggable={false}
                  />
                </div>
              ) : null}
              <FooterBlurb text={cfg?.project?.footerBlurb} />
              {/* Fixes & features, the obvious way in (feedback/FooterFixes.tsx); the Community column keeps its link. */}
              <FooterFixes />
            </div>

            {user ? null : joinColumn}

            {/* Village: the place and its life. The footer's columns are the menu's groups, each page under its own (the menu's QA, round 2, 27 Nov 2026). */}
            <div>
              <h2 className="font-display text-lg font-semibold mb-4"><Trans context="Layout, h2">Village</Trans></h2>
              <ul className="space-y-0">
                <li>
                  <Link href="/quests" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                    <Trans context="Layout, Link">Quests</Trans>
                  </Link>
                </li>
                {mapModule && showsHref("/places") && (
                  <li>
                    <Link href="/places" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      <Trans context="Layout, footer link to the places page">Places</Trans>
                    </Link>
                  </li>
                )}
                {storyShown("/housing") && (
                  <li>
                    <Link href="/housing" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      {footerName("/housing", "Housing")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
                    </Link>
                  </li>
                )}
                {storyShown("/good-neighbor") && (
                  <li>
                    <Link href="/rights#good-neighbor" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      {footerName("/good-neighbor", "Good Neighbor Criteria")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
                    </Link>
                  </li>
                )}
                {staysModule && (
                  <li>
                    <Link href="/stay" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      <Trans context="Layout, Link">Stay</Trans>
                    </Link>
                  </li>
                )}
                {/* The library's second way in, beside the tools (its other was Your First Walk, removed 27 Nov 2026). */}
                {libraryModule && showsHref("/library") && (
                  <li>
                    <Link href="/library" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      <Trans context="Layout, Link">Library</Trans>
                    </Link>
                  </li>
                )}
                {/* The hidden map's second way in, a member's (it left the phone sheet's Also yours, QA 27 Nov 2026). */}
                {hiddenMapModule && showsHref("/hidden-map") && (
                  <li>
                    <Link href="/hidden-map" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      <Trans context="Layout, Link">Hidden map</Trans>
                    </Link>
                  </li>
                )}
                {/* The health dashboard had one door in the whole client, the
                    Village menu, and a menu reshuffle would have taken it. */}
                {healthModule && showsHref("/village-health") && (
                  <li>
                    <Link href="/village-health" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      <Trans context="Layout, Link">Village Health</Trans>
                    </Link>
                  </li>
                )}
              </ul>
            </div>

            {/* Community: the people and the story */}
            <div>
              <h2 className="font-display text-lg font-semibold mb-4"><Trans context="Layout, h2">Community</Trans></h2>
              <ul className="space-y-0">
                {storyShown("/team") && (
                  <li>
                    <Link href="/team" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      {footerName("/team", "Our Team")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
                    </Link>
                  </li>
                )}
                {storyShown("/master-plan") && (
                  <li>
                    <Link href="/master-plan" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      {footerName("/master-plan", "Master Plan")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
                    </Link>
                  </li>
                )}
                {storyShown("/love-letter") && (
                  <li>
                    <Link href="/love-letter" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      {ownWord(storyName("/love-letter"), "Sign the Love Letter", i18n)}{/* i18n-ok: key, translated at draw time by ownWord (navWord, config/navWords.ts) */}
                    </Link>
                  </li>
                )}
                {networkModule && showsHref("/network") && (
                  <li>
                    <Link href="/network" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      <Trans context="Layout, Link">Village Network</Trans>
                    </Link>
                  </li>
                )}
                <li hidden={!showsHref("/gratitude")}>
                  <Link href="/gratitude" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                    {tokenName}
                  </Link>
                </li>
                <li>
                  {/* Fixes & features (the fix desk, 4 Dec 2026): opens the form on this page, so a screenshot shows the page they mean (lib/guideFeedback.ts). */}
                  <button type="button" onClick={openGuideFeedback} className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center text-left">
                    <Trans context="Layout, Link">Fixes & features</Trans>
                  </button>
                </li>
                {/* What people's reports changed (spec 7d): the page of every live fix, for signed-in people. */}
                {user ? (
                  <li>
                    <Link href="/fixes" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      <Trans context="Layout, Link: the page of every fix that went live from people's reports">What reports changed</Trans>
                    </Link>
                  </li>
                ) : null}
                {toolsModule && showsHref("/tools") && (
                  <li>
                    <Link href="/tools" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      <Trans context="Layout, Link">Village Tools</Trans>
                    </Link>
                  </li>
                )}
                {eventsUrl && (
                  <li>
                    <a
                      href={eventsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center"
                    >
                      <Trans context="Layout, a">Events</Trans>
                    </a>
                  </li>
                )}
              </ul>
            </div>

            {/* Join: the ways in, here for a signed-in reader (first for a signed-out one, above) */}
            {user ? joinColumn : null}

            {/* Govern: how the village is run; the footer's words match the menu's (the menu's QA, 27 Nov 2026) */}
            <div>
              <h2 className="font-display text-lg font-semibold mb-4"><Trans context="Layout, h2">Govern</Trans></h2>
              <ul className="space-y-0">
                <li>
                  <Link href="/governance/how" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                    <Trans context="Layout, Link">How we work together</Trans>
                  </Link>
                </li>
                <li>
                  <Link href="/circles" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                    <Trans context="Layout, Link">Circles</Trans>
                  </Link>
                </li>
                <li>
                  <Link href="/roles" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                    <Trans context="Layout, Link">Roles</Trans>
                  </Link>
                </li>
                {storyShown("/how-we-create") && (
                  <li>
                    <Link href="/how-we-create" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      {footerName("/how-we-create", "How We Create")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
                    </Link>
                  </li>
                )}
                {storyShown("/co-creators-guide") && (
                  <li>
                    <Link href="/co-creators-guide" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                      {footerName("/co-creators-guide", "Co-Creators Guide")}{/* i18n-ok: key, translated at draw time by footerName (navWord, config/navWords.ts) */}
                    </Link>
                  </li>
                )}
                {/* Three pages the app mounted and then linked from nowhere.
                    The module-gated two must stay gated: both render NotFound
                    when their module is off, which is the default for every
                    optional module, so an ungated link would be a dead end on
                    a fresh fork. /exit-policy is core and always reachable. */}
                <li hidden={newcomer /* the rules are for members (the lead, 24 Nov 2026); the page stays reachable */}>
                  <Link href="/governance/how#game-mechanics" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                    <Trans context="Layout, Link">Game Mechanics</Trans>
                  </Link>
                </li>
                <li>
                  <Link href="/rights#leaving-well" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                    <Trans context="Layout, Link">Leaving Well</Trans>
                  </Link>
                </li>
                {/* Waiting on you is the account menu's (Your things), so it is not repeated here (the menu's QA, round 3). */}
              </ul>
            </div>

            {/* Connect */}
            <div>
              <h2 className="font-display text-lg font-semibold mb-4"><Trans context="Layout, h2">Connect</Trans></h2>
              <ul className="space-y-0">
                {siteUrl && (
                  <li>
                    <a
                      href={siteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center"
                    >
                      <Trans context="Layout, a">Main Website</Trans>
                    </a>
                  </li>
                )}
                {/* The licence (AGPL-3.0-or-later, section 13) says people who use a
                    changed version must be able to get its source. Every village
                    links it here; the address is the village's own setting. */}
                {cfg && (
                  <li>
                    <a
                      href={UPSTREAM_SOURCE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center"
                    >
                      <Trans context="site footer">Village OS source</Trans>
                    </a>
                  </li>
                )}
                {cfg && villageSource && (
                  <li>
                    <a
                      href={villageSource}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center"
                    >
                      {villageName ? <Trans context="site footer">{villageName}'s source</Trans> : <Trans context="site footer">Our source</Trans>}
                    </a>
                  </li>
                )}
                <li>
                  <Link href="/profile" className="text-white hover:underline transition-colors text-sm flex min-h-11 items-center">
                    <Trans context="Layout, Link">My Village Profile</Trans>
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="border-t border-white/20 pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
            {/* Solid white, not a fade. --color-teal-deep is a mid-tone, so
                even 100% white lands at 4.81:1 and every step of opacity below
                that drops small text under AA. Fine print gets its quietness
                from size here, not from lightness. */}
            <p className="text-white text-sm">
              <Trans context="Layout, p">© {new Date().getFullYear()}{villageName ? ` ${villageName}.` : ""} All rights reserved.
            </Trans></p>
            <div className="flex items-center gap-2 text-white text-sm">
              <TreePine className="w-4 h-4" />
              <span>{signoff === undefined ? "\u00a0" : `${signoff ? `${signoff} ` : ""}ReGenCivics.Earth`}</span>{/* i18n-ok: the platform's web address, a brand name */}
            </div>
          </div>
        </div>
      </footer>

      {/* Clearance so the fixed tab bar never covers the end of the footer.
          Height comes from --tabbar-h (index.css), which is the bar's own
          measurement and collapses to 0 from `md` up. It used to be spelled
          out here a second time, one border-width short of the truth, and a
          change to the bar's height would not have reached it. It is dropped
          entirely on the routes that render no bar. */}
      {!bare && !atEntrance && <div aria-hidden="true" style={{ height: "var(--tabbar-h)" }} />}

      {!atEntrance && <MobileTabBar inMenu={!!lit} />}
      {pathsOpen && <Suspense fallback={null}><PathsSheet onClose={() => setPathsOpen(false)} /></Suspense>}
      {mobileMenuOpen && <Suspense fallback={null}><MoreSheet entries={navEntries} itemsOf={groupItems} account={accountItems} onClose={() => setMobileMenuOpen(false)} villageDefault={cfg?.defaultLocale ?? null} lit={lit} /></Suspense>}
      {/* The entrance draws no corner, so at the door it is not even asked for. */}
      {atTheDoor ? null : <Suspense fallback={null}><MobileFab /></Suspense>}
      {/* ONCE, deliberately. The bell above renders twice (desktop bar, mobile
          bar) and CSS hides one of them; React mounts both. The celebration
          surface and the page's single polite live region live here so a
          member never sees the same moment twice. */}
      {user && <Suspense fallback={null}><MemberMoments /></Suspense>}
      {fireflyReady ? <FireflyPicker hrefs={[...NAV_PLACED.filter(isGroup).flatMap((g) => g.items.filter(visible)), ...accountItems].map((l) => l.href)} here={location} onPick={setFirefly} /> : null}
    </div>
    </MenuWaitingFor.Provider></MenuFirefly.Provider></MenuFolderNames.Provider>
  );
}
