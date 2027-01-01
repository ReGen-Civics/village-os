/**
 * THE SETUP WIZARD ("Make this yours"), moved whole out of client/src/pages/Admin.tsx (29 Nov 2026), a pure move.
 *
 * Two pages draw it: Admin's Setup tab, and the road to launch, one step at a time on the stone that holds it
 * (`only`, client/src/components/road/StoneControls.tsx). The road may not import the Admin page itself: a root the
 * router alone opens is how the build keeps Admin's chunk off members' files (guard-admin-chunks,
 * client/src/lib/privilegedChunks.ts `memberFiles`), so the wizard lives here and Admin re-exports it.
 *
 * Its imports are Admin's own, copied with it; the build drops the ones it does not use.
 */
import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense, type ReactNode } from "react";
import MicInput from "@/components/form/MicInput";
import CirclePicker from "@/components/circles/CirclePicker";
import { Circle, Trash2, ChevronDown, ChevronUp, Save, RefreshCw, FileText, Upload, ExternalLink, ArrowUp, ArrowDown, Plus, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { linesToList, listToLines } from "@/lib/questBoard";
import QuestsTab from "@/components/admin/QuestsTab";
import {
  CLOSE_CONSEQUENCES, closeReport, settlementBlocked, settlementIntent,
  type OpenCycle, type PendingSettlement,
} from "@/lib/settlement";
import { settlementRefusalWarning } from "@shared/moonSettlement";
import PathArtFocusField from "@/components/admin/PathArtFocusField";
import {
  canAct, DISCLOSURE_NOTE, emptyQueueLine, reportedLine, reportPlace,
  type MessageReport, type ReportStatus,
} from "@/lib/messageReports";
import { resolutionLine } from "@/lib/reportFeedback";
import { storedText, writeStored } from "@/lib/safeStorage";
import { ALL_CAPABILITIES, isDeniable } from "@shared/capabilities";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { SeatSomebody } from "@/components/power/SeatSomebody";
import type { LookPart } from "@/components/admin/library/place";
import { CONTENT_EDITOR_STONES, type ContentEditorKey, type RoadStoneId } from "@shared/roadStones";
import { OrgChartTab } from "@/components/admin/OrgChartTab";
import { changedKeys, confirmLeave } from "@/lib/unsavedChanges";
import SaveBar, { saveEach, type SaveResult } from "@/components/SaveBar";
import { keepTyped } from "@/lib/keepTyped";
import SeasonPlanWindowFields, { type PlanWindowValue } from "@/components/admin/SeasonPlanWindowFields";
import { AppointToRole } from "@/components/admin/AppointToRole";
import PlayersTab from "@/components/admin/PlayersTab";
import { RAISED_HAND_TERM_KEYS, RaisedHandTerm } from "@/components/admin/RaisedHandTerm";
import { POWER_HAND_KEYS, PowerHandNote } from "@/components/admin/PowerHandNote";
import Celebration from "@/components/natural/Celebration";
import { useMomentWindow } from "@/components/natural/moments";
import { playMoment } from "@/lib/sound";
import { useAuth } from "@/contexts/AuthContext";
import { refreshGameConfig, useGameConfig } from "@/lib/gameApi";
import { currencySymbol, figureWithCurrency } from "@shared/money";
import { holdCancelled, swipeIntent } from "@/lib/gestures";
import { Link, Redirect } from "wouter";
import { legacyModulesTabTarget } from "@shared/moduleSetupLink";
import AdminHeader from "@/components/admin/AdminHeader";
import AdminHelperHost from "@/components/admin/AdminHelperHost";
import ProposedChangesLink from "@/components/admin/ProposedChangesLink";
import AiSetupBanner from "@/components/admin/AiSetupBanner";
import ConnectorSetupPanel from "@/components/agent/ConnectorSetupPanel";
import { adminRootClass, readAdminNight, writeAdminNight } from "@/components/admin/adminNight";
import { AdminSeraChip, SeraAdminHome } from "@/components/admin/AdminSeraLink";
import { tabFromSearch } from "@/components/admin/adminAreas";
import { leftAdminTarget, settleTabAddress, tabLanding } from "@/components/admin/adminTabAliases";
import AdminSearch from "@/components/admin/search/AdminSearch";
import HealthStrip from "@/components/admin/HealthStrip";
import AdminHelp from "@/components/admin/AdminHelp";
import UndoBar from "@/components/admin/UndoBar";
import { isSnoozed } from "@/components/admin/adminSnooze";
import { limitNav, simpleNav } from "@/components/admin/adminFeelState";
import { TourCard } from "@/components/admin/AdminFeel";
import { TIER_PILL } from "@shared/moduleCatalog";
import { adminNavRailClass, filterNavByModules, moduleIsOn, tabModules, type TabBadge } from "@/lib/adminNav";
import { AdminGoLive } from "@/components/modules/GoLiveCard";
import type { ModuleLifecycle } from "@shared/modules";
import type { UploadsSweepReport } from "@shared/uploadsSweep";
import { CIRCLE_STATUSES } from "@shared/draftKinds";
import CashPayoutsTab from "@/components/admin/CashPayoutsTab";
import TypographyPanel from "@/components/TypographyPanel";
import SoundsPanel from "@/components/SoundsPanel";
import MenuPanel from "@/components/admin/MenuPanel";
import VocabularyPanel from "@/components/admin/VocabularyPanel";
import NoticeWordsPanel from "@/components/admin/NoticeWordsPanel";
import LookPanel from "@/components/LookPanel";
import IdentityPackPanel from "@/components/IdentityPackPanel";
import GuidePdfsField from "@/components/admin/GuidePdfsField";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import FeedbackShot from "@/components/admin/FeedbackShot";
import BrevoListNumber from "@/components/admin/BrevoListNumber";
import { saveBlob } from "@/lib/notebookCopy";
import AdminMobileNav from "@/components/admin/AdminMobileNav";
import { modulesTabWaitsForGarden, useInGarden } from "@/components/admin/gardenMount/useGardenDial";
import { TAB_TABLE } from "@/components/admin/gardenMount/tabTable";
import AdminQueueState from "@/components/admin/AdminQueueState";
import { loadSubmissionRows } from "@/components/admin/adminQueueModel";
import { putSubmissionStatus } from "@/components/admin/submissionStatus";
import SubmissionHandling from "@/components/admin/SubmissionHandling";
import SubmissionDesk, { Pick } from "@/components/admin/SubmissionDesk";
import { useSubmissionFilter } from "@/components/admin/savedViews";
import OpenProposalsPanel from "@/components/admin/OpenProposalsPanel";
import ProposalAcceptCash from "@/components/admin/ProposalAcceptCash";
import LandTab from "@/components/admin/LandTab";
import GameRolesTab from "@/components/admin/GameRolesTab";
import ArchetypesPanel from "@/components/admin/ArchetypesPanel";
import EventsAdminPanel from "@/components/EventsAdminPanel";
import ResourcesAdminPanel from "@/components/power/ResourcesAdminPanel";
import { CrowdpoolAdminTab, ForumCategoriesEditor, ToolsCategoriesEditor } from "@/components/admin/ModuleConfigPanels";
import VillageAnswers from "@/components/admin/VillageAnswers";
import { useLaunchBanner } from "@/components/admin/launchBanner";
import VillageCurrencyField from "@/components/admin/VillageCurrencyField";
import { BadgeDefinitionRow } from "@/components/admin/BadgeMultipliersEditor";
import SeasonTimezoneField from "@/components/admin/SeasonTimezoneField";
import { CONTENT_SECTIONS, emptyContentFor } from "@/components/admin/contentSections";
import { formatTokenAmount } from "@/lib/tokenAmount";
import { parentChoicesFor } from "@shared/circleView";
import InvoluntaryExitDialog from "@/components/admin/InvoluntaryExitDialog";
import ContentEditorTab from "@/components/admin/ContentEditorTab";
import WorkWithUsTab from "@/components/admin/WorkWithUsTab";
import { StepListEditor, stalePolicyTerms } from "@/components/admin/exitPolicyEditing";
import { ConflictDoorFields } from "@/components/admin/ConflictDoorFields";
import { RestorativeInAgreement } from "@/components/admin/RestorativeInAgreement";
import ClosingPolicyEditor from "@/components/admin/ClosingPolicyEditor";
import { CONNECTIONS_GROUP_TITLE as CONNECTIONS_TITLE_WORDS, MODULES_GROUP_TITLE, navGroups, type NavGroup } from "@/components/admin/adminNavGroups";
import { IDENTITY_WIZARD_FIELDS, SETUP_CONTENT_EDITORS, SETUP_STEPS, contentEditorHint, contentEditorLabel, measureSetup, setupIsComplete, useWizardFacts } from "@/components/admin/setupProgress";
import TokenNamingLink from "@/components/admin/TokenNamingLink";
import TokensTab from "@/components/admin/TokensTab";
import SetupSection from "@/components/admin/SetupSection";
import BrandTextField from "@/components/admin/BrandTextField";
import HandoverTab from "@/components/admin/HandoverTab";
import AdminGate from "@/components/admin/AdminGate";
import CreditSaleMissing, { readCreditSale } from "@/components/admin/CreditSaleMissing";
import FailuresTab from "@/components/admin/FailuresTab";
import PortalVisitorsTab from "@/components/admin/PortalVisitorsTab";
import SecretsKeyBanner, { SealedSaveButton } from "@/components/admin/SecretsKeyBanner";
import SigningKeyCard from "@/components/admin/SigningKeyCard";
import VariablesTab from "@/components/admin/VariablesTab";
import VotingWeightsPanel from "@/components/admin/VotingWeightsPanel";
import NeedsPanel, { NeedsSetupStep } from "@/components/admin/NeedsPanel";
import GuideSetupStep, { useSetupObservations } from "@/components/admin/GuideSetupStep";
import PurposeStatementPanel from "@/components/admin/PurposeStatementPanel";
import ProfileImportDoor from "@/components/admin/ProfileImportDoor";
import { takePrefill, usePrefill } from "@/lib/profilePrefill";
import HousingAdminPanel from "@/components/HousingAdminPanel";
import { CommsJourneys, CommsLetters, CommsOverview, CommsPeople, CommsSentMail, CommsSettings, CommsWords, EmailField } from "@/components/admin/comms";
import { ExampleChip, ExamplesBanner, forgetExamplesCache } from "@/components/ExamplesBanner";
import { Trans, useLingui } from "@lingui/react/macro";

// ── One hero image: upload (compressed for you) or point at your own URL ──────

function BrandImageField({
  label, value, fallback, alt, password, onChange, onAltChange, altUnavailable,
}: {
  label: string;
  value: string;
  fallback: string;
  alt: string;
  password: string;
  onChange: (v: string) => void;
  onAltChange: (v: string) => void;
  /**
   * Why this image has no alt text to write, when it has none.
   *
   * The favicon is the one case: it renders as `<link rel="icon">`, so there is
   * no `alt` attribute for a value to reach. The field used to be offered
   * anyway and the value went into storage that nothing read. An accessibility
   * control that discards what a founder types also records the work as done,
   * which is worse than the missing control.
   */
  altUnavailable?: string;
}) { const { t } = useLingui(); // one line: Admin.tsx's length is ratcheted
  const [uploading, setUploading] = useState(false);
  const [note, setNote] = useState("");
  const [showUrl, setShowUrl] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setNote("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`${API_BASE}/admin/brand/image`, {
        method: "POST", headers: authHeaders(password), body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(refusal(data, t({ message: "Upload failed", context: "setup wizard, picture upload failed" })));
      onChange(data.url);
      const from = Math.round(data.originalBytes / 1024);
      const to = Math.round(data.bytes / 1024);
      setNote(data.originalBytes && data.bytes
        ? t({ message: `Uploaded, ${from}KB down to ${to}KB. Remember to save.`, context: "setup wizard, note after a picture upload, with sizes" })
        : t({ message: "Uploaded. Remember to save.", context: "setup wizard, note after a picture upload" }));
    } catch (e: any) {
      toast.error(e?.message || t({ message: "Upload failed", context: "setup wizard, picture upload failed" }));
    }
    setUploading(false);
  };

  const src = value || fallback;

  return (
    <div>
      <label className="text-xs font-medium text-gray-500 block mb-1">{label}</label>

      {/* Preview at the shape it actually renders in, so nothing gets beheaded */}
      <div className="relative aspect-[16/9] w-full rounded-lg bg-gray-100 overflow-hidden border border-gray-200 mb-2">
        {src
          ? <img src={src} alt="" className="w-full h-full object-cover" />
          : <div className="w-full h-full flex items-center justify-center text-[11px] text-muted-foreground"><Trans context="Admin, div">No image yet</Trans></div>}
        {uploading && (
          <div className="absolute inset-0 bg-white/70 flex items-center justify-center text-xs text-gray-600">
            <Trans context="Admin, div">Compressing…
          </Trans></div>
        )}
      </div>

      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-deep text-white text-xs font-medium cursor-pointer hover:bg-teal-deep-dark">
        <Upload className="w-3.5 h-3.5" />
        {value ? t({ message: "Replace image", context: "setup wizard, picture upload button when one is set" }) : t({ message: "Upload image", context: "setup wizard, picture upload button" })}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="hidden"
          disabled={uploading}
          onChange={(e) => { pick(e.target.files?.[0]); e.currentTarget.value = ""; }}
        />
      </label>

      <button
        type="button"
        onClick={() => setShowUrl((s) => !s)}
        className="ml-2 text-[11px] text-gray-500 underline hover:text-gray-700"
      >
        {showUrl ? t({ message: "hide URL", context: "setup wizard, picture address toggle when open" }) : t({ message: "or use a URL", context: "setup wizard, picture address toggle" })}
      </button>

      {showUrl && (
        <input
          type="url"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={fallback}
          className="w-full mt-2 px-3 py-2 text-sm border border-gray-200 rounded-lg"
        />
      )}

      {altUnavailable ? (
        <p className="text-[11px] text-gray-500 mt-2 border-l-2 border-gray-200 pl-2">{altUnavailable}</p>
      ) : (
        <label className="block mt-2 text-[11px] text-gray-500">
          <Trans context="setup wizard, picture alt text field">Alt text, read aloud by screen readers</Trans>
          <MicInput
            type="text"
            value={alt}
            onChange={(e) => onAltChange(e.target.value)}
            placeholder={t({ message: "Describe what is in this picture", context: "Admin, placeholder" })}
            className="w-full mt-1 px-3 py-2 min-h-[44px] text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-deep"
          />
        </label>
      )}

      {note && <p className="text-[11px] text-emerald-600 mt-1">{note}</p>}
      <p className="text-[11px] text-muted-foreground mt-0.5">
        <Trans context="Admin, p">Landscape works best. Big photos are resized and compressed automatically.
      </Trans></p>
    </div>
  );
}

// ── Setup Wizard: the white-label front door — make this site your project's ───

/* Exported for client/src/pages/Admin.setupWizard.test.tsx, which is the only
   caller outside this file. The Admin shell below still renders it directly. */
export function SetupWizard({ password, onOpenTab, onOpenHelper, only, wordsOn }: { password: string; onOpenTab: (tab: string) => void; onOpenHelper?: () => void; only?: readonly string[]; wordsOn?: RoadStoneId }) { const { t, i18n } = useLingui(); const CONNECTIONS_GROUP_TITLE = i18n._(CONNECTIONS_TITLE_WORDS); const show = (k: string) => !only || only.includes(k); const wordsHere = (k: string) => !wordsOn || CONTENT_EDITOR_STONES[k as ContentEditorKey] === wordsOn; // wordsOn: a stone draws only the published words it describes (40b) // `only`: a stone of the road draws just its own steps (components/road/StoneControls.tsx). One line: Admin.tsx's length is ratcheted
  const [brand, setBrand] = useState<any>(null);
  const [defaults, setDefaults] = useState<any>(null);
  const [savingSection, setSavingSection] = useState<string | null>(null);
  const [savedBrand, setSavedBrand] = useState<any>(null); // As the server holds it: the save bar counts against this.
  const [savedCurrency, setSavedCurrency] = useState(""); // As last stored, so the picker can say when a choice is not saved yet.
  const wizard = useWizardFacts();
  const needsSetup = useSetupObservations(password);
  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/brand`, { headers: authHeaders(password) });
      const data = await res.json();
      setBrand(data.brand); setSavedBrand(data.brand);
      setSavedCurrency(String(data.brand?.project?.fiatCurrency ?? ""));
      setDefaults(data.defaults);
    } catch { toast.error(t({ message: "Failed to load setup", context: "Admin, toast" })); }
  }, [password]);

  useEffect(() => { load(); }, [load]);

  /** Null when it landed, the server's reason when it did not. Groups not in `partial` keep their unsaved edits, and so does a field written on while its group was being sent. */
  const saveBrand = async (section: string, partial: any): Promise<string | null> => {
    setSavingSection(section);
    try {
      const res = await fetch(`${API_BASE}/admin/brand`, {
        method: "PUT",
        headers: authHeaders(password, { "Content-Type": "application/json" }),
        body: JSON.stringify(partial),
      });
      if (!res.ok) { setSavingSection(null); return refusal(await res.json().catch(() => ({})), t({ message: "Save failed", context: "setup wizard, save refused" })); }
      const data = await res.json();
      setSavedBrand(data.brand); void refreshGameConfig();
      setBrand((prev: any) => ({ ...data.brand, ...Object.fromEntries(Object.keys(prev ?? {}).map((k) => [k, k in partial ? keepTyped(partial[k], data.brand[k])(prev[k]) : prev[k]])) }));
      setSavedCurrency(String(data.brand?.project?.fiatCurrency ?? ""));
      setSavingSection(null);
      return null;
    } catch { setSavingSection(null); return t({ message: "Save failed", context: "setup wizard, save refused" }); }
  };
  const brandGroups = (["project", "images"] as const).filter((g) => savedBrand && brand && changedKeys(savedBrand[g] ?? {}, brand[g] ?? {}).length > 0);
  const brandChanges = brandGroups.reduce((n, g) => n + changedKeys(savedBrand[g] ?? {}, brand[g] ?? {}).length, 0);
  const saveBrandBar = async (): Promise<SaveResult> => (await saveEach(brandGroups.map((g) => ({
    key: g, label: g === "project" ? t({ message: "Identity", context: "setup wizard, save bar, group name" }) : t({ message: "Pictures", context: "setup wizard, save bar, group name" }), run: () => saveBrand(g, { [g]: brand[g] }),
  })))).result;

  const setField = (group: "project" | "currency" | "images", key: string, value: string) =>
    setBrand({ ...brand, [group]: { ...brand[group], [key]: value } });

  const toggleStep = (key: string) => {
    const next = { ...brand.setup, [key]: !brand.setup[key] };
    setBrand({ ...brand, setup: next });
    void saveBrand("setup", { setup: next }).then((why) => { if (why) toast.error(why); });
  };

  if (!brand || !defaults) return <div className="text-center py-12 text-muted-foreground"><Trans context="Admin, div">Loading...</Trans></div>;

  /* Counted where readable (guide, identity, needs, pictures), ticked where not. See setupProgress.ts. */
  const rows = measureSetup(brand, needsSetup.observations);
  const doneCount = rows.filter((r) => r.done).length;
  const setupComplete = doneCount === rows.length;

  /** Clears the hand-ticked flags so the walkthrough (and its progress bar)
   *  comes back. None of the actual settings are touched, and the two measured
   *  rows keep reading the record either way. */
  const resetSetup = () => {
    const cleared = Object.fromEntries(SETUP_STEPS.map((s) => [s.key, false]));
    setBrand({ ...brand, setup: cleared });
    void saveBrand("setup", { setup: cleared }).then((why) => { if (why) toast.error(why); });
  };

  /* `project` only. The two `currency` calls came out with the dead boxes, and
     narrowing the type is what stops a third one going back in by hand. The box
     itself, and the "Show nothing here" choice on the Tagline and the Footer
     introduction (R088), are client/src/components/admin/BrandTextField.tsx. */
  const brandField = (group: "project", key: string, label: string, defaultVal: string) => (
    <BrandTextField
      key={key}
      fieldKey={key}
      label={label}
      defaultVal={defaultVal}
      project={brand[group]}
      onProject={(next) => setBrand((b: any) => ({ ...b, [group]: next }))}
    />
  );


  const imageField = (key: string, label: string, altUnavailable?: string) => (
    <div key={key}><BrandImageField
      label={label}
      value={brand.images[key] ?? ""}
      fallback={defaults.images[key]}
      alt={brand.images[`${key}Alt`] ?? ""}
      password={password}
      onChange={(v) => setField("images", key, v)}
      onAltChange={(v) => setField("images", `${key}Alt`, v)}
      altUnavailable={altUnavailable}
    /><PathArtFocusField imageKey={key} images={brand.images} fallback={defaults.images[key]} onChange={(k, v) => setField("images", k, v)} /></div>
  );

  /* SetupSection is a module-scope import and MUST stay one. It was declared
     here, inside this body, which made a new component type on every render
     and remounted all six steps (and the focused input) on every keystroke.
     See client/src/components/admin/SetupSection.tsx for the full account. */
  const step = { rows, setup: brand.setup, onToggleStep: toggleStep };
  const currencyField = (
    <VillageCurrencyField
      value={String(brand.project?.fiatCurrency ?? "")}
      saved={savedCurrency}
      platformDefault={defaults.project?.fiatCurrency ?? ""}
      onChange={(c) => setField("project", "fiatCurrency", c)}
    />
  );

  // THE SAME BOXES IN TWO PLACES. The setup journey draws them inside its numbered steps; the Library's Look and names
  // (LookPanels below) asks for one set alone, by its own word in `only`, without the
  // step's number and its count. One save either way: the bar at the foot of this component.
  const alone = !!only?.includes("names");
  const identityBoxes = (
    <div className="grid md:grid-cols-2 gap-4 mb-4">
      {/* catalystName is a LABEL and not a role: renaming it changes no permission (see client/src/lib/gameApi.ts).
          It is deliberately NOT one of the measured Identity fields in setupProgress.ts, because it ships with a
          working default and counting it would leave Identity unfinished forever for a village happy with it. */}
      {IDENTITY_WIZARD_FIELDS.map(([key, label]) => brandField("project", key, label, defaults.project[key] ?? ""))}
      {/* The village's own nouns (gap G4), saved on their own. In Look and names they are a part of their own. */}
      {!alone && <VocabularyPanel password={password} />}
      {/* Picked by name, so a founder never has to know the code (VillageCurrencyField.tsx). On the road it sits with the money (wordsOn). */}
      {!wordsOn && currencyField}
      {/*
        THE TWO CURRENCY BOXES ARE GONE, and they were dead when they were
        here. `mergedConfig()` (server/index.ts) computes
        `pick(registryName, pick(brandName, configName))` for the
        recognition currency, so the token registry beat this box every
        time; `nameLower` is derived from that name and was never read at
        all. Typing here changed a stored value nothing displayed. The
        launch checklist then read the same dead field, so naming the token
        correctly under Tokens left the checklist red forever while typing
        in this box turned it green and changed nothing.

        One name, one place to set it. This line is the door.
      */}
      <div className="md:col-span-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5">
        <p className="text-xs font-medium text-muted-foreground mb-0.5"><Trans context="Admin, p">What your tokens are called</Trans></p>
        <p className="text-xs text-muted-foreground">
          <Trans context="Admin, p">Every token this village runs is named in one place, including the
          one members earn for recognition. A rename there follows to every
          page that says the word.
        </Trans></p>
        <button
          type="button"
          onClick={() => onOpenTab("tokens")}
          className="mt-1.5 text-xs font-medium text-teal-deep underline"
        >
          <Trans context="Admin, button">Open Tokens →
        </Trans></button>
      </div>
      {brandField("project", "siteUrl", t({ message: "Main website URL (blank = no outside links)", context: "setup wizard, identity field label" }), (defaults.project as any).siteUrl ?? "")}
      {brandField("project", "eventsUrl", t({ message: "Events page URL (optional)", context: "setup wizard, identity field label" }), (defaults.project as any).eventsUrl ?? "")}
      {brandField("project", "contactEmail", t({ message: "Contact email for enquiries (blank hides every email button)", context: "setup wizard, identity field label" }), (defaults.project as any).contactEmail ?? "")}
      {brandField("project", "footerBlurb", t({ message: "Footer introduction (one sentence)", context: "setup wizard, identity field label" }), (defaults.project as any).footerBlurb ?? "")}
    </div>
  );
  const pictureBoxes = (
    <>
      <div className="grid md:grid-cols-3 gap-4 mb-4">
        {imageField("hero", t({ message: "Homepage hero", context: "setup wizard, picture label" }))}
        {imageField("investorHero", t({ message: "Investor hero", context: "setup wizard, picture label" }))}
        {imageField("residentHero", t({ message: "Resident hero", context: "setup wizard, picture label" }))}
        {imageField("stewardHero", t({ message: "Steward hero", context: "setup wizard, picture label" }))}
        {imageField("prosperityHero", t({ message: "Prosperity hero", context: "setup wizard, picture label" }))}
        {imageField("masterPlanHero", t({ message: "Master plan hero", context: "setup wizard, picture label" }))}
        {imageField("logo", t({ message: "Header logo (~64px tall, transparent)", context: "setup wizard, picture label" }))}
        {imageField("heartLogo", t({ message: "Footer mark (~90px tall, transparent)", context: "setup wizard, picture label" }))}
        {imageField(
          "favicon",
          t({ message: "Browser tab icon (square)", context: "setup wizard, picture label" }),
          t({ message: "A tab icon has no alt text. Browsers name the tab from the page title, so there is nothing here for a screen reader to read.", context: "setup wizard, why the tab icon has no alt text" }),
        )}
      </div>
      <p className="text-xs text-muted-foreground mt-2"><Trans context="Admin, p">The logo, footer mark and tab icon apply live, no deploy. Alt text ships with the pictures and is what a screen reader reads aloud in place of the image. What a shared link shows (its sentence and picture) is set in Make it yours, Pages, Whole site, and falls back to your Tagline and homepage picture.</Trans></p>
    </>
  );
  const guideBoxes = <GuidePdfsField images={brand.images} password={password} onChange={(k, v) => setField("images", k, v)} />;

  return (
    <div>
      {!only && <div className="mb-6">
        {/* Once every step is done this stops being an onboarding wizard and
            becomes the place you come back to — so it changes posture, not just
            its name. The steps stay editable either way. */}
        <h2 className="text-xl font-bold text-gray-900">
          {setupComplete ? t({ message: "Project Settings", context: "setup wizard, heading once every step is done" }) : t({ message: "Make This Site Yours", context: "setup wizard, heading while steps remain" })}
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          {setupComplete
            ? t({ message: "Your project's identity, pictures, and numbers. Change any of it any time.", context: "setup wizard, note once every step is done" })
            : t({ message: "Everything you need to turn this into your project's coordination game. Blank fields keep the platform default as the suggestion.", context: "setup wizard, note while steps remain" })}
        </p>
        <p className="text-xs text-muted-foreground mt-2">
          <Trans context="Admin, p">Your agent or guide, Identity, What this village is for and Pictures are counted from what is
          connected and saved, so they go back to unfinished if that changes. The other four steps are yours to tick.
        </Trans></p>
        {!setupComplete ? (
          <div className="flex items-center gap-3 mt-4">
            <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden max-w-xs">
              <div className="h-2 bg-teal-deep rounded-full transition-all" style={{ width: `${(doneCount / rows.length) * 100}%` }} />
            </div>
            <span className="text-sm text-gray-500"><Trans context="Admin, span">{doneCount} / {rows.length} steps</Trans></span>
          </div>
        ) : (
          <button
            onClick={resetSetup}
            className="mt-3 text-xs text-gray-500 underline hover:text-gray-700"
          >
            <Trans context="Admin, button">Re-run the setup walkthrough
          </Trans></button>
        )}
      </div>}

      {/* A project from ReGen Civics brings its file here. Identity goes into the boxes below, unsaved (ProfileImportDoor.tsx). */}
      {show("guide") && <GuideSetupStep {...step} password={password} status={needsSetup.guide.status} onRead={needsSetup.guide.reread} onOpenHelper={onOpenHelper} />}
      {(show("identity") || alone) && <ProfileImportDoor password={password} onOpenTab={onOpenTab} onIdentity={(p) => setBrand((b: any) => ({ ...b, project: { ...b.project, ...p } }))} />}

      {show("identity") && <SetupSection {...step} id="identity" title={t({ message: "Identity", context: "Admin, title" })} subtitle={t({ message: "What your project is called.", context: "setup wizard, identity step subtitle" })}>
        {identityBoxes}
        {/* `currency` left out of the payload on purpose now that no box here
            writes it. The route merges rather than replaces, so an old stored
            value stays exactly where it is; nothing reads it, and this screen
            no longer adds to it. */}
        <p className="text-xs text-muted-foreground mt-2"><Trans context="Admin, p">Instantly updates the game layer (profile, recognition, season banner, pulse). Page marketing copy is edited under Content below.</Trans></p>
      </SetupSection>}

      {alone && identityBoxes}
      {only?.includes("pictures") && pictureBoxes}
      {only?.includes("guides") && guideBoxes}

      {/* 0219: the sentence every later change is judged against, and the one
          launch requirement a founder can only answer in their own words. */}
      {show("needs") && <PurposeStatementPanel password={password} />}

      {show("needs") && <NeedsSetupStep {...step} onOpenTab={onOpenTab} summary={needsSetup.summary} />}

      {show("images") && <SetupSection {...step} id="images" title={t({ message: "Pictures", context: "Admin, title" })} subtitle={t({ message: "Hero images across the site. Upload your own (we host and compress them) or point at a URL you already host.", context: "setup wizard, pictures step subtitle" })}>
        {pictureBoxes}
        {/* The two how-to PDFs members can download beside Fixes & features and Edit words (GuidePdfsField.tsx). */}
        {guideBoxes}
        {/* Typography lives with Pictures: both are "how the village looks".
            Self-contained component — see client/src/components/TypographyPanel.tsx. */}
        <LookPanel password={password} />
        <TypographyPanel password={password} />
        <SoundsPanel password={password} />
        <IdentityPackPanel password={password} />
        <MenuPanel password={password} />
        <NoticeWordsPanel password={password} />
      </SetupSection>}

      {show("numbers") && <SetupSection {...step} id="numbers" title={t({ message: "Numbers", context: "Admin, title" })} subtitle={t({ message: "The editable figures on your site.", context: "setup wizard, numbers step subtitle" })}>
        {wordsOn && <div className="mb-4">{currencyField}</div>}
        <p className="text-sm text-gray-600 mb-3">
          <Trans context="Admin, p">Village dues live in the Settings tab, and so do the land and money figures the
          investor page and the master plan show. Every one of them ships blank. A blank figure
          means the page shows no figure at all, so your site only ever states what you stated.
        </Trans></p>
        <button onClick={() => onOpenTab("settings")} className="px-4 py-2 bg-white border border-gray-200 text-teal-deep rounded-lg text-sm font-medium hover:bg-gray-50">
          <Trans context="Admin, button">Open Settings →
        </Trans></button>
      </SetupSection>}

      {show("content") && <SetupSection {...step} id="content" title={t({ message: "Content", context: "Admin, title" })} subtitle={t({ message: "Rewrite the words, questions, milestones, and quests for your project.", context: "setup wizard, content step subtitle" })}>
        <div className="space-y-2">
          {SETUP_CONTENT_EDITORS.filter((c) => wordsHere(c.tab)).map((c) => (
            <div key={c.tab} className="flex items-center justify-between gap-3 border border-gray-100 rounded-lg px-4 py-2.5">
              <div className="min-w-0">
                <div className="text-sm font-medium text-gray-900">{contentEditorLabel(c)}</div>
                <div className="text-xs text-gray-500 truncate">{contentEditorHint(c, wizard.brochureOn)}</div>
              </div>
              <button onClick={() => onOpenTab(c.tab)} className="shrink-0 px-3 py-1.5 text-xs font-medium text-teal-deep border border-gray-200 rounded-lg hover:bg-gray-50">
                <Trans context="Admin, button">Open →
              </Trans></button>
            </div>
          ))}
        </div>
        {/* The five character classes are content too, and until now the only
            way to reword them was a redeploy of the seed. */}
        {wordsHere("archetypes") && <ArchetypesPanel password={password} />}
      </SetupSection>}

      {/*
        * THE EDITORS LEFT THIS PAGE ON 2026-09-23. A founder styling their
        * land wants to watch it change while they decide, which a wizard step
        * cannot do. All three now open from the map's own dock, under the
        * Village Settings button the artifact already carried, and that button
        * used to send a founder HERE: the trip was a round one.
        *
        * The panels moved without changing, which is what makes this a link
        * and not a rewrite (map/VillageSettingsDoor.tsx mounts the same
        * three). The step stays because a missing step six reads as one
        * somebody forgot.
        */}
      {show("map") && <SetupSection {...step} id="map" title={t({ message: "Map & styling", context: "Admin, title" })} subtitle={t({ message: "How the Living Map draws your land. The editors live on the map itself.", context: "setup wizard, map step subtitle" })}>
        <p className="text-sm text-gray-600 mb-4">
          <Trans context="Admin, p">Your colours, the welcome walk and the village's own words for roads, water and zones are all
          edited on the map. Open the land and use the Village Settings button on the map's dock: the map
          repaints as you save, so you see every change where it lands.
        </Trans></p>
        <Link
          href={wizard.mapOn ? "/map" : "/modules/map"}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-teal-deep"
        >
          {wizard.mapOn ? t({ message: "Open the map", context: "setup wizard, map step link" }) : t({ message: "Switch the map on first", context: "setup wizard, map step link when the map is off" })}
        </Link>
      </SetupSection>}

      {show("technical") && <SetupSection {...step} id="technical" title={t({ message: "Go live", context: "Admin, title" })} subtitle={t({ message: "One-time technical setup, for you, your developer or your own AI assistant.", context: "setup wizard, go live step subtitle" })}>
        <ol className="space-y-4 text-sm text-gray-700">
          <li>
            <p className="font-medium text-gray-900"><Trans context="Admin, p">1. Run the published image</Trans></p>
            <p className="text-gray-500 mb-1"><Trans context="Admin, p">On one computer, docker compose up -d from the starter kit. On a host such as Railway, a service running:</Trans></p>
            {/* i18n-ok: an image address, the same in every language */}
            <pre className="bg-gray-900 text-green-300 text-xs rounded-lg p-3 overflow-x-auto">ghcr.io/regen-civics/village-os:&lt;version&gt;</pre>{/* brand-ok: the upstream platform's own repository or image address, never a village's brand */}
          </li>
          <li>
            <p className="font-medium text-gray-900"><Trans context="Admin, p">2. Add a persistent data volume</Trans></p>
            <p className="text-gray-500 mb-1"><Trans context="Admin, p">Photographs and documents live here. Without it, every deploy wipes them.</Trans></p>
            {/* i18n-ok: a shell command, the same in every language */}
            <pre className="bg-gray-900 text-green-300 text-xs rounded-lg p-3 overflow-x-auto">railway volume add --mount-path /app/data</pre>
          </li>
          <li>
            <p className="font-medium text-gray-900"><Trans context="Admin, p">3. Write the settings</Trans></p>
            <pre className="bg-gray-900 text-green-300 text-xs rounded-lg p-3 overflow-x-auto">{`node scripts/fork-init.mjs \\
  --village-name "Your Village" \\
  --admin-email you@example.org \\
  --domain your-domain`}</pre>
            <p className="text-gray-500 mt-1"><Trans context="Admin, p">It writes .env with every secret generated. Copy the values into your host's variables yourself. The Resend email key can also go in later, under {CONNECTIONS_GROUP_TITLE}.</Trans></p>
          </li>
          <li>
            <p className="font-medium text-gray-900"><Trans context="Admin, p">4. Point your domain</Trans></p>
            <p className="text-gray-500"><Trans context="Admin, p">Railway dashboard → your service → Settings → Networking → add your custom domain, then add the CNAME it gives you at your DNS host.</Trans></p>
          </li>
          <li>
            <p className="font-medium text-gray-900"><Trans context="Admin, p">5. Social image & favicon</Trans></p>
            <p className="text-gray-500"><Trans context="Admin, p">Set the sentence and picture a shared link shows in Make it yours, Pages, Whole site. The tab icon is in Pictures. Both apply live, with no deploy.</Trans></p>
          </li>
          <li>
            <p className="font-medium text-gray-900"><Trans context="Admin, p">6. Full reference</Trans></p>
            <p className="text-gray-500"><Trans context="setup wizard, go live step, where the full reference is">See <code>START_HERE.md</code> and <code>docs/PROVISIONING.md</code> in the Village OS repository, and <code>AGENTS.md</code> for your AI assistant.</Trans></p>
          </li>
        </ol>
      </SetupSection>}
      <SaveBar count={brandChanges} onSave={saveBrandBar} onDiscard={() => setBrand((b: any) => ({ ...b, project: savedBrand.project, images: savedBrand.images }))} />
    </div>
  );
}

/**
 * THE PANELS OF LOOK AND NAMES, one at a time (the Library's `look` view, ./library/LookPlace.tsx). Each is the one the setup
 * journey draws, whole: the same component, the same reads, the same save. They are here, beside the journey that
 * already holds every one of them, so the Library's page costs no second copy and no file of its own.
 */
export function LookPanels({ part, token, onOpenTab }: { part: LookPart; token: string; onOpenTab: (tab: string) => void }) {
  const wizard = (only: string) => <SetupWizard password={token} onOpenTab={onOpenTab} only={[only]} />;
  const panels: Record<LookPart, () => ReactNode> = {
    name: () => (
      <section className="rounded-2xl border border-border bg-card p-6">
        <h3 className="mb-4 font-semibold text-foreground"><Trans context="library, look and names: a part">Name and contact</Trans></h3>
        {wizard("names")}
      </section>
    ),
    pictures: () => (
      <section className="rounded-2xl border border-border bg-card p-6">
        <h3 className="mb-4 font-semibold text-foreground"><Trans context="library, look and names: a part">Pictures and logo</Trans></h3>
        {wizard("pictures")}
      </section>
    ),
    guides: () => <section className="rounded-2xl border border-border bg-card p-6">{wizard("guides")}</section>,
    words: () => <VocabularyPanel password={token} />,
    menu: () => <MenuPanel password={token} />,
    notices: () => <NoticeWordsPanel password={token} />,
    colours: () => <LookPanel password={token} />,
    fonts: () => <TypographyPanel password={token} />,
    sounds: () => <SoundsPanel password={token} />,
    characters: () => <ArchetypesPanel password={token} />,
    pack: () => <IdentityPackPanel password={token} />,
  };
  return panels[part]();
}

// ── Settings: editable project numbers (village dues, etc.) ───────────────────
