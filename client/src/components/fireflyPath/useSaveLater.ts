/**
 * The application page's hold on "Save and finish later" (fireflyPath/applySaveLater.ts): the token this tab
 * holds, the draft a resume link opened, and the state of the last save. Kept out of ProposeARole.tsx so the
 * page stays readable in one sitting.
 */
import { useEffect, useRef, useState } from "react";
import type { DraftOpened } from "@shared/applicationDrafts";
import type { DraftToSave, ServerExtras } from "./applySaveLater";
import type { SaveLaterState } from "./SaveLater";

/** The token in the address's fragment (shared/applicationDrafts.ts `tokenFromHash`), read here so the page's chunk carries none of that module. */
function tokenFromHash(hash: string): string | null {
  const m = /^#resume=([A-Za-z0-9_-]{43})$/.exec(hash);
  return m ? m[1] : null;
}

/** Nothing saved yet. */
export const NO_SAVE: SaveLaterState = { saving: false, saved: null, url: null, problem: null };

/** At most one quiet save in this long: the server counts them (shared/applicationDrafts.ts DRAFT_LIMITS). */
const REFRESH_EVERY_MS = 2 * 60_000;

// The saving and opening code loads on first use, so it rides no route's first view (scripts/route-first-view.json).
const later = () => import("./applySaveLater");

/** Keep the token in the address bar's fragment, so a reload of this tab opens the same draft. */
function keepTokenInAddress(token: string) {
  if (typeof window === "undefined") return;
  window.history.replaceState?.(window.history.state, "", `${window.location.pathname}${window.location.search}#resume=${token}`);
}

export function useSaveLater(link: string) {
  const [token, setToken] = useState<string | null>(() => (typeof window === "undefined" ? null : tokenFromHash(window.location.hash)));
  const [opening, setOpening] = useState(token !== null);
  const [opened, setOpened] = useState<{ opened: DraftOpened; files: File[]; extras: ServerExtras } | null>(null);
  const [state, setState] = useState<SaveLaterState>(NO_SAVE);
  const used = useRef(false);
  const last = useRef(0);

  useEffect(() => {
    if (!token || used.current) return;
    used.current = true;
    void later().then((m) => m.openDraft(token)).catch(() => ({ ok: false as const, error: "network" as const })).then((r) => {
      if (r.ok) setOpened({ opened: r.opened, files: r.files, extras: r.extras });
      else {
        setToken(null);
        setState({ ...NO_SAVE, problem: { ok: false, error: r.error } });
      }
      setOpening(false);
    });
    // Opened once, from the address this page arrived on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (d: Omit<DraftToSave, "token" | "link">) => {
    setState((s) => ({ ...s, saving: true, problem: null }));
    const m = await later().catch(() => null);
    if (!m) {
      setState((s) => ({ ...s, saving: false, problem: { ok: false, error: "network" } }));
      return;
    }
    const r = await m.saveDraft({ ...d, token, link });
    if (!r.ok) {
      // A draft the server no longer keeps: the next save starts a new one.
      if (r.error === "gone") setToken(null);
      setState((s) => ({ ...s, saving: false, problem: r }));
      return;
    }
    last.current = Date.now();
    setToken(r.saved.token);
    keepTokenInAddress(r.saved.token);
    setState({ saving: false, saved: r.saved, url: m.resumeUrl(r.saved.token, link, window.location.origin), problem: null, photoLeftOut: r.photoLeftOut });
  };

  /**
   * The words behind a link already made, brought up to date as they walk on, so the link in their inbox never opens an
   * old copy. Quiet: a miss leaves the last "Saved at" standing, which is still true, and the next step tries again.
   */
  const refresh = (d: Omit<DraftToSave, "token" | "link">) => {
    if (!token || opening || Date.now() - last.current < REFRESH_EVERY_MS) return;
    last.current = Date.now();
    void later().then((m) => m.saveDraft({ ...d, token, link })).then((r) => {
      if (r.ok) setState((s) => (s.saved ? { ...s, saved: r.saved, photoLeftOut: r.photoLeftOut } : s));
    }).catch(() => undefined);
  };

  const discard = () => {
    if (token) void later().then((m) => m.discardDraft(token)).catch(() => undefined);
  };

  return { opening, opened, state, save, refresh, discard };
}
