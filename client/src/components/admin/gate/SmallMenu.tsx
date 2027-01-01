/**
 * A SMALL MENU UNDER ONE MARK, for what a row should offer and need not say: a card's Move to, the board's download. It
 * opens over what stands under it, and closes when the reader presses or moves anywhere else, presses Escape or picks
 * something. Its mark is three dots, or a word where there is room for one, and `label` is what is read aloud.
 */
import "./gate.css";
import { useEffect, useRef, type ReactNode } from "react";

/** Closes the small menu an element stands in: the press of an entry hands the page on, so the menu must not stay over it. */
export const closeMenu = (from: Element): void => {
  const menu = from.closest<HTMLDetailsElement>("details[data-gate-menu]");
  if (menu) menu.open = false;
};

export default function SmallMenu({ label, name, mark, children }: { label: string; /** What the menu is, for the tests and the walk. */ name: string; mark?: string; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  // Never on blur: a tap on a phone gives nothing the focus, so leaving a choice inside for the button under it read as
  // leaving the menu, and closed it under the finger.
  useEffect(() => {
    const away = (e: Event) => {
      const menu = box.current;
      if (menu?.open && !menu.contains(e.target as Node)) menu.open = false;
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
    };
  }, []);
  return (
    <details
      ref={box}
      className="gate-menu"
      data-gate-menu={name}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !e.currentTarget.open) return;
        e.stopPropagation();
        e.currentTarget.open = false;
        e.currentTarget.querySelector("summary")?.focus();
      }}
    >
      <summary aria-label={label} title={label} className={mark ? "gate-open" : undefined}>
        <span aria-hidden="true">{mark ?? "⋮"}</span>
      </summary>
      <div className="gate-menu-body">{children}</div>
    </details>
  );
}
