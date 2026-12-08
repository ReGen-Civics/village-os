/**
 * The handover tab, moved out of client/src/pages/Admin.tsx.
 *
 * Measured before the move, not guessed: of the 44 tab components in that
 * file this one referenced the fewest things defined alongside it (API_BASE,
 * authHeaders and refusal, all three of which now live in ./adminApi), and it
 * is one of only two real tabs carrying no `text-gray-*` class, which is what
 * let it move without disturbing the Tailwind-gray ratchet whose per-file
 * baseline would otherwise treat a new file as new debt. So it goes first: it
 * proves the shape at the lowest risk to everything else.
 *
 * It moved byte-for-byte. It has grown three things since, all from Rye's
 * walk of the live panel on 2026-09-14, and each is explained where it lives:
 * the empty-role warning (`nobodyHolds`), the confirmation before a power
 * crosses (`HandOverDialog`), and the escalation question in `grant`.
 *
 * COLOUR IS THE SEMANTIC TOKENS (admin phone pass, 7 Dec 2026). The panel
 * was once light-only and the warning and the dialog carried fixed light
 * colours; they now draw in the same tokens as the cards, so the night look
 * reads them too.
 */
import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Link } from "wouter";
import { API_BASE, authHeaders, refusal } from "./adminApi";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n } from "@lingui/core";
import { ChevronDown } from "lucide-react";
import { POWER_FAMILIES, POWER_FAMILY } from "@shared/powerBoard";
import { usePhoneWidth } from "@/components/calendar/CalendarNotes";
import { FIELD } from "@/components/journey/look";

/**
 * THE POWERS IN THEIR FAMILIES (admin phone pass, 7 Dec 2026): forty cards in
 * one column made this page 16,000px on a phone. Each family folds, shut on a
 * phone and open on a wide screen. A power the families do not name goes
 * under `otherTitle`, last, so nothing the server sends is left out.
 */
export function handoverFamilies<T extends { capability: string }>(
  powers: readonly T[],
  otherTitle: string,
): Array<{ id: string; title: string; powers: T[] }> {
  const familyOf = POWER_FAMILY as Record<string, string | undefined>;
  const known = POWER_FAMILIES.map((f) => ({ id: f.id as string, title: f.title, powers: powers.filter((p) => familyOf[p.capability] === f.id) }));
  const rest = powers.filter((p) => !familyOf[p.capability]);
  return [...known, { id: "other", title: otherTitle, powers: rest }].filter((f) => f.powers.length > 0);
}

/**
 * NOBODY HOLDS THIS ROLE YET.
 *
 * Rye, 2026-09-14: a power may go to a role nobody holds, in preparation for
 * someone holding it, and the panel should say so. The server allows it and
 * this keeps it allowed. The warning is a sentence beside the control and
 * never a gate.
 *
 * ONLY A SERVED NUMBER COUNTS. `holderCount` comes from
 * `GET /api/admin/capabilities/holding`, counted the way the capability gate
 * counts (`liveHolderCount` in server/lib/roleGrants.ts: a seat whose term has
 * lapsed is nobody). The roles list the panel already had cannot answer this,
 * and a server that predates the field sends nothing at all. Nothing is not
 * zero, so a missing count shows no warning: a false "nobody holds this" on a
 * seat somebody is sitting in would teach an admin to skip the true ones.
 */
function nobodyHolds(role: { holderCount?: unknown } | null | undefined): boolean {
  return typeof role?.holderCount === "number" && role.holderCount === 0;
}

const emptyRoleWarning = (roleName: string) =>
  i18n._(msg({ message: `Nobody holds ${roleName} yet. The power waits there until someone is appointed.`, context: "handover, warning that nobody holds the group a power is being given to" }));

/**
 * THE HANDOVER (0098): what this village looks after, and how a power moves.
 *
 * R54, the founder's ruling: these villages are meant to be taken over by
 * their electorate, and the admin panel is scaffolding to be dismantled. This
 * tab is the scaffolding naming itself.
 *
 * TWO STEPS AND THE ORDER MATTERS, which is why the panel is shaped this way
 * and not as one button. First a role is given the power, so somebody can
 * act. Then the village takes the power on, and from that moment the admin
 * short-circuit stops answering for it. Handing a power to a role nobody
 * could act through would produce the one state worth refusing outright: the
 * admin stops passing, the named holder never passed, and the power belongs
 * to nobody. The server refuses it; this panel makes it hard to try.
 */
export default function HandoverTab({ password }: { password: string }) {
  const { t } = useLingui();
  const phone = usePhoneWidth();
  const [data, setData] = useState<any>(null);
  const [picking, setPicking] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  /**
   * The one power whose "bring it back" has been refused AND whose refusal
   * said this account could reach past the village anyway. Set from the
   * server's answer and never guessed: the second press sends the glass.
   */
  const [glassFor, setGlassFor] = useState("");
  /** The power and role waiting on "is the village ready". Null when nothing is being asked. */
  const [confirming, setConfirming] = useState<{ capability: string; roleId: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/capabilities/holding`, { headers: authHeaders(password) });
      setData(res.ok ? await res.json() : null);
    } catch { setData(null); }
  }, [password]);
  useEffect(() => { load(); }, [load]);

  const roles: any[] = data?.roles ?? [];

  /** Give a role a capability it does not carry yet, escalation and all. */
  const grant = async (roleId: string, capability: string) => {
    const role = roles.find((r) => r.id === roleId);
    if (!role) return;
    const next = Array.from(new Set([...(role.capabilities ?? []), capability]));
    setBusy(capability);
    try {
      let res = await fetch(`${API_BASE}/admin/roles/${roleId}/capabilities`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ capabilities: next }),
      });
      let d = await res.json();
      if (res.status === 409 && d?.requiresConfirmation) {
        /*
         * THE QUESTION IS WRITTEN FOR THE BOX IT APPEARS IN.
         *
         * This used to print the server's sentence, which ended "Tick the
         * ones you mean and send them back", inside an OK/Cancel box with
         * nothing to tick. The sentence came from the draft review screen,
         * which does have checkboxes. The server now states the fact and
         * names no control, and this box says what its own two buttons do.
         */
        const esc: Array<{ capability: string; consequence: string }> = d.escalations ?? [];
        const one = esc.length === 1;
        const roleName = role.name;
        const question = [
          one
            ? t({ message: `No other power group in the village carries this power, so ${roleName} would be the first.`, context: "handover, confirm before a power escalates: one power" })
            : t({ message: `No other power group in the village carries these powers, so ${roleName} would be the first.`, context: "handover, confirm before a power escalates: several powers" }),
          esc.map((e) => { const consequence = e.consequence; return t({ message: `Anyone in it could ${consequence}.`, context: "handover, confirm before a power escalates: what anyone in the group could do" }); }).join("\n"),
          nobodyHolds(role) ? emptyRoleWarning(role.name) : "",
          one
            ? t({ message: `OK gives ${roleName} the power. Cancel leaves the group as it is.`, context: "handover, confirm before a power escalates: what the two buttons do, one power" })
            : t({ message: `OK gives ${roleName} all of them. Cancel leaves the group as it is.`, context: "handover, confirm before a power escalates: what the two buttons do, several powers" }),
        ].filter(Boolean).join("\n\n");
        if (!window.confirm(question)) { setBusy(""); return; }
        res = await fetch(`${API_BASE}/admin/roles/${roleId}/capabilities`, {
          method: "PUT",
          headers: authHeaders(password, { "Content-Type": "application/json" }),
          body: JSON.stringify({
            capabilities: next,
            grantedEscalations: esc.map((e) => e.capability),
          }),
        });
        d = await res.json();
      }
      if (!res.ok) throw new Error(refusal(d, t({ message: "The change did not go through", context: "handover, reason a power change was refused" })));
      toast.success(t({ message: `${role.name} carries it now`, context: "handover, toast after a power was given to a group" }));
      load();
    } catch (e: any) { toast.error(e?.message || t({ message: "The change did not go through", context: "handover, toast when a power change threw" })); }
    setBusy("");
  };

  /** Hand the power to the village. Reached only through `HandOverDialog`. */
  const handOver = async (capability: string, roleId: string) => {
    setConfirming(null);
    setBusy(capability);
    try {
      const res = await fetch(`${API_BASE}/admin/capabilities/${encodeURIComponent(capability)}/holding`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ roleId }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(refusal(d, t({ message: "The handover did not go through", context: "handover, reason a handover was refused" })));
      toast.success(t({ message: "The village holds it now", context: "HandoverTab, toast" }));
      load();
    } catch (e: any) { toast.error(e?.message || t({ message: "The handover did not go through", context: "handover, toast when a handover threw" })); }
    setBusy("");
  };

  /**
   * ASK THE SERVER, AND LET IT SAY NO (Rye, 2026-09-23).
   *
   * Taking a power back is the village's own decision now: the server refuses
   * this with a sentence naming the `power_return` ballot, and carries on only
   * for a founder seated as a steward with the veto who breaks the glass. The
   * panel does NOT decide which of those the person is — it asks, shows the
   * refusal it gets back, and offers the glass only when the server says the
   * door is there for THIS account (`overrideAvailable`). A button that
   * predicted the answer would be a second gate in the browser.
   */
  const takeBack = async (capability: string, glass = false) => {
    if (glass && !window.confirm(
      t({ message: "Reach past the village and take this power back? The village sees this on its own feed, with your name on it.", context: "handover, confirm before taking a power back with the glass" }),
    )) return;
    setBusy(capability);
    try {
      const res = await fetch(`${API_BASE}/admin/capabilities/${encodeURIComponent(capability)}/holding`, {
        method: "DELETE",
        headers: authHeaders(password, glass ? { "x-capability-override": "true" } : {}),
      });
      const d = await res.json();
      if (!res.ok) {
        if (!glass && d?.overrideAvailable) {
          setBusy("");
          toast.error(d.error);
          setGlassFor(capability);
          return;
        }
        throw new Error(refusal(d, t({ message: "That did not go through", context: "handover, reason taking a power back was refused" })));
      }
      toast.success(t({ message: "Back with the admin panel", context: "HandoverTab, toast" }));
      setGlassFor("");
      load();
    } catch (e: any) { toast.error(e?.message || t({ message: "That did not go through", context: "handover, toast when taking a power back threw" })); }
    setBusy("");
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-5">
        <h2 className="font-display text-xl font-semibold"><Trans context="HandoverTab, h2">The handover</Trans></h2>
        <p className="text-sm text-muted-foreground mt-2">
          <Trans context="HandoverTab, p">Every power below has somebody behind it. A power the village holds is one
          you stop passing by being an admin: whoever is in the holding group acts on
          their own account, and you can still reach past it on a day something has
          gone wrong. Reaching past writes a line on the village feed naming the power
          and your name, and tells whoever holds it.
        </Trans></p>
        <p className="text-sm text-muted-foreground mt-2">
          <Trans context="HandoverTab, p">Members read the same list, in their own words, at{" "}
          <Link href="/powers" className="underline">What this village looks after</Link>.
        </Trans></p>
        <p className="text-sm text-muted-foreground mt-2">
          <Trans context="HandoverTab, said once above the powers: a power offering a choice of group is the admin panel's today">
            A power below that offers a choice of group is one the admin panel looks after today.
          </Trans>
        </p>
      </div>

      {handoverFamilies<any>(data?.powers ?? [], t({ message: "Other powers", context: "HandoverTab, the family for a power no family names" })).map((f) => (
        <details key={`${f.id}:${phone ? "phone" : "wide"}`} open={!phone} className="group rounded-xl border border-border bg-card" data-handover-family={f.id}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden">
            <h3 className="font-display text-lg font-semibold">{f.title}</h3>
            <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="space-y-3 px-3 pb-3 sm:px-5 sm:pb-5">
      {f.powers.map((p: any) => {
        const holdingRole = p.heldBy ? roles.find((r) => r.id === p.heldBy.roleId) : null;
        const holderName = holdingRole?.name ?? p.heldBy?.roleName ?? p.heldBy?.roleId;
        const canHold = roles.filter((r) => !r.isExample && (r.capabilities ?? []).includes(p.capability));
        const chosen = picking[p.capability] ?? "";
        const chosenRole = chosen ? roles.find((r) => r.id === chosen) : null;
        return (
          <div key={p.capability} className="rounded-xl border border-border bg-muted p-4" data-capability={p.capability}>
            <div className="min-w-0">
              <h4 className="font-semibold">{p.title}</h4>
              <p className="text-sm text-muted-foreground mt-1">{p.surface}.</p>
              <p className="text-sm mt-2"><Trans context="HandoverTab, p">Whoever holds this can {p.consequence}.</Trans></p>
            </div>

            {p.heldBy ? (
              <div className="mt-3 flex items-center justify-between gap-3 flex-wrap">
                <p className="text-sm">
                  <Trans context="HandoverTab, p">{holderName} holds this.</Trans>{" "}
                  {p.heldBy.byBallot ? <Trans context="handover, how a power came to its holder">The village voted it across.</Trans> : <Trans context="handover, how a power came to its holder">An admin handed it over.</Trans>}
                </p>
                <button
                  className="inline-flex min-h-11 items-center text-sm underline text-muted-foreground"
                  disabled={busy === p.capability}
                  onClick={() => takeBack(p.capability, glassFor === p.capability)}
                >
                  {glassFor === p.capability ? t({ message: "Reach past the village and bring it back", context: "handover, button that takes a power back with the glass" }) : t({ message: "Bring it back", context: "handover, button that takes a power back" })}
                </button>
              </div>
            ) : !p.movable ? (
              <p className="text-sm text-muted-foreground mt-3">
                <Trans context="HandoverTab, p">This one stays with the admin panel for now. Its gate has no way back
                through the product yet, and a power an operator cannot reach past is
                an outage waiting for a bad day.
              </Trans></p>
            ) : (
              <div className="mt-3 space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                  <select
                    aria-label={t({ message: `Power group for ${p.title}`, context: "HandoverTab, the group picker on one power" })}
                    className={`${FIELD} text-sm sm:w-auto`}
                    value={chosen}
                    onChange={(e) => setPicking((prev) => ({ ...prev, [p.capability]: e.target.value }))}
                  >
                    <option value="">{t({ message: "Choose a power group", context: "handover, first option of the power group picker" })}</option>
                    {roles.filter((r) => !r.isExample).map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                  {chosen && !canHold.some((r) => r.id === chosen) && (
                    <button
                      className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-4 text-sm hover:bg-background"
                      disabled={busy === p.capability}
                      onClick={() => grant(chosen, p.capability)}
                    >
                      <Trans context="HandoverTab, button">Give this group the power
                    </Trans></button>
                  )}
                  {chosen && canHold.some((r) => r.id === chosen) && (
                    <button
                      className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm text-primary-foreground"
                      disabled={busy === p.capability}
                      onClick={() => setConfirming({ capability: p.capability, roleId: chosen })}
                    >
                      <Trans context="HandoverTab, button">Hand it to the village
                    </Trans></button>
                  )}
                </div>
                {chosenRole && nobodyHolds(chosenRole) && (
                  <p className="text-sm rounded-lg border border-notice/40 bg-notice/10 px-3 py-2 text-foreground">
                    {emptyRoleWarning(chosenRole.name)}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
          </div>
        </details>
      ))}

      <HandOverDialog
        handover={data?.handover ?? null}
        power={confirming ? (data?.powers ?? []).find((p: any) => p.capability === confirming.capability) ?? null : null}
        role={confirming ? roles.find((r) => r.id === confirming.roleId) ?? null : null}
        busy={!!confirming && busy === confirming.capability}
        onCancel={() => setConfirming(null)}
        onConfirm={() => { if (confirming) handOver(confirming.capability, confirming.roleId); }}
      />
    </div>
  );
}

/**
 * ARE YOU SURE THE VILLAGE IS READY TO HOLD THIS POWER.
 *
 * Rye, 2026-09-14: "Hand it to the village" sat one click from the step that
 * stops the admin short-circuit, as the filled primary button, in the same
 * picker that a moment earlier offered the grant. Nothing asked. Now the
 * button only opens this, and the PUT is sent from the confirm button inside
 * it and from nowhere else. Cancel, Escape and the overlay all close it
 * having sent nothing.
 *
 * WHAT IT SAYS is what changes, as facts: who will hold the power, that being
 * an admin stops passing for it, and that reaching past it afterwards is a
 * break-glass the village reads about. When the role has nobody in it, it
 * says that too, because that is the day the break-glass is the only way in.
 *
 * The shared Radix dialog, for the reason InvoluntaryExitDialog gives: it
 * traps focus, closes on Escape and hands focus back. Colours are fixed
 * light, overriding the primitive's themed surface, by the admin ruling.
 */
function HandOverDialog({
  power,
  role,
  handover,
  busy,
  onCancel,
  onConfirm,
}: {
  power: { title?: string; consequence?: string; capability?: string } | null;
  role: { id: string; name?: string; holderCount?: number } | null;
  /** How far the handover has got, from GET /api/admin/capabilities/holding. */
  handover: { complete?: boolean; remaining?: string[]; total?: number } | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const open = !!power && !!role;
  const roleName = role?.name ?? role?.id ?? "";
  /*
   * THE LAST POWER, AND ONLY THE LAST ONE (0219).
   *
   * Crossing this one completes the handover, and completing the handover
   * moves the pen over the governing purpose statement from the founder to
   * the village. That is a different kind of consequence from the other
   * eighteen crossings and the founder should meet it once, here, before
   * pressing the button.
   *
   * IT FIRES ON `remaining.length === 1` AND THE REMAINING ONE IS THIS ONE. A
   * warning on every handover is a warning an admin learns to click past, and
   * by the time the one that mattered arrived they would already have learned
   * to. That is why this is the only extra sentence in this dialog and why it
   * is not a general "you are getting close" nudge.
   *
   * ONLY A SERVED ANSWER COUNTS, the same rule `nobodyHolds` follows. A server
   * that predates this field sends nothing, and nothing is not one, so the
   * warning stays hidden. A false "this is the last one" would be worse than
   * no warning at all.
   */
  const remaining = Array.isArray(handover?.remaining) ? handover!.remaining : null;
  const isLastPower =
    !!remaining && remaining.length === 1 && !!power?.capability && remaining[0] === power.capability;
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onCancel(); }}>
      <DialogContent className="max-w-lg bg-card text-foreground border-border">
        <DialogHeader>
          <DialogTitle className="text-foreground"><Trans context="HandoverTab, DialogTitle">Is the village ready to hold this power?</Trans></DialogTitle>
          <DialogDescription className="text-muted-foreground">
            <Trans context="HandoverTab, DialogDescription">{power?.title}. Whoever holds it can {power?.consequence}.
          </Trans></DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm text-muted-foreground">
          <p>
            <Trans context="HandoverTab, p">{roleName} will hold it. From then on, being an admin no longer passes for
            this power. Whoever sits in {roleName} acts on their own account.
          </Trans></p>
          <p>
            <Trans context="HandoverTab, p">If an admin reaches past it afterwards, that is a break-glass: the village
            feed carries a line naming that admin and this power, and whoever holds it
            is told.
          </Trans></p>
          {isLastPower && (
            <p className="rounded-lg border border-notice/40 bg-notice/10 px-3 py-2 text-foreground">
              <Trans context="HandoverTab, p">This is the last of the {handover?.total} powers. Once it crosses, this village
              looks after all of them, and the governing purpose statement becomes the
              village's to change by a vote. You will not be able to rewrite it from here
              afterwards.
            </Trans></p>
          )}
          {nobodyHolds(role) && (
            <p className="rounded-lg border border-notice/40 bg-notice/10 px-3 py-2 text-foreground">
              <Trans context="HandoverTab, p">Nobody holds {roleName} yet. Until someone is appointed, the only way
              anyone can use this power is a break-glass.
            </Trans></p>
          )}
          <p className="text-muted-foreground">
            <Trans context="HandoverTab, p">You can bring it back to the admin panel from this tab later, and the
            village sees that on its feed too.
          </Trans></p>
        </div>
        <DialogFooter>
          <button
            type="button"
            onClick={onCancel}
            className="text-sm rounded-lg px-4 py-2 border border-border text-muted-foreground"
          >
            <Trans context="HandoverTab, button">Cancel
          </Trans></button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-notice px-4 py-2 text-sm font-medium text-background disabled:opacity-40"
          >
            <Trans context="HandoverTab, button">Yes, hand it over
          </Trans></button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
