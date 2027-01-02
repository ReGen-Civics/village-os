/** Offer a session, or ask the group for one: a name, a few words, how long, and an open time if there is one in mind. */
import { useRef } from "react";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { inLocale, type CampBlock, type CampOffer, type OfferKind } from "@shared/camp";
import { LABEL, TILE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { blockTime, weekday } from "./campDates";
import { Btn, Choices, Form, ROW, SAME_PRESS_MS, TWO, useFields, type Act } from "./parts";

const LENGTHS = [30, 45, 60, 90, 120, 180];
const EMPTY = { title: "", text: "", minutes: 0, needs: "", kind: "offer" as OfferKind };

/** How an offer begins: the name it starts with, for its maker to change, and a word of help under it. */
export interface Start {
  title: string;
  hint?: string;
}

/** The ways to begin, each a button that opens the same form (the lead, 31 Dec 2026). The last begins with no name. */
export function OfferStarts({ onStart }: { onStart(s: Start): void }) {
  const { t } = useLingui();
  const starts: Start[] = [
    { title: t({ message: "Morning movement", context: "camp, a way to begin an offer" }), hint: t({ message: "A practice for one of the mornings, like stretching, dance or a walk. Change the name, or say which below.", context: "camp" }) },
    { title: t({ message: "Team building or connection", context: "camp, a way to begin an offer" }), hint: t({ message: "An exercise that helps us know each other better. Change the name, or say which below.", context: "camp" }) },
    { title: t({ message: "Workshop or wisdom share", context: "camp, a way to begin an offer" }), hint: t({ message: "Something you learned, a skill or a talk. Change the name, or say what it is about below.", context: "camp" }) },
  ];
  const label = t({ message: "Offer something, or ask for it", context: "camp" });
  return (
    <div role="group" aria-label={label} className="mt-4">
      <p className={LABEL}>{label}</p>
      <div className={`${ROW} mt-2`}>
        {starts.map((s) => <Btn key={s.title} k="notice" onClick={() => onStart(s)}>{s.title}</Btn>)}
        <Btn onClick={() => onStart({ title: "" })}>{t({ message: "Something else", context: "camp, a way to begin an offer" })}</Btn>
      </div>
    </div>
  );
}

export default function OfferForm({ open, offer, start, forBlock = "", act, onDone }: { open: readonly CampBlock[]; offer?: CampOffer; start?: Start; forBlock?: string; act: Act; onDone(): void }) {
  const { t, i18n } = useLingui();
  const { f, put, line, long, pick } = useFields({ ...EMPTY, title: start?.title ?? "", forBlock: forBlock as string | null, ...offer });
  const { title, text, minutes, kind } = f;
  /** The form opens under the button that was pressed, so the second half of a double click would land on a choice. */
  const opened = useRef(performance.now());
  return (
    <Form
      x={`${TILE} mt-4`}
      act={act}
      go={() => campCall(offer ? "PATCH" : "POST", `/offers${offer ? `/${offer.id}` : ""}`, { ...f, forBlock: f.forBlock || null })}
      said={offer ? t({ message: "Saved.", context: "camp" }) : t({ message: "It's on the board.", context: "camp" })}
      // A start's own name with no words of theirs is not an offer yet: a second Enter would put it on everybody's board.
      off={!title.trim() || (!offer && !!start?.hint && title === start.title && !text.trim())}
      save={offer ? undefined : t({ message: "Put it on the board", context: "camp" })}
      onDone={onDone}
      onCancel={onDone}
    >
      {offer ? null : (
        <Choices<OfferKind>
          label={t({ message: "What is it?", context: "camp" })}
          value={kind}
          onPick={(k) => k && performance.now() - opened.current > SAME_PRESS_MS && put({ kind: k })}
          options={[
            ["offer", t({ message: "I can offer this", context: "camp" })],
            ["ask", t({ message: "I'd love somebody to offer this", context: "camp" })],
          ]}
        />
      )}
      {line("title", t({ message: "Give it a name", context: "camp" }), { required: true, autoFocus: true, hint: start?.hint })}
      {long("text", t({ message: "A few words about it", context: "camp" }), { rows: 3 })}
      <div className={TWO}>
        {pick("minutes", t({ message: "How long", context: "camp" }), [["", t({ message: "Not sure yet", context: "camp, how long a session takes" })], ...Array.from(new Set([...LENGTHS, minutes])).filter(Boolean).map((n) => [n, t({ message: plural(n, { one: "# minute", other: "# minutes" }), context: "camp, how long a session takes" })] as const)])}
        {pick("forBlock", t({ message: "When", context: "camp" }), [["", t({ message: "Any open time", context: "camp" })], ...open.map((b) => [b.id, `${weekday(b.day)}, ${blockTime(b)}: ${inLocale(b.title, b.titleEs, i18n.locale)}`] as const)])}
      </div>
      {line("needs", t({ message: "What you'd need", context: "camp" }), { hint: t({ message: "A shady spot, a table, two helpers.", context: "camp, an example of what a session needs" }) })}
    </Form>
  );
}
