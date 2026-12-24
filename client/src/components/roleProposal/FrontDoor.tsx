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
import { useLingui } from "@lingui/react/macro";
import { Link } from "wouter";
import GrowingText from "@/components/sessions/GrowingText";
import { operationsRoleName, opsPartner } from "@shared/roleProposalHonesty";
import { useGuideName } from "@/hooks/useGuideName";
import { OWN_WORDS_MAX } from "@shared/roleProposals";
import type { OrgView } from "./StepRoles";
import type { SeasonState } from "./StepSeason";
import { FOCUS, H2, LEDE, PANEL, PRIMARY, SECONDARY } from "./parts";
import { useProposalWords } from "@/components/roleProposal/proposalWordsMirror";

/** A role this member has asked for already, and the page that says where it stands. */
export interface AskedRole {
  name: string;
  href: string;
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
  const { t } = useLingui();
  // The guide is the village's assistant; the Ops role only fills open parts with the member.
  const guide = useGuideName();
  const ops = org === null ? null : opsPartner(operationsRoleName(org !== "failed" ? org.roles : []));
  const who = guide.name;
  const roles = keep.join(", ");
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
