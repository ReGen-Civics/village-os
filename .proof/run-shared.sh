export EXTRA="lighthouse@12" PART=shared; sudo apt-get install -y ffmpeg libnss3-tools >/dev/null 2>&1; bash .proof/setup.sh && node --import tsx .proof/measure.mjs
