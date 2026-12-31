/** The camp's dates and every word about it, on one form. Also how the first camp is started, and how a list comes in. */
import { useEffect, useState, type ReactNode } from "react";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { CORE_DAYS, EMPTY_DESK_WORDS, EMPTY_WORDS, LIMITS, daysOf, isDay, type CampDeskWords, type CampWords, type DeskView } from "@shared/camp";
import { CARD, H2, HINT, NOTE } from "@/components/journey/look";
import { confirmLeave, useSaveSurface } from "@/lib/unsavedChanges";
import { campCall } from "../campApi";
import { longDay, runName, weekday } from "../campDates";
import { Form, Long, TWO, useFields, type Act } from "../parts";
import { DeskForm, PANEL } from "./DeskForm";

/** The marks an invitation is written with (shared/camp.ts `fillMessage`). */
const MARKS = { name: "{name}", role: "{role}", from: "{from}", link: "{link}" }; // i18n-ok: marks the server fills in, the same in every language

/** A day as the list of changes says it. One still being typed (a year with a digit too many) is said as it stands. */
const day = (d: string | null) => (d && isDay(d) ? longDay(d) : (d ?? ""));

const Part = ({ title, children }: { title: ReactNode; children: ReactNode }) => (
  <fieldset className="grid gap-4 border-t border-border pt-4">
    <legend className="pr-3 font-display text-xl text-foreground">{title}</legend>
    {children}
  </fieldset>
);

export default function SettingsForm({ view, act, onDone }: { view?: DeskView; act: Act; onDone?(): void }) {
  const { t } = useLingui();
  const { title = "", startsOn = "", endsOn = "", coreFrom, words: said = EMPTY_WORDS, desk: ours = EMPTY_DESK_WORDS } = view ?? {};
  const camp = useFields({ title, startsOn, endsOn, coreFrom: coreFrom ?? "", leads: ours.leads.join(", ") }, () => true);
  const { f, line, box, pick } = camp;
  const w = useFields<CampWords>(said, (k) => k !== "contact");
  const d = useFields<CampDeskWords>(ours, (k) => k !== "replyTo");
  const all = daysOf(f.startsOn, f.endsOn);
  const runs = all.slice(CORE_DAYS - 1).map((_, i) => all.slice(i, i + CORE_DAYS));
  // The core days have to fit inside the camp. When new days leave them out they are let go here, where the person sees it, and the list of changes says so.
  const lost = !!f.coreFrom && all.length > 0 && !runs.some((days) => days[0] === f.coreFrom);
  useEffect(() => { if (lost) camp.put({ coreFrom: "" }); }, [lost]); // eslint-disable-line react-hooks/exhaustive-deps
  const core = all.includes(f.coreFrom) ? f.coreFrom : null;
  /** A new camp is sent whole. A change to one sends only what was changed, so it never puts back what another host has just saved. */
  const sends = () => {
    if (!view) return { ...f, coreFrom: core, words: w.f, desk: { ...d.f, leads: f.leads.split(",") } };
    const { leads, coreFrom: picked, ...rest } = camp.changedOnly();
    const days = picked !== undefined || rest.startsOn !== undefined || rest.endsOn !== undefined;
    return { ...rest, ...(days ? { coreFrom: core } : {}), words: w.changedOnly(), desk: { ...d.changedOnly(), ...(leads === undefined ? {} : { leads: leads.split(",") }) } };
  };
  /** The camp this form was opened on. Another host may start the next one while it is open, and these words are not that one's. */
  const [openedOn] = useState(view?.id);
  const past = view?.id !== openedOn;
  const three = { rows: 3, maxLength: LIMITS.long };
  return (
    <DeskForm
      fields={[camp, w, d]}
      place={PANEL}
      guards={!view || past}
      what={view ? t({ message: "Camp settings", context: "camp desk" }) : t({ message: "Start a camp", context: "camp desk" })}
      x={CARD}
      act={act}
      go={() => campCall(view ? "PUT" : "POST", view ? "/desk/settings" : "/desk/start", sends())}
      said={view ? t({ message: "Settings saved.", context: "camp desk" }) : t({ message: "The camp is started. Now add people.", context: "camp desk" })}
      off={past || !f.title.trim() || !f.startsOn || !f.endsOn}
      save={view ? undefined : t({ message: "Start the camp", context: "camp desk" })}
      onDone={() => onDone?.()}
      onCancel={onDone}
    >
      <h2 className={H2}>{view ? t({ message: "Camp settings", context: "camp desk" }) : t({ message: "Start a camp", context: "camp desk" })}</h2>
      {past ? <p role="status" className="text-foreground">{t({ message: "Another camp has started since you opened this, so it cannot be saved here. Copy the words you want to keep, then close it.", context: "camp desk" })}</p> : null}
      <div className="grid gap-4 sm:grid-cols-3">
        {line("title", t({ message: "Its name", context: "camp desk, the camp's name" }), { required: true, hint: t({ message: "Anyone at the door can read it, so leave out the dates and the place.", context: "camp desk" }) })}
        {box("startsOn", t({ message: "First day", context: "camp desk" }), "date", { required: true }, day)}
        {box("endsOn", t({ message: "Last day", context: "camp desk" }), "date", { required: true, min: f.startsOn }, day)}
      </div>
      {runs.length > 1 ? pick("coreFrom", t({ message: "The core days", context: "camp desk" }), [["", t({ message: "Not chosen yet", context: "camp desk, the core days" })], ...runs.map((days) => [days[0], runName({ days }, weekday)] as const)], { hint: t({ message: "Leave this open until enough people have answered.", context: "camp desk" }) }) : null}
      <Part title={t({ message: "What guests read", context: "camp desk" })}>
        {w.line("doorLine", t({ message: "One line at the door", context: "camp desk" }), { hint: t({ message: "Anyone can read this one. Leave out dates, places and names.", context: "camp desk" }) })}
        {w.long("purpose", t({ message: "What the camp is for", context: "camp desk" }), three)}
        {w.long("purposeEs", t({ message: "What the camp is for, in Spanish", context: "camp desk" }), three)}
        {w.long("about", t({ message: "How the days work", context: "camp desk" }), three)}
        {w.long("aboutEs", t({ message: "How the days work, in Spanish", context: "camp desk" }), three)}
        {w.long("expect", t({ message: "What this is and is not yet", context: "camp desk" }), { ...three, hint: t({ message: "Pay, roles, travel, what is covered.", context: "camp desk" }) })}
        {w.long("expectEs", t({ message: "What this is and is not yet, in Spanish", context: "camp desk" }), three)}
        <div className={TWO}>
          {w.line("host", t({ message: "Who holds the camp", context: "camp desk" }))}
          {w.line("hostEs", t({ message: "Who holds the camp, in Spanish", context: "camp desk" }))}
          {w.line("place", t({ message: "Where it is", context: "camp desk" }), { maxLength: LIMITS.short })}
          {w.line("contact", t({ message: "Who to call or write to", context: "camp desk" }))}
        </div>
      </Part>
      <Part title={t({ message: "For the planning team", context: "camp desk" })}>
        {d.long("notice", t({ message: "Notice at the top of the desk", context: "camp desk" }), { rows: 1 })}
        <div className={TWO}>
          {d.line("stepVote", t({ message: "Vote: who and by when", context: "camp desk" }))}
          {d.line("stepDecide", t({ message: "Decide: who and by when", context: "camp desk" }))}
          {d.line("stepInvite", t({ message: "Invite: who and by when", context: "camp desk" }))}
          {d.line("stepReply", t({ message: "Reply: who and by when", context: "camp desk" }))}
        </div>
        {line("leads", t({ message: "Who reaches out", context: "camp desk" }), { maxLength: 400, hint: t({ message: "Names with a comma between them.", context: "camp desk" }) })}
      </Part>
      <Part title={t({ message: "The invitation", context: "camp desk" })}>
        <p className={NOTE}>{t({ message: `These fill in for each person: ${MARKS.name}, ${MARKS.role}, ${MARKS.from} and ${MARKS.link}. A line with ${MARKS.role} is left out when no role is being explored.`, context: "camp desk, the words in curly brackets stay as they are" })}</p>
        {d.line("subject", t({ message: "Email subject", context: "camp desk" }))}
        {d.long("message", t({ message: "Email", context: "camp desk, the words of the invitation" }), { rows: 6, maxLength: LIMITS.long, hint: t({ message: "Their own link is added at the end when you leave it out.", context: "camp desk" }) })}
        {d.box("replyTo", t({ message: "Where replies go", context: "camp desk, the address a guest's reply to the invitation lands at" }), "email", { autoComplete: "off", hint: t({ message: "An inbox somebody reads. The planning team can see it. Leave it empty and replies go to the address the village sends from.", context: "camp desk" }) })}
        {d.long("shortText", t({ message: "Short text for WhatsApp", context: "camp desk" }), { rows: 3 })}
        <p className={HINT}>{t({ message: "Saving sends nothing.", context: "camp desk" })}</p>
      </Part>
    </DeskForm>
  );
}

export function BringIn({ act, onDone }: { act: Act; onDone(): void }) {
  const { t } = useLingui();
  const [list, setList] = useState("");
  const [sending, setSending] = useState(false);
  const { id } = useSaveSurface({ count: list.trim() ? 1 : 0, guards: true, place: PANEL, changes: () => [{ label: t({ message: "The list", context: "camp desk" }), typed: () => list }], save: async () => ({ ok: false }), discard: () => setList("") });
  const [n, setN] = useState<{ added: number; updated: number; filled: number } | null>(null);
  const told = n && [
    t({ message: plural(n.added, { one: "# person added", other: "# people added" }), context: "camp desk" }),
    t({ message: plural(n.updated, { one: "# email filled in", other: "# emails filled in" }), context: "camp desk" }),
    n.filled ? t({ message: plural(n.filled, { one: "# empty place filled in", other: "# empty places filled in" }), context: "camp desk, words and days that came in with a camp file" }) : "",
  ];
  return (
    <Form x={CARD} act={act} go={async () => { setSending(true); try { setN(await campCall("POST", "/desk/import", { list })); } finally { setSending(false); } }} inert={sending} off={!list.trim()} save={t({ message: "Bring them in", context: "camp desk" })} onDone={() => setList("")} onCancel={() => { if (confirmLeave(id)) onDone(); }} back={t({ message: "Close", context: "camp desk" })}>
      <h2 className={H2}>{t({ message: "Bring in a list", context: "camp desk" })}</h2>
      <p className={NOTE}>{t({ message: "One person a line: name, email. Somebody already here keeps everything they have, and gets an email only if theirs is missing.", context: "camp desk" })}</p>
      <p className={HINT}>{t({ message: "A camp file works here too. It fills in the words, days and answers that are still empty, and changes nothing you have written.", context: "camp desk" })}</p>
      {/* A camp file is long, so this one box has no limit of its own. The server reads what it can and says what it took. */}
      <Long label={t({ message: "The list", context: "camp desk" })} rows={6} maxLength={undefined} value={list} onText={setList} />
      {told ? <p role="status" className="font-semibold text-open">{told.filter(Boolean).join(", ")}.</p> : null}
    </Form>
  );
}
