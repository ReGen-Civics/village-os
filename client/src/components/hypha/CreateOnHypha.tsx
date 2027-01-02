/**
 * Where a new token lives, asked in Admin's create form while the Hypha module
 * is on. It starts on the village's own dial, which ships as "village". The
 * token is made here either way; this records where it will live, and the two
 * figures a person then types on Hypha.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import type { ModuleLifecycle } from "@shared/modules";
import { isTokenHome, type TokenHome } from "@shared/hyphaHomes";
import { FIELD, HINT, LABEL } from "@/components/journey/look";

/** Hypha's own limits: 2 to 10 capital letters, and a cap its records can hold. */
const SYMBOL = /^[A-Z]{2,10}$/;
const MOST = 2147483647;

/** `home` is null until somebody presses one, and then the village's dial is what it means. */
export interface HyphaChoice { home: TokenHome | null; symbol: string; maxSupply: string }
export const HYPHA_DEFAULT: HyphaChoice = { home: null, symbol: "", maxSupply: "" };

const homeOf = (kind: string, choice: HyphaChoice, dial: unknown): TokenHome => (canGoToHypha(kind) ? choice.home ?? (isTokenHome(dial) ? dial : "village") : "village");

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
export function hyphaBody(asked: boolean, kind: string, choice: HyphaChoice, dial: unknown): { home: TokenHome; symbol?: string; maxSupply?: number } {
  const maxSupply = supplyOf(choice.maxSupply);
  const home = homeOf(kind, choice, dial);
  if (!asked || home === "village" || maxSupply === null) return { home: "village" };
  return { home, symbol: choice.symbol, maxSupply };
}

/** False while Hypha is chosen and a figure it needs is missing. */
export function hyphaReady(asked: boolean, kind: string, choice: HyphaChoice, dial: unknown): boolean {
  if (!asked || homeOf(kind, choice, dial) === "village") return true;
  return SYMBOL.test(choice.symbol) && supplyOf(choice.maxSupply) !== null;
}

export default function CreateOnHypha({ kind, sendable, choice, dial, onChange }: { kind: string; sendable: boolean; choice: HyphaChoice; dial: unknown; onChange: (next: HyphaChoice) => void }) {
  const { t } = useLingui();
  const may = canGoToHypha(kind);
  const home = homeOf(kind, choice, dial);
  const onHypha = home !== "village";
  const radio = "size-5 shrink-0 accent-notice";
  return (
    <fieldset className="my-2 w-full rounded-xl border border-border/60 px-4 py-3">
      <legend className={`${LABEL} px-1`}><Trans context="Hypha bridge, question in the new token form">Where should it live?</Trans></legend>
      <label className="flex min-h-11 items-center gap-2 text-sm text-foreground">
        <input type="radio" name="hypha-choice" className={radio} checked={!onHypha} onChange={() => onChange({ ...choice, home: "village" })} />
        <Trans context="Hypha bridge, choice in the new token form">Village only</Trans>
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-foreground">
        <input type="radio" name="hypha-choice" className={radio} checked={home === "both"} disabled={!may} onChange={() => onChange({ ...choice, home: "both" })} />
        <Trans context="Hypha bridge, choice in the new token form">Here and on Hypha</Trans>
      </label>
      <label className="flex min-h-11 items-center gap-2 text-sm text-foreground">
        <input type="radio" name="hypha-choice" className={radio} checked={home === "hypha"} disabled={!may} onChange={() => onChange({ ...choice, home: "hypha" })} />
        <Trans context="Hypha bridge, choice in the new token form">Hypha only: given here, used there</Trans>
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
