// The workspace page owns the light/dark setting and sends it to this frame after
// each load and on every change. The last one is kept so the next page opens in it
// without a flash. Outside the workspace, follow the device.
(function () {
  const key = 'invoice-studio-theme';
  const workspaceOrigin = 'https://www.wizardcog.com';
  const embedded = window.top !== window.self;
  const device = matchMedia('(prefers-color-scheme: dark)');
  function apply(theme) { document.documentElement.dataset.theme = theme; }
  function saved() {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  apply((embedded && saved()) || (device.matches ? 'dark' : 'light'));
  if (!embedded) device.addEventListener('change', () => apply(device.matches ? 'dark' : 'light'));
  window.addEventListener('message', (event) => {
    if (event.origin !== workspaceOrigin || event.data?.type !== 'wizardcog-theme') return;
    const { theme } = event.data;
    if (theme !== 'dark' && theme !== 'light') return;
    apply(theme);
    try { localStorage.setItem(key, theme); } catch { /* Applied for this page only. */ }
  });
})();
