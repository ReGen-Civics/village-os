/**
 * WHEN THE VILLAGE PLANS A SEASON, IN ONE TRUE LINE ABOUT TODAY. Everyone's plans and Your plan both draw it from the
 * state the server sends with the dates (shared/seasonPlans.ts `planWindowPayload`), so the two tabs cannot say
 * different things. Everyone's plans used to say "Planning runs from ... to ..." whatever the day was, a fortnight
 * after the window had closed, while the tab beside it said it had closed.
 */
// A value import of the runtime, so the build compiles these messages (client/src/config/navWords.ts says why).
import { i18n as appI18n, type I18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { civilDayWords, type PlanWindowPayload } from "@shared/seasonPlans";

export function planningLine(w: Pick<PlanWindowPayload, "state" | "opensOn" | "closesOn">, i18n: I18n = appI18n): string {
  const from = civilDayWords(w.opensOn, i18n.locale);
  const to = civilDayWords(w.closesOn, i18n.locale);
  switch (w.state) {
    case "before":
      return i18n._(msg({ message: `Planning opens on ${from}.`, context: "season, the planning window: not open yet" }));
    case "open":
      return i18n._(msg({ message: `Planning is open until ${to}.`, context: "season, the planning window: open now" }));
    case "closed":
      return i18n._(msg({ message: `Planning closed on ${to}. You can still file.`, context: "season, the planning window: closed, and a late plan is still taken" }));
  }
}
