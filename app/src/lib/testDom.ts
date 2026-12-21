// jsdom has no layout engine and does not implement the native dialog methods.
export function installDialogStub() {
  if (typeof HTMLDialogElement.prototype.showModal === 'function') return
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
}
