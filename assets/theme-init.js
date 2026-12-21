// Runs before the stylesheets so the first paint already uses the saved theme.
(() => {
  let theme = 'light';
  try {
    const saved = localStorage.getItem('cv3d-theme');
    theme = saved === 'dark' || saved === 'light' ? saved
      : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch { /* Storage blocked: keep light. */ }
  document.documentElement.dataset.theme = theme;
})();
