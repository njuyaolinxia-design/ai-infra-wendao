let acknowledged = false;

// Shared by the first-paint poster and the hydrated player. This lesson
// replaces the optional WebGL preview, so older learners see it once too.
// Deep links, including classroom bookmarks, always keep their destination.
export function initialGuide({search, hash}, seen, env) {
  if (search || hash) return new URLSearchParams(search).get('guide') === '1';
  if (seen) return false;
  try { return env.localStorage.getItem('arl.course-film.v1') === null; }
  catch { return true; }
}

export function openOnEntry(location) {
  return initialGuide(location, acknowledged, window);
}

export function rememberGuide(start) {
  acknowledged = true;
  try { window.localStorage.setItem('arl.course-film.v1', start ? 'start' : 'explore'); }
  catch { /* Keep the in-memory decision for this tab. */ }
}

export function previewScript(src,portrait=src) {
  return typeof window === 'undefined' ? `
    if ((${initialGuide})(location, false, window)) {
      (function (root, src) {
        root.style.setProperty('--boat-preview', 'url(' + src + ')');
        root.setAttribute('data-boat-preview', '');
        setTimeout(function () {
          root.removeAttribute('data-boat-preview');
          root.style.removeProperty('--boat-preview');
        }, 3000);
      })(document.documentElement, window.matchMedia('(max-width:640px)').matches ?
        ${JSON.stringify(portrait)} : ${JSON.stringify(src)});
    }
  ` : '';
}
