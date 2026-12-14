/**
 * THE ROLES TAB AS ROLE CARDS (the lead, 8 Dec 2026, on a screenshot of the board: "when I'm in the roles tab I see the
 * role cards first with the total number of applicants on that card and seeing all the cards, then when I open the card
 * I see all the applicant cards inside of it").
 *
 *   RoleCardGrid   level one: one card per role with proposals, its name, its circle, how many are proposing and how
 *                  many wait on the reader, every role at once
 *   RoleOpened     level two: the way back, then the role's own heading; the applicant cards go inside it
 *
 * The cards are counted from the board as the filters leave it, so a filter narrows both levels alike. The role that is
 * open is kept in the address (`rolecard=`), so a link opens it directly; the old admin's garden link keeps it as it
 * keeps `place` and `view`. Nothing here orders, scores or hides a person: each role's applicants stand inside it in
 * people's vote order, exactly as the section did before.
 */
import "./gate.css";
import type { MouseEvent, ReactNode } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { ArrowLeft } from "lucide-react";

/** The address parameter holding the open role card. */
export const ROLE_CARD_PARAM = "rolecard";

/** How the card of proposals naming no role is written in the address. */
export const NO_ROLE_CARD = "-";

/** Every role's proposals at once, role by role, as the tab drew them before the cards (written `rolecard=*`). */
export const ALL_ROLE_CARDS = "*";

/**
 * The open role card named in an address's query: a role's name, null for the card of proposals naming no role, or
 * undefined when no card is open.
 */
export function roleCardOf(search: string): string | null | undefined {
  const v = new URLSearchParams(search).get(ROLE_CARD_PARAM);
  if (!v || !v.trim()) return undefined;
  return v === NO_ROLE_CARD ? null : v;
}

/** The same query with this role card open (null: the no-role card), or with none (undefined). Every other parameter stays. */
export function withRoleCard(search: string, role: string | null | undefined): string {
  const q = new URLSearchParams(search);
  if (role === undefined) q.delete(ROLE_CARD_PARAM);
  else q.set(ROLE_CARD_PARAM, role ?? NO_ROLE_CARD);
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** "Operations Steward (Stewards Circle)" as the desk names a role, read as its name and its circle. */
export function roleNameParts(full: string): { name: string; circle: string | null } {
  const m = /^(.*) \(([^()]+)\)$/.exec(full);
  return m ? { name: m[1], circle: m[2] } : { name: full, circle: null };
}

export interface RoleCardFacts {
  /** The role as the board names it; null for the proposals that name no role. */
  role: string | null;
  count: number;
  waitsOnYou: number;
}

/** A stable key for a role card, safe in an id. */
const keyOf = (role: string | null): string => (role ?? "none").replace(/[^a-zA-Z0-9-]/g, "-");

export function RoleCardGrid({ roles, hrefOf, onOpen }: { roles: readonly RoleCardFacts[]; hrefOf: (role: string | null) => string; onOpen: (role: string | null) => void }) {
  const { t } = useLingui();
  return (
    <>
    <ul className="gate-role-grid" data-gate-ranked="" data-gate-role-grid="" aria-label={t({ message: "Roles with proposals", context: "admin gate board, the grid of role cards" })}>
      {roles.map((r) => {
        const { name, circle } = r.role ? roleNameParts(r.role) : { name: t({ message: "No role named", context: "admin gate board, the section of proposals that name no role" }), circle: null };
        const n = r.count;
        const mine = r.waitsOnYou;
        const open = (e: MouseEvent<HTMLAnchorElement>) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          onOpen(r.role);
        };
        return (
          <li key={keyOf(r.role)} className="gate-role-card" data-gate-role-card={r.role ?? ""}>
            <a className="gate-role-card-door" href={hrefOf(r.role)} onClick={open} data-gate-role-open={r.role ?? ""}>
              <span className="gate-role-card-name">{name}</span>
              {circle ? <span className="gate-role-card-circle">{circle}</span> : null}
              <span className="gate-role-card-count" data-gate-role-count={n}>
                <strong>{n}</strong> {t({ message: "proposing", context: "admin gate board, a role card: how many people are proposing, after the number" })}
              </span>
              {mine ? (
                <span className="gate-role-card-yours" data-gate-role-yours={mine}>
                  {t({ message: `${mine} wait on you`, context: "admin gate board, how many of this role's proposals wait on the reader" })}
                </span>
              ) : null}
              <span className="gate-role-card-see" aria-hidden="true">
                <Trans context="admin gate board, a role card's door">See the proposals</Trans>
              </span>
            </a>
          </li>
        );
      })}
    </ul>
    {roles.length > 1 ? (
      <p className="gate-note">
        <a
          className="gate-role-all"
          href={hrefOf(ALL_ROLE_CARDS)}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
            e.preventDefault();
            onOpen(ALL_ROLE_CARDS);
          }}
          data-gate-role-all=""
        >
          <Trans context="admin gate board, under the role cards: every role's proposals on one page, role by role">See every proposal, role by role</Trans>
        </a>
      </p>
    ) : null}
    </>
  );
}

/** Level two: the way back to every role, and the open role's heading over its applicant cards. */
export function RoleOpened({ role, facts, backHref, onBack, children }: { role: string | null; facts: RoleCardFacts | null; backHref: string; onBack: () => void; children: ReactNode }) {
  const { t } = useLingui();
  const { name, circle } = role ? roleNameParts(role) : { name: t({ message: "No role named", context: "admin gate board, the section of proposals that name no role" }), circle: null };
  const id = `gate-role-open-${keyOf(role)}`;
  const n = facts?.count ?? 0;
  const mine = facts?.waitsOnYou ?? 0;
  return (
    <section className="gate-band gate-role-open" data-gate-role-section={role ?? ""} data-gate-role-opened={role ?? ""} aria-labelledby={id}>
      <a
        className="gate-retry gate-role-back"
        href={backHref}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
          e.preventDefault();
          onBack();
        }}
        data-gate-role-back=""
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        <Trans context="admin gate board, from one role's proposals back to every role card">All roles</Trans>
      </a>
      <h4 id={id} className="gate-col-head">
        <span>
          {name}
          {circle ? <span className="gate-small"> · {circle}</span> : null}
        </span>{" "}
        <span className="gate-small">
          <span data-gate-role-count={n}>{t({ message: `${n} proposing`, context: "admin gate board, how many are proposing for this role" })}</span>
          {mine ? <> · <span data-gate-role-yours={mine}>{t({ message: `${mine} wait on you`, context: "admin gate board, how many of this role's proposals wait on the reader" })}</span></> : null}
        </span>
      </h4>
      {facts ? children : (
        <p className="gate-note" data-gate-role-none="">
          <Trans context="admin gate board, an opened role card with nothing under the filters">No proposals for this role match the filters now.</Trans>
        </p>
      )}
    </section>
  );
}
