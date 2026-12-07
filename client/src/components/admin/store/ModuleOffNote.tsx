/**
 * The Store's module-off note: the generic note (components/admin/ModuleOffNote.tsx) with the module's name looked up in
 * the Greenhouse's words, which a garden place may carry.
 */
import { useLingui } from "@lingui/react/macro";
import { GREENHOUSE_MODULE_WORDS } from "@/components/admin/greenhouse/moduleNames";
import { ModuleOffLineNamed, ModuleOffNamed, useModuleOffSentence } from "@/components/admin/ModuleOffNote";

/** The module's name in the reader's language, or null when the library does not know it. */
function useModuleNameOf(): (module: string) => string | null {
  const { i18n } = useLingui();
  return (module) => {
    const words = GREENHOUSE_MODULE_WORDS[module];
    return words?.name ? i18n._(words.name) : null;
  };
}

/** The sentence alone, for a row that sits under a note that already carries the door. */
export function useModuleOffLine(): (module: string) => string {
  const nameOf = useModuleNameOf();
  const sentence = useModuleOffSentence();
  return (module) => sentence(nameOf(module));
}

/** "This opens when <module> is on." and the door to turn it on. */
export function ModuleOff({ module, className = "" }: { module: string; className?: string }) {
  const nameOf = useModuleNameOf();
  return <ModuleOffNamed module={module} name={nameOf(module)} className={className} />;
}

/** For a line that has no room for the door: the sentence in the page's quiet voice. */
export function ModuleOffLine({ module }: { module: string }) {
  const nameOf = useModuleNameOf();
  return <ModuleOffLineNamed module={module} name={nameOf(module)} />;
}
