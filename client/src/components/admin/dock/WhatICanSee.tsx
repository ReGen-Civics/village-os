import { ChevronDown } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";

/** What decides what she can see and do, as the status route says it (server/routes/adminHelper.ts). */
export interface GuideSight {
  /** The village's dock is on (`rules.wide`): every setting but a sealed one, and the team's comments on proposals. */
  wide: boolean;
  /** Its money dial is on too (`rules.moneyDials`): she may prepare a village-wide money setting. */
  money: boolean;
  /** Sera answers: she is handed settings and the org chart's shape, and no proposal (server/lib/adminHelperSera.ts). */
  sera: boolean;
}

/**
 * WHAT I CAN SEE: what the guide reads, never reads, may prepare, and leaves to people, behind one press (the coordinator,
 * 23 Dec 2026: her greeting and the first thing waiting stay open, and this no longer opens on every page).
 *
 * The ONE place these sentences live. Each is true to the code as it stands, and `whatICanSee.test.tsx` holds it there: her readers (`HELPER_TOOLS`, `COMMENTS_TOOL`), what they leave
 * out (server/lib/guideApplications.ts), the settings she may see and prepare (shared/adminHelper.ts), the changes she
 * may draft (server/lib/guideFiling.ts) and the acts she may prepare (shared/guideActs.ts). A reader or an act added
 * there without its words here fails that test by name.
 *
 * `quiet` is the person's own "Brief and quiet": the same facts, and no sentence about herself.
 */
export function WhatICanSee({ wide, money, sera, quiet = false }: GuideSight & { quiet?: boolean }) {
  const { t } = useLingui();
  const say = (warm: string, brief: string) => (quiet ? brief : warm);
  const lists: Array<{ key: string; title: string; lines: string[] }> = [
    {
      key: "reads",
      title: say(t({ message: "I read", context: "guide, what I can see, a list's name" }), t({ message: "Reads", context: "guide, what I can see, a list's name, brief" })),
      lines: [
        wide
          ? t({ message: "Settings, help text and the shape of the org chart. Never who holds a role.", context: "guide, what I can see: what she reads" })
          : t({ message: "Settings that are not about money or choosing people, help text, and the shape of the org chart. Never who holds a role.", context: "guide, what I can see: what she reads while the village's dock is off" }),
        ...(sera ? [] : [t({ message: "The proposals you can open at the Gate: who sent each one, what they wrote, and where it stands.", context: "guide, what I can see: what she reads" })]),
        ...(wide && !sera ? [t({ message: "Your team's comments and written notes on them.", context: "guide, what I can see: what she reads, after the proposals" })] : []),
      ],
    },
    {
      key: "never",
      title: say(t({ message: "I never read", context: "guide, what I can see, a list's name" }), t({ message: "Never reads", context: "guide, what I can see, a list's name, brief" })),
      lines: [
        ...(sera
          ? [t({ message: "Proposals, or your team's comments on them.", context: "guide, what I can see: what Sera never reads" })]
          : wide
            ? []
            : [t({ message: "Your team's comments on a proposal.", context: "guide, what I can see: what she never reads while the village's dock is off" })]),
        t({ message: "A setting that can hold a key or somebody's private details.", context: "guide, what I can see: what she never reads" }),
        ...(sera
          ? [t({ message: "The terms or pay of a role.", context: "guide, what I can see: what Sera never reads" })]
          : [
              t({ message: "A voice recording, a score, or how anybody voted.", context: "guide, what I can see: what she never reads" }),
              t({ message: "The terms or pay of a role or a proposal.", context: "guide, what I can see: what she never reads" }),
              t({ message: "The contact details or references on a proposal.", context: "guide, what I can see: what she never reads" }),
            ]),
      ],
    },
    {
      key: "prepares",
      title: say(t({ message: "I can prepare, for you to press", context: "guide, what I can see, a list's name" }), t({ message: "Prepares, for your press", context: "guide, what I can see, a list's name, brief" })),
      lines: [
        wide && money
          ? say(
              t({ message: "A change to a setting, money settings among them. Not where money goes, choosing people, agents or my own switches.", context: "guide, what I can see: what she may prepare, the village's money dial on" }),
              t({ message: "A change to a setting, money settings among them. Not where money goes, choosing people, agents or the guide's own switches.", context: "guide, what I can see: what she may prepare, the village's money dial on, brief" }),
            )
          : say(
              t({ message: "A change to a setting. Not one about money, choosing people, agents or my own switches.", context: "guide, what I can see: what she may prepare" }),
              t({ message: "A change to a setting. Not one about money, choosing people, agents or the guide's own switches.", context: "guide, what I can see: what she may prepare, brief" }),
            ),
        ...(wide ? [t({ message: "For your review page: a new question and answer, or a module's switch. Not a module that carries money.", context: "guide, what I can see: what she may prepare" })] : []),
        ...(wide && !sera ? [t({ message: "On a proposal you may act on: an invitation, a refusal, the next step, a letter or a note.", context: "guide, what I can see: what she may prepare" })] : []),
        t({ message: "Nothing is saved, sent or moved until you press.", context: "guide, what I can see: after what she may prepare" }),
      ],
    },
    {
      key: "yours",
      title: t({ message: "Always yours", context: "guide, what I can see, a list's name: what stays with people" }),
      lines: [
        say(
          t({ message: "Choosing people. I never rank, score or recommend anybody.", context: "guide, what I can see: what stays with people" }),
          t({ message: "Choosing people. No ranking, scoring or recommending.", context: "guide, what I can see: what stays with people, brief" }),
        ),
        wide
          ? say(
              t({ message: "Money, votes and signatures. I can explain and suggest, and a person acts.", context: "guide, what I can see: what stays with people" }),
              t({ message: "Money, votes and signatures. Suggestions only, and a person acts.", context: "guide, what I can see: what stays with people, brief" }),
            )
          : t({ message: "Money, votes and signatures.", context: "guide, what I can see: what stays with people while the village's dock is off" }),
      ],
    },
  ];
  return (
    <details className="group" data-testid="guide-sight">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 text-sm font-medium text-foreground underline underline-offset-4 [&::-webkit-details-marker]:hidden">
        <Trans context="guide, opens what she reads, never reads and may prepare">What I can see</Trans>
        <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 text-sm text-muted-foreground" data-testid="guide-reads">
        {lists.map((l) => (
          <div key={l.key} data-guide-sight={l.key}>
            <p className="font-semibold text-foreground">{l.title}</p>
            <ul className="list-disc space-y-1 pl-5">
              {l.lines.map((line) => <li key={line}>{line}</li>)}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}
