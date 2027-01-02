/**
 * SEAT SOMEBODY IN A ROLE, BY THE VILLAGE'S VOTE.
 *
 * `POST /api/governance/role-seats` has opened seat votes since R90, and no
 * screen could reach it. Since 0199 every seat carries a term, and a seat with
 * no date asked ends with the season (Rye, 2026-09-13/14), so the terms step
 * says when the seat would end while the author is still choosing, from the
 * same rule the route freezes onto the ballot.
 *
 * One entry of WIZARD_TYPE_CONFIGS, kept in its own file because wizardConfig.ts
 * sits at the monolith ratchet's threshold. Adding a proposal type is still an
 * entry in the config: this file is that entry, and wizardConfig.ts lists it.
 *
 * The id is the ballot's subject type, so the decision card's noun ("Who sits
 * in a role") is already in SUBJECT_NOUN.
 */
import { UserCheck } from "lucide-react";
import type { WizardTypeConfig } from "./wizardConfig";
import { atLeast, required } from "./wizardValidators";

export const ROLE_SEAT_TYPE: WizardTypeConfig = {
  id: "role_seat",
  group: "People", // i18n-ok: key, translated at draw time in wizardWords.ts
  icon: UserCheck,
  title: "Seat someone in a role", // i18n-ok: key, translated at draw time in wizardWords.ts
  description: "Ask the village to seat a member in one of its roles, until a date you pick or the end of the season.", // i18n-ok: key, translated at draw time in wizardWords.ts
  consequence:
    "Publishing opens the vote to the whole roll. If it carries, the member sits in the role from the day it takes effect until the end date, holding every power the role carries, and the village can vote the role back at any time.", // i18n-ok: key, translated at draw time in wizardWords.ts
  opensVote: true,
  publish: {
    path: "/api/governance/role-seats",
    body: (a) => ({
      userId: a.userId,
      roleId: a.roleId,
      reason: a.reason,
      // Sent only when picked: the route ends a seat with no date asked with the season.
      ...(String(a.termEndsOn ?? "").trim() ? { termEndsOn: String(a.termEndsOn).trim() } : {}),
    }),
  },
  steps: {
    about: { skip: true },
    subject: {
      label: "Member and role", // i18n-ok: key, translated at draw time in wizardWords.ts
      intro: "Who would sit, and in which role.", // i18n-ok: key, translated at draw time in wizardWords.ts
      fields: [
        { key: "userId", kind: "pick", source: "members", label: "Member", required: true, problem: required("A member") }, // i18n-ok: key, translated at draw time in wizardWords.ts
        {
          key: "roleId",
          kind: "pick",
          source: "roles",
          label: "Role", // i18n-ok: key, translated at draw time in wizardWords.ts
          required: true,
          problem: required("A role"), // i18n-ok: key, translated at draw time in wizardWords.ts
          help: "Whoever sits in this role can do everything it carries from the day the vote takes effect.", // i18n-ok: key, translated at draw time in wizardWords.ts
        },
      ],
    },
    details: {
      label: "Why this person", // i18n-ok: key, translated at draw time in wizardWords.ts
      intro: "What makes this person the right one for this role.", // i18n-ok: key, translated at draw time in wizardWords.ts
      fields: [
        {
          key: "reason",
          kind: "textarea",
          rows: 6,
          maxLength: 2000,
          label: "Why this person", // i18n-ok: key, translated at draw time in wizardWords.ts
          placeholder:
            "He has run the tool library's lending desk every Saturday since spring, and the stewards already send him the questions it gets.", // i18n-ok: key, translated at draw time in wizardWords.ts
          help: "The whole roll reads this before voting.", // i18n-ok: key, translated at draw time in wizardWords.ts
          required: true,
          problem: atLeast(40, "The case for it"), // i18n-ok: key, translated at draw time in wizardWords.ts
        },
      ],
    },
    terms: {
      label: "For how long", // i18n-ok: key, translated at draw time in wizardWords.ts
      intro: "Every role has an end. Leave the date empty and the role ends with the season.", // i18n-ok: key, translated at draw time in wizardWords.ts
      fields: [
        {
          key: "termEndsOn",
          kind: "seatTerm",
          roleKey: "roleId",
          label: "End date", // i18n-ok: key, translated at draw time in wizardWords.ts
          help: "A steward role can end no later than the season's end. Any other role can run as long as the village wants.", // i18n-ok: key, translated at draw time in wizardWords.ts
          tip: "Roles come back to the village. A role running past four seasons carries a caution on the ballot, and the vote can still carry it.", // i18n-ok: key, translated at draw time in wizardWords.ts
        },
      ],
    },
  },
};
