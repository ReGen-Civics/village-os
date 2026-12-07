/**
 * THE HALL'S COUNT LINE: the plaque's own number (hallCount.ts), then what waits in other places, said apart.
 *
 * The same line is drawn wherever the review views are: the Hall, or the Fire once it holds them (hall/panel.tsx
 * ReviewView). It names the place it is drawn in from the address (`place=`), so the Fire never says "the Hall".
 *
 * With nothing of its own waiting it never says the list is empty: proposals from outside and applications are listed
 * and never counted (needs.ts), so rows can stand under a zero. Those rows wait on others (one that waits on this
 * person lights the count by its kind), and the line says so when nothing elsewhere waits on them either.
 */
import { Plural, Trans } from "@lingui/react/macro";
import { useSearch } from "wouter";
import { hallCount } from "./hallCount";
import { useHallRead } from "./useHallRead";
import "./hall.css";

export default function HallCountLine() {
  const read = useHallRead();
  const count = hallCount(read);
  const atFire = new URLSearchParams(useSearch()).get("place") === "fire";
  if (read.phase === "loading") return null;
  return (
    <div className="hall-count" role="status" aria-live="polite" data-hall-count={count.known ? count.here : "unknown"}>
      {!count.known ? (
        <p>
          <Trans context="admin garden, the Hall when its count did not load">What waits here is not known right now. Reload to try again.</Trans>
        </p>
      ) : count.here === 0 ? (
        <p data-hall-quiet={atFire ? "fire" : "hall"}>
          {atFire ? (
            <Trans context="admin garden, the review list drawn at the Fire with no decision of its own waiting on this person">Nothing at the Fire waits on your decision.</Trans>
          ) : (
            <Trans context="admin garden, the Hall with no decision of its own waiting on this person">Nothing in the Hall waits on your decision.</Trans>
          )}
          {count.elsewhere === 0 ? (
            <>
              {" "}
              <Trans context="admin garden, the review list with no decision waiting on this person: any rows listed (proposals from outside, applications) wait on other people">Anything listed below waits on others.</Trans>
            </>
          ) : null}
        </p>
      ) : (
        <p>
          <strong>
            <Plural context="admin garden, the Hall's count" value={count.here} one="One decision waits on you here." other="# decisions wait on you here." />
          </strong>
        </p>
      )}
      {count.known && count.elsewhere > 0 ? (
        <p className="hall-order">
          <Plural
            context="admin garden, the Hall's count: decisions that belong to other places, listed below"
            value={count.elsewhere}
            one="One more waits in another place. It is listed below too."
            other="# more wait in other places. They are listed below too."
          />
        </p>
      ) : null}
    </div>
  );
}
