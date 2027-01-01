import { Trans, useLingui } from "@lingui/react/macro";
import { X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { autonym, LOCALES, type LocaleTier } from "@shared/i18nLocales";
import { directionOf } from "@shared/i18nDirection";
import { useLocale } from "./LocaleProvider";

/**
 * THE LANGUAGE PICKER'S LIST (LanguagePicker.tsx has the button and the contract).
 *
 * The searchable list, its sorting and its keyboard are needed only once the button is pressed, and the button
 * sits on every page. So the list lives here, fetched when the picker opens (or a moment before, when a pointer
 * or the keyboard reaches the button), and the first page carries the button alone (page speed, 18 Dec 2026).
 */
const MARKS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, "g");
const fold = (s: string) => s.normalize("NFD").replace(MARKS, "").toLowerCase();

let inEnglish: Intl.DisplayNames | undefined;
function englishName(tag: string): string {
  try {
    return (inEnglish ??= new Intl.DisplayNames(["en"], { type: "language" })).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

export type LanguageOption = { value: string | null; label: string; tier?: LocaleTier; search: string };

export default function LanguageList({ villageDefault, onChoose, onClose }: { villageDefault: string | null; onChoose: (o: LanguageOption) => void; onClose: () => void }) {
  const { t } = useLingui();
  const { locale, supported } = useLocale();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLInputElement>(null);
  const listId = useId();

  const options = useMemo<LanguageOption[]>(() => {
    const browser = typeof navigator !== "undefined" ? [...(navigator.languages ?? [])].map((l) => l.split("-")[0]) : [];
    const rank = (tag: string) =>
      tag === locale ? 0 : tag === villageDefault ? 1 : browser.includes(tag.split("-")[0]) ? 2 : LOCALES.find((l) => l.tag === tag)?.tier === "reviewed" ? 3 : 4;
    const collator = new Intl.Collator("und");
    const langs = supported
      .filter((tag) => LOCALES.some((l) => l.tag === tag))
      .map((tag) => ({ value: tag, label: autonym(tag), tier: LOCALES.find((l) => l.tag === tag)?.tier, search: fold(`${autonym(tag)} ${englishName(tag)} ${tag}`) }))
      .sort((a, b) => rank(a.value) - rank(b.value) || collator.compare(a.label, b.label));
    const browserOption: LanguageOption = {
      value: null,
      label: t({ message: "Use my browser's language", context: "language picker" }),
      search: "",
    };
    return [browserOption, ...langs];
  }, [supported, locale, villageDefault, t]);

  const shown = useMemo(() => {
    const q = fold(query.trim());
    return q ? options.filter((o) => o.value !== null && o.search.includes(q)) : options;
  }, [options, query]);

  // The list is on the page only while the picker is open, so arriving is opening: the search box takes the focus.
  useEffect(() => {
    box.current?.focus();
  }, []);

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(shown.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && active >= 0 && shown[active]) {
      e.preventDefault();
      onChoose(shown[active]);
    }
  };

  const optionId = (i: number) => `${listId}-opt-${i}`;

  return (
    <div
      className="fixed inset-0 z-[60] bg-popover text-popover-foreground flex flex-col lg:absolute lg:inset-auto lg:top-full lg:end-0 lg:mt-2 lg:w-72 lg:max-h-[70vh] lg:rounded-xl lg:shadow-xl"
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}
    >
      <div className="p-3 border-b border-border flex items-center gap-2">
        {/* textbox-ok: a filter over language names in their own spelling, which a mic listening in one language would mishear */}
        <input
          ref={box}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          aria-label={t({ message: "Search languages", context: "language picker" })}
          placeholder={t({ message: "Search languages", context: "language picker" })}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(-1); }}
          onKeyDown={onKey}
          className="w-full min-h-11 px-3 rounded-lg border border-border text-sm"
        />
        {/* On a phone the list fills the screen, so touch needs a way out that does not choose. */}
        <button
          type="button"
          onClick={onClose}
          aria-label={t({ message: "Close", context: "language picker" })}
          className="lg:hidden inline-flex items-center justify-center min-w-11 min-h-11 rounded-lg hover:bg-muted"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
      <ul id={listId} role="listbox" aria-label={t({ message: "Choose a language", context: "language picker" })} className="overflow-y-auto py-1 flex-1">
        {shown.map((o, i) => {
          const selected = o.value === null ? false : o.value === locale;
          return (
            <li
              key={o.value ?? "browser"}
              id={optionId(i)}
              role="option"
              aria-selected={selected}
              lang={o.value ?? undefined}
              dir={o.value ? directionOf(o.value) : undefined}
              onClick={() => onChoose(o)}
              className={`min-h-11 px-4 py-2.5 text-start text-sm cursor-pointer flex items-center justify-between gap-3 ${i === active ? "bg-muted" : "hover:bg-muted/60"} ${selected ? "font-semibold" : ""} ${o.value === null ? "border-b border-border text-muted-foreground" : ""}`}
            >
              <bdi>{o.label}</bdi>
              {o.tier === "machine" && (
                <span className="text-[11px] text-muted-foreground" lang={locale}>
                  <Trans context="language picker">Translated automatically</Trans>
                </span>
              )}
            </li>
          );
        })}
        {shown.length === 0 && (
          <li role="presentation" className="px-4 py-3 text-sm text-muted-foreground">
            <Trans context="language picker">No language matches</Trans>
          </li>
        )}
      </ul>
    </div>
  );
}
