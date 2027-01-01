/**
 * THE ADDRESS server/index.ts BUILDS FROM A REQUEST.
 *
 * `requestOrigin` stands inside startServer, which starts a whole village, so its own source is lifted out of the
 * file and run here behind a real Express, over HTTP. The same goes for `rememberDeploymentOrigin`, the first
 * address a village with no FRONTEND_URL is reached on. Both take their scheme from server/lib/requestScheme.ts.
 */
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import ts from "typescript";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { requestScheme } from "./lib/requestScheme";
import { ODD_PROTOCOLS, ORDINARY_PROTOCOLS, forwardedHeaders } from "./testkit/forwardedProtocols";

const source = ts.createSourceFile("index.ts", fs.readFileSync(path.join(__dirname, "index.ts"), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

/** The one declaration of this name in server/index.ts, as written: a function whole, a const by its value. */
function written(name: string): string {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found.push(node.getText(source));
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name && node.initializer) found.push(node.initializer.getText(source));
    ts.forEachChild(node, visit);
  };
  visit(source);
  expect(found, `${name} in server/index.ts`).toHaveLength(1);
  return found[0];
}

type OriginOf = (req: express.Request) => string;

/** A body of TypeScript as a function of the request, with the shared reading in its scope. */
function lifted(body: string): OriginOf {
  const js = ts.transpileModule(`const run = (req: any): string => {\n${body}\n};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return new Function("requestScheme", `${js}\nreturn run;`)(requestScheme) as OriginOf;
}

let base = "";
let close: () => void = () => {};
const port = () => new URL(base).port;

beforeAll(async () => {
  const requestOrigin = lifted(`return (${written("requestOrigin")})(req);`);
  const firstReached = lifted(
    `let observedOrigin = "";\nconst HOST_SHAPE = ${written("HOST_SHAPE")};\n${written("rememberDeploymentOrigin")}\nrememberDeploymentOrigin(req);\nreturn observedOrigin;`,
  );
  const app = express();
  app.get("/request-origin", (req, res) => void res.type("text/plain").send(requestOrigin(req)));
  app.get("/first-reached", (req, res) => void res.type("text/plain").send(firstReached(req)));
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  close = () => void server.close();
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => close());

const ask = async (route: string, headers: Record<string, string>): Promise<string> => (await fetch(base + route, { headers })).text(); // module-review-ok: the test client dialling its own in-process server on localhost

describe.each([
  ["requestOrigin", "/request-origin"],
  ["rememberDeploymentOrigin", "/first-reached"],
])("%s in server/index.ts", (_name, route) => {
  it.each(ORDINARY_PROTOCOLS)("an ordinary X-Forwarded-Proto, %j, gives %s and the host asked", async (header, scheme) => {
    expect(await ask(route, forwardedHeaders(header))).toBe(`${scheme}://127.0.0.1:${port()}`);
  });

  it.each(ODD_PROTOCOLS)("an odd X-Forwarded-Proto, %j, gives %s and the host asked, and nothing of the header", async (header, scheme) => {
    expect(await ask(route, forwardedHeaders(header))).toBe(`${scheme}://127.0.0.1:${port()}`);
  });

  it("takes nothing from X-Forwarded-Host", async () => {
    expect(await ask(route, { "x-forwarded-proto": "https", "x-forwarded-host": "other.example" })).toBe(`https://127.0.0.1:${port()}`);
  });
});
