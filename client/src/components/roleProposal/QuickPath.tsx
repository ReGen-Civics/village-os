/**
 * The front door of a role proposal, and the three questions in the member's
 * own words.
 *
 * Three ways in, the shortest first. Somebody who holds a role and has changed
 * nothing keeps it as it is: their season (an aim and one goal, which every
 * proposal needs), then send. Anybody may start with three questions, or go
 * straight to the steps. The three answers are typed here and saved as typed.
 * The guide does not write them, and no way in clears anything already written.
 *
 * Its words are drawn here and nowhere else, so they are written here.
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { Link, useLocation } from "wouter";
import GrowingText from "@/components/sessions/GrowingText";
import { operationsRoleName } from "@shared/roleProposalHonesty";
import { useGuideName } from "@/hooks/useGuideName";
import { NEXT_SEASON_HREF, OWN_WORDS_MAX } from "@shared/roleProposals";
import type { discardDraft } from "./proposalApi";
import type { OrgView } from "./StepRoles";
import type { SeasonState } from "./StepSeason";
import { STEPS, type StepKey } from "./proposalWords";
import { FOCUS, H2, LEDE, PANEL, PRIMARY, QUIET, SECONDARY } from "./parts";
import { useProposalWords } from "@/components/roleProposal/proposalWordsMirror";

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

/** An address that names a step is on the steps, whichever way in it also names. */
export const stepInUrl = (): boolean => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("step");

/** The address says where the member is, so a reload or a kept link opens the same screen. No step before the steps. */
export function rememberPlace(path: ProposalPath, step: StepKey | null): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.searchParams.set("path", path);
  if (step) url.searchParams.set("step", step);
  else url.searchParams.delete("step");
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

export function WelcomeScreen({
  org,
  keep,
  others,
  asked,
  onKeep,
  onStart,
  onSteps,
  onDiscard,
}: {
  org: OrgView | null | "failed";
  /** The names of the roles on this proposal, where it is one whole agreement just as the member holds it now. Empty offers no keeping. */
  keep: readonly string[];
  /** The names of the roles they hold that are not on it and not asked for yet. */
  others: readonly string[];
  asked: readonly AskedRole[];
  onKeep: () => void;
  onStart: () => void;
  onSteps: () => void;
  /** Throws the draft away. Null while there is nothing in it to throw away. */
  onDiscard: (() => ReturnType<typeof discardDraft>) | null;
}) {
  const RW = useProposalWords();
  const { t } = useLingui();
  // The guide is the village's assistant; the Ops role only fills open parts with the member.
  const guide = useGuideName();
  const ops = org === null ? null : (operationsRoleName(org !== "failed" ? org.roles : []) ?? RW.opsRole);
  const who = guide.name;
  const roles = keep.join(", ");
  const also = others.join(", ");
  return (
    <div className="grid gap-4">
      <h2 id="rp-welcome" tabIndex={-1} className={`${H2} outline-none`}>{t({ message: "Let's draft your roles", context: "role proposal: welcomeTitle" })}</h2>
      {/* "You already asked for Kitchen Keeper. See where it stands", once for each, so nobody asks twice. */}
      {asked.length > 0 && (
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
      )}
      {roles && (
        <section className={`${PANEL} grid gap-3`} data-keep="">
          <p className="font-medium text-foreground">{t({ message: `Already on this proposal: ${roles}.`, context: "role proposal: onProposal, the names of the roles the member holds" })}</p>
          <p className={LEDE}>{t({ message: "To carry on as you are, write your aim and one goal for the season, then send it.", context: "role proposal: keepLine" })}</p>
          <button type="button" className={PRIMARY} onClick={onKeep}>
            {keep.length === 1
              ? t({ message: "Keep my role as it is", context: "role proposal: keepRole" })
              : t({ message: "Keep my roles as they are", context: "role proposal: keepRole, several" })}
          </button>
        </section>
      )}
      {also && <p className={LEDE}>{t({ message: `You also hold ${also}. One proposal carries one set of terms, so send this one first, then start the next.`, context: "role proposal: the front door, the roles they hold on other terms" })}</p>}
      <p className={LEDE}>{t({ message: "Answer three short questions first, or go straight to the seven steps. It saves as you go, so you can stop and come back.", context: "role proposal: welcomeLede" })}</p>
      {guide.loaded && ops !== null && (
        <p className={LEDE}>
          {t({ message: `Your guide here is ${who}.`, context: "role proposal: guideHere" })} {t({ message: `Anything left open, you fill in together with ${ops}.`, context: "role proposal: opsFillsOpen" })}
        </p>
      )}
      <div className="grid gap-2">
        <button type="button" className={roles ? SECONDARY : PRIMARY} onClick={onStart}>
          {t({ message: "Start with three questions", context: "role proposal: startQuestions" })}
        </button>
        <button type="button" className={SECONDARY} onClick={onSteps}>
          {t({ message: "Go straight to the steps", context: "role proposal: straightToSteps" })}
        </button>
      </div>
      {onDiscard && <Discard onDiscard={onDiscard} />}
    </div>
  );
}

/** The way out of a draft that has no way on: a season that is over, roles asked for elsewhere, or a change of mind. Asked twice, since it goes for good. */
function Discard({ onDiscard }: { onDiscard: () => ReturnType<typeof discardDraft> }) {
  const { t } = useLingui();
  const [sure, setSure] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [, leaveFor] = useLocation();
  if (!sure) {
    return (
      <button type="button" className={`${QUIET} -ml-3 justify-self-start`} onClick={() => setSure(true)}>
        {t({ message: "Throw this draft away", context: "role proposal: the front door" })}
      </button>
    );
  }
  return (
    <div className="grid gap-2" data-discard="">
      <p role="status" className="text-sm text-foreground">
        {said ?? t({ message: "What you wrote on this draft goes for good.", context: "role proposal: the front door, before a draft is thrown away" })}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={SECONDARY}
          onClick={() =>
            void onDiscard().then((r) => {
              // The page it leads to starts a fresh one, for the season and the roles there are now.
              if (r.ok) leaveFor(NEXT_SEASON_HREF);
              else setSaid(r.error);
            })
          }
        >
          {t({ message: "Throw it away and start again", context: "role proposal: the front door" })}
        </button>
        <button type="button" className={SECONDARY} onClick={() => setSure(false)}>
          {t({ message: "Keep it", context: "role proposal: the front door, a draft" })}
        </button>
      </div>
    </div>
  );
}

export function YourWordsScreen({
  season,
  onChange,
}: {
  season: SeasonState;
  onChange: (next: SeasonState) => void;
}) {
  const RW = useProposalWords();
  const { t } = useLingui();
  const questions = [
    { key: "love", label: t({ message: "What do you love doing?", context: "role proposal: love" }), hint: t({ message: "A ramble is welcome. Speak it if that is easier.", context: "role proposal: loveHint" }) },
    { key: "offer", label: t({ message: "What would you offer the village?", context: "role proposal: offer" }), hint: undefined },
    { key: "why", label: t({ message: "Why here, why now?", context: "role proposal: whyHere" }), hint: undefined },
  ] as const;
  return (
    <div className="grid gap-4">
      <div>
        <h2 id="rp-your-words" tabIndex={-1} className={`${H2} outline-none`}>{t({ message: "In your words", context: "role proposal: yourWordsTitle" })}</h2>
        <p className={`${LEDE} mt-1`}>{t({ message: "Write the way you talk. These stay exactly as you wrote them.", context: "role proposal: yourWordsLede" })}</p>
      </div>
      <p className="text-sm font-semibold text-notice" data-words-kept="">
        {t({ message: "Your words, kept as you wrote them", context: "role proposal: yourWordsKept" })}
      </p>
      <p className="text-sm text-foreground" data-any-language="">
        {RW.anyLanguage}
      </p>
      {questions.map((q) => (
        <div key={q.key} className={`${PANEL} grid gap-2`}>
          <GrowingText
            id={`own-${q.key}`}
            label={q.label}
            placeholder={q.hint}
            value={season.ownWords[q.key]}
            onValue={(v) => onChange({ ...season, ownWords: { ...season.ownWords, [q.key]: v } })}
            max={OWN_WORDS_MAX}
            minRows={3}
            mic
          />
        </div>
      ))}
    </div>
  );
}

/** Back and "Pick the roles", drawn in the sticky step bar so no bar ever hides them. */
export function YourWordsActions({ onBack, onNext }: { onBack: () => void; onNext: () => void }) {
  const RW = useProposalWords();
  const { t } = useLingui();
  return (
    <div className="flex items-center justify-between gap-2" data-yours-actions="">
      <button type="button" className={SECONDARY} onClick={onBack}>
        {RW.back}
      </button>
      <button type="button" className={PRIMARY} onClick={onNext}>
        {t({ message: "Pick the roles", context: "role proposal: onToRoles" })}
      </button>
    </div>
  );
}

/** The member door's agent side for one role (0374): a member proposes an agent they keep. */
export function agentProposalHref(roleId: string): string {
  const q = new URLSearchParams({ agent: "1", role: roleId });
  return `/role-proposals/new?${q.toString()}`;
}
