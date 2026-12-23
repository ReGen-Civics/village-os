bash .proof/setup.sh || exit 1
budget() { ( cd "$1" && node scripts/check-dist-budget.mjs 2>&1 | grep -aE "KB of|two sides" | sed "s/^ */PROOF $2: /" ); }
budget ../before before; budget . after; node .proof/size.mjs ../before . | head -60
