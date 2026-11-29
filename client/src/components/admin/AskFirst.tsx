/**
 * ASK FIRST: one quiet control and the question it opens, for an admin act that takes something away (cancelling a
 * scheduled letter, stopping a journey for one person, removing a season from the list).
 *
 * It replaces `window.confirm`, which is not styled in the night garden, is awkward on a phone, and cannot say what
 * goes in more than one line (the Admin Garden overseer's Tower design, C2, and its Greenhouse design, C3, 28 Nov
 * 2026). It is the app's own confirm: the alert dialog (components/ui/alert-dialog) that DiscardSession uses, with the
 * same rules.
 *
 *   It opens with focus on the answer that keeps things as they are, so Enter on a question opened by mistake
 *   changes nothing, and focus goes back to the control when it closes.
 *   The yes is a plain button, never the dialog's own action, so it does not close the question by itself. While the
 *   act is out the question holds open and cannot be dismissed. A refusal shows the server's own sentence inside the
 *   question and changes nothing; only a yes the act accepted closes it.
 *
 * Admin only, and it draws no icon.
 */
import { useRef, useState, type ReactNode } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const KEEP = "inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground";
const YES = "inline-flex min-h-11 items-center justify-center rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground disabled:opacity-60";

export default function AskFirst({
  control,
  controlClass,
  title,
  body,
  keep,
  yes,
  onYes,
}: {
  /** The words on the control that opens the question. */
  control: ReactNode;
  controlClass: string;
  /** The question, in a few words. */
  title: ReactNode;
  /** What goes, and what does not. */
  body: ReactNode;
  /** The answer that changes nothing. */
  keep: ReactNode;
  /** The answer that acts. */
  yes: ReactNode;
  /** Act. Null when it was done; otherwise the sentence that says why not, shown inside the question. */
  onYes: () => Promise<string | null> | string | null;
}) {
  const { t } = useLingui();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const out = useRef(false);

  const act = async () => {
    if (out.current) return;
    out.current = true;
    setBusy(true);
    setError(null);
    let refused: string | null;
    try {
      refused = await onYes();
    } catch {
      refused = t({ message: "That did not reach the server, so nothing changed.", context: "ask first: the act failed in transit" });
    }
    out.current = false;
    setBusy(false);
    if (refused) return setError(refused);
    setOpen(false);
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <AlertDialogTrigger asChild>
        <button type="button" className={controlClass}>
          {control}
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg font-semibold text-foreground">{title}</AlertDialogTitle>
          <AlertDialogDescription className="text-sm text-foreground">{body}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className={KEEP} disabled={busy}>
            {keep}
          </AlertDialogCancel>
          <button type="button" className={YES} disabled={busy} aria-busy={busy} onClick={() => void act()}>
            {busy ? <Trans context="ask first: the yes button while the act is out">Working...</Trans> : yes}
          </button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
