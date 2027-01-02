/**
 * A CONFIRMATION EMAIL THAT WAS LOST, SAID ON THE GATE (shared/confirmationLetter.ts): a line on the card of an application
 * the village keeps with its address not confirmed, and one line above the cards for each application nobody may open yet,
 * with its roles and when it is cleared. Never whose it is. Nothing here orders, hides or changes a card.
 */
import "./gate.css";
import { Trans, useLingui } from "@lingui/react/macro";
import type { LetterLost, UnseenApplication } from "@shared/confirmationLetter";

export function LetterLostLine({ lost }: { lost: LetterLost | undefined }) {
  if (!lost) return null;
  return (
    <p className="gate-card-line gate-card-flag" role="note" data-gate-letter-lost={lost}>
      {lost === "spam" ? (
        <Trans context="admin gate board, a card whose confirmation email was marked as spam">The confirmation was marked as spam. Their address is not confirmed.</Trans>
      ) : (
        <Trans context="admin gate board, a card whose confirmation email came back">The confirmation did not arrive. Their address is not confirmed.</Trans>
      )}
    </p>
  );
}

export function UnseenLines({ unseen }: { unseen: readonly UnseenApplication[] | undefined }) {
  const { t, i18n } = useLingui();
  if (!unseen?.length) return null;
  const list = new Intl.ListFormat(i18n.locale, { style: "long", type: "conjunction" });
  const day = new Intl.DateTimeFormat(i18n.locale, { weekday: "long", hour: "numeric", minute: "2-digit" });
  return (
    <ul className="gate-unseen" data-gate-unseen={unseen.length} aria-label={t({ message: "Applications whose confirmation was lost", context: "admin gate board, the list of applications nobody may open yet" })}>
      {unseen.map((u, i) => {
        const roles = list.format(u.roles) || t({ message: "a role", context: "admin gate board, an application that names no role" });
        const when = day.format(new Date(u.clearsAt));
        return (
          <li key={i} className="gate-note" data-gate-letter-lost={u.lost}>
            {u.lost === "spam" ? (
              <Trans context="admin gate board, an application nobody may open yet: its confirmation email was marked as spam">Somebody applied for {roles}. The confirmation was marked as spam, so it can't be opened. It is cleared on {when} unless they confirm.</Trans>
            ) : (
              <Trans context="admin gate board, an application nobody may open yet: its confirmation email came back">Somebody applied for {roles}. The confirmation did not arrive, so it can't be opened. It is cleared on {when} unless they confirm.</Trans>
            )}
          </li>
        );
      })}
    </ul>
  );
}
