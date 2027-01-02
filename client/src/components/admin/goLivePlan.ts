/**
 * The Go live plan: one description of everything a founder has to do to put
 * their village on the internet, and one renderer that turns it into a file
 * they can save.
 *
 * WHY THIS IS DATA AND NOT JSX. The wizard's Go live step used to be six
 * hand-written code blocks inside `client/src/pages/Admin.tsx`. A founder read
 * them on screen and typed them out by hand, and nothing they read could leave
 * the page. The founder's own words: "This should also be a downloadable
 * package". A download built from a second copy of those blocks would be two
 * sets of instructions with one owner and no gate, and this repository has
 * already paid for that shape (the setup checklist and the Admin shell each
 * held their own step list until `setupProgress.ts` merged them). So the steps
 * live here once, `GoLivePackagePanel.tsx` renders them, and
 * `renderGoLivePackage` serialises the same objects into markdown. Neither can
 * move without the other, and `goLivePlan.test.ts` fails if one does.
 *
 * WHY MARKDOWN AND NOT A ZIP. Three audiences read this file and all three
 * read text: the founder, a developer they hand it to, and an LLM agent they
 * paste it into. A zip would need an archiver in the browser bundle and would
 * hand all three of them a file to unpack first. The repository's own handoff
 * documents (`docs/PROVISIONING.md`, `docs/FOUNDER_SETUP_PROMPT.md`) are
 * markdown for the same reason.
 *
 * WHAT IS AND IS NOT ASSERTED HERE. Every claim below was read out of this
 * repository on 2026-09-02 and each entry names where. Where a thing could not
 * be confirmed from the repository, `certainty: "unverified"` says so on the
 * entry itself and the rendered file prints the word, because a checklist that
 * states a guess in the same voice as a measurement is worse than a checklist
 * with a hole in it.
 *
 * SIX THINGS THE OLD ON-SCREEN STEPS GOT WRONG, all corrected below and all
 * still live in Admin.tsx until this panel replaces that block:
 *
 *   1. It opened with `railway up --ci`. `docs/PROVISIONING.md` step 5 has
 *      Railway running the published image (or a fork's own Dockerfile), and
 *      `docs/ARCHITECTURE.md` invariant 11 records that `railway up` stamps
 *      the build marker `-dev`, so `/health` cannot say which commit is live
 *      after one.
 *   2. It told founders to set `JOURNEY_PASSWORD`. `.env.example` records that
 *      variable as retired: it gated a screen that no longer exists.
 *   3. It named four variables and left out the four the server actually
 *      refuses to run without.
 *   4. It said the Resend key is set under "Notifications". There is no such
 *      tab. `adminNavGroups.ts` has Integrations, and `EmailSettingsTab` says
 *      in its own copy that the keys moved there.
 *   5. It told founders to edit `client/index.html` for `og:image`,
 *      `twitter:image` and the favicon. That file ships byte for byte to every
 *      deployment and says so at the top; it carries neither of those two tags
 *      today, and `client/src/App.tsx` repaints the favicon from the brand
 *      record at runtime, which is what step 2 of this same wizard sets.
 *   6. It had no prerequisites at all. Every command in it assumed an account,
 *      a domain and a DNS record that nothing on the page mentioned.
 */

// A value import of the runtime: the build compiles the English of a file that imports it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

/** Whether an entry was read out of this repository or is an open question. */
export type GoLiveCertainty = "verified" | "unverified";

/** How hard a prerequisite is. A conditional one carries its condition in `when`. */
export type GoLiveNeed = "required" | "recommended" | "conditional" | "optional";

export interface GoLivePrereq {
  id: string;
  name: MessageDescriptor;
  need: GoLiveNeed;
  /** The condition, on a conditional entry. */
  when?: MessageDescriptor;
  /** What this thing is FOR, in the founder's terms. */
  what: MessageDescriptor;
  /** What it costs, honestly, including saying when the figure is unknown. */
  cost: MessageDescriptor;
  /** Where to go to get it (a web address). */
  where?: string;
  certainty: GoLiveCertainty;
  /** Where in this repository the claim was read, or what is unconfirmed. */
  note?: MessageDescriptor;
}

export interface GoLiveCommand {
  /** The command, placeholders in angle brackets. */
  code: string;
  /** What it does, or why it is optional. */
  note?: MessageDescriptor;
  /** True when this repository does not corroborate the exact syntax. */
  unverified?: boolean;
}

export interface GoLiveStep {
  id: string;
  n: number;
  title: MessageDescriptor;
  /** Why the step exists. One or two sentences. */
  why: MessageDescriptor;
  /** True when nobody can do this on the founder's behalf. */
  humanOnly?: boolean;
  points: readonly MessageDescriptor[];
  commands?: readonly GoLiveCommand[];
}

export interface GoLiveEnvVar {
  name: string;
  need: GoLiveNeed;
  /** The condition, on a conditional variable. */
  when?: MessageDescriptor;
  /** What breaks without it, from `.env.example`. */
  breaks: MessageDescriptor;
  /** Railway, this wizard, or Admin, Integrations. */
  where: MessageDescriptor;
}

export interface GoLiveReference {
  path: string;
  what: MessageDescriptor;
}

/* ── What a founder needs before any command in this file can run ─────────── */

export const GO_LIVE_PREREQS: readonly GoLivePrereq[] = [
  {
    id: "fork",
    name: msg({ message: "A GitHub account and a fork of your own", context: "go live plan, account or tool fork, its name" }),
    need: "conditional",
    when: msg({ message: "your village changes the platform's code", context: "go live plan, account or tool fork, the condition that makes it needed" }),
    what:
      msg({ message: "Most villages never need this. Railway runs the published image, ghcr.io/regen-civics/village-os pinned to a release, which needs no account and no access to any repository. A village that changes the code forks the public repository and deploys its fork, and Railway then builds the repository's Dockerfile. Nobody needs access to ReGen-Civics/village-os, and nobody asks ReGen Civics for it.", context: "go live plan, account or tool fork, what it is for" }), // brand-ok: the upstream platform's own repository or image address, never a village's brand
    cost: msg({ message: "Free.", context: "go live plan, account or tool fork, what it costs" }),
    where: "github.com",
    certainty: "verified",
    note:
      msg({ message: "START_HERE.md, docs/PROVISIONING.md steps 1 and 5, and railway.toml, which sets builder = DOCKERFILE. ops/RELEASES.md describes the image and its versions.", context: "go live plan, account or tool fork, the note under it" }),
  },
  {
    id: "railway",
    name: msg({ message: "A Railway account", context: "go live plan, account or tool railway, its name" }),
    need: "required",
    what:
      msg({ message: "Railway runs three things for this village: the server, its MySQL database, and the disk that holds every file a member uploads. It is also where the environment variables live, because production reads them from Railway and never from a file in the repository.", context: "go live plan, account or tool railway, what it is for" }),
    cost:
      msg({ message: "Railway charges for what a deployment uses. This repository records no figure, so read Railway's own pricing before you commit to it.", context: "go live plan, account or tool railway, what it costs" }),
    where: "railway.com",
    certainty: "verified",
    note:
      msg({ message: "docs/PROVISIONING.md step 1. On the ReGen-hosted path ReGen Civics holds the Railway account and you skip this one.", context: "go live plan, account or tool railway, the note under it" }),
  },
  {
    id: "railway-cli",
    name: msg({ message: "The Railway CLI", context: "go live plan, account or tool railway-cli, its name" }),
    need: "optional",
    what:
      msg({ message: "Every variable and every setting in this file can be typed into Railway's web dashboard. The CLI does the same work from a terminal.", context: "go live plan, account or tool railway-cli, what it is for" }),
    cost: msg({ message: "Free.", context: "go live plan, account or tool railway-cli, what it costs" }),
    certainty: "verified",
    note:
      msg({ message: "The old Go live screen opened with a CLI command, which read as though the CLI were the only way in. It is one of two. Either way you enter every secret yourself: an AI assistant helping you never types one (AGENTS.md).", context: "go live plan, account or tool railway-cli, the note under it" }),
  },
  {
    id: "checkout",
    name: msg({ message: "The starter kit or a clone, and Node.js 22 to run it", context: "go live plan, account or tool checkout, its name" }),
    need: "required",
    what:
      msg({ message: "One command in this file generates your secrets: scripts/fork-init.mjs. It runs on your own machine, from the starter kit on the releases page or a clone of the repository, and writes every secret into a local .env without printing it. You open that file yourself and paste each value into Railway.", context: "go live plan, account or tool checkout, what it is for" }),
    cost: msg({ message: "Free.", context: "go live plan, account or tool checkout, what it costs" }),
    certainty: "verified",
    note: msg({ message: "The repository pins Node 22 in .node-version, and CI runs that same version.", context: "go live plan, account or tool checkout, the note under it" }),
  },
  {
    id: "domain",
    name: msg({ message: "A domain, from a registrar", context: "go live plan, account or tool domain, its name" }),
    need: "required",
    when: msg({ message: "before the village has an address of its own. You can deploy first and add it later", context: "go live plan, account or tool domain, the condition that makes it needed" }),
    what:
      msg({ message: "FRONTEND_URL, every link in an outgoing email, the Google sign-in callback address and the Stripe webhook endpoint are all built from your domain.", context: "go live plan, account or tool domain, what it is for" }),
    cost: msg({ message: "A yearly fee set by whoever you buy it from. This repository records no figure.", context: "go live plan, account or tool domain, what it costs" }),
    certainty: "verified",
    note: msg({ message: "docs/PROVISIONING.md, 'Before you start'.", context: "go live plan, account or tool domain, the note under it" }),
  },
  {
    id: "dns",
    name: msg({ message: "Access to that domain's DNS records", context: "go live plan, account or tool dns, its name" }),
    need: "required",
    what:
      msg({ message: "Two separate jobs need records here. Pointing the domain at Railway takes a CNAME Railway hands you. Proving to Resend that you own the sending domain takes the SPF and DKIM records Resend hands you. Both happen wherever your domain's records already live: your registrar, Cloudflare, whoever holds them.", context: "go live plan, account or tool dns, what it is for" }),
    cost:
      msg({ message: "Free wherever the records already live. Nothing in this platform requires a particular DNS provider.", context: "go live plan, account or tool dns, what it costs" }),
    certainty: "verified",
    note:
      msg({ message: "docs/PROVISIONING.md names DNS and Resend domain verification as human-only. They prove you control something outside this platform, so nobody can do them for you.", context: "go live plan, account or tool dns, the note under it" }),
  },
  {
    id: "resend",
    name: msg({ message: "A Resend account", context: "go live plan, account or tool resend, its name" }),
    need: "recommended",
    what:
      msg({ message: "Every email this village sends goes through Resend: your own founder claim link, member notifications, digests. With no key, email is skipped silently, logged and never sent, and nothing on screen says so.", context: "go live plan, account or tool resend, what it is for" }),
    cost: msg({ message: "The free tier is enough to start.", context: "go live plan, account or tool resend, what it costs" }),
    where: "resend.com",
    certainty: "verified",
    note:
      msg({ message: "docs/PROVISIONING.md step 4 and .env.example. The trap they record: Resend answers HTTP 200 for a sender domain you have not verified and delivers nothing, with no error and no bounce. Comms Settings checks the domain with Resend and refuses a sender address that is not on it.", context: "go live plan, account or tool resend, the note under it" }),
  },
  {
    id: "stripe",
    name: msg({ message: "A Stripe account", context: "go live plan, account or tool stripe, its name" }),
    need: "conditional",
    when: msg({ message: "this village will sell anything with a card", context: "go live plan, account or tool stripe, the condition that makes it needed" }),
    what:
      msg({ message: "Card checkout, memberships, paid stays. Without it, card checkout answers an honest 503 and the manual payment path still grants credits.", context: "go live plan, account or tool stripe, what it is for" }),
    cost: msg({ message: "Stripe's own per-transaction fee. This repository records no figure.", context: "go live plan, account or tool stripe, what it costs" }),
    where: "stripe.com",
    certainty: "verified",
    note:
      msg({ message: "Human-only: Stripe requires the account holder to verify their own identity and banking details directly with Stripe (docs/PROVISIONING.md).", context: "go live plan, account or tool stripe, the note under it" }),
  },
  {
    id: "anthropic",
    name: msg({ message: "An Anthropic API key", context: "go live plan, account or tool anthropic, its name" }),
    need: "optional",
    what:
      msg({ message: "Powers the village assistant: guided proposals, the launch guide, the map concierge and call synthesis. Without a key the assistant hides itself and every other part of the platform keeps working.", context: "go live plan, account or tool anthropic, what it is for" }),
    cost: msg({ message: "Anthropic's own usage-based pricing. This repository records no figure.", context: "go live plan, account or tool anthropic, what it costs" }),
    certainty: "verified",
    note:
      msg({ message: ".env.example, ANTHROPIC_API_KEY. It can be set from Admin, Integrations after login instead of in Railway, which needs VILLAGE_SECRETS_KEY set first.", context: "go live plan, account or tool anthropic, the note under it" }),
  },
  {
    id: "assistant",
    name: msg({ message: "An AI assistant, if you want one", context: "go live plan, account or tool assistant, its name" }),
    need: "optional",
    what:
      msg({ message: "An assistant that can read files and run commands, given docs/FOUNDER_SETUP_PROMPT.md, walks you through this file under one rule from AGENTS.md: \"Explain each step before it happens. Run a command, or take any action that changes something, only after the founder has said yes to that step. Then tell them what happened.\" Secrets never pass through it: it never asks for, reads out, types or pastes a password, a key or a token. You press Save and Launch yourself.", context: "go live plan, account or tool assistant, what it is for" }),
    cost: msg({ message: "Depends on the plan your assistant runs on. This repository records no figure.", context: "go live plan, account or tool assistant, what it costs" }),
    certainty: "unverified",
    note:
      msg({ message: "Marked unverified on purpose. Nothing in this repository tests an assistant working through Railway's pages, your registrar's DNS records, resend.com/domains or the Stripe dashboard, so treat those as the part to watch. Where any document disagrees with AGENTS.md, AGENTS.md wins.", context: "go live plan, account or tool assistant, the note under it" }),
  },
];

/* ── The steps ────────────────────────────────────────────────────────────── */

export const GO_LIVE_STEPS: readonly GoLiveStep[] = [
  {
    id: "project",
    n: 1,
    title: msg({ message: "Get the Railway project ready", context: "go live plan, step 1 (project), its title" }),
    why:
      msg({ message: "Self-host means you create the Railway project and hold it. ReGen-hosted means ReGen Civics creates it and holds the deploy settings. Both paths end at the same running platform.", context: "go live plan, step 1 (project), why the step exists" }),
    points: [
      msg({ message: "Create a Railway project. Its app service runs the published image, ghcr.io/regen-civics/village-os, pinned to a release such as 1.3.0. Never :edge, which is the untested tip of the platform's main branch.", context: "go live plan, step 1 (project), point 1" }), // brand-ok: the upstream platform's own repository or image address, never a village's brand
      msg({ message: "Nobody needs access to the platform repository for this. A village that changes the code forks the repository and connects its own fork as the service's source instead.", context: "go live plan, step 1 (project), point 2" }),
      msg({ message: "On the ReGen-hosted path, confirm with them that the project exists before you go further.", context: "go live plan, step 1 (project), point 3" }),
    ],
  },
  {
    id: "database",
    n: 2,
    title: msg({ message: "Add MySQL and a data volume", context: "go live plan, step 2 (database), its title" }),
    why:
      msg({ message: "The database holds the village. The volume holds every file a member uploads. A deployment with no volume loses those files on the next deploy.", context: "go live plan, step 2 (database), why the step exists" }),
    points: [
      msg({ message: "Add a MySQL service to the project.", context: "go live plan, step 2 (database), point 1" }),
      msg({ message: "Add a volume to the app service, mounted at /app/data.", context: "go live plan, step 2 (database), point 2" }),
      msg({ message: "Connect the app service to MySQL so DATABASE_URL fills itself in as a service reference. You never type that one by hand.", context: "go live plan, step 2 (database), point 3" }),
    ],
    commands: [
      {
        code: "railway volume add --mount-path /app/data",
        note:
          msg({ message: "The dashboard is the documented path (docs/PROVISIONING.md step 2). This CLI form came off the old Go live screen and nothing in this repository confirms the flag spelling, so check it against Railway's own CLI help before you trust it.", context: "go live plan, step 2 (database), note under command 1" }),
        unverified: true,
      },
    ],
  },
  {
    id: "generate",
    n: 3,
    title: msg({ message: "Generate your environment variables", context: "go live plan, step 3 (generate), its title" }),
    why:
      msg({ message: "One script writes every secret this platform needs, correctly formatted, and prints an honest list of what it could not fill in and why.", context: "go live plan, step 3 (generate), why the step exists" }),
    points: [
      msg({ message: "Leave off --domain if you do not have one yet. FRONTEND_URL can be filled in by hand later.", context: "go live plan, step 3 (generate), point 1" }),
      msg({ message: "It does not print the one-time founder password. That is the ADMIN_PASSWORD line in .env, and you read it from the file yourself in step 8.", context: "go live plan, step 3 (generate), point 2" }),
      msg({ message: "MEMBER_SECRETS_KEY and VILLAGE_SECRETS_KEY are sealing keys. Set each once and leave it alone; rotating either makes everything already stored under it unreadable.", context: "go live plan, step 3 (generate), point 3" }),
      msg({ message: "The list of variables it leaves blank is not a failure report. It is the rest of this file.", context: "go live plan, step 3 (generate), point 4" }),
    ],
    commands: [
      {
        code:
          'node scripts/fork-init.mjs --village-name "<your village name>" \\\n' +
          '     --admin-email "<you@example.org>" \\\n' +
          '     --domain "<your-domain.example.org>"',
        note:
          msg({ message: "Writes every secret into a local .env, then lists what it filled in and what it could not, without printing a secret.", context: "go live plan, step 3 (generate), note under command 1" }),
      },
    ],
  },
  {
    id: "variables",
    n: 4,
    title: msg({ message: "Put those values into Railway", context: "go live plan, step 4 (variables), its title" }),
    why:
      msg({ message: "Production reads its variables from Railway. The .env file the last step wrote does not deploy on its own.", context: "go live plan, step 4 (variables), why the step exists" }),
    points: [
      msg({ message: "Railway, your app service, the Variables tab. Open .env yourself and paste in each value. Secrets go in by your own hand, never through an assistant.", context: "go live plan, step 4 (variables), point 1" }),
      msg({ message: "Paste each value alone: no quotes, no spaces, no NAME= in front. VILLAGE_SECRETS_KEY is exactly 64 characters of 0-9 and a-f. If Admin, Integrations refuses it anyway, its banner and the [identity] line in the deploy log name what is wrong with the value.", context: "go live plan, step 4 (variables), point 2" }),
      msg({ message: "Railway holds a changed variable as a staged change until you press Deploy, and the old deployment keeps answering until the new one reads Active.", context: "go live plan, step 4 (variables), point 3" }),
      msg({ message: "Do not set JOURNEY_PASSWORD. The old version of this screen asked for it; .env.example records it as retired, gating a screen that no longer exists.", context: "go live plan, step 4 (variables), point 4" }),
      msg({ message: "The variable table further down says which ones the server refuses to start without.", context: "go live plan, step 4 (variables), point 5" }),
    ],
    commands: [
      {
        code:
          "railway variables \\\n" +
          '  --set "AUTH_TOKEN_SECRET=<from fork-init>" \\\n' +
          '  --set "ADMIN_PASSWORD=<from fork-init>" \\\n' +
          '  --set "FRONTEND_URL=https://<your-domain>"',
        note: msg({ message: "The CLI form. The Variables tab does the same job with no terminal.", context: "go live plan, step 4 (variables), note under command 1" }),
      },
    ],
  },
  {
    id: "deploy",
    n: 5,
    title: msg({ message: "Deploy, and watch the first boot", context: "go live plan, step 5 (deploy), its title" }),
    why:
      msg({ message: "The server applies every pending schema migration itself on the way up, so there is no separate migration step and no approval to give. A boot that cannot apply one binds its port anyway and serves a plain-language maintenance page, so the village never goes dark and silent on a half-applied schema.", context: "go live plan, step 5 (deploy), why the step exists" }),
    points: [
      msg({ message: "The first boot against an empty database was measured at 228 seconds on a cold server, and at 37 seconds against the same server warm. railway.toml gives the health check 900 seconds for that reason. Give it fifteen minutes before deciding something is wrong.", context: "go live plan, step 5 (deploy), point 1" }),
      msg({ message: "/health answers with the build marker, so a green health check also says which commit is live. A build field that never changes means the deploy has not landed.", context: "go live plan, step 5 (deploy), point 2" }),
      msg({ message: "railway up uploads a folder by hand and stamps that marker -dev, so /health cannot confirm the commit after one. Deploy the published image, or a fork connected as the service's source.", context: "go live plan, step 5 (deploy), point 3" }),
    ],
    commands: [
      {
        code: "curl -s https://<your-domain>/health",
        note: msg({ message: "Should answer ok, with a real git SHA in its build field.", context: "go live plan, step 5 (deploy), note under command 1" }),
      },
      {
        code: "npx tsx scripts/run-migration.ts --status",
        note: msg({ message: "Optional. Confirms what the boot already applied.", context: "go live plan, step 5 (deploy), note under command 2" }),
      },
    ],
  },
  {
    id: "domain",
    n: 6,
    title: msg({ message: "Point your domain at the deployment", context: "go live plan, step 6 (domain), its title" }),
    why: msg({ message: "Until this is done the village answers only at whatever address Railway gave it.", context: "go live plan, step 6 (domain), why the step exists" }),
    humanOnly: true,
    points: [
      msg({ message: "Railway dashboard, your service, Settings, Networking, add your custom domain.", context: "go live plan, step 6 (domain), point 1" }),
      msg({ message: "Add the CNAME Railway gives you wherever your domain's DNS records live.", context: "go live plan, step 6 (domain), point 2" }),
      msg({ message: "Set FRONTEND_URL to the same address. Without it no cross-site browser request is allowed, and every link in an outgoing email falls back to whatever address the server happened to be reached at.", context: "go live plan, step 6 (domain), point 3" }),
    ],
  },
  {
    id: "email",
    n: 7,
    title: msg({ message: "Turn on email", context: "go live plan, step 7 (email), its title" }),
    why:
      msg({ message: "Your own founder claim link is the first email this village sends. If email is not working, that link is the thing you lose.", context: "go live plan, step 7 (email), why the step exists" }),
    humanOnly: true,
    points: [
      msg({ message: "Everything email needs is set up in one place once you are signed in: Admin, Comms, Settings (/admin?tab=comms-settings). Its checklist takes your Resend key, adds your sending domain and shows the DNS records to copy, checks verification with Resend, sets the sender name and address, connects delivery reports with one button, takes the postal address for the footer, and sends you a test email that counts once Resend reports it delivered.", context: "go live plan, step 7 (email), point 1" }),
      msg({ message: "You can claim your founder account in the next step before any of this. If email is not working yet, the claim page shows you the link and the reason nothing was sent.", context: "go live plan, step 7 (email), point 2" }),
      msg({ message: "Resend accepts mail through an unverified domain and answers HTTP 200 as if it worked. Nothing arrives. Comms Settings marks the domain verified only when Resend says so, and refuses a sender address that is not on it.", context: "go live plan, step 7 (email), point 3" }),
      msg({ message: "RESEND_API_KEY and EMAIL_FROM still work as Railway variables, and whatever is saved in Comms Settings takes over from them. Saving the key there needs VILLAGE_SECRETS_KEY set.", context: "go live plan, step 7 (email), point 4" }),
    ],
  },
  {
    id: "claim",
    n: 8,
    title: msg({ message: "Claim your founder account", context: "go live plan, step 8 (claim), its title" }),
    why:
      msg({ message: "ADMIN_PASSWORD creates the founder account. Once the village has a founder it refuses everyone except the address in BREAK_GLASS_ADMIN_EMAIL.", context: "go live plan, step 8 (claim), why the step exists" }),
    points: [
      msg({ message: "Open https://<your-domain>/claim, enter your email, your name and the ADMIN_PASSWORD you read from .env yourself, and submit. That page works from a phone, which has mattered: this step has stranded two people so far.", context: "go live plan, step 8 (claim), point 1" }),
      msg({ message: "You get a link to set your own password. If email is working it is also sent to you; if it was not sent, the page shows you the link and the reason.", context: "go live plan, step 8 (claim), point 2" }),
      msg({ message: "Keep BREAK_GLASS_ADMIN_EMAIL set to your own address. fork-init sets it, and if you are ever locked out that address can still claim at /claim with ADMIN_PASSWORD. Forgot-password cannot help an account that never set a password.", context: "go live plan, step 8 (claim), point 3" }),
      msg({ message: "Once Google sign-in works, set FOUNDER_EMAILS to your own address too. A Google sign-in from a listed address that Google has verified gives that existing account the founder role back on every sign-in. On an invite-only village it cannot create a founder from nothing.", context: "go live plan, step 8 (claim), point 4" }),
    ],
    commands: [
      {
        code:
          "curl -X POST https://<your-domain>/api/admin/bootstrap \\\n" +
          '  -H "Content-Type: application/json" \\\n' +
          '  -d \'{"password":"<your ADMIN_PASSWORD>","email":"<you@example.org>","name":"<Your Name>"}\'',
        note:
          msg({ message: "Only for somebody with no browser: the /claim page does the same job. The response carries claimUrl, and an emailNote saying why nothing was sent.", context: "go live plan, step 8 (claim), note under command 1" }),
      },
    ],
  },
  {
    id: "brand",
    n: 9,
    title: msg({ message: "Make the site yours", context: "go live plan, step 9 (brand), its title" }),
    why:
      msg({ message: "Your village's name, tagline, colours, pictures and page copy live in the database, and this wizard is the only place any of it gets set. Nothing in the repository and nothing you typed into Railway carries them.", context: "go live plan, step 9 (brand), why the step exists" }),
    points: [
      msg({ message: "Admin, the road to launch. The stone Name it holds the name, the place and the pictures.", context: "go live plan, step 9 (brand), point 1" }),
      msg({ message: "Every field left blank inherits the platform's own default, so a half-finished village shows something sensible and never something wrong.", context: "go live plan, step 9 (brand), point 2" }),
      msg({ message: "The logo, footer mark and browser tab icon apply live, with no deploy.", context: "go live plan, step 9 (brand), point 3" }),
      msg({ message: "Then open the Launch Plan at /journey-to-launch. It lists what is still missing, including your currency and your timezone, which both ship blank.", context: "go live plan, step 9 (brand), point 4" }),
    ],
  },
  {
    id: "payments",
    n: 10,
    title: msg({ message: "Payments", context: "go live plan, step 10 (payments), its title" }),
    why:
      msg({ message: "Only if this village will take card payments. Skip it otherwise; nothing else waits on it.", context: "go live plan, step 10 (payments), why the step exists" }),
    points: [
      msg({ message: "Set STRIPE_SECRET_KEY in Railway, or from Admin, Integrations if VILLAGE_SECRETS_KEY is set.", context: "go live plan, step 10 (payments), point 1" }),
      msg({ message: "In Stripe, Developers, Webhooks, create an endpoint at https://<your-domain>/api/webhooks/stripe.", context: "go live plan, step 10 (payments), point 2" }),
      msg({ message: "Subscribe it to all five of checkout.session.completed, checkout.session.async_payment_succeeded, invoice.paid, charge.refunded and charge.dispute.created. Skipping invoice.paid means a subscription charges a member every period and grants them nothing past the first one. Skipping the async one means a bank debit never confirms at all.", context: "go live plan, step 10 (payments), point 3" }),
      msg({ message: "Set STRIPE_WEBHOOK_SECRET to that endpoint's signing secret.", context: "go live plan, step 10 (payments), point 4" }),
    ],
  },
  {
    id: "prove",
    n: 11,
    title: msg({ message: "Prove it actually works", context: "go live plan, step 11 (prove), its title" }),
    why:
      msg({ message: "Your first member arriving through an invitation is the real test of email and sign-up together.", context: "go live plan, step 11 (prove), why the step exists" }),
    points: [
      msg({ message: "Sign in, open the Launch Plan at /journey-to-launch, and read what it still lists.", context: "go live plan, step 11 (prove), point 1" }),
      msg({ message: "Invite your first member from your own profile. Members join by invitation link (/register?invite=...), one use each, valid for fourteen days. Somebody without a link asks to join at /request-membership.", context: "go live plan, step 11 (prove), point 2" }),
      msg({ message: "If your village publishes its structure publicly, the well-known document is a second check.", context: "go live plan, step 11 (prove), point 3" }),
      msg({ message: "scripts/smoke-all-modules.mjs is a developer check for a scratch instance with membership.invite_only set to false. It registers accounts with no invitation, so a village on the default setting answers it with 403.", context: "go live plan, step 11 (prove), point 4" }),
    ],
    commands: [{ code: "curl -s https://<your-domain>/.well-known/village.json" }],
  },
  {
    id: "metadata",
    n: 12,
    title: msg({ message: "The social image and the tab icon", context: "go live plan, step 12 (metadata), its title" }),
    why:
      msg({ message: "The old version of this step told founders to edit client/index.html. That file is neutral by construction: it ships byte for byte to every deployment of this platform, so nothing in it may name a village or claim a canonical URL.", context: "go live plan, step 12 (metadata), why the step exists" }),
    points: [
      msg({ message: "Your browser tab icon is set in step 2 of this wizard, under Pictures. The page repaints it from your brand record as it loads.", context: "go live plan, step 12 (metadata), point 1" }),
      msg({ message: "What a shared link shows, its sentence and picture, is set in Make it yours, Pages, Whole site.", context: "go live plan, step 12 (metadata), point 2" }),
      msg({ message: "The server writes them into the pages it sends, with each page's own address, so search engines and chat apps read them with no deploy. Quest pages and a role's page carry their own.", context: "go live plan, step 12 (metadata), point 3" }),
    ],
  },
];

/* ── The variables, and what breaks without each one ──────────────────────── */

export const GO_LIVE_ENV: readonly GoLiveEnvVar[] = [
  {
    name: "DATABASE_URL",
    need: "required",
    breaks: msg({ message: "The server refuses to start.", context: "go live plan, variable DATABASE_URL, what breaks without it" }),
    where: msg({ message: "Railway, filled in for you as a MySQL service reference", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "AUTH_TOKEN_SECRET",
    need: "required",
    breaks:
      msg({ message: "The server invents a new one on every restart, which signs every member out every time it restarts.", context: "go live plan, variable AUTH_TOKEN_SECRET, what breaks without it" }),
    where: msg({ message: "Railway, generated by fork-init", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "ADMIN_PASSWORD",
    need: "required",
    breaks:
      msg({ message: "Nobody can claim the village. After the first claim it works only for BREAK_GLASS_ADMIN_EMAIL.", context: "go live plan, variable ADMIN_PASSWORD, what breaks without it" }),
    where: msg({ message: "Railway, generated by fork-init", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "FRONTEND_URL",
    need: "required",
    breaks:
      msg({ message: "No cross-site browser request is allowed, and email links point wherever the server was last reached.", context: "go live plan, variable FRONTEND_URL, what breaks without it" }),
    where: msg({ message: "Railway", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "BREAK_GLASS_ADMIN_EMAIL",
    need: "recommended",
    breaks: msg({ message: "A village that loses every admin has no way back in.", context: "go live plan, variable BREAK_GLASS_ADMIN_EMAIL, what breaks without it" }),
    where: msg({ message: "Railway, set by fork-init to your own address", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "MEMBER_SECRETS_KEY",
    need: "recommended",
    breaks:
      msg({ message: "Members cannot store their own AI key or agent-inbox secret. Rotating it makes every stored member key unreadable.", context: "go live plan, variable MEMBER_SECRETS_KEY, what breaks without it" }),
    where: msg({ message: "Railway, generated by fork-init, set once", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "VILLAGE_SECRETS_KEY",
    need: "recommended",
    breaks:
      msg({ message: "Admin, Integrations refuses every save, so every third-party key has to come from Railway instead.", context: "go live plan, variable VILLAGE_SECRETS_KEY, what breaks without it" }),
    where: msg({ message: "Railway, generated by fork-init, set once", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "FOUNDER_EMAILS",
    need: "conditional",
    when: msg({ message: "Google sign-in is set up", context: "go live plan, variable FOUNDER_EMAILS, the condition that makes it needed" }),
    breaks:
      msg({ message: "Google sign-in cannot give an existing founder account its role back. It never creates a founder from nothing on an invite-only village.", context: "go live plan, variable FOUNDER_EMAILS, what breaks without it" }),
    where: msg({ message: "Railway", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "BACKUP_EXPORT_TOKEN",
    need: "recommended",
    breaks:
      msg({ message: "The uploads half of the GitHub Actions backup answers 503, so member uploads are in no backup while the database dump still looks green. Run that backup only from a private repository.", context: "go live plan, variable BACKUP_EXPORT_TOKEN, what breaks without it" }),
    where: msg({ message: "Railway, generated by fork-init", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "EMAIL_FROM",
    need: "recommended",
    // There is no fallback sender any more: with none set, nothing is sent
    // (resolvedEmailSender in server/lib/comms/mailer.ts).
    breaks: msg({ message: "Nothing is sent. Every email is recorded as not sent until a sender is set here or in Comms Settings.", context: "go live plan, variable EMAIL_FROM, what breaks without it" }),
    where: msg({ message: "Railway, or Admin, Comms Settings", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "RESEND_API_KEY",
    need: "recommended",
    breaks:
      msg({ message: "Every email is recorded as not sent, and nothing leaves the village. Comms Settings shows it as the first open step.", context: "go live plan, variable RESEND_API_KEY, what breaks without it" }),
    where: msg({ message: "Railway, or Admin, Comms Settings", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "TRUSTED_PROXY_HOPS",
    need: "recommended",
    breaks: msg({ message: "Rate limits key on the wrong address. 1 is correct on Railway.", context: "go live plan, variable TRUSTED_PROXY_HOPS, what breaks without it" }),
    where: msg({ message: "Railway", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "GOOGLE_CLIENT_ID",
    need: "optional",
    breaks: msg({ message: "The sign-in page shows no Google button. Email and password still work.", context: "go live plan, variable GOOGLE_CLIENT_ID, what breaks without it" }),
    where: msg({ message: "Railway, or Admin, Integrations", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "GOOGLE_CLIENT_SECRET",
    need: "optional",
    breaks: msg({ message: "The same, and both are needed together.", context: "go live plan, variable GOOGLE_CLIENT_SECRET, what breaks without it" }),
    where: msg({ message: "Railway, or Admin, Integrations", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "STRIPE_SECRET_KEY",
    need: "conditional",
    when: msg({ message: "this village sells with a card", context: "go live plan, variable STRIPE_SECRET_KEY, the condition that makes it needed" }),
    breaks: msg({ message: "Card checkout answers an honest 503. The manual payment path still grants credits.", context: "go live plan, variable STRIPE_SECRET_KEY, what breaks without it" }),
    where: msg({ message: "Railway, or Admin, Integrations", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "STRIPE_WEBHOOK_SECRET",
    need: "conditional",
    when: msg({ message: "this village sells with a card", context: "go live plan, variable STRIPE_WEBHOOK_SECRET, the condition that makes it needed" }),
    breaks: msg({ message: "Settlements are unverified or rejected, so orders never credit.", context: "go live plan, variable STRIPE_WEBHOOK_SECRET, what breaks without it" }),
    where: msg({ message: "Railway, or Admin, Integrations", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "ANTHROPIC_API_KEY",
    need: "optional",
    breaks: msg({ message: "The village assistant hides. Every form and the rest of the platform keep working.", context: "go live plan, variable ANTHROPIC_API_KEY, what breaks without it" }),
    where: msg({ message: "Railway, or Admin, Integrations", context: "go live plan, variables table, where a variable is set" }),
  },
  {
    name: "ERROR_WEBHOOK_URL",
    need: "optional",
    breaks: msg({ message: "Crashes still alert admins in the app; nothing reaches an outside channel.", context: "go live plan, variable ERROR_WEBHOOK_URL, what breaks without it" }),
    where: msg({ message: "Railway, or Admin, Integrations", context: "go live plan, variables table, where a variable is set" }),
  },
];

export const GO_LIVE_REFERENCES: readonly GoLiveReference[] = [
  {
    path: "START_HERE.md",
    what: msg({ message: "The guide to running a village, on one computer with Docker or on a hosting provider.", context: "go live plan, repository file START_HERE.md, what it holds" }),
  },
  {
    path: ".env.example",
    what: msg({ message: "The reference for every variable, and what breaks without each one.", context: "go live plan, repository file .env.example, what it holds" }),
  },
  {
    path: "docs/PROVISIONING.md",
    what: msg({ message: "The full walkthrough this file is drawn from, including the ReGen-hosted path.", context: "go live plan, repository file docs/PROVISIONING.md, what it holds" }),
  },
  {
    path: "docs/FOUNDER_SETUP_PROMPT.md",
    what: msg({ message: "The same walkthrough written to be pasted into a founder's own AI assistant.", context: "go live plan, repository file docs/FOUNDER_SETUP_PROMPT.md, what it holds" }),
  },
  {
    path: "AGENTS.md",
    what: msg({ message: "The rules that assistant follows. It explains each step and runs one only after you say yes.", context: "go live plan, repository file AGENTS.md, what it holds" }),
  },
  {
    path: "docs/FORK_RUNBOOK.md",
    what: msg({ message: "The long-form reference, with the reasoning behind each variable.", context: "go live plan, repository file docs/FORK_RUNBOOK.md, what it holds" }),
  },
  {
    path: "docs/GOOGLE_SIGN_IN.md",
    what: msg({ message: "Registering your own Google OAuth client, about ten minutes.", context: "go live plan, repository file docs/GOOGLE_SIGN_IN.md, what it holds" }),
  },
  {
    path: "ops/RELEASES.md",
    what: msg({ message: "Pulling a published release, pinning a version, and running one without Railway.", context: "go live plan, repository file ops/RELEASES.md, what it holds" }),
  },
  {
    path: "railway.toml",
    what: msg({ message: "How a fork deployed from its own repository builds and starts on Railway, and why the health check waits 900 seconds.", context: "go live plan, repository file railway.toml, what it holds" }),
  },
  { path: "scripts/fork-init.mjs", what: msg({ message: "The script in step 3 that generates your secrets.", context: "go live plan, repository file scripts/fork-init.mjs, what it holds" }) },
];

/* ── Rendering the same objects into a file a founder can save ────────────── */

const NEED_WORD: Record<GoLiveNeed, MessageDescriptor> = {
  required: msg({ message: "Required", context: "go live plan, how much something is needed: required" }),
  recommended: msg({ message: "Strongly recommended", context: "go live plan, how much something is needed: strongly recommended" }),
  conditional: msg({ message: "Only if", context: "go live plan, how much something is needed: only if a condition holds" }),
  optional: msg({ message: "Optional", context: "go live plan, how much something is needed: optional" }),
};

/**
 * The short word alone, for a badge with no room for a condition. The panel
 * puts the condition on its own line underneath.
 */
export function needWord(need: GoLiveNeed): string {
  return i18n._(NEED_WORD[need]);
}

/**
 * The requirement line for one entry, spelled identically on screen and in the
 * downloaded file. A conditional entry reads "Only if <condition>"; a required
 * one that carries a `when` reads "Required <qualifier>".
 */
export function needLabel(entry: { need: GoLiveNeed; when?: MessageDescriptor }): string {
  const word = i18n._(NEED_WORD[entry.need]);
  return entry.when ? word + " " + i18n._(entry.when) : word;
}

export interface GoLivePackageOptions {
  /** The village's own name, when the caller has the brand record. */
  villageName?: string;
  /** The date the file was generated, so a stale copy can be told apart. */
  generatedOn?: string;
}

/** A safe, readable filename for the download. */
export function goLivePackageFilename(villageName?: string): string {
  const slug = String(villageName ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug ? "go-live-" + slug + ".md" : "go-live.md";
}

/**
 * The package, as markdown. Every line of it comes from the four lists above,
 * which is what stops the file and the screen from disagreeing.
 */
export function renderGoLivePackage(opts: GoLivePackageOptions = {}): string {
  const village = String(opts.villageName ?? "").trim();
  const out: string[] = [];
  const push = (...lines: string[]) => out.push(...lines);
  const FENCE = "```";

  const say = (d: MessageDescriptor) => i18n._(d);
  const generatedOn = opts.generatedOn;

  push("# Go live" + (village ? ": " + village : ""), "");
  push(
    say(msg({ message: "Everything needed to put this village on the internet. Hand it to a developer, or to an AI assistant that explains each step and runs one only after you say yes to it.", context: "go live package file, opening paragraph" })),
    "",
  );
  if (generatedOn) {
    push(say(msg({ message: `Generated ${generatedOn} from the Go live step of this village's admin.`, context: "go live package file, line giving the date it was made" })), "");
  }
  push(
    say(msg({ message: "Two words appear throughout. VERIFIED means the claim was read out of this platform's own repository. UNVERIFIED means nobody has confirmed it, so check it before you rely on it.", context: "go live package file, paragraph explaining the words verified and unverified" })),
    "",
  );

  push("## " + say(msg({ message: "Before any command here can run", context: "go live package file, heading of the prerequisites" })), "");
  for (const p of GO_LIVE_PREREQS) {
    push("### " + say(p.name), "");
    push("- " + needLabel(p) + "." + (p.certainty === "unverified" ? " UNVERIFIED." : ""));
    push("- " + say(msg({ message: "What it is for:", context: "go live package file, label before what a prerequisite is for" })) + " " + say(p.what));
    push("- " + say(msg({ message: "What it costs:", context: "go live package file, label before what a prerequisite costs" })) + " " + say(p.cost));
    if (p.where) push("- " + say(msg({ message: "Where:", context: "go live package file, label before where to get a prerequisite" })) + " " + p.where);
    if (p.note) push("- " + say(msg({ message: "Note:", context: "go live package file, label before a prerequisite's note" })) + " " + say(p.note));
    push("");
  }

  push("## " + say(msg({ message: "The steps", context: "go live package file, heading of the steps" })), "");
  for (const s of GO_LIVE_STEPS) {
    push("### " + s.n + ". " + say(s.title) + (s.humanOnly ? " (" + say(msg({ message: "only you can do this one", context: "go live package file, tag on a step only a person can do" })) + ")" : ""), "");
    push(say(s.why), "");
    for (const point of s.points) push("- " + say(point));
    push("");
    for (const c of s.commands ?? []) {
      push(FENCE, c.code, FENCE);
      if (c.unverified) push("UNVERIFIED. " + (c.note ? say(c.note) : ""));
      else if (c.note) push(say(c.note));
      push("");
    }
  }

  push("## " + say(msg({ message: "The variables", context: "go live package file, heading of the variables table" })), "");
  push("| " + say(msg({ message: "Variable", context: "go live package file, variables table column head" })) + " | " + say(msg({ message: "Needed", context: "go live package file, variables table column head" })) + " | " + say(msg({ message: "What breaks without it", context: "go live package file, variables table column head" })) + " | " + say(msg({ message: "Where it is set", context: "go live package file, variables table column head" })) + " |");
  push("| --- | --- | --- | --- |");
  for (const v of GO_LIVE_ENV) {
    push("| " + v.name + " | " + needLabel(v) + " | " + say(v.breaks) + " | " + say(v.where) + " |");
  }
  push("");
  push(
    say(msg({ message: "JOURNEY_PASSWORD shows up in older notes and in the previous version of this step. It gated a screen that was retired. Setting it now does nothing.", context: "go live package file, note about the retired journey password" })),
    "",
  );

  push("## " + say(msg({ message: "Where the detail lives in the repository", context: "go live package file, heading of the repository references" })), "");
  for (const r of GO_LIVE_REFERENCES) push("- " + r.path + ": " + say(r.what));
  push("");

  push("## " + say(msg({ message: "What this file does not do", context: "go live package file, heading of the limits" })), "");
  push(
    "- " + say(msg({ message: "It runs nothing. Every command here is still run by a person, or by an assistant after you have said yes to that step.", context: "go live package file, limit: it runs nothing" })),
    "- " + say(msg({ message: "It carries none of your secrets. The values in angle brackets are placeholders, and the real ones are in the .env that scripts/fork-init.mjs writes in step 3.", context: "go live package file, limit: it carries no secrets" })),
    "- " + say(msg({ message: "It does not cover the three steps nobody can do for you: DNS records, Resend sender verification, and creating your own Stripe account. Each one proves you control something outside this platform.", context: "go live package file, limit: three steps nobody can do for you" })),
    "",
  );
  return out.join("\n");
}
