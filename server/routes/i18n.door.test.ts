/** The door's own words are served beside the whole language, to anybody (server/routes/i18n.ts). */
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import express from "express";
import { afterAll, beforeAll, expect, it } from "vitest";
import { apiBehindEntrance } from "../../shared/entrance";
import { register } from "./i18n";

let server: ReturnType<express.Express["listen"]>;
let base = "";

beforeAll(() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "door-catalog-"));
  fs.mkdirSync(path.join(dir, "door"));
  fs.writeFileSync(path.join(dir, "es.json"), JSON.stringify({ locale: "es", version: "v1", messages: { DOOR_1: ["Entre"], BEHIND: ["Atrás"] }, unreviewed: [] }));
  fs.writeFileSync(path.join(dir, "door", "es.json"), JSON.stringify({ locale: "es", version: "v1", messages: { DOOR_1: ["Entre"] } }));
  const app = express();
  register(app, { catalogDir: dir, pseudoAllowed: () => false });
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());

it("answers the door's sentences alone, checked again on every visit", async () => {
  expect(apiBehindEntrance("/api/i18n/catalog/es/door")).toBe(false);
  const res = await fetch(`${base}/api/i18n/catalog/es/door`);
  expect(await res.json()).toEqual({ locale: "es", version: "v1", messages: { DOOR_1: ["Entre"] } });
  expect(res.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
  const again = await fetch(`${base}/api/i18n/catalog/es/door`, { headers: { "If-None-Match": String(res.headers.get("etag")) } });
  expect(again.status).toBe(304);
});

it("answers an empty catalog for a language nobody offers, and reaches no other file", async () => {
  for (const tag of ["fr", "zz", "..%2Fes", "ids"]) {
    const res = await fetch(`${base}/api/i18n/catalog/${tag}/door`);
    expect(res.status, tag).toBe(200);
    expect(((await res.json()) as { messages: object }).messages, tag).toEqual({});
  }
});
