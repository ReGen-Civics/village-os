/**
 * A SECRET SHOWN ONCE copies itself, says so, and comes into view.
 *
 * A browser only lets a page write the clipboard while a press is being handled, and every secret here is made by the
 * server, after that. So the write is STARTED in the press with a promise for the text (`startSecretCopy`), and given
 * the text when the answer arrives (`give`). A refused mint drops the promise, which fails the write and leaves the
 * clipboard as it was. Nothing is logged or kept: the value passes through to the clipboard and nowhere else.
 */
import { useEffect, useRef } from "react";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { toast } from "sonner";
import { prefersReducedMotion } from "@/components/natural/useReducedMotion";

/** Long enough to read one sentence in either language. */
export const NOTICE_MS = 6000;
/** A write the browser neither takes nor refuses (a question left open) is not a copy we can claim. */
const ANSWER_MS = 4000;

/** `field` is a place with no Copy button of its own: the person selects the words. */
export type SecretKind = { kind: "token"; name: string } | { kind: "secret" | "address" | "link" | "field" };

function words(copied: boolean, what: SecretKind): string {
  if (what.kind === "token") {
    const name = what.name;
    return i18n._(copied
      ? msg({ message: `Copied. Your token for ${name} is on your clipboard.`, context: "notice after a new secret is made" })
      : msg({ message: "Your token is ready. Press Copy: this browser would not copy it for you.", context: "notice after a new secret is made" }));
  }
  if (what.kind === "secret") {
    return i18n._(copied
      ? msg({ message: "Copied. Your inbox secret is on your clipboard.", context: "notice after a new secret is made" })
      : msg({ message: "Your secret is ready. Press Copy: this browser would not copy it for you.", context: "notice after a new secret is made" }));
  }
  if (what.kind === "address") {
    return i18n._(copied
      ? msg({ message: "Copied. Your private address is on your clipboard.", context: "notice after a new secret is made" })
      : msg({ message: "Your address is ready. Press Copy: this browser would not copy it for you.", context: "notice after a new secret is made" }));
  }
  if (copied) return i18n._(msg({ message: "Copied. The link is on your clipboard.", context: "notice after a new secret is made" }));
  return i18n._(what.kind === "link"
    ? msg({ message: "Your link is ready. Press Copy: this browser would not copy it for you.", context: "notice after a new secret is made" })
    : msg({ message: "This browser would not copy it. Select it and copy it yourself.", context: "notice after a new secret is made" }));
}

export function saySecretCopy(copied: boolean, what: SecretKind): void {
  (copied ? toast.success : toast.warning)(words(copied, what), { duration: NOTICE_MS });
}

/** True only when the browser says the words are on the clipboard. */
export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export interface SecretCopy {
  /** The answer came: finish the copy, say what happened, and answer whether it is on the clipboard. */
  give(value: string, what: SecretKind): Promise<boolean>;
  /** Nothing was made: the clipboard keeps what it held. */
  drop(): void;
}

/** Call this inside the press, before the first `await`. */
export function startSecretCopy(): SecretCopy {
  let resolve: ((text: Blob) => void) | undefined;
  let reject: ((why: Error) => void) | undefined;
  let early: Promise<boolean> | null = null;
  try {
    const later = new Promise<Blob>((yes, no) => { resolve = yes; reject = no; });
    later.catch(() => {});
    early = navigator.clipboard.write([new ClipboardItem({ "text/plain": later })]).then(() => true, () => false);
  } catch {
    // No ClipboardItem, or no clipboard at all: `give` tries the plain write once the words are here.
  }
  const within = (write: Promise<boolean>) =>
    Promise.race([write, new Promise<boolean>((done) => setTimeout(() => done(false), ANSWER_MS))]);
  return {
    async give(value, what) {
      resolve?.(new Blob([value], { type: "text/plain" }));
      const copied = (early !== null && (await within(early))) || (await within(copyText(value)));
      saySecretCopy(copied, what);
      return copied;
    },
    drop() {
      reject?.(new Error("nothing was made"));
    },
  };
}

/**
 * For the box that shows a new secret: when `value` arrives, the box takes the focus and, only if it is out of sight,
 * scrolls into view. Give the box `tabIndex={-1}` and a `scroll-mt-*` that clears the header.
 */
export function useShownSecret<T extends HTMLElement>(value: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const box = ref.current;
    if (!value || !box) return;
    box.focus({ preventScroll: true });
    box.scrollIntoView?.({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "nearest" });
  }, [value]);
  return ref;
}
