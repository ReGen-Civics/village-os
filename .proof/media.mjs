// THROWAWAY: the entrance's own media host, on this machine, over https (the dial takes only https addresses).
import https from "node:https"; import fs from "node:fs"; import { execFileSync } from "node:child_process";
export const MEDIA_PORT = 8443;
export const MAP = [`--host-resolver-rules=MAP media.village.test:443 127.0.0.1:${MEDIA_PORT}`];
export function media() {
  const d = "/tmp/media"; fs.mkdirSync(d, { recursive: true });
  if (!fs.existsSync(`${d}/key.pem`)) execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", `${d}/key.pem`, "-out", `${d}/cert.pem`, "-days", "2", "-subj", "/CN=media.village.test", "-addext", "subjectAltName=DNS:media.village.test"], { stdio: "ignore" });
  const nss = `${process.env.HOME}/.pki/nssdb`; if (!fs.existsSync(`${nss}/cert9.db`)) { fs.mkdirSync(nss, { recursive: true }); execFileSync("certutil", ["-d", `sql:${nss}`, "-N", "--empty-password"]); }
  execFileSync("certutil", ["-d", `sql:${nss}`, "-A", "-t", "C,,", "-n", "media.village.test", "-i", `${d}/cert.pem`]);
  if (!fs.existsSync(`${d}/film.mp4`)) {
    // A slow drift over noise and colour: about the weight of a real clip, and a still taken from it.
    execFileSync("ffmpeg", ["-y", "-f", "lavfi", "-i", "gradients=s=1280x720:c0=0x1c4736:c1=0x87b39a:c2=0xe7d3a6:c3=0x31594a:n=4:speed=0.01:d=12:r=24", "-vf", "noise=alls=14:allf=t", "-c:v", "libx264", "-preset", "veryfast", "-b:v", "2600k", "-pix_fmt", "yuv420p", "-movflags", "+faststart", `${d}/film.mp4`], { stdio: "ignore" });
    execFileSync("ffmpeg", ["-y", "-i", `${d}/film.mp4`, "-frames:v", "1", "-q:v", "4", `${d}/still.jpg`], { stdio: "ignore" });
  }
  const seen = [];
  const s = https.createServer({ key: fs.readFileSync(`${d}/key.pem`), cert: fs.readFileSync(`${d}/cert.pem`) }, (q, r) => {
    seen.push(q.url);
    if (q.url.startsWith("/broken")) { r.writeHead(500); return r.end(); }
    if (q.url.startsWith("/never")) return; // an answer that never comes
    const f = q.url.startsWith("/film") ? "film.mp4" : "still.jpg"; const size = fs.statSync(`${d}/${f}`).size; const type = f.endsWith("mp4") ? "video/mp4" : "image/jpeg";
    const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? ""); const head = { "content-type": type, "accept-ranges": "bytes", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" };
    if (m) { const a = +m[1], z = m[2] ? +m[2] : size - 1; r.writeHead(206, { ...head, "content-range": `bytes ${a}-${z}/${size}`, "content-length": z - a + 1 }); return fs.createReadStream(`${d}/${f}`, { start: a, end: z }).pipe(r); }
    r.writeHead(200, { ...head, "content-length": size }); fs.createReadStream(`${d}/${f}`).pipe(r);
  });
  return new Promise((ok) => s.listen(MEDIA_PORT, "127.0.0.1", () => { console.log(`PROOF media: still ${Math.round(fs.statSync(`${d}/still.jpg`).size / 1024)} KB, film ${Math.round(fs.statSync(`${d}/film.mp4`).size / 1024)} KB`); ok({ seen, stop: () => s.close() }); }));
}
export async function backdrop(v, still = "/still.jpg") {
  await v.dial("entrance.background_video", "https://media.village.test/film.mp4");
  await v.dial("entrance.background_poster", `https://media.village.test${still}`);
}
