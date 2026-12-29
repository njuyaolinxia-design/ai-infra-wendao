import phone from './boat-phone.webp';
import portrait from './boat-portrait.webp';
import tablet from './boat-tablet.webp';
import desk from './boat-desk.webp';
import wide from './boat-wide.webp';

const introKey = 'arl.intro.v2';
let acknowledged = false;

// Also serialized into the home page head. Keep this predicate self-contained
// so SSR preview and the hydrated router agree even if storage is blocked.
function initialGuide({search, hash}, key, seen) {
  if (search || hash) return new URLSearchParams(search).get('guide') === '1';
  if (seen) return false;
  try { return !window.localStorage.getItem(key); }
  catch { return true; }
}

export function openOnEntry(location) {
  return initialGuide(location, introKey, acknowledged);
}

export function rememberGuide(start) {
  acknowledged = true;
  try { window.localStorage.setItem(introKey, start ? 'start' : 'explore'); }
  catch { /* Keep the in-memory decision for this tab. */ }
}

// Preload the matching frame before the stylesheet is parsed. The first
// matching media query also selects the picture in the hydrated dialog.
export const posters = [
  ['(max-aspect-ratio: 1/2)', phone],
  ['(max-aspect-ratio: 63/100)', portrait],
  ['(max-aspect-ratio: 9/10)', tablet],
  ['(min-aspect-ratio: 37/20)', wide],
];
export const defaultPoster = desk;

// Only the static home HTML includes this script. The preview expires
// independently of React, the image request and the WebGL bundle.
export const previewScript = typeof window === 'undefined' ? `
  if ((${initialGuide})(location, ${JSON.stringify(introKey)}, false)) {
    (function (root, frames) {
      var match = frames.find(function (frame) { return window.matchMedia && matchMedia(frame[0]).matches; });
      var src = match ? match[1] : ${JSON.stringify(defaultPoster)};
      var image = new Image();
      image.fetchPriority = 'high';
      image.src = src;
      setTimeout(function () {
        root.removeAttribute('data-boat-preview');
        root.style.removeProperty('--boat-preview');
      }, 3000);
      root.style.setProperty('--boat-preview', 'url(' + src + ')');
      root.setAttribute('data-boat-preview', '');
    })(document.documentElement, ${JSON.stringify(posters)});
  }
` : '';
