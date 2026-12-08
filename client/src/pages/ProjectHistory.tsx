import { gardenGate } from "@/lib/gardenGate";
import { useAuth } from "@/contexts/AuthContext";
import { hasAdminAccess } from "@/lib/adminAccess";
import { useVillageName } from "@/hooks/useVillageName";
import { authToken, useCatalyst } from "@/lib/gameApi";
import { readStoredJson, removeStored, writeStoredJson } from "@/lib/safeStorage";
import { usePageVars } from "@/hooks/usePageContent"; import { useStoryPageOffAlone } from "@/lib/brochure";
import { withoutUntouchedNew } from "@/lib/planEdits";
import { DecisionsEditor, EmptyPlanNote, PlanEditBar, PlanWeeksEditor } from "@/components/commandCentre/PlanEditor";
import { fillVars } from "@shared/pageContent/resolve";
import {
  DELIVERY_STATUSES,
  isDeliveryStatus,
  PLAN_LIMITS,
  planIds,
  planProblems,
  UNLOADED_PLAN as EMPTY_PLAN,
  VILLAGE_OWNED,
  visibleTasks,
  type CommandCentrePlan,
  type DeliveryStatus,
  type PlanTask,
} from "@shared/commandCentrePlan";
import { useState, useEffect, FormEvent, type ComponentType, type ReactNode, type TextareaHTMLAttributes } from "react";
import Layout from "@/components/Layout";
import { Link } from "wouter";
import { useLingui, Trans } from "@lingui/react/macro"; import { msg } from "@lingui/core/macro"; import type { MessageDescriptor } from "@lingui/core";
// The economics view lives with the Journey components now, because this page
// is a shopfront page a fork replaces wholesale. Re-exported under its old
// name so an import from this page keeps working.
import { EconomicsView } from "@/components/journey/EconomicsView";
export { EconomicsView };
import { CheckSquare, XSquare, Square, ExternalLink, CheckCircle2, ChevronRight, ChevronDown, FileText, Calendar, TreePine, Lock, Edit2, Save, LayoutGrid, StickyNote, ClipboardList } from "lucide-react";
import { Pines } from "@/components/sacred/living";
import GrowingTextField from "@/components/form/GrowingTextField";
import MicInput from "@/components/form/MicInput";

// ─── External Resource Links ─────────────────────────────────────────────────

/**
 * WHAT THIS LIST USED TO BE, and why it is now empty in the code.
 *
 * Four links lived here as a module constant: three unlisted working
 * documents and one project's own host. This page is admin-gated, so they
 * read as private. They were not.
 *
 * A route guard decides who the app will DRAW a page for. It decides nothing
 * about who can download the JavaScript that page was compiled from. This
 * page is a lazy chunk, its filename sits inside the entry bundle every
 * anonymous visitor downloads, and the assets directory answers anyone who
 * asks. Three requests and no account stood between a stranger and those
 * links, for as long as they were here.
 *
 * They are not deleted. They moved to `journey.resources`, which a founder
 * edits below and which is served only through the same admin gate the rest
 * of this page's state already passes. It ships EMPTY, so a village that
 * clones this platform inherits no link that belongs to somebody else.
 */
interface ResourceLink {
  label: string;
  url: string;
}

// ─── The plan ─────────────────────────────────────────────────────────────────

/*
 * THE BUILD PLAN IS DATA NOW (Rye, 2026-10-22: the Command Centre is to be
 * "editable").
 *
 * Six dated weeks, 71 tasks, ten decisions, the build partner's name and the
 * intro line were compiled into this file. They now arrive from
 * `GET /api/journey/state` as `plan`, and an admin edits them in place on
 * this page (components/commandCentre/PlanEditor.tsx). The default is the
 * plan this file used to carry, with the same ids, so every tick, card, note
 * and decision already stored keeps matching: shared/commandCentrePlan.ts
 * holds the rules, server/lib/commandCentrePlanDefault.ts the default.
 *
 * The default lives on the server on purpose. Compiled in, it shipped inside
 * this page's chunk, which any visitor can download whatever the route gate
 * says (see the working-documents note above).
 *
 * The village-side owner keeps the stored id `"amora"` (VILLAGE_OWNED): every
 * owner choice writes it, so renaming it would reclassify every saved row.
 * What a founder reads is their own village's name, resolved at render.
 */

// ─── Quick Links ──────────────────────────────────────────────────────────────

/*
 * WHAT THIS LIST USED TO BE.
 *
 * `PAGES` carried nineteen pages of section-by-section site copy plus a list
 * of unresolved placeholders per page, and the editor over it wrote every
 * edit into `app_config['journey-state'].copy` under a `<page>-<n>` key. No
 * page on this site has ever read one of those keys: the copy shipped inside
 * the page components, so the tracker was a second copy of the site that
 * drifted from the first the moment anybody typed in it. The placeholder
 * sheet counted the same fiction and reported progress against it.
 *
 * What survives is the part that always worked: a link to each live page.
 * The old list also hid /seasonal-festivals behind a filter saying the route
 * did not exist yet. It exists (App.tsx), so it is here with the rest.
 *
 * The membership page's link reads the village's own commitment name, the
 * word its page and its journeys use, rather than one village's.
 */
type T = (d: MessageDescriptor) => string; // the page's t, handed to the helpers below, which write each message as msg(...)
const buildQuickLinks = (villageName: string, commitmentName: string, t: T): { emoji: string; title: string; url: string }[] => [
  { emoji: "🏠", title: t(msg({ message: "Home", context: "Command Centre, sidebar quick links: the link to the Home page" })), url: "/" },
  { emoji: "💌", title: commitmentName.charAt(0).toUpperCase() + commitmentName.slice(1), url: "/love-letter" },
  { emoji: "📖", title: t(msg({ message: `${villageName} Game Guide`, context: "Command Centre, sidebar quick links: the link to the game guide page" })), url: "/co-creators-guide" },
  { emoji: "🤝", title: t(msg({ message: "Good Neighbor", context: "Command Centre, sidebar quick links: the link to the Good Neighbor page" })), url: "/rights#good-neighbor" },
  { emoji: "💰", title: t(msg({ message: "Investor Journey", context: "Command Centre, sidebar quick links: the link to the Investor Journey page" })), url: "/investor" },
  { emoji: "🌿", title: t(msg({ message: "Village Steward", context: "Command Centre, sidebar quick links: the link to the Village Steward page" })), url: "/steward" },
  { emoji: "⚖️", title: t(msg({ message: "Steward Rights & Responsibilities", context: "Command Centre, sidebar quick links: the link to the Steward Rights & Responsibilities page" })), url: "/rights#steward-rights" },
  { emoji: "🏡", title: t(msg({ message: "Resident Journey", context: "Command Centre, sidebar quick links: the link to the Resident Journey page" })), url: "/resident" },
  { emoji: "🛡️", title: t(msg({ message: "Resident Rights & Responsibilities", context: "Command Centre, sidebar quick links: the link to the Resident Rights & Responsibilities page" })), url: "/rights#resident-rights" },
  { emoji: "⚙️", title: t(msg({ message: "How We Create", context: "Command Centre, sidebar quick links: the link to the How We Create page" })), url: "/how-we-create" },
  { emoji: "⚔️", title: t(msg({ message: "Community Quests", context: "Command Centre, sidebar quick links: the link to the Community Quests page" })), url: "/quests" },
  { emoji: "🎉", title: t(msg({ message: "Seasonal Festivals", context: "Command Centre, sidebar quick links: the link to the Seasonal Festivals page" })), url: "/seasonal-festivals" },
  { emoji: "🌱", title: t(msg({ message: "Prosperity Journey", context: "Command Centre, sidebar quick links: the link to the Prosperity Journey page" })), url: "/prosperity" },
  { emoji: "📋", title: t(msg({ message: "Governance Roles", context: "Command Centre, sidebar quick links: the link to the Governance Roles page" })), url: "/roles" },
  { emoji: "🔵", title: t(msg({ message: "Circles", context: "Command Centre, sidebar quick links: the link to the Circles page" })), url: "/circles" },
  { emoji: "👥", title: t(msg({ message: "Team", context: "Command Centre, sidebar quick links: the link to the Team page" })), url: "/team" },
  { emoji: "🗺️", title: t(msg({ message: "Master Plan", context: "Command Centre, sidebar quick links: the link to the Master Plan page" })), url: "/master-plan" },
  { emoji: "💼", title: t(msg({ message: "Opportunities", context: "Command Centre, sidebar quick links: the link to the Opportunities page" })), url: "/opportunities" },
  { emoji: "🏘️", title: t(msg({ message: "Housing", context: "Command Centre, sidebar quick links: the link to the Housing page" })), url: "/housing" },
];

/**
 * The key the owner dropdown used to save under, in this browser only. Read
 * once, sent to the server to fill whatever it does not already hold, and
 * cleared when that lands.
 */
const LOCAL_OWNERS_KEY = "amora-timeline-overrides";

// ─── Component ────────────────────────────────────────────────────────────────

type KanbanColumn = "assigned" | "actioning" | "needs-support" | "completed";

interface KanbanEntry {
  column: KanbanColumn;
  assignee: string;
}

interface DecisionEntry {
  status: "open" | "decided";
  chosen: string;
  notes: string;
}

type ViewId = "timeline" | "kanban" | "decisions" | "discussion" | "economics";

const API_BASE = "";

interface JourneyState {
  checkboxes: Record<string, 0 | 1 | 2>;
  copy: Record<string, string>;
  kanban: Record<string, KanbanEntry>;
  decisions: Record<string, DecisionEntry>;
  /** The founding team's own working documents, written here, never shipped. */
  resources: ResourceLink[];
  /** The plan, resolved by the server: the village's own, or today's default. */
  plan: CommandCentrePlan;
  /** Owner choices from each row's dropdown, by task id. */
  owners: Record<string, DeliveryStatus>;
}

function getDefaultCheckboxState(d: PlanTask): 0 | 1 | 2 {
  return d.status === "done" ? 1 : 0;
}

function getEffectiveState(
  id: string,
  d: PlanTask,
  serverCheckboxes: Record<string, 0 | 1 | 2>
): 0 | 1 | 2 {
  return id in serverCheckboxes ? serverCheckboxes[id] : getDefaultCheckboxState(d);
}

type BucketId = "urgent" | "in-motion" | "completed" | "amora-call";

/** The owner a row reads as: the dropdown's choice when one was made. */
function getEffectiveStatus(
  d: PlanTask,
  owners: Record<string, DeliveryStatus>
): DeliveryStatus {
  return owners[d.id] ?? d.status;
}

function getBucket(
  d: PlanTask,
  state: 0 | 1 | 2,
  owners: Record<string, DeliveryStatus>
): BucketId {
  if (state === 2) return "completed";
  const s = getEffectiveStatus(d, owners);
  if (s === VILLAGE_OWNED || s === "collab") return "amora-call";
  if (s === "done" || state === 1) return "in-motion";
  return "urgent";
}

const buildBuckets = (villageName: string, t: T): { id: BucketId; dot: string; label: string; goal: string; tone: string }[] => [
  { id: "urgent", dot: "bg-destructive", label: t(msg({ message: "Urgent", context: "Command Centre, timeline bucket: items that need attention now" })), goal: t(msg({ message: "Pending items that need attention now.", context: "Command Centre, timeline bucket: what the Urgent group holds" })), tone: "bg-destructive/10 border-destructive text-foreground" },
  { id: "in-motion", dot: "bg-amber", label: t(msg({ message: "In Motion", context: "Command Centre, timeline bucket: items in progress" })), goal: t(msg({ message: `Currently in progress. Delivered, awaiting ${villageName}.`, context: "Command Centre, timeline bucket: what the In Motion group holds" })), tone: "bg-amber/15 border-amber/40 text-amber-ink" },
  { id: "completed", dot: "bg-open", label: t(msg({ message: "Completed", context: "Command Centre, timeline bucket: items that are done" })), goal: t(msg({ message: `Done and confirmed by ${villageName}.`, context: "Command Centre, timeline bucket: what the Completed group holds" })), tone: "bg-open/10 border-open/40 text-open" },
  { id: "amora-call", dot: "bg-notice", label: t(msg({ message: `${villageName}'s Call`, context: "Command Centre, timeline bucket: items the village decides" })), goal: t(msg({ message: `Decisions or actions for the ${villageName} team to lead.`, context: "Command Centre, timeline bucket: what the village's call group holds" })), tone: "bg-notice/10 border-notice/40 text-notice" },
];

// Two axes, read at a glance: WHO owns an item (from the status dropdown) and
// WHAT STAGE it's at (from the checkbox). The pills below derive from those.
// The build side is named by the plan's `partnerName`, which an admin edits.
function ownerMeta(status: DeliveryStatus, villageName: string, partnerName: string, t: T): { label: string; cls: string } {
  if (status === VILLAGE_OWNED) return { label: villageName, cls: "bg-amber/20 text-amber-ink border-amber/40" };
  if (status === "collab") return { label: t(msg({ message: "Both", context: "Command Centre, owner pill: shared between the build side and the village" })), cls: "bg-notice/10 text-notice border-notice/40" };
  return { label: partnerName, cls: "bg-teal-deep/10 text-teal-deep border-teal-deep/20" };
}
function stageMeta(state: 0 | 1 | 2, status: DeliveryStatus, t: T): { label: string; cls: string } {
  if (state === 2) return { label: t(msg({ message: "Confirmed", context: "Command Centre, stage pill: the village confirmed it" })), cls: "bg-open/10 text-open border-open/40" };
  if (state === 1 || status === "done") return { label: t(msg({ message: "In progress", context: "Command Centre, stage pill: delivered, waiting for the village" })), cls: "bg-teal/10 text-notice border-teal/20" };
  return { label: t(msg({ message: "To do", context: "Command Centre, stage pill: not started" })), cls: "bg-muted text-muted-foreground border-border" };
}

interface DiscussionTopic {
  id: string;
  text: string;
  createdAt: string;
  resolved: boolean;
}

// ─── Password Gate ────────────────────────────────────────────────────────────

/**
 * S2: the Command Centre rides the same admin identities as /admin. The second
 * shared password is retired; this gate auto-unlocks for a signed-in admin or
 * founder, and points everyone else at the admin sign-in.
 *
 * ── IT USED TO BE A TWO-STEP DEAD END ────────────────────────────────────
 *
 * Three things went wrong on one screen and they compounded:
 *
 *   1. `fixed inset-0` with no `<Layout>`, so the site shell was gone. The
 *      page carried ONE link in total.
 *   2. That link went to `/admin`, which signed out carries zero links of
 *      its own. So the only way forward ended somewhere with no way forward.
 *   3. The heading read "Journey to Launch", which is a DIFFERENT page in
 *      this router (`/journey-to-launch`). A visitor was told the name of
 *      somewhere they were not.
 *
 * `/journey-to-launch` gates the same area correctly and is the model this
 * now follows: keep the site shell, so a visitor who followed a shared link
 * always has the header, the footer and the tab bar to leave by. The heading
 * says where they actually are.
 */
function PasswordGate({ onUnlock }: { onUnlock: (pw: string) => void }) {
  const { user, loading } = useAuth(); const { t } = useLingui();
  const isAdmin = hasAdminAccess(user);

  useEffect(() => {
    if (isAdmin) {
      const token = authToken();
      if (token) onUnlock(token);
    }
  }, [isAdmin, onUnlock]);

  return (
    <Layout>
      <div className="py-24 flex justify-center px-4">
        <div className="bg-card border border-border rounded-2xl p-8 max-w-sm w-full">
          <div className="flex flex-col items-center gap-4 mb-6">
            <div className="w-12 h-12 bg-teal-deep/10 rounded-full flex items-center justify-center">
              <Lock className="w-6 h-6 text-teal-deep" />
            </div>
            <div className="text-center">
              {/* The name the page gives itself once it opens, so the gate and the page behind it agree.
                  The gate's own h1, so a signed-out page still has its heading (QA P1-16). */}
              <h1 className="font-display text-xl font-bold text-teal-deep"><Trans context="Command Centre, the name the page gives itself">Command Centre</Trans></h1>
              <p className="text-muted-foreground text-sm mt-1">
                {loading || isAdmin
                  ? t({ message: "Checking your access…", context: "Command Centre sign-in gate, waiting for the session" })
                  : user
                  ? t({ message: `Signed in as ${user.name}, but this area is for the founding team.`, context: "Command Centre sign-in gate, a signed-in person who is not on the founding team" })
                  : t({ message: "The Command Centre is for the founding team.", context: "Command Centre sign-in gate, a visitor who is not signed in" })}
              </p>
            </div>
          </div>
          {!loading && !isAdmin && (
            <a
              href="/admin"
              className="block w-full bg-teal-deep text-white py-3 rounded-xl font-semibold text-sm hover:bg-teal-deep-dark transition-colors text-center"
            >
              <Trans context="Command Centre sign-in gate, the link to the admin sign-in">Sign in with an admin account</Trans>
            </a>
          )}
        </div>
      </div>
    </Layout>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

function ProjectHistory() {
  const [authenticated, setAuthenticated] = useState(false);
  const [journeyPassword, setJourneyPassword] = useState<string>("");
  if (!authenticated) {
    return <PasswordGate onUnlock={(pw) => { setJourneyPassword(pw); setAuthenticated(true); }} />;
  }
  return (
    <Layout>
      <VillageBoardBody token={journeyPassword} />
    </Layout>
  );
}

/** The board's views, by the name its rail gives each. */
export type BoardViewId = ViewId;

/**
 * WHAT THE BOARD HOLDS, for a frame of its own: the same state, the same writes and the same views this page draws,
 * read from the same `GET /api/journey/state`. The Stage (components/admin/stage) arranges these inside the garden;
 * this page never imports the Stage. Nothing here decides who may read the board: every read and write asks the
 * server's own gate, as it always has.
 */
export interface VillageBoard {
  villageName: string;
  fill: (text: string) => string;
  /** The name an admin is signed in as, for the working documents' note. */
  signedInAs: string;
  loading: boolean;
  /** True once the server has answered with a plan. */
  planLoaded: boolean;
  plan: CommandCentrePlan;
  planDraft: CommandCentrePlan | null;
  setPlanDraft: (plan: CommandCentrePlan | null) => void;
  startEditingPlan: () => void;
  activeView: ViewId;
  setActiveView: (view: ViewId) => void;
  /** The open view, its plan editor and the line about the last write: what the page draws in its main column. */
  mainContent: ReactNode;
  counts: { tasks: number; confirmed: number; delivered: number; openDecisions: number; decisions: number; openTopics: number };
  resources: ResourceLink[];
  editingResources: boolean;
  setEditingResources: (on: boolean) => void;
  resourceDraft: ResourceLink[];
  setResourceDraft: (rows: ResourceLink[]) => void;
  saveResources: () => void;
  quickLinks: { emoji: string; title: string; url: string }[];
}

export interface VillageBoardBodyProps {
  /** The admin's session token: the board's reads and writes carry it, as the page's always have. */
  token: string;
  /** The free-text box the views draw. The page draws a plain one; the Stage hands in the shared kit's. */
  TextArea?: ComponentType<TextareaHTMLAttributes<HTMLTextAreaElement>> | "textarea";
  /** A frame of the caller's own. Left out, the board is drawn exactly as this page draws it. */
  arrange?: (board: VillageBoard) => ReactNode;
}

/** The board itself: its state, its writes and its views. The page above is this, inside the site's shell. */
export function VillageBoardBody({ token: journeyPassword, TextArea = GrowingTextField, arrange }: VillageBoardBodyProps) {
  const catalyst = useCatalyst(); const { t } = useLingui(); const who = catalyst.aName;
  const villageName = useVillageName();
  const pageVars = usePageVars();
  /** `{village}` and the other words, filled for reading. The editor shows them raw. */
  const fill = (text: string) => fillVars(text, pageVars ?? { village: villageName });
  const buckets = buildBuckets(villageName, t);
  const pageOff = useStoryPageOffAlone(); /* a story page switched off on its own leaves the quick links */ const QUICK_LINKS = buildQuickLinks(villageName, pageVars?.commitment ?? "membership agreement", t).filter((l) => !pageOff(l.url));
  const journeyHeaders = (extra: Record<string, string> = {}): Record<string, string> => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${journeyPassword}`,
    ...extra,
  });
  const [activeView, setActiveView] = useState<ViewId>("timeline");
  const [serverState, setServerState] = useState<JourneyState>({
    checkboxes: {}, copy: {}, kanban: {}, decisions: {}, resources: [], plan: EMPTY_PLAN, owners: {},
  });
  /** Every task a reader sees, in plan order, carrying its week. */
  const TASKS = visibleTasks(serverState.plan);
  /** Every decision a reader sees, in plan order. */
  const DECISIONS = serverState.plan.decisions.filter((dec) => !dec.hidden);
  /** What the last journey write actually did. Empty while everything lands. */
  const [writeNote, setWriteNote] = useState("");
  const [loadingState, setLoadingState] = useState(true);
  /** True once the server has answered with a plan, which editing needs. */
  const [planLoaded, setPlanLoaded] = useState(false);
  /** The plan being edited, or null when nobody is editing. Saved whole. */
  const [planDraft, setPlanDraft] = useState<CommandCentrePlan | null>(null);
  const [savingPlan, setSavingPlan] = useState(false);
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [editingDecision, setEditingDecision] = useState<string | null>(null);
  const [decisionDraft, setDecisionDraft] = useState<{ chosen: string; notes: string }>({ chosen: "", notes: "" });
  const [editingResources, setEditingResources] = useState(false);
  const [resourceDraft, setResourceDraft] = useState<ResourceLink[]>([]);

  // Discussion topics stay in this browser, and the Discussion view says so.
  const [discussions, setDiscussions] = useState<DiscussionTopic[]>([]);
  const [newTopic, setNewTopic] = useState("");

  useEffect(() => {
    const disc = readStoredJson("local", "amora-discussions");
    if (disc.status === "value" && Array.isArray(disc.value)) setDiscussions(disc.value as DiscussionTopic[]);
  }, []);

  const saveDiscussions = (next: DiscussionTopic[]) => {
    setDiscussions(next);
    writeStoredJson("local", "amora-discussions", next);
  };

  const addTopic = () => {
    const text = newTopic.trim();
    if (!text) return;
    const entry: DiscussionTopic = {
      id: `disc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      createdAt: new Date().toISOString(),
      resolved: false,
    };
    saveDiscussions([entry, ...discussions]);
    setNewTopic("");
  };

  const toggleTopicResolved = (id: string) => {
    saveDiscussions(discussions.map((topic) => (topic.id === id ? { ...topic, resolved: !topic.resolved } : topic)));
  };

  const deleteTopic = (id: string) => {
    saveDiscussions(discussions.filter((topic) => topic.id !== id));
  };

  // S2: no stored secret to restore — the gate auto-unlocks for admins.

  // Load server state once the gate opens (S2: reads are auth-gated now too —
  // the tracker was publicly readable while only writes checked auth).
  useEffect(() => {
    fetch(`${API_BASE}/api/journey/state`, { headers: journeyHeaders() })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((data: Partial<JourneyState>) => {
        const owners = data.owners && typeof data.owners === "object" ? data.owners : {};
        setServerState({
          checkboxes: data.checkboxes ?? {},
          copy: data.copy ?? {},
          kanban: data.kanban ?? {},
          decisions: data.decisions ?? {},
          // A village that has written no links has none, rather than
          // inheriting the ones this page used to carry in its own code.
          resources: Array.isArray(data.resources) ? data.resources : [],
          plan: data.plan ?? EMPTY_PLAN,
          owners,
        });
        setPlanLoaded(!!data.plan);
        setLoadingState(false);
        void importLocalOwners(owners);
      })
      .catch(() => {
        setWriteNote(t({ message: "The tracker could not load from the server. Reload the page to try again.", context: "Command Centre, the line above the board when the first load fails" }));
        setLoadingState(false);
      });
    // The body is drawn once the gate opens, with the token it opened with, so
    // this fires exactly once, when the gate opens.
  }, [journeyPassword]);

  /**
   * THE ONE-TIME MOVE OF THIS BROWSER'S OWNER CHOICES TO THE SERVER.
   *
   * The owner dropdown used to save only here, in localStorage, under a page
   * sentence saying everything was synced to the server. So each admin's
   * browser may hold choices nobody else ever saw. They go up once, filling
   * only the rows the server has no choice for (the server's answer is what
   * every other admin has been reading), and the local copy is cleared when
   * that lands. A refused import leaves it in place for the next load.
   */
  const importLocalOwners = async (serverOwners: Record<string, DeliveryStatus>) => {
    const local = readStoredJson("local", LOCAL_OWNERS_KEY);
    if (local.status !== "value" || !local.value || typeof local.value !== "object" || Array.isArray(local.value)) return;
    const owners = Object.fromEntries(
      Object.entries(local.value as Record<string, unknown>).filter(
        (entry): entry is [string, DeliveryStatus] => isDeliveryStatus(entry[1]) && !(entry[0] in serverOwners),
      ),
    );
    if (Object.keys(owners).length === 0) {
      removeStored("local", LOCAL_OWNERS_KEY);
      return;
    }
    const answer = await journeyPost("/api/journey/owners/import", { owners });
    if (!answer.ok) return;
    const merged = answer.body?.owners;
    if (merged && typeof merged === "object") setServerState((prev) => ({ ...prev, owners: merged }));
    removeStored("local", LOCAL_OWNERS_KEY);
  };

  /**
   * A journey write that reports what the server actually said.
   *
   * Every write on this page moved the screen first and rolled back inside a
   * `catch`. `fetch` resolves on a 401 and on a 500, so that rollback only
   * ever ran for a dead network: an expired journey password refused all six
   * writes with a 401 and the founding team's tracker went on showing ticks,
   * notes, cards and decisions that were never written down. Nothing on the
   * page said so, and a reload was the only way to find out.
   *
   * Returns whether it landed, so each caller does its own rollback and the
   * one at the top of the page says a single sentence about it.
   *
   * IT ONLY EVER SETS. Clearing on success looked right and was the same
   * defect again: moving a card to "completed" and deciding a linked decision
   * both fire two writes at once, so a checkbox refused with a 401 wrote its
   * sentence and the kanban write that succeeded a moment later wiped it. The
   * four handlers below clear the slot as they start, which is one clean slate
   * per thing a person does, and a failure from either write survives.
   */
  const journeyPost = async (path: string, body: unknown): Promise<{ ok: boolean; body: any }> => {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method: "POST",
        headers: journeyHeaders(),
        body: JSON.stringify(body),
      });
      const answer = await res.json().catch(() => null);
      if (res.ok) return { ok: true, body: answer };
      // A refusal often says exactly what was wrong with it. Reporting only
      // the status number throws that sentence away and leaves somebody
      // guessing at a form they could have fixed in one edit.
      const said = String(answer?.error ?? "").trim();
      setWriteNote(
        res.status === 401
          ? t({ message: "The tracker did not save that. Your journey password is no longer accepted, so reload the page and sign in again.", context: "Command Centre, the line above the board when a save is refused for sign-in" })
          : said
          ? t({ message: `The tracker did not save that: ${said}`, context: "Command Centre, the line above the board when a save is refused with a reason" })
          : t({ message: `The tracker did not save that (${res.status}). What you see is back to what the server holds.`, context: "Command Centre, the line above the board when a save is refused with a status number" }),
      );
    } catch {
      setWriteNote(t({ message: "The tracker did not reach the server. What you see is back to what the server holds.", context: "Command Centre, the line above the board when a save cannot reach the server" }));
    }
    return { ok: false, body: null };
  };

  /** Whether a journey write landed; most callers need nothing else. */
  const journeyWrite = async (path: string, body: unknown): Promise<boolean> => (await journeyPost(path, body)).ok;

  /**
   * One row's owner, from its dropdown. Saved to the server like every other
   * mark on this page, and rolled back if the server refuses it.
   */
  const setItemStatus = async (id: string, status: DeliveryStatus) => {
    setWriteNote("");
    const before = serverState.owners[id];
    setServerState((prev) => ({ ...prev, owners: { ...prev.owners, [id]: status } }));
    if (!(await journeyWrite("/api/journey/owner", { id, status }))) {
      setServerState((prev) => {
        const owners = { ...prev.owners };
        if (before === undefined) delete owners[id];
        else owners[id] = before;
        return { ...prev, owners };
      });
    }
  };

  /** Every key the stored state uses, so a new plan item never inherits one. */
  const stateKeys = (): string[] => [
    ...Object.keys(serverState.checkboxes),
    ...Object.keys(serverState.kanban),
    ...Object.keys(serverState.decisions),
    ...Object.keys(serverState.owners),
    ...Object.keys(serverState.copy).map((k) => k.replace(/^note-/, "")),
  ];

  /**
   * Save the edited plan whole. The same check the route runs, first, so a
   * problem is named before anything is sent; then the server's own answer,
   * which also refuses a plan somebody else saved over in the meantime.
   * Nothing is lost on a refusal: the editor stays open with the draft in it.
   */
  const savePlan = async () => {
    if (!planDraft) return;
    setWriteNote("");
    const draft = withoutUntouchedNew(planDraft, serverState.plan);
    const problems = planProblems(draft, serverState.plan);
    if (problems.length > 0) {
      setPlanDraft(draft);
      setWriteNote(t({ message: `The plan was not saved: ${problems[0]}`, context: "Command Centre, the line above the board when the plan fails its own check" }));
      return;
    }
    setSavingPlan(true);
    const { revision, ...plan } = draft;
    const answer = await journeyPost("/api/journey/plan", { plan, revision: serverState.plan.revision });
    setSavingPlan(false);
    if (!answer.ok || !answer.body?.plan) {
      setPlanDraft(draft);
      return;
    }
    setServerState((prev) => ({ ...prev, plan: answer.body.plan }));
    setPlanDraft(null);
  };

  const startEditingPlan = () => {
    setWriteNote("");
    setPlanDraft(JSON.parse(JSON.stringify(serverState.plan)) as CommandCentrePlan);
    if (activeView !== "timeline" && activeView !== "decisions") setActiveView("timeline");
  };

  const cycleCheckbox = async (d: PlanTask) => {
    setWriteNote("");
    const current = getEffectiveState(d.id, d, serverState.checkboxes);
    const next: 0 | 1 | 2 = current === 0 ? 1 : current === 1 ? 2 : 0;
    // Optimistic update
    setServerState((prev) => ({
      ...prev,
      checkboxes: { ...prev.checkboxes, [d.id]: next },
    }));
    if (!(await journeyWrite("/api/journey/checkbox", { id: d.id, state: next }))) {
      setServerState((prev) => ({
        ...prev,
        checkboxes: { ...prev.checkboxes, [d.id]: current },
      }));
    }
  };

  const toggleExpanded = (id: string) => {
    setExpandedItems((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const startEditNote = (id: string) => {
    setNoteDraft(serverState.copy[`note-${id}`] ?? "");
    setEditingNote(id);
  };

  const saveNote = async (deliverableId: string) => {
    setWriteNote("");
    const sectionId = `note-${deliverableId}`;
    const draft = noteDraft;
    const before = serverState.copy[sectionId];
    setServerState((prev) => ({
      ...prev,
      copy: { ...prev.copy, [sectionId]: draft },
    }));
    setEditingNote(null);
    if (!(await journeyWrite("/api/journey/copy", { sectionId, content: draft }))) {
      // The editor is put back with the text still in it, so a refused save
      // never costs somebody the paragraph they just wrote.
      setServerState((prev) => ({
        ...prev,
        copy: { ...prev.copy, [sectionId]: before ?? "" },
      }));
      setNoteDraft(draft);
      setEditingNote(deliverableId);
    }
  };

  const updateKanban = async (id: string, column: KanbanColumn, assignee: string) => {
    setWriteNote("");
    const before = serverState.kanban[id];
    // Optimistic update
    setServerState((prev) => ({
      ...prev,
      kanban: { ...prev.kanban, [id]: { column, assignee } },
    }));
    // If moved to completed, also mark checkbox as state 2
    if (column === "completed") {
      const d = TASKS.find((x) => x.id === id);
      if (d) {
        const wasChecked = serverState.checkboxes[id];
        setServerState((prev) => ({
          ...prev,
          checkboxes: { ...prev.checkboxes, [id]: 2 },
        }));
        void journeyWrite("/api/journey/checkbox", { id, state: 2 }).then((landed) => {
          if (!landed) {
            setServerState((prev) => {
              const checkboxes = { ...prev.checkboxes };
              if (wasChecked === undefined) delete checkboxes[id];
              else checkboxes[id] = wasChecked;
              return { ...prev, checkboxes };
            });
          }
        });
      }
    }
    if (!(await journeyWrite("/api/journey/kanban", { id, column, assignee }))) {
      setServerState((prev) => {
        const kanban = { ...prev.kanban };
        if (before === undefined) delete kanban[id];
        else kanban[id] = before;
        return { ...prev, kanban };
      });
    }
  };

  const updateDecision = async (id: string, status: "open" | "decided", chosen: string, notes: string) => {
    setWriteNote("");
    const before = serverState.decisions[id];
    setServerState((prev) => ({
      ...prev,
      decisions: { ...prev.decisions, [id]: { status, chosen, notes } },
    }));
    // If decided and has a linked timeline item, mark it as state 1 (delivered)
    const def = DECISIONS.find((decDef) => decDef.id === id);
    if (status === "decided" && def?.linkedItem) {
      const linkedD = TASKS.find((x) => x.id === def.linkedItem);
      if (linkedD) {
        const current = getEffectiveState(linkedD.id, linkedD, serverState.checkboxes);
        if (current === 0) {
          const linkedId = def.linkedItem;
          const wasChecked = serverState.checkboxes[linkedId];
          setServerState((prev) => ({
            ...prev,
            checkboxes: { ...prev.checkboxes, [linkedId]: 1 },
          }));
          void journeyWrite("/api/journey/checkbox", { id: linkedId, state: 1 }).then((landed) => {
            if (!landed) {
              setServerState((prev) => {
                const checkboxes = { ...prev.checkboxes };
                if (wasChecked === undefined) delete checkboxes[linkedId];
                else checkboxes[linkedId] = wasChecked;
                return { ...prev, checkboxes };
              });
            }
          });
        }
      }
    }
    if (await journeyWrite("/api/journey/decision", { id, status, chosen, notes })) {
      setEditingDecision(null);
      return;
    }
    // The editor stays open on a refusal, holding what was typed, because
    // closing it is the page's way of saying the decision was recorded.
    setServerState((prev) => {
      const decisions = { ...prev.decisions };
      if (before === undefined) delete decisions[id];
      else decisions[id] = before;
      return { ...prev, decisions };
    });
  };

  /**
   * The working documents this team keeps outside the site.
   *
   * Written here and stored behind the same admin gate as everything else on
   * this page, because they used to be compiled into the page's own chunk and
   * a chunk is public whatever the route guard says. The editor rolls back on
   * a refusal and keeps the rows on screen, the same shape the note editor
   * uses: a save the server declined never costs somebody what they typed.
   */
  const saveResources = async () => {
    setWriteNote("");
    const cleaned = resourceDraft
      .map((r) => ({ label: r.label.trim(), url: r.url.trim() }))
      .filter((r) => r.label || r.url);
    const before = serverState.resources;
    setServerState((prev) => ({ ...prev, resources: cleaned }));
    if (await journeyWrite("/api/journey/resources", { resources: cleaned })) {
      setEditingResources(false);
      return;
    }
    setServerState((prev) => ({ ...prev, resources: before }));
    setResourceDraft(cleaned);
    setEditingResources(true);
  };

  // Known assignees for auto-suggest
  const knownAssignees = Array.from(
    new Set(
      Object.values(serverState.kanban)
        .map((e) => e.assignee)
        .filter(Boolean)
    )
  );

  // Progress: weighted - delivered (state 1) = 50%, village-confirmed (state 2) = 100%
  const allDeliverables = TASKS;
  const deliveryScore = allDeliverables.reduce((acc, d) => {
    const state = getEffectiveState(d.id, d, serverState.checkboxes);
    return acc + (state === 1 ? 0.5 : state === 2 ? 1 : 0);
  }, 0);
  const progressPct = allDeliverables.length ? Math.round((deliveryScore / allDeliverables.length) * 100) : 0;
  const confirmedCount = allDeliverables.filter(
    (d) => getEffectiveState(d.id, d, serverState.checkboxes) === 2
  ).length;
  const deliveredCount = allDeliverables.filter(
    (d) => getEffectiveState(d.id, d, serverState.checkboxes) === 1
  ).length;

  // ── The main column: the line about the last write, the plan's edit bar, and the open view.
  const mainContent = (
    <>
          {/* Sits above every view, because a write can be started from any of
              them and the sentence has to survive a view switch. */}
          {writeNote && (
            <div
              role="alert"
              className="max-w-4xl mx-auto mb-4 flex items-start gap-3 rounded-xl border border-destructive bg-destructive/10 px-4 py-3 text-sm text-foreground"
            >
              <span className="flex-1">{writeNote}</span>
              <button
                onClick={() => setWriteNote("")}
                className="shrink-0 text-destructive hover:text-destructive"
                aria-label={t({ message: "Dismiss this message", context: "Command Centre, the button that clears the line above the board" })}
              >
                ×
              </button>
            </div>
          )}
          {!loadingState && planLoaded && (planDraft || activeView === "timeline" || activeView === "decisions") && (
            <PlanEditBar editing={!!planDraft} saving={savingPlan} onEdit={startEditingPlan} onSave={savePlan} onCancel={() => { setPlanDraft(null); setWriteNote(""); }} />
          )}
          {loadingState ? (
            <div className="flex items-center justify-center h-64">
              <div className="text-muted-foreground text-sm"><Trans context="Command Centre, shown while the board loads">Loading...</Trans></div>
            </div>
          ) : (
            <>
              {/* ── THE PLAN, EDITED IN PLACE ────────────────────────────── */}
              {planDraft && activeView === "timeline" && (
                <div className="max-w-4xl mx-auto">
                  <PlanWeeksEditor plan={planDraft} onChange={setPlanDraft} stateKeys={stateKeys()} fill={fill} villageName={villageName} />
                  <PlanEditBar editing saving={savingPlan} onEdit={startEditingPlan} onSave={savePlan} onCancel={() => { setPlanDraft(null); setWriteNote(""); }} bottom />
                </div>
              )}
              {planDraft && activeView === "decisions" && (
                <div className="max-w-3xl mx-auto">
                  <DecisionsEditor plan={planDraft} onChange={setPlanDraft} stateKeys={stateKeys()} fill={fill} />
                  <PlanEditBar editing saving={savingPlan} onEdit={startEditingPlan} onSave={savePlan} onCancel={() => { setPlanDraft(null); setWriteNote(""); }} bottom />
                </div>
              )}

              {/* ── TIMELINE VIEW ───────────────────────────────────────── */}
              {activeView === "timeline" && !planDraft && (
                <div className="max-w-4xl mx-auto">
                  {/* Legend — two things to read on every row: who owns it, and what stage it's at */}
                  <div className="bg-card rounded-xl border border-border shadow-sm p-4 mb-6 text-xs text-muted-foreground">
                    <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                      <div className="flex-1">
                        <p className="font-semibold text-muted-foreground uppercase tracking-wide mb-2"><Trans context="Command Centre, timeline legend: heading for the owner pills">Who owns it</Trans></p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full border font-semibold bg-teal-deep/10 text-teal-deep border-teal-deep/20 break-all">{serverState.plan.partnerName}</span>
                          <span className="px-2 py-0.5 rounded-full border font-semibold bg-amber/20 text-amber-ink border-amber/40">{villageName}</span>
                          <span className="px-2 py-0.5 rounded-full border font-semibold bg-notice/10 text-notice border-notice/40"><Trans context="Command Centre, owner pill: shared between the build side and the village">Both</Trans></span>
                          <span className="text-muted-foreground"><Trans context="Command Centre, timeline legend: how the owner is set">(set with the dropdown on each row)</Trans></span>
                        </div>
                      </div>
                      <div className="flex-1">
                        <p className="font-semibold text-muted-foreground uppercase tracking-wide mb-2"><Trans context="Command Centre, timeline legend: heading for the stage pills">What stage</Trans></p>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full border font-semibold bg-muted text-muted-foreground border-border"><Trans context="Command Centre, stage pill: not started">To do</Trans></span>
                          <span className="px-2 py-0.5 rounded-full border font-semibold bg-teal/10 text-notice border-teal/20"><Trans context="Command Centre, stage pill: delivered, waiting for the village">In progress</Trans></span>
                          <span className="px-2 py-0.5 rounded-full border font-semibold bg-open/10 text-open border-open/40"><Trans context="Command Centre, stage pill: the village confirmed it">Confirmed</Trans></span>
                          <span className="text-muted-foreground"><Trans context="Command Centre, timeline legend: how the stage advances">(advance with the checkbox)</Trans></span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {(() => {
                    const allItems = TASKS;
                    return buckets.map((bucket) => {
                      const bucketItems = allItems.filter((d) => {
                        const st = getEffectiveState(d.id, d, serverState.checkboxes);
                        return getBucket(d, st, serverState.owners) === bucket.id;
                      });
                      return (
                      <div key={bucket.id} className="mb-8 bg-card rounded-xl border border-border overflow-hidden shadow-sm">
                        {/* Bucket header */}
                        <div className={`border-b border-border px-5 py-4 ${bucket.tone}`}>
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex items-center gap-3">
                              {/* A token-coloured dot in a ring, never an emoji (admin phone pass, 7 Dec 2026): it re-themes with the village. */}
                              <span aria-hidden="true" className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-current">
                                <span className={`size-3 rounded-full ${bucket.dot}`} />
                              </span>
                              <div>
                                <h2 className="font-display font-bold text-lg">{bucket.label}</h2>
                                <p className="text-muted-foreground text-sm mt-0.5">{bucket.goal}</p>
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <span className="text-foreground font-bold text-sm">{bucketItems.length}</span>
                              <p className="text-muted-foreground text-xs"><Trans context="Command Centre, timeline bucket: the word under the count of items">items</Trans></p>
                            </div>
                          </div>
                        </div>

                        {/* Deliverables */}
                        <div className="divide-y divide-border">
                          {bucketItems.length === 0 && (
                            <p className="text-center text-xs text-muted-foreground py-6 italic"><Trans context="Command Centre, timeline bucket: nothing in it">Nothing here right now.</Trans></p>
                          )}
                          {bucketItems.map((d) => {
                            const effStatus = getEffectiveStatus(d, serverState.owners);
                            const isVillageOwned = effStatus === "amora";
                            const isCollab = effStatus === "collab";
                            const state = getEffectiveState(d.id, d, serverState.checkboxes);
                            const isExpanded = expandedItems.has(d.id);
                            const isEditingThisNote = editingNote === d.id;
                            const noteContent = serverState.copy[`note-${d.id}`];
                            const assigneeName = serverState.kanban[d.id]?.assignee;
                            return (
                              <div key={d.id}>
                                {/* Main row */}
                                <div
                                  className={`flex items-start gap-3 px-5 py-3 transition-colors ${
                                    isVillageOwned
                                      ? "bg-amber/5"
                                      : isCollab
                                      ? "bg-notice/5"
                                      : state === 2
                                      ? "bg-open/10"
                                      : state === 1
                                      ? "bg-teal-deep/5"
                                      : "hover:bg-muted"
                                  }`}
                                >
                                  {/* 3-state checkbox */}
                                  <button
                                    onClick={() => cycleCheckbox(d)}
                                    className="mt-0.5 shrink-0"
                                    title={
                                      state === 0
                                        ? t({ message: "Click to advance to In progress", context: "Command Centre, timeline checkbox tooltip: not started" })
                                        : state === 1
                                        ? t({ message: "Click to mark Confirmed", context: "Command Centre, timeline checkbox tooltip: in progress" })
                                        : t({ message: "Click to reset to To do", context: "Command Centre, timeline checkbox tooltip: confirmed" })
                                    }
                                  >
                                    {state === 2 ? (
                                      <XSquare className="w-5 h-5 text-open" />
                                    ) : state === 1 ? (
                                      <CheckSquare className="w-5 h-5 text-teal" />
                                    ) : (
                                      <Square className="w-5 h-5 text-muted-foreground hover:text-teal transition-colors" />
                                    )}
                                  </button>

                                  {/* The text and its controls share one line only where both
                                      fit (lg and up), and the controls wrap within half the row.
                                      Side by side at every width, the dropdown sized itself to its
                                      widest option, squeezed a task to one word per line at 390px
                                      and pushed the expand toggle past the card's edge; a build
                                      partner's name is now as long as an admin types it. */}
                                  <div className="flex-1 min-w-0 flex flex-col lg:flex-row lg:items-start gap-2">
                                  <span
                                    className={`flex-1 min-w-0 break-words text-sm leading-relaxed ${
                                      isVillageOwned
                                        ? "text-amber-ink font-medium"
                                        : isCollab
                                        ? "text-notice font-medium"
                                        : state === 2
                                        ? "text-muted-foreground line-through"
                                        : state === 1
                                        ? "text-muted-foreground"
                                        : "text-foreground"
                                    }`}
                                  >
                                    {fill(d.text)}
                                  </span>

                                  <div className="flex flex-wrap items-center gap-1.5 min-w-0 lg:justify-end lg:max-w-[50%]">
                                  {/* At-a-glance: who owns it + what stage it's at */}
                                  {(() => {
                                    const owner = ownerMeta(effStatus, villageName, serverState.plan.partnerName, t);
                                    const stage = stageMeta(state, effStatus, t);
                                    return (
                                      <>
                                        <span className={`hidden sm:inline-block max-w-full break-words text-xs font-semibold px-2 py-0.5 rounded-full border ${owner.cls}`} title={t({ message: "Who owns this item", context: "Command Centre, tooltip on the owner pill of a row" })}>
                                          {owner.label}
                                        </span>
                                        <span className={`hidden sm:inline-block text-xs font-semibold px-2 py-0.5 rounded-full border ${stage.cls}`} title={t({ message: "What stage this item is at", context: "Command Centre, tooltip on the stage pill of a row" })}>
                                          {stage.label}
                                        </span>
                                      </>
                                    );
                                  })()}

                                  {/* Inline status dropdown: sets the owner and the bucket, saved to the server */}
                                  <select
                                    value={effStatus}
                                    onChange={(e) => setItemStatus(d.id, e.target.value as DeliveryStatus)}
                                    title={t({ message: "Set who owns this item", context: "Command Centre, tooltip on the owner dropdown of a row" })}
                                    aria-label={t({ message: "Who owns this item", context: "Command Centre, the owner dropdown of a row" })}
                                    className={`max-w-full min-w-0 text-xs font-semibold px-2 py-0.5 rounded border outline-none cursor-pointer ${
                                      isVillageOwned
                                        ? "bg-amber text-foreground border-amber"
                                        : isCollab
                                        ? "bg-notice/10 text-notice border-notice/40"
                                        : effStatus === "done"
                                        ? "bg-teal-deep/10 text-teal-deep border-teal-deep/20"
                                        : "bg-muted text-muted-foreground border-border"
                                    }`}
                                  >
                                    <option value="pending">{t({ message: `${serverState.plan.partnerName} · to do`, context: "Command Centre, owner dropdown option: the build side owns it, not started" })}</option>
                                    <option value="done">{t({ message: `${serverState.plan.partnerName} · in motion`, context: "Command Centre, owner dropdown option: the build side owns it, delivered" })}</option>
                                    <option value={VILLAGE_OWNED}>{t({ message: `${villageName}'s call`, context: "Command Centre, owner dropdown option: the village decides" })}</option>
                                    <option value="collab">{t({ message: "Collab (both)", context: "Command Centre, owner dropdown option: shared" })}</option>
                                  </select>
                                  {assigneeName && (
                                    <span className="max-w-full truncate text-xs bg-muted text-muted-foreground font-medium px-2 py-0.5 rounded-full border border-border">
                                      {assigneeName}
                                    </span>
                                  )}
                                  </div>
                                  </div>

                                  {/* Expand toggle */}
                                  <button
                                    onClick={() => toggleExpanded(d.id)}
                                    className="shrink-0 text-muted-foreground hover:text-foreground transition-colors ml-1"
                                    title={isExpanded ? t({ message: "Collapse", context: "Command Centre, the arrow that opens a row's notes: close them" }) : t({ message: "Expand notes", context: "Command Centre, the arrow that opens a row's notes: open them" })}
                                  >
                                    <ChevronDown className={`w-4 h-4 transition-transform duration-150 ${isExpanded ? "rotate-180" : ""}`} />
                                  </button>
                                </div>

                                {/* Expandable notes panel */}
                                {isExpanded && (
                                  <div className="px-5 py-3 bg-muted border-t border-border">
                                    <div className="flex items-center gap-2 mb-2">
                                      <StickyNote className="w-3.5 h-3.5 text-muted-foreground" />
                                      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide"><Trans context="Command Centre, a row's notes panel: heading">Notes</Trans></span>
                                    </div>

                                    {isEditingThisNote ? (
                                      <div className="space-y-2">
                                        <TextArea
                                          value={noteDraft}
                                          onChange={(e) => setNoteDraft(e.target.value)}
                                          autoFocus
                                          placeholder={t({ message: "Add notes, decisions, or context here...", context: "Command Centre, a row's notes box: placeholder" })}
                                          className="w-full px-3 py-2 text-sm border border-border rounded-lg outline-none resize-y min-h-20 focus:border-teal-deep font-sans"
                                        />
                                        <div className="flex gap-2">
                                          <button
                                            onClick={() => saveNote(d.id)}
                                            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-teal-deep text-white hover:bg-teal-deep-dark transition-colors"
                                          >
                                            <Save className="w-3 h-3" />
                                            <Trans context="Command Centre, a row's notes box: save button">Save</Trans>
                                          </button>
                                          <button
                                            onClick={() => setEditingNote(null)}
                                            className="text-xs px-3 py-1.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors"
                                          >
                                            <Trans context="Command Centre, a row's notes box: cancel button">Cancel</Trans>
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div>
                                        <p className="text-sm text-muted-foreground whitespace-pre-wrap leading-relaxed min-h-8">
                                          {noteContent || <span className="italic text-muted-foreground"><Trans context="Command Centre, a row's notes panel: no notes">No notes yet.</Trans></span>}
                                        </p>
                                        <button
                                          onClick={() => startEditNote(d.id)}
                                          className="flex items-center gap-1.5 text-xs mt-2 px-2.5 py-1 rounded-md border border-border bg-card text-foreground hover:bg-muted transition-colors"
                                        >
                                          <Edit2 className="w-3 h-3" />
                                          {noteContent ? t({ message: "Edit notes", context: "Command Centre, a row's notes panel: button when notes exist" }) : t({ message: "Add notes", context: "Command Centre, a row's notes panel: button when there are none" })}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      );
                    });
                  })()}

                  <p className="text-muted-foreground text-xs text-center mt-4">
                    <Trans context="Command Centre, timeline footnote: how the checkbox and the dropdown work">The <strong>checkbox</strong> advances the stage: To do → In progress → Confirmed → back to To do. The <strong>dropdown</strong> sets who owns it (the build side, {villageName}, or both), which sorts it into the buckets above. Both are saved to the server and shared with everyone who opens this page.</Trans>
                  </p>
                </div>
              )}

              {/* ── KANBAN VIEW ─────────────────────────────────────────── */}
              {activeView === "kanban" && (() => {
                const kanbanCols: { id: KanbanColumn; label: string; color: string; headerColor: string }[] = [
                  { id: "assigned", label: t({ message: "Assigned", context: "Command Centre, kanban column name: not picked up yet" }), color: "bg-muted", headerColor: "bg-muted text-foreground" },
                  { id: "actioning", label: t({ message: "Actioning", context: "Command Centre, kanban column name: being worked on" }), color: "bg-muted", headerColor: "bg-muted text-foreground" },
                  { id: "needs-support", label: t({ message: "Needs Support", context: "Command Centre, kanban column name: stuck and needs help" }), color: "bg-destructive/10", headerColor: "bg-destructive/20 text-foreground" },
                  { id: "completed", label: t({ message: "Completed", context: "Command Centre, kanban column name: finished" }), color: "bg-open/10", headerColor: "bg-open/10 text-open" },
                ];
                return (
                  <div className="max-w-full">
                    <div className="mb-6">
                      <h2 className="font-display text-2xl font-bold text-teal-deep"><Trans context="Command Centre, kanban view: heading">Kanban Board</Trans></h2>
                      <p className="text-muted-foreground text-sm mt-1">
                        <Trans context="Command Centre, kanban view: what it is for">Assign tasks to team members and track progress. Moving a card to Completed auto-marks the timeline item as confirmed.</Trans>
                      </p>
                    </div>
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                      {kanbanCols.map((col) => {
                        const colCards = TASKS.filter((d) => {
                          const entry = serverState.kanban[d.id];
                          return entry ? entry.column === col.id : col.id === "assigned";
                        });
                        return (
                          <div key={col.id} className={`rounded-xl border border-border ${col.color} flex flex-col`}>
                            <div className={`flex items-center justify-between px-4 py-2.5 rounded-t-xl ${col.headerColor}`}>
                              <span className="font-semibold text-sm">{col.label}</span>
                              <span className="text-xs font-normal opacity-70">{colCards.length}</span>
                            </div>
                            <div className="p-3 space-y-2 flex-1 overflow-y-auto max-h-screen">
                              {colCards.length === 0 && (
                                <p className="text-center text-xs text-muted-foreground py-4 italic"><Trans context="Command Centre, kanban view: an empty column">No tasks here</Trans></p>
                              )}
                              {colCards.map((d) => {
                                const entry = serverState.kanban[d.id];
                                // The row's owner as the timeline shows it,
                                // dropdown choice included. Reading the plan's
                                // own default here is how Kanban used to
                                // disagree with the timeline about who owns a card.
                                const owner = getEffectiveStatus(d, serverState.owners);
                                const isVillageOwned = owner === VILLAGE_OWNED;
                                const isCollab = owner === "collab";
                                return (
                                  <div
                                    key={d.id}
                                    className={`bg-card rounded-lg border shadow-sm p-3 ${
                                      isVillageOwned
                                        ? "border-l-4 border-l-amber border-r border-t border-b border-border"
                                        : isCollab
                                        ? "border-l-4 border-l-notice border-r border-t border-b border-border"
                                        : "border-border"
                                    }`}
                                  >
                                    <p className="text-xs text-foreground leading-relaxed mb-2 break-words">{fill(d.text)}</p>
                                    <div className="text-xs text-muted-foreground mb-2 break-words" title={fill(d.weekGoal)}>{fill(d.weekLabel)}</div>
                                    {isVillageOwned && (
                                      <span className="inline-block text-xs bg-amber text-foreground font-semibold px-1.5 py-0.5 rounded mb-2">
                                        {villageName}
                                      </span>
                                    )}
                                    {isCollab && (
                                      <span className="inline-block text-xs bg-notice/10 text-notice font-semibold px-1.5 py-0.5 rounded mb-2">
                                        <Trans context="Command Centre, kanban card: the label on a shared task">Collab</Trans>
                                      </span>
                                    )}
                                    <div className="flex flex-col gap-1.5 mt-1">
                                      <MicInput
                                        type="text"
                                        list="assignee-suggestions"
                                        placeholder={t({ message: "Assignee name", context: "Command Centre, kanban card: who it is assigned to" })}
                                        value={entry?.assignee ?? ""}
                                        onChange={(e) =>
                                          updateKanban(d.id, entry?.column ?? "assigned", e.target.value)
                                        }
                                        className="text-xs px-2 py-1 border border-border rounded-md w-full outline-none focus:border-teal-deep"
                                      />
                                      <select
                                        value={entry?.column ?? "assigned"}
                                        onChange={(e) =>
                                          updateKanban(d.id, e.target.value as KanbanColumn, entry?.assignee ?? "")
                                        }
                                        className="text-xs px-2 py-1 border border-border rounded-md w-full outline-none focus:border-teal-deep bg-card"
                                      >
                                        <option value="assigned">{t({ message: "Assigned", context: "Command Centre, kanban column name: not picked up yet" })}</option>
                                        <option value="actioning">{t({ message: "Actioning", context: "Command Centre, kanban column name: being worked on" })}</option>
                                        <option value="needs-support">{t({ message: "Needs Support", context: "Command Centre, kanban column name: stuck and needs help" })}</option>
                                        <option value="completed">{t({ message: "Completed", context: "Command Centre, kanban column name: finished" })}</option>
                                      </select>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {/* Datalist for assignee auto-suggest */}
                    <datalist id="assignee-suggestions">
                      {knownAssignees.map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </div>
                );
              })()}

              {/* ── DECISIONS VIEW ──────────────────────────────────────── */}
              {activeView === "decisions" && !planDraft && (
                <div className="max-w-3xl mx-auto">
                  <div className="mb-6">
                    <h2 className="font-display text-2xl font-bold text-teal-deep"><Trans context="Command Centre, decision log: heading">Decision Log</Trans></h2>
                    <p className="text-muted-foreground text-sm mt-1">
                      <Trans context="Command Centre, decision log: what it is for">Track key decisions for the {villageName} launch. Marking a decision as decided will reflect on the timeline.</Trans>
                    </p>
                  </div>

                  {/* Summary stats */}
                  <div className="flex gap-2 sm:gap-4 mb-6">
                    <div className="bg-card border border-border rounded-xl px-3 sm:px-5 py-4 flex-1 min-w-0 text-center shadow-sm">
                      <p className="text-2xl font-bold text-teal-deep">
                        {DECISIONS.filter((dec) => serverState.decisions[dec.id]?.status === "decided").length}
                      </p>
                      <p className="text-muted-foreground text-xs mt-0.5"><Trans context="Command Centre, decision log: count of decided decisions">Decided</Trans></p>
                    </div>
                    <div className="bg-card border border-border rounded-xl px-3 sm:px-5 py-4 flex-1 min-w-0 text-center shadow-sm">
                      <p className="text-2xl font-bold text-amber-ink">
                        {DECISIONS.filter((dec) => !serverState.decisions[dec.id] || serverState.decisions[dec.id]?.status === "open").length}
                      </p>
                      <p className="text-muted-foreground text-xs mt-0.5"><Trans context="Command Centre, decision log: count of open decisions">Open</Trans></p>
                    </div>
                    <div className="bg-card border border-border rounded-xl px-3 sm:px-5 py-4 flex-1 min-w-0 text-center shadow-sm">
                      <p className="text-2xl font-bold text-muted-foreground">{DECISIONS.length}</p>
                      <p className="text-muted-foreground text-xs mt-0.5"><Trans context="Command Centre, decision log: count of all decisions">Total</Trans></p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {DECISIONS.map((dec) => {
                      const entry = serverState.decisions[dec.id];
                      const isDecided = entry?.status === "decided";
                      const isEditing = editingDecision === dec.id;
                      const linkedDeliverable = dec.linkedItem
                        ? TASKS.find((x) => x.id === dec.linkedItem)
                        : null;
                      const linkedState = linkedDeliverable
                        ? getEffectiveState(linkedDeliverable.id, linkedDeliverable, serverState.checkboxes)
                        : null;

                      return (
                        <div
                          key={dec.id}
                          className={`bg-card border rounded-xl overflow-hidden shadow-sm ${
                            isDecided ? "border-open/40" : "border-border"
                          }`}
                        >
                          <div className={`px-5 py-4 border-b ${isDecided ? "border-open/40 bg-open/10" : "border-border bg-muted"}`}>
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap mb-1">
                                  <span className={`text-xs font-semibold px-2 py-0.5 rounded ${
                                    isDecided
                                      ? "bg-open/10 text-open"
                                      : "bg-amber/15 text-amber-ink"
                                  }`}>
                                    {isDecided ? t({ message: "Decided", context: "Command Centre, decision log: a decision's state, decided" }) : t({ message: "Open", context: "Command Centre, decision log: a decision's state, still open" })}
                                  </span>
                                  {linkedDeliverable && (
                                    <span className={`text-xs px-2 py-0.5 rounded ${
                                      linkedState === 2
                                        ? "bg-open/10 text-open"
                                        : linkedState === 1
                                        ? "bg-teal-deep/10 text-teal-deep"
                                        : "bg-muted text-muted-foreground"
                                    }`}>
                                      <Trans context="Command Centre, decision log: label before the timeline item a decision is linked to">Timeline:</Trans> {fill(linkedDeliverable.text).slice(0, 40)}{fill(linkedDeliverable.text).length > 40 ? "..." : ""}
                                    </span>
                                  )}
                                </div>
                                <h3 className="font-semibold text-foreground text-sm break-words">{fill(dec.title)}</h3>
                              </div>
                              <button
                                onClick={() => {
                                  if (isEditing) {
                                    setEditingDecision(null);
                                  } else {
                                    setEditingDecision(dec.id);
                                    setDecisionDraft({
                                      chosen: entry?.chosen ?? "",
                                      notes: entry?.notes ?? "",
                                    });
                                  }
                                }}
                                className={`shrink-0 text-xs px-3 py-1.5 rounded-lg transition-colors ${
                                  isEditing
                                    ? "border border-border bg-card text-foreground hover:bg-muted"
                                    : "bg-teal-deep text-white hover:bg-teal-deep-dark"
                                }`}
                              >
                                {isEditing ? t({ message: "Cancel", context: "Command Centre, decision log: the button that closes the editor" }) : isDecided ? t({ message: "Edit", context: "Command Centre, decision log: the button that edits a decided decision" }) : t({ message: "Resolve", context: "Command Centre, decision log: the button that decides an open decision" })}
                              </button>
                            </div>
                          </div>

                          <div className="px-5 py-4">
                            <p className="text-muted-foreground text-sm mb-3 break-words">{fill(dec.description)}</p>

                            {dec.options.length > 0 && (
                              <div className="mb-3">
                                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5"><Trans context="Command Centre, decision log: heading above the suggested answers">Suggested options</Trans></p>
                                <div className="flex flex-wrap gap-1.5">
                                  {dec.options.map((opt) => (
                                    <button
                                      key={opt}
                                      onClick={() => {
                                        if (!isEditing) {
                                          setEditingDecision(dec.id);
                                          setDecisionDraft({
                                            chosen: opt,
                                            notes: entry?.notes ?? "",
                                          });
                                        } else {
                                          setDecisionDraft((prev) => ({ ...prev, chosen: opt }));
                                        }
                                      }}
                                      className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                                        (isEditing ? decisionDraft.chosen : entry?.chosen) === opt
                                          ? "bg-teal-deep text-white border-teal-deep"
                                          : "border-border text-muted-foreground hover:border-teal hover:text-teal"
                                      }`}
                                    >
                                      {opt}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            {isEditing ? (
                              <div className="space-y-3">
                                <div>
                                  <label className="text-xs font-semibold text-muted-foreground block mb-1"><Trans context="Command Centre, decision log: label of the box for the answer">Decision chosen</Trans></label>
                                  <MicInput
                                    type="text"
                                    value={decisionDraft.chosen}
                                    onChange={(e) => setDecisionDraft((prev) => ({ ...prev, chosen: e.target.value }))}
                                    placeholder={t({ message: "What was decided?", context: "Command Centre, decision log: placeholder in the answer box" })}
                                    autoFocus
                                    className="w-full text-sm px-3 py-2 border border-border rounded-lg outline-none focus:border-teal-deep"
                                  />
                                </div>
                                <div>
                                  <label className="text-xs font-semibold text-muted-foreground block mb-1"><Trans context="Command Centre, decision log: label of the box for the reasons">Notes / rationale</Trans></label>
                                  <TextArea
                                    value={decisionDraft.notes}
                                    onChange={(e) => setDecisionDraft((prev) => ({ ...prev, notes: e.target.value }))}
                                    placeholder={t({ message: "Context, rationale, or next steps...", context: "Command Centre, decision log: placeholder in the reasons box" })}
                                    className="w-full text-sm px-3 py-2 border border-border rounded-lg outline-none resize-y min-h-20 focus:border-teal-deep font-sans"
                                  />
                                </div>
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => updateDecision(dec.id, "decided", decisionDraft.chosen, decisionDraft.notes)}
                                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-teal-deep text-white hover:bg-teal-deep-dark transition-colors"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <Trans context="Command Centre, decision log: the button that records the decision as decided">Mark as Decided</Trans>
                                  </button>
                                  <button
                                    onClick={() => updateDecision(dec.id, "open", decisionDraft.chosen, decisionDraft.notes)}
                                    className="text-xs px-3 py-1.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors"
                                  >
                                    <Trans context="Command Centre, decision log: the button that saves the text and leaves the decision open">Save as Open</Trans>
                                  </button>
                                </div>
                              </div>
                            ) : isDecided ? (
                              <div className="bg-open/10 border border-open/40 rounded-lg p-3">
                                <p className="text-xs font-semibold text-open mb-0.5"><Trans context="Command Centre, decision log: label above the recorded answer">Decision</Trans></p>
                                <p className="text-sm text-open font-medium">{entry.chosen || t({ message: "No decision text recorded", context: "Command Centre, decision log: a decision marked decided with no answer written" })}</p>
                                {entry.notes && (
                                  <p className="text-xs text-open mt-1.5 whitespace-pre-wrap">{entry.notes}</p>
                                )}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Anything recorded against a decision this page no longer
                      ships. One id changed when a counterparty's name came out
                      of the code, and a founder's written decision must not
                      disappear because a key was renamed underneath it. */}
                  {(() => {
                    // Hidden decisions are known: removing one hides it, and
                    // its answer comes back with it rather than moving here.
                    const known = new Set(serverState.plan.decisions.map((dec) => dec.id));
                    const carried = Object.entries(serverState.decisions).filter(
                      ([id, entry]) => !known.has(id) && (entry?.chosen || entry?.notes),
                    );
                    if (carried.length === 0) return null;
                    return (
                      <div className="mt-6 bg-card border border-border rounded-xl p-5">
                        <h3 className="text-sm font-bold text-foreground uppercase tracking-wide mb-1">
                          <Trans context="Command Centre, decision log: heading for answers kept from a renamed decision">Carried over</Trans>
                        </h3>
                        <p className="text-xs text-muted-foreground mb-3">
                          <Trans context="Command Centre, decision log: why the carried-over answers are shown">Written against a decision that has since been renamed. Kept here so nothing anyone recorded is lost.</Trans>
                        </p>
                        <div className="space-y-3">
                          {carried.map(([id, entry]) => (
                            <div key={`carried-${id}`} className="border-t border-border pt-3 first:border-0 first:pt-0">
                              <p className="text-sm text-foreground font-medium">
                                {entry.chosen || t({ message: "No decision text recorded", context: "Command Centre, decision log: a decision marked decided with no answer written" })}
                              </p>
                              {entry.notes && (
                                <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">{entry.notes}</p>
                              )}
                              <p className="text-xs text-muted-foreground mt-1">
                                {entry.status === "decided" ? t({ message: "Recorded as decided", context: "Command Centre, decision log: a carried-over answer that was decided" }) : t({ message: "Recorded as open", context: "Command Centre, decision log: a carried-over answer that was still open" })}
                                {" · "}
                                {/* The stored key, which is data rather than
                                    code: it reaches this screen through the
                                    admin gate and never through the bundle. */}
                                <span className="font-mono">{id}</span>
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* ── DISCUSSION VIEW ─────────────────────────────────────── */}
              {activeView === "discussion" && (
                <div className="max-w-3xl mx-auto">
                  <div className="mb-6">
                    <h2 className="font-display text-2xl font-bold text-teal-deep"><Trans context="Command Centre, discussion view: heading">Your Discussion Topics</Trans></h2>
                    <p className="text-muted-foreground text-sm mt-1">
                      <Trans context="Command Centre, discussion view: where the topics are kept">Topics you add here stay in this browser only: nobody else on the team sees them, and another device starts without them. Put anything the team needs to see in the Decision Log, which is saved on the server for every admin.</Trans>
                    </p>
                  </div>

                  <div className="bg-card rounded-xl border border-border shadow-sm p-5 mb-6">
                    <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 block"><Trans context="Command Centre, discussion view: label of the new topic box">Add a topic</Trans></label>
                    <TextArea
                      value={newTopic}
                      onChange={(e) => setNewTopic(e.target.value)}
                      placeholder={t({ message: "What needs to be discussed?", context: "Command Centre, discussion view: placeholder in the new topic box" })}
                      rows={3}
                      className="w-full px-3 py-2 text-sm border border-border rounded-lg outline-none focus:border-teal-deep resize-y"
                    />
                    <div className="mt-3 flex justify-end">
                      <button
                        onClick={addTopic}
                        disabled={!newTopic.trim()}
                        className="px-4 py-2 bg-teal-deep text-white rounded-lg text-sm font-medium hover:bg-teal-deep-dark disabled:opacity-50 transition-colors"
                      >
                        <Trans context="Command Centre, discussion view: the button that adds a topic">Add Topic</Trans>
                      </button>
                    </div>
                  </div>

                  {(() => {
                    const open = discussions.filter((topic) => !topic.resolved);
                    const resolved = discussions.filter((topic) => topic.resolved);
                    return (
                      <>
                        <div className="space-y-2 mb-6">
                          {open.length === 0 && (
                            <p className="text-center text-sm text-muted-foreground italic py-6"><Trans context="Command Centre, discussion view: no open topics">No open topics. Add one above.</Trans></p>
                          )}
                          {open.map((topic) => (
                            <div key={topic.id} className="bg-card rounded-xl border border-border shadow-sm px-5 py-3 flex items-start gap-3">
                              <div className="flex-1 min-w-0">
                                <p className="text-sm text-foreground whitespace-pre-wrap">{topic.text}</p>
                                <p className="text-xs text-muted-foreground mt-1">{new Date(topic.createdAt).toLocaleString()}</p>
                              </div>
                              <button
                                onClick={() => toggleTopicResolved(topic.id)}
                                className="shrink-0 px-3 py-1.5 text-xs rounded-lg bg-teal-deep/10 text-teal-deep hover:bg-teal-deep hover:text-white transition-colors font-medium"
                              >
                                <Trans context="Command Centre, discussion view: the button that marks a topic resolved">Resolve</Trans>
                              </button>
                              <button
                                onClick={() => deleteTopic(topic.id)}
                                className="shrink-0 text-muted-foreground hover:text-destructive transition-colors text-xs"
                                title={t({ message: "Delete", context: "Command Centre, discussion: delete a topic" })}
                              >
                                ×
                              </button>
                            </div>
                          ))}
                        </div>

                        {resolved.length > 0 && (
                          <details className="bg-muted rounded-xl border border-border px-5 py-3">
                            <summary className="cursor-pointer text-sm font-semibold text-muted-foreground select-none">
                              <Trans context="Command Centre, discussion view: the fold that holds resolved topics, with their count">Resolved ({resolved.length})</Trans>
                            </summary>
                            <div className="space-y-2 mt-3">
                              {resolved.map((topic) => (
                                <div key={topic.id} className="flex items-start gap-3 py-1">
                                  <CheckCircle2 className="w-4 h-4 text-open shrink-0 mt-0.5" />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-sm text-muted-foreground line-through whitespace-pre-wrap">{topic.text}</p>
                                    <p className="text-xs text-muted-foreground mt-0.5">{new Date(topic.createdAt).toLocaleString()}</p>
                                  </div>
                                  <button
                                    onClick={() => toggleTopicResolved(topic.id)}
                                    className="shrink-0 text-xs text-muted-foreground hover:text-teal-deep"
                                  >
                                    <Trans context="Command Centre, discussion view: the button that reopens a resolved topic">Reopen</Trans>
                                  </button>
                                  <button
                                    onClick={() => deleteTopic(topic.id)}
                                    className="shrink-0 text-muted-foreground hover:text-destructive transition-colors text-xs"
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          </details>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}

              {/* ── ECONOMICS VIEW (S48): founder economics, read-and-steer ── */}
              {activeView === "economics" && <EconomicsView headers={journeyHeaders} />}
            </>
          )}
    </>
  );

  if (arrange) {
    const openDecisions = DECISIONS.filter((dec) => !serverState.decisions[dec.id] || serverState.decisions[dec.id]?.status === "open").length;
    return (
      <>
        {arrange({
          villageName,
          fill,
          signedInAs: catalyst.aName,
          loading: loadingState,
          planLoaded,
          plan: serverState.plan,
          planDraft,
          setPlanDraft,
          startEditingPlan,
          activeView,
          setActiveView,
          mainContent,
          counts: { tasks: allDeliverables.length, confirmed: confirmedCount, delivered: deliveredCount, openDecisions, decisions: DECISIONS.length, openTopics: discussions.filter((topic) => !topic.resolved).length },
          resources: serverState.resources,
          editingResources,
          setEditingResources,
          resourceDraft,
          setResourceDraft,
          saveResources: () => void saveResources(),
          quickLinks: QUICK_LINKS,
        })}
      </>
    );
  }

  return (
    <>
      {/* ── Page Header ─────────────────────────────────────────────────── */}
      <div className="bg-teal-band text-white py-8">
        <div className="container">
          <div className="flex items-center gap-3 mb-2">
            <TreePine className="w-6 h-6 text-amber-on-band" />
            <span className="text-amber-on-band font-medium text-sm tracking-widest uppercase"><Trans context="Command Centre, page header: the small label above the title">Internal Tool</Trans></span>
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-bold mb-2">
            <Trans context="Command Centre, the name the page gives itself">Command Centre</Trans>
          </h1>
          {/* The intro line is the plan's own, so an admin edits it here with
              the rest of the plan. The pointer to Journey to Launch is
              navigation and stays put. */}
          {planDraft ? (
            <div className="max-w-2xl mb-3">
              <label className="block text-amber-on-band text-xs font-semibold uppercase tracking-wide mb-1" htmlFor="plan-intro">
                <Trans context="Command Centre, page header: label of the box where an admin edits the intro">Intro line</Trans>
              </label>
              <GrowingTextField
                id="plan-intro"
                value={planDraft.intro}
                maxLength={PLAN_LIMITS.intro}
                rows={2}
                onChange={(e) => setPlanDraft({ ...planDraft, intro: e.target.value })}
                className="w-full text-sm px-3 py-2 rounded-lg bg-card text-foreground border border-white outline-none resize-y font-sans"
              />
              <p className="text-white text-[11px] text-right">{Array.from(planDraft.intro).length}/{PLAN_LIMITS.intro}</p>
            </div>
          ) : null}
          <p className="text-white text-sm max-w-2xl mb-6 break-words">
            {!planDraft && serverState.plan.intro ? `${fill(serverState.plan.intro)} ` : ""}
            <Trans context="Command Centre, page header: points to the Journey to Launch page">For what's left before launch, see <Link href="/journey-to-launch" className="text-amber-on-band underline">Journey to Launch</Link>.</Trans>
          </p>
          {planLoaded && !planDraft && <EmptyPlanNote plan={serverState.plan} />}

          {/* Working documents, written by an admin and stored behind the
              admin gate. Empty until somebody adds one, so a fresh village
              inherits nobody else's links. */}
          <div className="mb-6">
            {editingResources ? (
              <div className="bg-card rounded-xl p-4 max-w-2xl">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                  <Trans context="Command Centre, working documents: heading of the editor">Working documents</Trans>
                </p>
                <p className="text-xs text-muted-foreground mb-3">
                  <Trans context="Command Centre, working documents: what the list is and who sees it">Sheets, docs and boards this team works from. They are stored with the rest of this tracker and shown only to whoever is signed in as {who}. Nothing here is built into the site, so a village that clones this platform starts with an empty list.</Trans>
                </p>
                <div className="space-y-2">
                  {resourceDraft.map((r, i) => (
                    <div key={`resource-row-${i}`} className="flex flex-col sm:flex-row gap-2">
                      <MicInput
                        type="text"
                        value={r.label}
                        placeholder={t({ message: "What it is", context: "Command Centre, working documents: placeholder for a link's name" })}
                        aria-label={t({ message: `Name for link ${i + 1}`, context: "Command Centre, working documents: the name box of a numbered link" })}
                        onChange={(e) =>
                          setResourceDraft((prev) =>
                            prev.map((row, j) => (j === i ? { ...row, label: e.target.value } : row)),
                          )
                        }
                        className="sm:w-48 shrink-0 text-sm px-3 py-2 border border-border rounded-lg outline-none focus:border-teal-deep"
                      />
                      <input
                        type="url"
                        value={r.url}
                        placeholder="https://" // i18n-ok: a URL scheme, not words
                        aria-label={t({ message: `Web address for link ${i + 1}`, context: "Command Centre, working documents: the address box of a numbered link" })}
                        onChange={(e) =>
                          setResourceDraft((prev) =>
                            prev.map((row, j) => (j === i ? { ...row, url: e.target.value } : row)),
                          )
                        }
                        className="flex-1 text-sm px-3 py-2 border border-border rounded-lg outline-none focus:border-teal-deep"
                      />
                      <button
                        onClick={() => setResourceDraft((prev) => prev.filter((_, j) => j !== i))}
                        className="shrink-0 px-3 py-2 text-xs rounded-lg bg-muted text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                        aria-label={r.label ? t({ message: `Remove ${r.label}`, context: "Command Centre, working documents: the button that removes a named link" }) : t({ message: "Remove this link", context: "Command Centre, working documents: the button that removes a link with no name" })}
                      >
                        <Trans context="Command Centre, working documents: the button that removes a link">Remove</Trans>
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                  <button
                    onClick={() => setResourceDraft((prev) => [...prev, { label: "", url: "" }])}
                    className="text-xs px-3 py-1.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors"
                  >
                    <Trans context="Command Centre, working documents: the button that adds a row">Add a link</Trans>
                  </button>
                  <button
                    onClick={saveResources}
                    className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-teal-deep text-white hover:bg-teal-deep-dark transition-colors"
                  >
                    <Save className="w-3 h-3" />
                    <Trans context="Command Centre, working documents: the button that saves the rows">Save links</Trans>
                  </button>
                  <button
                    onClick={() => setEditingResources(false)}
                    className="text-xs px-3 py-1.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors"
                  >
                    <Trans context="Command Centre, working documents: the button that closes the editor">Cancel</Trans>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                {serverState.resources.map((r, i) => (
                  <a
                    key={`resource-${i}-${r.url}`}
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-white/15 text-white hover:bg-white/25 transition-colors"
                  >
                    <FileText className="w-4 h-4" />
                    {r.label}
                    <ExternalLink className="w-3 h-3 opacity-70" />
                  </a>
                ))}
                {/* Held back until the server has answered. An admin whose
                    village HAS links would otherwise be told, for a moment,
                    that it has none. */}
                {!loadingState && (
                  <button
                    onClick={() => {
                      setResourceDraft(
                        serverState.resources.length > 0
                          ? serverState.resources.map((r) => ({ ...r }))
                          : [{ label: "", url: "" }],
                      );
                      setEditingResources(true);
                    }}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border border-white/40 text-white hover:bg-white/15 transition-colors"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    {serverState.resources.length > 0 ? t({ message: "Edit links", context: "Command Centre, working documents: the button when links exist" }) : t({ message: "Add the documents this team works from", context: "Command Centre, working documents: the button when there are no links" })}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Progress Bar - weighted: delivered=50%, confirmed=100% */}
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-white text-xs"><Trans context="Command Centre, page header: label of the progress bar">Launch progress</Trans></span>
            <div className="flex-1 max-w-xs bg-white/20 rounded-full h-2 min-w-24">
              <div
                className="bg-amber h-2 rounded-full transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="text-amber-on-band text-sm font-semibold">{progressPct}%</span>
            <span className="text-white text-xs">
              <Trans context="Command Centre, page header: counts beside the progress bar">{deliveredCount} with {villageName} · {confirmedCount} confirmed</Trans>
            </span>
          </div>
        </div>
      </div>

      {/* ── Body ────────────────────────────────────────────────────────── */}
      <div className="flex flex-col md:flex-row min-h-screen bg-muted">

        {/* ── Sidebar ───────────────────────────────────────────────────── */}
        {/* A fixed 224px rail beside the content leaves about 145px at 393px, and
            the content column then wrapped every word onto its own line and cut
            text mid-word: "Pending items that need attentio", "WHAT ST". It is an
            internal tool, and it was still the one route on the site where content
            was unreadable. Below md the rail becomes a full-width strip that
            scrolls sideways on its own, and the content gets the whole viewport. */}
          <aside className="w-full md:w-56 shrink-0 bg-card border-b md:border-b-0 md:border-r border-border md:sticky md:top-0 md:h-screen overflow-y-auto">
          {/* Timeline nav */}
          <div className="p-3 space-y-1">
            <button
              onClick={() => setActiveView("timeline")}
              className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                activeView === "timeline"
                  ? "bg-teal-deep text-white"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span><Trans context="Command Centre, sidebar: the Timeline view">Timeline</Trans></span>
              {activeView === "timeline" && <ChevronRight className="w-3 h-3 ml-auto" />}
            </button>
            <button
              onClick={() => setActiveView("kanban")}
              className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                activeView === "kanban"
                  ? "bg-teal-deep text-white"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" />
              <span><Trans context="Command Centre, sidebar: the Kanban view">Kanban</Trans></span>
              {activeView === "kanban" && <ChevronRight className="w-3 h-3 ml-auto" />}
            </button>
            <button
              onClick={() => setActiveView("decisions")}
              className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                activeView === "decisions"
                  ? "bg-teal-deep text-white"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              <ClipboardList className="w-4 h-4 shrink-0" />
              <span><Trans context="Command Centre, sidebar: the Decisions view">Decisions</Trans></span>
              {activeView === "decisions" ? (
                <ChevronRight className="w-3 h-3 ml-auto" />
              ) : (
                (() => {
                  const openCount = DECISIONS.filter(
                    (dec) => !serverState.decisions[dec.id] || serverState.decisions[dec.id]?.status === "open"
                  ).length;
                  return openCount > 0 ? (
                    <span className="ml-auto text-xs bg-gold text-white font-bold px-1.5 py-0.5 rounded-full">
                      {openCount}
                    </span>
                  ) : null;
                })()
              )}
            </button>
            <button
              onClick={() => setActiveView("discussion")}
              className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                activeView === "discussion"
                  ? "bg-teal-deep text-white"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              <StickyNote className="w-4 h-4 shrink-0" />
              <span><Trans context="Command Centre, sidebar: the Discussion view">Discussion</Trans></span>
              {activeView === "discussion" ? (
                <ChevronRight className="w-3 h-3 ml-auto" />
              ) : (
                (() => {
                  const openCount = discussions.filter((topic) => !topic.resolved).length;
                  return openCount > 0 ? (
                    <span className="ml-auto text-xs bg-teal-deep text-white font-bold px-1.5 py-0.5 rounded-full">
                      {openCount}
                    </span>
                  ) : null;
                })()
              )}
            </button>
            <button
              onClick={() => setActiveView("economics")}
              className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                activeView === "economics"
                  ? "bg-teal-deep text-white"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              <Pines className="w-4 h-4 shrink-0" />
              <span><Trans context="Command Centre, sidebar: the Economics view">Economics</Trans></span>
              {activeView === "economics" && <ChevronRight className="w-3 h-3 ml-auto" />}
            </button>
          </div>

          {/* Quick Links to live pages */}
          <div className="px-3 pb-1 mt-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest px-1 mb-2">
              <Trans context="Command Centre, sidebar: heading above the links to live pages">Quick Links</Trans>
            </p>
          </div>
          <div className="px-3 mb-4 space-y-0.5">
            {QUICK_LINKS.map((p) => (
              <a
                key={`quicklink-${p.url}`}
                href={p.url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-muted-foreground hover:bg-muted transition-colors"
              >
                <span>{p.emoji}</span>
                <span className="text-left leading-tight truncate flex-1">{p.title}</span>
                <ExternalLink className="w-3 h-3 text-muted-foreground shrink-0" />
              </a>
            ))}
          </div>

        </aside>

        {/* ── Main Content ──────────────────────────────────────────────── */}
        <main className="flex-1 overflow-auto p-6 md:p-8">
          {mainContent}
        </main>
      </div>
    </>
  );
}

// THE ADMIN GARDEN: a person in the garden opens this page inside its place; everybody else gets the page itself
// (client/src/lib/gardenGate.ts; shared/gardenOutsideGate.ts says why every gardened page ends this way).
export default gardenGate(ProjectHistory);
