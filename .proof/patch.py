def ed(p,reps):
    s=open(p,encoding='utf-8').read()
    for a,b in reps:
        assert s.count(a)==1,(p,s.count(a),a[:90]); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
ed('scripts/rehearsal/tapTargets.mjs',[('        el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });\n        await frames();\n        let m = measure(el);\n','        console.debug(`RULER ${measured} scrolls to ${name(el)}`);\n        el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });\n        console.debug(`RULER ${measured} waits for frames`);\n        await frames();\n        console.debug(`RULER ${measured} measures`);\n        let m = measure(el);\n        console.debug(`RULER ${measured} done`);\n')])

import os
if os.environ.get('ARM','').startswith('switch'):
    ed('scripts/rehearsal/page.mjs',[('const taps = await measureTapTargets(page).catch(','const taps = await Promise.resolve({ measured: 0, small: [], overlaps: [] }).catch(')])
    print('PROOF this arm has no ruler')
