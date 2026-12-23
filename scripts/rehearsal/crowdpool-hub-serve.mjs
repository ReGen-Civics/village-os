/**
 * JOURNEY F's HUB HALF, part two: run the hub's own server locally, on the scratch hub schema the link helper
 * (crowdpool-hub-link.mjs) wrote, so the walk can draw the hub's page for the shared campaign at 390x844.
 *
 *   node scripts/rehearsal/crowdpool-hub-serve.mjs --hub-worktree <dir> --hub-db mysql://...@127.0.0.1:3307/village_rehearsal_crowdpool_hub
 *     [--port 5876] [--out <dir>]
 *
 * It starts the hub in development mode (its own `tsx server/_core/index.ts`, Vite in the same process) with only the
 * variables it requires (JWT_SECRET, DATABASE_URL) and a port, from the hub's worktree, so no `.env` of the hub's is
 * read unless the worktree carries one, which it refuses. It writes <out>/hub.json { url, pid, port } and keeps the
 * server up until Ctrl-C or its pid is stopped.
 *
 * Guards: the database is a loopback scratch schema with the crowdpool rehearsal's prefix; the worktree holds no
 * `.env` (a real one could point the hub at production); the port is free; DATABASE_URL in this process's own
 * environment is never handed down.
 */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { answersBeyondLoopback } from "./loopback.mjs";

const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
};
const log = (...m) => console.log("[crowdpool-hub-serve]", ...m);

/** Throws unless the hub database is a loopback scratch schema with this rehearsal's prefix. */
export function assertHubDb(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("refusing: the hub database URL does not parse");
  }
  if (u.protocol !== "mysql:" || !["127.0.0.1", "localhost", "::1", "[::1]"].includes(u.hostname)) throw new Error("refusing: the hub database must be a loopback mysql://");
  if (!/^\/village_rehearsal_crowdpool(_[a-z0-9]+)*$/.test(u.pathname)) throw new Error(`refusing: the hub schema must start with village_rehearsal_crowdpool, got ${u.pathname}`);
}

function portIsFree(port) {
  return new Promise((resolve) => {
    const s = net.connect(port, "127.0.0.1");
    s.once("connect", () => {
      s.destroy();
      resolve(false);
    });
    s.once("error", () => resolve(true));
  });
}

async function main() {
  const hub = opt("hub-worktree");
  const db = opt("hub-db");
  const port = Number(opt("port", "5876"));
  const out = path.resolve(opt("out", path.join(process.cwd(), ".rehearsal", "crowdpool-hub")));
  if (!hub || !fs.existsSync(path.join(hub, "server", "_core", "index.ts"))) throw new Error("give --hub-worktree <the hub's worktree>");
  if (!db) throw new Error("give --hub-db <mysql url of the scratch hub schema>");
  assertHubDb(db);
  if (fs.existsSync(path.join(hub, ".env"))) throw new Error(`refusing: ${hub} carries a .env, which could point the hub at a real database`);
  if (!(await portIsFree(port))) throw new Error(`something already listens on 127.0.0.1:${port}; pass --port`);
  fs.mkdirSync(out, { recursive: true });
  const env = { ...process.env };
  delete env.DATABASE_URL;
  // The hub listens on every interface when it names no host; the preload keeps it on 127.0.0.1 (loopback.mjs).
  const child = spawn(process.execPath, ["--import", pathToFileURL(path.join(import.meta.dirname, "loopback-only.mjs")).href, "--import", "tsx", "server/_core/index.ts"], {
    cwd: hub,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...env, NODE_ENV: "development", PORT: String(port), DATABASE_URL: db, JWT_SECRET: "rehearsal-hub-jwt-not-a-real-secret" }, // module-review-ok: a scratch hub's signing secret, never a real one
  });
  const logFile = fs.createWriteStream(path.join(out, "hub.log"));
  child.stdout.pipe(logFile);
  child.stderr.pipe(logFile);
  const url = `http://127.0.0.1:${port}`;
  const until = Date.now() + 180_000;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`the hub exited with ${child.exitCode}; read ${path.join(out, "hub.log")}`);
    try {
      const r = await fetch(url + "/");
      if (r.status < 500) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  const reach = await answersBeyondLoopback(port);
  if (reach.answered.length) {
    child.kill();
    throw new Error(`refusing: the hub answers beyond loopback, on ${reach.answered.join(", ")} port ${port}`);
  }
  log(`the hub answers on loopback only (tried ${reach.tried.length ? reach.tried.join(", ") : "no other address on this machine"})`);
  fs.writeFileSync(path.join(out, "hub.json"), JSON.stringify({ url, pid: child.pid, port, loopbackOnly: true }, null, 1));
  log(`the hub is up at ${url}, pid ${child.pid}; ${path.join(out, "hub.json")}`);
  const stop = () => {
    if (child.exitCode === null) child.kill();
  };
  process.on("SIGINT", () => (stop(), process.exit(130)));
  process.on("SIGTERM", () => (stop(), process.exit(143)));
  await new Promise(() => {});
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main().catch((e) => {
    console.error("[crowdpool-hub-serve] could not run:", e?.message ?? e);
    process.exit(2);
  });
}
