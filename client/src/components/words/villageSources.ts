/**
 * WHERE EACH PIECE OF THE VILLAGE'S WORDS IS KEPT, and how it is saved (docs/EDIT_WORDS_SPEC.md section 13; the index and
 * the rules are villageText.ts).
 *
 * ONE ENTRY PER RECORD. A source reads what its record's own editor reads and saves through that editor's own route, so
 * the power it asks for, its limits and its checks are unchanged. A new kind of record joins by adding one entry here;
 * `villageSources.test.ts` holds every save to a route the server's permission matrix lists.
 *
 * A DOOR, NOT A BOX, for a record whose words do something when they change: what people agreed to or voted on, a role or
 * a circle the village consented to, a figure people decide on, a name used everywhere, a quest's steps while some of them ask
 * for proof (rewording one clears those asks), and an event's title, because changing it writes to everybody who said they are
 * coming. Each door says so and leads to the record's own editor.
 */
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import {
  contentVersion,
  fillVars,
  PAGE_SPECS,
  pageSectionKey,
  resolvePageRaw,
  type PageSpec,
  type PageVars,
} from "@shared/pageContent";
import { pageVarsFrom, type PageVarSource } from "@shared/pageContent/vars";
import { GOOD_NEIGHBOR_PAGE_ID, GOOD_NEIGHBOR_WORD, goodNeighborNameFrom } from "@shared/pageContent/goodNeighborName";
import { PROTECTED_PAGES } from "@shared/contentTranslation";
import { withoutBlanks, withPlatformWords, withWords, wordsAt } from "@/lib/pageWords/pageSave";
import { pageEntries, storedPage, type WordEntry } from "@/lib/pageWords/wordIndex";
import { call, type Told } from "./wordsApi";
import type { VillageDoor, VillagePlace, VillageSource } from "./villageText";

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const rowsOf = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRow) : []);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const say = (m: MessageDescriptor): string => i18n._(m);
const seg = encodeURIComponent;

/** Reads on their way, so two sources that need the same record ask for it once. */
const asking = new Map<string, Promise<unknown>>();
/** What a read answered, or null: a power the person does not hold means "nothing here". */
function get(path: string): Promise<unknown> {
  const now = asking.get(path);
  if (now) return now;
  const told = call<unknown>(path)
    .then(r => (r.ok ? r.data : null))
    .finally(() => asking.delete(path));
  asking.set(path, told);
  return told;
}
const send = (method: "PUT" | "PATCH" | "POST", path: string, body: unknown, headers?: Record<string, string>): Promise<Told<unknown>> =>
  call(path, { method, body, ...(headers ? { headers } : {}) });

/** `v` with the value at `path` replaced; everything else is handed back as it was read. */
function withAt(v: unknown, path: readonly (string | number)[], next: string): unknown {
  if (path.length === 0) return next;
  const [k, ...rest] = path;
  if (Array.isArray(v)) return v.map((x, i) => (i === k ? withAt(x, rest, next) : x));
  return isRow(v) ? { ...v, [k!]: withAt(v[k as string], rest, next) } : v;
}
const valueAt = (v: unknown, path: readonly (string | number)[]): unknown =>
  path.reduce<unknown>((at, k) => (at && typeof at === "object" ? (at as Row)[k as string] : undefined), v);

/** Every piece of text in a document, with its path. `skip` names the keys that hold machinery (an id, an address, an icon). */
function pieces(v: unknown, skip: ReadonlySet<string>, path: (string | number)[] = []): Array<{ path: (string | number)[]; text: string }> {
  if (typeof v === "string") return v.trim() ? [{ path, text: v }] : [];
  if (Array.isArray(v)) return v.flatMap((x, i) => pieces(x, skip, [...path, i]));
  return isRow(v) ? Object.keys(v).flatMap(k => (skip.has(k) ? [] : pieces(v[k], skip, [...path, k]))) : [];
}

const on =
  (...starts: string[]) =>
  (path: string): boolean =>
    starts.some(s => (s === "/" ? path === "/" : path === s || path.startsWith(`${s}/`)));

/* ------------------------------------------------------------------------------------------------------------------ *
 * The words over the editor, and why a door is a door
 * ------------------------------------------------------------------------------------------------------------------ */

const PLACE = {
  camp: msg({ message: "The camp", context: "edit words: where these words are kept, a gathering of several days" }),
  visit: msg({ message: "Visiting details", context: "edit words: where these words are kept, the visit page's list of ways to visit" }),
  offers: msg({ message: "Work with us details", context: "edit words: where these words are kept" }),
  investor: msg({ message: "Investor summary", context: "edit words: where these words are kept" }),
  faq: msg({ message: "Questions and answers", context: "edit words: where these words are kept, a page's frequent questions" }),
  identity: msg({ message: "The village's name and words", context: "edit words: where these words are kept, the village's own identity" }),
  quest: msg({ message: "Quest", context: "edit words: where these words are kept, one piece of work on the board" }),
  tool: msg({ message: "Tool", context: "edit words: where these words are kept, one of the village's tools" }),
  lesson: msg({ message: "Lesson", context: "edit words: where these words are kept, one training lesson" }),
  badge: msg({ message: "Badge", context: "edit words: where these words are kept" }),
  character: msg({ message: "Character", context: "edit words: where these words are kept, one of the kinds of character a member plays" }),
  event: msg({ message: "Event", context: "edit words: where these words are kept, one gathering in the calendar" }),
  stay: msg({ message: "Place to stay", context: "edit words: where these words are kept, a room or a camping place" }),
  item: msg({ message: "Lending library", context: "edit words: where these words are kept, a thing members borrow" }),
  product: msg({ message: "Contribution", context: "edit words: where these words are kept, a thing people pay for or give to" }),
  role: msg({ message: "Role", context: "edit words: where these words are kept, a role in the village" }),
  circle: msg({ message: "Circle", context: "edit words: where these words are kept, a circle of the village" }),
  season: msg({ message: "Season", context: "edit words: where these words are kept, a season of the village's year" }),
  letter: msg({ message: "The membership letter", context: "edit words: where these words are kept" }),
  leaving: msg({ message: "The leaving policy", context: "edit words: where these words are kept" }),
  paths: msg({ message: "Paths and stages", context: "edit words: where these words are kept, the ways in and the steps of membership" }),
  emails: msg({ message: "The village's emails", context: "edit words: where these words are kept" }),
  team: msg({ message: "Team cards", context: "edit words: where these words are kept, the people shown on the team page" }),
} as const;

const WHY = {
  agreed: msg({ message: "People agree to these words, so they are changed in their own editor and never from the page.", context: "edit words: why the words of a letter, a policy or a rights page are not changed in place" }),
  consented: msg({ message: "The village agreed on this role or circle together. Its own editor keeps the record of what changed.", context: "edit words: why a role's or a circle's words are not changed in place" }),
  mails: msg({ message: "Changing this title writes to everybody who said they are coming, so it is changed in the event's own editor.", context: "edit words: why an event's title is not changed in place" }),
  everywhere: msg({ message: "These words are used all through the app and in emails, so they are changed in one place.", context: "edit words: why the village's name, a path or a stage is not changed in place" }),
  receipts: msg({ message: "People have receipts with this name on them, so it stays. You can change the description here, or make a new one in its editor.", context: "edit words: why the name of a thing people paid for is not changed in place" }),
  dates: msg({ message: "Roles begin and end with a season, so it is changed in the season's own editor.", context: "edit words: why a season's words are not changed in place" }),
  sent: msg({ message: "This is an email the village sends. Its own editor shows it as people receive it.", context: "edit words: why an email's words are not changed in place" }),
  person: msg({ message: "These words are about a person. Their card has its own editor.", context: "edit words: why a team card's words are not changed in place" }),
  ticks: msg({ message: "Some of this quest's steps ask for a photo, a document or words when they are done. Rewording a step here would clear that, so the steps are changed in the quest's own editor.", context: "edit words: why the steps of a quest are not changed in place" }),
  figure: msg({ message: "People decide about money on this figure, so it is changed in its own editor.", context: "edit words: why a price or an investor's figure is not changed in place" }),
  example: msg({ message: "This is an example that came with the platform, and it goes when you add your own. Keep it or replace it in its editor.", context: "edit words: why an example's words are not changed in place" }),
} as const;

const FIELD = {
  title: msg({ message: "Title", context: "edit words: which part of a record these words are" }),
  name: msg({ message: "Name", context: "edit words: which part of a record these words are, the name of a tool or a badge" }),
  subtitle: msg({ message: "Second line", context: "edit words: which part of a record these words are" }),
  description: msg({ message: "Description", context: "edit words: which part of a record these words are" }),
  button: msg({ message: "Button", context: "edit words: which part of a record these words are, the words on its button" }),
  start: msg({ message: "Getting started", context: "edit words: which part of a record these words are, a tool's first steps" }),
  words: msg({ message: "Words", context: "edit words: which part of a record these words are, any other piece" }),
  purpose: msg({ message: "What it is for", context: "edit words: which part of a record these words are" }),
  expect: msg({ message: "What to expect", context: "edit words: which part of a record these words are, the camp page's panel" }),
  host: msg({ message: "Who holds it", context: "edit words: which part of a record these words are, the camp's hosts" }),
  place: msg({ message: "Place", context: "edit words: which part of a record these words are" }),
  day: msg({ message: "What this day is for", context: "edit words: which part of a record these words are, one day of the camp" }),
  schedule: msg({ message: "Schedule", context: "edit words: which part of a record these words are, one time in the camp's schedule" }),
  question: msg({ message: "Question", context: "edit words: which part of a record these words are" }),
  answer: msg({ message: "Answer", context: "edit words: which part of a record these words are" }),
} as const;

/** "Quest, Welcome someone new: Description". Any part may be missing. */
const whereOf = (kind: string, name: string, field: string): string => [name ? `${kind}, ${name}` : kind, field].filter(Boolean).join(": ");
const notEnglish = (locale: string): boolean => locale.split("-")[0] !== "en";
const admin = (tab: string): string => `/admin?tab=${tab}`;
const door = (why: MessageDescriptor, href: string): VillageDoor => ({ why: say(why), href });

/* ------------------------------------------------------------------------------------------------------------------ *
 * The village's pages
 * ------------------------------------------------------------------------------------------------------------------ */

const CONFIG = "/api/game/config";
const CONTENT = "/api/admin/content";
const TRANSLATIONS = "/api/admin/content-translations";
/** An address's row part, as the server reads it: the row's id when the id is an address, else its place. */
const ROW_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

/** The menu, the foot of the page and the words around the app: specs whose words belong to no one page. */
const ON_EVERY_PAGE: readonly string[] = ["site", "app-words"];

async function varsNow(): Promise<PageVars> {
  const config = await get(CONFIG);
  return pageVarsFrom(isRow(config) ? (config as PageVarSource) : {});
}

function pagePlace(spec: PageSpec, stored: Row, e: WordEntry, vars: PageVars): VillagePlace {
  const place: VillagePlace = {
    id: e.id,
    where: whereOf(e.pageLabel, e.rowLabel ?? "", e.at.list ? e.field.label : `${e.sectionLabel}, ${e.field.label}`),
    text: fillVars(e.now, vars),
    raw: e.now,
    page: ON_EVERY_PAGE.includes(spec.id) ? undefined : spec.path,
    everywhere: ON_EVERY_PAGE.includes(spec.id),
    lines: e.field.kind === "long",
    max: e.field.max,
    optional: !!e.field.optional,
    fill: raw => fillVars(raw, vars),
  };
  if (PROTECTED_PAGES.includes(spec.id)) return { ...place, door: door(WHY.agreed, admin("pages")) };
  const section = pageSectionKey(spec);
  const page = async (): Promise<Row | null> => {
    const all = await get(CONTENT);
    return isRow(all) ? storedPage(all, spec) : null;
  };
  // The page as it was when these words were last read: the save names it, so words saved meanwhile are never lost.
  let latest = stored;
  return {
    ...place,
    read: async () => {
      const now = await page();
      if (!now) return null;
      latest = now;
      return wordsAt(spec, now, e.at);
    },
    write: next => {
      // The platform's own words typed back (or put back by Undo) mean "follow the platform", as Reset does in Admin, Pages.
      const doc = next === e.platform && !e.at.list ? withPlatformWords(latest, e.at) : withWords(spec, latest, e.at, next);
      return send("PUT", `${CONTENT}/${seg(section)}`, withoutBlanks(spec, doc), { "x-content-was": contentVersion(latest) });
    },
  };
}

/** The same page's words in another language, where the village has them: saved as that language's words, in the person's name. */
async function translatedPlaces(spec: PageSpec, stored: Row, entries: readonly WordEntry[], vars: PageVars, locale: string): Promise<Map<string, VillagePlace>> {
  const ref = pageSectionKey(spec);
  const url = `${TRANSLATIONS}?kind=page_section&ref=${seg(ref)}&locale=${seg(locale)}`;
  const drafted = new Set<string>();
  const fieldsNow = async (): Promise<Map<string, string>> => {
    const told = await get(url);
    const out = new Map<string, string>();
    for (const f of rowsOf(isRow(told) ? told.fields : null)) {
      const t = f.translation;
      // Words whose English changed since are not what a reader sees: the page shows the English.
      if (!isRow(t) || t.stale === true || !str(t.text)) continue;
      out.set(str(f.field), str(t.text));
      if (t.status !== "approved") drafted.add(str(f.field));
    }
    return out;
  };
  const now = await fieldsNow();
  const raw = resolvePageRaw(spec, stored);
  const out = new Map<string, VillagePlace>();
  for (const e of entries) {
    const list = e.at.list;
    const row = list ? raw[e.at.sectionId]?.lists[list.key]?.[list.index]?.id : undefined;
    const field = list ? `${e.at.sectionId}.${list.key}.${row && ROW_ID.test(row) ? row : list.index}.${e.at.key}` : `${e.at.sectionId}.${e.at.key}`;
    const words = now.get(field);
    if (!words) continue;
    out.set(e.id, {
      ...pagePlace(spec, stored, e, vars),
      id: `${e.id}:${locale}`,
      text: fillVars(words, vars),
      raw: words,
      max: undefined,
      optional: false,
      noUndo: drafted.has(field),
      read: async () => (await fieldsNow()).get(field) ?? null,
      write: next => send("PUT", TRANSLATIONS, { kind: "page_section", ref, field, locale, text: next }),
    });
  }
  return out;
}

const pages: VillageSource = {
  id: "pages",
  on: () => true,
  load: async ({ path, locale, keep }) => {
    const [content, kept, config] = await Promise.all([get(CONTENT), get("/api/admin/page-specs/kept"), varsNow()]);
    if (!isRow(content)) return [];
    const vars: PageVars = { ...config, [GOOD_NEIGHBOR_WORD]: goodNeighborNameFrom(content[pageSectionKey({ id: GOOD_NEIGHBOR_PAGE_ID })]) };
    const specs = [...PAGE_SPECS, ...((isRow(kept) && Array.isArray(kept.specs) ? kept.specs : []) as PageSpec[])];
    const english = !notEnglish(locale);
    const all = await Promise.all(
      specs.map(async spec => {
        const stored = storedPage(content, spec);
        // A link is an address and not words, and nobody reads a section that is switched off.
        const entries = pageEntries(spec, stored).filter(e => e.field.kind !== "link" && !e.hidden && (e.now.trim() || e.id === keep));
        const here = !english && spec.path === path && !PROTECTED_PAGES.includes(spec.id);
        const theirs = here ? await translatedPlaces(spec, stored, entries, vars, locale) : null;
        return entries.map(e => theirs?.get(e.id) ?? { ...pagePlace(spec, stored, e, vars), english: !english });
      })
    );
    return all.flat();
  },
};

/* ------------------------------------------------------------------------------------------------------------------ *
 * Documents: one record the village keeps whole
 * ------------------------------------------------------------------------------------------------------------------ */

const MACHINERY: ReadonlySet<string> = new Set(["id", "icon", "order", "cta_url", "value", "url", "href", "imageUrl", "assistantName"]);

function documentSource(o: {
  id: string;
  on: (path: string) => boolean;
  url: string;
  kind: MessageDescriptor;
  /** What to call the row a piece is in. */
  nameOf: (row: Row) => string;
  skip?: ReadonlySet<string>;
  /** Only the changed top-level key is sent: beside its name, to a route that keeps the rest ("key"), or to that key's own address ("address"). */
  partial?: "key" | "address";
  /** The key of a figure people decide on, and the editor it is changed in. */
  figure?: { key: string; tab: string };
}): VillageSource {
  return {
    id: o.id,
    on: o.on,
    load: async ({ locale }) => {
      const doc = await get(o.url);
      if (!isRow(doc)) return [];
      return pieces(doc, o.skip ?? MACHINERY).map(({ path, text }) => {
        const row = path.length > 2 ? valueAt(doc, path.slice(0, 2)) : null;
        let latest: unknown = doc;
        const base = {
          id: `${o.id}:${path.join(".")}`,
          where: whereOf(say(o.kind), isRow(row) ? o.nameOf(row) : "", ""),
          text,
          raw: text,
          lines: true,
          everyLanguage: notEnglish(locale),
        };
        if (o.figure && path[path.length - 1] === o.figure.key) return { ...base, door: door(WHY.figure, admin(o.figure.tab)) };
        return {
          ...base,
          read: async () => {
            const now = await get(o.url);
            if (now === null) return null;
            latest = now;
            const at = valueAt(now, path);
            return typeof at === "string" ? at : null;
          },
          write: next => {
            const whole = withAt(latest, path, next) as Row;
            const key = String(path[0]);
            if (o.partial === "address") return send("PUT", `${o.url}/${seg(key)}`, whole[key]);
            return send("PUT", o.url, o.partial ? { [key]: whole[key] } : whole);
          },
        } satisfies VillagePlace;
      });
    },
  };
}

const identity: VillageSource = {
  id: "identity",
  on: () => true,
  load: async ({ locale }) => {
    const url = "/api/admin/brand";
    const project = (body: unknown): Row => {
      const p = isRow(body) && isRow(body.brand) ? body.brand.project : null;
      return isRow(p) ? p : {};
    };
    const now = project(await get(url));
    const [vars, config] = await Promise.all([varsNow(), get(CONFIG)]);
    const served = isRow(config) && isRow(config.project) ? config.project : {};
    const places: VillagePlace[] = ["tagline", "heroHeadline", "heroBody", "footerBlurb"].flatMap(k => {
      // A blank box follows the platform's words, which are what the page shows.
      const kept = str(now[k]);
      const raw = kept.trim() ? kept : str(served[k]);
      if (!raw.trim()) return [];
      return [
        {
          id: `identity:${k}`,
          where: say(PLACE.identity),
          text: fillVars(raw, vars),
          raw,
          kept,
          lines: k !== "tagline",
          everywhere: true,
          everyLanguage: notEnglish(locale),
          fill: (typed: string) => fillVars(typed, vars),
          read: async () => {
            const body = await get(url);
            return body === null ? null : str(project(body)[k]);
          },
          write: (next: string) => send("PUT", url, { project: { [k]: next } }),
        } satisfies VillagePlace,
      ];
    });
    for (const k of ["name", "location", "memberName", "commitmentName"])
      if (str(now[k]).trim()) places.push({ id: `identity:${k}`, where: say(PLACE.identity), text: str(now[k]), raw: str(now[k]), door: door(WHY.everywhere, admin("setup")) });
    // The names of the village's tokens, which menus, buttons and sentences all through the app fill in.
    const money = isRow(config) && isRow(config.currency) ? config.currency : {};
    for (const name of Array.from(new Set([str(money.name), str(money.collectiveName), str(isRow(money.value) ? money.value.name : "")])))
      if (name) places.push({ id: `identity:token:${name}`, where: say(PLACE.identity), text: name, raw: name, door: door(WHY.everywhere, admin("tokens")) });
    return places;
  },
};

/* ------------------------------------------------------------------------------------------------------------------ *
 * Rows: many records of one kind, each saved on its own
 * ------------------------------------------------------------------------------------------------------------------ */

interface Field {
  key: string;
  label: MessageDescriptor;
  lines?: boolean;
  optional?: boolean;
  /** A list of lines, each its own piece. */
  list?: boolean;
  max?: number;
  door?: MessageDescriptor;
  /** Why this row's field is a door, when it is one for some rows and not for others. */
  doorFor?: (row: Row) => MessageDescriptor | undefined;
}

function rowSource(o: {
  id: string;
  on: (path: string) => boolean;
  url: string;
  rows: (body: unknown) => Row[];
  key?: string;
  nameKey: string;
  kind: MessageDescriptor;
  fields: readonly Field[];
  put: (id: string) => string;
  /** What is sent for one changed field; only that field unless the route wants the whole record. */
  body?: (row: Row, changed: Row) => Row;
  tab: string;
}): VillageSource {
  const key = o.key ?? "id";
  return {
    id: o.id,
    on: o.on,
    load: async ({ locale, keep }) =>
      o.rows(await get(o.url)).flatMap(row => {
        const id = str(row[key]);
        const example = row.isExample === true || row.is_example === true || row.is_example === 1;
        const place = (f: Field, text: string, at: number | null): VillagePlace => {
          const base: VillagePlace = {
            id: `${o.id}:${id}:${f.key}${at === null ? "" : `.${at}`}`,
            where: whereOf(say(o.kind), f.key === o.nameKey ? "" : str(row[o.nameKey]), say(f.label)),
            text,
            raw: text,
            lines: !!f.lines,
            optional: !!f.optional && at === null,
            max: f.max,
            everyLanguage: notEnglish(locale),
          };
          const why = f.door ?? f.doorFor?.(row);
          if (example) return { ...base, door: door(WHY.example, admin(o.tab)) };
          if (why) return { ...base, door: door(why, admin(o.tab)) };
          let latest = row;
          return {
            ...base,
            read: async () => {
              const now = o.rows(await get(o.url)).find(r => str(r[key]) === id);
              if (!now) return null;
              latest = now;
              const v = at === null ? now[f.key] : (now[f.key] as unknown[] | undefined)?.[at];
              return typeof v === "string" ? v : null;
            },
            write: next => {
              // Asked again of the row as it stands: what makes this a door may have come since the page was read.
              const since = f.doorFor?.(latest);
              if (since) return Promise.resolve({ ok: false, status: 409, code: "door", error: say(since) } as const);
              const value = at === null ? next : (latest[f.key] as unknown[]).map((x, i) => (i === at ? next : x));
              const changed = { [f.key]: value };
              return send("PUT", o.put(seg(id)), o.body ? o.body(latest, changed) : changed);
            },
          };
        };
        return o.fields.flatMap(f => {
          const v = row[f.key];
          if (f.list) return Array.isArray(v) ? v.flatMap((x, i) => (str(x).trim() ? [place(f, str(x), i)] : [])) : [];
          return str(v).trim() || keep === `${o.id}:${id}:${f.key}` ? [place(f, str(v), null)] : [];
        });
      }),
  };
}

const NAME: Field = { key: "name", label: FIELD.name };
const TITLE: Field = { key: "title", label: FIELD.title };
const DESCRIPTION: Field = { key: "description", label: FIELD.description, lines: true, optional: true };
const inBody = (k: string) => (body: unknown) => rowsOf(isRow(body) ? body[k] : null);

/* ------------------------------------------------------------------------------------------------------------------ *
 * The camp: its own words, its days, its schedule and its answers, each in two languages
 * ------------------------------------------------------------------------------------------------------------------ */

const DESK = "/api/camp/desk";
const camp: VillageSource = {
  id: "camp",
  on: on("/camp"),
  load: async ({ locale, keep }) => {
    const desk = await get(DESK);
    if (!isRow(desk)) return [];
    const spanish = locale.toLowerCase().startsWith("es");
    const reread = async (pick: (d: Row) => unknown): Promise<string | null> => {
      const now = await get(DESK);
      const v = isRow(now) ? pick(now) : null;
      return typeof v === "string" ? v : null;
    };
    const out: VillagePlace[] = [];
    /** One field and its Spanish: the one this reader sees. */
    const add = (id: string, where: string, holder: Row, key: string, pick: (d: Row) => Row | undefined, write: (key: string, next: string) => Promise<Told<unknown>>, more: Partial<VillagePlace> = {}) => {
      const k = spanish && (str(holder[`${key}Es`]).trim() || keep === `camp:${id}:${key}Es`) ? `${key}Es` : key;
      const text = str(holder[k]);
      if (!text.trim() && keep !== `camp:${id}:${k}`) return;
      out.push({ id: `camp:${id}:${k}`, where, text, raw: text, english: spanish && k === key && `${key}Es` in holder, read: () => reread(d => pick(d)?.[k]), write: next => write(k, next), ...more });
    };
    const settings = (body: Row) => send("PUT", `${DESK}/settings`, body);
    const kind = say(PLACE.camp);
    add("camp", whereOf(kind, "", say(FIELD.title)), desk, "title", d => d, (_k, next) => settings({ title: next }), { max: 160 });
    const words = isRow(desk.words) ? desk.words : {};
    const LONG = { lines: true, optional: true, max: 6000 };
    const LINE = { optional: true, max: 240 };
    for (const [key, label, more] of [
      ["purpose", FIELD.purpose, LONG],
      ["about", FIELD.expect, LONG],
      ["expect", FIELD.expect, LONG],
      ["host", FIELD.host, LINE],
      ["place", FIELD.place, LINE],
      ["contact", FIELD.words, LINE],
      ["doorLine", FIELD.words, LINE],
    ] as const)
      add("words", whereOf(kind, "", say(label)), words, key, d => (isRow(d.words) ? d.words : undefined), (k, next) => settings({ words: { [k]: next } }), more);
    for (const day of rowsOf(desk.plan))
      add(`day-${str(day.day)}`, whereOf(kind, str(day.day), say(FIELD.day)), day, "text", d => rowsOf(d.plan).find(x => x.day === day.day), (k, next) => send("PUT", `${DESK}/days/${seg(str(day.day))}`, { [k]: next }), { lines: true, optional: true, max: 1200 });
    for (const block of rowsOf(desk.blocks))
      for (const [key, more] of [["title", { max: 140 }], ["text", { lines: true, optional: true, max: 1200 }], ["place", { optional: true, max: 120 }]] as const)
        add(`block-${str(block.id)}`, whereOf(kind, key === "title" ? "" : str(block.title), say(FIELD.schedule)), block, key, d => rowsOf(d.blocks).find(x => x.id === block.id), (k, next) => send("PATCH", `${DESK}/blocks/${seg(str(block.id))}`, { [k]: next }), more);
    for (const a of rowsOf(desk.answers))
      for (const [key, label, more] of [["text", FIELD.question, { max: 240 }], ["answer", FIELD.answer, { lines: true, max: 1200 }]] as const)
        add(`answer-${str(a.id)}`, whereOf(kind, "", say(label)), a, key, d => rowsOf(d.answers).find(x => x.id === a.id), (k, next) => send("POST", `${DESK}/answers`, { id: a.id, [k]: next }), more);
    return out;
  },
};

/* ------------------------------------------------------------------------------------------------------------------ *
 * Doors: found, and changed in their own editor
 * ------------------------------------------------------------------------------------------------------------------ */

function doorSource(o: { id: string; on: (path: string) => boolean; url: string; kind: MessageDescriptor; why: MessageDescriptor; href: string; pick?: (body: unknown) => unknown; skip?: readonly string[]; named?: (body: unknown) => Array<{ name: string; row: unknown; kind?: MessageDescriptor }>; only?: boolean }): VillageSource {
  const skip = new Set([...Array.from(MACHINERY), "status", "key", "color", "layer", "decidesBy", "type", ...(o.skip ?? [])]);
  return {
    id: o.id,
    on: o.on,
    only: o.only,
    load: async () => {
      const body = await get(o.url);
      if (body === null) return [];
      const groups = o.named ? o.named(body) : [{ name: "", row: o.pick ? o.pick(body) : body, kind: undefined }];
      return groups.flatMap(({ name, row, kind }, g) =>
        pieces(row, skip).map(({ path, text }) => ({ id: `${o.id}:${g}:${path.join(".")}`, where: whereOf(say(kind ?? o.kind), name, ""), text, raw: text, door: door(o.why, o.href) }) satisfies VillagePlace)
      );
    },
  };
}

/** The module a record belongs to: with it off there is nothing to read, and its route answers 404. */
const MODULE_OF: Readonly<Record<string, string>> = { camp: "camp", tools: "tools", badges: "badges", events: "events", stays: "stays", library: "library", products: "commerce", emails: "comms" };

async function isOn(module: string): Promise<boolean> {
  const answer = await get("/api/modules");
  return rowsOf(isRow(answer) ? answer.modules : null).some(m => m.id === module);
}
const whileOn = (s: VillageSource): VillageSource => {
  const module = MODULE_OF[s.id];
  return module ? { ...s, load: async cx => ((await isOn(module)) ? s.load(cx) : []) } : s;
};

/** Every record whose words a page shows. The order is the order places are offered in when two hold the same words. */
export const VILLAGE_SOURCES: readonly VillageSource[] = [
  camp,
  pages,
  identity,
  documentSource({ id: "visit", on: on("/visit", "/", "/stay"), url: "/api/admin/visit-config", kind: PLACE.visit, nameOf: r => str(r.title), figure: { key: "cost", tab: "pages" } }),
  documentSource({ id: "offers", on: on("/work-with-us", "/propose"), url: "/api/admin/work-with-us-config", kind: PLACE.offers, nameOf: r => str(r.title), partial: "key" }),
  documentSource({ id: "investor", on: on("/investor"), url: "/api/admin/investor-summary", kind: PLACE.investor, nameOf: r => str(r.label), skip: new Set(["id", "icon", "cta_url"]), figure: { key: "value", tab: "investor-summary" } }),
  documentSource({ id: "faqs", on: on("/investor", "/steward", "/resident", "/prosperity"), url: "/api/admin/faqs", kind: PLACE.faq, nameOf: r => str(r.question), partial: "address" }),
  rowSource({
    id: "quests", on: on("/quests", "/", "/path"), url: "/api/quests", rows: b => rowsOf(b), nameKey: "title", kind: PLACE.quest, tab: "quests-admin", put: id => `/api/admin/quests/${id}`,
    fields: [TITLE, { key: "subtitle", label: FIELD.subtitle, optional: true }, DESCRIPTION, ...["impact", "story", "firstStep", "deliverable", "duration"].map(key => ({ key, label: FIELD.words, lines: true, optional: true })), { key: "steps", label: FIELD.words, list: true, doorFor: row => (Array.isArray(row.stepNeeds) && row.stepNeeds.includes(true) ? WHY.ticks : undefined) }, { key: "tips", label: FIELD.words, list: true }],
  }),
  rowSource({ id: "tools", on: on("/tools"), url: "/api/admin/tools", rows: inBody("tools"), nameKey: "name", kind: PLACE.tool, tab: "tools-admin", put: id => `/api/admin/tools/${id}`, fields: [NAME, { key: "purpose", label: FIELD.purpose, lines: true }, DESCRIPTION, { key: "ctaLabel", label: FIELD.button }, { key: "gettingStarted", label: FIELD.start, lines: true, optional: true }] }),
  rowSource({ id: "training", on: on("/training", "/path"), url: "/api/admin/training-modules", rows: b => rowsOf(b), nameKey: "title", kind: PLACE.lesson, tab: "training-modules", put: id => `/api/admin/training-modules/${id}`, fields: [TITLE, DESCRIPTION] }),
  rowSource({ id: "badges", on: on("/badges"), url: "/api/admin/badges", rows: inBody("badges"), nameKey: "name", kind: PLACE.badge, tab: "badges-admin", put: id => `/api/admin/badges/${id}`, fields: [NAME, DESCRIPTION] }),
  // The route keeps a character whole, so its other words go back exactly as they were read.
  rowSource({
    id: "characters", on: on("/apply", "/roles", "/profile/characters", "/visitor/characters"), url: "/api/admin/archetypes", rows: inBody("archetypes"), key: "key", nameKey: "name", kind: PLACE.character, tab: "setup", put: id => `/api/admin/archetypes/${id}`,
    fields: [NAME, { key: "subtitle", label: FIELD.subtitle, optional: true }, { key: "blurb", label: FIELD.description, lines: true, optional: true }, { key: "examples", label: FIELD.words, list: true }],
    body: (row, changed) => ({ name: row.name, subtitle: row.subtitle, blurb: row.blurb, examples: row.examples, sigil: row.sigil, ...changed }),
  }),
  // A row with a `sourceModule` came from another calendar, which writes over it at its next reading.
  rowSource({ id: "events", on: on("/events"), url: "/api/events", rows: b => inBody("events")(b).filter(r => !r.sourceModule), nameKey: "title", kind: PLACE.event, tab: "events-admin", put: id => `/api/admin/events/${id}`, fields: [{ ...TITLE, door: WHY.mails }, DESCRIPTION] }),
  rowSource({ id: "stays", on: on("/stay"), url: "/api/stays", rows: inBody("accommodations"), nameKey: "name", kind: PLACE.stay, tab: "stays-admin", put: id => `/api/admin/stays/accommodations/${id}`, fields: [NAME, { ...DESCRIPTION, optional: false }] }),
  rowSource({ id: "library", on: on("/library"), url: "/api/library", rows: inBody("items"), nameKey: "name", kind: PLACE.item, tab: "library-admin", put: id => `/api/admin/library/items/${id}`, fields: [NAME, { ...DESCRIPTION, optional: false }] }),
  rowSource({ id: "products", on: on("/contribute"), url: "/api/admin/products", rows: inBody("products"), nameKey: "name", kind: PLACE.product, tab: "products", put: id => `/api/admin/products/${id}`, fields: [{ ...NAME, door: WHY.receipts }, { ...DESCRIPTION, max: 1000 }] }),

  doorSource({ id: "org", on: on("/roles", "/circles", "/map/circles", "/season", "/"), url: "/api/org", kind: PLACE.role, why: WHY.consented, href: admin("org-chart"), skip: ["aliases", "holders", "holderNote"], named: b => [...inBody("circles")(b).map(row => ({ name: str(row.name), row, kind: PLACE.circle })), ...inBody("roles")(b).map(row => ({ name: str(row.name), row }))] }),
  doorSource({ id: "paths", on: on("/", "/apply", "/badges", "/path", "/investor", "/steward", "/resident", "/prosperity"), url: "/api/admin/village-paths", pick: b => (isRow(b) ? b.words : null), kind: PLACE.paths, why: WHY.everywhere, href: admin("paths-stages") }),
  doorSource({ id: "seasons", on: on("/season", "/seasonal-festivals", "/", "/first-walk"), url: "/api/admin/seasons", pick: b => (isRow(b) ? b.seasons : null), kind: PLACE.season, why: WHY.dates, href: admin("season"), skip: ["startsOn", "endsOn", "patternId"] }),
  doorSource({ id: "letter", on: on("/love-letter"), url: "/api/membership-letter", pick: b => (isRow(b) ? { title: b.title, body: b.body } : null), kind: PLACE.letter, why: WHY.agreed, href: admin("pages") }),
  doorSource({ id: "leaving", on: on("/exit-policy", "/rights"), url: "/api/exit-policy", pick: b => (isRow(b) ? b.policy : null), kind: PLACE.leaving, why: WHY.agreed, href: admin("exits-admin") }),
  doorSource({ id: "emails", only: true, on: on("/village-email"), url: "/api/comms/village", kind: PLACE.emails, why: WHY.sent, href: admin("comms-words"), skip: ["state", "source"] }),
  doorSource({ id: "team", on: on("/team"), url: CONTENT, pick: b => (isRow(b) ? b.team : null), kind: PLACE.team, why: WHY.person, href: admin("team"), skip: ["image", "photo"] }),
].map(whileOn);
