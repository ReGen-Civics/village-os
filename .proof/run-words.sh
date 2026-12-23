bash .proof/setup.sh || exit 1
for x in ../before .; do ( cd $x; node scripts/check-dist-budget.mjs 2>&1 | grep -aE "Total dist|Members' side" | sed "s#^ *#PROOF $x: #" | cut -c1-90 ); done; node .proof/size.mjs ../before . | head -14
node --import tsx .proof/words.mjs
