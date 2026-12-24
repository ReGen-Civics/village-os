/**
 * TURNING ONE OR MORE MODULES ON, in whichever way this reader may.
 *
 * One component for every place the library offers it: a module's own page,
 * the founder's planning basket, and a starter set. What it offers is the
 * server's answer on the catalog (`viewer`), never a guess from the account's
 * role:
 *
 *   canSwitch      "Turn on", which turns the whole plan on in order,
 *                  dependencies first. Before launch it opens in preview so a
 *                  founder can look before anybody else sees it; after launch
 *                  a holder turns it on for members.
 *   launched, signed in, not a holder
 *                  "Propose to turn on": a short platform-written form that
 *                  posts one proposal carrying every module in the plan. When
 *                  the village votes yes, the modules come on. The dry run
 *                  below the form is the executor's own check.
 *   otherwise      nothing.
 *
 * A dependency is never a dead end. Where the server used to answer 409
 * "Enable X first", the plan names it ("Stays also needs Commerce") and the
 * one press turns on both. A module that touches money shows `ConsentCard`
 * first, whichever way it is being turned on.
 *
 * R55: this never sits on a shelf tile. Tiles are single links; this lives on
 * the module page and in the panels above the shelves.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import ConsentCard from "./ConsentCard";
import { dryRunTurnOn, proposeTurnOn, proposalHref, switchInOrder, type DryRun } from "./switchModules";
import { alsoNeedsLine, joinNames, turnOnPlan, type LibraryViewer, type PlanModule } from "@shared/moduleSwitch";
import type { ModuleLifecycle } from "@shared/modules";
import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import type { MenuChoice } from "@shared/moduleMenu";
import { saveMenuChoices } from "@/lib/moduleMenuApi";
import GrowingTextField from "@/components/form/GrowingTextField";
// The name and place each new menu entry takes (the lead, 27 Nov 2026), in its own chunk with the menu's rules.
const MenuPlaceStep = lazy(() => import("@/components/admin/MenuPlaceStep"));

const BUTTON = "min-h-[44px] px-5 rounded-lg bg-teal-deep text-white font-semibold text-sm disabled:opacity-40";
const QUIET = "min-h-[44px] px-4 rounded-lg border border-border bg-background text-sm font-medium";

export default function TurnOnAction({
  ids,
  all,
  viewer,
  label,
  examplesAvailable = false,
  onDone,
}: {
  /** What the reader picked. The plan adds whatever these need. */
  ids: string[];
  /** Every module, with `lifecycle` where the reader may see it. */
  all: PlanModule[];
  viewer: LibraryViewer;
  /** What the picks are called on the button, when more than one. */
  label?: string;
  /** Offer "start with example content" (one module, steward, off). */
  examplesAvailable?: boolean;
  onDone?: () => void;
}) {
  const direct = viewer.canSwitch;
  const proposes = !direct && viewer.launched && viewer.mode !== "visitor";
  const to: ModuleLifecycle = viewer.launched ? "members" : "preview";
  const [wide, setWide] = useState<ModuleLifecycle>("members");
  const target: ModuleLifecycle = direct ? to : wide;
  const plan = useMemo(() => turnOnPlan(ids, target, all), [ids, target, all]);
  const [busy, setBusy] = useState(false);
  const [askConsent, setAskConsent] = useState(false);
  const [withExamples, setWithExamples] = useState(true);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [dry, setDry] = useState<DryRun | null>(null);
  const [sent, setSent] = useState<{ id: string; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { t } = useLingui();
  const [menuChoices, setMenuChoices] = useState<MenuChoice[]>([]);
  const [menuAllowed, setMenuAllowed] = useState(true);
  const onMenuChoices = useCallback((c: MenuChoice[], allowed: boolean) => {
    setMenuChoices(c);
    setMenuAllowed(allowed);
  }, []);

  const funds = plan.filter((m) => m.legalReview && (m.lifecycle ?? "off") === "off");
  const first = all.find((m) => m.id === ids[0]);
  const needs = ids.length === 1 && first ? alsoNeedsLine(first, plan) : null;
  const names = plan.map((m) => m.name);
  const joined = joinNames(names);
  const fundsList = joinNames(funds.map((m) => m.name));
  // The modules this turns on from off: each brings its menu entry, named and placed before the press.
  const arriving = plan.filter((m) => (m.lifecycle ?? "off") === "off").map((m) => m.id);
  const priced = (plan as Array<PlanModule & { priceLine?: string | null }>).filter(
    (m) => !!m.priceLine && m.priceLine !== "Free",
  );

  useEffect(() => {
    if (!proposes || !open || plan.length === 0) return;
    let alive = true;
    void dryRunTurnOn(plan, target).then((d) => alive && setDry(d));
    return () => {
      alive = false;
    };
  }, [proposes, open, plan, target]);

  if ((!direct && !proposes) || plan.length === 0) return null;

  const turnOn = async () => {
    setAskConsent(false);
    setBusy(true);
    setError(null);
    const out = await switchInOrder(plan, to, { examples: examplesAvailable ? withExamples : undefined });
    setBusy(false);
    if (out.refused) {
      setError(`${out.refused.name}: ${out.refused.message}`);
      return;
    }
    toast.success(to === "preview"
      ? t({ message: `${joined} on, in preview`, context: "TurnOnAction: toast after turning modules on in preview" })
      : t({ message: `${joined} on for members`, context: "TurnOnAction: toast after turning modules on for members" }));
    // Then its menu name and place, the way the menu saves (lib/moduleMenuApi.ts). Kept as they were, nothing is written.
    if (menuChoices.length) {
      const saved = await saveMenuChoices(menuChoices, t({ message: `Menu name and place for ${joined}`, context: "TurnOnAction: the proposal's summary for a menu name and place" }));
      if (!saved.ok) {
        const why = saved.message;
        toast.error(t({ message: `It is on. Its menu name and place did not save: ${why}`, context: "TurnOnAction: the menu choice was refused" }));
      }
      else if (saved.how === "proposed") toast.message(t({ message: "Its menu name and place wait for review in Admin, Proposals.", context: "TurnOnAction: the menu choice was filed as a proposal" }));
    }
    onDone?.();
  };

  const propose = async () => {
    setAskConsent(false);
    setBusy(true);
    setError(null);
    const out = await proposeTurnOn(plan, target, reason);
    setBusy(false);
    if (!out.ok) {
      setError(out.message);
      return;
    }
    setSent({ id: out.id, message: out.message });
    onDone?.();
  };

  const press = (go: () => void) => () => (funds.length ? setAskConsent(true) : go());

  if (sent) {
    return (
      <div className="rounded-xl border border-teal-deep/30 bg-teal-deep/5 p-4 text-sm">
        <p className="font-semibold text-foreground"><Trans context="TurnOnAction, p">Your proposal is in.</Trans></p>
        <p className="mt-1 text-muted-foreground">{sent.message}</p>
        <Link href={proposalHref(sent.id)} className="mt-2 inline-flex min-h-[44px] items-center font-medium text-teal-deep underline">
          <Trans context="TurnOnAction, Link">Go to your proposal
        </Trans></Link>
      </div>
    );
  }

  if (askConsent) {
    return (
      <ConsentCard
        names={funds.map((m) => m.name)}
        action={direct ? t({ message: "Turn on", context: "TurnOnAction, consent card confirm button when turning on" }) : t({ message: "Send the proposal", context: "TurnOnAction, consent card confirm button when proposing" })}
        busy={busy}
        onConfirm={direct ? turnOn : propose}
        onCancel={() => setAskConsent(false)}
      />
    );
  }

  if (direct) {
    return (
      <div className="space-y-3">
        {needs && <p className="text-sm text-foreground"><Trans context="TurnOnAction, p">{needs}. One press turns on all of them, in order.</Trans></p>}
        {examplesAvailable && (
          <label className="flex items-center gap-2 text-sm text-foreground min-h-[44px]">
            <input
              type="checkbox"
              checked={withExamples}
              onChange={(e) => setWithExamples(e.target.checked)}
              className="w-5 h-5 accent-teal-deep"
            />
            <Trans context="TurnOnAction, example content checkbox">Start with example content</Trans>
          </label>
        )}
        {arriving.length > 0 && (
          <Suspense fallback={null}>
            <MenuPlaceStep ids={arriving} onChoices={onMenuChoices} />
          </Suspense>
        )}
        <button type="button" disabled={busy || !menuAllowed} onClick={press(turnOn)} className={BUTTON}>
          {busy ? t({ message: "Turning on…", context: "TurnOnAction, turn-on button while working" }) : plan.length > 1 ? (label ? t({ message: `Turn on ${label}`, context: "TurnOnAction, turn-on button for a named group" }) : t({ message: `Turn on all ${plan.length}`, context: "TurnOnAction, turn-on button for every module in the plan" })) : t({ message: "Turn on", context: "TurnOnAction, turn-on button" })}
        </button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!open ? (
        <>
          {needs && <p className="text-sm text-foreground"><Trans context="TurnOnAction, p">{needs}. One proposal asks for all of them.</Trans></p>}
          <button type="button" onClick={() => setOpen(true)} className={BUTTON}>
            <Trans context="TurnOnAction, button">Propose to turn on
          </Trans></button>
        </>
      ) : (
        <form
          className="space-y-3 rounded-xl border border-border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            press(propose)();
          }}
        >
          <p className="font-semibold text-foreground"><Trans context="TurnOnAction, p">Propose turning on {joinNames(names)}</Trans></p>
          <p className="text-sm text-muted-foreground">
            {t({ message: plural(names.length, { one: "The village votes on it. If the vote carries, it comes on.", other: "The village votes on it. If the vote carries, they come on." }), context: "turn-on proposal form, what a yes vote does" })}
          </p>
          <fieldset className="space-y-1">
            <legend className="text-sm font-medium text-foreground"><Trans context="TurnOnAction, legend">Who should see it</Trans></legend>
            {(["members", "public"] as const).map((v) => (
              <label key={v} className="flex items-center gap-2 text-sm min-h-[44px]">
                <input type="radio" name="wide" checked={wide === v} onChange={() => setWide(v)} className="w-5 h-5 accent-teal-deep" />
                {v === "members" ? t({ message: "Members only", context: "TurnOnAction, who should see it, radio choice" }) : t({ message: "Visitors and members", context: "TurnOnAction, who should see it, radio choice" })}
              </label>
            ))}
          </fieldset>
          <label className="block text-sm font-medium text-foreground">
            {names.length > 1 ? <Trans context="TurnOnAction, label for the reason box, several modules">Why the village should turn these on</Trans> : <Trans context="TurnOnAction, label for the reason box, one module">Why the village should turn it on</Trans>}
            <GrowingTextField
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              maxLength={2000}
              className="mt-1 w-full rounded-lg border border-border bg-background p-2 text-base"
            />
          </label>
          {arriving.length > 0 && (
            <Suspense fallback={null}>
              <MenuPlaceStep ids={arriving} readOnly />
            </Suspense>
          )}
          {dry && (
            <div className="text-sm text-muted-foreground space-y-1">
              {plan.length > 1 && <p><Trans context="TurnOnAction, p">This asks for {joinNames(names)}, in that order.</Trans></p>}
              {priced.map((m) => (
                <p key={m.id}><Trans context="TurnOnAction, p">{m.name} costs {m.priceLine}.</Trans></p>
              ))}
              {funds.length > 0 && <p><Trans context="TurnOnAction, p">{fundsList} touches money, so the village reads the funds conditions first.</Trans></p>}
              {dry.blocker ? <p className="text-destructive">{dry.blocker.sentence}</p> : <p>{dry.landing}</p>}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || reason.trim().length < 10} className={BUTTON}>
              {busy ? t({ message: "Sending…", context: "TurnOnAction, send button while working" }) : t({ message: "Send the proposal", context: "TurnOnAction, send button" })}
            </button>
            <button type="button" onClick={() => setOpen(false)} className={QUIET}>
              <Trans context="TurnOnAction, button">Not now
            </Trans></button>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </form>
      )}
    </div>
  );
}
