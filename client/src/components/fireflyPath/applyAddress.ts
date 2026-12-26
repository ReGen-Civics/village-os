/** Change what the address says, with the page left as it is. `hash`: what stands after it, the same as now unless given. */
export function inAddress(change: (q: URLSearchParams) => void, hash = window.location.hash) {
  const q = new URLSearchParams(window.location.search);
  change(q);
  const s = q.toString();
  window.history.replaceState?.(window.history.state, "", `${window.location.pathname}${s ? `?${s}` : ""}${hash}`);
}

/** Take what the address handed over out of it, so a reload never puts it back over what they chose or wrote since. */
export const takeFromAddress = (...names: string[]) => inAddress((q) => names.forEach((n) => q.delete(n)));
