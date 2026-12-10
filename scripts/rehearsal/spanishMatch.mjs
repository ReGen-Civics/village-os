/**
 * THE VILLAGE'S OWN SPANISH, READ FROM TWO READS OF THE SAME THING: the roles rehearsal village (roles-village.mjs)
 * is given each public read once in English and once with `x-village-locale: es`, and lays the village's approved
 * Spanish over its copy by matching English (what the village says) to Spanish, never by address. So a list that was
 * reordered still lands, and an English line that changed since the Spanish was written finds no Spanish, which is
 * what the live village shows too. Pure: held by rehearsal.test.mjs.
 */

/** Every pair of strings at the same place in `en` and `es` that differ: the village's own translation of each. */
export function englishToSpanish(en, es, into = new Map()) {
  if (typeof en === "string" && typeof es === "string") {
    const a = en.trim();
    const b = es.trim();
    if (a && b && a !== b && !into.has(a)) into.set(a, b);
    return into;
  }
  if (Array.isArray(en) && Array.isArray(es)) {
    for (let i = 0; i < Math.min(en.length, es.length); i++) englishToSpanish(en[i], es[i], into);
    return into;
  }
  if (en && es && typeof en === "object" && typeof es === "object") {
    for (const k of Object.keys(en)) if (k in es) englishToSpanish(en[k], es[k], into);
  }
  return into;
}

/** The whole snapshot's English-to-Spanish words: the lists, each card, its translation overlay and shared words. */
export function spanishOf(snap) {
  const map = new Map();
  const esRoles = new Map((snap.org?.es?.roles ?? []).map((r) => [r.id, r]));
  for (const r of snap.org?.en?.roles ?? []) if (esRoles.has(r.id)) englishToSpanish(r, esRoles.get(r.id), map);
  const esCircles = new Map((snap.org?.es?.circles ?? []).map((c) => [c.id, c]));
  for (const c of snap.org?.en?.circles ?? []) if (esCircles.has(c.id)) englishToSpanish(c, esCircles.get(c.id), map);
  englishToSpanish(snap.foundingTeam?.en, snap.foundingTeam?.es, map);
  englishToSpanish(snap.form?.en, snap.form?.es, map);
  for (const [id, c] of Object.entries(snap.cards ?? {})) {
    const role = (snap.org?.en?.roles ?? []).find((r) => r.id === id) ?? {};
    const t = c.es?.translation;
    if (t?.seat) englishToSpanish(role, t.seat, map);
    if (t?.sections && c.en?.sections) englishToSpanish(c.en.sections, t.sections, map);
    englishToSpanish(c.en?.shared, c.es?.shared, map);
    englishToSpanish(c.en?.villagePay, c.es?.villagePay, map);
  }
  return map;
}


/**
 * One snapshot shape for the seeder, whichever way the file was written: roles-snapshot.mjs keys the cards by role
 * then language ({ id: { en, es } }); an export keyed by language then role ({ en: { id }, es: { id } }) is turned
 * round, and a founding-team or form answer given once (English) is filed under `en`.
 */
export function normalizeSnapshot(snap) {
  const out = { ...snap };
  const c = snap.cards ?? {};
  if (c.en && typeof c.en === "object" && !("sections" in c.en) && !("roleId" in c.en)) {
    const byRole = {};
    for (const lang of Object.keys(c)) for (const [id, card] of Object.entries(c[lang] ?? {})) (byRole[id] ??= {})[lang] = card;
    out.cards = byRole;
  }
  for (const k of ["foundingTeam", "form"]) {
    const v = snap[k];
    if (v && typeof v === "object" && !("en" in v)) out[k] = { en: v };
  }
  out.fetchedAt ??= snap.readAt;
  return out;
}
