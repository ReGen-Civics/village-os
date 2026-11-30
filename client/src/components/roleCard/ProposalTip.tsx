/**
 * WHAT A PROPOSAL IS, beside every "Make a proposal" (the lead, 30 Nov 2026: "Say proposal everywhere - and instead of
 * 'apply' we say 'make proposal' - and part of that is to have the tooltips explain 'As a contractor you're making a
 * proposal for the work you want to bring'."). A tip never sits inside a control (a control never holds another), so
 * it rides a short line beside the button, on the word itself, in the role card's own tip (components/WordTip.tsx).
 */
import { WordTip } from "@/components/WordTip";
import { Trans, useLingui } from "@lingui/react/macro";

export default function ProposalTip({ className = "" }: { className?: string }) {
  const { t } = useLingui();
  const tip = t({ message: "As a contractor you're making a proposal for the work you want to bring.", context: "make a proposal: the tip on the word proposal" });
  return (
    <p className={`text-xs text-muted-foreground ${className}`} data-proposal-tip="">
      <Trans context="make a proposal: the line beside the button, the word proposal carries the tip">
        How a <WordTip tip={tip} kind="tip-word">proposal</WordTip> works
      </Trans>
    </p>
  );
}
