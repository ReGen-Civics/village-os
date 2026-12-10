/**
 * EVERY LETTER AN APPLICANT CAN BE SENT, IN ENGLISH AND IN SPANISH, WRITTEN TO HTML FILES AND NEVER SENT.
 *
 * Run by scripts/rehearsal/roles-village.mjs --letters, against the rehearsal village it has just seeded. It does not
 * render templates by hand: it walks made-up applicants through the server's own routes, the same path
 * server/applicationsAdmin.e2e.test.ts proves, and keeps each letter the fake provider takes. So the preview is
 * exactly what the server would send, framed and linked, for these sample people:
 *
 *   yes path        apply, confirm, a new status link, the first reply (invite to book), shortlisted, references
 *                   asked, the final conversation, booked, scored (to the circle), adopted (the decision letter)
 *   no path         apply, confirm, declined (the thank-you letter)
 *   withdrawn       apply, confirm, withdrawn from the status page
 *   personal        apply, confirm, a person's own letter from the board
 *   early proposal  a proposal on a role that opens later (coming soon)
 *   waitlist        a sign-up for a role that opens later
 *
 * once with an applicant whose language is English and once Spanish. <out>/index.html lists every step, the letters
 * it produced in each language side by side, and every step that answered a refusal (itself a finding).
 */
import fs from "node:fs";
import path from "node:path";
import { caller } from "./roles-village.mjs";
import { letterPage } from "./outbox.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ENT = { "&amp;": "&", "&#x3D;": "=", "&#61;": "=" };
const decode = (s) => String(s ?? "").replace(/&amp;|&#x3D;|&#61;/g, (m) => ENT[m]);

function tokenIn(letter, pathPart, param = "token") {
  const hay = `${decode(letter?.body?.text)}\n${decode(letter?.body?.html)}`;
  const m = hay.match(new RegExp(`https?://[^\\s"'<>]*${pathPart.replace(/[/?]/g, (c) => `\\${c}`)}[^\\s"'<>]*`));
  if (!m) return null;
  try {
    return new URL(m[0]).searchParams.get(param);
  } catch {
    return null;
  }
}

export async function writeLetters({ base, village, outbox, out }) {
  const call = caller(base);
  fs.mkdirSync(out, { recursive: true });
  const people = Object.values(village.people);
  const admin = village.people.admin;
  const holderOf = (re) => people.find((p) => (p.holds ?? []).some((h) => re.test(h))) ?? admin;
  const onboarding = holderOf(/human operations|onboarding/i);
  const roles = village.roles;
  const open = roles.find((r) => r.recruiting && !r.comingSoon) ?? roles[0];
  const soon = roles.find((r) => r.comingSoon && !r.futureVenture);
  const form = (await call("GET", "/api/open-proposals/form")).json ?? {};
  const goalId = form.goals?.[0]?.id ?? null;
  // A card's moves must be the role's own outcomes, in its words.
  const chart = (await call("GET", "/api/org", undefined, admin.token)).json?.roles ?? [];
  const ownOf = (roleId) => chart.find((r) => r.id === roleId)?.accountabilities ?? [];
  const steps = [];
  let ip = 10 + (Date.now() % 100);
  const run = Date.now().toString(36).slice(-5);

  const allMail = async () => (await outbox.letters()).length;
  const step = async (lang, name, fn) => {
    const before = await allMail();
    let status = 0;
    let answer = "";
    try {
      let r = await fn();
      // A refusal for asking too fast is the limit, not the step: wait it out once and ask again.
      for (let wait = 0; r?.status === 429 && wait < 2; wait++) {
        console.log(`[letters] ${name}: asked too fast, waiting a minute`);
        await new Promise((ok) => setTimeout(ok, 61_000));
        r = await fn();
      }
      status = r?.status ?? 200;
      answer = r?.text ? r.text.slice(0, 300) : "";
    } catch (e) {
      status = -1;
      answer = String(e?.message ?? e).slice(0, 300);
    }
    await new Promise((r) => setTimeout(r, 600));
    const letters = (await outbox.letters()).slice(before);
    steps.push({ lang, name, status, answer: status >= 300 || status < 0 ? answer : "", letters });
    return letters;
  };
  const lastTo = async (email, re) => {
    const dir = village.outbox;
    const list = (await outbox.letters()).filter((l) => [].concat(l.to).some((t) => String(t).includes(email)) && (!re || re.test(l.subject)));
    const l = list.pop();
    return l ? JSON.parse(fs.readFileSync(path.join(dir, `${l.name}.json`), "utf8")) : null;
  };

  const apply = async (lang, tag, roleId) => {
    const email = `applicant.${tag}.${lang}.${run}@example.test`;
    const from = { "x-forwarded-for": `198.51.100.${ip++}` };
    const name = lang === "es" ? `Prueba Postulante ${tag}` : `Test Applicant ${tag}`;
    const card = { roles: [{ roleId, moves: ownOf(roleId).slice(0, 1).map((text) => ({ text, target: "daily" })), firstMoon: [{ quest: lang === "es" ? "Conocer la tierra" : "Walk the land", doneWhen: "done" }] }], ...(goalId ? { serves: [{ goalId, how: "TEST" }] } : {}), commitmentPct: 50, agreed: { loveLetter: true, nda: true }, terms: { choice: "accept", note: "" } };
    await step(lang, `${tag}: apply`, () => call("POST", "/api/open-proposals", { name, email, locale: lang, roles: [{ roleId, note: "A TEST application." }], why: "A TEST application.", aim: "A TEST aim.", hp: "", card }, "", { ...from, "accept-language": lang }));
    const confirm = await lastTo(email);
    const token = tokenIn(confirm, "/propose-a-role/confirm");
    await step(lang, `${tag}: confirm the address`, () => call("POST", "/api/open-proposals/confirm", { token }, "", from));
    const desk = (await call("GET", "/api/admin/open-proposals", undefined, admin.token)).json;
    const id = String((desk?.proposals ?? []).find((p) => p.email === email)?.id ?? "");
    return { email, id, from };
  };
  const app = (id) => `/api/governance/applications/${id}`;

  for (const lang of ["en", "es"]) {
    // A reviewer may make ten decisions in ten minutes (server/routes/openProposalDecide.ts ACTS_PER_WINDOW), so each
    // language is decided by a different holder of the power: the onboarding lead in English, the steward circle in Spanish.
    const H = (lang === "en" ? onboarding : admin).token;
    // The yes path.
    const A = await apply(lang, "yes", open.id);
    if (A.id) {
      await step(lang, "yes: a new status link", () => call("POST", "/api/application-status/link-again", { email: A.email }, "", A.from));
      await step(lang, "yes: first reply (we picked it up)", () => call("POST", `${app(A.id)}/first-reply`, {}, H));
      await step(lang, "yes: invited to the conversations (invite to book)", () => call("POST", `/api/governance/open-proposals/${A.id}/invite`, { note: "" }, H));
      // Each interviewer books and scores their own conversation, in the order the card names them. The first opens
      // on the invitation; the next ones once the proposal is shortlisted (the board's own order).
      const converse = async (round) => {
        for (const p of people) {
          const card = (await call("GET", `${app(A.id)}/scorecards`, undefined, p.token)).json?.scorecards;
          const iv = card?.mayScore?.interviewId;
          if (!iv) continue;
          const who = p.holds?.[0] ?? p.name;
          await step(lang, `yes: conversation ${round} booked (${who})`, () => call("POST", `${app(A.id)}/interviews/${iv}/booked`, { at: new Date(Date.now() + (round + 1) * 86_400_000).toISOString() }, p.token));
          const entries = (card.criteria ?? []).map((c) => ({ criterionId: c.id, level: "strong", evidence: "TEST evidence." }));
          await step(lang, `yes: conversation ${round} scored (${who})`, () => call("POST", `${app(A.id)}/interviews/${iv}/score`, { entries, gut: { answer: "yes", note: "" } }, p.token));
          return true;
        }
        return false;
      };
      if (!(await converse(1))) steps.push({ lang, name: "yes: booking and scoring", status: -1, answer: "no interviewer was offered a conversation to score", letters: [] });
      await step(lang, "yes: shortlisted", () => call("POST", `${app(A.id)}/shortlist`, { answer: "yes" }, H));
      await step(lang, "yes: references asked", () => call("POST", `${app(A.id)}/references/ask`, {}, H));
      let round = 2;
      for (; round <= 5 && (await converse(round)); round++);
      // The applicant gives two references by the link in the references letter; the onboarding lead follows each up.
      const refs = await lastTo(A.email, lang === "es" ? /referencias/i : /references/i);
      const rt = tokenIn(refs, `/application-status/${A.id}`);
      await step(lang, "yes: references given (by the applicant)", () => call("POST", `/api/application-status/${A.id}/references?token=${encodeURIComponent(rt ?? "")}`, { references: [
        { name: "Test Reference A", email: `ref.a.${lang}.${run}@example.test`, how: "Worked together", signal: "+15555550101" },
        { name: "Test Reference B", email: `ref.b.${lang}.${run}@example.test`, how: "Neighbour", signal: "+15555550102" },
      ] }, "", A.from));
      const walked = (await call("GET", `${app(A.id)}/walkthrough`, undefined, H)).json?.walkthrough;
      for (const r of walked?.references?.list ?? []) {
        await call("POST", `${app(A.id)}/references/${r.id}/claim`, {}, H);
        await step(lang, `yes: reference followed up (${r.name ?? r.id})`, () => call("POST", `${app(A.id)}/references/${r.id}/notes`, { notes: "TEST follow-up notes.", followedUp: true }, H));
      }
      await step(lang, "yes: the final conversation opened", () => call("POST", `${app(A.id)}/final-conversation`, {}, H));
      for (; round <= 6 && (await converse(round)); round++);
      await step(lang, "yes: sent to the circle", () => call("POST", `${app(A.id)}/to-circle`, {}, H));
      // Saved against the revision the decider read, as the board's Terms panel does (TermsWeOffer.tsx).
      const read = (await call("GET", `/api/governance/open-proposals/${A.id}`, undefined, H)).json;
      const expectedRevision = read?.proposal?.offer?.revision ?? read?.offer?.revision ?? 0;
      await step(lang, "yes: different terms offered (counter-offer)", () => call("POST", `/api/governance/open-proposals/${A.id}/terms`, { expectedRevision, words: { allowance: lang === "es" ? "Una asignación pequeña para herramientas." : "A small allowance for tools." } }, H));
      for (const p of people) {
        const r = await call("POST", `/api/governance/open-proposals/${A.id}/consent`, { answer: "consent", comment: "" }, p.token);
        if (r.status < 300) steps.push({ lang, name: `yes: consent (${p.holds?.[0] ?? p.name})`, status: r.status, answer: "", letters: [] });
      }
      // The applicant accepts the changed term from their page, as the board waits for (terms_open otherwise).
      const stLetter = await lastTo(A.email, lang === "es" ? /Dónde|enlace/i : /Where|link/i);
      const st = tokenIn(stLetter, `/application-status/${A.id}`);
      await step(lang, "yes: the applicant accepts the different terms", () => call("POST", `/api/application-status/${A.id}/terms?token=${encodeURIComponent(st ?? "")}`, { replies: { allowance: { choice: "accept", note: "" } } }, "", A.from));
      await step(lang, "yes: adopted (the decision letter)", () => call("POST", `/api/governance/open-proposals/${A.id}/adopt`, {}, H));
    }
    // Not invited, straight from the review.
    const B = await apply(lang, "no", open.id);
    if (B.id) await step(lang, "no: not invited (thank-you letter)", () => call("POST", `/api/governance/open-proposals/${B.id}/not-invited`, { note: "" }, H));
    // Invited, then declined after the conversations were offered.
    const B2 = await apply(lang, "later-no", open.id);
    if (B2.id) {
      await step(lang, "later-no: invited", () => call("POST", `/api/governance/open-proposals/${B2.id}/invite`, { note: "" }, H));
      await step(lang, "later-no: declined (decision letter, no)", () => call("POST", `/api/governance/open-proposals/${B2.id}/decline`, { note: "" }, H));
    }
    // Withdrawn by the applicant from the status page.
    const C = await apply(lang, "withdrawn", open.id);
    if (C.id) {
      await call("POST", "/api/application-status/link-again", { email: C.email }, "", C.from);
      await new Promise((r) => setTimeout(r, 600));
      const status = await lastTo(C.email);
      const token = tokenIn(status, `/application-status/${C.id}`);
      await step(lang, "withdrawn: by the applicant", () => call("POST", `/api/application-status/${C.id}/withdraw?token=${encodeURIComponent(token ?? "")}`, {}, "", C.from));
    }
    // A person's own letter from the board.
    const D = await apply(lang, "personal", open.id);
    if (D.id) {
      const nonce = `n-${lang}-${Date.now()}`;
      await step(lang, "personal: a person's own letter", () => call("POST", `${app(D.id)}/write`, { subject: lang === "es" ? "Una pregunta sobre su propuesta" : "A question about your proposal", body: lang === "es" ? "Gracias por su propuesta. ¿Puede contarnos más sobre su experiencia?" : "Thank you for your proposal. Could you tell us more about your experience?", nonce }, H));
    }
    // An early proposal on a role that opens later, and the waitlist.
    if (soon) {
      await apply(lang, "early", soon.id);
      await step(lang, "waitlist: join for a role that opens later", () => call("POST", "/api/roles/waitlist", { name: lang === "es" ? "Prueba Lista" : "Test Waitlist", email: `waitlist.${lang}.${run}@example.test`, roleIds: [soon.id], roleId: soon.id, letters: true, locale: lang }, "", { "x-forwarded-for": `198.51.100.${ip++}` }));
    } else steps.push({ lang, name: "early proposal and waitlist", status: -1, answer: "no role in the snapshot is coming soon", letters: [] });
  }

  // The gallery: each step, its letters in each language side by side.
  const names = [...new Set(steps.map((s) => s.name))];
  const cell = (s) =>
    !s
      ? "<td>(not run)</td>"
      : `<td>${s.status >= 300 || s.status < 0 ? `<b style="color:#b91c1c">refused ${s.status}</b><br><small>${esc(s.answer)}</small><br>` : ""}${s.letters.map((l) => `<a href="${l.name}.html">${esc(l.subject)}</a> <small>(${l.lang}, ${esc(l.origin)})</small>`).join("<br>") || (s.status < 300 && s.status >= 0 ? "<small>no letter</small>" : "")}</td>`;
  const rows = names.map((n) => `<tr><th align="left">${esc(n)}</th>${cell(steps.find((s) => s.name === n && s.lang === "en"))}${cell(steps.find((s) => s.name === n && s.lang === "es"))}</tr>`);
  fs.writeFileSync(
    path.join(out, "index.html"),
    `<!doctype html><meta charset="utf-8"><title>Applicant letters</title><body style="font:14px system-ui,sans-serif;max-width:1200px"><h1>Every applicant letter, English and Spanish (never sent)</h1><p>Role applied for: ${esc(open?.name)}${soon ? `; opening later: ${esc(soon.name)}` : ""}. Each link opens the letter as captured.</p><table border="1" cellpadding="6" style="border-collapse:collapse"><tr><th>step</th><th>English applicant</th><th>Spanish applicant</th></tr>${rows.join("")}</table>`,
  );
  fs.writeFileSync(path.join(out, "steps.json"), JSON.stringify(steps, null, 1));
  // Each letter also on its own page beside the gallery, so the folder can be shared alone.
  for (const s of steps) for (const l of s.letters) {
    const j = JSON.parse(fs.readFileSync(path.join(village.outbox, `${l.name}.json`), "utf8"));
    fs.writeFileSync(path.join(out, `${l.name}.html`), letterPage(j.body, j));
  }
  const refused = steps.filter((s) => s.status >= 300 || s.status < 0);
  console.log(`[letters] ${steps.length} steps, ${steps.reduce((n, s) => n + s.letters.length, 0)} letters, ${refused.length} refused; ${path.join(out, "index.html")}`);
  return steps;
}

/** The outbox as its folder holds it, for a run against a village that is already up (roles-village.mjs kept it). */
export function folderOutbox(dir) {
  return {
    letters: async () =>
      fs
        .readdirSync(dir)
        .filter((f) => /^\d{4}-.*\.json$/.test(f))
        .sort()
        .map((f) => {
          const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
          return { name: f.replace(/\.json$/, ""), at: j.at, lang: j.lang, origin: j.origin, to: j.body?.to, subject: j.body?.subject };
        }),
  };
}

// node --import tsx scripts/rehearsal/letters.mjs <village folder>   (the --out of a kept roles-village.mjs)
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const dir = path.resolve(process.argv[2] ?? ".rehearsal/roles-village");
  const village = JSON.parse(fs.readFileSync(path.join(dir, "village.json"), "utf8"));
  writeLetters({ base: village.base, village, outbox: folderOutbox(village.outbox), out: path.join(dir, "letters") }).then(
    () => process.exit(0),
    (e) => {
      console.error("[letters]", e?.stack ?? e);
      process.exit(2);
    },
  );
}
