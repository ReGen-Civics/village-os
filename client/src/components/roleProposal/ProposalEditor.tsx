/**
 * THE SEVEN STEPS of "Propose my roles for next season" (role proposals PR C),
 * on `/role-proposals/:id`, one at a time with Back and Next, a step
 * indicator, and autosave on every change.
 *
 *   1 Pick your roles        existing roles (held by you, open, held by
 *                            someone else) or a new one, at most three
 *   2 Beyond the role        four questions, all optional
 *   3 Each role's words      every role word the card shows, gold where it
 *                            differs from the posted role; above them, bring
 *                            in a description of your role, and the prompt
 *                            for your own AI (./BringInRole.tsx, ./OwnAiPrompt.tsx)
 *   4 Your season            aim, 1 to 3 seasonal goals, the village's goals
 *                            for that season each serves
 *   5 Terms and review dates one set of terms, a review date per role, and
 *                            the load check
 *   6 Preview your card      the real player card in proposal mode, gold
 *   7 Share and submit       the share link, feedback, and submit
 *
 * KEEPING A ROLE AS IT IS is the short way through the same steps: the season,
 * which every proposal needs, then share and submit. Several roles under one
 * paid set of terms go by the terms too, since one set covers them all.
 *
 * NOBODY IS STOPPED BY A GREY BUTTON. What is missing is said in the bar and in
 * the submit panel, by the server's own reason, and the button beside it goes to
 * the box where it is written; the way on from there leads straight back.
 *
 * THE PAGE HOLDS WHAT IS TYPED; THE SERVER HOLDS WHAT IS SAVED. Each change
 * marks its group dirty and the autosave sends the group whole
 * (`PUT /api/governance/role-proposals/:id`), built from what is typed over
 * the payload's own word fields (./roleWords.ts). The answer replaces the
 * payload, which is where the posted words, the gold and "ready to submit"
 * come from; nothing typed is overwritten by it.
 *
 * A submitted proposal draws where it stands instead (ProposalState).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { loadOrg } from "@/components/governance/pickSources";
import { PlayerRoleCardView } from "@/components/playerCard/PlayerRoleCard";
import { BreathingLoader } from "@/components/natural";
import { SEASON_GOALS_WORDS, servedBody, servedRows, seasonalBody } from "@/components/seasonPlans/SeasonGoalsFields";
import type { PlayerCardPayload } from "@shared/playerCardPayload";
import { operationsRoleName, withPartnerName } from "@shared/roleProposalHonesty";
import type { DoneFrom } from "@shared/stepDone";
import { civilDayWords } from "@shared/seasonPlans";
import { noEndWords } from "@/components/season/startsWords";
import { parseSeatSettings, settingsWords, type SeatSettings } from "@shared/seatSettings";
import {
  fetchApplicationsForCounts,
  fetchProposalCard,
  discardDraft,
  saveProposal,
  within,
  type ProposalOut,
  type ProposalUpdate,
  type ShareOut,
} from "./proposalApi";
import BeyondTheRoleFields from "@/components/beyond/BeyondTheRoleFields";
import { beyondOf } from "@shared/beyondTheRole";
import { stepTitle, STEPS, type StepKey } from "./proposalWords";
import { resumeAt } from "@shared/roleProposalProgress";
import { changedSections, newWordsToSave, roleProblems, shownText, stateFrom, wordsToSave } from "./roleWords";
import { FOCUS, H2, LEDE, PressButton, PRIMARY, QUIET, SaveLine, SaveSaid, SECONDARY } from "./parts";
import { AUTOSAVE, useAutosave, type Group, type SaveResult } from "./useAutosave";
import StepRoles, { type OrgView } from "./StepRoles";
import StepWords, { type WordsRole } from "./StepWords";
import StepSeason, { SEASON_BOX, type SeasonState } from "./StepSeason";
import StepTerms from "./StepTerms";
import StepShare, { type Blocked, type SubmitGate } from "./StepShare";
import { BLOCKED_AT, blockedWords, useStepWords, type SeasonPart } from "./progressWords";
import { WelcomeScreen, YourWordsActions, YourWordsScreen, pathFromUrl, readPlace, rememberPlace, roleFromUrl, stepInUrl, urlNamesPlace, writePlace, type FrontScreen, type ProposalPath } from "./QuickPath";
import StepDoneCard from "./StepDoneCard";
import BringInRole from "./BringInRole";
import OwnAiPrompt from "./OwnAiPrompt";
import ProposalState from "./ProposalState";
import { useProposalWords } from "@/components/roleProposal/proposalWordsMirror";
import { useLingui } from "@lingui/react/macro";

interface LocalNew {
  id: string;
  circleId: string;
  seats: number;
}

const seasonFrom = (p: ProposalOut): SeasonState => ({
  aim: p.season?.aim ?? "",
  seasonal: (p.season?.seasonalGoals ?? []).map((g) => ({ title: g.title, doneWhen: g.doneWhen ?? "" })),
  served: servedRows(p.orgGoals, p.season?.servesGoals ?? []),
  ownWords: {
    love: p.season?.ownWords?.love ?? "",
    offer: p.season?.ownWords?.offer ?? "",
    why: p.season?.ownWords?.why ?? "",
  },
  beyond: beyondOf(p.season?.beyond),
});

const reviewsFrom = (p: ProposalOut): Record<string, string> =>
  Object.fromEntries([...p.roles.map((r) => [r.roleId, r.reviewOn ?? ""]), ...p.newRoles.map((r) => [r.id, r.reviewOn ?? ""])]);

function fromDraft(p: ProposalOut): { path: ProposalPath; step: StepKey; front: FrontScreen } | null {
  // A draft nobody has touched opens at the front door, even with the roles it was started with already on it.
  if (p.status !== "draft" || p.updatedAt === p.createdAt) return null;
  const at = resumeAt({
    roleCount: p.roles.length + p.newRoles.length,
    love: p.season?.ownWords?.love,
    offer: p.season?.ownWords?.offer,
    why: p.season?.ownWords?.why,
    aim: p.season?.aim,
    goalCount: p.season?.seasonalGoals?.length ?? 0,
  });
  return at ? { path: pathFromUrl(), step: at.step, front: at.front } : null;
}

function stepFromUrl(): StepKey {
  if (typeof window === "undefined") return "roles";
  const s = new URLSearchParams(window.location.search).get("step");
  return (STEPS as readonly string[]).includes(s ?? "") ? (s as StepKey) : "roles";
}

/** The card in proposal mode, with the changed words in gold. */
/** `partner` is the Ops role from the village chart, as the terms step reads it; null while it loads. */
export function ProposalPreview({ proposal, partner }: { proposal: ProposalOut; partner?: string | null }) {
  const RW = useProposalWords();
  const [card, setCard] = useState<PlayerCardPayload | null | "failed">(null);
  // The card is said in the reader's language on the server; the words being edited are the proposer's own.
  const { i18n } = useLingui();
  const locale = i18n.locale;
  useEffect(() => {
    let alive = true;
    void fetchProposalCard(proposal.id, locale).then((r) => {
      if (alive) setCard(r.ok ? r.data : "failed");
    });
    return () => {
      alive = false;
    };
  }, [proposal.id, proposal.updatedAt, locale]);
  if (card === null || partner === null) return <BreathingLoader label={RW.loadingPreview} />;
  if (card === "failed") return <p className="text-coral">{RW.previewFailed}</p>;
  return <PlayerRoleCardView data={withPartnerName(card, partner)} mode="proposal" changed={changedSections(proposal)} />;
}

/** The short way through for somebody keeping a role as it is, and the same with one paid set of terms over several. */
const KEEP: readonly StepKey[] = ["season", "share"];
const KEEP_PAID: readonly StepKey[] = ["season", "terms", "share"];

export default function ProposalEditor({ initial, me }: { initial: ProposalOut; me: string }) {
  const RW = useProposalWords();
  const SW = useStepWords();
  const { i18n, t } = useLingui();
  // This tab's place first; failing that, the first unwritten part of the saved draft (a new tab agrees).
  const resumed = !urlNamesPlace() ? readPlace(initial.id) ?? fromDraft(initial) : null;
  const [proposal, setProposal] = useState(initial);
  /** Sent from this page a moment ago, so where it stands takes the eye and the focus. */
  const [justSent, setJustSent] = useState(false);
  const [step, setStep] = useState<StepKey>(resumed?.step ?? stepFromUrl);
  const submitOpen = useRef<() => void>(() => {});
  const [submitGate, setSubmitGate] = useState<SubmitGate["state"]>("busy");
  const onSubmitGate = useCallback((gate: SubmitGate) => {
    submitOpen.current = gate.open;
    setSubmitGate(gate.state);
  }, []);
  // Asked for already, and held now, as the server read them when the draft was opened.
  const askedFor = initial.askedFor ?? {};
  const held = initial.held ?? [];
  const [path, setPath] = useState<ProposalPath>(resumed?.path ?? pathFromUrl);
  const [front, setFront] = useState<FrontScreen>(() => {
    if (resumed) return resumed.front;
    if (stepInUrl()) return "steps";
    // The address does not tell the first screen from the three questions; this tab's place does, so a reload comes back to either.
    const was = readPlace(initial.id)?.front;
    return was && was !== "steps" ? was : pathFromUrl() === "quick" ? "welcome" : "steps";
  });
  const [seedNote, setSeedNote] = useState<string | null>(null);
  const [done, setDone] = useState<{ from: DoneFrom; to?: StepKey } | null>(null);
  /** Here from the last step to put one thing right: its box takes the focus, and the way on leads straight back. */
  const [mending, setMending] = useState<{ part?: SeasonPart } | null>(null);
  const [orgAttempt, setOrgAttempt] = useState(0);
  const [picked, setPicked] = useState<string[]>(() => initial.roles.map((r) => r.roleId));
  const [newRoles, setNewRoles] = useState<LocalNew[]>(() => initial.newRoles.map((r) => ({ id: r.id, circleId: r.circle?.id ?? "", seats: r.seats })));
  const [reviews, setReviews] = useState<Record<string, string>>(() => reviewsFrom(initial));
  const [typed, setTyped] = useState<Record<string, Record<string, string>>>({});
  const [settings, setSettings] = useState<SeatSettings>(() => initial.settings ?? { v: 1 });
  const [season, setSeason] = useState<SeasonState>(() => seasonFrom(initial));
  const [org, setOrg] = useState<OrgView | null | "failed">(null);
  const [applying, setApplying] = useState<Map<string, number>>(new Map());

  // The newest of everything, for the save to read when it runs.
  const latest = useRef({ proposal, picked, newRoles, reviews, typed, settings, season });
  latest.current = { proposal, picked, newRoles, reviews, typed, settings, season };

  useEffect(() => {
    let alive = true;
    setOrg(null);
    void loadOrg().then((o) => {
      if (!alive) return;
      setOrg(o ? { roles: Array.isArray(o.roles) ? o.roles : [], circles: Array.isArray(o.circles) ? o.circles : [] } : "failed");
    });
    void fetchApplicationsForCounts().then((r) => {
      if (!alive || !r.ok) return;
      const counts = new Map<string, number>();
      for (const a of r.data.applications ?? []) {
        if (a.status !== "awaiting-holder" && a.status !== "voting") continue;
        if (String(a.candidate?.id ?? "") === me) continue;
        for (const s of a.seats ?? []) counts.set(s.id, (counts.get(s.id) ?? 0) + 1);
      }
      setApplying(counts);
    });
    return () => {
      alive = false;
    };
  }, [me, orgAttempt]);

  const send = useCallback(async (groups: ReadonlySet<Group>, signal: AbortSignal): Promise<SaveResult> => {
    const s = latest.current;
    const p = s.proposal;
    const update: ProposalUpdate = {};
    if (groups.has("roles")) {
      const roles: NonNullable<ProposalUpdate["roles"]> = [];
      for (const roleId of s.picked) {
        const server = p.roles.find((r) => r.roleId === roleId);
        const st = stateFrom(server?.fields ?? [], s.typed[roleId] ?? {});
        const problem = server ? Object.values(roleProblems(st, false))[0] : undefined;
        if (problem) return { ok: false, error: problem };
        roles.push({ roleId, words: server ? wordsToSave(st) : {}, reviewOn: s.reviews[roleId] || null });
      }
      update.roles = roles;
    }
    if (groups.has("newRoles")) {
      const list: NonNullable<ProposalUpdate["newRoles"]> = [];
      for (const n of s.newRoles) {
        const server = p.newRoles.find((r) => r.id === n.id);
        const st = stateFrom(server?.fields ?? [], s.typed[n.id] ?? {});
        const problem = Object.values(roleProblems(st, true))[0];
        if (problem) return { ok: false, error: problem };
        list.push({ id: n.id, circleId: n.circleId, seats: n.seats, words: newWordsToSave(st), reviewOn: s.reviews[n.id] || null });
      }
      update.newRoles = list;
    }
    if (groups.has("settings")) {
      if (!parseSeatSettings(s.settings).ok) return { ok: false, error: RW.termsNotSaved };
      update.settings = s.settings;
    }
    if (groups.has("season")) {
      update.season = {
        aim: s.season.aim.trim() || null,
        seasonalGoals: seasonalBody(s.season.seasonal),
        servesGoals: servedBody(s.season.served),
        ownWords: s.season.ownWords,
        beyond: s.season.beyond,
      };
    }
    const r = await saveProposal(p.id, update, signal);
    if (!r.ok) return { ok: false, error: r.error };
    setProposal(r.data.proposal);
    return { ok: true };
  }, []);

  const save = useAutosave(send);
  const seededRole = useRef(false);
  // A role card can open this draft with that role already picked, up to the three.
  useEffect(() => {
    if (proposal.status !== "draft" || seededRole.current || !org || org === "failed") return;
    const role = roleFromUrl();
    if (!role) return;
    seededRole.current = true;
    if (!org.roles.some((r) => r.id === role && !r.isExample)) {
      setSeedNote(RW.roleNotOnChart);
      return;
    }
    const now = latest.current;
    if (now.picked.includes(role)) return;
    if (now.picked.length + now.newRoles.length >= now.proposal.limits.maxRoles) {
      setSeedNote(RW.atMost(now.proposal.limits.maxRoles));
      return;
    }
    // The save reads this ref, and it is only rewritten on the next render.
    // Write the pick in before the save is asked, or the save can leave with the old list.
    const picked = [...now.picked, role];
    latest.current = { ...now, picked };
    setPicked(picked);
    save.touch("roles");
  }, [org, save, proposal.status]);

  /** Into the steps from the front door, or from the short way to all of them. */
  const enter = (way: ProposalPath, first: StepKey) => {
    setPath(way);
    setStep(first);
    setFront("steps");
    setDone(null);
    setMending(null);
  };

  /** A draft the server answered as a whole (a role card filled it): everything typed starts again from it. */
  const adopt = (p: ProposalOut) => {
    setProposal(p);
    setPicked(p.roles.map((r) => r.roleId));
    setNewRoles(p.newRoles.map((r) => ({ id: r.id, circleId: r.circle?.id ?? "", seats: r.seats })));
    setReviews(reviewsFrom(p));
    setTyped({});
    setSettings(p.settings ?? { v: 1 });
    setSeason(seasonFrom(p));
  };
  const isNewId = (id: string) => latest.current.newRoles.some((n) => n.id === id);

  // A field scrolled to by focus stops above the sticky save bar and the tab bar, never under them.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.scrollPaddingBottom;
    root.style.scrollPaddingBottom = "calc(env(safe-area-inset-bottom, 0px) + 7rem)";
    return () => {
      root.style.scrollPaddingBottom = before;
    };
  }, []);

  useEffect(() => {
    const box = mending?.part ? SEASON_BOX[mending.part] : null;
    const id = box ?? (done ? "rp-step-done" : front === "steps" ? "rp-step-title" : front === "yours" ? "rp-your-words" : "rp-welcome");
    document.getElementById(id)?.focus();
  }, [step, front, done, mending]);

  useEffect(() => {
    if (proposal.status !== "draft") return;
    writePlace(proposal.id, { path, step, front });
    rememberPlace(path, front === "steps" ? step : null);
  }, [proposal.id, proposal.status, path, step, front]);

  const [goFailed, setGoFailed] = useState<{ next: StepKey; mend?: { part?: SeasonPart } } | null>(null);
  const go = async (next: StepKey, mend?: { part?: SeasonPart }) => {
    const ok = await save.flush();
    if (!ok) {
      // Never a silent click: say it did not save, and offer the same move again.
      setGoFailed({ next, mend });
      return;
    }
    setGoFailed(null);
    const forward = STEPS.indexOf(next) > STEPS.indexOf(step);
    setDone(forward && step !== "share" ? { from: step, to: next } : null);
    setMending(mend ?? null);
    setStep(next);
    if (typeof window !== "undefined") window.scrollTo?.({ top: 0 });
  };

  const [limitNote, setLimitNote] = useState<string | null>(null);
  const toggle = (roleId: string) => {
    const on = picked.includes(roleId);
    if (!on && picked.length + newRoles.length >= proposal.limits.maxRoles) {
      setLimitNote(SW.blocked.tooManyRoles);
      return;
    }
    setLimitNote(null);
    setPicked(on ? picked.filter((r) => r !== roleId) : [...picked, roleId]);
    save.touch("roles");
  };

  const addNew = async (circleId: string, name: string): Promise<string | null> => {
    if (picked.length + newRoles.length >= proposal.limits.maxRoles) return blockedWords().tooManyRoles;
    await save.flush();
    const s = latest.current;
    const kept = s.newRoles.map((n) => {
      const server = s.proposal.newRoles.find((r) => r.id === n.id);
      return { id: n.id, circleId: n.circleId, seats: n.seats, words: newWordsToSave(stateFrom(server?.fields ?? [], s.typed[n.id] ?? {})), reviewOn: s.reviews[n.id] || null };
    });
    const r = await within(AUTOSAVE.giveUpMs, (signal) => saveProposal(s.proposal.id, { newRoles: [...kept, { circleId, words: { name }, reviewOn: null }] }, signal));
    if (!r.ok) return r.error;
    setProposal(r.data.proposal);
    setNewRoles(r.data.proposal.newRoles.map((n) => ({ id: n.id, circleId: n.circle?.id ?? circleId, seats: n.seats })));
    return null;
  };

  const removeNew = (id: string) => {
    setNewRoles((list) => list.filter((n) => n.id !== id));
    save.touch("newRoles");
  };

  const type = (roleId: string, field: string, text: string) => {
    setTyped((t) => ({ ...t, [roleId]: { ...(t[roleId] ?? {}), [field]: text } }));
    save.touch(isNewId(roleId) ? "newRoles" : "roles");
  };

  const review = (roleId: string, day: string) => {
    setReviews((r) => ({ ...r, [roleId]: day }));
    save.touch(isNewId(roleId) ? "newRoles" : "roles");
  };

  const orgRole = (id: string) => (org && org !== "failed" ? org.roles.find((r) => r.id === id) : undefined);
  /** The Ops role from the village chart, as the terms and the card name it; null while the chart loads. */
  const partner = org === null ? null : (operationsRoleName(org !== "failed" ? org.roles : []) ?? RW.opsRole);

  // The roles they hold that are not on this proposal and not asked for yet, by the names on the chart.
  const others = held.flatMap((h) => h.roleIds).filter((id) => !picked.includes(id) && !askedFor[id]).flatMap((id) => orgRole(id)?.name ?? []);

  if (proposal.status === "submitted") {
    return (
      <div className="grid min-w-0 gap-6">
        <ProposalState proposal={proposal} justSent={justSent} others={others} />
        <ProposalPreview proposal={proposal} partner={partner} />
      </div>
    );
  }

  const circleName = (id: string) => (org && org !== "failed" ? org.circles.find((c) => c.id === id)?.name ?? null : null);

  const wordsRoles: WordsRole[] = [
    ...picked.map((roleId) => {
      const server = proposal.roles.find((r) => r.roleId === roleId);
      const o = orgRole(roleId);
      return {
        id: roleId,
        name: server?.name ?? o?.name ?? roleId,
        isNew: false,
        fields: server?.fields ?? null,
        reviewOn: reviews[roleId] ?? "",
        circle: server?.circle ?? null,
        holderCount: o?.holderCount ?? (o?.holders ?? []).length,
      };
    }),
    ...newRoles.map((n) => {
      const server = proposal.newRoles.find((r) => r.id === n.id);
      const typedName = typed[n.id]?.name;
      return {
        id: n.id,
        name: (typedName ?? server?.name ?? "").trim() || RW.newRoleTag,
        isNew: true,
        fields: server?.fields ?? null,
        reviewOn: reviews[n.id] ?? "",
        circle: server?.circle ?? null,
        holderCount: 0,
      };
    }),
  ];

  const nameOf = (id: string) => proposal.roles.find((r) => r.roleId === id)?.name ?? orgRole(id)?.name ?? id;

  // The steps this way in goes by. A step off the short way (a saved link) is one of all seven.
  const paid = !!settings.pay && settings.pay.kind !== "none" && settings.pay.kind !== "honorary";
  const short = paid && picked.length + newRoles.length > 1 ? KEEP_PAID : KEEP;
  const trail: readonly StepKey[] = path === "keep" && short.includes(step) ? short : STEPS;
  const index = trail.indexOf(step);
  const target = proposal.target;

  // Exactly what the member holds now: one whole agreement, its roles and its terms, with no word changed. Anything else is no keeping.
  // Said under the roles as they are ticked, and again where the terms are written.
  const twoAgreements = held.filter((h) => h.roleIds.some((id) => picked.includes(id))).length > 1 && (
    <p role="status" className="text-sm font-medium text-foreground" data-two-agreements="">
      {t({ message: "You hold these roles on different terms now, and one proposal puts the same terms on all of them. To keep each as it is, propose them one after the other.", context: "role proposal: roles held under two agreements are on one proposal" })}
    </p>
  );
  const asIs =
    !newRoles.length &&
    settings === initial.settings &&
    held.some((h) => h.sameTerms && h.roleIds.length === picked.length && h.roleIds.every((id) => picked.includes(id) && !askedFor[id])) &&
    proposal.roles.every((r) => r.changedCount === 0);
  // Named from the chart; a new role somebody asked the village to make has no name there yet.
  const asked = Object.entries(askedFor).flatMap(([id, href]) => (orgRole(id) ? [{ name: nameOf(id), href }] : []));

  // Why it cannot be sent yet: a role asked for before, which the door would refuse, then the server's own reason, then
  // a season with no day for these terms to end on, which it would refuse as well.
  const twice = picked.find((id) => askedFor[id]);
  const reason = proposal.submitBlockedBy ?? null;
  const noEnd = target ? noEndWords(target.endsOn, settings.term, i18n) : null;
  const at = twice ? { step: "roles" as const, part: undefined } : reason ? BLOCKED_AT[reason] : noEnd ? { step: "terms" as const, part: undefined } : null;
  const why = twice ? RW.askedTakeOff(nameOf(twice)) : reason ? SW.blocked[reason] : proposal.submitBlocked ?? noEnd;
  const blocked: Blocked | null = why
    ? {
        why,
        act: at
          ? {
              label: at.step !== "season" ? stepTitle(at.step) : at.part === "goal" ? SEASON_GOALS_WORDS.addGoal : RW.writeAim,
              go: () => void go(at.step, { part: at.part }),
            }
          : undefined,
      }
    : null;
  // What the card after a screen says comes next: on the last step, or leaving the season half written, what is missing.
  const doneNext = !done
    ? ""
    : blocked && (done.to === "share" || (done.from === "season" && at?.step === "season"))
      ? blocked.why
      : done.to === "share"
        ? SW.done.preview.next
        : SW.done[done.from].next;

  return (
    // The site's tab bar and shortcuts button step out on a phone for the whole flow (index.css), so its own bar is the one bar.
    <div data-proposal-pad="" data-hides-fab-phone="" data-hides-tabbar-phone="" className="grid gap-5 max-md:pb-[env(safe-area-inset-bottom,0px)]">
      <header className="grid gap-1">
        <h1 className="font-display text-3xl font-bold text-foreground">{target?.begun ? RW.titleNow : RW.title}</h1>
        <p className={LEDE}>{target ? (target.begun ? RW.forSeasonNow : RW.forSeason)(target.name, civilDayWords(target.startsOn, i18n.locale)) : proposal.targetWords}</p>
        {/* From the first screen on; the last step says it where its button is. */}
        {noEnd && !(front === "steps" && step === "share") && (
          <p className="text-sm font-medium text-foreground" data-no-end="">
            {noEnd}
          </p>
        )}
        {seedNote && (
          <p role="status" className="text-sm font-medium text-foreground" data-role-seed="">
            {seedNote}
          </p>
        )}
      </header>

      {done && <StepDoneCard saved={SW.done[done.from].saved} next={doneNext} />}
      {front === "welcome" && (
        <WelcomeScreen
          org={org}
          keep={asIs ? picked.map(nameOf) : []}
          others={others}
          asked={asked}
          onKeep={() => enter("keep", "season")}
          onStart={() => {
            setPath("quick");
            setDone({ from: "welcome" });
            setFront("yours");
          }}
          onSteps={() => enter("full", "roles")}
          onDiscard={initial.updatedAt !== initial.createdAt || proposal !== initial ? () => discardDraft(proposal.id) : null}
        />
      )}
      {front === "yours" && (
        <YourWordsScreen
          season={season}
          onChange={(next) => {
            setSeason(next);
            save.touch("season");
          }}
        />
      )}

      {front === "steps" && (
      <>
      {goFailed && (
        <div role="alert" className="grid gap-2 rounded-lg border border-coral p-3 text-sm text-foreground" data-go-failed="">
          <p>{RW.goFailed}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${PRIMARY} ${FOCUS}`} onClick={() => void go(goFailed.next, goFailed.mend)}>{RW.tryAgain}</button>
            <button type="button" className={`${SECONDARY} ${FOCUS}`} onClick={() => setGoFailed(null)}>{RW.stayHere}</button>
          </div>
        </div>
      )}
      {limitNote && <p role="alert" className="text-sm font-medium text-foreground">{limitNote}</p>}
      {path !== "keep" && Object.values(season.ownWords).some((w) => w.trim()) && (
        <button type="button" className={`${SECONDARY} ${FOCUS} justify-self-start`} onClick={() => { setDone(null); setMending(null); setFront("yours"); }}>
          {RW.editYourWords}
        </button>
      )}
      <nav aria-label={RW.stepOf(index + 1, trail.length)} className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ol className="flex flex-wrap gap-2" data-step-indicator="">
          {trail.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => void go(s)}
                aria-current={s === step ? "step" : undefined}
                aria-label={RW.goToStep(i + 1, stepTitle(s))}
                className={`inline-flex size-11 items-center justify-center rounded-full border text-sm font-semibold ${FOCUS} ${
                  s === step
                    ? "border-dash-gold bg-dash-gold text-dash-gold-ink"
                    : i < index
                      ? "border-dash-gold text-dash-gold-lit"
                      : "border-border text-foreground"
                }`}
              >
                {i + 1}
              </button>
            </li>
          ))}
        </ol>
        {trail !== STEPS && (
          <button type="button" className={QUIET} onClick={() => enter("full", step)}>
            {RW.fullControl}
          </button>
        )}
      </nav>

      <section aria-labelledby="rp-step-title" className="grid gap-4" data-step={step}>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-dash-gold-lit">{RW.stepOf(index + 1, trail.length)}</p>
          <h2 id="rp-step-title" tabIndex={-1} className={`${H2} outline-none`}>
            {stepTitle(step)}
          </h2>
        </div>

        {step === "roles" && (
          <StepRoles
            proposal={proposal}
            picked={picked}
            newRoles={newRoles.map((n) => ({ id: n.id, name: wordsRoles.find((w) => w.id === n.id)?.name ?? n.id, circleName: circleName(n.circleId) }))}
            org={org}
            applying={applying}
            me={me}
            onToggle={toggle}
            onAddNew={addNew}
            onRemoveNew={removeNew}
            onRetry={() => setOrgAttempt((n) => n + 1)}
            ownWords={season.ownWords}
            askedFor={askedFor}
            heldNote={twoAgreements}
          />
        )}
        {step === "terms" && twoAgreements}
        {step === "beyond" && (
          // Never handed to the role's AI help (OwnAiPrompt, StepWords' ownText): Beyond the role reaches no model.
          <BeyondTheRoleFields
            value={season.beyond}
            idPrefix="rp-beyond"
            headingId="rp-step-title"
            hideTitle
            onChange={(beyond) => {
              setSeason({ ...season, beyond });
              save.touch("season");
            }}
          />
        )}
        {step === "words" && (
          <>
            <BringInRole proposal={proposal} org={org} beforeImport={save.flush} onFilled={adopt} />
            <OwnAiPrompt proposal={proposal} org={org} />
            <StepWords
              roles={wordsRoles}
              typed={typed}
              frameworkTerms={proposal.frameworkTerms === true}
              onType={type}
              onReview={review}
              ownText={[season.ownWords.love, season.ownWords.offer, season.ownWords.why].map((s) => s.trim()).filter(Boolean).join("\n")}
            />
          </>
        )}
        {step === "season" && (
          <StepSeason
            season={season}
            orgGoals={proposal.orgGoals}
            onChange={(next) => {
              setSeason(next);
              save.touch("season");
            }}
          />
        )}
        {step === "terms" && (
          <StepTerms
            roles={wordsRoles.map((r) => ({ id: r.id, name: r.name, reviewOn: r.reviewOn, time: shownText(stateFrom(r.fields ?? [], typed[r.id] ?? {}), "timeCommitment") || null }))}
            settings={settings}
            onReview={review}
            onSettings={(next) => {
              setSettings(next);
              save.touch("settings");
            }}
            partner={partner}
            onCommitment={(roleId, text) => type(roleId, "timeCommitment", text)}
          />
        )}
        {step === "preview" && (
          <div className="grid gap-3">
            <p className={LEDE}>{RW.previewLede}</p>
            <ProposalPreview proposal={proposal} partner={partner} />
          </div>
        )}
        {step === "share" && (
          <StepShare
            proposal={proposal}
            blocked={blocked}
            onStep={(s) => void go(s, {})}
            onShare={(share: ShareOut) => setProposal((p) => ({ ...p, share }))}
            beforeSubmit={save.flush}
            onSubmitted={(p) => {
              setJustSent(true);
              setProposal(p);
            }}
            termsOpen={settingsWords(settings).every((row) => !row.set)}
            partner={partner ?? RW.opsRole}
            onSubmitGate={onSubmitGate}
          />
        )}
      </section>
      </>
      )}

      <SaveSaid status={save.status} error={save.error} />
      {/* The save line, what is missing, and Back and Next, kept in reach. No bar at all until it holds one of them. */}
      {(front !== "welcome" || save.status !== "idle") && (
        <div
          data-step-bar=""
          className="sticky bottom-[var(--rp-bar-bottom)] z-20 -mx-4 grid gap-2 border-t border-border bg-card/95 px-3 py-2 backdrop-blur md:bottom-0"
          style={{ "--rp-bar-bottom": "env(safe-area-inset-bottom, 0px)" } as React.CSSProperties}
        >
          <SaveLine status={save.status} error={save.error} onRetry={() => void save.flush()} />
          {front === "yours" && (
            <YourWordsActions
              onBack={() => { setDone(null); setFront("welcome"); }}
              onNext={() => { setDone({ from: "yours" }); setFront("steps"); }}
            />
          )}
          {front === "steps" && step === "share" && blocked && (
            <p className="text-sm font-medium text-foreground" data-bar-blocked="">
              {blocked.why}
            </p>
          )}
          {front === "steps" && (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (index > 0) return void go(trail[index - 1]);
                  setDone(null);
                  setMending(null);
                  setFront(path === "quick" ? "yours" : "welcome");
                }}
                className={SECONDARY}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {RW.back}
              </button>
              {step !== "share" ? (
                <button type="button" onClick={() => void go(mending ? "share" : trail[index + 1])} className={PRIMARY}>
                  {mending ? stepTitle("share") : RW.next}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : blocked ? (
                blocked.act && (
                  <button type="button" onClick={blocked.act.go} className={PRIMARY}>
                    {blocked.act.label}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )
              ) : (
                // While the confirm is open its own "Yes, submit it" is the one button to press.
                submitGate !== "asking" && (
                  <PressButton
                    busy={submitGate === "busy"}
                    underWay={RW.gettingReady}
                    onPress={() => {
                      // The panel answers this press, so it comes into sight first.
                      document.getElementById("rp-submit")?.scrollIntoView?.({ block: "center" });
                      submitOpen.current();
                    }}
                  >
                    {target?.begun ? RW.submitNow : RW.submit}
                  </PressButton>
                )
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
