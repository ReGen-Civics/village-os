/**
 * THE SAME APPLICATION SENT AGAIN (hostile-edges QA, 15 Nov 2026).
 *
 * On a local 1.3.9 boot one address sent the same application for the same
 * role three times (a double tap, then a resend) and the desk held three
 * copies, each confirmed and each asking the circle again. So while an
 * application from an address is waiting for the village, another one for the
 * same role is not kept.
 *
 * WHAT THE SENDER IS TOLD is what any send is told, because the form is public
 * and a different answer would let anybody learn whether an address has
 * applied for a role. The person behind the address learns it from their own
 * inbox: this short email, to that address alone, says the application is
 * already in and nothing more needs sending.
 *
 * ROLE BY ROLE. What is not kept again is the role already waiting, and nothing
 * else: an application that also names other roles is kept for those
 * (`alreadyWaiting`, `forRolesOnly`). A full proposal is a different application
 * from the conversation it follows, so it is kept whole beside it, and the
 * conversation stays as it is.
 *
 * Pure words, so the server and a test read the same ones.
 */
import { wordsIn, type ApplicantLanguage } from "./applicantWords";
import { roleTermsOf, type OpenProposalBody } from "./openProposals";

/** The roles of a new application that one of these waiting ones already covers, in the order the new one names them. */
export function alreadyWaiting(waiting: ReadonlyArray<Pick<OpenProposalBody, "kind" | "roles">>, sent: Pick<OpenProposalBody, "kind" | "roles">): string[] {
  const same = waiting.filter((w) => sent.kind === "conversation" || w.kind !== "conversation");
  return sent.roles.map((r) => r.roleId).filter((id) => same.some((w) => w.roles.some((r) => r.roleId === id)));
}

/**
 * An application without the roles in `without`, every other answer as it was sent. The role that comes first now has
 * its terms where a first role's are kept (shared/openProposals.ts, `OpenProposalRole`), and a role left alone keeps
 * none of its own beside them.
 *
 * What the person will deliver, and the season goals it serves, are the whole proposal's (the lead, 18 Nov 2026;
 * `deliverablesOf` in server/lib/openProposalDecide.ts splits by the same rule). The form files them under the first
 * role, so they move to the role that comes first now.
 */
export function forRolesOnly<B extends OpenProposalBody>(body: B, without: readonly string[]): B {
  const stays = (id: string) => !without.includes(id);
  const roles = body.roles.filter((r) => stays(r.roleId));
  if (!roles.length || roles.length === body.roles.length) return body;
  const first = roleTermsOf(body).find((t) => t.roleId === roles[0].roleId)!;
  const { card, payAsk: _ask, paySplit: _split, pieceSuggestions, ...rest } = body;
  const pct = first.commitmentPct;
  const pieces = (pieceSuggestions ?? []).filter((p) => stays(p.roleId));
  const firstMoon = (c: NonNullable<B["card"]>) => (c.roles.some((r) => stays(r.roleId) && r.firstMoon.length) ? [] : c.roles.filter((r) => !stays(r.roleId)).flatMap((r) => r.firstMoon));
  const cardRoles = (c: NonNullable<B["card"]>) => {
    const [moved, kept] = [firstMoon(c), c.roles.filter((r) => stays(r.roleId))];
    if (!moved.length) return kept;
    const own = kept.find((r) => r.roleId === roles[0].roleId);
    return [{ ...(own ?? { roleId: roles[0].roleId, moves: [] }), firstMoon: moved }, ...kept.filter((r) => r !== own)];
  };
  const serves = (c: NonNullable<B["card"]>) => {
    const to = roles[0].roleId;
    const kept = c.serves.filter((s) => !s.roleId || stays(s.roleId));
    const moved = c.serves.filter((s) => s.roleId && !stays(s.roleId) && !kept.some((k) => k.goalId === s.goalId && (!k.roleId || k.roleId === to)));
    return [...moved.filter((s, i) => moved.findIndex((m) => m.goalId === s.goalId) === i).map((s) => ({ ...s, roleId: to })), ...kept];
  };
  const alone = roles.map(({ commitmentPct: _pct, payAsk: _a, paySplit: _s, ...r }) => (!card && pct !== null ? { ...r, commitmentPct: pct } : r));
  return {
    ...rest,
    roles: roles.length > 1 ? roles : alone,
    ...(card
      ? { card: { ...card, ...(pct !== null ? { commitmentPct: pct } : {}), roles: cardRoles(card), serves: serves(card) } }
      : {}),
    ...(first.payAsk ? { payAsk: first.payAsk } : {}),
    ...(first.paySplit ? { paySplit: first.paySplit } : {}),
    ...(pieces.length ? { pieceSuggestions: pieces } : {}),
  } as B;
}

export const AGAIN_WORDS: Record<ApplicantLanguage, { subject: string; body(roles: string): string }> = {
  en: {
    subject: "We already have your proposal",
    body: (roles) =>
      `We already have your proposal for ${roles}, and it's waiting for the village. You don't need to send it again. ` +
      "The email we sent when it came in has the link to see where it is. If you didn't send it again, you can ignore this email.",
  },
  es: {
    subject: "Ya tenemos su propuesta",
    body: (roles) =>
      `Ya tenemos su propuesta para ${roles}, y está esperando a la aldea. No necesita enviarla otra vez. ` +
      "El correo que le enviamos cuando llegó tiene el enlace para ver dónde está. Si no la envió otra vez, puede ignorar este correo.",
  },
};

/** The email's subject and text, in the applicant's language. */
export function againLetter(i: { firstName: string | null; roleNames: readonly string[]; lang: ApplicantLanguage | null | undefined }): { subject: string; text: string } {
  const lang: ApplicantLanguage = i.lang === "es" ? "es" : "en";
  const w = wordsIn(lang);
  const words = AGAIN_WORDS[lang];
  return { subject: words.subject, text: [w.hello(i.firstName), "", words.body(w.list(i.roleNames) || w.aRole), ""].join("\n") };
}
