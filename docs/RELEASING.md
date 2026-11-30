# Cutting a release

For the platform team. `ops/RELEASES.md` is the reference for the image, the
channels and pinning, and it is not repeated here. `docs/UPGRADING.md` is what
a village reads. This file is the procedure for turning a commit on `main`
into a release those two documents can honestly describe.

---

## What a release promises

Three promises, and every step below exists to keep one of them.

1. **It starts.** The workflow builds the image, runs it against an empty
   database, and checks that it serves three real pages before it pushes
   anything to the registry.
2. **A village can read what changed,** in words that tell them what to do.
   That is `CHANGELOG.md`, and it is written by hand.
3. **A village can go back.** Starting the previous image over a database this
   release has already migrated must work. That is the expand/never-contract
   rule, and it is the promise most easily broken by accident.

Promise 1 is automatic. Promises 2 and 3 are the work.

---

## The changelog entry is part of the release

An entry that lists commit subjects is not an entry. Every entry answers the
same three questions, in this order, because that is the order a steward needs
them in:

- **What changed for your village.** What is different when they open it.
  Never a module name, never a file path, never a commit subject.
- **What you must do.** A setting to add, a value to check, a decision to make.
  Write "Nothing" when it is nothing. An empty heading reads as an oversight.
- **Does it touch your data.** Whether the release reshapes the database on the
  way up, and for each change **whether going back undoes it**. This is the one
  a steward reads twice, so give it a row per change.

The distinction that matters in the third heading is between a change that
**adds** and a change that **rewrites**. Adding a column is invisible to a
rollback. Rewriting existing values survives a rollback, and a steward who
expected the old version to restore the old values will be surprised at the
worst moment. Say which it is.

Write the entry under `## Unreleased` **as the work lands**, not on release
day. Reconstructing a hundred commits into village-readable prose after the
fact produces a summary of the git log, which is the thing this heading exists
to avoid.

---

## Version numbers

The number tracks `PLATFORM_VERSION` in `server/lib/identity.ts`, which is the
contract other villages and the hub read. Keep `package.json`, the git tag and
`PLATFORM_VERSION` on the same number so a village never gets two answers to
one question.

- **Patch** (1.1.0 to 1.1.1): fixes only. Nothing a peer village reads changes
  shape.
- **Minor** (1.1.0 to 1.2.0): anything added. New endpoints, new fields, new
  features. A peer written against the previous version keeps working.
- **Major**: anything a peer could break on. A field that changed meaning, a
  document that changed shape, an endpoint that went away.

A prerelease (`v1.2.0-rc1`) publishes its own version tag and does not move
`:stable`.

---

## The rollback check, and why it is not covered by CI

**Run this before you tag. It is the one step that is not automatic.**

```sh
# from a clean checkout with full history and tags
git fetch --tags --unshallow 2>/dev/null || git fetch --tags
node scripts/check-migration-compat.mjs --base v1.1.0   # the PREVIOUS release tag
```

It needs `TEST_DATABASE_URL` pointing at a MySQL it may create scratch schemas
on. Without one it exits 1 rather than skipping, which is correct.

### Why the run in CI does not answer this

`.github/workflows/ci.yml` runs the same guard on every push, and it compares
each commit against **the commit before it**. That is the right comparison for
catching a bad migration as it lands. It is not the comparison a release
needs, for a reason that is structural rather than accidental:

**GitHub runs a workflow once per push, not once per commit.** Push twenty
commits and CI runs on the twentieth. The other nineteen are never checked by
anything, and a migration that arrived in one of them was never compared
against anything at all.

Measured on 2026-09-02, over the span between `v1.1.0` and that day's `main`,
using the same query `release.yml` uses to check for a green run: most sampled
commits had no completed successful CI run, and every migration added in that
span landed in a commit that had none. Which migrations a given release
carries is in its `CHANGELOG.md` entry, under **Does it touch your data**.

So on that span the guard was never once asked whether a village on 1.1.0
could roll back from the next release. The rule is written down, the guard
that enforces it is real and good, and the span between two releases falls
through the gap between them.

Running it with `--base <previous release tag>` closes that gap. It asks a
question CI structurally cannot ask, over the span a village actually moves
across.

### Should `release.yml` refuse to publish when this fails

**Yes, and it now does.** The `rollback` job runs the guard against the
previous release tag, and the `image` job pushes nothing without it. Since 26 Nov 2026 the image
builds and boots while the rollback job runs, and its step "The rollback check passed" waits for
that job's verdict before the registry login: success lets the push go ahead, anything else
(failed, cancelled, skipped, missing, or no verdict in 25 minutes) stops the release before a
single tag is pushed.

This is deliberately not a second copy of CI's verdict. `release.yml` carries
no copy of the test suite, on purpose, and its own header explains why: a
copied gate drifts, goes green on a suite that quietly lost a step, and nobody
finds out until it has shipped to thirteen instances. The rollback job does
not re-ask CI's question. It asks the one question that only exists at a
release boundary, against a base ref that only exists at a release boundary,
and there is nowhere else it could be asked.

Two consequences to expect, both intended:

- **The first release after this lands may fail this job,** because of the
  unverified migrations above. That is the check finding real work, not the
  check being wrong. Run the command by hand, read what it reports, and fix
  forward.
- **A genuine one-way change still needs a waiver.** The guard honours an
  inline `-- compat-ok: <reason>` in the migration file. `0125` already carries
  one. A waived migration still has to be written up under **Does it touch your
  data** with "going back does not undo this", because the waiver silences the
  guard and not the consequence.

---

## The daily train

Rye ruled on 2026-11-06 that Village OS cuts a release every day. Three
workflows do the procedure below without a person, and the gates stay where
they were:

1. `.github/workflows/daily-release.yml`, at 05:17 UTC. If main has commits
   since the last release tag and ci concluded success on main's tip (on the
   newest commit that is not the docs bot's, which gets no ci run), it
   opens a pull request on `release/vX.Y.Z` that does steps 3 and 4: it moves
   the version in every place and rolls `## Unreleased` into the new section,
   adding the migrations the release carries and the merged pull requests.
   It skips the day, and says why, when nothing changed, when main is red or
   unfinished, or when a release is already in flight.
2. `.github/workflows/release-train-land.yml` merges that pull request when ci
   passes on it (refusing one that touches any other file), then tags the
   merge commit when ci passes on main.
3. `release.yml`, unchanged, takes the tag: step 6 onwards.

The number is minor unless a merged pull request carries the label
`release:major`, or every one is a fix (`fix:` in the title, or the label
`release:patch`). `scripts/release-train.mjs` makes every decision and
`server/releaseTrain.test.ts` holds them.

**The changelog still wants writing as work lands.** The train moves what is
under `## Unreleased`, from the first list item or `###` heading on. The plain
paragraphs above the first entry are standing text and stay where they are:
the "Work on `main`" introduction, and a note held back for a later release.
Write entries as list items. When nothing is there, the entry says so and the
pull request list stands in for it, which is the summary-of-the-log this file
warns about. A release pull request can be edited before it merges.

**Switching it on, and pausing it.** Both live in the repository's Settings,
Secrets and variables, Actions. The secret `RELEASE_BOT_TOKEN` is a
fine-grained token on this repository with Contents and Pull requests set to
read and write (the built-in token cannot start ci or release.yml). The
variable `RELEASE_TRAIN` set to `on` runs the train; any other value pauses
it, and every run then ends green saying it is paused. A release by hand
(below) still works with the train on: the land workflow tags any version on
main that has its changelog section and no tag yet.

**Telling the villages that follow releases.** `.github/workflows/release-notify.yml`
runs when `release.yml` completes, and only for a release tag whose run
concluded success. It sends a `repository_dispatch` of type `village-os-release`
(payload: `version`, `tag`, `commit`) to each repository in the variable
`RELEASE_NOTIFY_REPOS` (comma separated, `owner/name`), using the secret
`RELEASE_NOTIFY_TOKEN`: a fine-grained token on exactly those repositories,
Contents set to read and write. Without both it sends nothing and stays green.
A village's pin workflow can listen for it, so an upgrade does not wait on
GitHub's schedules, which drop and delay runs.

**Seeing that the release reached them.** Being told is not being upgraded:
1.4.23 released green and never reached the first village, whose own deploy
crashed in its staging smoke and skipped production, and nothing here said so.
`.github/workflows/release-landed.yml` runs beside release-notify, on the same
verdict (a tag release that concluded success). For each watched village it
asks the village's public handshake, `/api/platform/info`, which version it
serves, once a minute, until it serves the release or 45 minutes pass
(1.4.22 took about 13 from tag to live). A village that did not get there
turns that run red and opens one issue, "A release did not reach a village
that follows releases", or comments on it when it is already open; the next
release that reaches every watched village closes it. The release's own runs
stay green: the release was fine, and the village's deploy is its own fact.
The issue says THAT a village is behind and which version it still serves;
the village's pin repository's deploy runs say why. To look again by hand:
`gh workflow run release-landed.yml -f version=X.Y.Z`.

Setting it up is one repository variable, and only a person with admin
access to this repository sets it (Rye):

1. Settings, Secrets and variables, Actions, the Variables tab, New repository variable.
2. Name: `RELEASE_WATCH`.
3. Value: one entry per village, `label=https://address`, separated by commas
   or new lines. The label is a short name you choose (letters, digits,
   spaces, `.`, `_`, `-`); it is the only thing the run, its summary and the
   issue ever print. The address is the village's public origin, `https`
   only, with no path needed, for example `first-village=https://village.example`.
   A village that holds back on purpose is simply not listed.

The address must never be written into this repository, a test or a pull
request: this repository is public, and the variable is where it lives. The
run masks every address before it prints anything. No secret is needed: the
handshake is public, and the issue is written with the run's own token.
Unset, every run ends green saying nothing is watched, which is right for a
fork that follows nobody.

---

## Tagging without a person: dispatch tag-release.yml with the version

When the release pull request has merged and ci has passed on main, the tag
can be cut by dispatching a workflow. Nobody needs a terminal that can push
tags.

```sh
gh workflow run tag-release.yml --ref main -f version=1.3.21
# or a commit other than the default:
gh workflow run tag-release.yml --ref main -f version=1.3.21 -f sha=<commit>
```

Dispatch it from `main`. Before it writes anything,
`scripts/tag-release-check.mjs` checks five things and names every one that
fails: the version is a plain X.Y.Z, the commit is on main, `package.json`,
`PLATFORM_VERSION`, a `## X.Y.Z` section in `CHANGELOG.md` and the default
image in `docker-compose.yml` all say that version at that commit, the tag
does not exist yet, and ci passed on the commit's tree: either a green push
run at exactly that commit, or the train's own run (below).
`server/tagRelease.test.ts` holds each guard.

With no `sha`, the commit is main's newest commit that is NOT the docs bot's
(`Regenerate the generated docs and catalogs`). That commit gets no ci run
since 26 Nov 2026 (`ci.yml`'s push `paths-ignore`), so the commit tagged is
the merge commit under it, whose own push run judged the landing. A `sha`
naming the bot's commit is refused, and the refusal names the merge commit.

**The tested twin is retired** (the lead, 26 Nov 2026). Guard 5 used to
accept a second way through: a merge commit whose tree equalled its second
parent's, when that parent (an integration branch) had a whole green push run.
It existed for 712becf (1.3.66), whose own run the docs bot's commit
cancelled. Neither half holds any more: a push run on main is never cancelled
(25 Nov), and integration branches get no push run (26 Nov, `ci.yml`).

**The train's own run** (the lead, 28 Nov 2026): skip the second full ci wait
on main "IF we look back at the last few rounds of this and it had found
nothing (proving it's safe to skip)". Measured that day: since 24 Nov every
push run on main for a `Merge pull request` commit had concluded success, 33
of 33, none red (10 more were cancelled under the old cancel rule). That wait
was 40 to 120 minutes on a tree the train's pull_request run had already
tested. So a merge commit M whose push run has not finished can be tagged on
its pull request's own run, when all of this holds:

- M has exactly two parents, P1 (main before the merge) and P2, and it is the
  merge commit of a pull request merged into main whose head is P2;
- that pull request's latest ci pull_request run at P2 is finished and green,
  with all ten of ci's jobs present and green (`build`, `verify`, `test (1/6)`
  to `test (6/6)`, `tests-ran-once`, `browser-smoke`; `REQUIRED_CI_JOBS` in
  `scripts/tag-release-check.mjs`) and no other job anything else. A draft's run creates the jobs and skips them all, so the job list is
  read, never the run's conclusion alone;
- every one of those jobs' logs shows `actions/checkout` fetching one
  commit X as `refs/remotes/pull/N/merge`, N being that pull request;
- X, GitHub's test merge, has parents exactly P1 and P2, and the same tree as M.

Why that is enough: a pull_request run tests the test merge X, never the branch
alone. X merged the same two commits M merges, and its tree is M's tree,
compared directly. A tree id is a hash of every file in it, so every file the
ten jobs read, `ci.yml` included, is the file M carries. M's own push run
would test the same tree again.

Why the base is read from X and its logs: the API does not keep it anywhere
structured. On 5b9e670c (#1918, run 46170902557) the run's `pull_requests` was
`[]` once the pull request had merged, as were its check suite's and check
runs'; `head_sha` is P2; `refs/pull/1918/merge` was gone (404). The job logs
still named X (399fca02), and `GET git/commits/<X>` still served its parents
(291a08e0, 7728eebf, exactly 5b9e670c's) and its tree (9acef688, exactly
5b9e670c's). A log that cannot be read, names no checkout, or names two, is a
refusal, and so is anything else short of the list above. Measured over the
19 merges into main from 5b9e670c back to dba8dacd (#1671), read-only: 18
passed, and #1869 was refused, rightly. Its run had merged onto c1e780b3, and
main had moved 97 files on, to c8b35b6d, by the time it merged.

A push run that finished without success (red, cancelled, timed out) refuses
the tag whatever the pull request's run says. The push run still runs exactly
as before, and main-red.yml and `:edge` still follow it; it only stops gating
the tag. The tag's message and the run's summary say which proof passed.
`release.yml`'s "Require a green ci run" step, finding no green run on the
tagged commit, asks the same question through the same function
(`scripts/tag-release-check.mjs --ci-proof-only`), so a tag made on the
train's run publishes without waiting, and the two checks cannot drift.
`release-train-land.yml`
still tags only after ci passes on main; dispatching `tag-release.yml` is the
way to tag sooner. The reasoning in full is in the header of
`scripts/tag-release-check.mjs`. Otherwise, if the push run is red or still
running and the train's run does not prove the tree, wait for it, or fix and
land again. Never tag around it.

Then it pushes the annotated tag and makes `release.yml` run. With the secret
`RELEASE_BOT_TOKEN` set, the tag is pushed with it and `release.yml` starts on
the tag push. Without it, the tag goes out with the built-in token, which
starts no workflow, so the tag job's last step dispatches `release.yml` on the tag. A
dispatch on a version tag passes the same gates as the tag push: the version
check, the green-ci check, the rollback job, the boot test. `release.yml`
refuses a dispatch on any other ref and builds nothing.

A prerelease is still tagged by hand, step 5 below.

---

## The procedure

1. **Get the commit green.** CI has to have passed on the exact commit you are
   about to tag, or, for a merge commit, on its pull request's own run of
   exactly the same tree (the train's own run, above). The workflow asks
   GitHub whether it did and refuses to publish if it did not.
2. **Run the rollback check by hand** against the previous release tag, as
   above. Doing it here rather than discovering it in the workflow saves a
   round trip.
3. **Finish the changelog entry.** Move `## Unreleased` to `## <version>
   (<date>)`, add a fresh empty `## Unreleased` above it, and confirm all three
   headings are answered. Read the entry as though you run a village and have
   not read the code.
4. **Set the version** in `package.json`, `PLATFORM_VERSION` in
   `server/lib/identity.ts`, and the default image in `docker-compose.yml`
   (`ghcr.io/regen-civics/village-os:<version>`) to the same number, and the
   image named in `START_HERE.md` part B. The workflow refuses a tag that the
   first three disagree with, because the starter kit carries the compose file
   and a kit that starts an older image is a release that lies.
5. **Tag and push.**

   ```sh
   git tag -a v1.2.0 -m "village-os 1.2.0"
   git push origin v1.2.0
   ```

6. **Watch `.github/workflows/release.yml`.** It verifies the commit is green,
   runs the rollback check, builds, starts the image against an empty database,
   confirms `/health` reports the tagged commit, confirms three real pages
   answer 200, and only then pushes to the registry. A failure at any of those
   is the system working.
7. **Roll it out** with `ops/roll.mjs`, `plan` first. `ops/README.md` has the
   procedure and what to do when a ring halts.
8. **Tell the regencivics.earth card.** The "Run it yourself" card on
   regencivics.earth/village-os links this release's starter kit and guide,
   and its "Copy the setup guide" button reads `docs/FOUNDER_SETUP_PROMPT.md`
   at a pinned commit. Both are two constants in the hub repository,
   Rieki777/ReGenCivics.Earth (its villageOsOffer module): give whoever holds
   that card the new version
   and the commit the tag points at (`git rev-parse v<version>^{}`). The
   release job prints both in its summary. The card copies the text below the
   prompt's single `---` line, so the prompt keeps exactly one;
   `scripts/setup-prompt-contract.test.mjs` holds that.
9. **Tell the villages.** Nothing notifies them. There is no email, no banner
   and no update check, so a release nobody announces reaches only the villages
   the platform team hosts. Self-hosted villages find out by running the
   command in `docs/UPGRADING.md` Step 2, whenever they think to. Anything
   urgent goes in `docs/SECURITY_ADVISORIES.md`.

---

## What is still missing

Written down so it is not rediscovered.

- **Villages are not notified.** Step 9 is a person remembering. A village that
  has left the fleet has no channel at all beyond polling the registry by hand.
  The cheapest fix is a published document naming the current version that a
  village can poll, or the village checking the registry itself and showing its
  steward a notice.
- **Tags are immutable by convention only.** Deleting and re-pushing a git tag
  would overwrite the image at that version, and nothing prevents it. GHCR does
  not enforce tag immutability. Treat a published version as final by hand.
- **Commits reach `main` without CI.** See the measurement above. The release
  gate checks the tagged commit and the release span, so the release path is
  covered. The commits in between are not.
