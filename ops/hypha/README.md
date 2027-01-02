# VillageBridge: automatic delivery to Hypha

**This contract has had no outside review.** We wrote it and tested it hard, and nobody independent has
audited it. A village that uses it is trusting this repository's authors and its own stewards. Ask
somebody you trust to read all of `VillageBridge.sol` first, and start with a cap you could lose.

It ships off. Without it a steward publishes each list of moves on Hypha and the stewards vote. With
it, the village's server makes each move a member asked for through this contract, one at a time.

## What it can and cannot do

Hypha lets a space give an address the right to make its token. That right is wide: no cap, no
record of what was already made, and power over other people's balances. This contract takes the
right and uses a small part of it.

| who | may |
|---|---|
| the village's key (the operator) | make a numbered move, once for each number, under the cap. Write a moon's seal, once for each moon |
| any one steward | pause it at once, and burn tokens somebody sent to the contract itself |
| `threshold` stewards, each in their own transaction | start it again, change the cap, the operator, the stewards or the threshold |
| the space, by a vote on Hypha | end all of it, by taking the minting right away |
| anybody else, its deployer included | nothing |

- **The cap holds for any stretch of time as long as the period, wherever it starts.** Making the whole
  cap as one period ends and again as the next begins is refused. An amount is free again after at
  most a period and a quarter. A cap of zero makes nothing.
- It has no owner, cannot be upgraded, takes no ether and cannot call an address of anybody's choosing.
  It never burns anybody else's tokens.
- An approval belongs to one round. Every change starts a new one, so an old approval never counts
  toward a later change.

**If the village's key is stolen**, the thief can make up to the cap, to any address, and as much again
in every period after, until a steward pauses it. The village's own reader sees a move it never listed and
stops the token both ways, within minutes of Base settling the block. Automatic delivery switches itself
off for every token when the key has sent more than the village wrote down. The thief can also write a
wrong seal for a moon that has none yet, and use up move numbers, which makes real moves wait for a vote.

**If the village's database is put back to an earlier copy**, the chain knows of moves the books have
forgotten. The server sees that by the key's own count and by what the contract made, signs nothing, and
switches every token off. Each token is switched on again once it has read those blocks itself. Steps: `docs/FORK_RUNBOOK.md`, "Automatic delivery to Hypha".

**If a steward's key is lost**, the others replace it, as long as enough are left to reach the
threshold. Two of three survives one lost key. Two of two does not: nothing can be changed again, and
the space has to take the minting right away and start with a new contract.

**The token itself stays Hypha's software**, and Hypha can update it. This contract only limits what is made through it.

## Putting it to work

1. In the Hypha module, Automatic delivery, press **Make a key**. Copy its address. Nobody sees the key.
2. The stewards each give the engineer an address on Base that only they control, and agree on the
   threshold, the cap and the period. Hypha accounts are smart wallets; use an address each steward can
   send a transaction from.
3. The engineer deploys it with their own key, which has no power over it afterwards. It cannot be one of
   the stewards' addresses, and the script refuses it if it is:

   ```
   DEPLOYER_KEY=0x... BASE_RPC_URL=https://... node scripts/hypha-deploy-bridge.mjs \
     --token 0x... --operator 0x... --stewards 0x...,0x...,0x... \
     --threshold 2 --cap 500 --period-hours 168
   ```

   It checks everything and sends nothing until `--yes` is added.
4. Once Base has settled it (about twenty minutes), put the contract's address and its transaction in
   the module. The server refuses it unless the code AND the bytes that deployed it are the ones here,
   it is for that token, and it takes its moves from the village's key. Compare the stewards it lists
   with the people you chose.
5. On Hypha, the space votes to add the contract under the token's **Authorized Minters**. Do this after
   step 4: the village stops a token when an address it does not know gets that right.
6. Send the key's address a little ether on Base. One move takes about 160,000 gas. When it holds too
   little, the admins are told the amount.
7. Type `no outside review` beside the token and allow it. Then set **Who makes members' moves on Hypha**
   to Automatic.

A move the contract will not take, such as one over the cap, stays with the person who asked until a steward
puts it on a list. The moves behind it go on.

To stop: set it back to People. What was already signed is followed to its end. When the village stops one
token, a signed move of it that is in no block yet is replaced by an empty transaction, so the other tokens
go on. In an emergency a
steward calls `pause()` on the contract, which needs nobody else and no server.

## Calls the stewards make

From a block explorer's **Write contract** page, or any wallet that can call a contract:

- `pause()`
- `approve(change, value, round)`: read `round()` first. `change` is 0 start again (value 0), 1 cap (in
  the token's smallest unit, so 500 tokens is 500 followed by 18 zeros), 2 operator, 3 add a steward,
  4 remove a steward, 5 threshold. An address goes in as its number.
- `withdrawApproval(change, value, round)`
- `burnReturned(amount)`: only what is at the contract's own address. Tokens burned there are gone,
  and nobody here gets them back by themselves.

## Compiling it again

`VillageBridge.json` holds the compiler version, the exact settings, the source's hash, the ABI and both
bytecodes. Compile `VillageBridge.sol` with that `solc` and those settings through its standard JSON input,
under the file name `VillageBridge.sol`, and the bytes must be the same. After any change to the source,
update the JSON and the three constants in `server/lib/hypha/operatorAbi.ts`;
`server/lib/hypha/operatorAbi.test.ts` fails until all of them agree. Villages that already use an older
contract then need a new one, because the server accepts only the code it ships with.

## How it was tested

On a private chain against hostile tokens, operators and stewards, and against Hypha's own published token
contract: replays, both sides of the period's edge, a token that lies, skims or calls back in, 300 random
moves checked against the cap rule, lost and rogue stewards, threshold changes, a stolen operator key.
Each rule was then broken in a copy to see a test fail for it. That is our own work on our own contract,
and it is no review.
