/**
 * INVESTORS LET IN, AT HOME IN THE STORE (the lead, 1 Dec 2026: "the investors should all have breadcrumbs or be shown in
 * the store (but for new investors they should be the gate, for stages that they are after let in should be the store").
 * Someone new or interested lives at the Gate's Investors tab; once let in, they live here.
 *
 *   - the tiles: how many hold a key (the Store's vital, from the one read), whether the investor page is kept for them
 *     (the dial `investors.gate`, whose home is the Greenhouse), and new interest, a door to the Gate;
 *   - who has been let in: one card each, the oldest key first, from the keys themselves (`GET /api/admin/investor-access`)
 *     beside the answers (`GET /api/admin/submissions?type=investor-interest`) through the Stage's own
 *     `investorGroups(rows, keys)`, so the three places never disagree. Each card: how they reached the village, the day
 *     their key was opened, what they can read, their own answers, and closing the door;
 *   - doors closed, and a yes that opened the page to nobody;
 *   - what an investor may see.
 *
 * CLOSING THE DOOR is the Stage's own act, behind the same power (`intake.moderate`), read and pressed as the person: an
 * answer moves to no (`PUT /api/admin/submissions/:id/status`), which takes the key back; a key no answer names is taken
 * back alone (`DELETE /api/admin/investor-access/:key`). Nothing is sent to the person. The kit's full panel stands above
 * the press, as it does on the Stage. No new route and no new power. Letting someone in is the Gate's.
 *
 * Investor wording stays the server's and the people's own: no terms, figures or pitch words are added (Rye, 27 Nov).
 */
import { useEffect, useState } from "react";
import { KitAct } from "@/components/kit/KitAct";
import { useLingui } from "@lingui/react/macro";
import { KitTile, KitTiles } from "@/components/kit/KitTile";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { BTN_SECONDARY, CARD, CHIP_SOFT, H2, HINT, LEDE } from "@/components/journey/look";
import { useGardenVitals } from "@/components/admin/vitals/useGardenVitals";
import { INVESTOR_INTEREST, investorGroups, keyHolder, type AccessKeyRow, type Interest, type InterestRow } from "../stage/investorList";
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

/**
 * Where someone new or interested lives: the Gate's board, on its Investors tab (the lead, 1 Dec 2026: "for new investors
 * they should be the gate, for stages that they are after let in should be the store").
 */
export const NEW_INTEREST_DOOR = "/admin?place=gate&view=board&type=investor-interest";

/** One person let in, as the home draws them: from an accepted answer with its key, or from a key alone. */
export interface LetIn {
  id: string;
  name: string;
  /** How they reached the village. */
  how: "account" | "proven" | "key-alone";
  /** The day their key was opened (the key's own `grantedAt`); null when the keys could not be read. */
  since: string | null;
  /** The day they asked, from their answer; null for a key no answer names. */
  asked: string | null;
  /** Their own answers, in their own words. */
  answers: [string, string][];
  /** How the door closes: their answer moves to no (the Stage's act), or the key alone is taken back. */
  close: { by: "answer"; id: string } | { by: "key"; key: string };
}

/**
 * Everyone let in, one row each, the oldest key first: the answers whose key is open, and the keys no answer names.
 * PURE. With the keys unread, the holders come from the answers (as on the Stage) in the order they asked.
 */
export function letInRows(holding: readonly Interest[], keysAlone: readonly AccessKeyRow[], keys: readonly AccessKeyRow[] | null, nameless: string): LetIn[] {
  const keyOf = new Map((keys ?? []).map((k) => [keyHolder(k), k] as const));
  const rows: LetIn[] = [
    ...holding.map((one) => ({
      id: one.id,
      name: one.name,
      how: (one.reached === "account" ? "account" : "proven") as LetIn["how"],
      since: one.holder ? keyOf.get(one.holder)?.grantedAt ?? null : null,
      asked: one.asked || null,
      answers: one.answers,
      close: { by: "answer" as const, id: one.id },
    })),
    ...keysAlone.map((k) => ({ id: k.key, name: k.name || nameless, how: "key-alone" as const, since: k.grantedAt || null, asked: null, answers: [] as [string, string][], close: { by: "key" as const, key: k.key } })),
  ];
  const at = (r: LetIn) => r.since ?? r.asked ?? "";
  return rows.sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0));
}
/** Where the investor page's gate is set: its dial, in the Greenhouse. */
export const GATE_DIAL_DOOR = "/admin?place=greenhouse&view=dials&variable=investors.gate";

export default function InvestorsRoom({ token }: { token: string }) {
  const { t, i18n } = useLingui();
  const w = useCommandWords((s) => s);
  const vitals = useGardenVitals(token, "building", ["store.investors"]);
  const gate = useInvestorGate(token);
  const [read, setRead] = useState<Read>({ phase: "loading" });
  const [opened, setOpened] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ id: string; text: string; alert?: boolean } | null>(null);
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
  const nameless = t({ message: "Someone let in", context: "the Store, Investors: a key whose holder has no name on record" });
  const people = groups && read.phase === "ready" ? letInRows(groups.holding, groups.keysAlone, read.keys, nameless) : [];
  const how = (h: LetIn["how"]) =>
    h === "account"
      ? t({ message: "By their account", context: "the Store, Investors: how a key holder reached the village" })
      : h === "proven"
        ? t({ message: "By an address the entrance proved", context: "the Store, Investors: how a key holder reached the village" })
        : t({ message: "A key with no answer on record", context: "the Store, Investors: a key no accepted answer names" });
  const canRead =
    gate === null
      ? null
      : gate
        ? t({ message: "Can read: the investor page, the summary and the packet.", context: "the Store, Investors: what a key holder may read" })
        : t({ message: "Can read: the whole investor page, as every reader can while it is open.", context: "the Store, Investors: what a key holder may read when the page is not kept" });

  /**
   * Close the door: the Stage's own acts, behind their own power (`intake.moderate`), as the person. An answer moves to
   * no, which takes the key back; a key no answer names is taken back alone. Nothing is sent to the person.
   */
  const closeDoor = async (one: LetIn) => {
    setBusy(true);
    setSaid(null);
    const didNot = t({ message: "The door was not closed. Nothing changed.", context: "the Store, Investors: closing the door failed" });
    try {
      const res =
        one.close.by === "answer"
          ? await fetch(`${API_BASE}/admin/submissions/${encodeURIComponent(one.close.id)}/status`, {
              method: "PUT",
              headers: authHeaders(token, { "Content-Type": "application/json" }),
              body: JSON.stringify({ status: "declined" }),
            })
          : await fetch(`${API_BASE}/admin/investor-access/${encodeURIComponent(one.close.key)}`, { method: "DELETE", headers: authHeaders(token) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(d, didNot));
      setSaid({ id: one.id, text: t({ message: `The door is closed for ${one.name}.`, context: "the Store, Investors: after closing the door" }) });
      load();
      vitals.again("store.investors");
    } catch (e) {
      setSaid({ id: one.id, text: e instanceof Error ? e.message : didNot, alert: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6" data-store-view="investors">
      <header className="space-y-2">
        <h2 className={H2}>{t({ message: "Investors", context: "the Store, Investors: the page heading" })}</h2>
        <p className={LEDE}>{t({ message: "Everyone let in to the investor page lives here: since when, what they can read, and closing the door. Someone new or interested lives at the Gate.", context: "the Store, Investors: the lede" })}</p>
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
          where={t({ message: "Open Investors at the Gate", context: "the Store, Investors: where the new interest tile goes" })}
        />
      </KitTiles>

      <section id="store-keys" className="space-y-3" aria-labelledby="store-keys-h" data-store-keys={read.phase}>
        <h3 id="store-keys-h" className="font-display text-xl text-card-foreground">{t({ message: "Who has been let in", context: "the Store, Investors: a section" })}</h3>
        <p className={HINT}>{t({ message: "Everyone holding a key now, the oldest key first. Read from the keys themselves, the same read the Gate and the Stage use. Someone new or interested is read and let in at the Gate.", context: "the Store, Investors: under who has been let in" })}</p>
        {read.phase === "loading" ? (
          <p className={HINT} role="status">{w.tiles.reading}</p>
        ) : read.phase === "refused" ? (
          <p className={HINT}>{t({ message: "The investor answers are closed to you.", context: "the Store, Investors: the read was refused" })}</p>
        ) : read.phase === "failed" ? (
          <p className="text-sm text-destructive" data-store-keys-failed="">{t({ message: "Who holds a key could not be read just now.", context: "the Store, Investors: the read failed" })}</p>
        ) : people.length === 0 ? (
          <p className="text-sm text-foreground">{t({ message: "Nobody holds a key yet.", context: "the Store, Investors: no key holders" })}</p>
        ) : (
          <ul className="space-y-3">
            {people.map((one) => {
              const first = one.name.split(/\s+/)[0] || one.name;
              return (
                <li key={one.id} className={`${CARD} space-y-2`} data-store-holder={one.close.by === "answer" ? one.id : undefined} data-store-holder-key={one.close.by === "key" ? one.close.key : undefined}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="store-initials" aria-hidden="true">{one.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("")}</span>
                      <span className="font-semibold text-foreground">{one.name}</span>
                    </p>
                    <span className={CHIP_SOFT}>{t({ message: "Holds a key", context: "the Store, Investors: a person let in" })}</span>
                  </div>
                  <p className={HINT}>
                    {how(one.how)}.{" "}
                    {one.since
                      ? t({ message: `Let in on ${dayText(one.since.slice(0, 10), locale)}.`, context: "the Store, Investors: the day a key was opened" })
                      : one.asked
                        ? t({ message: `Asked on ${dayText(one.asked.slice(0, 10), locale)}.`, context: "the Store, Investors: the day a key holder asked, when the keys could not be read" })
                        : null}
                  </p>
                  {canRead ? <p className="text-sm text-foreground" data-store-holder-reads="">{canRead}</p> : null}
                  {opened === one.id ? (
                    <dl className="space-y-1" data-store-holder-answers="">
                      {one.answers.map(([k, v]) => (
                        <div key={k} className="flex flex-wrap items-start gap-2 text-sm">
                          <dt className="text-muted-foreground">{k}</dt>
                          <dd className="text-foreground">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  ) : null}
                  {one.answers.length ? (
                    <button type="button" className={BTN_SECONDARY} aria-expanded={opened === one.id} onClick={() => setOpened((o) => (o === one.id ? null : one.id))}>
                      {opened === one.id ? t({ message: "Hide their answers", context: "the Store, Investors: a button" }) : t({ message: "Read their answers", context: "the Store, Investors: a button" })}
                    </button>
                  ) : null}
                  <KitAct
                    kind="lets-in"
                    does={t({ message: "They can no longer read the investor page. Letting them in again asks first, at the Gate.", context: "the Store, Investors: what closing the door does" })}
                    told={[t({ message: "Nobody is sent a message. They find the page closed on their next visit.", context: "the Store, Investors: who is told when a door closes" })]}
                  >
                    <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void closeDoor(one)} data-store-close={one.id}>
                      {t({ message: `Close the door for ${first}`, context: "the Store, Investors: the act that takes a key back" })}
                    </button>
                  </KitAct>
                  {said?.id === one.id ? <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"}>{said.text}</p> : null}
                </li>
              );
            })}
          </ul>
        )}
        {said && !people.some((p) => p.id === said.id) ? <p role={said.alert ? "alert" : "status"} className={said.alert ? "text-sm text-destructive" : "text-sm text-foreground"} data-store-keys-said="">{said.text}</p> : null}
        {groups && !groups.fromKeys ? (
          <p className={HINT} data-store-keys-from="answers">{t({ message: "The keys themselves could not be read, so this list is read from the accepted answers. A key closed since may still show here.", context: "the Store, Investors: the keys could not be read" })}</p>
        ) : null}
      </section>

      {groups && (groups.keyClosed.length || groups.acceptedNobody.length) ? (
        <section className={`${CARD} space-y-2`} aria-labelledby="store-closed-h" data-store-doors-closed="">
          <h3 id="store-closed-h" className="font-display text-xl text-card-foreground">{t({ message: "Doors closed", context: "the Store, Investors: a section" })}</h3>
          <ul className="space-y-2">
            {groups.keyClosed.map((one) => (
              <li key={one.id} className="store-figure flex flex-wrap items-center justify-between gap-3" data-store-closed={one.id}>
                <span className="text-sm text-foreground">{one.name}</span>
                <span className={HINT}>{t({ message: "Was let in; the key has since been closed", context: "the Store, Investors: a person whose key was closed" })}</span>
              </li>
            ))}
          </ul>
          {groups.acceptedNobody.length ? (
            <p className="text-sm text-destructive" data-store-keys-nobody={groups.acceptedNobody.length}>
              {groups.acceptedNobody.length === 1
                ? t({ message: "1 yes was given to an address nobody proved. It opens the page to nobody.", context: "the Store, Investors: accepted with nobody to let in" })
                : t({ message: `${groups.acceptedNobody.length} yeses were given to addresses nobody proved. They open the page to nobody.`, context: "the Store, Investors: accepted with nobody to let in" })}
            </p>
          ) : null}
        </section>
      ) : null}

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
