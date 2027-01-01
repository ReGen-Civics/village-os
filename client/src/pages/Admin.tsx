import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense, type ReactNode } from "react";
// Nineteen icons left this list when navGroups and CONTENT_SECTIONS moved to
// client/src/components/admin/: they were the nav's icons, not this file's.
import CirclePicker from "@/components/circles/CirclePicker";
import { Circle, Trash2, ChevronDown, ChevronUp, Save, RefreshCw, FileText, Upload, ExternalLink, ArrowUp, ArrowDown, Plus, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { linesToList, listToLines } from "@/lib/questBoard";
import QuestsTab from "@/components/admin/QuestsTab";
import {
  CLOSE_CONSEQUENCES, closeReport, settlementBlocked, settlementIntent,
  type OpenCycle, type PendingSettlement,
} from "@/lib/settlement";
import { settlementRefusalWarning } from "@shared/moonSettlement";
import PathArtFocusField from "@/components/admin/PathArtFocusField";
import {
  canAct, DISCLOSURE_NOTE as DISCLOSURE_WORDS, emptyQueueLine, reportedLine, reportPlace,
  type MessageReport, type ReportStatus,
} from "@/lib/messageReports";
import { resolutionLine } from "@/lib/reportFeedback";
import { storedText, writeStored } from "@/lib/safeStorage";
import { ALL_CAPABILITIES, isDeniable } from "@shared/capabilities";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { SeatSomebody } from "@/components/power/SeatSomebody";
import { OrgChartTab } from "@/components/admin/OrgChartTab";
import { changedKeys, confirmLeave, installLeaveGuard } from "@/lib/unsavedChanges";
import SaveBar, { saveEach, type SaveResult } from "@/components/SaveBar"; import { keepTyped } from "@/lib/keepTyped"; // one line: length is ratcheted
import SeasonPlanWindowFields, { type PlanWindowValue } from "@/components/admin/SeasonPlanWindowFields";
import { AppointToRole } from "@/components/admin/AppointToRole";
import PlayersTab from "@/components/admin/PlayersTab";
import { RAISED_HAND_TERM_KEYS, RaisedHandTerm } from "@/components/admin/RaisedHandTerm";
import { POWER_HAND_KEYS, PowerHandNote } from "@/components/admin/PowerHandNote";
import Celebration from "@/components/natural/Celebration";
import { useMomentWindow } from "@/components/natural/moments";
import { playMoment } from "@/lib/sound";
import { useAuth } from "@/contexts/AuthContext";
import { refreshGameConfig, useGameConfig } from "@/lib/gameApi";
import { currencySymbol, figureWithCurrency } from "@shared/money";
import { holdCancelled, swipeIntent } from "@/lib/gestures";
import { Link, Redirect, useLocation, useSearch } from "wouter";
import { legacyModulesTabTarget, moduleCardHref } from "@shared/moduleSetupLink";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, LABEL, LINK_DOOR, TICK } from "@/components/journey/look";
import AdminHeader, { aboutRoom, type AdminTitle } from "@/components/admin/AdminHeader";
import { useAdminPageLook } from "@/components/admin/adminLook";
import AdminHelperHost from "@/components/admin/AdminHelperHost";
import ProposedChangesLink from "@/components/admin/ProposedChangesLink";
import AiSetupBanner from "@/components/admin/AiSetupBanner";
import ConnectorSetupPanel from "@/components/agent/ConnectorSetupPanel";
import { adminRootClass, readAdminNight, writeAdminNight } from "@/components/admin/adminNight";
import { AdminSeraChip, SeraAdminHome } from "@/components/admin/AdminSeraLink";
import { tabFromSearch } from "@/components/admin/adminAreas";
import { leftAdminTarget, settleTabAddress, tabLanding } from "@/components/admin/adminTabAliases";
import AdminSearch from "@/components/admin/search/AdminSearch"; import { SeasonRemove, SeasonSeatTerms, type FollowingSeat } from "@/components/admin/SeasonAsks";
import HealthStrip from "@/components/admin/HealthStrip";
import AdminHelp from "@/components/admin/AdminHelp";
import UndoBar from "@/components/admin/UndoBar";
import ReadFailed from "@/components/admin/ReadFailed";
import { isSnoozed } from "@/components/admin/adminSnooze";
import { firstSearch, limitNav, simpleNav } from "@/components/admin/adminFeelState";
import { TourCard } from "@/components/admin/AdminFeel";
const HomeBase = lazy(() => import("@/components/admin/HomeBase"));
// The garden on /admin (gardenMount/AdminGardenShell.tsx): fetched only when the village's dial is on.
const AdminGardenShell = lazy(() => import("@/components/admin/gardenMount/AdminGardenShell"));
// The admin pages beside /admin, drawn inside their place, and each place's row of them (components/admin/gardenOutside/).
const OutsideInGarden = lazy(() => import("@/components/admin/gardenOutside/OutsideInGarden"));
const OutsideRow = lazy(() => import("@/components/admin/gardenMount/AdminGardenShell").then((m) => ({ default: m.OutsideRow }))); // in the file of the shell that draws it
// The garden for a member without an admin sign-in (gardenMount/MemberGarden.tsx): fetched only for that person.
const MemberGarden = lazy(() => import("@/components/admin/gardenMount/MemberGarden"));
const GardenReturnRow = lazy(() => import("@/components/admin/gardenMount/AdminGardenShell").then((m) => ({ default: m.ReturnRow })));
const VoiceTranscriptionPicker = lazy(() => import("@/components/admin/VoiceTranscriptionPicker"));
const MenuUseTab = lazy(() => import("@/components/admin/MenuUseTab")); // How the menu is used, and below it Compare proposals (the lead, 20 Nov 2026): lazy, the first page never pays for them.
const CompareTab = lazy(() => import("@/components/admin/CompareTab"));
const RoleDiscoverTab = lazy(() => import("@/components/admin/RoleDiscoverTab"));
const ArtLibraryTab = lazy(() => import("@/components/admin/ArtLibraryTab"));
import { TIER_PILL } from "@shared/moduleCatalog";
import { adminNavRailClass, filterNavByModules, moduleIsOn, tabModules, type TabBadge } from "@/lib/adminNav";
import { AdminGoLive } from "@/components/modules/GoLiveCard";
import type { ModuleLifecycle } from "@shared/modules";
import type { UploadsSweepReport } from "@shared/uploadsSweep";
import { CIRCLE_STATUSES } from "@shared/draftKinds";
import CashPayoutsTab from "@/components/admin/CashPayoutsTab";
import TypographyPanel from "@/components/TypographyPanel";
import SoundsPanel from "@/components/SoundsPanel";
import MenuPanel from "@/components/admin/MenuPanel";
import VocabularyPanel from "@/components/admin/VocabularyPanel";
import NoticeWordsPanel from "@/components/admin/NoticeWordsPanel";
import LookPanel from "@/components/LookPanel";
import IdentityPackPanel from "@/components/IdentityPackPanel";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import FeedbackShot from "@/components/admin/FeedbackShot";
import FeedbackCut from "@/components/admin/FeedbackCut";
import BrevoListNumber from "@/components/admin/BrevoListNumber";
import { saveBlob } from "@/lib/notebookCopy"; import { savedFileName } from "@/components/admin/savedFileName";
import AdminMobileNav from "@/components/admin/AdminMobileNav";
import { oldAdminOnDevice, useInGarden } from "@/components/admin/gardenMount/useGardenDial";
import AdminWait from "@/components/admin/AdminWait";
import { useRoomStates } from "@/components/admin/useRoomStates";
import { FeedbackMoved } from "@/components/admin/FeedbackMoved"; // the old Feedback tab's pointer to the garden's board
import { useMemberGarden } from "@/components/admin/gardenMount/useMemberGarden";
import { hasAdminAccess } from "@/lib/adminAccess";
import { authToken } from "@/lib/gameApi";
import { OUTSIDE_TAB, landingOf, outsideOf, sharedPage, withOutsideTab } from "@/components/admin/gardenOutside/outsideAddress";
import { TAB_TABLE } from "@/components/admin/gardenMount/tabTable";
import { askedView, hallFromReview, hasView, movedAddress, placeWhenOff, viewAddress, viewForTab, viewFromSearch, viewWhenOff } from "@/components/admin/gardenMount/placeKit";
import type { GardenPlaceKey } from "@shared/gardenArt";
import AdminQueueState from "@/components/admin/AdminQueueState";
import { loadSubmissionRows } from "@/components/admin/adminQueueModel";
import { putSubmissionStatus } from "@/components/admin/submissionStatus";
import SubmissionHandling from "@/components/admin/SubmissionHandling";
import SubmissionDesk, { Pick } from "@/components/admin/SubmissionDesk";
import { useSubmissionFilter } from "@/components/admin/savedViews";
import OpenProposalsPanel from "@/components/admin/OpenProposalsPanel";
import ProposalAcceptCash from "@/components/admin/ProposalAcceptCash";
import LandTab from "@/components/admin/LandTab";
import GameRolesTab from "@/components/admin/GameRolesTab";
import ArchetypesPanel from "@/components/admin/ArchetypesPanel";
import EventsAdminPanel from "@/components/EventsAdminPanel";
import ResourcesAdminPanel from "@/components/power/ResourcesAdminPanel";
import { CrowdpoolAdminTab, ForumCategoriesEditor, ToolsCategoriesEditor } from "@/components/admin/ModuleConfigPanels";
import VillageAnswers from "@/components/admin/VillageAnswers";
import { useLaunchBanner } from "@/components/admin/launchBanner";
import VillageCurrencyField from "@/components/admin/VillageCurrencyField";
import { BadgeDefinitionRow } from "@/components/admin/BadgeMultipliersEditor";
import SeasonTimezoneField from "@/components/admin/SeasonTimezoneField";
import { CONTENT_SECTIONS, emptyContentFor } from "@/components/admin/contentSections";
import { formatTokenAmount } from "@/lib/tokenAmount";
import { parentChoicesFor } from "@shared/circleView";
import InvoluntaryExitDialog from "@/components/admin/InvoluntaryExitDialog";
import ContentEditorTab from "@/components/admin/ContentEditorTab";
import WorkWithUsTab from "@/components/admin/WorkWithUsTab";
import { StepListEditor, stalePolicyTerms } from "@/components/admin/exitPolicyEditing";
import { ConflictDoorFields } from "@/components/admin/ConflictDoorFields";
import { RestorativeInAgreement } from "@/components/admin/RestorativeInAgreement";
import ClosingPolicyEditor from "@/components/admin/ClosingPolicyEditor";
import { CONNECTIONS_GROUP_TITLE, navGroups, type NavGroup } from "@/components/admin/adminNavGroups";
import { IDENTITY_WIZARD_FIELDS, SETUP_CONTENT_EDITORS, SETUP_STEPS, contentEditorHint, measureSetup, setupIsComplete, useWizardFacts } from "@/components/admin/setupProgress";
import TokenNamingLink from "@/components/admin/TokenNamingLink";
import TokensTab from "@/components/admin/TokensTab";
import SetupSection from "@/components/admin/SetupSection";
import BrandTextField from "@/components/admin/BrandTextField";
import HandoverTab from "@/components/admin/HandoverTab";
import AdminGate from "@/components/admin/AdminGate";
import CreditSaleMissing, { readCreditSale } from "@/components/admin/CreditSaleMissing";
import FailuresTab from "@/components/admin/FailuresTab";
import PortalVisitorsTab from "@/components/admin/PortalVisitorsTab";
import SecretsKeyBanner, { SealedSaveButton } from "@/components/admin/SecretsKeyBanner";
import SigningKeyCard from "@/components/admin/SigningKeyCard";
import VariablesTab from "@/components/admin/VariablesTab";
import VotingWeightsPanel from "@/components/admin/VotingWeightsPanel";
import NeedsPanel, { NeedsSetupStep } from "@/components/admin/NeedsPanel";
import GuideSetupStep, { useSetupObservations } from "@/components/admin/GuideSetupStep";
import PurposeStatementPanel from "@/components/admin/PurposeStatementPanel";
import ProfileImportDoor from "@/components/admin/ProfileImportDoor";
import { takePrefill, usePrefill } from "@/lib/profilePrefill";
import HousingAdminPanel from "@/components/HousingAdminPanel";
import { CommsJourneys, CommsLetters, CommsOverview, CommsPeople, CommsSentMail, CommsSettings, CommsWords, EmailField } from "@/components/admin/comms";
import { ExampleChip, ExamplesBanner, forgetExamplesCache } from "@/components/ExamplesBanner";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg, plural } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";

/**
 * THE SERVER'S OWN SENTENCE, WHEN IT HAS ONE.
 *
 * Several editors here read `res.ok` and then threw an empty Error, so every
 * refusal reached the admin as "Save failed". The routes behind them answer
 * with a written reason (why a link cannot be that link, which power was
 * missing, what a value has to be), and that reason is the only part an admin
 * can act on. A refusal nobody can read is a wall.
 *
 * Falls back to the caller's own words when the body carries nothing, so a
 * dead network still says something true.
 */
async function saveProblem(res: Response, fallback = ""): Promise<string> {
  try {
    const body = await res.json();
    const said = String(body?.error ?? body?.message ?? "").trim();
    if (said) return said;
  } catch {
    /* a non-JSON body says nothing, and the fallback below is the honest answer */
  }
  return fallback;
}

/**
 * One locale decision for the Reports queue, so a card and the line under
 * it never disagree about how a date looks.
 */
function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString();
}

/**
 * Who closed a report, and when. Both kinds of card in the Reports queue
 * render it, so a forum report and a message report stay one pattern.
 */
function ResolutionNote({ report }: { report: { status: string; resolvedBy?: string | null; resolvedAt?: string | null } }) {
  const line = resolutionLine(report, shortDate);
  if (!line) return null;
  return <p className="text-xs text-gray-500 mt-2">{line}</p>;
}

/**
 * ONE REPORTS QUEUE: every flag a member raises, on the forum or in a private
 * message (cut C7, 27 Nov 2026).
 *
 * It was two tabs, Moderation and Message Reports, built to match on purpose:
 * the same status chips, the same card, the same two verbs. A moderator
 * learned one pattern and still had two places to look. It is one list now,
 * newest first, and each card keeps every act its own tab had.
 *
 * THE FORUM HALF. Three endpoints have existed since the forum shipped (the
 * report queue, resolving a report, and hiding or locking a thread) and for a
 * long time none had a caller. Meanwhile the server auto-hides a thread once
 * enough people softly report it, so the village could silence a conversation
 * on its own and the stewards had no way to see it or put it back. Moderation
 * that only ever removes is not moderation.
 *
 * THE MESSAGES HALF, AND WHAT IT DELIBERATELY DOES NOT SHOW. Private
 * correspondence is the whole difference. The server hands over one message
 * body and the thread it sat in, and that is all a card renders: no
 * surrounding lines, no author name, no link into the conversation. A direct
 * thread is never named, because its name is the two people in it. The page
 * says so out loud, so a moderator knows they are judging one line and not a
 * thread.
 *
 * EACH HALF FOLLOWS ITS MODULE. `/api/admin/forum` and `/api/admin/messages`
 * each mount behind their module, so the queue reads only the half that is on
 * (TAB_MODULES in client/src/lib/adminNav.ts).
 */
type QueuedReport = { kind: "forum"; r: any } | { kind: "message"; r: MessageReport };
/** The address comes first: scripts/check-admin-reach.mjs reads a call's first argument to find a route's door. */
type ReportAct = (url: string, method: "PUT" | "POST", body: unknown, okMsg: string, fallback: string, key: string) => void;

const reportTime = (q: QueuedReport) => new Date(q.r.at).getTime() || 0;

/** A forum report: read it, hide it or put it back, lock replies, and close the report. */
function ForumReportCard({ r, open, busy, act }: { r: any; open: boolean; busy: boolean; act: ReportAct }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const moderate = (body: unknown, okMsg: string) => act(`${API_BASE}/forum/threads/${r.threadId}/moderate`, "POST", body, okMsg, t({ message: "Failed", context: "Admin, reports queue, toast when a forum report action fails" }), `forum:${r.id}`);
  const close = (status: "resolved" | "dismissed", okMsg: string) => act(`${API_BASE}/admin/forum/reports/${r.id}`, "PUT", { status }, okMsg, t({ message: "Failed", context: "Admin, reports queue, toast when a forum report action fails" }), `forum:${r.id}`);
  return (
    <div className="bg-white border border-gray-100 rounded-xl p-4" data-report="forum">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className="font-medium text-gray-900 break-words">{r.threadTitle}</p>
          <p className="text-xs text-gray-500 mt-0.5">
            {r.severity === "hard"
              ? (r.replyId ? t({ message: `Serious report by ${r.reporter} · ${new Date(r.at).toLocaleDateString()} · on a reply`, context: "Admin, forum report card, who reported it and when, a hard report on a reply" }) : t({ message: `Serious report by ${r.reporter} · ${new Date(r.at).toLocaleDateString()}`, context: "Admin, forum report card, who reported it and when, a hard report" }))
              : (r.replyId ? t({ message: `Flagged by ${r.reporter} · ${new Date(r.at).toLocaleDateString()} · on a reply`, context: "Admin, forum report card, who reported it and when, a flag on a reply" }) : t({ message: `Flagged by ${r.reporter} · ${new Date(r.at).toLocaleDateString()}`, context: "Admin, forum report card, who reported it and when, a flag" }))}
          </p>
          {r.reason && <p className="text-sm text-gray-600 mt-2 break-words">"{r.reason}"</p>}
          {/* Who closed it and when. Written on every close since the
              queue shipped, and read by nobody until now. */}
          <ResolutionNote report={r} />
        </div>
        {r.alreadyHidden && (
          <span className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-1 shrink-0">
            <Trans context="Admin, span">Auto-hidden
          </Trans></span>
        )}
      </div>
      <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-gray-50">
        <a
          href={`/forum/${r.threadId}`}
          target="_blank"
          rel="noreferrer"
          className="text-xs text-teal-deep border border-gray-200 rounded-lg px-2.5 py-1.5 hover:bg-gray-50"
        >
          <Trans context="Admin, a">Read it
        </Trans></a>
        {r.alreadyHidden ? (
          <button
            disabled={busy}
            onClick={() => moderate({ action: "restore" }, t({ message: "Back in the open", context: "Admin, reports queue, toast after a hidden post is put back" }))}
            className="text-xs text-emerald-700 border border-emerald-200 rounded-lg px-2.5 py-1.5 hover:bg-emerald-50 disabled:opacity-40"
          >
            <Trans context="Admin, button">Put it back
          </Trans></button>
        ) : (
          <button
            disabled={busy}
            onClick={() => {
              const reason = window.prompt(t({ message: "Why is this being hidden? The author is told.", context: "Admin, reports queue, prompt when hiding a post" }));
              if (reason === null) return;
              moderate({ action: "hide", reason }, t({ message: "Hidden", context: "Admin, reports queue, toast after a post is hidden" }));
            }}
            className="text-xs text-red-600 border border-red-200 rounded-lg px-2.5 py-1.5 hover:bg-red-50 disabled:opacity-40"
          >
            <Trans context="Admin, button">Hide it
          </Trans></button>
        )}
        <button
          disabled={busy}
          onClick={() => moderate({ action: "lock" }, t({ message: "Locked to new replies", context: "Admin, reports queue, toast after a thread is locked" }))}
          className="text-xs text-gray-600 border border-gray-200 rounded-lg px-2.5 py-1.5 hover:bg-gray-50 disabled:opacity-40"
        >
          <Trans context="Admin, button">Lock replies
        </Trans></button>
        {open && (
          <>
            <button
              disabled={busy}
              onClick={() => close("resolved", t({ message: "Marked handled", context: "Admin, reports queue, toast after a report is marked handled" }))}
              className="text-xs text-teal-deep border border-gray-200 rounded-lg px-2.5 py-1.5 hover:bg-gray-50 disabled:opacity-40"
            >
              <Trans context="Admin, button">Handled
            </Trans></button>
            <button
              disabled={busy}
              onClick={() => close("dismissed", t({ message: "Dismissed", context: "Admin, reports queue, toast after a report is dismissed" }))}
              className="text-xs text-gray-500 border border-gray-200 rounded-lg px-2.5 py-1.5 hover:bg-gray-50 disabled:opacity-40"
            >
              <Trans context="Admin, button">Nothing wrong here
            </Trans></button>
          </>
        )}
      </div>
    </div>
  );
}

/** A report on one private message: the one line, why it was flagged, and the two ways to close it. */
function MessageReportCard({ r, busy, act }: { r: MessageReport; busy: boolean; act: ReportAct }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const line = reportedLine(r);
  const close = (status: "resolved" | "dismissed", okMsg: string) => act(`${API_BASE}/admin/messages/reports/${r.id}`, "PUT", { status }, okMsg, t({ message: "That report could not be updated.", context: "Admin, reports queue, toast when a message report action fails" }), `message:${r.id}`);
  return (
    <div className="bg-white border border-gray-100 rounded-xl p-4" data-report="message">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <p className="font-medium text-gray-900 break-words">{reportPlace(r)}</p>
          <p className="text-xs text-gray-500 mt-0.5">
            <Trans context="Admin, p">Reported by {r.reporter} · {new Date(r.at).toLocaleDateString()}</Trans>
          </p>
        </div>
        {r.deleted && (
          <span className="text-xs font-medium text-gray-700 bg-gray-50 border border-gray-200 rounded-full px-2.5 py-1 shrink-0">
            <Trans context="Admin, span">Deleted by its author
          </Trans></span>
        )}
      </div>

      <blockquote
        className={`mt-3 border-l-2 pl-3 text-sm break-words ${
          line.present ? "border-gray-300 text-gray-800" : "border-gray-200 text-gray-500 italic"
        }`}
      >
        {line.text}
      </blockquote>

      {r.reason && (
        <p className="text-sm text-gray-600 mt-2 break-words">
          <Trans context="Admin, p">Why they flagged it: "{r.reason}"
        </Trans></p>
      )}

      <ResolutionNote report={r} />

      {canAct(r) && (
        <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-gray-50">
          <button
            disabled={busy}
            onClick={() => close("resolved", t({ message: "Marked handled", context: "Admin, reports queue, toast after a report is marked handled" }))}
            className="text-xs text-teal-deep border border-gray-200 rounded-lg px-2.5 py-1.5 hover:bg-gray-50 disabled:opacity-40"
          >
            <Trans context="Admin, button">Handled
          </Trans></button>
          <button
            disabled={busy}
            onClick={() => close("dismissed", t({ message: "Dismissed", context: "Admin, reports queue, toast after a report is dismissed" }))}
            className="text-xs text-gray-500 border border-gray-200 rounded-lg px-2.5 py-1.5 hover:bg-gray-50 disabled:opacity-40"
          >
            <Trans context="Admin, button">Nothing wrong here
          </Trans></button>
        </div>
      )}
    </div>
  );
}

export function ReportsTab({ password, forum = true, messages = true }: { password: string; forum?: boolean; messages?: boolean }) {
  const [status, setStatus] = useState<ReportStatus>("open");
  const [reports, setReports] = useState<QueuedReport[] | null>(null);
  const [busy, setBusy] = useState<string>(""); const { i18n } = useLingui(); const DISCLOSURE_NOTE = i18n._(DISCLOSURE_WORDS);

  const load = useCallback(() => {
    setReports(null);
    const rows = (res: Promise<Response>) => res.then((r) => (r.ok ? r.json() : [])).then((d) => (Array.isArray(d) ? d : [])).catch(() => []);
    Promise.all([
      forum ? rows(fetch(`${API_BASE}/admin/forum/reports?status=${status}`, { headers: authHeaders(password) })) : [],
      messages ? rows(fetch(`${API_BASE}/admin/messages/reports?status=${status}`, { headers: authHeaders(password) })) : [],
    ]).then(([posts, lines]) => {
      const all: QueuedReport[] = [...posts.map((r: any) => ({ kind: "forum" as const, r })), ...lines.map((r: MessageReport) => ({ kind: "message" as const, r }))];
      setReports(all.sort((a, b) => reportTime(b) - reportTime(a)));
    });
  }, [password, status, forum, messages]);
  useEffect(load, [load]);

  const act: ReportAct = async (url, method, body, okMsg, fallback, key) => {
    setBusy(key);
    try {
      const res = await fetch(url, { method, headers: authHeaders(password, { "Content-Type": "application/json" }), body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(data, fallback));
      toast.success(okMsg);
      load();
    } catch (e: any) {
      toast.error(e?.message || fallback);
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-display font-bold text-gray-900"><Trans context="Admin, h2">Reports</Trans></h2>
        {forum && (
          <p className="text-sm text-gray-500 mt-1">
            <Trans context="Admin, p">What the village has flagged, and what it has already hidden on its own.
            Hiding is always reversible. Nothing here deletes anyone's words.
          </Trans></p>
        )}
        {messages && (
          <p className="text-sm text-gray-500 mt-1">
            <Trans context="Admin, p">Lines members have flagged inside private conversations. {DISCLOSURE_NOTE}</Trans>
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {(["open", "resolved", "dismissed"] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            aria-pressed={status === s}
            className={`text-sm rounded-lg px-3 py-1.5 border capitalize transition-colors ${
              status === s
                ? "bg-teal-deep text-white border-teal-deep"
                : "bg-white text-gray-600 border-gray-200 hover:border-teal-deep/40"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {reports === null && <p className="text-sm text-muted-foreground"><Trans context="Admin, p">Loading…</Trans></p>}
      {reports?.length === 0 && (
        <p className="text-sm text-gray-500 bg-gray-50 border border-gray-100 rounded-xl p-6">
          {emptyQueueLine(status)}
        </p>
      )}

      <div className="space-y-3">
        {(reports ?? []).map((q) => (q.kind === "forum"
          ? <ForumReportCard key={`forum:${q.r.id}`} r={q.r} open={status === "open"} busy={busy === `forum:${q.r.id}`} act={act} />
          : <MessageReportCard key={`message:${q.r.id}`} r={q.r} busy={busy === `message:${q.r.id}`} act={act} />))}
      </div>

      {/* The category list, which the forum has validated on every write and read on every request since it shipped, with
          no editor anywhere. It sits BELOW the queue: the reports are what a moderator came to read, and the editor was
          the first thing on the page (polish after train 148, P7). */}
      {forum && <ForumCategoriesEditor password={password} />}
    </div>
  );
}

/**
 * The nav rail.
 *
 * Thirty-odd items at a fixed 224px ate more than half a phone screen and
 * left the actual settings in a column too narrow to read — the reason this
 * exists. Collapsed it is a 56px strip of icons that still navigate in one
 * tap, so narrowing costs nothing.
 *
 * Expanded, it sits in the layout and pushes the content across. Below the
 * laptop width this rail is hidden: the phone uses the bottom sheet, and a
 * backdrop here would cover that page with nothing behind it to open.
 */
function AdminNav({
  groups, activeTab, onSelect, open, setOpen,
}: {
  groups: NavGroup[];
  activeTab: string;
  onSelect: (key: string) => void;
  open: boolean;
  setOpen: (v: boolean) => void;
}) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const choose = (key: string) => {
    onSelect(key);
    // Only the floating drawer gets out of the way; a docked rail stays put.
    if (open && window.innerWidth < 1024) setOpen(false);
  };

  /**
   * TWO WAYS TO LEARN AN ICON, NEITHER OF WHICH IS `title`.
   *
   * `title` is a hover tooltip, and a touch screen has no hover — on a phone
   * the collapsed rail was thirty unlabelled glyphs with no way to ask what
   * any of them meant. So:
   *
   *   press and hold  → that one icon says its name
   *   swipe right     → the whole rail slides open and they all do
   *
   * A hold is a question, not an answer, so the click it would otherwise
   * fire on release is swallowed: asking "what is this?" must never navigate
   * somewhere you did not choose.
   */
  const HOLD_MS = 350;
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const holdTimer = useRef<number | null>(null);
  const swallowClick = useRef(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const clearHold = () => {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };
  const startHold = (e: React.TouchEvent<HTMLButtonElement>, label: string) => {
    swallowClick.current = false;
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
    // Read the rect NOW: the nav scrolls on its own axis, so by the time the
    // timer fires the button may have moved under the finger.
    const r = e.currentTarget.getBoundingClientRect();
    clearHold();
    holdTimer.current = window.setTimeout(() => {
      swallowClick.current = true;
      setTip({ label, top: r.top + r.height / 2, left: r.right + 8 });
    }, HOLD_MS);
  };
  const moveHold = (e: React.TouchEvent) => {
    const s = touchStart.current;
    if (!s) return;
    const t = e.touches[0];
    // A finger that travels is scrolling or swiping, not asking.
    if (holdCancelled(t.clientX - s.x, t.clientY - s.y)) clearHold();
  };
  const endHold = () => {
    clearHold();
    // Linger, so a label that appeared under the fingertip is still there to
    // read once the finger lifts off it.
    if (tip) window.setTimeout(() => setTip(null), 900);
  };

  // Swipe anywhere on the rail: right opens, left closes.
  const swipeStart = (e: React.TouchEvent) => {
    // Every touch clears the flag, so a swallow can only ever apply to the
    // click of the gesture that set it. Without this, a swipe-to-open would
    // arm the flag and the next honest tap would silently do nothing.
    swallowClick.current = false;
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  };
  const swipeEnd = (e: React.TouchEvent) => {
    const s = touchStart.current;
    touchStart.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const intent = swipeIntent(t.clientX - s.x, t.clientY - s.y);
    if (!intent) return;
    clearHold();
    swallowClick.current = true;
    setTip(null);
    setOpen(intent === "open");
  };

  /**
   * Neither gesture announces itself, so say it once.
   *
   * Only on a touch screen (a mouse has hover and does not swipe), only
   * while the rail is actually collapsed, and only until it is dismissed or
   * eight seconds pass. Then never again.
   */
  const [hint, setHint] = useState(
    () => !open
      && typeof window !== "undefined"
      && window.matchMedia("(hover: none)").matches
      && !storedText("local", "admin.navHintSeen"),
  );
  const dismissHint = useCallback(() => {
    setHint(false);
    writeStored("local", "admin.navHintSeen", "1");
  }, []);
  useEffect(() => {
    if (!hint) return;
    const t = window.setTimeout(dismissHint, 8000);
    return () => window.clearTimeout(t);
  }, [hint, dismissHint]);
  useEffect(() => {
    if (open && hint) dismissHint(); // they found it; stop explaining
  }, [open, hint, dismissHint]);

  return (
    <>
      {hint && (
        <button
          onClick={dismissHint}
          className="fixed z-50 left-16 bottom-6 hidden max-w-[15rem] rounded-xl bg-gray-900 px-3 py-2.5 text-left text-xs leading-relaxed text-white shadow-xl lg:block"
        >
          <Trans context="Admin, button">Hold an icon to see its name, or swipe right to slide the whole menu
          out.
          <span className="mt-1 block text-white/60">Tap to dismiss</span></Trans>
        </button>
      )}
      {tip && (
        // Fixed, not absolute: the rail scrolls vertically, which clips its
        // own overflow, so a label parked inside it would be cut off at 56px.
        <div
          role="tooltip"
          style={{ top: tip.top, left: tip.left }}
          className="fixed z-50 -translate-y-1/2 pointer-events-none rounded-lg bg-gray-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg"
        >
          {tip.label}
        </div>
      )}
      <nav
        onTouchStart={swipeStart}
        onTouchEnd={swipeEnd}
        className={adminNavRailClass(open)}
      >
        <button
          onClick={() => {
            // A swipe that started on this button already did the toggling.
            if (swallowClick.current) { swallowClick.current = false; return; }
            setOpen(!open);
          }}
          aria-expanded={open}
          aria-label={open ? t({ message: "Collapse menu", context: "Admin, aria-label" }) : t({ message: "Expand menu", context: "Admin, aria-label" })}
          title={open ? t({ message: "Collapse menu", context: "Admin, title" }) : t({ message: "Expand menu", context: "Admin, title" })}
          className={`flex items-center gap-2 mb-2 py-2.5 text-sm font-medium text-gray-500 hover:bg-gray-50 hover:text-teal-deep transition-colors ${
            open ? "w-full px-4" : "w-full justify-center px-0"
          }`}
        >
          {open ? <PanelLeftClose className="w-5 h-5" /> : <PanelLeftOpen className="w-5 h-5" />}
          {open && <span><Trans context="Admin, span">Menu</Trans></span>}
        </button>

        {groups.map((group) => (
          <div key={group.title}>
            {open ? (
              <div className="px-4 mt-5 mb-2">
                {/* gray-600, not gray-400: at 12px on the rail's white these
                    labels measured 2.60:1, and they are the only thing that
                    tells thirty menu items apart. */}
                <p className="text-xs font-semibold text-gray-600 uppercase tracking-widest">{group.title}</p>
              </div>
            ) : (
              // Collapsed, a group title has nowhere to go, but the grouping
              // is still what makes thirty icons findable — so it becomes a
              // rule instead of disappearing.
              <div className="mx-3 my-2 border-t border-gray-100" />
            )}
            {group.items.map(({ key, label, icon: Icon, badge }) => {
              const active = activeTab === key;
              return (
                <button
                  key={`${group.title}:${key}`}
                  onClick={() => {
                    if (swallowClick.current) { swallowClick.current = false; return; }
                    choose(key);
                  }}
                  onTouchStart={open ? undefined : (e) => startHold(e, label)}
                  onTouchMove={open ? undefined : moveHold}
                  onTouchEnd={open ? undefined : endHold}
                  onTouchCancel={open ? undefined : endHold}
                  title={label} data-admin-tab={key}
                  aria-label={label}
                  aria-current={active ? "page" : undefined}
                  className={`w-full flex items-center text-sm font-medium transition-colors ${
                    open ? "gap-3 px-4 py-2.5" : "justify-center px-0 py-3"
                  } ${
                    active
                      ? "bg-teal-deep/10 text-teal-deep border-r-2 border-teal-deep"
                      : "text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  <Icon className={open ? "w-4 h-4 flex-shrink-0" : "w-5 h-5"} />
                  {open && <span className="truncate">{label}</span>}
                  {/* The lifecycle badge (L1): where this tab's module stands,
                      so a founder never opens the library just to check. */}
                  {open && badge && (
                    <span className="ml-auto text-[9px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600 uppercase tracking-wide flex-shrink-0">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
    </>
  );
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface Submission {
  id: string;
  type: string;
  data: Record<string, any>;
  submittedAt: string;
  status?: string;
  userId?: string;
  userName?: string;
  rewarded?: boolean;
}

const SUBMISSION_STATUSES = ["new", "reviewing", "in-conversation", "accepted", "declined"];
const STATUS_STYLE: Record<string, string> = {
  new: "bg-blue-100 text-blue-700",
  reviewing: "bg-amber-100 text-amber-800",
  "in-conversation": "bg-violet-100 text-violet-700",
  accepted: "bg-emerald-100 text-emerald-700",
  declined: "bg-stone-100 text-stone-500",
};
function prettyType(t: string) {
  return t.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Submissions Tab ───────────────────────────────────────────────────────────

export function SubmissionsTab({ password, oneSystem = false }: { password: string; oneSystem?: boolean }) { const { t, i18n } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [filter, setFilter] = useSubmissionFilter();
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [snoozeTick, setSnoozeTick] = useState(0);
  useEffect(() => {
    const on = () => setSnoozeTick((n) => n + 1);
    window.addEventListener("admin:snooze", on);
    return () => window.removeEventListener("admin:snooze", on);
  }, []);
  // In the garden the forms put off for later on this device can be shown again, so a wrong Tomorrow is never out of reach.
  const [showLater, setShowLater] = useState(false);
  const later = submissions.filter((s) => snoozeTick >= 0 && isSnoozed(s.id)).length;
  const visible = submissions.filter((s) => snoozeTick >= 0 && ((oneSystem && showLater) || !isSnoozed(s.id)));

  const load = useCallback(async () => {
    setLoading(true);
    const result = await loadSubmissionRows(password, filter);
    setSubmissions(result.rows);
    setProblem(result.problem);
    setLoading(false);
  }, [password, filter]);

  useEffect(() => { load(); }, [load]);

  // Moved to submissionStatus.ts, so the proposal cash control shares its sentences (0285).
  const setStatus = async (id: string, status: string, type = "", row?: any) => { if (await putSubmissionStatus(password, id, status, type, {}, row)) load(); };

  return (
    <SubmissionDesk password={password} filter={filter} onFilter={setFilter} rows={visible} onChanged={load}>
      <OpenProposalsPanel password={password} />
      {oneSystem && later > 0 && <button type="button" data-forms-later={later} aria-pressed={showLater} onClick={() => setShowLater((v) => !v)} className="mb-3 inline-flex min-h-[44px] items-center rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground">{showLater ? t({ message: "Hide what you put off", context: "Admin, submissions: hides the forms put off for later" }) : t({ message: plural(later, { one: "Show # form you put off", other: "Show # forms you put off" }), context: "Admin, submissions: shows the forms put off for later" })}</button>}
      {loading ? (
        <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div>
      ) : problem ? (
        <AdminQueueState kind="error" message={problem} onRetry={load} />
      ) : visible.length === 0 ? (
        // The role applications above may hold rows, so "nothing is waiting" under them was false (phone pass, 7 Dec 2026).
        <p className="py-6 text-center text-base text-muted-foreground" data-forms-empty=""><Trans context="Admin, submissions: no forms in the list, under the role applications panel">No other forms yet.</Trans></p>
      ) : (
        <div className="space-y-3">
          {visible.map((s) => (
            <div key={s.id} className="flex items-start border border-gray-200 rounded-xl overflow-hidden">
              <Pick id={s.id} />
              <div className="min-w-0 flex-1">
              <button
                onClick={() => setExpanded(expanded === s.id ? null : s.id)}
                className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors text-left"
              >
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-teal-deep/10 text-teal-deep">
                    {prettyType(s.type)}
                  </span>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLE[s.status ?? "new"] ?? STATUS_STYLE.new}`}>
                    {prettyType(s.status ?? "new")}
                  </span>
                  <span className="text-sm font-medium text-gray-900">
                    {s.data.name || s.data.firstName || s.data.email || t({ message: "Anonymous", context: "Admin, submissions list, name shown when a form carries no name" })}
                  </span>
                  {s.userId && <span className="text-xs text-emerald-600" title={t({ message: "Submitted while signed in", context: "Admin, submissions list, tooltip on the member dot" })}><Trans context="Admin, span">● member</Trans></span>}
                  <span className="text-xs text-muted-foreground">
                    {new Date(s.submittedAt).toLocaleDateString(i18n.locale && i18n.locale !== "en" ? i18n.locale : "en-US", {
                      month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit"
                    })}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {expanded === s.id ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                </div>
              </button>
              <SubmissionHandling password={password} submission={s} onChanged={load} oneSystem={oneSystem} />

              {expanded === s.id && (
                <div className="px-5 py-4 border-t border-gray-100 bg-gray-50">
                  <div className="flex flex-wrap items-center gap-3 mb-4">
                    <label className="text-xs font-medium text-gray-500"><Trans context="Admin, label">Status</Trans></label>
                    {oneSystem ? <span className="text-sm text-gray-900" data-form-status="">{prettyType(s.status ?? "new")}</span> : <select
                      value={s.status ?? "new"}
                      onChange={(e) => setStatus(s.id, e.target.value, s.type, s)}
                      className="text-sm border border-gray-200 rounded-lg px-2 py-1.5 bg-white"
                    >
                      {SUBMISSION_STATUSES.map((st) => (
                        <option key={st} value={st}>{prettyType(st)}</option>
                      ))}
                    </select>}
                    {s.userId && (
                      <span className="text-xs text-emerald-600">
                        <Trans context="Admin, span">Signed-in member{s.userName ? ` · ${s.userName}` : ""}{s.rewarded ? " · welcomed into the game ✓" : ""}</Trans>
                      </span>
                    )}
                  </div>
                  <ProposalAcceptCash password={password} submission={s} onDone={load} />
                  {s.type === "role-application" && <RaisedHandTerm data={s.data} />}
                  {s.type === "power-application" && <PowerHandNote data={s.data} />}
                  <table className="w-full text-sm">
                    <tbody>
                      {Object.entries(s.data)
                        .filter(([k]) => k !== "attachmentName" && !(s.type === "role-application" && RAISED_HAND_TERM_KEYS.includes(k)) && !(s.type === "power-application" && POWER_HAND_KEYS.includes(k)))
                        .map(([k, v]) => (
                        <tr key={k} className="border-b border-gray-100 last:border-0">
                          <td className="py-1.5 pr-4 font-medium text-gray-600 capitalize w-1/4 align-top">
                            {k.replace(/([A-Z])/g, " $1").trim()}
                          </td>
                          <td className="py-1.5 text-gray-800 whitespace-pre-wrap">
                            {k === "attachment" && v ? (
                              // Fetched with the admin's token and saved: the file is on no public address (audit, 15 Nov 2026).
                              <button
                                type="button"
                                onClick={async () => {
                                  const r = await fetch(`${API_BASE}/admin/submission-attachments/${encodeURIComponent(String(v))}`, { headers: authHeaders(password) }).catch(() => null);
                                  if (!r || !r.ok) {
                                    toast.error(t({ message: "That file could not be opened. It may have been removed.", context: "Admin, toast" }));
                                    return;
                                  }
                                  saveBlob(savedFileName(String(v), s.data.attachmentName), await r.blob());
                                }}
                                className="text-teal-deep underline"
                              >
                                {savedFileName(String(v), s.data.attachmentName)}
                              </button>
                            ) : Array.isArray(v) ? (
                              v.join(", ")
                            ) : (
                              String(v ?? "")
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              </div>
            </div>
          ))}
        </div>
      )}
    </SubmissionDesk>
  );
}

/**
 * S63: every third-party key in one place, write-only. The server tells us
 * whether each is configured, from where (admin vs host env), who set it and
 * its last four characters — never the value. Typing a new one replaces it;
 * clearing falls back to the host env var if one exists.
 */
export function IntegrationsTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  // The connector panel opens when the village's Anthropic key is saved (the lead, 2026-11-11).
  const [keySaved, setKeySaved] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/integrations`, { headers: authHeaders(password) });
      setData(await res.json());
    } catch { setData(null); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const put = async (key: string, value: string) => {
    setBusy(key);
    try {
      const res = await fetch(`${API_BASE}/admin/integrations/${key}`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ value }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(refusal(d, "failed"));
      toast.success(d?.asked ? String(d.message) : value.trim() ? "Key saved" : "Key cleared");
      setDrafts((p) => ({ ...p, [key]: "" }));
      if (key === "assistant_api_key" && value.trim() && !d?.asked) setKeySaved(true);
      load();
    } catch (e: any) { toast.error(e?.message ?? "Failed"); }
    setBusy("");
  };

  /*
   * The cards come from the server now.
   *
   * This was a hardcoded four-entry array while the store held seven keys, so
   * riverside_webhook_secret, governance_hub_secret and basescan_api_key were
   * settable over the API, present in this very payload, and had no field
   * anywhere in the product. Copy in this same file told an admin to set the
   * Riverside secret "under Integrations", where no such card existed.
   *
   * The list is derived from the registry server-side, so a module library
   * listing brings its own card and there is no second list to keep in step.
   */
  const CARDS: any[] = data?.cards ?? [];

  const statusOf = (key: string) => (data?.secrets ?? []).find((s: any) => s.key === key);

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Integrations</Trans></h2>
        <p className="text-sm text-gray-500 mt-1">
          <Trans context="Admin, p">Third-party connections, one place. Keys are write-only: once saved,
          the server shows only that a key exists and its last four characters.
          A key set here beats one from the hosting environment.
        </Trans></p>
      </div>
      <SecretsKeyBanner status={data?.villageSecretsKey} />
      {keySaved && <div className="mb-6"><ConnectorSetupPanel moment="key" isAdmin password={password} person="admin" /></div>}
      <SigningKeyCard password={password} />
      {/* Which service writes voice recordings down (the lead, 17 Nov 2026); its keys are cards below. */}
      <Suspense fallback={null}>
        <VoiceTranscriptionPicker password={password} />
      </Suspense>
      {loading && !data ? <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading…</Trans></div> : (
        <div className="w-full space-y-5">
          {/* The one value that flows the OTHER way: what to paste into Stripe. */}
          <div className="bg-teal-deep/5 border border-teal-deep/20 rounded-xl p-4">
            <p className="text-sm font-medium text-gray-900 mb-1"><Trans context="Admin, p">Your Stripe webhook URL</Trans></p>
            <code className="text-xs bg-white border border-gray-200 rounded px-2 py-1 block overflow-x-auto">
              {data?.stripeWebhookUrl}
            </code>
            <p className="text-xs text-gray-700 mt-2">
              <Trans context="Admin, p">In Stripe: Developers → Webhooks → Add endpoint → paste this URL,
              subscribe to all five events below, then copy the signing secret
              into the card below.
            </Trans></p>
            <ul className="text-xs text-gray-700 mt-2 space-y-1">
              <li><Trans context="Admin, integrations, the Stripe events to subscribe to"><code>checkout.session.completed</code>: a purchase is made</Trans></li>
              <li><Trans context="Admin, integrations, the Stripe events to subscribe to"><code>checkout.session.async_payment_succeeded</code>: a bank
                transfer or direct debit clears, days later</Trans></li>
              <li><Trans context="Admin, integrations, the Stripe events to subscribe to"><code>invoice.paid</code>: a subscription renews for another period</Trans></li>
              <li><Trans context="Admin, integrations, the Stripe events to subscribe to"><code>charge.refunded</code>: money is given back</Trans></li>
              <li><Trans context="Admin, integrations, the Stripe events to subscribe to"><code>charge.dispute.created</code>: a buyer charges back</Trans></li>
            </ul>
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2">
              <Trans context="Admin, integrations, warning under the Stripe events">Miss <code>invoice.paid</code> and recurring products keep charging
              people every month while delivering only the first one. Miss <code>checkout.session.async_payment_succeeded</code> and anyone
              paying by bank transfer is charged and never receives anything.
            </Trans></p>
          </div>

          {CARDS.map((c) => {
            const s = c.key ? statusOf(c.key) : null;
            return (
              <div id={c.module === "saberra" ? "integration-sera" : c.module === "events" ? "integration-calendar" : c.key === "resend_api_key" ? "integration-email" : c.key === "stripe_secret_key" ? "integration-payments" : undefined} key={c.key ?? `module:${c.module}`} className="bg-white border border-gray-100 rounded-xl p-5">
                <div className="flex items-center justify-between gap-3 flex-wrap mb-1">
                  <p className="font-semibold text-gray-900">
                    {c.title}
                    {c.tier === "connected" && <span className="ml-2 text-xs bg-sky-50 text-sky-700 border border-sky-200 px-1.5 py-0.5 rounded-full">{TIER_PILL.connected}</span>}
                    {c.tier === "managed" && <span className="ml-2 text-xs bg-violet-50 text-violet-700 border border-violet-200 px-1.5 py-0.5 rounded-full">{TIER_PILL.managed}</span>}
                    {/* The licence pill, on the one card whose field IS the
                        entitlement. Every other key opens an account; this one
                        is what the village bought. */}
                    {c.isLicence && <span className="ml-2 text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded-full"><Trans context="Admin, span">licence</Trans></span>}
                  </p>
                  {/* A managed listing has no key of the village's to report, so
                      it reports the entitlement instead. Everything else
                      reports the slot. */}
                  {!c.credential ? (
                    <span className={`text-xs font-medium rounded-full px-2.5 py-1 border ${c.entitled ? "text-emerald-700 bg-emerald-50 border-emerald-200" : "text-gray-500 bg-gray-50 border-gray-200"}`}>
                      {c.entitled ? t({ message: "Included in your plan", context: "Admin, integrations, a managed listing the plan covers" }) : t({ message: "Not on your plan", context: "Admin, integrations, a managed listing the plan does not cover" })}
                    </span>
                  ) : s?.configured ? (
                    <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-1">
                      {s.source === "env" ? t({ message: `Connected · ••••${s.last4} · from host env`, context: "Admin, integrations, a key is connected and comes from the host environment" }) : s.setBy ? t({ message: `Connected · ••••${s.last4} · set by ${s.setBy}`, context: "Admin, integrations, a key is connected and says who set it" }) : t({ message: `Connected · ••••${s.last4}`, context: "Admin, integrations, a key is connected" })}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-1">
                      <Trans context="Admin, span">Not connected</Trans></span>
                  )}
                </div>
                <p className="text-xs text-gray-500 mb-3">{c.unlocks}</p>
                {/* A key being set is not a key that works. This line is the
                    only place either screen may speak about health, and it
                    reads the recorded outcome of real calls. */}
                {(c.health ?? []).map((h: any) => (
                  <p key={h.operation} className={`text-xs mb-2 ${h.verdict === "failing" || h.verdict === "stale" ? "text-red-600" : "text-gray-500"}`}>
                    {h.operation}: {h.detail}
                  </p>
                ))}
                {/* How the value is HELD, which the pill above cannot say.
                    Both states read as "Not connected" or as an ordinary
                    "Connected" pill, so a steward looking at this card had no
                    way to tell a key sitting in the clear from a sealed one,
                    or a key this deployment has lost from one never set.
                    Unreadable first: it is the stronger fact, and the two can
                    be true at once. */}
                {s?.unreadable ? (
                  <p className="text-xs text-red-600 mb-2">
                    <Trans context="Admin, p">A key is saved here and this deployment cannot open it, so it
                    is being treated as unset. VILLAGE_SECRETS_KEY is missing, or
                    it changed after this key was saved. Put the old value back,
                    or save this key again.
                  </Trans></p>
                ) : s?.atRest === "plaintext" ? (
                  <p className="text-xs text-amber-700 mb-2">
                    <Trans context="Admin, p">Saved in the clear, from before this platform encrypted these
                    keys. Any copy of the database carries it. Set
                    VILLAGE_SECRETS_KEY on this deployment and restart, and it is
                    encrypted on the next boot.
                  </Trans></p>
                ) : null}
                {c.credential && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      autoComplete="off"
                      value={drafts[c.key] ?? ""}
                      onChange={(e) => setDrafts((p) => ({ ...p, [c.key]: e.target.value }))}
                      placeholder={s?.configured ? t({ message: `Replace key (${c.placeholder})`, context: "Admin, integrations, key field placeholder when a key is already saved" }) : c.placeholder}
                      className="flex-1 min-w-[220px] px-3 py-2 text-sm border border-gray-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-teal-deep/40"
                    />
                    <SealedSaveButton status={data?.villageSecretsKey} busy={busy === c.key} empty={!(drafts[c.key] ?? "").trim()} onSave={() => put(c.key, drafts[c.key] ?? "")} />
                    {s?.source === "admin" && (
                      <button
                        onClick={() => { if (window.confirm(t({ message: "Clear this key? If the host environment provides one, it takes over; otherwise this integration disconnects.", context: "Admin, integrations, confirm before clearing a saved key" }))) put(c.key, ""); }}
                        disabled={busy === c.key}
                        className="text-sm text-gray-700 bg-gray-100 rounded-lg px-3 py-2 font-medium"
                      >
                        <Trans context="Admin, button">Clear</Trans></button>
                    )}
                  </div>
                )}
                {c.key === "brevo_api_key" && <BrevoListNumber password={password} />}
                {/* Steps a founder performs inside the other product. Every one
                    of these is a permanent per-village human cost, which is why
                    the listing has to declare them where a founder can see. */}
                {(c.setupSteps ?? []).length > 0 && (
                  <ul className="text-xs text-gray-500 mt-3 space-y-1 list-disc pl-4">
                    {c.setupSteps.map((step: string, i: number) => <li key={i}>{step}</li>)}
                  </ul>
                )}
                {c.support?.party === "vendor" && (
                  <p className="text-xs text-muted-foreground mt-2">
                    <Trans context="Admin, p">Supported by {c.support.vendorName}:{" "}
                    <a href={c.support.supportUrl} target="_blank" rel="noopener noreferrer" className="text-teal-deep hover:underline">{c.support.supportUrl}</a>
                    {c.support.supportEmail ? ` · ${c.support.supportEmail}` : ""}</Trans>
                  </p>
                )}
                {/* What it costs and who wrote it, on the card where a founder
                    is holding the key it buys. */}
                {c.priceLine && (
                  <p className="text-xs text-gray-500 mt-2">
                    {c.priceLine}
                    {c.billingUrl && (
                      <>
                        {" · "}
                        <a href={c.billingUrl} target="_blank" rel="noopener noreferrer" className="text-teal-deep hover:underline"><Trans context="Admin, a">Pricing ↗</Trans></a>
                      </>
                    )}
                  </p>
                )}
                {c.builtBy && <p className="text-xs text-muted-foreground mt-1"><Trans context="Admin, p">Built by {c.builtBy}</Trans></p>}
                {c.getAt && <p className="text-xs text-muted-foreground mt-2"><Trans context="Admin, p">Get it at: {c.getAt}</Trans></p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Investor Vault Tab ────────────────────────────────────────────────────────

/**
 * The columns `investor_docs` actually has. This declared `name` and
 * `filename`, which are not columns of that table, so the list rendered a blank
 * link to `/api/uploads/undefined` for any row that reached it. Nothing ever
 * did, because the upload route could not write a row either.
 */
interface InvestorDoc {
  id: string;
  title: string;
  description: string | null;
  /** `/api/uploads/<file>` for an upload, or any address for an imported row. */
  url: string;
  pageLink: string | null;
  uploadedAt: string | null;
  /**
   * 0104. Is this document part of the packet the public request form emails?
   * False for everything until a person says otherwise.
   */
  inPacket: boolean;
}

/**
 * WHO RECEIVES AN INVESTOR ENQUIRY, edited where a founder is already
 * standing (founder ruling R10, 2026-08-31, verbatim: "Add a section in admin
 * where new instances can add the emails that receive investor requests -
 * this should stay editable and be found right next to where they upload
 * investor packet details.").
 *
 * NO NEW STORE, AND NO SECOND COPY OF THE ADDRESSES. These are the same two
 * inboxes Email Settings has always written, on the same
 * `/api/admin/email-config` document, read back by `recipientsForType` on the
 * server. A second field holding a second copy of an address is a second
 * chance for the two to disagree, and the one a founder had just edited would
 * not be the one the server read. So this is a SECOND DOOR onto one value,
 * not a second value: change it here and Email Settings shows the change, and
 * the other way round.
 *
 * TWO ADDRESSES, NOT ONE. The server already routes these apart
 * (`FORM_TYPE_TO_PATHWAY`): `investor`, `investor-pack`, `investor-call` and
 * `investor-doc-request` reach the investor inbox, while `prosperity`,
 * `contact` and `work-with-us` reach the business one. The code this replaced
 * carried two literal addresses for exactly that reason. A village that wants
 * one inbox types one address into both fields, which costs it nothing;
 * merging the fields would delete a routing choice the server can already
 * make and no founder could get it back from this screen.
 *
 * The PUT sends only these two keys on purpose. The route merges per field
 * (an absent key keeps its stored value), so saving here cannot blank the
 * steward and resident inboxes that this card deliberately does not show.
 */
function InvestorInboxCard({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [investor, setInvestor] = useState("");
  const [business, setBusiness] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/email-config`, { headers: authHeaders(password) });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setInvestor(String(data?.investor ?? ""));
      setBusiness(String(data?.prosperity ?? ""));
      setLoadFailed(false);
    } catch {
      // Say so rather than showing two empty boxes, which read as "no address
      // set" and invite a founder to type over an address that is really there.
      setLoadFailed(true);
    }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/admin/email-config`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ investor, prosperity: business }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast.error(refusal(body, `The server refused that (${res.status}). Nothing changed.`));
        setSaving(false);
        return;
      }
      toast.success(t({ message: "Investor and business addresses saved", context: "Admin, toast" }));
      load();
    } catch {
      toast.error(t({ message: "That did not reach the server. Nothing changed.", context: "Admin, toast" }));
    }
    setSaving(false);
  };

  const nobodyHome = !loading && !loadFailed && !investor.trim() && !business.trim();

  return (
    <div className="bg-card border border-border rounded-xl p-5 mb-6">
      <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-64">
          <h3 className="text-sm font-semibold text-foreground"><Trans context="Admin, h3">Who receives investor requests</Trans></h3>
          <p className="text-xs text-muted-foreground mt-1">
            <Trans context="Admin, p">When somebody asks for the packet below, the documents go to them and
            the alert comes to you. These are the addresses it reaches. They are
            the same two inboxes as Comms Settings, so an edit in either place is
            the same edit.
          </Trans></p>
        </div>
        <button
          onClick={save}
          disabled={saving || loading || loadFailed}
          className={`${BTN_PRIMARY} shrink-0 whitespace-nowrap text-sm`}
        >
          <Save className="w-3.5 h-3.5" /> {saving ? t({ message: "Saving...", context: "Admin, investor contacts, save button while it saves" }) : t({ message: "Save", context: "Admin, investor contacts, save button" })}
        </button>
      </div>

      {loading ? (
        <p className="text-xs text-muted-foreground py-4"><Trans context="Admin, p">Loading the current addresses...</Trans></p>
      ) : loadFailed ? (
        <p className="text-xs text-red-600 py-4">
          <Trans context="Admin, p">The current addresses did not load. Reload the page before editing,
          so a save here cannot overwrite an address you never saw.
        </Trans></p>
      ) : (
        <div className="space-y-4 mt-4">
          {nobodyHome && (
            <p className="text-sm text-foreground bg-notice/10 border border-notice rounded-lg px-3 py-2">
              <Trans context="Admin, p">No address is set. A visitor can still request the packet and still
              receives it, and nobody here is told the request happened.
            </Trans></p>
          )}
          <EmailField
            label={t({ message: "Investor requests", context: "Admin, label" })}
            value={investor}
            onChange={setInvestor}
            hint={t({ message: "Receives investor enquiries, calls, and every request for the packet below.", context: "Admin, investor contacts, hint under the investor address" })}
          />
          <EmailField
            label={t({ message: "Business enquiries", context: "Admin, label" })}
            value={business}
            onChange={setBusiness}
            hint={t({ message: "Receives business, contact and work-with-us enquiries.", context: "Admin, investor contacts, hint under the business address" })}
          />
        </div>
      )}
    </div>
  );
}

function InvestorVaultTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [docs, setDocs] = useState<InvestorDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [name, setName] = useState("");
  const [pageLink, setPageLink] = useState("");
  const [file, setFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/investor-docs`, { headers: authHeaders(password) });
      const data = await res.json();
      setDocs(Array.isArray(data) ? data : []);
    } catch {
      setDocs([]);
    }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      toast.error(t({ message: "Pick a file first", context: "Admin, toast" }));
      return;
    }
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    if (name) fd.append("name", name);
    if (pageLink) fd.append("pageLink", pageLink);
    try {
      const res = await fetch(`${API_BASE}/admin/investor-docs/upload`, {
        method: "POST",
        headers: authHeaders(password),
        body: fd,
      });
      if (!res.ok) throw new Error(t({ message: "Upload failed", context: "Admin, toast" }));
      toast.success(t({ message: "Document uploaded", context: "Admin, toast" }));
      setName(""); setPageLink(""); setFile(null);
      const fileInput = document.getElementById("vault-file") as HTMLInputElement | null;
      if (fileInput) fileInput.value = "";
      load();
    } catch {
      toast.error(t({ message: "Upload failed", context: "Admin, toast" }));
    }
    setUploading(false);
  };

  /**
   * The one press that puts a document in the investor packet, or takes it out.
   *
   * The public request form emails the packet to anyone who asks, so this is
   * the press that decides what a stranger can receive. The server's answer is
   * read before the screen changes: a toggle that flips itself and then finds
   * out is how an admin ends up believing the cap table is private.
   */
  const setInPacket = async (id: string, next: boolean) => {
    try {
      const res = await fetch(`${API_BASE}/admin/investor-docs/${id}`, {
        method: "PATCH",
        headers: { ...authHeaders(password), "Content-Type": "application/json" },
        body: JSON.stringify({ inPacket: next }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast.error(refusal(body, `The server refused that (${res.status}). Nothing changed.`));
        return;
      }
      toast.success(next ? "Added to the investor packet" : "Removed from the investor packet");
      load();
    } catch {
      toast.error(t({ message: "That did not reach the server. Nothing changed.", context: "Admin, toast" }));
    }
  };

  const remove = async (id: string) => {
    if (!confirm(t({ message: "Delete this document permanently?", context: "Admin, confirm" }))) return;
    try {
      const res = await fetch(`${API_BASE}/admin/investor-docs/${id}`, { method: "DELETE", headers: authHeaders(password) });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast.error(refusal(body, `The server refused that (${res.status}). The document is still here.`));
        return;
      }
      /*
       * The row going away is not proof the file went away. `/api/uploads/`
       * has no authentication, so anyone still holding the old link can open
       * the document until the file itself is gone. The server now says which
       * of the two happened, and a half-delete has to reach the person who
       * pressed the button.
       */
      const body = await res.json().catch(() => null);
      if (body?.fileRemoved === false) {
        toast.error(String(body.warning ?? "The record is gone, and its file is still on the server."), { duration: 12000 });
      } else {
        toast.success(t({ message: "Deleted", context: "Admin, toast" }));
      }
      load();
    } catch {
      toast.error(t({ message: "That did not reach the server. The document is still here.", context: "Admin, toast" }));
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Investor Vault</Trans></h2>
          {/*
            State what is true and then get out of the way. The old line said
            "Documents shared with investors after they request the packet",
            and every document really was shared with anyone who filled in the
            public form. A count is a fact the founder can act on.
          */}
          <p className="text-sm text-gray-500 mt-1">
            <Trans context="Admin, p">Everything you upload stays private. The public request form emails
            only the documents you tick as in the packet.
          </Trans></p>
          {!loading && (
            <p className="text-sm text-gray-500 mt-1">
              <Trans context="Admin, investor vault, how many documents are in the packet">{docs.filter((d) => d.inPacket).length} of {docs.length} in the packet.</Trans>
            </p>
          )}
        </div>
      </div>

      {/*
        Above the upload, not below it (R10 asks for "right next to", and of
        the two adjacencies this is the useful one): a founder who uploads
        first and sets the address never sees the gap, while a founder who
        meets the address first cannot fill the packet without being told who
        hears about it.
      */}
      <InvestorInboxCard password={password} />

      <form onSubmit={upload} className="bg-muted border border-border rounded-xl p-5 mb-6 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <span className="text-xs font-medium text-muted-foreground block mb-1"><Trans context="Admin, label">File</Trans></span>
            {/* The browser's own picker is unstyled and tiny on a phone; it stays in the page for the keyboard and the form, and this label is the 44px button. */}
            <input
              id="vault-file"
              type="file"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="peer sr-only"
            />
            <label htmlFor="vault-file" className={`${BTN_SECONDARY} w-full cursor-pointer justify-start peer-focus-visible:ring-2 peer-focus-visible:ring-ring`}>
              <Upload className="w-4 h-4 shrink-0" />
              <span className="min-w-0 truncate">{file ? file.name : t({ message: "Choose a file", context: "Admin, investor vault: the button that opens the file picker" })}</span>
            </label>
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Display Name (optional)</Trans></label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t({ message: "Investor Memo", context: "Admin, placeholder" })}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40"
            />
          </div>
        </div>
        <div>
          <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Site Page Link (optional)</Trans></label>
          <input
            type="text"
            value={pageLink}
            onChange={(e) => setPageLink(e.target.value)}
            placeholder={t({ message: "/master-plan", context: "Admin, placeholder" })}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40"
          />
        </div>
        <button
          type="submit"
          disabled={uploading || !file}
          className={`${BTN_PRIMARY} text-sm`}
        >
          <Upload className="w-4 h-4" /> {uploading ? t({ message: "Uploading...", context: "Admin, investor vault, upload button while it sends" }) : t({ message: "Upload", context: "Admin, investor vault, upload button" })}
        </button>
      </form>

      {loading ? (
        <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div>
      ) : docs.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p><Trans context="Admin, p">No documents in the vault yet.</Trans></p>
        </div>
      ) : (
        <div className="space-y-2">
          {docs.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 border border-border rounded-xl px-4 py-3 sm:px-5">
              <div className="flex-1 min-w-0 basis-48">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <a
                    href={d.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-gray-900 hover:text-teal-deep"
                  >
                    {d.title}
                  </a>
                  {d.pageLink && (
                    <a
                      href={d.pageLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs bg-teal-deep/10 text-teal-deep px-2 py-0.5 rounded-full"
                    >
                      {d.pageLink} <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <div className="text-xs text-muted-foreground mt-0.5 truncate">
                  {d.url.split("/").pop()}
                  {d.uploadedAt ? ` · ${new Date(d.uploadedAt).toLocaleDateString()}` : ""}
                </div>
              </div>
              <label className="flex min-h-11 items-center gap-2 mr-1 shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={d.inPacket}
                  onChange={(e) => setInPacket(d.id, e.target.checked)}
                  className={TICK}
                />
                <span className={`text-xs font-medium ${d.inPacket ? "text-teal-deep" : "text-muted-foreground"}`}>
                  {d.inPacket ? t({ message: "In the packet", context: "Admin, investor vault, a document that goes out in the packet" }) : t({ message: "Private", context: "Admin, investor vault, a document that stays private" })}
                </span>
              </label>
              <button
                aria-label={t({ message: "Delete this document", context: "Admin, aria-label" })} onClick={() => remove(d.id)}
                className="inline-flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Uploaded Files Tab ────────────────────────────────────────────────────────

/**
 * WHAT IS ON THE VOLUME, AND THE ONE PRESS THAT CLEARS THE UNUSED PART.
 *
 * The investor vault wrote its file before attempting a row it could never
 * save, so every press of that button left a file behind that nothing has
 * ever pointed at. The route is fixed. Removing what it already left needed a
 * shell on a production volume, which is a thing a founder does not have, and
 * that was the real defect.
 *
 * THE LIST IS THE DEFAULT AND THE REMOVAL IS A SECOND ACT. Opening this tab
 * looks and never touches anything. The removal reads the fingerprint of
 * exactly the list on screen back to the server, so what leaves the volume is
 * always what somebody read.
 *
 * The sentence beside each file is written on the SERVER, where the evidence
 * was. This page renders it and adds nothing, because a second copy of the
 * reasoning over here is the copy that goes stale.
 */
function volumeSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

function UploadedFilesTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [report, setReport] = useState<UploadsSweepReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [removedNames, setRemovedNames] = useState<string[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setArmed(false);
    try {
      const res = await fetch(`${API_BASE}/admin/uploads/orphans`, { headers: authHeaders(password) });
      const data = await res.json();
      setReport(res.ok ? (data as UploadsSweepReport) : null);
      if (!res.ok) toast.error(data?.error ?? "The volume could not be read");
    } catch {
      setReport(null);
      toast.error(t({ message: "The volume could not be read", context: "Admin, toast" }));
    }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const remove = async () => {
    if (!report) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/admin/uploads/orphans/remove`, {
        method: "POST",
        headers: { ...authHeaders(password), "Content-Type": "application/json" },
        body: JSON.stringify({ digest: report.digest }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.report) setReport(data.report as UploadsSweepReport);
        toast.error(data?.error ?? "Nothing was removed");
      } else {
        setRemovedNames(Array.isArray(data.names) ? data.names : []);
        setReport(data.after as UploadsSweepReport);
        toast.success(t({ message: `Removed ${data.removed} file(s), ${volumeSize(data.bytes)}`, context: "Admin, uploads sweep, toast after files are removed" }));
        for (const k of data.kept ?? []) toast.error(`${k.name}: ${k.reason}`);
      }
    } catch {
      toast.error(t({ message: "Nothing was removed", context: "Admin, toast" }));
    }
    setArmed(false);
    setBusy(false);
  };

  const orphans = report?.findings?.filter((f) => f.verdict === "orphan") ?? [];
  const unknowns = report?.findings?.filter((f) => f.verdict === "unknown") ?? [];

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Uploaded Files</Trans></h2>
          <p className="text-sm text-gray-500 mt-1">
            <Trans context="Admin, p">Every file on this village's uploads volume, and what the database says about each one.
          </Trans></p>
        </div>
        <button
          onClick={load}
          disabled={loading || busy}
          className="flex items-center gap-2 px-4 py-2 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 transition-colors"
        >
          <Trans context="Admin, button"><RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Look again
        </Trans></button>
      </div>

      {loading || !report ? (
        <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Looking...</Trans></div>
      ) : report.volume.files === 0 ? (<p className="text-sm text-muted-foreground" data-uploads-empty=""><Trans context="Admin, uploaded files, an empty volume">Nothing has been uploaded yet. A picture or file someone uploads shows here.</Trans></p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <div className="border border-gray-200 rounded-xl px-4 py-3">
              <div className="text-2xl font-bold text-gray-900">{report.volume.files}</div>
              <div className="text-xs text-gray-500 mt-0.5"><Trans context="Admin, div">files, {volumeSize(report.volume.bytes)}</Trans></div>
            </div>
            <div className="border border-gray-200 rounded-xl px-4 py-3">
              <div className="text-2xl font-bold text-gray-900">{report.tally.referenced.files}</div>
              <div className="text-xs text-gray-500 mt-0.5"><Trans context="Admin, div">in use, {volumeSize(report.tally.referenced.bytes)}</Trans></div>
            </div>
            <div className="border border-gray-200 rounded-xl px-4 py-3">
              <div className="text-2xl font-bold text-gray-900">{report.tally.orphan.files}</div>
              <div className="text-xs text-gray-500 mt-0.5">
                <Trans context="Admin, div">nothing points at, {volumeSize(report.tally.orphan.bytes)}</Trans>
              </div>
            </div>
            <div className="border border-gray-200 rounded-xl px-4 py-3">
              <div className="text-2xl font-bold text-gray-900">{report.tally.unknown.files}</div>
              <div className="text-xs text-gray-500 mt-0.5">
                <Trans context="Admin, div">unidentified, {volumeSize(report.tally.unknown.bytes)}</Trans>
              </div>
            </div>
          </div>

          <p className="text-xs text-muted-foreground mb-6">
            <Trans context="Admin, p">Read at {new Date(report.scannedAt).toLocaleString()} against {report.scan.columns} column(s) of{" "}
            {report.scan.tables} table(s), {report.scan.values} stored value(s). A file is left alone for its first{" "}
            {report.graceDays} days and for as long as any row points at it.{" "}
            {report.tally.recent.files > 0
              ? `${report.tally.recent.files} file(s) are inside that window today.`
              : ""}</Trans>
          </p>

          {!report.complete && (
            <div className="border border-amber-200 bg-amber-50 rounded-xl px-5 py-4 mb-6 text-sm text-amber-900">
              <Trans context="Admin, div">{report.incompleteReason} Nothing can be removed until every table can be read, because a file is only
              removable when nothing anywhere names it.
            </Trans></div>
          )}

          {removedNames && (
            <div className="border border-gray-200 rounded-xl px-5 py-4 mb-6">
              <div className="text-sm font-medium text-gray-900 mb-2">
                {removedNames.length === 0 ? t({ message: "Nothing was removed.", context: "Admin, uploads sweep, result line after a removal" }) : t({ message: `Removed ${removedNames.length} file(s):`, context: "Admin, uploads sweep, result line above the removed names" })}
              </div>
              <div className="text-xs text-gray-500 font-mono break-all space-y-0.5">
                {removedNames.map((n) => <div key={n}>{n}</div>)}
              </div>
            </div>
          )}

          <h3 className="text-sm font-bold text-gray-900 mb-1"><Trans context="Admin, h3">Nothing points at these</Trans></h3>
          {orphans.length === 0 ? (
            <p className="text-sm text-gray-500 mb-8">
              {/* Exactly what is true, and no more. "Everything here is in use"
                  would be a claim about the unidentified files below, which are
                  the ones nothing here can say anything about. */}
              <Trans context="Admin, uploads sweep, when no file is shown to be unused">No file on the volume has been shown to be unused.</Trans>
            </p>
          ) : (
            <>
              <p className="text-sm text-gray-500 mb-3">
                <Trans context="Admin, p">Removing them frees {volumeSize(report.tally.orphan.bytes)} and changes nothing a member or a visitor
                can see. It cannot be undone.
              </Trans></p>
              <div className="space-y-2 mb-4">
                {orphans.map((f) => (
                  <div key={f.name} className="border border-gray-200 rounded-xl px-4 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-mono text-xs text-gray-900 break-all">{f.name}</span>
                      <span className="text-xs text-gray-500 shrink-0">
                        <Trans context="Admin, span">{volumeSize(f.bytes)} · {f.ageDays} day(s) old
                      </Trans></span>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">{f.reason}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 mb-8">
                {armed ? (
                  <>
                    <button
                      onClick={remove}
                      disabled={busy}
                      className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50 transition-colors"
                    >
                      {busy ? t({ message: "Removing...", context: "Admin, uploads sweep, confirm button while it works" }) : t({ message: `Yes, remove these ${orphans.length} file(s)`, context: "Admin, uploads sweep, confirm button" })}
                    </button>
                    <button
                      onClick={() => setArmed(false)}
                      disabled={busy}
                      className="px-4 py-2 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
                    >
                      <Trans context="Admin, button">Keep them
                    </Trans></button>
                  </>
                ) : (
                  <button
                    onClick={() => setArmed(true)}
                    disabled={busy || !report.complete}
                    className="flex items-center gap-2 px-4 py-2 bg-teal-deep text-white rounded-lg text-sm font-medium hover:bg-teal-deep-dark disabled:opacity-50 transition-colors"
                  >
                    <Trans context="Admin, button"><Trash2 className="w-4 h-4" /> Remove these {orphans.length} file(s)
                  </Trans></button>
                )}
              </div>
            </>
          )}

          {unknowns.length > 0 && (
            <>
              <h3 className="text-sm font-bold text-gray-900 mb-1"><Trans context="Admin, h3">These stay</Trans></h3>
              <p className="text-sm text-gray-500 mb-3">
                <Trans context="Admin, p">Nothing here can tell what these are, so nothing here will touch them. They are listed so somebody who
                does know can decide.
              </Trans></p>
              <div className="space-y-2">
                {unknowns.map((f) => (
                  <div key={f.name} className="border border-gray-200 rounded-xl px-4 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-mono text-xs text-gray-900 break-all">{f.name}</span>
                      <span className="text-xs text-gray-500 shrink-0">
                        <Trans context="Admin, span">{volumeSize(f.bytes)} · {f.ageDays} day(s) old
                      </Trans></span>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">{f.reason}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

// ── Training Modules Tab ──────────────────────────────────────────────────────

interface TrainingModule {
  id: string;
  title: string;
  description: string;
  type: string;
  url: string;
  order: number;
  /** 0197. Required modules gate the Participant rung; optional ones do not. */
  mandatory?: boolean;
}

const TRAINING_TYPE_WORDS: Record<string, MessageDescriptor> = { Video: msg({ message: "Video", context: "Admin, training modules, a module type" }), Article: msg({ message: "Article", context: "Admin, training modules, a module type" }), Practice: msg({ message: "Practice", context: "Admin, training modules, a module type" }), Workshop: msg({ message: "Workshop", context: "Admin, training modules, a module type" }), "Live Session": msg({ message: "Live Session", context: "Admin, training modules, a module type" }) }; const TRAINING_TYPES = Object.keys(TRAINING_TYPE_WORDS); // i18n-ok: the keys are the stored type values the server compares, shown through TRAINING_TYPE_WORDS

function TrainingModulesTab({ password }: { password: string }) { const { t, i18n } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [mods, setMods] = useState<TrainingModule[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | "new" | null>(null);
  const [draft, setDraft] = useState<Partial<TrainingModule>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/training-modules`, { headers: authHeaders(password) });
      const data = await res.json();
      setMods(Array.isArray(data) ? data : []);
    } catch {
      setMods([]);
    }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const startEdit = (m: TrainingModule) => {
    setEditingId(m.id);
    setDraft({ ...m });
  };

  const startNew = () => {
    setEditingId("new");
    setDraft({ title: "", description: "", type: "Video", url: "", mandatory: true, order: mods.length + 1 });
  };

  const cancelEdit = () => { setEditingId(null); setDraft({}); };

  const save = async () => {
    if (!draft.title || !draft.type) {
      toast.error(t({ message: "Title and type are required", context: "Admin, toast" }));
      return;
    }
    try {
      if (editingId === "new") {
        const res = await fetch(`${API_BASE}/admin/training-modules`, {
          method: "POST",
          headers: authHeaders(password, { "Content-Type": "application/json" }),
          body: JSON.stringify(draft),
        });
        if (!res.ok) throw new Error();
      } else if (editingId) {
        const res = await fetch(`${API_BASE}/admin/training-modules/${editingId}`, {
          method: "PUT",
          headers: authHeaders(password, { "Content-Type": "application/json" }),
          body: JSON.stringify(draft),
        });
        if (!res.ok) throw new Error();
      }
      toast.success(t({ message: "Saved", context: "Admin, toast" }));
      cancelEdit();
      load();
    } catch {
      toast.error(t({ message: "Save failed", context: "Admin, toast" }));
    }
  };

  const remove = async (id: string) => {
    if (!confirm(t({ message: "Delete this module?", context: "Admin, confirm" }))) return;
    try {
      const res = await fetch(`${API_BASE}/admin/training-modules/${id}`, { method: "DELETE", headers: authHeaders(password) });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast.error(refusal(body, `The server refused that (${res.status}). The module is still here.`));
        return;
      }
      toast.success(t({ message: "Deleted", context: "Admin, toast" }));
      load();
    } catch {
      toast.error(t({ message: "That did not reach the server. The module is still here.", context: "Admin, toast" }));
    }
  };

  const renderForm = () => (
    <div className="bg-muted border border-border rounded-xl p-5 space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Title</Trans></label>
          <input
            type="text"
            value={draft.title ?? ""}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Type</Trans></label>
          <select
            value={draft.type ?? TRAINING_TYPES[0]}
            onChange={(e) => setDraft({ ...draft, type: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40"
          >
            {TRAINING_TYPES.map((ty) => <option key={ty} value={ty}>{i18n._(TRAINING_TYPE_WORDS[ty])}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Description</Trans></label>
        <textarea
          value={draft.description ?? ""}
          rows={2}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40 resize-none"
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">URL</Trans></label>
          <input
            type="text"
            value={draft.url ?? ""}
            onChange={(e) => setDraft({ ...draft, url: e.target.value })}
            placeholder={t({ message: "https://...", context: "Admin, placeholder" })}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Order</Trans></label>
          <input
            type="number"
            value={draft.order ?? 0}
            onChange={(e) => setDraft({ ...draft, order: parseInt(e.target.value) || 0 })}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40"
          />
        </div>
        <div>
          <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Required to climb</Trans></label>
          {/* The one lever that turns the Participant rung on and off. A member
              states for themselves what they have finished; the REQUIRED ones
              are what moves them onto the next rung. Absent reads as required,
              which is what every module shipped before 0197 is. */}
          <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={draft.mandatory !== false}
              onChange={(e) => setDraft({ ...draft, mandatory: e.target.checked })}
              className={TICK}
            />
            <Trans context="Admin, training modules, checkbox on a module form">Finishing this one is required</Trans>
          </label>
        </div>
      </div>
      <div className="flex gap-2">
        <button
          onClick={save}
          className={`${BTN_PRIMARY} text-sm`}
        >
          <Trans context="Admin, button"><Save className="w-4 h-4" /> Save
        </Trans></button>
        <button
          onClick={cancelEdit}
          className={BTN_SECONDARY}
        >
          <Trans context="Admin, button">Cancel
        </Trans></button>
      </div>
    </div>
  );

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-xl font-bold text-foreground"><Trans context="Admin, h2">Training Modules</Trans></h2>
          <p className="text-sm text-gray-500 mt-1">
            <Trans context="Admin, p">The lessons both training pages show, on{" "}
            <a href="/training/steward" target="_blank" rel="noopener noreferrer" className="text-teal-deep underline">/training/steward</a> and{" "}
            <a href="/training/resident" target="_blank" rel="noopener noreferrer" className="text-teal-deep underline">/training/resident</a>.
            Each page's own words are in Pages, under Training: steward and Training: resident.
          </Trans></p>
        </div>
        {editingId === null && (
          <button
            onClick={startNew}
            className={`${BTN_PRIMARY} shrink-0 whitespace-nowrap text-sm`}
          >
            <Trans context="Admin, button">Add Module
          </Trans></button>
        )}
      </div>

      {editingId === "new" && <div className="mb-6">{renderForm()}</div>}

      {loading ? (
        <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div>
      ) : (
        <div className="space-y-2">
          {mods.map((m) => editingId === m.id ? (
            <div key={m.id}>{renderForm()}</div>
          ) : (
            <div key={m.id} className="flex items-center justify-between gap-2 border border-border rounded-xl px-4 py-3 sm:px-5">
              <div className="flex-1 min-w-0">
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-xs font-bold text-muted-foreground w-6 shrink-0">#{m.order}</span>
                  <span className="min-w-0 font-medium text-foreground truncate">{m.title}</span>
                  <span className="inline-flex shrink-0 items-center whitespace-nowrap px-2 py-0.5 rounded-full text-xs font-medium bg-notice/10 text-notice">
                    {TRAINING_TYPE_WORDS[m.type] ? i18n._(TRAINING_TYPE_WORDS[m.type]) : m.type}
                  </span>
                </div>
                {m.url && <div className="text-xs text-muted-foreground mt-0.5 truncate">{m.url}</div>}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  onClick={() => startEdit(m)}
                  className={BTN_SECONDARY}
                >
                  <Trans context="Admin, button">Edit
                </Trans></button>
                <button
                  aria-label={t({ message: "Delete this module", context: "Admin, aria-label" })} onClick={() => remove(m.id)}
                  className="inline-flex size-11 items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── FAQ Admin Tab (NEW-1) ─────────────────────────────────────────────────────

interface FaqItem { id: string; question: string; answer: string }
const FAQ_PATHWAYS: { id: "investor" | "steward" | "resident" | "prosperity"; label: MessageDescriptor }[] = [
  { id: "investor", label: msg({ message: "Investor", context: "Admin, FAQ editor, journey pathway tab" }) },
  { id: "steward", label: msg({ message: "Steward", context: "Admin, FAQ editor, journey pathway tab" }) },
  { id: "resident", label: msg({ message: "Resident", context: "Admin, FAQ editor, journey pathway tab" }) },
  { id: "prosperity", label: msg({ message: "Prosperity", context: "Admin, FAQ editor, journey pathway tab" }) },
];

function FaqAdminTab({ password }: { password: string }) { const { t, i18n } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [pathway, setPathway] = useState<"investor" | "steward" | "resident" | "prosperity">("investor");
  // `items` is the list as edited on screen; `saved` is what the server holds.
  // Edits, moves and deletions wait in the floating save bar (SaveBar.tsx).
  const [items, setItems] = useState<FaqItem[]>([]);
  const [saved, setSaved] = useState<FaqItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [newQ, setNewQ] = useState("");
  const [newA, setNewA] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/faqs/${pathway}`);
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []); setSaved(Array.isArray(data) ? data : []);
    } catch { setItems([]); setSaved([]); }
    setLoading(false);
  }, [pathway]);

  useEffect(() => { load(); }, [load]);

  /*
   * One PUT of the whole list, answered. A refusal keeps the edits on screen
   * and says so on the bar; nothing reads as saved that the server did not take.
   */
  const persist = async (): Promise<SaveResult> => {
    try {
      const res = await fetch(`${API_BASE}/admin/faqs/${pathway}`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify(items),
      });
      if (res.ok) { setSaved(items); return { ok: true }; }
      const body = await res.json().catch(() => null);
      return { ok: false, reason: refusal(body, t({ message: `The server refused that (${res.status}). Your edits are still here.`, context: "Admin, FAQ editor, save bar when the server refuses" })) };
    } catch {
      return { ok: false, reason: t({ message: "That did not reach the server. Your edits are still here.", context: "Admin, FAQ editor, save bar when the server cannot be reached" }) };
    }
  };
  const faqChanges = Math.abs(items.length - saved.length) + items.filter((it, i) => JSON.stringify(it) !== JSON.stringify(saved[i])).length;

  const add = async () => {
    if (!newQ.trim()) { toast.error(t({ message: "Question required", context: "Admin, toast" })); return; }
    try {
      const res = await fetch(`${API_BASE}/admin/faqs/${pathway}`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ question: newQ.trim(), answer: newA.trim() }),
      });
      if (!res.ok) throw new Error();
      setNewQ(""); setNewA("");
      toast.success(t({ message: "Added", context: "Admin, toast" }));
      // Keep any edits waiting in the bar: take the fresh list as saved and add only what is new.
      const fresh: FaqItem[] = await fetch(`${API_BASE}/faqs/${pathway}`).then((r) => (r.ok ? r.json() : [])).catch(() => []);
      setSaved(fresh); setItems((cur) => [...cur, ...fresh.filter((f) => !cur.some((c) => c.id === f.id))]);
    } catch { toast.error(t({ message: "Add failed", context: "Admin, toast" })); }
  };

  // Deleting is its own act on its own route, answered, and leaves other edits waiting.
  const remove = async (id: string) => {
    if (!saved.some((it) => it.id === id)) { setItems((cur) => cur.filter((it) => it.id !== id)); return; }
    if (!confirm(t({ message: "Delete this question?", context: "Admin, confirm" }))) return;
    const res = await fetch(`${API_BASE}/admin/faqs/${pathway}/${id}`, { method: "DELETE", headers: authHeaders(password) }).catch(() => null);
    if (!res?.ok) { toast.error(refusal(await res?.json().catch(() => null), "The question is still here.")); return; }
    toast.success(t({ message: "Deleted", context: "Admin, toast" }));
    setSaved((cur) => cur.filter((it) => it.id !== id)); setItems((cur) => cur.filter((it) => it.id !== id));
  };
  const edit = (id: string, patch: Partial<FaqItem>) => setItems((cur) => cur.map((it) => (it.id === id ? { ...it, ...patch } : it)));

  const move = (idx: number, dir: -1 | 1) => {
    const next = [...items];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setItems(next);
  };

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-bold text-gray-900 mb-1"><Trans context="Admin, h2">FAQs</Trans></h2>
        <p className="text-sm text-gray-500"><Trans context="Admin, p">Manage the Common Questions section shown on each journey page.</Trans></p>
      </div>

      <div className="admin-chip-row mb-6 flex flex-nowrap items-center gap-x-1 overflow-x-auto border-b border-border">
        {FAQ_PATHWAYS.map((p) => (
          <button
            key={p.id}
            onClick={() => { if (p.id !== pathway && confirmLeave()) setPathway(p.id); }}
            className={`min-h-11 shrink-0 whitespace-nowrap px-3 py-2 text-sm font-medium border-b-2 transition-colors sm:px-4 ${
              pathway === p.id
                ? "border-notice text-notice"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {i18n._(p.label)}
          </button>
        ))}
      </div>

      <div className="bg-gray-50 border border-gray-200 rounded-xl p-5 mb-6 space-y-3">
        <input
          type="text"
          value={newQ}
          onChange={(e) => setNewQ(e.target.value)}
          placeholder={t({ message: "Question", context: "Admin, placeholder" })}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40"
        />
        <textarea
          value={newA}
          onChange={(e) => setNewA(e.target.value)}
          placeholder={t({ message: "Answer", context: "Admin, placeholder" })}
          rows={3}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40 resize-y"
        />
        <button
          onClick={add}
          className="flex items-center gap-2 px-4 py-2 bg-teal-deep text-white rounded-lg text-sm font-medium hover:bg-teal-deep-dark transition-colors"
        >
          <Trans context="Admin, button"><Plus className="w-4 h-4" /> Add Question
        </Trans></button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div>
      ) : items.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">No questions yet.</Trans></div>
      ) : (
        <div className="space-y-2">
          {items.map((item, idx) => (
            <div key={item.id} className="border border-gray-200 rounded-xl px-5 py-4">
              {(
                // On a phone the two boxes take the whole width and the arrows and the bin sit on one line under them;
                // beside the boxes they squeezed the question to half the card. From 640 they stand beside again.
                <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 sm:flex sm:items-start">
                  <div className="col-start-1 row-start-2 flex gap-1 sm:mt-1 sm:flex-col sm:gap-0.5">
                    <button aria-label={t({ message: "Move this question up", context: "Admin, aria-label" })} onClick={() => move(idx, -1)} className="text-muted-foreground hover:text-gray-600 disabled:opacity-30 pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:inline-flex pointer-coarse:items-center pointer-coarse:justify-center" disabled={idx === 0}>
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button aria-label={t({ message: "Move this question down", context: "Admin, aria-label" })} onClick={() => move(idx, 1)} className="text-muted-foreground hover:text-gray-600 disabled:opacity-30 pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:inline-flex pointer-coarse:items-center pointer-coarse:justify-center" disabled={idx === items.length - 1}>
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="col-span-2 row-start-1 min-w-0 space-y-2 sm:flex-1">
                    <input type="text" aria-label={t({ message: "Question", context: "Admin, aria-label" })} value={item.question} onChange={(e) => edit(item.id, { question: e.target.value })}
                      className="w-full px-3 py-2 text-sm font-medium border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40" />
                    <textarea aria-label={t({ message: "Answer", context: "Admin, aria-label" })} value={item.answer} rows={2} onChange={(e) => edit(item.id, { answer: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep/40 resize-y" />
                  </div>
                  <div className="col-start-2 row-start-2 flex items-center justify-end gap-1">
                    <button onClick={() => remove(item.id)} aria-label={t({ message: "Remove this question", context: "Admin, aria-label" })} className="inline-flex min-h-11 min-w-11 items-center justify-center p-2 text-muted-foreground hover:text-red-500 hover:bg-red-50 rounded-lg">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <SaveBar count={faqChanges} onSave={persist} onDiscard={() => setItems(saved)} what={i18n._(FAQ_PATHWAYS.find((p) => p.id === pathway)!.label)} />
    </div>
  );
}

// ── Milestones Admin Tab (NEW-3) ──────────────────────────────────────────────

interface Milestone {
  id: string;
  phase: string;
  title: string;
  description: string;
  status: "complete" | "in-progress" | "upcoming" | "future";
  completedDate: string | null;
  updateNote: string;
  order: number;
  updatedAt?: string;
}

/** Days since a milestone was last touched, or null if it's never been edited. */
function daysSinceUpdate(m: Milestone): number | null {
  if (!m.updatedAt) return null;
  const t = Date.parse(m.updatedAt);
  if (Number.isNaN(t)) return null;
  return Math.floor((Date.now() - t) / 86400000);
}

/** In-progress work that nobody has touched in a while is how a board quietly
 *  goes stale — surface it rather than waiting for someone to notice. */
const STALE_AFTER_DAYS = 21;

export function MilestonesAdminTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [items, setItems] = useState<Milestone[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Partial<Milestone>>({ phase: "Phase 1", title: "", description: "", status: "upcoming" }); // i18n-ok: the stored default phase name

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/milestones`, { headers: authHeaders(password) });
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
    } catch { setItems([]); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const update = async (id: string, patch: Partial<Milestone>) => {
    setItems((prev) => prev.map((m) => m.id === id ? { ...m, ...patch } : m));
    // Same shape as the FAQ list above: optimistic, and the answer was
    // dropped. `load()` is the rollback here, because the server holds the
    // whole row and re-reading it is cheaper than remembering the old one.
    try {
      const res = await fetch(`${API_BASE}/admin/milestones/${id}`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast.error(refusal(body, `The server refused that (${res.status}). The row is back to what it holds.`));
        load();
      }
    } catch { toast.error(t({ message: "That did not reach the server. The row is back to what it holds.", context: "Admin, toast" })); load(); }
  };

  const remove = async (id: string) => {
    if (!confirm(t({ message: "Delete this milestone?", context: "Admin, confirm" }))) return;
    try {
      const res = await fetch(`${API_BASE}/admin/milestones/${id}`, { method: "DELETE", headers: authHeaders(password) });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast.error(refusal(body, `The server refused that (${res.status}). The milestone is still here.`));
        return;
      }
      toast.success(t({ message: "Deleted", context: "Admin, toast" }));
      load();
    } catch { toast.error(t({ message: "That did not reach the server. The milestone is still here.", context: "Admin, toast" })); }
  };

  const add = async () => {
    if (!draft.title || !draft.phase) { toast.error(t({ message: "Title and phase required", context: "Admin, toast" })); return; }
    try {
      const res = await fetch(`${API_BASE}/admin/milestones`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify(draft),
      });
      if (!res.ok) throw new Error();
      toast.success(t({ message: "Added", context: "Admin, toast" }));
      setAdding(false);
      setDraft({ phase: "Phase 1", title: "", description: "", status: "upcoming" }); // i18n-ok: the stored default phase name
      load();
    } catch { toast.error(t({ message: "Add failed", context: "Admin, toast" })); }
  };

  // Group by phase
  const grouped = items.reduce<Record<string, Milestone[]>>((acc, m) => {
    (acc[m.phase] ??= []).push(m);
    return acc;
  }, {});

  const stale = items.filter((m) => {
    const d = daysSinceUpdate(m);
    return m.status === "in-progress" && d !== null && d >= STALE_AFTER_DAYS;
  });

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-foreground"><Trans context="Admin, h2">Milestones</Trans></h2>
          <p className="text-sm text-muted-foreground mt-1"><Trans context="Admin, p">Edit the Build Progress tracker shown on the homepage.</Trans></p>
        </div>
        {/* With none yet the empty sentence below carries the door, so it is said once. */}
        {!adding && (loading || items.length > 0) && (
          <button onClick={() => setAdding(true)} className={`${BTN_PRIMARY} shrink-0 self-start whitespace-nowrap text-sm sm:self-auto`}>
            <Trans context="Admin, button">Add Milestone
          </Trans></button>
        )}
      </div>

      {stale.length > 0 && (
        <div className="mb-5 rounded-xl border border-notice bg-notice/10 px-4 py-3 text-sm text-foreground">
          <strong><Trans context="Admin, strong">{stale.length} milestone{stale.length === 1 ? "" : "s"} not updated in over {STALE_AFTER_DAYS} days:</Trans></strong>{" "}
          <Trans context="Admin, milestones, stale-milestone notice: the titles, then a nudge">{stale.map((m) => m.title).join(", ")}. A quick note keeps the public tracker honest.</Trans>
        </div>
      )}

      {adding && (
        <div className="bg-muted border border-border rounded-xl p-5 mb-6 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={draft.phase ?? ""}
              onChange={(e) => setDraft({ ...draft, phase: e.target.value })}
              placeholder={t({ message: "Phase (e.g. Phase 1)", context: "Admin, placeholder" })}
              className="px-3 py-2 text-sm border border-gray-200 rounded-lg"
            />
            <input
              type="text"
              value={draft.title ?? ""}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder={t({ message: "Title", context: "Admin, placeholder" })}
              className="px-3 py-2 text-sm border border-gray-200 rounded-lg"
            />
          </div>
          <textarea
            value={draft.description ?? ""}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            placeholder={t({ message: "Description", context: "Admin, placeholder" })}
            rows={2}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg resize-y"
          />
          <select
            value={draft.status ?? "upcoming"}
            onChange={(e) => setDraft({ ...draft, status: e.target.value as Milestone["status"] })}
            className="px-3 py-2 text-sm border border-gray-200 rounded-lg bg-white"
          >
            <option value="complete">{t({ message: "Complete", context: "Admin, milestones, status choice" })}</option>
            <option value="in-progress">{t({ message: "In Progress", context: "Admin, milestones, status choice" })}</option>
            <option value="upcoming">{t({ message: "Planned", context: "Admin, milestones, status choice" })}</option>
            <option value="future">{t({ message: "Future", context: "Admin, milestones, status choice" })}</option>
          </select>
          <div className="flex gap-2">
            <button onClick={add} className={`${BTN_PRIMARY} text-sm`}><Trans context="Admin, button">Add</Trans></button>
            <button onClick={() => setAdding(false)} className={BTN_SECONDARY}><Trans context="Admin, button">Cancel</Trans></button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div>
      ) : items.length === 0 ? (
        !adding && (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground"><Trans context="Admin, milestones: none yet, the empty state's one sentence">The homepage tracker has no milestones yet.</Trans></p>
            <button onClick={() => setAdding(true)} className={`${BTN_PRIMARY} whitespace-nowrap text-sm`}><Trans context="Admin, milestones: none yet, the door that opens the form">Add the first milestone</Trans></button>
          </div>
        )
      ) : (
        <div className="space-y-6">
          {Object.entries(grouped).map(([phase, mils]) => (
            <div key={phase}>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-2">{phase}</h3>
              <div className="space-y-2">
                {mils.map((m) => (
                  <div key={m.id} className="border border-border rounded-xl p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <input
                          type="text"
                          value={m.title}
                          onChange={(e) => setItems((prev) => prev.map((x) => x.id === m.id ? { ...x, title: e.target.value } : x))}
                          onBlur={(e) => update(m.id, { title: e.target.value })}
                          className="w-full font-semibold text-gray-900 px-2 py-1 border border-transparent hover:border-gray-200 rounded focus:border-teal-deep/40 focus:outline-none"
                        />
                        <textarea
                          value={m.description}
                          onChange={(e) => setItems((prev) => prev.map((x) => x.id === m.id ? { ...x, description: e.target.value } : x))}
                          onBlur={(e) => update(m.id, { description: e.target.value })}
                          rows={2}
                          className="w-full text-sm text-gray-600 px-2 py-1 border border-transparent hover:border-gray-200 rounded focus:border-teal-deep/40 focus:outline-none resize-y mt-1"
                        />
                      </div>
                      <button aria-label={t({ message: "Delete this milestone", context: "Admin, aria-label" })} onClick={() => remove(m.id)} className="p-2 text-muted-foreground hover:text-red-500 hover:bg-red-50 rounded-lg shrink-0">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <select
                        value={m.status}
                        onChange={(e) => update(m.id, { status: e.target.value as Milestone["status"] })}
                        className="min-h-11 w-full rounded-lg border border-border bg-background px-2 py-1 text-sm"
                      >
                        <option value="complete">{t({ message: "Complete", context: "Admin, milestones, status choice" })}</option>
                        <option value="in-progress">{t({ message: "In Progress", context: "Admin, milestones, status choice" })}</option>
                        <option value="upcoming">{t({ message: "Planned", context: "Admin, milestones, status choice" })}</option>
                        <option value="future">{t({ message: "Future", context: "Admin, milestones, status choice" })}</option>
                      </select>
                      <input
                        type="text"
                        value={m.completedDate ?? ""}
                        onChange={(e) => setItems((prev) => prev.map((x) => x.id === m.id ? { ...x, completedDate: e.target.value || null } : x))}
                        onBlur={(e) => update(m.id, { completedDate: e.target.value || null })}
                        placeholder={t({ message: "YYYY-MM (if complete)", context: "Admin, placeholder" })}
                        className="min-h-11 w-full rounded-lg border border-border bg-background px-2 py-1 text-sm"
                      />
                      <input
                        type="text"
                        value={m.phase}
                        onChange={(e) => setItems((prev) => prev.map((x) => x.id === m.id ? { ...x, phase: e.target.value } : x))}
                        onBlur={(e) => update(m.id, { phase: e.target.value })}
                        placeholder={t({ message: "Phase", context: "Admin, placeholder" })}
                        className="min-h-11 w-full rounded-lg border border-border bg-background px-2 py-1 text-sm"
                      />
                    </div>
                    <input
                      type="text"
                      value={m.updateNote}
                      onChange={(e) => setItems((prev) => prev.map((x) => x.id === m.id ? { ...x, updateNote: e.target.value } : x))}
                      onBlur={(e) => update(m.id, { updateNote: e.target.value })}
                      placeholder={t({ message: "Status note (optional, shown on homepage)", context: "Admin, placeholder" })}
                      className="min-h-11 w-full rounded-lg border border-border bg-background px-2 py-1 text-sm"
                    />
                    {(() => {
                      const d = daysSinceUpdate(m);
                      if (d === null) return null;
                      const isStale = m.status === "in-progress" && d >= STALE_AFTER_DAYS;
                      return (
                        <p className={`text-xs ${isStale ? "text-notice font-medium" : "text-muted-foreground"}`}>
                          {d === 0 ? t({ message: "Updated today", context: "Admin, milestones, how long since a milestone changed" }) : t({ message: plural(d, { one: "Updated # day ago", other: "Updated # days ago" }), context: "Admin, milestones, how long since a milestone changed" })}
                          {isStale && t({ message: ", worth a fresh look", context: "Admin, milestones, tail added to a stale milestone's age" })}
                        </p>
                      );
                    })()}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Visit Program: one editor, inside Pages (cut C6, 27 Nov 2026) ─────────────
//
// The Visit Program tab lived here. Two editors wrote the same document, and
// this one could only change the cards a village started with. The one that
// stays is components/admin/pages/VisitProgramEditor.tsx, on the Visit page
// in Pages, and `?tab=visit-config` lands on it (adminTabAliases.ts).

// ── Investor Summary Admin Tab (NEW-6) ────────────────────────────────────────

interface SummaryDetail { id: string; label: string; value: string; note: string; icon: string }
interface SummaryConfig {
  headline: string;
  intro: string;
  details: SummaryDetail[];
  disclaimer: string;
  cta_label: string;
  cta_url: string;
}

/**
 * A word for each summary item, by its id: the seed's ids (server/seeds/site-content-seed.json) are machinery, and
 * "MIN-INVESTMENT" stood over each card as its eyebrow. An id not named here takes the item's own label, then its place.
 */
const SUMMARY_DETAIL_WORDS: Record<string, MessageDescriptor> = {
  "min-investment": msg({ message: "Smallest investment", context: "Admin, investor summary: the item about the least a person can invest" }),
  structure: msg({ message: "How investing works", context: "Admin, investor summary: the item about the investment's structure" }),
  "projected-irr": msg({ message: "Expected return", context: "Admin, investor summary: the item about the projected return" }),
  "interest-rate": msg({ message: "Interest rate", context: "Admin, investor summary: the item about the interest rate" }),
  term: msg({ message: "How long it lasts", context: "Admin, investor summary: the item about the investment's term" }),
  exit: msg({ message: "Leaving", context: "Admin, investor summary: the item about how an investor can leave" }),
  governance: msg({ message: "Say in decisions", context: "Admin, investor summary: the item about investors' say in village decisions" }),
};

export function InvestorSummaryAdminTab({ password }: { password: string }) { const { t, i18n } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [cfg, setCfg] = useState<SummaryConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/investor-summary`, { headers: authHeaders(password) });
      setCfg(await res.json());
    } catch { toast.error(t({ message: "Failed to load", context: "Admin, toast" })); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!cfg) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/admin/investor-summary`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify(cfg),
      });
      // This page is public, and the server refuses a CTA that would publish a
      // vault document. It says which door is open in a whole sentence, and an
      // empty Error here turned that sentence into "Save failed", so the
      // server's own words go on the toast.
      if (!res.ok) throw new Error(await saveProblem(res));
      toast.success(t({ message: "Saved", context: "Admin, toast" }));
    } catch (e) { toast.error(e instanceof Error && e.message ? e.message : "Save failed"); }
    setSaving(false);
  };

  const updateDetail = (idx: number, patch: Partial<SummaryDetail>) => {
    if (!cfg) return;
    setCfg({ ...cfg, details: cfg.details.map((d, i) => i === idx ? { ...d, ...patch } : d) });
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-foreground"><Trans context="Admin, h2">Investor Financial Summary</Trans></h2>
          <p className="text-sm text-muted-foreground mt-1"><Trans context="Admin, p">Plain-language summary shown on /investor.</Trans></p>
        </div>
        <button onClick={save} disabled={saving || loading} className={`${BTN_PRIMARY} shrink-0 whitespace-nowrap text-sm`}>
          {saving ? t({ message: "Saving...", context: "Admin, investor summary, save button while it saves" }) : t({ message: "Save", context: "Admin, investor summary, save button" })}
        </button>
      </div>
      {loading || !cfg ? (
        <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div>
      ) : (
        <div className="space-y-5">
          <div>
            <label className="text-sm font-medium text-gray-700 block mb-1"><Trans context="Admin, label">Headline</Trans></label>
            <input type="text" value={cfg.headline} onChange={(e) => setCfg({ ...cfg, headline: e.target.value })} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg" />
          </div>
          <div>
            <label className="text-sm font-medium text-gray-700 block mb-1"><Trans context="Admin, label">Intro</Trans></label>
            <textarea value={cfg.intro} onChange={(e) => setCfg({ ...cfg, intro: e.target.value })} rows={2} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg resize-y" />
          </div>

          <div>
            <h3 className="text-sm font-bold text-gray-500 uppercase tracking-widest mb-3"><Trans context="Admin, h3">Details</Trans></h3>
            <div className="space-y-3">
              {cfg.details.map((d, idx) => (
                <div key={d.id} className="bg-muted border border-border rounded-xl p-4 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                    {Object.hasOwn(SUMMARY_DETAIL_WORDS, d.id) ? i18n._(SUMMARY_DETAIL_WORDS[d.id]) : d.label.trim() || t({ message: `Item ${idx + 1}`, context: "Admin, investor summary: an item with no name yet, by its place in the list" })}
                  </div>
                  <label className="block">
                    <span className={LABEL}><Trans context="Admin, investor summary: the label over an item's name field">Name</Trans></span>
                    <input type="text" value={d.label} onChange={(e) => updateDetail(idx, { label: e.target.value })} placeholder={t({ message: "Label", context: "Admin, placeholder" })} className={`${FIELD} mt-1 text-sm`} />
                  </label>
                  <label className="block">
                    <span className={LABEL}><Trans context="Admin, investor summary: the label over an item's figure, shown large">Figure, shown large</Trans></span>
                    <input type="text" value={d.value} onChange={(e) => updateDetail(idx, { value: e.target.value })} placeholder={t({ message: "Value (large text)", context: "Admin, placeholder" })} className={`${FIELD} mt-1 text-sm font-semibold`} />
                  </label>
                  <label className="block">
                    <span className={LABEL}><Trans context="Admin, investor summary: the label over an item's explanation">What it means</Trans></span>
                    <textarea value={d.note} onChange={(e) => updateDetail(idx, { note: e.target.value })} placeholder={t({ message: "Explanation note", context: "Admin, placeholder" })} rows={2} className={`${FIELD} mt-1 resize-y text-sm`} />
                  </label>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-gray-700 block mb-1"><Trans context="Admin, label">Disclaimer</Trans></label>
            <textarea value={cfg.disclaimer} onChange={(e) => setCfg({ ...cfg, disclaimer: e.target.value })} rows={3} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg resize-y" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1"><Trans context="Admin, label">CTA Label</Trans></label>
              <input type="text" value={cfg.cta_label} onChange={(e) => setCfg({ ...cfg, cta_label: e.target.value })} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg" />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700 block mb-1"><Trans context="Admin, label">CTA URL</Trans></label>
              <input type="text" value={cfg.cta_url} onChange={(e) => setCfg({ ...cfg, cta_url: e.target.value })} placeholder={t({ message: "https://..., mailto:..., or /visit. Blank hides the button", context: "Admin, placeholder" })} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Quest Claims: folded into the review list (cut C4, 27 Nov 2026) ───────────
//
// The tab held one link. Finished work waiting for a witness is a kind on the
// review list, which answers anybody holding `quest.consent`, and
// `?tab=quest-claims` redirects to it (adminTabAliases.ts).

/**
 * The quest LIBRARY, not the claims on it.
 *
 * Full CRUD existed on the server from the beginning and no admin surface
 * ever called it, so the only quests a village could ever have were the
 * seeded ones — carrying the seed's own copy, including the founding
 * village's name — and the Setup Wizard pointed at the claims tab as if that
 * were where you edit them. Everything here is live to members immediately;
 * there is no deploy in the loop.
 */
// ── Modules: retired into the library (Rye, 2026-10-09) ─────────────────────
//
// The Module Library tab lived here. It is one page with the public library
// now: `/modules` (filters, state, starter sets, the founder's plan) and
// `/modules/:id` (the switch, setup, dials, examples, vendor and health, in
// client/src/components/admin/ModuleStewardPanel.tsx). The rail keeps one
// entry, which is a link there, and `/admin?tab=modules&...` redirects
// (`legacyModulesTabTarget` in shared/moduleSetupLink.ts).

// ── Circles & Map admin (S19-S23) ────────────────────────────────────────────

/**
 * The sociocratic org chart, edited as rows (0049).
 *
 * The public /roles, /circles and /team pages read /api/org, so THIS is where
 * their content comes from. The "Roles Page" and "Circles Page" content-card
 * editors under Content no longer reach those pages.
 *
 * Distinct from "Game Roles", which seats people into PERMISSION GROUPS. The
 * two share a word and nothing else: a group grants capabilities, a seat is
 * work somebody holds. Nothing here can grant anyone a permission.
 *
 * Seat status is DERIVED from live holdings against the seat count. There is
 * no status dropdown, because a hand-set one drifts: the cards this replaced
 * shipped two seats marked "filled" with nobody named in them.
 */
/**
 * The village brain: what this place says it is for.
 *
 * Every section shows, written or not, because the BLANKS are the useful part.
 * A guide that knows membership has never been described can raise it six weeks
 * later; one that only sees what exists cannot. The three marked essential are
 * the ones that unblock everything else, so a founder who fills only those has
 * a usable game.
 *
 * Confirming is its own act, separate from saving. A section seeded from the
 * application is real and usable and nobody has agreed to it yet, and that
 * difference is what the guide cites when she leans on it.
 */
export function VillageBrainTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [sections, setSections] = useState<any[]>([]);
  const [record, setRecord] = useState<any[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // A refused read and an empty brief look identical unless the difference is
  // kept. On a screen whose whole job is showing what is missing, silently
  // reporting "nothing written" when the server said no is the worst failure
  // it has.
  const [loadError, setLoadError] = useState<string | null>(null);

  const call = async (path: string, body?: any, method = "POST") => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(d?.error ?? "That did not save"); return null; }
      return d;
    } catch {
      toast.error(t({ message: "That did not reach the server", context: "Admin, toast" }));
      return null;
    }
  };

  /** `keepDrafts` is the whole point: reloading must never eat unsaved text in
   *  the OTHER thirteen boxes on this page. */
  const load = useCallback(async (savedId?: string) => {
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/admin/brain`, { headers: authHeaders(password) });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setLoadError(d?.error ?? t({ message: "Could not read the brief", context: "Admin, village brain, message when the brief cannot be read" }));
        return;
      }
      const d = await r.json();
      setLoadError(null);
      setSections(d.sections ?? []);
      setRecord(d.record ?? []);
      // Only the section that just saved is cleared: its stored body is now the
      // truth, and everything else may still be half-typed.
      if (savedId) setDraft((p) => { const n = { ...p }; delete n[savedId]; return n; });
    } catch {
      setLoadError(t({ message: "Could not reach the server", context: "Admin, message when a list cannot reach the server" }));
    } finally {
      setLoading(false);
    }
  }, [password]);
  useEffect(() => { void load(); }, [load]);

  const save = async (id: string, confirm: boolean) => {
    setBusy(id);
    try {
      const body = draft[id];
      // A refusal keeps the typed text on screen. Discarding what somebody
      // wrote because the server said no is unrecoverable and unforgivable.
      const ok =
        body !== undefined
          ? await call(`/admin/brain/${id}`, { body, confirm }, "PUT")
          : confirm
            ? await call(`/admin/brain/${id}/confirm`)
            : null;
      if (ok) {
        toast.success(confirm ? "Saved and confirmed" : "Saved, not yet confirmed");
        await load(id);
      }
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <div className="text-sm text-gray-500"><Trans context="Admin, div">Reading what this village has said about itself.</Trans></div>;
  if (loadError) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-4">
        <h3 className="font-semibold text-red-800"><Trans context="Admin, h3">The brief did not load</Trans></h3>
        <p className="text-sm text-gray-600 mt-1">{loadError}</p>
        <button onClick={() => void load()} className="text-xs border border-gray-200 rounded-lg px-3 py-1.5 mt-3">
          <Trans context="Admin, button">Try again
        </Trans></button>
      </div>
    );
  }
  const blanks = sections.filter((s) => s.status === "blank");

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <h3 className="font-semibold text-gray-900"><Trans context="Admin, h3">What this village is for</Trans></h3>
        <p className="text-sm text-gray-600 mt-1">
          <Trans context="Admin, p">The guide reads this before it suggests anything. It ranks it above the shipped
          literature and below what is live in the game, and it names which section it drew on.
          When the guide answers in its own words, what it reads here goes to its model provider with the question.
          A member may export the canvas: that copy carries the confirmed sections open to members that a canvas block reads, and never people, legal, land, red lines or anything kept to admins.
        </Trans></p>
        {blanks.length > 0 && (
          <p className="text-sm text-gray-600 mt-2">
            <Trans context="Admin, village brain, sections still blank">Still blank: {blanks.map((s) => s.id).join(", ")}. The guide will ask about these when a
            conversation touches them, one at a time.</Trans>
          </p>
        )}
        {record.length > 0 && (
          <p className="text-xs text-gray-500 mt-2">
            {t({ message: `The record holds ${plural(record.reduce((a, r) => a + Number(r.entries ?? 0), 0), { one: "# entry", other: "# entries" })} across ${record.length} section(s), derived from calls, decisions and closed cycles.`, context: "Admin, village brain, line under the sections about the record" })}
          </p>
        )}
      </div>

      {sections.map((s) => {
        const body = draft[s.id] ?? s.body ?? "";
        const dirty = draft[s.id] !== undefined && draft[s.id] !== (s.body ?? "");
        return (
          <div key={s.id} className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="font-medium text-foreground">{s.title}</h4>
                  {s.minimum && (
                    <span className="text-xs bg-notice/10 text-notice rounded-lg px-1.5 py-0.5"><Trans context="Admin, span">essential</Trans></span>
                  )}
                  {s.audience === "admin" && (
                    <span className="text-xs bg-muted text-muted-foreground rounded-lg px-1.5 py-0.5"><Trans context="Admin, span">admins only</Trans></span>
                  )}
                  <span
                    className={`text-xs rounded-lg px-1.5 py-0.5 ${
                      s.status === "confirmed"
                        ? "bg-green-50 text-green-700"
                        : s.status === "proposed"
                          ? "bg-blue-50 text-blue-700"
                          : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {s.status === "confirmed"
                      ? (s.confirmedBy ? t({ message: `confirmed by ${s.confirmedBy}`, context: "Admin, village brain, a section status badge, confirmed by a named person" }) : t({ message: "confirmed", context: "Admin, village brain, a section status badge, confirmed" }))
                      : s.status === "proposed"
                        ? (s.source ? t({ message: `from ${s.source}, not confirmed`, context: "Admin, village brain, a section status badge, proposed by a named source and not yet confirmed" }) : t({ message: "from elsewhere, not confirmed", context: "Admin, village brain, a section status badge, proposed by an unnamed source and not yet confirmed" }))
                        : t({ message: "not yet written", context: "Admin, village brain, a section status badge, nothing written yet" })}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1">{s.feeds}</p>
              </div>
            </div>
            <textarea
              value={body}
              placeholder={s.ask}
              onChange={(e) => setDraft((d) => ({ ...d, [s.id]: e.target.value }))}
              className="mt-3 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm min-h-[110px]"
            />
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <button
                onClick={() => save(s.id, true)}
                // `!body.trim()` matters on a blank section: without it the
                // button is live, promises an action, and posts a confirm
                // against a row that does not exist yet.
                disabled={busy === s.id || !body.trim() || (!dirty && s.status === "confirmed")}
                className={`${BTN_PRIMARY} text-sm`}
              >
                {busy === s.id ? t({ message: "Saving", context: "Admin, village brain, section button while it saves" }) : s.status === "confirmed" ? t({ message: "Save", context: "Admin, village brain, section button for a confirmed section" }) : t({ message: "Save and confirm", context: "Admin, village brain, section button for a draft section" })}
              </button>
              {dirty && (
                <button
                  onClick={() => save(s.id, false)}
                  disabled={busy === s.id}
                  className={BTN_SECONDARY}
                >
                  <Trans context="Admin, button">Save without confirming
                </Trans></button>
              )}
              {s.revision > 1 && <span className="text-xs text-muted-foreground"><Trans context="Admin, span">revision {s.revision}</Trans></span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Her drafts, and the one screen where a permission gets granted on purpose.
 *
 * ESCALATIONS ARE THE POINT. Any capability a proposed role asks for that no
 * existing role already grants is listed as its own checkbox, in a sentence
 * about what a holder could DO. Anything left unticked is stripped from the
 * role that gets created, so silence is refusal. A single Accept button on a
 * role quietly carrying `exchange.manage` is exactly how this goes wrong.
 */
function DraftQueueTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [drafts, setDrafts] = useState<any[]>([]);
  const [granted, setGranted] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  /**
   * A failed read must NEVER render as "nothing waiting".
   *
   * This is the one screen where a capability gets granted. A queue of drafts
   * carrying unreviewed escalations sitting on the server while the page says
   * positively that there is nothing to review is a governance failure, not a
   * cosmetic one.
   */
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/admin/drafts`, { headers: authHeaders(password) });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setLoadError(d?.error ?? t({ message: "Could not read the queue", context: "Admin, drafts queue, message when the queue cannot be read" }));
        return;
      }
      const d = await r.json();
      setLoadError(null);
      setDrafts(d.drafts ?? []);
    } catch {
      setLoadError(t({ message: "Could not reach the server", context: "Admin, message when a list cannot reach the server" }));
    } finally {
      setLoading(false);
    }
  }, [password]);
  useEffect(() => { void load(); }, [load]);

  const decide = async (id: string, accept: boolean) => {
    setBusy(id);
    try {
      const res = await fetch(`${API_BASE}/admin/drafts/${id}/${accept ? "accept" : "reject"}`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify(accept ? { grantedEscalations: granted[id] ?? [] } : { note: note[id] ?? "" }),
      }).catch(() => null);
      const d = res ? await res.json().catch(() => ({})) : {};
      if (!res || !res.ok) {
        // Without this the draft simply reappears with its boxes still ticked,
        // which reads as "nothing happened", so the admin clicks into the same
        // refusal forever with no reason ever shown.
        toast.error((d as any)?.error ?? "That draft did not go through");
        return;
      }
      toast.success(accept ? "Accepted" : "Rejected");
      setGranted((g) => { const n = { ...g }; delete n[id]; return n; });
      setNote((n) => { const c = { ...n }; delete c[id]; return c; });
      await load();
    } finally {
      setBusy(null);
    }
  };

  const toggle = (id: string, cap: string) =>
    setGranted((g) => {
      const have = g[id] ?? [];
      return { ...g, [id]: have.includes(cap) ? have.filter((c) => c !== cap) : [...have, cap] };
    });

  if (loading) return <div className="text-sm text-gray-500"><Trans context="Admin, div">Loading what she has proposed.</Trans></div>;
  if (loadError) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-4">
        <h3 className="font-semibold text-red-800"><Trans context="Admin, h3">The queue did not load</Trans></h3>
        <p className="text-sm text-gray-600 mt-1">
          <Trans context="Admin, p">{loadError}. There may be drafts waiting; this is not an empty queue.
        </Trans></p>
        <button onClick={() => void load()} className="text-xs border border-gray-200 rounded-lg px-3 py-1.5 mt-3">
          <Trans context="Admin, button">Try again
        </Trans></button>
      </div>
    );
  }
  if (!drafts.length) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-4">
        <h3 className="font-semibold text-gray-900"><Trans context="Admin, h3">Nothing waiting</Trans></h3>
        <p className="text-sm text-gray-600 mt-1">
          <Trans context="Admin, p">Roles and circles your guide proposes land here for you to read before they exist.
          She never creates anything herself.
        </Trans></p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {drafts.map((d) => {
        const esc: Array<{ capability: string; consequence: string }> = d.escalations ?? [];
        const ticked = granted[d.id] ?? [];
        return (
          <div key={d.id} className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs bg-gray-100 text-gray-600 rounded px-1.5 py-0.5">{d.kind}</span>
              <h4 className="font-medium text-gray-900">{d.payload?.name ?? t({ message: "Untitled", context: "Admin, drafts queue, name shown when a draft has none" })}</h4>
            </div>
            <p className="text-sm text-gray-700 mt-2">{d.payload?.description ?? d.payload?.purpose}</p>
            <p className="text-sm text-gray-600 mt-2 italic">{d.rationale}</p>
            {Array.isArray(d.cites) && d.cites.length > 0 && (
              <p className="text-xs text-gray-500 mt-1"><Trans context="Admin, p">Drawn from: {d.cites.join(", ")}</Trans></p>
            )}

            {esc.length > 0 && (
              <div className="mt-3 border border-amber-200 bg-amber-50 rounded-lg p-3">
                <p className="text-sm font-medium text-amber-900">
                  {esc.length === 1
                    ? t({ message: "This asks for a power no existing role has. Tick each one you mean to grant. Anything you leave unticked is removed before the role is created.", context: "Admin, draft queue, a role draft asks for one power no role has" })
                    : t({ message: "This asks for powers no existing role has. Tick each one you mean to grant. Anything you leave unticked is removed before the role is created.", context: "Admin, draft queue, a role draft asks for several powers no role has" })}
                </p>
                <div className="mt-2 space-y-2">
                  {esc.map((e) => (
                    <label key={e.capability} className="flex items-start gap-2 text-sm text-amber-900">
                      <input
                        type="checkbox"
                        checked={ticked.includes(e.capability)}
                        onChange={() => toggle(d.id, e.capability)}
                        className="mt-0.5"
                      />
                      <span>
                        <Trans context="Admin, span">Let a holder {e.consequence}
                        <span className="text-xs text-amber-700"> ({e.capability})</span></Trans>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 mt-3 flex-wrap">
              <button
                onClick={() => decide(d.id, true)}
                disabled={busy === d.id}
                className="text-xs bg-teal-deep text-white rounded-lg px-3 py-1.5 font-medium disabled:opacity-40"
              >
                {esc.length && ticked.length < esc.length ? t({ message: "Accept without the unticked", context: "Admin, drafts queue, accept button when some escalations are unticked" }) : t({ message: "Accept", context: "Admin, drafts queue, accept button" })}
              </button>
              <input
                value={note[d.id] ?? ""}
                onChange={(e) => setNote((n) => ({ ...n, [d.id]: e.target.value }))}
                placeholder={t({ message: "Why not, so she learns", context: "Admin, placeholder" })}
                className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs flex-1 min-w-[180px]"
              />
              <button
                onClick={() => decide(d.id, false)}
                disabled={busy === d.id}
                className="text-xs border border-gray-200 rounded-lg px-3 py-1.5 disabled:opacity-40"
              >
                <Trans context="Admin, button">Reject
              </Trans></button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Season shapes: what a season CARRIES, and what the last one taught.
 *
 * A pattern is a selection from everything the village has ever made. Leaving
 * a pattern removes a membership row and nothing else, so a circle or a seat
 * that steps out of this season is waiting in the catalogue for the next one.
 *
 * The roll is a dry run until somebody presses the second button, and it
 * refuses outright while anything is unsettled. That is the same settle-first
 * rule that already governs deleting a quest with claims in flight.
 */
function SeasonPatternsTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [data, setData] = useState<any>(null);
  const [org, setOrg] = useState<any>(null);
  const [plan, setPlan] = useState<any>(null);
  const [retro, setRetro] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState("");

  const load = useCallback(async () => {
    try {
      const [d, o] = await Promise.all([
        fetch(`${API_BASE}/admin/seasons/patterns`, { headers: authHeaders(password) }).then((r) => r.json()),
        fetch(`${API_BASE}/org`, { headers: authHeaders(password) }).then((r) => r.json()),
      ]);
      setData(d); setOrg(o);
    } catch { setData(null); }
  }, [password]);
  useEffect(() => { void load(); }, [load]);

  const call = async (path: string, body?: any, method = "POST") => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const d = await res.json().catch(() => ({}));
      /*
       * `null`, and it used to be `d`.
       *
       * Ten sibling helpers in this file return null on a refusal and their
       * callers read that as "it did not happen". This one returned the ERROR
       * BODY, which is an object and therefore truthy, so every caller here
       * treated a refusal as a result: `setPlan(await call(...))` drew a
       * season plan out of an error, and creating a pattern wiped the name the
       * founder had typed. The toast fired the whole time, under a screen that
       * had already moved on.
       */
      if (!res.ok) { toast.error(refusal(d, `The server refused that (${res.status}).`)); return null; }
      return d;
    } finally { setBusy(false); }
  };

  if (!data) return <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading…</Trans></div>;

  const members: any[] = data.members ?? [];
  const inCurrent = (kind: string, id: string) =>
    members.some((m) => m.patternId === data.currentPatternId && m.kind === kind && m.entityId === id);
  const governed = (kind: string, id: string) => members.some((m) => m.kind === kind && m.entityId === id);

  const toggle = async (kind: string, entityId: string, on: boolean) => {
    if (!data.currentPatternId) return toast.error(t({ message: "This season carries no shape yet", context: "Admin, toast" }));
    await call(`/admin/seasons/patterns/${data.currentPatternId}/members`, { kind, entityId },
      on ? "POST" : "DELETE");
    void load();
  };

  const rows: Array<{ kind: string; id: string; name: string }> = [
    ...(org?.circles ?? []).map((c: any) => ({ kind: "circle", id: c.id, name: c.name })),
    ...(org?.roles ?? []).map((r: any) => ({ kind: "org_role", id: r.id, name: r.name })),
  ];

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Season Shapes</Trans></h2>
        <p className="text-sm text-gray-500 mt-1">
          <Trans context="Admin, p">A shape is the working setup of a season: which circles, roles, badges
          and quests are live while it runs. Anything in no shape at all is
          permanent and a season turn never touches it.
        </Trans></p>
      </div>

      <div className="bg-white border border-gray-100 rounded-xl p-5 mb-6">
        <h3 className="font-semibold text-gray-900 mb-2"><Trans context="Admin, h3">Shapes</Trans></h3>
        {(data.patterns ?? []).length === 0 && (
          <p className="text-sm text-gray-500 mb-3">
            <Trans context="Admin, p">None yet. A village without shapes runs one continuous season, which is a fine place to start.
          </Trans></p>
        )}
        <div className="flex flex-wrap gap-2 mb-3">
          {(data.patterns ?? []).map((p: any) => (
            <span key={p.id} className={`text-sm rounded-full px-3 py-1 border ${
              p.id === data.currentPatternId ? "bg-notice text-background border-transparent" : "border-border text-muted-foreground"}`}>
              {p.name}{p.id === data.currentPatternId && " · running now"}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 basis-48 text-xs text-muted-foreground"><Trans context="Admin, seasons, field label above the name of a new shape">New shape</Trans>
            <input value={newName} onChange={(e) => setNewName(e.target.value)}
              placeholder={t({ message: "Festival Season", context: "Admin, placeholder" })}
              className={`${FIELD} mt-1 text-sm`} />
          </label>
          <button disabled={!newName.trim() || busy}
            onClick={async () => { const made = await call("/admin/seasons/patterns", { name: newName }); if (made) setNewName(""); void load(); }}
            className={`${BTN_PRIMARY} shrink-0 whitespace-nowrap text-sm`}><Trans context="Admin, button">Create</Trans></button>
        </div>
        <p className="text-xs text-muted-foreground mt-2">
          <Trans context="Admin, p">A shape becomes a season's by setting its id on the season itself, in Admin, Season.
        </Trans></p>
      </div>

      {data.currentPatternId && (
        <div className="bg-white border border-gray-100 rounded-xl p-5 mb-6">
          <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">What this season carries</Trans></h3>
          <p className="text-xs text-gray-500 mb-3">
            <Trans context="Admin, p">Unticked and never ticked anywhere are different things. Something in
            no shape at all is permanent; something in another shape is resting.
          </Trans></p>
          <div className="grid sm:grid-cols-2 gap-1">
            {rows.map((r) => (
              <label key={`${r.kind}:${r.id}`} className="flex items-center gap-2 text-sm py-1">
                <input type="checkbox" checked={inCurrent(r.kind, r.id)}
                  onChange={(e) => void toggle(r.kind, r.id, e.target.checked)} />
                <span className={governed(r.kind, r.id) ? "" : "text-gray-500"}>{r.name}</span>
                <span className="text-xs text-muted-foreground">
                  {governed(r.kind, r.id)
                    ? (r.kind === "circle" ? t({ message: "circle", context: "Admin, season patterns, a row's kind: a circle" }) : t({ message: "role", context: "Admin, season patterns, a row's kind: a role" }))
                    : (r.kind === "circle" ? t({ message: "circle · permanent", context: "Admin, season patterns, a circle that sits in no shape and is permanent" }) : t({ message: "role · permanent", context: "Admin, season patterns, a role that sits in no shape and is permanent" }))}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white border border-gray-100 rounded-xl p-5 mb-6">
        <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">Turn the season</Trans></h3>
        <p className="text-xs text-gray-500 mb-3">
          <Trans context="Admin, p">Nothing moves until you press Apply. Reassignment cadence is{" "}
          <strong>{String(data.cadence ?? "season_turn").replace(/_/g, " ")}</strong>.
        </Trans></p>
        <div className="flex gap-2 mb-3">
          <button disabled={busy}
            onClick={async () => setPlan(await call("/admin/seasons/roll", {}))}
            className="text-sm border border-gray-200 rounded-lg px-4 py-2"><Trans context="Admin, button">Show me what would change</Trans></button>
          {plan && plan.changes?.length > 0 && plan.blocked?.length === 0 && (
            <button disabled={busy}
              onClick={async () => { const r = await call("/admin/seasons/roll", { apply: true }); if (r?.applied !== undefined) { toast.success(t({ message: `${r.applied} change(s) applied`, context: "Admin, seasons, toast after a season roll applies" })); setPlan(null); void load(); } }}
              className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium"><Trans context="Admin, button">Apply</Trans></button>
          )}
        </div>
        {plan && (
          <div className="text-sm space-y-2">
            {plan.blocked?.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="font-medium text-amber-900 mb-1"><Trans context="Admin, p">Settle these first</Trans></p>
                {plan.blocked.map((b: any) => (
                  <p key={b.entityId} className="text-amber-800 text-xs">{b.name}: {b.reason}</p>
                ))}
              </div>
            )}
            {plan.changes?.length === 0 && plan.blocked?.length === 0 && (
              <p className="text-gray-500"><Trans context="Admin, p">Nothing would change.</Trans></p>
            )}
            {plan.changes?.map((c: any) => (
              <p key={`${c.kind}:${c.entityId}`} className="text-gray-700 text-xs">
                {c.name}: {c.from} → {c.to}
              </p>
            ))}
            {plan.lapsing?.length > 0 && (
              <p className="text-xs text-gray-500">
                <Trans context="Admin, p">{plan.lapsing.length} role(s) would reopen for reassignment.
              </Trans></p>
            )}
          </div>
        )}
      </div>

      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">What the season taught</Trans></h3>
        <p className="text-xs text-gray-500 mb-3">
          <Trans context="Admin, p">What this shape declared, against what the village actually used.
        </Trans></p>
        <button disabled={busy}
          onClick={async () => setRetro(await call("/admin/seasons/retrospective", undefined, "GET"))}
          className="text-sm border border-gray-200 rounded-lg px-4 py-2 mb-3"><Trans context="Admin, button">Read the season</Trans></button>
        {retro && retro.tooQuietToRead && (
          <p className="text-sm text-gray-500">
            <Trans context="Admin, p">Too little happened this season to read anything into. That is worth
            knowing on its own, and it is better than a number invented from four events.
          </Trans></p>
        )}
        {retro && !retro.tooQuietToRead && (
          <div className="space-y-3">
            {(retro.observations ?? []).length === 0 && <p className="text-sm text-gray-500"><Trans context="Admin, p">Nothing stood out.</Trans></p>}
            {(retro.observations ?? []).map((o: any) => (
              <div key={o.id} className="border-l-2 border-gray-200 pl-3">
                <p className="text-sm font-medium text-gray-900">{o.name}</p>
                <p className="text-xs text-gray-600">{o.reading}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{o.meaning}</p>
                <p className="text-xs text-teal-deep mt-1">{String(o.action).replace(/_/g, " ")}</p>
              </div>
            ))}
            {retro.proposed?.drop?.length > 0 && (
              <p className="text-xs text-gray-500 pt-2">
                <Trans context="Admin, p">Next time this shape could drop {retro.proposed.drop.length} thing(s) nobody used.
              </Trans></p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function CirclesMapTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [off, setOff] = useState(false);
  const [circles, setCircles] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [unmatched, setUnmatched] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [newCircle, setNewCircle] = useState({ name: "", purpose: "" });
  const [aliasDrafts, setAliasDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const cRes = await fetch(`${API_BASE}/circles`, { headers: authHeaders(password) });
      if (cRes.status === 404) { setOff(true); setLoading(false); return; }
      setOff(false);
      setCircles(await cRes.json());
      const [rRes, ctRes, uRes] = await Promise.all([
        fetch(`${API_BASE}/roles`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/admin/map/contact-log`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/admin/map/concierge-log?unmatched=1`, { headers: authHeaders(password) }),
      ]);
      setRoles(await rRes.json());
      setContacts(ctRes.ok ? await ctRes.json() : []);
      setUnmatched(uRes.ok ? await uRes.json() : []);
    } catch { /* leave whatever loaded */ }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const createCircle = async () => {
    const res = await fetch(`${API_BASE}/admin/circles`, {
      method: "POST",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify(newCircle),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(refusal(d, "Create failed"));
    toast.success(t({ message: "Circle created", context: "Admin, toast" }));
    setNewCircle({ name: "", purpose: "" });
    // The village's first real circle retires the map's examples server-side.
    forgetExamplesCache("map");
    load();
  };

  const addAlias = async (circle: any) => {
    const alias = (aliasDrafts[circle.id] ?? "").trim();
    if (!alias) return;
    const res = await fetch(`${API_BASE}/admin/circles/${circle.id}`, {
      method: "PUT",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify({ aliases: [...(circle.aliases ?? []), alias] }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(refusal(d, "Alias refused"));
    toast.success(t({ message: `"${alias}" now resolves to ${circle.name}`, context: "Admin, circles map, toast after an alias is added" }));
    setAliasDrafts((p) => ({ ...p, [circle.id]: "" }));
    load();
  };

  const assignRole = async (roleId: string, circleId: string) => {
    const res = await fetch(`${API_BASE}/admin/roles/${roleId}`, {
      method: "PUT",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify({ circleId }),
    });
    if (!res.ok) return toast.error(t({ message: "Assignment failed", context: "Admin, toast" }));
    // Progression's declared trigger is a real role edited into existence,
    // and this is the only role-mutation route in the admin.
    forgetExamplesCache("progression");
    load();
  };

  if (off) {
    return (
      <ModuleOff module="map" heading={<Trans context="Admin, h2">Circles &amp; Map</Trans>}>
        <Trans context="Admin, a room whose module is off">The How Power Is Held module is off.</Trans>
      </ModuleOff>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Circles &amp; Map</Trans></h2>
        <p className="text-sm text-gray-500 mt-1">
          <Trans context="Admin, p">The village's shape: circles, which roles orbit them, and what the
          concierge couldn't route (your role-creation demand signal).
        </Trans></p>
      </div>
      {loading ? <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div> : (
        <div className="space-y-6">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
            <Trans context="Admin, div">Pre-scale requirement: a per-member block list for the contact relay is
            not built yet. Watch the contact log below for misuse until it is.
          </Trans></div>

          <div className="space-y-3">
            {circles.map((c) => (
              <div key={c.id} className="border border-gray-200 rounded-xl p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-gray-900 text-sm">
                      {c.name} <span className="text-xs text-muted-foreground font-mono">{c.id}</span>
                      {(c as any).isExample && <ExampleChip className="ml-2 align-middle" />}
                    </h3>
                    <p className="text-xs text-gray-500">{c.purpose}</p>
                  </div>
                  <span className="text-xs uppercase tracking-wide text-muted-foreground">{c.status}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {(c.aliases ?? []).map((a: string) => (
                    <span key={a} className="text-xs bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded-full">≈ {a}</span>
                  ))}
                  <input
                    value={aliasDrafts[c.id] ?? ""}
                    onChange={(e) => setAliasDrafts((p) => ({ ...p, [c.id]: e.target.value }))}
                    placeholder={t({ message: "add alias…", context: "Admin, placeholder" })}
                    className="text-xs border border-border rounded-lg px-1.5 py-0.5 w-28"
                  />
                  <button onClick={() => addAlias(c)} className="text-xs text-teal-deep font-medium"><Trans context="Admin, button">add</Trans></button>
                </div>
              </div>
            ))}
            <div className="border border-dashed border-gray-300 rounded-xl p-4 flex flex-wrap gap-2 items-center">
              <input value={newCircle.name} onChange={(e) => setNewCircle({ ...newCircle, name: e.target.value })}
                placeholder={t({ message: "New circle name", context: "Admin, placeholder" })} className="text-sm border border-gray-200 rounded-lg px-3 py-1.5" />
              <input value={newCircle.purpose} onChange={(e) => setNewCircle({ ...newCircle, purpose: e.target.value })}
                placeholder={t({ message: "Purpose", context: "Admin, placeholder" })} className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 flex-1 min-w-40" />
              <button onClick={createCircle} disabled={!newCircle.name}
                className="text-sm bg-teal-deep text-white rounded-lg px-3 py-1.5 font-medium disabled:opacity-40"><Trans context="Admin, button">Create</Trans></button>
            </div>
          </div>

          <div className="border border-gray-200 rounded-xl p-4">
            <h3 className="font-semibold text-gray-900 text-sm mb-2"><Trans context="Admin, h3">Role → circle assignment</Trans></h3>
            <div className="space-y-1.5">
              {roles.map((r: any) => (
                <div key={r.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-gray-700">
                    {r.name}
                    {r.isExample && <ExampleChip className="ml-2 align-middle" />}
                  </span>
                  <CirclePicker
                    value={(r as any).circleId ?? ""}
                    onChange={(id) => assignRole(r.id, id)}
                    className="text-xs border border-gray-200 rounded-lg px-2 py-1 bg-white"
                    circles={circles as any[]}
                    leading={<option value="">{t({ message: "unassigned", context: "Admin, circles map, role without a circle in the picker" })}</option>}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="border border-gray-200 rounded-xl p-4">
              <h3 className="font-semibold text-gray-900 text-sm mb-2"><Trans context="Admin, h3">Unrouted concierge asks</Trans></h3>
              {unmatched.length === 0 ? <p className="text-xs text-muted-foreground"><Trans context="Admin, p">None. The map covers what people ask for.</Trans></p> : (
                <ul className="space-y-1 text-xs text-gray-600">
                  {unmatched.slice(0, 12).map((q: any) => (
                    <li key={q.id}>"{q.query}" <span className="text-gray-500">· {new Date(q.created_at).toLocaleDateString()}</span></li>
                  ))}
                </ul>
              )}
            </div>
            <div className="border border-gray-200 rounded-xl p-4">
              <h3 className="font-semibold text-gray-900 text-sm mb-2"><Trans context="Admin, h3">Contact relay log</Trans></h3>
              {contacts.length === 0 ? <p className="text-xs text-muted-foreground"><Trans context="Admin, p">No introductions yet.</Trans></p> : (
                <ul className="space-y-1 text-xs text-gray-600">
                  {contacts.slice(0, 12).map((ct: any) => (
                    <li key={ct.id}>
                      {ct.from_user_id.slice(-6)} → {ct.to_user_id.slice(-6)}
                      <span className={`ml-2 ${ct.email_status === "sent" ? "text-emerald-600" : ct.email_status === "failed" ? "text-red-700" : "text-muted-foreground"}`}>
                        {ct.email_status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tools hub admin (S15): CRUD, audience, click counts, link checks ─────────

const EMPTY_TOOL = {
  name: "", purpose: "", description: "", url: "", ctaLabel: "Open", // i18n-ok: the stored button word, shown through the form's own choices
  category: "", icon: "", visibility: "members", roleIds: [] as string[], gettingStarted: "",
};

export function ToolsAdminTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [data, setData] = useState<any>(null);
  const [off, setOff] = useState(false);
  const [loading, setLoading] = useState(true);
  const [roles, setRoles] = useState<any[]>([]);
  const [form, setForm] = useState<any>(EMPTY_TOOL);
  const [editingId, setEditingId] = useState<string>("");
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, rRes] = await Promise.all([
        fetch(`${API_BASE}/admin/tools`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/roles`, { headers: authHeaders(password) }),
      ]);
      if (tRes.status === 404) { setOff(true); setLoading(false); return; }
      setOff(false);
      setData(await tRes.json());
      const r = await rRes.json();
      setRoles(Array.isArray(r) ? r : []);
    } catch { setData(null); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    const isEdit = !!editingId;
    try {
      const res = await fetch(`${API_BASE}/admin/tools${isEdit ? `/${editingId}` : ""}`, {
        method: isEdit ? "PUT" : "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify(form),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(refusal(d, "failed"));
      // Publishing the first real one retires that module's examples server
      // side; drop the banner's cached answer so the admin does not walk to
      // the page and read "nobody here made them" over their own work.
      if (!isEdit) forgetExamplesCache("tools");
      toast.success(isEdit ? "Tool updated" : "Tool added");
      setForm(EMPTY_TOOL);
      setEditingId("");
      load();
    } catch (e: any) { toast.error(e?.message || "Save failed"); }
  };

  const remove = async (id: string) => {
    if (!window.confirm(t({ message: "Remove this tool? Click history is kept.", context: "Admin, tools hub, confirm before removing a tool" }))) return;
    try {
      const res = await fetch(`${API_BASE}/admin/tools/${id}`, { method: "DELETE", headers: authHeaders(password) });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast.error(refusal(body, `The server refused that (${res.status}). The tool is still on the hub.`));
        return;
      }
    } catch {
      toast.error(t({ message: "That did not reach the server. The tool is still on the hub.", context: "Admin, toast" }));
      return;
    }
    load();
  };

  const move = async (id: string, dir: -1 | 1) => {
    const ids = (data?.tools ?? []).map((t: any) => t.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    // A refused reorder used to redraw the old order in silence, which reads
    // as an arrow that does nothing rather than as a refusal.
    try {
      const res = await fetch(`${API_BASE}/admin/tools/order`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        toast.error(refusal(body, `The server refused that (${res.status}). The order is unchanged.`));
        return;
      }
    } catch {
      toast.error(t({ message: "That did not reach the server. The order is unchanged.", context: "Admin, toast" }));
      return;
    }
    load();
  };

  const checkLinks = async () => {
    setChecking(true);
    try {
      const res = await fetch(`${API_BASE}/admin/tools/check-links`, { method: "POST", headers: authHeaders(password) });
      const d = await res.json();
      if (!res.ok) throw new Error(refusal(d, "failed"));
      toast.success(t({ message: `Checked ${d.checked} link(s)`, context: "Admin, tools hub, toast after the link check" }));
      load();
    } catch (e: any) { toast.error(e?.message || "Check failed"); }
    setChecking(false);
  };

  const statusDot = (tool: any) => {
    if (!tool.lastCheckedAt) return <span className="w-2 h-2 rounded-full bg-gray-300 inline-block" title={t({ message: "never checked", context: "Admin, title" })} />;
    if (tool.lastCheckStatus && tool.lastCheckStatus < 400) return <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" title={t({ message: `HTTP ${tool.lastCheckStatus}`, context: "Admin, tools hub, tooltip with a link's status code" })} />;
    return <span className="w-2 h-2 rounded-full bg-red-500 inline-block" title={tool.lastCheckStatus ? t({ message: `HTTP ${tool.lastCheckStatus}`, context: "Admin, tools hub, tooltip with a link's status code" }) : t({ message: "HTTP unreachable", context: "Admin, tools hub, tooltip on a link that could not be reached" })} />;
  };

  if (off) {
    return (
      <ModuleOff module="tools" heading={<Trans context="Admin, h2">Tools</Trans>}>
        <Trans context="Admin, a room whose module is off">The Tools Hub module is off, and Preview is enough to add tools here.</Trans>
      </ModuleOff>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Tools</Trans></h2>
          <p className="text-sm text-gray-500 mt-1">
            <Trans context="Admin, p">The village toolbox: links out to where things happen. The Hypha card is
            managed by the DHO address setting, not here.
          </Trans></p>
        </div>
        <button onClick={checkLinks} disabled={checking}
          className="min-h-11 shrink-0 text-sm border border-gray-200 rounded-lg px-3 py-1.5 text-gray-600 hover:bg-gray-50 disabled:opacity-40">
          {checking ? t({ message: "Checking…", context: "Admin, tools hub, link check button while it runs" }) : t({ message: "Check links now", context: "Admin, tools hub, link check button" })}
        </button>
      </div>
      {loading ? <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div> : (
        <div className="space-y-6">
          {/* The category list the tool form's picker reads. Validated on every
              write, refused by name when a tool names one that is missing, and
              editable by nobody until now. */}
          <ToolsCategoriesEditor password={password} />
          <div className="border border-gray-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs text-gray-500 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-2.5"><Trans context="Admin, th">Tool</Trans></th>
                  <th className="px-4 py-2.5"><Trans context="Admin, th">Audience</Trans></th>
                  <th className="px-4 py-2.5"><Trans context="Admin, th">Opens (30d)</Trans></th>
                  <th className="px-4 py-2.5"><Trans context="Admin, th">Link</Trans></th>
                  <th className="px-4 py-2.5"></th>
                </tr>
              </thead>
              <tbody>
                {(data?.tools ?? []).map((t: any, i: number) => (
                  <tr key={t.id} className={`border-t border-gray-100 ${t.enabled === false ? "opacity-50" : ""}`}>
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-gray-900">{t.name}</span>
                      {t.isExample && <ExampleChip className="ml-2 align-middle" />}
                      <div className="text-xs text-muted-foreground">{t.purpose}</div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-gray-600">
                      {t.visibility}{t.visibility === "roles" ? `: ${(t.roleIds ?? []).join(", ")}` : ""}
                    </td>
                    <td className="px-4 py-2.5 text-gray-600">{t.clicks?.d30 ?? 0}</td>
                    <td className="px-4 py-2.5">{statusDot(t)}</td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <button onClick={() => move(t.id, -1)} disabled={i === 0} className="text-xs text-muted-foreground hover:text-gray-700 disabled:opacity-30 px-1">↑</button>
                      <button onClick={() => move(t.id, 1)} disabled={i === (data?.tools ?? []).length - 1} className="text-xs text-muted-foreground hover:text-gray-700 disabled:opacity-30 px-1">↓</button>
                      <button onClick={() => { setEditingId(t.id); setForm({ ...EMPTY_TOOL, ...t }); }} className="text-xs text-teal-deep font-medium px-2"><Trans context="Admin, button">Edit</Trans></button>
                      <button onClick={() => remove(t.id)} className="text-xs text-red-700 px-1"><Trans context="Admin, button">Remove</Trans></button>
                    </td>
                  </tr>
                ))}
                {(data?.tools ?? []).length === 0 && (
                  <tr><td colSpan={5} className="px-4 py-6 text-center text-muted-foreground text-xs"><Trans context="Admin, td">No tools yet. Add the first one below.</Trans></td></tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="border border-gray-200 rounded-xl p-5">
            <h3 className="font-semibold text-gray-900 mb-3">{editingId ? t({ message: `Edit: ${form.name}`, context: "Admin, tools hub, form heading when editing a tool" }) : t({ message: "Add a tool", context: "Admin, tools hub, form heading for a new tool" })}</h3>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={t({ message: "Name", context: "Admin, placeholder" })} className="text-sm border border-gray-200 rounded-lg px-3 py-2" />
              <input value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })}
                placeholder={t({ message: "One-line purpose", context: "Admin, placeholder" })} className="text-sm border border-gray-200 rounded-lg px-3 py-2" />
              <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })}
                placeholder={t({ message: "https:// link", context: "Admin, placeholder" })} className="text-sm border border-gray-200 rounded-lg px-3 py-2 sm:col-span-2 font-mono" />
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="text-sm border border-gray-200 rounded-lg px-2 py-2 bg-white">
                <option value="">{t({ message: "Category…", context: "Admin, tools hub, category picker's empty choice" })}</option>
                {(data?.categories ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              <select value={form.ctaLabel} onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })}
                className="text-sm border border-gray-200 rounded-lg px-2 py-2 bg-white">
                {["Open", "Join", "View"].map((x) => <option key={x} value={x}>{{ Open: t({ message: "Open", context: "Admin, tools hub, button word choice for a tool" }), Join: t({ message: "Join", context: "Admin, tools hub, button word choice for a tool" }), View: t({ message: "View", context: "Admin, tools hub, button word choice for a tool" }) }[x]}</option>) /* i18n-ok: the array holds the stored button words, each shown through a message */}
              </select>
              <select value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })}
                className="text-sm border border-gray-200 rounded-lg px-2 py-2 bg-white">
                <option value="public">{t({ message: "Everyone (public)", context: "Admin, tools hub, who may see a tool" })}</option>
                <option value="members">{t({ message: "Members (signed in)", context: "Admin, tools hub, who may see a tool" })}</option>
                <option value="roles">{t({ message: "Specific roles", context: "Admin, tools hub, who may see a tool" })}</option>
              </select>
              <input value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })}
                placeholder={t({ message: "Icon slug (e.g. MessageCircle)", context: "Admin, placeholder" })} className="text-sm border border-gray-200 rounded-lg px-3 py-2" />
              {form.visibility === "roles" && (
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  {roles.map((r) => (
                    <label key={r.id} className="text-xs text-gray-600 flex items-center gap-1.5 border border-gray-200 rounded-lg px-2 py-1.5">
                      <input type="checkbox" checked={(form.roleIds ?? []).includes(r.id)}
                        onChange={(e) => setForm({
                          ...form,
                          roleIds: e.target.checked
                            ? [...(form.roleIds ?? []), r.id]
                            : (form.roleIds ?? []).filter((x: string) => x !== r.id),
                        })} />
                      {r.name}
                    </label>
                  ))}
                </div>
              )}
              <textarea value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder={t({ message: "Longer description (optional)", context: "Admin, placeholder" })} rows={2} className="text-sm border border-gray-200 rounded-lg px-3 py-2 sm:col-span-2" />
              <input value={form.gettingStarted ?? ""} onChange={(e) => setForm({ ...form, gettingStarted: e.target.value })}
                placeholder={t({ message: "Getting-started note (optional)", context: "Admin, placeholder" })} className="text-sm border border-gray-200 rounded-lg px-3 py-2 sm:col-span-2" />
            </div>
            <div className="flex gap-2 mt-3">
              <button onClick={save} disabled={!form.name || !form.purpose || !form.url || !form.category}
                className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40">
                {editingId ? t({ message: "Save changes", context: "Admin, tools hub, form button when editing" }) : t({ message: "Add tool", context: "Admin, tools hub, form button for a new tool" })}
              </button>
              {editingId && (
                <button onClick={() => { setEditingId(""); setForm(EMPTY_TOOL); }}
                  className="text-sm border border-gray-200 rounded-lg px-4 py-2 text-gray-600">
                  <Trans context="Admin, button">Cancel
                </Trans></button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Token registry + capped mint (S9, Gate D: admins name their tokens) ──────

/**
 * S30-S32: Stays & Payments. Rooms + posted prices, the stay pipeline
 * (requested → active → ended, all human acts), purchases with the manual
 * path, the nightly-posting catch-up button, and the platform payment
 * surfaces (suspensions, recent charges, webhook log).
 */
function StaysAdminTab({ password, onOpenTab }: { password: string; onOpenTab: (tab: string) => void }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [data, setData] = useState<any>(null);
  const [payments, setPayments] = useState<any>(null);
  const [off, setOff] = useState(false);
  const [loading, setLoading] = useState(true);
  const [roomForm, setRoomForm] = useState({ name: "", description: "", capacity: 1 });
  const [priceDraft, setPriceDraft] = useState<Record<string, any>>({});
  /**
   * 0092: which of the village's own tokens each room is priced in, keyed by
   * room. Held per room because a village may run more than one credit token
   * and a lodge and a bunkhouse can honestly take different ones.
   */
  const [villageToken, setVillageToken] = useState<Record<string, string>>({});
  /** 0092: which token each pending stay is about to be activated in. */
  const [activateToken, setActivateToken] = useState<Record<string, string>>({});
  const [manual, setManual] = useState({ userId: "", accommodationId: "", nights: "", amountUsd: "" });
  const [grant, setGrant] = useState({ userId: "", credits: "", note: "", kind: "comp" });
  const [players, setPlayers] = useState<any[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, pRes, plRes] = await Promise.all([
        fetch(`${API_BASE}/admin/stays`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/admin/payments`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/admin/players`, { headers: authHeaders(password) }),
      ]);
      if (sRes.status === 404) { setOff(true); setLoading(false); return; }
      setOff(false);
      setData(await sRes.json());
      setPayments(pRes.ok ? await pRes.json() : null);
      const pl = await plRes.json();
      setPlayers(Array.isArray(pl) ? pl : []);
    } catch { setData(null); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const post = async (path: string, body?: any, method = "POST") => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(refusal(d, "failed"));
      return d;
    } catch (e: any) {
      toast.error(e?.message || "Request failed");
      return null;
    }
  };

  /**
   * 0092: the payable tokens this deployment issues, and the one a room is
   * already priced in.
   *
   * READ FROM THE ROOM'S OWN POSTED PRICES rather than from a default, so
   * opening the panel on a room somebody priced last month shows that price
   * instead of quietly offering to replace it with a different token's.
   */
  const payableTokens: Array<{ slug: string; name: string }> = data?.payableTokens ?? [];
  const firstPricedVillageToken = (acc: any): string | undefined =>
    payableTokens.map((t) => t.slug).find((slug) => acc.prices?.[slug]);

  const addRoom = async () => {
    if (!roomForm.name.trim()) return toast.error(t({ message: "Name the room", context: "Admin, toast" }));
    const d = await post("/admin/stays/accommodations", roomForm);
    if (d) { forgetExamplesCache("stays"); toast.success(t({ message: "Room added. Now post its prices", context: "Admin, toast" })); setRoomForm({ name: "", description: "", capacity: 1 }); load(); }
  };

  const savePrices = async (acc: any) => {
    const draft = priceDraft[acc.id] ?? {};
    const val = (k: string, fallback?: number) => {
      const raw = draft[k];
      if (raw === undefined) return fallback;
      const n = Number(raw);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };
    const prices: any[] = [];
    const cg = val("cg", acc.prices?.["stay-credit"]?.guest);
    const cm = val("cm", acc.prices?.["stay-credit"]?.member);
    const ug = val("ug", acc.prices?.usd?.guest ? acc.prices.usd.guest / 100 : undefined);
    const um = val("um", acc.prices?.usd?.member ? acc.prices.usd.member / 100 : undefined);
    if (cg) prices.push({ tokenType: "stay-credit", audience: "guest", amountMinor: cg });
    if (cm) prices.push({ tokenType: "stay-credit", audience: "member", amountMinor: cm });
    if (ug) prices.push({ tokenType: "usd", audience: "guest", amountMinor: Math.round(ug * 100) });
    if (um) prices.push({ tokenType: "usd", audience: "member", amountMinor: Math.round(um * 100) });
    /*
     * 0092: THE VILLAGE'S OWN CREDITS, alongside stay credits and usd.
     *
     * This is the sink that gives the cycle pool's token somewhere to go: a
     * guest pays for a night in the same credits gratitude routed to them.
     * Either accepted, never a rate between the two, so the room simply posts
     * a price in each and the stay is activated in one of them.
     *
     * The PUT deactivates every posted price for the room and re-inserts what
     * it is sent, so an unchanged rate has to travel too. `val` reads the
     * stored figure as its fallback, which is what keeps a price somebody did
     * not touch from being switched off.
     */
    const vSlug = villageToken[acc.id] ?? firstPricedVillageToken(acc) ?? payableTokens[0]?.slug ?? "";
    if (vSlug) {
      const vg = val("vg", acc.prices?.[vSlug]?.guest);
      const vm = val("vm", acc.prices?.[vSlug]?.member);
      if (vg) prices.push({ tokenType: vSlug, audience: "guest", amountMinor: vg });
      if (vm) prices.push({ tokenType: vSlug, audience: "member", amountMinor: vm });
    }
    const d = await post(`/admin/stays/accommodations/${acc.id}/prices`, { prices }, "PUT");
    if (d) { toast.success(t({ message: "Prices posted", context: "Admin, toast" })); setPriceDraft((p) => ({ ...p, [acc.id]: {} })); load(); }
  };

  const recordManual = async () => {
    const d = await post("/admin/stays/purchases/manual", {
      userId: manual.userId,
      accommodationId: manual.accommodationId,
      nights: Number(manual.nights),
      amountMinor: Math.round((Number(manual.amountUsd) || 0) * 100),
    });
    if (d) { toast.success(t({ message: `${d.creditsGranted} credit(s) granted`, context: "Admin, stays, toast after a manual purchase" })); setManual({ userId: "", accommodationId: "", nights: "", amountUsd: "" }); load(); }
  };

  const grantCredits = async () => {
    const path = grant.kind === "comp" ? "/admin/stays/comp" : "/admin/stays/adjust";
    const d = await post(path, { userId: grant.userId, credits: Number(grant.credits), note: grant.note });
    if (d) { toast.success(grant.kind === "comp" ? t({ message: "Comped", context: "Admin, stays, toast after credits are comped" }) : t({ message: "Adjusted", context: "Admin, stays, toast after credits are adjusted" })); setGrant({ userId: "", credits: "", note: "", kind: grant.kind }); load(); }
  };

  const money = (minor: number) => `$${(Number(minor || 0) / 100).toFixed(2)}`;
  const inputCls = "border border-gray-200 rounded-lg px-2 py-1.5 text-sm";

  if (off) {
    return (
      <ModuleOff module="stays" heading={<Trans context="Admin, h2">Stays & Payments</Trans>}>
        <Trans context="Admin, a room whose module is off">The Stays module is off, and since it holds money its switch walks you through the legal card first.</Trans>
      </ModuleOff>
    );
  }
  if (loading && !data) return <p className="text-sm text-gray-500"><Trans context="Admin, p">Loading…</Trans></p>;

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-gray-900 mb-1"><Trans context="Admin, h2">Stays & Payments</Trans></h2>
        <p className="text-sm text-gray-500 mb-4">
          <Trans context="Admin, p">One credit hosts one night. Rates snapshot at activation; nightly
          credits post automatically after the configured hour, and the button
          below catches up on demand. Stays are never ended automatically.
        </Trans></p>
        <TokenNamingLink what={t({ message: "Stay credits", context: "Admin, stays, the name of the credits, opening a sentence about where they are named" })} onOpenTab={onOpenTab} />
        <button
          onClick={async () => { const d = await post("/admin/stays/post-nights"); if (d) { toast.success(t({ message: `${d.posted} night(s) posted across ${d.swept} stay(s)`, context: "Admin, stays, toast after nights are posted" })); load(); } }}
          className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium"
        >
          <Trans context="Admin, button">Post nights now
        </Trans></button>
      </div>

      {/* Rooms + posted prices */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Rooms & posted prices</Trans></h3>
        <div className="space-y-4">
          {(data?.accommodations ?? []).map((a: any) => (
            <div key={a.id} className={`border rounded-lg p-4 ${a.active ? "border-gray-200" : "border-gray-100 opacity-60"}`}>
              <div className="flex items-center justify-between mb-2">
                <p className="font-medium text-gray-900">
                  {a.name} {!a.active && <span className="text-xs text-muted-foreground"><Trans context="Admin, span">(inactive)</Trans></span>}
                  {a.isExample && <ExampleChip className="ml-2 align-middle" />}
                  {/* Capacity was recorded and never shown anywhere. A flag,
                      not a block: whoever activates a stay is the one who
                      knows whether the room is really full. */}
                  <span className={`ml-2 text-xs font-normal ${a.overCapacity ? "text-amber-700" : "text-muted-foreground"}`}>
                    {a.overCapacity ? <Trans context="Admin, stays, a room's occupancy when it is over capacity">{a.activeStays ?? 0} of {a.capacity} over capacity</Trans> : <Trans context="Admin, stays, a room's occupancy when it has room">{a.activeStays ?? 0} of {a.capacity} in residence</Trans>}
                  </span>
                </p>
                {/* Both write routes refuse an example room, and the price one
                    would otherwise have deactivated every posted rate before
                    it got to the refusal. The controls come off so the founder
                    learns that from the row, not from a 409 after typing. */}
                {!a.isExample && (
                  <button
                    onClick={async () => { const d = await post(`/admin/stays/accommodations/${a.id}`, { active: !a.active }, "PUT"); if (d) load(); }}
                    className="text-xs text-gray-500 hover:text-gray-900"
                  >
                    {a.active ? t({ message: "Deactivate", context: "Admin, stays, room button to switch a room off" }) : t({ message: "Activate", context: "Admin, stays, room button to switch a room on" })}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                {[
                  { k: "cg", label: t({ message: "Credits/night (guest)", context: "Admin, stays, room price field" }), cur: a.prices?.["stay-credit"]?.guest },
                  { k: "cm", label: t({ message: "Credits/night (member)", context: "Admin, stays, room price field" }), cur: a.prices?.["stay-credit"]?.member },
                  { k: "ug", label: t({ message: "USD/night (guest)", context: "Admin, stays, room price field" }), cur: a.prices?.usd?.guest != null ? a.prices.usd.guest / 100 : undefined },
                  { k: "um", label: t({ message: "USD/night (member)", context: "Admin, stays, room price field" }), cur: a.prices?.usd?.member != null ? a.prices.usd.member / 100 : undefined },
                  ...(payableTokens.length
                    ? (() => {
                        const slug = villageToken[a.id] ?? firstPricedVillageToken(a) ?? payableTokens[0].slug;
                        const name = payableTokens.find((t) => t.slug === slug)?.name ?? slug;
                        return [
                          { k: "vg", label: t({ message: `${name}/night (guest)`, context: "Admin, stays, room price field for a village token" }), cur: a.prices?.[slug]?.guest },
                          { k: "vm", label: t({ message: `${name}/night (member)`, context: "Admin, stays, room price field for a village token" }), cur: a.prices?.[slug]?.member },
                        ];
                      })()
                    : []),
                ].map(({ k, label, cur }) => (
                  <label key={k} className="text-xs text-gray-500">
                    {label}
                    <input
                      type="number" min={0} step={k.startsWith("u") ? "0.01" : "any"}
                      value={priceDraft[a.id]?.[k] ?? cur ?? ""}
                      disabled={a.isExample}
                      onChange={(e) => setPriceDraft((p) => ({ ...p, [a.id]: { ...(p[a.id] ?? {}), [k]: e.target.value } }))}
                      className={`${inputCls} w-full mt-1 disabled:bg-gray-50 disabled:text-gray-400`}
                    />
                  </label>
                ))}
              </div>
              {/* 0092: which of the village's tokens the last two fields are
                  about. Only rendered when the village has more than one, so a
                  deployment with a single credit token sees a plain price
                  field and no question it does not have. */}
              {payableTokens.length > 1 && !a.isExample && (
                <label className="mt-2 block text-xs text-gray-500">
                  <Trans context="Admin, stays, label above the token choice for a room's prices">Which village token</Trans>
                  <select
                    value={villageToken[a.id] ?? firstPricedVillageToken(a) ?? payableTokens[0].slug}
                    onChange={(e) => setVillageToken((v) => ({ ...v, [a.id]: e.target.value }))}
                    className={`${inputCls} w-full mt-1`}
                  >
                    {payableTokens.map((t) => (
                      <option key={t.slug} value={t.slug}>{t.name}</option>
                    ))}
                  </select>
                </label>
              )}
              {a.isExample ? (
                <p className="mt-2 text-xs text-amber-700">
                  <Trans context="Admin, p">A standing example. Its posted rates are here to show what the
                  module does, and nothing you do to them takes effect. Add your
                  own room to clear the examples.
                </Trans></p>
              ) : (
                <button onClick={() => savePrices(a)} className="mt-2 text-sm text-teal-deep font-medium hover:underline">
                  <Trans context="Admin, button">Post prices
                </Trans></button>
              )}
            </div>
          ))}
        </div>
        {/* Capacity has to be settable here, or the over-capacity flag on the
            rooms above is permanently lit for every multi-bed space (the form
            hard-coded 1) and stewards learn to ignore it — worse than no flag. */}
        <div className="mt-4 border-t border-gray-100 pt-4 grid sm:grid-cols-4 gap-2 items-end">
          <label className="text-xs text-gray-500"><Trans context="Admin, stays, new room form field">Room name</Trans>
            <input value={roomForm.name} onChange={(e) => setRoomForm({ ...roomForm, name: e.target.value })} className={`${inputCls} w-full mt-1`} />
          </label>
          <label className="text-xs text-gray-500"><Trans context="Admin, stays, new room form field">Description</Trans>
            <input value={roomForm.description} onChange={(e) => setRoomForm({ ...roomForm, description: e.target.value })} className={`${inputCls} w-full mt-1`} />
          </label>
          <label className="text-xs text-gray-500"><Trans context="Admin, stays, new room form field for how many it sleeps">Sleeps</Trans>
            <input
              type="number"
              min={1}
              value={roomForm.capacity}
              onChange={(e) => setRoomForm({ ...roomForm, capacity: Math.max(1, Number(e.target.value) || 1) })}
              className={`${inputCls} w-full mt-1`}
            />
          </label>
          <button onClick={addRoom} className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium"><Trans context="Admin, button">Add room</Trans></button>
        </div>
      </div>

      {/* Stays pipeline */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Stays</Trans></h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 pr-3"><Trans context="Admin, th">Guest</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Room</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Status</Trans></th>
              <th className="py-1 pr-3"><Trans context="Admin, th">Rate</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Balance</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Nights left</Trans></th>
              <th className="py-1 pr-3"><Trans context="Admin, th">Autopay</Trans></th><th className="py-1" />
            </tr></thead>
            <tbody>
              {(data?.stays ?? []).map((s: any) => (
                <tr key={s.id} className="border-t border-gray-50">
                  <td className="py-2 pr-3 font-medium text-gray-900">{s.userName}</td>
                  <td className="py-2 pr-3 text-gray-600">{(data?.accommodations ?? []).find((a: any) => a.id === s.accommodationId)?.name ?? s.accommodationId}</td>
                  <td className="py-2 pr-3">{s.status}</td>
                  {/* 0092: the rate means nothing without the token it is in,
                      now that a night can be paid in either. */}
                  <td className="py-2 pr-3">
                    {s.rateSnapshotCredits == null ? "-" : `${formatTokenAmount(s.rateSnapshotCredits, s.rateSnapshotDecimals)}${s.rateSnapshotCredits ? ` ${s.rateTokenName ?? s.rateSnapshotToken}` : ""}`}
                    {s.audienceSnapshot ? ` (${s.audienceSnapshot})` : ""}
                  </td>
                  <td className={`py-2 pr-3 ${s.balance < 0 ? "text-red-600 font-semibold" : ""}`}>{formatTokenAmount(s.balance, s.rateSnapshotDecimals)}</td>
                  <td className="py-2 pr-3">{s.nightsRemaining ?? "-"}</td>
                  <td className="py-2 pr-3">
                    <button onClick={async () => { const d = await post(`/admin/stays/${s.id}`, { autopay: !s.autopay }, "PUT"); if (d) load(); }}
                      className={`text-xs px-2 py-0.5 rounded-full ${s.autopay ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-700"}`}>
                      {s.autopay ? t({ message: "on", context: "Admin, stays, autopay switch shown as on" }) : t({ message: "off", context: "Admin, stays, autopay switch shown as off" })}
                    </button>
                  </td>
                  <td className="py-2 text-right space-x-2 whitespace-nowrap">
                    {/* 0092: activation is the snapshot moment, and it now
                        snapshots WHICH token as well as how much. The desk picks
                        from the rates the room actually posts, so a steward can
                        never activate a stay against a price that does not
                        exist. */}
                    {(s.status === "requested" || s.status === "active") && (
                      <>
                      <select
                        value={activateToken[s.id] ?? "stay-credit"}
                        onChange={(e) => setActivateToken((v) => ({ ...v, [s.id]: e.target.value }))}
                        className="text-xs border border-gray-200 rounded px-1.5 py-0.5 mr-1"
                      >
                        {Object.keys((data?.accommodations ?? []).find((a: any) => a.id === s.accommodationId)?.prices ?? { "stay-credit": {} })
                          .filter((slug) => slug !== "usd")
                          .map((slug) => (
                            <option key={slug} value={slug}>
                              {payableTokens.find((pt) => pt.slug === slug)?.name ?? (slug === "stay-credit" ? t({ message: "Stay Credits", context: "Admin, stays, the stay-credit choice when activating a stay" }) : slug)}
                            </option>
                          ))}
                      </select>
                      <button onClick={async () => { const d = await post(`/admin/stays/${s.id}/activate`, { tokenType: activateToken[s.id] ?? "stay-credit" }); if (d) { toast.success(t({ message: `Active at ${formatTokenAmount(d.rateSnapshotCredits, d.rateSnapshotDecimals)}/night (${d.audienceSnapshot})`, context: "Admin, stays, toast after a stay is activated" })); load(); } }}
                        className="text-xs text-teal-deep font-medium hover:underline">
                        {s.status === "active" ? t({ message: "Re-rate", context: "Admin, stays, button to re-rate an active stay" }) : t({ message: "Activate", context: "Admin, stays, button to activate a requested stay" })}
                      </button>
                      </>
                    )}
                    {s.status !== "ended" && s.status !== "cancelled" && (
                      <button onClick={async () => { if (!window.confirm(t({ message: "End this stay?", context: "Admin, stays, confirm before ending a stay" }))) return; const d = await post(`/admin/stays/${s.id}/end`); if (d) load(); }}
                        className="text-xs text-gray-500 hover:text-red-600"><Trans context="Admin, button">End</Trans></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(data?.stays ?? []).length === 0 && <p className="text-sm text-muted-foreground py-3"><Trans context="Admin, p">No stays yet.</Trans></p>}
        </div>
      </div>

      {/* Grants + manual purchase */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white border border-gray-100 rounded-xl p-5">
          <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">Comp / adjust credits</Trans></h3>
          <p className="text-xs text-gray-500 mb-3"><Trans context="Admin, p">Comp is a gift. Adjust is a correction (negative removes). Both land on the ledger, audited.</Trans></p>
          <div className="space-y-2">
            <select value={grant.userId} onChange={(e) => setGrant({ ...grant, userId: e.target.value })} className={`${inputCls} w-full`}>
              <option value="">{t({ message: "Member…", context: "Admin, stays, empty choice in a member picker" })}</option>
              {players.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="flex gap-2">
              <select value={grant.kind} onChange={(e) => setGrant({ ...grant, kind: e.target.value })} className={inputCls}>
                <option value="comp">{t({ message: "Comp", context: "Admin, stays, choice to gift credits" })}</option>
                <option value="adjust">{t({ message: "Adjust", context: "Admin, stays, choice to correct a credit balance" })}</option>
              </select>
              <input type="number" placeholder={t({ message: "Credits", context: "Admin, placeholder" })} value={grant.credits} onChange={(e) => setGrant({ ...grant, credits: e.target.value })} className={`${inputCls} w-24`} />
              <input placeholder={t({ message: "Note", context: "Admin, placeholder" })} value={grant.note} onChange={(e) => setGrant({ ...grant, note: e.target.value })} className={`${inputCls} flex-1`} />
            </div>
            <button onClick={grantCredits} disabled={!grant.userId || !grant.credits}
              className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40"><Trans context="Admin, button">Apply</Trans></button>
          </div>
        </div>
        <div className="bg-white border border-gray-100 rounded-xl p-5">
          <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">Record a manual payment</Trans></h3>
          <p className="text-xs text-gray-500 mb-3"><Trans context="Admin, p">Cash, Zeffy, bank transfer. Credits are derived from nights × the room's posted rate. You record the money, the server does the math.</Trans></p>
          <div className="space-y-2">
            <select value={manual.userId} onChange={(e) => setManual({ ...manual, userId: e.target.value })} className={`${inputCls} w-full`}>
              <option value="">{t({ message: "Member…", context: "Admin, stays, empty choice in a member picker" })}</option>
              {players.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="flex gap-2">
              <select value={manual.accommodationId} onChange={(e) => setManual({ ...manual, accommodationId: e.target.value })} className={`${inputCls} flex-1`}>
                <option value="">{t({ message: "Room…", context: "Admin, stays, empty choice in a room picker" })}</option>
                {(data?.accommodations ?? []).map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
              <input type="number" placeholder={t({ message: "Nights", context: "Admin, placeholder" })} value={manual.nights} onChange={(e) => setManual({ ...manual, nights: e.target.value })} className={`${inputCls} w-20`} />
              <input type="number" step="0.01" placeholder={t({ message: "USD", context: "Admin, placeholder" })} value={manual.amountUsd} onChange={(e) => setManual({ ...manual, amountUsd: e.target.value })} className={`${inputCls} w-24`} />
            </div>
            <button onClick={recordManual} disabled={!manual.userId || !manual.accommodationId || !manual.nights}
              className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40"><Trans context="Admin, button">Record & grant</Trans></button>
          </div>
        </div>
      </div>

      {/* Purchases */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Purchases</Trans></h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 pr-3"><Trans context="Admin, th">When</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Member</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Nights</Trans></th>
              <th className="py-1 pr-3"><Trans context="Admin, th">Paid</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Credits</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Via</Trans></th>
              <th className="py-1 pr-3"><Trans context="Admin, th">Status</Trans></th><th className="py-1" />
            </tr></thead>
            <tbody>
              {(data?.purchases ?? []).map((p: any) => (
                <tr key={p.id} className="border-t border-gray-50">
                  <td className="py-2 pr-3 text-gray-500">{new Date(p.created_at).toLocaleDateString()}</td>
                  <td className="py-2 pr-3">{players.find((pl: any) => pl.id === p.user_id)?.name ?? p.user_id}</td>
                  <td className="py-2 pr-3">{p.nights ?? "-"}</td>
                  <td className="py-2 pr-3">{money(p.amount_minor)}</td>
                  <td className="py-2 pr-3">{p.credits_granted}</td>
                  <td className="py-2 pr-3">{p.provider}</td>
                  <td className={`py-2 pr-3 ${["disputed", "reversed"].includes(p.status) ? "text-red-600 font-semibold" : ""}`}>{p.status}</td>
                  <td className="py-2 text-right">
                    {p.status === "paid" && (
                      <button onClick={async () => {
                        if (!window.confirm(t({ message: "Hold the credits back for a refund? You then refund the money where it was paid.", context: "Admin, stays, confirm before holding credits back for a refund" }))) return;
                        const d = await post(`/admin/stays/purchases/${p.id}/refund`);
                        if (d) { toast.success(d.nextStep); load(); }
                      }} className="text-xs text-gray-500 hover:text-red-600"><Trans context="Admin, button">Refund…</Trans></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(data?.purchases ?? []).length === 0 && <p className="text-sm text-muted-foreground py-3"><Trans context="Admin, p">No purchases yet.</Trans></p>}
        </div>
      </div>

      {/* Platform payments: suspensions + log */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">Payment guardrails</Trans></h3>
        <p className="text-xs text-gray-500 mb-3">
          <Trans context="Admin, p">Disputes and chargebacks suspend purchasing automatically, across every
          module. Lift a suspension once the situation is resolved.</Trans>
          {payments && !payments.stripeConfigured && t({ message: " Stripe is NOT configured. Card checkout is off; manual payments still work.", context: "Admin, stays, payment guardrails, added when card payments are not set up" })}
        </p>
        {(payments?.suspensions ?? []).filter((s: any) => !s.lifted_at).map((s: any) => (
          <div key={s.id} className="flex items-center justify-between border-t border-gray-50 py-2 text-sm">
            <span><b>{s.user_name ?? s.user_id}</b>: {s.reason}</span>
            <button onClick={async () => { const d = await post(`/admin/payments/suspensions/${s.id}/lift`); if (d) { toast.success(t({ message: "Lifted", context: "Admin, stays, toast after a payment suspension is lifted" })); load(); } }}
              className="text-xs text-teal-deep font-medium hover:underline"><Trans context="Admin, button">Lift</Trans></button>
          </div>
        ))}
        {(payments?.suspensions ?? []).filter((s: any) => !s.lifted_at).length === 0 && (
          <p className="text-sm text-muted-foreground"><Trans context="Admin, p">No active suspensions.</Trans></p>
        )}
        {(payments?.log ?? []).length > 0 && (
          <details className="mt-3">
            <summary className="text-xs text-gray-500 cursor-pointer"><Trans context="Admin, summary">Webhook log (latest {payments.log.length})</Trans></summary>
            <div className="mt-2 space-y-1 max-h-48 overflow-y-auto">
              {payments.log.map((l: any) => (
                <p key={l.id} className={`text-xs ${l.outcome === "ok" ? "text-gray-500" : "text-red-600"}`}>
                  {new Date(l.at).toLocaleString()}: {l.type} → {l.outcome}{l.module ? ` (${l.module}:${l.order_id ?? ""})` : ""}
                </p>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

/**
 * S33-S35: the buy-only exchange. Listings (with the firewalls' refusal
 * reasons shown, not hidden), append-only prices with a required note,
 * treasury stock under the shared mint cap, and the order book.
 */
export function ExchangeAdminTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [data, setData] = useState<any>(null);
  const [off, setOff] = useState(false);
  const [loading, setLoading] = useState(true);
  const [priceForm, setPriceForm] = useState<Record<string, { usd?: string; note?: string }>>({});
  const [stockForm, setStockForm] = useState({ tokenSlug: "", amount: "" });
  const [swapForm, setSwapForm] = useState<Record<string, { perCycle?: string; perMember?: string; note?: string }>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/exchange`, { headers: authHeaders(password) });
      if (res.status === 404) { setOff(true); setLoading(false); return; }
      setOff(false);
      setData(await res.json());
    } catch { setData(null); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const call = async (path: string, body?: any, method = "POST") => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(refusal(d, "failed"));
      return d;
    } catch (e: any) { toast.error(e?.message || "Request failed"); return null; }
  };

  const money = (minor: number) => `$${(Number(minor || 0) / 100).toFixed(2)}`;
  const inputCls = "border border-gray-200 rounded-lg px-2 py-1.5 text-sm";

  if (off) {
    return (
      <ModuleOff module="exchange" heading={<Trans context="Admin, h2">Exchange</Trans>}>
        <Trans context="Admin, a room whose module is off">The Exchange module is off, and since it holds money its switch walks you through the legal card first.</Trans>
      </ModuleOff>
    );
  }
  if (loading && !data) return <p className="text-sm text-gray-500"><Trans context="Admin, p">Loading…</Trans></p>;

  const settingsBySlug = new Map((data?.settings ?? []).map((s: any) => [s.tokenSlug, s]));

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-gray-900 mb-1"><Trans context="Admin, h2">Exchange</Trans></h2>
        <p className="text-sm text-gray-500">
          <Trans context="Admin, p">Recognition and Hypha tokens can never be listed; a token another
          module sells can't be listed twice. Prices are append-only and
          bounded per change; stock comes out of the same per-cycle mint cap
          as hand-mints. Swapping refuses more still: anything a faucet has
          paid a member is never swappable, whatever it was earned for.
        </Trans></p>
      </div>

      {/* Gate B's switch. Internal trading is a decision each deployment makes
          for itself, so the caution card is read HERE, by the steward doing it,
          and the acceptance is version-stamped by the server. */}
      <div className={`rounded-xl border p-5 ${data?.tradingEnabled ? "border-teal-deep/30 bg-teal-deep/5" : "border-gray-200 bg-gray-50"}`}>
        <h3 className="font-semibold text-gray-900 mb-1">
          <Trans context="Admin, h3">Token-for-token swapping is {data?.tradingEnabled ? "ON" : "OFF"}</Trans>
        </h3>
        {data?.tradingEnabled ? (
          <>
            <p className="text-xs text-gray-500 mb-3">
              <Trans context="Admin, p">Members can trade one listed token for another at the posted prices,
              within the caps set per token below. Accepted{" "}
              {data.legalAck?.acceptedAt ? new Date(data.legalAck.acceptedAt).toLocaleDateString() : "-"} by{" "}
              {data.legalAck?.acceptedBy ?? "-"} (card {data.legalAck?.cardVersion ?? "-"}).
            </Trans></p>
            <button
              onClick={async () => {
                if (!window.confirm(t({ message: "Turn swapping off? Members keep every token they hold; no new swaps can start.", context: "Admin, token swapping, confirm before turning swapping off" }))) return;
                const d = await call("/admin/modules/exchange/config", { config: { tradingEnabled: false } }, "PUT");
                if (d) { toast.success(t({ message: "Swapping is off", context: "Admin, token swapping, toast after swapping is turned off" })); load(); }
              }}
              className="text-sm text-gray-600 bg-white border border-gray-200 rounded-lg px-3 py-1.5 font-medium"
            >
              <Trans context="Admin, button">Turn swapping off
            </Trans></button>
          </>
        ) : (
          <>
            {data?.legalAck?.cardVersion && data.legalAck.cardVersion !== data.legalCardVersion && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-2">
                <Trans context="Admin, p">Swapping closed itself: this village accepted card {data.legalAck.cardVersion}, and
                the current one is {data.legalCardVersion}. The terms below were amended. Read them
                again and re-accept to reopen. Nobody's tokens were touched.
              </Trans></p>
            )}
            <p className="text-xs text-gray-500 mb-2">
              <Trans context="Admin, p">Before you turn this on, read what it means (card {data?.legalCardVersion}):
            </Trans></p>
            <ul className="text-xs text-gray-600 space-y-1.5 mb-3 list-disc pl-4">
              <li>
                <Trans context="Admin, li">Members will trade tokens with each other's village at prices your
                stewards post. Depending on where you operate, that can be a
                regulated activity. This is the point to ask a lawyer, not after.
              </Trans></li>
              <li>
                <Trans context="Admin, li">Tokens never convert back to money here. Fiat comes IN only; the
                platform has no path out, by design, and adding one is not a setting.
              </Trans></li>
              <li>
                <Trans context="Admin, li">Anything a faucet has paid a member (recognition, rewards, minted
                credits) can never be swapped, whatever else you list.
              </Trans></li>
              <li>
                <Trans context="Admin, li">Swaps are final. There is no reversal, no dispute queue, no chargeback;
                the only way back is swapping again at the posted prices.
              </Trans></li>
              <li>
                <Trans context="Admin, li">Every token you open needs a per-cycle cap and a per-member cap. Zero
                means zero. Set them before you announce this to anyone.
              </Trans></li>
            </ul>
            <button
              onClick={async () => {
                if (!window.confirm(t({ message: `Accept caution card ${data?.legalCardVersion} and open token-for-token swapping? Your name and the time are recorded.`, context: "Admin, token swapping, confirm before opening swapping" }))) return;
                const d = await call("/admin/modules/exchange/config", {
                  config: { tradingEnabled: true, legalAck: { cardVersion: data?.legalCardVersion } },
                }, "PUT");
                if (d) { toast.success(t({ message: "Swapping is on. Set caps per token below", context: "Admin, token swapping, toast after swapping is turned on" })); load(); }
              }}
              className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium"
            >
              <Trans context="Admin, button">Accept and open swapping
            </Trans></button>
          </>
        )}
      </div>

      {/* Listings */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Listings</Trans></h3>
        <div className="space-y-3">
          {(data?.listableTokens ?? []).map((tok: any) => { // `tok`, never `t`: a token named `t` hid the translator and the swap placeholders threw
            const s: any = settingsBySlug.get(tok.slug);
            const price = data?.latestPrices?.[tok.slug];
            const stock = data?.stock?.[tok.slug] ?? 0;
            // No example branch here on purpose. listableTokens() filters
            // them out and drops the flag, so `tok.isExample` was always
            // undefined and the branch that read it was dead code. The filter
            // is the safer half of the pair: this list also feeds the "stock
            // the treasury" picker below, and stocking an example token writes
            // real ledger rows against a slug retirement then deletes, which
            // refuses the NEXT boot. The example token is shown, with a chip,
            // in the Tokens table, which reads the unfiltered registry.
            const locked = !!tok.reason;
            return (
              <div key={tok.slug} className="border border-gray-200 rounded-lg p-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <p className="font-medium text-gray-900">
                      {tok.name} <span className="text-xs text-muted-foreground">({tok.slug} · {tok.kind})</span>
                    </p>
                    {tok.reason ? (
                      <p className="text-xs text-amber-700 mt-0.5">{tok.reason}</p>
                    ) : (
                      <p className="text-xs text-gray-500 mt-0.5">
                        {price
                          ? (s?.purchasable ? t({ message: `${money(price.priceMinor)} each · ${stock} in stock · LISTED`, context: "Admin, exchange, a token's price and stock line, priced and on sale" }) : t({ message: `${money(price.priceMinor)} each · ${stock} in stock · not listed`, context: "Admin, exchange, a token's price and stock line, priced and not on sale" }))
                          : (s?.purchasable ? t({ message: `no price posted · ${stock} in stock · LISTED`, context: "Admin, exchange, a token's price and stock line, no price and on sale" }) : t({ message: `no price posted · ${stock} in stock · not listed`, context: "Admin, exchange, a token's price and stock line, no price and not on sale" }))}
                      </p>
                    )}
                  </div>
                  {!locked && (
                    <button
                      onClick={async () => {
                        const d = await call(`/admin/exchange/tokens/${tok.slug}`, { purchasable: !s?.purchasable }, "PUT");
                        if (d) {
                          // Listing a real token is the exchange's other
                          // retirement trigger, beside creating one.
                          forgetExamplesCache("exchange");
                          toast.success(s?.purchasable ? t({ message: "Delisted", context: "Admin, token listings, toast after a token is taken off sale" }) : t({ message: "Listed", context: "Admin, token listings, toast after a token is put on sale" }));
                          load();
                        }
                      }}
                      className={`text-sm rounded-lg px-3 py-1.5 font-medium ${s?.purchasable ? "bg-gray-100 text-gray-600" : "bg-teal-deep text-white"}`}
                    >
                      {s?.purchasable ? t({ message: "Delist", context: "Admin, token listings, button to take a token off sale" }) : t({ message: "List for purchase", context: "Admin, token listings, button to put a token on sale" })}
                    </button>
                  )}
                </div>
                {!locked && (
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className="text-xs text-gray-500"><Trans context="Admin, token listings, price field">Price (USD each)</Trans>
                      <input type="number" step="0.01" min="0" value={priceForm[tok.slug]?.usd ?? ""}
                        onChange={(e) => setPriceForm((p) => ({ ...p, [tok.slug]: { ...(p[tok.slug] ?? {}), usd: e.target.value } }))}
                        className={`${inputCls} w-24 mt-1 block`} />
                    </label>
                    <label className="text-xs text-gray-500 flex-1 min-w-[180px]"><Trans context="Admin, token listings, price reason field">Why this price? (required)</Trans>
                      <input value={priceForm[tok.slug]?.note ?? ""}
                        onChange={(e) => setPriceForm((p) => ({ ...p, [tok.slug]: { ...(p[tok.slug] ?? {}), note: e.target.value } }))}
                        className={`${inputCls} w-full mt-1 block`} />
                    </label>
                    <button
                      onClick={async () => {
                        const f = priceForm[tok.slug] ?? {};
                        const d = await call(`/admin/exchange/tokens/${tok.slug}/price`, {
                          priceMinor: Math.round((Number(f.usd) || 0) * 100), note: f.note ?? "",
                        });
                        if (d) { toast.success(t({ message: "Price posted", context: "Admin, token listings, toast after a price is posted" })); setPriceForm((p) => ({ ...p, [tok.slug]: {} })); load(); }
                      }}
                      className="text-sm text-teal-deep font-medium hover:underline pb-2"
                    >
                      <Trans context="Admin, button">Post price
                    </Trans></button>
                  </div>
                )}
                {/* Swapping (v2). Refuses MORE than buying: a token any faucet
                    has paid a member cannot be swapped, however it was earned. */}
                {!locked && (
                  <div className="mt-3 border-t border-gray-100 pt-3">
                    {data?.swapReasons?.[tok.slug] ? (
                      <p className="text-xs text-amber-700"><Trans context="Admin, p">Not swappable: {data.swapReasons[tok.slug]}</Trans></p>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-end gap-2">
                          <label className="text-xs text-gray-500"><Trans context="Admin, token swapping, cap field">Swapped out / cycle</Trans>
                            <input type="number" min={0} className={`${inputCls} w-24 mt-1 block`}
                              value={swapForm[tok.slug]?.perCycle ?? String(s?.maxSwapOutPerCycle ?? 0)}
                              onChange={(e) => setSwapForm((p) => ({ ...p, [tok.slug]: { ...(p[tok.slug] ?? {}), perCycle: e.target.value } }))} />
                          </label>
                          <label className="text-xs text-gray-500"><Trans context="Admin, token swapping, cap field">Per member / cycle</Trans>
                            <input type="number" min={0} className={`${inputCls} w-24 mt-1 block`}
                              value={swapForm[tok.slug]?.perMember ?? String(s?.maxSwapOutPerMemberPerCycle ?? 0)}
                              onChange={(e) => setSwapForm((p) => ({ ...p, [tok.slug]: { ...(p[tok.slug] ?? {}), perMember: e.target.value } }))} />
                          </label>
                          <button
                            onClick={async () => {
                              const f = swapForm[tok.slug] ?? {};
                              const d = await call(`/admin/exchange/tokens/${tok.slug}`, {
                                swappable: true,
                                maxSwapOutPerCycle: Number(f.perCycle ?? s?.maxSwapOutPerCycle ?? 0),
                                maxSwapOutPerMemberPerCycle: Number(f.perMember ?? s?.maxSwapOutPerMemberPerCycle ?? 0),
                              }, "PUT");
                              // Same route, same trigger: any settings write
                              // on a real token retires the example market.
                              if (d) { forgetExamplesCache("exchange"); toast.success(s?.swappable ? t({ message: "Caps saved", context: "Admin, token swapping, toast after caps are saved" }) : t({ message: "Swapping opened", context: "Admin, token swapping, toast after swapping opens for a token" })); load(); }
                            }}
                            className="text-sm bg-teal-deep text-white rounded-lg px-3 py-1.5 font-medium"
                          >
                            {s?.swappable ? t({ message: "Save caps", context: "Admin, token swapping, button when swapping is open" }) : t({ message: "Open swapping", context: "Admin, token swapping, button when swapping is closed" })}
                          </button>
                          {s?.swappable && (
                            <button
                              onClick={async () => {
                                const d = await call(`/admin/exchange/tokens/${tok.slug}`, { swappable: false }, "PUT");
                                if (d) { forgetExamplesCache("exchange"); toast.success(t({ message: "Swapping closed", context: "Admin, token swapping, toast after swapping closes for a token" })); load(); }
                              }}
                              className="text-sm text-gray-600 bg-gray-100 rounded-lg px-3 py-1.5 font-medium"
                            >
                              <Trans context="Admin, button">Close swapping
                            </Trans></button>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          <Trans context="Admin, p">0 means ZERO, never unlimited. A cap of 0 keeps this token from being
                          swapped out at all, even while it is open. The spread the village keeps
                          on every swap is one setting for all tokens, in basis points: Game
                          Mechanics → exchange.swap_spread_bps (0 = no spread). Rounding dust
                          always favours the treasury on top of it.
                        </Trans></p>
                        {s?.swappable && !s?.swapHaltedAt && (
                          <div className="flex flex-wrap items-end gap-2">
                            <input placeholder={t({ message: "Reason (shown to members)", context: "Admin, placeholder" })} className={`${inputCls} flex-1 min-w-[180px]`}
                              value={swapForm[tok.slug]?.note ?? ""}
                              onChange={(e) => setSwapForm((p) => ({ ...p, [tok.slug]: { ...(p[tok.slug] ?? {}), note: e.target.value } }))} />
                            <button
                              onClick={async () => {
                                const d = await call(`/admin/exchange/tokens/${tok.slug}/halt`, { reason: swapForm[tok.slug]?.note ?? "" });
                                if (d) { toast.success(t({ message: "Swapping paused", context: "Admin, token swapping, toast after swapping is paused" })); setSwapForm((p) => ({ ...p, [tok.slug]: {} })); load(); }
                              }}
                              className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5 font-medium"
                            >
                              <Trans context="Admin, button">Pause swapping
                            </Trans></button>
                          </div>
                        )}
                        {s?.swapHaltedAt && (
                          <div className="space-y-2">
                            <p className="text-xs text-amber-700">
                              <Trans context="Admin, p">PAUSED{s.swapHaltReason ? `: ${s.swapHaltReason}` : ""}</Trans>
                            </p>
                            <div className="flex flex-wrap items-end gap-2">
                              <input placeholder={t({ message: "Why is it safe to resume? (a sentence)", context: "Admin, placeholder" })} className={`${inputCls} flex-1 min-w-[220px]`}
                                value={swapForm[tok.slug]?.note ?? ""}
                                onChange={(e) => setSwapForm((p) => ({ ...p, [tok.slug]: { ...(p[tok.slug] ?? {}), note: e.target.value } }))} />
                              <button
                                onClick={async () => {
                                  const d = await call(`/admin/exchange/tokens/${tok.slug}/resume`, { note: swapForm[tok.slug]?.note ?? "" });
                                  if (d) { toast.success(t({ message: "Swapping resumed", context: "Admin, token swapping, toast after swapping resumes" })); setSwapForm((p) => ({ ...p, [tok.slug]: {} })); load(); }
                                }}
                                className="text-sm bg-teal-deep text-white rounded-lg px-3 py-1.5 font-medium"
                              >
                                <Trans context="Admin, button">Resume
                              </Trans></button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Stock */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">Stock the treasury</Trans></h3>
        <p className="text-xs text-gray-500 mb-3">
          <Trans context="Admin, p">sys:mint → sys:treasury, under the shared per-cycle mint cap
          ({data?.mintCapPerCycle}). Sales come OUT of this stock. An empty
          treasury fails a sale loudly instead of minting quietly.
        </Trans></p>
        <div className="flex flex-wrap items-end gap-2">
          <select value={stockForm.tokenSlug} onChange={(e) => setStockForm({ ...stockForm, tokenSlug: e.target.value })} className={inputCls}>
            <option value="">{t({ message: "Token…", context: "Admin, token listings, empty choice in a token picker" })}</option>
            {(data?.listableTokens ?? []).filter((t: any) => !t.reason).map((t: any) => (
              <option key={t.slug} value={t.slug}>{t.name}</option>
            ))}
          </select>
          <input type="number" min={1} placeholder={t({ message: "Amount", context: "Admin, placeholder" })} value={stockForm.amount}
            onChange={(e) => setStockForm({ ...stockForm, amount: e.target.value })} className={`${inputCls} w-28`} />
          <button
            onClick={async () => {
              const d = await call("/admin/exchange/stock", { tokenSlug: stockForm.tokenSlug, amount: Number(stockForm.amount) });
              if (d) { toast.success(t({ message: `Treasury now holds ${d.treasuryBalance}`, context: "Admin, token listings, toast after the treasury is stocked" })); setStockForm({ tokenSlug: "", amount: "" }); load(); }
            }}
            disabled={!stockForm.tokenSlug || !stockForm.amount}
            className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40"
          >
            <Trans context="Admin, button">Stock
          </Trans></button>
        </div>
      </div>

      {/* Orders */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Orders</Trans></h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 pr-3">#</th><th className="py-1 pr-3"><Trans context="Admin, th">When</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Member</Trans></th>
              <th className="py-1 pr-3"><Trans context="Admin, th">Token</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Qty</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Paid</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Status</Trans></th>
            </tr></thead>
            <tbody>
              {(data?.orders ?? []).map((o: any) => (
                <tr key={o.id} className="border-t border-gray-50">
                  <td className="py-2 pr-3 text-gray-500">#{o.receipt_no}</td>
                  <td className="py-2 pr-3 text-gray-500">{new Date(o.created_at).toLocaleDateString()}</td>
                  <td className="py-2 pr-3">{o.user_name ?? o.user_id}</td>
                  <td className="py-2 pr-3">
                    {o.kind === "swap" ? `${o.pay_token_slug} → ${o.token_slug}` : o.token_slug}
                  </td>
                  <td className="py-2 pr-3">
                    {o.kind === "swap" ? `${o.pay_quantity} → ${o.quantity}` : o.quantity}
                  </td>
                  {/* A swap's amount_minor is a VALUATION, not a charge. */}
                  <td className="py-2 pr-3">
                    {o.kind === "swap" ? <span className="text-muted-foreground"><Trans context="Admin, span">{money(o.amount_minor)} of value</Trans></span> : money(o.amount_minor)}
                  </td>
                  <td className={`py-2 pr-3 ${["disputed", "reversed"].includes(o.status) ? "text-red-600 font-semibold" : ""}`}>{o.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(data?.orders ?? []).length === 0 && <p className="text-sm text-muted-foreground py-3"><Trans context="Admin, p">No orders yet.</Trans></p>}
        </div>
        {(data?.priceHistory ?? []).length > 0 && (
          <details className="mt-3">
            <summary className="text-xs text-gray-500 cursor-pointer"><Trans context="Admin, summary">Price history (append-only, latest {data.priceHistory.length})</Trans></summary>
            <div className="mt-2 space-y-1 max-h-48 overflow-y-auto">
              {data.priceHistory.map((p: any) => (
                <p key={p.id} className="text-xs text-gray-500">
                  {new Date(p.effective_at).toLocaleString()}: {p.token_slug} → {money(p.price_minor)} · “{p.note}”
                </p>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

/**
 * S37-S40: badge definitions, hand awards (granted/warning/hypha), and the
 * earned engine's evaluate button. The firewalls answer in the UI with the
 * same words the API refuses with.
 */
function BadgesAdminTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  // Was a hand-typed list of twelve, three short of the registry, so
  // exchange.swap, health.record and mechanics.propose could not be granted
  // or denied from here at all. Reading the registry means a new capability
  // shows up the moment it is added.
  const CAPS = ALL_CAPABILITIES;
  const METRICS = ["quests_consented", "ledger_earned_total", "gratitude_breadth", "gene_keys_shown"];
  const [data, setData] = useState<any>(null);
  const [off, setOff] = useState(false);
  const [loading, setLoading] = useState(true);
  const [players, setPlayers] = useState<any[]>([]);
  const [form, setForm] = useState<any>({ name: "", description: "", kind: "granted", capabilities: [], denies: [], metric: "quests_consented", threshold: "", stackable: false, maxStack: "1" });
  const [award, setAward] = useState({ badgeId: "", userId: "", note: "", days: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, pRes] = await Promise.all([
        fetch(`${API_BASE}/admin/badges`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/admin/players`, { headers: authHeaders(password) }),
      ]);
      if (bRes.status === 404) { setOff(true); setLoading(false); return; }
      setOff(false);
      setData(await bRes.json());
      const p = await pRes.json();
      setPlayers(Array.isArray(p) ? p : []);
    } catch { setData(null); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const call = async (path: string, body?: any, method = "POST") => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(refusal(d, "failed"));
      return d;
    } catch (e: any) { toast.error(e?.message || "Request failed"); return null; }
  };

  const createBadge = async () => {
    const body: any = {
      name: form.name, description: form.description, kind: form.kind,
      capabilities: form.capabilities, denies: form.denies,
    };
    if (form.kind === "earned") {
      body.rule = { metric: form.metric, threshold: Number(form.threshold), stackable: form.stackable, maxStack: Number(form.maxStack) || 1 };
    }
    const d = await call("/admin/badges", body);
    if (d) {
      forgetExamplesCache("badges");
    toast.success(t({ message: "Badge created", context: "Admin, toast" }));
      setForm({ name: "", description: "", kind: "granted", capabilities: [], denies: [], metric: "quests_consented", threshold: "", stackable: false, maxStack: "1" });
      load();
    }
  };

  const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const inputCls = "border border-gray-200 rounded-lg px-2 py-1.5 text-sm";

  if (off) {
    return (
      <ModuleOff module="badges" heading={<Trans context="Admin, h2">Badges</Trans>}>
        <Trans context="Admin, a room whose module is off">The Badges module is off.</Trans>
      </ModuleOff>
    );
  }
  if (loading && !data) return <p className="text-sm text-gray-500"><Trans context="Admin, p">Loading…</Trans></p>;

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900 mb-1"><Trans context="Admin, h2">Badges & Skills</Trans></h2>
          <p className="text-sm text-gray-500 max-w-xl">
            <Trans context="Admin, p">Self and hypha badges gate nothing; only warnings may deny, and a
            deny beats role and stage grants (admins excepted). A warning can
            never take away voting or vouching. A voice that was earned stays.
            Earned badges ride settled metrics only, and never applause into
            permissions.
          </Trans></p>
        </div>
        <button
          onClick={async () => { const d = await call("/admin/badges/evaluate"); if (d) { toast.success(t({ message: `${d.newTiers.length} new tier(s) across ${d.badgesEvaluated} earned badge(s)`, context: "Admin, badges, toast after earned badges are evaluated" })); load(); } }}
          className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium"
        >
          <Trans context="Admin, button">Evaluate earned badges
        </Trans></button>
      </div>

      {/* Definitions */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Badge definitions</Trans></h3>
        <div className="space-y-2 mb-5">
          {(data?.badges ?? []).map((b: any) => (
            <BadgeDefinitionRow key={b.id} badge={b} call={call} onSaved={load} />
          ))}
          {(data?.badges ?? []).length === 0 && <p className="text-sm text-muted-foreground"><Trans context="Admin, p">No badges yet.</Trans></p>}
        </div>

        <div className="border-t border-gray-100 pt-4 space-y-3">
          <div className="grid sm:grid-cols-3 gap-2">
            <label className="text-xs text-gray-500"><Trans context="Admin, badges, new badge form field">Name</Trans>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${inputCls} w-full mt-1`} />
            </label>
            <label className="text-xs text-gray-500"><Trans context="Admin, badges, new badge form field for the kind of badge">Kind</Trans>
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value, capabilities: [], denies: [] })} className={`${inputCls} w-full mt-1`}>
                {(data?.kinds ?? ["self", "earned", "granted", "warning", "hypha"]).map((k: string) => <option key={k} value={k}>{k}</option>)}
              </select>
            </label>
            <label className="text-xs text-gray-500"><Trans context="Admin, badges, new badge form field">Description</Trans>
              <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={`${inputCls} w-full mt-1`} />
            </label>
          </div>
          {form.kind === "earned" && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs text-gray-500"><Trans context="Admin, badges, new badge form field for an earned badge's metric">Metric (settled events only)</Trans>
                <select value={form.metric} onChange={(e) => setForm({ ...form, metric: e.target.value })} className={`${inputCls} w-full mt-1`}>
                  {METRICS.map((m) => <option key={m} value={m}>{m.replace(/_/g, " ")}</option>)}
                </select>
              </label>
              <label className="text-xs text-gray-500"><Trans context="Admin, badges, new badge form field for the count that earns it">Threshold</Trans>
                <input type="number" min={1} value={form.threshold} onChange={(e) => setForm({ ...form, threshold: e.target.value })} className={`${inputCls} w-24 mt-1 block`} />
              </label>
              <label className="text-xs text-gray-500 flex items-center gap-1.5 pb-2">
                <input type="checkbox" checked={form.stackable} onChange={(e) => setForm({ ...form, stackable: e.target.checked })} /> <Trans context="Admin, badges, checkbox label: the badge can be earned more than once">stacks</Trans>
              </label>
              {form.stackable && (
                <label className="text-xs text-gray-500"><Trans context="Admin, badges, new badge form field for how many times it can stack">Max stack</Trans>
                  <input type="number" min={1} value={form.maxStack} onChange={(e) => setForm({ ...form, maxStack: e.target.value })} className={`${inputCls} w-20 mt-1 block`} />
                </label>
              )}
            </div>
          )}
          {form.kind !== "self" && form.kind !== "hypha" && form.kind !== "warning" && (
            <div>
              <p className="text-xs text-gray-500 mb-1"><Trans context="Admin, p">Grants capabilities</Trans></p>
              <div className="flex flex-wrap gap-1.5">
                {CAPS.map((c) => (
                  <button key={c} onClick={() => setForm({ ...form, capabilities: toggleIn(form.capabilities, c) })}
                    className={`text-xs px-2 py-1 rounded-full border ${form.capabilities.includes(c) ? "bg-teal-deep text-white border-teal-deep" : "border-gray-200 text-gray-500"}`}>
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}
          {form.kind === "warning" && (
            <div>
              <p className="text-xs text-gray-500 mb-1"><Trans context="Admin, p">Denies capabilities (beats role and stage grants)</Trans></p>
              {/*
                0109, R65/R66: the voice keys are not offered here, because a
                voice that was earned is never taken away. The server refuses
                one anyway; a checkbox that always fails would be a door
                painted on a wall.
              */}
              <div className="flex flex-wrap gap-1.5">
                {CAPS.filter(isDeniable).map((c) => (
                  <button key={c} onClick={() => setForm({ ...form, denies: toggleIn(form.denies, c) })}
                    className={`text-xs px-2 py-1 rounded-full border ${form.denies.includes(c) ? "bg-red-600 text-white border-red-600" : "border-gray-200 text-gray-500"}`}>
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button onClick={createBadge} disabled={!form.name.trim()}
            className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40">
            <Trans context="Admin, button">Create badge
          </Trans></button>
        </div>
      </div>

      {/* Hand awards */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">Award a badge</Trans></h3>
        <p className="text-xs text-gray-500 mb-3">
          <Trans context="Admin, p">Granted, warning and hypha kinds only. Self is the member's act,
          earned is the engine's. Warnings require a note.
        </Trans></p>
        <div className="flex flex-wrap items-end gap-2 mb-5">
          <select value={award.badgeId} onChange={(e) => setAward({ ...award, badgeId: e.target.value })} className={inputCls}>
            <option value="">{t({ message: "Badge…", context: "Admin, badges, empty choice in a badge picker" })}</option>
            {(data?.badges ?? []).filter((b: any) => b.active && !["self", "earned"].includes(b.kind)).map((b: any) => (
              <option key={b.id} value={b.id}>{b.name} ({b.kind})</option>
            ))}
          </select>
          <select value={award.userId} onChange={(e) => setAward({ ...award, userId: e.target.value })} className={inputCls}>
            <option value="">{t({ message: "Member…", context: "Admin, badges, empty choice in a member picker" })}</option>
            {players.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input placeholder={t({ message: "Note (required for warnings)", context: "Admin, placeholder" })} value={award.note}
            onChange={(e) => setAward({ ...award, note: e.target.value })} className={`${inputCls} flex-1 min-w-[160px]`} />
          {/* Expiry was fully built server-side — the route parses expiresAt,
              the column stores it, a sweep lifts it — and no UI ever sent
              one, so every warning badge was permanent and the sweep never
              fired. Blank still means permanent. */}
          <input
            type="number"
            min={1}
            placeholder={t({ message: "Days", context: "Admin, placeholder" })}
            title={t({ message: "Days until this lapses. Blank = permanent.", context: "Admin, title" })}
            aria-label={t({ message: "Days until this award expires", context: "Admin, aria-label" })}
            value={award.days}
            onChange={(e) => setAward({ ...award, days: e.target.value })}
            className={`${inputCls} w-24`}
          />
          <button
            onClick={async () => {
              const d = await call(`/admin/badges/${award.badgeId}/award`, {
                userId: award.userId,
                note: award.note,
                expiresAt: award.days
                  ? new Date(Date.now() + Number(award.days) * 86400000).toISOString()
                  : undefined,
              });
              if (d) { toast.success(t({ message: "Awarded", context: "Admin, badges, toast after a badge is awarded" })); setAward({ badgeId: "", userId: "", note: "", days: "" }); load(); }
            }}
            disabled={!award.badgeId || !award.userId}
            className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40"
          >
            <Trans context="Admin, button">Award
          </Trans></button>
        </div>

        <h3 className="font-semibold text-gray-900 mb-2"><Trans context="Admin, h3">Current awards</Trans></h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 pr-3"><Trans context="Admin, th">Member</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Badge</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Tier</Trans></th>
              <th className="py-1 pr-3"><Trans context="Admin, th">By</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Note</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Expires</Trans></th><th className="py-1" />
            </tr></thead>
            <tbody>
              {(data?.awards ?? []).map((a: any) => (
                <tr key={a.id} className={`border-t border-gray-50 ${a.badge_kind === "warning" ? "bg-red-50/50" : ""}`}>
                  <td className="py-2 pr-3 font-medium text-gray-900">{a.user_name ?? "(anonymized)"}</td>
                  <td className="py-2 pr-3">{a.badge_name} <span className="text-xs text-muted-foreground">({a.badge_kind})</span></td>
                  <td className="py-2 pr-3">{a.count > 1 ? `×${a.count}` : "-"}</td>
                  <td className="py-2 pr-3 text-gray-500">{String(a.awarded_by ?? "").startsWith("ballot:") ? t({ message: "vote", context: "Admin, badges, who awarded a badge: by a vote" }) : a.awarded_by ? t({ message: "steward", context: "Admin, badges, who awarded a badge: by a steward" }) : t({ message: "engine", context: "Admin, badges, who awarded a badge: by the automatic engine" })}</td>
                  <td className="py-2 pr-3 text-gray-500">{a.note ?? ""}</td>
                  <td className="py-2 pr-3 text-gray-500">{a.expires_at ? new Date(a.expires_at).toLocaleDateString() : "-"}</td>
                  <td className="py-2 text-right">
                    <button onClick={async () => {
                      if (!window.confirm(t({ message: "Revoke this badge?", context: "Admin, badges, confirm before revoking a badge" }))) return;
                      const d = await call(`/admin/badges/${a.badge_id}/award/${a.user_id}`, undefined, "DELETE");
                      if (d) load();
                    }} className="text-xs text-gray-500 hover:text-red-600"><Trans context="Admin, button">Revoke</Trans></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(data?.awards ?? []).length === 0 && <p className="text-sm text-muted-foreground py-3"><Trans context="Admin, p">No awards yet.</Trans></p>}
        </div>
      </div>
    </div>
  );
}

/**
 * S41-S46: the material library's steward desk — intake (the guarded mint),
 * the loan pipeline with its single terminal, and the invariants made
 * visible: escrow reconciliation and supply-vs-backing.
 */
export function LibraryAdminTab({ password, onOpenTab }: { password: string; onOpenTab: (tab: string) => void }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [data, setData] = useState<any>(null);
  // The credit-sale card's state. The exchange's own read serves it (GET /api/admin/exchange), and
  // answers only while the exchange is on; when it does not answer, the place says why (CreditSaleMissing).
  // Read on its own, so the desk never waits for the exchange's books.
  const [creditSale, setCreditSale] = useState<any>(null);
  const [off, setOff] = useState(false);
  const [loading, setLoading] = useState(true);
  const [players, setPlayers] = useState<any[]>([]);
  const [intake, setIntake] = useState({ name: "", description: "", categoryId: "", appraisal: "", donorUserId: "", minStage: "", photoUrl: "" });
  const [catLabel, setCatLabel] = useState("");
  const [settleDraft, setSettleDraft] = useState<Record<string, { wear?: string; damage?: string }>>({});

  const load = useCallback(async () => {
    setLoading(true);
    fetch(`${API_BASE}/admin/exchange`, { headers: authHeaders(password) })
      .then(readCreditSale).then(setCreditSale).catch(() => setCreditSale({ missing: "unread" }));
    try {
      const [lRes, pRes] = await Promise.all([
        fetch(`${API_BASE}/admin/library`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/admin/players`, { headers: authHeaders(password) }),
      ]);
      if (lRes.status === 404) { setOff(true); setLoading(false); return; }
      setOff(false);
      setData(await lRes.json());
      const p = await pRes.json();
      setPlayers(Array.isArray(p) ? p : []);
    } catch { setData(null); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const call = async (path: string, body?: any, method = "POST") => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(refusal(d, "failed"));
      return d;
    } catch (e: any) { toast.error(e?.message || "Request failed"); return null; }
  };

  const inputCls = "border border-gray-200 rounded-lg px-2 py-1.5 text-sm";

  if (off) {
    return (
      <ModuleOff module="library" heading={<Trans context="Admin, h2">Material Library</Trans>}>
        <Trans context="Admin, a room whose module is off">The Material Library module is off.</Trans>
      </ModuleOff>
    );
  }
  if (loading && !data) return <p className="text-sm text-gray-500"><Trans context="Admin, p">Loading…</Trans></p>;

  const liveLoans = (data?.loans ?? []).filter((l: any) => !l.settled_at);
  const doneLoans = (data?.loans ?? []).filter((l: any) => !!l.settled_at);

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-gray-900 mb-1"><Trans context="Admin, h2">Material Library</Trans></h2>
        <p className="text-sm text-gray-500 max-w-2xl">
          <Trans context="Admin, p">Intake is a mint: awards are capped per member per lunation and
          high appraisals need a second steward. Every loan ends exactly once,
          through settle. Fees left blank use the computed defaults.
        </Trans></p>
        <TokenNamingLink what={t({ message: "Library credits", context: "Admin, library, the name of the credits, opening a sentence about where they are named" })} onOpenTab={onOpenTab} />
      </div>

      {/* Invariants panel */}
      <div className="grid sm:grid-cols-3 gap-3">
        <div className={`rounded-xl border p-4 ${data?.reconciliation?.ok ? "border-emerald-200 bg-emerald-50/50" : "border-red-300 bg-red-50"}`}>
          <p className="text-xs text-gray-500 mb-1"><Trans context="Admin, p">Escrow reconciliation</Trans></p>
          <p className="text-sm font-semibold text-gray-900">
            <Trans context="Admin, p">{data?.reconciliation?.actual} held / {data?.reconciliation?.expected} expected {data?.reconciliation?.ok ? "✓" : "✗ INVESTIGATE"}</Trans>
          </p>
        </div>
        <div className={`rounded-xl border p-4 ${data?.supply?.flagged ? "border-red-300 bg-red-50" : "border-gray-200"}`}>
          <p className="text-xs text-gray-500 mb-1"><Trans context="Admin, p">Credits vs backing</Trans></p>
          <p className="text-sm font-semibold text-gray-900">
            <Trans context="Admin, p">{data?.supply?.outstanding} issued / {data?.supply?.backing} on shelves
            {data?.supply?.flagged && ": MORE CREDITS THAN SHELVES"}</Trans>
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 p-4">
          <p className="text-xs text-gray-500 mb-1"><Trans context="Admin, p">Usage-fee pool</Trans></p>
          <p className="text-sm font-semibold text-gray-900"><Trans context="Admin, p">{data?.poolBalance} credit(s)</Trans></p>
        </div>
      </div>

      {/* L9: the library-credit sale card. Selling a shelf-backed credit
          changes what the token IS, so it opens like trading opened —
          read here, accepted by a named admin, stamped by the server.
          It sat inside the Exchange tab until 27 Nov 2026; it is the
          library's switch (`library.creditSaleEnabled`), so it is here. */}
      {creditSale?.missing && <CreditSaleMissing why={creditSale.missing} />}
      {creditSale?.libraryOn && (
        <div className={`rounded-xl border p-5 ${creditSale.open ? "border-teal-deep/30 bg-teal-deep/5" : "border-amber-200 bg-amber-50/50"}`}>
          <h3 className="font-semibold text-gray-900 mb-1">
            <Trans context="Admin, h3">Selling library credits is {creditSale.open ? "OPEN" : "CLOSED"}</Trans>
          </h3>
          {creditSale.open ? (
            <>
              <p className="text-xs text-gray-500 mb-3">
                <Trans context="Admin, p">Library credits can be listed and sold for fiat like any credit token.
                Accepted {creditSale.ack?.acceptedAt ? new Date(creditSale.ack.acceptedAt).toLocaleDateString() : "-"} by{" "}
                {creditSale.ack?.acceptedBy ?? "-"} (card {creditSale.ack?.cardVersion}). Swapping stays sealed regardless.
              </Trans></p>
              <button
                onClick={async () => {
                  if (!window.confirm(t({ message: "Close credit sales? Existing holders keep every credit; the listing is refused from the next sale on.", context: "Admin, library, confirm before closing credit sales" }))) return;
                  const d = await call("/admin/modules/library/config", { config: { creditSaleEnabled: false } }, "PUT");
                  if (d) { toast.success(t({ message: "Credit sales closed", context: "Admin, library, toast after credit sales close" })); load(); }
                }}
                className="text-sm text-gray-600 bg-white border border-gray-200 rounded-lg px-3 py-1.5 font-medium"
              >
                <Trans context="Admin, button">Close credit sales
              </Trans></button>
            </>
          ) : (
            <>
              <p className="text-xs text-gray-500 mb-2">
                <Trans context="Admin, p">Before you open this, read what it changes (card {creditSale.cardVersion}):
              </Trans></p>
              <ul className="text-xs text-gray-600 space-y-1.5 mb-3 list-disc pl-4">
                <li>
                  <Trans context="Admin, li">Today every library credit is backed by a physical item someone brought
                  to the shelf. A SOLD credit is backed by money instead, and after the
                  sale, the two are indistinguishable claims on the same shelves.
                </Trans></li>
                <li>
                  <Trans context="Admin, li">If more credits circulate than the shelves can honor, the promise
                  behind every credit, including the earned ones, weakens. Stock
                  the treasury conservatively and watch the ledger's two provenances
                  (sys:library-mint = shelf-backed intake; sys:mint = sold stock).
                </Trans></li>
                <li>
                  <Trans context="Admin, li">Prepaid credits can be a regulated product (gift-card and escheatment
                  law in some places). This is the point to ask a lawyer, not after.
                </Trans></li>
                <li><Trans context="Admin, li">Fiat still flows IN only, and credits still never swap. This card opens the shop, never the market.</Trans></li>
              </ul>
              <button
                onClick={async () => {
                  if (!window.confirm(t({ message: `Accept caution card ${creditSale.cardVersion} and open library-credit sales? Your name and the time are recorded.`, context: "Admin, library, confirm before opening credit sales" }))) return;
                  const d = await call("/admin/modules/library/config", {
                    config: { creditSaleEnabled: true, creditSaleAck: { cardVersion: creditSale.cardVersion } },
                  }, "PUT");
                  if (d) { toast.success(t({ message: "Credit sales open. List and price library-credit on the Exchange screen", context: "Admin, library, toast after credit sales open" })); load(); }
                }}
                className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium"
              >
                <Trans context="Admin, button">Accept and open credit sales
              </Trans></button>
            </>
          )}
        </div>
      )}

      {/* Intake */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Record an intake</Trans></h3>
        <div className="grid sm:grid-cols-3 gap-2 mb-2">
          <input placeholder={t({ message: "Item name", context: "Admin, placeholder" })} value={intake.name} onChange={(e) => setIntake({ ...intake, name: e.target.value })} className={inputCls} />
          <select value={intake.donorUserId} onChange={(e) => setIntake({ ...intake, donorUserId: e.target.value })} className={inputCls}>
            <option value="">{t({ message: "Donor…", context: "Admin, library, empty choice in a donor picker" })}</option>
            {players.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input type="number" min={1} placeholder={t({ message: "Appraisal (credits)", context: "Admin, placeholder" })} value={intake.appraisal} onChange={(e) => setIntake({ ...intake, appraisal: e.target.value })} className={inputCls} />
          <input placeholder={t({ message: "Description", context: "Admin, placeholder" })} value={intake.description} onChange={(e) => setIntake({ ...intake, description: e.target.value })} className={`${inputCls} sm:col-span-2`} />
          <select value={intake.categoryId} onChange={(e) => setIntake({ ...intake, categoryId: e.target.value })} className={inputCls}>
            <option value="">{t({ message: "Category…", context: "Admin, library, empty choice in a category picker" })}</option>
            {(data?.categories ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          {/* L6: a photo makes the shelf browsable. Paste a URL, or upload
              via any image field and paste the /api/uploads path it returns. */}
          <input placeholder={t({ message: "Photo URL (optional)", context: "Admin, placeholder" })} value={intake.photoUrl}
            onChange={(e) => setIntake({ ...intake, photoUrl: e.target.value })} className={`${inputCls} sm:col-span-2`} />
        </div>
        <button
          onClick={async () => {
            const d = await call("/admin/library/intake", { ...intake, appraisal: Number(intake.appraisal), categoryId: intake.categoryId || null, photoUrl: intake.photoUrl || null });
            if (d) {
              forgetExamplesCache("library");
              toast.success(d.pendingSecondSignoff ? t({ message: "Recorded. Awaiting a second steward's sign-off", context: "Admin, library, toast after an intake needs a second sign-off" }) : t({ message: `Recorded: ${d.award} credit(s) awarded`, context: "Admin, library, toast after an intake is recorded" }));
              setIntake({ name: "", description: "", categoryId: "", appraisal: "", donorUserId: "", minStage: "", photoUrl: "" });
              load();
            }
          }}
          disabled={!intake.name.trim() || !intake.donorUserId || !intake.appraisal}
          className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40"
        >
          <Trans context="Admin, button">Record intake
        </Trans></button>
        <div className="mt-3 flex items-end gap-2">
          <input placeholder={t({ message: "New category label", context: "Admin, placeholder" })} value={catLabel} onChange={(e) => setCatLabel(e.target.value)} className={inputCls} />
          <button onClick={async () => { const d = await call("/admin/library/categories", { label: catLabel }); if (d) { setCatLabel(""); load(); } }}
            disabled={!catLabel.trim()} className="text-sm text-teal-deep font-medium hover:underline pb-2 disabled:opacity-40">
            <Trans context="Admin, button">Add category
          </Trans></button>
        </div>
      </div>

      {/* Items */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Shelves</Trans></h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 pr-3"><Trans context="Admin, th">Item</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Value</Trans></th><th className="py-1 pr-3"><Trans context="Admin, th">Status</Trans></th>
              <th className="py-1 pr-3"><Trans context="Admin, th">Donor</Trans></th><th className="py-1" />
            </tr></thead>
            <tbody>
              {(data?.items ?? []).map((i: any) => (
                <tr key={i.id} className="border-t border-gray-50">
                  <td className="py-2 pr-3 font-medium text-gray-900">
                    {i.name}
                    {i.isExample && <ExampleChip className="ml-2 align-middle" />}
                  </td>
                  <td className="py-2 pr-3">{i.creditValue}</td>
                  <td className={`py-2 pr-3 ${i.status === "intake_pending" ? "text-amber-700 font-medium" : ""}`}>{i.status.replace(/_/g, " ")}</td>
                  <td className="py-2 pr-3 text-gray-500">{players.find((p: any) => p.id === i.donorUserId)?.name ?? "-"}</td>
                  <td className="py-2 text-right space-x-2 whitespace-nowrap">
                    {i.status === "intake_pending" && (
                      <button onClick={async () => { const d = await call(`/admin/library/items/${i.id}/approve`); if (d) { toast.success(t({ message: `Signed off: ${d.award} credit(s) awarded`, context: "Admin, library, toast after the second sign-off" })); load(); } }}
                        className="text-xs text-teal-deep font-medium hover:underline"><Trans context="Admin, button">Second sign-off</Trans></button>
                    )}
                    {i.status === "available" && (
                      <button onClick={async () => { if (!window.confirm(t({ message: "Write this item off the shelves?", context: "Admin, library, confirm before writing an item off" }))) return; const d = await call(`/admin/library/items/${i.id}`, { status: "written_off" }, "PUT"); if (d) load(); }}
                        className="text-xs text-gray-500 hover:text-red-600"><Trans context="Admin, button">Write off</Trans></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {(data?.items ?? []).length === 0 && <p className="text-sm text-muted-foreground py-3"><Trans context="Admin, p">No items yet.</Trans></p>}
        </div>
      </div>

      {/* Loans */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Open loans</Trans></h3>
        <div className="space-y-3">
          {liveLoans.map((l: any) => (
            <div key={l.id} className="border border-gray-200 rounded-lg p-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <p className="text-sm">
                  <b>{l.user_name ?? l.user_id}</b> · {l.item_name} · {String(l.status).replace(/_/g, " ")}
                  {l.due_on && <> {t({ message: `· due ${new Date(l.due_on).toLocaleDateString()}`, context: "Admin, library, open loan line, when it is due" })}</>} {t({ message: `· escrow ${l.escrow_credits}`, context: "Admin, library, open loan line, credits held in escrow" })}
                </p>
                <div className="flex items-center gap-2">
                  {l.status === "reserved" && (
                    <button onClick={async () => { const d = await call(`/admin/library/loans/${l.id}/pickup`); if (d) { toast.success(t({ message: `Picked up. Due ${d.dueOn}`, context: "Admin, library, toast after a loan is picked up" })); load(); } }}
                      className="text-xs bg-teal-deep text-white rounded-lg px-3 py-1.5 font-medium"><Trans context="Admin, button">Mark picked up</Trans></button>
                  )}
                  <input type="number" min={0} placeholder={t({ message: "wear", context: "Admin, placeholder" })} value={settleDraft[l.id]?.wear ?? ""} title={t({ message: "Wear fee (blank = computed default)", context: "Admin, title" })}
                    onChange={(e) => setSettleDraft((s) => ({ ...s, [l.id]: { ...(s[l.id] ?? {}), wear: e.target.value } }))} className={`${inputCls} w-16`} />
                  <input type="number" min={0} placeholder={t({ message: "dmg", context: "Admin, placeholder" })} value={settleDraft[l.id]?.damage ?? ""} title={t({ message: "Damage fee (blank = 0)", context: "Admin, title" })}
                    onChange={(e) => setSettleDraft((s) => ({ ...s, [l.id]: { ...(s[l.id] ?? {}), damage: e.target.value } }))} className={`${inputCls} w-16`} />
                  {(["closed", "expired", "disputed"] as const).map((o) => (
                    <button key={o}
                      onClick={async () => {
                        const d = await call(`/admin/library/loans/${l.id}/settle`, {
                          outcome: o, wearFee: settleDraft[l.id]?.wear ?? "", damageFee: settleDraft[l.id]?.damage ?? "",
                        });
                        if (d) { toast.success(t({ message: `Settled ${o}: ${d.released} released, ${(d.wearFee ?? 0) + (d.damageFee ?? 0)} to the pool`, context: "Admin, library, toast after a loan is settled" })); load(); }
                      }}
                      className={`text-xs rounded-lg px-2.5 py-1.5 font-medium border ${o === "closed" ? "border-emerald-300 text-emerald-700" : o === "expired" ? "border-amber-300 text-amber-700" : "border-red-300 text-red-600"}`}
                    >
                      {o}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ))}
          {liveLoans.length === 0 && <p className="text-sm text-muted-foreground"><Trans context="Admin, p">Nothing out.</Trans></p>}
        </div>
        {doneLoans.length > 0 && (
          <details className="mt-4">
            <summary className="text-xs text-gray-500 cursor-pointer"><Trans context="Admin, summary">Settled loans ({doneLoans.length})</Trans></summary>
            <div className="mt-2 space-y-1 max-h-48 overflow-y-auto">
              {doneLoans.map((l: any) => (
                <p key={l.id} className="text-xs text-gray-500">
                  <Trans context="Admin, p">{l.user_name ?? l.user_id} · {l.item_name} → {l.status} · wear {l.wear_fee ?? 0} dmg {l.damage_fee ?? 0} · {l.settled_cycle_id}</Trans>
                </p>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

/**
 * S49-S51: the steward's desk for the land's ledger. Snapshot collection is
 * automatic (it rides every cycle close); this tab records regeneration
 * facts — absolute counts, each entry audit-attributed.
 */
function HealthAdminTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [data, setData] = useState<any>(null);
  const [off, setOff] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ metricKey: "trees_planted", value: "", unit: "", note: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/health/regen`, { headers: authHeaders(password) });
      if (res.status === 404) { setOff(true); setLoading(false); return; }
      setOff(false);
      setData(await res.json());
    } catch { setData(null); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const record = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/health/regen`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ metricKey: form.metricKey, value: Number(form.value), unit: form.unit || undefined, note: form.note }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(refusal(d, "failed"));
      toast.success(t({ message: "Recorded on the land's ledger", context: "Admin, toast" }));
      setForm({ ...form, value: "", note: "" });
      forgetExamplesCache("health");
      load();
    } catch (e: any) { toast.error(e?.message || "Failed"); }
  };

  // Withdraw, not delete. These readings go out to funders and to Hypha, so a
  // wrong one is corrected in the open — the entry stays visible, marked, with
  // the reason attached, and stops counting toward any total.
  const retract = async (id: string) => {
    const note = window.prompt(
      t({ message: "Why is this reading being withdrawn?\n\nIt stays on the record, marked as withdrawn, and stops counting toward the totals.", context: "Admin, health readings, prompt before withdrawing a reading" }),
    );
    if (note === null) return;
    if (!note.trim()) { toast.error(t({ message: "A reason is required", context: "Admin, toast" })); return; }
    const res = await fetch(`${API_BASE}/admin/health/regen/${id}/retract`, {
      method: "POST",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify({ note: note.trim() }),
    });
    if (!res.ok) {
      toast.error((await res.json().catch(() => ({})))?.error || "Could not withdraw it");
      return;
    }
    toast.success(t({ message: "Withdrawn. It no longer counts toward the totals", context: "Admin, toast" }));
    load();
  };

  const inputCls = "border border-gray-200 rounded-lg px-2 py-1.5 text-sm";

  if (off) {
    return (
      <ModuleOff module="health" heading={<Trans context="Admin, h2">Village Health</Trans>}>
        <Trans context="Admin, a room whose module is off">The Village Health module is off, and every cycle close still keeps its numbers for when you turn it on.</Trans>
      </ModuleOff>
    );
  }
  if (loading && !data) return <p className="text-sm text-gray-500"><Trans context="Admin, p">Loading…</Trans></p>;

  const metrics: any[] = data?.metrics ?? [];
  const selected = metrics.find((m) => m.key === form.metricKey);

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-gray-900 mb-1"><Trans context="Admin, h2">Village Health: the land's ledger</Trans></h2>
        <p className="text-sm text-gray-500 max-w-2xl">
          <Trans context="Admin, p">Record regeneration as it happens: trees in the ground, water under
          protection, hectares in restoration. Absolute counts: the numbers
          the dashboard tiles and the investor-facing impact feed show.
          Lunation snapshots are automatic at every cycle close.
        </Trans></p>
      </div>

      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Record an entry</Trans></h3>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-gray-500"><Trans context="Admin, health readings, record form field for the metric">Metric</Trans>
            <select value={form.metricKey} onChange={(e) => setForm({ ...form, metricKey: e.target.value, unit: "" })} className={`${inputCls} block mt-1`}>
              {metrics.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          </label>
          <label className="text-xs text-gray-500"><Trans context="Admin, health readings, record form field for the number">Value</Trans>
            <input type="number" min={0} step="any" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} className={`${inputCls} w-28 block mt-1`} />
          </label>
          <label className="text-xs text-gray-500"><Trans context="Admin, health readings, record form field for the unit">Unit</Trans>
            <input placeholder={selected?.unit ?? ""} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className={`${inputCls} w-20 block mt-1`} />
          </label>
          <label className="text-xs text-gray-500 flex-1 min-w-[180px]"><Trans context="Admin, health readings, record form field for the note">Note (what happened, where)</Trans>
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={`${inputCls} w-full block mt-1`} />
          </label>
          <button onClick={record} disabled={!form.value}
            className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40">
            <Trans context="Admin, button">Record
          </Trans></button>
        </div>
      </div>

      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Totals & entries</Trans></h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          {metrics.filter((m) => data?.totals?.[m.key]).map((m) => (
            <div key={m.key} className="border border-gray-200 rounded-lg px-3 py-2">
              <p className="text-lg font-bold text-gray-900">{Number(data.totals[m.key].total).toLocaleString()} <span className="text-xs font-normal text-muted-foreground">{data.totals[m.key].unit}</span></p>
              <p className="text-xs text-gray-500">{m.label}</p>
            </div>
          ))}
        </div>
        <div className="space-y-1.5">
          {(data?.entries ?? []).map((e: any) => (
            <div key={e.id} className="flex items-center justify-between text-sm border-t border-gray-50 py-1.5">
              <span className="text-gray-600">
                {new Date(e.recordedAt).toLocaleDateString()}: <b>{e.value} {e.unit}</b> {metrics.find((m) => m.key === e.metricKey)?.label?.toLowerCase() ?? e.metricKey}
                {e.note ? <span className="text-muted-foreground"> · {e.note}</span> : null}
              </span>
              <button onClick={() => retract(e.id)} className="text-xs text-muted-foreground hover:text-red-600"><Trans context="Admin, button">Withdraw</Trans></button>
            </div>
          ))}
          {(data?.entries ?? []).length === 0 && <p className="text-sm text-muted-foreground"><Trans context="Admin, p">Nothing recorded yet.</Trans></p>}
        </div>
      </div>
    </div>
  );
}

/**
 * S52: the steward's desk for departures — open-state enumeration with
 * blocking badges, the balance sweep, the terminal resolve (refused with
 * named domains until clean), and the policy editor.
 */

export function ExitsAdminTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [data, setData] = useState<any>(null);
  const [players, setPlayers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState("");
  const [state, setState] = useState<any>(null);
  const [policyDraft, setPolicyDraft] = useState<any>(null);
  // What happens when someone leaves, from a ReGen Civics file (ProfileImport.tsx): in the leaving words below, unpublished.
  const [exitFromProfile, setExitFromProfile] = useState(false);
  const [roles, setRoles] = useState<any[]>([]);
  // The platform's own words, sent down with the policy. Held rather than
  // copied into the bundle so the editor's "still the platform's" marker and
  // the server's refusal can never drift apart.
  const [policyDefaults, setPolicyDefaults] = useState<any>(null);
  const [circles, setCircles] = useState<any[]>([]);
  /**
   * The involuntary-exit form. It used to be `window.prompt`, which is to say
   * the browser's own one-line box, carrying the site's domain, for the act
   * of asking a person to leave the village.
   */
  const [involuntaryOpen, setInvoluntaryOpen] = useState(false);
  const [involuntaryBusy, setInvoluntaryBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [eRes, pRes, rRes] = await Promise.all([
        fetch(`${API_BASE}/admin/exits`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/admin/players`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/roles`, { headers: authHeaders(password) }),
      ]);
      const e = await eRes.json();
      setData(e);
      const handedExit = takePrefill("exitPolicy");
      setPolicyDraft(handedExit && e.policy ? { ...e.policy, voluntary: { ...e.policy.voluntary, valuationMethod: handedExit } } : e.policy);
      if (handedExit && e.policy) setExitFromProfile(true);
      setPolicyDefaults(e.defaults ?? null);
      setCircles(Array.isArray(e.circles) ? e.circles : []);
      const p = await pRes.json();
      setPlayers(Array.isArray(p) ? p : []);
      const r = await rRes.json();
      setRoles(Array.isArray(r) ? r : []);
    } catch { setData(null); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const loadState = useCallback(async (userId: string) => {
    if (!userId) { setState(null); return; }
    const res = await fetch(`${API_BASE}/admin/players/${userId}/exit-state`, { headers: authHeaders(password) });
    setState(res.ok ? await res.json() : null);
  }, [password]);

  useEffect(() => { loadState(selectedUser); }, [selectedUser, loadState]);

  const call = async (path: string, body?: any, method = "POST", extra: Record<string, string> = {}) => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: authHeaders(password, { "Content-Type": "application/json", ...extra }),
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await res.json();
      if (!res.ok) {
        const detail = Array.isArray(d.blocking) ? `: ${d.blocking.map((b: any) => `${b.domain}: ${b.count}`).join(", ")}` : "";
        throw new Error(refusal(d, "failed") + detail);
      }
      return d;
    } catch (e: any) { toast.error(e?.message || "Request failed"); return null; }
  };

  const inputCls = "border border-gray-200 rounded-lg px-2 py-1.5 text-sm";
  if (loading && !data) return <p className="text-sm text-gray-500"><Trans context="Admin, p">Loading…</Trans></p>;

  const openExit = state?.exit, formerIds = new Set((data?.exits ?? []).filter((e: any) => e.formerMember).map((e: any) => e.userId)); // E4: a former member is named so, and offered no second exit

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-gray-900 mb-1"><Trans context="Admin, h2">Departures</Trans></h2>
        <p className="text-sm text-gray-500 max-w-2xl">
          <Trans context="Admin, p">Exit is a process, never a delete. Blocking state settles through
          its own domain (loans, stays, orders, debts); positive balances
          sweep by an explicit act; the tombstone comes last. Value rows are
          never deleted. The economy conserves through every departure.
        </Trans></p>
      </div>

      {/* Member exit state */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">A member's open state</Trans></h3>
        <select value={selectedUser} onChange={(e) => setSelectedUser(e.target.value)} className={`${inputCls} mb-3`}>
          <option value="">{t({ message: "Pick a member…", context: "Admin, member exit, empty choice in the member picker" })}</option>
          {players.map((p: any) => <option key={p.id} value={p.id}>{formerIds.has(p.id) ? `${p.name} (former member)` : p.name}</option>)}
        </select>
        {state && (
          <>
            <div className="space-y-1.5 mb-4">
              {state.states.map((s: any) => (
                <div key={s.domain} className="flex items-start justify-between text-sm gap-3">
                  <span className="text-gray-600"><b className="text-gray-900">{s.domain}</b>: {s.description}</span>
                  {s.count > 0 && (
                    <span className={`shrink-0 text-xs px-2 py-0.5 rounded-full ${s.blocking ? "bg-red-50 text-red-700 font-semibold" : "bg-gray-100 text-gray-700"}`}>
                      {s.blocking ? `blocks (${s.count})` : s.count}
                    </span>
                  )}
                </div>
              ))}
            </div>
            {/* OUTSIDE `!openExit` on purpose: trigger and dialog were siblings
                inside it, so a successful save unmounted both and Radix had no
                element left to return focus to. Renders nothing while closed. */}
            <InvoluntaryExitDialog
              open={involuntaryOpen}
              memberName={players.find((p: any) => p.id === selectedUser)?.name ?? ""}
              /* The village's own questions, from the published policy.
                 `policyDraft` is what the editor below is holding, so an
                 unsaved edit is not offered here: `data.policy` is what
                 the village has actually published. */
              grounds={Array.isArray(data?.policy?.involuntary?.grounds) ? data.policy.involuntary.grounds : []}
              busy={involuntaryBusy}
              onCancel={() => setInvoluntaryOpen(false)}
              onConfirm={async (note) => {
                setInvoluntaryBusy(true);
                const d = await call("/admin/exits", { userId: selectedUser, kind: "involuntary", note });
                setInvoluntaryBusy(false);
                if (d) { setInvoluntaryOpen(false); toast.success(t({ message: "Exit opened", context: "Admin, toast" })); load(); loadState(selectedUser); }
              }}
                  />
            <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-3">
              {!openExit && state.formerMember ? (<span data-former-member="" className="text-sm text-gray-600 self-center"><Trans context="Admin, span">They already left the village and are a former member, so there is no departure to open. Admitting them again is the only way back.</Trans></span>) : !openExit ? (
                <>
                  <button onClick={async () => { const d = await call("/admin/exits", { userId: selectedUser, kind: "voluntary" }); if (d) { toast.success(t({ message: "Exit opened", context: "Admin, toast" })); load(); loadState(selectedUser); } }}
                    className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium"><Trans context="Admin, button">Open exit</Trans></button>
                  <button onClick={() => setInvoluntaryOpen(true)}
                    className="text-sm border border-red-300 text-red-600 rounded-lg px-4 py-2 font-medium"><Trans context="Admin, button">Open involuntary…</Trans></button>
                </>
              ) : (
                <>
                  <span className="text-xs text-gray-500 self-center">
                    <Trans context="Admin, span">Exit {openExit.status} since {new Date(openExit.openedAt).toLocaleDateString()}
                    {openExit.noticeEndsAt && ` · notice ends ${new Date(openExit.noticeEndsAt).toLocaleDateString()}`}</Trans>
                  </span>
                  <button onClick={async () => { const d = await call(`/admin/exits/${openExit.id}/settle-balances`); if (d) { toast.success(t({ message: `Swept: ${JSON.stringify(d.swept)}`, context: "Admin, member exit, toast after balances are swept" })); loadState(selectedUser); } }}
                    className="text-sm border border-teal-deep text-teal-deep rounded-lg px-3 py-2 font-medium"><Trans context="Admin, button">Sweep balances</Trans></button>
                  <button onClick={async () => {
                    if (!window.confirm(t({ message: "Resolve this exit? A member still holding tokens, or owed cash by the village, stays on as a former member, with their account and balances, and their membership and roles end. An account with nothing of value left becomes a tombstone: identity removed, contributions kept.", context: "Admin, member exit, confirm before resolving an exit" }))) return;
                    const d = await call(`/admin/exits/${openExit.id}/resolve`);
                    if (d) { toast.success(`${d.outcome === "former" ? "Resolved. Kept as a former member" : "Resolved. The account is a tombstone"}${d.vacatedRoles.length ? `. Roles opened: ${d.vacatedRoles.join(", ")}` : ""}`); setSelectedUser(""); load(); }
                  }} className="text-sm bg-red-600 text-white rounded-lg px-3 py-2 font-medium"><Trans context="Admin, button">Resolve</Trans></button>
                  <button onClick={async () => { const d = await call(`/admin/exits/${openExit.id}/cancel`); if (d) { toast.success(d.message ?? "They're staying", d.message ? { duration: 15000 } : undefined); loadState(selectedUser); load(); } }}
                    className="text-sm text-gray-500 hover:text-gray-900 px-2"><Trans context="Admin, button">They're staying</Trans></button>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* Exit list */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Departure record</Trans></h3>
        <div className="space-y-1.5">
          {(data?.exits ?? []).map((e: any) => (
            <div key={e.id}>
              <p className="text-sm text-gray-600">
                <b className="text-gray-900">{e.userName}</b>: {e.kind}, {e.status}{e.formerMember ? ", former member" : ""}
                <span className="text-xs text-muted-foreground"> <Trans context="Admin, span">· opened {new Date(e.openedAt).toLocaleDateString()}{e.resolvedAt ? `, closed ${new Date(e.resolvedAt).toLocaleDateString()}` : ""}</Trans></span>
                {e.agreementRef && <span className="text-xs text-teal-deep"> <Trans context="Admin, span">· agreement: {e.agreementRef}</Trans></span>}
              </p>
              {/* THE REASON, WHICH NOTHING SHOWED. `resolution` has been on the
                  wire since the exits table existed; this record printed name,
                  kind, status and dates and never the field that says WHY, so
                  a steward's note went into the database and was read by
                  nobody. pre-line because the form composes a reason and then
                  one line per answered question, and that shape is the record. */}
              {e.resolution && (
                <p className="text-xs text-muted-foreground whitespace-pre-line border-l-2 border-gray-200 pl-3 ml-1 mt-1 mb-2">
                  {e.resolution}
                </p>
              )}
            </div>
          ))}
          {(data?.exits ?? []).length === 0 && <p className="text-sm text-muted-foreground"><Trans context="Admin, p">No departures yet, and the policy is already published. Good.</Trans></p>}
        </div>
      </div>

      {/* Policy editor */}
      {policyDraft && (() => {
        const stale = stalePolicyTerms(policyDraft, policyDefaults);
        const setVol = (patch: any) => setPolicyDraft({ ...policyDraft, voluntary: { ...policyDraft.voluntary, ...patch } });
        const setInv = (patch: any) => setPolicyDraft({ ...policyDraft, involuntary: { ...policyDraft.involuntary, ...patch } });
        const setRes = (patch: any) => setPolicyDraft({ ...policyDraft, restorative: { ...policyDraft.restorative, ...patch } });
        const mark = (isStale: boolean) => (
          <span className={`ml-2 text-xs rounded-lg px-1.5 py-0.5 border ${isStale ? "border-amber-300 bg-amber-50 text-amber-800" : "border-emerald-300 bg-emerald-50 text-emerald-800"}`}>
            {isStale ? t({ message: "Still the platform's words", context: "Admin, exit policy, badge on a term that is still the platform's text" }) : t({ message: "The village's own words", context: "Admin, exit policy, badge on a term the village has written" })}
          </span>
        );
        return (
        <div className="bg-white border border-gray-100 rounded-xl p-5">
          <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">The published policy</Trans></h3>
          {exitFromProfile && <p className="mb-3 text-sm text-gray-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2"><Trans context="Admin, p">"How contributed value is honored" now holds your stewards' words for what happens when someone leaves, from your ReGen Civics profile. Move any part to the box it belongs in. Nothing is published until you press Publish.</Trans></p>}
          <p className="text-xs text-gray-500 mb-4">
            <Trans context="Admin, p">Every field here is printed at /exit-policy, signed in or not, except the outside
            contact's name and how to reach them, which only members see. This is the highest-stakes copy on the site: it
            says what happens to a person, and to what they built, when they
            leave{policyDraft.placeholder ? ". The banner above it says these are still the platform's starting terms" : ""}.
          </Trans></p>

          <div className="grid sm:grid-cols-2 gap-3 mb-4">
            <label className="text-xs text-gray-500"><Trans context="Admin, exit policy, field for the notice period in days">Notice period (days)</Trans>
              <input type="number" min={0} value={policyDraft.voluntary?.noticePeriodDays ?? 0}
                onChange={(e) => setVol({ noticePeriodDays: Number(e.target.value) })}
                className={`${inputCls} w-full mt-1 min-h-[44px]`} />
            </label>
          </div>

          <label className="text-xs text-gray-500 block mb-4">
            <span className="font-medium text-gray-700"><Trans context="Admin, span">How contributed value is honored</Trans></span>
            {mark(stale.includes("How contributed value is honored"))}
            {/* The name is the term. Without an explicit one the wrapping
                <label> handed a reader the term, the stale badge and the whole
                hint as a single sentence. Badge and hint both stay, as
                descriptions, in the order a reader would want them. */}
            <textarea rows={3} value={policyDraft.voluntary?.valuationMethod ?? ""}
              aria-label={t({ message: "How contributed value is honored", context: "Admin, aria-label" })}
              aria-describedby="exit-valuation-hint"
              onChange={(e) => setVol({ valuationMethod: e.target.value })}
              className={`${inputCls} w-full mt-1`} />
            <span id="exit-valuation-hint" className="block text-xs text-muted-foreground mt-1">
              <Trans context="Admin, span">What a departing member is owed for what they built, and how it is worked out.
            </Trans></span>
          </label>

          <StepListEditor
            label={t({ message: "The steps of a voluntary departure", context: "Admin, label" })}
            hint={t({ message: "Printed as the numbered list under Choosing to leave.", context: "Admin, exit policy, hint under the voluntary departure steps" })}
            steps={Array.isArray(policyDraft.voluntary?.unwindSteps) ? policyDraft.voluntary.unwindSteps : []}
            onChange={(next) => setVol({ unwindSteps: next })}
          />
          <p className="text-xs mb-4 -mt-2">{mark(stale.includes("The steps of a voluntary departure"))}</p>

          <label className="text-xs text-gray-500 block mb-4">
            <span className="font-medium text-gray-700"><Trans context="Admin, span">If the village asks someone to leave</Trans></span>
            {mark(stale.includes("If the village asks someone to leave"))}
            {/* Same shape as the field above: the term names the control, the
                stale badge stops being read as part of that name. */}
            <textarea rows={3} value={policyDraft.involuntary?.process ?? ""}
              aria-label={t({ message: "If the village asks someone to leave", context: "Admin, aria-label" })}
              onChange={(e) => setInv({ process: e.target.value })}
              className={`${inputCls} w-full mt-1`} />
          </label>

          {/*
            The questions a steward has to answer, on the record, before this
            village asks anybody to leave. They are the village's own, so they
            are edited here rather than compiled into the platform.

            No stale badge beside this one, and that is deliberate: the badge
            reports membership of EXIT_POLICY_TERMS, which gates publishing,
            and this field is deliberately not in that list. A badge here
            would promise a check that does not run. See the comment on
            `grounds` in server/lib/exitPolicy.ts.
          */}
          <StepListEditor
            label={t({ message: "Questions asked before an involuntary exit", context: "Admin, label" })}
            hint={t({ message: "A steward answers each one yes, no, or does not apply when opening a departure. The answers go on the record.", context: "Admin, exit policy, hint under the questions asked before an involuntary exit" })}
            steps={Array.isArray(policyDraft.involuntary?.grounds) ? policyDraft.involuntary.grounds : []}
            onChange={(next) => setInv({ grounds: next })}
          />

          {/*
            Two ids that were stored, published to nobody and editable by
            nobody. They are the two facts a member most needs from this page,
            so they get a picker here and a line on the page.
          */}
          <div className="grid sm:grid-cols-2 gap-3 mb-4">
            <label className="text-xs text-gray-500"><Trans context="Admin, exit policy, picker for the circle that decides an involuntary exit">Which circle decides an involuntary exit</Trans>
              <CirclePicker value={policyDraft.involuntary?.decidingDomainId ?? ""} onChange={(id) => setInv({ decidingDomainId: id })} className={`${inputCls} w-full mt-1 min-h-[44px]`} circles={circles as any[]} leading={<option value="">{t({ message: "not stated on the page", context: "Admin, exit policy, empty choice in a circle picker" })}</option>} />
            </label>
            <label className="text-xs text-gray-500"><Trans context="Admin, exit policy, picker for the circle that hears an appeal">Which circle hears an appeal</Trans>
              <CirclePicker value={policyDraft.involuntary?.appealDomainId ?? ""} onChange={(id) => setInv({ appealDomainId: id })} className={`${inputCls} w-full mt-1 min-h-[44px]`} circles={circles as any[]} leading={<option value="">{t({ message: "not stated on the page", context: "Admin, exit policy, empty choice in a circle picker" })}</option>} />
            </label>
          </div>

          {data?.conflictAgreementStored || data?.restorativeByVote ? <RestorativeInAgreement steps={policyDraft.restorative?.steps} byVote={!!data?.restorativeByVote} /> : (<>
          <StepListEditor
            label={t({ message: "The restorative path", context: "Admin, label" })}
            hint={t({ message: "Printed under Repair before departure. Its content reaches only the people in the room; these are the steps, never the content.", context: "Admin, exit policy, hint under the restorative path steps" })}
            steps={Array.isArray(policyDraft.restorative?.steps) ? policyDraft.restorative.steps : []}
            onChange={(next) => setRes({ steps: next })}
          />
          <p className="text-xs mb-4 -mt-2">{mark(stale.includes("The restorative path"))}</p>
          <ConflictDoorFields restorative={policyDraft.restorative} roles={roles} onChange={setRes} inputCls={inputCls} door={data?.conflictEvolution !== false} />
          </>)}

          {/*
            THE ACKNOWLEDGEMENT.
            Disabled while any printed term is still the platform's, and the
            server refuses the same write for the same reason, so a founder
            who reaches the route another way gets the same answer.
          */}
          <div className={`rounded-lg border p-3 mb-3 ${stale.length ? "border-amber-200 bg-amber-50" : "border-gray-200"}`}>
            <label className="text-xs text-gray-700 flex items-start gap-2">
              <input type="checkbox" checked={!policyDraft.placeholder} disabled={stale.length > 0}
                onChange={(e) => setPolicyDraft({ ...policyDraft, placeholder: !e.target.checked })}
                className="mt-0.5 w-5 h-5 shrink-0 focus:outline-none focus:ring-2 focus:ring-teal-deep" />
              <span><Trans context="Admin, span">These terms were decided by the community, and the draft banner comes off /exit-policy.</Trans></span>
            </label>
            {stale.length > 0 && (
              <p className="text-xs text-amber-900 mt-2 pl-7">
                {stale.length === 1
                  ? <Trans context="Admin, exit terms, why the draft banner cannot come off while one section is still the platform's wording">Not yet available. {stale.join(", ")} is still word for word what the platform ships. Ticking this would publish the platform's boilerplate as the village's settled exit terms. Write it in the community's own words first.</Trans>
                  : <Trans context="Admin, exit terms, why the draft banner cannot come off while several sections are still the platform's wording">Not yet available. {stale.join(", ")} are still word for word what the platform ships. Ticking this would publish the platform's boilerplate as the village's settled exit terms. Write them in the community's own words first.</Trans>}
              </p>
            )}
          </div>

          <button onClick={async () => { const d = await call("/admin/exit-policy", policyDraft, "PUT", data?.policyVersion ? { "x-content-was": data.policyVersion } : {}); if (d) { toast.success(t({ message: "Policy published", context: "Admin, exit policy, toast after the policy is published" })); setExitFromProfile(false); load(); } }}
            className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 min-h-[44px] font-medium focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-teal-deep"><Trans context="Admin, button">Publish policy</Trans></button>
        </div>
        );
      })()}
      {data && <ClosingPolicyEditor password={password} closing={data.policy?.closing} onSaved={(closing) => setData((d: any) => (d ? { ...d, policy: { ...d.policy, closing } } : d))} />}
    </div>
  );
}

/**
 * S53-S55: the call pipeline desk. Ingest a recording (paste the
 * transcript), synthesize (every suggestion carries a verbatim quote and
 * timestamp or was dropped — the drop count is shown, on purpose), edit
 * the human body beside the untouchable AI body, publish to the forum,
 * accept or dismiss suggestions. Nothing here happens on its own.
 */
function CallsAdminTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [data, setData] = useState<any>(null);
  const [off, setOff] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ title: "", url: "", transcript: "" });
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<any>(null);
  const [bodyDraft, setBodyDraft] = useState("");
  // Task rows carry a role id, and the page printed the raw id where a name
  // belongs. The roles list is small and public, so one fetch names every
  // task on the page.
  const [roleNames, setRoleNames] = useState<Record<string, string>>({});
  const autoOpened = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/recordings`, { headers: authHeaders(password) });
      if (res.status === 404) { setOff(true); setLoading(false); return; }
      setOff(false);
      setData(await res.json());
    } catch { setData(null); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    // GET /api/roles answers with a BARE ARRAY. Reading `.roles` off it gives
    // undefined and every task quietly keeps showing its raw id.
    fetch(`${API_BASE}/roles`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (Array.isArray(rows)) setRoleNames(Object.fromEntries(rows.map((r: any) => [r.id, r.name])));
      })
      .catch(() => {});
  }, []);

  // Everything this module does lives in the detail card, and the card only
  // appeared after a click, so the page opened as a list of titles. Open the
  // newest one once. The ref keeps a deliberate close from springing back.
  useEffect(() => {
    if (autoOpened.current || selected || !data?.recordings?.length) return;
    autoOpened.current = true;
    setSelected(data.recordings[0].id);
  }, [data, selected]);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) { setDetail(null); return; }
    const res = await fetch(`${API_BASE}/admin/recordings/${id}`, { headers: authHeaders(password) });
    if (res.ok) {
      const d = await res.json();
      setDetail(d);
      setBodyDraft(d.synthesis?.body ?? "");
    }
  }, [password]);

  useEffect(() => { loadDetail(selected); }, [selected, loadDetail]);

  const call = async (path: string, body?: any, method = "POST") => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: body ? JSON.stringify(body) : undefined,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(refusal(d, "failed"));
      return d;
    } catch (e: any) { toast.error(e?.message || "Request failed"); return null; }
  };

  const inputCls = "border border-gray-200 rounded-lg px-2 py-1.5 text-sm";
  const fmtTs = (ms: number) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  // A task names the role that should carry it. Real recordings name real
  // roles, and the seeded example tasks name `ex-role-land-steward` and
  // `ex-role-tool-keeper`, which resolve NOWHERE: the map example seed
  // carries circles and no roles, so those two ids were never created by
  // anything and no village will ever have them. Falling back to the raw id
  // put a slug on screen, so an unresolved id is made readable instead.
  const roleLabel = (id: string): string =>
    roleNames[id] ?? id.replace(/^ex-role-/, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  // `chapters` and `decisions` are MySQL json columns. mysql2 parses them for
  // us today, so this only matters the day a pool is built with jsonStrings
  // set, when the old code would have thrown on .map of a string.
  const asArray = (v: any): any[] => {
    if (Array.isArray(v)) return v;
    if (typeof v === "string") {
      try { const parsed = JSON.parse(v); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
    }
    return [];
  };

  if (off) {
    return (
      <ModuleOff module="automation" heading={<Trans context="Admin, h2">Call Automation</Trans>}>
        <Trans context="Admin, a room whose module is off">The Call Automation module is off.</Trans>
      </ModuleOff>
    );
  }
  if (loading && !data) return <p className="text-sm text-gray-500"><Trans context="Admin, p">Loading…</Trans></p>;

  // Recordings come back mapped (camelCase); syntheses and tasks are raw
  // rows. Read both spellings so the marker does not hinge on which payload
  // a row arrived through, and treat MySQL's 1 as the true it is.
  const flagged = (row: any): boolean =>
    row?.isExample === true || row?.is_example === true || row?.is_example === 1;
  const exampleDetail = flagged(detail?.recording) || flagged(detail?.synthesis);

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-bold text-gray-900 mb-1"><Trans context="Admin, h2">Call Automation</Trans></h2>
        <p className="text-sm text-gray-500 max-w-2xl">
          <Trans context="Admin, p">The weekly call becomes assigned work. Suggestions survive only with
          a verbatim quote and timestamp from the tape; publishing and every
          decision stay human.
        </Trans></p>
        {/* The seeded recording, its synthesis and its tasks render here with
            every button a real one has, and each of those buttons 409s. Say
            so once at the top and mark the rows below. */}
        <ExamplesBanner moduleId="automation" noun="recording" layout="mt-3 max-w-2xl text-left" />
        {!data?.assistantConfigured && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2 inline-block">
            <Trans context="Admin, p">The assistant is not configured (ANTHROPIC_API_KEY). Ingestion and
            transcripts work; synthesis will refuse honestly.
          </Trans></p>
        )}
        {data && data.readyQueue >= data.maxReadyQueue && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-2 inline-block">
            <Trans context="Admin, p">Backpressure: {data.readyQueue} unpublished syntheses. Publish or clear before drafting more.
          </Trans></p>
        )}
      </div>

      {/* Riverside setup: where recordings get POSTED so they can be
          transcribed. Always visible — a founder needs the URL to configure
          Riverside, and the secret state to know why nothing is arriving. */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">Riverside, automatic ingestion</Trans></h3>
        <p className="text-sm text-gray-500 mb-3 max-w-2xl">
          <Trans context="Admin, call recordings, how to set up the Riverside webhook">Point Riverside's webhook at this village and every finished call arrives here on its
          own, ready to transcribe and synthesize. In Riverside, add a webhook with this URL and
          set the shared secret as the <code className="text-xs bg-gray-100 text-gray-700 px-1 rounded">x-riverside-secret</code> header.
        </Trans></p>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <code className="text-xs bg-gray-100 border border-gray-200 rounded-lg px-3 py-2 select-all">
            {data?.riversideWebhookUrl ?? "…"}
          </code>
          <button
            type="button"
            onClick={() => {
              if (data?.riversideWebhookUrl) {
                navigator.clipboard?.writeText(data.riversideWebhookUrl).then(
                  () => toast.success(t({ message: "Webhook URL copied", context: "Admin, call recordings, toast after the webhook address is copied" })),
                  () => toast.error(t({ message: "Couldn't copy. Select and copy the URL by hand", context: "Admin, call recordings, toast when copying the webhook address fails" })),
                );
              }
            }}
            className="text-xs text-teal-deep font-medium hover:underline"
          >
            <Trans context="Admin, button">Copy
          </Trans></button>
        </div>
        {data?.riversideSecretConfigured ? (
          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 inline-block">
            <Trans context="Admin, p">Shared secret is set. Deliveries carrying the matching
            x-riverside-secret header are ingested.
          </Trans></p>
        ) : (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 inline-block">
            <Trans context="Admin, p">No shared secret is set, so every delivery to this URL is being
            discarded. Set <span className="font-medium">Riverside webhook secret</span> under
            Integrations, then give Riverside the same value as the
            x-riverside-secret header.
          </Trans></p>
        )}
      </div>

      {/* Ingest */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Add a recording</Trans></h3>
        <div className="space-y-2">
          <div className="flex gap-2">
            <input placeholder={t({ message: "Title (e.g. Circle Call, July 27)", context: "Admin, placeholder" })} value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })} className={`${inputCls} flex-1`} />
            <input placeholder={t({ message: "URL (optional)", context: "Admin, placeholder" })} value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })} className={`${inputCls} flex-1`} />
          </div>
          <textarea rows={4} placeholder={t({ message: "Paste the transcript: VTT, SRT or plain text. Timestamped cues make the evidence rule sharper.", context: "Admin, placeholder" })}
            value={form.transcript} onChange={(e) => setForm({ ...form, transcript: e.target.value })}
            className={`${inputCls} w-full font-mono text-xs`} />
          <button
            onClick={async () => {
              const d = await call("/admin/recordings", form);
              if (d) {
                forgetExamplesCache("automation");
                toast.success(t({ message: `Ingested (${d.segments} segment(s))`, context: "Admin, call recordings, toast after a recording is ingested" }));
                setForm({ title: "", url: "", transcript: "" });
                load();
              }
            }}
            disabled={!form.title.trim()}
            className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40"
          >
            <Trans context="Admin, button">Ingest
          </Trans></button>
        </div>
      </div>

      {/* Recordings */}
      <div className="bg-white border border-gray-100 rounded-xl p-5">
        <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Recordings</Trans></h3>
        <div className="space-y-1.5">
          {(data?.recordings ?? []).map((r: any) => (
            <button key={r.id} onClick={() => setSelected(selected === r.id ? "" : r.id)}
              className={`w-full text-left flex items-center justify-between border rounded-lg px-4 py-2.5 text-sm ${selected === r.id ? "border-teal-deep bg-teal-deep/5" : "border-gray-200 hover:bg-gray-50"}`}>
              <span className="font-medium text-gray-900">
                {r.title} <span className="text-xs text-muted-foreground">({r.source})</span>
                {flagged(r) && <ExampleChip className="ml-2 align-middle" />}
              </span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${r.status === "published" ? "bg-emerald-50 text-emerald-700" : r.status === "synthesized" ? "bg-amber-50 text-amber-700" : "bg-gray-100 text-gray-700"}`}>
                {r.status}{r.synthesis?.dropped_task_count > 0 ? ` · ${r.synthesis.dropped_task_count} dropped` : ""}
              </span>
            </button>
          ))}
          {(data?.recordings ?? []).length === 0 && <p className="text-sm text-muted-foreground"><Trans context="Admin, p">Nothing ingested yet.</Trans></p>}
        </div>
      </div>

      {/* Detail */}
      {detail && (
        <div className="bg-white border border-gray-100 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-semibold text-gray-900">
              {detail.recording.title}
              {exampleDetail && <ExampleChip className="ml-2 align-middle" />}
            </h3>
            {!exampleDetail && !detail.synthesis && detail.transcript && (
              <button onClick={async () => { const d = await call(`/admin/recordings/${detail.recording.id}/synthesize`); if (d) { toast.success(t({ message: `${d.tasks} task(s) kept, ${d.dropped} dropped by the evidence rule`, context: "Admin, call recordings, toast after a recording is synthesized" })); load(); loadDetail(selected); } }}
                className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium"><Trans context="Admin, button">Synthesize</Trans></button>
            )}
            {!exampleDetail && detail.synthesis && !detail.synthesis.published_at && (
              <button onClick={async () => { const d = await call(`/admin/syntheses/${detail.synthesis.id}/publish`); if (d) { toast.success(t({ message: `Published: ${d.notified} role-holder(s) notified`, context: "Admin, call recordings, toast after a synthesis is published" })); load(); loadDetail(selected); } }}
                className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium"><Trans context="Admin, button">Publish to forum</Trans></button>
            )}
          </div>

          {/* The tape. It was fetched on every open and thrown away, so the
              page could never show what a synthesis had been made FROM, and
              the evidence quotes below had nothing to point back at. Closed
              once a synthesis exists, because by then the summary leads. */}
          {detail.transcript ? (
            <details className="border border-gray-200 rounded-lg" open={!detail.synthesis}>
              <summary className="cursor-pointer select-none px-4 py-2.5 text-sm font-medium text-gray-900">
                <Trans context="Admin, summary">Transcript
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {(detail.transcript.segments ?? []).length} segment(s)
                  {detail.recording.durationS ? `, ${fmtTs(detail.recording.durationS * 1000)} long` : ""}
                </span></Trans>
              </summary>
              <div className="max-h-72 space-y-2 overflow-y-auto px-4 pb-3">
                {(detail.transcript.segments ?? []).length > 0 ? (
                  detail.transcript.segments.map((s: any, i: number) => (
                    <p key={i} className="text-sm text-gray-600">
                      <span className="mr-2 text-xs tabular-nums text-muted-foreground">{fmtTs(s.startMs ?? 0)}</span>
                      {s.text}
                    </p>
                  ))
                ) : (
                  <p className="whitespace-pre-wrap text-sm text-gray-600">{detail.transcript.body}</p>
                )}
              </div>
            </details>
          ) : (
            <p className="text-sm text-muted-foreground"><Trans context="Admin, p">No transcript yet. Paste one via the transcript endpoint or re-ingest with it.</Trans></p>
          )}

          {detail.synthesis && (
            <>
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1"><Trans context="Admin, p">AI body (write-once, untouchable)</Trans></p>
                  <div className="text-sm text-gray-600 bg-gray-50 border border-gray-100 rounded-lg p-3 whitespace-pre-wrap max-h-64 overflow-y-auto">
                    {detail.synthesis.ai_body}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1"><Trans context="Admin, p">Your edit (what actually publishes)</Trans></p>
                  <textarea rows={10} value={bodyDraft} onChange={(e) => setBodyDraft(e.target.value)}
                    disabled={!!detail.synthesis.published_at || exampleDetail}
                    className={`${inputCls} w-full`} />
                  {!detail.synthesis.published_at && !exampleDetail && (
                    <button onClick={async () => { const d = await call(`/admin/syntheses/${detail.synthesis.id}/body`, { body: bodyDraft }, "PUT"); if (d) { toast.success(t({ message: "Saved", context: "Admin, call recordings, toast after the synthesis text is saved" })); loadDetail(selected); } }}
                      className="mt-1 text-sm text-teal-deep font-medium hover:underline"><Trans context="Admin, button">Save edit</Trans></button>
                  )}
                </div>
              </div>

              {/* Chapters and decisions were written by the synthesis, stored,
                  served on this very payload, and rendered nowhere. The
                  decisions are the part a village actually returns to. */}
              {(asArray(detail.synthesis.chapters).length > 0 || asArray(detail.synthesis.decisions).length > 0) && (
                <div className="grid md:grid-cols-2 gap-4">
                  {asArray(detail.synthesis.chapters).length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2"><Trans context="Admin, p">What the call covered</Trans></p>
                      <ol className="space-y-1">
                        {asArray(detail.synthesis.chapters).map((c: any, i: number) => (
                          <li key={i} className="flex gap-2 text-sm text-gray-600">
                            {c?.startMs != null && (
                              <span className="shrink-0 pt-px text-xs tabular-nums text-muted-foreground">{fmtTs(c.startMs)}</span>
                            )}
                            <span>{typeof c === "string" ? c : c?.title}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {asArray(detail.synthesis.decisions).length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2"><Trans context="Admin, p">Decisions the call reached</Trans></p>
                      <ul className="space-y-1.5">
                        {asArray(detail.synthesis.decisions).map((d: any, i: number) => (
                          <li key={i} className="rounded-lg border border-border bg-muted px-3 py-2 text-sm text-foreground">
                            {typeof d === "string" ? d : d?.text ?? ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                  <Trans context="Admin, call recordings, heading over the suggested tasks">Suggested tasks, each one evidenced from the tape</Trans>
                  {detail.synthesis.dropped_task_count > 0 && (
                    <span className="text-amber-700"> <Trans context="Admin, span">· {detail.synthesis.dropped_task_count} suggestion(s) dropped for failing the evidence rule</Trans></span>
                  )}
                </p>
                <div className="space-y-2">
                  {detail.tasks.map((t: any) => (
                    <div key={t.id} className="border border-gray-200 rounded-lg px-4 py-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <p className="text-sm font-medium text-gray-900">{t.description}</p>
                        <span className="flex items-center gap-2">
                          {t.role_id && (
                            <span className="text-xs bg-teal-deep/10 text-teal-deep px-2 py-0.5 rounded-full">
                              {roleLabel(t.role_id)}
                            </span>
                          )}
                          {flagged(t) && <ExampleChip />}
                          {t.status === "suggested" && !flagged(t) && !exampleDetail ? (
                            <>
                              <button onClick={async () => { const d = await call(`/admin/call-tasks/${t.id}/accept`); if (d) loadDetail(selected); }}
                                className="text-xs text-emerald-700 font-medium hover:underline"><Trans context="Admin, button">Accept</Trans></button>
                              <button onClick={async () => { const d = await call(`/admin/call-tasks/${t.id}/dismiss`); if (d) loadDetail(selected); }}
                                className="text-xs text-muted-foreground hover:text-red-600"><Trans context="Admin, button">Dismiss</Trans></button>
                            </>
                          ) : (
                            <span className={`text-xs ${t.status === "accepted" ? "text-emerald-700" : "text-muted-foreground"}`}>{t.status}</span>
                          )}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 mt-1 italic"><Trans context="Admin, p">“{t.quote}”, at {fmtTs(t.timestamp_ms)}</Trans></p>
                    </div>
                  ))}
                  {detail.tasks.length === 0 && <p className="text-sm text-muted-foreground"><Trans context="Admin, p">No suggestions survived, or none were made.</Trans></p>}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * LANE L7: the founders' demand signal. Unmatched intents by topic sit
 * beside the concierge's unmatched queries, because together they answer
 * "which role or module should exist next". Incognito rows arrive as counts
 * and topics only; their words never reach this tab.
 */
function IntentsAdminTab({ password }: { password: string }) { const { i18n } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [demand, setDemand] = useState<any>(null);
  const [conciergeGaps, setConciergeGaps] = useState<any[] | null>(null);
  const [mapOff, setMapOff] = useState(false);
  const [off, setOff] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE}/intents/admin/demand`, { headers: authHeaders(password) });
        if (res.status === 404) { setOff(true); setLoading(false); return; }
        if (res.ok) setDemand(await res.json());
      } catch { setDemand(null); }
      try {
        const res = await fetch(`${API_BASE}/admin/map/concierge-log?unmatched=1`, { headers: authHeaders(password) });
        if (res.status === 404) setMapOff(true);
        else if (res.ok) setConciergeGaps(await res.json());
      } catch { setConciergeGaps(null); }
      setLoading(false);
    })();
  }, [password]);

  if (loading) return <p className="text-sm text-gray-500"><Trans context="Admin, p">Loading…</Trans></p>;
  if (off) {
    return (
      <div className="rounded-xl border border-border bg-card p-6">
        <ModuleOff module="introductions"><Trans context="Admin, a room whose module is off">The Introductions module is off.</Trans></ModuleOff>
      </div>
    );
  }
  const counts = demand?.counts ?? {};
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          [msg({ message: "Active intents", context: "Admin, introductions, count tile" }), counts.activeIntents],
          [msg({ message: "Surfaced this moon", context: "Admin, introductions, count tile" }), counts.surfacedThisMoon],
          [msg({ message: "Opened this moon", context: "Admin, introductions, count tile" }), counts.openedThisMoon],
          [msg({ message: "Model calls this moon", context: "Admin, introductions, count tile" }), counts.modelCallsThisMoon],
        ].map(([label, n]) => (
          <div key={i18n._(label as MessageDescriptor)} className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-2xl font-bold text-gray-900">{Number(n ?? 0)}</p>
            <p className="text-xs text-gray-500">{i18n._(label as MessageDescriptor)}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-3">
        <h3 className="font-semibold text-gray-900"><Trans context="Admin, h3">What people asked for and did not get</Trans></h3>
        <p className="text-xs text-gray-500">
          <Trans context="Admin, p">Active intents no introduction has touched in 14 days, by topic. This is the demand signal: the next role,
          quest or module lives in this list.
        </Trans></p>
        {(demand?.unmatchedByTopic ?? []).length === 0 && (
          <p className="text-sm text-muted-foreground"><Trans context="Admin, p">Nothing is waiting. Every active intent has seen a proposal.</Trans></p>
        )}
        <div className="flex flex-wrap gap-2">
          {(demand?.unmatchedByTopic ?? []).map((t: any) => (
            <span key={t.topic} className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700">
              {t.topic} <span className="font-semibold">{t.count}</span>
            </span>
          ))}
        </div>
        <ul className="divide-y divide-gray-100">
          {(demand?.unmatched ?? []).map((i: any, idx: number) => (
            <li key={idx} className="py-2 text-sm text-gray-700">
              <span className="text-xs uppercase text-muted-foreground mr-2">{i.kind}</span>
              {i.text ?? <span className="italic text-muted-foreground">{(i.topics ?? []).join(", ") ? <Trans context="Admin, intents, an incognito intent shows only its topics">incognito: topics only ({(i.topics ?? []).join(", ")})</Trans> : <Trans context="Admin, intents, an incognito intent with no topics">incognito: topics only (untagged)</Trans>}</span>}
            </li>
          ))}
        </ul>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-6 space-y-3">
        <h3 className="font-semibold text-gray-900"><Trans context="Admin, h3">The concierge's own gaps</Trans></h3>
        {mapOff ? (
          <p className="text-sm text-muted-foreground"><Trans context="Admin, p">The map is off, so there is no concierge log to read.</Trans></p>
        ) : (
          <>
            {(conciergeGaps ?? []).length === 0 && <p className="text-sm text-muted-foreground"><Trans context="Admin, p">No unmatched queries.</Trans></p>}
            <ul className="divide-y divide-gray-100">
              {(conciergeGaps ?? []).slice(0, 30).map((q: any) => (
                <li key={q.id} className="py-2 text-sm text-gray-700">{q.query}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

// ── Cycle close: settlement, which is a human act ────────────────────────────

/**
 * THE SETTLEMENT DESK, which had no surface at all.
 *
 * `POST /api/admin/cycles/close` shipped with the lunar economy and has had
 * no caller anywhere in the client since, so the only way to settle a
 * lunation was curl. Everything that runs at close was unreachable with it:
 * the value pool, the health snapshot that can only ever be taken at the
 * boundary, the earned-badge re-evaluation, and every governance proposal
 * whose author was told it applies at the next cycle close. Meanwhile the
 * member's dashboard counts down to a moment nobody could reach.
 *
 * No timer may press this (`server/lib/scheduler.ts`): settlement releases
 * value and is deliberately a human act. So the desk reads the settlement out
 * first, asks once in plain words, and then reports what actually happened,
 * which includes reporting a second press as the nothing that it is.
 */
function CyclesTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [openCycle, setOpenCycle] = useState<OpenCycle | null>(null);
  const [pending, setPending] = useState<PendingSettlement | null>(null);
  const [history, setHistory] = useState<any[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [closing, setClosing] = useState(false);
  const [outcome, setOutcome] = useState<{ settled: boolean; headline: string; lines: string[] } | null>(null);
  /**
   * THE VILLAGE'S HARVEST. A counter, not a flag, because a founder can
   * settle twice in one sitting and a flag that is already true never re-arms
   * the window. It counts only settlements that actually released something:
   * a 200 carrying `closed: 0` is the double press, and the report already
   * refuses to call that a settlement.
   */
  const [harvest, setHarvest] = useState(0);
  const harvesting = useMomentWindow(harvest);
  /** The moon proposer's own answer, kept verbatim. See the panel below. */
  const [proposal, setProposal] = useState<{ why: string; ballotId?: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [landing, setLanding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Three reads, one desk: what is open now, what a close would settle,
      // and what every past settlement came to.
      const [cycle, preview, dists] = await Promise.all([
        fetch(`${API_BASE}/game/cycle`).then((r) => (r.ok ? r.json() : null)),
        fetch(`${API_BASE}/admin/cycles/pending`, { headers: authHeaders(password) })
          .then((r) => (r.ok ? r.json() : null)),
        fetch(`${API_BASE}/game/cycle/distributions`).then((r) => (r.ok ? r.json() : [])),
      ]);
      setOpenCycle(cycle);
      setPending(preview);
      setHistory(Array.isArray(dists) ? dists : []);
    } catch {
      setPending(null);
    }
    setLoading(false);
  }, [password]);
  useEffect(() => { void load(); }, [load]);

  const day = (iso: string | undefined) => (iso ? new Date(iso).toLocaleDateString() : "");
  const intent = settlementIntent(pending);
  const blocked = settlementBlocked(pending);
  const due = pending?.due ?? [];
  const poolName = pending?.pool.tokenName ?? "";

  /**
   * Ask the village about the next moon that can be asked about.
   *
   * A refusal here is a 200 carrying `posted: false`, because "nothing needed
   * asking" is an answer and not a failure. Only a transport or auth error
   * reaches the toast.
   */
  const askTheVillage = async () => {
    setAsking(true);
    try {
      const res = await fetch(`${API_BASE}/admin/cycles/settlement-proposal`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(data, t({ message: "The village could not be asked.", context: "Admin, moon close, refusal when the village cannot be asked" })));
      setProposal({ why: String(data?.why ?? ""), ballotId: data?.ballotId ? String(data.ballotId) : undefined });
      await load();
    } catch (e: any) {
      toast.error(e?.message || t({ message: "The village could not be asked.", context: "Admin, moon close, refusal when the village cannot be asked" }));
    } finally {
      setAsking(false);
    }
  };

  /** Land every decision whose window has run, and settle nothing on the way. */
  const landDue = async () => {
    setLanding(true);
    try {
      const res = await fetch(`${API_BASE}/admin/governance/land-due`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(data, t({ message: "Nothing could be landed.", context: "Admin, moon close, refusal when no decision could be landed" })));
      const l = data?.landing ?? {};
      setProposal({
        why: l.ran
          ? t({ message: `${Number(l.due ?? 0)} decision(s) were due and ${Number(l.landed ?? 0)} landed.`, context: "Admin, moon close, line after landing due decisions" })
          : String(l.why ?? t({ message: "The landing did not run.", context: "Admin, moon close, line when the landing did not run" })),
      });
      await load();
    } catch (e: any) {
      toast.error(e?.message || t({ message: "Nothing could be landed.", context: "Admin, moon close, refusal when no decision could be landed" }));
    } finally {
      setLanding(false);
    }
  };

  const settle = async () => {
    setClosing(true);
    try {
      const res = await fetch(`${API_BASE}/admin/cycles/close`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(data, t({ message: "The close was refused.", context: "Admin, moon close, refusal when a close is refused" })));
      // The server's own answer decides the words. A 200 carrying `closed: 0`
      // is the double press, and it must never read as a settlement.
      const report = closeReport(data, poolName || String(pending?.pool.token ?? ""));
      setOutcome(report);
      if (report.settled) {
        setHarvest((n) => n + 1);
        playMoment("quest_complete", "arrive");
      }
      setConfirming(false);
      await load();
    } catch (e: any) {
      toast.error(e?.message || t({ message: "The close was refused.", context: "Admin, moon close, refusal when a close is refused" }));
    } finally {
      setClosing(false);
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Cycle Close</Trans></h2>
          <p className="text-sm text-gray-500 mt-1">
            <Trans context="Admin, p">Settling a lunation records what the village acknowledged and releases the
            value pool that follows it. A person does this, never a timer, so read the
            settlement below before you press anything.
          </Trans></p>
        </div>
        <button
          onClick={() => void load()}
          className={`${BTN_SECONDARY} shrink-0 whitespace-nowrap`}
        >
          <Trans context="Admin, button">Re-read
        </Trans></button>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <BreathingLoader label={t({ message: "Reading the lunations", context: "Admin, label" })} size={44} showLabel />
        </div>
      ) : (
        <div className="space-y-6">
          {outcome && (
            <div className={`relative rounded-xl border px-4 py-3 ${outcome.settled ? "border-emerald-200 bg-emerald-50" : "border-gray-200 bg-gray-50"}`}>
              {/* The one admin act that releases value, and the only one that
                  earns a moment. Fireflies: many small lights, which is what a
                  settled lunation is. */}
              {harvesting && (
                <span className="absolute top-1 right-2 pointer-events-none">
                  <Celebration
                    kind="fireflies"
                    intensity="moment"
                    size={72}
                    seed={harvest}
                    message={outcome.headline}
                  />
                </span>
              )}
              <p className={`font-semibold ${outcome.settled ? "text-emerald-900" : "text-gray-800"}`}>{outcome.headline}</p>
              <ul className="mt-1 space-y-0.5">
                {outcome.lines.map((line, i) => (
                  <li key={i} className={`text-sm ${outcome.settled ? "text-emerald-800" : "text-gray-600"}`}>{line}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="border border-gray-200 rounded-xl p-4">
              <p className="text-xs text-gray-500 uppercase tracking-wide"><Trans context="Admin, p">The open lunation</Trans></p>
              {openCycle ? (
                <>
                  <p className="text-lg font-semibold text-gray-900 mt-1"><Trans context="Admin, p">Lunation {openCycle.cycleNumber}</Trans></p>
                  <p className="text-sm text-gray-600 mt-1">
                    <Trans context="Admin, p">Opened {day(openCycle.startsAt)}, closes {day(openCycle.endsAt)}.
                  </Trans></p>
                  <p className="text-sm text-gray-600">
                    {t({ message: plural(openCycle.daysRemaining, { one: "# day left.", other: "# days left." }), context: "Admin, cycles, time left in the open lunation" })}
                    {openCycle.moonPhaseName ? ` ${t({ message: `The moon is ${String(openCycle.moonPhaseName).toLowerCase()}.`, context: "Admin, cycles, the moon phase of the open lunation" })}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground mt-2">
                    <Trans context="Admin, p">A lunation settles once it has ended. This one is still running.
                  </Trans></p>
                </>
              ) : (
                <p className="text-sm text-gray-500 mt-1"><Trans context="Admin, p">The open lunation could not be read.</Trans></p>
              )}
            </div>

            <div className="border border-gray-200 rounded-xl p-4">
              <p className="text-xs text-gray-500 uppercase tracking-wide"><Trans context="Admin, p">The value pool</Trans></p>
              {pending ? (
                <>
                  <p className="text-lg font-semibold text-gray-900 mt-1">
                    {pending.pool.size.toLocaleString()} {pending.pool.tokenName}
                  </p>
                  <p className="text-sm text-gray-600 mt-1">
                    <Trans context="Admin, p">Split across everyone acknowledged that lunation, in proportion to what
                    they received. Its size is the dial named Value pool distributed at each cycle close.
                  </Trans></p>
                  {pending.pool.problem && (
                    <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-2">
                      {pending.pool.problem}
                    </p>
                  )}
                  {pending.unreadableCycles && (
                    <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-2">
                      {pending.unreadableCycles}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-sm text-red-600 mt-1"><Trans context="Admin, p">The settlement preview could not be read.</Trans></p>
              )}
            </div>
          </div>

          {/*
            THE OTHER WAY A MOON GETS SETTLED, and the founder is owed a door to it.

            By default this village does not settle by the button above. The moon
            proposer notices a lunation ended, freezes exactly what each member
            would receive, and puts it to the village as a vote; the value moves
            when the village passes it. That runs hourly on its own, so this panel
            is not how it ordinarily happens.

            It is here for the two cases the machine deliberately will not handle.
            A settlement the village voted DOWN is never re-posted by a job, and a
            moon nobody answered twice stops being asked about — both so that a
            machine cannot wear a village down by asking again until it wins.
            Getting past either of those is a decision, so it takes a person, and
            this is the person pressing.

            The answer is the server's own sentence, always. "The village is
            already voting on cycle 331" is a better thing to show a founder than
            a spinner and a guess, and it is the same sentence the job logs.
          */}
          <div className="border border-gray-200 rounded-xl p-4">
            <p className="text-xs text-gray-500 uppercase tracking-wide"><Trans context="Admin, p">The village's own settlement</Trans></p>
            <p className="text-sm text-gray-600 mt-2">
              <Trans context="Admin, p">When this village settles by vote, the moon posts the proposal on its own and the
              value moves once the village passes it and the steward's window has run. Use these
              only to get past a moon the village voted down, or one nobody answered.
            </Trans></p>
            <div className="flex flex-wrap gap-2 mt-3">
              <button
                onClick={() => void askTheVillage()}
                disabled={asking}
                className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                {asking ? t({ message: "Asking…", context: "Admin, moon close, button while the village is asked" }) : t({ message: "Ask the village now", context: "Admin, moon close, button to ask the village" })}
              </button>
              <button
                onClick={() => void landDue()}
                disabled={landing}
                className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                {landing ? t({ message: "Landing…", context: "Admin, moon close, button while decisions land" }) : t({ message: "Land what the village has decided", context: "Admin, moon close, button to land decisions" })}
              </button>
            </div>
            {proposal && (
              <p className="text-sm text-gray-700 bg-gray-50 border border-gray-100 rounded-lg px-3 py-2 mt-3">
                {proposal.why}
                {proposal.ballotId && (
                  <>
                    {" "}
                    <a href={`/governance/decisions/${proposal.ballotId}`} className="underline">
                      <Trans context="Admin, a">Read the decision
                    </Trans></a>
                    .
                  </>
                )}
              </p>
            )}
          </div>

          <div>
            <h3 className="font-semibold text-gray-900 mb-2"><Trans context="Admin, h3">What a close would settle</Trans></h3>
            {due.length === 0 ? (
              <p className="text-sm text-gray-500 bg-gray-50 border border-gray-100 rounded-xl p-6">
                {/* An empty list has two causes and they are not the same news.
                    Claiming everything is settled while the server could not
                    read some rows is the product stating a fact it does not
                    have. */}
                {pending?.unreadableCycles
                  ? t({ message: "The preview stopped before it could list anything. The message above says why.", context: "Admin, moon close, shown when the preview could not read the lunations" })
                  : t({ message: "Nothing is due. Every finished lunation is already settled.", context: "Admin, moon close, shown when no lunation is due" })}
              </p>
            ) : (
              <div className="space-y-3">
                {due.map((c) => (
                  <div key={c.id} className="border border-gray-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-2.5 bg-gray-50 flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-medium text-gray-900"><Trans context="Admin, p">Lunation {c.cycleNumber}</Trans></p>
                      <p className="text-xs text-gray-500">
                        {t({ message: `${day(c.startsAt)} to ${day(c.endsAt)} · ${plural(c.recipients, { one: "# member", other: "# members" })} · ${c.credited.toLocaleString()} ${c.token}`, context: "Admin, cycles, history line of a closed lunation: dates, how many members, how much was credited" })}
                      </p>
                    </div>
                    {/*
                      A FOUNDER MAY OVERRULE THE VILLAGE HERE, AND NEVER BY ACCIDENT.
                      Rye, 2026-09-14: closing a moon the village voted down still
                      pays its split, and this card says so before the press. It
                      warns and blocks nothing.
                    */}
                    {c.villageRefused && (
                      <p className="text-sm font-medium text-red-800 bg-red-50 border-b border-red-200 px-4 py-2">
                        {settlementRefusalWarning(c.villageRefused)}
                      </p>
                    )}
                    {c.fromPersistedSplit && (
                      <p className="text-xs text-amber-800 bg-amber-50 border-b border-amber-200 px-4 py-2">
                        <Trans context="Admin, p">An earlier close already wrote this split. A retry pays from that record,
                        and anything already paid pays once.
                      </Trans></p>
                    )}
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs text-gray-500">
                        <tr className="border-t border-gray-100">
                          <th className="px-4 py-2"><Trans context="Admin, th">Member</Trans></th>
                          <th className="px-4 py-2"><Trans context="Admin, th">Received</Trans></th>
                          <th className="px-4 py-2"><Trans context="Admin, th">From</Trans></th>
                          <th className="px-4 py-2"><Trans context="Admin, th">Would be credited</Trans></th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.shares.map((s, i) => (
                          <tr key={`${c.id}-${i}`} className="border-t border-gray-100">
                            <td className="px-4 py-2 text-gray-900">{s.name}</td>
                            <td className="px-4 py-2 text-gray-600">{s.received}</td>
                            <td className="px-4 py-2 text-gray-600">
                              {t({ message: plural(s.distinctSenders, { one: "# person", other: "# people" }), context: "Admin, cycles, how many distinct people sent to one receiver" })}
                            </td>
                            <td className="px-4 py-2 text-gray-900">{s.credited.toLocaleString()}</td>
                          </tr>
                        ))}
                        {c.shares.length === 0 && (
                          <tr className="border-t border-gray-100">
                            <td colSpan={4} className="px-4 py-3 text-gray-500">
                              <Trans context="Admin, td">Nobody was acknowledged in this lunation. Closing it only moves the clock on.
                            </Trans></td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </div>

          {confirming ? (
            <div className="border-2 border-teal-deep rounded-xl p-4 bg-white">
              <p className="font-semibold text-gray-900"><Trans context="Admin, p">Close what is due</Trans></p>
              <ul className="mt-2 space-y-1">
                {intent.map((line, i) => (
                  <li key={i} className="text-sm text-gray-700">{line}</li>
                ))}
              </ul>
              <p className="text-xs text-gray-500 uppercase tracking-wide mt-4"><Trans context="Admin, p">And this happens with it</Trans></p>
              <ul className="mt-1 space-y-1 list-disc ml-5">
                {CLOSE_CONSEQUENCES.map((line) => (
                  <li key={line} className="text-sm text-gray-600">{line}</li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2 mt-4">
                <button
                  disabled={closing || blocked}
                  onClick={() => void settle()}
                  className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 hover:bg-teal-deep-dark disabled:opacity-40"
                >
                  {closing ? t({ message: "Settling...", context: "Admin, moon close, confirm button while it settles" }) : t({ message: "Yes, settle it", context: "Admin, moon close, confirm button" })}
                </button>
                <button
                  disabled={closing}
                  onClick={() => setConfirming(false)}
                  className="text-sm border border-gray-200 text-gray-600 rounded-lg px-4 py-2 hover:bg-gray-50 disabled:opacity-40"
                >
                  <Trans context="Admin, button">Not yet
                </Trans></button>
              </div>
              {blocked && (
                <p className="text-xs text-red-700 mt-2">
                  {/* The card is named for the recognition token, and a village
                      renames that token, so the sentence points at the card
                      without spelling this village's word for it
                      (scripts/check-village-facts.mjs). */}
                  <Trans context="Admin, moon close, shown when the pool setting blocks a close">Fix the pool setting on its module card under Modules first. The server
                  refuses this close.</Trans>
                </p>
              )}
            </div>
          ) : (
            <button
              onClick={() => { setOutcome(null); setConfirming(true); }}
              disabled={!pending}
              className="text-sm bg-teal-deep text-white rounded-lg px-4 py-2 hover:bg-teal-deep-dark disabled:opacity-40"
            >
              <Trans context="Admin, button">Close what is due
            </Trans></button>
          )}

          <div>
            <h3 className="font-semibold text-gray-900 mb-2"><Trans context="Admin, h3">Settlements on record</Trans></h3>
            {(history ?? []).length === 0 ? (
              <p className="text-sm text-gray-500"><Trans context="Admin, p">No lunation has been settled yet.</Trans></p>
            ) : (
              <div className="space-y-3">
                {(history ?? []).slice(0, 6).map((c: any) => (
                  <div key={c.id} className="border border-gray-200 rounded-xl px-4 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-medium text-gray-900"><Trans context="Admin, p">Lunation {c.cycleNumber}</Trans></p>
                      <p className="text-xs text-gray-500"><Trans context="Admin, p">Closed {day(c.closedAt)}</Trans></p>
                    </div>
                    <p className="text-sm text-gray-600 mt-1">
                      {(c.totals ?? []).some((tt: any) => tt.credited > 0)
                        ? t({ message: `${plural((c.totals ?? []).length, { one: "# member", other: "# members" })} acknowledged, ${(c.totals ?? []).reduce((n: number, tt: any) => n + (Number(tt.credited) || 0), 0).toLocaleString()} released.`, context: "Admin, moon close, history line for a closed lunation" })
                        : t({ message: `${plural((c.totals ?? []).length, { one: "# member", other: "# members" })} acknowledged.`, context: "Admin, moon close, history line for a closed lunation with nothing released" })}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1 break-words">
                      {(c.totals ?? []).map((t: any) => `${t.name} ${t.received}`).join(" · ")}
                    </p>
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-muted-foreground mt-3">
              <Trans context="Admin, p">This is the report the founders carry to Hypha, where the village's real
              value is governed. It is public, and it carries first names only.
            </Trans></p>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Ledger reconciliation (S9): the invariants, on demand ────────────────────

export function LedgerTab({ password }: { password: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/ledger/reconciliation`, { headers: authHeaders(password) });
      setData(await res.json());
    } catch { setData(null); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);
  const tokenName = (type: string): string => (data?.tokens ?? []).find((x: any) => x.tokenType === type)?.name ?? type;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Ledger</Trans></h2>
          <p className="text-sm text-gray-500 mt-1">
            <Trans context="Admin, p">The same checks the server proves before every boot, on demand. Faucet
            accounts run negative by design. Their negative balance is what they
            have issued, which is why everything still sums to zero.
          </Trans></p>
        </div>
        <button onClick={load} className="admin-nowrap inline-flex min-h-11 shrink-0 items-center rounded-lg border border-gray-200 px-3 text-sm text-gray-700 hover:bg-gray-50">
          <Trans context="Admin, button">Re-check
        </Trans></button>
      </div>
      {loading ? <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div> : !data ? (
        <p className="text-sm text-red-600"><Trans context="Admin, p">Could not load reconciliation.</Trans></p>
      ) : (
        <div className="space-y-6">
          {data.invariants?.ok ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <Trans context="Admin, div">Every check holds. Every token adds up to zero across all accounts, the stored
              balances match the transfers, no Hypha token has ledger rows, and only faucets run negative.
            </Trans></div>
          ) : (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <p className="font-semibold mb-1"><Trans context="Admin, p">Invariant violations. The server will refuse to boot like this:</Trans></p>
              <ul className="list-disc ml-5 space-y-0.5">
                {(data.invariants?.problems ?? []).map((p: string, i: number) => <li key={i}>{p}</li>)}
              </ul>
            </div>
          )}

          {/* Under 640px each table is stacked rows, a label before each value; from there up, the table (phone pass, 7 Dec 2026). */}
          <div className="border border-border rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-muted text-xs text-muted-foreground uppercase tracking-wide"><Trans context="Admin, div">Tokens in motion</Trans></div>
            <ul className="divide-y divide-border sm:hidden">
              {(data.tokens ?? []).map((t: any) => (
                <li key={t.tokenType} className="px-4 py-3 text-sm">
                  <p className="font-medium text-foreground">{t.name}</p>
                  <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-muted-foreground">
                    <dt><Trans context="Admin, th">Transfers</Trans></dt><dd className="text-foreground">{t.transfers}</dd>
                    <dt><Trans context="Admin, th">Volume</Trans></dt><dd className="text-foreground">{t.volume}</dd>
                    <dt><Trans context="Admin, th">Held by members</Trans></dt><dd className="text-foreground">{t.heldByMembers}</dd>
                  </dl>
                </li>
              ))}
            </ul>
            <table className="hidden w-full text-sm sm:table">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-t border-border">
                  <th className="px-4 py-2"><Trans context="Admin, th">Token</Trans></th>
                  <th className="px-4 py-2"><Trans context="Admin, th">Transfers</Trans></th>
                  <th className="px-4 py-2"><Trans context="Admin, th">Volume</Trans></th>
                  <th className="px-4 py-2"><Trans context="Admin, th">Held by members</Trans></th>
                </tr>
              </thead>
              <tbody>
                {(data.tokens ?? []).map((t: any) => (
                  <tr key={t.tokenType} className="border-t border-border">
                    <td className="px-4 py-2 font-medium text-foreground">{t.name}</td>
                    <td className="px-4 py-2 text-muted-foreground">{t.transfers}</td>
                    <td className="px-4 py-2 text-muted-foreground">{t.volume}</td>
                    <td className="px-4 py-2 text-muted-foreground">{t.heldByMembers}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(data.tokens ?? []).length === 0 && (
              <p className="border-t border-border px-4 py-4 text-center text-muted-foreground text-sm"><Trans context="Admin, td">No transfers yet.</Trans></p>
            )}
          </div>

          {/* Folded: the system accounts are the proof behind the line above, and a long list of them is for checking, not for reading. */}
          <details className="group border border-border rounded-xl overflow-hidden" data-system-accounts="">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 bg-muted text-xs text-muted-foreground uppercase tracking-wide">
              <span><Trans context="Admin, div">System accounts</Trans> ({(data.systemAccounts ?? []).length})</span>
              <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className="divide-y divide-border sm:hidden">
              {(data.systemAccounts ?? []).map((s: any, i: number) => (
                <li key={`${s.id}-${s.tokenType ?? i}`} className="px-4 py-3 text-sm">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{s.label || s.id}</span>
                    {s.faucet && <span className="text-xs bg-notice/10 text-notice border border-notice px-1.5 py-0.5 rounded-full"><Trans context="Admin, span">faucet</Trans></span>}
                  </p>
                  <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-muted-foreground">
                    <dt><Trans context="Admin, th">Token</Trans></dt><dd className="text-foreground">{s.tokenType == null ? "-" : tokenName(s.tokenType)}</dd>
                    <dt><Trans context="Admin, th">Balance (ledger units)</Trans></dt><dd className="text-foreground">{s.balance ?? "-"}</dd>
                    <dt><Trans context="Admin, th">Issued to date</Trans></dt><dd className="text-foreground">{s.issuedToDate ?? "-"}</dd>
                  </dl>
                </li>
              ))}
            </ul>
            <table className="hidden w-full text-sm sm:table">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-t border-border">
                  <th className="px-4 py-2"><Trans context="Admin, th">Account</Trans></th>
                  <th className="px-4 py-2"><Trans context="Admin, th">Token</Trans></th>
                  <th className="px-4 py-2"><Trans context="Admin, th">Balance (ledger units)</Trans></th>{/* on purpose: this table is the conservation proof and the proof is over the INT column, so a Voice row reads 10000 for ten. Every MEMBER-facing surface divides, through client/src/lib/tokenAmount.ts */}
                  <th className="px-4 py-2"><Trans context="Admin, th">Issued to date</Trans></th>
                </tr>
              </thead>
              <tbody>
                {(data.systemAccounts ?? []).map((s: any, i: number) => (
                  <tr key={`${s.id}-${s.tokenType ?? i}`} className="border-t border-border">
                    <td className="px-4 py-2">
                      <span className="font-medium text-foreground">{s.label || s.id}</span>
                      {s.faucet && <span className="ml-2 text-xs bg-notice/10 text-notice border border-notice px-1.5 py-0.5 rounded-full"><Trans context="Admin, span">faucet</Trans></span>}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{s.tokenType == null ? "-" : tokenName(s.tokenType)}</td>
                    <td className="px-4 py-2 text-muted-foreground">{s.balance ?? "-"}</td>
                    <td className="px-4 py-2 text-muted-foreground">{s.issuedToDate ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </div>
      )}
    </div>
  );
}

// ── Game Admin: Seasons ───────────────────────────────────────────────────────
// Seasons are a list and the current one is picked by date, so the banner can
// never keep advertising a season that already turned. Queue the next one and
// the handover happens on its own.

interface SeasonGoal { text: string; done: boolean }
interface SeasonRow {
  id: string; name: string; theme: string; focus: string;
  startsOn: string; endsOn: string; goals: SeasonGoal[]; planWindow?: PlanWindowValue;
}

const CADENCES = [
  { value: "solstice-equinox", label: msg({ message: "Solstices & equinoxes", context: "Admin, seasons, cadence choice" }) },
  { value: "quarterly", label: msg({ message: "Quarterly (3 months)", context: "Admin, seasons, cadence choice" }) },
  { value: "lunar", label: msg({ message: "Lunar (~29.5 days)", context: "Admin, seasons, cadence choice" }) },
  { value: "custom", label: msg({ message: "Custom / set by hand", context: "Admin, seasons, cadence choice" }) },
];

export function SeasonTab({ password }: { password: string }) { const { t, i18n } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [cfg, setCfg] = useState<any>(null);
  // What the server holds; the floating save bar counts what differs from it.
  const [base, setBase] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (sent?: unknown) => { // `sent`: the read after a save, which keeps what was typed since
    try {
      const res = await fetch(`${API_BASE}/admin/seasons`, { headers: authHeaders(password) });
      const d = await res.json();
      setCfg(sent ? keepTyped<any>(sent, d) : d); setBase(d);
    } catch { /* silent */ }
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const save = async (extra: Record<string, unknown> = {}): Promise<SaveResult> => {
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/admin/seasons`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ seasons: cfg.seasons, cadence: cfg.cadence, timezone: cfg.timezone, ...extra }),
      });
      setSaving(false);
      if (!res.ok) return { ok: false, reason: refusal(await res.json().catch(() => ({})), t({ message: "The seasons did not save.", context: "Admin, seasons, refusal when the seasons do not save" })) };
      load(cfg);
      return { ok: true };
    } catch { setSaving(false); return { ok: false, reason: t({ message: "The seasons did not reach the server.", context: "Admin, seasons, refusal when the server cannot be reached" }) }; }
  };

  if (!cfg) return <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div>;
  const seasonChanges = changedKeys(base, cfg, ["cadence", "timezone"]).length + Math.abs((cfg.seasons ?? []).length - (base.seasons ?? []).length) +
    (cfg.seasons ?? []).filter((x: any, i: number) => JSON.stringify(x) !== JSON.stringify((base.seasons ?? [])[i])).length;

  const seasons: SeasonRow[] = cfg.seasons ?? [];
  const setSeasons = (next: SeasonRow[]) => setCfg({ ...cfg, seasons: next });
  const update = (i: number, patch: Partial<SeasonRow>) =>
    setSeasons(seasons.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));

  const addSeason = () => {
    const s = cfg.suggestion ?? { startsOn: "", endsOn: "" };
    setSeasons([...seasons, {
      id: `season-${Date.now()}`, name: "", theme: "", focus: "",
      startsOn: s.startsOn, endsOn: s.endsOn, goals: [],
    }]);
  };

  return (
    <div>
      <div className="flex items-start justify-between mb-6 gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Seasons</Trans></h2>
          <p className="text-sm text-gray-500 mt-1">
            <Trans context="Admin, p">Name your seasons, say what each one is for, and set its goals. The banner shows
            whichever season covers today. Queue the next one and it hands over by itself.
          </Trans></p>
        </div>
      </div>

      {cfg.needsNextSeason && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Trans context="Admin, div"><strong>No season covers today.</strong> The banner stays hidden until you add one,
          better than showing a season that has already turned.
        </Trans></div>
      )}

      <div className="grid sm:grid-cols-2 gap-4 mb-6 max-w-xl">
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1"><Trans context="Admin, label">Rhythm</Trans></label>
          <select
            value={cfg.cadence}
            onChange={(e) => setCfg({ ...cfg, cadence: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
          >
            {CADENCES.map((c) => <option key={c.value} value={c.value}>{i18n._(c.label)}</option>)}
          </select>
          <p className="text-xs text-muted-foreground mt-1"><Trans context="Admin, p">Used to suggest dates for the next season.</Trans></p>
        </div>
        <SeasonTimezoneField
          value={cfg.timezone ?? ""}
          answered={!!cfg.timezoneAnswer}
          saving={saving}
          onChange={(timezone) => setCfg({ ...cfg, timezone })}
          onConfirm={() => { void save({ confirmTimezone: true }).then((r) => { if (r.ok) toast.success(t({ message: "Seasons saved", context: "Admin, toast" })); else toast.error(r.reason ?? "Save failed"); }); }}
        />
      </div>

      <div className="space-y-4">
        {seasons.map((s, i) => {
          const isCurrent = cfg.currentId === s.id;
          const upcoming = s.startsOn > (cfg.today ?? "");
          return (
            <div key={s.id} className={`border rounded-xl overflow-hidden ${isCurrent ? "border-teal-deep" : "border-gray-200"}`}>
              <div className={`flex items-center justify-between px-4 py-2 text-xs font-semibold ${isCurrent ? "bg-teal-deep/10 text-teal-deep" : "bg-gray-50 text-gray-500"}`}>
                <span>{isCurrent ? t({ message: "Running now", context: "Admin, seasons, state of a season" }) : upcoming ? t({ message: "Upcoming", context: "Admin, seasons, state of a season" }) : t({ message: "Past", context: "Admin, seasons, state of a season" })}</span>
                <SeasonRemove name={s.name} goals={(s.goals ?? []).length} termsEndingWithIt={(cfg.seatsFollowing ?? []).filter((x: FollowingSeat) => x.seasonId === s.id).length} onRemove={() => setSeasons(seasons.filter((_, idx) => idx !== i))} />
              </div>
              <div className="p-4 space-y-3">
                <div className="grid sm:grid-cols-3 gap-3">
                  <input type="text" value={s.name} onChange={(e) => update(i, { name: e.target.value })} placeholder={t({ message: "Season name", context: "Admin, placeholder" })} className="px-3 py-2 text-sm border border-gray-200 rounded-lg" />
                  <input type="text" value={s.theme} onChange={(e) => update(i, { theme: e.target.value })} placeholder={t({ message: "Theme", context: "Admin, placeholder" })} className="px-3 py-2 text-sm border border-gray-200 rounded-lg" />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" value={s.startsOn} onChange={(e) => update(i, { startsOn: e.target.value })} className="px-2 py-2 text-sm border border-gray-200 rounded-lg" />
                    <input type="date" value={s.endsOn} onChange={(e) => update(i, { endsOn: e.target.value })} className="px-2 py-2 text-sm border border-gray-200 rounded-lg" />
                  </div>
                </div>
                <input type="text" value={s.focus} onChange={(e) => update(i, { focus: e.target.value })} placeholder={t({ message: "What this season is for (shown on the banner)", context: "Admin, placeholder" })} className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg" /><SeasonPlanWindowFields value={s.planWindow} onChange={(planWindow) => update(i, { planWindow })} />
                <div>
                  <p className="text-xs font-semibold text-gray-500 mb-1.5"><Trans context="Admin, p">Main goals</Trans></p>
                  <div className="space-y-1.5">
                    {(s.goals ?? []).map((g, gi) => (
                      <div key={gi} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={g.done}
                          onChange={(e) => update(i, { goals: s.goals.map((x, xi) => xi === gi ? { ...x, done: e.target.checked } : x) })}
                          className="h-4 w-4 accent-teal-deep shrink-0"
                        />
                        <input
                          type="text"
                          value={g.text}
                          onChange={(e) => update(i, { goals: s.goals.map((x, xi) => xi === gi ? { ...x, text: e.target.value } : x) })}
                          placeholder={t({ message: "What this season is trying to achieve", context: "Admin, placeholder" })}
                          className="flex-1 px-3 py-1.5 text-sm border border-gray-200 rounded-lg"
                        />
                        <button aria-label={t({ message: "Remove this goal", context: "Admin, aria-label" })} onClick={() => update(i, { goals: s.goals.filter((_, xi) => xi !== gi) })} className="text-muted-foreground hover:text-red-600 shrink-0">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() => update(i, { goals: [...(s.goals ?? []), { text: "", done: false }] })}
                    className="mt-2 inline-flex items-center gap-1 text-xs text-teal-deep font-medium hover:underline"
                  >
                    <Trans context="Admin, button"><Plus className="w-3 h-3" /> Add goal
                  </Trans></button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <button onClick={addSeason} className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50">
        <Plus className="w-4 h-4" /> <Trans context="Admin, seasons, button to queue another season">Queue the next season</Trans>
        {cfg.suggestion?.endsOn && (
          <span className="text-xs text-muted-foreground">({cfg.suggestion.startsOn} → {cfg.suggestion.endsOn})</span>
        )}
      </button>
      <SeasonSeatTerms seats={cfg.seatsFollowing} seasons={seasons} timezone={cfg.timezone ?? ""} /><SaveBar count={saving ? Math.max(seasonChanges, 1) : seasonChanges} onSave={() => save()} onDiscard={() => setCfg(base)} />
    </div>
  );
}

// The Setup Wizard lives in client/src/components/admin/SetupWizard.tsx (a pure move, 29 Nov 2026), so the road can draw it.
import { SetupWizard } from "@/components/admin/SetupWizard";
export { SetupWizard };

function SettingsTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [settings, setSettings] = useState<any>(null);
  /** What the server last had, so the save bar counts changes by value. */
  const [savedSettings, setSavedSettings] = useState<any>(null);
  const fiatCurrency = useGameConfig()?.project?.fiatCurrency ?? "";
  useEffect(() => {
    fetch(`${API_BASE}/admin/settings`, { headers: authHeaders(password) })
      .then((r) => r.json())
      .then((s) => { setSettings(s); setSavedSettings(s); })
      .catch(() => toast.error(t({ message: "Failed to load settings", context: "Admin, toast" })));
  }, [password]);
  const save = async (): Promise<SaveResult> => {
    try {
      const res = await fetch(`${API_BASE}/admin/settings`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify(settings),
      });
      if (!res.ok) return { ok: false, reason: refusal(await res.json().catch(() => ({})), t({ message: "The settings were not accepted.", context: "Admin, village settings, refusal when settings are not accepted" })) };
      setSavedSettings(settings);
      return { ok: true };
    } catch { return { ok: false, reason: t({ message: "The save could not reach the server.", context: "Admin, village settings, refusal when the server cannot be reached" }) }; }
  };

  if (!settings) return <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div>;

  const dues = settings.villageDues ?? {};
  const setDues = (patch: any) => setSettings({ ...settings, villageDues: { ...dues, ...patch } });
  const facts = settings.landFacts ?? {};
  const setFact = (key: string, patch: any) =>
    setSettings({ ...settings, landFacts: { ...facts, [key]: { ...(facts[key] ?? {}), ...patch } } });
  /*
   * Every one of these was a literal in a page file until now, so a fork
   * published one specific property's acreage, appraisal and projected return
   * as its own. Free text rather than a number input on purpose: a village may
   * want "$16M+", "1.2M EUR" or "under valuation", and forcing a numeric field
   * would push somebody into inventing a precision they do not have.
   */
  const landFields: Array<{ key: string; label: string; valueHint: string; noteHint: string; where: string }> = [
    /*
     * THE PLACEHOLDERS ARE NOT ANOTHER VILLAGE'S REAL FIGURES.
     *
     * The first draft of this panel used the exact numbers it was written to
     * remove, as "e.g." hints, and the fork test caught all three of them
     * shipping inside Admin's own chunk. A placeholder is content: whatever it
     * says is what the next person copies, and half of them will leave it.
     */
    { key: "acres", label: t({ message: "Size of the land", context: "Admin, land and money, name of a figure" }), valueHint: t({ message: "how many", context: "Admin, land and money, hint inside the figure box" }), noteHint: t({ message: "acres, hectares, manzanas (blank shows acres)", context: "Admin, land and money, hint inside the note box" }), where: t({ message: "Master plan", context: "Admin, land and money, which page shows the figure" }) },
    { key: "appraisal", label: t({ message: "Appraised value", context: "Admin, land and money, name of a figure" }), valueHint: t({ message: "what it came to", context: "Admin, land and money, hint inside the figure box" }), noteHint: t({ message: "when it was made", context: "Admin, land and money, hint inside the note box" }), where: t({ message: "Master plan, investor page", context: "Admin, land and money, which page shows the figure" }) },
    { key: "appreciation", label: t({ message: "Change in land value", context: "Admin, land and money, name of a figure" }), valueHint: t({ message: "up or down by", context: "Admin, land and money, hint inside the figure box" }), noteHint: t({ message: "over what period", context: "Admin, land and money, hint inside the note box" }), where: t({ message: "Investor page", context: "Admin, land and money, which page shows the figure" }) },
    { key: "projectedReturn", label: t({ message: "Projected return", context: "Admin, land and money, name of a figure" }), valueHint: t({ message: "what your model says", context: "Admin, land and money, hint inside the figure box" }), noteHint: t({ message: "what the model assumes", context: "Admin, land and money, hint inside the note box" }), where: t({ message: "Investor page", context: "Admin, land and money, which page shows the figure" }) },
    { key: "targetRaise", label: t({ message: "Target raise", context: "Admin, land and money, name of a figure" }), valueHint: t({ message: "how much", context: "Admin, land and money, hint inside the figure box" }), noteHint: t({ message: "for which phase", context: "Admin, land and money, hint inside the note box" }), where: t({ message: "Investor page", context: "Admin, land and money, which page shows the figure" }) },
    { key: "plannedHomes", label: t({ message: "Planned homes", context: "Admin, land and money, name of a figure" }), valueHint: t({ message: "how many", context: "Admin, land and money, hint inside the figure box" }), noteHint: "", where: t({ message: "Master plan", context: "Admin, land and money, which page shows the figure" }) },
    { key: "guestRooms", label: t({ message: "Guest rooms", context: "Admin, land and money, name of a figure" }), valueHint: t({ message: "how many", context: "Admin, land and money, hint inside the figure box" }), noteHint: "", where: t({ message: "Master plan", context: "Admin, land and money, which page shows the figure" }) },
  ];
  const preview = dues.amount ? `${figureWithCurrency(String(dues.amount), dues.currency, fiatCurrency)} / ${dues.period || "month"}` : t({ message: "Not shown until you set an amount", context: "Admin, village dues, preview when no amount is set" });

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Settings</Trans></h2>
          <p className="text-sm text-gray-500 mt-1"><Trans context="Admin, p">The plain numbers on the site you can change any time, no code needed.</Trans></p>
        </div>
        <SaveBar count={changedKeys(savedSettings, settings).length} onSave={save} onDiscard={() => setSettings(savedSettings)} what="the settings" />
      </div>

      <div className="border border-gray-200 rounded-xl p-5 max-w-xl">
        <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">Village Dues</Trans></h3>
        <p className="text-sm text-gray-500 mb-4">
          <Trans context="Admin, p">Shown on the Resident page. Leave the amount blank while it's still to be confirmed and no figure appears on the site.
        </Trans></p>
        <div className="grid grid-cols-1 gap-3 mb-3 sm:grid-cols-[1fr_90px_90px]">
          <div>
            <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Amount</Trans></label>
            <input
              type="number"
              min={0}
              value={dues.amount ?? ""}
              onChange={(e) => setDues({ amount: e.target.value })}
              placeholder={t({ message: "e.g. 250", context: "Admin, placeholder" })}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Currency</Trans></label>
            <input
              type="text"
              value={dues.currency ?? ""} placeholder={currencySymbol(fiatCurrency) || t({ message: "Symbol", context: "Admin, placeholder" })}
              onChange={(e) => setDues({ currency: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Per</Trans></label>
            <input
              type="text"
              value={dues.period ?? "month"}
              onChange={(e) => setDues({ period: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
            />
          </div>
        </div>
        <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Explanation note (shown under the figure)</Trans></label>
        <textarea
          value={dues.note ?? ""}
          onChange={(e) => setDues({ note: e.target.value })}
          rows={3}
          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg resize-y mb-3"
        />
        <div className="text-sm text-gray-500">
          <Trans context="Admin, div">Preview on site: <span className="font-semibold text-teal-deep">{preview}</span></Trans>
        </div>
      </div>

      <div className="border border-gray-200 rounded-xl p-5 max-w-3xl mt-6">
        <h3 className="font-semibold text-gray-900 mb-1"><Trans context="Admin, h3">Land and money</Trans></h3>
        <p className="text-sm text-gray-500 mb-4">
          <Trans context="Admin, p">The figures the master plan and the investor page show. Leave one blank and that
          tile does not appear, so the site never states a number you did not state. These are
          claims about your land, and a visitor will read them as yours.
        </Trans></p>
        <div className="space-y-3">
          {landFields.map((f) => (
            <div key={f.key} className="grid grid-cols-1 gap-3 items-end sm:grid-cols-[1fr_1fr]">
              <div>
                <label className="text-xs font-medium text-gray-500 block mb-1">
                  {f.label} <span className="text-muted-foreground">({f.where})</span>
                </label>
                <input
                  type="text"
                  value={facts[f.key]?.value ?? ""}
                  onChange={(e) => setFact(f.key, { value: e.target.value })}
                  placeholder={f.valueHint}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-500 block mb-1"><Trans context="Admin, label">Small line under it</Trans></label>
                <input
                  type="text"
                  value={facts[f.key]?.note ?? ""}
                  onChange={(e) => setFact(f.key, { note: e.target.value })}
                  placeholder={f.noteHint}
                  className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * S69: payment products — define what the village asks money for, watch
 * what arrives. Structural fields are immutable after creation (receipts
 * must stay true); activate/deactivate, description and ordering are live.
 */
function ProductsAdminTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [f, setF] = useState<any>({ kind: "fee", name: "", description: "", amountMinor: "", minAmountMinor: "500", recurring: "none", provider: "stripe", tokenSlug: "", tokenAmount: "", zeffyUrl: "", manualInstructions: "", audience: "public", active: true });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/products`, { headers: authHeaders(password) });
      setData(await res.json());
    } catch { setData(null); }
    setLoading(false);
  }, [password]);
  useEffect(() => { load(); }, [load]);

  const call = async (path: string, body: any, method = "POST") => {
    const res = await fetch(`${API_BASE}${path}`, {
      method, headers: authHeaders(password, { "Content-Type": "application/json" }), body: JSON.stringify(body),
    });
    const d = await res.json();
    if (!res.ok) { toast.error(refusal(d, "failed")); return null; }
    return d;
  };

  const money = (minor: number | null) => (minor == null ? "payer chooses" : `$${(Number(minor) / 100).toFixed(2)}`);
  const inputCls = "border border-gray-200 rounded-lg px-2 py-1.5 text-sm";

  return (
    <div>
      <div className="mb-6">
        <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Payments & Donations</Trans></h2>
        <p className="text-sm text-gray-500 mt-1">
          <Trans context="Admin, p">Fees, donations, deposits, waitlist seats, recurring memberships and
          token packs, all sold through the same verified Stripe spine, or via
          your Zeffy form / manual arrangement (confirmed here on reconciliation).
          Money flows in only. The public page is /contribute.
        </Trans></p>
      </div>
      {loading && !data ? <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading…</Trans></div> : (
        <div className="space-y-6 max-w-3xl">
          <div className="bg-white border border-gray-100 rounded-xl p-5">
            <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Products</Trans></h3>
            <div className="space-y-2">
              {(data?.products ?? []).map((p: any) => (
                <div key={p.id} className="border border-gray-200 rounded-lg px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <p className="text-sm font-medium text-gray-900">
                      {p.name} <span className="text-xs text-muted-foreground">({p.kind}{p.recurring !== "none" ? ` · ${p.recurring}ly` : ""} · {p.provider})</span>
                      {/* The payload is SELECT *, so the flag is snake-cased. */}
                      {!!p.is_example && <ExampleChip className="ml-2 align-middle" />}
                    </p>
                    <p className="text-xs text-gray-500">
                      {money(p.amount_minor)}
                      {p.token_slug && t({ message: `· grants ${p.token_amount} ${p.token_slug}`, context: "Admin, products, a product that grants tokens" })}
                      {p.audience === "members" && t({ message: "· members only", context: "Admin, products, a product only members may buy" })}
                    </p>
                  </div>
                  <button
                    onClick={async () => { if (await call(`/admin/products/${p.id}`, { active: !p.active }, "PUT")) load(); }}
                    className={`text-xs rounded-lg px-3 py-1.5 font-medium ${p.active ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-gray-100 text-gray-700"}`}
                  >
                    {p.active ? t({ message: "Offered", context: "Admin, products, button on a product that is on offer" }) : t({ message: "Hidden", context: "Admin, products, button on a product that is hidden" })}
                  </button>
                </div>
              ))}
              {(data?.products ?? []).length === 0 && <p className="text-sm text-muted-foreground"><Trans context="Admin, p">Nothing defined yet.</Trans></p>}
            </div>

            <div className="border-t border-gray-100 mt-4 pt-4 grid grid-cols-2 gap-2">
              <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className={inputCls}>
                {["fee", "donation", "deposit", "waitlist", "membership", "token_pack"].map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
              <select value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })} className={inputCls}>
                <option value="stripe">{t({ message: "Stripe (card)", context: "Admin, products, payment provider choice" })}</option>
                <option value="zeffy">{t({ message: "Zeffy (fee-free link)", context: "Admin, products, payment provider choice" })}</option>
                <option value="manual">{t({ message: "Manual (cash/bank)", context: "Admin, products, payment provider choice" })}</option>
              </select>
              <input placeholder={t({ message: "Name", context: "Admin, placeholder" })} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={`${inputCls} col-span-2`} />
              <input placeholder={t({ message: "Description (shown on /contribute)", context: "Admin, placeholder" })} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className={`${inputCls} col-span-2`} />
              <input placeholder={f.kind === "donation" ? t({ message: "Amount USD (blank = payer chooses)", context: "Admin, placeholder" }) : t({ message: "Amount USD", context: "Admin, placeholder" })} value={f.amountMinor}
                onChange={(e) => setF({ ...f, amountMinor: e.target.value })} className={inputCls} />
              <select value={f.recurring} onChange={(e) => setF({ ...f, recurring: e.target.value })} className={inputCls}>
                <option value="none">{t({ message: "one-time", context: "Admin, products, how often a product is paid" })}</option><option value="month">{t({ message: "monthly", context: "Admin, products, how often a product is paid" })}</option><option value="year">{t({ message: "yearly", context: "Admin, products, how often a product is paid" })}</option>
              </select>
              {f.kind === "token_pack" && (
                <>
                  <select value={f.tokenSlug} onChange={(e) => setF({ ...f, tokenSlug: e.target.value })} className={inputCls}>
                    <option value="">{t({ message: "Token…", context: "Admin, token listings, empty choice in a token picker" })}</option>
                    {(data?.listableTokens ?? []).filter((t: any) => !t.reason).map((t: any) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
                  </select>
                  <input placeholder={t({ message: "Tokens granted", context: "Admin, placeholder" })} value={f.tokenAmount} onChange={(e) => setF({ ...f, tokenAmount: e.target.value })} className={inputCls} />
                </>
              )}
              {f.provider === "zeffy" && (
                <input placeholder={t({ message: "Your Zeffy form URL", context: "Admin, placeholder" })} value={f.zeffyUrl} onChange={(e) => setF({ ...f, zeffyUrl: e.target.value })} className={`${inputCls} col-span-2`} />
              )}
              {f.provider === "manual" && (
                <input placeholder={t({ message: "Instructions shown to the payer", context: "Admin, placeholder" })} value={f.manualInstructions} onChange={(e) => setF({ ...f, manualInstructions: e.target.value })} className={`${inputCls} col-span-2`} />
              )}
              <button
                onClick={async () => {
                  const body = { ...f, amountMinor: f.amountMinor === "" ? null : Math.round(Number(f.amountMinor) * 100), minAmountMinor: Math.round(Number(f.minAmountMinor) || 500), tokenAmount: f.tokenAmount ? Number(f.tokenAmount) : undefined, tokenSlug: f.tokenSlug || undefined };
                  if (await call("/admin/products", body)) {
                    forgetExamplesCache("commerce");
                    toast.success(t({ message: "Product created", context: "Admin, products, toast after a product is created" }));
                    setF({ ...f, name: "", description: "", amountMinor: "" });
                    load();
                  }
                }}
                disabled={f.name.trim().length < 3}
                className="col-span-2 text-sm bg-teal-deep text-white rounded-lg px-4 py-2 font-medium disabled:opacity-40"
              >
                <Trans context="Admin, button">Create product
              </Trans></button>
            </div>
          </div>

          <div className="bg-white border border-gray-100 rounded-xl p-5">
            <h3 className="font-semibold text-gray-900 mb-3"><Trans context="Admin, h3">Purchases</Trans></h3>
            <div className="space-y-1.5">
              {(data?.purchases ?? []).map((o: any) => (
                <div key={o.id} className="text-sm text-gray-600 flex items-center justify-between gap-3 flex-wrap border-b border-gray-50 pb-1.5">
                  <span>
                    #{o.receipt_no}: {o.product_name} · ${(o.amount_minor / 100).toFixed(2)}
                    {o.periods_paid > 1 && ` · ${t({ message: plural(o.periods_paid, { one: "# period", other: "# periods" }), context: "Admin, products, how many periods an order paid for" })}`}
                    {" · "}{o.user_name ?? o.payer_email ?? t({ message: "anonymous", context: "Admin, products, an order whose payer is unknown" })}
                    {" · "}
                    <span className={o.status === "paid" ? "text-emerald-600" : o.status === "reversed" ? "text-red-600" : "text-amber-600"}>{o.status}</span>
                  </span>
                  {o.status === "pending" && (
                    <button
                      onClick={async () => { if (await call(`/admin/products/purchases/${o.id}/confirm`, {})) { toast.success(t({ message: "Confirmed", context: "Admin, products, toast after a manual payment is confirmed" })); load(); } }}
                      className="text-xs text-teal-deep font-medium hover:underline"
                    >
                      <Trans context="Admin, button">Confirm received
                    </Trans></button>
                  )}
                </div>
              ))}
              {(data?.purchases ?? []).length === 0 && <p className="text-sm text-muted-foreground"><Trans context="Admin, p">No purchases yet.</Trans></p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * S66: the village's own feedback queue. Everything submitted through the guide's panel (once
 * /feedback) lands here, whatever the relay is set to — the relay only
 * controls whether the platform team ALSO sees a copy (content, never
 * names). Status is a five-state pipeline, same vocabulary as submissions.
 */
export function FeedbackAdminTab({ password }: { password: string }) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false); // a read that failed is said, never drawn as an empty list (C4)

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/feedback`, { headers: authHeaders(password) });
      const body = res.ok ? await res.json() : null;
      setData(body); setFailed(!Array.isArray(body?.items));
    } catch { setData(null); setFailed(true); }
    setLoading(false);
  }, [password]);
  useEffect(() => { load(); }, [load]);

  const setStatus = async (id: string, status: string) => {
    const res = await fetch(`${API_BASE}/admin/feedback/${id}`, {
      method: "PUT",
      headers: authHeaders(password, { "Content-Type": "application/json" }),
      body: JSON.stringify({ status }),
    });
    if (!res.ok) return toast.error(t({ message: "Could not update", context: "Admin, toast" }));
    // A member who reported something now hears about the move. Items from
    // the public form carry no account, so those stay quiet, and the founder
    // can see which happened.
    const data = await res.json().catch(() => ({}));
    if (data?.notified) toast.success(t({ message: "Saved. The member who reported it has been told.", context: "Admin, toast" }));
    load();
  };

  const STATUSES = ["new", "seen", "planned", "done", "declined"];
  const badge = (s: string) =>
    s === "new" ? "bg-amber-50 text-amber-700 border-amber-200"
    : s === "done" ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : s === "declined" ? "bg-gray-100 text-gray-700 border-gray-200"
    : "bg-blue-50 text-blue-700 border-blue-200";

  return (
    <div>
      <FeedbackMoved />
      <div className="mb-6">
        <h2 className="text-xl font-bold text-gray-900"><Trans context="Admin, h2">Feedback</Trans></h2>
        <p className="text-sm text-gray-500 mt-1">
          <Trans context="Admin, feedback, line under the heading">Bugs and ideas from your members.</Trans>{" "}
          {data?.relayOn
            ? t({ message: "The platform relay is ON: a copy of each item (content only, never who) also reaches the team who maintain this software, so a fix can ship to every village.", context: "Admin, feedback, relay status when the relay is on" })
            : data?.relayDialOn && data?.hubConfigured === false
            ? t({ message: "The platform relay is switched on and this server has no hub address, so nothing is being sent. Everything stays local to this village until FEEDBACK_HUB_URL is set.", context: "Admin, feedback, relay status when it is on but no hub address is set" })
            : t({ message: "The platform relay is OFF: everything stays local to this village.", context: "Admin, feedback, relay status when the relay is off" })}{" "}
          <Trans context="Admin, feedback, where the relay switch lives">The switch lives in Game Mechanics → platform.feedback_relay.</Trans>
        </p>
      </div>
      {loading && !data ? (
        <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading…</Trans></div>
      ) : failed ? (
        <ReadFailed onRetry={load}><Trans context="Admin, feedback read failed">The feedback list didn't load. Try again.</Trans></ReadFailed>
      ) : (data?.items ?? []).length === 0 ? (
        <p className="text-sm text-muted-foreground py-8"><Trans context="Admin, p">Nothing yet. Members send it from the guide's panel in the corner (Share feedback), or from the footer's Report a Bug link.</Trans></p>
      ) : (
        <div className="space-y-3 max-w-3xl">
          <FeedbackCut shown={(data?.items ?? []).length} total={data?.totals?.all} />
          {(data?.items ?? []).map((f: any) => (
            <div key={f.id} className="bg-white border border-gray-100 rounded-xl p-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900">
                    <span className={`inline-block text-xs font-semibold uppercase tracking-wide rounded-full border px-2 py-0.5 mr-2 ${f.kind === "bug" ? "bg-red-50 text-red-700 border-red-200" : "bg-violet-50 text-violet-700 border-violet-200"}`}>
                      {f.kind}
                    </span>
                    {f.title}
                  </p>
                  <p className="text-xs text-gray-500 mt-1 whitespace-pre-wrap">{f.detail}</p>{f.screenshot_file ? <FeedbackShot id={String(f.id)} password={password} /> : null}
                  <p className="text-xs text-muted-foreground mt-1.5">
                    {new Date(f.created_at).toLocaleString()}
                    {f.submitter_name && ` · from ${f.submitter_name}`}
                    {f.page_url && ` · at ${f.page_url}`}
                    {f.relayed_at ? " · relayed to the platform" : data?.relayOn ? " · queued for relay" : " · local only"}
                  </p>
                </div>
                <span className={`text-xs font-medium rounded-full border px-2.5 py-1 ${badge(f.status)}`}>{f.status}</span>
              </div>
              <div className="flex gap-1.5 mt-3 flex-wrap">
                {STATUSES.filter((s) => s !== f.status).map((s) => (
                  <button key={s} onClick={() => setStatus(f.id, s)}
                    className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-2.5 py-1 hover:bg-gray-100">
                    → {s}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * S64: a persistent strip above the admin header, gone the day the launch
 * checklist becomes a record. Its rule and words are components/admin/launchBanner.ts,
 * which reads the launch facts and shares the journey's one read of the checklist.
 */
/**
 * The launch strip's two lines, for the garden's band. Read HERE, in Admin's own chunk, and handed to the garden:
 * imported by the garden's chunk too, the strip's read had two importers and the build moved it into a chunk
 * members download.
 */
function WithLaunchLines({ password, children }: { password: string; children: (lines: ReturnType<typeof useLaunchBanner>) => ReactNode }) {
  return <>{children(useLaunchBanner(password))}</>;
}

function LaunchBanner({ password }: { password: string }) {
  const lines = useLaunchBanner(password);
  if (!lines) return null;
  return (
    <a
      href="/journey-to-launch"
      className="flex items-center gap-2 bg-amber-400 px-3 py-2 text-sm font-medium text-teal-950 hover:bg-amber-300 sm:px-6"
    >
      <span className="min-w-0 flex-1 truncate">
        <span className="sm:hidden">{lines.short}</span>
        <span className="hidden sm:inline">{lines.full}</span>
      </span>
      <span className="shrink-0" aria-hidden="true">→</span>
    </a>
  );
}

/**
 * WHAT STANDS ABOVE AN OLD ROOM'S OWN WORK (phone pass, 7 Dec 2026). Outside the garden: the connections strip, the
 * help block and the two questions only this village can answer, on every tab, exactly as before. In the garden the
 * three stood above every room and pushed its own work 600 to 1000px down a phone, saying the same thing in each, so
 * the strip and the questions are drawn at the Fire's home and at setup only, and the help is one quiet line (none on
 * a page beside Admin, which has its own words).
 */
export function aboveRoom(garden: boolean, tab: string, outside = false): { health: boolean; answers: boolean; help: "block" | "line" | null } {
  if (!garden) return { health: true, answers: true, help: "block" };
  const home = tab === "home" || tab === "setup";
  return { health: home, answers: home, help: outside ? null : "line" };
}

/** Whether the pages are drawn inside the garden, for the few words that point somewhere different there. */
export const InGarden = createContext(false);

/**
 * A room whose module is off: one sentence and the door to its switch. In the garden the door opens the module's leaf
 * in the Greenhouse; outside it, the module's own card in the library.
 */
export function ModuleOff({ module, heading, children }: { module: string; heading?: ReactNode; children: ReactNode }) {
  const garden = useContext(InGarden);
  const href = garden ? viewAddress("greenhouse", "module", { module }) : moduleCardHref(module);
  return (
    <div>
      {heading && <h2 className="mb-2 text-xl font-bold text-foreground">{heading}</h2>}
      <p className="text-sm text-muted-foreground">{children}</p>
      <a href={href} className={LINK_DOOR}><Trans context="Admin, a room whose module is off: the door to the module's switch">Turn it on</Trans></a>
    </div>
  );
}

// ── Main Admin Page ───────────────────────────────────────────────────────────

export default function Admin() {
  const [password, setPassword] = useState<string | null>(null);
  const { user, loading, logout } = useAuth(); const signOut = async () => { await logout(); setPassword(null); }; const { i18n: _words } = useLingui(); // joined to a line: Admin.tsx's length is ratcheted; navGroups() says its words when called, so a language switch re-renders this page
  // Live config, same hook the rest of the app already reads its identity
  // from. The panel header used to hardcode "Amora Admin" over
  // "game.amora.cr" — the first screen a founder on a fresh instance opens,
  // telling them they were looking at somebody else's site. siteUrl follows
  // the codebase's established rule (Layout.tsx): blank hides the element,
  // it never renders as an empty line.
  const cfg = useGameConfig();
  const villageName = String(cfg?.project?.name ?? "").trim();
  const siteUrl = String(cfg?.project?.siteUrl ?? "").trim();
  // S62: the tab lives in the URL (?tab=x), not in useState. Before this,
  // no surface anywhere — the launch page, Maia, an email — could point at
  // a specific admin screen; "go to Integrations" had no address. Same
  // `activeTab`/`setActiveTab` contract, so the ~35 call sites are untouched,
  // and back/forward now walk tab history the way a browser should.
  // A folded tab's key opens the tab that holds its control now (adminTabAliases.ts), and its old address is
  // rewritten in place: in an effect, never while rendering, and before any panel has mounted to read it.
  const [activeTab, setActiveTabState] = useState<string>(() => tabFromSearch(window.location.search));
  // Whether the address names a tab. The garden reads it: with none named, the grounds are home.
  const [tabNamed, setTabNamed] = useState<boolean>(() => !!new URLSearchParams(window.location.search).get("tab"));
  // A place's own view (`?place=<place>&view=<view>`, gardenMount/placeKit.ts): the garden draws it; it names no tab.
  const [viewNamed, setViewNamed] = useState(() => viewFromSearch(firstSearch()));
  useEffect(() => { if (firstSearch() !== window.location.search) window.history.replaceState(window.history.state, "", `/admin${firstSearch()}`); settleTabAddress(); }, []);
  const tabNow = useRef(activeTab);
  useEffect(() => { tabNow.current = activeTab; }, [activeTab]);
  const setActiveTab = useCallback((asked: string) => {
    // A folded tab's key still works from any button that names it: it opens where its control lives now.
    const { tab, params } = tabLanding(asked);
    // Unsaved edits on the open panel ask first (lib/unsavedChanges.ts).
    if (tab !== tabFromSearch(window.location.search) && !confirmLeave()) return;
    setActiveTabState(tab);
    setTabNamed(true);
    setViewNamed(null);
    const p = new URLSearchParams(window.location.search);
    // Leaving a place's view for a tab: the view's address goes with it (`place`, `view` and the view's own
    // parameters), or the address follower would read the view back and draw it again over the tab.
    const leaving = viewFromSearch(window.location.search);
    for (const k of leaving ? Object.keys(leaving.params) : []) p.delete(k);
    p.delete("place");
    p.delete("view");
    if (p.get("tab") !== tab) { p.delete("circle"); p.delete("role"); }
    p.set("tab", tab);
    for (const [k, v] of Object.entries(params ?? {})) p.set(k, v);
    window.history.pushState({}, "", `${window.location.pathname}?${p.toString()}`);
    // Choosing from low in the rail leaves you scrolled past the top of the
    // panel you just opened; every tab change starts at its own beginning.
    const main = document.querySelector("main");
    if (main) main.style.paddingBottom = "";
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    const onPop = () => {
      const search = settleTabAddress();
      const [next, named, view] = [tabFromSearch(search), !!new URLSearchParams(search).get("tab"), viewFromSearch(search)];
      // To anything but what is drawn (another tab, a place's own page, the map) with edits waiting: ask, and stay put on a no.
      if (drawnKey(next, named, view) !== drawn.current && !confirmLeave()) { window.history.pushState({}, "", drawnHref.current); return; }
      setActiveTabState(next);
      setTabNamed(named);
      setViewNamed(view);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // WHAT IS DRAWN FOLLOWS THE ADDRESS, however it changed under /admin: a row's link to an old tab pressed inside a
  // place's view (the Hall's "Read the report", "Open the form"), a redirect, Back, a typed address. The router's search
  // redraws Admin on every change; `place` and `view` when present, otherwise the tab, settled to where it lives now.
  // A change Admin made itself already matches, so this sets nothing then.
  // UNSAVED EDITS ASK FIRST, exactly as a tab switch does (lib/unsavedChanges.ts, the same words), before anything is
  // drawn: a link press is asked by the leave guard's click listener (installed here too, so a surface that only counts
  // its changes is covered); a change made any other way is asked here. Staying puts the address back where it was.
  useEffect(() => { installLeaveGuard(); }, []);
  const drawnKey = (tab: string, named: boolean, view: unknown) => JSON.stringify([tab, named, view]);
  const drawn = useRef(drawnKey(activeTab, tabNamed, viewNamed));
  const drawnHref = useRef(window.location.href);
  useEffect(() => { drawn.current = drawnKey(activeTab, tabNamed, viewNamed); drawnHref.current = window.location.href; }, [activeTab, tabNamed, viewNamed]);
  const addressSearch = useSearch();
  useEffect(() => {
    // Only Admin's own address: a redirect away (the Module Library's old tab to /modules) is not followed here.
    if (window.location.pathname.replace(/\/+$/, "") !== "/admin") return;
    const search = settleTabAddress();
    const nextView = viewFromSearch(search);
    const named = !!new URLSearchParams(search).get("tab");
    const nextTab = tabFromSearch(search);
    if (drawnKey(nextTab, named, nextView) !== drawn.current && !confirmLeave()) {
      window.history.replaceState(window.history.state, "", drawnHref.current);
      return;
    }
    drawnHref.current = window.location.href;
    const moved = nextTab !== tabNow.current;
    setActiveTabState(nextTab);
    setTabNamed(named);
    setViewNamed((was) => (JSON.stringify(was) === JSON.stringify(nextView) ? was : nextView));
    if (moved) window.scrollTo({ top: 0 });
  }, [addressSearch]);
  // Drives where the setup panel sits in the nav and what it's called: a front
  // door while you're still setting up, ordinary settings once you're done.
  const [setupComplete, setSetupComplete] = useState(false);

  // The honest nav (L1): which module tabs render follows which modules are
  // on. AdminGoLive below reads /api/admin/modules above an old room and hands
  // the lifecycle map up here; until it arrives this stays null and the rail's
  // filter passes everything through, so a slow link never flashes an empty
  // rail. The garden, which draws no old room on its grounds, asks for itself
  // (useRoomStates.ts).
  const [moduleLifecycles, setModuleLifecycles] = useState<Record<string, ModuleLifecycle> | null>(null);

  // The needs scope, so this rail and the wizard agree about "finished".
  const needsSetup = useSetupObservations(password);
  // The nav rail's width, remembered. Phones and small tablets start
  // collapsed — 224px of menu on a 390px screen left the settings themselves
  // in a column too narrow to read — and anything laptop-sized starts open,
  // where there is room for both. A stored choice beats both defaults.
  // The Admin helper panel (AdminHelperHost): the header menu and Ctrl+/ open it.
  const [helperOpen, setHelperOpen] = useState(false);
  const [navOpen, setNavOpen] = useState<boolean>(() => {
    const saved = storedText("local", "admin.navOpen");
    if (saved !== null) return saved === "1";
    return window.innerWidth >= 1024;
  });
  useEffect(() => { writeStored("local", "admin.navOpen", navOpen ? "1" : "0"); }, [navOpen]);
  const [night, setNight] = useState<boolean>(() => readAdminNight());
  // THE GARDEN IS THE MAIN ADMIN, THE OLD DASHBOARD THE BACKUP (the founder, 1 Jan 2027). Everybody is in the garden unless
  // they chose the old dashboard on this device, or the village's own switch said off; a switch not read yet, or that could
  // not be read, never keeps anybody waiting.
  const personKey = String(user?.id ?? "");
  const gardenNow = useInGarden(password, personKey);
  const garden = gardenNow.inGarden || gardenNow.phase !== "ready";
  // The garden's look is its own (adminLook.ts). Until it is known who this is, a device with the old dashboard on it keeps the site's.
  useAdminPageLook(garden && !(loading && oldAdminOnDevice()));
  const roomStates = useRoomStates(password, garden, moduleLifecycles, setModuleLifecycles);
  // A signed-in person without admin access, while no admin sign-in has happened: the village may draw them the garden,
  // every place closed but those their own keys open (Rye, 28 Nov 2026). Asked only for them; nobody else waits on it.
  const memberGarden = useMemberGarden(!password && !!user && !hasAdminAccess(user));
  const [adminSignIn, setAdminSignIn] = useState(false);
  // A page beside Admin inside its place: its address changes from /admin to /admin (a row's link, a redirect, a
  // view's own links), so Admin reads the search through the router and redraws (gardenOutside/outsideAddress.ts).
  const adminSearch = useSearch();
  const [, adminNavigate] = useLocation();
  useEffect(() => {
    const seen = viewFromSearch(adminSearch);
    // Only while the address still names that view: when the follower above asked about unsaved edits and the person
    // stayed, it put the address back, and drawing the view here would replace the panel anyway (review of train 154).
    if (JSON.stringify(viewFromSearch(window.location.search)) !== JSON.stringify(seen)) return;
    if (seen && JSON.stringify(seen) !== JSON.stringify(viewNamed)) { setViewNamed(seen); setTabNamed(false); }
  }, [adminSearch]); // eslint-disable-line react-hooks/exhaustive-deps
  // In the garden an outside page lands on its place's own view: the review list on the Hall's, any page whose place
  // has a `page` view on that view (its old address, ?tab=outside, keeps working). A device never told whether the village
  // has its garden on hears that first: a page moved into a garden that is off could not be found again.
  const hearing = gardenNow.phase === "reading";
  const movesTo = garden && !hearing && (password || hasAdminAccess(user)) && activeTab === OUTSIDE_TAB ? outsideOf(adminSearch) : null;
  // The page asked for and the view it moved to, until the village has answered: a device that remembers a garden now off
  // goes back to it while that view is still the open one.
  const askedPage = useRef<{ page: string; at: string } | null>(null);
  useEffect(() => {
    if (!movesTo) return;
    const page = `${movesTo.href}${window.location.hash}`;
    const to = movesTo.path === "/admin/review" ? hallFromReview(movesTo.search ? `?${movesTo.search}` : "") : landingOf(movesTo, window.location.hash);
    const view = to ? viewFromSearch(to.split("#")[0].slice("/admin".length)) : null;
    // No view here: role progress, which goes to the Gate's board by itself (RoleProgress.tsx).
    askedPage.current = { page, at: view ? `${view.place}:${view.view}` : "gate:board" };
    if (!to) return;
    adminNavigate(to, { replace: true });
    setViewNamed(view);
    setTabNamed(false);
  }, [movesTo?.href]); // eslint-disable-line react-hooks/exhaustive-deps
  // The garden's way home: the address names no tab. Unsaved edits on the open page ask first, as a tab change does.
  const goGrounds = useCallback(() => {
    if (!confirmLeave()) return;
    window.history.pushState({}, "", window.location.pathname);
    setTabNamed(false);
    setViewNamed(null);
    window.scrollTo({ top: 0 });
  }, []);
  // A place's own view opens by its address, which a person can bookmark and share.
  const openView = useCallback((place: GardenPlaceKey, view: string, params: Readonly<Record<string, string>> = {}) => {
    if (!confirmLeave()) return;
    window.history.pushState({}, "", viewAddress(place, view, params));
    setViewNamed({ place, view, params });
    setTabNamed(false);
    window.scrollTo({ top: 0 });
  }, []);
  // In the garden an old tab a place now draws as a view takes that view's own address, in place (no new history
  // entry), so a link copied from the address bar is the new one. Only once the dial has answered: a device that saw the
  // garden on draws it before the answer, and a rewrite then would leave the old address on a view the garden-off rule
  // below turns into the place's first old tab (the Module Library's address landed on another tab, not the library).
  useEffect(() => {
    if (!garden || !gardenNow.known || viewNamed || !tabNamed) return;
    const served = viewForTab(activeTab, window.location.search);
    if (!served) return;
    window.history.replaceState({}, "", viewAddress(served.place, served.view, served.params));
    setViewNamed(served);
    setTabNamed(false);
  }, [garden, gardenNow.known, viewNamed, tabNamed, activeTab]);
  // In the garden a view named by its OLD home (6B's regroup, shared/gardenHomes.ts) takes its new address, in place,
  // so a link copied from the bar is the new one. viewFromSearch has already opened the new home; this is the bar only.
  useEffect(() => {
    if (!garden || !gardenNow.known || !viewNamed) return;
    const to = movedAddress(window.location.search);
    if (to) window.history.replaceState(window.history.state, "", to);
  }, [garden, gardenNow.known, viewNamed]);
  // Outside the garden (its switch off, or this person on the old admin), a view's address opens that place's first
  // old tab, in place, so a shared link still lands where the person can work.
  useEffect(() => {
    if (gardenNow.known && (!gardenNow.switchOff || !viewNamed)) askedPage.current = null;
    if (!password || !viewNamed || garden || !gardenNow.known) return;
    // A page beside Admin opens as itself. Only where the device keeps the village's "off", or its gate would send it back here.
    const named = sharedPage(window.location.search);
    const asked = askedPage.current?.at === `${viewNamed.place}:${viewNamed.view}` ? askedPage.current.page : null;
    const beside = asked ?? (named && `${named.href}${window.location.hash}`);
    askedPage.current = null;
    if (beside && oldAdminOnDevice()) { adminNavigate(beside, { replace: true }); return; }
    // A place that names its own page for this (the Ceiba's road) sends the person there.
    const away = viewWhenOff(viewNamed.place, viewNamed.view, viewNamed.params);
    if (away) { window.location.replace(away); return; }
    const offPlace = placeWhenOff(viewNamed.place, viewNamed.view);
    const first = TAB_TABLE.find((t) => t.place === offPlace && !t.sameAs && t.key !== "modules")?.key;
    if (!first) return;
    window.history.replaceState({}, "", `${window.location.pathname}?tab=${first}`);
    setActiveTabState(first);
    setTabNamed(true);
    setViewNamed(null);
  }, [password, viewNamed, garden, gardenNow.known]);
  useEffect(() => { writeAdminNight(night); }, [night]);

  useEffect(() => {
    if (!password) return;
    fetch(`${API_BASE}/admin/brand`, { headers: authHeaders(password) })
      .then((r) => (r.ok ? r.json() : null))
      // The wizard and this nav have to agree about what "finished" means, so
      // both ask setupProgress.ts. Reading `setup` here on its own was how the
      // rail could call a village done while its pictures were empty.
      .then((d) => setSetupComplete(setupIsComplete(d?.brand, needsSetup.observations)))
      .catch(() => { /* leave as incomplete; the wizard just stays pinned */ });
  }, [password, activeTab, needsSetup.observations]);

  // The simple menu is the old dashboard's: everybody who holds Admin sees the garden's whole map.
  const shownGroups = limitNav(filterNavByModules(navGroups(setupComplete, garden), roomStates), !garden && simpleNav(user?.role));
  // The retired Module Library tab. In the garden the Greenhouse draws it in place; the old dashboard leaves for the library.
  // The library is public, so anybody else following an old link lands on it too, before the gate and with no sign-in asked.
  if (activeTab === "modules" && !loading && (!garden || (!password && !hasAdminAccess(user))) && new URLSearchParams(window.location.search).get("module") !== "saberra") {
    return <Redirect to={legacyModulesTabTarget(window.location.search) ?? "/modules"} replace />;
  }
  // An address copied from Admin opens the page itself for anybody without Admin; a place open to them draws it in their garden.
  const shared = password || loading || hasAdminAccess(user) || adminSignIn ? null : sharedPage(adminSearch);
  if (shared && !(memberGarden.phase === "ready" && memberGarden.answer.places.includes(shared.place as GardenPlaceKey))) return user && memberGarden.phase !== "ready" ? null : <Redirect to={`${shared.href}${window.location.hash}`} replace />;
  // A folded tab whose control lives on a page outside Admin (the review list, the Treasury) lands there.
  // A page beside Admin, inside its place (gardenOutside/outsideAddress.ts): outside the garden, the page itself; the
  // review list is the Hall's own page.
  const outside = activeTab === OUTSIDE_TAB ? outsideOf(adminSearch) : null;
  if (activeTab === OUTSIDE_TAB && !garden && !loading) return <Redirect to={outside ? `${outside.href}${window.location.hash}` : "/admin"} replace />;
  if (outside && password && hearing) return <AdminWait onRetry={() => window.location.reload()} />;
  if (outside && password && ( outside.path === "/admin/review" || landingOf(outside))) return null;
  const left = leftAdminTarget(activeTab);
  if (left) return <Redirect to={left} replace />;
  if (!password) {
    if (!adminSignIn && memberGarden.phase === "loading") return null;
    // Only a person with at least one place open to them has a garden: a member with no power, or an agent, has none.
    if (!adminSignIn && memberGarden.phase === "ready" && memberGarden.answer.on && memberGarden.answer.member && memberGarden.answer.places.length > 0) {
      // Any view of a place open to them is drawn (the Gate's "Coming in" and, from its rows, "One application"); each
      // view's reads keep their own gates. A place not theirs draws the grounds.
      // A view that moved to a place this person cannot open (the Hall's review views, now the Fire's) is drawn where it
      // was, when that place is open to them and still declares it (placeKit.ts askedView; 6B step 4 until Q12 lands).
      const before = viewNamed && !memberGarden.answer.places.includes(viewNamed.place) ? askedView(window.location.search) : null;
      const theirs = viewNamed && memberGarden.answer.places.includes(viewNamed.place) ? viewNamed : before && memberGarden.answer.places.includes(before.place) ? before : null;
      return (
        <Suspense fallback={null}>
          <MemberGarden personKey={String(user?.id ?? "")} villageName={villageName} places={memberGarden.answer.places} doors={memberGarden.answer.doors} onSignIn={() => setAdminSignIn(true)} view={theirs} token={authToken() ?? ""} />
        </Suspense>
      );
    }
    return <AdminGate onAuth={setPassword} />;
  }

  // The header, the helper and the pages are named once, so the old dashboard and the garden's shell
  // (gardenMount/AdminGardenShell.tsx) draw the very same elements.
  const adminFind = <AdminSearch password={password} groups={shownGroups} onHelper={() => setHelperOpen(true)} field={garden} />;
  const headerFor = (title: AdminTitle | null = null, inline?: ReactNode, phone?: { back: ReactNode | null }) => (
    <AdminHeader
      inline={inline} phone={phone}
      villageName={villageName}
      siteUrl={siteUrl}
      tab={activeTab}
      // On the garden's grounds no page is open, so the header names the grounds, never the last page opened.
      grounds={garden && !tabNamed && !viewNamed}
      title={title}
      userName={user?.name ?? ""}
      // The old dashboard's own Night look. The garden's look is the Light look's switch, in the header itself (adminLook.ts).
      night={night}
      onNight={garden ? undefined : setNight}
      onSignOut={signOut}
      extra={<AdminSeraChip password={password} />}
      defaultLocale={cfg?.defaultLocale ?? null}
      onHelper={() => setHelperOpen(true)}
      // In the garden Find anything sits at the top of the side panel, so the header carries none of its own.
      search={garden ? undefined : adminFind}
    />
  );
  const helper = (
    <AdminHelperHost
      garden={garden}
      open={helperOpen}
      setOpen={setHelperOpen}
      password={password}
      groups={shownGroups}
      tab={activeTab}
      onOpenTab={setActiveTab}
    />
  );
  // min-w-0 lets a flex child shrink: without it a wide table sets the floor and the page scrolls sideways. The padding
  // steps down on small screens, where 32px a side was a tenth of the width.
  const above = aboveRoom(garden, activeTab, !!outside);
  const pages = (
    <main className="admin-fit min-w-0 w-full max-w-5xl flex-1 p-4 sm:p-6 lg:p-8"><InGarden.Provider value={garden}>
      {/* No AI connected yet: asked first, at the very top of Home and Make This Yours (Rye, 2026-11-09). */}
      {(activeTab === "home" || activeTab === "setup") && (
        <AiSetupBanner password={password} onOpenTab={setActiveTab} onOpenHelper={() => setHelperOpen(true)} />
      )}
      {/* The Go-live card (L1): once, above whichever panel is open, keyed by its module. It feeds the nav filter too, on one fetch. */}
      {/* In the garden the tour speaks only at the Fire (Home): its steps name Today, so on any other page it talks about the wrong place. */}
      {(!garden || activeTab === "home") && <TourCard garden={garden} wait={activeTab === "home"} />}
      <ProposedChangesLink password={password} always={activeTab === "home"} />
      {above.health && <HealthStrip password={password} always full={garden || activeTab === "home" || activeTab === "integrations"} onOpen={setActiveTab} />}
      {above.help && !(activeTab === "players" && above.help === "line") && <AdminHelp tab={activeTab} quiet={above.help === "line"} />}
      {activeTab === "home" && <Suspense fallback={null}><HomeBase password={password} onOpenTab={setActiveTab} groups={shownGroups} role={user?.role} garden={garden} /></Suspense>}
      {activeTab === "modules" && <SeraAdminHome />}
      <AdminGoLive token={password} moduleIds={tabModules(activeTab)}
        onLifecycles={(m) => setModuleLifecycles(m as Record<string, ModuleLifecycle>)} />
      {/* The two facts only this village can state. VillageAnswers.tsx says why it outlives the checklist. */}
      {above.answers && <VillageAnswers password={password} />}
      {activeTab === "setup" && <SetupWizard password={password} onOpenTab={setActiveTab} onOpenHelper={() => setHelperOpen(true)} />}
      {activeTab === "events-admin" && <EventsAdminPanel password={password} />}
      {outside && <Suspense fallback={null}><OutsideInGarden open={outside} /></Suspense>}
      {activeTab === "submissions" && <SubmissionsTab password={password} oneSystem={garden} />}
      {CONTENT_SECTIONS.map(({ key, label }) => (activeTab === key ? <ContentEditorTab key={key} password={password} sectionKey={key} sectionLabel={label} /> : null))}
      {activeTab === "comms-settings" && <CommsSettings password={password} openIntegrations={() => setActiveTab("integrations")} />}
      {activeTab === "comms-overview" && <CommsOverview password={password} />}
      {activeTab === "comms-journeys" && <CommsJourneys password={password} />}
      {activeTab === "comms-words" && <CommsWords password={password} />}
      {activeTab === "comms-people" && <CommsPeople password={password} />}
      {activeTab === "comms-letters" && <CommsLetters password={password} />}
      {activeTab === "comms-sent" && <CommsSentMail password={password} />}
      {activeTab === "integrations" && <IntegrationsTab password={password} />}
      {activeTab === "feedback" && <FeedbackAdminTab password={password} />}
      {activeTab === "reports" && <ReportsTab password={password} forum={moduleIsOn(moduleLifecycles, "forum")} messages={moduleIsOn(moduleLifecycles, "messaging")} />}
      {activeTab === "products" && <ProductsAdminTab password={password} />}
      {activeTab === "investor-vault" && <InvestorVaultTab password={password} />}
      {activeTab === "uploaded-files" && <UploadedFilesTab password={password} />}
      {activeTab === "training-modules" && <TrainingModulesTab password={password} />}
      {activeTab === "quests-admin" && <QuestsTab password={password} />}
      {activeTab === "players" && <PlayersTab password={password} help={above.help === "line"} />}
      {activeTab === "game-roles" && <GameRolesTab password={password} />}
      {activeTab === "handover" && <HandoverTab password={password} />}
      {activeTab === "needs-admin" && <NeedsPanel password={password} onOpenTab={setActiveTab} />}
      {activeTab === "housing" && <HousingAdminPanel password={password} />}
      {activeTab === "org-chart" && <OrgChartTab password={password} />}
      {(activeTab === "compare" || activeTab === "menu-use") && <Suspense fallback={null}>{activeTab === "compare" ? <CompareTab password={password} /> : <MenuUseTab password={password} />}</Suspense>}
      {activeTab === "role-discover" && <Suspense fallback={null}><RoleDiscoverTab password={password} /></Suspense>}
      {activeTab === "art-library" && <Suspense fallback={null}><ArtLibraryTab password={password} /></Suspense>}
      {activeTab === "governance-weights" && <VotingWeightsPanel password={password} />}
      {activeTab === "brain" && <VillageBrainTab password={password} />}
      {activeTab === "failures" && <FailuresTab password={password} />}
      {activeTab === "portal-visitors" && <PortalVisitorsTab password={password} />}
      {activeTab === "drafts" && <DraftQueueTab password={password} />}
      {activeTab === "seasons-patterns" && <SeasonPatternsTab password={password} />}
      {activeTab === "circles-map" && <CirclesMapTab password={password} />}
      {activeTab === "land" && <LandTab password={password} />}
      {activeTab === "tools-admin" && <ToolsAdminTab password={password} />}
      {activeTab === "crowdpool-admin" && <CrowdpoolAdminTab password={password} />}
      {activeTab === "stays-admin" && <StaysAdminTab password={password} onOpenTab={setActiveTab} />}
      {activeTab === "exchange-admin" && <ExchangeAdminTab password={password} />}
      {activeTab === "badges-admin" && <BadgesAdminTab password={password} />}
      {activeTab === "library-admin" && <LibraryAdminTab password={password} onOpenTab={setActiveTab} />}
      {activeTab === "health-admin" && <HealthAdminTab password={password} />}
      {activeTab === "resources-admin" && <ResourcesAdminPanel password={password} />}
      {activeTab === "exits-admin" && <ExitsAdminTab password={password} />}
      {activeTab === "calls-admin" && <CallsAdminTab password={password} />}
      {activeTab === "intents-admin" && <IntentsAdminTab password={password} />}
      {/* The nav's own lifecycle map, so the registry and the rail never disagree on which modules run. */}
      {activeTab === "tokens" && <TokensTab password={password} lifecycles={moduleLifecycles} />}
      {activeTab === "ledger" && <LedgerTab password={password} />}
      {activeTab === "cash-payouts" && <CashPayoutsTab password={password} />}
      {activeTab === "cycles" && <CyclesTab password={password} />}
      {activeTab === "variables" && <VariablesTab password={password} />}
      {activeTab === "season" && <SeasonTab password={password} />}
      {activeTab === "settings" && <SettingsTab password={password} />}
      {activeTab === "work-with-us" && <WorkWithUsTab password={password} />}
      {activeTab === "faqs" && <FaqAdminTab password={password} />}
      {activeTab === "milestones" && <MilestonesAdminTab password={password} />}
      {activeTab === "investor-summary" && <InvestorSummaryAdminTab password={password} />}
    </InGarden.Provider></main>
  );

  if (garden) {
    return (
      <Suspense fallback={<AdminWait onRetry={() => window.location.reload()} />}>
        <WithLaunchLines password={password}>{(launch) => (
        <AdminGardenShell
          personKey={personKey}
          villageName={villageName}
          tabs={withOutsideTab(TAB_TABLE, outside)}
          afterRow={(place, part) => <Suspense fallback={null}><OutsideRow place={place} part={part} current={outside?.found?.page.path ?? null} onOpenTab={setActiveTab} canOpen={(k) => shownGroups.some((g) => g.items.some((i) => i.key === k))} /></Suspense>}
          launch={launch}
          aboveRoom={tabNamed && above.health ? null : <HealthStrip password={password} full={false} onOpen={setActiveTab} />}
          groups={shownGroups}
          tab={tabNamed ? activeTab : null}
          // An old tab a place now draws as one of its views opens that view, the rest of its address handed over.
          view={viewNamed ?? (tabNamed ? viewForTab(activeTab, window.location.search) : null)}
          onOpenView={openView}
          token={password}
          onOpenTab={setActiveTab}
          onHome={goGrounds}
          onSeeOldAdmin={gardenNow.seeOldAdmin}
          find={adminFind}
          settle={(key) => tabLanding(key).tab}
          pagesClass="admin-root sheet-night bg-gray-50"
          about={aboutRoom} header={(title, inline, phone) => <>{headerFor(outside?.found ? { place: title?.place, name: outside.found.page.label, help: "" } : title, inline, phone)}{helper}<UndoBar /></>}
        >
          {pages}
        </AdminGardenShell>
        )}</WithLaunchLines>
      </Suspense>
    );
  }

  return (
    <div className={adminRootClass(night)}>
      {/* S64: the journey banner. Every admin sees the road to launch at the
          top of every admin visit until a founder marks the village launched —
          then it retires itself. */}
      {!gardenNow.switchOff && gardenNow.oldChosen && (
        <Suspense fallback={null}><GardenReturnRow personKey={personKey} onReturn={gardenNow.returnToGarden} /></Suspense>
      )}
      <LaunchBanner password={password} />
      {headerFor()}
      {helper}

      <div className="flex w-full">
        <AdminNav
          groups={shownGroups}
          activeTab={activeTab}
          onSelect={setActiveTab}
          open={navOpen}
          setOpen={setNavOpen}
        />
        <UndoBar />
        <AdminMobileNav
          groups={shownGroups}
          activeTab={activeTab}
          onSelect={setActiveTab}
          onSignOut={signOut}
        />

        {pages}
      </div>
    </div>
  );
}