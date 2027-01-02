/**
 * LAUNCH ON HYPHA: the steps in the order that costs the least work, each one
 * green by itself once Base says so.
 *
 * The space's voting numbers come before its people on purpose. A change of
 * them is a vote, and while the founder is the only member one vote passes it.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Check, CircleHelp } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { HYPHA_APP, HYPHA_NEW_SPACE, LAUNCH_PEOPLE, LAUNCH_PERCENT, LAUNCH_STEPS, spaceSlugOf, type HyphaLaunch, type LaunchStepId } from "@shared/hyphaPeople";
import { API_BASE, authHeaders, sendJson } from "@/components/admin/adminApi";
import { authToken } from "@/lib/gameApi";
import { BTN_PRIMARY, BTN_SECONDARY, FIELD, HINT, LABEL, LINK, LINK_DOOR } from "@/components/journey/look";
import { ask } from "../bridgeApi";
import CopyAddress from "../CopyAddress";

const HYPHA_EXAMPLE = `${HYPHA_APP}/en/dho/your-space`;

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

export default function LaunchPart() {
  const { t } = useLingui();
  const key = authToken() ?? "";
  const [data, setData] = useState<HyphaLaunch | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState("");
  const [typed, setTyped] = useState("");
  const [said, setSaid] = useState("");

  const load = useCallback(async () => {
    setBusy("look");
    const got = await ask<HyphaLaunch>(fetch(`${API_BASE}/admin/hypha/launch`, { headers: authHeaders(key) }));
    const ok = got.ok && !!got.body?.steps;
    if (ok) setData(got.body);
    setFailed(!ok);
    setBusy("");
  }, [key]);
  useEffect(() => { void load(); }, [load]);

  /** The address first, then the number Hypha knows it by, so nobody has to go and look for one. */
  const save = async (slug: string) => {
    setBusy("save");
    setSaid("");
    const put = (name: string, value: string) => ask(sendJson(`${API_BASE}/admin/variables/${name}`, key, { value }));
    const first = await put("hypha.org_url", `${HYPHA_APP}/en/dho/${slug}`);
    const found = first.ok ? await ask<{ spaceId: string }>(fetch(`${API_BASE}/admin/hypha/launch/number`, { headers: authHeaders(key) })) : first;
    const last = found.ok ? await put("hypha.space_id", String((found.body as { spaceId: string }).spaceId)) : found;
    if (!last.ok) setSaid(last.reason);
    else setTyped("");
    await load();
  };

  if (!data) {
    return failed ? (
      <p className={HINT}><Trans context="Launch on Hypha, when it would not load">The launch list didn't load.</Trans>{" "}
        <button type="button" className={LINK_DOOR} onClick={() => void load()}><Trans context="Launch on Hypha, button">Try again</Trans></button></p>
    ) : <p className={HINT}><Trans context="Launch on Hypha, while it loads">Reading Base…</Trans></p>;
  }

  const { paste, space: s, subscription: sub, tokens, spaceSlug } = data;
  const on = (path: string) => (spaceSlug ? `${HYPHA_APP}/en/dho/${spaceSlug}${path}` : "");
  const form = (path: string, words: string) => (spaceSlug ? <p><a href={on(path)} target="_blank" rel="noopener noreferrer" className={LINK}>{words}</a></p> : null);
  const percent = LAUNCH_PERCENT;
  const least = LAUNCH_PEOPLE;
  const quorum = s?.quorum ?? 0;
  const unity = s?.unity ?? 0;
  const members = s?.members ?? 0;
  const linked = s?.linked ?? 0;
  const spaceId = data.spaceId;
  const until = sub?.paidUntil ? day(sub.paidUntil) : "";
  const names = (list: string[]) => list.join(", ");
  const made = names(tokens.linked);
  const waiting = names(tokens.waiting);
  const stopped = names(tokens.stopped);
  const slug = spaceSlugOf(typed);
  const done = LAUNCH_STEPS.filter((id) => data.steps[id] === "done").length;
  const all = LAUNCH_STEPS.length;
  const next = LAUNCH_STEPS.find((id) => data.steps[id] !== "done");

  const STEP: Record<LaunchStepId, { title: string; body: ReactNode }> = {
    space: {
      title: t({ message: "Make your space on Hypha", context: "Launch on Hypha, a step" }),
      body: data.steps.space === "done" ? <p><a href={on("/agreements")} target="_blank" rel="noopener noreferrer" className={`${LINK} [overflow-wrap:anywhere]`}>{on("")}</a></p> : (
        <>
          <p><Trans context="Launch on Hypha, how to make a space">Sign in to Hypha, open its new space form, and paste these three. Leave everything else as it is.</Trans></p>
          <p><a href={HYPHA_NEW_SPACE} target="_blank" rel="noopener noreferrer" className={LINK}><Trans context="Launch on Hypha, link to Hypha's form">Open Hypha's new space form</Trans></a></p>
          <CopyAddress plain address={paste.name} label={t({ message: "Name", context: "Launch on Hypha, a value to paste" })} />
          <CopyAddress plain address={paste.purpose} label={t({ message: "Purpose", context: "Launch on Hypha, a value to paste" })} />
          <CopyAddress plain address={paste.slug} label={t({ message: "Link", context: "Launch on Hypha, a value to paste" })} />
        </>
      ),
    },
    number: {
      title: t({ message: "Tell the village which space is yours", context: "Launch on Hypha, a step" }),
      body: data.steps.number === "done" ? <p>{t({ message: `Space ${spaceId}, read from Base.`, context: "Launch on Hypha, the space was found" })}</p> : (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (slug) void save(slug); }}>
          <label htmlFor="hypha-space-address" className={LABEL}><Trans context="Launch on Hypha, label of the address box">Open your space on Hypha and paste its address here</Trans></label>
          {/* textbox-ok: a web address, never spoken */}
          <input id="hypha-space-address" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={HYPHA_EXAMPLE} autoComplete="off" spellCheck={false} className={`${FIELD} text-sm`} />
          {typed.trim() !== "" && !slug && <p className="text-destructive"><Trans context="Launch on Hypha, when the address is not a space's">A space's address has /dho/ in it.</Trans></p>}
          {said && <p role="alert" className="text-destructive">{said}</p>}
          <button type="submit" disabled={!slug || !!busy} className={BTN_PRIMARY}>{busy === "save" ? t({ message: "Asking Hypha…", context: "Launch on Hypha, save button while it works" }) : t({ message: "Save and find its number", context: "Launch on Hypha, button" })}</button>
        </form>
      ),
    },
    voting: {
      title: t({ message: `Set voting to ${percent} and ${percent}`, context: "Launch on Hypha, a step" }),
      body: (
        <>
          <p>{s
            ? t({ message: `Now: ${quorum}% must vote, and ${unity}% of them must say yes.`, context: "Launch on Hypha, how the space votes" })
            : t({ message: "Hypha starts a space at other numbers.", context: "Launch on Hypha, before the space was read" })}</p>
          {s && !s.oneMemberOneVote && <p><Trans context="Launch on Hypha, the space counts votes by tokens">It counts votes by tokens now. Choose 1 Member 1 Vote.</Trans></p>}
          {data.steps.voting !== "done" && <p>{t({ message: `Choose 1 Member 1 Vote, quorum ${percent} and unity ${percent}. Do it while you are the only member: your one vote passes it.`, context: "Launch on Hypha, what to choose" })}</p>}
          {data.steps.voting !== "done" && form("/agreements/create/change-voting-method", t({ message: "Open the Voting Method form", context: "Launch on Hypha, link to Hypha's form" }))}
        </>
      ),
    },
    entry: {
      title: t({ message: "Let people in by invitation", context: "Launch on Hypha, a step" }),
      body: data.steps.entry === "done" ? <p><Trans context="Launch on Hypha, entry is by invitation">Members vote on everyone who asks to join.</Trans></p> : (
        <>
          <p><Trans context="Launch on Hypha, why entry matters">Everyone in the space has a vote, so choose Invite Request. Hypha starts a new space this way.</Trans></p>
          {form("/agreements/create/change-entry-method", t({ message: "Open the Entry Method form", context: "Launch on Hypha, link to Hypha's form" }))}
        </>
      ),
    },
    people: {
      title: t({ message: "Bring your stewards in", context: "Launch on Hypha, a step" }),
      body: (
        <>
          {s && <p>{t({ message: `In the space: ${members}. Of those, linked to someone here: ${linked}.`, context: "Launch on Hypha, who is in the space" })}</p>}
          {data.steps.people !== "done" && <p>{t({ message: `Send each steward the space's address. They press Request Invite, and you vote yes. With ${least} people a vote still passes when one is away.`, context: "Launch on Hypha, how people join" })}</p>}
          {s && linked < members && <p><Trans context="Launch on Hypha, link the people too">Ask them to link their account on their profile here too. You confirm it under People.</Trans></p>}
        </>
      ),
    },
    subscription: {
      title: t({ message: "Keep the space active", context: "Launch on Hypha, a step" }),
      body: (
        <>
          <p>{!sub
            ? t({ message: "A space that runs out can make no proposal and take no vote until it is paid for.", context: "Launch on Hypha, what a subscription is for" })
            : sub.active
              ? until ? t({ message: `Active until ${until}.`, context: "Launch on Hypha, the subscription" }) : t({ message: "Active.", context: "Launch on Hypha, the subscription" })
              : sub.trialLeft
                ? t({ message: "Your first proposal starts a free month.", context: "Launch on Hypha, the subscription" })
                : t({ message: "It has run out. No proposal and no vote works until it is paid for.", context: "Launch on Hypha, the subscription" })}</p>
          {sub && !sub.trialLeft && form("/agreements/create/activate-spaces", t({ message: "Open the Activate Space form", context: "Launch on Hypha, link to Hypha's form" }))}
        </>
      ),
    },
    token: {
      title: t({ message: "Link your first token", context: "Launch on Hypha, a step" }),
      body: (
        <>
          {stopped && <p className="text-destructive">{t({ message: `Stopped, and waiting for a steward: ${stopped}.`, context: "Launch on Hypha, tokens" })}</p>}
          {made && <p>{t({ message: `Linked: ${made}.`, context: "Launch on Hypha, tokens" })}</p>}
          {waiting && <p>{t({ message: `Made here and not on Hypha yet: ${waiting}.`, context: "Launch on Hypha, tokens" })}</p>}
          {!made && <p><Trans context="Launch on Hypha, where tokens are linked">Skip this while your tokens live only in the village. Otherwise open Tokens on this page: it gives the exact settings to choose on Hypha.</Trans></p>}
        </>
      ),
    },
  };

  return (
    <section aria-labelledby="hypha-launch" className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 id="hypha-launch" className="font-semibold text-foreground"><Trans context="Launch on Hypha, h3">Launch on Hypha</Trans></h3>
          <p className={`${HINT} mt-1`}>{t({ message: `${done} of ${all} done. Each step turns green by itself when Base shows it, a few minutes after you do it.`, context: "Launch on Hypha, how far along" })}</p>
        </div>
        <button type="button" disabled={!!busy} className={BTN_SECONDARY} onClick={() => void load()}>{busy === "look" ? t({ message: "Reading Base…", context: "Launch on Hypha, button while it works" }) : t({ message: "Look again", context: "Launch on Hypha, button" })}</button>
      </div>
      <ol className="space-y-3">
        {LAUNCH_STEPS.map((id, i) => {
          const state = data.steps[id];
          return (
            <li key={id} data-step={id} data-state={state} className={`flex gap-3 rounded-xl border px-4 py-3 text-sm ${id === next ? "border-notice/60" : "border-border/60"}`}>
              <span className={`mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${state === "done" ? "border-open/40 bg-open/10 text-open" : "border-border text-muted-foreground"}`} aria-hidden="true">
                {state === "done" ? <Check className="size-4" /> : state === "unread" ? <CircleHelp className="size-4" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1 space-y-2 text-muted-foreground">
                <h4 className="font-semibold text-foreground">
                  {STEP[id].title}
                  <span className="sr-only">{state === "done" ? t({ message: ", done", context: "Launch on Hypha, a step read aloud" }) : state === "unread" ? t({ message: ", not read", context: "Launch on Hypha, a step read aloud" }) : ""}</span>
                </h4>
                {state === "unread" && <p><Trans context="Launch on Hypha, the chain did not answer">Base did not answer, so we cannot tell. Look again in a minute.</Trans></p>}
                {STEP[id].body}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
