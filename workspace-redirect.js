// Invoice Studio is used inside https://www.wizardcog.com/workspace. Opening its own
// address sends you there, keeping the invoice, proforma or quotation page.
(function () {
  if (location.hostname !== 'invoice.wizardcog.com' || window.top !== window.self) return;
  function openInWorkspace() {
    location.replace(`https://www.wizardcog.com/workspace/invoice?open=${encodeURIComponent(location.pathname)}`);
  }
  // An emailed sign-in link has to save its session here first. If the link has
  // expired, stay on this page so a new one can be requested.
  if (!/[#?&](access_token|code|error)=/.test(location.search + location.hash)) return openInWorkspace();
  document.addEventListener('DOMContentLoaded', async () => {
    await window.invoiceCloud.ready;
    if (window.invoiceCloud.user) openInWorkspace();
  });
})();
