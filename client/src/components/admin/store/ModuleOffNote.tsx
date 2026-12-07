/** "This opens when <module> is on." with its door (moduleOff.ts says when an answer means a module is off). */
import { useLingui } from "@lingui/react/macro";
import { GREENHOUSE_MODULE_WORDS } from "@/components/admin/greenhouse/moduleNames";
import { HINT, LINK_DOOR, QUIET } from "@/components/journey/look";
import { moduleLeafHref } from "@/lib/moduleOff";

/** The module's name in the reader's language, or null when the library does not know it. */
function useModuleName(module: string): string | null {
  const { i18n } = useLingui();
  const words = GREENHOUSE_MODULE_WORDS[module];
  return words?.name ? i18n._(words.name) : null;
}

/** The sentence alone, for a row that sits under a note that already carries the door. */
export function useModuleOffLine(): (module: string) => string {
  const { t, i18n } = useLingui();
  return (module: string) => {
    const words = GREENHOUSE_MODULE_WORDS[module];
    const name = words?.name ? i18n._(words.name) : null;
    return name
      ? t({ message: `This opens when ${name} is on.`, context: "admin, a part of a page whose module is off; the module's name" })
      : t({ message: "This opens when its module is on.", context: "admin, a part of a page whose module is off, the module not named" });
  };
}

/** "This opens when <module> is on." and the door to turn it on. */
export function ModuleOff({ module, className = "" }: { module: string; className?: string }) {
  const { t } = useLingui();
  const name = useModuleName(module);
  const line = useModuleOffLine();
  return (
    <div className={`${QUIET} space-y-1 ${className}`} role="status" data-module-off={module || "unnamed"}>
      <p className="text-sm text-foreground">{line(module)}</p>
      <a href={moduleLeafHref(module)} className={LINK_DOOR} data-module-off-door="">
        {name
          ? t({ message: `Turn on ${name}`, context: "admin, the door to a module's leaf in the Greenhouse, where it is switched on; the module's name" })
          : t({ message: "Open the Module library", context: "admin, the door to the module shelf, where a module is switched on" })}
      </a>
    </div>
  );
}

/** For a line that has no room for the door: the sentence in the page's quiet voice. */
export function ModuleOffLine({ module }: { module: string }) {
  const line = useModuleOffLine();
  return (
    <p className={HINT} data-module-off-line={module || "unnamed"}>
      {line(module)}
    </p>
  );
}
