/**
 * THROWAWAY, never for main: puts each fault of the second pull request back, one at a time, and asks whether a test says
 * so by name. A control that stays green is a test that proves nothing.
 */
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const C = [
  // The second pull request
  ["RT-18 the strip and the card name only what is hers to do", "shared/onboardingPath.ts", "if (i.doneAt || (i.dueDay < day && !yours(i))) continue;", "if (i.doneAt || !yours(i)) continue;", ["shared/onboardingPath.test.ts", "client/src/components/today/fourteenDays.test.ts", "client/src/components/today/FirstFourteenDays.test.tsx", "server/onboarding.db.test.ts"]],
  ["RT-18 a step we are late with stands in her way", "shared/onboardingPath.ts", "if (i.doneAt || (i.dueDay < day && !yours(i))) continue;", "if (i.doneAt) continue;", ["shared/onboardingPath.test.ts", "client/src/components/today/fourteenDays.test.ts"]],
  ["RT-18 the role is said twice beside its holder", "shared/onboardingPath.ts", "return title.toLowerCase().includes(ownerName.toLowerCase()) ? holderNames(holders) : roleWithHolders(ownerName, holders);", "return roleWithHolders(ownerName, holders) + (title ? \"\" : holderNames(holders));", ["shared/onboardingPath.test.ts", "server/onboarding.db.test.ts"]],
  ["RT-18 a step of ours is served as hers", "server/routes/onboarding.ts", "...(theirs(i) ? {} : { with: i.ownerName })", "...(theirs(i) || i ? {} : { with: i.ownerName })", ["server/onboarding.db.test.ts"]],
  ["RT-18 Today leaves out a step of ours", "client/src/components/profileSheet/NextOnRoad.tsx", '(path.whose === "yours" || path.state === "first-days")', '(path.whose === "yours")', ["client/src/components/profileSheet/NextOnRoad.test.tsx"]],
  ["RT-18 the log says nothing waits under a step", "client/src/components/followUps/FollowUps.tsx", "      ? stepAbove\n", "      ? stepAbove && !base\n", ["client/src/components/followUps/FollowUps.test.tsx"]],
  ["RT-18 the horizon counts the season on day one", "client/src/components/profileSheet/SheetHorizon.tsx", "const day = !firstDays && season", "const day = season", ["client/src/components/profileSheet/SheetHorizon.test.tsx"]],
  ["RT-18 the horizon counts to the next moon on day one", "client/src/components/profileSheet/SheetHorizon.tsx", "lunar && !firstDays ? daysToNextMoon", "lunar ? daysToNextMoon", ["client/src/components/profileSheet/SheetHorizon.test.tsx"]],
  ["RT-18 the terms of a started role are never her step", "shared/yourPath.ts", "      const left = termsLeft(f);", "      const left = null as ReturnType<typeof termsLeft>;", ["shared/yourPath.test.ts", "server/lib/pathFacts.test.ts"]],
  ["RT-18 the walk ticks agreements that still wait", "shared/yourPath.ts", 'if (termsLeft(f)) has.delete("agreements");', "", ["shared/yourPath.test.ts"]],
  ["RT-18 a recap is asked of somebody who started today", "shared/yourPath.ts", "=> !startedOn || startedOn < walkthroughDay;", "=> !startedOn || startedOn < walkthroughDay || true;", ["shared/yourPath.test.ts", "server/lib/pathFacts.test.ts", "server/routes/moonRecaps.test.ts"]],
  ["RT-18 the terms are read for everybody, on every page", "server/lib/pathFacts.ts", 'if (kind === "termsWaiting" && !newlySeated) continue;', "", ["server/lib/pathFacts.test.ts"]],
  ["a page lacks a rule a visitor can meet", "shared/yourPath.ts", "ADOPTED_SIGN_IN, IN_REVIEW, DECLINED, CLOSED, UNCONFIRMED, VISITOR, EXPLORE];", "ADOPTED_SIGN_IN, DECLINED, CLOSED, UNCONFIRMED, VISITOR, EXPLORE];", ["shared/yourPath.test.ts"]],
  ["RT-19 the whole moon stands open on day one", "client/src/components/myMoon/MyMoon.tsx", "const early = !noRoles && today < recapOpens;", "const early = !noRoles && today < recapOpens && !today;", ["client/src/components/myMoon/MyMoon.firstDays.test.tsx"]],
  ["RT-19 somebody renewed is told of a first recap", "server/lib/moonRecap.ts", "!inFirstDays(frame.heldFrom, today) ? null : ", "!inFirstDays && !today ? null : ", ["server/routes/moonRecaps.test.ts", "server/renewalAtTheTurn.db.test.ts"]],
  ["RT-18 somebody renewed is new to their role", "server/repos/pathFacts.ts", "tookUpAt: new Date(all.find((x) => x.org_role_id === r.org_role_id).started_at),", "tookUpAt: new Date(r.started_at),", ["server/onboarding.db.test.ts", "server/renewalAtTheTurn.db.test.ts"]],
  ["RT-18 somebody waiting for a renewal is new here", "shared/yourPath.ts", "if (f.applications.length > 0 && f.seatings.length === 0) return true;", "if (f.applications.length > 0) return true;", ["shared/yourPath.test.ts", "server/renewalAtTheTurn.db.test.ts"]],
  ["RT-19 what is not written is counted on day one", "client/src/components/playerCard/PlayerRoleCard.tsx", "mayEdit && !editing && !firstDays ? <UnwrittenLine", "mayEdit && !editing ? <UnwrittenLine", ["client/src/components/playerCard/PlayerRoleCard.quiet.test.tsx"]],
  ["RT-19 the card counts the season on day one", "client/src/components/playerCard/CardHeader.tsx", "{firstDays ? header.moon.name : header.moon.words}", "{firstDays && header.moon.words}{!firstDays && header.moon.words}", ["client/src/components/playerCard/PlayerRoleCard.quiet.test.tsx"]],
  ["what is missing for handing over stands open on day one", "client/src/components/playerCard/RoleInFull.tsx", "  if (firstDays) {\n    const { heading } = handover;", "  if (firstDays && !handover) {\n    const { heading } = handover;", ["client/src/components/playerCard/PlayerRoleCard.quiet.test.tsx"]],
  ["a renewal shows the application's id", "shared/seatEndings.ts", "/^Renewed on the terms of \\S+$/.test(reason ?? \"\")", "/^Renewed on the terms of$/.test(reason ?? \"\")", ["client/src/components/profile/PathFacts.test.tsx", "client/src/components/power/SeatHistory.test.tsx", "server/renewalAtTheTurn.db.test.ts"]],
  ["a heading over no proposals", "client/src/components/playerCard/CardLower.tsx", "&& (!owner || firstDays)) return null;", "&& !owner) return null;", ["client/src/components/playerCard/PlayerRoleCard.quiet.test.tsx"]],
  ["VD-1 the welcome ends on a question that is not there", "client/src/components/companionWelcome/CompanionWelcome.tsx", 'personal?.questions.some((q) => q.status === "open") ?? false;', 'personal?.questions.some((q) => q.status === "open") || true;', ["client/src/components/companionWelcome/CompanionWelcome.test.tsx"]],
  ["CO-5 every companion is the Village Guide", "client/src/components/profileDash/YourCompanions.tsx", '{c.scope === "personal" ? (', '{c.scope ? (', ["client/src/components/profileDash/YourCompanions.chat.test.tsx"]],
  ["the card asks twice for the same terms", "client/src/components/profile/YourMoveCard.tsx", "const waiting = skipHref ? all.filter((a) => a.href !== skipHref) : all;", "const waiting = skipHref ? all.filter((a) => a.href !== skipHref || true) : all;", ["client/src/components/profile/YourMoveCard.test.tsx"]],
  ["the page forgets who her buddy is", "client/src/components/profile/OnboardingPath.tsx", "useEffect(() => onBuddy?.(buddyLine), [onBuddy, buddyLine]);", "", ["client/src/components/profile/OnboardingPath.reads.test.tsx"]],
];

const only = process.argv[2] ?? process.env.ONLY;
let quiet = 0;
for (const [name, file, from, to, tests] of C) {
  if (only && !name.includes(only)) continue;
  const raw = fs.readFileSync(file, "utf8");
  const src = raw.replace(/\r\n/g, "\n");
  if (src.split(from).length !== 2) {
    console.log(`BROKEN CONTROL  ${name}: the line it changes was found ${src.split(from).length - 1} times`);
    quiet++;
    continue;
  }
  fs.writeFileSync(file, src.replace(from, () => to));
  const out = "control/one.json";
  fs.rmSync(out, { force: true });
  spawnSync("npx", ["vitest", "run", ...tests, "--reporter=json", `--outputFile.json=${out}`], { encoding: "utf8", shell: process.platform === "win32", env: { ...process.env, ALLOW_STALE_DIST: "1" } });
  fs.writeFileSync(file, raw);
  let bad = [];
  try {
    const d = JSON.parse(fs.readFileSync(out, "utf8"));
    bad = d.testResults.flatMap((f) => [...f.assertionResults.filter((a) => a.status === "failed").map((a) => a.fullName), ...(f.assertionResults.length ? [] : [`(did not run) ${f.name.split("/").slice(-1)}`])]);
  } catch (e) {
    bad = [`(no result: ${e.message})`];
  }
  if (!bad.length) quiet++;
  console.log(`${bad.length ? "caught" : "SILENT"}  ${name}`);
  for (const b of bad) console.log(`          ${b}`);
}
console.log(quiet ? `${quiet} control(s) proved nothing` : "every control was caught by name");
process.exit(quiet ? 1 : 0);
