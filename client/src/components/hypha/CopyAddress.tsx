/** An address a person has to copy exactly: shown whole, with a button that says whether the copy worked. */
import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { BTN_SECONDARY } from "@/components/journey/look";

/** `plain` is for words that are not an address: the button then only says Copy. */
export default function CopyAddress({ address, label, plain = false }: { address: string; label: string; plain?: boolean }) {
  const { t } = useLingui();
  const [said, setSaid] = useState<"" | "copied" | "blocked">("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(address);
      setSaid("copied");
      timer.current = setTimeout(() => setSaid(""), 2500);
    } catch {
      setSaid("blocked");
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-foreground">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 select-all break-all rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-foreground">{address}</code>
        <button type="button" onClick={copy} className={BTN_SECONDARY}>
          {said === "copied" ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
          {said === "copied"
            ? t({ message: "Copied", context: "Hypha bridge, copy button after the address was copied" })
            : plain
              ? t({ message: "Copy", context: "Hypha, copy button beside words to paste there" })
              : t({ message: "Copy the address", context: "Hypha bridge, copy button" })}
        </button>
      </div>
      <p role="status" className="text-sm text-destructive empty:hidden">
        {said === "blocked" ? t({ message: "Copying was blocked. Select the whole address and copy it.", context: "Hypha bridge, when the browser will not copy" }) : ""}
      </p>
    </div>
  );
}
