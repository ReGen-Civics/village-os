/**
 * Where a new token lives, asked in Admin's create form while the Hypha module
 * is on. "Create on Hypha too" is the default. The token is made here either
 * way; this records the two figures a person then types on Hypha.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import type { ModuleLifecycle } from "@shared/modules";
import { FIELD, HINT, LABEL } from "@/components/journey/look";

/** Hypha's own limits: 2 to 10 capital letters, and a cap its records can hold. */
const SYMBOL = /^[A-Z]{2,10}$/;
const MOST = 2147483647;

export interface HyphaChoice { villageOnly: boolean; symbol: string; maxSupply: string }
export const HYPHA_DEFAULT: HyphaChoice = { villageOnly: false, symbol: "", maxSupply: "" };

export const hyphaIsOn = (lifecycles: Record<string, ModuleLifecycle> | null): boolean =>
  !!lifecycles?.hypha && lifecycles.hypha !== "off";

/** Only a credit token can cross and come home. */
export const canGoToHypha = (kind: string): boolean => kind === "credit";

const supplyOf = (typed: string): number | null => {
  const text = typed.trim();
  const n = Number(text);
  return /^\d+$/.test(text) && n > 0 && n <= MOST ? n : null;
};

/** What the create route is sent. A person who was never asked is never signed up. */
export function hyphaBody(asked: boolean, kind: string, choice: HyphaChoice): { villageOnly: true } | { villageOnly: false; symbol: string; maxSupply: number } {
  const maxSupply = supplyOf(choice.maxSupply);
  if (!asked || choice.villageOnly || !canGoToHypha(kind) || maxSupply === null) return { villageOnly: true };
  return { villageOnly: false, symbol: choice.symbol, maxSupply };
}

/** False while "on Hypha too" is chosen and a figure it needs is missing. */
export function hyphaReady(asked: boolean, kind: string, choice: HyphaChoice): boolean {
  if (!asked || choice.villageOnly || !canGoToHypha(kind)) return true;
  return SYMBOL.test(choice.symbol) && supplyOf(choice.maxSupply) !== null;
}

export default function CreateOnHypha({ kind, sendable, choice, onChange }: { kind: string; sendable: boolean; choice: HyphaChoice; onChange: (next: HyphaChoice) => void }) {
  const { t } = useLingui();
  const may = canGoToHypha(kind);
  const onHypha = may && !choice.villageOnly;
  return (
    <fieldset className="my-2 w-full rounded-xl border border-border/60 px-4 py-3">
      <legend className={`${LABEL} px-1`}><Trans context="Hypha bridge, question in the new token form">Where should it live?</Trans></legend>
      <label className="flex min-h-11 items-center gap-2 text-sm text-foreground">
        <input type="radio" name="hypha-choice" className="size-5 shrink-0 accent-notice" checked={onHypha} disabled={!may} onChange={() => onChange({ ...choice, villageOnly: false })} />
        <Trans context="Hypha bridge, choice in the new token form">Create on Hypha too</Trans>
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-foreground">
        <input type="radio" name="hypha-choice" className="size-5 shrink-0 accent-notice" checked={!onHypha} onChange={() => onChange({ ...choice, villageOnly: true })} />
        <Trans context="Hypha bridge, choice in the new token form">Village only</Trans>
      </label>
      {!may && <p className={HINT}><Trans context="Hypha bridge, when a kind of token cannot go to Hypha">Only a credit token can go to Hypha and come back.</Trans></p>}
      {onHypha && (
        <div className="mt-2 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="hypha-symbol" className={LABEL}><Trans context="Hypha bridge, label in the new token form">Symbol on Hypha</Trans></label>
              {/* textbox-ok: a short code in capital letters */}
              <input id="hypha-symbol" value={choice.symbol} maxLength={10} autoComplete="off"
                onChange={(e) => onChange({ ...choice, symbol: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })} className={`${FIELD} mt-1`} />
              <p className={`${HINT} mt-1`}><Trans context="Hypha bridge, hint under the symbol box">2 to 10 letters.</Trans></p>
            </div>
            <div>
              <label htmlFor="hypha-max" className={LABEL}><Trans context="Hypha bridge, label in the new token form">Most that may ever exist there</Trans></label>
              <input id="hypha-max" inputMode="numeric" value={choice.maxSupply} autoComplete="off"
                onChange={(e) => onChange({ ...choice, maxSupply: e.target.value })} className={`${FIELD} mt-1`} />
              <p className={`${HINT} mt-1`}>
                {choice.maxSupply.trim() !== "" && supplyOf(choice.maxSupply) === null
                  ? t({ message: "Type a whole number above 0, with no commas. Hypha takes up to 2147483647.", context: "Hypha bridge, when the maximum supply cannot be used" })
                  : t({ message: "Whole tokens. A vote on Hypha can raise it later.", context: "Hypha bridge, hint under the maximum supply box" })}
              </p>
            </div>
          </div>
          <p className={HINT}><Trans context="Hypha bridge, what choosing Hypha does in the new token form">The token works here at once. The Hypha Bridge module then shows you what to choose on Hypha to make it there.</Trans></p>
          {!sendable && <p className={HINT}><Trans context="Hypha bridge, in the new token form, when members may not send the token">It can cross once members may send it to each other. Tick that above, or open it later.</Trans></p>}
        </div>
      )}
    </fieldset>
  );
}
