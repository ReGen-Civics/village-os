/**
 * WHICH FORMS A PERSON MAY WRITE BACK TO, AND WHAT WAS WRITTEN (`GET /api/admin/submissions/letters`,
 * shared/formLetter.ts). One read shared by every card on the page, and read again after a letter goes. Until it has
 * answered, or where it does not answer, no card offers a letter: the server decides who may, and this only asks.
 */
import { useEffect, useState } from "react";
import type { FormLettersRead } from "@shared/formLetter";
import { API_BASE, authHeaders } from "./adminApi";

const NONE: FormLettersRead = { mayWrite: [], replies: {} };
const AGAIN = "admin:form-letter";
const FRESH_MS = 3000;
let held: { at: number; token: string; read: Promise<FormLettersRead> } | null = null;

function readLetters(token: string): Promise<FormLettersRead> {
  if (held && held.token === token && Date.now() - held.at < FRESH_MS) return held.read;
  const read = fetch(`${API_BASE}/admin/submissions/letters`, { headers: authHeaders(token), cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((b): FormLettersRead => (Array.isArray(b?.mayWrite) && b.replies && typeof b.replies === "object" ? b : NONE))
    .catch(() => NONE);
  held = { at: Date.now(), token, read };
  return read;
}

/** A letter went, or was tried: every card reads again. */
export function formLetterSent(): void {
  held = null;
  window.dispatchEvent(new CustomEvent(AGAIN));
}

export function useFormLetters(token: string): FormLettersRead {
  const [read, setRead] = useState<FormLettersRead>(NONE);
  useEffect(() => {
    let live = true;
    const load = () => void readLetters(token).then((r) => { if (live) setRead(r); });
    load();
    window.addEventListener(AGAIN, load);
    return () => {
      live = false;
      window.removeEventListener(AGAIN, load);
    };
  }, [token]);
  return read;
}
