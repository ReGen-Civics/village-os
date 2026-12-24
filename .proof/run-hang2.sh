mkdir -p "$REHEARSAL_DEPS" .proof/out; ( cd "$REHEARSAL_DEPS"; echo '{"name":"rehearsal-deps","private":true}' > package.json; npm install --no-audit --no-fund playwright@1.63.0 axe-core@4.10.2 >/dev/null; npx playwright install --with-deps chromium >/dev/null )
pnpm build > /tmp/after-build.log 2>&1 || { tail -40 /tmp/after-build.log; exit 1; }
for i in 1 2 3 4 5 6 7; do for v in old new; do cp .proof/$v/page.mjs .proof/$v/tapTargets.mjs scripts/rehearsal/
  s=$(date +%s); timeout -k 5 330 node --import tsx scripts/rehearsal/run.mjs --width 390 --only neighbour,professional,member --out .proof/out/$v$i > /tmp/$v$i.log 2>&1; c=$?
  echo "PROOF $v ruler, round $i: exit $c after $(( $(date +%s) - s )) s; $(grep -aE 'acts$|stood still' /tmp/$v$i.log | sed 's/\[rehearsal\]//' | tr -s ' \n' ' ')"; grep -a "PROOF" /tmp/$v$i.log | sed 's/^.*PROOF/PROOF/'; sleep 2; done; done
