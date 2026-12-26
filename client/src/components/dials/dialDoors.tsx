/**
 * WHERE A DIAL IS CHANGED, and THE DOOR A REFUSED SAVE OPENS (the Admin Garden overseer's Greenhouse design, D2 and
 * D5, 28 Nov 2026). Two small answers the dial editors share, the Greenhouse's list (greenhouse/DialsView.tsx) and a module's card
 * (ModuleSettingsSection.tsx).
 *
 * `dialHomeOf` is the client's copy of `dialHome` in shared/adminActs/derived.ts, read from what
 * `GET /api/admin/variables` already sends (each dial's owning modules, and each module's name and whether it is
 * core), so the page imports no registry. A module's dial is set on its card; a core module's card draws no
 * settings, so a dial only core modules own is changed by a proposal on How we work together. The registry's own
 * rule and this one are held to the same answers by their tests.
 *
 * `ProposeInstead` is the door. The dial write answers a dial the village now decides with `proposeInstead: true`
 * (server/lib/dialWrite.ts: a floor the village sets, the quorum fallback, a dial closed at launch) and a sentence
 * that says "propose" or "raise it as a proposal". The sentence is shown as the server wrote it, and under it the
 * link to where a proposal for that dial is written.
 *
 * Lives outside components/admin because ModuleSettingsSection.tsx, which rides a module page (scripts/admin-on-member.json),
 * imports it; it is small, draws no icon and reads nothing a member could not. Only admin editors render it.
 */
import { Trans } from "@lingui/react/macro";
import { dialLink } from "@shared/comms/memberView";
import { moduleCardHref, settingFragment } from "@shared/moduleSetupLink";

/** One module holding settings, as `moduleSettings` in `GET /api/admin/variables` names it. */
export interface DialModule {
  id: string;
  name: string;
  core?: boolean;
}

/** Where a dial a module owns is changed: on a card, or by a proposal. */
export type DialHome = { kind: "card"; href: string; moduleName: string } | { kind: "proposal"; href: string };

/** Where this dial is changed, or null when no module owns it (Game Mechanics draws it). */
export function dialHomeOf(key: string, owners: readonly string[] | undefined, modules: readonly DialModule[]): DialHome | null {
  if (!owners || owners.length === 0) return null;
  const byId = new Map(modules.map((m) => [m.id, m]));
  const card = owners.find((id) => byId.has(id) && !byId.get(id)!.core);
  if (card) return { kind: "card", href: `${moduleCardHref(card)}${settingFragment(key)}`, moduleName: byId.get(card)!.name };
  return { kind: "proposal", href: dialLink(key) };
}

/** Whether the dial write answered "the village decides this now": its body carries `proposeInstead: true`. */
export function proposesInstead(body: unknown): boolean {
  return !!body && typeof body === "object" && (body as { proposeInstead?: unknown }).proposeInstead === true;
}

/** The server's refusal, verbatim, and the way to propose the change. */
export function ProposeInstead({ dialKey, sentence }: { dialKey: string; sentence: string }) {
  return (
    <p className="mt-3 rounded-lg border border-notice/40 bg-amber-light px-3 py-2 text-xs text-foreground" role="status" data-propose-instead={dialKey}>
      {sentence}{" "}
      <a href={dialLink(dialKey)} className="font-medium text-teal-deep underline">
        <Trans context="dial editor: the door a refused save opens, to write a proposal for that dial">Propose the change to the village</Trans>
      </a>
    </p>
  );
}
