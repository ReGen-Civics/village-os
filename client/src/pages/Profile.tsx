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
import { SHEET_SECTIONS, sectionLine } from "@/components/profile/sheetSections";
import SeasonPlanSection from "@/components/profile/SeasonPlanSection";
import JoiningWordsSection from "@/components/profile/JoiningWordsSection";
import MyRoleCards, { RoleJumpLine, useHeldSeats } from "@/components/profileDash/MyRoleCards";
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
import { Heart, Edit2, CheckCircle2, Settings, UserPlus, ChevronDown } from "lucide-react";
import { useTokenName } from "@/hooks/useTokenNames";
import { usePathLadders } from "@/hooks/usePathLadders";
import { FIRST_DAYS } from "@shared/roleStartWords";
import { PATH_MILESTONES } from "@shared/yourPath";
import YourPathCard from "@/components/path/YourPathCard";
import WeekStrip from "@/components/today/WeekStrip";
import { SeedOfLife } from "@/components/journey/nature";
import { rememberPath, type PathView } from "@/lib/usePath";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
const OnboardingPath = lazy(() => import("@/components/profile/OnboardingPath"));
// MEET YOUR COMPANION (approved design, 14 Nov 2026): the guided welcome and its resume card, never on the first page.
const CompanionWelcomeMount = lazy(() => import("@/components/companionWelcome/CompanionWelcomeMount"));
import { Link, useLocation } from "wouter";
import ToVisitOrSignIn from "@/components/profile/ToVisitOrSignIn";
import { onProfileRefresh } from "@/lib/profileRefresh";
import { useStoryPageShown } from "@/lib/brochure";
import type { StageAdvance } from "@/components/StageAdvanced";
import StagePanel from "@/components/profileDash/StagePanel";
const TodayCard = lazy(() => import("@/components/todayCard/TodayCard"));
import AsksPanel from "@/components/asks/AsksPanel";
import FollowUps from "@/components/followUps/FollowUps";
import MyWeekCard from "@/components/priorities/MyWeekCard";
import TreasuryPanel from "@/components/profileDash/TreasuryPanel";
import { AlsoWaiting } from "@/components/profileDash/TodayStrip";
import LevelUpMoment from "@/components/profileDash/LevelUpMoment";
import ProfileTabs, { panelId, tabButtonId, type ProfileTab, type SheetTab } from "@/components/profileDash/ProfileTabs";
import SheetSearch from "@/components/profileSheet/SheetSearch";
import SheetHorizon, { HorizonSky } from "@/components/profileSheet/SheetHorizon";
import { PlateKeys, PlateStats } from "@/components/profileSheet/PlateParts";
import AgentsPanel, { NEST_HREF } from "@/components/profileSheet/AgentsPanel";
import { useMyCommitment } from "@/lib/useMyCommitment";
import { useDashData } from "@/components/profileDash/useDashData";
import PartiesCard from "@/components/profileDash/PartiesCard";
import { BTN_LINE, LINK } from "@/components/profileDash/dashUi";
import { getFormattingLocale } from "@/i18n/i18n";
import { EYEBROW } from "@/components/journey/look";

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

/** The anchors whose panels moved off the profile, and where each lives now. */
const MOVED_TO_SETTINGS: Record<string, string> = {
  // The agent panel left settings for the Macaw Nest (#2345, the lead, 8 Dec 2026); the Agents tab has the door.
  "your-agent": NEST_HREF,
  "map-light": "/profile/settings#notifications",
  "email-addresses": "/profile/settings#account",
  "visitor-name": "/profile/settings#privacy",
};

export default function Profile() {
  const { t } = useLingui();
  const storyShown = useStoryPageShown();
  const [, navigate] = useLocation();
  // i18n-ok: the token kind key; the village's own name for it comes from the config
  const tokenName = useTokenName("Recognition");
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
  /** The sheet's open tab (profileDash/ProfileTabs.tsx): one panel at a time, at every width. */
  const [tab, setTab] = useState<SheetTab>("today");
  /** The quest log in full (the board, the asks, the quests), under the one list of follow-ups. */
  const [logOpen, setLogOpen] = useState(false);
  /** The Road's fold of the member's own words; a link into it opens it (TAB_OF_ANCHOR "words"). */
  const [wordsOpen, setWordsOpen] = useState(false);
  /** A place on the sheet: a tab opens, and "log" opens the quest log in full. Stable, for the tabs' hash listener. */
  const onPlace = useCallback((place: ProfileTab) => {
    // The quest log lives on Today: open the page, then the log in full.
    if (place === "log") {
      setTab("today");
      setLogOpen(true);
    } else if (place === "words") {
      setTab("road");
      setWordsOpen(true);
    } else setTab(place);
  }, []);
  /** Where the tab strip sits before it sticks: a tab chosen further down the page opens at the panel's start. */
  const tabsTopRef = useRef<HTMLDivElement>(null);
  const onTab = useCallback((place: ProfileTab) => {
    onPlace(place);
    const top = tabsTopRef.current?.getBoundingClientRect().top;
    // 96 is the strip's sticky offset (top-24) under the site header.
    if (top !== undefined && top < 96) window.scrollTo({ top: window.scrollY + top - 96 });
  }, [onPlace]);
  const heldSeats = useHeldSeats(!!user);
  const commitment = useMyCommitment(!!user);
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
    if (to) navigate(to, { replace: true });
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
  /** The season's name on the plate's eyebrow; the day of the season stands on the horizon. */
  const seasonWords = dash.season?.name ?? null;
  const claimedQuests = (me?.quests ?? []).filter((q) => q.status === "claimed" || q.status === "submitted");
  /* Your contributions: the last five, newest first. */
  const contributionsCard = (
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
  );

  /** A follow-up row that lives further down: open the place it lives (Roles for a role, else the quest log in full),
      then bring it into view. A task's own hash is the board's to answer (it opens the card itself). */
  const openFromFollowUps = (href: string) => {
    if (href === "#roles") setTab("roles");
    else setLogOpen(true);
    if (href.startsWith("#task-")) return;
    window.requestAnimationFrame(() => document.getElementById(href.slice(1))?.scrollIntoView({ block: "start" }));
  };

  /** The groups this member is in: "Keys you carry" on the plate. Groups open powers; roles are the work held. */
  const groups = prog?.roles ?? [];
  const heldPowers = (prog?.capabilityCatalogue ?? []).filter((c) => c.held).length;
  const firstName = (user.name ?? "").trim().split(/\s+/)[0] || "friend";

  /** THIS WEEK, for the quest log's drawer: your circles' meetings in the next seven days, and your week's card. */
  const weekFrom = Date.now() - 60 * 60 * 1000;
  const weekTo = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const thisWeek = (dash.meetings ?? [])
    .filter((x) => { const at = Date.parse(x.at); return at >= weekFrom && at < weekTo; })
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const dayWords = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(getFormattingLocale(), { weekday: "short", day: "numeric" }).format(new Date(iso));
    } catch {
      return "";
    }
  };
  const week = {
    count: thisWeek.length,
    next: thisWeek[0] ? `${dayWords(thisWeek[0].at)}: ${thisWeek[0].title ?? thisWeek[0].circle}` : null,
    body: (
      <>
        {/* Someone newly seated reads their first fourteen days on the Road instead (weekShown). */}
        {weekShown ? <WeekStrip meetings={dash.meetings} taskDue={dash.tasks?.nextDue ?? null} eventsOn={eventsOn} /> : null}
        {/* THIS WEEK AND YOUR ASKS (shared/priorities.ts): your top priority, and where what you asked of a role sits. */}
        {sessionsOn ? (
          <div id="my-week" className="scroll-mt-28 empty:hidden">
            <MyWeekCard />
          </div>
        ) : null}
      </>
    ),
  };

  /** One tab's panel. Hidden panels stay mounted, so their reads land once and an anchor inside one can be found. */
  const panel = (k: SheetTab, children: ReactNode) => (
    <div
      role="tabpanel"
      id={panelId(k)}
      aria-labelledby={tabButtonId(k)}
      hidden={tab !== k}
      className={`${tab === k ? "flex" : "hidden"} flex-col gap-6 pt-6 sm:gap-8 sm:pt-8`}
    >
      {children}
    </div>
  );

  const keys = <PlateKeys groups={groups} admin={!!user.adminAccess} />;
  const stats = <PlateStats roles={heldSeats ? heldSeats.length : null} paths={user.paths.length} give={commitment.pct} />;

  /* ABOUT YOU IS A DAY-ONE ACT. The bio Save is the whole point: the editor used to discard every word on close, silently. */
  const about = (
    <div id="about" className="scroll-mt-28 text-center" data-plate-about="">
      {editingBio ? (
        <div className="text-left">
          <label htmlFor="profile-bio" className="mb-2 block text-sm font-semibold text-foreground">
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
        </div>
      ) : (
        <p className="m-0 text-[15px] leading-relaxed text-muted-foreground">
          {user.bio ? <span className="text-foreground/90">{`"${user.bio}" `}</span> : `${t({ message: "No bio yet.", context: "profile plate, when the member has no bio" })} `}
          <button
            type="button"
            onClick={() => {
              setBioText(user.bio || "");
              setEditingBio(true);
            }}
            className={`${LINK} inline-flex min-h-11 items-center`}
          >
            {user.bio
              ? t({ message: "Edit your line", context: "profile plate, button that edits the bio" })
              : t({ message: "Write a line about you", context: "profile plate, button that starts the bio" })}
            <Edit2 className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </p>
      )}
      {/* Outside the editor, so "Saved" can still show once it closes. */}
      <SaveBar
        count={editingBio && bioText !== (user.bio || "") ? 1 : 0}
        onSave={saveBio}
        onDiscard={() => { setBioText(user.bio || ""); setEditingBio(false); setBioError(""); }}
      />
    </div>
  );

  return (
    <Layout>
      {/*
        `sheet-night` is the whole theme change. It redeclares the semantic
        colour tokens and the display face on THIS element, so every descendant
        that already reads `bg-card`, `text-muted-foreground`, `border-border`
        and the rest resolves them against the night world instead of the app's
        light or dark one. The dashboard's own `dash-*` tokens live beside them
        in client/src/index.css.

        The horizon's sky is the first layer, behind everything at the top of
        the page; NightMotes is the air over the whole viewport. MoonDock is
        `fixed` and placed last for source order: a keyboard reaches the
        member's own page before it reaches an ornament.
      */}
      <div className="relative sheet-night min-h-screen bg-background pb-32 md:pb-28 [&_[id]]:scroll-mt-28 max-sm:[&_[id]]:scroll-mt-40" data-profile-sheet="">
        <HorizonSky />
        <NightMotes />
        <div className="relative mx-auto max-w-[1300px] px-4 sm:px-10">
          {/* THE TABS, AT THE TOP, AT EVERY WIDTH (the lead, 8 Dec 2026: "do we lose the top tabs"; tabs at the top,
              and "desktop could also have those pages"). Today is the first page: the search, the horizon, the plate
              and the quest log. The others are one panel each. */}
          <div ref={tabsTopRef} aria-hidden="true" />
          <div className="sticky top-24 z-30 -mx-4 bg-background/95 px-4 backdrop-blur sm:-mx-10 sm:px-10">
            <ProfileTabs
              tab={tab}
              onTab={onTab}
              counts={{ roles: heldSeats?.length ?? null, powers: prog ? heldPowers : null }}
            />
          </div>

          <div role="tabpanel" id={panelId("today")} aria-labelledby={tabButtonId("today")} hidden={tab !== "today"} className={tab === "today" ? "block" : "hidden"}>
          {/* THE TOP ROW: the search over the sheet and settings, and the two doors (Settings, Invite). */}
          <div className="flex items-start gap-3 pt-4 sm:gap-4 sm:pt-8">
            <div className="min-w-0 flex-1">
              <SheetSearch />
            </div>
            <Link
              href="/profile/settings"
              className={`${BTN_LINE} max-sm:min-h-12 max-sm:w-12 max-sm:px-0`}
              aria-label={t({ message: "Settings", context: "Profile: the top row's door to the settings page" })}
              data-settings-door=""
            >
              <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
              <span className="max-sm:sr-only">{t({ message: "Settings", context: "Profile: the top row's door to the settings page" })}</span>
            </Link>
            <a
              href="#invite"
              className={`${BTN_LINE} max-sm:min-h-12 max-sm:w-12 max-sm:px-0`}
              aria-label={t({ message: "Invite a friend", context: "Profile: the top row's door to inviting" })}
            >
              <UserPlus className="h-[18px] w-[18px]" aria-hidden="true" />
              <span className="max-sm:sr-only">{t({ message: "Invite", context: "Profile: the top row's door to inviting, short" })}</span>
            </a>
          </div>

          {/* THE HORIZON: the moon and the season, standing on the sky, to the right of the plate on a wide screen. */}
          <div className="mt-5 flex sm:mt-6 lg:justify-end">
            <div className="w-full lg:w-[440px]">
              <SheetHorizon season={dash.season} />
            </div>
          </div>

          <m.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mt-6 grid items-start gap-6 sm:gap-8 lg:-mt-10 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
            {/* THE PLATE: who you are playing, first. No rung on the face (the prune). */}
            <ProfileHero
              name={user.name}
              handle={user.handle}
              season={seasonWords}
              badges={dash.badgeList}
              maxFeatured={dash.maxFeatured}
              keys={keys}
              stats={stats}
              seed={path ? { total: PATH_MILESTONES.length, walked: path.walked.length, label: t({ message: `Your path: ${path.walked.length} of ${PATH_MILESTONES.length} steps walked`, context: "your path, the seed drawing" }) } : null}
              about={about}
              footer={
                /* The walk so far, as the seed: a person's steps are their own walk, never a fill toward a rank. */
                path ? (
                  <Link href="/path" className="group inline-flex min-h-11 items-center gap-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring" data-hero-seed="">
                    <SeedOfLife size="sm" total={PATH_MILESTONES.length} walked={path.walked.length} label={t({ message: `Your path: ${path.walked.length} of ${PATH_MILESTONES.length} steps walked`, context: "your path, the seed drawing" })} />
                    <span className="underline-offset-4 group-hover:underline">{t({ message: `Your walk so far`, context: "your path, the profile hero" })}</span>
                  </Link>
                ) : null
              }
            />

            {/* THE QUEST LOG: what waits on you, drawn once, with this week on its edge and the whole log one press away. */}
            <div className="flex min-w-0 flex-col gap-6 sm:gap-8 lg:pt-16" data-quest-log="">
              <div className="empty:hidden"><ApplicantCards /></div>
              <p aria-live="polite" className="sr-only">
                {surfacedSection && surfacedLabel ? t({ message: `${surfacedLabel} is newly open to you.`, context: "profile, announced to screen readers when a section has opened" }) : ""}
              </p>
              {surfacedSection && surfacedLabel ? (
                <SurfacedBanner
                  title={surfacedLabel}
                  because={sectionLine(surfacedSection.because)}
                  onGo={() => {
                    surfaced.acknowledge(surfacedSection.id);
                    setTab("road");
                    window.requestAnimationFrame(() =>
                      (document.getElementById(`sheet-${surfacedSection.id}`) ??
                        document.getElementById("sheet-paths"))?.scrollIntoView({ behavior: "smooth", block: "start" }),
                    );
                  }}
                />
              ) : null}
              <div className="scroll-mt-28">
                <FollowUps
                  sessionsOn={sessionsOn}
                  onGo={openFromFollowUps}
                  week={week}
                  also={<AlsoWaiting data={dash} />}
                  action={
                    <button
                      type="button"
                      aria-expanded={logOpen}
                      aria-controls="quest-log-full"
                      onClick={() => setLogOpen((v) => !v)}
                      className={`${LINK} inline-flex min-h-11 items-center gap-1.5`}
                    >
                      {logOpen
                        ? t({ message: "Show less", context: "Profile: the quest log's button, when the whole log is open" })
                        : t({ message: "Every follow-up", context: "Profile: the quest log's button that opens the whole log" })}
                      <ChevronDown className={`h-4 w-4 transition-transform ${logOpen ? "rotate-180" : ""}`} aria-hidden="true" />
                    </button>
                  }
                />
              </div>
              {/* TODAY'S CARD: drawn only for a member who has found their lines (Direction D). */}
              {geneKeysOn ? (
                <div className="empty:hidden">
                  <Suspense fallback={null}>
                    <TodayCard />
                  </Suspense>
                </div>
              ) : null}
              <Suspense fallback={null}>
                <CompanionWelcomeMount firstName={firstName} onTab={onPlace} />
              </Suspense>

              {/* THE WHOLE LOG: the board, the asks in full, your quests and the village's board. */}
              <div id="quest-log-full" hidden={!logOpen} className={`${logOpen ? "flex" : "hidden"} flex-col gap-6 sm:gap-8`}>
                {/* With a path the card on the Road is the one "start here"; this one stands only where there is none. */}
                <div className="empty:hidden">
                  {!path && <StartHereCard ownerId={user.id} me={me} signing={prog ? (prog.signing ?? null) : undefined} config={config} catalogue={prog?.capabilityCatalogue} />}
                </div>
                <TasksWaitingCard enabled={sessionsOn} />
                {/* ASKED OF YOU in full: Done, Not mine, your own asks and "Ask someone" (shared/memberAsks.ts). */}
                <div id="waiting" className="scroll-mt-28">
                  <AsksPanel />
                </div>
                {(sessionsOn || governanceOn) && (
                  <div id={TASK_BOARD_ANCHOR} className="scroll-mt-28">
                    <TaskBoard sessions={sessionsOn} />
                    <YourListMount />
                  </div>
                )}
                <div>
                  {me ? <YourQuests claims={me.quests ?? []} /> : meFailed && <QuestsReadFailed onRetry={reloadMe} />}
                  {/* The village's board is one door now (the portal's next moves, 27 Nov 2026), last for a role holder. */}
                  <QuestsDoor holdsRole={prog ? (prog.roles ?? []).length > 0 : progFailed ? false : undefined} />
                </div>
              </div>
            </div>
          </m.div>
          </div>

          {/* One panel at a time under the tabs. */}
          <div>
            {panel(
              "road",
              <>
                {/* THE ROAD (B+): your one next step first, then how far you have come and the paths you may walk. */}
                {path ? (
                  <YourPathCard path={path}>
                    <RoleStartSteps embedded skipHref={path.step.href} onShown={setStartStepsShown} />
                    {!startStepsShown && <YourMoveCard embedded />}
                  </YourPathCard>
                ) : (
                  <>
                    <RoleStartSteps onShown={setStartStepsShown} />
                    <div className="empty:hidden">{!startStepsShown && <YourMoveCard />}</div>
                  </>
                )}
                {/* "Our first 14 days" sits directly under the path card (audit M8). */}
                <div className="empty:hidden">
                  <Suspense fallback={null}><OnboardingPath onDay={setPathDay} /></Suspense>
                </div>
                <div className="grid items-start gap-6 sm:gap-8 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" data-road="">
                  {config && prog ? (
                    <MaturityLadder title={config.ladder?.title} stages={config.stages} stageIndex={prog.stageIndex} />
                  ) : null}
                  {/* The anchor the surfaced banner points at. Each path you do not walk yet is offered here, once. */}
                  <div id="sheet-paths" className="min-w-0 scroll-mt-40">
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
                </div>
                {/* A WALKED PATH'S PARTICULARS: what you hold on it. A path not walked yet is offered once, above. */}
                {SHEET_SECTIONS.filter((sec) => sec.band === "path" && sec.path && user.paths.includes(sec.path)).map((sec) => (
                  <PathFacts
                    key={sec.id}
                    pathId={sec.path ?? ""}
                    title={offeredPaths.find((p) => p.id === sec.path)?.label ?? sec.path ?? ""}
                    particulars={particulars}
                    unavailable={laddersFailed}
                  />
                ))}
                {/* YOUR OWN WORDS: what you wrote when you joined, what you have read, your journal, your lines and
                    your contributions. One fold, so the road stays a road; a link into any of them opens it. */}
                <details id="your-words" className="group scroll-mt-28 rounded-2xl border border-border bg-card shadow-sm" open={wordsOpen} onToggle={(e) => setWordsOpen((e.currentTarget as HTMLDetailsElement).open)}>
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 sm:px-7 [&::-webkit-details-marker]:hidden">
                    <span>
                      <span className={`${EYEBROW} block text-dash-gold-lit`}>{t({ message: "Your own words", context: "Profile road: the fold of what the member wrote and read" })}</span>
                      <span className="block text-sm text-muted-foreground">
                        {t({ message: "What you wrote when you joined, what you have read, your journal and your contributions", context: "Profile road: what the fold holds" })}
                      </span>
                    </span>
                    <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="flex flex-col gap-6 border-t border-border p-4 sm:gap-8 sm:p-6">
                    <JoiningWordsSection />
                    <HowWeWorkReadCard />{/* What you have read: How we work together, with the way back in (27 Nov 2026). */}
                    <ProfileJournalCard />
                    <ProfileGeneKeysCard owner={user?.id ? String(user.id) : null} />
                    {contributionsCard}
                  </div>
                </details>
              </>,
            )}

            {panel(
              "roles",
              <>
                {/* The door to proposing. The next-season banner is one of the path's own rules now, so it is
                    drawn only where there is no path to say it. */}
                <div className="flex flex-col gap-4 empty:hidden">
                  {!path && !firstDays && <ProposeBanner />}
                  {!firstDays && <ProposeRolesEntry />}
                </div>
                {/* One card per role (MyRoleCards: Your roles and the player card, merged), My moon, next season. */}
                <RolesBand
                  id="roles"
                  className="scroll-mt-28"
                  roles={<RoleJumpLine />}
                  card={<MyRoleCards firstDays={firstDays} />}
                  moon={<MyMoonMount reviewer={holdsReviewPower(prog?.capabilityCatalogue)} />}
                  season={!firstDays ? <SeasonPlanSection /> : null}
                />
              </>,
            )}

            {panel(
              "powers",
              <div id="powers" className="flex scroll-mt-28 flex-col gap-6 sm:gap-8">
                {/* WHAT YOU CAN DO HERE: the doors that opened lately, above the whole map of powers. */}
                {stages && prog && !firstDays ? (
                  <StagePanel catalogue={prog.capabilityCatalogue ?? []} stages={stages} nextAction={path ? null : (me?.nextAction ?? null)} />
                ) : null}
                {config && prog ? (
                  <PowersMap
                    catalogue={prog.capabilityCatalogue ?? []}
                    stages={config.stages}
                    stageIndex={prog.stageIndex}
                    consentedQuests={prog.consentedQuests}
                    training={prog.training ?? null}
                  />
                ) : null}
              </div>,
            )}

            {panel(
              "inventory",
              <>
                <TreasuryPanel
                  data={dash}
                  claimedQuests={claimedQuests}
                  particulars={particulars ?? null}
                  redeemOn={!!redemptionModule}
                  seasonName={dash.season?.name ?? null}
                />
                {/*
                  THE PURSES' OWN DOORS. Each card is the one it always was; the treasury above summarises them and
                  links down. PayDoor opens /pay, deliberately ungated, like the redemption panel below it.
                */}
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
                {redemptionModule && (
                  <div id="redeem" className="scroll-mt-28">
                    <RedemptionPanel />
                  </div>
                )}
                <CashOwedPanel /> {/* 0285: cash owed, and the books for whoever holds cash.pay */}
                {/* BORROWED AND BOOKED: loans, stays and homes asked about, live only. */}
                <InventoryCard lotsOnPath={user.paths.includes("resident")} />
                {/* Standing, gratitude and this moon, from /api/me/profile. */}
                <ProfileSheet />
                <SeasonSummarySection /> {/* idea 4: your season summed up, shareable as a picture */}
                {/* S47: on-chain holdings, renders nothing until the village turns the economics section on */}
                <OnchainCard />
                {/* Deeds: stage turns, firsts, recognition flows, the ledger. */}
                <div id="ledger" className="scroll-mt-28">
                  <ProfileJourney />
                </div>
              </>,
            )}

            {panel(
              "party",
              <>
                <div className="empty:hidden">
                  <PartiesCard data={dash} />
                </div>
                {/* INVITE SOMEBODY. The top row's "Invite" lands here. */}
                <div id="invite" className="scroll-mt-28">
                  <InvitePanel />
                </div>
                <div id="my-needs">
                  <NeedCard />
                </div>
              </>,
            )}

            {panel("agents", <AgentsPanel />)}
          </div>

          {/* PROFILE SETTINGS, its own page (Direction D, 25 Nov 2026). One line here; the top row and the header's
              account menu have the other doors. */}
          <div className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-dash-edge pt-6 text-sm text-muted-foreground">
            <p className="m-0">
              {t({ message: "Your account, notifications, language and inner life live in settings.", context: "Profile: the line at the foot of the sheet" })}
            </p>
            <nav aria-label={t({ message: "Quick links", context: "Profile: the foot of the sheet's links to other pages" })} className="flex flex-wrap items-center gap-x-5">
              {[
                { href: "/quests", label: t({ message: "Quests", context: "profile, quick links" }) },
                { href: "/circles", label: t({ message: "Circles", context: "profile, quick links" }) },
                { href: "/housing", label: t({ message: "Housing", context: "profile, quick links" }) },
              ]
                .filter((l) => storyShown(l.href))
                .map((l) => (
                  <Link key={l.href} href={l.href} className={`${LINK} inline-flex min-h-11 items-center`}>
                    {l.label}
                  </Link>
                ))}
              <Link href="/profile/settings" className={`${LINK} inline-flex min-h-11 items-center`}>
                {t({ message: "Open settings", context: "Profile: the foot of the sheet's door to the settings page" })}
              </Link>
            </nav>
          </div>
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
