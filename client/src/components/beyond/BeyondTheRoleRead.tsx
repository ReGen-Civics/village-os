/**
 * BEYOND THE ROLE, READ (the lead, 1 Dec 2026; circle consent lane's read). Two readers:
 *
 *   reviewer  the people who decide, the welcoming role and the people asked: a quiet, folded block, placed before
 *             the circle's consent, with no count, no mark and nothing to answer on it
 *   own       the person themselves, on their proposal's page: their words back, read-only
 *
 * `answers` is what the server gave this reader (null for anyone else, and for an empty section). Null draws
 * NOTHING: no heading, no line, no box, so a section left empty never reads as anything about the person.
 */
import { BEYOND_KEYS, type BeyondAnswers } from "@shared/beyondTheRole";
import { useBeyondWords } from "./beyondWords";
import { useBeyondPrompts } from "./useBeyondPrompts";

export default function BeyondTheRoleRead({
  answers,
  mode,
  roles = [],
}: {
  answers: BeyondAnswers | null | undefined;
  /** `season`: offered back on the member's own season summary, outside the picture they share. */
  mode: "reviewer" | "own" | "season";
  /** The roles the proposal was for (the season mode names them). */
  roles?: readonly string[];
}) {
  const w = useBeyondWords();
  const prompts = useBeyondPrompts();
  const written = answers ? BEYOND_KEYS.filter((k) => answers[k].trim() !== "") : [];
  if (!answers || written.length === 0) return null;
  const list = (
    <div className="grid gap-3">
      {written.map((k) => (
        <div key={k} className="grid gap-1" data-beyond-answer={k}>
          <p className="text-sm text-muted-foreground">{prompts[k]}</p>
          <p className="whitespace-pre-wrap break-words text-foreground">{answers[k]}</p>
        </div>
      ))}
    </div>
  );
  if (mode === "season") {
    return (
      <section className="grid gap-3 rounded-2xl bg-card p-5 text-card-foreground shadow-sm" data-beyond-read="season">
        <div className="grid gap-1">
          <h3 className="font-display text-lg text-card-foreground">{w.seasonHeading}</h3>
          <p className="text-sm text-muted-foreground">{w.seasonFor(roles.join(", "))}</p>
        </div>
        {list}
      </section>
    );
  }
  if (mode === "own") {
    return (
      <section className="grid gap-3 rounded-xl border border-border bg-card p-4 text-foreground" data-beyond-read="own">
        <div className="grid gap-1">
          <h2 className="font-display text-lg text-foreground">{w.ownHeading}</h2>
          <p className="text-sm text-muted-foreground">{w.ownLine}</p>
        </div>
        {list}
      </section>
    );
  }
  return (
    <details className="rounded-xl border border-border bg-card p-4 text-foreground" data-beyond-read="reviewer">
      <summary className="cursor-pointer font-semibold">{w.readerHeading}</summary>
      <div className="mt-3">{list}</div>
    </details>
  );
}
