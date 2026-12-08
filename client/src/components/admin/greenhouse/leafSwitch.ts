/**
 * THE GREENHOUSE'S COPY OF THE MODULE SWITCH (components/modules/useModuleSwitch.ts), word for word below this comment.
 *
 * WHY A COPY: the steward panel on the member page /modules/:id imports the switch, and when the Greenhouse imported
 * the same file the build moved it into a file every member fetches (smallui, +4 KB block-charged, measured 29 Nov).
 * The copy rides the Greenhouse's own chunk. leafSwitch.test.ts holds everything below this comment equal to the
 * library's file, so the two can never press differently; its messages are the same catalog entries.
 */
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useLingui } from "@lingui/react/macro";
// A value import of the runtime: the build compiles the English of a file that imports it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { switchInOrder } from "@/components/modules/switchModules";
import { moduleMenuFor, type MenuChoice } from "@shared/moduleMenu";
import { saveMenuChoices } from "@/lib/moduleMenuApi";
import { turnOnPlan, widens, type LibraryViewer, type PlanModule } from "@shared/moduleSwitch";
import type { ModuleLifecycle } from "@shared/modules";

// Keyed by the union: the compiler owns the promise that every lifecycle has a sentence, so a fifth one is a build
// error, not a blank paragraph.
// Both tables are message descriptors: read them with i18n._(...) where they are drawn.
export const LIFECYCLE_HINT: Record<ModuleLifecycle, MessageDescriptor> = {
  off: msg({ message: "Nobody sees it. Its pages and menu items are gone.", context: "module switch, what the Off setting means" }),
  preview: msg({ message: "Only the people who run this village see it.", context: "module switch, what the Preview setting means" }),
  members: msg({ message: "Signed-in members see it. Visitors do not.", context: "module switch, what the Members only setting means" }),
  public: msg({ message: "Verified visitors and signed-in members see it.", context: "module switch, what the Visitors and members setting means" }),
};
/** Said after the public hint only while the village keeps an entrance, because only then is it true. */
export const ENTRANCE_LINE = msg({ message: "Nobody reaches it without passing the entrance.", context: "module switch hint, while the village keeps an entrance" });

/** The hint for a rung, with the entrance line on public while the village keeps one (the lead, 7 Dec 2026). */
export function lifecycleHint(lc: ModuleLifecycle, entranceKept: boolean): string {
  const hint = i18n._(LIFECYCLE_HINT[lc]);
  return lc === "public" && entranceKept ? `${hint} ${i18n._(ENTRANCE_LINE)}` : hint;
}
export const LIFECYCLE_LABEL: Record<ModuleLifecycle, MessageDescriptor> = {
  off: msg({ message: "Off", context: "module switch, setting name" }),
  preview: msg({ message: "Preview", context: "module switch, setting name" }),
  members: msg({ message: "Members only", context: "module switch, setting name" }),
  public: msg({ message: "Visitors and members", context: "module switch, setting name" }),
};
/**
 * What the toast says after a switch, so it reads as a sentence: "Rites is now open to members only".
 * The rungs are the lead's rule of 7 Dec 2026: public is visitors and members, members is members only.
 */
export const LIFECYCLE_NOW: Record<ModuleLifecycle, MessageDescriptor> = {
  off: msg({ message: "off", context: "module switch toast, where a module now stands" }),
  preview: msg({ message: "in preview", context: "module switch toast, where a module now stands" }),
  members: msg({ message: "open to members only", context: "module switch toast, where a module now stands" }),
  public: msg({ message: "open to visitors and members", context: "module switch toast, where a module now stands" }),
};

export const asLifecycle = (v: unknown): ModuleLifecycle => (v === "preview" || v === "members" || v === "public" ? v : "off");

/**
 * Whether a rung is dead for this reader. A withdrawn module that is off can never come back, so its wider rungs are
 * dead. After launch a wider rung is the village's call unless this reader holds the power; a narrower one needs the
 * power to pause.
 */
export function rungBarred(m: { withdrawn?: unknown }, lifecycle: ModuleLifecycle, lc: ModuleLifecycle, viewer: LibraryViewer): boolean {
  const wider = widens(lifecycle, lc);
  return (!!m.withdrawn && lifecycle === "off" && lc !== "off") || (wider && !viewer.canSwitch) || (!wider && lc !== lifecycle && !viewer.canPause);
}

/** The switch for one module: `m` is its row from /api/admin/modules, `all` every row there. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useModuleSwitch(m: any, all: any[], onChanged: () => void) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ModuleLifecycle | null>(null);
  // Turning on from off with menu entries to name and place first: the rung pressed, until confirmed.
  const [placing, setPlacing] = useState<ModuleLifecycle | null>(null);
  const [menuChoices, setMenuChoices] = useState<MenuChoice[]>([]);
  const [menuAllowed, setMenuAllowed] = useState(true);
  const onMenuChoices = useCallback((c: MenuChoice[], allowed: boolean) => {
    setMenuChoices(c);
    setMenuAllowed(allowed);
  }, []);

  const lifecycle = asLifecycle(m.lifecycle);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const planRows: PlanModule[] = all.map((x: any) => ({ ...x, lifecycle: x.lifecycle }));

  /* One move on the switch. Widening takes whatever the module needs with it,
     dependencies first; a module that touches money asks for the card. */
  const move = async (to: ModuleLifecycle) => {
    setPending(null);
    setPlacing(null);
    const plan = widens(lifecycle, to) ? turnOnPlan([m.id], to, planRows) : [{ ...m, lifecycle } as PlanModule];
    setBusy(true);
    const out = await switchInOrder(plan, to);
    setBusy(false);
    if (out.refused) {
      toast.error(out.refused.id === m.id ? out.refused.message : `${out.refused.name}: ${out.refused.message}`);
    } else {
      const name = m.name;
      const level = i18n._(LIFECYCLE_NOW[to]);
      toast.success(t({ message: `${name} is now ${level}`, context: "ModuleStewardPanel: a module's switch moved" }));
      // Its menu name and place, saved the way the menu saves (lib/moduleMenuApi.ts); kept as they were, nothing is written.
      if (lifecycle === "off" && menuChoices.length) {
        const saved = await saveMenuChoices(menuChoices, t({ message: `Menu name and place for ${name}`, context: "ModuleStewardPanel: the proposal's summary for a menu name and place" }));
        if (!saved.ok) {
          const why = saved.message;
          toast.error(t({ message: `It is on. Its menu name and place did not save: ${why}`, context: "ModuleStewardPanel: the menu choice was refused" }));
        } else if (saved.how === "proposed") toast.message(t({ message: "Its menu name and place wait for review in Admin, Proposals.", context: "ModuleStewardPanel: the menu choice was filed as a proposal" }));
      }
    }
    onChanged();
  };

  const arriving = (to: ModuleLifecycle) =>
    lifecycle === "off" && to !== "off" ? turnOnPlan([m.id], to, planRows).filter((x) => (x.lifecycle ?? "off") === "off").map((x) => x.id) : [];
  const consentOr = (to: ModuleLifecycle) => {
    if (m.legalReview && lifecycle === "off" && to !== "off") setPending(to);
    else void move(to);
  };
  const press = (to: ModuleLifecycle) => {
    if (to === lifecycle) return;
    // A module that brings a menu entry is named and placed before it comes on, beside the funds card when it has one.
    const withMenu = arriving(to).some((id) => moduleMenuFor(id).length > 0);
    if (withMenu) setPlacing(to);
    if (withMenu && !(m.legalReview && lifecycle === "off")) return;
    consentOr(to);
  };

  return { lifecycle, planRows, busy, setBusy, pending, setPending, placing, setPlacing, menuAllowed, onMenuChoices, move, arriving, consentOr, press };
}
