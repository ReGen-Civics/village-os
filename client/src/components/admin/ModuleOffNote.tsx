/**
 * "This opens when <module> is on." with its door (client/src/lib/moduleOff.ts says when an answer means a module is
 * off). The name is the caller's: a garden place looks it up in the Greenhouse's words (store/ModuleOffNote.tsx), and a
 * room Admin.tsx draws (the Tower's mail rooms) passes its own. This file imports nothing from a garden place, so the
 * old admin page, which every viewer of /admin fetches, can draw it without carrying the garden.
 */
import { useLingui } from "@lingui/react/macro";
import { HINT, LINK_DOOR, QUIET } from "@/components/journey/look";
import { moduleLeafHref } from "@/lib/moduleOff";

/** The sentence alone, for a row that sits under a note that already carries the door. */
export function useModuleOffSentence(): (name: string | null) => string {
  const { t } = useLingui();
  return (name) =>
    name
      ? t({ message: `This opens when ${name} is on.`, context: "admin, a part of a page whose module is off; the module's name" })
      : t({ message: "This opens when its module is on.", context: "admin, a part of a page whose module is off, the module not named" });
}

/** "This opens when <module> is on." and the door to turn it on. */
export function ModuleOffNamed({ module, name, className = "" }: { module: string; name: string | null; className?: string }) {
  const { t } = useLingui();
  const sentence = useModuleOffSentence();
  return (
    <div className={`${QUIET} space-y-1 ${className}`} role="status" data-module-off={module || "unnamed"}>
      <p className="text-sm text-foreground">{sentence(name)}</p>
      <a href={moduleLeafHref(module)} className={LINK_DOOR} data-module-off-door="">
        {name
          ? t({ message: `Turn on ${name}`, context: "admin, the door to a module's leaf in the Greenhouse, where it is switched on; the module's name" })
          : t({ message: "Open the Module library", context: "admin, the door to the module shelf, where a module is switched on" })}
      </a>
    </div>
  );
}

/** For a line that has no room for the door: the sentence in the page's quiet voice. */
export function ModuleOffLineNamed({ module, name }: { module: string; name: string | null }) {
  const sentence = useModuleOffSentence();
  return (
    <p className={HINT} data-module-off-line={module || "unnamed"}>
      {sentence(name)}
    </p>
  );
}

/** The Tower's mail rooms' module, in the very words the Greenhouse uses for it (greenhouse/moduleNames.ts). */
export function useCommsModuleName(): string {
  const { t } = useLingui();
  return t({ message: "Village Comms", context: "module comms, name" });
}

/** The note for the Tower's mail rooms, whose module is Village Comms. */
export function CommsModuleOff({ module, className = "" }: { module: string; className?: string }) {
  const comms = useCommsModuleName();
  return <ModuleOffNamed module={module} name={module === "comms" ? comms : null} className={className} />;
}
