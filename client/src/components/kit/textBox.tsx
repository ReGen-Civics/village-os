/**
 * THE KIT'S ONE IMPORT FOR A TEXT BOX AND A COMPOSER.
 *
 * The growing text box and its voice control are built site-wide by the text box standard lane
 * (wt/text-box-standard): about two thirds of the screen when a box stands alone, half of the panel or dialog it sits
 * in. Until that component lands, this file hands out a plain box and the app's one chat composer (ChatComposer,
 * #1885). When it lands, this is the only file that changes: every kit piece and every place imports from here.
 */
import { forwardRef, type TextareaHTMLAttributes } from "react";

export { default as KitComposer } from "@/components/chat/ChatComposer";

/** A plain free-text box at body size. The standard's growing box replaces it. */
export const KitTextBox = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function KitTextBox({ className = "", rows = 2, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      {...rest}
      data-kit-text-box=""
      className={`min-h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2.5 text-base leading-6 text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${className}`}
    />
  );
});
