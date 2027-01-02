/**
 * LOOPBACK ONLY, for the rehearsal's own child servers. The village's server listens on every interface
 * (server/index.ts: `server.listen(port, "0.0.0.0")`, with no setting to narrow it), and the hub's passes no host,
 * which is every interface too. A rehearsal village holds test accounts with one shared password and one-click
 * sign-in, so it must answer this machine only. `loopback-only.mjs` is the preload that applies `loopbackArgs` inside
 * a child; `answersBeyondLoopback` is the check, from outside, that it held.
 *
 * Pure apart from `answersBeyondLoopback`, which only dials this machine's own addresses.
 */
import net from "node:net";
import os from "node:os";

export const LOOPBACK = "127.0.0.1";

/** Hosts that mean "every interface". */
const EVERY_INTERFACE = new Set(["0.0.0.0", "::", "[::]", ""]);

const isPort = (v) => typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v));

/**
 * The arguments of a `net.Server#listen` call, with a host of every interface, or no host, made 127.0.0.1. A pipe
 * path, a handle, or a host already named (127.0.0.1, ::1, a LAN address someone chose) is left as it is.
 */
export function loopbackArgs(args) {
  const a = [...args];
  if (a.length === 0) return [0, LOOPBACK];
  const first = a[0];
  if (first !== null && typeof first === "object") {
    if ("path" in first || "fd" in first || "_handle" in first || "handle" in first) return a;
    const host = first.host === undefined || first.host === null ? "" : String(first.host);
    return EVERY_INTERFACE.has(host) ? [{ ...first, host: LOOPBACK }, ...a.slice(1)] : a;
  }
  if (!isPort(first)) return a; // a pipe path
  const second = a[1];
  if (typeof second === "string") return EVERY_INTERFACE.has(second) ? [first, LOOPBACK, ...a.slice(2)] : a;
  return [first, LOOPBACK, ...a.slice(1)]; // (port), (port, backlog, cb) or (port, cb): no host was given
}

/** This machine's own addresses other than loopback: IPv4, and IPv6 that is not link-local. */
export function ownAddresses(interfaces = os.networkInterfaces()) {
  const out = [];
  for (const list of Object.values(interfaces)) {
    for (const i of list ?? []) {
      if (i.internal) continue;
      if (i.family === "IPv4" || i.family === 4) out.push(i.address);
      else if ((i.family === "IPv6" || i.family === 6) && !/^fe80:/i.test(i.address)) out.push(i.address);
    }
  }
  return Array.from(new Set(out));
}

/**
 * Which of this machine's own non-loopback addresses answer on `port`. Empty means the server answers on loopback
 * only (or the machine has no other address, which `tried` shows).
 */
export async function answersBeyondLoopback(port, { addresses = ownAddresses(), timeoutMs = 1500 } = {}) {
  const answered = [];
  for (const host of addresses) {
    const ok = await new Promise((resolve) => {
      const s = net.connect({ host, port });
      const done = (v) => {
        s.destroy();
        resolve(v);
      };
      s.setTimeout(timeoutMs, () => done(false));
      s.once("connect", () => done(true));
      s.once("error", () => done(false));
    });
    if (ok) answered.push(host);
  }
  return { tried: addresses, answered };
}
