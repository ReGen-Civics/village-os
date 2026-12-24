export ENGINES="webkit" TEST_DATABASE_URL="mysql://root:ci-test@127.0.0.1:3306/mysql"; timeout 300 sudo apt-get install -y ffmpeg libnss3-tools >/dev/null 2>&1; bash .proof/setup.sh || exit 1
for x in ../before .; do ( cd $x; node scripts/check-dist-budget.mjs 2>&1 | grep -aE "Total dist|Members' side" | sed "s#^ *#PROOF $x: #" | cut -c1-110 ); done
node --import tsx .proof/wake2.mjs; pkill -f dist/index.js; sleep 2
node --import tsx .proof/door2.mjs
