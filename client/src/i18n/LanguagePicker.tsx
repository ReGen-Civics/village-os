import { Trans, useLingui } from "@lingui/react/macro";
import { Globe } from "lucide-react";
import { lazy, Suspense, useRef, useState } from "react";
import { autonym } from "@shared/i18nLocales";
import { useLocale } from "./LocaleProvider";
import type { LanguageOption } from "./LanguageList";

// The list itself, fetched when the picker opens (LanguageList.tsx says why).
const loadList = () => import("./LanguageList");
const LanguageList = lazy(loadList);

/**
 * The language selector in the top banner (internal spec i18n, US2; §8 R31,
 * R37, R38; mock approved by Rye 2026-11-06).
 *
 * A button showing the current language's code (its own name from `xl`), with
 * a globe that drops below 375 px, opening a searchable list: "Use my
 * browser's language" first, then the current language, the village default
 * and the browser's languages, then the rest by their own names. Every option
 * is written in its own language and carries `lang` and `dir`, so a screen
 * reader pronounces it right. ARIA 1.2 combobox: typing filters, arrows move,
 * Enter chooses, Escape closes; focus returns to the button and a polite
 * status line announces the new language.
 */
function shortCode(tag: string): string {
  return tag.split("-")[0].toUpperCase();
}

/**
 * The trigger's look. `onDark` is the approved banner button (white on the
 * teal header). `onLight` is the same button for the pages with no teal
 * header (the 404, the consent page, change requests, Admin's night look),
 * where white text would be invisible.
 *
 * `onSheet` paints with the sheet tokens instead of fixed colours, for a
 * header that follows a night sheet (Admin's header since 2026-11-09). There
 * `onLight` drew stone-800 text on the night card and the button vanished.
 */
export type PickerTone = "onDark" | "onLight" | "onSheet";
const TRIGGER_TONE: Record<PickerTone, string> = {
  onSheet: "border border-border bg-card hover:bg-muted text-card-foreground",
  onDark: "bg-white/10 hover:bg-white/20 text-white",
  onLight: "border border-stone-300 bg-white hover:bg-stone-100 text-stone-800",
};

export function LanguagePicker({ villageDefault = null, className = "", tone = "onDark" }: { villageDefault?: string | null; className?: string; tone?: PickerTone }) {
  const { t } = useLingui();
  const { locale, setLocale } = useLocale();
  const [open, setOpen] = useState(false);
  const [announced, setAnnounced] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);

  const current = autonym(locale);
  const code = shortCode(locale);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  const choose = (o: LanguageOption) => {
    setLocale(o.value);
    setAnnounced(o.value ? autonym(o.value) : o.label);
    close();
  };

  // A pointer or the keyboard reaching the button fetches the list, so the press that follows finds it there.
  const warm = () => void loadList().catch(() => undefined);

  return (
    <div className={`relative ${className}`}>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((v) => !v)}
        onPointerEnter={warm}
        onFocus={warm}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t({ message: `Language: ${current} (${code})`, context: "language picker" })}
        className={`inline-flex items-center justify-center gap-1 min-w-11 min-h-11 px-1.5 rounded-[10px] ${TRIGGER_TONE[tone]} text-xs font-semibold tracking-wide transition-colors`}
      >
        <Globe className="w-5 h-5 max-[374px]:hidden" aria-hidden="true" />
        <span className="xl:hidden">{code}</span>
        <span className="hidden xl:inline text-sm font-medium" lang={locale}>{current}</span>
      </button>

      <span role="status" aria-live="polite" className="sr-only">
        {announced ? <Trans context="language picker">Now in {announced}</Trans> : null}
      </span>

      {open && (
        <Suspense fallback={null}>
          <LanguageList villageDefault={villageDefault} onChoose={choose} onClose={close} />
        </Suspense>
      )}
    </div>
  );
}
