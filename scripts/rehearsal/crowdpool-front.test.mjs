/**
 * The walkable village's front door (crowdpool-front.mjs), tested against a stand-in village on loopback: no database,
 * no build, nothing real.
 *
 *   node --test scripts/rehearsal/crowdpool-front.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { FRONT_PREFIX, landingFor, outboxFile, ROOM_PATH, sameSitePath, signInPage, startFront, TOKEN_KEY, WALK_ACCOUNTS, walkLinks } from "./crowdpool-front.mjs";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { answersBeyondLoopback, LOOPBACK, loopbackArgs, ownAddresses } from "./loopback.mjs";

const PEOPLE = {
  admin: { name: "Ada Admin", email: "admin@example.test", password: "p", token: "t-admin" },
  steward: { name: "Sol Steward", email: "sol@example.test", password: "p", token: "t-steward" },
  rolesOnly: { name: "Rio Roles", email: "rio@example.test", password: "p", token: "t-roles" },
  mixed: { name: "Mira Mixed", email: "mira@example.test", password: "p", token: "t-mixed" },
  cashOnly: { name: "Cass Cash", email: "cass@example.test", password: "p", token: "t-cash" },
  below: { name: "Bo Below", email: "bo@example.test", password: "p", token: "t-below" },
};

test("Rye's three journeys come first, in his order, then the people who answer them", () => {
  assert.deepEqual(WALK_ACCOUNTS.slice(0, 3).map((a) => a.key), ["cashOnly", "mixed", "rolesOnly"]);
  const links = walkLinks("http://127.0.0.1:5880", PEOPLE, "rehearsal-campaign");
  assert.deepEqual(links.map((l) => l.key), ["cashOnly", "mixed", "rolesOnly", "steward", "admin"], "an account the village lacks (signer) is left out, one outside the walk (below) is not listed");
  assert.equal(links[0].signIn, `http://127.0.0.1:5880${FRONT_PREFIX}/as/cashOnly`);
  assert.equal(links[0].lands, "http://127.0.0.1:5880/crowdpool/rehearsal-campaign");
  assert.equal(links[3].lands, `http://127.0.0.1:5880${ROOM_PATH}`);
});

test("each account starts on its own page", () => {
  assert.equal(landingFor("campaign", "a b"), "/crowdpool/a%20b");
  assert.equal(landingFor("room", "x"), "/admin?place=store&view=crowdpool");
  assert.equal(landingFor("admin", "x"), "/admin");
});

test("a next page is a path on this site and nothing else", () => {
  assert.equal(sameSitePath("/crowdpool/x?y=1"), "/crowdpool/x?y=1");
  for (const bad of ["//evil.example.org/", "https://evil.example.org/", "/\\evil.example.org", "javascript:alert(1)", "/a\nb", "", null, 5]) {
    assert.equal(sameSitePath(bad, "/fallback"), "/fallback", JSON.stringify(bad));
  }
});

test("the sign-in page cannot be broken out of by a token or a name", () => {
  const html = signInPage({ token: 'x</script><script>alert(1)</script>"', next: "/crowdpool/x", name: "<b>Bo</b>" });
  assert.equal((html.match(/<\/script>/g) ?? []).length, 1, "only the page's own script element closes");
  assert.ok(html.includes("&lt;b&gt;Bo&lt;/b&gt;"));
  assert.ok(html.includes(JSON.stringify(TOKEN_KEY)));
  assert.ok(html.includes("localStorage.clear()"), "the last account's state is cleared: each account is a different person");
});

test("the outbox serves only a plain file name from its own folder", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cp-front-"));
  try {
    fs.writeFileSync(path.join(dir, "index.html"), "<p>letters</p>");
    fs.writeFileSync(path.join(dir, "0001-en-x.html"), "<p>one</p>");
    assert.equal(outboxFile(dir, ""), path.resolve(dir, "index.html"));
    assert.equal(outboxFile(dir, "0001-en-x.html"), path.resolve(dir, "0001-en-x.html"));
    for (const bad of ["../index.html", "a/0001-en-x.html", "..\\x.html", ".hidden.html", "0002-en-x.html", "x.js"]) assert.equal(outboxFile(dir, bad), null, bad);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** A stand-in village: it answers a sign-in with a fresh token and echoes what reached it. */
async function standIn({ loginWorks = true } = {}) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body });
      if (req.url === "/api/auth/login") {
        const { email } = JSON.parse(body || "{}");
        res.writeHead(loginWorks ? 200 : 429, { "content-type": "application/json" });
        return res.end(JSON.stringify(loginWorks ? { token: `fresh-${email}` } : { error: "slow down" }));
      }
      res.writeHead(200, { "content-type": "application/json", "set-cookie": ["a=1", "b=2"] });
      res.end(JSON.stringify({ path: req.url }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${server.address().port}`, seen, close: () => new Promise((r) => server.close(r)) };
}

test("the front door signs in fresh, passes everything else through, and serves the letters", async () => {
  const village = await standIn();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cp-front-"));
  fs.writeFileSync(path.join(dir, "index.html"), "<p>every letter</p>");
  const front = await startFront({ port: 0, target: village.url, accounts: PEOPLE, slug: "rehearsal-campaign", outboxDir: dir, facts: { campaign: "rehearsal-campaign" } });
  try {
    const index = await (await fetch(`${front.url}${FRONT_PREFIX}/`)).text();
    for (const n of ["Cass Cash", "Mira Mixed", "Rio Roles", "1. Giving just cash", "3. Giving just roles"]) assert.ok(index.includes(n), n);
    assert.ok(!index.includes("t-mixed"), "the index never prints a session");

    const as = await fetch(`${front.url}${FRONT_PREFIX}/as/mixed`);
    const page = await as.text();
    assert.equal(as.status, 200);
    assert.ok(page.includes('"fresh-mira@example.test"'), "a fresh sign-in through the village's own route");
    assert.ok(page.includes('"/crowdpool/rehearsal-campaign"'));
    assert.ok((await (await fetch(`${front.url}${FRONT_PREFIX}/as/steward?next=//evil.example.org/`)).text()).includes(JSON.stringify(ROOM_PATH)), "a foreign next falls back to the account's own page");
    assert.equal((await fetch(`${front.url}${FRONT_PREFIX}/as/nobody`)).status, 404);
    assert.equal((await fetch(`${front.url}${FRONT_PREFIX}/as/__proto__`)).status, 404);

    const through = await fetch(`${front.url}/api/crowdpool/village/x?y=1`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"a":1}' });
    assert.deepEqual(await through.json(), { path: "/api/crowdpool/village/x?y=1" });
    const hit = village.seen.find((s) => s.url === "/api/crowdpool/village/x?y=1");
    assert.equal(hit.method, "POST");
    assert.equal(hit.body, '{"a":1}');
    assert.equal(hit.headers.host, new URL(front.url).host, "the browser's Host is kept, so the village's origin checks see its own address");
    assert.match(hit.headers["x-forwarded-for"], /127\.0\.0\.1$/);

    assert.equal(await (await fetch(`${front.url}${FRONT_PREFIX}/outbox/`)).text(), "<p>every letter</p>");
    assert.equal((await fetch(`${front.url}${FRONT_PREFIX}/outbox/..%2F..%2Fpackage.json`)).status, 404);
  } finally {
    await front.close();
    await village.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a refused sign-in falls back to the stand-up's own session, and says nothing when there is none", async () => {
  const village = await standIn({ loginWorks: false });
  const front = await startFront({ port: 0, target: village.url, accounts: { ...PEOPLE, signer: { name: "Tess Signer", email: "t@example.test", password: "p", token: null } }, slug: "s", outboxDir: null });
  try {
    assert.ok((await (await fetch(`${front.url}${FRONT_PREFIX}/as/cashOnly`)).text()).includes('"t-cash"'));
    assert.equal((await fetch(`${front.url}${FRONT_PREFIX}/as/signer`)).status, 502);
  } finally {
    await front.close();
    await village.close();
  }
});

test("the front door refuses a target that is not this machine", () => {
  assert.throws(() => startFront({ port: 0, target: "https://village.example.org", accounts: PEOPLE, slug: "s" }), /localhost or 127.0.0.1/);
});

test("a child server's listen on every interface, or on no host, is made 127.0.0.1; a named host or a pipe is kept", () => {
  const cb = () => {};
  assert.deepEqual(loopbackArgs([3000, "0.0.0.0", cb]), [3000, LOOPBACK, cb]);
  assert.deepEqual(loopbackArgs([3000, "::", cb]), [3000, LOOPBACK, cb]);
  assert.deepEqual(loopbackArgs([3000, cb]), [3000, LOOPBACK, cb]);
  assert.deepEqual(loopbackArgs([3000]), [3000, LOOPBACK]);
  assert.deepEqual(loopbackArgs(["3000", 511, cb]), ["3000", LOOPBACK, 511, cb]);
  assert.deepEqual(loopbackArgs([]), [0, LOOPBACK]);
  assert.deepEqual(loopbackArgs([{ port: 3000 }, cb]), [{ port: 3000, host: LOOPBACK }, cb]);
  assert.deepEqual(loopbackArgs([{ port: 3000, host: "0.0.0.0" }]), [{ port: 3000, host: LOOPBACK }]);
  for (const kept of [[3000, "::1", cb], [3000, "127.0.0.1"], [{ port: 3000, host: "::1" }], [{ path: "\\\\.\\pipe\\x" }], ["\\\\.\\pipe\\x", cb], [{ fd: 3 }]]) {
    assert.deepEqual(loopbackArgs(kept), kept);
  }
});

test("this machine's own addresses leave out loopback and link-local", () => {
  const got = ownAddresses({
    lo: [{ address: "127.0.0.1", family: "IPv4", internal: true }, { address: "::1", family: "IPv6", internal: true }],
    eth: [{ address: "192.168.1.20", family: "IPv4", internal: false }, { address: "fe80::1", family: "IPv6", internal: false }, { address: "2001:db8::5", family: "IPv6", internal: false }],
  });
  assert.deepEqual(got, ["192.168.1.20", "2001:db8::5"]);
});

/** A child node that listens on 0.0.0.0, with or without the preload; resolves its address once it prints it. */
function childListening(withPreload) {
  const preload = pathToFileURL(path.join(import.meta.dirname, "loopback-only.mjs")).href;
  const code = 'require("http").createServer((q, r) => r.end("ok")).listen(0, "0.0.0.0", function () { console.log(JSON.stringify(this.address())); });';
  const child = spawn(process.execPath, [...(withPreload ? ["--import", preload] : []), "-e", code], { stdio: ["ignore", "pipe", "inherit"] });
  return new Promise((resolve, reject) => {
    child.stdout.once("data", (d) => resolve({ child, address: JSON.parse(String(d).trim().split("\n")[0]) }));
    child.once("error", reject);
    child.once("exit", (c) => reject(new Error(`the child exited ${c} before listening`)));
  });
}

test("with the preload, a server that asks for every interface answers on loopback only", async () => {
  const { child, address } = await childListening(true);
  try {
    assert.equal(address.address, LOOPBACK);
    const reach = await answersBeyondLoopback(address.port);
    assert.deepEqual(reach.answered, [], `it answered on ${reach.answered}`);
  } finally {
    child.kill();
  }
});

test("control: without the preload the same server answers on this machine's other addresses", async (t) => {
  if (ownAddresses().length === 0) return t.skip("this machine has no address but loopback");
  const { child, address } = await childListening(false);
  try {
    assert.equal(address.address, "0.0.0.0");
    const reach = await answersBeyondLoopback(address.port);
    assert.ok(reach.answered.length > 0, "the check could not see a server on every interface, so its silence proves nothing");
  } finally {
    child.kill();
  }
});
