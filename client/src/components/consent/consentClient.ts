/**
 * The pages' one way to the consent routes (server/routes/circleConsent.ts).
 * Every call carries the member's token, and a refusal reaches the page as the
 * route's own sentence.
 */
import { authToken } from "@/lib/gameApi";
import type { ClearYesKind, ConsentAnswer, ProposalCard, ProposalView } from "@shared/circleConsent";

export const headers = (): Record<string, string> => {
  const t = authToken();
  return { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) };
};

export type Answer<T> = { ok: true; data: T } | { ok: false; error: string; field?: string };

async function call<T>(path: string, init?: RequestInit): Promise<Answer<T>> {
  try {
    const res = await fetch(path, { headers: headers(), ...init });
    const body = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: String(body?.message ?? body?.error ?? res.status), field: body?.field };
    return { ok: true, data: body as T };
  } catch {
    return { ok: false, error: "offline" };
  }
}

const post = <T>(path: string, body?: unknown) => call<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

export interface Board {
  trial: boolean;
  proposals: ProposalCard[];
}

export interface Start {
  trial: boolean;
  windowHours: number;
  circle: { circleId: string; name: string } | null;
  askedCount: number;
  seats: Array<{ roleId: string; roleName: string }>;
}

export interface ProposalWords {
  title: string;
  what: string;
  why: string;
  changes: string;
  clearYes: ClearYesKind[];
  /** At least one person's yes is needed, as well as reached silence (the lead, 30 Nov 2026). */
  highPriority: boolean;
}

export const fetchBoard = () => call<Board>("/api/consent");
export const fetchMine = () => call<{ trial: boolean; asks: ProposalCard[] }>("/api/consent/mine");
export const fetchStart = () => call<Start>("/api/consent/start");
export const fetchProposal = (id: string) => call<{ proposal: ProposalView }>(`/api/consent/${encodeURIComponent(id)}`);
export const sendProposal = (w: ProposalWords & { proposerRoleId: string }) => post<{ id: string; asked: number }>("/api/consent", w);
export const answerProposal = (id: string, answer: ConsentAnswer, comment: string) => post<{ answer: ConsentAnswer }>(`/api/consent/${encodeURIComponent(id)}/answer`, { answer, comment });
export const commentOn = (id: string, body: string) => post<null>(`/api/consent/${encodeURIComponent(id)}/comment`, { body });
export const markCallHeld = (id: string) => post<null>(`/api/consent/${encodeURIComponent(id)}/call-held`);
export const amendProposal = (id: string, w: ProposalWords) => post<{ round: number; asked: number }>(`/api/consent/${encodeURIComponent(id)}/amend`, w);
export const withdrawProposal = (id: string) => post<null>(`/api/consent/${encodeURIComponent(id)}/withdraw`);

export const NEW_CONSENT_HREF = "/governance/consent/new";
