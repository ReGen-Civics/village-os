/**
 * DECISIONS, on the Hypha module's setup page: where the village decides, which
 * changes wait for Hypha, and the records people carry there.
 *
 * Where decisions live is two ordinary settings, saved through the same door as
 * every other one, so what an admin may change and what only the village's vote
 * may change is the same here as anywhere.
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { MessageDescriptor } from "@lingui/core";
import type { AdminDecisions, ConfirmChoice, DecisionsHome, FoundProposal, HyphaRecordView, RecordState } from "@shared/hyphaDecisions";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, FIELD, HINT, LABEL, LINK, LINK_DOOR, NOTE, TILE } from "@/components/journey/look";
import { ask } from "@/components/hypha/bridgeApi";
import MicInput from "@/components/form/MicInput";
import { gameFetch } from "@/lib/gameApi";
import { KeptText } from "@/components/hypha/RecordedOnHypha";

const HOMES: ReadonlyArray<{ value: DecisionsHome; name: MessageDescriptor; means: MessageDescriptor }> = [
  {
    value: "village",
    name: msg({ message: "The village", context: "Hypha decisions, where decisions live" }),
    means: msg({ message: "Members vote here, as always.", context: "Hypha decisions, what a choice means" }),
  },
  {
    value: "both",
    name: msg({ message: "Both", context: "Hypha decisions, where decisions live" }),
    means: msg({ message: "Members vote here. Changes to the rules are recorded on Hypha too.", context: "Hypha decisions, what a choice means" }),
  },
  {
    value: "hypha",
    name: msg({ message: "Hypha", context: "Hypha decisions, where decisions live" }),
    means: msg({ message: "Your space on Hypha votes on most changes to the rules, and they come back here.", context: "Hypha decisions, what a choice means" }),
  },
];

const WAITS: ReadonlyArray<{ value: ConfirmChoice; name: MessageDescriptor }> = [
  { value: "structural", name: msg({ message: "The big ones", context: "Hypha decisions, which changes wait for Hypha" }) },
  { value: "all", name: msg({ message: "All of them", context: "Hypha decisions, which changes wait for Hypha" }) },
  { value: "none", name: msg({ message: "None", context: "Hypha decisions, which changes wait for Hypha" }) },
];

const STATE: Record<RecordState, MessageDescriptor> = {
  waiting: msg({ message: "Not in effect yet", context: "Hypha decisions, state of a record" }),
  prepared: msg({ message: "Ready to put on Hypha", context: "Hypha decisions, state of a record" }),
  bound: msg({ message: "Needs a second reader", context: "Hypha decisions, state of a record" }),
  matched: msg({ message: "On Hypha, being voted", context: "Hypha decisions, state of a record" }),
  confirmed: msg({ message: "Passed on Hypha", context: "Hypha decisions, state of a record" }),
  refused: msg({ message: "Did not pass on Hypha", context: "Hypha decisions, state of a record" }),
  dropped: msg({ message: "Stopped here", context: "Hypha decisions, state of a record" }),
};

const DONE: ReadonlySet<RecordState> = new Set<RecordState>(["confirmed", "refused", "dropped"]);

type Press = (key: string, request: () => Promise<Response>, landed: string) => Promise<any | null>;

function CopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useLingui();
  return (
    <button type="button" className={BTN_SECONDARY} onClick={() => {
      navigator.clipboard.writeText(text).then(
        () => toast.success(t({ message: "Copied", context: "Hypha decisions, toast after copying" })),
        () => toast.error(t({ message: "Copying was blocked. Select the words and copy them.", context: "Hypha decisions, when the browser will not copy" })),
      );
    }}>{label}</button>
  );
}

/** Name the proposal: look for it on the chain, or paste its number or address. */
function NameIt({ record, press, busy }: { record: HyphaRecordView; press: Press; busy: string }) {
  const { t, i18n } = useLingui();
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<FoundProposal[] | null>(null);
  const key = encodeURIComponent(record.id);
  const bind = (proposal: string) =>
    press(`bind:${record.id}`, () => gameFetch(`/api/admin/hypha/decisions/${key}/bind`, { method: "POST", body: JSON.stringify({ proposal }) }), t({ message: "Saved. Somebody else now reads it on Hypha", context: "Hypha decisions, toast after naming a proposal" }));

  return (
    <div className="space-y-3">
      <button type="button" disabled={busy === `find:${record.id}`} className={BTN_SECONDARY}
        onClick={async () => setFound((await press(`find:${record.id}`, () => gameFetch(`/api/admin/hypha/decisions/${key}/find`, { method: "POST" }), ""))?.found ?? null)}>
        <Trans context="Hypha decisions, button that looks for the proposal on the chain">Look for it on Hypha</Trans>
      </button>
      {found && (found.length === 0 ? (
        <p role="status" className={HINT}><Trans context="Hypha decisions, when no proposal was found">Nothing there fits yet. A new one takes about twenty minutes to settle.</Trans></p>
      ) : (
        <ul className="space-y-2">
          {found.map((p) => {
            const [id, when] = [p.id, i18n.date(new Date(p.openedAt), { dateStyle: "medium", timeStyle: "short" })];
            return (
              <li key={id} className="flex flex-wrap items-center gap-3 text-sm text-foreground">
                {t({ message: `Proposal ${id}, opened ${when}`, context: "Hypha decisions, a proposal found on the chain" })}
                <button type="button" disabled={busy === `bind:${record.id}`} className={BTN_SECONDARY} onClick={() => void bind(id)}>
                  <Trans context="Hypha decisions, button that picks a found proposal">This one</Trans>
                </button>
              </li>
            );
          })}
        </ul>
      ))}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void bind(typed); }}>
        <div className="min-w-0 flex-1">
          <label htmlFor={`name-${record.id}`} className={LABEL}><Trans context="Hypha decisions, label of the proposal field">Or its number or address</Trans></label>
          <MicInput id={`name-${record.id}`} value={typed} onChange={(e) => setTyped(e.target.value)} className={`${FIELD} mt-1`} />
        </div>
        <button type="submit" disabled={!typed.trim() || busy === `bind:${record.id}`} className={BTN_SECONDARY}>
          <Trans context="Hypha decisions, button that saves the proposal">Save</Trans>
        </button>
      </form>
    </div>
  );
}

function Record({ record: r, createUrl, press, busy }: { record: HyphaRecordView; createUrl: string | null; press: Press; busy: string }) {
  const { t, i18n } = useLingui();
  const answer = (matches: boolean) =>
    press(`match:${r.id}`, () => gameFetch(`/api/admin/hypha/decisions/${encodeURIComponent(r.id)}/match`, { method: "POST", body: JSON.stringify({ proposalId: r.proposalId, matches }) }),
      matches
        ? t({ message: "Noted. The vote on Hypha decides now", context: "Hypha decisions, toast after saying the words match" })
        : t({ message: "Let go. Name the right proposal", context: "Hypha decisions, toast after saying the words differ" }));
  const [who, id] = [r.boundBy ?? "", r.proposalId ?? ""];

  return (
    <li className={`${TILE} space-y-3`}>
      <div className="flex flex-wrap items-center gap-2">
        {r.path ? <a href={r.path} className={LINK}>{r.title}</a> : <span className="font-semibold text-foreground">{r.title}</span>}
        <span className={CHIP_SOFT} data-testid="record-state">{i18n._(STATE[r.state])}</span>
        {r.waits && !DONE.has(r.state) && <span className={CHIP_SOFT}><Trans context="Hypha decisions, mark on a change that is waiting">Waits for Hypha</Trans></span>}
      </div>
      {r.note && <p className={HINT}>{r.note}</p>}
      {id && r.proposalUrl && (
        <a href={r.proposalUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
          {t({ message: `Proposal ${id} on Hypha`, context: "Hypha decisions, link to the proposal" })}
        </a>
      )}

      {r.state !== "waiting" && r.state !== "dropped" && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-foreground"><Trans context="Hypha decisions, fold over the words">The words</Trans></summary>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-background p-3 font-sans text-sm text-foreground">{r.text}</pre>
        </details>
      )}
      {r.document && <KeptText document={r.document} digest={r.digest} />}

      {r.seen === "over" && !DONE.has(r.state) && (
        <p className={NOTE}><Trans context="Hypha decisions, when the time to vote on Hypha has passed and nothing came of it">Voting there is over, and Hypha settles nothing by itself. Somebody in your space opens the proposal and asks it to finish.</Trans></p>
      )}

      {(r.state === "prepared" || (!r.waits && (r.state === "refused" || r.seen === "over"))) && (
        <>
          <p className={NOTE}><Trans context="Hypha decisions, how to put a record on Hypha">Copy the title and the words into a new Collective Agreement on Hypha, and publish it. Change nothing. Anybody can read it there: the proposer's reason is in it, and no member is named.</Trans></p>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={r.title} label={t({ message: "Copy the title", context: "Hypha decisions, button" })} />
            <CopyButton text={r.text} label={t({ message: "Copy the words", context: "Hypha decisions, button" })} />
            {createUrl && (
              <a href={createUrl} target="_blank" rel="noopener noreferrer" className={BTN_PRIMARY}>
                <Trans context="Hypha decisions, link to Hypha's page for a new agreement">Write it on Hypha</Trans> <ExternalLink className="size-4" aria-hidden="true" />
              </a>
            )}
            <CopyButton text={r.assistant} label={t({ message: "Hand this to your Claude", context: "Hypha decisions, button that copies an instruction for an assistant connected to Hypha" })} />
          </div>
          <NameIt record={r} press={press} busy={busy} />
        </>
      )}

      {r.state === "bound" && (
        <>
          <p className={NOTE}>
            {r.mayMatch
              ? t({ message: "Open it on Hypha and compare it with the words above. The chain cannot read words, so a person does.", context: "Hypha decisions, what the second reader does" })
              : t({ message: `${who} named proposal ${id}. Somebody else reads it there and says whether the words match.`, context: "Hypha decisions, when the reader may not answer themselves" })}
          </p>
          {r.mayMatch && (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy === `match:${r.id}`} className={BTN_PRIMARY} onClick={() => void answer(true)}><Trans context="Hypha decisions, button">The words match</Trans></button>
              <button type="button" disabled={busy === `match:${r.id}`} className={BTN_SECONDARY} onClick={() => void answer(false)}><Trans context="Hypha decisions, button">They differ</Trans></button>
            </div>
          )}
          <details>
            <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-foreground"><Trans context="Hypha decisions, fold over naming another proposal">It is another proposal</Trans></summary>
            <NameIt record={r} press={press} busy={busy} />
          </details>
        </>
      )}
    </li>
  );
}

export default function DecisionsPart() {
  const { t, i18n } = useLingui();
  const [data, setData] = useState<AdminDecisions | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const got = await ask<AdminDecisions>(gameFetch("/api/admin/hypha/decisions"));
    if (got.ok && Array.isArray(got.body?.records)) setData(got.body);
    setFailed(!got.ok);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const press: Press = async (key, request, landed) => {
    setBusy(key);
    const got = await ask<any>(request());
    setBusy("");
    if (!got.ok) toast.error(got.reason);
    else if (landed) toast.success(landed);
    if (landed || !got.ok) await load();
    return got.ok ? got.body : null;
  };

  /** Saved one after the other, and stopped at the first refusal: until the last one lands, what was true before still is. */
  const save = async (dials: ReadonlyArray<readonly [string, string]>) => {
    setBusy("dials");
    for (const [key, value] of dials) {
      const got = await ask(gameFetch(`/api/admin/variables/${encodeURIComponent(key)}`, { method: "PUT", body: JSON.stringify({ value }) }));
      if (!got.ok) { toast.error(got.reason); break; }
    }
    setBusy("");
    await load();
  };
  const choose = (to: DecisionsHome) => {
    if (!data || to === data.home) return;
    if (to === "hypha") return void save([["governance.default_method", "hypha"]]);
    void save([["hypha.decisions_home", to], ...(data.home === "hypha" ? [["governance.default_method", "custom"] as const] : [])]);
  };

  if (!data) {
    if (!failed) return <p className={HINT}><Trans context="Hypha decisions, while it loads">Loading decisions…</Trans></p>;
    return (
      <p className={HINT}>
        <Trans context="Hypha decisions, when it would not load">Decisions didn't load.</Trans>{" "}
        <button type="button" onClick={() => void load()} className={LINK_DOOR}><Trans context="Hypha decisions, button">Try again</Trans></button>
      </p>
    );
  }

  const open = data.records.filter((r) => !DONE.has(r.state));
  const past = data.records.filter((r) => DONE.has(r.state));
  const missing = !data.spaceId || !data.createUrl;
  const shared = { createUrl: data.createUrl, press, busy };

  return (
    <div className="space-y-5">
      <fieldset disabled={busy === "dials"} className="space-y-2">
        <legend className={LABEL}><Trans context="Hypha decisions, the question">Where does the village decide on its rules?</Trans></legend>
        {HOMES.map((h) => (
          <label key={h.value} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border px-4 py-3">
            <input type="radio" name="hypha-decisions-home" checked={data.home === h.value} disabled={missing && h.value !== "village" && data.home !== h.value} onChange={() => choose(h.value)} className="mt-1 size-4 accent-notice" />
            <span>
              <span className="block font-medium text-foreground">{i18n._(h.name)}</span>
              <span className={HINT}>{i18n._(h.means)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className={`${NOTE} space-y-2`}>
        <p><Trans context="Hypha decisions, what a village gives up when its rules are voted on Hypha">What the village gives up with Hypha: the members of your space there decide, by that space's own unity and quorum. Members who are not in the space have no vote on those changes, and no steward here can stop what passes.</Trans></p>
        <p><Trans context="Hypha decisions, what stays here when rules are voted on Hypha">Constitutional changes are still voted here. Once the Game has started, moving to Hypha takes the village's own vote at the constitutional bar, and coming back takes less.</Trans></p>
      </div>
      {data.home === "hypha" && <p className={HINT}><Trans context="Hypha decisions, what coming back from Hypha does">Coming back here starts with this village's own unity and quorum. Choose another way to vote under Governance.</Trans></p>}
      {missing && <p className={NOTE}><Trans context="Hypha decisions, what has to be set first">First give this module your space's address and its number on Hypha.</Trans></p>}
      {!data.moduleOn && data.home === "both" && <p className={NOTE}><Trans context="Hypha decisions, while the module is off">The Hypha module is not open to members, so nothing new is recorded.</Trans></p>}

      {data.home === "both" && (
        <div>
          <label htmlFor="hypha-decisions-confirm" className={LABEL}><Trans context="Hypha decisions, label of the picker for which changes wait">Which changes wait until Hypha has passed them too?</Trans></label>
          <select id="hypha-decisions-confirm" value={data.confirm} disabled={busy === "dials"} onChange={(e) => void save([["hypha.decisions_confirm", e.target.value]])} className={`${FIELD} mt-1`}>
            {WAITS.map((w) => <option key={w.value} value={w.value}>{i18n._(w.name)}</option>)}
          </select>
          <p className={`${HINT} mt-1`}><Trans context="Hypha decisions, when the choice counts">It counts for votes that close from now on. While a change waits, a steward may stop it on the decision's own page, inside the limits of any veto, and so may another vote of the village.</Trans></p>
        </div>
      )}

      <p className={HINT}>
        <Trans context="Hypha decisions, what never goes to Hypha">Always decided here: starting the Game, handing a power over or back, how votes are counted, agreements, payments, and anything about a person.</Trans>
      </p>

      {(open.length > 0 || past.length > 0) && (
        <button type="button" disabled={busy === "run"} className={BTN_SECONDARY}
          onClick={() => void press("run", () => gameFetch("/api/admin/hypha/decisions/run", { method: "POST" }), t({ message: "Read Base and checked every record", context: "Hypha decisions, toast after a check" }))}>
          <Trans context="Hypha decisions, button that reads the chain now">Check now</Trans>
        </button>
      )}
      {open.length > 0 && <ul className="space-y-3">{open.map((r) => <Record key={r.id} record={r} {...shared} />)}</ul>}
      {past.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-medium text-foreground"><Trans context="Hypha decisions, fold over finished records">Finished</Trans></summary>
          <ul className="space-y-3">{past.map((r) => <Record key={r.id} record={r} {...shared} />)}</ul>
        </details>
      )}
    </div>
  );
}
