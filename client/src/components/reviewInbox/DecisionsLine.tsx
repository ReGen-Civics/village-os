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
 *   - Applications are named as listed and not counted. No number here is about a person. When some of them, or none,
 *     wait on this reader (an admin with no seat reads the desk and is waited on by none of it), the line says so.
 *   - `held` is the review page's own (what the engine held back); Home leaves it out.
 *   - `listsApplications` is off on Home, which lists role applications itself right under the count, from its own
 *     read: saying a second number for them there could disagree with that list.
 *   - `part` splits the sentence for a tile (the Sun Watchtower): "count" is the count with what stands beside it
 *     (blocked, held), "rest" is the listed proposals and the queues that did not load. Both together say the whole.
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
  // A space goes before a phrase only when something was said before it.
  const gap = (first: boolean) => (first && part === "rest" ? null : " ");
  return (
    <>
      {!count ? null : unknown && decisions === 0 ? (
        // No queue that answered holds a decision, and some did not answer: "at least 0" says nothing. Say it is unknown.
        <Trans context="the one count, when no queue that loaded holds any and some did not load">How many decisions wait on you is unknown.</Trans>
      ) : unknown ? (
        <Plural context="the one count, while a queue did not load" value={decisions} one="At least # decision waiting on you." other="At least # decisions waiting on you." />
      ) : (
        <Plural context="the one count" value={decisions} one="# decision waiting on you." other="# decisions waiting on you." />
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
      {!rest ? null : applications && yours === applications ? (
        <>
          {gap(true)}
          <Plural context="the one count: applications are listed and never counted" value={applications} one="# application is listed, and is not counted." other="# applications are listed, and are not counted." />
        </>
      ) : applications && yours === 0 ? (
        <>
          {gap(true)}
          <Plural context="the one count: proposals this reader may read are listed, and none waits on them" value={applications} one="# proposal is listed for you to read; it does not wait on you." other="# proposals are listed for you to read; none waits on you." />
        </>
      ) : applications ? (
        <>
          {gap(true)}
          <Plural context="the one count: proposals are listed and never counted, some of them waiting on this reader" value={applications} one="# proposal is listed, and is not counted." other="# proposals are listed, and are not counted." />{" "}
          <Plural context="the one count: how many of the listed proposals wait on this reader" value={yours} one="# of them waits on you." other="# of them wait on you." />
        </>
      ) : null}
      {rest && unknown ? (
        <>
          {gap(!applications)}
          <Plural context="review inbox: header" value={unknown} one="# queue did not load, so its number is unknown." other="# queues did not load, so their numbers are unknown." />
        </>
      ) : null}
    </>
  );
}
