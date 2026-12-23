export TEST_DATABASE_URL="mysql://root:ci-test@127.0.0.1:3306/mysql"
bash .proof/setup.sh || exit 1
npx vitest run client/src/pages/Entrance.atTheDoor.test.tsx client/src/pages/Entrance.landmarks.test.tsx client/src/pages/Entrance.humanCheck.test.tsx client/src/pages/Entrance.keepInTouch.test.tsx server/routes/roleShare.test.ts server/lib/entranceHint.test.ts server/routes/entrance.test.ts client/src/components/Layout client/src/components/EntranceGate client/src/components/NextStepTrail.test.tsx client/src/components/nav client/src/lib client/src/i18n 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | tee .proof/out/door.log | grep -E "Test Files|^ *Tests|FAIL|AssertionError|Error:" | sed 's/^/PROOF /' | head -30
node --test scripts/browser-smoke.test.mjs > /tmp/bs.log 2>&1; echo "PROOF browser-smoke's own tests exit $?"
npx tsc --noEmit 2>&1 | sed 's/^/PROOF tsc /' | head -20; echo "PROOF tsc done"
for g in check-dist-budget check-public-tree check-voice check-i18n-catalogs check-brand-refs check-hyphen-dash check-file-lines check-doc-links; do [ -f scripts/$g.mjs ] && { node scripts/$g.mjs > /tmp/g.log 2>&1; echo "PROOF gate $g exit $?"; [ $? = 0 ] || tail -6 /tmp/g.log; grep -aE "KB of" /tmp/g.log | sed 's/^/PROOF   /' | head -4; }; done
walk() { node --import tsx scripts/rehearsal/run.mjs --only stranger --width 390 --out .proof/out/$1 2>&1 | grep -aE "acts|stopped|stranger at|Come in|PROOF" | sed "s/^/PROOF $1: /" | head -14; }
walk after
mv dist /tmp/after-dist && cp -r ../before/dist dist; walk before; rm -rf dist && mv /tmp/after-dist dist
