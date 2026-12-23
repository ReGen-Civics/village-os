export ENGINES="webkit"; bash .proof/setup.sh || exit 1; node --import tsx .proof/safari.mjs; node --import tsx .proof/words.mjs
