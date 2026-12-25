/**
 * THE QUESTION BEFORE A RENEWAL, IN THE READER'S LANGUAGE (23 Dec 2026): word for word what the server answers in English
 * (`renewalQuestion`, shared/renewalPay.ts), said from the facts it sends with it. renewalWords.test.tsx holds the two equal.
 *
 * `useRenewalAsk` asks it and waits. Each page draws the question itself, where the press was and in the look of its other questions.
 *
 * What a translator needs to know is a `comment` here, and a `context` only where a message is so short that it must have one: every page
 * that loads this file downloads a context, and never a comment.
 */
import { useState } from "react";
import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { displayLocale } from "@/lib/displayLocale";
import type { RenewalRisk } from "@shared/renewalPay";

const day = (iso: string) => new Intl.DateTimeFormat(displayLocale(), { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(iso));

export function useRenewalWords() {
  const { t } = useLingui();
  const holds = (r: RenewalRisk): string => {
    const { name } = r;
    if (r.only) return t({ message: `${name} holds this role now.`, comment: "renewal: before accepting somebody who holds the role" });
    const roles = new Intl.ListFormat(displayLocale()).format(r.roles);
    return t({ message: `${name} holds ${roles} now.`, context: "renewal: before accepting" });
  };
  /** When it is safe: "that invoice" after the reason, and whose it is where a row leaves the reason out. */
  const wait = (r: RenewalRisk, row?: boolean): string => {
    const { name } = r;
    const due = day(r.dueOn);
    const by = r.vote || !r.acceptBy ? "" : day(r.acceptBy);
    if (row) {
      if (r.sent && by) return t({ message: `Wait until ${name}'s invoice is approved, then accept by ${by}.`, comment: "renewal: a row in what waits on you" });
      return by
        ? t({ message: `Wait until ${name}'s invoice is in and approved (due by ${due}), then accept by ${by}.`, comment: "renewal: a row in what waits on you" })
        : t({ message: `Wait until ${name}'s invoice is in and approved (due by ${due}).`, comment: "renewal: a row in what waits on you" });
    }
    if (r.also) {
      return by
        ? t({ message: `Wait until both are approved, then accept by ${by}, and no day is lost.`, comment: "renewal: when it is safe. 'Both' are invoices" })
        : t({ message: "Wait until both are approved.", comment: "renewal: when it is safe. 'Both' are invoices" });
    }
    if (r.sent) {
      return by
        ? t({ message: `Wait until it is approved, then accept by ${by}, and no day is lost.`, comment: "renewal: when it is safe. 'It' is an invoice" })
        : t({ message: "Wait until it is approved.", comment: "renewal: when it is safe. 'It' is an invoice" });
    }
    return by
      ? t({ message: `Wait until that invoice is in and approved (due by ${due}), then accept by ${by}, when the next moon begins, and no day is lost.`, comment: "renewal: when it is safe" })
      : t({ message: `Wait until that invoice is in and approved (due by ${due}).`, comment: "renewal: when it is safe" });
  };
  /** The other invoice at stake, in a breath: the question is read on a phone. */
  const beside = ({ also }: RenewalRisk): string => {
    if (!also) return "";
    const { days } = also;
    return ` ${also.running
      ? t({ message: `This moon's is sent and not approved yet: if it is sent back, ${plural(days, { one: "one day", other: "# days" })} could not be on it again.`, comment: "renewal: this moon's invoice, beside another that has not been sent" })
      : t({ message: `Last moon's is sent and not approved yet: if it is sent back, ${plural(days, { one: "one day", other: "# days" })} could not be on it again.`, comment: "renewal: last moon's invoice, beside this moon's" })}`;
  };
  /** What an invoice sent and not approved yet would lose, were it sent back. */
  const losesIfBack = (r: RenewalRisk): string => {
    const { name, days } = r;
    if (r.today && r.moon.running) return `${t({ message: `${name}'s invoice for this moon is sent and not approved yet.`, comment: "renewal: an invoice that can still be sent back" })} ${t({ message: `Accepting ends the present agreement today, and if that invoice is sent back, ${plural(days, { one: "the day", other: "the # days" })} before today could not be on it again.`, comment: "renewal: what would be lost, accepted today" })}`;
    const from = day(r.moon.firstDay);
    const to = day(r.moon.lastDay);
    const sent = t({ message: `${name}'s invoice for the moon from ${from} to ${to} is sent and not approved yet.`, comment: "renewal: an invoice that can still be sent back" });
    if (r.today) return `${sent} ${t({ message: "Accepting ends the present agreement today, and if that invoice is sent back, none of those days could be on it again.", comment: "renewal: what would be lost, accepted today with last moon's invoice not approved" })}`;
    const on = day(r.endsOn);
    const ends = r.vote
      ? t({ message: `If the village says yes, the present agreement ends on ${on} at the earliest.`, comment: "renewal: before a vote is opened" })
      : t({ message: `Accepting ends the present agreement on ${on}.`, comment: "renewal: accepted ahead of its first day" });
    return `${sent} ${ends} ${t({ message: `If that invoice is not approved before then and is sent back, ${plural(days, { one: "the day", other: "the # days" })} before ${on} could not be on it again.`, comment: "renewal: what would be lost" })}`;
  };
  const loses = (r: RenewalRisk): string => {
    if (r.sent) return losesIfBack(r);
    const { name, days } = r;
    const on = day(r.endsOn);
    const from = day(r.moon.firstDay);
    const to = day(r.moon.lastDay);
    if (r.vote) return t({ message: `If the village says yes, the present agreement ends on ${on} at the earliest, and ${name}'s invoice for the moon from ${from} to ${to} has not been sent. If it is not in before then, ${plural(days, { one: "the day", other: "the # days" })} before ${on} would not be on it.`, comment: "renewal: what would be lost, before a vote is opened" });
    if (!r.today) return t({ message: `Accepting ends the present agreement on ${on}, and ${name}'s invoice for the moon from ${from} to ${to} has not been sent. If it is not in before then, ${plural(days, { one: "the day", other: "the # days" })} before ${on} would not be on it.`, comment: "renewal: what would be lost, accepted ahead of its first day" });
    if (r.moon.running) return t({ message: `Accepting ends the present agreement today, and ${name}'s invoice for this moon has not been sent, so ${plural(days, { one: "the day", other: "the # days" })} before today would not be on it.`, comment: "renewal: what would be lost, accepted today" });
    return t({ message: `Accepting ends the present agreement today, and ${name}'s invoice for the moon from ${from} to ${to} has not been sent, so none of those days would be on it.`, comment: "renewal: what would be lost, accepted today with last moon's invoice missing" });
  };
  return {
    question: (r: RenewalRisk): string => `${holds(r)} ${loses(r)}${beside(r)} ${wait(r)}`,
    /** The same in one breath, for a row in the list of what waits on somebody. */
    line: (r: RenewalRisk): string => `${holds(r)} ${wait(r, true)}`,
    wait: t({ message: "Wait", context: "renewal: the button that changes nothing" }),
    anyway: t({ message: "Accept anyway", context: "renewal: the button that goes on" }),
    voteAnyway: t({ message: "Put it to the village anyway", comment: "renewal: the button that goes on to a vote" }),
  };
}

/** One question at a time: `ask` waits for its answer, true to go on and false to leave everything as it was. */
export function useRenewalAsk() {
  const W = useRenewalWords();
  const [open, setOpen] = useState<{ risk: RenewalRisk; from: Element | null; go: (yes: boolean) => void } | null>(null);
  return {
    ask: (risk: RenewalRisk) =>
      new Promise<boolean>((go) =>
        setOpen((was) => {
          // Another button was pressed meanwhile: the question before is left as "Wait", so its own button comes back.
          was?.go(false);
          return { risk, from: document.activeElement, go };
        }),
      ),
    asked: open && {
      text: W.question(open.risk),
      wait: W.wait,
      anyway: open.risk.vote ? W.voteAnyway : W.anyway,
      answer: (yes: boolean) => {
        setOpen(null);
        open.go(yes);
        // Back to the button that was pressed, once it can be pressed again.
        setTimeout(() => (open.from as HTMLElement | null)?.focus(), 60);
      },
    },
  };
}
export type RenewalAsked = NonNullable<ReturnType<typeof useRenewalAsk>["asked"]>;

/** The question takes the eye and the focus as it opens: the middle of the screen, clear of the header and of a phone's foot. */
export const meetQuestion = (el: HTMLElement | null) => {
  el?.scrollIntoView?.({ block: "center" });
  el?.focus({ preventScroll: true });
};
