/** Beside the camp: who is coming, and a person to talk to. */
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { GuestView } from "@shared/camp";
import { BTN_SECONDARY, HINT, RING } from "@/components/journey/look";
import { dayList, phoneIn } from "./campDates";
import { Panel, Said } from "./parts";
import { emailsIn, letterTo } from "./writeTo";

export default function Around({ view }: { view: GuestView }) {
  const { t } = useLingui();
  const { contact } = view.words;
  const n = view.confirmed;
  const phone = phoneIn(contact);
  const emails = emailsIn(contact);
  const whatsapp = /whatsapp/i.test(contact);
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
      {contact ? (
        <Panel id="contact" title={t({ message: "Talk to a person", context: "camp" })}>
          <Said en={contact} x="mt-3" />
          {phone ? (
            <a href={whatsapp ? `https://wa.me/${phone.replace(/\D/g, "")}` : `tel:+${phone.replace(/\D/g, "")}`} target={whatsapp ? "_blank" : undefined} rel="noreferrer" className={`${BTN_SECONDARY} mt-4 w-full`}>
              {whatsapp ? t({ message: `Write on WhatsApp: ${phone}`, context: "camp" }) : t({ message: `Call ${phone}`, context: "camp, ring a phone number" })}
            </a>
          ) : null}
          {/* The addresses stand in the hosts' words above, for whoever's mail does not open from a page. */}
          {emails.length ? <a href={letterTo(emails, view.title)} className={`${BTN_SECONDARY} mt-3 w-full`}>{t({ message: "Write an email", context: "camp" })}</a> : null}
        </Panel>
      ) : null}
    </>
  );
}
