export ENGINES="webkit" TEST_DATABASE_URL="mysql://root:ci-test@127.0.0.1:3306/mysql"; timeout 300 sudo apt-get install -y ffmpeg libnss3-tools >/dev/null 2>&1; bash .proof/setup.sh || exit 1
for x in ../before .; do ( cd $x; node scripts/check-dist-budget.mjs 2>&1 | grep -aE "Total dist|Members' side" | sed "s#^ *#PROOF $x: #" | cut -c1-110 ); done; node .proof/size.mjs ../before . | head -14
( npx vitest run client/src/pages/Entrance client/src/components/Entrance client/src/i18n/Language client/src/lib/lateExtra.test.tsx client/src/lib/staleChunk.test.ts client/src/lib/entranceStatus.test.ts server/lib/entranceHint.test.ts > /tmp/vt.log 2>&1; npx tsc --noEmit > /tmp/tsc.log 2>&1; echo done >> /tmp/tsc.log; for g in check-dist-budget check-voice check-i18n-catalogs check-hyphen-dash check-file-lines check-theme-literals check-contrast-floor check-public-tree; do node scripts/$g.mjs > /tmp/g.log 2>&1; echo "gate $g exit $?" >> /tmp/gates.log; done ) & bg=$!
node --import tsx .proof/lost.mjs; pkill -f dist/index.js; sleep 2
node --import tsx .proof/door2.mjs; pkill -f dist/index.js; sleep 2
node --import tsx .proof/smoke.mjs; pkill -f dist/index.js; sleep 2
node --import tsx .proof/wake2.mjs
wait $bg; sed 's/\x1b\[[0-9;]*m//g' /tmp/vt.log | grep -aE "Test Files|^ *Tests|FAIL|AssertionError|Error:" | sort -u | sed 's/^/PROOF /' | head -30 | cut -c1-300; sed 's/^/PROOF tsc /' /tmp/tsc.log | head -14; sed 's/^/PROOF /' /tmp/gates.log
