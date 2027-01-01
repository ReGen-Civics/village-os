/**
 * THE GATE'S BOARD (Rye, 29 Nov 2026: "Also show a total number of applicants and their progress (where' they're at in
 * the process) and an easy way to move applicants (a kanban board for all the applicants) into the gate.").
 *
 * Every application as a card in the column of its step, in the process's own order, each column in the order its cards
 * arrived; the total in the heading and each column's number on its header (boardModel.ts, the one place an applicant
 * is counted). A filter by role, since one board holds every role's applicants.
 *
 * WHAT IT READS: the desk (`GET /api/admin/open-proposals`), what is due from this reader now
 * (`GET /api/governance/applications/next-steps`) and the members' applications (`GET /api/governance/role-applications`,
 * with `GET /api/governance/waiting-on-me` for which of those are theirs to answer). The desk refuses an agent account
 * (server/lib/applicantDoorGuard.ts) and anyone it does not let read the whole list, so they see no card and no total here.
 *
 * "YOUR MOVE" IS WHAT IS DUE FROM YOU NOW (23 Dec 2026; shared/myNextStep.ts `waitingOf`): the count, each role's "wait on
 * you", "Open the next", the waiting filter and the cards' own lines all read that one list. They read waiting-on-me
 * before, which lists every proposal a person may decide, so to anybody who may accept one every card said it was their
 * move. Where the list does not load the board says so and calls nothing yours.
 *
 * A MOVE IS THE PATH'S OWN ACT. Drag a card onto the next column, or press its "Move to" menu: the board reads that
 * application's walkthrough (`GET /api/governance/applications/:ref/walkthrough`, the read the path's own Next act panel
 * makes), takes its one next act and who may press it, and runs that act's route exactly as the path's button does
 * (gateActs.ts names every route). So everything the act does still happens: the conversation closes, the next opens,
 * the letter goes. Every act a move can run sends a letter, so a move asks once, saying what it does and who is told,
 * and nothing is sent before that press. An act that lets someone in or ends an application is never a move here: it is
 * done on the application's own page. The last step is not a drag.
 *
 * THE VIEWS (Rye, 29 Nov 2026: "cards are ranked by vote ... and a separate kanban view to show all cards and where
 * they're at in the process"): every card ranked by PEOPLE'S votes (shared/gateCards.ts), ties in arrival order; and
 * the kanban, each column in arrival order, with the drag and "Move to". Each card carries its step's tag, the
 * reader's own vote and the comments (CardVotes.tsx). A vote only sorts. No software scores, ranks, votes or suggests a
 * vote on anyone, and no card is marked first, top or best.
 */
import "./gate.css";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { TRACK, type PrimaryAction, type TrackStage } from "@shared/applicantOnboarding";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { gardenRead, readyData } from "@/components/admin/gardenMount/gardenRead";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";
import { gameFetch, useGameConfig } from "@/lib/gameApi";
import { bestRoleOf, boardOf, circleIdsOf, COLUMNS, draggableCard, dropOf, mayDropOn, noCeilingOf, roleIdIn, roleSectionsOf, tabOf, type DeskTab } from "./boardModel";
import ProgressPanel from "./ProgressPanel";
import LinksPanel from "./LinksPanel";
import { CardVoice, TranscribeWaiting } from "./CardVoice";
import { deskToolsOf, waitingRecordings, type DeskTools } from "./deskTools";
import NoCeilingNote from "@/components/roleEdit/NoCeilingNote";
import { inboundTabOf, type InboundCard, type InboundRead as InboundBody, type InboundTab } from "@shared/gateInbound";
import InboundBoard from "./InboundBoard";

/*
 * The Questions, Joining and Investors tabs (InboundBoard.tsx) ride in the Gate's own chunk, which the garden already
 * fetches only when the Gate opens. A lazy import of their own would split that chunk and leave the Gate's panel with no
 * facade, so /admin would reach garden code before the garden is drawn (scripts/lib/distSplit.mjs, gardenBeforeItIsDrawn).
 */
/** The board's tabs, in the lead's order (30 Nov 2026). Investors stands only for an admin or a founder. */
const BOARD_TABS = ["roles", "ventures", "questions", "investors", "joining"] as const;
type BoardTab = (typeof BOARD_TABS)[number];
const isDeskTab = (t: BoardTab): t is DeskTab => t === "roles" || t === "ventures";
type InboundRead = { tabs: Partial<Record<InboundTab, InboundCard[]>>; mayMove: boolean; mayOpen: boolean };
import { byArrival, comingInOf, memberYoursOf, type Chip, type ComingIn, type DeskApplication, type DeskMember, type MemberChip } from "./comingInModel";
import { rankedByVotes, votedOnAll, waitsOnMeLonger, type GateCardsRead } from "@shared/gateCards";
import { filtersOn, keepsCard, LOCATION_CHOICES, NO_FILTERS, WOULD_LIVE_CHOICES, type GateCardFacts, type GateFilters } from "@shared/gateFilters";
import ComingInPage from "./ComingIn";
import BoardFilters from "./BoardFilters";
import { bannerFactsOf, Card, listed, MemberCard } from "./BoardCard";
import BoardHead from "./BoardHead";
import CardBanner from "./CardBanner";
import { UnseenLines } from "./LetterLost";
import type { CardFaceFacts } from "./CardFace";
import FirstUp, { FIRST_UP, type FirstPerson } from "./FirstUp";
import MovePanel, { type InviteSays, type Move } from "./MovePanel";
import CardNote from "./CardNote";
import type { ServedFaces } from "@/components/openProposal/ApplicantFaces";
import { doorTo, inPlace, landsAt, viewDoor } from "./cardDoor";
import { underHeader } from "./underHeader";
import { TAB_NAMES, TAB_NAMES_CHOSEN } from "./tabNames";
import { readLetterAnswer, readMailReadiness } from "@shared/letterAnswer";
import { actFactsOf } from "./actFacts";
import { actForPrimary, inviteIs, letterLine, mayPress, type GateAct } from "./gateActs";
import { ALL_ROLE_CARDS, RoleCardGrid, RoleOpened, roleCardOf, withRoleCard } from "./RoleCards";
import CardPortrait from "./CardPortrait";
import DecidedSection from "./DecidedSection";
import { OFFLINE_TO, OfflinePanel, useDropSaid, useOfflineMove } from "./OfflineMove";
import { moveOnTargetsOf, MoveOnPanel, stepsOf, useMoveOn, type MySteps } from "./MoveOn";
import { isMoveOnTarget, type MoveOnTarget } from "@shared/moveOn";
import { countLineOf, type DecidedCard, type DecidedRead, type LatestStep } from "@shared/gateBoard";

/** `votes` is people's votes on the cards (server/routes/gateCards.ts), or null when that read failed: the board still works, unranked. */
/** `decided` is the decided proposals with their stamps (shared/gateBoard.ts), or null when that read failed: the board still works, without its Decided section. */
/** `steps` is what this reader does next, by application, or null when that never loaded: the board then calls nothing theirs, and says so. */
type Read = { phase: "loading" } | { phase: "failed" } | { phase: "refused" } | { phase: "ready"; steps: MySteps | null; model: ComingIn; membersOk: boolean; votes: GateCardsRead | null; desk: ReadonlyMap<string, DeskFacts>; inbound: InboundRead | null; noCeiling: ReadonlyMap<string, string>; circleIds: ReadonlyMap<string, string>; tools: DeskTools; decided: DecidedRead | null };

/** What the desk says of one proposal for the filters (shared/gateFilters.ts). Anything it does not say stays null. */
type DeskFacts = Omit<GateCardFacts, "stage" | "arrived" | "votedByMe" | "comments"> & { place: string; faces: ServedFaces | null };
/** A member's card, which the desk says nothing of. */
const NO_FACTS: DeskFacts = { circles: [], hasVoice: null, language: null, referencesGiven: null, booked: null, location: null, place: "", experienceYears: null, wouldLive: null, faces: null };
const oneOf = <T extends string>(choices: readonly T[], v: unknown): T | null => (typeof v === "string" && (choices as readonly string[]).includes(v) ? (v as T) : null);
/** What the desk sent, when it is of the kind it should be, else null. */
const ofKind = <T,>(kind: "string" | "number" | "boolean", v: unknown): T | null => (typeof v === kind ? (v as T) : null);
function deskFactsOf(rows: readonly unknown[]): Map<string, DeskFacts> {
  const out = new Map<string, DeskFacts>();
  for (const r of rows) {
    const row = (r ?? {}) as Record<string, any>;
    if (typeof row.id !== "string") continue;
    const roles = Array.isArray(row.roles) ? (row.roles as Array<Record<string, unknown>>) : [];
    out.set(row.id, {
      circles: roles.map((x) => ofKind<string>("string", x?.circle)).filter((c): c is string => !!c),
      hasVoice: ofKind("boolean", row.hasVoice),
      language: ofKind("string", row.language),
      referencesGiven: ofKind("boolean", row.referencesGiven),
      booked: ofKind("boolean", row.booked),
      location: oneOf(LOCATION_CHOICES, row.location?.choice),
      place: ofKind<string>("string", row.location?.place) ?? "",
      experienceYears: ofKind("number", row.experienceYears),
      wouldLive: oneOf(WOULD_LIVE_CHOICES, row.wouldLive),
      // Their photo and social links (the lead, 8 Dec 2026): only when the desk serves them to this reader.
      faces: "socials" in row ? { photo: typeof row.photo === "string" && row.photo.startsWith("/api/") ? row.photo : null, socials: Array.isArray(row.socials) ? row.socials.filter((x: unknown): x is string => typeof x === "string") : [] } : null,
    });
  }
  return out;
}

/**
 * The views (Rye, 29 Nov 2026): the cards ranked by people's votes, and "a separate kanban view to show all cards and
 * where they're at in the process". On the one board (the lead, 30 Nov 2026) the Roles tab's Ranked is its role
 * sections (layout C): each role with how many are proposing and how many wait on you, its cards in vote order. Every
 * tab opens on Ranked.
 */
type View = "ranked" | "kanban";

async function readJson(path: string): Promise<any | null> {
  try {
    const res = await gameFetch(path, { method: "GET", cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** The route an act runs, for this application, as the path's own button sends it (Walkthrough.tsx, OpenProposal.tsx). */
export function actRequest(act: GateAct, ref: string, says?: InviteSays): { path: string; body: Record<string, unknown> } {
  const path = act.route.replace(/^POST\s+/, "").replace(":ref", encodeURIComponent(ref)).replace(":id", encodeURIComponent(ref));
  // The path's shortlist button sends its answer; "yes" is the move forward ("Not shortlisted" stays on the path). An
  // invitation carries who talks with them first and the note, as our review's own panel sends them.
  return { path, body: act.key === "shortlist" ? { answer: "yes" } : says ? { ...(says.order ? { order: says.order } : {}), ...(says.note ? { note: says.note } : {}) } : {} };
}

/** Whether an act may be a move on the board: only an act that sends a letter. One that lets someone in or cannot be undone stays on the path. */
export const movableAct = (act: GateAct | null): act is GateAct => !!act && act.kind === "sends";

export default function Board({
  token,
  onOpenView,
  initialType,
  initialCircle,
  progressOpen = false,
}: {
  token: string;
  onOpenView?: (view: string, params?: Readonly<Record<string, string>>) => void;
  /** A form's kind named by the address (`type=`): the board opens on the tab that holds it. */
  initialType?: string;
  /** A circle's id named by the address (`circle=`, Role progress's old links): the Circle filter starts on it, the reader's own choice. */
  initialCircle?: string;
  /** The address asks for "How roles are going" open (`progress=open`). */
  progressOpen?: boolean;
}) {
  const { t, i18n } = useLingui();
  const stageWords = useTrackStageWords();
  const cfg = useGameConfig();
  const village = String(cfg?.project?.name ?? "").trim() || t({ message: "the village", context: "admin gate board, the village's name when it is not known" });
  const [read, setRead] = useState<Read>({ phase: "loading" });
  const [role, setRole] = useState<string | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [live, setLive] = useState("");
  const [over, setOver] = useState<TrackStage | null>(null);
  /** Whether the column under a dragged card would take it (gold) or refuse it (said on drop). */
  const [overOk, setOverOk] = useState(true);
  const [view, setView] = useState<View>("ranked");
  /** The open role card on the Roles tab (RoleCards.tsx): undefined shows every role card, a name (or null, no role) shows one. Kept in the address. */
  const [roleCard, setRoleCard] = useState<string | null | undefined>(() => (typeof window === "undefined" ? undefined : roleCardOf(window.location.search)));
  useEffect(() => {
    const back = () => setRoleCard(roleCardOf(window.location.search));
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const roleCardHref = (r: string | null | undefined) => `${typeof window === "undefined" ? "" : window.location.pathname}${withRoleCard(typeof window === "undefined" ? "" : window.location.search, r)}`;
  const openRoleCard = (r: string | null | undefined) => {
    setRoleCard(r);
    window.history.pushState(window.history.state, "", roleCardHref(r));
    // Opened: at the role's own heading, with its people under it, never back above the tools. Closed: at every role again.
    window.setTimeout(() => document.querySelector(r === undefined ? "[data-gate-role-grid]" : "[data-gate-role-sections]")?.scrollIntoView?.({ block: "start" }), 0);
  };
  /** The open tab (the lead, 30 Nov 2026). Each tab opens on Ranked with every filter off. */
  // A link to the forms desk for a kind the board holds (`?tab=submissions&type=contact`, gate/place.ts `serves`) opens
  // the board on that kind's tab.
  const [tab, setTab] = useState<BoardTab>(() => (initialType ? inboundTabOf(initialType) : null) ?? "roles");
  /** On a phone, the one Kanban column shown (the lead, 30 Nov 2026); the step chips switch it. Wider screens show every column. Null until picked: the first column with anybody in it. */
  const [phoneCol, setPhoneCol] = useState<TrackStage | null>(null);
  /** The reviewer's own filters (the lead, 30 Nov 2026): every one OFF until this person chooses it (shared/gateFilters.ts). */
  const [filters, setFilters] = useState<GateFilters>(NO_FILTERS);
  const setFilter = <K extends keyof GateFilters>(k: K, v: GateFilters[K] | "") => setFilters((f) => {
    const next = { ...f };
    if (v === "" || v === undefined) delete next[k];
    else next[k] = v as GateFilters[K];
    return next;
  });
  // Role progress's old address names a circle by its id (`circle=`): once the desk is read, the Circle filter starts on
  // that circle's name, once. It is the reader's own choice, carried by the link they followed; nothing else turns it on.
  const circleTaken = useRef(false);
  useEffect(() => {
    if (circleTaken.current || !initialCircle || read.phase !== "ready") return;
    circleTaken.current = true;
    const name = Array.from(read.circleIds).find(([, id]) => id === initialCircle)?.[0];
    if (name) setFilters((f) => ({ ...f, circle: name }));
  }, [initialCircle, read]);
  /** The waiting filter (U12): null shows every card; a number keeps the cards that wait on this reader for more than that many days. */
  const [waiting, setWaiting] = useState<number | null>(null);
  const dragged = useRef<Chip | null>(null);
  const words = {
    theApplicant: t({ message: "the applicant", context: "admin gate board, the applicant when their name is not known" }),
    aRole: t({ message: "a role", context: "admin gate board, a role not named" }),
    review: stageWords.review,
  };
  const wr = useRef(words);
  wr.current = words;

  const load = useCallback(async () => {
    const h = authHeaders(token);
    const listOf = (key: string) => (b: unknown) => {
      const v = (b as Record<string, unknown> | null)?.[key];
      return Array.isArray(v) ? v : null;
    };
    // The open paid roles with no pay ceiling, sent to an admin only (`noCeilingOf`); empty for anyone else.
    let noCeiling: ReadonlyMap<string, string> = new Map();
    let tools: DeskTools = { links: null, voices: new Map(), transcribeOn: false, aiNote: false };
    const [desk, due, mine, members, votes, inbound, decided] = await Promise.all([
      gardenRead(`${API_BASE}/admin/open-proposals`, h, (b) => {
        noCeiling = noCeilingOf(b);
        // The desk's link and voice tools, from the same answer (deskTools.ts).
        tools = deskToolsOf(b);
        return listOf("proposals")(b);
      }),
      gardenRead(`${API_BASE}/governance/applications/next-steps`, h, listOf("rows")),
      gardenRead(`${API_BASE}/governance/waiting-on-me`, h, (b) => (b && typeof b === "object" && !Array.isArray(b) && Object.keys(b).length > 0 ? b : null)),
      gardenRead(`${API_BASE}/governance/role-applications`, h, listOf("applications")),
      gardenRead(`${API_BASE}/admin/gate-cards`, h, (b) => (b && typeof b === "object" && (b as GateCardsRead).cards && typeof (b as GateCardsRead).cards === "object" ? (b as GateCardsRead) : null)),
      // The forms on the inbound tabs, by tab, for this reader (shared/gateInbound.ts).
      gardenRead(`${API_BASE}/admin/gate-cards/inbound`, h, (b) => {
        const body = (b ?? {}) as Partial<InboundBody>;
        const tabs = body.tabs;
        return tabs && typeof tabs === "object" && !Array.isArray(tabs) ? ({ tabs, mayMove: body.mayMove === true, mayOpen: body.mayOpen === true } as InboundRead) : null;
      }),
      // The decided proposals with their stamps, letters and archive (the lead, 11 Dec 2026; shared/gateBoard.ts).
      gardenRead(`${API_BASE}/admin/gate-cards/decided`, h, (b) => {
        const body = (b ?? {}) as Partial<DecidedRead>;
        return Array.isArray(body.cards) ? ({ cards: body.cards, mayRemove: body.mayRemove === true } as DecidedRead) : null;
      }),
    ]);
    if (desk.phase === "failed") return setRead({ phase: "failed" });
    // Refused (an agent account, or a reader the desk does not let read the whole list): no card and no total.
    if (desk.phase === "refused") return setRead({ phase: "refused" });
    const mineBody = readyData(mine);
    const membersOk = members.phase === "ready";
    const rows = readyData(due);
    // A read that fails after one that worked (the board reads again after every vote) keeps what was last known.
    setRead((was) => {
      const steps = rows ? stepsOf(rows) : was.phase === "ready" ? was.steps : null;
      const yours = new Set(Array.from(steps ?? []).filter(([, r]) => r.waiting.length > 0).map(([ref]) => ref));
      return {
        phase: "ready",
        steps,
        membersOk,
        votes: votes.phase === "ready" ? (votes.data as GateCardsRead) : null,
        model: comingInOf((readyData(desk) ?? []) as DeskApplication[], yours, membersOk ? (members.data as DeskMember[]) : [], memberYoursOf(mineBody), null),
        desk: deskFactsOf((readyData(desk) ?? []) as unknown[]),
        inbound: inbound.phase === "ready" ? (inbound.data as InboundRead) : null,
        noCeiling,
        tools,
        circleIds: circleIdsOf((readyData(desk) ?? []) as unknown[]),
        decided: decided.phase === "ready" ? (decided.data as DecidedRead) : null,
      };
    });
  }, [token]);
  const reread = () => void load();
  useEffect(reread, [load]);
  // The offline move and its undo (OfflineMove.tsx), and what a refused drop says.
  const { offline, setOffline, confirmOffline } = useOfflineMove({ setLive, load });
  // Move on to any later step, done offline, with that step's email (MoveOn.tsx).
  const { moveOn, setMoveOn, confirmMoveOn } = useMoveOn({ setLive, load });
  const dropSaid = useDropSaid();
  /** A question closed with nothing done takes the reader back to the card it was about. */
  const backTo = (c: Chip) => void window.setTimeout(() => document.querySelector<HTMLElement>(`[data-gate-card="${c.ref}"] [data-gate-door]`)?.focus(), 0);

  /** A move asked for: read the application's walkthrough, as the path's Next act panel does, and say what it would do. */
  const ask = useCallback(
    async (chip: Chip, to: TrackStage) => {
      if (!mayDropOn(chip, to)) return;
      setLive("");
      setMove({ chip, to, phase: "checking" });
      const [wt, pr] = await Promise.all([readJson(`/api/governance/applications/${encodeURIComponent(chip.ref)}/walkthrough`), readJson(`/api/governance/open-proposals/${encodeURIComponent(chip.ref)}`)]);
      const track = wt?.walkthrough?.track;
      const notHere = (why: "failed" | "not-yours" | "not-a-press") => setMove({ chip, to, phase: "not-here", why, who: String(track?.who ?? ""), next: String(track?.next ?? "") });
      if (!track) return notHere("failed");
      const { facts, flags } = actFactsOf(wt.walkthrough, pr, { village, first: chip.firstName || wr.current.theApplicant, roles: chip.roles.length ? listed(chip.roles) : wr.current.aRole });
      const act = actForPrimary(track.primary as PrimaryAction);
      if (!movableAct(act)) return notHere("not-a-press");
      if (!mayPress(act, flags)) return notHere("not-yours");
      setMove({ chip, to, phase: "confirm", act, facts, mail: readMailReadiness(wt.mail) });
    },
    [village],
  );

  /** The one press that sends: the act's own route, as the person, then the board reads again. */
  const confirm = useCallback(async (says?: InviteSays) => {
    if (!move || move.phase !== "confirm") return;
    const { chip, to, act, facts, mail } = move;
    setMove({ chip, to, phase: "sending", act, facts, mail });
    const { path, body } = actRequest(act, chip.ref, says);
    let ok = false;
    let answer: unknown = null;
    try {
      const res = await gameFetch(path, { method: "POST", cache: "no-store", body: JSON.stringify(body) });
      ok = res.ok;
      answer = ok ? await res.json().catch(() => null) : null;
    } catch {
      ok = false;
    }
    setMove(null);
    const first = facts.first;
    // What became of the letter is the route's own answer (QA P4-3): sent, waiting, not sent and why, or none yet (a
    // shortlist's letter goes only once References and proposal starts, QA P4-4). Never the act's promise.
    const letter = letterLine(readLetterAnswer(answer), act, facts);
    const here = wr.current.review;
    setLive(
      ok && act.key === "invite" && inviteIs(facts) !== "circle"
        ? t({ message: `${first} is invited, and stays in ${here} until the first conversation is written up. ${letter}`, context: "admin gate board, said after an invitation: where the card stands, then what became of the letter (the server's answer)" })
        : ok && act.letterAt
        ? t({ message: `Done. ${first} is shortlisted. ${letter}`, context: "admin gate board, said after a shortlist from the board, then what became of the letter (the server's answer)" })
        : ok
        ? t({ message: `Done. ${letter}`, context: "admin gate board, said after a move, then what became of the letter (the server's answer)" })
        : t({ message: `That did not go through, and nothing was sent to ${first}. Try again, or open the proposal.`, context: "admin gate board, a move that failed" }),
    );
    await load();
  }, [move, load, t]);

  const door = (c: { ref: string }, anchor: string | null = null) => doorTo(c.ref, anchor, onOpenView);

  if (read.phase === "loading") {
    return (
      <section className="gate-coming" data-gate-view="board">
        <p className="gate-note" role="status"><Trans context="admin gate board, loading">Loading…</Trans></p>
      </section>
    );
  }
  if (read.phase === "failed") {
    return (
      <section className="gate-coming" data-gate-view="board">
        <div className="gate-note" role="alert">
          <p><Trans context="admin gate board, the desk did not load">The board did not load. Try again.</Trans></p>
          <button type="button" className="gate-retry" onClick={reread}><Trans context="admin gate board, retry">Try again</Trans></button>
        </div>
      </section>
    );
  }
  if (read.phase === "refused") {
    // ONE PLACE (the lead, 30 Nov 2026): a reader the desk refuses (an agent account, or someone it does not let read
    // the whole list) sees Coming in's page here: what waits on them and members' proposals, with no total.
    return <ComingInPage token={token} onOpenView={onOpenView} />;
  }

  // The open tab, as this reader may see it: one the address named that this reader's read does not carry (Investors,
  // for someone who is not an admin or a founder) opens Roles.
  const current: BoardTab = isDeskTab(tab) || Array.isArray(read.inbound?.tabs[tab]) ? tab : "roles";
  const deskTab: DeskTab = isDeskTab(current) ? current : "roles";
  const whole = tabOf(boardOf(read.model, role), deskTab);
  // Each tab's count, whatever filters are on in the open one. An inbound tab stands only once its read came back for
  // this reader (Investors for an admin or a founder alone).
  const everything = boardOf(read.model);
  const inboundCards = (k: InboundTab): InboundCard[] | null => {
    const list = read.inbound?.tabs[k];
    return Array.isArray(list) ? list : null;
  };
  const tabCount = (k: BoardTab): number => (isDeskTab(k) ? tabOf(everything, k).total : inboundCards(k)?.length ?? 0);
  const shownTabs = BOARD_TABS.filter((k) => isDeskTab(k) || inboundCards(k) !== null);
  const openInbound = isDeskTab(current) ? null : inboundCards(current);
  const openTab = (next: BoardTab) => {
    if (next === current) return;
    setTab(next);
    setView("ranked");
    setRole(null);
    setWaiting(null);
    setFilters(NO_FILTERS);
  };
  const tabWords: Record<BoardTab, string> = {
    roles: t({ message: "Roles", context: "admin gate board, the tab of proposals for a role" }),
    ventures: t({ message: "Ventures", context: "admin gate board, the tab of pitches for a future venture" }),
    questions: i18n._(TAB_NAMES[TAB_NAMES_CHOSEN].questions),
    investors: t({ message: "Investors", context: "admin gate board, the tab of investors' interest" }),
    joining: i18n._(TAB_NAMES[TAB_NAMES_CHOSEN].joining),
  };
  // A FILTER ONLY (U12): it hides cards and never reorders them; people's votes stay the only ranking.
  const stamped = read.votes?.lastStep ?? {};
  const nowMs = Date.now();
  const factsOf = (c: Chip | MemberChip): GateCardFacts => {
    const served = read.votes?.cards[c.ref];
    return { ...(read.desk.get(c.ref) ?? NO_FACTS), stage: c.kind === "outside" ? c.stage : null, arrived: c.arrived, votedByMe: votedOnAll(served, c.roleIds), comments: served?.comments ?? 0 };
  };
  const on = filtersOn(filters);
  const filtering = waiting !== null || on > 0;
  const keep = (c: Chip | MemberChip) => (waiting === null || waitsOnMeLonger(c, stamped[c.ref], waiting, nowMs)) && (on === 0 || keepsCard(factsOf(c), filters, nowMs));
  const board = !filtering ? whole : { ...whole, columns: whole.columns.map((col) => ({ ...col, cards: col.cards.filter(keep) })), members: whole.members.filter(keep) };
  const shown = board.columns.reduce((n, col) => n + col.cards.length, 0) + board.members.length;
  const deskRows = Array.from(read.desk.values());
  const circleChoices = Array.from(new Set(deskRows.flatMap((d) => d.circles))).sort();
  const languageChoices = Array.from(new Set(deskRows.map((d) => d.language).filter((l): l is string => !!l))).sort();
  // The three answers the applicant lane adds: drawn only once any proposal carries them (older ones were never asked).
  const askedPlace = deskRows.some((d) => d.location !== null || d.experienceYears !== null || d.wouldLive !== null);
  const total = openInbound ? openInbound.length : board.total;
  const pending = move;
  const votes = read.votes;
  // DECIDED CARDS STAND APART (the lead, 11 Dec 2026): a decided proposal leaves the ranked lists for the Decided section
  // at the foot of the board; the cards in review keep people's vote order untouched. The kanban keeps its Start column,
  // which is the process's own first week (the desk shows an adoption there until that week is done).
  const decidedAll: readonly DecidedCard[] = read.decided?.cards ?? [];
  const decidedRefs = new Set(decidedAll.map((d) => d.ref));
  const isActive = (c: Chip | MemberChip) => !decidedRefs.has(c.ref);
  const inTab = (d: DecidedCard) => d.roles.some((r) => r.futureVenture === true) === (deskTab === "ventures");
  const inRoleFilter = (d: DecidedCard, name: string | null | undefined) => !name || d.roles.some((r) => r.name === name);
  const decidedHere = decidedAll.filter((d) => inTab(d) && inRoleFilter(d, role) && (roleCard === undefined || roleCard === ALL_ROLE_CARDS ? true : roleCard === null ? d.roles.length === 0 : inRoleFilter(d, roleCard)));
  // The count line (the lead, 11 Dec 2026): "12 in review · 3 your move · 5 decided", for the open tab as a whole.
  const tabWhole = tabOf(everything, deskTab);
  const counts = countLineOf([...tabWhole.columns.flatMap((c) => c.cards), ...tabWhole.members].filter(isActive), decidedAll.filter(inTab));
  // Whoever may decide may move an application on offline (the decided read's own answer, the decide routes' rule).
  const mayDecide = !!read.decided?.mayRemove;
  const movesOf = (c: Chip) => ({
    onAsk: ask,
    offlineTo: mayDecide && !c.conversation && TRACK.indexOf(c.stage) < TRACK.indexOf(OFFLINE_TO) ? OFFLINE_TO : null,
    mayBack: mayDecide && c.jumped,
    onOffline: (back: boolean) => { setMove(null); setOffline({ chip: c, back }); },
    moveOnTo: c.conversation ? [] : moveOnTargetsOf(c.stage, mayDecide),
    onMoveOn: (to: MoveOnTarget) => { setMove(null); setOffline(null); setMoveOn({ chip: c, to }); },
  });
  const mineOf = (ref: string) => read.steps?.get(ref);
  /** The door to the act due from this reader on one card, or null when nothing is. */
  const actOf = (ref: string) => {
    const first = mineOf(ref)?.waiting[0];
    return first ? door({ ref }, landsAt(first)) : null;
  };
  const latestOf = (ref: string): LatestStep | null => (votes?.latest?.[ref] as LatestStep | undefined) ?? null;
  const faceOf = (ref: string): CardFaceFacts | null => {
    const d = read.desk.get(ref);
    return d ? { location: d.location, place: d.place, experienceYears: d.experienceYears, wouldLive: d.wouldLive, faces: d.faces ? { ...d.faces, headers: authHeaders(token) } : null } : null;
  };
  // Their voice on a proposal's card, when the desk serves this reader a recording of it (CardVoice.tsx).
  const voiceOf = (c: Chip) => {
    const v = read.tools.voices.get(c.ref);
    return v ? <CardVoice id={c.ref} first={c.firstName} voice={v} transcribeOn={read.tools.transcribeOn} token={token} /> : null;
  };
  const waitingVoice = read.tools.transcribeOn ? waitingRecordings(read.tools.voices) : 0;
  const votesOf = (ref: string) => ({ served: votes?.cards[ref], totals: !!votes?.totals, onVoted: reread, calendarFlagged: !!votes?.calendarFlags?.[ref]?.length, letterLost: votes?.letterLost?.[ref] });
  // Every card once, outside and members' alike, ranked by people's votes; within a rank, the order they arrived (shared/gateCards.ts).
  // A VOTE IS FOR ONE ROLE APPLICATION (the lead, 8 Dec 2026): where a card stands once, it ranks by its best role.
  const best = (c: Chip | MemberChip) => bestRoleOf(c, votes);
  const ranked: Array<Chip | MemberChip> = rankedByVotes<Chip | MemberChip>([...board.columns.flatMap((c) => c.cards), ...board.members].filter(isActive), votes, byArrival, best);
  // The Roles tab's sections (layout C), each in that role's own vote order; a proposal for two roles stands in both.
  const sections = roleSectionsOf(ranked, board.roles).map((sec) => ({ ...sec, cards: rankedByVotes(sec.cards, votes, byArrival, (c) => roleIdIn(c, sec.role)) }));
  // Kanban (layout B): each column, and the members' row, in people's vote order too, ties in arrival order.
  const columns = board.columns.map((col) => ({ ...col, cards: rankedByVotes(col.cards, votes, byArrival, best) }));
  const memberCards = rankedByVotes(board.members, votes, byArrival, best);
  // A BIG PICTURE on each card inside an opened role (the lead, 9 Dec 2026, Q89): their own photo where the desk serves
  // one, else that role's painting (CardPortrait.tsx).
  const roleHere = (c: Chip | MemberChip, inRole: string | null | undefined) => roleIdIn(c, inRole ?? null) ?? c.roleIds[0] ?? null;
  const portraitOf = (c: Chip | MemberChip, inRole: string | null | undefined) => <CardPortrait roleId={roleHere(c, inRole)} photo={c.kind === "outside" ? (read.desk.get(c.ref)?.faces?.photo ?? null) : null} headers={authHeaders(token)} />;
  // `inRole`: the role section the card stands in, whose heading already names it, so the card leaves it out.
  // The neutral AI note (shared/applicantNote.ts), where the desk says it is on for this reader: an outside proposal's,
  // for the role whose section it stands in, else its first role.
  const noteOn = (c: Chip, inRole?: string | null) => {
    const roleId = roleHere(c, inRole);
    return read.tools.aiNote && roleId && c.ref.startsWith("op-") ? <CardNote cardRef={c.ref} roleId={roleId} /> : null;
  };
  const cardProps = (c: Chip, inRole?: string | null) => ({ chip: c, stageWords, door: door(c), act: actOf(c.ref), votes: votesOf(c.ref), face: faceOf(c.ref), voice: voiceOf(c), note: noteOn(c, inRole), latest: latestOf(c.ref), nowMs, mine: mineOf(c.ref), moves: movesOf(c) });
  const cardOf = (c: Chip | MemberChip, inRole?: string | null, portrait = false) =>
    c.kind === "outside" ? (
      <Card key={c.ref} {...cardProps(c, inRole)} inRole={inRole} portrait={portrait ? portraitOf(c, inRole) : null} />
    ) : (
      <MemberCard key={c.ref} chip={c} door={door(c)} votes={votesOf(c.ref)} inRole={inRole} portrait={portrait ? portraitOf(c, inRole) : null} />
    );

  // THE PEOPLE FIRST (FirstUp.tsx): whoever waits on this reader, the oldest first, wherever on the board they stand; with
  // nobody waiting, the first ones by people's votes. The same people whatever tab, view or filter is on under them, so
  // nothing a reader presses there moves from under the finger; an opened role's page is about that role alone.
  const everybody = [...everything.columns.flatMap((c) => c.cards), ...everything.members].filter(isActive);
  const due = everybody.filter((c) => c.yours).sort(byArrival);
  const firstOf = (c: Chip | MemberChip): FirstPerson => ({
    ref: c.ref, name: c.name, roles: c.roles, face: faceOf(c.ref), yours: c.yours, door: actOf(c.ref) ?? door(c),
    next: c.kind === "outside" ? <CardBanner facts={bannerFactsOf(c, latestOf(c.ref), mineOf(c.ref))} nowMs={nowMs} short /> : <span className="gate-banner" data-gate-banner={c.yours ? "yours" : "team"}>{c.yours ? `${t({ message: "Your move", context: "admin gate, a chip that waits on this reader" })} · ` : ""}{c.statusWords}</span>,
  });
  const firstUp = roleCard !== undefined ? [] : (due.length ? due : rankedByVotes(everybody, votes, byArrival, best)).slice(0, FIRST_UP).map(firstOf);
  /** "How roles are going" (ProgressPanel.tsx), after the people, or before them for whoever followed a link to it (`progress=open`). */
  const progress = current === "roles" && view === "ranked" ? <ProgressPanel defaultOpen={progressOpen} circleName={filters.circle ?? null} circleIds={read.circleIds} asked={initialCircle ?? null} onCircle={(name) => setFilter("circle", name)} /> : null;
  /** The kanban's column a phone shows: the one picked, else the first with anybody in it. */
  const shownCol = phoneCol ?? columns.find((c) => c.cards.length)?.stage ?? COLUMNS[0];

  /*
   * DRAG A CARD TO ANY COLUMN (the lead, 11 Dec 2026: "I should be able to move them to any spot by dragging"). The drop
   * runs the same flows as the card's Move to menu (boardModel.ts `dropOf`): the next step's own act, or straight to the
   * decision done offline, or back to undo that move; anything else is refused and the board says why. A drop changes
   * the step, never the rank: inside a column the order stays people's votes.
   */
  const onDrop = (stage: TrackStage) => (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setOver(null);
    const chip = dragged.current;
    dragged.current = null;
    if (!chip) return;
    const d = dropOf(chip, stage, mayDecide);
    switch (d) {
      case "same":
        return;
      case "next":
        return void ask(chip, stage);
      case "offline":
        setMove(null);
        return setOffline({ chip, back: false });
      case "jump":
        setMove(null);
        return isMoveOnTarget(stage) ? setMoveOn({ chip, to: stage }) : undefined;
      case "back":
        setMove(null);
        return setOffline({ chip, back: true });
      default:
        return setLive(dropSaid(d, chip.firstName));
    }
  };
  const onDragOver = (stage: TrackStage) => (e: DragEvent<HTMLElement>) => {
    const chip = dragged.current;
    if (!chip) return;
    const d = dropOf(chip, stage, mayDecide);
    if (d === "same") return;
    // Every other column takes the drop, so a refusal is said, never silent.
    e.preventDefault();
    if (over !== stage) setOver(stage);
    setOverOk(d === "next" || d === "offline" || d === "back" || d === "jump");
  };

  return (
    <section ref={underHeader} className="gate-coming" data-gate-view="board" aria-labelledby="gate-board-title">
      <div className="gate-top">
        <BoardHead total={total} counts={counts} desk={isDeskTab(current)} stepsRead={!!read.steps} decidedRead={!!read.decided} onRetry={reread} nextSteps={viewDoor("next-steps", {}, onOpenView)} token={token} />
        <FirstUp people={firstUp} />
      </div>

      {/* THE TABS (the lead, 30 Nov 2026): each kind of proposal in its own tab, with its count. Roles is the first;
          Ventures holds the pitches for a future venture; Questions, Investors and Joining hold the forms people sent
          (InboundBoard.tsx). Roles' Ranked is its role sections; every other tab's Ranked is one list. */}
      <div className="gate-tabs" role="tablist" aria-label={t({ message: "Kinds of proposal", context: "admin gate board, the row of tabs" })}>
        {shownTabs.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={current === k} className="gate-tab" onClick={() => openTab(k)} data-gate-tab={k}>
            {tabWords[k]} <span className="gate-col-count" data-gate-tab-count={tabCount(k)}>{tabCount(k)}</span>
          </button>
        ))}
      </div>

      {openInbound && !isDeskTab(current) ? (
        <InboundBoard key={current} tab={current} cards={openInbound} votes={read.votes} mayMove={!!read.inbound?.mayMove} mayOpen={!!read.inbound?.mayOpen} onChanged={reread} token={token} />
      ) : (
      <>

      {read.votes === null ? (
        <p className="gate-note" role="alert" data-gate-votes-failed=""><Trans context="admin gate board, people's votes did not load">People's votes did not load, so the cards stand in the order they arrived.</Trans></p>
      ) : null}

      {/* WHO NEEDS YOU, THEN THE PEOPLE, THEN EVERYTHING ELSE (the coordinator, 23 Dec 2026): one row holds the two views and the
          one Filter button, and what is about the roles as a whole stands after the people. */}
      <BoardFilters filters={filters} setFilter={setFilter} clear={() => { setFilters(NO_FILTERS); setRole(null); setWaiting(null); }} stageWords={stageWords} circles={circleChoices} languages={languageChoices} askedPlace={askedPlace} shown={shown} total={tabWhole.total} roles={board.roles} role={role} setRole={setRole} waiting={waiting} setWaiting={setWaiting}>
        <div className="gate-board-views" role="group" aria-label={t({ message: "How the cards are shown", context: "admin gate board, the two views' group" })}>
          <button type="button" className="gate-retry" aria-pressed={view === "ranked"} onClick={() => setView("ranked")} data-gate-board-view="ranked">
            <Trans context="admin gate board, the view ranked by people's votes">Ranked by votes</Trans>
          </button>
          <button type="button" className="gate-retry" aria-pressed={view === "kanban"} onClick={() => setView("kanban")} data-gate-board-view="kanban">
            <Trans context="admin gate board, the kanban view: every card in its step's column">Kanban</Trans>
          </button>
        </div>
      </BoardFilters>
      {progressOpen ? progress : null}

      <p className="gate-live" role="status" aria-live="polite" data-gate-live="">{live}</p>

      {/* An opened role's page is about that role alone. */}
      {roleCard === undefined || roleCard === ALL_ROLE_CARDS ? <UnseenLines unseen={votes?.unseen} /> : null}

      {/* An empty tab says so (drawn in a browser, 30 Nov 2026: an empty Roles tab drew nothing under its filters). */}
      {whole.total === 0 ? (
        <p className="gate-note" data-gate-tab-empty=""><Trans context="admin gate inbound, a tab with nothing waiting">Nothing waits here now.</Trans></p>
      ) : null}

      {offline ? <OfflinePanel offline={offline} stageWords={stageWords} onConfirm={() => confirmOffline(offline)} onKeep={() => { setOffline(null); backTo(offline.chip); }} /> : null}
      {moveOn ? <MoveOnPanel moveOn={moveOn} stageWords={stageWords} onConfirm={() => confirmMoveOn(moveOn)} onKeep={() => { setMoveOn(null); backTo(moveOn.chip); }} /> : null}
      {pending ? <MovePanel move={pending} stageWords={stageWords} onConfirm={(says) => void confirm(says)} onKeep={() => { setMove(null); backTo(pending.chip); }} door={door} onMoveOn={mayDecide && isMoveOnTarget(pending.to) && !pending.chip.conversation ? () => { const to = pending.to as MoveOnTarget; setMove(null); setMoveOn({ chip: pending.chip, to }); } : undefined} /> : null}

      {view === "ranked" && current !== "roles" ? (
        // Every other tab's Ranked is one list in people's vote order (layout A).
        <ol className="gate-ranked" data-gate-ranked="" aria-label={t({ message: "Every card, ordered by people's votes", context: "admin gate board, the ranked list's name" })}>
          {ranked.map((c) => cardOf(c))}
        </ol>
      ) : view === "ranked" && roleCard === undefined ? (
        // The Roles tab's Ranked as ROLE CARDS (the lead, 8 Dec 2026): every role with proposals at once, each with how
        // many are proposing and how many wait on the reader; opening one shows its applicant cards (RoleCards.tsx).
        <RoleCardGrid roles={sections} hrefOf={roleCardHref} onOpen={openRoleCard} />
      ) : view === "ranked" && roleCard === ALL_ROLE_CARDS ? (
        // Every role's proposals at once, role by role (the tab before the role cards, the lead, 30 Nov 2026).
        <div className="gate-role-sections" data-gate-ranked="" data-gate-role-sections="" role="group" aria-label={t({ message: "Every card, ordered by people's votes", context: "admin gate board, the ranked list's name" })}>
          <a className="gate-retry gate-role-back" href={roleCardHref(undefined)} onClick={inPlace(() => openRoleCard(undefined))} data-gate-role-back="">
            <Trans context="admin gate board, from one role's proposals back to every role card">All roles</Trans>
          </a>
          {sections.map((sec) => {
            const id = `gate-role-${sec.role ?? "none"}`.replace(/[^a-zA-Z0-9-]/g, "-");
            const n = sec.count;
            const mine = sec.waitsOnYou;
            return (
              <section key={sec.role ?? ""} className="gate-band" data-gate-role-section={sec.role ?? ""} aria-labelledby={id}>
                <h4 id={id} className="gate-col-head">
                  <span>{sec.role ?? t({ message: "No role named", context: "admin gate board, the section of proposals that name no role" })}</span>{" "}
                  <span className="gate-small">
                    <span data-gate-role-count={n}>{t({ message: `${n} proposing`, context: "admin gate board, how many are proposing for this role" })}</span>
                    {mine ? <> · <span data-gate-role-yours={mine}>{t({ message: `${mine} waiting on you`, context: "admin gate board, how many of this role's proposals wait on the reader" })}</span></> : null}
                  </span>
                </h4>
                {sec.role && read.noCeiling.has(sec.role) ? <NoCeilingNote roleId={read.noCeiling.get(sec.role) as string} onSaved={reread} /> : null}
                <ol className="gate-ranked gate-ranked-two">{sec.cards.map((c) => cardOf(c, sec.role))}</ol>
              </section>
            );
          })}
        </div>
      ) : view === "ranked" ? (
        // One role card opened: its applicant cards, in people's vote order for that role (the lead, 30 Nov 2026).
        (() => {
          const sec = sections.find((x) => x.role === roleCard) ?? null;
          return (
            <div className="gate-role-sections" data-gate-ranked="" data-gate-role-sections="" role="group" aria-label={t({ message: "Every card, ordered by people's votes", context: "admin gate board, the ranked list's name" })}>
              <RoleOpened role={roleCard ?? null} facts={sec} backHref={roleCardHref(undefined)} onBack={() => openRoleCard(undefined)}>
                {roleCard && read.noCeiling.has(roleCard) ? <NoCeilingNote roleId={read.noCeiling.get(roleCard) as string} onSaved={reread} /> : null}
                {sec ? <ol className="gate-ranked gate-ranked-two">{sec.cards.map((c) => cardOf(c, sec.role, true))}</ol> : null}
              </RoleOpened>
            </div>
          );
        })()
      ) : (
        <>
        {/* ONE COLUMN AT A TIME ON A PHONE (the lead, 30 Nov 2026): the steps as chips, each with its number; the chosen
            step's column is the one drawn there. On a wider screen the chips are hidden and every column stands (gate.css). */}
        <div className="gate-tabs gate-step-chips" role="group" aria-label={t({ message: "Which step to show", context: "admin gate board, the step chips that switch the kanban's column on a phone" })} data-gate-step-chips="">
          {columns.map(({ stage, cards }) => (
            <button key={stage} type="button" className="gate-tab" aria-pressed={shownCol === stage} onClick={() => setPhoneCol(stage)} data-gate-step-chip={stage}>
              {stageWords[stage]} <span className="gate-col-count">{cards.length}</span>
            </button>
          ))}
        </div>
        <div className="gate-board-wrap">
        <ol className="gate-board gate-kanban" data-gate-board="">
          {columns.map(({ stage, cards }) => {
            const n = cards.length;
            const name = stageWords[stage];
            return (
              <li key={stage} className="gate-col" data-gate-col={stage} data-empty={n ? undefined : ""} data-phone-shown={shownCol === stage ? "" : undefined} data-over={over === stage ? (overOk ? "" : "no") : undefined} onDragOver={onDragOver(stage)} onDragLeave={() => over === stage && setOver(null)} onDrop={onDrop(stage)} aria-labelledby={`gate-col-${stage}`}>
                <h4 id={`gate-col-${stage}`} className="gate-col-head">
                  <span>{name}</span> <span className="gate-col-count" data-gate-col-count={n}>{n}</span>
                </h4>
                <ul className="gate-cards">
                  {cards.map((c) => (
                    <Card key={c.ref} {...cardProps(c)} compact drag={{ may: draggableCard(c, mayDecide), onStart: () => (dragged.current = c), onEnd: () => { dragged.current = null; setOver(null); } }} />
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
        </div>

        {read.membersOk ? (
          memberCards.length ? (
            <section className="gate-band" data-gate-board-members="" aria-labelledby="gate-board-members">
              <h4 id="gate-board-members" className="gate-col-head">
                <span><Trans context="admin gate board, members applying for a role">Members proposing for a role</Trans></span>{" "}
                <span className="gate-col-count" data-gate-col-count={memberCards.length}>{memberCards.length}</span>
              </h4>
              <ul className="gate-cards">
                {memberCards.map((m) => (
                  <MemberCard key={m.ref} chip={m} door={door(m)} votes={votesOf(m.ref)} />
                ))}
              </ul>
            </section>
          ) : null
        ) : null}
        </>
      )}

      {/* The roles' measures, the desk's link tools, and its one run that writes recordings down (LinksPanel.tsx, CardVoice.tsx). */}
      {current === "roles" && view === "ranked" ? (
        <div className="gate-board-views">
          {progressOpen ? null : progress}
          {read.tools.links ? <LinksPanel links={read.tools.links} token={token} onChanged={reread} /> : null}
        </div>
      ) : null}
      {current === "roles" && waitingVoice > 0 ? <TranscribeWaiting waiting={waitingVoice} token={token} onChanged={reread} /> : null}

      {/* DECIDED, at the foot (the lead, 11 Dec 2026): stamped cards, Remove (archive) and the Archived filter. */}
      <DecidedSection cards={decidedHere} mayRemove={!!read.decided?.mayRemove} onChanged={reread} door={(ref) => door({ ref })} />

      {read.membersOk ? null : (
        <div className="gate-note" role="alert" data-gate-members-failed="">
          <p><Trans context="admin gate board, members did not load">Proposals from members did not load, so the total leaves them out.</Trans></p>
          <button type="button" className="gate-retry" onClick={reread}><Trans context="admin gate board, retry">Try again</Trans></button>
        </div>
      )}
      </>
      )}
    </section>
  );
}
