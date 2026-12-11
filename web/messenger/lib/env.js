// Where the messenger is running. On torrentory.com it's a normal page; inside the Torrentory desktop
// app it's embedded (?embed=1) in a same-origin iframe, so the app can tell it the theme and whether
// it's on screen, and it reports its unread count back to the app.
const params = new URLSearchParams(location.search);
export const EMBED = params.has('embed');

// Links and invite codes people share must open the public messenger, never the app's local page
export const PUBLIC_URL = EMBED ? 'https://www.torrentory.com/chat' : `${location.origin}${location.pathname}`;

let hiddenByHost = false;
const listeners = new Set();
export const isHidden = () => document.hidden || hiddenByHost;
export const onHostVisibility = (f) => { listeners.add(f); return () => listeners.delete(f); };

if (EMBED) {
  const theme = params.get('theme');
  if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme;
  document.documentElement.classList.add('embedded');
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || !event.data || typeof event.data !== 'object') return;
    const { type, value } = event.data;
    if (type === 'torrentory:theme' && (value === 'dark' || value === 'light')) {
      window.dispatchEvent(new CustomEvent('torrentory:theme', { detail: value }));
    }
    if (type === 'torrentory:visible') {
      hiddenByHost = !value;
      listeners.forEach((f) => f(!hiddenByHost));
    }
  });
}

export function postToHost(type, value) {
  if (!EMBED || window.parent === window) return;
  window.parent.postMessage({ type, value }, location.origin);
}
