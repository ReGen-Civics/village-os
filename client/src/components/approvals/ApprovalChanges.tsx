/**
 * WHAT A PROPOSAL CHANGES, AS SENTENCES (6B item 9; the lead, 1 Dec 2026: "we need these cards to say plainly and
 * clearly what's changing"). One sentence per thing that changes, the unchanged parts left out; a long list is said
 * as how many of its rows changed, with their names. The words come from shared/approvalChanges.ts.
 */
import { Plural, Trans } from "@lingui/react/macro";
import type { PlainChange, PlainChanges } from "@shared/approvalChanges";
import { HINT } from "@/components/journey/look";

/** A value as the sentence quotes it; blank reads as "nothing". */
function Said({ text }: { text: string }) {
  return text ? <q className="font-semibold text-foreground">{text}</q> : <Trans context="approval card: a blank value">nothing</Trans>;
}

function Sentence({ c }: { c: PlainChange }) {
  switch (c.kind) {
    case "field": {
      const from = <Said text={c.from} />;
      const to = <Said text={c.to} />;
      const where = c.where;
      const field = c.field;
      return where ? (
        <Trans context="approval card: one field changes, as in: Community Advisory Council: Heading changes from X to Y">
          {where}: {field} changes from {from} to {to}.
        </Trans>
      ) : (
        <Trans context="approval card: one field changes, with no place">
          {field} changes from {from} to {to}.
        </Trans>
      );
    }
    case "added": {
      const { where, name } = c;
      return <Trans context="approval card: a list row is added">{where}: {name} is added.</Trans>;
    }
    case "removed": {
      const { where, name } = c;
      return <Trans context="approval card: a list row is removed">{where}: {name} is removed.</Trans>;
    }
    case "rows": {
      const { where, count } = c;
      const names = c.names.join(", ");
      return (
        <Trans context="approval card: many rows of one list change">
          {where}: <Plural value={count} one="# item changes" other="# items change" /> ({names}).
        </Trans>
      );
    }
    case "shown": {
      const where = c.where;
      return <Trans context="approval card: a section is shown again">{where} is shown on the page.</Trans>;
    }
    case "hidden": {
      const where = c.where;
      return <Trans context="approval card: a section is hidden">{where} is hidden from the page.</Trans>;
    }
  }
}

/** The changes as a list of sentences. Nothing changing says so in words. */
export default function ApprovalChanges({ plain, testId }: { plain: PlainChanges; testId?: string }) {
  if (!plain.changes.length) {
    return (
      <p className={HINT} data-testid={testId}>
        <Trans context="approval card">Nothing changes.</Trans>
      </p>
    );
  }
  const more = plain.more;
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm text-foreground" data-testid={testId}>
      {plain.changes.map((c, i) => (
        <li key={i} className="break-words">
          <Sentence c={c} />
        </li>
      ))}
      {more > 0 ? (
        <li className={HINT}>
          <Plural value={more} one="And # more change." other="And # more changes." />
        </li>
      ) : null}
    </ul>
  );
}
