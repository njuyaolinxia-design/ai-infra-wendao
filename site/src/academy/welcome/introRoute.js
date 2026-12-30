let acknowledged = false;

// Also embedded before hydration. No writes while deciding how to enter.
// An old bookmark or an unfinished exercise counts even without intro.v2.
export function initialGuide({search, hash}, seen, env) {
  if (search || hash) return new URLSearchParams(search).get('guide') === '1';
  if (seen || !env.WebGL2RenderingContext || env.navigator.connection?.saveData ||
      env.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    const store = env.localStorage;
    for (const key of ['arl.learning.v1','arl.world.v1','arl.academy.v1','arl.academy.berth.v1',
      'arl.room.v1','arl.intro.v2','arl.engineer.design.v1']) {
      if (store.getItem(key) !== null) return false;
    }
    for (let i=0; i<store.length; i++) {
      if (store.key(i)?.startsWith('arl.incident.v1.')) return false;
    }
  } catch { /* Private browsing can still use the in-memory decision. */ }
  return true;
}

export function openOnEntry(location) {
  return initialGuide(location, acknowledged, window);
}

export function rememberGuide(start) {
  acknowledged = true;
  try { window.localStorage.setItem('arl.intro.v2', start ? 'start' : 'explore'); }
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
