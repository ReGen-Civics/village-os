/** Open an address: inside Admin through its own back-and-forward handling (it asks first over unsaved edits), anywhere else as a page. */
export function openAddress(address: string): void {
  if (address.startsWith("/admin?")) {
    window.history.pushState({}, "", address);
    window.dispatchEvent(new PopStateEvent("popstate"));
    return;
  }
  window.location.assign(address);
}
