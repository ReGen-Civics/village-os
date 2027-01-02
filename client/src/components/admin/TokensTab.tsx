/**
 * Admin then Tokens: the registry, and the ONE place a token is named.
 *
 * MOVED OUT OF client/src/pages/Admin.tsx. The monolith ratchet
 * (scripts/check-file-lines.mjs) says the page may only ever get smaller, and
 * this tab is the one this lane was editing, so it is the one that leaves.
 * Everything that changed on the way out, in full:
 *
 *   - the imports at the top of this file, and `export default` on the
 *     function
 *   - a `lifecycles` prop, so the list can follow which modules run here
 *   - each row gained a plain sentence, its slug stated as fixed, and a line
 *     when its module is off
 *   - the governance chip says where a token is MINTED in words
 *   - the mint picker reads the same filtered list the table does
 *   - the lines this lane wrote use `text-muted-foreground` rather than a
 *     Tailwind default gray, because scripts/check-tailwind-gray.mjs starts a
 *     new file at zero
 *
 * The mint, rename, sending, visibility and grant-signing flows moved
 * untouched.
 *
 * Why this tab in particular is worth its own file: it is the surface a
 * founder rebrands through, and the platform has just removed two rival
 * naming boxes from the Setup Wizard that could never win against this
 * registry. Keeping the winner buried mid-monolith is how the losers survived.
 */
import TokenJobsPanel from "./TokenJobsPanel";
import OrgAccountsPanel from "./OrgAccountsPanel";
import MintDesk from "./MintDesk";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { ModuleLifecycle } from "@shared/modules";
import { forgetExamplesCache } from "@/components/ExamplesBanner";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { tokenModule, tokenModuleIsOff, visibleTokens } from "@/components/admin/tokenCatalog";
import TokenMeaningField from "./TokenMeaningField";
import VillageTokensWordField from "./VillageTokensWordField";
import { formatTokenAmount } from "@/lib/tokenAmount";
import { takePrefill } from "@/lib/profilePrefill";
import { Trans, useLingui } from "@lingui/react/macro";
import SaveBar, { type SaveResult } from "@/components/SaveBar";
import { keepTyped } from "@/lib/keepTyped";
import { ChevronDown } from "lucide-react";
import { BTN_PRIMARY, CHIP_SOFT, FIELD, LINK_DOOR, TICK } from "@/components/journey/look";
import CreateOnHypha, { HYPHA_DEFAULT, hyphaBody, hyphaIsOn, hyphaReady } from "@/components/hypha/CreateOnHypha";

/** A value's label in the stacked rows a phone reads; the table's own header carries it from sm up. */
const CELL_LABEL = "block text-xs font-semibold uppercase tracking-wide text-muted-foreground sm:hidden";

/**
 * THE ONE PAGE WHERE A TOKEN IS NAMED.
 *
 * `lifecycles` is the modules map the shell already holds. A module's own
 * token is absent from this list while its module is off, which is the
 * founder's ruling that module tokens are named inside their module and go
 * dark when it is switched off. `visibleTokens` keeps an already-issued one
 * listed anyway, with a line saying its module is off, because the same ruling
 * says the row is never destroyed and a steward answering for somebody's
 * balance has to be able to find it. Null means the map has not arrived: show
 * everything rather than flash a short registry.
 */
export default function TokensTab({ password, lifecycles }: { password: string; lifecycles: Record<string, ModuleLifecycle> | null }) {
  const { t } = useLingui();
  const [tokens, setTokens] = useState<any[]>([]);
  const [mintCap, setMintCap] = useState<number>(0);
  const [players, setPlayers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ slug: "", name: "", kind: "credit", transferable: false });
  /** Asked only while the Hypha module is on. Its default is to make the token there too. */
  const hyphaOn = hyphaIsOn(lifecycles);
  const [hypha, setHypha] = useState(HYPHA_DEFAULT);
  /** The village's own dial for where a new token lives. The form starts there. */
  const [hyphaHome, setHyphaHome] = useState<unknown>(null);
  const [renaming, setRenaming] = useState<{ slug: string; name: string } | null>(null);
  /**
   * The recognition token's name from a ReGen Civics file (ProfileImport.tsx),
   * put in its rename box unsaved. `found: false` says no recognition token
   * here can take a new name, so the words are shown for a founder to place.
   */
  const [handed, setHanded] = useState<{ name: string; found: boolean } | null>(null);

  /*
   * THIS SCREEN SPEAKS WHOLE TOKENS. The ledger does not.
   *
   * Every amount the server sends here is MINOR units, and every token in the
   * registry except Village Voice carries 0 decimals, where the two are the
   * same number. Voice carries 3, so this tab showed a grant of 10 Voice as
   * "10,000" and its Amount box minted 0.010 Voice to a steward who typed 10.
   * The mint box and its grants now live in MintDesk.tsx, converted together
   * there; the issued-to-date figures below are converted here.
   */

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // The grants record is MintDesk's own read (MintDesk.tsx).
      const [tRes, pRes] = await Promise.all([
        fetch(`${API_BASE}/admin/tokens`, { headers: authHeaders(password) }),
        fetch(`${API_BASE}/admin/players`, { headers: authHeaders(password) }),
      ]);
      const t = await tRes.json();
      const p = await pRes.json();
      setTokens(Array.isArray(t.tokens) ? t.tokens : []);
      const name = takePrefill("tokenName");
      if (name) {
        const recognition = (Array.isArray(t.tokens) ? t.tokens : []).find(
          (x: any) => x?.kind === "recognition" && x?.governance === "platform" && !x?.isExample,
        );
        if (recognition) setRenaming({ slug: recognition.slug, name });
        setHanded({ name, found: !!recognition });
      }
      setMintCap(Number(t.mintCapPerCycle) || 0);
      setHyphaHome(t.hyphaHome);
      setPlayers(Array.isArray(p) ? p : []);
    } catch { setTokens([]); }
    setLoading(false);
  }, [password]);

  useEffect(() => { load(); }, [load]);

  const create = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/tokens`, {
        method: "POST",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ ...form, ...hyphaBody(hyphaOn, form.kind, hypha, hyphaHome) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(refusal(data, t({ message: "failed", context: "tokens tab, create refused" })));
      const tokenName = data.token?.name;
      toast.success(t({ message: `Token "${tokenName}" created`, context: "tokens tab, toast after creating a token" }));
      setForm({ slug: "", name: "", kind: "credit", transferable: false });
      setHypha(HYPHA_DEFAULT);
      // The village minting its own token is what retires the example market.
      forgetExamplesCache("exchange");
      load();
    } catch (e: any) { toast.error(e?.message || t({ message: "Create failed", context: "tokens tab, create failed" })); }
  };

  /** The rename, saved from the page's one save bar (components/SaveBar.tsx). */
  const rename = async (): Promise<SaveResult> => {
    if (!renaming) return { ok: true };
    if (!renaming.name.trim()) return { ok: false, reason: t({ message: "A token needs a name.", context: "TokensTab, rename refused" }) };
    try {
      const res = await fetch(`${API_BASE}/admin/tokens/${renaming.slug}`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ name: renaming.name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, reason: refusal(data, t({ message: "Rename failed", context: "TokensTab, rename refused" })) };
      setRenaming(keepTyped<{ slug: string; name: string } | null>(renaming, null));
      setHanded(null);
      load();
      return { ok: true };
    } catch { return { ok: false, reason: t({ message: "Rename failed", context: "TokensTab, rename refused" }) }; }
  };
  const renamingFrom = renaming ? tokens.find((x) => x.slug === renaming.slug)?.name ?? "" : "";

  /**
   * Show or hide a token for members. VISIBILITY ONLY: balances, history and
   * the ledger are untouched, so this is reversible and conservation still
   * proves at boot. Deliberately not called "disable" anywhere a founder can
   * read it — a word that sounds like it stops the economy, attached to a
   * switch that does not, is how somebody hides a token believing they have
   * frozen it.
   */
  /**
   * 0092: open or close member-to-member sending on one token.
   *
   * The server refuses by KIND, so recognition can never be opened from here.
   * The control is rendered only where the server would say yes, and the
   * refusal is surfaced verbatim when a stale panel tries anyway.
   */
  const setSending = async (tok: any, transferable: boolean) => {
    const tokName = tok.name;
    try {
      const res = await fetch(`${API_BASE}/admin/tokens/${tok.slug}`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ transferable }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(refusal(data, t({ message: "failed", context: "tokens tab, create refused" })));
      toast.success(
        transferable
          ? t({ message: `Members can send ${tokName} to each other`, context: "tokens tab, toast after opening sending" })
          : t({ message: `${tokName} stays put. Balances are untouched`, context: "tokens tab, toast after closing sending" }),
      );
      load();
    } catch (e: any) { toast.error(e?.message || t({ message: "Could not change sending", context: "tokens tab, sending switch failed" })); }
  };

  /**
   * 0465: whether a credit token expires at the end of each month for the person first given it (usage credits).
   * The server fixes the answer from the token's first movement and refuses while sending is open; its sentence
   * is shown as it comes.
   */
  const setExpiry = async (tok: any, expires: boolean) => {
    const tokName = tok.name;
    try {
      const res = await fetch(`${API_BASE}/admin/tokens/${tok.slug}`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ expiryPolicy: expires ? "month_end_first_holder" : null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(refusal(data, t({ message: "failed", context: "tokens tab, create refused" })));
      toast.success(
        expires
          ? t({ message: `${tokName} now expires at the end of each month for the person given it. A venture's balance never expires`, context: "tokens tab, toast after setting a token to expire" })
          : t({ message: `${tokName} no longer expires`, context: "tokens tab, toast after clearing a token's expiry" }),
      );
      load();
    } catch (e: any) { toast.error(e?.message || t({ message: "Could not change whether it expires", context: "tokens tab, expiry switch failed" })); }
  };

  const setActive = async (tok: any, active: boolean) => {
    const tokName = tok.name;
    try {
      const res = await fetch(`${API_BASE}/admin/tokens/${tok.slug}`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify({ active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(refusal(data, t({ message: "failed", context: "tokens tab, create refused" })));
      toast.success(
        active
          ? t({ message: `${tokName} is visible to members again`, context: "tokens tab, toast after showing a token" })
          : t({ message: `${tokName} is hidden from members. Balances are untouched`, context: "tokens tab, toast after hiding a token" }),
      );
      load();
    } catch (e: any) { toast.error(e?.message || t({ message: "Could not change visibility", context: "tokens tab, visibility switch failed" })); }
  };

  /* Every token this village runs, module tokens included while their module
     is on. See client/src/components/admin/tokenCatalog.ts for the one
     exception and why it exists. */
  const shown = visibleTokens(tokens, lifecycles);
  // Minting into an example token is refused, and no ledger row exists for
  // one, so it never belongs in the mint picker.
  //
  // Built from `shown` rather than from the full registry: a page that has
  // just left a token off its own list must not then offer to mint into it,
  // and a picker with more tokens in it than the table above is the kind of
  // disagreement that makes a founder distrust both.
  // Gratitude is never minted by hand: it is only sent member to member (Rye,
  // 2026-10-23), and the route refuses it.
  const platformTokens = shown.filter((t) => t.governance === "platform" && !t.isExample && t.slug !== "gratitude");

  const handedName = handed?.name ?? "";
  const mintedHere = t({ message: "Minted here", context: "tokens tab, where a token is minted" });
  const baseMirror = t({ message: "Base mirror, read only", context: "tokens tab, where a token is minted" });
  const wordYes = t({ message: "yes", context: "tokens tab, peer transfers, allowed" });
  const wordNo = t({ message: "no", context: "tokens tab, peer transfers, not allowed" });
  const wordNever = t({ message: "never", context: "tokens tab, peer transfers, never for this kind" });
  const wordShown = t({ message: "Shown", context: "tokens tab, shown to members, on" });
  const wordHidden = t({ message: "Hidden", context: "tokens tab, shown to members, off" });
  const wordExample = t({ message: "example", context: "tokens tab, shown to members, an example token" });
  const wordReadOnly = t({ message: "read-only", context: "tokens tab, shown to members, a token this screen cannot change" });
  return (
    <div>
      {handed && (
        <p className="mb-4 text-sm text-foreground bg-notice/10 border border-notice/40 rounded-lg px-3 py-2">
          {handed.found
            ? t({ message: `The rename box on your recognition token now holds "${handedName}", from your ReGen Civics profile. Nothing is saved until you save it from the bar at the bottom.`, context: "tokens tab, note after a profile hands over a name" })
            : t({ message: `Your ReGen Civics profile names your recognition token "${handedName}". No recognition token here can take a new name yet, so nothing was put in a box.`, context: "tokens tab, note when a profile name has no box to land in" })}
        </p>
      )}
      <div className="mb-6">
        <h2 className="text-xl font-bold text-foreground"><Trans context="TokensTab, h2">Tokens</Trans></h2>
        {/* Three paragraphs of how naming, modules and showing work fold behind one line (admin phone pass, 7 Dec 2026). */}
        <details className="group mt-1">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
            <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
            <Trans context="TokensTab, the fold over the page's three paragraphs on naming, modules and showing">How naming, modules and showing a token work</Trans>
          </summary>
        <p className="text-sm text-muted-foreground mt-1">
          <Trans context="TokensTab, p">Every token this village runs, and the one place any of them is named.
          Renaming one here renames it everywhere it appears, wallet to public
          pages, and no other screen carries a second box for the same name. A
          token's <strong>slug</strong> is fixed from the day it is created:
          history is keyed on it and is never re-denominated.
          <br />
          <span className="mt-1 inline-block">
            A module's own token is listed while that module is on. Switch the
            module off and its token leaves this list, and every balance stays
            exactly where it is.
          </span>
          <br />
          <span className="mt-1 inline-block">
            <strong>Shown to members</strong> hides a token from member-facing pages and
            nothing more. Balances, history and the ledger are untouched, so hiding one
            is reversible and takes nothing away from anybody who holds it. It does not
            stop a mint rule from paying. To stop issuance, pause the rule in the Mint.
          </span></Trans>
        </p>
        </details>
      </div>
      <SaveBar
        count={renaming && renaming.name.trim() !== renamingFrom ? 1 : 0}
        onSave={rename}
        onDiscard={() => { setRenaming(null); setHanded(null); }}
        what={t({ message: "the token's new name", context: "TokensTab, what the save bar saves" })}
      />
      <VillageTokensWordField password={password} />
      <TokenJobsPanel password={password} />
      <OrgAccountsPanel password={password} />
      {loading ? <div className="text-center py-12 text-muted-foreground"><Trans context="TokensTab, div">Loading...</Trans></div> : (
        <div className="space-y-6">
          {/* Under 640px the table becomes stacked rows, each value under its label (admin phone pass, 7 Dec 2026:
              a 1135px table sat in a 316px box). From sm up it is the table it always was. */}
          <div className="border border-border rounded-xl overflow-hidden">
            <table className="block w-full text-sm sm:table">
              <thead className="hidden bg-muted text-left text-xs text-muted-foreground uppercase tracking-wide sm:table-header-group">
                <tr>
                  <th className="px-4 py-2.5"><Trans context="TokensTab, th">Token</Trans></th>
                  <th className="px-4 py-2.5"><Trans context="TokensTab, th">Kind</Trans></th>
                  <th className="px-4 py-2.5"><Trans context="TokensTab, th">Where it is minted</Trans></th>
                  <th className="px-4 py-2.5"><Trans context="TokensTab, th">Peer transfers</Trans></th>
                  <th className="px-4 py-2.5"><Trans context="TokensTab, th">Shown to members</Trans></th>
                  <th className="px-4 py-2.5"><Trans context="TokensTab, th">Issued to date</Trans></th>
                </tr>
              </thead>
              <tbody className="block sm:table-row-group">
                {shown.map((t) => (
                  <tr key={t.slug} className="block border-t border-border py-2 first:border-t-0 sm:table-row sm:py-0 sm:first:border-t">
                    <td className="block px-4 py-1.5 sm:table-cell sm:py-2.5">
                      {renaming && renaming.slug === t.slug ? (
                        <span className="flex items-center gap-1.5">
                          <input
                            value={renaming.name}
                            onChange={(e) => setRenaming({ slug: t.slug, name: e.target.value })}
                            onKeyDown={(e) => { if (e.key === "Escape") setRenaming(null); }}
                            autoFocus
                            className="min-h-11 text-sm border border-border bg-background text-foreground rounded-lg px-3 py-2 w-full max-w-60"
                          />
                          <button onClick={() => setRenaming(null)} className="inline-flex min-h-11 shrink-0 items-center px-2 text-xs text-muted-foreground"><Trans context="TokensTab, button">Cancel</Trans></button>
                        </span>
                      ) : (
                        <>
                          <span className="font-medium text-foreground">{t.name}</span>
                          {t.isExample && <span className={`${CHIP_SOFT} ml-2 align-middle`}><Trans context="ExamplesBanner, span">example</Trans></span>}
                          {/* Rename, mint and stock are all refused on a
                              seeded token. Without the chip an example token
                              is indistinguishable from a real one here, which
                              is the registry telling the founder a lie. */}
                          {t.governance === "platform" && !t.isExample && (
                            <button onClick={() => setRenaming({ slug: t.slug, name: t.name })}
                              className={`${LINK_DOOR} ml-2 text-xs`}><Trans context="TokensTab, button">rename</Trans></button>
                          )}
                          {/* WHAT IT MEANS, in the village's own words (0283).
                              The platform used to write this sentence, and the
                              2026-10-22 ruling says platform copy never says
                              what a token does. Members read it on their wallet. */}
                          <TokenMeaningField token={t} password={password} onSaved={load} />
                          {/* The row SAYS the slug is fixed. Every
                              repeat-protection key in the ledger carries it,
                              so it is the one field here that can never move,
                              and printing it small left that unsaid. */}
                          <p className="text-xs text-muted-foreground mt-0.5 opacity-80">
                            <Trans context="TokensTab, p">slug <span className="font-mono text-muted-foreground">{t.slug}</span>, fixed for good
                          </Trans></p>
                          {tokenModuleIsOff(t, lifecycles) && (
                            <p className="text-xs text-notice mt-0.5">
                              <Trans context="TokensTab, p">The {tokenModule(t.slug)} module is off. Members cannot see this
                              token, and every balance in it is still here.
                            </Trans></p>
                          )}
                        </>
                      )}
                    </td>
                    <td className="block px-4 py-1.5 text-muted-foreground sm:table-cell sm:py-2.5"><span className={CELL_LABEL}><Trans context="TokensTab, th">Kind</Trans></span>{t.kind}
                      {/* 0465: usage credits. Shown on credit tokens this platform governs; the server judges the rest. */}
                      {t.governance === "platform" && t.kind === "credit" && !t.isExample
                        && t.slug !== "stay-credit" && t.slug !== "library-credit" && (
                        <button
                          type="button"
                          onClick={() => setExpiry(t, !t.expiryPolicy)}
                          aria-pressed={!!t.expiryPolicy}
                          className={`ml-2 min-h-11 text-xs rounded-full px-3 py-1.5 border ${
                            t.expiryPolicy
                              ? "bg-notice/10 text-notice border-notice/40"
                              : "bg-muted text-muted-foreground border-border"
                          }`}
                        >
                          {t.expiryPolicy
                            ? <Trans context="TokensTab, expiry switch on">Expires each month</Trans>
                            : <Trans context="TokensTab, expiry switch off">Never expires</Trans>}
                        </button>
                      )}
                    </td>
                    <td className="block px-4 py-1.5 sm:table-cell sm:py-2.5">
                      <span className={CELL_LABEL}><Trans context="TokensTab, th">Where it is minted</Trans></span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${
                        t.governance === "platform"
                          ? "bg-notice/10 text-notice"
                          : "bg-muted text-muted-foreground border border-border"
                      }`}>
                        {t.governance === "platform" ? mintedHere : baseMirror}
                      </span>
                    </td>
                    <td className="block px-4 py-1.5 sm:table-cell sm:py-2.5">
                      <span className={CELL_LABEL}><Trans context="TokensTab, th">Peer transfers</Trans></span>
                      {/* 0092: sending is a switch now, and only on a credit
                          token this platform governs. Recognition shows the
                          reason instead of a control, because a dead switch
                          reads as a bug and a stated rule reads as a rule. */}
                      {t.governance === "platform" && t.kind === "credit" && !t.isExample
                        && t.slug !== "stay-credit" && t.slug !== "library-credit" ? (
                        <button
                          type="button"
                          onClick={() => setSending(t, !t.transferable)}
                          aria-pressed={!!t.transferable}
                          className={`min-h-11 text-xs rounded-full px-3 py-1.5 border ${
                            t.transferable
                              ? "bg-notice/10 text-notice border-notice/40"
                              : "bg-muted text-muted-foreground border-border"
                          }`}
                        >
                          {t.transferable ? wordYes : wordNo}
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {t.kind === "recognition" ? wordNever : wordNo}
                        </span>
                      )}
                    </td>
                    <td className="block px-4 py-1.5 sm:table-cell sm:py-2.5">
                      <span className={CELL_LABEL}><Trans context="TokensTab, th">Shown to members</Trans></span>
                      {t.governance === "platform" && !t.isExample ? (
                        <button
                          type="button"
                          onClick={() => setActive(t, !t.active)}
                          aria-pressed={t.active !== false}
                          className={`min-h-11 text-xs rounded-full px-3 py-1.5 border ${
                            t.active !== false
                              ? "bg-notice/10 text-notice border-notice/40"
                              : "bg-muted text-muted-foreground border-border"
                          }`}
                        >
                          {t.active !== false ? wordShown : wordHidden}
                        </button>
                      ) : (
                        // The same two refusals the rename control respects, and
                        // said out loud rather than shown as a dead switch.
                        <span className="text-xs text-muted-foreground">
                          {t.isExample ? wordExample : wordReadOnly}
                        </span>
                      )}
                    </td>
                    <td className="block px-4 py-1.5 text-muted-foreground sm:table-cell sm:py-2.5">
                      <span className={CELL_LABEL}><Trans context="TokensTab, th">Issued to date</Trans></span>
                      {Object.entries(t.issuedBy ?? {}).length === 0
                        ? <span className="text-muted-foreground">-</span>
                        : Object.entries(t.issuedBy).map(([acct, n]) => (
                            <div key={acct} className="text-xs">
                              <span className="font-mono text-muted-foreground">{acct.replace("sys:", "")}</span>: {formatTokenAmount(Number(n), Number(t.decimals ?? 0))}
                            </div>
                          ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border border-border rounded-xl p-5">
            <h3 className="font-semibold text-foreground mb-1"><Trans context="TokensTab, h3">Create a platform token</Trans></h3>
            <p className="text-xs text-muted-foreground mb-3">
              <Trans context="TokensTab, p">Name tokens as you enable modules: stay credits, library credits, event
              tickets. The slug is permanent: history is never re-denominated.
            </Trans></p>
            <div className="flex flex-wrap items-center gap-2">
              <input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder={t({ message: "slug (e.g. stay-credits)", context: "TokensTab, placeholder" })} className={`${FIELD} text-sm font-mono sm:w-48`} />
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={t({ message: "Display name", context: "TokensTab, placeholder" })} className={`${FIELD} text-sm sm:w-48`} />
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}
                className={`${FIELD} text-sm sm:w-auto`}>
                <option value="credit"><Trans context="tokens tab, kind of token in the create form">credit</Trans></option>
                <option value="recognition"><Trans context="tokens tab, kind of token in the create form">recognition</Trans></option>
              </select>
              <label className="min-h-11 text-sm text-muted-foreground flex items-center gap-2">
                <input type="checkbox" className={TICK} checked={form.transferable}
                  onChange={(e) => setForm({ ...form, transferable: e.target.checked })} />
                <Trans context="tokens tab, create form, peer transfers">members may send it</Trans>
              </label>
              {hyphaOn && <CreateOnHypha kind={form.kind} sendable={form.transferable} choice={hypha} dial={hyphaHome} onChange={setHypha} />}
              <button onClick={create} disabled={!form.slug || !form.name || !hyphaReady(hyphaOn, form.kind, hypha, hyphaHome)}
                className={BTN_PRIMARY}>
                <Trans context="TokensTab, button">Create
              </Trans></button>
            </div>
          </div>

          {/* The hand mint and the grants record (MintDesk.tsx), the same
              piece the Treasury page draws for a token.mint holder. */}
          <MintDesk password={password} tokens={platformTokens} members={players} mintCap={mintCap} onChanged={load} />
        </div>
      )}
    </div>
  );
}
