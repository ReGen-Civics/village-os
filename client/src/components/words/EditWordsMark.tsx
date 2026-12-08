/**
 * THE EDIT WORDS MARK: a pencil on lines (Rye, 7-8 Dec 2026: Edit words "changes to 'pencil on lines'"), drawn inline
 * because a new lucide import costs every first view. It is lucide's `pencil-line` geometry. One component, so the menus'
 * switch (EditWordsMenuRow.tsx) and Scarlet's row (mobile/MobileFab.tsx) draw the same one.
 * Decorative; the words beside it name the control.
 */
export function EditWordsMark({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" data-edit-words-mark="" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z" />
      <path d="m15 5 3 3" />
    </svg>
  );
}
