/**
 * THE ADDRESS A REQUEST CAME IN ON (server/lib/requestOrigin.ts), asked over HTTP behind a real Express, and the
 * two places in server/index.ts that use the shared reading, read off that file's source because it starts a
 * whole village.
 */
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ODD_PROTOCOLS, ORDINARY_PROTOCOLS, forwardedHeaders } from "../testkit/forwardedProtocols";
import { requestOrigin } from "./requestOrigin";

let base = "";
let close: () => void = () => {};

beforeAll(async () => {
  const app = express();
  app.get("/", (req, res) => {
    res.type("text/plain").send(requestOrigin(req));
  });
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  close = () => void server.close();
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => close());

const ask = async (headers: Record<string, string>): Promise<string> => (await fetch(base, { headers })).text(); // module-review-ok: the test client dialling its own in-process server on localhost
const own = (scheme: string) => `${scheme}://${new URL(base).host}`;

describe("the address a request came in on", () => {
  it.each(ORDINARY_PROTOCOLS)("an ordinary X-Forwarded-Proto, %j, gives %s and the host asked", async (header, scheme) => {
    expect(await ask(forwardedHeaders(header))).toBe(own(scheme));
  });

  it.each(ODD_PROTOCOLS)("an odd X-Forwarded-Proto, %j, gives %s and the host asked, and nothing of the header", async (header, scheme) => {
    expect(await ask(forwardedHeaders(header))).toBe(own(scheme));
  });

  it("takes nothing from X-Forwarded-Host", async () => {
    expect(await ask({ "x-forwarded-proto": "https", "x-forwarded-host": "other.example" })).toBe(own("https"));
  });

  it("is empty for a request that names no host", () => {
    expect(requestOrigin({ headers: { "x-forwarded-proto": "https" }, protocol: "http" })).toBe("");
  });
});

describe("server/index.ts", () => {
  const index = fs.readFileSync(path.join(__dirname, "..", "index.ts"), "utf8").replace(/\r\n/g, "\n");

  it("hands out this requestOrigin and declares none of its own", () => {
    expect(index).toMatch(/^import \{ ownAddress, requestOrigin \} from "\.\/lib\/requestOrigin";$/m);
    expect(index).not.toMatch(/(?:const|let|var|function) requestOrigin\b/);
    expect(index).toContain("registerSearchEngineRoutes(app, { origin: requestOrigin });");
  });

  it("takes the scheme of the first address it is reached on from the shared reading", () => {
    const body = /\nfunction rememberDeploymentOrigin\([\s\S]*?\n\}\n/.exec(index)?.[0] ?? "";
    expect(body).toContain("observedOrigin = `${requestScheme(req)}://${host}`");
    expect(body).not.toMatch(/x-forwarded|req\.protocol/i);
  });
});
