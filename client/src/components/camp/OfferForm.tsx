/** Offer a session, or ask the group for one: a name, a few words, how long, and an open time if there is one in mind. */
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { inLocale, type CampBlock, type CampOffer, type OfferKind } from "@shared/camp";
import { TILE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { blockTime, weekday } from "./campDates";
import { Choices, Form, TWO, useFields, type Act } from "./parts";

const LENGTHS = [30, 45, 60, 90, 120, 180];
const EMPTY = { title: "", text: "", minutes: 0, needs: "", kind: "offer" as OfferKind };

export default function OfferForm({ open, offer, forBlock = "", act, onDone }: { open: readonly CampBlock[]; offer?: CampOffer; forBlock?: string; act: Act; onDone(): void }) {
  const { t, i18n } = useLingui();
  const { f, put, line, long, pick } = useFields({ ...EMPTY, forBlock: forBlock as string | null, ...offer });
  const { title, text, minutes, needs, kind } = f;
  return (
    <Form
      x={`${TILE} mt-4`}
      act={act}
      go={() => campCall(offer ? "PATCH" : "POST", `/offers${offer ? `/${offer.id}` : ""}`, { title, text, minutes, needs, kind, forBlock: f.forBlock || null })}
      said={offer ? t({ message: "Saved.", context: "camp" }) : t({ message: "It's on the board.", context: "camp" })}
      off={!title.trim()}
      save={offer ? undefined : t({ message: "Put it on the board", context: "camp" })}
      onDone={onDone}
      onCancel={onDone}
    >
      {offer ? null : (
        <Choices<OfferKind>
          label={t({ message: "What is it?", context: "camp" })}
          value={kind}
          onPick={(k) => k && put({ kind: k })}
          options={[
            ["offer", t({ message: "I can offer this", context: "camp" })],
            ["ask", t({ message: "I'd love somebody to offer this", context: "camp" })],
          ]}
        />
      )}
      {line("title", t({ message: "Give it a name", context: "camp" }), { required: true, autoFocus: true })}
      {long("text", t({ message: "A few words about it", context: "camp" }), { rows: 3 })}
      <div className={TWO}>
        {pick("minutes", t({ message: "How long", context: "camp" }), [["", t({ message: "Not sure yet", context: "camp, how long a session takes" })], ...Array.from(new Set([...LENGTHS, minutes])).filter(Boolean).map((n) => [n, t({ message: plural(n, { one: "# minute", other: "# minutes" }), context: "camp, how long a session takes" })] as const)])}
        {pick("forBlock", t({ message: "When", context: "camp" }), [["", t({ message: "Any open time", context: "camp" })], ...open.map((b) => [b.id, `${weekday(b.day)}, ${blockTime(b)}: ${inLocale(b.title, b.titleEs, i18n.locale)}`] as const)])}
      </div>
      {line("needs", t({ message: "What you'd need", context: "camp" }), { hint: t({ message: "A shady spot, a table, two helpers.", context: "camp, an example of what a session needs" }) })}
    </Form>
  );
}
