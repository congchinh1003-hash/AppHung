// Apply the saved palette before first paint, including in the native WebView.
try {
  var easyTheme = localStorage.getItem('easynote-theme');
  var easyDark = easyTheme === 'dark' || (easyTheme !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = easyDark ? 'dark' : 'light';
  document.documentElement.style.colorScheme = easyDark ? 'dark' : 'light';
} catch (_) { document.documentElement.dataset.theme = 'light'; }
