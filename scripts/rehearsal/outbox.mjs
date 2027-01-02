/**
 * THE REHEARSAL'S OUTBOX: every email the fake provider takes, written to a folder the moment it arrives, so a person
 * walking the rehearsal village reads what the applicant and the reviewers would have been sent, and nothing is sent.
 *
 *   <dir>/NNNN-<lang>-<origin>.json   the provider's request body, as the server sent it
 *   <dir>/NNNN-<lang>-<origin>.html   the letter as a mail client draws it, with who it went to above it
 *   <dir>/index.html                  every letter, newest first: when, to, language, subject
 *
 * The language is read from the words (`languageOfLetter`): the post office sends none with the letter.
 */
import fs from "node:fs";
import path from "node:path";

const ES = /\b(que|para|una|los|las|del|por|gracias|tu|su|usted|aldea|rol|propuesta|conversaci[oó]n|hola|enlace|está|esta|puede)\b/gi;
const EN = /\b(the|and|your|you|for|with|this|thanks|village|role|proposal|conversation|link|can|will)\b/gi;

/** "es" or "en", whichever the letter's words lean to. */
export function languageOfLetter(body) {
  const t = `${body?.subject ?? ""} ${body?.text ?? String(body?.html ?? "").replace(/<[^>]+>/g, " ")}`;
  const es = (t.match(ES) ?? []).length;
  const en = (t.match(EN) ?? []).length;
  return es > en ? "es" : "en";
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function letterPage(body, meta = {}) {
  const to = (Array.isArray(body?.to) ? body.to : [body?.to]).filter(Boolean).join(", ");
  const head = `<div style="font:13px system-ui,sans-serif;background:#f3f4f6;border-bottom:1px solid #d1d5db;padding:10px 14px;color:#111">
<div><b>To:</b> ${esc(to)}</div><div><b>From:</b> ${esc(body?.from)}</div><div><b>Subject:</b> ${esc(body?.subject)}</div>
<div><b>Language:</b> ${esc(meta.lang)} &middot; <b>Kind:</b> ${esc(meta.origin)} &middot; <b>Captured:</b> ${esc(meta.at)} &middot; never sent</div></div>`;
  const inner = body?.html ? String(body.html) : `<pre style="white-space:pre-wrap;font:14px system-ui,sans-serif">${esc(body?.text)}</pre>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(body?.subject)}</title></head><body style="margin:0">${head}<div style="padding:12px">${inner}</div></body></html>`;
}

const tag = (email, name) => (Array.isArray(email.body?.tags) ? email.body.tags.find((x) => x?.name === name)?.value : null) ?? null;

/**
 * Where a letter came from in the server ("open_proposal.confirm") and the key the server sent it under (a crowdpool
 * letter's `cp:<offer>:<event>:<mark>`, K39 b): the post office records both beside the message whose id rides on the
 * `msg` tag, so `lookup(msgId)` reads them from the database, as `{ origin, key }` or the origin alone. Without one,
 * the `kind` tag and no key.
 */
export async function sourceOf(email, lookup) {
  const msg = tag(email, "msg");
  const found = msg && lookup ? await lookup(msg).catch(() => null) : null;
  const row = found !== null && typeof found === "object" ? found : { origin: found, key: null };
  const origin = String(row.origin ?? tag(email, "kind") ?? "letter");
  return { origin: origin.replace(/[^a-z0-9_.-]+/gi, "-").slice(0, 48) || "letter", letterKey: typeof row.key === "string" && row.key !== "" ? row.key : null };
}

/** Watches `mail.emails()` and writes each new one to `dir`. Returns { stop(), letters() }. */
export function writeOutbox(dir, mail, { everyMs = 400, lookup = null } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const written = [];
  let busy = null;
  const flush = () => (busy ??= flushNow().finally(() => (busy = null)));
  const flushNow = async () => {
    const all = mail.emails();
    for (let i = written.length; i < all.length; i++) {
      const e = all[i];
      const lang = languageOfLetter(e.body);
      const { origin, letterKey } = await sourceOf(e, lookup);
      const at = new Date().toISOString();
      const name = `${String(i + 1).padStart(4, "0")}-${lang}-${origin}`;
      fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ at, lang, origin, letterKey, idempotencyKey: e.idempotencyKey, body: e.body }, null, 1));
      fs.writeFileSync(path.join(dir, `${name}.html`), letterPage(e.body, { lang, origin, at }));
      written.push({ n: i + 1, name, at, lang, origin, to: e.body?.to, subject: e.body?.subject });
    }
    if (written.length) {
      const rows = [...written].reverse().map((w) => `<tr><td>${w.n}</td><td>${esc(w.at)}</td><td>${esc([].concat(w.to).join(", "))}</td><td>${w.lang}</td><td>${esc(w.origin)}</td><td><a href="${w.name}.html">${esc(w.subject)}</a></td></tr>`);
      fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><meta charset="utf-8"><title>Outbox</title><body style="font:14px system-ui,sans-serif"><h1>Outbox (${written.length}, never sent)</h1><table border="1" cellpadding="4" style="border-collapse:collapse"><tr><th>#</th><th>when</th><th>to</th><th>lang</th><th>kind</th><th>subject</th></tr>${rows.join("")}</table>`);
    }
  };
  const timer = setInterval(flush, everyMs);
  return {
    flush,
    letters: async () => {
      await flush();
      await flush();
      return written.slice();
    },
    stop: async () => {
      clearInterval(timer);
      await flush();
    },
  };
}
