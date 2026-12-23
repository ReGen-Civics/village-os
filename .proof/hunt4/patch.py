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
