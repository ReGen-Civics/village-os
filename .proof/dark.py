p='scripts/rehearsal/page.mjs'; s=open(p,encoding='utf-8').read()
a='      ...size,\n'; assert s.count(a)==1
s=s.replace(a,a+'      colorScheme: "dark",\n')
a='    ctx.on("page", (p) => this.wire(p));\n'; assert s.count(a)==1
s=s.replace(a,'    await ctx.addInitScript(() => { try { localStorage.setItem("village-mode", "dark"); } catch {} });\n'+a)
open(p,'w',encoding='utf-8').write(s)
