/**
 * Read this page again, without what stands after the "#" in its address: a private link there opens the saved words of
 * whoever it was made for (fireflyPath/useSaveLater.ts). It leaves the address first, so whatever asks for this page next,
 * here or elsewhere, asks without it.
 */
export function freshPage(): void {
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  window.location.reload();
}
