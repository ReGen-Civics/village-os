export EXTRA="lighthouse@12" THEIRS=1; sudo apt-get install -y ffmpeg libnss3-tools >/dev/null 2>&1; bash .proof/setup.sh || exit 1
git worktree add ../theirs cc1ab38a >/dev/null 2>&1; ( cd ../theirs && pnpm install --frozen-lockfile --prefer-offline >/dev/null && pnpm build > /tmp/theirs-build.log 2>&1 ) || { tail -30 /tmp/theirs-build.log; exit 1; }; echo "PROOF theirs is $(git log -1 --format='%h %s' cc1ab38a)"
node --import tsx .proof/measure.mjs
