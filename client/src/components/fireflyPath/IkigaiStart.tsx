/**
 * "WHY YOU" CAN START FROM THE IKIGAI ANSWERS (roleDraft/keptIkigai.ts), when the person ticked that on the board: as their
 * own words to edit, once on a page, and only into an empty field. Answers written signed out may be somebody else's, so the
 * way out stands under them while the field holds them as they came. Fetched only where this browser keeps such answers.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { KeptAnswers } from "@/components/form/NotYours";
import { dropIkigai, keptIkigai } from "@/components/roleDraft/keptIkigai";
import { storedText } from "@/lib/safeStorage";
import { whyFromIkigai } from "@shared/roleDiscover";

export function IkigaiStart({ reader, why, once, onWhy }: { reader: string; why: string; /** The form's own memory that this ran. */ once: { current: boolean }; onWhy: (words: string) => void }) {
  const { t } = useLingui();
  const [back, setBack] = useState(() => (once.current ? null : keptIkigai(reader)));
  const words = back ? whyFromIkigai(back.state) : "";
  useEffect(() => {
    once.current = true;
    if (!words) return;
    if (why) setBack(null);
    else onWhy(words);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Forgotten from the form meanwhile ("Forget my answers on this device"): this browser keeps them no more.
  if (!back || back.own || !words || why !== words || storedText("local", back.key) === null) return null;
  return (
    <KeptAnswers
      from={t({ message: "This starts from the Ikigai answers kept in this browser.", context: "role proposal, under Why you: where its words came from" })}
      onClear={() => {
        dropIkigai(reader, back);
        setBack(null);
        onWhy("");
        document.getElementById("propose-why")?.focus();
      }}
    />
  );
}
