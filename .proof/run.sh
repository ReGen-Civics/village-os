export ENGINES="webkit firefox"; sudo apt-get install -y ffmpeg xvfb >/dev/null 2>&1; bash .proof/setup.sh && xvfb-run -a node --import tsx .proof/waits.mjs; node --import tsx .proof/words.mjs
