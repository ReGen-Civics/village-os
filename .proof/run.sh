mkdir -p "$REHEARSAL_DEPS" .proof/out; ( cd "$REHEARSAL_DEPS"; echo '{"name":"rehearsal-deps","private":true}' > package.json; npm install --no-audit --no-fund playwright@1.63.0 axe-core@4.10.2 >/dev/null; npx playwright install --with-deps chromium >/dev/null )
pnpm build > /tmp/after-build.log 2>&1 || { tail -40 /tmp/after-build.log; exit 1; }; node --import tsx .proof/hang.mjs
