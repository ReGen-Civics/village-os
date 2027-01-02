/**
 * WHAT EACH PART OF THE HYPHA MODULE STANDS AT: the setup screen's first lines
 * and the module's readiness read the same answer. Settings, the village's own
 * tables and nothing else, so it never waits for a chain.
 */
import type { Pool } from "mysql2/promise";
import { decisionsHomeFrom } from "../../../shared/hyphaDecisions";
import type { HyphaPart, PartNeed } from "../../../shared/hyphaParts";
import { spaceSlugOf } from "../../../shared/hyphaPeople";
import { homeRows } from "../../repos/hyphaHomes";
import { anyArmed } from "../../repos/hyphaOperator";
import { anyRefused } from "../../repos/hyphaSignals";
import { secretValue } from "../secrets";
import { boolVar, stringVar } from "../variables";
import { peoplePart, spaceNumber } from "./people";

export async function hyphaParts(pool: Pool, hasKey: () => boolean = () => !!secretValue("hypha_space_key")): Promise<HyphaPart[]> {
  const links = await homeRows(pool);
  const address = !!spaceSlugOf(stringVar("hypha.org_url").trim());
  const number = !!spaceNumber();
  const want = (...needs: Array<[PartNeed, boolean]>): PartNeed[] => needs.filter(([, missing]) => missing).map(([need]) => need);

  // The dial only says where a new token starts. A token that already has a home elsewhere counts as well.
  const away = links.filter((l) => l.home !== "village");
  const made = away.filter((l) => l.state !== "pending");
  const dial = stringVar("hypha.tokens_home");
  const tokens: HyphaPart["choice"] = away.some((l) => l.home === "hypha") ? "hypha" : away.length ? "both" : dial === "both" || dial === "hypha" ? dial : "village";
  const decisions = decisionsHomeFrom(stringVar("hypha.decisions_home"), stringVar("governance.default_method"));
  const people = peoplePart();
  const signals = stringVar("hypha.signals") === "on";
  const automatic = stringVar("hypha.delivery") === "automatic";

  const quiet = (choice: HyphaPart["choice"], off: HyphaPart["choice"], needs: PartNeed[]): PartNeed[] => (choice === off ? [] : needs);
  return [
    {
      id: "tokens",
      choice: tokens,
      needs: quiet(tokens, "village", want(
        // A linked token carries its own space, so the number is only asked for before the first one.
        ["number", !number && !made.length],
        ["link", !made.length],
        ["live", stringVar("hypha.bridge_mode") !== "live"],
        ["paused", boolVar("hypha.bridge_paused")],
        ["stopped", links.some((l) => l.state === "quarantined")],
      )),
    },
    { id: "decisions", choice: decisions, needs: quiet(decisions, "village", want(["address", !address], ["number", !number])) },
    { id: "people", choice: people.on ? "on" : "off", ...(people.on && people.because !== "chosen" ? { byItself: true } : {}), needs: [] },
    { id: "books", choice: stringVar("hypha.seal") === "on" ? "on" : "off", needs: [] },
    { id: "signals", choice: signals ? "on" : "off", needs: signals ? want(["address", !address], ["key", !hasKey()], ["refused", await anyRefused(pool)]) : [] },
    { id: "automatic", choice: automatic ? "automatic" : "people", needs: automatic && !(await anyArmed(pool)) ? ["contract"] : [] },
  ];
}
