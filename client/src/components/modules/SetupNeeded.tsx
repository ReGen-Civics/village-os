/**
 * WHAT THIS MODULE IS STILL WAITING FOR, and a link straight to it.
 *
 * Rye, 2026-09-21: "Yes - and whenever this happens have a link to direct
 * people to exactly what they need." Before this, a module that was not ready
 * said so in exactly one place, the library page, and only while the module
 * sat in preview. Everywhere else the product simply went quiet: the Go-live
 * card rendered nothing at all rather than saying why, and the Admin module
 * card never mentioned setup. A village whose calendar was already live, which
 * is most of them, could not have been told anything at all.
 *
 * So this renders wherever readiness is known and at every lifecycle, and it
 * always carries the address rather than a description of it.
 *
 * IT NEVER BLOCKS. `setup: "required"` gates the Go-live card and nothing
 * else: the lifecycle buttons on the module card still take a module public
 * with one press, and the server refuses no transition for readiness. That is
 * the house rule that warnings warn, so this is a sentence and a link, and the
 * founder decides.
 *
 * THEMING. This renders on the library page, which follows the village's
 * theme, as well as inside the admin workspace, so it draws in the semantic
 * tokens (the notice tint), which follow both.
 */
import { setupHref, setupLinkText } from "@shared/moduleSetupLink";
import type { ModuleReadiness } from "@shared/modules";
import { useLingui } from "@lingui/react/macro";
import { LINK_DOOR } from "@/components/journey/look";
import { moduleLeafHref } from "@/lib/moduleOff";

/** The hint as one sentence: it arrives as a step with no full stop ("Add one tool card first"). PURE. */
export function asSentence(hint: string): string {
  const h = hint.trim();
  return !h || /[.!?]$/.test(h) ? h : `${h}.`;
}

export default function SetupNeeded({
  moduleId,
  setup,
  ready,
  lifecycle,
  onOpen,
  className = "",
}: {
  moduleId: string;
  setup: "none" | "optional" | "required";
  /** The readiness answer as /api/admin/modules sends it. Null where setup is none. */
  ready: ModuleReadiness | null | undefined;
  /** What the module is being served as, so an off module gets an honest link. */
  lifecycle: string;
  /**
   * Same-page handler, where there is one. On the Modules tab the card is
   * already on screen, so opening its settings in place beats a reload; the
   * href stays real for a middle click, for copying, and for every other
   * surface, which has nowhere to open in place.
   */
  onOpen?: (target: { moduleId: string; settingKey: string | null }) => void;
  className?: string;
}) {
  const { t } = useLingui();
  if (setup === "none" || !ready || ready.ready) return null;

  const on = lifecycle !== "off";
  /*
   * OFF, WITH SOMETHING TO MAKE ON ITS OWN SCREEN (admin phone pass, 7 Dec 2026). The tip used to run on: "Open its
   * settings Turn it on in preview first. You set this up on its own page...", old directions with no stop between
   * them. Now it is the one sentence and a "Turn it on" door: to the module's leaf in the Greenhouse, where its switch
   * is, or to the card already on this page when there is one to open in place.
   */
  const offTab = !on && ready.target?.kind === "tab";
  const href = offTab && !onOpen ? moduleLeafHref(moduleId) : setupHref(moduleId, ready.target, { on });
  const settingKey =
    ready.target?.kind === "setting" ? ready.target.key : ready.target?.kind === "config" ? "config" : null;
  const sameCard = !!onOpen && (ready.target?.kind !== "tab" || !on);

  // The step is the sentence and the door stands on its own line under it: a door in the middle of the sentence spread
  // its lines apart on a phone, and while the module is off "Turn it on" read as the way to do the step itself
  // (admin phone pass, 7 Dec 2026).
  return (
    <div className={`space-y-1 text-sm text-foreground bg-notice/10 border border-notice/40 rounded-lg px-3 py-2 ${className}`} data-setup-needed="">
      <p>
        {asSentence(ready.hint)}
        {offTab ? ` ${t({ message: "This starts once the module is on.", context: "module setup tip, said after the step while the module is off" })}` : ""}
        {setup === "optional" ? ` ${t({ message: "It can go live without this.", context: "module setup tip, an optional step" })}` : ""}
      </p>
      <a
        href={href}
        className={LINK_DOOR}
        onClick={
          sameCard
            ? (e) => {
                e.preventDefault();
                onOpen?.({ moduleId, settingKey });
              }
            : undefined
        }
      >
        {offTab ? t({ message: "Turn it on", context: "module setup tip, the door to switch on a module that is off" }) : setupLinkText(ready.target, { on })}
      </a>
    </div>
  );
}
