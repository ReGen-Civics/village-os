/**
 * The preload behind `loopback.mjs`: loaded into a rehearsal child server with `node --import <this file's URL>`, it
 * makes every listen that would take every interface (or names no host) take 127.0.0.1 instead. http and https
 * servers listen through `net.Server`, so this one patch covers the app's server, the hub's, and anything they open.
 */
import net from "node:net";
import { loopbackArgs } from "./loopback.mjs";

const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function loopbackListen(...args) {
  return listen.apply(this, loopbackArgs(args));
};
