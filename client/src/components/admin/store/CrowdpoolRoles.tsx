/**
 * THE CROWDPOOL ROOM: ROLES IN THE ONE ROLE SYSTEM (lane ROLES, R3; `server/routes/crowdpoolRoles.ts`).
 *
 * THE TOGGLE. Every offer carries a role (R5, K7), and the offer builder offers only the roles a steward marked for the
 * crowdpool. A new village's library is empty until someone marks one, so nobody can send an offer: this card says so
 * and draws the mark per role (`PUT /admin/crowdpool/roles/:roleId { listed }`). A marked role whose own card is
 * unlisted stays out of the library, and the room says why.
 *
 * THE SEATS. A confirmed offer's role parts each run a chain of applications in the role system (the first, then each
 * renewal). The card shows where each stands, and when the village did not adopt the last renewal it names the
 * steward's decision: whether to pause the commitment. Nothing pauses on its own.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitAct } from "@/components/kit/KitAct";
import { BTN_SECONDARY, CARD, HINT } from "@/components/journey/look";
import type { Offer, OfferState } from "@shared/crowdpool/model";
import type { ApplicationStatus } from "@shared/seatApplications";
import { CROWDPOOL_ROUTES, getJson, isRoleMarks, isRoleSeats, markRole, ROLE_MARK_CODES, type Got, type RoleMarkCode, type RoleMarkRow, type RoleSeatRow } from "./CrowdpoolApi";
import { whenText, type CrowdpoolWords } from "./CrowdpoolWords";

type Said = { text: string; alert?: boolean } | null;
const SaidLine = ({ said }: { said: Said }) =>
  said ? (
    <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>
      {said.text}
    </p>
  ) : null;

export function RolesCard({ token, w }: { token: string; w: CrowdpoolWords }) {
  const { t } = useLingui();
  const [got, setGot] = useState<Got<{ roles: RoleMarkRow[] }>>({ phase: "loading" });
  const [again, setAgain] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Said>(null);
  useEffect(() => {
    let live = true;
    void getJson(CROWDPOOL_ROUTES.roles, token, isRoleMarks).then((g) => {
      if (live) setGot(g);
    });
    return () => {
      live = false;
    };
  }, [token, again]);

  const mark = async (role: RoleMarkRow) => {
    setBusy(role.roleId);
    setSaid(null);
    const r = await markRole(token, role.roleId, !role.listed);
    setBusy(null);
    if (r.ok) setAgain((n) => n + 1);
    else {
      const code = r.code && (ROLE_MARK_CODES as readonly string[]).includes(r.code) ? (r.code as RoleMarkCode) : null;
      setSaid({ text: code ? w.roleMark[code] : w.pressRefused(r.code, r.message), alert: true });
    }
  };

  const roles = got.phase === "ready" ? got.body.roles : [];
  const offered = roles.filter((r) => r.inLibrary).length;
  return (
    <div className={`${CARD} space-y-3`} id="cp-roles" data-crowdpool-roles={got.phase === "ready" ? roles.length : got.phase}>
      <h4 className="font-semibold text-foreground">{t({ message: "Roles in the crowdpool", context: "the Store, Crowdpool: a group (R3)" })}</h4>
      <p className={HINT}>
        {t({ message: "Every offer carries a role, and a person can choose only the roles marked here.", context: "the Store, Crowdpool: under roles in the crowdpool (R3)" })}
      </p>
      {got.phase === "loading" ? (
        <p className={HINT}>{t({ message: "Reading the village's roles.", context: "the Store, Crowdpool: roles loading (R3)" })}</p>
      ) : got.phase !== "ready" ? (
        <p className="text-sm text-foreground" data-crowdpool-roles-unread="">
          {t({ message: "The village's roles could not be read here, so none can be marked from the room yet.", context: "the Store, Crowdpool: roles not read (R3)" })}
        </p>
      ) : (
        <>
          {offered === 0 ? (
            <p className="text-sm text-destructive" role="alert" data-crowdpool-roles-empty="">
              {t({ message: "No role is offered in the crowdpool yet, so nobody can send an offer. Mark at least one role below.", context: "the Store, Crowdpool: an empty role library (R3)" })}
            </p>
          ) : null}
          {roles.length === 0 ? (
            <p className="text-sm text-foreground">{t({ message: "This village has no live role of its own yet. Roles are made in the Roles place.", context: "the Store, Crowdpool: no roles at all (R3)" })}</p>
          ) : (
            <ul className="space-y-3">
              {roles.map((role) => (
                <li key={role.roleId} className="space-y-1" data-crowdpool-role={role.roleId} data-listed={role.listed ? "yes" : "no"} data-in-library={role.inLibrary ? "yes" : "no"}>
                  <p className="text-sm font-semibold text-foreground">{role.name}</p>
                  <p className={HINT}>
                    {role.inLibrary
                      ? t({ message: "Offered in the crowdpool.", context: "the Store, Crowdpool: a role in the library (R3)" })
                      : role.listed
                        ? t({ message: "Marked, but its role card is unlisted, so the offer builder does not show it. List the card in the Roles place.", context: "the Store, Crowdpool: a marked role whose card is unlisted (R3)" })
                        : t({ message: "Not offered in the crowdpool.", context: "the Store, Crowdpool: an unmarked role (R3)" })}
                    {role.comingSoon ? ` ${t({ message: "Its card says it is coming soon.", context: "the Store, Crowdpool: a role coming soon (R3)" })}` : ""}
                  </p>
                  <KitAct
                    kind="everyday"
                    does={
                      role.listed
                        ? t({ message: "Stops offering this role in the crowdpool. Offers already sent keep it.", context: "the Store, Crowdpool: what unmarking a role does (R3)" })
                        : t({ message: "Offers this role in the crowdpool: a person can choose it in their offer once its card is listed.", context: "the Store, Crowdpool: what marking a role does (R3)" })
                    }
                    told={t({ message: "Nobody is told by this press.", context: "the Store, Crowdpool: who is told" })}
                    line={role.listed ? t({ message: "Stops offering it. Nobody is told.", context: "the Store, Crowdpool: unmarking a role, one line (R3)" }) : t({ message: "Offers it. Nobody is told.", context: "the Store, Crowdpool: marking a role, one line (R3)" })}
                  >
                    <button type="button" className={BTN_SECONDARY} disabled={busy !== null} onClick={() => void mark(role)} data-crowdpool-role-press={role.roleId}>
                      {role.listed ? t({ message: "Stop offering it", context: "the Store, Crowdpool: a button (R3)" }) : t({ message: "Offer it in the crowdpool", context: "the Store, Crowdpool: a button (R3)" })}
                    </button>
                  </KitAct>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <SaidLine said={said} />
    </div>
  );
}

/** The states in which an offer's roles run in the role system: the person confirmed. */
const SEATED_STATES: readonly OfferState[] = ["confirmed", "delivering", "complete"];

/** Where each role part of a confirmed offer stands in the role system, and the steward's decision on a refused renewal. */
export function RoleSeats({ token, board, w, offer }: { token: string; board: { campaign: { timeZone: string } }; w: CrowdpoolWords; offer: Offer }) {
  const { t } = useLingui();
  const due = SEATED_STATES.includes(offer.state) && offer.parts.some((p) => p.kind === "role");
  const [got, setGot] = useState<Got<{ seats: RoleSeatRow[] }>>({ phase: "loading" });
  useEffect(() => {
    if (!due) return;
    let live = true;
    void getJson(CROWDPOOL_ROUTES.roleSeats(offer.id), token, isRoleSeats).then((g) => {
      if (live) setGot(g);
    });
    return () => {
      live = false;
    };
  }, [token, offer.id, due]);
  if (!due || got.phase === "loading") return null;
  if (got.phase !== "ready") {
    return <p className={HINT} data-crowdpool-role-seats="unread">{t({ message: "Where its roles stand in the role system could not be read.", context: "the Store, Crowdpool: a role chain not read (S1)" })}</p>;
  }
  const status: Record<ApplicationStatus, string> = {
    "awaiting-holder": t({ message: "waiting for the role's holder", context: "the Store, Crowdpool: a role application's state (S1)" }),
    voting: t({ message: "in a vote", context: "the Store, Crowdpool: a role application's state (S1)" }),
    adopted: t({ message: "adopted", context: "the Store, Crowdpool: a role application's state (S1)" }),
    "not-adopted": t({ message: "not adopted", context: "the Store, Crowdpool: a role application's state (S1)" }),
    withdrawn: t({ message: "withdrawn", context: "the Store, Crowdpool: a role application's state (S1)" }),
    "held-full": t({ message: "held: the role is full", context: "the Store, Crowdpool: a role application's state (S1)" }),
  };
  const statusOf = (s: string) => (s in status ? status[s as ApplicationStatus] : s);
  const zone = board.campaign.timeZone;
  return (
    <ul className="space-y-1" data-crowdpool-role-seats={offer.id}>
      {got.body.seats.map((seat) => {
        const last = seat.applications[seat.applications.length - 1];
        const part = offer.parts.find((p) => p.id === seat.partId);
        const label = part && part.kind === "role" ? t({ message: `${w.part.role} at ${part.commitmentPct}%`, context: "the Store, Crowdpool: which role part a chain line is (S1)" }) : w.part.role;
        return (
          <li key={seat.partId} className="text-sm text-foreground" data-crowdpool-role-seat={seat.partId} data-refused-renewal={seat.refusedRenewal ? "yes" : "no"}>
            {!last
              ? t({ message: `${label}: no application in the role system yet.`, context: "the Store, Crowdpool: a role part with no application (S1)" })
              : last.termEndsAt
                ? t({ message: `${label}: ${statusOf(last.status)}, term ends ${whenText(last.termEndsAt, zone, w.locale)} (application ${seat.applications.length} of the chain).`, context: "the Store, Crowdpool: where a role part stands (S1)" })
                : t({ message: `${label}: ${statusOf(last.status)} (application ${seat.applications.length} of the chain).`, context: "the Store, Crowdpool: where a role part stands, no term end (S1)" })}
            {seat.refusedRenewal ? (
              <span className="block text-destructive" role="alert">
                {t({ message: "The village did not adopt the last renewal. Decide whether to pause this commitment; nothing pauses on its own.", context: "the Store, Crowdpool: a refused renewal for the steward (S1)" })}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
