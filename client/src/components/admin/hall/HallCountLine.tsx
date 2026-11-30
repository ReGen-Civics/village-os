/**
 * THE HALL'S COUNT LINE: the plaque's own number (hallCount.ts), then what waits in other places, said apart.
 */
import { Plural, Trans } from "@lingui/react/macro";
import { hallCount } from "./hallCount";
import { useHallRead } from "./useHallRead";
import "./hall.css";

export default function HallCountLine() {
  const read = useHallRead();
  const count = hallCount(read);
  if (read.phase === "loading") return null;
  return (
    <div className="hall-count" role="status" aria-live="polite" data-hall-count={count.known ? count.here : "unknown"}>
      {!count.known ? (
        <p>
          <Trans context="admin garden, the Hall when its count did not load">What waits here is not known right now. Reload to try again.</Trans>
        </p>
      ) : count.here === 0 ? (
        <p>
          <Trans context="admin garden, the Hall with nothing waiting">The Hall is quiet. Nothing waits on you here.</Trans>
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
