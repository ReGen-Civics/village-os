/**
 * THE ONE COUNT, SAID ONE WAY (the Admin Garden plan, 27 Nov 2026: "One count, defined once: decisions waiting on you.
 * Applications are listed and never counted.").
 *
 * The server defines the count per person on every read (shared/reviewInbox.ts, `decisionCounts`). This is the only
 * place its sentence is written, and Admin Home and /admin/review both draw it, so the two can never say different
 * numbers or different words. Until 27 Nov Home said "23 requests" and "184 things" on one screen.
 *
 *   - "At least" while a queue did not load: the number is then a floor, and the line says how many are unknown.
 *   - Blocked rows are said beside the count, never inside it.
 *   - The proposals that wait on this reader stand beside the count, in the same sentence and with a number of their own:
 *     "5 decisions wait on you, and 1 proposal." (23 Dec 2026). No number here is about a person. When none of the listed
 *     ones waits on this reader (an admin with no seat reads the desk and is waited on by none of it), the line says so.
 *   - `held` is the review page's own (what the engine held back); Home leaves it out.
 *   - `listsApplications` is off on Home, which lists role applications itself right under the count, from its own
 *     read: saying a second number for them there could disagree with that list.
 *   - `part` splits the sentence for a tile (the Sun Watchtower): "count" is the count with what is blocked or held,
 *     "rest" is the proposals and the queues that did not load. Both together say the whole.
 */
import { Plural, Trans } from "@lingui/react/macro";
import type { InboxCounts } from "./useReviewInbox";

export default function DecisionsLine({ counts, held = 0, listsApplications = true, part = "all" }: { counts: InboxCounts; held?: number; listsApplications?: boolean; part?: "all" | "count" | "rest" }) {
  const { decisions, blocked } = counts;
  const applications = listsApplications ? counts.applications : 0;
  // Of those, the ones that wait on this reader. An admin with no seat may read the desk and is waited on by none of
  // it, and the line must not read as if all of it were theirs (QA #7, the lead, 30 Nov 2026). Words only.
  const yours = Math.min(applications, counts.applicationsYours ?? applications);
  const heldCount = held;
  const unknown = counts.unknown.length;
  const count = part !== "rest";
  const rest = part !== "count";
  // No queue that answered holds a decision, and some did not answer: "at least 0" says nothing. Say it is unknown.
  const noNumber = unknown > 0 && decisions === 0;
  // One sentence for both numbers. With no decision to say it beside, or where a tile splits the line, the proposals have their own.
  const together = part === "all" && yours > 0 && decisions > 0;
  const onlyProposals = part === "all" && yours > 0 && decisions === 0 && !noNumber;
  // A space goes before a phrase only when something was said before it.
  const gap = (first: boolean) => (first && part === "rest" ? null : " ");
  const yoursWait = <Plural context="the one count: the proposals that wait on this reader, in a sentence of their own" value={yours} one="# proposal waits on you." other="# proposals wait on you." />;
  return (
    <>
      {!count ? null : noNumber ? (
        <Trans context="the one count, when no queue that loaded holds any and some did not load">How many decisions wait on you is unknown.</Trans>
      ) : onlyProposals ? (
        yoursWait
      ) : together && unknown ? (
        <Trans context="the one count with the proposals that wait on the same reader, while a queue did not load">
          At least <Plural value={decisions} one="# decision waits" other="# decisions wait" /> on you, and <Plural value={yours} one="# proposal" other="# proposals" />.
        </Trans>
      ) : together ? (
        <Trans context="the one count with the proposals that wait on the same reader">
          <Plural value={decisions} one="# decision waits" other="# decisions wait" /> on you, and <Plural value={yours} one="# proposal" other="# proposals" />.
        </Trans>
      ) : unknown ? (
        <Plural context="the one count, while a queue did not load" value={decisions} one="At least # decision waits on you." other="At least # decisions wait on you." />
      ) : (
        <Plural context="the one count" value={decisions} one="# decision waits on you." other="# decisions wait on you." />
      )}
      {count && blocked ? (
        <>
          {" "}
          <Plural context="review inbox: header" value={blocked} one="# blocked." other="# blocked." />
        </>
      ) : null}
      {count && heldCount ? (
        <>
          {" "}
          <Plural context="review inbox: header" value={heldCount} one="# held." other="# held." />
        </>
      ) : null}
      {!rest || !applications ? null : yours === 0 ? (
        <>
          {gap(true)}
          <Plural context="the one count: proposals this reader may read are listed, and none waits on them" value={applications} one="# proposal is listed for you to read; it does not wait on you." other="# proposals are listed for you to read; none waits on you." />
        </>
      ) : together || onlyProposals ? null : (
        <>
          {gap(true)}
          {yoursWait}
        </>
      )}
      {rest && unknown ? (
        <>
          {gap(!applications)}
          <Plural context="review inbox: header" value={unknown} one="# queue did not load, so its number is unknown." other="# queues did not load, so their numbers are unknown." />
        </>
      ) : null}
    </>
  );
}
