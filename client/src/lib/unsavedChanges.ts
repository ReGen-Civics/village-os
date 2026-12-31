/**
 * ONE PLACE THAT KNOWS WHETHER ANYTHING ON SCREEN IS UNSAVED.
 *
 * The lead (2026-11-11): "A save button should pop up every time I make a
 * change and this should be for every surface so that I don't have to find the
 * save buttons." The floating bar (`components/SaveBar.tsx`) is the visible
 * half. This file is the other half: a small registry every bar writes its
 * change count into, so the things that LEAVE a surface (an Admin tab switch,
 * a link, closing the tab) can ask one question before they go.
 *
 * It is plain module state on purpose. The guard has to answer from places
 * that are not React (a `beforeunload` handler, a capture-phase click
 * listener), and a context would only reach the ones inside its provider.
 *
 * `useDraftDoc` is the small form-state helper for the common case: a surface
 * that loads one document, edits a copy, and saves the copy back. It counts
 * changes per top-level key, compared by value, which is the comparison the
 * org chart already had to learn (an array compared by reference is wrong in
 * both directions).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";

/**
 * Every surface with a save bar, in the order it mounted. A screen can hold
 * more than one (the org chart's circles level also shows the onboarding path
 * editor), and two bars stacked on the bottom edge would hide each other, so
 * the FIRST one mounted draws the bar for all of them: one count, one Save
 * that saves every surface, one Discard. The rest only register.
 */
/**
 * One change, as the bar's list shows it: which field, what it was, what it is now, and the way back to it.
 *
 * WHAT IT HELD IS LEFT OUT UNLESS THE SURFACE GIVES IT, and the row then says only that it changed. Never give a key, a
 * password, a person's own address or a sum somebody is paid.
 */
export interface SaveChange {
  label: string;
  was?: string;
  now?: string;
  /** What the person has typed, for them alone to copy when the page they typed it on closes to them. A function, so nothing shows it that did not ask. */
  typed?: () => string;
  /** The field's id. */
  at?: string;
  /** Opens the tab or section the field is in, when the page draws it only while it is open. */
  open?: () => void;
}
export interface SaveSurface {
  count: number;
  /** Each change by name. A surface that leaves this out is one row in the list: its name and its number. */
  changes?: () => SaveChange[];
  /** Asks before its words are lost, and never saves from the bar: a form whose button starts or adds something. */
  guards?: boolean;
  /** A save of its own is on its way, so the bar holds its buttons until that has landed. */
  busy?: boolean;
  /** This surface has a bar to draw. One that only reports leaves the drawing to the first that does. */
  draws?: boolean;
  /** Surfaces that share one place on the page, so opening another there asks about this one (`confirmLeave`). */
  place?: string;
  save: () => Promise<{ ok: true } | { ok: false; reason?: string; failed?: { label: string; reason: string }[] }>;
  discard: () => void;
  what?: string;
}
/** `trail` is where the person last touched this surface: the field, then everything around it. */
export type DirtySurface = SaveSurface & { id: string; trail?: Element[] };
const surfaces = new Map<string, DirtySurface>();
let touched: Element | null = null;
const listeners = new Set<() => void>();

const LEAVE_QUESTION = msg`You have changes that are not saved yet. Leave and lose them?`;

function emit() {
  listeners.forEach((fn) => fn());
}

/** Record one surface's state. Null removes it. */
export function setSurface(id: string, next: SaveSurface | null) {
  const held = surfaces.get(id);
  const before = held?.count ?? 0;
  if (next) {
    // The count went up on a surface already here, so what was touched last is where this change was made.
    let trail = held?.trail;
    if (held && next.count > before && touched) {
      trail = [];
      for (let el: Element | null = touched; el && el !== document.body; el = el.parentElement) trail.push(el);
    }
    surfaces.set(id, { ...next, id, trail });
  } else surfaces.delete(id);
  // A form that turns into one the bar may not save keeps its number, and the bar still has to be drawn again.
  if (before !== (next?.count ?? 0) || !next || !held?.guards !== !next.guards || !held?.busy !== !next.busy) emit();
}

/** Record how many unsaved changes one surface holds, for a surface with no bar of its own. */
export function setUnsaved(id: string, count: number) {
  if (count <= 0) { setSurface(id, null); return; }
  const cur = surfaces.get(id);
  setSurface(id, { save: async () => ({ ok: true }), discard: () => {}, ...cur, count });
}

/** The surface that draws the bar: the first one still mounted that has a bar to draw. */
export function leaderId(): string | null {
  let first: string | null = null;
  surfaces.forEach((v, k) => { if (v.draws) first ??= k; });
  return first;
}

/** Every surface holding changes the bar can save right now. */
export function dirtySurfaces(): DirtySurface[] {
  const out: DirtySurface[] = [];
  surfaces.forEach((v) => { if (v.count > 0 && !v.guards) out.push(v); });
  return out;
}

/** Surfaces that went by their own save or with the person's yes: nothing of theirs was lost. */
const settled = new Set<string>();
export const settle = (id: string) => { settled.add(id); };
export const wasSettled = (id: string): boolean => settled.has(id);

/** One surface as it is now, or nothing once it has left the page. */
export const surfaceNow = (id: string): DirtySurface | undefined => surfaces.get(id);

/** Every surface, whatever it holds. */
export const everySurface = (): DirtySurface[] => Array.from(surfaces.values());

/** Every unsaved change on screen, across every surface that registered. */
export function unsavedCount(): number {
  let n = 0;
  surfaces.forEach((v) => { n += v.count; });
  return n;
}

export function subscribeUnsaved(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** The person has just said yes to leaving, in this same turn of the page. */
let agreed = false;

/**
 * Ask before leaving. True means go ahead: nothing is unsaved, or the person
 * said to leave anyway. When they leave anyway the registry is cleared, since
 * the surfaces holding those drafts are about to unmount.
 *
 * `only` narrows the question to one surface, by its id or its place, for an
 * act that closes that one and leaves the rest of the page where it is.
 */
export function confirmLeave(only?: string): boolean {
  if (agreed) return true;
  const going = Array.from(surfaces).filter(([k, v]) => v.count > 0 && (!only || k === only || v.place === only));
  if (going.length === 0) return true;
  const go = window.confirm(i18n._(LEAVE_QUESTION));
  if (go) {
    // One move, one question: Admin asks for itself as well, and by then a bar drawn again has counted its words again.
    if (!only) { agreed = true; setTimeout(() => { agreed = false; }, 0); }
    // Zero the counts and keep the registrations: the surfaces are about to
    // unmount and remove themselves, and the bar must not ask twice.
    going.forEach(([k, v]) => { surfaces.set(k, { ...v, count: 0 }); settle(k); });
    emit();
  }
  return go;
}

/** Test seam: forget every registration. */
export function resetUnsavedForTests() {
  surfaces.clear();
  agreed = false;
  emit();
}

let installed = false;
/**
 * The browser-level guard, installed once: closing or reloading the tab, and
 * any same-window link click, ask first while anything is unsaved. The click
 * listener runs in the capture phase on the document, which is before React's
 * own root listener, so a wouter `<Link>` is stopped before it navigates.
 */
export function installLeaveGuard() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("beforeunload", (e) => {
    if (unsavedCount() === 0) return;
    e.preventDefault();
    // Older engines only show the prompt when returnValue is set.
    e.returnValue = "";
  });
  // THE BROWSER'S BACK AND FORWARD. The address has moved by the time a page hears of it, and the router would follow, so
  // lib/pageLocation.ts asks this first. On a no the address is put back before anybody else hears.
  const place = () => window.location.pathname + window.location.search;
  let at = place();
  let href = window.location.href;
  const moved = () => { at = place(); href = window.location.href; };
  for (const kind of ["pushState", "replaceState", "hashchange"]) window.addEventListener(kind, moved);
  window.askBeforeBack = () => {
    const stay = place() !== at && !confirmLeave();
    if (stay) window.history.pushState(window.history.state, "", href);
    else moved();
    return stay;
  };
  const touch = (e: Event) => { if (e.target instanceof Element && !e.target.closest("[data-save-bar]")) touched = e.target; };
  for (const kind of ["input", "change", "click"]) document.addEventListener(kind, touch, true);
  document.addEventListener(
    "click",
    (e) => {
      if (unsavedCount() === 0 || e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      // A link to the same page (a hash, or this same address) leaves nothing.
      const href = a.getAttribute("href") ?? "";
      if (href.startsWith("#")) return;
      if (a.href === window.location.href) return;
      if (a.hasAttribute("data-keeps-draft")) return;
      if (!confirmLeave()) { e.preventDefault(); e.stopPropagation(); }
    },
    true,
  );
}

const waiting = () => dirtySurfaces().reduce((n, v) => n + v.count, 0);
/** Live total of the changes the bar can save, for a component that wants to show it. */
export function useUnsavedTotal(): number {
  const [n, setN] = useState(waiting);
  useEffect(() => {
    const read = () => setN(waiting());
    // Once at the start: a surface that mounted with changes in it reported them before this was listening.
    read();
    return subscribeUnsaved(read);
  }, []);
  return n;
}

let nextId = 0;
/**
 * Register this surface for as long as it is mounted, and say whether it is
 * the one that draws the bar. The registration is dropped on unmount, so a
 * surface that closed cannot keep a guard asking about changes nobody can see.
 */
export function useSaveSurface(surface: SaveSurface): { id: string; leader: boolean } {
  const id = useRef<string>("");
  if (!id.current) id.current = `surface-${++nextId}`;
  const [leader, setLeader] = useState(false);
  useEffect(() => { installLeaveGuard(); }, []);
  // Every render hands the registry the latest handlers, so a save runs on
  // the draft as it is now.
  useEffect(() => { setSurface(id.current, surface); });
  useEffect(() => {
    const check = () => setLeader(leaderId() === id.current);
    check();
    const off = subscribeUnsaved(check);
    return () => { off(); setSurface(id.current, null); };
  }, []);
  return { id: id.current, leader };
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  // Absent and empty read the same on a form: a field the server left out
  // and one the person cleared are both blank.
  const blank = (v: unknown) => v === undefined || v === null || v === "";
  if (blank(a) && blank(b)) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** How many of the keys differ between two objects, by value. */
export function changedKeys<T extends Record<string, unknown>>(loaded: T | null, draft: T | null, keys?: readonly (keyof T)[]): (keyof T)[] {
  if (!loaded || !draft) return [];
  const all = keys ?? Array.from(new Set([...Object.keys(loaded), ...Object.keys(draft)])) as (keyof T)[];
  return all.filter((k) => !same(loaded[k], draft[k]));
}

/**
 * A loaded document and an editable copy of it.
 *
 *   const doc = useDraftDoc(loadedFromServer);
 *   <input value={doc.draft?.name ?? ""} onChange={(e) => doc.patch({ name: e.target.value })} />
 *   <SaveBar count={doc.count} onSave={...} onDiscard={doc.discard} />
 *
 * `accept(saved)` takes what the server answered as the new baseline, which
 * is the only honest moment for the bar to go away.
 */
export function useDraftDoc<T extends Record<string, unknown>>(loaded: T | null, keys?: readonly (keyof T)[]) {
  const [base, setBase] = useState<T | null>(loaded);
  const [draft, setDraft] = useState<T | null>(loaded);
  // A new load replaces both, so the bar never compares against a stale copy.
  // Done while rendering, keyed on the last load seen, so no frame shows the
  // old copy and an edit made in that frame is never overwritten afterwards
  // (the same fix as useSeedFrom in components/admin/ModuleConfigPanels.tsx).
  const [seen, setSeen] = useState<T | null>(loaded);
  if (seen !== loaded) { setSeen(loaded); setBase(loaded); setDraft(loaded); }
  const changed = useMemo(() => changedKeys(base, draft, keys), [base, draft, keys]);
  const patch = useCallback((p: Partial<T>) => setDraft((d) => (d ? { ...d, ...p } : d)), []);
  const discard = useCallback(() => setDraft(base), [base]);
  const accept = useCallback((saved?: T) => { const next = saved ?? draft; setBase(next); setDraft(next); }, [draft]);
  /** The server took `sent`: it is the new baseline, and anything typed since then is still waiting. */
  const saved = useCallback((sent: T) => { setBase(sent); }, []);
  return { base, draft, setDraft, patch, saved, changed, count: changed.length, dirty: changed.length > 0, discard, accept };
}

/**
 * How many changes the box holds against what the server has: the top-level
 * keys of a document, or the entries of a list, that differ by value. A box
 * that no longer parses counts as one change until it does.
 */
export function docChangeCount(baseline: string | null, raw: string): number {
  if (baseline === null) return raw.trim() ? 1 : 0;
  if (raw === baseline) return 0;
  let a: any, b: any;
  try { a = JSON.parse(baseline); b = JSON.parse(raw); } catch { return 1; }
  if (Array.isArray(a) && Array.isArray(b)) {
    let n = Math.abs(a.length - b.length);
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) n++;
    return n;
  }
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    return changedKeys(a, b).length;
  }
  return JSON.stringify(a) === JSON.stringify(b) ? 0 : 1;
}
