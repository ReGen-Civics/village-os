/** Words to the hosts, or to everyone: what would make this better, before it starts and while it runs. */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { CAMP_CLEAR_DAYS, LIMITS, byTime, type CampBlock, type CampFeedback, type GuestView } from "@shared/camp";
import { CHIP_SOFT, HINT, TILE } from "@/components/journey/look";
import { campCall } from "./campApi";
import { shortWeekday } from "./campDates";
import { Btn, By, Choices, Form, Long, Panel, Pick, ROW, Said, TWO, titleOf, type Act } from "./parts";

function Word({ f, view, about, act }: { f: CampFeedback; view: GuestView; about(b: CampBlock): string; act: Act }) {
  const { t } = useLingui();
  const [answering, setAnswering] = useState(false);
  const [answer, setAnswer] = useState("");
  const block = view.blocks.find((b) => b.id === f.about);
  return (
    <li className={TILE}>
      <Said en={f.text} />
      <p className={`${HINT} ${ROW} mt-1`}>
        <By w={f} />
        {block ? <span className={CHIP_SOFT}>{about(block)}</span> : null}
        {f.open ? null : <span className={CHIP_SOFT}>{t({ message: "Hosts only", context: "camp" })}</span>}
      </p>
      {answering ? (
        <Form x="mt-3" act={act} go={() => campCall("POST", `/desk/feedback/${f.id}/answer`, { answer })} said={t({ message: "Answered.", context: "camp" })} onDone={() => setAnswering(false)} onCancel={() => setAnswering(false)}>
          <Long label={t({ message: "Your answer", context: "camp" })} rows={2} maxLength={LIMITS.text} value={answer} onText={setAnswer} />
        </Form>
      ) : (
        <>
          {f.answer ? <p className="mt-3 whitespace-pre-line break-words border-l-2 border-notice pl-3 text-foreground"><strong>{t({ message: "The hosts:", context: "camp" })}</strong> {f.answer}</p> : null}
          <div className={`${ROW} mt-3`}>
            {view.host ? <Btn onClick={() => { setAnswer(f.answer); setAnswering(true); }}>{f.answer ? t({ message: "Change the answer", context: "camp" }) : t({ message: "Answer", context: "camp" })}</Btn> : null}
            {f.mine || view.host ? <Btn onClick={() => void act(() => campCall("DELETE", `/feedback/${f.id}`), t({ message: "Taken down.", context: "camp" }))}>{t({ message: "Take down", context: "camp" })}</Btn> : null}
          </div>
        </>
      )}
    </li>
  );
}

export default function Talk({ view, act }: { view: GuestView; act: Act }) {
  const { t, i18n } = useLingui();
  const [text, setText] = useState("");
  const [about, setAbout] = useState("camp");
  const [who, setWho] = useState<"hosts" | "all">("hosts");
  const named = (b: CampBlock) => `${shortWeekday(b.day)}: ${titleOf(b, view.offers, i18n.locale)}`;
  return (
    <Panel id="talk" title={t({ message: "Help us make it better", context: "camp" })} note={t({ message: "A suggestion, a question, something that felt off or went well. Write it before the camp or while we're in it.", context: "camp" })}>
      {view.onList ? (
        <Form
          x="mt-4"
          act={act}
          go={() => campCall("POST", "/feedback", { text, about, open: who === "all" })}
          said={who === "all" ? t({ message: "Shared with everyone. Thank you.", context: "camp" }) : t({ message: "Sent to the hosts. Thank you.", context: "camp" })}
          off={!text.trim()}
          save={t({ message: "Send it", context: "camp" })}
          onDone={() => setText("")}
        >
          <Long label={t({ message: "Your words", context: "camp" })} rows={3} maxLength={LIMITS.text} value={text} onText={setText} />
          <div className={TWO}>
            <Pick label={t({ message: "About", context: "camp, what feedback is about" })} value={about} onText={setAbout} options={[["camp", t({ message: "The whole camp", context: "camp, what feedback is about" })], ...[...view.blocks].sort(byTime).map((b) => [b.id, named(b)] as const)]} />
            <Choices<"hosts" | "all"> label={t({ message: "Who can read it", context: "camp" })} value={who} onPick={(w) => w && setWho(w)} options={[["hosts", t({ message: "Only the hosts", context: "camp" })], ["all", t({ message: "Everyone here", context: "camp" })]]} />
          </div>
          {who === "hosts" ? <p className={HINT}>{t({ message: `Words to the hosts only are cleared ${CAMP_CLEAR_DAYS} days after the camp.`, context: "camp" })}</p> : null}
        </Form>
      ) : null}
      {view.feedback.length ? <ul className="mt-5 grid gap-3">{view.feedback.map((f) => <Word key={f.id} f={f} view={view} about={named} act={act} />)}</ul> : null}
    </Panel>
  );
}
