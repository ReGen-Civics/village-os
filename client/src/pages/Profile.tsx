import Layout from "@/components/Layout";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import QuestsDoor, { QuestsReadFailed } from "@/components/profileDash/QuestsDoor";
import YourQuests from "@/components/profileDash/YourQuests";
import ProfileJourney from "@/components/ProfileJourney";
import NeedCard from "@/components/NeedCard";
import ProfileSheet from "@/components/ProfileSheet";
import HowWeWorkReadCard from "@/components/profile/HowWeWorkReadCard";
import ProfileHero from "@/components/ProfileHero";
import OnchainCard from "@/components/OnchainCard";
import WalletCard from "@/components/WalletCard";
import PayDoor from "@/components/pay/PayDoor";
import VentureAccountsCard from "@/components/VentureAccountsCard";
import RedemptionPanel from "@/components/RedemptionPanel";
import CashOwedPanel from "@/components/CashOwedPanel";
import SeasonSummarySection from "@/components/seasonSummary/SeasonSummarySection";
import MaturityLadder from "@/components/profile/MaturityLadder";
import PowersMap from "@/components/profile/PowersMap";
import PathsPanel, { type PathTile } from "@/components/profile/PathsPanel";
import InvitePanel from "@/components/profile/InvitePanel";
import StartHereCard from "@/components/profile/StartHereCard";
import RoleStartSteps from "@/components/profile/RoleStartSteps";
import type { MembershipSigning } from "@shared/membershipSigning";
import PathFacts from "@/components/profile/PathFacts";
import InventoryCard from "@/components/profile/InventoryCard";
import QuietSection from "@/components/profile/QuietSection";
import { SHEET_SECTIONS } from "@/components/profile/sheetSections";
import SeasonPlanSection from "@/components/profile/SeasonPlanSection";
import JoiningWordsSection from "@/components/profile/JoiningWordsSection";
import MyRoleCards, { RoleJumpLine } from "@/components/profileDash/MyRoleCards";
import { useClaimedAdvance } from "@/components/profileDash/useClaimedAdvance";
import MyMoonMount, { holdsReviewPower } from "@/components/myMoon/MyMoonMount";
import RolesBand from "@/components/profileDash/RolesBand";
import ProposeBanner from "@/components/roleProposal/ProposeBanner";
import ProposeRolesEntry from "@/components/roleProposal/ProposeRolesEntry";
import YourMoveCard, { ApplicantCards } from "@/components/profile/YourMoveCard";
import SurfacedBanner from "@/components/profile/SurfacedBanner";
import { useSurfaced } from "@/components/profile/useSurfaced";
import TheVessel from "@/components/profile/TheVessel";
import TaskBoard from "@/components/profile/TaskBoard";
import TasksWaitingCard from "@/components/profile/TasksWaitingCard";
import YourListMount from "@/components/yourList/YourListMount";
import ProfileJournalCard from "@/components/journal/ProfileJournalCard";
import { ProfileGeneKeysCard } from "@/components/geneKeys/ProfileGeneKeys";
import { TASK_BOARD_ANCHOR } from "@shared/sessionTasks";
import MoonDock from "@/components/profile/MoonDock";
import NightMotes from "@/components/profile/NightMotes";
import { useAuth } from "@/contexts/AuthContext";
import { useLingui, Trans } from "@lingui/react/macro";
import VoiceArea from "@/components/voice/VoiceArea";
import { useModule, useModuleOn } from "@/modules/ModuleProvider";
import { authToken, fetchGameMe, gameFetch, useGameConfig, type GameMe, type ProgressionCapability } from "@/lib/gameApi";
import { m, AnimatePresence } from "framer-motion";
import { Heart, Edit2, ArrowRight, CheckCircle2, Settings, UserPlus } from "lucide-react";
import { useTokenName } from "@/hooks/useTokenNames";
import { usePathLadders } from "@/hooks/usePathLadders";
import { FIRST_DAYS } from "@shared/roleStartWords";
import { PATH_MILESTONES } from "@shared/yourPath";
import YourPathCard from "@/components/path/YourPathCard";
import WeekStrip from "@/components/today/WeekStrip";
import { SeedOfLife } from "@/components/journey/nature";
import { rememberPath, type PathView } from "@/lib/usePath";
import { lazy, Suspense, useEffect, useState } from "react";
const OnboardingPath = lazy(() => import("@/components/profile/OnboardingPath"));
// MEET YOUR COMPANION (approved design, 14 Nov 2026): the guided welcome and its resume card, never on the first page.
const CompanionWelcomeMount = lazy(() => import("@/components/companionWelcome/CompanionWelcomeMount"));
import { Link, useLocation } from "wouter";
import ToVisitOrSignIn from "@/components/profile/ToVisitOrSignIn";
import { onProfileRefresh } from "@/lib/profileRefresh";
import { useStoryPageShown } from "@/lib/brochure";
import { roleWithHolders } from "@shared/roleHolderLabel";
import type { StageAdvance } from "@/components/StageAdvanced";
import StagePanel from "@/components/profileDash/StagePanel";
import TodayStrip from "@/components/profileDash/TodayStrip";
const TodayCard = lazy(() => import("@/components/todayCard/TodayCard"));
import AsksPanel from "@/components/asks/AsksPanel";
import FollowUps from "@/components/followUps/FollowUps";
import MyWeekCard from "@/components/priorities/MyWeekCard";
import TreasuryPanel from "@/components/profileDash/TreasuryPanel";
import LevelUpMoment from "@/components/profileDash/LevelUpMoment";
import ProfileTabs, { phoneTab, type ProfileTab } from "@/components/profileDash/ProfileTabs";
import { useDashData } from "@/components/profileDash/useDashData";
import PartiesCard from "@/components/profileDash/PartiesCard";
import { BTN_GOLD, BTN_LINE, H2, KICKER, LINK } from "@/components/profileDash/dashUi";
import { DOOR } from "@/components/journey/look";

/**
 * THE CHARACTER SHEET.
 *
 * The page this replaced answered "what data do we hold about this user". It
 * opened with settings, listed capability keys as identical chips, and gave
 * each path a card that could only ever say "Not recorded yet". A character
 * sheet answers three questions in order: who am I here, how far have I come
 * and what is next, and what can I do right now.
 *
 *   Hero        who am I here
 *   Next step   what is next, server-resolved, kept exactly as it was
 *   Paths       which parts of village life you are here for
 *   Maturity    how far you have come, and what opens the next rung
 *   Powers      what you can do right now, and where climbing leads
 *
 * ── THE GAME DASHBOARD (Rye approved the design on 2026-10-30) ──────────────
 *
 * The page now reads top to bottom as the approved character sheet: the hero,
 * the doors open to you, Today, the treasury, then two columns (the
 * quest log on the left, roles and powers on the right) and the settings
 * band. The sections under components/profileDash/ are new; everything below
 * them is the section it always was, moved and not rewritten. On a phone the
 * same sections split across five tabs (profileDash/ProfileTabs.tsx).
 *
 * ── EVERY FIGURE COMES OFF A PAYLOAD ────────────────────────────────────────
 *
 * There is no number on this page that this file computes, guesses or holds a
 * literal for. `stages` and `paths` come from `/api/game/config`, already
 * overlaid with this village's own variables. `stageIndex`, `consentedQuests`
 * and `capabilityCatalogue` come from `/api/game/progression`, from the same
 * reads that DECIDE the rung and the gate. A count that has no payload behind
 * it is not rendered at all.
 *
 * ── THE THEME MIGRATION, DONE AS PAIRS ──────────────────────────────────────
 *
 * The old page was theme-frozen, and that is what kept it safe: every card
 * paired a hardcoded surface (`bg-white`, `bg-gray-50`) with hardcoded
 * numbered-gray text, and neither half answers to `.dark`, so the pair held in
 * both themes. `--muted-foreground` IS theme-responsive, so dropping
 * `text-muted-foreground` onto a hardcoded `bg-gray-50` would measure 2.76:1
 * at night, a real AA failure invisible to anyone testing in daylight.
 *
 * So every card rebuilt here moved BOTH halves at once, to the semantic set:
 * `bg-card` / `text-card-foreground` / `text-muted-foreground` /
 * `border-border` / `bg-muted`. Those are the only foregrounds in this build
 * that are redefined under `.dark`. `--color-sage` and `--color-amber-ink` are
 * defined once in `@theme` and never redefined, so they are frozen dark inks
 * for light surfaces and are not used on any themed surface on this page.
 */

/** The anchors whose panels moved to Profile settings, and the group each now lives in. */
const MOVED_TO_SETTINGS: Record<string, string> = {
  "your-agent": "agents",
  "email-addresses": "account",
  "visitor-name": "privacy",
};

export default function Profile() {
  const { t } = useLingui();
  const storyShown = useStoryPageShown();
  const [, navigate] = useLocation();
  const tokenName = useTokenName(t({ message: "Recognition", context: "profile, name of the token while the village's own name loads" }));
  const { user, loading, updateProfile } = useAuth();
  const redemptionModule = useModule("redemption");
  const sessionsOn = useModuleOn("sessions");
  const governanceOn = useModuleOn("governance");
  const [editingBio, setEditingBio] = useState(false);
  const [bioText, setBioText] = useState(user?.bio || "");
  const [savingBio, setSavingBio] = useState(false);
  const [bioError, setBioError] = useState("");
  const [savingPath, setSavingPath] = useState<string | null>(null);
  const [pathError, setPathError] = useState("");
  const config = useGameConfig();
  /** The phone's tab (profileDash/ProfileTabs.tsx). A desktop shows every section whatever this holds. */
  const [tab, setTab] = useState<ProfileTab>("today");
  /** A crossing the profile claimed off /api/game/me (useClaimedAdvance), played as the full-screen moment. */
  const [advance, setAdvance] = useState<StageAdvance | null>(null);
  /** Every read the dashboard takes, once for the page. */
  const dash = useDashData(user?.id ?? null);
  /**
   * THE FIRST DAYS (audit M8, P7). While steps wait before a role starts, or the
   * holder's own onboarding path is within its first 14 days, the page asks for
   * nothing about next season and shows no stage or rank: somebody who arrived an
   * hour ago is not on a ladder yet.
   */
  const [startStepsShown, setStartStepsShown] = useState(false);
  /** The reader's own onboarding day: undefined until the path is read, null with none. */
  const [pathDay, setPathDay] = useState<number | null | undefined>(undefined);
  const eventsOn = useModuleOn("events");
  const geneKeysOn = useModuleOn("gene-keys");

  /**
   * The progression read, once for the page.
   *
   * Null until it lands, and null means UNKNOWN: Maturity and Powers stay away
   * until there is something true to draw, and never render a zero standing in
   * for an answer that has not arrived.
   */
  /** The progression read failed: the Quests door then says the general words, and My work keeps its link. */
  const [progFailed, setProgFailed] = useState(false);
  const [prog, setProg] = useState<{
    stageIndex: number;
    consentedQuests: number;
    /** Mandatory-module progress, absent on a server that predates the field. */
    training?: { done: number; required: number };
    capabilityCatalogue: ProgressionCapability[];
    /** This member's signed letter and the village's answer (shared/membershipSigning.ts). */
    signing?: MembershipSigning | null;
    /** The roles this member holds (`rolesFor`), named "Role (FirstName)" in the hero. */
    roles?: Array<{ id: string; name: string }>;
  } | null>(null);
  /*
   * ONE READ OF /api/game/me, AND IT IS WHAT MAKES THE BALANCE CORRECT.
   *
   * `user.recognitionBalance` is the cached MINOR-UNIT column and this page
   * printed it raw at 5xl, so a token with two decimals read a hundred times
   * too large. This payload carries the balance AND its scale together, which
   * is the only pair that can be formatted honestly, and it also carries the
   * budget the vessel needs and the stage the multiplier sentence needs.
   * Read once here and passed down rather than fetched per card.
   */
  const [me, setMe] = useState<GameMe | null>(null);
  const [meFailed, setMeFailed] = useState(false);
  /*
   * A FAILED RE-READ NEVER ERASES WHAT IS ALREADY IN HAND.
   *
   * `fetchGameMe` answers null for a non-ok response WITHOUT throwing, so a 500
   * arrived down the SUCCESS path and ran setMe(null). After a give that really
   * happened, that unmounted the vessel, the balance and the "Sent."
   * confirmation together, leaving a member one plausible retry away from
   * sending twice. `if (d)` is the whole fix, and it protects the standing row
   * as well, which a guard inside the vessel could never have reached.
   */
  const reloadMe = () => {
    fetchGameMe()
      .then((d) => {
        if (d) { setMe(d); setMeFailed(false); } else setMeFailed(true);
      })
      .catch(() => setMeFailed(true));
  };
  useEffect(reloadMe, []);
  useClaimedAdvance(me, setAdvance);
  /**
   * THE PATH (the Root): the one next step, from the conductor the server runs
   * (`me.path`, shared/yourPath.ts). The card, the strip and the whole-path
   * page all read this one answer. Null on a server older than the path, where
   * the page falls back to the cards it had.
   */
  const path: PathView | null = me?.path ? { ...me.path, visitor: false } : null;
  useEffect(() => rememberPath(me), [me]);
  /**
   * THE FIRST DAYS, DECIDED BY THE ROLE'S START DAY (verify B6). It used to
   * follow whether an onboarding path existed, so a new holder in a village
   * with no path was shown a rank and "Next: Guide" in their first hour. The
   * path's `fresh` reads the seating's start day and nothing else. Until the
   * read lands the page shows no rank at all, because a rank that flashes and
   * goes is still a rank shown.
   */
  const firstDays = me ? (path ? path.fresh : startStepsShown || (typeof pathDay === "number" && pathDay <= FIRST_DAYS)) : true;
  /**
   * PROFILE TODAY'S ONE STRIP OF TIME (Phase B, decision 1). Someone newly
   * seated reads their first fourteen days (drawn inside the onboarding card);
   * everyone else reads their week. Nothing is drawn until the path is read,
   * so a newly seated holder never sees the week flash and go.
   */
  const weekShown = pathDay !== undefined && !(typeof pathDay === "number" && pathDay >= 1 && pathDay <= FIRST_DAYS);
  /*
   * ONE READ, AND IT RE-READS FOR EVERYBODY.
   *
   * GameDashboard kept its own /api/game/me and its own refresh listener, so
   * the profile fetched that payload twice on every mount, and a give updated
   * the two cards on two different round trips. The page owns the read now and
   * hands it down, which halves the requests AND means the vessel and the
   * dashboard can no longer disagree about a balance for the width of one
   * fetch.
   */
  useEffect(() => onProfileRefresh(reloadMe), []);

  /*
   * A LINK TO A PANEL THAT MOVED to Profile settings (Direction D) still lands: /profile#your-agent from an
   * older email or page goes to /profile/settings#agents, and so on. Read once, on arrival.
   */
  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, "");
    const to = MOVED_TO_SETTINGS[hash];
    if (to) navigate(`/profile/settings#${to}`, { replace: true });
  }, [navigate]);

  useEffect(() => {
    let live = true;
    // Signed out there is no progression to read and the route answers 401,
    // which every browser logs as a failure on the page itself. `authToken`
    // reads a blocked store as no session, so it cannot throw here.
    if (!authToken()) return;
    gameFetch("/api/game/progression")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (live && d) setProg(d);
        else if (live) setProgFailed(true);
      })
      .catch(() => live && setProgFailed(true));
    return () => {
      live = false;
    };
  }, []);

  /**
   * Where this member stands on each path they walk.
   *
   * Called before the early returns below, because a hook has to be. Null until
   * it lands and null means UNKNOWN, the same contract `prog` above holds: no
   * ladder is drawn until there is one to draw. A member who walks no path
   * makes no request at all, and claiming a path re-reads.
   */
  const { ladders, particulars, failed: laddersFailed } = usePathLadders(user?.paths ?? []);

  /**
   * Take a path or let one go.
   *
   * The tile never draws its own conclusion. `updateProfile` reads the
   * Response, throws on a refusal, and replaces the member from the body the
   * server sent, so the tile is showing what was SAVED and not what was
   * clicked. A 400 from claimPaths lands in `pathError` and the tile stays as
   * it was, which is the honest picture of a claim that did not land.
   */
  const togglePath = async (pathId: string) => {
    if (savingPath || !user) return;
    setSavingPath(pathId);
    setPathError("");
    const next = user.paths.includes(pathId)
      ? user.paths.filter((p) => p !== pathId)
      : [...user.paths, pathId];
    try {
      await updateProfile({ paths: next });
    } catch (e: any) {
      // `updateProfile` rethrows the server's own `error` field, and one of
      // them is a machine code: a revoked or expired token answers
      // "auth_required", which was reaching the member verbatim. The 400 from
      // claimPaths is already a sentence and is shown as it stands.
      setPathError(
        e?.message === "auth_required"
          ? t({ message: "Your session ended. Sign in again to change your paths.", context: "profile, error when the session ended while choosing a path" })
          : e?.message || t({ message: "That didn't save. Try again.", context: "profile, error when choosing a path fails to save" }),
      );
    } finally {
      setSavingPath(null);
    }
  };

  // Saved from the floating save bar (components/SaveBar.tsx), which shows
  // whatever the save answered.
  const saveBio = async (): Promise<SaveResult> => {
    setSavingBio(true);
    setBioError("");
    try {
      await updateProfile({ bio: bioText });
      setEditingBio(false);
      return { ok: true };
    } catch (e: any) {
      const why = e?.message || t({ message: "That didn't save. Try again.", context: "profile, error when the bio fails to save" });
      setBioError(why);
      return { ok: false, reason: why };
    } finally {
      setSavingBio(false);
    }
  };

  /*
   * ── THIS BLOCK SITS ABOVE THE EARLY RETURNS, AND HAS TO ────────────────
   *
   * `useSurfaced` is a hook, and the two guards below this point return before
   * the rest of the component runs. Called after them, it runs on some renders
   * and not others, and React counts hooks per render: the count changed and
   * the page threw "Rendered more hooks than during the previous render".
   *
   * It was invisible in testing for a reason worth recording. This route is
   * lazy, so on a normal load the chunk usually arrives AFTER AuthContext has
   * flipped `loading` to false, and the first render already runs the hook.
   * The deterministic break is SIGN OUT: `user` goes null, the second guard
   * returns, the hook count drops, and the profile throws on the way out. No
   * QA pass that never signs out can see it.
   *
   * Nothing here may read `user` without a guard of its own, because at this
   * point in the render `user` is still allowed to be null.
   */
  const offerKnown = config !== null;
  /*
   * WHAT IS OPEN TO THIS MEMBER, in the sheet's own declared order, which is
   * the order the surfacing queue meets them in.
   *
   * A path section counts as open the moment the path is walked. The bands that
   * are always present are not candidates at all: "newly open" has to mean
   * something a member did not have before, and a section every member has had
   * since their first minute has never opened for anybody.
   */
  const walkedPaths = user?.paths ?? [];
  const openSections = SHEET_SECTIONS.filter(
    (sec) => sec.band === "path" && sec.path && walkedPaths.includes(sec.path),
  ).map((sec) => sec.id);
  const surfaced = useSurfaced(openSections, offerKnown);

  if (loading) {
    return (
      <Layout>
        <div className="sheet-night flex min-h-screen items-center justify-center bg-background">
          <m.div animate={{ rotate: 360 }} transition={{ duration: 2, repeat: Infinity }}>
            <Heart className="h-12 w-12 text-teal-deep" />
          </m.div>
        </div>
      </Layout>
    );
  }

  if (!user) return <ToVisitOrSignIn />;

  const recentContributions = (user.contributions ?? []).slice(-5).reverse();

  /**
   * Every path this member can act on: what the village offers, then anything
   * they already hold that the offer no longer names. `config` is null until
   * /api/game/config answers, and null means UNKNOWN: the offer is left out
   * until it arrives instead of being guessed at, so a fork's own paths are
   * never briefly overwritten by this build's four.
   *
   * The union is the point. The server agrees, and says so in claimPaths: an
   * id you already hold stays claimable however the offer moves, so a member
   * can always see a retired path and let it go.
   */
  const offeredPaths = config?.paths ?? [];

  const surfacedSection = SHEET_SECTIONS.find((sec) => sec.id === surfaced.sectionId);
  const surfacedLabel = surfacedSection?.path
    ? (offeredPaths.find((p) => p.id === surfacedSection.path)?.label ?? "")
    : "";

  const pathTiles: PathTile[] = [
    ...offeredPaths.map((p) => ({
      id: p.id,
      label: p.label,
      role: p.role,
      // A path whose page is switched off keeps its tile and loses the link.
      route: storyShown(p.route) ? p.route : "",
      offered: true,
    })),
    ...user.paths
      .filter((id) => !offeredPaths.some((p) => p.id === id))
      .map((id) => ({ id, label: id, role: "", route: "", offered: false })),
  ];

  const stages = config?.stages ?? null;
  const rolesLine = (prog?.roles ?? []).map((r) => roleWithHolders(r.name, [user.name])).join(", ");
  const seasonWords = dash.season
    ? [dash.season.name, dash.season.day !== null && dash.season.of !== null ? `day ${Math.min(dash.season.day, dash.season.of)} of ${dash.season.of}` : ""].filter(Boolean).join(" · ")
    : null;
  const claimedQuests = (me?.quests ?? []).filter((q) => q.status === "claimed" || q.status === "submitted");
  const tabOf = (mine: ProfileTab | readonly ProfileTab[]) => phoneTab(tab, mine);
  /** A follow-up row that lives further down: show its tab (a phone hides the others), then bring it into view.
      A task's own hash is the board's to answer (it opens the card itself). */
  const openFromFollowUps = (href: string) => {
    setTab(href === "#roles" ? "roles" : "quests");
    if (href.startsWith("#task-")) return;
    window.requestAnimationFrame(() => document.getElementById(href.slice(1))?.scrollIntoView({ block: "start" }));
  };

  return (
    <Layout>
      {/*
        `sheet-night` is the whole theme change. It redeclares the semantic
        colour tokens and the display face on THIS element, so every descendant
        that already reads `bg-card`, `text-muted-foreground`, `border-border`
        and the rest resolves them against the night world instead of the app's
        light or dark one. The dashboard's own `dash-*` tokens live beside them
        in client/src/index.css.

        NightMotes is `absolute inset-0` and needs this element to be what it
        measures. MoonDock is `fixed` and placed last for source order: a
        keyboard reaches the member's own page before it reaches an ornament.
      */}
      <div className="relative sheet-night min-h-screen bg-background pb-32 pt-4 sm:py-10 md:pb-28 [&_[id]]:scroll-mt-28 max-sm:[&_[id]]:scroll-mt-40">
        <NightMotes />
        <div className="relative mx-auto max-w-[1300px] px-4 sm:px-10">
          <ProfileTabs tab={tab} onTab={setTab} />
          <m.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-6 sm:gap-8">
            {/* YOUR PATH, the one featured card (the Root): the next step, what comes after, and the walk so
                far. The steps before a role starts and the texts waiting on the reader are drawn inside it, so
                the page has one "next" and no second card. On a server older than the path, the two cards stand alone. */}
            <div className={`empty:hidden ${tabOf(["today"])}`}><ApplicantCards /></div>{path ? (
              <div className={tabOf(["today", "roles"])}>
                <YourPathCard path={path}>
                  <RoleStartSteps embedded skipHref={path.step.href} onShown={setStartStepsShown} />
                  {!startStepsShown && <YourMoveCard embedded />}
                </YourPathCard>
              </div>
            ) : (
              <>
                <RoleStartSteps onShown={setStartStepsShown} />
                <div className={`empty:hidden ${tabOf(["today", "roles"])}`}>{!startStepsShown && <YourMoveCard />}</div>
              </>
            )}
            {/* "Our first 14 days" sits directly under the path card, on Today and Roles (audit M8). */}
            <div className={`empty:hidden ${tabOf(["today", "roles"])}`}>
              <Suspense fallback={null}><OnboardingPath onDay={setPathDay} /></Suspense>
            </div>
            {weekShown ? (
              <div className={tabOf("today")}>
                <WeekStrip meetings={dash.meetings} taskDue={dash.tasks?.nextDue ?? null} eventsOn={eventsOn} />
              </div>
            ) : null}
            {/* The door to proposing. The next-season banner is one of the path's own rules now, so it is
                drawn only where there is no path to say it. On a phone it sits with the member's own work and
                roles (round 2, 27 Nov 2026): Today keeps only what is next. */}
            <div className={`flex flex-col gap-4 empty:hidden ${tabOf(["quests", "roles"])}`}>
              {!path && !firstDays && <ProposeBanner />}
              {!firstDays && <ProposeRolesEntry />}
            </div>
            {/* WHO YOU ARE PLAYING, FIRST. No rung on the face (the prune): the hero
                carries the person, their badges and their moons on the land. It stays on Today (the menu's QA,
                27 Nov 2026: the lead did not ask for it to move). */}
            <div className={tabOf("today")}>
              <ProfileHero
                name={user.name}
                handle={user.handle}
                season={seasonWords}
                rolesLine={rolesLine || null}
                badges={dash.badgeList}
                maxFeatured={dash.maxFeatured}
                actions={
                  <div className="hidden items-center gap-3 sm:flex">
                    <a href="#invite" className={BTN_GOLD}>
                      <Trans context="Profile, a"><UserPlus className="h-[18px] w-[18px]" aria-hidden="true" />
                      Invite a friend
                    </Trans></a>
                    <Link href="/profile/settings" className={BTN_LINE}>
                      <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
                      {t({ message: "Settings", context: "Profile: the hero's door to the settings page" })}
                    </Link>
                  </div>
                }
                about={
                  <div className="hidden flex-col gap-2.5 sm:flex">
                    <p className="m-0 max-w-[620px] text-[15px] text-foreground/85">
                      {user.bio ? `"${user.bio}" ` : `${t({ message: "No about line yet.", context: "profile, header, when the member has no about line" })} `}
                      <a href="#about" className={`${LINK} text-sm`}>
                        {user.bio ? t({ message: "Edit about me and links", context: "profile, header, link to the about section when a bio exists" }) : t({ message: "Write one", context: "profile, header, link to the about section when no bio exists" })}
                      </a>
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs uppercase tracking-[0.15em] text-muted-foreground"><Trans context="Profile, span">Paths</Trans></span>
                      {user.paths.map((id, i) => (
                        <span
                          key={id}
                          className={`rounded-full border px-3 py-1 text-[13px] ${i === 0 ? "border-dash-gold bg-dash-gold text-dash-gold-ink" : "border-border text-foreground"}`}
                        >
                          {offeredPaths.find((p) => p.id === id)?.label ?? id}
                        </span>
                      ))}
                      <a href="#sheet-paths" className={`${LINK} text-[13px]`}>
                        {user.paths.length ? t({ message: "Walk another path", context: "profile, header, link to the paths section when a path is chosen" }) : t({ message: "Choose a path", context: "profile, header, link to the paths section when no path is chosen" })}
                      </a>
                    </div>
                  </div>
                }
                footer={
                  /* The walk so far, as the seed: the bar toward the next rung and its "Next:" are gone
                     (the Root). A person's steps are their own walk, never a fill toward a rank. */
                  <div className="mt-1 flex w-full max-w-[640px] flex-col items-center gap-3 sm:mt-3.5 sm:flex-row sm:items-center">
                    {path ? (
                      <Link href="/path" className="group inline-flex min-h-11 items-center gap-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring" data-hero-seed="">
                        <SeedOfLife size="sm" total={PATH_MILESTONES.length} walked={path.walked.length} label={t({ message: `Your path: ${path.walked.length} of ${PATH_MILESTONES.length} steps walked`, context: "your path, the seed drawing" })} />
                        <span className="underline-offset-4 group-hover:underline">{t({ message: `Your walk so far`, context: "your path, the profile hero" })}</span>
                      </Link>
                    ) : null}
                    <a href="#invite" className={`${BTN_GOLD} w-full sm:hidden`}>
                      <Trans context="Profile, a">Invite a friend
                    </Trans></a>
                  </div>
                }
              />
            </div>

            {/* TODAY'S CARD, near the top: drawn only for a member who has found their lines (Direction D). */}
            {geneKeysOn ? (
              <div className={`empty:hidden ${tabOf("today")}`}>
                <Suspense fallback={null}>
                  <TodayCard />
                </Suspense>
              </div>
            ) : null}

            {/* The stat row (Paths walked, Quests done, Badges, Tokens, Powers open) is retired: the prune
                keeps no totals beside a person's name. What they hold is drawn where it lives. */}
            {stages && prog && !firstDays ? (
              <div className={tabOf("today")}>
                <StagePanel catalogue={prog.capabilityCatalogue ?? []} stages={stages} nextAction={path ? null : (me?.nextAction ?? null)} />
              </div>
            ) : null}

            <div className={tabOf("today")}>
              <TodayStrip data={dash} stepsWaiting={startStepsShown} pathSpeaks={!!path} />
            </div>

            <div className={tabOf("today")}>
              <Suspense fallback={null}>
                <CompanionWelcomeMount firstName={(user.name ?? "").trim().split(/\s+/)[0] || "friend"} onTab={setTab} />
              </Suspense>
            </div>

            {/* WHO HELPS YOU (the guide) moved to Profile settings, Connected tools and agents (Direction D, 25 Nov 2026). */}

            {/* HOW MUCH YOU GIVE (0383) moved onto the Your roles card (RolesCommitment), off the front of the page (Rye, 14 Nov 2026). */}

            {/* FOLLOW-UPS, ONE LIST (Direction D): your tasks, your roles' tasks, what members asked of you, and
                what you wait on from others, grouped Today, Coming up and Waiting on others. Each row opens where
                it lives in full: the task board and the asks panel below, the role on the roles band. */}
            <div className={`scroll-mt-28 empty:hidden ${tabOf("today")}`}>
              <FollowUps sessionsOn={sessionsOn} onGo={openFromFollowUps} />
            </div>

            {/* THIS WEEK AND YOUR ASKS (shared/priorities.ts): your top priority, and where what you asked of a role sits. */}
            {sessionsOn && (
              <div id="my-week" className={`scroll-mt-28 empty:hidden ${tabOf("today")}`}>
                <MyWeekCard />
              </div>
            )}
            {/* WHAT YOU ASKED OF A ROLE is a row of Follow-ups now, under Waiting on others. */}

            {/* YOUR COMPANIONS stand in the corner now, on every page: the corner button (MobileFab, phone doors v4). */}

            <div className={tabOf("treasury")}>
              <TreasuryPanel
                data={dash}
                claimedQuests={claimedQuests}
                particulars={particulars ?? null}
                redeemOn={!!redemptionModule}
                seasonName={dash.season?.name ?? null}
              />
            </div>

            {/* THE TWO COLUMNS: what is on your plate, and your character. */}
            <div className="flex flex-wrap items-start gap-6 sm:gap-8">
              <div className="flex min-w-0 flex-[999_1_660px] flex-col gap-6 sm:gap-8">
                <p aria-live="polite" className="sr-only">
                  {surfacedSection && surfacedLabel ? t({ message: `${surfacedLabel} is newly open to you.`, context: "profile, announced to screen readers when a section has opened" }) : ""}
                </p>
                {surfacedSection && surfacedLabel ? (
                  <div className={tabOf("today")}>
                    <SurfacedBanner
                      title={surfacedLabel}
                      because={surfacedSection.quiet.replace(/, once you walk.*$/, ".")}
                      onGo={() => {
                        surfaced.acknowledge(surfacedSection.id);
                        setTab("sheet");
                        (document.getElementById(`sheet-${surfacedSection.id}`) ??
                          document.getElementById("sheet-paths"))?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                    />
                  </div>
                ) : null}

                {/* START HERE: the one next step from joining to proposing, owner only.
                    It heads the quest log: the stage panel above carries the
                    server's next step, and the design has nothing between it and Today.
                    `undefined` signing means the progression read has not landed. */}
                {/* With a path the card at the top of the page is the one "start here"; this one stands only where there is none. */}
                <div className={`empty:hidden ${tabOf("quests")}`}>
                  {!path && <StartHereCard ownerId={user.id} me={me} signing={prog ? (prog.signing ?? null) : undefined} config={config} catalogue={prog?.capabilityCatalogue} />}
                </div>
                {/* The quest log: every task taken on in a live session, what
                    this member's roles hold, and what waits on a power they
                    hold. Emails and notices land on #my-tasks. */}
                {/* On Today, Follow-ups carries what waits on you; the quest log keeps its short count. */}
                <div className={tabOf("quests")}>
                  <TasksWaitingCard enabled={sessionsOn} />
                </div>
                {/* ASKED OF YOU in full: Done, Not mine, your own asks and "Ask someone" (shared/memberAsks.ts).
                    Follow-ups links its ask rows here. */}
                <div id="waiting" className={`scroll-mt-28 ${tabOf("quests")}`}>
                  <AsksPanel />
                </div>
                {(sessionsOn || governanceOn) && (
                  <div id={TASK_BOARD_ANCHOR} className={`scroll-mt-28 ${tabOf("quests")}`}>
                    <TaskBoard sessions={sessionsOn} />
                    <YourListMount />
                  </div>
                )}
                <div className={tabOf("quests")}>
                  {me ? <YourQuests claims={me.quests ?? []} /> : meFailed && <QuestsReadFailed onRetry={reloadMe} />}{/* in full: doing, done, suited */}
                  {/* The village's board is one door now (the portal's next moves, 27 Nov 2026), last for a role holder. */}
                  <QuestsDoor holdsRole={prog ? (prog.roles ?? []).length > 0 : progFailed ? false : undefined} />
                </div>
                {/* Deeds: stage turns, firsts, recognition flows, the ledger. */}
                <div id="ledger" className={`scroll-mt-28 ${tabOf("treasury")}`}>
                  <ProfileJourney />
                </div>
              </div>

              <aside aria-label={t({ message: "Your character", context: "Profile, aria-label" })} className="flex min-w-0 flex-[1_1_360px] flex-col gap-6 sm:gap-8">
                <div className={`empty:hidden ${tabOf("quests")}`}>
                  <PartiesCard data={dash} />
                </div>
                <div id="my-needs" className={tabOf("sheet")}>
                  <NeedCard />
                </div>
                <div className={`scroll-mt-28 ${tabOf("sheet")}`}>
                  <ProfileJournalCard />
                </div>
                <div className={`scroll-mt-28 ${tabOf("sheet")}`}>
                  <ProfileGeneKeysCard owner={user?.id ? String(user.id) : null} />
                </div>
              </aside>
            </div>

            {/* The work roles, the card and the season sit across the page.
                In the narrow character column the headings wrapped a word at
                a time and the applications card left a blank field beside it.
                The proposal door itself stays at the top. */}
            {/* One card per role (MyRoleCards: Your roles and the player card, merged) in the card slot, so a phone still draws My moon first (batch 157). */}
            <RolesBand
              id="roles"
              className={`scroll-mt-28 ${tabOf("roles")}`}
              roles={<RoleJumpLine />}
              card={<MyRoleCards firstDays={firstDays} />}
              moon={<MyMoonMount reviewer={holdsReviewPower(prog?.capabilityCatalogue)} />}
              season={!firstDays ? <SeasonPlanSection /> : null}
            />
            {config && prog ? (
              <div className={tabOf("roles")}>
                <PowersMap
                  catalogue={prog.capabilityCatalogue ?? []}
                  stages={config.stages}
                  stageIndex={prog.stageIndex}
                  consentedQuests={prog.consentedQuests}
                  training={prog.training ?? null}
                />
              </div>
            ) : null}

            {/* THE SHEET: about you, your paths and the settings, as the design's
                last band. Each one is the section it always was. */}
            <div className={`flex flex-col gap-6 sm:gap-8 ${tabOf("sheet")}`}>
              <div>
                <p className={KICKER}>{t({ message: "Your sheet", context: "Profile: the last band's eyebrow" })}</p>
                <h2 className={H2}>{t({ message: "About you, your paths and what you hold", context: "Profile: the last band's heading" })}</h2>
              </div>
              {/* ABOUT YOU IS A DAY-ONE ACT. The bio Save is the whole point: the editor used to discard every word on close, silently. */}
              <m.section
                id="about"
                aria-labelledby="bio-h"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="scroll-mt-28 rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8"
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <h2 id="bio-h" className="font-display text-2xl font-bold text-card-foreground">
                    <Trans context="Profile, h2">About you
                  </Trans></h2>
                  <button
                    type="button"
                    onClick={() => {
                      setBioText(user.bio || "");
                      setEditingBio(!editingBio);
                    }}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-muted"
                    aria-label={editingBio ? t({ message: "Stop editing your bio", context: "Profile, aria-label" }) : t({ message: "Edit your bio", context: "Profile, aria-label" })}
                  >
                    <Edit2 className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  </button>
                </div>
                {editingBio ? (
                  <>
                    <label htmlFor="profile-bio" className="sr-only">
                      <Trans context="Profile, label">Your bio
                    </Trans></label>
                    <VoiceArea
                      value={bioText}
                      onValue={setBioText}
                      talk={{
                        label: t({ message: "Your bio", context: "voice field label: profile bio" }),
                        purpose: t({ message: "A few sentences about who you are and what you bring to the village.", context: "voice field purpose: profile bio" }),
                      }}
                    >
                    <textarea
                      id="profile-bio"
                      value={bioText}
                      onChange={(e) => setBioText(e.target.value)}
                      placeholder={t({ message: "Tell us about yourself...", context: "Profile, placeholder" })}
                      className="w-full rounded-lg border border-border bg-background p-4 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      rows={4}
                    />
                    </VoiceArea>
                    {bioError && (
                      <p role="alert" className="mt-2 text-sm text-destructive">
                        {bioError}
                      </p>
                    )}
                    <p aria-live="polite" role="status" className="sr-only">
                      {savingBio ? t({ message: "Saving your bio.", context: "profile, announced to screen readers while the bio saves" }) : ""}
                    </p>
                  </>
                ) : (
                  <p className="text-lg leading-relaxed text-muted-foreground">
                    {user.bio || t({ message: "No bio yet. Add one to help other villagers know you.", context: "profile, about section, when the member has no bio" })}
                  </p>
                )}
                {/* Outside the editor, so "Saved" can still show once it closes. */}
                <SaveBar
                  count={editingBio && bioText !== (user.bio || "") ? 1 : 0}
                  onSave={saveBio}
                  onDiscard={() => { setBioText(user.bio || ""); setEditingBio(false); setBioError(""); }}
                />
              </m.section>
              <JoiningWordsSection />
              {/* The anchor the surfaced banner and "Walk another path" point at. */}
              <div id="sheet-paths" className="scroll-mt-40">
                <PathsPanel
                  tiles={pathTiles}
                  claimedIds={user.paths}
                  offerKnown={offerKnown}
                  saving={savingPath}
                  error={pathError}
                  onToggle={togglePath}
                  ladders={ladders}
                />
              </div>

              {config && prog ? (
                <MaturityLadder title={config.ladder?.title} stages={config.stages} stageIndex={prog.stageIndex} />
              ) : null}

              {/* BORROWED AND BOOKED: loans, stays and homes asked about, live only.
                  Homes are listed once: on the Resident path card when walked. */}
              <InventoryCard lotsOnPath={user.paths.includes("resident")} />


              {/* THE PATH BAND: a walked path's particulars, an unwalked one's quiet line. */}
              {SHEET_SECTIONS.filter((sec) => sec.band === "path" && sec.path && user.paths.includes(sec.path)).map((sec) => (
                <PathFacts
                  key={sec.id}
                  pathId={sec.path ?? ""}
                  title={offeredPaths.find((p) => p.id === sec.path)?.label ?? sec.path ?? ""}
                  particulars={particulars}
                  unavailable={laddersFailed}
                />
              ))}
              {SHEET_SECTIONS.filter((sec) => sec.band === "path" && sec.path && !user.paths.includes(sec.path)).map((sec) => {
                const label = offeredPaths.find((p) => p.id === sec.path)?.label ?? sec.path ?? "";
                return (
                  <QuietSection
                    key={sec.id}
                    title={label}
                    quiet={sec.quiet.replace("{path}", label)}
                    action={t({ message: `Walk the ${label} path`, context: "profile, a section waiting on a path, button that walks the path" })}
                    busy={savingPath === sec.path}
                    onAction={() => sec.path && void togglePath(sec.path)}
                  />
                );
              })}

              {/* Contributions */}
              <m.section
                aria-labelledby="contrib-h"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8"
              >
                <h2 id="contrib-h" className="mb-6 font-display text-2xl font-bold text-card-foreground">
                  <Trans context="Profile, h2">Your contributions
                </Trans></h2>
                {recentContributions.length === 0 ? (
                  /* R47: say what is missing, then point at the one door. */
                  storyShown("/work-with-us") ? (
                    <p className="text-muted-foreground">
                      <Trans context="Profile, p">No contributions yet. Propose one through{" "}
                      <Link href="/work-with-us" className="font-medium text-foreground underline underline-offset-2">
                        Work With Us
                      </Link>
                      .
                    </Trans></p>
                  ) : (
                    <p className="text-muted-foreground"><Trans context="Profile, p">No contributions yet.</Trans></p>
                  )
                ) : (
                  <ul className="space-y-4">
                    <AnimatePresence>
                      {recentContributions.map((contrib, idx) => (
                        <m.li
                          key={contrib.id}
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: idx * 0.1 }}
                          className="flex flex-wrap items-start gap-4 rounded-lg border border-border bg-muted p-4"
                        >
                          <CheckCircle2 className="mt-1 h-5 w-5 shrink-0 text-foreground" aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold break-words text-foreground">{contrib.description}</p>
                            <p className="text-sm text-muted-foreground">{contrib.type}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-lg font-semibold text-foreground">
                              {contrib.paid?.length
                                ? contrib.paid.map((p) => `+${p.amount} ${p.name}`).join(", ")
                                : contrib.recognitionEarned > 0
                                  ? `+${contrib.recognitionEarned}`
                                  : null}
                            </p>
                            <p className="text-xs text-muted-foreground">{new Date(contrib.date).toLocaleDateString()}</p>
                          </div>
                        </m.li>
                      ))}
                    </AnimatePresence>
                  </ul>
                )}
              </m.section>

              <HowWeWorkReadCard />{/* What you have read: How we work together, with the way back in (27 Nov 2026). */}
              {/* Standing, gratitude and this moon, from /api/me/profile. */}
              <ProfileSheet />

              {/* INVITE SOMEBODY. The hero's "Invite a friend" lands here. */}
              <div id="invite" className="scroll-mt-28">
                <InvitePanel />
              </div>

              {/* PROFILE SETTINGS, its own page (Direction D, 25 Nov 2026): email addresses, who sees what,
                  notifications and your data, language and look, inner life, your guide and your agent, time
                  zone, booking link, agreements and sign out. One door here; the header's account menu has another. */}
              <Link href="/profile/settings" className={DOOR} data-settings-door="">
                <span className="inline-flex items-center gap-3">
                  <Settings className="h-5 w-5 text-notice" aria-hidden="true" />
                  {t({ message: "Profile settings", context: "Profile: the door to the settings page" })}
                </span>
                <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </div>

            {/*
              THE PURSES' OWN DOORS, on the Treasury tab. Each card is the one it
              always was; the treasury above summarises them and links down.

              The vessel is giving, beside the allowance it spends. WalletCard is
              /profile#wallet from the account menu. PayDoor opens /pay, where
              members send and receive credits; it is deliberately ungated, like
              the redemption panel below it, which still renders with the
              exchange off: `/wallet` sits behind the exchange module, so this
              is redemption's only member-facing door.
            */}
            <div className={`flex flex-col gap-6 sm:gap-8 ${tabOf("treasury")}`}>
              <TheVessel
                gratitude={me?.gratitude ?? null}
                here={me?.stage ?? null}
                failed={meFailed}
                onGiven={reloadMe}
              />
              <WalletCard />
              <div id="send-tokens" className="scroll-mt-28">
                <PayDoor />
              </div>
              <VentureAccountsCard /> {/* 0419: the ventures this member runs; nothing until the village opens venture accounts */}
              {user && redemptionModule && (
                <div id="redeem" className="scroll-mt-28">
                  <RedemptionPanel />
                </div>
              )}
              {user && <CashOwedPanel /> /* 0285: cash owed, and the books for whoever holds cash.pay */}
              {user && <SeasonSummarySection /> /* idea 4: your season summed up, shareable as a picture */}
              {/* S47: on-chain holdings, renders nothing until the village turns the economics section on */}
              <OnchainCard />
            </div>

            {/* Quick links, inside the SPA router. */}
            <m.nav
              aria-labelledby="links-h"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className={`rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8 ${tabOf("sheet")}`}
            >
              <h2 id="links-h" className="mb-4 font-display text-lg font-bold text-card-foreground">
                <Trans context="Profile, h2">Quick links
              </Trans></h2>
              <ul className="space-y-2">
                {[
                  { href: "/quests", label: t({ message: "Quests", context: "profile, quick links" }) },
                  { href: "/circles", label: t({ message: "Circles", context: "profile, quick links" }) },
                  { href: "/housing", label: t({ message: "Housing", context: "profile, quick links" }) },
                ]
                  .filter((l) => storyShown(l.href))
                  .map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} className="flex min-h-11 items-center justify-between rounded-lg p-3 hover:bg-muted">
                        <span className="text-sm font-medium text-foreground">{l.label}</span>
                        <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
              </ul>
            </m.nav>
          </m.div>
        </div>
        <MoonDock />
      </div>
      {advance ? (
        <LevelUpMoment
          advance={advance}
          name={user.name}
          portrait={null}
          onClose={() => setAdvance(null)}
        />
      ) : null}
    </Layout>
  );
}
