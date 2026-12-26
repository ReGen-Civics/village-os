/** A host adds or changes one time on the schedule. */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { minutesOf, type BlockKind, type CampBlock, type Day } from "@shared/camp";
import { HINT, TILE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { field, longDay } from "./campDates";
import { Btn, Choices, Form, TWO, useFields, type Act } from "./parts";

const EMPTY = { title: "", titleEs: "", text: "", textEs: "", place: "", kind: "held" as BlockKind };

export default function BlockForm({ days, day, block, act, onDone }: { days: readonly Day[]; day: Day; block?: CampBlock; act: Act; onDone(): void }) {
  const { t } = useLingui();
  const { f, put, line, long, box, pick } = useFields({ ...EMPTY, day, ...block, start: field(block?.start ?? 9 * 60), end: field(block?.end ?? 10 * 60) });
  const [spanish, setSpanish] = useState(!!(f.titleEs || f.textEs));
  const start = minutesOf(f.start);
  const end = minutesOf(f.end);
  const backwards = start !== null && end !== null && end <= start;
  return (
    <Form
      x={`${TILE} mt-3`}
      act={act}
      go={() => campCall(block ? "PATCH" : "POST", `/desk/blocks${block ? `/${block.id}` : ""}`, { ...f, start, end })}
      said={t({ message: "The schedule has changed.", context: "camp" })}
      off={!f.title.trim() || start === null || end === null || backwards}
      onDone={onDone}
      onCancel={onDone}
      more={<span className={HINT}>{t({ message: "Guests see it straight away.", context: "camp" })}</span>}
    >
      <Choices<BlockKind>
        label={t({ message: "What kind of time", context: "camp" })}
        value={f.kind}
        onPick={(kind) => kind && put({ kind })}
        options={[
          ["held", t({ message: "Held by the hosts", context: "camp, a time on the schedule" })],
          ["open", t({ message: "Open for guests", context: "camp, a time on the schedule" })],
          ["meal", t({ message: "A meal", context: "camp, a time on the schedule" })],
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        {pick("day", t({ message: "Day", context: "camp" }), days.map((d) => [d, longDay(d)]))}
        {box("start", t({ message: "Starts", context: "camp" }), "time", { required: true })}
        {box("end", t({ message: "Ends", context: "camp" }), "time", { required: true })}
      </div>
      {backwards ? <p className="text-sm text-destructive">{t({ message: "The end has to come after the start.", context: "camp" })}</p> : null}
      <div className={TWO}>
        {line("title", t({ message: "Name", context: "camp, the name of a time on the schedule" }), { required: true })}
        {line("place", t({ message: "Where", context: "camp" }))}
      </div>
      {long("text", t({ message: "What happens", context: "camp" }))}
      {spanish ? (
        <>
          {line("titleEs", t({ message: "Name in Spanish", context: "camp" }))}
          {long("textEs", t({ message: "What happens, in Spanish", context: "camp" }))}
        </>
      ) : (
        <Btn x="justify-self-start" onClick={() => setSpanish(true)}>{t({ message: "Add the Spanish", context: "camp" })}</Btn>
      )}
    </Form>
  );
}
