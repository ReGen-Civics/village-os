/**
 * The calm end of a list, and the plain words when a list does not load.
 *
 * "Done for tonight" shows once this device has already handled something
 * today and the queue is clear. A first visit with an empty queue says
 * nothing is waiting yet.
 */
import { handledOnThisDevice } from "./adminQueueModel";
import { Trans, useLingui } from "@lingui/react/macro";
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
  const { t } = useLingui();
  if (kind === "error") {
    return (
      <div role="alert" className="py-12 text-center">
        <p className="text-base text-foreground">{message || t({ message: "The list did not load. Try again in a moment.", context: "admin queue state, error text when no message was given" })}</p>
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
      <p className="text-lg text-foreground">{done ? t({ message: "Done for tonight", context: "admin queue state, empty list after something was handled today" }) : t({ message: "Nothing is waiting yet", context: "admin queue state, empty list on a first visit" })}</p>
      <p className="mt-1 text-base text-muted-foreground">
        {done ? t({ message: "Nothing is waiting. It will keep until morning.", context: "admin queue state, empty list after something was handled today, second line" }) : t({ message: "New requests will show up here.", context: "admin queue state, empty list on a first visit, second line" })}
      </p>
    </div>
  );
}
