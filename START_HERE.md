# Start here: run your own village on Village OS

Village OS is free and open source software for running a village: a land
project, a co-op, a community of any size. Members take on quests, thank each
other, decide things together, and can see who holds which power. You host it
yourself, choose your settings and modules, and you may change any part of the
code.

**What it costs.** The software is free (AGPL-3.0-or-later licence). You pay your own
hosting provider, if you use one. Setting it up needs a computer.

**What you need.**

- A computer with Windows, macOS or Linux, where you can install programs.
- About an hour for the first run, most of it waiting for downloads.
- For a village other people use: a domain name, and an account with an email
  sender (Resend) so the village can send password resets and notices.
- The software reads in English and Spanish. Spanish reached the whole site in
  release 1.3.65 as a first pass, and most of it still waits for a native
  speaker's review. A sentence with no Spanish yet shows in English. This guide
  and the other guides are in English.

**Doing this with an AI assistant?** Give it
[`docs/FOUNDER_SETUP_PROMPT.md`](docs/FOUNDER_SETUP_PROMPT.md). It will explain
each step and run a command only after you say yes. The assistant's own rules
are in [`AGENTS.md`](AGENTS.md).

There are two ways to run it. Part A puts everything on one computer with
Docker: your laptop to try it, or a small server you rent. Part B uses a
hosting provider such as Railway. Both run the same software.

---

## Part A: one computer, with Docker

### 1. Install two things

- **Docker.** Docker Desktop on Windows or macOS
  (<https://www.docker.com/products/docker-desktop/>), Docker Engine on Linux.
  Start it, then check in a terminal: `docker version` prints a client and a
  server.
- **Node.js 22 or newer** (<https://nodejs.org>). It runs one setup script.
  Check: `node -v`.

### 2. Get the files

Either download `village-os-starter-<version>.zip` from the latest release at
<https://github.com/ReGen-Civics/village-os/releases> and unzip it, or clone the
whole repository if you mean to change the code:

```
git clone --branch v1.10.10 https://github.com/ReGen-Civics/village-os.git
```

That is the release this file belongs to. Never clone without `--branch`: the
tip of `main` is unreleased work.

Open a terminal in that folder. Never start from a copy of somebody else's
village folder: it holds their secrets and their members' data.

### 3. Write your settings

```
node scripts/fork-init.mjs --compose --village-name "Your Village" --admin-email you@example.org
```

This writes a file called `.env` with every secret generated for you, and
lists what it could not fill in (email, mostly). It does not show you the
founder password on screen. Open `.env` in a text editor when you need it and
find the line `ADMIN_PASSWORD=`. Keep `.env` private: anybody holding it holds
your village. On Linux or a Mac, make it readable by you alone:

```
chmod 600 .env
```

### 4. Start the village

```
docker compose up -d
docker compose ps
```

The first start downloads the software and builds the database, and takes a
few minutes. Run `docker compose ps` again every minute or so until the app
reads `healthy`. Check it at
<http://localhost:3000/health>: it should say `"status":"ok"`.

### 5. Claim it

Open <http://localhost:3000/claim>. Enter your email, your name, and the
`ADMIN_PASSWORD` from `.env`. The page gives you a link to set your own
password; open it and choose one. You are now the village's founder, and at
`/claim` the shared password stops working for everybody but you.

The shared password still opens one other door: the download of your whole
village, every member's data included (`docs/RUNBOOK.md`, "Taking the whole
village with you"). Keep it as private as `.env` itself, and change it when
anyone who has seen it stops running the village.

### 6. Make it yours

Sign in, open **Admin**, and press **See the road to launch**. Its stone
**Name it** holds the name, the line under it, where you are and your
pictures. Your colours are in the **Library**, under Look and names. Modules
are switched on in the **Greenhouse**. Then open the
**Launch Plan** (`/journey-to-launch`). It lists what is still missing,
including the currency your prices are in, which ships blank on purpose, and
the timezone your days start in, which starts on UTC until you choose yours or
confirm it. The timezone has to be answered before your launch vote.

A new village starts with a plain welcome page and none of the first
village's own story pages. Neutral starting text for your legal and membership
wording, with places for your name, legal entity, data controller and contact,
is in `server/seeds/templates/` in the full repository.

### 7. Put it on the internet (a rented server)

Skip this on a laptop. On a server you rent, point your domain at it, then put
a web server with HTTPS in front of the village. Caddy is the shortest, and it
fetches and renews the certificate by itself. Do not run it by hand in a
terminal: that stops when you log out or the server restarts. Install it as a
service, which starts on boot and restarts if it crashes.

1. Open ports 80 and 443 on the server's firewall (Caddy needs 80 to get the
   certificate), and check your domain's DNS record points at the server.
2. Install Caddy from its own package repository, following
   <https://caddyserver.com/docs/install>. On Debian and Ubuntu that creates and
   starts a `caddy` systemd service.
3. Replace the contents of `/etc/caddy/Caddyfile` with this, using your domain.
   The village listens on `127.0.0.1:3000`, which only this server can reach, so
   Caddy is the only way in from outside:

   ```
   village.example.org {
       reverse_proxy 127.0.0.1:3000
   }
   ```

4. Load it and make sure it keeps running after a reboot:

   ```
   sudo systemctl enable --now caddy
   sudo systemctl reload caddy
   sudo systemctl status caddy
   ```

5. Set `FRONTEND_URL=https://village.example.org` in `.env`, then run
   `docker compose up -d` again so the village reads it.
6. **Check HTTPS before you claim.** From another computer, open
   `https://village.example.org/health`. It should load with no certificate
   warning and say `"status":"ok"`. If it does not, read
   `sudo journalctl -u caddy --no-pager | tail -50` (usually the DNS record or
   port 80 is not right yet) and fix that first.

Claim the village (`/claim`) only at the `https://` address, never over plain
`http://` and never at `http://server-ip:3000`: the claim sets your admin
password, and over plain HTTP it crosses the internet in the open.

The village answers on this server's own `localhost:3000` only, so the web
server is the one way in and sign-in always travels over HTTPS. Keep it that
way on a rented server: setting `VILLAGE_BIND=0.0.0.0` opens port 3000 to the
whole internet over plain HTTP.

Nothing outside the server tells you when the village stops answering. Point a
free uptime checker at `https://village.example.org/health` (it answers `503`
when the database does not), and set `ERROR_WEBHOOK_URL` in `.env` to a chat
webhook if you want crashes sent somewhere you will see them.

### 8. Email

Create an account at <https://resend.com>, verify your domain there (it shows
you the DNS records to add), then set `RESEND_API_KEY` and
`EMAIL_FROM=Your Village <hello@your-domain>` in `.env` and run
`docker compose up -d`. Resend answers "success" for a domain you have not
verified and delivers nothing, so wait until Resend marks the domain verified.

### 9. Invite people

Members join by invitation. Open your profile and make an invitation link for
each person: one use each, valid for fourteen days. Before your village
launches, each person who makes their account with a link you made is a member
straight away. Only founding members vote on the launch, and it carries when
three of them say yes, so give the two people starting the village with you
the Founder access on their card in Admin, People. After launch, a link is one
vouch of the three a newcomer needs (`membership.vouches_required`). Somebody
without a link can ask to join at `/request-membership`, and the request lands
in your Admin.

---

## Part B: a hosting provider (Railway)

1. Create a project with three things: a MySQL service, a service that runs
   the image `ghcr.io/regen-civics/village-os:1.10.10`, and a volume on that service
   mounted at `/app/data`.
2. On your own computer, get the files (step 2 above) and run
   `node scripts/fork-init.mjs --village-name "Your Village" --admin-email you@example.org --domain village.example.org`.
3. Copy each value from `.env` into the service's Variables, by hand. Set
   `DATABASE_URL` as a reference to the MySQL service's `MYSQL_URL`: in the app
   service's Variables, add `DATABASE_URL` with the value
   `${{MySQL.MYSQL_URL}}` (use your MySQL service's name if you renamed it).
4. Give the service an address: in its Settings, under Networking, click
   **Generate Domain** (an address ending in `.up.railway.app`), or add your own
   domain there and create the CNAME record Railway shows at your DNS provider.
   That address is where you open `/claim`.
5. Deploy. The first boot builds the database; give it up to fifteen minutes
   before you worry. Then continue from step 5 above, at the address from step 4.

[`docs/PROVISIONING.md`](docs/PROVISIONING.md) walks the hosted path in
detail, including custom domains, payments and the health check.

---

## Backups

**Until a copy of your village exists somewhere other than the computer it
runs on, one broken disk ends it.** A backup is three things: the database,
the folder of uploaded photographs and documents, and a copy of your `.env`.
The `.env` holds the keys the database is sealed and signed with
(`VILLAGE_SECRETS_KEY`, `MEMBER_SECRETS_KEY`, `AUTH_TOKEN_SECRET` and the
rest). A database restored on a new machine without them cannot open the keys
it stored, and signs every member out. Keep that copy somewhere private, such
as a password manager, apart from the `backups` folder.

On one computer with Docker, from the village's folder (in a Bash shell: on
Windows, Git Bash or WSL):

```
mkdir -p backups
docker compose exec -T db sh -c 'exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction --no-tablespaces village' | gzip > backups/village-$(date +%F).sql.gz
MSYS_NO_PATHCONV=1 docker run --rm -v village-os_village-data:/data:ro -v "$PWD/backups":/backup alpine:3.20 tar czf /backup/uploads-$(date +%F).tar.gz -C /data .
```

Copy the `backups` folder somewhere else: another disk, another machine, a
storage service. Do it on a schedule (cron, Task Scheduler), and keep more
than one day.

**Which backup fits which setup.** On one computer with Docker (this part),
use the commands above, or the ready script that does the same on a schedule
and encrypts the result with your own key: `ops/backup/compose-backup.sh`. Its
header says how to set it up (a public key file, one `crontab -e` line). It
keeps the dump, the uploads and a copy of `.env` as three encrypted files in
`backups/`; copying that folder off the computer, and keeping `.env` in a
password manager as well, is still your job. On a hosting provider such as
Railway (part B), use the provider's own database backups and volume
snapshots instead, and the GitHub backup below if you want your own encrypted
copy. That GitHub backup needs a database reachable from the internet, which
the compose database is not, so it does not fit the one-computer path. To
restore the script's files, decrypt each one first with `gpg --decrypt` on the
machine that holds your private key, then use the commands below.

To restore into a fresh install, put your `.env` back first, then start only
the database, wait for it to be ready, load both files, and start the village:

```
docker compose up -d --wait db
gunzip -c backups/village-DATE.sql.gz | docker compose exec -T db sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" village'
docker compose create app
MSYS_NO_PATHCONV=1 docker run --rm -v village-os_village-data:/data -v "$PWD/backups":/backup alpine:3.20 tar xzf /backup/uploads-DATE.tar.gz -C /data
docker compose up -d
```

These exact commands are run, and the restored village signed into, on every
change to the self-host path and to this file
(`.github/workflows/selfhost-smoke.yml`). `MSYS_NO_PATHCONV=1` stops Git Bash
on Windows rewriting `/data` and `/backup` into Windows paths, and does nothing
anywhere else. `scripts/start-here-backup-contract.test.mjs` fails if this
section and the smoke stop matching.

On a hosting provider, use its own database backups and volume snapshots, and
download a copy now and then. `docs/RUNBOOK.md` covers an encrypted nightly
backup with a restore drill, run from a **private** GitHub repository. Never
run it from a public one: anybody can download a public repository's workflow
artifacts and read its logs.

## Upgrading

A new version is a new image tag. Read [`docs/UPGRADING.md`](docs/UPGRADING.md)
first, take a backup, then change `VILLAGE_OS_IMAGE` in `.env` (or the image
on your hosting provider) to the new version and run
`docker compose pull && docker compose up -d`. The village applies its own
database changes as it starts.

## Modules, and changing the code

Every village ships with the same modules, and you choose which are on
([`docs/MODULES.md`](docs/MODULES.md) lists them). To add
something new, either offer it to the shared Module Library by pull request,
where it is reviewed and can reach every village
([`docs/modules/START_HERE.md`](docs/modules/START_HERE.md)), or keep it in a
private fork of your own. A private fork is yours to change; the further it
drifts, the harder each upgrade is to merge.

## Help

- Questions and bugs: <https://github.com/ReGen-Civics/village-os/issues>. Say
  what you did and what you saw, never a password or a key.
- About the project: <https://regencivics.earth/village-os>.
- A security problem: [`SECURITY.md`](SECURITY.md), privately, never in a
  public issue.
