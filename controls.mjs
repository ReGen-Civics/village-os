/**
 * THROWAWAY, never for main: puts each fault of the Google piece back, one at a time, and asks whether a test says
 * so by name. A control that stays green is a test that proves nothing.
 */
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const C = [
  // The Google piece
  ["a page that loads does the act by itself", "client/src/components/alignment/AlignButton.tsx", "  useEffect(() => (trip.ready ? arriveAt(() => button.current) : undefined), [trip.ready]);", "  useEffect(() => { if (trip.ready) setTimeout(() => button.current?.click(), 50); return trip.ready ? arriveAt(() => button.current) : undefined; }, [trip.ready]);", ["client/src/components/alignment/AlignButton.google.test.tsx", "client/src/pages/SeatApplication.test.tsx"]],
  ["the press does not use the confirmation", "client/src/components/alignment/AlignButton.tsx", "    if (trip.ready) await trip.use();\n", "", ["client/src/components/alignment/AlignButton.google.test.tsx", "client/src/pages/SeatApplication.test.tsx"]],
  ["a used confirmation is offered again", "client/src/components/alignment/useTrip.ts", "    if (answer.ok) endTrip();\n", "    if (answer.ok) void endTrip;\n", ["client/src/components/alignment/AlignButton.google.test.tsx", "client/src/components/roleProposal/StepShare.google.test.tsx"]],
  ["aligning comes back where nothing uses it", "server/lib/identityConfirm.ts", "  align: \"/profile/settings#account\",", "  align: \"/profile\",", ["server/lib/identityConfirm.test.ts", "client/src/pages/ProfileSettings.google.test.tsx"]],
  ["deleting comes back where nothing uses it", "server/lib/identityConfirm.ts", "  \"delete-account\": \"/profile/settings#notifications\",", "  \"delete-account\": \"/profile\",", ["server/lib/identityConfirm.test.ts", "client/src/pages/ProfileSettings.google.test.tsx"]],
  ["another site's address is followed", "client/src/lib/confirmTrip.ts", "    return page.origin === window.location.origin ? page : null;", "    return page;", ["client/src/pages/ProfileSettings.google.test.tsx"]],
  ["the settings page keeps whoever left another page", "client/src/pages/ProfileSettings.tsx", "  return goOn ? <Redirect to={goOn} replace /> : <Settings />;", "  return goOn && !Redirect ? <Redirect to={goOn} replace /> : <Settings />;", ["client/src/pages/ProfileSettings.google.test.tsx"]],
  ["the wizard sends before it uses the confirmation", "client/src/components/governance/ProposalWizard.tsx", "    if (review.use) {\n", "    if (review.use && !review) {\n", ["client/src/components/governance/ProposalWizard.google.test.tsx"]],
  ["the draft stays closed after Google", "client/src/components/roleProposal/StepShare.tsx", "    if ((trip.ready || trip.refused) && !blocked) void open();\n", "    if (trip.refused && !trip) void open();\n", ["client/src/components/roleProposal/StepShare.google.test.tsx"]],
  ["the draft goes by itself after Google", "client/src/components/roleProposal/StepShare.tsx", "    if ((trip.ready || trip.refused) && !blocked) void open();\n", "    if ((trip.ready || trip.refused) && !blocked) void open().then(() => confirm());\n", ["client/src/components/roleProposal/StepShare.google.test.tsx"]],
  ["a no from Google closes the way to confirm", "client/src/components/alignment/AlignButton.tsx", "  const [asking, setAsking] = useState(trip.refused);", "  const [asking, setAsking] = useState(false);", ["client/src/components/alignment/AlignButton.google.test.tsx", "client/src/pages/SeatApplication.test.tsx"]],
  ["a kept page offers the act after it has gone", "client/src/components/auth/ConfirmWithGoogle.tsx", "      if (!why) return window.location.reload();\n", "      if (!why) return;\n", ["client/src/components/alignment/AlignButton.google.test.tsx"]],
  ["the arrival is pushed out of sight as the page fills", "client/src/lib/confirmTrip.ts", "      if (!seen(it)) it.scrollIntoView", "      if (!seen(it) && Date.now() < until - 9_800) it.scrollIntoView", ["client/src/lib/confirmTrip.test.ts"]],
  ["the arrival takes the focus from what has it since", "client/src/lib/confirmTrip.ts", "      if (!found || document.activeElement === document.body) it.focus", "      if (document.activeElement !== it) it.focus", ["client/src/lib/confirmTrip.test.ts"]],
  ["the deciding column stays put and does not scroll", "client/src/pages/SeatApplication.tsx", " lg:overflow-y-auto\"", "\"", ["client/src/pages/SeatApplication.test.tsx"]],
  ["the page fights a reader who has taken it", "client/src/lib/confirmTrip.ts", "  for (const e of TAKEN) window.addEventListener(e, stop, true);\n", "", ["client/src/lib/confirmTrip.test.ts"]],
  ["the deletion says its reason twice", "client/src/components/NotifyPrefsPanel.tsx", "{error && !confirming && <p", "{error && <p", ["client/src/pages/ProfileSettings.google.test.tsx"]],
  ["the deletion does not say what it does", "client/src/components/NotifyPrefsPanel.tsx", "              {identity.confirmed && (\n", "              {identity.confirmed && !identity && (\n", ["client/src/pages/ProfileSettings.google.test.tsx"]],
  ["the review says ready before it knows who must confirm", "client/src/components/alignment/AlignmentReview.tsx", "      setFresh(words ? true : null);", "      setFresh(true);", ["client/src/components/alignment/AlignmentReview.test.tsx"]],
  ["one press is promised while something is missing, at the act", "client/src/components/alignment/AlignButton.tsx", "{itsYou(!disabled)}", "{itsYou()}", ["client/src/components/alignment/AlignButton.google.test.tsx"]],
  ["one press is promised while something is missing, in the wizard", "client/src/components/governance/ProposalWizard.tsx", "{itsYou(!problems.length)}", "{itsYou()}", ["client/src/components/governance/ProposalWizard.google.test.tsx"]],
  ["every act on the page is ready, not the one they left", "client/src/lib/confirmTrip.ts", "trip.act !== act || ", "", ["client/src/components/alignment/AlignButton.google.test.tsx"]],
  ["a trip from long ago still counts", "client/src/lib/confirmTrip.ts", "  return Date.now() - trip.at < (trip.came === \"yes\" ? BACK_MS : AWAY_MS) ? trip : null;", "  return trip;", ["client/src/pages/ProfileSettings.google.test.tsx"]],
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
