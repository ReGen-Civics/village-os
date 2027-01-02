/** One line on a decision's own page: where it is recorded on Hypha, and whether it waits for that. */
import { Trans, useLingui } from "@lingui/react/macro";
import type { DecisionRecordLine } from "@shared/hyphaDecisions";
import { HINT, LINK } from "@/components/journey/look";

/** The text the code on Hypha is made from, exactly as it was when the record was written. */
export function KeptText({ document, digest }: { document: string; digest: string }) {
  return (
    <details>
      <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-foreground"><Trans context="a record on Hypha, fold over the text its code is made from">The text its code is made from</Trans></summary>
      <p className={HINT}><Trans context="a record on Hypha, what the code of its text is">The SHA-256 of these words, with nobody named in them, is the code the record on Hypha carries:</Trans> <code className="break-all">{digest}</code></p>
      <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-background p-3 font-sans text-sm text-foreground">{document}</pre>
    </details>
  );
}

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
    <div>
    <p className={HINT} data-testid="recorded-on-hypha">
      {said}{" "}
      {record.url && (
        <a href={record.url} target="_blank" rel="noopener noreferrer" className={LINK}>
          {t({ message: `Proposal ${id} on Hypha`, context: "decision page, link to the proposal that records the decision" })}
        </a>
      )}
    </p>
    {record.document !== null && <KeptText document={record.document} digest={record.digest} />}
    </div>
  );
}
