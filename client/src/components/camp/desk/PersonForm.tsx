/** Add somebody, or edit their details. A host also keeps the address their invitation goes to. */
import { useLingui } from "@lingui/react/macro";
import { GROUPS, type CampGroup, type CampPerson, type DeskView } from "@shared/camp";
import { CARD, H2, HINT, LABEL } from "@/components/journey/look";
import { campCall } from "../campApi";
import { dayList, longDay, shortWeekday } from "../campDates";
import { AskTwice, Choice, ROW, TWO, useFields, type Act } from "../parts";
import { DeskForm, PANEL } from "./DeskForm";
import { GROUP_WORDS, say } from "./deskWords";

export default function PersonForm({ view, person, email = "", act, onDone }: { view: DeskView; person?: CampPerson; email?: string; act: Act; onDone(removed?: boolean): void }) {
  const { t } = useLingui();
  const { name = "", role = "", group = "first", seats = 1, greet = "", note = "", invitedDays = [] } = person ?? {};
  const fields = useFields({ name, role, group: group as CampGroup, seats, greet, note, invitedDays, mail: email }, (k) => k !== "mail" && k !== "note");
  const { f, put, line, long, box, pick, mark } = fields;
  const sends = () => { const { mail, ...rest } = person ? fields.changedOnly() : f; return { ...rest, ...(view.host && f.mail !== email ? { email: f.mail } : {}) }; };
  const days = t({ message: "Days they are asked for", context: "camp desk" });
  return (
    <DeskForm
      fields={[fields]}
      place={PANEL}
      guards={!person}
      what={person ? name : t({ message: "Add a person", context: "camp desk" })}
      x={CARD}
      act={act}
      go={() => campCall(person ? "PATCH" : "POST", `/desk/people${person ? `/${person.id}` : ""}`, sends())}
      said={person ? t({ message: "Details saved.", context: "camp desk" }) : t({ message: `${f.name} added.`, context: "camp desk" })}
      off={!f.name.trim()}
      onDone={() => onDone()}
      onCancel={() => onDone()}
      more={
        person && view.host ? (
          <AskTwice
            k="danger"
            ask={<>{t({ message: `Remove ${name} from the camp? Their answers go too.`, context: "camp desk" })}{view.openLink ? <> {t({ message: "While the open link is open, they can add themselves again. To keep them out, set their decision to No.", context: "camp desk" })}</> : null}</>}
            yes={t({ message: "Yes, remove them", context: "camp desk" })}
            onYes={async () => { if (await act(() => campCall("DELETE", `/desk/people/${person.id}`), t({ message: `${name} removed.`, context: "camp desk" }))) onDone(true); }}
          >
            {t({ message: "Remove", context: "camp" })}
          </AskTwice>
        ) : null
      }
    >
      <h2 className={H2}>{person ? t({ message: "Edit details", context: "camp desk" }) : t({ message: "Add a person", context: "camp desk" })}</h2>
      <div className={TWO}>
        {line("name", t({ message: "Name", context: "camp desk, a person's name" }), { required: true, autoFocus: true, autoComplete: "off" })}
        {line("role", t({ message: "Role we are exploring", context: "camp desk" }))}
        {pick("group", t({ message: "Round", context: "camp desk, which group a person is in" }), GROUPS.filter((g) => view.host || g !== "core" || f.group === g).map((g) => [g, say(GROUP_WORDS[g].name)]), { disabled: !view.host && f.group === "core" })}
        {box("seats", t({ message: "How many people", context: "camp desk" }), "number", { min: 1, max: 60 })}
        {line("greet", t({ message: "Name to use in the invite", context: "camp desk" }), { maxLength: 60, hint: t({ message: "Leave it empty to use their first name.", context: "camp desk" }) })}
        {view.host ? box("mail", t({ message: "Email", context: "camp desk, a person's address" }), "email", { autoComplete: "off", hint: person?.hasEmail ? t({ message: "Only the hosts see it. Changing or clearing it ends their link on every device, so hand them a new one after.", context: "camp desk" }) : t({ message: "Only the hosts see it. It is also how they get in.", context: "camp desk" }) }) : null}
      </div>
      {long("note", t({ message: "Note", context: "camp desk, about a person" }), { hint: t({ message: "Facts only. Everyone on the planning team can read it, and the person never does.", context: "camp desk" }) })}
      <div role="group" aria-label={days} {...mark("invitedDays", days, dayList)}>
        <p className={LABEL}>{days}</p>
        <p className={HINT}>{t({ message: "Choose none to ask for the whole camp.", context: "camp desk" })}</p>
        <div className={`${ROW} mt-2`}>
          {view.days.map((d) => {
            const on = f.invitedDays.includes(d);
            return <Choice key={d} aria-pressed={on} aria-label={longDay(d)} onClick={() => put({ invitedDays: view.days.filter((x) => (x === d ? !on : f.invitedDays.includes(x))) })}>{shortWeekday(d)}</Choice>;
          })}
        </div>
      </div>
    </DeskForm>
  );
}
