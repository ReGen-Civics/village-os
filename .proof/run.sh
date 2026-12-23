mkdir -p "$REHEARSAL_DEPS" .proof/out; ( cd "$REHEARSAL_DEPS"; echo '{"name":"rehearsal-deps","private":true}' > package.json; npm install --no-audit --no-fund playwright@1.63.0 axe-core@4.10.2 >/dev/null; npx playwright install --with-deps chromium >/dev/null )
git config user.name proof; git config user.email proof@example.test
if [ "$FIX" = 1 ]; then git fetch -q origin pull/2552/head && git merge -q --no-edit FETCH_HEAD && echo "PROOF with 2552 merged at $(git rev-parse --short FETCH_HEAD)"; else echo "PROOF main as it is"; fi
python3 .proof/hunt4/patch.py && pnpm install --frozen-lockfile --prefer-offline >/dev/null && pnpm build > /tmp/build.log 2>&1 || { tail -40 /tmp/build.log; exit 1; }
end=$(( $(date +%s) + 60 * ${MINUTES:-34} )); n=0
while [ $(date +%s) -lt $end ]; do n=$((n+1)); only=member; [ $((n % 3)) = 0 ] && only=neighbour,professional,member
  s=$(date +%s); timeout -k 5 480 node --import tsx scripts/rehearsal/run.mjs --width 390 --only $only --out .proof/out/r > /tmp/r.log 2>&1; c=$?
  echo "PROOF round $n ($only): exit $c after $(( $(date +%s) - s )) s; $(grep -aE 'acts$|stood still' /tmp/r.log | sed 's/\[rehearsal\]//' | tr -s ' \n' ' ')"; grep -a "PROOF" /tmp/r.log | sed 's/^.*PROOF/PROOF/' | sort | uniq -c | sort -rn | sed 's/^ *\([0-9]*\) PROOF/PROOF [\1x]/' | head -3 | grep -a "SPINS"
  if grep -aq STANDSTILL /tmp/r.log; then grep -a "PROOF" /tmp/r.log | sed 's/^.*PROOF/PROOF/'; cp -r .proof/out/r .proof/out/standstill; echo "PROOF stood still in round $n"; exit 0; fi
  rm -rf .proof/out/r; done
echo "PROOF no standstill in $n rounds"
