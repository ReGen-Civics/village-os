# syntax=docker/dockerfile:1.7
#
# One image, many villages.
#
# Every village runs this image: published as ghcr.io/regen-civics/village-os by
# .github/workflows/release.yml, started by docker-compose.yml on one machine,
# and built by Railway for a village deploying from source (railway.toml sets
# the Dockerfile builder). It replaced the nixpacks build on 2026-08-31.
#
# The two facts that shape everything below:
#
#  1. `scripts/build-server.mjs` bundles the server with esbuild
#     `packages: "external"`, so NOTHING from node_modules ends up inside
#     dist/index.js. Production node_modules must ship in the image. Measured
#     at 052d042 from the built bundle itself, the packages it imports are:
#     bcrypt, compression, dotenv, express, ical.js, multer, mysql2, viem, and
#     sharp. Two of those are easy to miss by reading the source: sharp arrives
#     through a dynamic `import("sharp")`, and dotenv through a side-effect
#     `import "dotenv/config"` with no `from` clause. The last RUN in this file
#     re-derives that list from the built bundle and fails the build if any of
#     it is unresolvable, so nobody has to maintain it by hand.
#
#  2. The running server reads real files off disk, not just dist/. Every one
#     of them is copied below with the line that reads it. A missing one is a
#     silent degradation, not a crash: `docs/knowledge` missing only prints
#     "[knowledge] docs/knowledge missing" and Maia serves an empty shelf.
#
# Running a village: START_HERE.md, with docker-compose.yml, which also starts
# the database. Building and running it by hand, against a MySQL you already
# have, with the .env that `node scripts/fork-init.mjs` writes:
#
#   docker build --build-arg GIT_SHA=$(git rev-parse HEAD) -t village-os .
#   docker run -p 3000:3000 --env-file .env -v village-data:/app/data village-os
#
# GIT_SHA is what lets /health say which commit is serving; without it the
# marker reads "dev". DATABASE_URL is the only variable the server refuses to
# boot without, and ADMIN_PASSWORD is what the /claim page needs to create the
# founder: without it nobody can ever sign in as one. AUTH_TOKEN_SECRET should
# be set too: unset, the server uses a random per-process secret, so every
# restart logs everybody out. The volume is where uploads live; without it
# they vanish with the container.
#
# Debian rather than Alpine on purpose. bcrypt resolves its native binding
# through node-gyp-build and sharp through @img/sharp-linux-x64, and both pick
# their glibc prebuilds here. Alpine would send both down the musl path, which
# is a different set of prebuilds and a compile when one is missing.
#
# Pinned by digest (R123): a tag is a name the publisher can move, so the same
# commit could build on a different base from one day to the next. The digest
# is the multi-arch index for node:22-bookworm-slim as resolved on 2026-11-15
# (Docker Hub and mirror.gcr.io agreed). Dependabot has a `docker` entry, but
# this FROM reads the image through an ARG, which Dependabot may not follow, so
# do not count on it opening the bump. To refresh by hand, read the index
# digest and replace the one above (keep the tag beside it for the reader):
#   docker buildx imagetools inspect node:22-bookworm-slim --format '{{.Manifest.Digest}}'

ARG NODE_IMAGE=node:22-bookworm-slim@sha256:e9f565d32859f0cbfb52125eafe8be39390f24dac302dc3cdf566e8ba3ab21ee


# ---------------------------------------------------------------------------
# base: node plus pnpm, shared by every other stage.
# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm
ENV PATH="/pnpm:$PATH"
# corepack reads the pnpm version and its sha512 from package.json
# "packageManager", so the build cannot drift onto a different pnpm than CI
# and the worktrees use. The prompt is disabled because a build has no TTY to
# answer it on.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app


# ---------------------------------------------------------------------------
# deps: the full dependency tree. The BUILD needs devDependencies (vite,
# esbuild, tailwind, typescript), so this stage cannot be --prod.
# ---------------------------------------------------------------------------
FROM base AS deps
# The fallback toolchain for bcrypt and sharp. Both normally land a prebuilt
# binary and never touch this. It is here so that a version bump with no
# prebuilt for linux-x64 fails at BUILD time with a compiler error, rather
# than at boot with a module-not-found on a village's first login attempt.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
# Lockfile-only layer: source edits do not re-run the install.
# patches/ is copied with them because package.json declares a patched
# dependency (wouter) and pnpm reads the patch file during install.
COPY package.json pnpm-lock.yaml ./
COPY patches ./patches
RUN pnpm install --frozen-lockfile


# ---------------------------------------------------------------------------
# prod-deps: only `dependencies`, for the runtime stage to copy.
# ---------------------------------------------------------------------------
FROM base AS prod-deps
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml ./
COPY patches ./patches
# This tree is much larger than the nine packages the server actually
# imports, and that is a property of package.json rather than of this file:
# every client-only package (mermaid, lucide-react, date-fns, shiki, katex,
# cytoscape) sits in `dependencies`, so --prod cannot tell them apart from
# mysql2. They are already compiled into dist/public and are dead weight here.
# Measured 2026-08-30 on this lockfile: 455 MB installed, of which mermaid
# alone is 63 MB. Moving the client-only half to devDependencies is the fix,
# and it belongs to whoever owns package.json, not to this Dockerfile.
RUN pnpm install --frozen-lockfile --prod


# The `extra-deps` stage stood here until 2026-08-31, and its own comment said
# when to remove it: "The honest fix is one word in package.json: dotenv is a
# production dependency of this server and is declared as if it were not. When
# package.json is fixed, delete this stage and the COPY that reads it."
#
# package.json is now fixed, and the removal was not optional. `prod-deps`
# installs dotenv as a real dependency, so the stage copied its own dotenv over
# a directory that already existed and buildkit refused the whole build:
#
#   COPY --from=extra-deps /extra/ ./node_modules/
#   ERROR: cannot copy to non-directory: .../app/node_modules/dotenv
#
# Every deploy failed on it, the release workflow included. The bridge outlived
# the gap it bridged, which is the ordinary way a workaround turns into a bug:
# it kept doing exactly what it was told long after that stopped being right.
#
# The image still proves for itself that every runtime import resolves. That
# check is further down and is what would catch a genuine missing package now.


# ---------------------------------------------------------------------------
# build: client bundle plus server bundle.
# ---------------------------------------------------------------------------
FROM deps AS build

# Which commit this image is. scripts/build-server.mjs stamps it into the
# bundle as __BUILD_SHA__ and /health reports it as `build`, so a running
# container can be asked what it is instead of being assumed.
#
# It prefers RAILWAY_GIT_COMMIT_SHA, then GITHUB_SHA, then SOURCE_VERSION,
# then `git rev-parse`. .dockerignore keeps .git out of the build context on
# purpose (it is large and it is not needed), so git is NOT available here and
# this argument is the only way the marker gets a real value. Left empty, the
# marker honestly reads "dev" rather than guessing.
ARG GIT_SHA=""
ENV GITHUB_SHA=$GIT_SHA

# The same fact, arriving under Railway's own name.
#
# .github/workflows/release.yml passes GIT_SHA explicitly, so the published
# image always knows what it is. Railway does not: it builds this Dockerfile
# itself, nothing sets GIT_SHA there, and the marker fell back to "dev" on the
# first Docker deploy. That defeated the commit whose whole point was that the
# marker can never lie, and the marker is load-bearing (FORK_RUNBOOK tells a
# village to verify a deploy with it, and the feedback relay sends it upstream
# as the identity of the deployment a bug came from).
#
# Railway exposes the commit as RAILWAY_GIT_COMMIT_SHA. Declaring the ARG is
# what makes a service variable of that name reach the build; without the
# declaration the value is dropped silently. scripts/build-server.mjs prefers
# this over GITHUB_SHA and treats empty as absent, so if Railway does not pass
# it the marker still reads an honest "dev" rather than guessing.
ARG RAILWAY_GIT_COMMIT_SHA=""
ENV RAILWAY_GIT_COMMIT_SHA=$RAILWAY_GIT_COMMIT_SHA

COPY . .
RUN pnpm run build


# ---------------------------------------------------------------------------
# ffmpeg: a small one, for playing a voice note on every browser.
#
# Chrome, Android and Firefox record an applicant's voice as WebM or Ogg with
# Opus inside; Safari and every iPhone browser play MP4 with AAC inside and may
# refuse the others. server/lib/voicePlayback.ts makes an MP4/AAC copy with
# this binary the first time a decider on such a browser presses Listen.
#
# Debian's own ffmpeg package was measured on this base on 2026-11-17 at 472 MB
# of image (it brings video, hardware and display libraries). This build has
# only what that one job needs: the Opus, Vorbis and AAC decoders, the AAC
# encoder, the WebM, Ogg and MP4 containers, and the file protocol. It adds
# about 3.5 MB to the image and about 40 seconds to a cold build, and the layer
# is cached until this stage changes. No assembly (--disable-x86asm): a voice
# note is small enough that the plain C path takes a second or two.
#
# The source is pinned by its sha256, which was checked against the FFmpeg
# release signing key (FCF986EA15E6E293A5644F10B4322F04D67658D8) when pinned.
# ---------------------------------------------------------------------------
FROM base AS ffmpeg
RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc make libc6-dev xz-utils \
 && rm -rf /var/lib/apt/lists/*
ADD --checksum=sha256:733984395e0dbbe5c046abda2dc49a5544e7e0e1e2366bba849222ae9e3a03b1 https://ffmpeg.org/releases/ffmpeg-7.1.1.tar.xz /tmp/ffmpeg.tar.xz
RUN mkdir /tmp/ffmpeg-src \
 && tar -xJf /tmp/ffmpeg.tar.xz -C /tmp/ffmpeg-src --strip-components=1 \
 && cd /tmp/ffmpeg-src \
 && ./configure --prefix=/opt/ffmpeg --disable-everything --disable-autodetect --disable-doc --disable-debug \
      --disable-ffplay --disable-ffprobe --disable-network --disable-x86asm --enable-small --disable-shared --enable-static \
      --enable-protocol=file,pipe --enable-demuxer=matroska,ogg,mov --enable-decoder=opus,vorbis,aac \
      --enable-parser=opus,vorbis,aac --enable-encoder=aac,pcm_s16le --enable-muxer=mp4,ipod,wav \
      --enable-filter=abuffer,abuffersink,aresample,aformat,anull \
 && make -j"$(nproc)" \
 && make install \
 && strip /opt/ffmpeg/bin/ffmpeg \
 && /opt/ffmpeg/bin/ffmpeg -hide_banner -encoders | grep -q " aac " \
 && /opt/ffmpeg/bin/ffmpeg -hide_banner -encoders | grep -q " pcm_s16le " \
 && rm -rf /tmp/ffmpeg-src /tmp/ffmpeg.tar.xz
# (pcm_s16le and the WAV muxer: the 16 kHz WAV the `whisper` stage's model
# reads, made from a recording before it is written down. A few KB.)


# ---------------------------------------------------------------------------
# whisper: writing a recording down with no key and no outside service.
#
# The lead, 17 Nov 2026: "Look for other options that are free". With no
# transcription key typed, server/lib/voiceTranscription.ts (provider `local`)
# runs this whisper.cpp on the server's own cores: ffmpeg above makes a 16 kHz
# WAV, this writes the words down. Nothing leaves the server.
#
# The model is Whisper `base`, multilingual (Spanish and English alike),
# quantised to q5_1: 60 MB. Measured on 2026-11-17 on a 5-minute recording,
# two threads of a 2.1 GHz Xeon: 66 s and 312 MB of memory, in Spanish and in
# English; one thread took 108 s. `small` took 191 s and 579 MB and dropped
# whole sentences of the same Spanish take, and the English-only `base.en`
# dropped a passage the multilingual model kept, so neither earns its place.
# One recording runs at a time (LOCAL_WAITING_MAX queue in the provider).
#
# Built for any x86-64 with AVX2 (GGML_NATIVE=OFF), without OpenMP, so the
# binary needs only libstdc++, which the node base already has. About 3 MB.
# The source is pinned by the commit of tag v1.9.5, the model by its sha256.
# ---------------------------------------------------------------------------
FROM base AS whisper
RUN apt-get update \
 && apt-get install -y --no-install-recommends gcc g++ make cmake libc6-dev \
 && rm -rf /var/lib/apt/lists/*
ADD --keep-git-dir=false https://github.com/ggml-org/whisper.cpp.git#d1be6fde11ac6e0407606b4e42fe72d34add8037 /tmp/whisper-src
ADD --checksum=sha256:422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898 https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin /opt/whisper/ggml-base-q5_1.bin
RUN cd /tmp/whisper-src \
 && cmake -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_NATIVE=OFF -DGGML_OPENMP=OFF \
      -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF \
 && cmake --build build -j"$(nproc)" --target whisper-cli \
 && strip -o /opt/whisper/whisper-cli build/bin/whisper-cli \
 && /opt/whisper/whisper-cli --help > /dev/null 2>&1 \
 && rm -rf /tmp/whisper-src


# ---------------------------------------------------------------------------
# runtime: what actually ships.
# ---------------------------------------------------------------------------
FROM base AS runtime

# tini is PID 1 because node is not a good one. The server registers no
# SIGTERM handler (server/lib/errors.ts wires unhandledRejection and
# uncaughtException only), and a PID 1 with no handler for a signal whose
# default action would kill it has that signal ignored by the kernel. Without
# this, every restart and every rollout waits out the platform's grace period
# and then SIGKILLs. tini runs as PID 1, forwards the signal to a node that is
# no longer PID 1, and the default action applies again.
RUN apt-get update \
 && apt-get install -y --no-install-recommends tini \
 && rm -rf /var/lib/apt/lists/*

# The voice note's player for Safari and iPhones (the ffmpeg stage above).
COPY --from=ffmpeg /opt/ffmpeg/bin/ffmpeg /usr/local/bin/ffmpeg
# Writing a recording down with no key (the whisper stage above): the program
# and its model, where server/lib/voiceTranscription.ts looks by default.
#
# THE MODEL IS 0644, AND THE BUILD PROVES `node` CAN READ IT. ADD gives a file
# fetched from a URL mode 600, owned by root, and COPY keeps that, so from
# 17 Nov to 29 Nov 2026 the model reached the image as root's alone. The
# server runs as `node` (the entrypoint below), whisper.cpp could not open its
# model and exited 3 in about 30 ms, and every recording on the live village
# met "We couldn't write this recording down" (the log line read
# `tried=local:whisper:exit-3`). Nothing caught it: the readiness check only
# stat()ed the file, and the test that runs Whisper for real runs as the
# file's owner. Now chmod sets the modes, the check below fails the build
# if `node` cannot read the model or run the program, and the server's own
# readiness check asks for read access (localWhisperReady).
#
# The modes are set by chmod, never by COPY --chmod: that flag also gives the
# folder COPY creates (/opt/whisper) the file's 0644, and a folder without x
# cannot be entered by `node` (the selfhost smoke caught it on train 154).
COPY --from=whisper /opt/whisper/whisper-cli /usr/local/bin/whisper-cli
COPY --from=whisper /opt/whisper/ggml-base-q5_1.bin /opt/whisper/ggml-base-q5_1.bin
RUN chmod 0755 /opt/whisper /usr/local/bin/whisper-cli \
 && chmod 0644 /opt/whisper/ggml-base-q5_1.bin \
 && { setpriv --reuid=node --regid=node --init-groups -- sh -c 'test -r /opt/whisper/ggml-base-q5_1.bin && test -x /usr/local/bin/whisper-cli' \
      || { ls -ld /opt/whisper /opt/whisper/ggml-base-q5_1.bin /usr/local/bin/whisper-cli; echo "node cannot read the whisper model or run whisper-cli" >&2; exit 1; }; }

ENV NODE_ENV=production
ENV PORT=3000
WORKDIR /app

# Every package the bundle externalised. One COPY, because every runtime import
# now resolves from `dependencies` alone. See the note where the extra-deps
# stage used to sit.
COPY --from=prod-deps /app/node_modules ./node_modules

# The server bundle (dist/index.js) and the client bundle (dist/public).
# server/index.ts:31939 resolves staticPath as `<dirname>/public` when
# NODE_ENV=production, and dirname is /app/dist, so dist/public is where the
# SPA has to be.
COPY --from=build /app/dist ./dist

# package.json is NOT optional here. It carries "type": "module", and without
# it node reads dist/index.js as CommonJS and dies on the first `import`.
COPY --from=build /app/package.json ./package.json

# The files the RUNNING server reads, each with the line that reads it.
# Anything added to this list later must also be added to any fork runbook
# that describes the image contents.
#
#   drizzle/                         server/db/migrate.ts:25
#                                    MIGRATIONS_DIR, resolved against cwd, so
#                                    WORKDIR must stay /app. Migrations apply
#                                    themselves at boot; without this the
#                                    server refuses to serve.
#   server/seeds/                    server/index.ts:817 (SEEDS_DIR)
#                                    Deliberately outside data/, because a
#                                    volume mounted on data/ would shadow it.
#   docs/knowledge/, docs/modules/   server/lib/knowledge.ts:378 and :387
#   docs/skills/                     server/index.ts:6649
#   docs/prototypes/grounds-v0.html  server/index.ts:31976 (the Living Map)
#   docs/MAP_FROM_A_MASTERPLAN.md    server/routes/agentMap.ts (METHOD_FILE)
#                                    The method a founder's agent reads before
#                                    it drafts the map. GET /api/agent/v1/map
#                                    hands it over whole, as `method`.
#   server/assets/modules/           server/routes/moduleArt.ts (MODULE_ART_DIR)
#                                    The module cards' art, served at
#                                    /images/modules/. Out of dist/public for
#                                    the same reason as the avatars below.
#   server/assets/avatars/           server/routes/stockAvatars.ts (STOCK_AVATAR_DIR)
#                                    The stock character art, served at
#                                    /images/avatars/. Kept out of dist/public
#                                    so it is not charged to the client budget.
#
# The rest of docs/ is not copied. It is 21 MB, of which 19 MB is
# docs/prototypes, and nothing outside the paths above is opened at runtime.
# scripts/image-files-contract.test.mjs holds that: it reads the COPY lines
# below and every repository path the server's source names, and fails when
# a path has no COPY line.
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /app/server/seeds ./server/seeds
COPY --from=build /app/server/assets ./server/assets
COPY --from=build /app/docs/knowledge ./docs/knowledge
COPY --from=build /app/docs/modules ./docs/modules
COPY --from=build /app/docs/skills ./docs/skills
COPY --from=build /app/docs/prototypes/grounds-v0.html ./docs/prototypes/grounds-v0.html
COPY --from=build /app/docs/MAP_FROM_A_MASTERPLAN.md ./docs/MAP_FROM_A_MASTERPLAN.md
# The release browser smoke, so a deploy can run it from the very image it is
# about to promote (node scripts/browser-smoke.mjs --base-url ...). It is not
# opened by the server; it imports only Node's own modules, and Playwright is
# installed by whoever runs it, never into this image.
COPY --from=build /app/scripts/browser-smoke.mjs ./scripts/browser-smoke.mjs

# Can this image actually load its own server?
#
# The failure this catches has already happened once, on 2026-08-30: dotenv is
# imported by the bundle and declared as a devDependency, so the first --prod
# image died at boot with ERR_MODULE_NOT_FOUND. A hand-kept list of runtime
# packages in a comment would have gone stale the same way, so the list is
# re-derived here from the bundle that is actually in the image, every build.
#
# It reads the three import shapes esbuild emits (`from "x"`, bare
# `import "x"`, and `import("x")`), drops relative specifiers, and resolves
# what is left from /app. Node builtins resolve too, which is fine: this is
# asking "can node find it", not "is it a package".
#
# Verified to have a failure mode: with dotenv removed from the tree it exits
# 1 naming dotenv/config, which is how the defect above was found.
RUN node -e 'const fs=require("fs"),{createRequire}=require("module");const req=createRequire("/app/probe.cjs");const src=fs.readFileSync("dist/index.js","utf8");const specs=new Set();for(const re of [/(?:^|[\s;}])(?:import|export)[^;]*?from\s*"([^"]+)"/g,/(?:^|[\s;}])import\s*"([^"]+)"/g,/\bimport\(\s*"([^"]+)"\s*\)/g]){let m;while((m=re.exec(src))!==null)specs.add(m[1]);}const bare=[...specs].filter(s=>!s.startsWith(".")&&!s.startsWith("/"));const missing=bare.filter(s=>{try{req.resolve(s);return false}catch{return true}});console.log("runtime imports ("+bare.length+"): "+bare.sort().join(", "));if(missing.length){console.error("NOT RESOLVABLE IN THIS IMAGE: "+missing.join(", "));process.exit(1)}console.log("every runtime import resolves")'

# The uploads volume. server/index.ts creates DATA_DIR and DATA_DIR/uploads if
# they are missing, but it does that as the `node` user, so the parent has to
# be writable first. Production mounts a real volume over this path; the empty
# directory is what lets the image run without one.
RUN mkdir -p /app/data/uploads && chown -R node:node /app/data

# THE SERVER RUNS AS `node`, AND THE IMAGE STARTS AS ROOT ONLY TO SAY SO.
# There used to be a `USER node` here. That is right for the empty directory
# above and wrong for a real volume: a hosting platform mounts its volume over
# /app/data owned by root, so `node` could not write a single upload. Every
# photograph and logo on a Railway village failed with EACCES from the day
# this Dockerfile shipped until 2026-10-14. scripts/docker-entrypoint.sh
# gives the data directory to `node` and drops to `node` with setpriv before
# the server starts, the same shape the official database images use. Its
# header says exactly what runs as root and when.
#
# setpriv is util-linux, which Debian ships in every image including slim.
# Checked here so a base image without it fails the build, not the boot.
COPY --from=build /app/scripts/docker-entrypoint.sh /usr/local/bin/village-entrypoint
RUN chmod 755 /usr/local/bin/village-entrypoint \
 && sed -i 's/\r$//' /usr/local/bin/village-entrypoint \
 && command -v setpriv \
 && id node

EXPOSE 3000

# Asks the same question the platform health check asks. node 22 has a global
# fetch, so this needs no curl in the image.
#
# /health is a real probe, not a liveness ping: it runs SELECT 1 through the
# live pool and answers 503 when the database is unreachable, so `r.ok` here
# means "serving AND can reach its database".
#
# start-period is long because boot is long. It applies every pending
# migration, loads the token registry, seeds the economy and walks the ledger
# invariants BEFORE it calls listen(). MEASURED 2026-08-30 against a
# completely empty schema, twice, doing identical work both times (107
# migrations): 228.5 seconds against a cold database server and 37.5 seconds
# against a warm one. Size against the cold number, because a container coming
# up on a freshly provisioned instance is the cold case. A 300s start period
# would leave a first boot about 72 seconds of margin. See railway.toml for
# the same reasoning applied to the platform's own probe.
HEALTHCHECK --start-period=600s --interval=30s --timeout=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/village-entrypoint"]
CMD ["node", "dist/index.js"]
