export ENGINES="webkit" TEST_DATABASE_URL="mysql://root:ci-test@127.0.0.1:3306/mysql"; sudo apt-get install -y ffmpeg libnss3-tools >/dev/null 2>&1; bash .proof/setup.sh || exit 1
for x in ../before .; do ( cd $x; node scripts/check-dist-budget.mjs 2>&1 | grep -aE "Total dist|Members' side|First-page|Admin" | sed "s#^ *#PROOF $x: #" | cut -c1-110 ); done; node .proof/size.mjs ../before . | head -24
( npx vitest run client/src/lib/lateExtra.test.tsx client/src/lib/staleChunk.test.ts client/src/lib/staleCopyPart.test.tsx client/src/lib/afterFirstView.test.ts client/src/lib/entranceStatus.test.ts client/src/lib/routePreload client/src/lib/usePath server/lib/entranceHint.test.ts server/lib/pageMeta.test.ts server/lib/securityHeaders server/routes/entrance.test.ts client/src/pages/Entrance client/src/components/Entrance client/src/components/ErrorBoundary client/src/components/Layout client/src/components/nav client/src/components/words client/src/components/mobile client/src/i18n client/src/App > /tmp/vt.log 2>&1; npx tsc --noEmit > /tmp/tsc.log 2>&1; echo done >> /tmp/tsc.log
for g in check-dist-budget check-public-tree check-voice check-i18n-catalogs check-brand-refs check-hyphen-dash check-file-lines check-doc-links check-theme-literals check-contrast-floor check-selfhost check-suppressions; do [ -f scripts/$g.mjs ] && { node scripts/$g.mjs > /tmp/g-$g.log 2>&1; echo "gate $g exit $?" >> /tmp/gates.log; }; done ) &
bg=$!
node --import tsx .proof/smoke.mjs; pkill -f dist/index.js; sleep 2
node --import tsx .proof/wake2.mjs; pkill -f dist/index.js; sleep 2
node --import tsx .proof/lost.mjs; pkill -f dist/index.js; sleep 2
node --import tsx .proof/door2.mjs
wait $bg; sed 's/\x1b\[[0-9;]*m//g' /tmp/vt.log | grep -aE "Test Files|^ *Tests|FAIL|AssertionError|Error:" | sort -u | sed 's/^/PROOF /' | head -40 | cut -c1-300; sed 's/^/PROOF tsc /' /tmp/tsc.log | head -14; sed 's/^/PROOF /' /tmp/gates.log
