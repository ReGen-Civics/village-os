/**
 * THE CHOOSER'S SECTIONS AND ITS ONE LINE (the lead's pick C, 7 Dec 2026). The desk shows who a letter goes to now in
 * one line with Change; Change opens the choices as short sections, with a search. Each choice is the same string
 * `deskAudience.ts` reads, so what is saved and sent is unchanged.
 *
 * A number beside a choice is its group's size, said as a size ("22 walking", "18 came", "7 proposed"). Who a letter
 * reaches is what Check who it reaches counts, which only those who said yes to letters. Pure.
 */
import type { ApplicantPicked } from "@shared/comms/letters";
import type { LettersAnswer } from "@/components/admin/comms/lettersApi";
import { applicantPickOf, type AudienceValue } from "./deskAudience";
import type { TowerWords } from "./towerWords";

export interface AudienceOption {
  value: AudienceValue;
  label: string;
  /** The group's size in words, or absent where the read sent none. */
  size?: string;
}

export interface AudienceSection {
  key: "yes" | "path" | "gathering" | "applicants";
  title: string;
  options: AudienceOption[];
}

type Choices = LettersAnswer["choices"];

/** A gathering's start as its day: `YYYY-MM-DD`. */
const dayOf = (startsAt: string) => startsAt.slice(0, 10);

/**
 * The sections, in the desk's order. Gatherings newest first by their start. The applicant section is there only when
 * the read sent its choices, or for a letter to applicants opened without them (shown, never changeable).
 */
export function audienceSections(choices: Choices, words: TowerWords, opts: { lockedApplicants?: boolean } = {}): AudienceSection[] {
  const out: AudienceSection[] = [
    {
      key: "yes",
      title: words.whoYes,
      options: [
        { value: "members", label: words.whoMembers },
        { value: "everyone", label: words.whoEveryone },
      ],
    },
  ];
  if (choices.paths.length > 0) {
    out.push({
      key: "path",
      title: words.whoPath,
      options: choices.paths.map((p) => ({ value: `path:${p.id}`, label: p.label, ...(typeof p.size === "number" ? { size: words.sizeWalking(p.size) } : {}) })),
    });
  }
  if (choices.gatherings.length > 0) {
    const newestFirst = [...choices.gatherings].sort((a, b) => b.startsAt.localeCompare(a.startsAt) || a.id.localeCompare(b.id));
    out.push({
      key: "gathering",
      title: words.whoGathering,
      options: newestFirst.map((g) => ({
        value: `gathering:${g.id}`,
        label: words.gatheringOn(g.title, dayOf(g.startsAt)),
        ...(typeof g.size === "number" ? { size: g.came ? words.sizeCame(g.size) : words.sizeSaidYes(g.size) } : {}),
      })),
    });
  }
  const applicants = choices.applicants ?? null;
  if (applicants || opts.lockedApplicants) {
    out.push({
      key: "applicants",
      title: words.whoApplicants,
      options: [
        { value: "applicants:all", label: words.whoApplicantsAll, ...(applicants ? { size: words.sizeProposed(applicants.people.length) } : {}) },
        { value: "applicants:roles", label: words.whoApplicantsRoles },
        { value: "applicants:people", label: words.whoApplicantsPeople },
      ],
    });
  }
  return out;
}

/** The sections narrowed to the choices whose words hold the search, case and accents aside. Empty sections go. */
export function filterSections(sections: readonly AudienceSection[], query: string): AudienceSection[] {
  const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const q = fold(query.trim());
  if (!q) return [...sections];
  return sections
    .map((s) => (fold(s.title).includes(q) ? s : { ...s, options: s.options.filter((o) => fold(o.label).includes(q)) }))
    .filter((s) => s.options.length > 0);
}

/** Who the letter goes to now, in one line. */
export function audienceSummary(value: AudienceValue, choices: Choices, picked: ApplicantPicked, words: TowerWords): string {
  if (value === "members") return words.whoMembers;
  if (value === "everyone") return words.whoEveryone;
  const pick = applicantPickOf(value);
  if (pick === "all") return words.whoApplicantsAll;
  if (pick === "roles") {
    const names = picked.roleIds.map((id) => choices.applicants?.roles.find((r) => r.id === id)?.name).filter((x): x is string => !!x);
    return names.length > 0 ? words.whoForRoles(names.join(", ")) : words.whoApplicantsRoles;
  }
  if (pick === "people") return picked.refs.length > 0 ? words.whoChosen(picked.refs.length) : words.whoApplicantsPeople;
  if (value.startsWith("path:")) {
    const p = choices.paths.find((x) => `path:${x.id}` === value);
    return p ? words.whoOnPath(p.label) : words.whoPath;
  }
  if (value.startsWith("gathering:")) {
    const g = choices.gatherings.find((x) => `gathering:${x.id}` === value);
    return g ? words.whoAtGathering(words.gatheringOn(g.title, dayOf(g.startsAt))) : words.whoGathering;
  }
  return words.whoMembers;
}
