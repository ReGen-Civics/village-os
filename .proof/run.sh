mkdir -p "$REHEARSAL_DEPS" .proof/out; ( cd "$REHEARSAL_DEPS"; echo '{"name":"rehearsal-deps","private":true}' > package.json; npm install --no-audit --no-fund playwright@1.63.0 axe-core@4.10.2 >/dev/null; npx playwright install --with-deps chromium >/dev/null )
echo "PROOF main at $(git log -1 --format=%h origin/main), arm $ARM"; python3 .proof/patch.py && pnpm build > /tmp/build.log 2>&1 || { tail -40 /tmp/build.log; exit 1; }
WORKERS=${WORKERS:-1} MINUTES=32 MEMBERS=260 node --import tsx .proof/many.mjs
