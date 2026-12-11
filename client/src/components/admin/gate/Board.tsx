/**
 * THE GATE'S BOARD (Rye, 29 Nov 2026: "Also show a total number of applicants and their progress (where' they're at in
 * the process) and an easy way to move applicants (a kanban board for all the applicants) into the gate.").
 *
 * Every application as a card in the column of its step, in the process's own order, each column in the order its cards
 * arrived; the total in the heading and each column's number on its header (boardModel.ts, the one place an applicant
 * is counted). A filter by role, since one board holds every role's applicants.
 *
 * WHAT IT READS is what Coming in reads, and nothing else: the desk (`GET /api/admin/open-proposals`), what waits on this
 * reader (`GET /api/governance/waiting-on-me`) and the members' applications (`GET /api/governance/role-applications`).
 * The desk refuses an agent account (server/lib/applicantDoorGuard.ts) and anyone it does not let read the whole list, so
 * they see no card and no total here.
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
import { useCallback, useEffect, useRef, useState, type DragEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { TRACK, type PrimaryAction, type TrackStage } from "@shared/applicantOnboarding";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { viewAddress } from "@/components/admin/gardenMount/placeKit";
import { gardenRead, readyData } from "@/components/admin/gardenMount/gardenRead";
import { KitTells } from "@/components/kit/KitAct";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";
import { gameFetch, useGameConfig } from "@/lib/gameApi";
import { bestRoleOf, boardOf, circleIdsOf, draggableCard, dropOf, mayDropOn, nextStage, noCeilingOf, roleIdIn, roleSectionsOf, tabOf, voteRolesOf, type DeskTab } from "./boardModel";
import ProgressPanel from "./ProgressPanel";
import LinksPanel from "./LinksPanel";
import { CardVoice, TranscribeWaiting } from "./CardVoice";
import { deskToolsOf, waitingRecordings, type DeskTools } from "./deskTools";
import NoCeilingNote from "@/components/roleEdit/NoCeilingNote";
import { inboundTabOf, type InboundCard, type InboundRead as InboundBody, type InboundTab } from "@shared/gateInbound";
import InboundBoard from "./InboundBoard";
import ApplicantsDownload from "./ApplicantsDownload";

/*
 * The Questions, Joining and Investors tabs (InboundBoard.tsx) ride in the Gate's own chunk, which the garden already
 * fetches only when the Gate opens. A lazy import of their own would split that chunk and leave the Gate's panel with no
 * facade, so /admin with the garden's dial off would reach garden code (scripts/lib/distSplit.mjs, gardenOnDialOffLoad).
 */
/** The board's tabs, in the lead's order (30 Nov 2026). Investors stands only for an admin or a founder. */
const BOARD_TABS = ["roles", "ventures", "questions", "investors", "joining"] as const;
type BoardTab = (typeof BOARD_TABS)[number];
const isDeskTab = (t: BoardTab): t is DeskTab => t === "roles" || t === "ventures";
type InboundRead = { tabs: Partial<Record<InboundTab, InboundCard[]>>; mayMove: boolean; mayOpen: boolean };
import { KitFace } from "@/components/kit/KitPieces";
import { arrivedOn, byArrival, comingInOf, memberYoursOf, whoOnCard, yoursOf, type AnyChip, type Chip, type ComingIn, type DeskApplication, type DeskMember, type MemberChip } from "./comingInModel";
import { rankedByVotes, waitsOnMeLonger, type GateCardsRead } from "@shared/gateCards";
import { filtersOn, keepsCard, LOCATION_CHOICES, NO_FILTERS, WOULD_LIVE_CHOICES, type GateCardFacts, type GateFilters } from "@shared/gateFilters";
import CardVotes from "./CardVotes";
import ComingInPage from "./ComingIn";
import BoardFilters from "./BoardFilters";
import CardFace, { type CardFaceFacts } from "./CardFace";
import CardNote from "./CardNote";
import { useApplicantPhoto, type ServedFaces } from "@/components/openProposal/ApplicantFaces";
import CardTimeline from "./CardTimeline";
import WriteLetter from "./WriteLetter";
import { openFromBlank } from "./cardDoor";
import { TAB_NAMES, TAB_NAMES_CHOSEN } from "./tabNames";
import { readLetterAnswer, readMailReadiness, type MailReadiness } from "@shared/letterAnswer";
import { actForPrimary, letterLine, mayPress, toldFor, type ActFacts, type ActPower, type GateAct } from "./gateActs";
import { ALL_ROLE_CARDS, RoleCardGrid, RoleOpened, roleCardOf, withRoleCard } from "./RoleCards";
import CardPortrait from "./CardPortrait";
import CardBanner from "./CardBanner";
import CompactCard from "./CompactCard";
import DecidedSection from "./DecidedSection";
import { countLineOf, type DecidedCard, type DecidedRead, type LatestStep } from "@shared/gateBoard";
import { OFFLINE_TARGETS } from "@shared/applicantOnboarding";
import { holdUndo } from "@/components/admin/adminUndo";

/** Where an offline move goes: straight to the decision (shared/applicantOnboarding.ts `OFFLINE_TARGETS`). */
const OFFLINE_TO = OFFLINE_TARGETS[0];
/** The stages an offline move from `stage` marks done: this one and every one before the decision. PURE. */
export const offlineSkipsOf = (stage: TrackStage): TrackStage[] => TRACK.filter((k, i) => k !== "received" && i >= TRACK.indexOf(stage) && i < TRACK.indexOf(OFFLINE_TO));

/** An offline move in hand (the lead, 11 Dec 2026): to the decision, or back from it, waiting on its one confirm. */
type Offline = { chip: Chip; back: boolean };

/** `votes` is people's votes on the cards (server/routes/gateCards.ts), or null when that read failed: the board still works, unranked. */
/** `decided` is the decided proposals with their stamps (shared/gateBoard.ts), or null when that read failed: the board still works, without its Decided section. */
type Read = { phase: "loading" } | { phase: "failed" } | { phase: "refused" } | { phase: "ready"; model: ComingIn; membersOk: boolean; votes: GateCardsRead | null; desk: ReadonlyMap<string, DeskFacts>; inbound: InboundRead | null; noCeiling: ReadonlyMap<string, string>; circleIds: ReadonlyMap<string, string>; tools: DeskTools; decided: DecidedRead | null };

/** What the desk says of one proposal for the filters (shared/gateFilters.ts). Anything it does not say stays null. */
type DeskFacts = Omit<GateCardFacts, "stage" | "arrived" | "votedByMe" | "comments"> & { place: string; faces: ServedFaces | null };
const oneOf = <T extends string>(choices: readonly T[], v: unknown): T | null => (typeof v === "string" && (choices as readonly string[]).includes(v) ? (v as T) : null);
function deskFactsOf(rows: readonly unknown[]): Map<string, DeskFacts> {
  const out = new Map<string, DeskFacts>();
  for (const r of rows) {
    const row = (r ?? {}) as Record<string, any>;
    if (typeof row.id !== "string") continue;
    const roles = Array.isArray(row.roles) ? (row.roles as Array<Record<string, unknown>>) : [];
    out.set(row.id, {
      circles: roles.map((x) => x?.circle).filter((c): c is string => typeof c === "string" && !!c),
      hasVoice: typeof row.hasVoice === "boolean" ? row.hasVoice : null,
      language: typeof row.language === "string" ? row.language : null,
      referencesGiven: typeof row.referencesGiven === "boolean" ? row.referencesGiven : null,
      booked: typeof row.booked === "boolean" ? row.booked : null,
      location: oneOf(LOCATION_CHOICES, row.location?.choice),
      place: typeof row.location?.place === "string" ? row.location.place : "",
      experienceYears: typeof row.experienceYears === "number" ? row.experienceYears : null,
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

/** A move in hand: being checked, waiting on its one confirm, sending, or not a press from the board (and why). */
type Move =
  | { chip: Chip; to: TrackStage; phase: "checking" }
  | { chip: Chip; to: TrackStage; phase: "confirm"; act: GateAct; facts: ActFacts; mail: MailReadiness }
  | { chip: Chip; to: TrackStage; phase: "sending"; act: GateAct; facts: ActFacts; mail: MailReadiness }
  | { chip: Chip; to: TrackStage; phase: "not-here"; why: "not-yours" | "not-a-press" | "failed"; who: string; next: string };

const list = (names: readonly string[]): string => new Intl.ListFormat(undefined, { style: "long", type: "conjunction" }).format(names);

/** This browser has read the board's explanation once: it opens folded from then on. A per-viewer convenience only. */
const EXPLAINED_KEY = "gate-board-explained";
function readExplained(): boolean {
  try {
    return window.localStorage.getItem(EXPLAINED_KEY) === "1";
  } catch {
    return false;
  }
}

/** A phone (under 640 px) when the board opens: its explanation starts folded there, so the filters are not 250 px down. */
const PHONE_QUERY = "(max-width: 639px)";
function onPhone(): boolean {
  try {
    return typeof window.matchMedia === "function" && window.matchMedia(PHONE_QUERY).matches;
  } catch {
    return false;
  }
}

async function readJson(path: string): Promise<any | null> {
  try {
    const res = await gameFetch(path, { method: "GET", cache: "no-store" });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/** The route an act runs, for this application, as the path's own button sends it (Walkthrough.tsx, OpenProposal.tsx). */
export function actRequest(act: GateAct, ref: string): { path: string; body: Record<string, unknown> } {
  const path = act.route.replace(/^POST\s+/, "").replace(":ref", encodeURIComponent(ref)).replace(":id", encodeURIComponent(ref));
  // The path's shortlist button sends its answer; "yes" is the move forward ("Not shortlisted" stays on the path).
  return { path, body: act.key === "shortlist" ? { answer: "yes" } : {} };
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
  const [offline, setOffline] = useState<Offline | null>(null);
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
    window.scrollTo?.({ top: 0 });
  };
  /** The open tab (the lead, 30 Nov 2026). Each tab opens on Ranked with every filter off. */
  // A link to the forms desk for a kind the board holds (`?tab=submissions&type=contact`, gate/place.ts `serves`) opens
  // the board on that kind's tab.
  const [tab, setTab] = useState<BoardTab>(() => (initialType ? inboundTabOf(initialType) : null) ?? "roles");
  /** On a phone, the one Kanban column shown (the lead, 30 Nov 2026); the step chips switch it. Wider screens show every column. */
  const [phoneCol, setPhoneCol] = useState<TrackStage>(TRACK[0]);
  const [explained, setExplained] = useState<boolean>(() => readExplained());
  /** Read once as the board opens: a phone folds the explanation even on a first visit (admin phone pass, 7 Dec 2026). */
  const [phoneFirst] = useState<boolean>(() => onPhone());
  const markExplained = () => {
    setExplained(true);
    try {
      window.localStorage.setItem(EXPLAINED_KEY, "1");
    } catch {
      /* A browser with no storage opens the explanation each time, which is harmless. */
    }
  };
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
  const confirmRef = useRef<HTMLButtonElement>(null);
  const words = {
    theApplicant: t({ message: "the applicant", context: "admin gate board, the applicant when their name is not known" }),
    aRole: t({ message: "a role", context: "admin gate board, a role not named" }),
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
    const [desk, mine, members, votes, inbound, decided] = await Promise.all([
      gardenRead(`${API_BASE}/admin/open-proposals`, h, (b) => {
        noCeiling = noCeilingOf(b);
        // The desk's link and voice tools, from the same answer (deskTools.ts).
        tools = deskToolsOf(b);
        return listOf("proposals")(b);
      }),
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
    setRead({
      phase: "ready",
      membersOk,
      votes: votes.phase === "ready" ? (votes.data as GateCardsRead) : null,
      model: comingInOf((readyData(desk) ?? []) as DeskApplication[], yoursOf(mineBody), membersOk ? (members.data as DeskMember[]) : [], memberYoursOf(mineBody), null),
      desk: deskFactsOf((readyData(desk) ?? []) as unknown[]),
      inbound: inbound.phase === "ready" ? (inbound.data as InboundRead) : null,
      noCeiling,
      tools,
      circleIds: circleIdsOf((readyData(desk) ?? []) as unknown[]),
      decided: decided.phase === "ready" ? (decided.data as DecidedRead) : null,
    });
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (move?.phase === "confirm") confirmRef.current?.focus();
  }, [move?.phase]);

  /** A move asked for: read the application's walkthrough, as the path's Next act panel does, and say what it would do. */
  const ask = useCallback(
    async (chip: Chip, to: TrackStage) => {
      if (!mayDropOn(chip, to)) return;
      setLive("");
      setMove({ chip, to, phase: "checking" });
      const [wt, pr] = await Promise.all([readJson(`/api/governance/applications/${encodeURIComponent(chip.ref)}/walkthrough`), readJson(`/api/governance/open-proposals/${encodeURIComponent(chip.ref)}`)]);
      const track = wt?.walkthrough?.track;
      if (!track) return setMove({ chip, to, phase: "not-here", why: "failed", who: "", next: "" });
      const p = pr?.proposal;
      const names = Array.isArray(p?.roles) ? (p.roles as Array<{ name?: string | null }>).map((r) => r?.name).filter((n): n is string => !!n) : [];
      const rn = wt.walkthrough.roleNames ?? {};
      const facts: ActFacts = {
        village,
        first: (typeof p?.proposer === "string" && p.proposer.trim()) || chip.firstName || wr.current.theApplicant,
        roles: names.length ? list(names) : chip.roles.length ? list(chip.roles) : wr.current.aRole,
        circle: rn.anchorCircle ?? null,
        finalCallRole: rn.finalCall ?? null,
      };
      const you = wt.walkthrough.you ?? {};
      const flags: Partial<Record<ActPower, boolean>> = {
        mayFirstReply: you.mayFirstReply,
        mayShortlist: you.mayShortlist,
        mayAskReferences: you.mayAskReferences,
        mayAddFinal: you.mayAddFinal,
        maySendToCircle: you.maySendToCircle,
        mayAdopt: p?.you?.mayAdopt,
        mayDecline: p?.you?.mayDecline,
        mayReview: p?.you?.mayReview,
      };
      const act = actForPrimary(track.primary as PrimaryAction);
      if (!movableAct(act)) return setMove({ chip, to, phase: "not-here", why: "not-a-press", who: String(track.who ?? ""), next: String(track.next ?? "") });
      if (!mayPress(act, flags)) return setMove({ chip, to, phase: "not-here", why: "not-yours", who: String(track.who ?? ""), next: String(track.next ?? "") });
      setMove({ chip, to, phase: "confirm", act, facts, mail: readMailReadiness(wt.mail) });
    },
    [village],
  );

  /** The one press that sends: the act's own route, as the person, then the board reads again. */
  const confirm = useCallback(async () => {
    if (!move || move.phase !== "confirm") return;
    const { chip, to, act, facts, mail } = move;
    setMove({ chip, to, phase: "sending", act, facts, mail });
    const { path, body } = actRequest(act, chip.ref);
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
    setLive(
      ok && act.letterAt
        ? t({ message: `Done. ${first} is shortlisted. ${letter}`, context: "admin gate board, said after a shortlist from the board, then what became of the letter (the server's answer)" })
        : ok
        ? t({ message: `Done. ${letter}`, context: "admin gate board, said after a move, then what became of the letter (the server's answer)" })
        : t({ message: `That did not go through, and nothing was sent to ${first}. Try again, or open the proposal.`, context: "admin gate board, a move that failed" }),
    );
    await load();
  }, [move, load, t]);

  /*
   * MOVE ON, DONE OFFLINE (the lead, 11 Dec 2026), or back: the one press waits ten seconds for Undo (adminUndo.ts), then
   * runs the proposal's own route. Nothing is sent to the applicant either way; the route says so and the line repeats it.
   */
  const confirmOffline = (o: Offline) => {
    setOffline(null);
    setLive("");
    const first = o.chip.firstName;
    const toWord = stageWords[OFFLINE_TO];
    holdUndo(
      o.back
        ? t({ message: `Moving ${first} back.`, context: "admin gate board, the undo line while moving an application back from an offline move" })
        : t({ message: `Moving ${first} to ${toWord}, done offline.`, context: "admin gate board, the undo line while an offline move waits" }),
      () => {
        void (async () => {
          let ok = false;
          try {
            const res = await gameFetch(`/api/governance/open-proposals/${encodeURIComponent(o.chip.ref)}/move-offline${o.back ? "/undo" : ""}`, { method: "POST", cache: "no-store", body: JSON.stringify(o.back ? {} : { to: OFFLINE_TO }) });
            ok = res.ok;
          } catch {
            ok = false;
          }
          setLive(
            ok
              ? o.back
                ? t({ message: `${first} is back where they stood. Nothing was sent.`, context: "admin gate board, said after an offline move was undone" })
                : t({ message: `${first} is at ${toWord}. The steps before are marked done offline, and nothing was sent. Accept or decline on their page.`, context: "admin gate board, said after an offline move" })
              : t({ message: `That did not go through, and nothing was sent to ${first}.`, context: "admin gate board, an offline move that failed" }),
          );
          await load();
        })();
      },
      `gate-offline:${o.chip.ref}`,
    );
  };

  const door = (c: AnyChip) => ({
    href: viewAddress("gate", "application", { id: c.ref }),
    onClick: (e: MouseEvent<HTMLAnchorElement>) => {
      if (!onOpenView || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      onOpenView("application", { id: c.ref });
    },
  });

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
          <button type="button" className="gate-retry" onClick={() => void load()}><Trans context="admin gate board, retry">Try again</Trans></button>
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
    const d = read.desk.get(c.ref);
    const served = read.votes?.cards[c.ref];
    return {
      circles: d?.circles ?? [], hasVoice: d?.hasVoice ?? null, language: d?.language ?? null, referencesGiven: d?.referencesGiven ?? null, booked: d?.booked ?? null,
      location: d?.location ?? null, experienceYears: d?.experienceYears ?? null, wouldLive: d?.wouldLive ?? null,
      stage: c.kind === "outside" ? c.stage : null, arrived: c.arrived, votedByMe: !!served && served.mine !== "none", comments: served?.comments ?? 0,
    };
  };
  const on = filtersOn(filters);
  const filtering = waiting !== null || on > 0;
  const keep = (c: Chip | MemberChip) => (waiting === null || waitsOnMeLonger(c, stamped[c.ref], waiting, nowMs)) && (on === 0 || keepsCard(factsOf(c), filters, nowMs));
  const board = !filtering ? whole : { ...whole, columns: whole.columns.map((col) => ({ ...col, cards: col.cards.filter(keep) })), members: whole.members.filter(keep) };
  const shown = waiting === null ? null : board.columns.reduce((n, col) => n + col.cards.length, 0) + board.members.length;
  const filteredShown = on === 0 ? null : board.columns.reduce((n, col) => n + col.cards.length, 0) + board.members.length;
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
  const offlineOf = (c: Chip) => ({
    offlineTo: mayDecide && !c.conversation && TRACK.indexOf(c.stage) < TRACK.indexOf(OFFLINE_TO) ? OFFLINE_TO : null,
    mayBack: mayDecide && c.jumped,
    onOffline: (back: boolean) => { setMove(null); setOffline({ chip: c, back }); },
  });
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
  const votesOf = (ref: string) => ({ served: votes?.cards[ref], totals: !!votes?.totals, onVoted: () => void load(), calendarFlagged: !!votes?.calendarFlags?.[ref]?.length });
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
  const portraitOf = (c: Chip | MemberChip, inRole: string | null | undefined) => {
    const at = inRole ? c.roles.indexOf(inRole) : -1;
    const roleId = at >= 0 ? (c.roleIds[at] ?? null) : (c.roleIds[0] ?? null);
    return <CardPortrait roleId={roleId} photo={c.kind === "outside" ? (read.desk.get(c.ref)?.faces?.photo ?? null) : null} headers={authHeaders(token)} />;
  };
  // `inRole`: the role section the card stands in, whose heading already names it, so the card leaves it out.
  // The neutral AI note (shared/applicantNote.ts), where the desk says it is on for this reader: an outside proposal's,
  // for the role whose section it stands in, else its first role.
  const noteOn = (c: Chip, inRole?: string | null) => {
    if (!read.tools.aiNote || !c.ref.startsWith("op-") || !c.roleIds.length) return null;
    const at = inRole ? c.roles.indexOf(inRole) : -1;
    return <CardNote cardRef={c.ref} roleId={c.roleIds[at >= 0 ? at : 0]} />;
  };
  const cardOf = (c: Chip | MemberChip, inRole?: string | null, portrait = false) =>
    c.kind === "outside" ? (
      <Card key={c.ref} chip={c} stageWords={stageWords} door={door(c)} onAsk={ask} onDragStart={() => undefined} onDragEnd={() => undefined} votes={votesOf(c.ref)} face={faceOf(c.ref)} voice={voiceOf(c)} note={noteOn(c, inRole)} still inRole={inRole} portrait={portrait ? portraitOf(c, inRole) : null} latest={latestOf(c.ref)} nowMs={nowMs} {...offlineOf(c)} />
    ) : (
      <MemberCard key={c.ref} chip={c} door={door(c)} votes={votesOf(c.ref)} inRole={inRole} portrait={portrait ? portraitOf(c, inRole) : null} />
    );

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
    const first = chip.firstName;
    const decisionWord = stageWords.agreement;
    switch (dropOf(chip, stage, mayDecide)) {
      case "same":
        return;
      case "next":
        return void ask(chip, stage);
      case "offline":
        setMove(null);
        return setOffline({ chip, back: false });
      case "back":
        setMove(null);
        return setOffline({ chip, back: true });
      case "no-power":
        return setLive(t({ message: "Only the people who accept or decline proposals move cards by dragging. The card's Move to menu shows what you may do.", context: "admin gate board, a drop refused: this reader may not decide" }));
      case "no-middle":
        return setLive(t({ message: `${first} moves one step at a time, or straight to ${decisionWord} when the steps before were done offline. The steps between start with their own act.`, context: "admin gate board, a drop on a later column that is neither the next step nor the decision" }));
      case "no-back":
        return setLive(t({ message: "A card moves back only to undo an offline move, onto the column it came from.", context: "admin gate board, a drop on an earlier column refused" }));
      case "no-start":
        return setLive(t({ message: `Accepting ${first} is its own press on their page, and its letter goes from there.`, context: "admin gate board, a drop on Start refused" }));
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
    setOverOk(d === "next" || d === "offline" || d === "back");
  };

  return (
    <section className="gate-coming" data-gate-view="board" aria-labelledby="gate-board-title">
      <div>
        <h3 id="gate-board-title" className="gate-title">
          <Trans context="admin gate board, the title">Everyone proposing</Trans>{" "}
          <span className="gate-total" data-gate-total={total}>{t({ message: `${total} in all`, context: "admin gate board, the total of applicants beside the title" })}</span>
        </h3>
        {isDeskTab(current) ? (
          <p className="gate-count-line" data-gate-count-line="">
            <span data-gate-count-review={counts.review}>{t({ message: `${counts.review} in review`, context: "admin gate board, the count line: cards still in review" })}</span>
            {" · "}
            <span data-gate-count-yours={counts.yours}>{t({ message: `${counts.yours} your move`, context: "admin gate board, the count line: cards whose next act is the reader's" })}</span>
            {read.decided ? (
              <>
                {" · "}
                <span data-gate-count-decided={counts.decided}>{t({ message: `${counts.decided} decided`, context: "admin gate board, the count line: decided cards still on the board" })}</span>
              </>
            ) : null}
          </p>
        ) : null}
        {/* The board's explanation folds away after its first read (the lead, 30 Nov 2026): open the first time, then
            folded under its summary; the choice is this browser's alone, and a page with no storage simply opens it.
            On a phone it starts folded every time, so the tabs and filters come first. */}
        <details className="gate-explain" open={!explained && !phoneFirst} onToggle={(e) => { if (!(e.currentTarget as HTMLDetailsElement).open) markExplained(); }} data-gate-explain="">
          <summary className="gate-open"><Trans context="admin gate board, the folded explanation's summary">How the board works</Trans></summary>
        <p className="gate-lede"><Trans context="admin gate board, the lede: the order is people's votes, and no software scores anyone">Cards are ordered by people's votes: anyone who sees them can vote a card up or down, so the team knows which to look at first. A vote only sorts; it moves nobody and sends nothing. Cards with the same votes stand in the order they arrived. No software scores, ranks or votes on anyone.</Trans></p>
        <p className="gate-lede"><Trans context="admin gate board, the second lede: how to move a card, with the offline move">The kanban shows every card in the column of its step. Drag a card to the next step, or straight to Agreement when the steps before were done offline, or use its Move to menu. Every move asks once before anything happens, and dragging never changes a card's place in the votes' order.</Trans></p>
        </details>
        <ApplicantsDownload token={token} />
      </div>

      {/* OPEN THE NEXT (the lead, 30 Nov 2026): the proposal that has waited longest on this reader, one press away.
          The same pick as Coming in's card (comingInModel.ts `yourTurn`); it orders nothing on the board. */}
      {read.model.yourTurn && read.model.yourTurn.kind !== "waiting" ? (
        <p className="gate-card-line" data-gate-open-next={read.model.yourTurn.ref}>
          <a className="gate-open" {...door(read.model.yourTurn)}>
            {t({ message: `Open the next: ${read.model.yourTurn.firstName}'s proposal, waiting longest on you`, context: "admin gate board, open the oldest proposal waiting on this reader" })}
          </a>
        </p>
      ) : null}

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
        <InboundBoard key={current} tab={current} cards={openInbound} votes={read.votes} mayMove={!!read.inbound?.mayMove} mayOpen={!!read.inbound?.mayOpen} onChanged={() => void load()} token={token} />
      ) : (
      <>

      <div className="gate-board-views" role="group" aria-label={t({ message: "How the cards are shown", context: "admin gate board, the two views' group" })}>
        <button type="button" className="gate-retry" aria-pressed={view === "ranked"} onClick={() => setView("ranked")} data-gate-board-view="ranked">
          <Trans context="admin gate board, the view ranked by people's votes">Ranked by votes</Trans>
        </button>
        <button type="button" className="gate-retry" aria-pressed={view === "kanban"} onClick={() => setView("kanban")} data-gate-board-view="kanban">
          <Trans context="admin gate board, the kanban view: every card in its step's column">Kanban</Trans>
        </button>
      </div>
      {read.votes === null ? (
        <p className="gate-note" role="alert" data-gate-votes-failed=""><Trans context="admin gate board, people's votes did not load">People's votes did not load, so the cards stand in the order they arrived.</Trans></p>
      ) : null}

      {current === "roles" ? (
        <ProgressPanel
          defaultOpen={progressOpen}
          circleName={filters.circle ?? null}
          // The Circle filter's circle, by id; else the circle the address named, when no proposal stands in it yet.
          circleId={filters.circle ? (read.circleIds.get(filters.circle) ?? null) : (initialCircle ?? null)}
        />
      ) : null}
      {/* The desk's link tools and its one run that writes recordings down (LinksPanel.tsx, CardVoice.tsx). */}
      {current === "roles" && read.tools.links ? <LinksPanel links={read.tools.links} token={token} onChanged={() => void load()} /> : null}
      {current === "roles" && waitingVoice > 0 ? <TranscribeWaiting waiting={waitingVoice} token={token} onChanged={() => void load()} /> : null}
      <BoardFilters filters={filters} setFilter={setFilter} clear={() => setFilters(NO_FILTERS)} stageWords={stageWords} circles={circleChoices} languages={languageChoices} askedPlace={askedPlace} shown={filteredShown} total={total} roles={board.roles} role={role} setRole={setRole} waiting={waiting} setWaiting={setWaiting} />
      {shown !== null ? (
        <p className="gate-note" data-gate-waiting-shown={shown}>
          {t({ message: `${shown} of ${total} wait on you for more than ${waiting} days since their last step. The order is still people's votes.`, context: "admin gate board, said while the waiting filter is on" })}
        </p>
      ) : null}


      <p className="gate-live" role="status" aria-live="polite" data-gate-live="">{live}</p>

      {/* An empty tab says so (drawn in a browser, 30 Nov 2026: an empty Roles tab drew nothing under its filters). */}
      {whole.total === 0 ? (
        <p className="gate-note" data-gate-tab-empty=""><Trans context="admin gate inbound, a tab with nothing waiting">Nothing waits here now.</Trans></p>
      ) : null}

      {offline ? <OfflinePanel offline={offline} stageWords={stageWords} onConfirm={() => confirmOffline(offline)} onKeep={() => setOffline(null)} /> : null}
      {pending ? <MovePanel move={pending} stageWords={stageWords} confirmRef={confirmRef} onConfirm={() => void confirm()} onKeep={() => setMove(null)} door={door} /> : null}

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
          <a className="gate-retry gate-role-back" href={roleCardHref(undefined)} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); openRoleCard(undefined); }} data-gate-role-back="">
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
                    {mine ? <> · <span data-gate-role-yours={mine}>{t({ message: `${mine} wait on you`, context: "admin gate board, how many of this role's proposals wait on the reader" })}</span></> : null}
                  </span>
                </h4>
                {sec.role && read.noCeiling.has(sec.role) ? <NoCeilingNote roleId={read.noCeiling.get(sec.role) as string} onSaved={() => void load()} /> : null}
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
                {roleCard && read.noCeiling.has(roleCard) ? <NoCeilingNote roleId={read.noCeiling.get(roleCard) as string} onSaved={() => void load()} /> : null}
                {sec ? <ol className="gate-ranked gate-ranked-two">{sec.cards.map((c) => cardOf(c, sec.role, true))}</ol> : null}
              </RoleOpened>
            </div>
          );
        })()
      ) : (
        <>
        {/* ONE COLUMN AT A TIME ON A PHONE (the lead, 30 Nov 2026): the steps as chips, each with its number; the chosen
            step's column is the one drawn there. On a wider screen the chips are hidden and every column stands (gate.css). */}
        <div className="gate-step-chips" role="group" aria-label={t({ message: "Which step to show", context: "admin gate board, the step chips that switch the kanban's column on a phone" })} data-gate-step-chips="">
          {columns.map(({ stage, cards }) => (
            <button key={stage} type="button" className="gate-tab" aria-pressed={phoneCol === stage} onClick={() => setPhoneCol(stage)} data-gate-step-chip={stage}>
              {stageWords[stage]} <span className="gate-col-count">{cards.length}</span>
            </button>
          ))}
        </div>
        <ol className="gate-board" data-gate-board="">
          {columns.map(({ stage, cards }) => {
            const n = cards.length;
            const name = stageWords[stage];
            return (
              <li key={stage} className="gate-col" data-gate-col={stage} data-phone-shown={phoneCol === stage ? "" : undefined} data-over={over === stage ? (overOk ? "" : "no") : undefined} onDragOver={onDragOver(stage)} onDragLeave={() => over === stage && setOver(null)} onDrop={onDrop(stage)} aria-labelledby={`gate-col-${stage}`}>
                <h4 id={`gate-col-${stage}`} className="gate-col-head">
                  <span>{name}</span> <span className="gate-col-count" data-gate-col-count={n}>{n}</span>
                </h4>
                <ul className="gate-cards">
                  {cards.map((c) => (
                    <Card key={c.ref} chip={c} stageWords={stageWords} door={door(c)} onAsk={ask} onDragStart={() => (dragged.current = c)} onDragEnd={() => { dragged.current = null; setOver(null); }} votes={votesOf(c.ref)} face={faceOf(c.ref)} voice={voiceOf(c)} note={noteOn(c)} latest={latestOf(c.ref)} nowMs={nowMs} {...offlineOf(c)} compact dragOK={draggableCard(c, mayDecide)} />
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>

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

      {/* DECIDED, at the foot (the lead, 11 Dec 2026): stamped cards, Remove (archive) and the Archived filter. */}
      <DecidedSection cards={decidedHere} mayRemove={!!read.decided?.mayRemove} onChanged={() => void load()} door={(ref) => door({ ref } as AnyChip)} />

      {read.membersOk ? null : (
        <div className="gate-note" role="alert" data-gate-members-failed="">
          <p><Trans context="admin gate board, members did not load">Proposals from members did not load, so the total leaves them out.</Trans></p>
          <button type="button" className="gate-retry" onClick={() => void load()}><Trans context="admin gate board, retry">Try again</Trans></button>
        </div>
      )}
      </>
      )}
    </section>
  );
}

/** The application's own decide panel: its page, at the panel that holds the decision (one press from the story). */
const decideDoor = (door: { href: string }) => ({ href: `${door.href}#op-decide-panel`, onClick: () => undefined });

/** What a card needs for its votes: this reader's served row, whether totals are theirs, and a reread after a vote. */
type VotesProps = { served: GateCardsRead["cards"][string] | undefined; totals: boolean; onVoted: () => void; /** A booking from the calendar was flagged (shared/calendarBooking.ts). */ calendarFlagged?: boolean };

/** A card's roles line: every role it names, less the one whose section it stands in (that heading already says it). */
function RolesLine({ roles, inRole }: { roles: readonly string[]; inRole?: string | null }) {
  const others = inRole ? roles.filter((r) => r !== inRole) : roles;
  if (!others.length) return null;
  const names = list(others);
  return (
    <p className="gate-card-line" data-gate-card-roles="">
      {others.length < roles.length ? <Trans context="admin gate board, a card in one role's section: the other roles the same proposal names">Also proposing for {names}</Trans> : names}
    </p>
  );
}

function Card({ chip, stageWords, door, onAsk, onDragStart, onDragEnd, votes, face, still = false, voice = null, note = null, inRole = null, portrait = null, latest = null, nowMs = Date.now(), offlineTo = null, mayBack = false, onOffline = () => undefined, compact = false, dragOK }: { /** The kanban's compact card (the lead, 11 Dec 2026). */ compact?: boolean; /** Whether this reader may drag it (boardModel.ts `draggableCard`); left out, the one-step move as before. */ dragOK?: boolean; /** The latest step (the status line). */ latest?: LatestStep | null; nowMs?: number; /** Where this reader may move it offline, or null. */ offlineTo?: TrackStage | null; /** Moved offline, and this reader may move it back. */ mayBack?: boolean; onOffline?: (back: boolean) => void; chip: Chip; stageWords: Record<TrackStage, string>; door: { href: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void }; onAsk: (c: Chip, to: TrackStage) => void; onDragStart: () => void; onDragEnd: () => void; votes: VotesProps; face: CardFaceFacts | null; still?: boolean; /** Their voice (CardVoice.tsx), when the desk serves this reader a recording. */ voice?: ReactNode; /** The neutral AI note (CardNote.tsx), where it is on for this reader: drawn inside the comments (CardVotes.tsx). */ note?: ReactNode; /** The role section it stands in, if any. */ inRole?: string | null; /** The big picture inside an opened role (CardPortrait.tsx). */ portrait?: ReactNode }) {
  const { t } = useLingui();
  const next = nextStage(chip.stage);
  const movable = next !== null && mayDropOn(chip, next);
  const first = chip.firstName;
  const when = arrivedOn(chip.arrived);
  // Said whole on the card, so it wraps on a phone; the short form stays for the story's own line.
  const who = whoOnCard(chip.who) || chip.whoShort;
  const nextName = next ? stageWords[next] : "";
  const banner = <CardBanner facts={{ firstName: first, who: chip.who, yours: chip.yours, primary: chip.primary, waits: chip.waits, latest, arrived: chip.arrived }} nowMs={nowMs} />;
  const actions = (
    <>
        <CardVotes cardRef={chip.ref} first={first} tag={stageWords[chip.stage]} served={votes.served} totals={votes.totals} onVoted={votes.onVoted} roles={voteRolesOf(chip, inRole)} note={note} />
        <WriteLetter cardRef={chip.ref} first={first} />
        <CardTimeline cardRef={chip.ref} first={first} waitingOn={who} yours={chip.yours} door={door} decide={decideDoor(door)} />
        {voice}
    </>
  );
  const moveMenu = (
    <>
        {movable || offlineTo || mayBack ? (
          <details className="gate-move" data-gate-move="">
            <summary className="gate-open" aria-label={t({ message: `Move ${first} to another step`, context: "admin gate board, the card's move menu" })}><Trans context="admin gate board, the card's move menu, short">Move to</Trans></summary>
            {movable ? (
              <button type="button" className="gate-open" data-gate-move-to={next} onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); onAsk(chip, next!); }}>
                {nextName}
              </button>
            ) : null}
            {/* Straight to the decision, the steps before done offline (the lead, 11 Dec 2026). */}
            {offlineTo ? (
              <button type="button" className="gate-open" data-gate-move-offline={offlineTo} onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); onOffline(false); }}>
                {t({ message: `${stageWords[offlineTo]}, done offline`, context: "admin gate board, the move menu: straight to a later step because the steps before were done offline" })}
              </button>
            ) : null}
            {mayBack ? (
              <button type="button" className="gate-open" data-gate-move-back="" onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); onOffline(true); }}>
                {t({ message: "Back, undo the offline move", context: "admin gate board, the move menu: undo an offline move" })}
              </button>
            ) : null}
          </details>
        ) : null}
    </>
  );
  return (
    <li
      className={compact ? "gate-card gate-card-compact" : "gate-card"}
      data-gate-card={chip.ref}
      data-yours={chip.yours ? "" : undefined}
      data-gate-opens=""
      draggable={(dragOK ?? movable) && !still}
      onDragStart={(e) => {
        e.dataTransfer?.setData("text/plain", chip.ref);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onClick={openFromBlank}
    >
      {compact ? (
        <CompactCard chip={chip} door={door} face={face} draggable={(dragOK ?? movable) && !still} banner={banner} calendarFlagged={!!votes.calendarFlagged} actions={actions} moveMenu={moveMenu} />
      ) : (
      <>
      {portrait}
      <CardHead name={chip.name} door={door} first={first} photo={face?.faces ?? null} />
      <RolesLine roles={chip.roles} inRole={inRole} />
      {/* THE STATUS LINE (the lead, 11 Dec 2026): the latest step, when, and who acts next, coloured by who acts. */}
      {banner}
      <p className="gate-card-line">
        {chip.arrived ? <Trans context="admin gate board, a card's arrival">Arrived {when}</Trans> : null}
        {chip.arrived ? " · " : null}
        {chip.yours ? <Trans context="admin gate board, a card that waits on this reader">Your move</Trans> : <Trans context="admin gate board, a card that waits on someone else">Waiting on {who}</Trans>}
      </p>
      {/* Where they live, their years, whether they'd live here (the lead, 30 Nov 2026), for the people reviewing only. */}
      <CardFace face={face} />
      {votes.calendarFlagged ? (
        <p className="gate-card-line gate-card-flag" role="note" data-gate-calendar-flag="">
          <Trans context="admin gate board, a card whose booking from the calendar was flagged">A booking from the calendar needs a look. The timeline says why.</Trans>
        </p>
      ) : null}
      {/* THE COMPACT CARD (the lead, 30 Nov 2026): every action in one row, which wraps to two on a phone; an opened box
          takes the full width below it (gate.css). */}
      <div className="gate-card-row" role="group" aria-label={t({ message: `What you can do with ${first}'s card`, context: "admin gate board, a card's row of actions" })}>
        {actions}
        {moveMenu}
      </div>
      </>
      )}
    </li>
  );
}

/** A card's head: the name, and the card's one door, its primary act, where the eye lands (cardDoor.ts). */
function CardHead({ name, door, first, photo = null }: { name: string; door: { href: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void }; first: string; photo?: { photo: string | null; headers: Record<string, string> } | null }) {
  const { t } = useLingui();
  // Their own photo, when they gave one (the lead, 8 Dec 2026), in place of the initials; read through the desk's door.
  const src = useApplicantPhoto(photo?.photo ?? null, photo?.headers ?? {});
  return (
    <div className="gate-card-head">
      {/* Their initials, the kit's face: a card is a person (admin phone pass, 7 Dec 2026). Read once, by the name beside it. */}
      {src ? <img src={src} alt="" width={36} height={36} className="gate-face-mark gate-face-photo" data-gate-photo="" /> : <KitFace name={name} size={36} className="gate-face-mark" />}
      <p className="gate-card-name">{name}</p>
      <a className="gate-open gate-door" {...door} data-gate-door="" aria-label={t({ message: `Open ${first}'s proposal`, context: "admin gate board, a card's door" })}><Trans context="admin gate board, a card's door, short">Open</Trans></a>
    </div>
  );
}

/** A member's application: its tag is the words its own path gives its status; it has no column of the six. */
function MemberCard({ chip, door, votes, inRole = null, portrait = null }: { chip: MemberChip; door: { href: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void }; votes: VotesProps; inRole?: string | null; portrait?: ReactNode }) {
  const { t } = useLingui();
  const first = chip.firstName;
  return (
    <li className="gate-card" data-gate-card={chip.ref} data-gate-opens="" onClick={openFromBlank}>
      {portrait}
      <CardHead name={chip.name} door={door} first={first} />
      <RolesLine roles={chip.roles} inRole={inRole} />
      <div className="gate-card-row" role="group" aria-label={t({ message: `What you can do with ${first}'s card`, context: "admin gate board, a card's row of actions" })}>
        <CardVotes cardRef={chip.ref} first={first} tag={chip.statusWords} served={votes.served} totals={votes.totals} onVoted={votes.onVoted} roles={voteRolesOf(chip, inRole)} />
        <CardTimeline cardRef={chip.ref} first={first} waitingOn={chip.whoShort} yours={chip.yours} door={door} decide={decideDoor(door)} />
      </div>
    </li>
  );
}

function MovePanel({ move, stageWords, confirmRef, onConfirm, onKeep, door }: { move: Move; stageWords: Record<TrackStage, string>; confirmRef: RefObject<HTMLButtonElement | null>; onConfirm: () => void; onKeep: () => void; door: (c: AnyChip) => { href: string; onClick: (e: MouseEvent<HTMLAnchorElement>) => void } }) {
  const first = move.chip.firstName;
  const to = stageWords[move.to];
  if (move.phase === "checking") {
    return <p className="gate-note" role="status" data-gate-move-panel="checking"><Trans context="admin gate board, a move being checked">Checking what moving {first} on would do…</Trans></p>;
  }
  if (move.phase === "not-here") {
    const who = move.who;
    const next = move.next;
    return (
      <div className="gate-next" role="status" data-gate-move-panel={move.why}>
        <p className="gate-lede">
          {move.why === "not-yours" ? (
            <Trans context="admin gate board, a move that is someone else's">Moving {first} on is for {who}. {next}</Trans>
          ) : move.why === "not-a-press" ? (
            <Trans context="admin gate board, a step that is not one press">{first} moves on when this happens: {next}</Trans>
          ) : (
            <Trans context="admin gate board, a move that could not be checked">What moving {first} on would do did not load. Nothing was sent.</Trans>
          )}
        </p>
        <p className="gate-small">
          <a className="gate-open" {...door(move.chip)}><Trans context="admin gate board, open the application from the move panel">Open {first}'s proposal</Trans></a>{" "}
          <button type="button" className="gate-retry" onClick={onKeep}><Trans context="admin gate board, close the move panel">Close</Trans></button>
        </p>
      </div>
    );
  }
  const sending = move.phase === "sending";
  // With the village's email not connected, nothing here promises a letter (QA P4-3).
  const noMail = move.mail === "not_connected";
  return (
    <div className="gate-next" role="group" aria-labelledby="gate-move-title" data-gate-move-panel="confirm">
      <p className="gate-eyebrow">{noMail ? <Trans context="admin gate board, the confirm's kicker when the village cannot send email">Move</Trans> : <Trans context="admin gate board, the confirm's kicker">Move and send</Trans>}</p>
      <h4 id="gate-move-title" className="gate-role">
        {move.act.letterAt ? (
          <Trans context="admin gate board, the confirm's title for a shortlist, which moves the applicant on only once the first conversation is written up">Shortlist {first}?</Trans>
        ) : (
          <Trans context="admin gate board, the confirm's title">Move {first} to {to}?</Trans>
        )}
      </h4>
      <KitTells does={move.act.does(move.facts)} told={toldFor(move.act, move.facts, move.mail)} />
      <p className="gate-small">
        <button ref={confirmRef} type="button" className="gate-retry gate-go" disabled={sending} onClick={onConfirm} data-gate-confirm="">
          {move.act.letterAt ? (
            <Trans context="admin gate board, the confirm's press for a shortlist">Shortlist {first}</Trans>
          ) : noMail ? (
            <Trans context="admin gate board, the confirm's press when the village cannot send email">Move {first} on</Trans>
          ) : (
            <Trans context="admin gate board, the confirm's press">Move {first} on and send the letter</Trans>
          )}
        </button>{" "}
        <button type="button" className="gate-retry" disabled={sending} onClick={onKeep} data-gate-keep="">
          <Trans context="admin gate board, keep the applicant where they are">Keep {first} here</Trans>
        </button>
      </p>
    </div>
  );
}

/**
 * THE ONE QUESTION BEFORE AN OFFLINE MOVE (the lead, 11 Dec 2026): which steps it marks done offline, that nothing is
 * sent to the applicant, and that the decision stays its own press with its own letter.
 */
function OfflinePanel({ offline, stageWords, onConfirm, onKeep }: { offline: Offline; stageWords: Record<TrackStage, string>; onConfirm: () => void; onKeep: () => void }) {
  const { t } = useLingui();
  const first = offline.chip.firstName;
  const to = stageWords[OFFLINE_TO];
  const done = list(offlineSkipsOf(offline.chip.stage).map((k) => stageWords[k]));
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="gate-next" role="group" aria-labelledby="gate-offline-title" data-gate-offline-panel={offline.back ? "back" : "to"}>
      <p className="gate-eyebrow">{t({ message: "Done offline", context: "admin gate board, the offline move's kicker" })}</p>
      <h4 id="gate-offline-title" className="gate-role">
        {offline.back
          ? t({ message: `Move ${first} back?`, context: "admin gate board, the question before undoing an offline move" })
          : t({ message: `Move ${first} to ${to}?`, context: "admin gate board, the question before an offline move" })}
      </h4>
      <p className="gate-lede" data-gate-offline-says="">
        {offline.back
          ? t({ message: "The offline move is undone, and the steps read as they really stand. Nothing is sent to the applicant.", context: "admin gate board, what undoing an offline move does" })
          : t({ message: `Moving to ${to} marks ${done} as done offline. Nothing is sent to the applicant.`, context: "admin gate board, what an offline move does: the steps it marks done, and that nothing is sent" })}
      </p>
      {offline.back ? null : (
        <p className="gate-small" data-gate-offline-decision="">
          {t({ message: `Accepting or declining stays its own press on ${first}'s page, and its letter goes as always.`, context: "admin gate board, an offline move: the decision is still its own press" })}
        </p>
      )}
      <p className="gate-small">
        <button ref={ref} type="button" className="gate-retry gate-go" onClick={onConfirm} data-gate-offline-confirm="">
          {offline.back
            ? t({ message: `Move ${first} back`, context: "admin gate board, confirm undoing an offline move" })
            : t({ message: `Move ${first} to ${to}`, context: "admin gate board, confirm an offline move" })}
        </button>{" "}
        <button type="button" className="gate-retry" onClick={onKeep} data-gate-offline-keep="">
          <Trans context="admin gate board, keep the applicant where they are">Keep {first} here</Trans>
        </button>
      </p>
    </div>
  );
}
