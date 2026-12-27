/**
 * The application page's hold on "Save and finish later" (fireflyPath/applySaveLater.ts): the draft a resume link opened,
 * and each role's own link with the state of its last save. A link belongs to the role it was made for: another role
 * starts with none, coming back finds it, and a send removes only the sent role's copy. Kept out of ProposeARole.tsx so
 * the page stays readable in one sitting.
 */
import { useEffect, useRef, useState } from "react";
import type { DraftOpened } from "@shared/applicationDrafts";
import { inAddress } from "./applyAddress";
import type { DraftToSave, ServerExtras } from "./applySaveLater";
import type { SaveLaterState } from "./SaveLater";

/** The token in the address's fragment (shared/applicationDrafts.ts `tokenFromHash`), read here so the page's chunk carries none of that module. */
function tokenFromHash(hash: string): string | null {
  const m = /^#resume=([A-Za-z0-9_-]{43})$/.exec(hash);
  return m ? m[1] : null;
}

/** Nothing saved yet. */
export const NO_SAVE: SaveLaterState = { saving: false, saved: null, url: null, problem: null };

/** One role's private link: its token, and what the page says of its last save. */
interface Copy {
  token: string | null;
  state: SaveLaterState;
}

// The saving and opening code loads on first use, so it rides no route's first view (scripts/route-first-view.json).
const later = () => import("./applySaveLater");

/** A token as the address carries it, in its fragment, so a reload of this tab opens the same draft; none takes it off. */
const hashOf = (token?: string | null) => (token ? `#resume=${token}` : "");
const tokenInAddress = (token?: string | null) => inAddress(() => {}, hashOf(token));

export function useSaveLater(link: string, openRole: string | null) {
  const open = useRef(openRole);
  open.current = openRole;
  /** They forgot their answers on this device: no link goes back into its address until they save again. */
  const forgotten = useRef(false);
  const [arrived] = useState<string | null>(() => (typeof window === "undefined" ? null : tokenFromHash(window.location.hash)));
  const [opening, setOpening] = useState(arrived !== null);
  const [opened, setOpened] = useState<{ opened: DraftOpened; files: File[]; extras: ServerExtras } | null>(null);
  /** What a link that did not open says, until something is saved. */
  const [notOpened, setNotOpened] = useState(NO_SAVE);
  const [copies, setCopies] = useState<Record<string, Copy | undefined>>({});
  const copyOf = (roleId: string | null): Copy => (roleId && copies[roleId]) || { token: null, state: notOpened };
  const put = (roleId: string, c: Copy) => setCopies((all) => ({ ...all, [roleId]: c }));

  useEffect(() => {
    if (!arrived) return;
    let live = true;
    void later().then((m) => m.openDraft(arrived)).catch(() => ({ ok: false as const, error: "network" as const })).then((r) => {
      if (!live) return;
      if (r.ok) {
        setOpened({ opened: r.opened, files: r.files, extras: r.extras });
        put(r.opened.roleId, { token: arrived, state: NO_SAVE });
      } else setNotOpened({ ...NO_SAVE, problem: { ok: false, error: r.error } });
      setOpening(false);
    });
    return () => {
      live = false;
    };
  }, [arrived]);

  /** Save one role's proposal under its own link. True when it was saved. */
  const save = async (d: Omit<DraftToSave, "token" | "link">): Promise<boolean> => {
    const { token, state } = copyOf(d.roleId);
    put(d.roleId, { token, state: { ...state, saving: true, problem: null } });
    const m = await later().catch(() => null);
    const r = m ? await m.saveDraft({ ...d, token, link }) : { ok: false as const, error: "network" as const };
    if (!m || !r.ok) {
      // A draft the server no longer keeps: the next save starts a new one.
      put(d.roleId, { token: !r.ok && r.error === "gone" ? null : token, state: { ...state, saving: false, problem: r } });
      return false;
    }
    // They may have gone on to another role while it saved.
    forgotten.current = false;
    if (open.current === d.roleId) tokenInAddress(r.saved.token);
    put(d.roleId, { token: r.saved.token, state: { saving: false, saved: r.saved, url: m.resumeUrl(r.saved.token, link, window.location.origin), problem: null, photoLeftOut: r.photoLeftOut } });
    setNotOpened(NO_SAVE);
    return true;
  };

  /** Remove the saved copy of the role just sent. */
  const discard = (roleId: string) => {
    const { token } = copyOf(roleId);
    if (token) void later().then((m) => m.discardDraft(token)).catch(() => undefined);
    put(roleId, { token: null, state: NO_SAVE });
    tokenInAddress();
  };

  return {
    opening,
    opened,
    stateOf: (roleId: string | null) => copyOf(roleId).state,
    save,
    discard,
    /** The address follows the role open, with its own link after it, so a reload opens the same proposal. What a card chose was for the role before. */
    show(roleId: string | null) {
      inAddress((q) => {
        for (const n of ["role", "commitment", "split"]) q.delete(n);
        if (roleId) q.set("role", roleId);
      }, hashOf(forgotten.current ? null : copyOf(roleId).token));
    },
    leaveAddress() {
      forgotten.current = true;
      tokenInAddress();
    },
  };
}
