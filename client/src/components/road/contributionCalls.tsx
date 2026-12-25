/**
 * How the list of what people gave before the Game began is asked for, wherever it is drawn: one way to ask, the
 * refusals in the reader's language, and the two small pieces the founders' pages draw again and again.
 */
import type { ButtonHTMLAttributes } from "react";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { BTN_SECONDARY } from "@/components/journey/look";
import { gameFetch } from "@/lib/gameApi";

const FAMILY = "launch.contributions";
export const CHANGED = `${FAMILY}Changed`;

const shut = msg({ message: "The launch vote has this list now, so it cannot change.", context: "launch contributions panel" });
const changed = msg({ message: "Somebody else changed the list. Read it again before you save.", context: "launch contributions panel" });
const never = msg({ message: "This list cannot send that token. Choose one this village issues itself.", context: "launch contributions panel" });

/** By the end of the server's code (server/lib/launchContributions.ts). One with no words here is said in the server's own. */
const REFUSALS: Record<string, MessageDescriptor | undefined> = {
  Changed: changed,
  ListNotEmpty: changed,
  Locked: shut,
  Carried: shut,
  ThanksToken: never,
  ExampleToken: never,
  NotOurToken: never,
  UnknownToken: msg({ message: "There is no token by that name.", context: "launch contributions panel" }),
  EquityUnwritten: msg({ message: "Say what this token is a share of first: Admin, Tokens, the meaning beside it.", context: "launch contributions panel" }),
  AlreadyListed: msg({ message: "That person already has a line in this token. Change that line.", context: "launch contributions panel" }),
  Amount: msg({ message: "Give an amount above zero.", context: "launch contributions panel" }),
  AllGiven: msg({ message: "All of it has been given already, so there is nothing to send.", context: "launch contributions panel" }),
  Unreadable: msg({ message: "Write the amount with digits and at most two decimals, like 1250 or 1250,50.", context: "launch contributions panel" }),
  TooFine: msg({ message: "That amount is finer than this token goes.", context: "launch contributions panel" }),
  Reason: msg({ message: "Say why, in one line.", context: "launch contributions panel" }),
  ReasonLong: msg({ message: "That reason is too long.", context: "launch contributions panel" }),
  Kind: msg({ message: "Say cash or other.", context: "launch contributions panel" }),
  WhichKind: msg({ message: "This person has a cash line and another line in this token. Say which: cash or other.", context: "launch contributions panel" }),
  MarkDiffers: msg({ message: "This person already has a line in this token with the other mark. To change its mark, change the line on the page, or put both rows in the sheet.", context: "launch contributions panel" }),
  MemberLeft: msg({ message: "That person has left the village.", context: "launch contributions panel" }),
  NoSuchMember: msg({ message: "No member matches that name.", context: "launch contributions panel" }),
  SeveralMembers: msg({ message: "More than one member matches. Use their handle or email.", context: "launch contributions panel" }),
  TwiceInSheet: msg({ message: "This person and token appear twice in the sheet.", context: "launch contributions panel" }),
  SheetEmpty: msg({ message: "The sheet has no rows.", context: "launch contributions panel" }),
  SheetLong: msg({ message: "The sheet has too many rows.", context: "launch contributions panel" }),
  TooMany: msg({ message: "Too many changes at once. Try again in a few minutes.", context: "launch contributions panel" }),
  FoundersOnly: msg({ message: "Only a founder keeps this list.", context: "launch contributions panel" }),
};

/** The server's refusal in this page's language, or its own words. */
export function said(body: { code?: string; error?: string } | null | undefined): string {
  const known = REFUSALS[body?.code?.replace(FAMILY, "") ?? ""];
  return known ? i18n._(known) : (body?.error ?? i18n._(msg({ message: "That did not reach the village. Try again.", context: "launch contributions panel" })));
}

/** One request about the list. `path` is what follows its address. Never throws: a village out of reach is a refusal too, with no status. */
export async function send(method: string, path = "", body?: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  try {
    const res = await gameFetch(`/api/launch/contributions${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

/** A button: quiet unless `look` says otherwise. */
export const Act = ({ look = BTN_SECONDARY, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: string }) => <button type="button" className={look} {...rest} />;

/** What an act answered: a refusal is read out at once, a yes when the reader is ready for it. */
export const Say = ({ text, bad = false }: { text: string; bad?: boolean }) =>
  text ? <p role={bad ? "alert" : "status"} className={bad ? "m-0 text-sm text-destructive" : "m-0 text-sm font-semibold text-foreground"}>{text}</p> : null;
