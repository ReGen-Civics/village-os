/**
 * Who is told what about the list of what people gave before the Game began, and the one call that
 * sends and tells. Run by the launch closer and by a job; every part is safe to repeat: the ledger by
 * its occurrence keys, the notices because only what settled in the last day is ever spoken of (the
 * sweep that clears read notices also clears the key that would stop a repeat).
 */
import type { NotifyInput } from "./notify";
import {
  dropDepartedLines,
  RECENT_SECONDS,
  sendLaunchContributions,
  summaryOf,
  type Deps,
  type SentLine,
} from "./launchContributions";
import { departedRecipient } from "./departed";
import { leftTheVillage } from "./formerMember";
import { contributionRows } from "../repos/launchContributions";

export type TellDeps = Deps & { notify: (input: NotifyInput) => Promise<unknown> };

const foundersOf = async (deps: Pick<TellDeps, "members">): Promise<string[]> =>
  (await deps.members.all()).filter((m) => m.role === "founder").map((m) => String(m.id));

export async function sendAndTell(deps: TellDeps): Promise<string> {
  for (const gone of await dropDepartedLines(deps)) await tellLineFell(deps, gone.name);
  const sent = await sendLaunchContributions(deps);
  const now = Date.now() / 1000;
  for (const line of sent.lines) {
    if (line.state === "owed" || line.settledAt === null || now - line.settledAt >= RECENT_SECONDS) continue;
    try {
      const member = await deps.members.byId(line.userId);
      if (!member || departedRecipient(member) || (await leftTheVillage(deps.getPool(), member))) {
        if (line.state === "refused" && member && !departedRecipient(member)) {
          for (const f of await foundersOf(deps)) await tellFounder(deps, f, String(member.name ?? ""), line);
        }
        continue;
      }
      if (line.state === "posted") await tellMember(deps, line);
      else for (const f of await foundersOf(deps)) await tellFounder(deps, f, String(member.name ?? ""), line);
    } catch (e) {
      console.error(`[launch] the notice about line ${line.rowId} could not be written`, e);
    }
  }
  return `${sent.posted} sent, ${sent.refused} could not be sent`;
}

async function tellMember(deps: TellDeps, line: SentLine): Promise<void> {
  const { tokenName: token, reason } = line;
  const amount = String(line.amount);
  await deps.notify({
    userId: line.userId,
    type: "wallet",
    title: `You received ${amount} ${token}`,
    body: `For what you gave before the Game began: ${reason}`,
    link: "/wallet",
    dedupeKey: `launch-contribution:${line.rowId}`,
    words: { key: "wallet.launchContribution", params: { amount, token, reason } },
  });
}

async function tellFounder(deps: TellDeps, founderId: string, name: string, line: SentLine): Promise<void> {
  const { tokenName: token } = line;
  const amount = String(line.amount);
  const why = line.why ?? "the ledger refused it";
  await deps.notify({
    userId: founderId,
    type: "governance",
    title: `A contribution could not be sent to ${name}`,
    body: `${amount} ${token} stays unsent: ${why}. If it is still owed, send it with an ordinary mint request.`,
    link: "/journey-to-launch",
    // The person it is about, so an erasure can find this notice (server/repos/noticesNaming.ts).
    actorUserId: line.userId,
    dedupeKey: `launch-contribution-held:${line.rowId}:${founderId}`,
    words: { key: "governance.launchContributionHeld", params: { name, amount, token, why } },
  });
}

/** A line fell away before the vote carried. `name` is empty when the person was erased. */
export async function tellLineFell(deps: TellDeps, name: string): Promise<void> {
  const everyone = await deps.members.all();
  const summary = await summaryOf(deps.getPool(), await contributionRows(deps.getPool()), everyone);
  const totals = summary.totals.map((t) => `${t.amount} ${t.tokenName}`).join(", ") || "nothing";
  const stamp = Date.now();
  for (const f of await foundersOf(deps)) {
    if (name) {
      await deps.notify({
        userId: f,
        type: "governance",
        title: `${name} left, and their contribution line fell away`,
        body: `The list now holds: ${totals}.`,
        link: "/journey-to-launch",
        dedupeKey: `launch-contribution-fell:${stamp}:${f}`,
        words: { key: "governance.contributionLineFellNamed", params: { name, totals } },
      });
    } else {
      await deps.notify({
        userId: f,
        type: "governance",
        title: "A contribution line fell away with an erased account",
        body: `The list now holds: ${totals}.`,
        link: "/journey-to-launch",
        dedupeKey: `launch-contribution-fell:${stamp}:${f}`,
        words: { key: "governance.contributionLineFell", params: { totals } },
      });
    }
  }
}
