/**
 * Writes shared/valueRoutesDerived.ts: every route whose handler can reach a ledger posting, read off the
 * handlers by server/testkit/valueRoutes.ts. server/valueRoutes.test.ts holds the file to the source.
 *
 *   npx tsx scripts/value-routes.ts           print what the scan finds, and what it could not decide
 *   npx tsx scripts/value-routes.ts --write   write shared/valueRoutesDerived.ts
 *
 * Run from the repository's root.
 */
import fs from "node:fs";
import path from "node:path";
import { derivedTableSource, scanValueRoutes } from "../server/testkit/valueRoutes";

const root = process.cwd();
const scan = scanValueRoutes(root);
console.log(`${scan.routes} routes read; ${scan.moves.length} reach the ledger; ${scan.undecided.length} could not be decided; ${scan.unreadPaths.length} paths could not be read.`);
for (const u of scan.undecided) console.log(`  could not decide: ${u.method} ${u.path} (${u.file}:${u.line}) by ${u.names.join(", ")}`);
for (const u of scan.unreadPaths) console.log(`  path not read: ${u.method} ${u.file}:${u.line} ${u.text}`);
if (process.argv.includes("--write")) {
  fs.writeFileSync(path.join(root, "shared", "valueRoutesDerived.ts"), derivedTableSource(scan.moves));
  console.log("wrote shared/valueRoutesDerived.ts");
}
