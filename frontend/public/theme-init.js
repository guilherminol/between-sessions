/*
 * Between Sessions — appearance bootstrap (Sketch 006).
 *
 * Resolves the stored choice (Automático / Claro / Escuro) to `data-appearance` on <html>
 * BEFORE the first paint, so a returning user never sees the wrong theme flash. It is a
 * classic external script on purpose: the CSP is `script-src 'self'` (no inline scripts).
 * Mirrors src/lib/appearance.ts — keep the storage key, the two theme colors and the media
 * query in sync. Plain script, no build step: it runs before any bundle and must never throw.
 */
(function () {
  var KEY = 'entre-sessoes:appearance';
  var DARK_QUERY = '(prefers-color-scheme: dark)';
  var THEME_COLOR = { light: '#F7F4EE', dark: '#231714' };
  var preference = 'auto';
  var resolved = 'light';
  try {
    var stored = window.localStorage.getItem(KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'auto') preference = stored;
  } catch {
    /* storage blocked: fall back to Automático */
  }
  if (preference === 'auto') {
    try {
      resolved = window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
    } catch {
      resolved = 'light';
    }
  } else {
    resolved = preference;
  }
  document.documentElement.setAttribute('data-appearance', resolved);
  // Samsung Internet's "force dark mode for web content" decides per page from this meta tag
  // (the CSS color-scheme on :root alone does not stop its repainting), so it follows the choice.
  var scheme = preference === 'light' ? 'only light' : preference === 'dark' ? 'dark' : 'light dark';
  var schemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (schemeMeta) schemeMeta.setAttribute('content', scheme);
  if (preference !== 'auto') {
    var metas = document.querySelectorAll('meta[name="theme-color"][data-appearance-theme]');
    for (var i = 0; i < metas.length; i += 1) {
      metas[i].setAttribute('content', THEME_COLOR[resolved]);
      metas[i].removeAttribute('media');
    }
  }
})();
