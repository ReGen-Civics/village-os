def ed(p,reps):
    s=open(p,encoding='utf-8').read()
    for a,b in reps:
        assert s.count(a)==1,(p,s.count(a),a[:90]); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
ed('scripts/rehearsal/page.mjs',[('    this.wire(this.page);\n    return this.page;\n','    this.wire(this.page);\n    await attach(this);\n    return this.page;\n'),('import { isLoopbackUrl } from "./guard.mjs";\n','import { isLoopbackUrl } from "./guard.mjs";\nimport { attach } from "../../.proof/hunt4/watch.mjs";\n')])
ed('client/src/components/roleProposal/useAutosave.ts',[('    while (inflight.current) await inflight.current;\n','''    let spins = 0;
    while (inflight.current) {
      await inflight.current;
      spins += 1;
      if (spins >= 5000) {
        console.info(`AUTOSAVE-SPINS ${spins}: a finished save was left in the box, and this loop would never have ended`);
        break;
      }
    }
    if (spins > 1) console.info(`AUTOSAVE-SPINS ${spins}`);
'''),('export type Group = ','console.info("AUTOSAVE-SPINS the counter is in this build");\nexport type Group = ')])

import os
arm=os.environ.get('ARM','')
if 'noswitch' in arm:
    ed('scripts/rehearsal/page.mjs',[('    if (full && this.vp === "phone") await this.touchAgain();\n','')])
    print('PROOF this arm never switches touch off and on')
if 'chrome' in arm:
    ed('scripts/rehearsal/run.mjs',[('    let browser = await chromium.launch();\n','    let browser = await chromium.launch({ channel: "chromium" });\n    log(`PROOF the browser is ${browser.version()}, full Chrome`);\n')])
    print('PROOF this arm walks in full Chrome')
