/**
 * The calm end of a list, and the plain words when a list does not load.
 *
 * "Done for tonight" shows once this device has already handled something
 * today and the queue is clear. A first visit with an empty queue says
 * nothing is waiting yet.
 */
import { handledOnThisDevice } from "./adminQueueModel";
import { Trans } from "@lingui/react/macro";
import { BTN_SECONDARY } from "@/components/journey/look";

export default function AdminQueueState({
  kind,
  message,
  onRetry,
}: {
  kind: "empty" | "error";
  message?: string;
  onRetry?: () => void;
}) {
  if (kind === "error") {
    return (
      <div role="alert" className="py-12 text-center">
        <p className="text-base text-foreground">{message || "The list did not load. Try again in a moment."}</p>
        {onRetry && (
          <button type="button" onClick={onRetry} className={`${BTN_SECONDARY} mt-3`}>
            <Trans context="AdminQueueState, button">Try again
          </Trans></button>
        )}
      </div>
    );
  }
  const done = handledOnThisDevice() > 0;
  return (
    <div className="py-12 text-center">
      <p className="text-lg text-foreground">{done ? "Done for tonight" : "Nothing is waiting yet"}</p>
      <p className="mt-1 text-base text-muted-foreground">
        {done ? "Nothing is waiting. It will keep until morning." : "New requests will show up here."}
      </p>
    </div>
  );
}
