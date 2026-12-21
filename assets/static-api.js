// Public showcase only: maps the local server's read-only API to prebuilt files.
// Loaded as a classic script before the page modules, so every fetch() and
// <img>.src set by the viewers resolves to /data/… on a static host.
(() => {
  const routes = {
    '/api/sources': '/data/sources.json',
    '/api/registration/state': '/data/registration.json',
    '/api/players3d/state': '/data/players3d/state.json',
    '/api/motion/preview.json': '/data/motion/preview.json',
    '/api/motion/atlas.png': '/data/motion/atlas.png',
  };
  const perFrame = {
    '/api/lines/state': f => `/data/lines/${f}.json`,
    '/api/registration/frame': f => `/data/frames/${f}.jpg`,
    '/api/players3d/points': f => `/data/players3d/points-${f}.bin`,
    '/api/players3d/frame': f => `/data/players3d/frame-${f}.jpg`,
    '/api/players3d/review': f => `/data/players3d/review-${f}.json`,
  };
  function map(input) {
    let url;
    try { url = new URL(input, location.href); } catch { return null; }
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return null;
    if (routes[url.pathname]) return routes[url.pathname];
    const frame = url.searchParams.get('frame_id');
    if (perFrame[url.pathname] && /^\d+$/.test(frame || '')) return perFrame[url.pathname](frame);
    return '/data/not-published';
  }
  const readOnly = () => Promise.resolve(new Response(
    JSON.stringify({detail: 'This public demo is read-only.'}),
    {status: 405, headers: {'Content-Type': 'application/json'}}));
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const target = map(raw);
    if (!target) return realFetch(input, init);
    const method = (init && init.method) || (input instanceof Request ? input.method : 'GET');
    if (method.toUpperCase() !== 'GET') return readOnly();
    return realFetch(target, {...init, cache: 'default'});
  };
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', {
    configurable: true,
    enumerable: src.enumerable,
    get() { return src.get.call(this); },
    set(value) { src.set.call(this, map(String(value)) || value); },
  });
})();
