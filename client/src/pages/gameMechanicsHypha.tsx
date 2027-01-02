/**
 * THE WAY TO HYPHA on a proposal's card, in the order it works: it is taken there first, which writes the words, and only
 * then are the words handed over. A proposal published there before its words were written could never be tied to it.
 */
import { Copy } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { BTN_SECONDARY, HINT } from "@/components/journey/look";
import { ask } from "@/components/hypha/bridgeApi";

export interface Said { ok: boolean; text: string }

interface Card {
  id: string;
  status: string;
  /** Always voted here, by the routes' own rule (`votedHere` in server/lib/hypha/decisions.ts). */
  votedHere?: boolean;
}

/** Always voted here, in a village where nobody can vote here: the card says what opens the door, and offers no other. */
export const voteSwitchedOff = (p: Card, gov: { votesHere?: boolean } | null): boolean => p.status === "open" && !!p.votedHere && !!gov && !gov.votesHere;

/** What a page on Hypha is given: the record's own words, or the document with nobody named. */
interface Words { configured: boolean; url: string | null; title: string; recorded: boolean; markdown: string }

/** The full text. Where the change has a record on Hypha, it is what the code there is made from. */
export function FullText({ id, say }: { id: string; say: (said: Said) => void }) {
  const { t } = useLingui();
  const copy = async () => {
    const got = await ask<{ markdown: string; digest: string | null }>(fetch(`/api/game/mechanics/proposals/${id}/document`));
    if (!got.ok) return say({ ok: false, text: got.reason });
    try {
      await navigator.clipboard.writeText(got.body.markdown);
      say({
        ok: true,
        text: got.body.digest
          ? t({ message: "The full text is copied, with nobody named in it. The code on Hypha is the SHA-256 of exactly these words.", context: "GameMechanics, shown after the full text of a proposal is copied" })
          : t({ message: "The full text is copied, with nobody named in it.", context: "GameMechanics, shown after the full text of a proposal is copied" }),
      });
    } catch {
      say({ ok: false, text: t({ message: "Couldn't copy. Your browser blocked it.", context: "GameMechanics, shown when copying the words for Hypha fails" }) });
    }
  };
  return (
    <button type="button" onClick={() => void copy()} className={BTN_SECONDARY}>
      <Copy className="size-3.5" aria-hidden="true" /> <Trans context="GameMechanics, button that copies the whole text of a proposal">Copy the full text</Trans>
    </button>
  );
}

export function HyphaDoors({ proposal: p, signedIn, here, gov, take, say }: {
  proposal: Card;
  signedIn: boolean;
  /** It is voted here, so nothing leads to Hypha. */
  here: boolean;
  gov: { votesHere?: boolean } | null;
  take: () => void;
  say: (said: Said) => void;
}) {
  const { t } = useLingui();
  const words = async (): Promise<Words | null> => {
    const got = await ask<Words>(fetch(`/api/game/mechanics/proposals/${p.id}/handoff`));
    if (!got.ok) say({ ok: false, text: got.reason });
    return got.ok ? got.body : null;
  };
  const copy = async () => {
    const d = await words();
    if (!d) return;
    try {
      await navigator.clipboard.writeText(d.markdown);
      say({ ok: true, text: t({ message: `The words are copied. Paste them into the agreement on Hypha, change nothing, and give it exactly this title: ${d.title}`, context: "GameMechanics, shown after the words for Hypha are copied" }) });
    } catch {
      say({ ok: false, text: t({ message: "Couldn't copy. Your browser blocked it.", context: "GameMechanics, shown when copying the words for Hypha fails" }) });
    }
  };
  /** Copy always, then open Hypha when the village has one configured. */
  const go = async () => {
    const d = await words();
    if (!d) return;
    await navigator.clipboard.writeText(d.markdown).catch(() => {});
    if (!d.configured || !d.url) {
      return say({ ok: true, text: t({ message: "Document copied. This village has no Hypha configured yet. A founder sets it in Admin: the Greenhouse, Dials, under Hypha.", context: "GameMechanics, shown after copying when the village has no Hypha set up" }) });
    }
    window.open(d.url, "_blank", "noopener,noreferrer");
    say({
      ok: true,
      text: d.recorded
        ? t({ message: `Hypha opened and the words are on your clipboard. Change nothing, and give the agreement exactly this title: ${d.title}. Once it is published, a steward names it under Decisions on the Hypha page of Admin.`, context: "GameMechanics, shown after Hypha opens with the words of a record on the clipboard" })
        : t({ message: `Hypha opened and the words are on your clipboard. Give the agreement exactly this title: ${d.title}. Once it is published, paste its address back here with "Link the on-chain proposal".`, context: "GameMechanics, shown after Hypha opens with the words on the clipboard" }),
    });
  };

  if (voteSwitchedOff(p, gov)) {
    return (
      <p className={HINT}>
        <Trans context="GameMechanics, a change that is always voted here while voting here is switched off">This one is always voted here, and voting here is switched off. An admin switches on the Governance module, and then the village can vote on it.</Trans>
      </p>
    );
  }
  return (
    <>
      {signedIn && p.status === "open" && !here && (
        <button type="button" onClick={take} className={BTN_SECONDARY} title={t({ message: "Proposer only: sends it to Hypha for the binding vote, and writes the words to put there", context: "GameMechanics, title" })}>
          <Trans context="GameMechanics, button">Take it to Hypha</Trans>
        </button>
      )}
      {p.status === "to_hypha" && (
        <>
          <button type="button" onClick={() => void copy()} className={BTN_SECONDARY}>
            <Copy className="size-3.5" aria-hidden="true" /> <Trans context="GameMechanics, button">Copy for Hypha</Trans>
          </button>
          <button type="button" onClick={() => void go()} className={BTN_SECONDARY}>
            <Trans context="GameMechanics, button">Continue to Hypha ↗
          </Trans></button>
          <FullText id={p.id} say={say} />
        </>
      )}
    </>
  );
}
