/**
 * Crews on a quest page: who is walking this one together.
 *
 * Signed-in only, including the read. A quest page is public and indexable,
 * and who is walking with whom is not something a crawler gets to index.
 *
 * A crew is company, never a shortcut. Every member still claims, submits and
 * is consented to on their own work, so nothing here touches value and the
 * panel says so rather than implying a shared reward.
 */
import { useEffect, useState } from "react";
import { Copy, LogOut, Plus} from "lucide-react";
import { MushroomNetwork } from "@/components/sacred/living";
import { gameFetch } from "@/lib/gameApi";
import { crewCodeFrom, inviteUrl } from "@/lib/crewLinks";
import { Trans, useLingui } from "@lingui/react/macro";
import MicInput from "@/components/form/MicInput";

export interface CrewView {
  id: string;
  questId: string;
  name: string;
  status: string;
  size: number;
  maxSize: number;
  joined?: boolean;
  inviteCode?: string;
  conversationId?: string | null;
  members: { role: string; name: string }[];
}

export default function QuestCrews({
  questId,
  signedIn,
}: {
  questId: string;
  signedIn: boolean;
}) {
  const { t } = useLingui();
  const [crews, setCrews] = useState<CrewView[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [opening, setOpening] = useState(false);

  const load = () => {
    if (!signedIn) return;
    gameFetch(`/api/quests/${encodeURIComponent(questId)}/crews`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setCrews(Array.isArray(d) ? d : []))
      .catch(() => setCrews([]));
  };

  useEffect(load, [questId, signedIn]);

  // Somebody followed an invite link. Join once, then clean the code off the
  // URL so a refresh or a share of THIS page does not carry it onward.
  useEffect(() => {
    if (!signedIn) return;
    const code = crewCodeFrom(window.location.search);
    if (!code) return;
    setBusy(true);
    gameFetch(`/api/crews/join/${encodeURIComponent(code)}`, { method: "POST" })
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        const crewName = d?.name ?? t({ message: "the crew", context: "quest crews, a crew with no name yet, in the line after joining" });
        setNote(r.ok ? (d?.already ? t({ message: "You are already in this crew.", context: "quest crews, after following an invite to a crew you are in" }) : t({ message: `You joined ${crewName}.`, context: "quest crews, after joining a crew" })) : d?.error ?? t({ message: "That invite is no longer open.", context: "quest crews, when an invite link is refused" }));
      })
      .catch(() => setNote(t({ message: "That invite is no longer open.", context: "quest crews, when an invite link is refused" })))
      .finally(() => {
        setBusy(false);
        window.history.replaceState({}, "", window.location.pathname);
        load();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, questId]);

  const create = async () => {
    const clean = name.trim();
    if (!clean) return;
    setBusy(true);
    const r = await gameFetch(`/api/quests/${encodeURIComponent(questId)}/crews`, {
      method: "POST",
      body: JSON.stringify({ name: clean }),
    });
    const d = await r.json().catch(() => null);
    const opened = d?.name ?? t({ message: "Your crew", context: "quest crews, a crew with no name yet, in the line after opening it" });
    setNote(r.ok ? t({ message: `${opened} is open. Send the invite link.`, context: "quest crews, after opening a crew" }) : d?.error ?? t({ message: "That did not work.", context: "quest crews, when opening a crew failed" }));
    setName("");
    setOpening(false);
    setBusy(false);
    load();
  };

  const join = async (crew: CrewView) => {
    if (!crew.inviteCode) return;
    setBusy(true);
    const r = await gameFetch(`/api/crews/join/${encodeURIComponent(crew.inviteCode)}`, {
      method: "POST",
    });
    const joined = crew.name;
    setNote(r.ok ? t({ message: `You joined ${joined}.`, context: "quest crews, after joining a crew" }) : t({ message: "That crew is full.", context: "quest crews, when a crew has no room" }));
    setBusy(false);
    load();
  };

  const leave = async (crew: CrewView) => {
    setBusy(true);
    // Its two siblings above read `r.ok` before they say anything. This one
    // said "You left" on any answer at all, so a refusal left somebody in a
    // crew they had been told they were out of.
    const r = await gameFetch(`/api/crews/${encodeURIComponent(crew.id)}/leave`, { method: "POST" });
    const left = crew.name;
    setNote(r.ok ? t({ message: `You left ${left}.`, context: "quest crews, after leaving a crew" }) : t({ message: `That did not go through. You are still in ${left}.`, context: "quest crews, when leaving a crew failed" }));
    setBusy(false);
    load();
  };

  const copyInvite = async (crew: CrewView) => {
    if (!crew.inviteCode) return;
    const url = inviteUrl(window.location.origin, questId, crew.inviteCode);
    try {
      await navigator.clipboard.writeText(url);
      setNote(t({ message: "Invite link copied.", context: "quest crews, after copying the invite link" }));
    } catch {
      setNote(url);
    }
  };

  if (!signedIn) return null;

  return (
    <div className="bg-card border border-border rounded-2xl shadow-sm p-5">
      <h2 className="font-display text-lg font-bold text-foreground mb-1 flex items-center gap-2">
        <Trans context="QuestCrews, h2"><MushroomNetwork className="w-5 h-5 text-teal-deep" />
        Walk it with a crew
      </Trans></h2>
      <p className="text-sm text-muted-foreground leading-relaxed mb-4">
        <Trans context="QuestCrews, p">A crew is company for the same quest. Everyone still submits their own
        work and is consented to on it.
      </Trans></p>

      {crews === null ? (
        <div className="h-10 rounded-lg bg-muted animate-pulse" aria-busy="true" />
      ) : (
        <>
          <ul className="space-y-3">
            {crews.map((crew) => (
              <li key={crew.id} className="border border-border rounded-xl p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm text-foreground truncate">{crew.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {crew.members.map((m) => m.name).filter(Boolean).join(", ")}
                      {crew.size >= crew.maxSize ? " (full)" : ""}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0">
                    <Trans context="QuestCrews, span">{crew.size} of {crew.maxSize}</Trans>
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 mt-3">
                  {crew.joined ? (
                    <>
                      <button
                        onClick={() => copyInvite(crew)}
                        disabled={busy}
                        className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-lg border border-border text-sm font-semibold text-teal-deep hover:border-teal/40 transition-colors"
                      >
                        <Trans context="QuestCrews, button"><Copy className="w-4 h-4" />
                        Invite link
                      </Trans></button>
                      <button
                        onClick={() => leave(crew)}
                        disabled={busy}
                        className="min-h-11 px-3 inline-flex items-center gap-1.5 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <Trans context="QuestCrews, button"><LogOut className="w-4 h-4" />
                        Leave
                      </Trans></button>
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      <Trans context="QuestCrews, p">Crews open by invitation. Ask someone inside for their link.
                    </Trans></p>
                  )}
                </div>
              </li>
            ))}
          </ul>

          {crews.length === 0 && !opening && (
            <p className="text-sm text-muted-foreground">
              <Trans context="QuestCrews, p">No crew on this quest yet. Start the first one.
            </Trans></p>
          )}

          {opening ? (
            <div className="mt-4 flex flex-col gap-2">
              <label htmlFor="crew-name" className="text-sm font-medium text-foreground">
                <Trans context="QuestCrews, label">Name your crew
              </Trans></label>
              <MicInput
                id="crew-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                placeholder={t({ message: "The Thursday Crew", context: "QuestCrews, placeholder" })}
                className="min-h-11 px-3 rounded-lg border border-border bg-background text-foreground"
              />
              <div className="flex gap-2">
                <button
                  onClick={create}
                  disabled={busy || !name.trim()}
                  className="min-h-11 px-4 rounded-lg bg-primary text-primary-foreground font-semibold disabled:opacity-50"
                >
                  <Trans context="QuestCrews, button">Open the crew
                </Trans></button>
                <button
                  onClick={() => setOpening(false)}
                  className="min-h-11 px-4 rounded-lg text-muted-foreground font-medium"
                >
                  <Trans context="QuestCrews, button">Cancel
                </Trans></button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setOpening(true)}
              disabled={busy}
              className="mt-4 min-h-11 px-4 inline-flex items-center gap-2 rounded-lg border border-border font-semibold text-teal-deep hover:border-teal/40 transition-colors"
            >
              <Trans context="QuestCrews, button"><Plus className="w-4 h-4" />
              Form a crew
            </Trans></button>
          )}
        </>
      )}

      {note && <p className="mt-3 text-sm text-teal-deep">{note}</p>}
    </div>
  );
}
