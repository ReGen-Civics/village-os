/**
 * THE APPLICANT AUDIENCE'S PANEL, under "Who it is for" on a letter (the lead, 1 Dec 2026, option A): the roles to
 * write to, or the people chosen by name from the proposals, and the stages to take. Drawn only when the letters read
 * sent the applicant choices, which it does only for a person who holds the applicant desk as well as the village's
 * letters (server/routes/commsLetters.ts).
 *
 * People are listed in the order their proposals arrived, and a search only narrows the list by name. Nothing here
 * ranks, scores or suggests anybody: the person writing chooses.
 */
import { useMemo, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { APPLICANT_STAGES, type ApplicantPick, type ApplicantStage } from "@shared/comms/letters";
import MicInput from "@/components/form/MicInput";
import type { ApplicantChoices } from "./lettersApi";

const chip = "inline-flex min-h-11 items-center gap-1 rounded-full border px-3 text-sm";
const off = `${chip} border-border bg-card text-foreground`;
const on = `${chip} border-foreground bg-foreground text-background`;

export interface ApplicantPicked {
  roleIds: string[];
  refs: string[];
  stages: ApplicantStage[];
}

/** A list with one value added or taken away. */
export function toggled<T>(list: readonly T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export default function ApplicantAudience({
  pick,
  choices,
  value,
  onChange,
}: {
  pick: ApplicantPick;
  choices: ApplicantChoices;
  value: ApplicantPicked;
  onChange: (next: ApplicantPicked) => void;
}) {
  const { t } = useLingui();
  const [search, setSearch] = useState("");
  const stageWords: Record<ApplicantStage, string> = {
    received: t({ message: "Received", context: "Letters, applicant audience: a stage" }),
    shortlisted: t({ message: "Shortlisted", context: "Letters, applicant audience: a stage" }),
    accepted: t({ message: "Accepted", context: "Letters, applicant audience: a stage" }),
    declined: t({ message: "Declined", context: "Letters, applicant audience: a stage" }),
  };
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? choices.people.filter((p) => p.name.toLowerCase().includes(q)) : choices.people;
  }, [choices.people, search]);

  return (
    <div className="mt-2 space-y-3 rounded-lg border border-border bg-muted p-3" data-applicant-audience={pick}>
      {pick === "roles" &&
        (choices.roles.length ? (
          <div>
            <p className="font-medium"><Trans context="Letters, applicant audience">Which roles</Trans></p>
            <div className="mt-1 flex flex-wrap gap-2">
              {choices.roles.map((r) => {
                const picked = value.roleIds.includes(r.id);
                return (
                  <button key={r.id} type="button" aria-pressed={picked} className={picked ? on : off} onClick={() => onChange({ ...value, roleIds: toggled(value.roleIds, r.id) })} data-applicant-role={r.id}>
                    {r.name} · {r.count}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground"><Trans context="Letters, applicant audience">Nobody has proposed for a role yet.</Trans></p>
        ))}

      {pick === "people" && (
        <div>
          <label className="block font-medium" htmlFor="letter-applicant-search">
            <Trans context="Letters, applicant audience">Choose people from the proposals</Trans>
          </label>
          <MicInput
            id="letter-applicant-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t({ message: "Find a name", context: "Letters, applicant audience: search placeholder" })}
            frameClassName="mt-1 sm:max-w-sm"
            className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
          />
          <ul className="mt-2 max-h-64 divide-y divide-border overflow-auto rounded-lg border border-border bg-card" aria-label={t({ message: "The proposals, in the order they arrived", context: "Letters, applicant audience: aria-label" })}>
            {shown.map((p) => (
              <li key={p.ref}>
                <label className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
                  <span className="flex items-center gap-2">
                    <input type="checkbox" checked={value.refs.includes(p.ref)} onChange={() => onChange({ ...value, refs: toggled(value.refs, p.ref) })} data-applicant-ref={p.ref} />
                    <span className="text-foreground">{p.name || t({ message: "No name given", context: "Letters, applicant audience" })}</span>
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {p.roles.join(", ")}
                    {p.roles.length ? " · " : ""}
                    {stageWords[p.stage]}
                  </span>
                </label>
              </li>
            ))}
            {shown.length === 0 && (
              <li className="px-3 py-2 text-muted-foreground"><Trans context="Letters, applicant audience">No proposal matches that name.</Trans></li>
            )}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">
            <Trans context="Letters, applicant audience">{value.refs.length} chosen.</Trans>
          </p>
        </div>
      )}

      <div>
        <p className="font-medium"><Trans context="Letters, applicant audience">Where they are</Trans></p>
        <div className="mt-1 flex flex-wrap gap-2">
          {APPLICANT_STAGES.map((st) => {
            const picked = value.stages.includes(st);
            return (
              <button key={st} type="button" aria-pressed={picked} className={picked ? on : off} onClick={() => onChange({ ...value, stages: toggled(value.stages, st) })} data-applicant-stage={st}>
                {stageWords[st]}
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          <Trans context="Letters, applicant audience">Choose none to take every stage. Withdrawn and erased proposals are never listed.</Trans>
        </p>
      </div>
    </div>
  );
}
