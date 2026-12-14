/**
 * AN EDIT KEEPS THE ANSWERS THE FORM DOESN'T SHOW (the coordinator, 14 Dec 2026, after a render of the edit form).
 *
 * The applicant changes a sent application on today's form (fireflyPath/applyEdit.ts), and the form sends back every
 * answer it asks. An application sent through an older form, or outside the form, can hold answers today's form never
 * asks, and a save would empty them: the form sends each role's note as "", the card's love-letter tick unticked, its
 * hours blank, each role's moves empty, its terms with no note, only the first role's card, and each first-moon goal
 * without its moves or date. So a save that took off only a photo listed "What you bring to each role" and "Your role
 * card" among the changes, and the live answers lost words the applicant never saw.
 *
 * Here those answers stay as they were: what the form shows is the applicant's to change, and what it doesn't show is
 * kept. Nothing here reads or changes an answer the form asks.
 */
import type { FirstMoonGoal, OpenProposalCard } from "./openProposalCard";
import type { OpenProposalRole } from "./openProposals";

/** One JSON text for a value, its object keys sorted, so the same answers in another order read the same. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** What of a card today's form shows and sends back, for the roles the sent card names. */
function shownOf(card: OpenProposalCard, roleIds: readonly string[]): string {
  return canonical({
    roles: roleIds.map((id) => (card.roles.find((r) => r.roleId === id)?.firstMoon ?? []).map((g) => ({ quest: g.quest, doneWhen: g.doneWhen, serves: g.serves ?? "" }))),
    timeZone: card.timeZone ?? "",
    windows: card.windows ?? [],
    earliestStart: card.earliestStart ?? "",
    commitmentPct: card.commitmentPct ?? null,
    answers: card.terms?.answers ?? null,
    nda: card.agreed.nda,
  });
}

/** A first-moon goal with the moves and date it had, when the form sent it back without them. */
function goalKept(sent: FirstMoonGoal, was: readonly FirstMoonGoal[]): FirstMoonGoal {
  const old = was.find((g) => g.quest === sent.quest);
  const moves = sent.moves || old?.moves;
  const date = sent.date || old?.date;
  return { quest: sent.quest, doneWhen: sent.doneWhen, ...(moves ? { moves } : {}), ...(sent.serves ? { serves: sent.serves } : {}), ...(date ? { date } : {}) };
}

/**
 * The card an edit stores. Nothing the form shows changed: the card as it was, word for word. Something changed: the
 * sent card, carrying what the form never asks from the card as it was (`hours`, the love-letter tick, the terms when
 * no setting is answered, each role's moves, each goal's moves and date, and the card and goals of every role still
 * on the application that the form did not send).
 */
export function keepCardUnshown(was: OpenProposalCard | undefined, sent: OpenProposalCard, stillNamed: ReadonlySet<string>): OpenProposalCard {
  if (!was) return sent;
  const sentIds = sent.roles.map((r) => r.roleId);
  if (shownOf(was, sentIds) === shownOf(sent, sentIds)) return was;
  const wasRole = new Map(was.roles.map((r) => [r.roleId, r]));
  const roles: OpenProposalCard["roles"] = sent.roles.map((r) => {
    const old = wasRole.get(r.roleId);
    if (!old) return r;
    return { roleId: r.roleId, moves: r.moves.length ? r.moves : old.moves, firstMoon: r.firstMoon.map((g) => goalKept(g, old.firstMoon)) };
  });
  const others = was.roles.filter((r) => stillNamed.has(r.roleId) && !sentIds.includes(r.roleId));
  roles.push(...others);
  const otherIds = new Set(others.map((r) => r.roleId));
  const serves = [...sent.serves, ...was.serves.filter((s) => s.roleId && otherIds.has(s.roleId))];
  const terms = sent.terms?.answers ? sent.terms : (was.terms ?? sent.terms);
  return {
    roles,
    serves,
    hours: was.hours,
    ...(sent.commitmentPct !== undefined ? { commitmentPct: sent.commitmentPct } : {}),
    agreed: { loveLetter: was.agreed.loveLetter, nda: sent.agreed.nda },
    ...(sent.timeZone ? { timeZone: sent.timeZone } : {}),
    ...(sent.windows ? { windows: sent.windows } : {}),
    ...(sent.earliestStart ? { earliestStart: sent.earliestStart } : {}),
    ...(terms ? { terms } : {}),
  };
}

/**
 * Each role's note, which today's form never asks: one sent empty keeps the note the role had. A note sent with words
 * is the applicant's answer and stands.
 */
export function keepRoleNotes<R extends OpenProposalRole>(was: readonly OpenProposalRole[], sent: readonly R[]): R[] {
  const notes = new Map(was.map((r) => [r.roleId, r.note]));
  return sent.map((r) => {
    const note = notes.get(r.roleId);
    return r.note || !note ? r : { ...r, note };
  });
}
