/**
 * Who is told what about the list of what people gave before the Game began, and the one call that
 * sends and tells. Run by the launch closer and by a job; every part is safe to repeat: the ledger by
 * its occurrence keys, the notices because only what settled in the last day is ever spoken of (the
 * sweep that clears read notices also clears the key that would stop a repeat).
 */
import { roadStonePath } from "../../shared/roadStones";
import type { NotifyInput } from "./notify";
import {
  dropDepartedLines,
  RECENT_SECONDS,
  sendLaunchContributions,
  type Deps,
  type Fallen,
  type SentLine,
} from "./launchContributions";
import { departedRecipient } from "./departed";
import { leftTheVillage } from "./formerMember";

export type TellDeps = Deps & { notify: (input: NotifyInput) => Promise<unknown> };

/** The list itself, on its stone. With the garden switched off this address goes on to the old launch page. */
const THE_LIST = roadStonePath("honour");

const foundersOf = async (deps: Pick<TellDeps, "members">): Promise<string[]> =>
  (await deps.members.all()).filter((m) => m.role === "founder").map((m) => String(m.id));

export async function sendAndTell(deps: TellDeps): Promise<string> {
  for (const gone of await dropDepartedLines(deps)) await tellLineFell(deps, gone);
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
  // Once, when nothing is owed any more: how many went and how many could not. Counts only, and only while the run is fresh.
  const fresh = sent.lines.some((l) => l.settledAt !== null && now - l.settledAt < RECENT_SECONDS);
  if (sent.ballotId && sent.waiting === 0 && fresh) {
    const done = String(sent.lines.filter((l) => l.state === "posted").length);
    const not = String(sent.lines.filter((l) => l.state === "refused").length);
    for (const f of await foundersOf(deps)) {
      await deps.notify({
        userId: f,
        type: "governance",
        title: "The list of what people gave before is done",
        body: `Lines sent: ${done}. Lines that could not be sent: ${not}.`,
        link: THE_LIST,
        dedupeKey: `launch-contribution-done:${sent.ballotId}:${f}`,
        words: { key: "governance.launchContributionsDone", params: { done, not } },
      });
    }
  }
  // A line that stays owed has to reach somebody: the job fails while any is left, so the admins are told and the
  // failures report carries it. No name and no amount in it.
  if (sent.unstamped) throw new Error(`${sent.unstamped} line(s) of the launch list were not stamped by the vote that carried, so they are not sent`);
  if (sent.waiting > 0) throw new Error(`${sent.waiting} line(s) of the launch list have not been sent yet and are tried again`);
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
    // The ledger on their profile, which every village has: the Exchange's wallet may be closed.
    link: "/profile#ledger",
    dedupeKey: `launch-contribution:${line.rowId}`,
    words: { key: "wallet.launchContribution", params: { amount, token, reason } },
  });
}

/** No amount and no reason in either notice to the founders: it leaves by email, and Sent mail is open to an admin. */
async function tellFounder(deps: TellDeps, founderId: string, name: string, line: SentLine): Promise<void> {
  await deps.notify({
    userId: founderId,
    type: "governance",
    title: `A contribution could not be sent to ${name}`,
    body: "The list says which line and why. A steward or the Treasury role can send it with a mint request.",
    link: THE_LIST,
    // The person it is about, so an erasure can find this notice (server/repos/noticesNaming.ts).
    actorUserId: line.userId,
    dedupeKey: `launch-contribution-held:${line.rowId}:${founderId}`,
    words: { key: "governance.launchContributionHeld", params: { name } },
  });
}

/** A person's lines fell away before the vote carried. Once for each leaving: somebody let in and listed again can leave again. */
export async function tellLineFell(deps: TellDeps, gone: Fallen): Promise<void> {
  const { name } = gone;
  for (const f of await foundersOf(deps)) {
    const dedupeKey = `launch-contribution-fell:${gone.userId}:${gone.lineId}:${f}`;
    const body = "Open the list on the road to see what it holds now.";
    if (name) {
      await deps.notify({
        userId: f,
        type: "governance",
        title: `${name} left, and their contribution line fell away`,
        body,
        link: THE_LIST,
        actorUserId: gone.userId,
        dedupeKey,
        words: { key: "governance.contributionLineFellNamed", params: { name } },
      });
    } else {
      await deps.notify({
        userId: f,
        type: "governance",
        title: "A contribution line fell away with an erased account",
        body,
        link: THE_LIST,
        dedupeKey,
        words: { key: "governance.contributionLineFell", params: {} },
      });
    }
  }
}
