# THROWAWAY: have the build write down which modules each file holds, and how long each is.
import re,sys
p='vite.config.ts'; s=open(p,encoding='utf-8').read()
m=re.search(r'\n(\s*)plugins(:\s*\[|,)',s); assert m,'no plugins'
plug='{ name: "parts", generateBundle(_o: any, b: any) { const out: any = {}; for (const f of Object.values(b) as any[]) if (f.type === "chunk") out[f.fileName] = { size: Buffer.byteLength(f.code), imports: f.imports, dyn: f.dynamicImports, head: f.code.slice(0, 700), mods: Object.fromEntries(Object.entries(f.modules).map(([k, v]: any) => [k.replace(/\\\\/g, "/").replace(/^.*\\/(client|shared|node_modules)\\//, "$1/"), v.renderedLength])) }; require("node:fs").writeFileSync("parts.json", JSON.stringify(out)); } }'
plug=plug.replace('require("node:fs")','fsForParts')
if m.group(2).startswith(':'): s=s[:m.end()]+plug+', '+s[m.end():]
else: s=s[:m.start()]+f'\n{m.group(1)}plugins: [...plugins, {plug}],'+s[m.end():]
s='import * as fsForParts from "node:fs";\n'+s
open(p,'w',encoding='utf-8').write(s)
