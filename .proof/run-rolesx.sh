# The /roles experiments: each variant is a tree of its own, built beside today's.
export EXTRA="lighthouse@12"; set -e
mkdir -p "$REHEARSAL_DEPS" .proof/out; ( cd "$REHEARSAL_DEPS"; echo '{"name":"rehearsal-deps","private":true}' > package.json; npm install --no-audit --no-fund playwright@1.63.0 axe-core@4.10.2 $EXTRA >/dev/null; for k in 1 2 3; do if timeout 300 npx playwright install --with-deps chromium > /tmp/pw.log 2>&1; then break; fi; echo "PROOF the browser tools did not come at try $k"; [ $k = 3 ] && exit 1; sudo pkill apt-get || true; sleep 5; done )
git fetch -q origin wt/no-state-in-has; git config user.email proof@example.test; git config user.name proof
HERE=$(git rev-parse HEAD); mk() { n=$1; shift; git worktree add -q --detach ../$n $HERE; ( cd ../$n; for x in "$@"; do [ "$x" = nohas ] && git merge -q --no-edit FETCH_HEAD >/dev/null; done; python3 .proof/roles-variant.py $(echo "$@" | sed 's/nohas//') ); }
H=$(git rev-parse FETCH_HEAD); echo "PROOF #2583 is at $H"
mk nohas nohas; mk foot foot; mk still foot still; mk reads foot still reads; mk whole foot still reads nohas
bld() { ( cd $1 && { [ "$1" = . ] || pnpm install --frozen-lockfile --prefer-offline >/dev/null; } && ROUTE_VIEW_REPORT=1 pnpm build > /tmp/build-$2.log 2>&1 && echo "PROOF $2 built: $(grep -aE '^\[route-first-view\] /roles' /tmp/build-$2.log | head -1 | cut -c1-90)" || { echo "PROOF $2 did not build"; grep -aE "over its budget|rror" /tmp/build-$2.log | head -5 | cut -c1-300 | sed 's/^/PROOF /'; } ); }
set +e; bld . now & bld ../nohas nohas & wait; bld ../foot foot & bld ../still still & wait; bld ../reads reads & bld ../whole whole & wait
ok=""; for n in now nohas foot still reads whole; do d=../$n; [ $n = now ] && d=.; [ -f $d/dist/index.js ] && ok="$ok,$n"; done
BUILDS=${ok#,} RUNS=5 node --import tsx .proof/rolesx.mjs
