/** One line on a decision's own page: where it is recorded on Hypha, and whether it waits for that. */
import { useLingui } from "@lingui/react/macro";
import type { DecisionRecordLine } from "@shared/hyphaDecisions";
import { HINT, LINK } from "@/components/journey/look";

export default function RecordedOnHypha({ record }: { record: DecisionRecordLine }) {
  const { t } = useLingui();
  const id = record.proposalId ?? "";
  const said =
    record.state === "confirmed"
      ? t({ message: "Recorded on Hypha, and passed there.", context: "decision page, where the decision is recorded" })
      : record.state === "refused"
        ? record.waits
          ? t({ message: "It carried here, and Hypha ended it without passing it. It does not take effect.", context: "decision page, where the decision is recorded" })
          : t({ message: "Hypha ended its record without passing it. The decision here stands.", context: "decision page, where the decision is recorded" })
        : record.waits
          ? t({ message: "It carried here, and takes effect once it passes on Hypha too.", context: "decision page, where the decision is recorded" })
          : t({ message: "It is being recorded on Hypha too.", context: "decision page, where the decision is recorded" });
  return (
    <p className={HINT} data-testid="recorded-on-hypha">
      {said}{" "}
      {record.url && (
        <a href={record.url} target="_blank" rel="noopener noreferrer" className={LINK}>
          {t({ message: `Proposal ${id} on Hypha`, context: "decision page, link to the proposal that records the decision" })}
        </a>
      )}
    </p>
  );
}
