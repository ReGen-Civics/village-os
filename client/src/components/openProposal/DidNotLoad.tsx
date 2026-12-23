/**
 * A PART OF THE PAGE THAT COULD NOT BE READ says so, with a way to try again (23 Dec 2026), and never stands empty or old
 * without a word. `old`: what was read before is still drawn under it, because somebody may be half way through writing in it.
 */
import { useLingui } from "@lingui/react/macro";
import { BTN_SECONDARY } from "@/components/journey/look";

export default function DidNotLoad({ onRetry, old = false }: { onRetry: () => void; old?: boolean }) {
  const { t } = useLingui();
  return (
    <div role="alert" className="grid justify-items-start gap-3" data-did-not-load={old ? "old" : "empty"}>
      <p className="text-foreground">
        {old
          ? t({ message: "This part could not be read again just now, so some of it may be old.", context: "role application, a part of the page that did not load" })
          : t({ message: "This part did not load.", context: "role application, a part of the page that did not load" })}
      </p>
      <button type="button" className={BTN_SECONDARY} onClick={onRetry}>
        {t({ message: "Try again", context: "role application, a part of the page that did not load" })}
      </button>
    </div>
  );
}
