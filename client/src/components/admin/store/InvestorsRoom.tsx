/**
 * INVESTORS, AT THE STORE (Rye, 30 Nov 2026: "all things investors (outside the gate where new investor data is) should
 * also show at the Store"; to the Store's question 2, counting key holders: "yes"; to question 3: "Never investors").
 *
 * Three things, and no act:
 *   - the tiles: how many hold a key (the Store's vital, from the one read), whether the investor page is kept for them
 *     (the dial `investors.gate`, whose home is the Greenhouse), and how many investor answers wait for a decision
 *     (the lead, 30 Nov 2026: counted at the Store and the Watchtower, from the same read), with a door to where they
 *     are decided;
 *   - who holds a key, read the way the Stage's Investors view reads it (#2029): the keys themselves (`GET /api/admin/
 *     investor-access`) with the answers (`GET /api/admin/submissions?type=investor-interest`), through the same pure
 *     function (`investorGroups(rows, keys)`), so a closed key drops out of both; when the keys cannot be read, the
 *     answers decide and the page says so;
 *   - what an investor may see, as the platform keeps it today.
 *
 * Nothing here lets anyone in or closes a key: those are the Stage's acts today, and the powers lane's close act when it
 * lands. Investor wording stays the server's and the people's own: no terms, figures or pitch words are added (Rye,
 * 27 Nov). Nobody is scored or ranked: the list keeps the order people asked in.
 */
import { useEffect, useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitTile, KitTiles } from "@/components/kit/KitTile";
import { API_BASE, authHeaders } from "@/components/admin/adminApi";
import { CARD, CHIP_SOFT, H2, HINT, LEDE } from "@/components/journey/look";
import { useGardenVitals } from "@/components/admin/vitals/useGardenVitals";
import { INVESTOR_INTEREST, investorGroups, type AccessKeyRow, type InterestRow } from "../stage/investorList";
import { useInvestorGate } from "../stage/useInvestorGate";
import { openAddress } from "./openAddress";
import { useCommandWords } from "./commandWords";
import { tileOf } from "./vitalTiles";
import { dayText } from "./storeWords";

type Read = { phase: "loading" } | { phase: "refused" } | { phase: "failed" } | { phase: "ready"; rows: InterestRow[]; keys: AccessKeyRow[] | null };

/**
 * The keys themselves (`GET /api/admin/investor-access`, an admin's read), or null when they cannot be read: then, as on
 * the Stage's Investors view (#2029), who holds a key is read from the accepted answers and the page says so.
 */
export const readKeys = (token: string): Promise<AccessKeyRow[] | null> =>
  fetch(`${API_BASE}/admin/investor-access`, { headers: authHeaders(token) })
    .then(async (r) => {
      if (!r.ok) return null;
      const body = await r.json().catch(() => null);
      return Array.isArray(body?.keys) ? (body.keys as AccessKeyRow[]) : null;
    })
    .catch(() => null);

/** Where new interest is read and decided today: the Stage's Investors view. */
export const NEW_INTEREST_DOOR = "/admin?place=stage&view=investors";
/** Where the investor page's gate is set: its dial, in the Greenhouse. */
export const GATE_DIAL_DOOR = "/admin?place=greenhouse&view=dials&variable=investors.gate";

export default function InvestorsRoom({ token }: { token: string }) {
  const { t, i18n } = useLingui();
  const w = useCommandWords((s) => s);
  const vitals = useGardenVitals(token, "building", ["store.investors"]);
  const gate = useInvestorGate(token);
  const [read, setRead] = useState<Read>({ phase: "loading" });
  const load = () => {
    setRead({ phase: "loading" });
    fetch(`${API_BASE}/admin/submissions?type=${INVESTOR_INTEREST}`, { headers: authHeaders(token) })
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) return setRead({ phase: "refused" });
        const body = await r.json().catch(() => null);
        if (!r.ok || !Array.isArray(body)) return setRead({ phase: "failed" });
        setRead({ phase: "ready", rows: body, keys: await readKeys(token) });
      })
      .catch(() => setRead({ phase: "failed" }));
  };
  useEffect(load, [token]);

  const keysVital = vitals.of("store.investors");
  const keys = tileOf("store.investors", keysVital, w.tiles);
  // New interest, counted from the same read as the key holders (the lead, 30 Nov 2026): whoever may not read the
  // answers gets no number, only the tile's own refusal.
  const waiting = keysVital.state === "known" ? keysVital.fact.waiting : null;
  const groups = read.phase === "ready" ? investorGroups(read.rows, read.keys) : null;
  const locale = i18n.locale || "en";
  const reached = (r: "account" | "proven" | "unproven") =>
    r === "account"
      ? t({ message: "By their account", context: "the Store, Investors: how a key holder reached the village" })
      : t({ message: "By an address the entrance proved", context: "the Store, Investors: how a key holder reached the village" });

  return (
    <div className="space-y-6" data-store-view="investors">
      <header className="space-y-2">
        <h2 className={H2}>{t({ message: "Investors", context: "the Store, Investors: the page heading" })}</h2>
        <p className={LEDE}>{t({ message: "Who holds a key to the investor page, and what an investor may see. New interest is read and decided where it arrives.", context: "the Store, Investors: the lede" })}</p>
      </header>

      <KitTiles label={t({ message: "At a glance", context: "the Store, Investors: the tiles' heading" })} id="store-investor-tiles">
        <KitTile
          id="store.investors"
          name={t({ message: "Hold a key", context: "the Store, Investors: a tile" })}
          value={keys.value}
          line={keys.state === "known" ? t({ message: "People the investor page opens for", context: "the Store, Investors: a tile's line" }) : undefined}
          state={keys.state}
          fresh={keys.fresh}
          href="#store-keys"
          onOpen={() => document.getElementById("store-keys")?.scrollIntoView({ block: "start" })}
          where={t({ message: "See who holds a key", context: "the Store, Investors: where a tile goes" })}
          again={{ label: w.again, onAgain: () => vitals.again("store.investors") }}
        />
        <KitTile
          id="store.investor-page"
          name={t({ message: "The investor page", context: "the Store, Investors: a tile" })}
          value={gate === null ? w.tiles.notKnown : gate ? t({ message: "Kept", context: "the Store, Investors: the page is kept for key holders" }) : t({ message: "Open to everyone", context: "the Store, Investors: the page is not gated" })}
          line={gate === null ? undefined : gate ? t({ message: "Only people let in read all of it", context: "the Store, Investors: a tile's line" }) : t({ message: "Every reader sees the whole page", context: "the Store, Investors: a tile's line" })}
          state={gate === null ? "unknown" : "known"}
          href={GATE_DIAL_DOOR}
          onOpen={(href) => openAddress(href)}
          where={t({ message: "Open its setting in the Greenhouse", context: "the Store, Investors: where a tile goes" })}
        />
        <KitTile
          id="store.investor-interest"
          name={t({ message: "New interest", context: "the Store, Investors: a tile" })}
          value={
            waiting === null
              ? keys.value
              : waiting === 0
                ? t({ message: "None waiting", context: "the Store, Investors: no investor answer waits for a decision" })
                : waiting === 1
                  ? t({ message: "1 waits", context: "the Store, Investors: one investor answer waits for a decision" })
                  : t({ message: `${waiting} wait`, context: "the Store, Investors: investor answers waiting for a decision" })
          }
          line={waiting === null ? undefined : t({ message: "For an answer, read and decided where it arrives", context: "the Store, Investors: a tile's line" })}
          state={waiting === null ? keys.state : "known"}
          href={NEW_INTEREST_DOOR}
          onOpen={(href) => openAddress(href)}
          where={t({ message: "Open new interest", context: "the Store, Investors: where a tile goes" })}
        />
      </KitTiles>

      <section id="store-keys" className={`${CARD} space-y-3`} aria-labelledby="store-keys-h" data-store-keys={read.phase}>
        <h3 id="store-keys-h" className="font-display text-xl text-card-foreground">{t({ message: "Who holds a key", context: "the Store, Investors: a section" })}</h3>
        <p className={HINT}>{t({ message: "In the order they asked. Read the same way as the Stage's Investors view, so the two never disagree.", context: "the Store, Investors: under who holds a key" })}</p>
        {read.phase === "loading" ? (
          <p className={HINT} role="status">{w.tiles.reading}</p>
        ) : read.phase === "refused" ? (
          <p className={HINT}>{t({ message: "The investor answers are closed to you.", context: "the Store, Investors: the read was refused" })}</p>
        ) : read.phase === "failed" ? (
          <p className="text-sm text-destructive" data-store-keys-failed="">{t({ message: "Who holds a key could not be read just now.", context: "the Store, Investors: the read failed" })}</p>
        ) : groups && groups.holding.length === 0 && groups.keysAlone.length === 0 ? (
          <p className="text-sm text-foreground">{t({ message: "Nobody holds a key yet.", context: "the Store, Investors: no key holders" })}</p>
        ) : (
          <ul className="space-y-2">
            {groups!.holding.map((one) => (
              <li key={one.id} className="store-figure flex flex-wrap items-center justify-between gap-3" data-store-holder={one.id}>
                <p className="flex flex-wrap items-center gap-2">
                  <span className="store-initials" aria-hidden="true">{one.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("")}</span>
                  <span className="font-semibold text-foreground">{one.name}</span>
                  <span className={HINT}>{t({ message: `asked on ${dayText(one.asked.slice(0, 10), locale)}`, context: "the Store, Investors: when a key holder asked" })}</span>
                </p>
                <span className={CHIP_SOFT}>{reached(one.reached)}</span>
              </li>
            ))}
            {groups!.keysAlone.map((k) => (
              <li key={k.key} className="store-figure flex flex-wrap items-center justify-between gap-3" data-store-holder-key={k.key}>
                <p className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground">{k.name || t({ message: "Someone let in", context: "the Store, Investors: a key whose holder has no name on record" })}</span>
                </p>
                <span className={CHIP_SOFT}>{t({ message: "A key with no answer on record", context: "the Store, Investors: a key no accepted answer names" })}</span>
              </li>
            ))}
          </ul>
        )}
        {groups && !groups.fromKeys ? (
          <p className={HINT} data-store-keys-from="answers">{t({ message: "The keys themselves could not be read, so this list is read from the accepted answers. A key closed since may still show here.", context: "the Store, Investors: the keys could not be read" })}</p>
        ) : null}
        {groups && groups.acceptedNobody.length ? (
          <p className="text-sm text-destructive" data-store-keys-nobody={groups.acceptedNobody.length}>
            {groups.acceptedNobody.length === 1
              ? t({ message: "1 yes was given to an address nobody proved. It opens the page to nobody.", context: "the Store, Investors: accepted with nobody to let in" })
              : t({ message: `${groups.acceptedNobody.length} yeses were given to addresses nobody proved. They open the page to nobody.`, context: "the Store, Investors: accepted with nobody to let in" })}
          </p>
        ) : null}
        <p className={HINT}>{t({ message: "A key is let in or closed on the Stage's Investors view.", context: "the Store, Investors: where keys are decided" })}</p>
      </section>

      <section className={`${CARD} space-y-2`} aria-labelledby="store-see-h">
        <h3 id="store-see-h" className="font-display text-xl text-card-foreground">{t({ message: "What an investor may see", context: "the Store, Investors: a section" })}</h3>
        <ul className="space-y-2">
          {[
            [t({ message: "The investor page", context: "the Store, Investors: what an investor may see" }), gate === null ? w.tiles.notKnown : gate ? t({ message: "Kept for key holders", context: "the Store, Investors: who sees it" }) : t({ message: "Everyone", context: "the Store, Investors: who sees it" })],
            [t({ message: "The summary and the packet", context: "the Store, Investors: what an investor may see" }), gate === null ? w.tiles.notKnown : gate ? t({ message: "Key holders only", context: "the Store, Investors: who sees it" }) : t({ message: "Everyone", context: "the Store, Investors: who sees it" })],
            [t({ message: "Capital plans", context: "the Store, Investors: what an investor may see" }), t({ message: "Never. The Store only", context: "the Store, Investors: who sees it" })],
            [t({ message: "Investments by investor", context: "the Store, Investors: what an investor may see" }), t({ message: "Not kept on the platform", context: "the Store, Investors: who sees it" })],
          ].map(([what, who]) => (
            <li key={what} className="store-figure flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-foreground">{what}</span>
              <span className={CHIP_SOFT}>{who}</span>
            </li>
          ))}
        </ul>
        <p className={HINT}>{t({ message: "The platform keeps no investment amounts. The page's words are changed on the Stage, and its gate in the Greenhouse.", context: "the Store, Investors: under what an investor may see" })}</p>
      </section>
    </div>
  );
}
