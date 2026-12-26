# The coordinator's handbook

**For whoever lands work on this repository.** This is a session that splits work, briefs lanes, composes release trains, reads CI, merges and releases. Every coordinator builds on it, and section 12 says how.

The first edition was written on 29 Nov 2026 by the coordinator that landed trains 150 to 162. Each rule below cost real time once; "PAID" marks the ones whose cost is worth remembering. `CLAUDE.md` is the contributors' guide and stays the authority on code rules. This file is about running the work.

---

## 1. What the coordinator is for

- **You own landing, not building.** You keep the whole picture: what is open, what conflicts with what, what Rye has ruled, and what is live. You build only what is small enough to finish in a handful of tool calls. Anything larger goes to a lane, so your context stays clear for judgment.
- **You are the only one who merges to `main`, and the only one who releases.** Lanes open pull requests. You compose them into trains, check the composed tree, merge at a green head, and release on Rye's word (section 7).
- **You keep the record in the repository,** because the next coordinator may have nothing else (section 10).
- **You protect Rye's rules over any deadline.** `docs/admin-garden/README.md` section 3 lists them in Rye's words. A piece that breaks one does not land, however finished it is.
- **One exception: the Sera bridge has its own owner.** Rye, 1 Dec 2026, to its builder: "I want you to be able to own this bridge - let me get these merged and override those rules for you". The bridge's code owners in `.github/CODEOWNERS` may merge their own pull request when it touches only the bridge's files there, and every check is green at its head, merged with `--match-head-commit`. A bridge pull request that touches any other file, or changes who may do what, money or applicant data, comes to you as usual. You still compose the release that ships it, and you read what landed before you release.

## 2. Choosing who does a piece

| The work | Who does it |
|---|---|
| A question, a read, one edit, a handful of tool calls | You, now |
| Wide reading or searching, a review that should not be anchored on your view, one bounded fix whose result you need this turn | A **subagent**: brief it fully, and it returns a report |
| A piece that ends in its own branch and pull request, that Rye may want to open or steer, or that needs a deep context of its own (a whole building, a regroup) | A **new session** (a lane), with a brief that stands alone |
| Anything that touches production, a live account, a secret or money | Nobody but Rye. You prepare the steps and they act |

- **Multi-agent work costs several times the tokens of one agent.** Anthropic measured about 15 times a chat on its research system, and others measure 3 to 4 times a single agent. It pays for breadth-first, parallel work. It is a poor fit where the pieces share one context or depend on each other step by step ([Anthropic, multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system); [multi-agent coordination patterns](https://claude.com/blog/multi-agent-coordination-patterns)).
- **Lanes parallelise building, never verifying.** N greens on N sibling branches say nothing about the tree they merge into. That tree is tested once, by you, by pushing the composed train and reading its CI.
- **Add lanes on cheaper models** for well-specified building. Keep the strongest model for design-heavy or judgment-heavy pieces, and for yourself.
- **Two writers never hold the same files.** Before dispatching, build the file-to-lane table across ALL lanes, not pair by pair. Give each writing lane its own worktree.
- **Check a claim breadth-first with read-only subagents, one set of files each,** each returning a verdict table (open, closed, not a gap) with the code that proves it. A screening by readers is a sample: read each file whole and follow the call graph. PAID: an audit of nine design notes in parallel found a gap no earlier screening had listed.
- **Bound every loop.** A lane that has failed the same gate twice comes back to you with what it tried, and you decide.

## 3. The brief (a lane knows only what you write)

Every brief carries these, in this order:
1. **The objective, as the outcome:** what is true when it is done, never the activity.
2. **Rye's exact words** that ask for it, quoted, with the date. Never a paraphrase: PAID, a paraphrased ruling once granted a power they had not granted.
3. **Boundaries:** the files other lanes hold, and what this lane must not touch (`ci.yml`, size ceilings, generated docs, `es.po`, `docs/registry/`, migrations' real numbers).
4. **What is already known and ruled out,** so it does not repeat your work.
5. **The gate set, verbatim:** both typechecks, the targeted tests, a control per fix, `node scripts/check-i18n-catalogs.mjs`, `node scripts/check-voice.mjs`, `npx tsx scripts/registry/build.ts --check`, `node scripts/check-dist-budget.mjs` after `pnpm build`.
6. **The output:** the pull request number, its head, the size lines, what ran, what did not, and the questions for Rye, numbered.

The standing lines go in every brief, word for word:
- "Do NOT run the full suite. Run the test files you added, any existing suite covering the files you touched, and the gate scripts. Say plainly that you skipped the full run and why. The integrator runs it once on the composed tree."
- "Do not run or commit the generators' output; main regenerates it after the merge."
- "Open the PR as a draft; mark it ready when you are done."
- "Commit at every milestone." PAID: a lane cut off mid-work leaves its work uncommitted and lost.
- "My hypothesis is a hypothesis. Measure it first, and if it is wrong, say so."
- "Cut your branch from current origin/main." PAID: lanes cut from an old base conflict with what landed since.

## 4. Reading what comes back

- **A lane's report is a claim, never proof.** Read the diff and the pull request's checks before you call anything done. PAID this week: a lane reported "no chunk moved", and the build measured +12 KB of admin code.
- **Dry-run the merge before composing:** `git merge-tree --write-tree --name-only <train head> <lane head>`. It finds conflicts and twin changes without touching your worktree.
- **Read the promises in the copy.** The defect a review most often finds is a page promising what the server does not do. PAID twice in one week: a shortlist that "sends the letter" when the route sends none, and "told by email" with no mail connected. Check each sentence after a press against the route's real answer.
- **Read permission and applicant changes line by line** against Rye's rules. A relayed ruling authorizes code. It does not authorize landing a change to who may do what, pay, money or the applicant rules: that needs Rye's own words in the pull request.
- **Reverting a refusal reopens everything it refused.** PAID: reverting one fix reopened connector writes at the applicant doors. Before you revert a guard's commit, list every path it closed.
- **Fix small things on top of a lane's work in the train, and say so** in the train's body and to the lane. Send a large rework back to the lane with the finding.

## 5. Composing a train

- **A draft never ran CI, so mark an approved draft ready before you compose it.** A train is then nobody's first run. PAID: two real reds reached a train's own run from drafts that had never been tested alone.
- **When a piece moves who holds a power, or closes a route to agents, grep every test and every client list that names that power or route** (e2e suites, the Nest's lists, the permission matrix). PAID: founders holding role.pay by name broke a launch e2e nobody ran, and a closed route stayed listed on the agents' page.
- **Numbers only go forward:** a migration number claimed in the ledger but never landed on main is skipped, never reused.

1. `git checkout -B wt/train-<N> origin/main`, then `git branch --unset-upstream`. Never leave a train branch tracking main: a bare `git push` would land on main.
2. **The version bump is the train's first commit.** It changes `package.json` (version), `server/lib/identity.ts` (`PLATFORM_VERSION`), `docker-compose.yml` (the image tag), `START_HERE.md` (every image and `v` tag) and `CHANGELOG.md`. The changelog's new section sits above the last one: "What changed for your village", "What you must do", "Does it touch your data" (name any migration, and whether going back one release is safe). Write it for a village founder, in plain words.
3. **Merge each piece with `--no-ff`** and a message naming its pull request.
4. **Spanish:** each piece carries `client/src/locales/es.d/<name>.po`, marked `# needs-native-review`. If the docs bot's fold conflicts later, trim the fragment to the entries `es.po` lacks. A test that reads a fragment breaks once the bot folds it, so tests read `es.po`.
5. **Measure on the composed tree:** `pnpm build`, `node scripts/check-dist-budget.mjs`, `npx tsc --noEmit -p .`, `npx tsc --noEmit -p tsconfig.tests.json` (PAID: CI typechecks tests, `pnpm check` does not), `node scripts/check-i18n-catalogs.mjs`, then `pnpm verify:local --fast`.
6. **A full gate is raised only by the measured cost, in its own commit,** never by a round number unless Rye names one. On "Admin can be set to 2222", the allowance went to 2222. `MAX_TOTAL_DIST_KB` is the members' ceiling plus the admin allowance, and `scripts/admin-shell-step-down.json` `allowanceWithShellKb` equals the allowance in the same commit.
7. **Push with the refspec** (`git push origin refs/heads/wt/train-<N>:refs/heads/wt/train-<N>`) and open the pull request at once. Until then it has no run at all.

## 6. Reading CI and merging

- **A green is every check at the frozen head:** build, verify, test 1/6 to 6/6, tests-ran-once, browser-smoke, analyze javascript-typescript and CodeQL (12), plus compose (the Docker image smoke) when the pull request touches a path `selfhost-smoke.yml` lists. A train always does, through its version bump, so a train's green is 13.
  - Assert the count as a floor: jobs appear one by one, so an incomplete run reads as 7 of 7. Set the floor from the paths the change touches: 12 when it touches no `compose` path, 13 when it does. PAID: a watcher waiting for 13 on a docs-only pull request waited for a check that was never coming.
  - A draft's run skips everything, and that is not a green.
  - A cancelled run is not a red: a new push cancels the old run.
- **In a cloud session GitHub's GraphQL is refused, so `gh pr view`, `gh pr list` and `gh pr merge` fail.** Use the REST API through `gh api`:
  - checks: `gh api repos/<owner>/<repo>/commits/<head sha>/check-runs?per_page=100`;
  - merge: `gh api -X PUT repos/<owner>/<repo>/pulls/<n>/merge -f merge_method=merge -f sha=<full head sha>`, where `sha` refuses a moved head as `--match-head-commit` does;
  - a lane's pull request: `gh api repos/<owner>/<repo>/pulls -f title=... -f head=... -f base=main -f body=... -F draft=true`, and mark it ready with `POST repos/<owner>/<repo>/pulls/<n>/ccr/ready_for_review`.
  - Put these in every cloud lane's brief. PAID: the first status read of a cloud session died on a 403.
  - Code-scanning alerts are not readable from a cloud session (403). The lane that owns the pull request reads and fixes a red CodeQL.
- **Watch with a loop that reads the head sha and counts** (`gh pr view <n> --json headRefOid,statusCheckRollup` on a desktop, the check-runs read above in the cloud). Stop on the first FAILURE, or when nothing is pending and the count meets the floor. PAID: `gh run watch`'s exit code lies, so never trust it.
- **When a job fails, read the failing step's log** (`gh run view --job <id> --log`, or `gh api repos/<owner>/<repo>/actions/jobs/<id>/logs`) before changing anything.
  - A red shard on a change that cannot reach the failing test is a flake. Rerun only the failed jobs, once the whole run has finished (`POST repos/<owner>/<repo>/actions/runs/<id>/rerun-failed-jobs` refuses a run still going). Never push an empty commit to get a fresh run, and send the test's name to whoever owns the flake work. PAID: a docs-only pull request went red on a known 409 in a canvas test.
  - PAID: a red `compose` was a Dockerfile `COPY --chmod` that made a folder unreadable.
  - PAID: a red size gate was the first view of `/` over its ceiling by 0.4 KB.
  - PAID: a red test shard was a test that froze no clock against a date clamp.
- **Merge with `gh pr merge <n> --merge --match-head-commit <full sha>`**, which keeps a merge commit and refuses if the head moved. `gh` wants the full sha.
- **A conflicting pull request gets no run.** Merge main into it first. A retargeted pull request gets no new run either.
- **After a merge,** the docs bot commits the regenerated docs and folds the Spanish fragments. That commit gets no CI run, by design. The lane pull requests a train carried show as merged on their own.
- **Never push or merge to main while a release is running.** PAID: a main push cancels the release run.

## 7. Releasing (only on Rye's word)

A release changes every village that follows the tag, and Amora's live site when its pin moves. Release only when Rye has said so. They may give a standing word for a run of trains, as they did this week ("push those fixes"). Ask for one at the start of your session, and quote it in the train's body.

The steps, run in the background with nothing else pushing to main:
1. `gh workflow run tag-release.yml --repo ReGen-Civics/village-os --ref main -f version=<X.Y.Z> -f sha=<merge sha>`
2. Wait for the `release.yml` run on branch `v<X.Y.Z>` to complete with success. If it fails, STOP: never bump a pin on a red release.
3. Wait until `gh api repos/ReGen-Civics/village-os/releases/latest --jq .tag_name` says `v<X.Y.Z>`.
4. For Amora: `gh workflow run bump-pin.yml` in Amora's deployment repository (`amora-village/amora-game`). Wait for its commit "pin: Village OS <X.Y.Z>".
5. Wait until the live village's `/api/platform/info` answers with that version and the merge sha's first seven characters. Only then is it live.
6. Write the train's line in the record (section 10): number, pull request, merge sha, version, the time it went live, what it carried, and any gate raised and why.

PAID: a release started in the foreground was killed when the shell moved on after the tag was dispatched. Run it in the background, and if one stops, resume from the step it reached.

- **Watch the village's deploy run, not only the live version.** Read the pin repository's deploy workflow after the pin moves: a failed deploy leaves the old version serving, and waiting on the version alone reads as a slow deploy. PAID: a release tagged and pinned never reached the village, and the watcher waited half an hour on a deploy that had already failed.
- **Anything a village's deploy runs must work from a checkout that carries only `scripts/`.** The browser smoke ships in the image and runs there without `shared/` or `server/`. PAID: a smoke step read a source file at load and every deploy's staging check crashed, so production was skipped.

## 8. Rulings, and asking Rye

- **Quote Rye exactly, with the date,** wherever a ruling is used: the brief, the pull request, the record. They often dictate by voice, so read for meaning, but pass on their words, never yours.
- **Ask in numbered questions,** each standing on its own, so Rye can answer "1. yes 2. no". Put the one you need most first. Exhaust what the code, the lanes and the record can tell you before asking.
- **A question gates its own lane, not the round.** Keep everything else moving while you wait.
- **Record each answer the same day** with the question it answers. In the record, a later ruling marks the earlier one it changes. PAID: a rule left standing unmarked beside its reversal was followed by the next session.
- **Some acts are Rye's alone.** Never do these yourself, and never ask a lane to do them for you: secrets and keys, money, erasure, members in or out, sign-in and the admin flag, agent accounts, vetoes and break-glass, powers and seats, applicant data, voice, photos of people, and any change on a live village or its host.

## 9. Measuring honestly

- **Never read an exit code through a pipe.** Redirect to a file and read `$?` on the next line.
- **A control proves a test:** break the fix, watch the named test fail for the reason you claim, and restore. A test can defend the bug it was written beside.
- **A filtered client test run** needs `ALLOW_STALE_DIST=1` when `dist/` is older than the tree. Say so: it is not evidence about the built bundle.
- **An empty search proves nothing until you check that it could have matched.** Read the commit before you report a head as containing something.
- **The size total is charged in 4 KB blocks.** Splitting a small module into its own chunk RAISES the total, and merging lowers it.
  - A new lucide icon or a Tailwind class used only in admin code costs every member's first view.
  - Any admin import on a member page is refused by `guard-admin-chunks`. Keep admin code lazy, in its place's own chunk.
- **CI runs Node 22 and MySQL 8,** and production's database engine refuses SQL that MySQL 8 accepts. A migration may call only the SQL functions on the allow-list in `scripts/check-migration-sql.mjs`.
- **The number on a page is a claim about a moment.** Re-measure before you quote it, including any figure in this file.

## 10. The record, kept where the next coordinator can read it

The coordinators before you kept a private ledger on the founder's machine. You may have none, so keep the record in the repository:
- **The train's pull request body** is the record of what it carried: the pieces with their pull requests and heads, Rye's words for each, the size lines, any gate raised, and what ran. After the release, comment on the train's pull request with the version and the time it went live.
- **Rulings and the plan** live in `docs/admin-garden/README.md` (section 0, newest first) while that work runs. A lasting rule goes into `CLAUDE.md` only on Rye's word.
- **This repository is public.** Never write a present, unfixed weakness of a live village, a host's address, a secret, a person's private details, or a session's private prompt into a commit, a pull request or a document. `node scripts/check-public-tree.mjs` refuses some of these; your judgment covers the rest.
- **A private note from Rye stays out of every repository,** the operations ledger included, and out of the words of a lane's brief. Keep it in your session's scratchpad. A subagent that audits a weakness reports to you alone, and a pull request that clears a public line about a weakness names no weakness: it says what the text now says.
- **Clear working notes when their work lands** (Rye: "with instructions to clear notes when done"). A finished worklist is deleted only after each item is checked against the code (`CLAUDE.md`, "Worklists").

## 11. Housekeeping that has cost time

- **Make worktrees with `node scripts/new-worktree.mjs <name>`**, never by hand. If a worktree's `node_modules` is a junction, unlink it before removing the worktree, or the removal deletes the shared store.
- **The git stash is shared by every worktree and session.** Use a WIP commit instead, and for a control copy the fixed file aside rather than stashing it. PAID: a stash chained onto a test run took a fix out of the train tree until it was popped back.
- **Many files here are CRLF.** A scripted edit must detect the line ending and keep it. The Edit tool does this for you.
- **The budget.** Check it before each train, and stop at the point Rye sets. Before you stop, push everything, write the handoff (`docs/admin-garden/README.md` or its successor), and end with the numbered questions.

## 12. Building on this file

- **Add a lesson as one bullet in the section it belongs to:** the rule first, then "PAID:" with the one-line event that taught it. No dates in the rule, and no names of people.
- **When a rule is wrong, fix it in place** and say in the commit what was wrong. When a section grows past a screen, merge its bullets, never append a second copy.
- **Keep it true about the code:** a file, script or flag named here must exist. Check before you rely on one.

Sources for section 2: [Anthropic, How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system); [Claude, Multi-agent coordination patterns: five approaches and when to use them](https://claude.com/blog/multi-agent-coordination-patterns).
