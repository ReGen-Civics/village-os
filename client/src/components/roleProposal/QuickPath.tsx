/**
 * The front door of a role proposal, and the three questions in the member's
 * own words.
 *
 * Three ways in, the shortest first. Somebody who holds a role and has changed
 * nothing keeps it as it is: their season (an aim and one goal, which every
 * proposal needs), then send. Anybody may start with three questions, or go
 * straight to the steps. The three answers are typed here and saved as typed.
 * The guide does not write them, and no way in clears anything already written.
 */
import { Link } from "wouter";
import GrowingText from "@/components/sessions/GrowingText";
import { operationsRoleName, opsPartner } from "@shared/roleProposalHonesty";
import { useGuideName } from "@/hooks/useGuideName";
import { OWN_WORDS_MAX } from "@shared/roleProposals";
import type { OrgView } from "./StepRoles";
import type { SeasonState } from "./StepSeason";
import { STEPS, type StepKey } from "./proposalWords";
import { FOCUS, H2, LEDE, PANEL, PRIMARY, SECONDARY } from "./parts";
import { useProposalWords, type ProposalWords } from "@/components/roleProposal/proposalWordsMirror";

/** `quick` starts with the three questions, `full` with the steps, and `keep` holds on to the roles as they are. */
export const PROPOSAL_PATHS = ["quick", "full", "keep"] as const;
export type ProposalPath = (typeof PROPOSAL_PATHS)[number];
export type FrontScreen = "welcome" | "yours" | "steps";

const isPath = (v: unknown): v is ProposalPath => (PROPOSAL_PATHS as readonly unknown[]).includes(v);

/** A link with no step opens the front door. A link that names a step stays on the steps. */
export function pathFromUrl(): ProposalPath {
  if (typeof window === "undefined") return "full";
  const q = new URLSearchParams(window.location.search);
  const path = q.get("path");
  if (isPath(path)) return path;
  return q.get("step") ? "full" : "quick";
}

/** The address says where the member is, so a reload or a kept link opens the same screen. */
export function rememberPlace(place: { path?: ProposalPath; step?: StepKey }): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (place.path) url.searchParams.set("path", place.path);
  if (place.step) url.searchParams.set("step", place.step);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
}

/** A role card opens the quick path with that role ready to add. */
export function proposeRoleHref(roleId: string): string {
  const q = new URLSearchParams({ role: roleId, path: "quick" });
  return `/role-proposals/new?${q.toString()}`;
}

/** The role a card linked here, once. */
export function roleFromUrl(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("role")?.trim() ?? "";
}

export interface SavedPlace {
  path: ProposalPath;
  step: StepKey;
  front: FrontScreen;
}

const placeKey = (id: string) => `rp-place:${id}`;

/** The link names a path or a step, so it wins over what this browser last had open. */
export function urlNamesPlace(): boolean {
  if (typeof window === "undefined") return false;
  const q = new URLSearchParams(window.location.search);
  return q.has("path") || q.has("step");
}

/** Where this browser last left this draft. Null when nothing was stored, or it cannot be read. */
export function readPlace(id: string): SavedPlace | null {
  if (typeof window === "undefined" || !id) return null;
  try {
    const raw = window.sessionStorage.getItem(placeKey(id));
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<SavedPlace>;
    if (!isPath(p.path)) return null;
    if (p.front !== "welcome" && p.front !== "yours" && p.front !== "steps") return null;
    if (!(STEPS as readonly string[]).includes(p.step ?? "")) return null;
    return { path: p.path, step: p.step as StepKey, front: p.front };
  } catch {
    return null;
  }
}

export function writePlace(id: string, place: SavedPlace): void {
  if (typeof window === "undefined" || !id) return;
  try {
    window.sessionStorage.setItem(placeKey(id), JSON.stringify(place));
  } catch {
    // A private window can refuse storage. The draft itself is already on the server.
  }
}

/** Keep a role from the page that started the draft, onto the draft's own address. */
export function keepRoleOn(href: string): string {
  if (typeof window === "undefined") return href;
  const role = roleFromUrl();
  if (!role) return href;
  const url = new URL(href, window.location.origin);
  if (!url.searchParams.get("role")) url.searchParams.set("role", role);
  if (!url.searchParams.get("path")) url.searchParams.set("path", "quick");
  return `${url.pathname}${url.search}`;
}

/** A role this member has asked for already, and the page that says where it stands. */
export interface AskedRole {
  name: string;
  href: string;
}

/** "You already asked for Kitchen Keeper. See where it stands", once for each, so nobody asks twice. */
export function AskedAlready({ asked }: { asked: readonly AskedRole[] }) {
  const RW = useProposalWords();
  if (!asked.length) return null;
  return (
    <ul className="grid gap-1 text-sm text-foreground" data-asked-already="">
      {asked.map((a) => (
        <li key={a.href + a.name} className="flex flex-wrap items-center gap-x-2">
          {RW.askedFor(a.name)}
          <Link href={a.href} className={`inline-flex min-h-[44px] items-center font-medium text-dash-gold-lit underline underline-offset-2 ${FOCUS}`}>
            {RW.profileSee}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function WelcomeScreen({
  org,
  keep,
  asked,
  onKeep,
  onStart,
  onSteps,
}: {
  org: OrgView | null | "failed";
  /** The names of the roles on this proposal that the member holds now and has not changed. Empty offers no keeping. */
  keep: readonly string[];
  asked: readonly AskedRole[];
  onKeep: () => void;
  onStart: () => void;
  onSteps: () => void;
}) {
  const RW = useProposalWords();
  // The guide is the village's assistant; the Ops role only fills open parts with the member.
  const guide = useGuideName();
  const ops = org === null ? null : opsPartner(operationsRoleName(org !== "failed" ? org.roles : []));
  return (
    <div className="grid gap-4">
      <h2 id="rp-welcome" tabIndex={-1} className={`${H2} outline-none`}>{RW.welcomeTitle}</h2>
      <AskedAlready asked={asked} />
      {keep.length > 0 && (
        <section className={`${PANEL} grid gap-3`} data-keep="">
          <p className="font-medium text-foreground">{RW.onProposal(keep.join(", "))}</p>
          <p className={LEDE}>{RW.keepLine}</p>
          <button type="button" className={PRIMARY} onClick={onKeep}>
            {RW.keepRole(keep.length)}
          </button>
        </section>
      )}
      <p className={LEDE}>{RW.welcomeLede}</p>
      {guide.loaded && ops !== null && (
        <p className={LEDE}>
          {RW.guideHere(guide.name)} {RW.opsFillsOpen(ops)}
        </p>
      )}
      <div className="grid gap-2">
        <button type="button" className={keep.length > 0 ? SECONDARY : PRIMARY} onClick={onStart}>
          {RW.startQuestions}
        </button>
        <button type="button" className={SECONDARY} onClick={onSteps}>
          {RW.straightToSteps}
        </button>
      </div>
    </div>
  );
}

const questions = (RW: ProposalWords) =>
  [
    { key: "love", label: RW.love, hint: RW.loveHint },
    { key: "offer", label: RW.offer, hint: "" },
    { key: "why", label: RW.whyHere, hint: "" },
  ] as const;

export function YourWordsScreen({
  season,
  onChange,
}: {
  season: SeasonState;
  onChange: (next: SeasonState) => void;
}) {
  const RW = useProposalWords();
  const set = (key: "love" | "offer" | "why", value: string) => onChange({ ...season, ownWords: { ...season.ownWords, [key]: value } });
  return (
    <div className="grid gap-4">
      <div>
        <h2 id="rp-your-words" tabIndex={-1} className={`${H2} outline-none`}>{RW.yourWordsTitle}</h2>
        <p className={`${LEDE} mt-1`}>{RW.yourWordsLede}</p>
      </div>
      <p className="text-sm font-semibold text-notice" data-words-kept="">
        {RW.yourWordsKept}
      </p>
      <p className="text-sm text-foreground" data-any-language="">
        {RW.anyLanguage}
      </p>
      {questions(RW).map((q) => (
        <div key={q.key} className={`${PANEL} grid gap-2`}>
          <GrowingText id={`own-${q.key}`} label={q.label} placeholder={q.hint || undefined} value={season.ownWords[q.key]} onValue={(v) => set(q.key, v)} max={OWN_WORDS_MAX} minRows={3} mic />
        </div>
      ))}
    </div>
  );
}

/** Back and "Pick the roles", drawn in the sticky step bar so no bar ever hides them. */
export function YourWordsActions({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const RW = useProposalWords();
  return (
    <div className="flex items-center justify-between gap-2" data-yours-actions="">
      <button type="button" className={SECONDARY} onClick={onBack}>
        {RW.back}
      </button>
      <button type="button" className={PRIMARY} onClick={onNext}>
        {RW.onToRoles}
      </button>
    </div>
  );
}

/** The member door's agent side for one role (0374): a member proposes an agent they keep. */
export function agentProposalHref(roleId: string): string {
  const q = new URLSearchParams({ agent: "1", role: roleId });
  return `/role-proposals/new?${q.toString()}`;
}
