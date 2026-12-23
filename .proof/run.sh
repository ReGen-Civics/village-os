bash .proof/setup.sh || exit 1; node --import tsx .proof/press.mjs; pkill -f dist/index.js; sleep 2; node --import tsx .proof/words.mjs
