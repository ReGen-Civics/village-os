/**
 * "Remember my answers on this device": ticked to start (the lead, 19 Nov 2026),
 * with a line beside it to untick it on a shared device. Unticking, or the button,
 * forgets what this device keeps, and this browser remembers they unticked
 * (fireflyPath/applyRemember.ts). Nothing goes to the server until they send.
 */
import { flushSync } from "react-dom";
import { useLingui } from "@lingui/react/macro";
import { HINT, LINK, TICK, TILE } from "@/components/journey/look";
import { forgetApplyAnswers, keepRememberChoice } from "./applyRemember";
import { IKIGAI_KEY_START } from "./draftKeyStart";

/** `brief` after the first step (idea 16): the box and its name stay, the two lines under it were said on the first step. */
export function RememberOnDevice({ on, onChange, onForgotten, brief = false, refused = false }: { /** This browser refused the last save. */ refused?: boolean; on: boolean; onChange: (on: boolean) => void; onForgotten: () => void; brief?: boolean }) {
  const { t } = useLingui();
  const forget = () => {
    // Untick first, synchronously: that runs any save still pending from the tick (a passive effect a slow machine
    // has not run yet), and with the box off no save runs after. Then clear. Clearing first let a pending save write
    // the draft straight back (RememberOnDevice.test.tsx).
    flushSync(() => onChange(false));
    keepRememberChoice(false);
    void forgetApplyAnswers(IKIGAI_KEY_START); // the form can start from those too
    onForgotten();
  };
  const tick = () => {
    keepRememberChoice(true);
    onChange(true);
  };
  return (
    <div className={`${TILE} mt-3 grid gap-2`} data-remember-on-device={on ? "on" : "off"}>
      <div className="flex min-h-11 items-start gap-3">
        {/* The box sits in a 44px label of its own, so a thumb finds it as easily as the words beside it (live QA, 1.3.50). */}
        <label htmlFor="propose-remember" className="-m-2.5 flex shrink-0 cursor-pointer p-2.5">
          <input id="propose-remember" type="checkbox" aria-describedby="propose-remember-hint propose-remember-shared" className={TICK} checked={on} onChange={(e) => (e.target.checked ? tick() : forget())} />
        </label>
        <div className="grid gap-1">
          <label htmlFor="propose-remember" className="cursor-pointer font-semibold text-foreground">{t({ message: "Remember my answers on this device", context: "founding application, remember on this device" })}</label>
          <p id="propose-remember-hint" hidden={brief} className={HINT}>{t({ message: "Only this browser keeps them, with your files and photo, so you can come back later. Nothing reaches us until you send.", context: "founding application, remember on this device" })}</p>
          <p id="propose-remember-shared" hidden={brief} className={HINT} data-remember-shared="">{t({ message: "On a shared device, untick it.", context: "founding application, remember on this device" })}</p>
        </div>
      </div>
      {on && refused && (
        <p role="alert" className="text-sm font-semibold text-destructive" data-remember-refused="">
          {t({ message: "This browser isn't keeping your answers. Press “Save and finish later” below before you leave this page.", context: "founding application, remember on this device: the browser refused to store them" })}
        </p>
      )}
      {on && !brief && !refused && (
        <button type="button" className={`${LINK} inline-flex min-h-11 items-center justify-self-start text-sm`} onClick={forget} data-forget-on-device="">
          {t({ message: "Forget my answers on this device", context: "founding application, remember on this device" })}
        </button>
      )}
    </div>
  );
}
