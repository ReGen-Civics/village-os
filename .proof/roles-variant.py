# THROWAWAY: one experiment on /roles, in the tree it is run in. Arguments: foot still reads (any of them).
import sys
W=sys.argv[1:]
def rd(p): return open(p,encoding='utf-8',newline='').read().replace('\r\n','\n')
def wr(p,s): open(p,'w',encoding='utf-8',newline='\n').write(s)
def one(s,a,b,p):
    assert s.count(a)==1,(p,s.count(a),a[:90]); return s.replace(a,b)
R='client/src/pages/Roles.tsx'; s=rd(R)
if 'foot' in W:
    a='''              <Suspense fallback={null}>
                <VillageConflictSteps />
              </Suspense>
'''
    s=one(s,a,'''              {heroShown && <NearScreen><VillageConflictSteps /></NearScreen>}
''',R)
    a='''const RosterList = lazy('''
    s=one(s,a,'''/** Draws its children once the reader is near them. */
function NearScreen({ children }: { children: React.ReactNode }) {
  const at = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => (at.current ? observeOnce(at.current, () => setNear(true), "600px") : undefined), []);
  return <div ref={at}>{near ? <Suspense fallback={null}>{children}</Suspense> : null}</div>;
}
'''+a,R)
    a='import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from "react";\n'
    s=one(s,a,a+'import { observeOnce } from "@/lib/inView";\n',R)
if 'still' in W:
    s=one(s,'{featured.length === 0 && <ArchetypeStep','{heroShown && featured.length === 0 && <ArchetypeStep',R)
    i=s.index('          <div role="status" className="mx-auto max-w-4xl" data-founding-status="">'); j=s.index('          {/* FOUR WAYS TO BUILD (the lead, 23 Nov 2026), at the top.',i); block=s[i:j]
    s=s[:i]+s[j:]; a='          <FourWaysSection hrefs={elsewhere} />\n'; s=one(s,a,a+block,R)
wr(R,s)
if 'reads' in W:
    G='client/src/lib/gameApi.ts'; g=rd(G); a='export async function gameFetch(path: string, init: RequestInit = {}): Promise<Response> {\n'
    g=one(g,a,'''const started = new Map<string, Promise<Response>>();
/** Ask for a page's reads as its code is asked for; the page's own first ask takes the answer. */
export function startReads(paths: string[]): void {
  for (const p of paths) {
    const r = gameFetch(p);
    r.catch(() => undefined);
    started.set(p, r);
  }
}
'''+a+'''  const early = started.get(path);
  if (early) {
    started.delete(path);
    return early;
  }
''',G); wr(G,g)
    A='client/src/App.tsx'; x=rd(A); a='const Roles = lazyPage(() => import("./pages/Roles"));'
    x=one(x,a,'const Roles = lazyPage(() => {\n  startReads(["/api/org", "/api/org/founding-team"]);\n  return import("./pages/Roles");\n});',A)
    a='import { firstViewDone } from "./lib/afterFirstView";\n'; x=one(x,a,a+'import { startReads } from "./lib/gameApi";\n',A); wr(A,x)
print('PROOF variant', ' '.join(W))
