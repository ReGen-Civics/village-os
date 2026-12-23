p='server/routes/roleProposals.ts'; s=open(p,encoding='utf-8').read()
def one(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a[:80]); s=s.replace(a,b)
i=s.index('  app.post(`${BASE}/:id/submit`'); head,rest=s[:i],s[i:]; s=rest
s=s.replace('async (req, res) => {\n','async (req, res) => {\n    const __m: string[] = []; let __t = performance.now(); const __mark = (n: string) => { const x = performance.now(); __m.push(`${n};dur=${(x - __t).toFixed(1)}`); __t = x; };\n',1)
s=s.replace('    const closesAt = consentClosesAt(at, tz());\n','    const closesAt = consentClosesAt(at, tz());\n    __mark("who_and_circle");\n',1)
s=s.replace('    if (out.status !== 201) return res.status(out.status).json(out.body);\n','    __mark("write_the_application");\n    if (out.status !== 201) return res.status(out.status).json(out.body);\n',1)
s=s.replace('    // Each adviser hears once too:','    __mark("tell_the_circle");\n    // Each adviser hears once too:',1)
s=s.replace('    let seasonPlanSaved = true;\n','    __mark("tell_the_advisers");\n    let seasonPlanSaved = true;\n',1)
s=s.replace('    const fresh = await store.readProposal(pool, p.id);\n    const freshAsks','    __mark("season_words");\n    const fresh = await store.readProposal(pool, p.id);\n    const freshAsks',1)
s=s.replace('    res.status(201).json({\n      ...out.body,\n      proposal: fresh ?','    const __askRoles = await askRolesFor(pool, freshAsks); __mark("read_it_again"); res.setHeader("Server-Timing", __m.join(", ")); void __askRoles;\n    res.status(201).json({\n      ...out.body,\n      proposal: fresh ?',1)
assert s.count('__mark(')==6,s.count('__mark('); open(p,'w',encoding='utf-8').write(head+s)
