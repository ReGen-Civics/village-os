export EXTRA="lighthouse@12" ENGINES="webkit firefox" PART=wake TEST_DATABASE_URL="mysql://root:ci-test@127.0.0.1:3306/mysql"; sudo apt-get install -y ffmpeg libnss3-tools >/dev/null 2>&1; bash .proof/setup.sh || exit 1
npx vitest run server/lib/entranceHint.test.ts client/src/lib/entranceStatus.test.ts server/lib/pageMeta.test.ts server/lib/securityHeaders client/src/lib/routePreload server/routes/entrance.test.ts client/src/components/EntranceGate 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -E "Test Files|^ *Tests|FAIL|AssertionError|Error:" | sed 's/^/PROOF /' | head -20
npx tsc --noEmit 2>&1 | sed 's/^/PROOF tsc /' | head -8; echo "PROOF tsc done"
node --import tsx .proof/wake.mjs; pkill -f dist/index.js; sleep 2; node --import tsx .proof/measure.mjs
