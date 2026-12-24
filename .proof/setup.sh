#!/bin/bash
# setup.sh: the browser tools, this build, and the build of main it is compared with.
set -e
export ROUTE_VIEW_REPORT=1
mkdir -p "$REHEARSAL_DEPS" .proof/out; ( cd "$REHEARSAL_DEPS"; echo '{"name":"rehearsal-deps","private":true}' > package.json; npm install --no-audit --no-fund playwright@1.63.0 axe-core@4.10.2 $EXTRA >/dev/null; for k in 1 2 3; do if timeout 300 npx playwright install --with-deps chromium $ENGINES > /tmp/pw.log 2>&1; then break; fi; echo "PROOF the browser tools did not come at try $k: $(tail -1 /tmp/pw.log | cut -c1-120)"; [ $k = 3 ] && exit 1; sudo pkill apt-get || true; sleep 5; done )
BEFORE=$(git merge-base HEAD origin/main); echo "PROOF before is main at $(git log -1 --format='%h %s' $BEFORE)"
git worktree add ../before "$BEFORE" >/dev/null 2>&1; ( cd ../before && pnpm install --frozen-lockfile --prefer-offline >/dev/null && pnpm build > /tmp/before-build.log 2>&1 || { tail -30 /tmp/before-build.log; exit 1; } ) &
b=$!; pnpm build > /tmp/after-build.log 2>&1 || { grep -aE "^\[route-first-view\]|over its budget" /tmp/after-build.log | sed "s/, [0-9]* chunks:.*//; s/^/PROOF after /"; tail -40 /tmp/after-build.log; exit 1; }; wait $b; for x in before after; do grep -aE "^\[route-first-view\]|over its budget" /tmp/$x-build.log | sed "s/, [0-9]* chunks:.*//; s/^/PROOF $x /"; done; echo "PROOF both builds are ready"
