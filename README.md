# Village OS

Village OS is software for running a village: a land project, a co-op, a
community of any size. Members take on quests, thank each other in a way the
whole village can see, decide things together by proposal and vote, and can
always see who holds which power and how to give it back. Modules add the
rest (a map of the land, a forum, messages, events, stays, a library, a shared
exchange, crowdfunding) and each village chooses which ones it runs.
[docs/MODULES.md](docs/MODULES.md) lists every module. It is generated from the
code, so take any count from there.

It is developed in the open by ReGen Civics.

- **Free and open source.** AGPL-3.0-or-later licence (`LICENSE`). Use it, change it, run as
  many villages as you like. See [License](#license) below.
- **You host it yourself.** On a laptop to try it, on a small server you rent,
  or on a hosting provider such as Railway. The software is free; you pay your
  own hosting provider, if you use one.
- **Setup needs a computer.** About an hour the first time, most of it
  waiting. An AI assistant can walk you through it, explaining each step and
  running each command only after you say yes.
- **English and Spanish.** The interface is written in English and can be read
  in Spanish. Spanish reached the whole site in release 1.3.65 as a first pass,
  and most of it still waits for a native speaker's review. A sentence with no
  Spanish yet shows in English. A reader can pick a language, and each village
  chooses which languages it offers. A village translates its own pages and
  role cards itself. The guides are in English.

## Run your own village

- **[START_HERE.md](START_HERE.md)**: the guide, written for people.
- **[docs/FOUNDER_SETUP_PROMPT.md](docs/FOUNDER_SETUP_PROMPT.md)**: paste it
  into your own AI assistant and it guides you through every step.
- **[AGENTS.md](AGENTS.md)**: the rules that assistant follows.
- The starter kit (`village-os-starter-<version>.zip`), and the image
  `ghcr.io/regen-civics/village-os:<version>`, are on the
  [releases page](https://github.com/ReGen-Civics/village-os/releases).

A village runs one published image with its own database, domain and settings.
Its name, words, pictures and modules are set in its own Admin after the first
sign-in, so most villages never touch the code.

## For AI assistants and integrators

Each village serves, at its own address, an agent API and a connector for a member's own assistant.
The member makes a token in the village, or signs in on the village's own page when the assistant
asks, and the assistant then acts within that member's own access. The connector is a remote MCP
server, in the software since release 1.3.0. MCP is the Model Context Protocol, which AI assistants
use to reach tools. These files describe both. Of them, only `docs/MODULES.md` is in the starter
kit: read the others in the repository.

- [docs/VILLAGE_OVERVIEW.md](docs/VILLAGE_OVERVIEW.md#6-integrating-with-a-village), section 6: the
  endpoints, the sign-in and the limits.
- [docs/skills/](docs/skills/): the skills a village serves to a member's agent.
- [docs/skills/references/openapi.json](docs/skills/references/openapi.json): the agent API as OpenAPI.
- [docs/MODULES.md](docs/MODULES.md): the list of modules, generated from the code.
- [docs/registry/index.json](docs/registry/index.json): the generated map of what the software contains.

## Modules

There is no plugin system. A module is code in this repository, and new ones
reach villages in one of two ways:

- **Offer it to the shared Module Library** by pull request. It is reviewed,
  and once merged it ships in the next release, where every village can turn
  it on. [docs/modules/START_HERE.md](docs/modules/START_HERE.md) explains how
  a module is built and what review checks.
- **Keep it in a private fork** of your own. That is yours to change as you
  like. The further a fork drifts from this repository, the harder each
  upgrade is to merge.

## Get help

- Questions, bugs and ideas: [GitHub issues](https://github.com/ReGen-Civics/village-os/issues).
  Say what you did and what you saw. Never paste a password or a key.
- About the project: <https://regencivics.earth/village-os>.
- A security problem: [SECURITY.md](SECURITY.md) has the private route. A
  public issue is not it.

## Understand it

- [docs/GOVERNANCE.md](docs/GOVERNANCE.md): what a decision is, how a vote is
  counted, and which of the founder's rulings are built. Generated from the
  engine, and a build step fails when the two come apart.
- [docs/TOKENS.md](docs/TOKENS.md): every token a village issues, who may move
  it, and what happens to it when a moon closes. Generated the same way.
- [docs/MODULES.md](docs/MODULES.md): every module, generated from the code.
- [docs/FORK_RUNBOOK.md](docs/FORK_RUNBOOK.md): every environment variable,
  seed and operational trap, with the reasoning.

## Change the platform

Start with [CONTRIBUTING.md](CONTRIBUTING.md): the gates and that they are
enforced, the house writing rules, how migrations are numbered, how a module
is reviewed. [CLAUDE.md](CLAUDE.md) is the working brief for contributors and
their coding assistants, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) is
the system map.

`CODE_OF_CONDUCT.md` applies everywhere the project runs.

## License

Village OS is licensed under the GNU Affero General Public License, version 3 or any later
version (AGPL-3.0-or-later). The full text is in `LICENSE`.

In plain words:

- Anyone may use, change and host Village OS, for any purpose.
- Anyone who runs a changed version for other people must offer those people its source code. The
  footer of every village links the public Village OS source. A village that changes the code sets
  its own link in the village setting `village.source_url` (Admin), and the footer then shows a
  second link to the village's own copy. It must be an https address.
- Nobody may take it, close it and sell it. Anything built from it stays open under the same
  license, and so does every future repository of the project.
- Modules are under the same license as the rest.

Versions released before 2026-11-09 were under the MIT License, and those copies stay MIT. See
`NOTICE`. The names are covered separately: see `TRADEMARKS.md`. To contribute, read
`CONTRIBUTING.md`.
