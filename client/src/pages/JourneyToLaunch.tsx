/**
 * Journey to Launch (S64): the live answer to "what stands between this
 * village and opening its doors?"
 *
 * This page renders shared/launchRequirements.ts resolved by the server —
 * it INVENTS nothing. Every item is either observed live (a key exists, an
 * admin has a login) or confirmed by a named human (DNS pointed, backup
 * drilled). Each one says why it matters and links to the exact surface
 * that fixes it. When every blocking item reads done, a founder — and only
 * a founder — marks the village launched, once.
 *
 * The page this replaced was Amora's six-week build tracker. It lives on,
 * whole, as the Command Centre at /project-history (R82 item 5 settled that
 * name). The split is the point: a village's launch readiness is generic and
 * alive, a project's delivery history is specific and finished, and merging
 * them is how the old page drifted into being neither.
 */
import Layout from "@/components/Layout";
import { EconomicsView } from "@/components/journey/EconomicsView";
import { LaunchGuide } from "@/components/journey/LaunchGuide";
import { TestRun } from "@/components/journey/TestRun";
import { ViewTab } from "@/components/canvas/CanvasBaseline";
import { CanvasView } from "@/components/canvas/CanvasView";
import { useCallback, useEffect, useState } from "react";
import { Link, Redirect } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { useOldDoor } from "@/lib/roadDoor";
import { hasAdminAccess } from "@/lib/adminAccess";
import { authToken, fetchGameMe } from "@/lib/gameApi";
import {
  Check,
  ChevronRight,
  CircleDashed,
  ExternalLink,
  FlaskConical,
  History,
  Lock,
  MessageCircle,
  TreePine,
  TriangleAlert,
} from "lucide-react";
import type { LaunchGroup } from "@shared/launchRequirements";
import { type StewardCandidate } from "@/components/governance/StewardSlatePicker";
import StartTheGame, { type LaunchVote } from "@/components/launch/StartTheGame";
import HandOverPowers from "@/components/governance/HandOverPowers";
import { useBrochurePages } from "@/lib/brochure";
import { moduleIsOn, useModules } from "@/modules/ModuleProvider";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { launchDoors, launchRecord, type LaunchFactsAnswer } from "@shared/launchFacts";
import { readLaunchFacts } from "@/lib/launchReads";
import { useLaunchLabelWords } from "@/lib/launchWords";

/**
 * THE SECTION EACH REQUIREMENT SITS IN.
 *
 * The authority is `LaunchGroup` in `shared/launchRequirements.ts`, which is
 * the same file this page renders and is in this one TypeScript program.
 * Typing both of these against that union rather than `string` is the fix
 * with no runtime cost: a sixth group added there turns GROUP_META red at
 * `pnpm check`, and GROUP_ORDER can no longer name a group that does not
 * exist.
 *
 * The compiler still cannot force GROUP_ORDER to be COMPLETE, and a group
 * missing from it took its whole section off the page silently, with no
 * blocking requirement in it visible anywhere and nothing on screen saying so.
 * This is the launch checklist, so a requirement that is invisible is a
 * village that thinks it is ready. `leftoverGroups` below renders whatever the
 * server sent that this list does not name.
 */
const GROUP_META: Record<LaunchGroup, { title: MessageDescriptor; blurb: MessageDescriptor }> = {
  identity: { title: msg({ message: "Who runs this village", context: "journey to launch, checklist section title" }), blurb: msg({ message: "Named admins, attributable acts: the platform's oldest requirement.", context: "journey to launch, checklist section line: who runs this village" }) },
  brand: { title: msg({ message: "Make it yours", context: "journey to launch, checklist section title" }), blurb: msg({ message: "The name, the words, the images. A fork stops being a template here.", context: "journey to launch, checklist section line: make it yours" }) },
  integrations: { title: msg({ message: "Connections", context: "journey to launch, checklist section title" }), blurb: msg({ message: "Third-party keys, each honest about what stops without it.", context: "journey to launch, checklist section line: connections" }) },
  modules: { title: msg({ message: "What your village runs", context: "journey to launch, checklist section title" }), blurb: msg({ message: "Everything ships off; opening each part is a decision.", context: "journey to launch, checklist section line: what your village runs" }) },
  governance: {
    title: msg({ message: "How the village decides and cares", context: "journey to launch, checklist section title" }),
    // Each row here appears only where it applies: the canvas and conflict-door rows only while their modules are on.
    blurb: msg({ message: "The terms of leaving and closing, a vote members can answer, and what the village's governance modules ask for.", context: "journey to launch, checklist section line: how the village decides and cares" }),
  },
  reach: { title: msg({ message: "Being reachable", context: "journey to launch, checklist section title" }), blurb: msg({ message: "Domain, deliverability, and the drills only a human can do.", context: "journey to launch, checklist section line: being reachable" }) },
};
const GROUP_ORDER: LaunchGroup[] = ["identity", "brand", "governance", "integrations", "modules", "reach"];

/** A section for a group this build has not been taught, named as itself. */
const groupMeta = (g: string): { title: MessageDescriptor | string; blurb: MessageDescriptor } =>
  GROUP_META[g as LaunchGroup] ?? {
    title: g ? String(g) : msg({ message: "Other", context: "journey to launch, checklist section title for a group this page has not been taught" }),
    blurb: msg({ message: "These came from a newer server than this page. They still count towards launch.", context: "journey to launch, checklist section line for a group this page has not been taught" }),
  };

/**
 * Every group the server actually sent that GROUP_ORDER does not name, in the
 * order they arrived. Empty on every build whose list is current, which is why
 * nothing about the page changes until the day it would otherwise have gone
 * quiet.
 */
const leftoverGroups = (items: Array<{ group?: string }>): string[] => {
  const known = new Set<string>(GROUP_ORDER);
  const extra: string[] = [];
  for (const i of items) {
    const g = String(i.group ?? "");
    if (g && !known.has(g)) {
      known.add(g);
      extra.push(g);
    }
  }
  return extra;
};

const headers = (): Record<string, string> => {
  const t = authToken();
  return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
};

function StatePill({ state, severity }: { state: string; severity: string }) {
  if (state === "ok") {
    return (
      <span className="shrink-0 w-6 h-6 rounded-full bg-emerald-100 border border-emerald-300 flex items-center justify-center">
        <Check className="w-3.5 h-3.5 text-emerald-700" />
      </span>
    );
  }
  if (severity === "blocking") {
    return (
      <span className="shrink-0 w-6 h-6 rounded-full bg-red-50 border border-red-300 flex items-center justify-center">
        <TriangleAlert className="w-3.5 h-3.5 text-red-600" />
      </span>
    );
  }
  return (
    <span className="shrink-0 w-6 h-6 rounded-full bg-stone-100 border border-stone-300 flex items-center justify-center">
      <CircleDashed className="w-3.5 h-3.5 text-stone-500" />
    </span>
  );
}


type JourneyView = "launch" | "economics" | "canvas";
const JOURNEY_VIEWS: readonly string[] = ["launch", "economics", "canvas"] satisfies JourneyView[];

/**
 * The open view lives in the address (`?view=canvas`), so Back from the canvas
 * workbook, a reload and a shared link all land on the tab they left. It is
 * REPLACED, never pushed: moving between tabs is not a page in the history.
 */
function viewFromAddress(): JourneyView {
  try {
    const wanted = new URLSearchParams(window.location.search).get("view") ?? "";
    return JOURNEY_VIEWS.includes(wanted) ? (wanted as JourneyView) : "launch";
  } catch {
    return "launch";
  }
}

function writeViewToAddress(view: JourneyView): void {
  try {
    const url = new URL(window.location.href);
    if (view === "launch") url.searchParams.delete("view");
    else url.searchParams.set("view", view);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // The address is a convenience; the view has already changed.
  }
}

/**
 * A row whose fix is another view of THIS page (the canvas row links to
 * `?view=canvas`). The view is read from the address once, on arrival, so a
 * link to the page it is already on would change the address and leave the
 * screen where it was. Such a row switches the view in place instead. From any
 * other page the same address opens the view, which is what the link says.
 */
const JOURNEY_PATH = "/journey-to-launch";
function viewOfFixAt(fixAt: string): JourneyView | null {
  if (!fixAt.startsWith(`${JOURNEY_PATH}?`)) return null;
  const wanted = new URLSearchParams(fixAt.slice(JOURNEY_PATH.length + 1)).get("view") ?? "";
  return JOURNEY_VIEWS.includes(wanted) ? (wanted as JourneyView) : null;
}

export default function JourneyToLaunch() {
  const { t } = useLingui();
  const brochureOn = useBrochurePages() === true;
  const { user, loading } = useAuth();
  const isAdmin = hasAdminAccess(user);
  // With the village's dial on, this page sends an admin to the road, each view to its stone (shared/roadDoors.ts).
  const roadDoor = useOldDoor(user, loading);
  const [status, setStatus] = useState<any>(null);
  /**
   * Where the village stands, as facts (`shared/launchFacts.ts`). The checklist
   * payload carries `launchedAt` and nothing else about it, and the doors behind
   * this page read three different facts, so each control below reads its own.
   * Null until the read arrives, and null if it fails: the page then falls back
   * to `launchedAt`, which is what it read before.
   */
  const [standing, setStanding] = useState<LaunchFactsAnswer | null>(null);
  const standingWords = useLaunchLabelWords();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");
  const [view, setViewState] = useState<JourneyView>(viewFromAddress);
  const setView = (next: JourneyView) => {
    setViewState(next);
    writeViewToAddress(next);
  };
  /**
   * Has the village admitted this signed-in member? The canvas is for members
   * (server/routes/canvas.ts answers an account it has not admitted with 403),
   * so such an account is not offered the Canvas tab. Asked once, of the
   * profile the server already serves (`membership` on /api/game/me). Until the
   * answer arrives, or if it cannot be read, the tab stays: the server still
   * refuses in its own words, and a member is never shown the page without it.
   */
  const [admitted, setAdmitted] = useState<boolean | null>(null);
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId || isAdmin) return;
    let live = true;
    void fetchGameMe().then((me) => {
      if (live) setAdmitted(me ? me.membership : null);
    });
    return () => {
      live = false;
    };
  }, [userId, isAdmin]);
  /*
   * THE CANVAS IS A MODULE (Rye's module ruling, 2026-10-01), off by default.
   * While it is off nobody is offered the Canvas tab, an address that asks for
   * the canvas view lands on the launch view, and an admin reads one line
   * pointing to Modules where the tab would be. Until the catalogue arrives
   * the tab waits, so a village with the canvas off never flashes it.
   */
  const modules = useModules();
  const canvasOn = moduleIsOn(modules, "canvas");
  const memberCanvas = admitted !== false && canvasOn;
  const shownView: JourneyView = view === "canvas" && !canvasOn ? "launch" : view;
  /**
   * The founding members this proposal may name, and how many powers the seat
   * carries, both from the server (0220).
   *
   * ASKED OF THE SERVER rather than filtered out of a member list here,
   * because "founders only for this first season" has to be the same rule the
   * proposal is validated against and the same rule the seating applies at the
   * close. A third copy in a browser is how a village gets offered a name the
   * next screen refuses. `powerCount` comes down for the same reason: it is
   * derived from HANDOVER_SET and a number typed into this page would be a
   * promise nobody checks.
   */
  const [candidates, setCandidates] = useState<StewardCandidate[]>([]);
  const [powerCount, setPowerCount] = useState(0);
  const [slate, setSlate] = useState<string[]>([]);
  const [guideOpen, setGuideOpen] = useState(false);
  const closeGuide = useCallback(() => setGuideOpen(false), []);

  const load = useCallback(() => {
    fetch("/api/admin/launch", { headers: headers() })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => { setStatus(d); setFailed(false); })
      .catch(() => setFailed(true));
    // Asked fresh beside the checklist, so the two never describe different moments.
    const token = authToken();
    if (token) void readLaunchFacts(token, { fresh: true }).then(setStanding);
  }, []);
  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);
  useEffect(() => {
    if (!isAdmin) return;
    fetch("/api/admin/launch/steward-candidates", { headers: headers() })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => { setCandidates(d.candidates ?? []); setPowerCount(Number(d.powerCount ?? 0)); })
      // An empty list renders no picker at all, which is the right failure:
      // the vote can still be opened and it names nobody, which is a state the
      // village is told about in the proposal itself.
      .catch(() => { setCandidates([]); });
  }, [isAdmin]);

  /**
   * The three answers this page can give about one checklist row.
   *
   * `true` and `false` are the manual confirmation and its retraction, which
   * this button has always sent. `"declined"` is the third, and only a row the
   * registry marks `declinable` accepts one: the server refuses it by name on
   * any other, so a founder cannot decline their way past the shared-password
   * exit from here or from anywhere else.
   */
  const confirm = (id: string, done: boolean | "declined") => {
    setBusy(id);
    fetch("/api/admin/launch/confirm", {
      method: "POST", headers: headers(), body: JSON.stringify({ id, done }),
    })
      .then((r) => r.json())
      .then((d) => { if (d.status) setStatus(d.status); else load(); })
      .finally(() => setBusy(""));
  };

  /**
   * R74: this stopped marking and started asking. The founder opens the
   * village's first ballot, and the village answers it.
   */
  const [askRefusal, setAskRefusal] = useState("");
  const askTheVillage = () => {
    // A village already issuing opens a RATIFYING vote, and is told so before it presses (Rye, 2026-11-27).
    const asking = (status?.vote as LaunchVote | undefined)?.ratifying
      ? t({ message: "Open the vote on starting the Game? Issuance is already open and does not restart: the day this carries is the Game's birthday. The last yes it needs starts the Game right away, unless somebody on its roll has said no, and it cannot be undone.", context: "JourneyToLaunch, confirm before opening the launch vote of a village already issuing" })
      : t({ message: "Open the vote on starting the Game? The last yes it needs starts the Game right away, unless somebody on its roll has said no. It does not wait for its window to end, and it cannot be undone.", context: "JourneyToLaunch, confirm before opening the launch vote" });
    setBusy("launch");
    setAskRefusal("");
    // The road asks the same question: what the founders' list sends is read at the press, and no vote opens unsaid.
    import("@/components/road/launchListWords")
      .catch(() => { throw new Error(t({ message: "The vote did not open.", context: "journey to launch, error when the launch vote did not open" })); })
      .then((words) => words.listInTheQuestion())
      .then((sends) => (window.confirm([asking, sends].filter(Boolean).join("\n\n")) ? fetch("/api/admin/launch/propose", { method: "POST", headers: headers(), body: JSON.stringify({ slate }) }) : null))
      .then(async (r) => {
        if (!r) return;
        const d = await r.json();
        if (!r.ok) throw new Error(d.message ?? d.error ?? t({ message: "Refused", context: "journey to launch, error when the launch vote is refused and no reason came back" }));
        load();
      })
      .catch((e) => setAskRefusal(String(e?.message ?? t({ message: "The vote did not open.", context: "journey to launch, error when the launch vote did not open" }))))
      .finally(() => setBusy(""));
  };

  /*
   * ── Three doors, and R12 opened the middle one ────────────────────────────
   *
   * A stranger still meets the wall: this page reads /api/admin/launch and the
   * server refuses them.
   *
   * A SIGNED-IN MEMBER now gets the test run. R12: "any member as all members
   * may suggest upgrades and will need to run models and tests." The checklist,
   * the manual confirmations and the launch ballot stay with the founding team,
   * because every one of them is a WRITE that /api/admin/launch* gates, and the
   * counts in the header are built from a payload a member cannot read. So the
   * member's page is the one card they can honestly use, and it is the same
   * card the admin sees below.
   *
   * An admin walks into the whole page, as before.
   */
  if (roadDoor) return <Redirect to={roadDoor} replace />;
  if (loading) return <Layout><div className="py-24 text-center text-muted-foreground"><Trans context="JourneyToLaunch, div">Checking your access…</Trans></div></Layout>;
  if (!user) {
    return (
      <Layout>
        <div className="py-24 flex justify-center px-4">
          <div className="bg-card border border-border rounded-2xl p-8 max-w-sm w-full text-center">
            <div className="w-12 h-12 bg-teal-deep/10 rounded-full flex items-center justify-center mx-auto mb-4">
              <Lock className="w-6 h-6 text-teal-deep" />
            </div>
            <h1 className="font-display text-xl font-bold text-foreground mb-1"><Trans context="JourneyToLaunch, h1">Journey to Launch</Trans></h1>
            <p className="text-sm text-muted-foreground mb-5">
              <Trans context="JourneyToLaunch, p">Sign in to see how far this village is from opening its doors. Members can run the
              test over its settings; the checklist itself belongs to the team running the village.
            </Trans></p>
            <a href="/admin" className="block w-full bg-teal-deep text-white py-3 rounded-xl font-semibold text-sm">
              <Trans context="JourneyToLaunch, a">Sign in
            </Trans></a>
          </div>
        </div>
      </Layout>
    );
  }
  if (!isAdmin) {
    // An account the village has not admitted has no Canvas tab, and never lands on the view.
    const onCanvas = view === "canvas" && memberCanvas;
    return (
      <Layout>
        <div className="bg-teal-band text-white py-8">
          <div className="container">
            <div className="flex items-center gap-3 mb-2">
              <FlaskConical className="w-6 h-6 text-amber-on-band" />
              <span className="text-amber-on-band font-medium text-sm tracking-widest uppercase">{onCanvas ? t({ message: "Canvas", context: "journey to launch, member view, eyebrow above the heading" }) : t({ message: "Test run", context: "journey to launch, member view, eyebrow above the heading" })}</span>
            </div>
            <h1 className="font-display text-3xl md:text-4xl font-bold mb-2">{onCanvas ? t({ message: "How this village governs itself", context: "journey to launch, member view, heading on the canvas tab" }) : t({ message: "See what these settings would do", context: "journey to launch, member view, heading on the test run tab" })}</h1>
            <p className={`text-white text-sm max-w-2xl ${onCanvas ? "hidden" : ""}`}>
              <Trans context="JourneyToLaunch, p">Turn this village's moons over quickly and read what its rules would pay, who a
              settlement would thank, when Claims Week opens, and what you could give each moon.
              It writes nothing. The launch checklist and the ballot belong to the team running
              the village, so they are not on your copy of this page.
            </Trans></p>
            {memberCanvas && (
              <div className="flex flex-wrap gap-2 mt-5">
                <ViewTab active={!onCanvas} onClick={() => setView("launch")}><Trans context="JourneyToLaunch, ViewTab">Test run</Trans></ViewTab>
                <ViewTab active={onCanvas} onClick={() => setView("canvas")}><Trans context="JourneyToLaunch, ViewTab">Canvas</Trans></ViewTab>
              </div>
            )}
          </div>
        </div>
        <div className="bg-stone-50 min-h-screen py-8">
          <div className="container max-w-3xl space-y-6">
            {onCanvas ? (
              <CanvasView />
            ) : (
              <>
                <TestRun />
                {/* A steward who is not an admin hands powers over from here (Rye, 2026-11-01). */}
                <HandOverPowers />
              </>
            )}
          </div>
        </div>
      </Layout>
    );
  }

  const items: any[] = status?.items ?? [];
  const launched = !!status?.launchedAt;
  const vote: LaunchVote | null = status?.vote ?? null;
  const facts = standing?.facts ?? null;
  // The row buttons' door (`POST /api/admin/launch/confirm`) refuses once the checklist froze.
  const rowsOpen = facts ? launchDoors(facts).rowsOpen : !launched;
  // Whether the village VOTED, or was only marked launched by the old one-press act. The checklist payload carries
  // the ballot too, so the header says the right one even when the facts could not be read.
  const record = facts ? launchRecord(facts) : launched ? (status?.launchedByBallotId ? "voted" : "marked") : null;
  const launchedOn = launched ? new Date(status.launchedAt).toLocaleDateString() : "";
  const standingWord = standing ? standingWords(standing.label) : "";

  return (
    <Layout>
      {/* ── Header ── */}
      <div className="bg-teal-band text-white py-8">
        <div className="container">
          <div className="flex items-center gap-3 mb-2">
            <TreePine className="w-6 h-6 text-amber-on-band" />
            <span className="text-amber-on-band font-medium text-sm tracking-widest uppercase">
              {launched ? t({ message: "Launched", context: "journey to launch, eyebrow above the heading once launched" }) : t({ message: "Journey to Launch", context: "journey to launch, eyebrow above the heading" })}
            </span>
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-bold mb-2">
            {launched ? t({ message: "This village is live", context: "journey to launch, heading once launched" }) : t({ message: "Everything between here and open doors", context: "journey to launch, heading" })}
          </h1>
          <p className="text-white text-sm max-w-2xl mb-6">
            {launched && record === "marked" ? (
              <Trans context="JourneyToLaunch, p">This village was marked launched on {launchedOn}. No launch vote carried. This checklist stays as the record of what that took.</Trans>
            ) : launched
              ? t({ message: `The village voted to start its Game on ${launchedOn}. This checklist stays as the record of what that took.`, context: "journey to launch, line under the heading once the village voted to start" })
              : t({ message: "Live status, not a to-do list someone forgot to update: every item below is either observed by the server right now, or confirmed by a named admin.", context: "journey to launch, line under the heading before launch" })}
          </p>
          <p className="text-sm mb-6">
            <a href="/setup-game" className="text-amber-on-band underline font-medium">
              <Trans context="JourneyToLaunch, a">Play it as the setup game
            </Trans></a>
          </p>

          {/*
            * WHAT IS LEFT, SAID AS TWO COUNTS AND NEVER AS A SCORE (R55). A
            * readiness percentage and a bar sat here, a composite number over
            * rows of different weight, which is the scorecard R55 rules out:
            * the handover is a journey, never a grade. The two counts say what
            * a founder can act on, and the rows below say which.
            */}
          {/* Once the checklist froze the header above says where the village stands, so the label steps back. */}
          {standing && !standing.facts.checklistFrozen && (
            <p data-testid="journey-standing" className={`text-white text-xs mb-1 ${shownView === "canvas" ? "hidden" : ""}`}>
              <Trans context="JourneyToLaunch, p">Where the village stands: {standingWord}</Trans>
            </p>
          )}
          {status && !launched && (
            <p data-testid="journey-remaining" className={`text-white text-xs ${shownView === "canvas" ? "hidden" : ""}`}>
              <Trans context="JourneyToLaunch, p">{status.blockingOpen} blocking · {status.recommendedOpen} recommended remaining
            </Trans></p>
          )}

          <div className="flex flex-wrap gap-2 mt-5">
            <button
              onClick={() => setView("launch")}
              className={`text-sm rounded-lg px-3 py-1.5 font-medium ${shownView === "launch" ? "bg-amber text-foreground" : "bg-white/10 text-white"}`}
            >
              <Trans context="JourneyToLaunch, button">Launch readiness
            </Trans></button>
            <button
              onClick={() => setView("economics")}
              className={`text-sm rounded-lg px-3 py-1.5 font-medium ${view === "economics" ? "bg-amber text-foreground" : "bg-white/10 text-white"}`}
            >
              <Trans context="JourneyToLaunch, button">Village economics
            </Trans></button>
            {canvasOn && <ViewTab active={shownView === "canvas"} onClick={() => setView("canvas")}><Trans context="JourneyToLaunch, ViewTab">Canvas</Trans></ViewTab>}
            {brochureOn && (
              <Link
                href="/project-history"
                className="inline-flex items-center gap-1.5 text-sm rounded-lg px-3 py-1.5 font-medium bg-white/10 text-white hover:bg-white/20"
              >
                <Trans context="JourneyToLaunch, Link"><History className="w-3.5 h-3.5" /> Command Centre
              </Trans></Link>
            )}
            {/* Stays after launch (Wave 4, defect 10): the organizing counsel is for running a village, and it opens on that. */}
            <button
              onClick={() => setGuideOpen(true)}
              className="inline-flex items-center gap-1.5 text-sm rounded-lg px-3 py-1.5 font-medium bg-white/10 text-white hover:bg-white/20"
            >
              <Trans context="JourneyToLaunch, button"><MessageCircle className="w-3.5 h-3.5" /> Ask the guide
            </Trans></button>
          </div>
        </div>
      </div>

      <div className="bg-stone-50 min-h-screen py-8">
        <div className="container max-w-3xl space-y-6">
          {modules.loaded && !modules.failed && !canvasOn && shownView === "launch" && (
            <p data-testid="journey-canvas-off" className="text-sm text-stone-700 bg-white border border-stone-200 rounded-xl px-4 py-3">
              <Trans context="JourneyToLaunch, p">Governance Canvas is off.{" "}
              <Link href="/admin?tab=modules&module=canvas" className="font-medium text-teal-deep underline">
                Turn it on in Modules
              </Link>{" "}
              to start your canvas.
            </Trans></p>
          )}
          {shownView === "canvas" ? (
            // The guide and the companion share one corner, so opening either closes the other.
            <CanvasView cornerTaken={guideOpen} onAsk={closeGuide} />
          ) : view === "economics" ? (
            <EconomicsView headers={(extra) => ({ ...headers(), ...(extra ?? {}) })} />
          ) : failed ? (
            <p className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-3">
              <Trans context="JourneyToLaunch, p">Could not load launch status. Sign in again, or check the server.
            </Trans></p>
          ) : !status ? (
            <p className="text-sm text-muted-foreground py-12 text-center"><Trans context="JourneyToLaunch, p">Reading the village's pulse…</Trans></p>
          ) : (
            <>
              {[...GROUP_ORDER, ...leftoverGroups(items)].map((g) => {
                const group = items.filter((i) => i.group === g);
                if (group.length === 0) return null;
                const meta = groupMeta(g);
                return (
                  <section key={g} className="bg-white border border-stone-200 rounded-xl overflow-hidden">
                    <header className="px-5 pt-4 pb-3 border-b border-stone-100">
                      <h2 className="font-semibold text-stone-900">{typeof meta.title === "string" ? meta.title : i18n._(meta.title)}</h2>
                      <p className="text-xs text-stone-500">{i18n._(meta.blurb)}</p>
                    </header>
                    <ul className="divide-y divide-stone-100">
                      {group.map((i) => (
                        <li key={i.id} className="px-5 py-4 flex gap-3">
                          <StatePill state={i.state} severity={i.severity} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-medium text-stone-900">{i.title}</p>
                              {i.severity === "blocking" && i.state !== "ok" && (
                                <span className="text-[10px] font-semibold uppercase tracking-wide text-red-700 bg-red-50 border border-red-200 rounded-full px-2 py-0.5">
                                  <Trans context="JourneyToLaunch, span">blocks launch
                                </Trans></span>
                              )}
                            </div>
                            <p className="text-xs text-stone-500 mt-0.5">{i.why}</p>
                            <p className={`text-xs mt-1.5 ${i.state === "ok" ? "text-emerald-700" : "text-stone-600"}`}>
                              {i.detail}
                              {i.confirmedAt && ` · ${new Date(i.confirmedAt).toLocaleDateString()}`}
                              {i.declinedAt && ` · ${new Date(i.declinedAt).toLocaleDateString()}`}
                            </p>
                            <div className="flex items-center gap-3 mt-2">
                              {viewOfFixAt(i.fixAt) ? (
                                <button type="button" onClick={() => setView(viewOfFixAt(i.fixAt)!)}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-deep hover:underline">
                                  {i.fixLabel} <ChevronRight className="w-3 h-3" />
                                </button>
                              ) : i.fixAt.startsWith("http") ? (
                                <a href={i.fixAt} target="_blank" rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-deep hover:underline">
                                  {i.fixLabel} <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                <Link href={i.fixAt}
                                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-deep hover:underline">
                                  {i.fixLabel} <ChevronRight className="w-3 h-3" />
                                </Link>
                              )}
                              {rowsOpen && i.checkKey.startsWith("manual:") && (
                                <button
                                  onClick={() => confirm(i.id, i.state !== "ok")}
                                  disabled={busy === i.id}
                                  className={`text-xs font-medium rounded-lg px-2.5 py-1 border ${
                                    i.state === "ok"
                                      ? "text-stone-500 border-stone-200 hover:bg-stone-50"
                                      : "text-white bg-teal-deep border-teal-deep"
                                  }`}
                                >
                                  {i.state === "ok" ? t({ message: "Un-confirm", context: "journey to launch, checklist row, button that takes a confirmation back" }) : t({ message: "Mark done", context: "journey to launch, checklist row, button that confirms a manual item" })}
                                </button>
                              )}
                              {/*
                                * THE SECOND ANSWER, AND IT IS THE WHOLE POINT
                                * OF A DECLINABLE ROW.
                                *
                                * The founder is asked once for the village's
                                * issuance cap and may say no. Without a door
                                * for that answer, "you may decline" is a
                                * sentence with no mechanism behind it and the
                                * row is a step somebody skipped. The link
                                * beside this button is where the cap is set;
                                * this is where naming none is recorded, with
                                * a name and an instant on it.
                                */}
                              {rowsOpen && i.declinable && (
                                <button
                                  onClick={() => confirm(i.id, i.declinedBy ? false : "declined")}
                                  disabled={busy === i.id}
                                  className={`text-xs font-medium rounded-lg px-2.5 py-1 border ${
                                    i.declinedBy
                                      ? "text-stone-500 border-stone-200 hover:bg-stone-50"
                                      : "text-white bg-teal-deep border-teal-deep"
                                  }`}
                                >
                                  {i.declinedBy ? t({ message: "Undo", context: "journey to launch, checklist row, button that takes a decline back" }) : t({ message: "Decline", context: "journey to launch, checklist row, button that records a decline" })}
                                </button>
                              )}
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}

              {/*
                * ── The test run, then the launch ballot ──
                *
                * R86 puts this second to last, immediately above the card that
                * opens the vote. It renders for a village that has already
                * started too: the run writes nothing, so there is no accident
                * available, and a founder checking what a dial change would do
                * to next season wants the same tool.
                */}
              <TestRun />
              {/* The launch selection before the Game starts, every hand-over after it (Rye, 2026-11-01). */}
              <HandOverPowers />
              {!launched && (
                /* The sheet's colours: this page stands outside them, and the card draws in its tokens (docs/DESIGN_RULE.md). */
                <div className="sheet-night min-w-0 rounded-xl">
                <StartTheGame
                  status={status}
                  vote={vote}
                  facts={facts}
                  isFounder={user?.role === "founder"}
                  busy={busy === "launch"}
                  onAsk={askTheVillage}
                  candidates={candidates}
                  powerCount={powerCount}
                  slate={slate}
                  onToggleSlate={(id) => setSlate((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))}
                  refusal={askRefusal}
                />
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {/* The launch guide, the member's own. The garden's dock lives on the road (/admin/road), never on this page. */}
      <LaunchGuide open={guideOpen} onClose={() => setGuideOpen(false)} launched={launched} />
    </Layout>
  );
}
