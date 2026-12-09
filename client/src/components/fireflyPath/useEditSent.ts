/**
 * CHANGING A SENT APPLICATION, THE GATE ON THE FORM'S FIRST VIEW (the lead, 8 Dec 2026: "Can we change it that they can
 * edit EVERYTHING and this is accessible in their profile - and that any edits are noted").
 *
 * `?edit=<ref>` opens the form on the application's own answers, read like a resumed draft, and Save goes to its edit
 * door with the files and voice note kept by id. Only this gate is on the form's first view, which has a budget
 * (scripts/route-first-view.json): on `?edit=` it loads fireflyPath/editMode.tsx, whose EditHost holds the state and
 * draws the form with it. A new application draws the form at once, with NOT_EDITING.
 */
import { createElement, useEffect, useMemo, useState, type ComponentType } from "react";
import type { OwnAnswers } from "@/components/fireflyPath/editDoors";
import type { VoiceState } from "@/components/voice/VoiceInvite";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { sendApplication } from "@/components/openProposal/sendParts";
import type * as EditMode from "@/components/fireflyPath/editMode";

/** What the form knows of an edit in progress. */
export interface Edit {
  editing: { ref: string; token: string | null } | null;
  /** The edit's pieces, once they have come. */
  bits: typeof EditMode | null;
  own: OwnAnswers | null;
  resumed: EditMode.Resumed | null;
  loading: boolean;
  failed: boolean;
  /** Drawn in place of the form: it cannot open, or has just been saved. */
  screen: React.ReactNode;
  /** Sends the changed answers. Null once saved; otherwise what to show at the field it names. */
  save: (proposal: Record<string, unknown>, files: File[], voice: VoiceState, signal: AbortSignal, photo?: File | null) => Promise<EditMode.EditRefusal | null>;
}

export const NOT_EDITING: Edit = { editing: null, bits: null, own: null, resumed: null, loading: false, failed: false, screen: null, save: async () => null };

export function EditGate({ form, lastStep }: { form: ComponentType<{ edit: Edit }>; lastStep: number }) {
  const signedIn = !!useOptionalAuth()?.user;
  const editing = useMemo(() => {
    if (typeof window === "undefined") return null;
    const q = new URLSearchParams(window.location.search);
    const ref = (q.get("edit") ?? "").trim();
    return ref ? { ref, token: q.get("token") } : null;
  }, []);
  const [bits, setBits] = useState<typeof EditMode | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (editing) import("@/components/fireflyPath/editMode").then(setBits, () => setFailed(true)); // failed: the form's own Try again reloads
  }, [editing]);
  if (!editing) return createElement(form, { edit: NOT_EDITING });
  if (!bits) return createElement(form, { edit: { ...NOT_EDITING, editing, loading: !failed, failed } });
  return createElement(bits.EditHost, { bits, editing, signedIn, lastStep, form, send: sendApplication });
}
