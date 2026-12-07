import { LinguiContext, type TransProps } from "@lingui/react";
import { TransNoContext } from "@lingui/react/server";
import { useContext } from "react";
import { i18n } from "./i18n";

/**
 * What the Lingui macros compile to (linguiMacros.ts `runtimeModules`).
 *
 * Lingui's own `useLingui` and `Trans` throw when no `<I18nProvider>` is
 * mounted (in development and tests), and in production read a null context.
 * Hundreds of component tests render one component on its own, and every one
 * that gains a `<Trans>` would break. Outside a provider these fall back to the
 * global instance, which holds English until a language is activated; inside
 * one they use its context exactly as Lingui does, so a language switch still
 * re-renders everything under the provider.
 */
const fallback = { i18n, _: i18n.t.bind(i18n), defaultComponent: undefined };

/** What the tap is told about each message rendered: its id, the values it was filled with, and the words a person reads. */
export interface WordsTapEntry {
  id: string;
  values: Record<string, unknown> | undefined;
  /** The final string, with the tags (`<0>`, `</0>`, `<1/>`) removed. */
  text: string;
}
export type WordsTap = (entry: WordsTapEntry) => void;

/**
 * THE HOOK POINT edit mode listens at (docs/EDIT_WORDS_SPEC.md, 8.2). Every message passes through the one Lingui
 * instance, whether it came from `<Trans>`, from `t` out of `useLingui`, or from `i18n._` called straight (336 places
 * do), so the tap sits on the instance and nowhere else.
 *
 * It is NOTHING by default. With no tap the instance is exactly Lingui's: no own `_` or `t`, no wrapper, no flag read per
 * message, nothing allocated. `setWordsTap(fn)` puts one wrapper on the instance; `setWordsTap(null)` takes it off and
 * puts Lingui's own back. Either way it fires the event a language change fires, once, so every mounted message
 * renders again and the tap sees it (that is how the index comes to be full when edit mode turns on).
 */
let tap: WordsTap | null = null;
let linguiT: typeof i18n.t | null = null;
const TAGS = /<\/?\d+\/?>/g;

export function setWordsTap(next: WordsTap | null): void {
  if (next === tap) return;
  const instance = i18n as unknown as { _: unknown; t: unknown };
  if (next && !tap) {
    const call = (Object.getPrototypeOf(i18n) as { _: (...a: unknown[]) => string })._;
    linguiT = i18n.t;
    const wrapped = (first: unknown, values?: unknown, options?: unknown): string => {
      const text = call.call(i18n, first, values, options);
      try {
        const d = first as { id?: string; values?: Record<string, unknown> };
        const id = typeof first === "string" ? first : (d?.id ?? "");
        const filled = (typeof first === "string" ? values : (d?.values ?? values)) as Record<string, unknown> | undefined;
        tap?.({ id, values: filled, text: text.replace(TAGS, "") });
      } catch {
        // A fault in the index never reaches the page.
      }
      return text;
    };
    instance._ = wrapped;
    instance.t = wrapped;
  } else if (!next && tap) {
    delete (instance as { _?: unknown })._;
    instance.t = linguiT;
    linguiT = null;
  }
  tap = next;
  fallback._ = i18n.t.bind(i18n);
  i18n.load(i18n.locale, {});
}

export function useLingui() {
  return useContext(LinguiContext) ?? fallback;
}

export function Trans(props: TransProps) {
  const lingui = useContext(LinguiContext) ?? fallback;
  return <TransNoContext {...props} lingui={lingui} />;
}
