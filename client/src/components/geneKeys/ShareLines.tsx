/**
 * "MY LINES IN <VILLAGE>": a card a member can post (Rye, 2026-10-23: "Great!").
 *
 * Drawn on a canvas in this device (shareCard.ts) and handed to the phone's
 * share sheet as an image; where a browser cannot share files it downloads
 * instead. It carries what a public profile already shows (Rye, 2026-10-22:
 * key numbers may be public): the profile, its two words, the type and the four
 * Activation keys. NEVER a birth date, time or place: this file never sees one.
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import type { GeneKeysView } from "@shared/geneKeys";
import { useVillageName } from "@/hooks/useVillageName";
import { shareCardBlob, shareCardWords } from "./shareCard";
import { BTN_PLAIN, HINT } from "./ui";

export default function ShareLines({ view }: { view: GeneKeysView }) {
  const { t } = useLingui();
  const village = useVillageName(t({ message: "my village", context: "gene keys share card, what the village is called when it has no name" }));
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const share = async () => {
    setBusy(true);
    setSaid(null);
    try {
      const blob = await shareCardBlob(view, village);
      if (!blob) return setSaid(t({ message: "This browser cannot draw the card.", context: "gene keys share card, shown when the browser cannot draw" }));
      const file = new File([blob], "my-lines.png", { type: "image/png" });
      const download = () => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "my-lines.png";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setSaid(t({ message: "Saved as an image. Post it wherever you like.", context: "gene keys share card, after the image is saved" }));
      };
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text: shareCardWords(view, village).text });
          setSaid(t({ message: "Shared.", context: "gene keys share card, after the card is shared" }));
        } catch (e) {
          // A share sheet the member closed is not an error. A browser that says it can share files
          // and then refuses (desktop Chrome without a share target does) still owes them the card.
          if ((e as { name?: string })?.name !== "AbortError") download();
        }
      } else {
        download();
      }
    } catch {
      setSaid(t({ message: "The card could not be drawn. Try again.", context: "gene keys share card, shown when drawing failed" }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <button type="button" className={BTN_PLAIN} disabled={busy} onClick={share}>
        {busy ? t({ message: "Drawing your card", context: "gene keys share card, button while drawing" }) : t({ message: "Share my lines", context: "gene keys share card, button" })}
      </button>
      {said ? (
        <p role="status" className={HINT}>
          {said}
        </p>
      ) : null}
    </div>
  );
}
