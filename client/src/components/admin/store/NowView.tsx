/**
 * NOW (design/STORE.md 2.3 and 2.4, step 2 of 5.3): the picture of what the village holds, owes and has promised,
 * each figure exact with its unit, where it was read and when. It reads only routes that already exist, as the
 * person, and moves nothing. The doors to the desks come with the Store's later steps.
 */
import { BTN_SECONDARY, CARD, EYEBROW, H2, HINT, LEDE } from "@/components/journey/look";
import { storePicture, type Figure, type Picture, type PowerRowLike, type Row, type Source } from "./picture";
import { morePicture, type MoreRow } from "./pictureMore";
import { useMoreReads, useStoreReads, useVillagePowers } from "./storeReads";
import { useStoreWords, type StoreWords } from "./storeWords";
import { ModuleOff, ModuleOffLine } from "./ModuleOffNote";

/** The modules the page's rows say are off, each once, in the order they first appear. PURE. */
export function offModules(rows: ReadonlyArray<{ source: Source }>): string[] {
  const out: string[] = [];
  for (const r of rows) if (r.source.state === "off" && !out.includes(r.source.module)) out.push(r.source.module);
  return out;
}

export default function NowView({ token, onOpenView }: { token: string; onOpenView?: (view: string, params?: Readonly<Record<string, string>>) => void }) {
  const words = useStoreWords();
  const reads = useStoreReads(token);
  const powers = useVillagePowers(token);
  const picture = storePicture(reads);
  const tokenName = (slug: string) => (reads.tokens.phase === "ready" ? reads.tokens.body.tokens?.find((t) => t.slug === slug)?.name : undefined) ?? slug;
  const more = morePicture(useMoreReads(token), tokenName);
  const powerRows: PowerRowLike[] = powers.phase === "ready" ? powers.body.powers ?? [] : [];
  // A module that is off is said once, with its door, above the panels; each row it closes says the short line.
  const off = offModules([...picture.holds, ...picture.owes, ...picture.promised, ...more.holds, ...more.owes, ...more.promised]);
  return (
    <div className="space-y-6" data-store-view="now">
      <header className="space-y-2">
        <h2 className={H2}>{words.heading}</h2>
        <p className={LEDE}>{words.lede}</p>
      </header>
      {off.map((m) => <ModuleOff key={m} module={m} />)}
      <Panel title={words.holds} note={words.apart} id="holds">
        {picture.holds.map((r) => <RowBlock key={r.key} row={r} words={words} powers={powerRows} />)}
        {more.holds.map((r) => <MoreBlock key={r.key} row={r} words={words} powers={powerRows} />)}
        <div className="store-figure space-y-1" data-store-row="bank">
          <p className={EYEBROW}>{words.bank}</p>
          <p className="text-sm text-foreground">{words.bankLine}</p>
        </div>
      </Panel>
      <div className="store-pair">
        <Panel title={words.owes} id="owes">
          {picture.owes.map((r) => <RowBlock key={r.key} row={r} words={words} powers={powerRows} />)}
          {more.owes.map((r) => <MoreBlock key={`${r.key}:${r.read}`} row={r} words={words} powers={powerRows} />)}
        </Panel>
        <Panel title={words.promised} id="promised">
          {picture.promised.map((r) => <RowBlock key={r.key} row={r} words={words} powers={powerRows} />)}
          {more.promised.map((r) => <MoreBlock key={r.key} row={r} words={words} powers={powerRows} />)}
          {onOpenView && reads.moon.phase === "ready" ? <Roads rows={reads.moon.body.rows ?? []} words={words} open={(id) => onOpenView("pay", { id })} /> : null}
        </Panel>
      </div>
      <Verdict picture={picture} words={words} />
    </div>
  );
}

function Panel({ title, note, id, children }: { title: string; note?: string; id: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`store-${id}`} className={`${CARD} space-y-3`} data-store-panel={id}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 id={`store-${id}`} className="font-display text-xl text-card-foreground">{title}</h3>
        {note ? <p className={HINT}>{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

function label(row: Row, words: StoreWords): string {
  switch (row.key) {
    case "tokens":
      return "";
    case "moon-cash":
      return words.moonCash;
    case "cash-owed":
      return words.cashOwed;
    case "invoices-waiting":
      return words.invoicesWaiting;
    case "token-lines":
      return words.tokenLines;
  }
}

/** A row's source line: when it was read, or why it cannot be shown. Never a zero in its place. */
function SourceLine({ row, words, powers }: { row: Pick<Row, "source"> & { read: Row["read"] | MoreRow["read"] }; words: StoreWords; powers: readonly PowerRowLike[] }) {
  const s: Source = row.source;
  if (s.state === "read") return <p className={HINT}>{words.readFrom(row.read, s.at)}</p>;
  if (s.state === "loading") return <p className={HINT} role="status">{words.loading}</p>;
  if (s.state === "off") return <ModuleOffLine module={s.module} />;
  if (s.state === "unknown") return <p className="text-sm text-destructive">{words.unknown(row.read, s.message)}</p>;
  if (s.power === null) {
    // An admin read answers a bare code; the cash budget answers its own sentence (members only), which is said.
    const own = s.message && !/^[a-z_]+$/.test(s.message) ? s.message : null;
    return <p className={HINT} data-store-refused="admin">{own ? words.refusedServer(own) : words.refusedAdmin(row.read)}</p>;
  }
  const p = powers.find((x) => x.capability === s.power);
  const holders = p ? (p.heldBy ? p.heldBy.people.map((n) => `${p.heldBy!.roleName} (${n})`) : p.heldToday) : [];
  return <p className={HINT} data-store-refused={s.power}>{words.refusedPower(p?.title ?? s.power, holders.join(", "))}</p>;
}

function RowBlock({ row, words, powers }: { row: Row; words: StoreWords; powers: readonly PowerRowLike[] }) {
  const title = label(row, words);
  const readable = row.source.state === "read";
  if (row.key === "tokens") {
    // One figure per token: what members hold, and what its faucets issued to date.
    return (
      <div className="store-figure space-y-2" data-store-row="tokens">
        {readable && row.figures.length === 0 ? <p className="text-sm text-foreground">{words.noTokenLines}</p> : null}
        <div className="grid gap-3 md:grid-cols-2">
          {row.figures.map((f) => (
            <div key={f.key} className="space-y-1" data-store-figure={f.key}>
              <p className={EYEBROW}>{f.amounts[0]?.kind === "token" ? words.heldBy(f.amounts[0].name) : ""}</p>
              <Amounts figure={f} words={words} />
              {typeof f.issued === "number" && f.amounts[0]?.kind === "token" ? <p className={HINT}>{words.issued(words.amount({ ...f.amounts[0], amount: f.issued }))}</p> : null}
            </div>
          ))}
        </div>
        <SourceLine row={row} words={words} powers={powers} />
      </div>
    );
  }
  const f = row.figures[0];
  return (
    <div className="store-figure space-y-1" data-store-row={row.key}>
      <p className={EYEBROW}>{title}</p>
      {readable ? (
        row.key === "moon-cash" ? (
          row.figures.length ? (
            <dl className="grid gap-1">
              {row.figures.filter((g) => g.key !== "overPlanMinor").map((g) => {
                const over = g.key === "leftMinor" ? row.figures.find((x) => x.key === "overPlanMinor") : undefined;
                return (
                  <div key={g.key} className="flex flex-wrap items-end gap-2" data-store-figure={g.key}>
                    <dt className="text-sm text-muted-foreground">{g.key === "plannedMinor" ? words.planned : g.key === "committedMinor" ? words.committed : words.left}</dt>
                    <dd className="font-semibold text-foreground">{g.amounts.map(words.amount).join(", ")}</dd>
                    {over ? <dd className="text-sm text-destructive" data-store-figure="overPlanMinor">{words.overPlan(over.amounts.map(words.amount).join(", "))}</dd> : null}
                  </div>
                );
              })}
            </dl>
          ) : (
            <p className="text-sm text-foreground">{words.noBudgetFigure}</p>
          )
        ) : row.key === "token-lines" ? (
          row.figures.length ? (
            <>
              {row.figures.map((g) => <Amounts key={g.key} figure={g} words={words} />)}
              {row.figures.some((g) => g.issuesAtLaunch) ? <p className={HINT}>{words.issuesAtLaunch}</p> : null}
            </>
          ) : (
            <p className="text-sm text-foreground">{words.noTokenLines}</p>
          )
        ) : f ? (
          <>
            {f.amounts.length ? <Amounts figure={f} words={words} /> : <p className="text-sm text-foreground">{row.key === "cash-owed" ? words.nothingOwed : words.noInvoices}</p>}
            {row.key === "cash-owed" && f.count ? (
              <p className={HINT}>
                {words.lines(f.count)}, {f.ofWhichInvoices?.length ? words.ofWhich(f.ofWhichInvoices.map(words.amount).join(", ")) : words.ofWhichNone}.
              </p>
            ) : null}
            {row.key === "invoices-waiting" && f.count ? <p className={HINT}>{words.invoices(f.count)}</p> : null}
          </>
        ) : null
      ) : null}
      <SourceLine row={row} words={words} powers={powers} />
    </div>
  );
}

function Amounts({ figure, words }: { figure: Figure; words: StoreWords }) {
  return (
    <p className="store-amount font-semibold text-foreground" data-store-amounts={figure.key}>
      {figure.amounts.map((a, i) => (
        <span key={i} className="block">{words.amount(a)}</span>
      ))}
    </p>
  );
}

function Verdict({ picture, words }: { picture: Picture; words: StoreWords }) {
  if (picture.sumsToZero === null) return null;
  return <p className={picture.sumsToZero ? HINT : "text-sm text-destructive"} data-store-verdict={picture.sumsToZero ? "zero" : "problem"}>{picture.sumsToZero ? words.sumsToZero : words.notZero}</p>;
}

const MORE_TITLE: Record<MoreRow["key"], (w: StoreWords) => string> = {
  "circle-budgets": (w) => w.circleBudgets,
  "role-accounts": (w) => w.roleAccounts,
  "postings-owed": (w) => w.postingsOwed,
  redemptions: (w) => w.redemptionsWaiting,
  departures: (w) => w.departing,
  "next-settlement": (w) => w.nextSettlement,
  grants: (w) => w.grantsWaiting,
};

/** One more row of the picture: its figures, each in its own unit, then where and when it was read. */
function MoreBlock({ row, words, powers }: { row: MoreRow; words: StoreWords; powers: readonly PowerRowLike[] }) {
  const readable = row.source.state === "read";
  // The role accounts' redemptions sit under the members' heading, as one row of the design.
  const title = row.read === "orgRedemptions" ? null : MORE_TITLE[row.key](words);
  const empty: Record<MoreRow["key"], string> = {
    "circle-budgets": words.noCircleBudgets,
    "role-accounts": words.noRoleAccounts,
    "postings-owed": words.noPostings,
    redemptions: words.noneWaiting,
    departures: words.noDepartures,
    "next-settlement": words.nothingReleased,
    grants: words.noGrants,
  };
  const figs = row.figures.filter((f) => f.amounts.length > 0 || f.label);
  return (
    <div className={title ? "store-figure space-y-1" : "space-y-1"} data-store-row={`${row.key}:${row.read}`}>
      {title ? <p className={EYEBROW}>{title}</p> : null}
      {readable ? (
        figs.length === 0 ? (
          <p className="text-sm text-foreground">{row.read === "orgRedemptions" ? words.accountsNone : empty[row.key]}</p>
        ) : (
          <>
            {figs.map((f) =>
              f.label ? (
                <div key={f.key} className="flex flex-wrap items-end gap-2" data-store-figure={f.key}>
                  <span className="text-sm text-muted-foreground">{row.key === "departures" ? words.departureState(f.label, f.detail ?? "") : f.label}</span>
                  {f.amounts.length ? <span className="font-semibold text-foreground">{f.amounts.map(words.amount).join(", ")}</span> : row.key === "role-accounts" ? <span className="text-sm text-foreground">{words.empty}</span> : null}
                  {row.key === "circle-budgets" ? <span className={HINT}>{f.detail === "balance" ? words.budgetBalance : words.budgetCap}</span> : null}
                </div>
              ) : (
                <Amounts key={f.key} figure={f} words={words} />
              ),
            )}
            {row.key === "postings-owed" && figs[0]?.count ? <p className={HINT}>{words.postings(figs[0].count)}</p> : null}
            {row.key === "redemptions" && row.read === "redemptions" ? <p className={HINT}>{words.members(row.figures[0]?.count ?? 0)}</p> : null}
            {row.key === "redemptions" && row.read === "orgRedemptions" && row.figures[0]?.count ? <p className={HINT}>{words.accountsWaiting(row.figures[0].count)}</p> : null}
            {row.key === "grants" && figs[0]?.count ? <p className={HINT}>{words.grants(figs[0].count)}</p> : null}
          </>
        )
      ) : null}
      {row.key === "departures" && readable && figs.length ? <p className={HINT}>{words.departingBalances}</p> : null}
      <SourceLine row={row} words={words} powers={powers} />
    </div>
  );
}

/** A door to each recap's pay road that has a move left (the hidden Pay view). */
function Roads({ rows, words, open }: { rows: NonNullable<import("./picture").MoonQueueRead["rows"]>; words: StoreWords; open: (id: string) => void }) {
  const live = rows.filter((r) => r.invoice?.status !== "paid");
  if (live.length === 0) return null;
  return (
    <div className="store-figure space-y-2" data-store-row="roads">
      <p className={EYEBROW}>{words.roads}</p>
      {live.map((r) => (
        <button key={r.recapId} type="button" className={BTN_SECONDARY} onClick={() => open(r.recapId)} data-store-road={r.recapId}>
          {words.openRoad(r.name ?? r.recapId)}
        </button>
      ))}
    </div>
  );
}
