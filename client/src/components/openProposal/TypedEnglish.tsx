/**
 * A TYPED SPANISH ANSWER IN ENGLISH, ON THIS DEVICE (the lead, 11 Dec 2026: "need to be able to translate the spanish
 * voice notes for me to be able to read them", then, for what applicants typed, "On-device browser").
 *
 * Beside each typed answer on the deciders' page, "In English" asks THE READER'S OWN BROWSER to translate it, with its
 * built-in on-device Translator (desktop Chrome and Edge have one). The words never leave this device: nothing here
 * calls the village's server, an AI assistant or any other service, and nothing is saved; the English lives only on
 * the page until it is closed. Where the browser has no such translator (phones, Firefox, Safari), no button is drawn,
 * and the section says once where it works (`TypedEnglishWhere`).
 *
 * Recordings have their own "In English", made from the recording by the village's transcriber (StoredWords.tsx).
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";

/** The slice of the browser's Translator this uses (Chrome 138+, Edge). */
interface OnDeviceTranslator {
  translate(text: string): Promise<string>;
  destroy?: () => void;
}
interface TranslatorFactory {
  availability?(o: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
  create(o: { sourceLanguage: string; targetLanguage: string }): Promise<OnDeviceTranslator>;
}

/** The browser's own on-device Translator, or null where it has none. */
export function onDeviceTranslator(scope: unknown = globalThis): TranslatorFactory | null {
  const t = (scope as { Translator?: Partial<TranslatorFactory> } | null)?.Translator;
  return t && typeof t.create === "function" ? (t as TranslatorFactory) : null;
}

type State = { at: "idle" } | { at: "working" } | { at: "done"; english: string } | { at: "failed"; why: "missing" | "failed" };

export function TypedEnglish({ text, from = "es" }: { text: string; from?: string }) {
  const { t } = useLingui();
  const [state, setState] = useState<State>({ at: "idle" });
  const factory = onDeviceTranslator();
  if (!factory || !text.trim()) return null;
  const press = async () => {
    setState({ at: "working" });
    try {
      const pair = { sourceLanguage: from, targetLanguage: "en" };
      if (factory.availability && (await factory.availability(pair)) === "unavailable") return setState({ at: "failed", why: "missing" });
      const translator = await factory.create(pair);
      const english = (await translator.translate(text)).trim();
      translator.destroy?.();
      setState(english ? { at: "done", english } : { at: "failed", why: "failed" });
    } catch {
      setState({ at: "failed", why: "failed" });
    }
  };
  if (state.at === "done") {
    return (
      <div className="mt-2 grid gap-1 rounded-lg border border-dashed border-border bg-muted/40 p-3" data-typed-english="">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t({ message: "Translated into English by your browser, on this device. Not saved.", context: "a typed answer translated on the reader's device, label" })}
        </p>
        <p lang="en" className="whitespace-pre-wrap break-words text-sm text-foreground">{state.english}</p>
      </div>
    );
  }
  return (
    <p className="mt-1 flex flex-wrap items-center gap-2 text-sm" data-typed-english-ask="">
      <button
        type="button"
        onClick={() => void press()}
        disabled={state.at === "working"}
        className="inline-flex min-h-11 items-center rounded-full border border-border px-4 font-medium text-foreground hover:border-notice disabled:opacity-60"
        data-typed-english-button=""
      >
        {t({ message: "In English", context: "machine translation of a voice note, the button" })}
      </button>
      <span role="status" className="text-foreground">
        {state.at === "working"
          ? t({ message: "Translating on this device…", context: "a typed answer translated on the reader's device" })
          : state.at === "failed"
            ? state.why === "missing"
              ? t({ message: "This browser can't translate Spanish on this device.", context: "a typed answer translated on the reader's device, refusal" })
              : t({ message: "Your browser couldn't translate this just now. Try again in a moment.", context: "a typed answer translated on the reader's device, refusal" })
            : null}
      </span>
    </p>
  );
}

/** Said once above the typed answers where this browser has no on-device translator, in place of a button that cannot work. */
export function TypedEnglishWhere() {
  const { t } = useLingui();
  if (onDeviceTranslator()) return null;
  return (
    <p className="mt-2 text-sm text-muted-foreground" data-typed-english-where="">
      {t({ message: "English for typed answers works in desktop Chrome or Edge, translated on your own device.", context: "a typed answer translated on the reader's device, where it works" })}
    </p>
  );
}
