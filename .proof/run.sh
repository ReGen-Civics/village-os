#!/bin/bash
mkdir -p .proof/out
export TEST_DATABASE_URL="mysql://root:ci-test@127.0.0.1:3306/mysql"
T="client/src/i18n/wordsWithoutReload.test.tsx client/src/lib/afterFirstView.test.ts client/src/pages/Entrance.humanCheck.test.tsx client/src/lib/entranceStatus.test.ts server/lib/entranceHint.test.ts"
clean() { sed 's/\x1b\[[0-9;]*m//g'; }
echo "PROOF as it stands"; npx vitest run $T client/src/lib/routePreload.test.ts client/src/lib/routePreloadReader.test.ts server/lib/securityHeaders.test.ts server/routes/entrance.test.ts 2>&1 | clean | tee .proof/out/as-is.log | grep -E "Test Files|^ *Tests|FAIL|Error:" | sed 's/^/PROOF /' | head -20
broken() { # name, file, python replacement pair, test file
  cp "$2" /tmp/keep; python3 - "$2" "$3" "$4" <<'P'
import sys
p,a,b=sys.argv[1:]; s=open(p,encoding='utf-8').read(); assert s.count(a)==1,(p,s.count(a),a); open(p,'w',encoding='utf-8').write(s.replace(a,b))
P
  echo "PROOF BROKEN: $1"; npx vitest run $5 2>&1 | clean | grep -E "^ *Tests|^ *(×|✗)|FAIL " | sort -u | sed 's/^/PROOF   /' | cut -c1-190 | head -8; cp /tmp/keep "$2"; }
W=client/src/i18n/wordsWithoutReload.test.tsx
broken "the page is never told that a village's word moved" client/src/i18n/villageWords.ts '  if (moved) {' '  if (moved && false) {' $W
broken "the page is never told that a word it asked for arrived" client/src/i18n/i18n.ts '  else if (shown) i18n.load(i18n.locale, {});' '' $W
broken "a switch of language forgets the English that arrived" client/src/i18n/i18n.ts 'messages: { ...movedEnglish, ...catalog } as never' 'messages: { ...catalog } as never' $W
broken "the village's words are asked for while drawing" client/src/i18n/LocaleRoot.tsx '  useEffect(() => {
    if (wordsVersion) loadVillageWords(wordsVersion);' '  if (wordsVersion) loadVillageWords(wordsVersion);
  useEffect(() => {' $W
broken "a bare click does not end the quiet" client/src/lib/afterFirstView.ts '"focusin", "click", "wheel"' '"focusin", "wheel"' client/src/lib/afterFirstView.test.ts
broken "a bare click does not wake the human check" client/src/pages/Entrance.tsx '"touchstart", "click"] as const' '"touchstart"] as const' client/src/pages/Entrance.humanCheck.test.tsx
broken "the hint takes the section's name again" shared/entrance.ts '"data-entrance-hint"' '"data-entrance"' client/src/lib/entranceStatus.test.ts
broken "our own pass is told it stands outside" server/routes/entrance.ts ' || carriesPass(req, deps.passToken()), poster' ', poster' server/lib/entranceHint.test.ts
git status --short | head
