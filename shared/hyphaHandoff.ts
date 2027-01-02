/**
 * HAND THIS TO YOUR CLAUDE: the exact words a steward gives an assistant that is
 * connected to Hypha as them, so a draft is written on Hypha without anybody
 * typing fifty addresses.
 *
 * The tool and field names are Hypha's own, read from the tools its connector
 * offers and the forms behind them (`hypha_create_proposal_draft`). A draft is
 * seen by nobody else and submits nothing: the steward opens it on Hypha, reads
 * it and publishes it, and the village's own check still reads the proposal
 * before anybody votes.
 */
import { MAX_BATCH_LINES } from "./hyphaBridge";
import { HYPHA_TEXT_MAX, HYPHA_TITLE_MAX } from "./hyphaDecisions";

interface Said { title: string; text: string }
export type HandOff = Said & (
  | { kind: "airdrop"; token: string; lines: ReadonlyArray<{ address: string; amount: string }> }
  | { kind: "issue-new-token"; name: string; symbol: string; maxSupply: number; minters?: readonly string[] }
  | { kind: "token-burning"; token: string; burns: ReadonlyArray<{ address: string; amount: string; type?: "member" | "space" }> }
  | { kind: "collective-agreement" }
);

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const AMOUNT = /^\d+(\.\d+)?$/;
const pays = (l: { address: string; amount: string }): boolean => ADDRESS.test(l.address) && AMOUNT.test(l.amount) && Number(l.amount) > 0;

/** The fields of Hypha's own form for this kind, or null when Hypha would refuse them. */
export function handoffFields(h: HandOff): Record<string, unknown> | null {
  const title = h.title.trim();
  const description = h.text.trim();
  // Cutting a text could cut the line that ties it to the village's record, so nothing is cut here.
  if (!title || title.length > HYPHA_TITLE_MAX || !description || description.length > HYPHA_TEXT_MAX) return null;
  const said = { title, description };
  switch (h.kind) {
    case "airdrop":
      if (!ADDRESS.test(h.token) || h.lines.length < 1 || h.lines.length > MAX_BATCH_LINES || !h.lines.every(pays)) return null;
      return { ...said, airdrop: { method: "mint", token: h.token, recipients: h.lines.map((l) => ({ recipient: l.address, amount: l.amount })) } };
    case "issue-new-token":
      if (h.name.trim().length < 2 || !/^[A-Z]{2,10}$/.test(h.symbol) || !Number.isSafeInteger(h.maxSupply) || h.maxSupply <= 0 || !(h.minters ?? []).every((m) => ADDRESS.test(m))) return null;
      return {
        ...said,
        name: h.name.trim(),
        symbol: h.symbol,
        type: "community_currency",
        enableLimitedSupply: true,
        maxSupply: h.maxSupply,
        maxSupplyType: { label: "Updatable Over Time", value: "updatable" },
        // Every switch the bridge needs, said out loud: Hypha's form starts with auto-minting on.
        enableProposalAutoMinting: false,
        transferable: true,
        enableAdvancedTransferControls: false,
        // Only a voice token decays. The form asks for the two numbers on every kind, and these are the ones it starts with.
        decaySettings: { decayInterval: 2592000, decayPercentage: 1 },
        isVotingToken: false,
        enableTokenPrice: false,
        enableMutualCredit: false,
        authorizedMinters: [...(h.minters ?? [])],
      };
    case "token-burning":
      if (!ADDRESS.test(h.token) || h.burns.length < 1 || !h.burns.every(pays)) return null;
      return { ...said, tokenBurning: { token: h.token, burns: h.burns.map((b) => ({ type: b.type ?? "member", address: b.address, amount: b.amount, allBalance: false })) } };
    case "collective-agreement":
      return said;
  }
}

const COUNT: Partial<Record<HandOff["kind"], (h: any) => string>> = {
  airdrop: (h) => `${h.lines.length} recipient${h.lines.length === 1 ? "" : "s"}`,
  "token-burning": (h) => `${h.burns.length} burn target${h.burns.length === 1 ? "" : "s"}`,
};

/** The whole instruction, or null when there is nothing Hypha would take. */
export function handoffText(h: HandOff, spaceSlug: string | null): string | null {
  const fields = handoffFields(h);
  if (!fields) return null;
  const count = COUNT[h.kind]?.(h);
  const steps = [
    ...(spaceSlug ? [] : ["Call hypha_list_spaces with mine: true, ask me which one is our village's space, and put its slug in spaceSlug below."]),
    "Call hypha_create_proposal_draft once with exactly these values. Change no word, no address and no amount.",
    `Read the draft back with hypha_get_proposal_draft and tell me if anything in it differs${count ? `, and that it holds ${count}` : ""}.`,
    `Give me the url of the draft, and what its openIssues still ask for.${h.kind === "issue-new-token" ? " Hypha will ask for a token icon, which I add there." : ""}`,
  ];
  return [
    "Write one proposal draft on Hypha for me, with the Hypha connector. Submit nothing and vote on nothing: I read the draft on Hypha and publish it myself.",
    "",
    ...steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    JSON.stringify({ spaceSlug: spaceSlug ?? "", proposalType: h.kind, fields }, null, 2),
    "",
    `If Hypha refuses a field, read hypha_list_proposal_types for ${h.kind} and tell me what it says. Do not guess a value. If you have no Hypha tools, say so.`,
  ].join("\n");
}
