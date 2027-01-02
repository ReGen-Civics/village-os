/** Beside the camp: who is coming, and a person to talk to. */
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { GuestView } from "@shared/camp";
import { BTN_SECONDARY, HINT, RING } from "@/components/journey/look";
import { dayList } from "./campDates";
import { Panel, Said } from "./parts";
import { letterTo } from "./writeTo";

export default function Around({ view }: { view: GuestView }) {
  const { t } = useLingui();
  const { contact } = view.words;
  const { whatsapp, emails, call } = view.reach;
  const n = view.confirmed;
  const digits = (phone: string) => phone.replace(/\D/g, "");
  return (
    <>
      {/* Nothing until a few people are coming, so nobody meets an empty room (WHO_FROM in shared/camp.ts). */}
      {n ? <Panel id="who" title={t({ message: "Who's coming", context: "camp" })}>
        <p className="mt-3 text-foreground">{t({ message: plural(n, { one: "# person so far", other: "# people so far" }), context: "camp, how many are coming" })}</p>
        {view.guests.length ? (
          <ul className="mt-4 grid gap-3">
            {view.guests.map((g, i) => (
              <li key={`${g.name}-${i}`} className="flex items-center gap-3">
                <span aria-hidden="true" className={`${RING} font-display text-lg`}>{Array.from(g.name)[0]}</span>
                <span className="min-w-0">
                  <span className="block font-semibold text-foreground">{g.name}</span>
                  {g.days.length ? <span className={`${HINT} block`}>{dayList(g.days)}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <p className={`${HINT} mt-3`}>{t({ message: "Only people who chose to share their name are shown.", context: "camp" })}</p>
      </Panel> : null}
      {contact || whatsapp || emails.length ? (
        <Panel id="contact" title={t({ message: "Talk to a person", context: "camp" })}>
          <Said en={contact} x="mt-3" />
          {/* Each opens the guest's own app with the camp's name in it, and nothing goes until they send it. */}
          {whatsapp ? <a href={`https://wa.me/${digits(whatsapp)}?text=${encodeURIComponent(`${view.title}: `)}`} target="_blank" rel="noreferrer" className={`${BTN_SECONDARY} mt-4 w-full`}>{t({ message: `Write on WhatsApp: ${whatsapp}`, context: "camp" })}</a> : null}
          {emails.length ? <a href={letterTo(emails, view.title)} className={`${BTN_SECONDARY} mt-3 w-full`}>{t({ message: "Write an email", context: "camp" })}</a> : null}
          {call ? <a href={`tel:+${digits(call)}`} className={`${BTN_SECONDARY} mt-3 w-full`}>{t({ message: `Call ${call}`, context: "camp, ring a phone number" })}</a> : null}
        </Panel>
      ) : null}
    </>
  );
}
