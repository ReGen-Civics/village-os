/**
 * THE CO-FOUNDER AGREEMENT, READ BEFORE AN OFFER IS SENT.
 *
 * A confirmation accepts the campaign's co-founder agreement, and the status page shows its words beside the tick that
 * opens Confirm. This fold puts the same words on the campaign page, so a person reads what a yes will accept before
 * they offer anything; the builder's Send links here (`AGREEMENT_ANCHOR`), which opens the fold. It asks the campaign's
 * public read of the agreement in force only when opened, and draws nothing it was not handed: no agreement written
 * yet reads as one plain line.
 */
import { useEffect, useRef, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { HINT, LABEL, LINK, NOTE, QUIET } from "@/components/journey/look";
import { crowdpoolApi } from "./api";

/** The fold's id on the campaign page: an address ending in `#cp-agreement` opens it. */
export const AGREEMENT_ANCHOR = "cp-agreement";

type Got = null | "none" | "failed" | { title: string; version: string; body: string };

export function AgreementFold({ slug }: { slug: string }) {
  const { t } = useLingui();
  const [got, setGot] = useState<Got>(null);
  const fold = useRef<HTMLDetailsElement>(null);
  const reading = useRef(false);
  const read = () => {
    // One read at a time, and none once the words are here: only a read that failed is asked again.
    if (reading.current || (got !== null && got !== "failed")) return;
    reading.current = true;
    crowdpoolApi.agreement(slug).then(
      (r) => setGot(r.ok ? { title: String(r.data.agreement.title ?? ""), version: String(r.data.agreement.version ?? ""), body: String(r.data.agreement.body ?? "") } : r.status === 404 ? "none" : "failed"),
      () => setGot("failed"),
    ).finally(() => (reading.current = false));
  };
  // A link that names the fold (the builder's, beside Send) opens it and brings it into view.
  useEffect(() => {
    if (window.location.hash !== `#${AGREEMENT_ANCHOR}` || !fold.current) return;
    fold.current.open = true;
    fold.current.scrollIntoView?.();
    read();
  }, []);
  return (
    <details ref={fold} id={AGREEMENT_ANCHOR} className="grid gap-2" onToggle={(e) => e.currentTarget.open && read()} data-agreement-fold={got === null ? "idle" : typeof got === "string" ? got : "ready"}>
      <summary className={`${LINK} min-h-11 cursor-pointer py-2`} data-agreement-open="">
        {t({ message: "Read the co-founder agreement", context: "crowdpool: opens the agreement a confirmation accepts, before an offer is sent" })}
      </summary>
      {got === "none" && (
        <p className={NOTE} data-agreement-none="">
          {t({ message: "The stewards have not written the co-founder agreement yet. You read it, and accept it, only when you confirm a place.", context: "crowdpool: no co-founder agreement is written yet" })}
        </p>
      )}
      {got === "failed" && (
        <p className={NOTE} role="alert">
          {t({ message: "The agreement could not be read just now. Close this and open it again in a moment.", context: "crowdpool: the co-founder agreement failed to load" })}
        </p>
      )}
      {got !== null && typeof got !== "string" && (
        <section className={`${QUIET} max-h-64 overflow-y-auto`} tabIndex={0} aria-labelledby={`${AGREEMENT_ANCHOR}-title`} data-agreement-fold-text="">
          <h3 id={`${AGREEMENT_ANCHOR}-title`} className={LABEL}>
            {got.title}
          </h3>
          <p className={HINT}>
            {t({ message: `Version ${got.version}. You accept it only when you confirm a place.`, context: "crowdpool: under the co-founder agreement's title, before an offer is sent" })}
          </p>
          <p className="mt-2 whitespace-pre-line text-foreground">{got.body}</p>
        </section>
      )}
    </details>
  );
}
