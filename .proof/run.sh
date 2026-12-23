#!/bin/bash
mkdir -p .proof/out
npx vitest run client/src/i18n/wordsWithoutReload.test.tsx client/src/lib/afterFirstView.test.ts client/src/pages/Entrance.humanCheck.test.tsx client/src/i18n client/src/components/EntranceBackdrop.test.tsx client/src/lib/entranceStatus.test.ts server/lib/entranceHint.test.ts shared/themeFaces.test.ts client/src/components/mobile client/src/components/feedback/FixDeskRoot.test.tsx client/src/components/Layout.frontDoor.test.tsx 2>&1 | tee .proof/out/vitest.log | tail -90
