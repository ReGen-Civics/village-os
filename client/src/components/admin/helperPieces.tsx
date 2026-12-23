/**
 * THE PIECES THE GUIDE'S TWO SURFACES SHARE: the helper panel
 * (AdminHelperPanel.tsx) and the guide's dock (dock/GuideDock.tsx), which
 * grew from it. Moved out of the panel whole, words and classes unchanged, so
 * both draw the same proposal card, the same off states and the same
 * remembered pick of who answers.
 *
 * Paints with the sheet tokens only (bg-card, text-foreground, border-border,
 * bg-muted, bg-primary), so it follows the Admin palette and its night look.
 */
import { Check, ChevronDown } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import type { HelperProposal, HelperProvider } from "@shared/adminHelper";
import { adminSearchHref } from "@shared/adminSearch";
import { goTo } from "./search/adminSearchModel";

/** Where a proposed dial lives: the address admin search uses, so it lands and focuses the same way. */
export const proposalHref = (p: Pick<HelperProposal, "key">): string =>
  adminSearchHref({ id: `dial.${p.key}`, kind: "dial", tab: "variables" });

/** One proposal as a mark, so a card can tell whether this exact change is waiting or saved. */
export const proposalMarkOf = (p: Pick<HelperProposal, "key" | "to">): string => `${p.key}=${p.to}`;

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
 * The ONE place these sentences live: the helper panel and the guide's dock both draw this. Each is true to the code as
 * it stands, and `whatICanSee.test.tsx` holds it there: her readers (`HELPER_TOOLS`, `COMMENTS_TOOL`), what they leave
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

/** Off by the village's own switch, which ships off. Turning it on is the village's decision. */
export function SwitchedOff() {
  return (
    <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm text-foreground">
      <h3 className="font-semibold"><Trans context="admin helper panel">Your helper is switched off</Trans></h3>
      <p className="text-muted-foreground">
        <Trans context="admin helper panel">The helper stays off until your village decides to use AI in Admin. Whoever governs that here says yes first.</Trans>
      </p>
      <ol className="list-decimal space-y-2 pl-5">
        <li><Trans context="admin helper, switch step">Open Game Mechanics and find "The guide's helper in Admin" under Platform.</Trans></li>
        <li><Trans context="admin helper, switch step">Turn it on. It also needs the village's own Anthropic key on the server.</Trans></li>
      </ol>
    </div>
  );
}

/** Who answers, remembered on this device: a harmless preference, never a person's words. */
const PICK_KEY = "admin-helper-provider";
export function readPicked(): HelperProvider | null {
  try {
    const v = localStorage.getItem(PICK_KEY);
    return v === "anthropic" || v === "sera" ? v : null;
  } catch {
    return null;
  }
}
export function rememberPicked(p: HelperProvider): void {
  try {
    localStorage.setItem(PICK_KEY, p);
  } catch {
    /* a private window keeps the pick for this visit only */
  }
}

/** No AI connected yet: the simplest way in first, then the others. It turns on by itself once one is set. */
export function ConnectSteps({ onOpenIntegrations }: { onOpenIntegrations: () => void }) {
  return (
    <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm text-foreground">
      <h3 className="font-semibold"><Trans context="admin helper panel">Connect Claude to turn on your helper</Trans></h3>
      <p className="text-muted-foreground">
        <Trans context="admin helper panel">The helper runs on Claude, using an Anthropic key that belongs to your village. It turns on by itself as soon as the key is saved, and the key never comes back to your browser.</Trans>
      </p>
      <ol className="list-decimal space-y-2 pl-5">
        <li><Trans context="admin helper, connect step">Sign in at console.anthropic.com and create an API key for the village.</Trans></li>
        <li><Trans context="admin helper, connect step">Open Integrations, find "Anthropic, the AI guide", paste the key and save.</Trans></li>
        <li><Trans context="admin helper, connect step">Come back here and open the helper again.</Trans></li>
      </ol>
      <button
        type="button"
        onClick={onOpenIntegrations}
        className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Trans context="admin helper, opens the Integrations page">Open Integrations</Trans>
      </button>
      <p className="text-muted-foreground">
        <Trans context="admin helper panel">Prefer your hosting? Add a variable named ANTHROPIC_API_KEY to the village's service in Railway instead. Railway restarts the service, which takes roughly two minutes.</Trans>
      </p>
      <p className="text-muted-foreground">
        <Trans context="admin helper panel">If your village uses Sera for its org memory, connecting Sera also turns the helper on. A village Anthropic key is used first when both are set.</Trans>
      </p>
    </div>
  );
}

export function OpenLabel({ label }: { label: string }) {
  return <Trans context="admin helper, opens an admin page">Open {label}</Trans>;
}

export type ProposalState = "waiting" | "saved" | "dropped" | null;

export function ProposalCard({
  proposal,
  state,
  onReview,
  onUnreview,
  onDrop,
}: {
  proposal: HelperProposal;
  /** waiting: on the save bar; saved: a person's Save wrote it. */
  state: ProposalState;
  onReview: () => void;
  onUnreview: () => void;
  onDrop: () => void;
}) {
  const { t } = useLingui();
  const blank = t({ message: "(blank)", context: "admin helper, proposal: an empty value" });
  if (state === "dropped") {
    return <p className="mt-2 text-xs text-muted-foreground"><Trans context="admin helper, proposal">Left as it was.</Trans></p>;
  }
  return (
    <div data-testid="helper-proposal" className="mt-2 rounded-xl border border-border bg-card p-3 text-sm">
      <p className="text-xs uppercase tracking-wider text-muted-foreground"><Trans context="admin helper, proposal">Proposed change</Trans></p>
      <p className="mt-1 font-semibold text-foreground">{proposal.label}</p>
      <p className="text-xs text-muted-foreground">{proposal.category}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground"><Trans context="admin helper, proposal: current value">Now</Trans></dt>
        <dd className="break-words font-mono text-foreground line-through decoration-muted-foreground">{proposal.from || blank}</dd>
        <dt className="text-muted-foreground"><Trans context="admin helper, proposal: new value">Becomes</Trans></dt>
        <dd className="break-words font-mono font-semibold text-foreground">{proposal.to || blank}</dd>
      </dl>
      {proposal.why && <p className="mt-2 text-muted-foreground">{proposal.why}</p>}
      {state === "saved" ? (
        <p className="mt-2 flex items-center gap-1 font-medium text-open">
          <Check className="h-4 w-4" aria-hidden="true" />
          <Trans context="admin helper, proposal">Saved.</Trans>
        </p>
      ) : state === "waiting" ? (
        <>
          <p role="status" className="mt-2 text-foreground">
            <Trans context="admin helper, proposal">Waiting on the save bar at the bottom. Nothing changes until you press Save there.</Trans>
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={onUnreview} className={secondaryBtn}>
              <Trans context="admin helper, takes the proposed change off the save bar">Take it off the bar</Trans>
            </button>
            <TakeMeThere proposal={proposal} />
          </div>
        </>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onReview}
            className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Trans context="admin helper, puts the proposed change on the save bar">Review and save</Trans>
          </button>
          <button type="button" onClick={onDrop} className={secondaryBtn}>
            <Trans context="admin helper, declines the proposed change">Not now</Trans>
          </button>
          <TakeMeThere proposal={proposal} />
        </div>
      )}
    </div>
  );
}

export const secondaryBtn =
  "inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The dial's own place in Admin, through the address search uses, so it lands, focuses and asks the one leave guard. */
export function TakeMeThere({ proposal }: { proposal: HelperProposal }) {
  const href = proposalHref(proposal);
  return (
    <a
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        goTo(href);
      }}
      className={secondaryBtn}
    >
      <Trans context="admin helper, opens the setting's own place">Take me there</Trans>
    </a>
  );
}
