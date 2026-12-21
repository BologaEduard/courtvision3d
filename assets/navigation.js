// Shared top bar: workflow-grouped navigation, theme switch and entrance motion.
const root = document.documentElement;
const header = document.querySelector('header.topbar');
const menu = document.querySelector('.menu-button');
const nav = document.getElementById('tools');
const brand = document.querySelector('.brand');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// Index order is the link order; the first link must stay "Points".
const pages = [
  ['/collect', 'Annotation'],
  ['/registration', 'Tracking'],
  ['/players3d', '3D players'],
  ['/motion', 'Motion'],
  ['/replay', 'Replay'],
];
const groups = [['Collect', [0]], ['Calibrate', [1]], ['Reconstruct', [2, 3]], ['Replay', [4]]];
const owner = {
  '/collect': 0, '/collect.html': 0, '/registration': 1, '/registration.html': 1,
  '/players3d': 2, '/players3d.html': 2, '/motion': 3, '/motion.html': 3,
  '/replay': 4, '/replay.html': 4, '/assets/skeleton.html': 4, '/assets/team.html': 4,
};
const current = owner[location.pathname];

if (brand) { brand.href = '/'; brand.setAttribute('aria-label', 'CourtVision3D overview'); }

// ---------- Brand mark: a small shaded ball with its real seams, turning in 3D ----------
// Seams on the unit sphere, as on the home page ball: two great circles and the two curved panels
// |x| = .64 - .27 z^2. Each seam is a closed polyline of 3D points.
const SEAMS = (() => {
  const loops = [], n = 72;
  loops.push(Array.from({length: n + 1}, (_, i) => [0, Math.cos(i / n * 2 * Math.PI), Math.sin(i / n * 2 * Math.PI)]));
  loops.push(Array.from({length: n + 1}, (_, i) => [Math.cos(i / n * 2 * Math.PI), 0, Math.sin(i / n * 2 * Math.PI)]));
  let zMax = 0;
  for (let z = 0; z <= 1; z += 1e-4) { const x = .64 - .27 * z * z; if (x * x + z * z <= 1) zMax = z; }
  for (const sx of [1, -1]) {
    const loop = [];
    for (const sy of [1, -1]) for (let i = 0; i <= 40; i++) {
      const z = (sy > 0 ? -1 : 1) * zMax * Math.cos(i / 40 * Math.PI), x = .64 - .27 * z * z;
      loop.push([sx * x, sy * Math.sqrt(Math.max(0, 1 - x * x - z * z)), z]);
    }
    loop.push(loop[0]); loops.push(loop);
  }
  return loops;
})();
function drawMark(canvas, yaw, pitch, squash = 0) {
  const dpr = Math.min(3, devicePixelRatio || 1), css = 30, size = Math.round(css * dpr);
  if (canvas.width !== size) { canvas.width = canvas.height = size; }
  const ctx = canvas.getContext('2d'), c = size / 2, r = size * .45;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, size, size);
  ctx.translate(c, c); ctx.scale(1 + squash * .5, 1 - squash); ctx.translate(-c, -c);
  // Leather: lit from the upper left, darker towards the rim.
  const g = ctx.createRadialGradient(c - r * .38, c - r * .42, r * .08, c, c, r);
  g.addColorStop(0, '#f39a5c'); g.addColorStop(.45, '#d66a2e'); g.addColorStop(.85, '#a84a1c'); g.addColorStop(1, '#6e2c0e');
  ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1, size * .045); ctx.strokeStyle = '#1e120b';
  for (const loop of SEAMS) {
    let prev = null;
    for (const [x, y, z] of loop) {
      const x1 = cy * x + sy * z, z1 = -sy * x + cy * z;        // turn about the vertical axis
      const y2 = cp * y - sp * z1, z2 = sp * y + cp * z1;       // then tilt towards the viewer
      const q = [c + r * x1, c - r * y2, z2];
      if (prev && prev[2] > 0 && q[2] > 0) {
        ctx.globalAlpha = Math.min(1, Math.min(prev[2], q[2]) * 4);   // seams fade over the limb
        ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
      }
      prev = q;
    }
  }
  ctx.globalAlpha = 1;
  // Soft specular highlight and a thin rim light.
  const s = ctx.createRadialGradient(c - r * .42, c - r * .48, 0, c - r * .42, c - r * .48, r * .55);
  s.addColorStop(0, 'rgb(255 240 220 / .55)'); s.addColorStop(1, 'rgb(255 240 220 / 0)');
  ctx.fillStyle = s; ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = Math.max(1, size * .03); ctx.strokeStyle = 'rgb(255 214 170 / .35)';
  ctx.beginPath(); ctx.arc(c, c, r - ctx.lineWidth / 2, Math.PI * .85, Math.PI * 1.45); ctx.stroke();
}
if (brand) {
  const mark = document.createElement('canvas');
  mark.className = 'brand-mark'; mark.setAttribute('aria-hidden', 'true');
  brand.prepend(mark);
  const REST = .62, PITCH = -.42;
  let yaw = REST, speed = 0, hover = false, raf = 0, prev = 0, t0 = 0;
  drawMark(mark, yaw, PITCH);
  const spin = (now) => {
    const dt = Math.min(.05, (now - prev) / 1000); prev = now;
    // Hover spins the ball; on leave it eases back to its resting face.
    speed += ((hover ? 5.5 : 0) - speed) * Math.min(1, dt * 5);
    yaw += speed * dt;
    if (!hover) {
      const home = REST + Math.round((yaw - REST) / (2 * Math.PI)) * 2 * Math.PI;
      yaw += (home - yaw) * Math.min(1, dt * (speed < 1 ? 6 : 1.5));
    }
    const entrance = Math.max(0, 1 - (now - t0) / 900);   // one turn in with the page
    drawMark(mark, yaw - entrance * entrance * Math.PI * 1.4, PITCH);
    if (hover || speed > .02 || Math.abs(Math.sin((yaw - REST) / 2)) > .002 || entrance > 0) raf = requestAnimationFrame(spin);
    else { raf = 0; yaw = REST; drawMark(mark, yaw, PITCH); }
  };
  const run = () => { if (!raf && !reduced.matches) { prev = performance.now(); raf = requestAnimationFrame(spin); } };
  if (!reduced.matches) { t0 = performance.now(); run(); }
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    brand.addEventListener('pointerenter', () => { hover = true; run(); });
    brand.addEventListener('pointerleave', () => { hover = false; run(); });
  }
  addEventListener('resize', () => { if (!raf) drawMark(mark, yaw, PITCH); });
}

const links = pages.map(([path, label], i) => {
  const link = document.createElement('a');
  link.append(label, document.createElement('small'));
  if (i === current) link.setAttribute('aria-current', location.pathname === path ? 'page' : 'true');
  if (location.pathname === '/lines' && path === '/') link.id = 'back-to-points';
  return link;
});
groups.forEach(([name, members], g) => {
  const group = document.createElement('div');
  group.className = 'nav-group';
  group.style.setProperty('--i', g);
  const label = document.createElement('span');
  label.className = 'nav-label';
  label.id = 'nav-group-' + name.toLowerCase();
  label.textContent = name;
  const list = document.createElement('div');
  list.className = 'nav-links';
  list.setAttribute('role', 'group');
  list.setAttribute('aria-labelledby', label.id);
  members.forEach(i => list.append(links[i]));
  group.append(label, list);
  nav.append(group);
});

export function updateNavigation(frame) {
  const key = [643,657,697].includes(frame) ? frame : 697;
  const clip = frame >= 640 && frame <= 735 ? frame : 697;
  const motion = frame >= 643 && frame <= 697 ? frame : 643;
  const jointsFrame=frame===657||location.pathname==='/ankles'?657:frame===697&&['/joints','/assets/player.html'].includes(location.pathname)?697:643;
  const sample=jointsFrame===657?'657-04':jointsFrame===697?'697-05':'643-05';
  const hrefs = ['/collect', '/registration?frame_id='+clip, '/players3d?frame_id='+key,
    '/motion?frame_id='+motion, '/replay?frame_id='+motion];
  const notes = ['Points and lines', 'TDK 640–735', 'TDK keyframes', 'TDK 643–697', '9 players'];
  links.forEach((link, i) => {
    link.href = hrefs[i];
    link.lastElementChild.textContent = notes[i];
    link.title = i===0 && frame==null ? 'Choose a source and frame' : pages[i][1]+': '+notes[i];
  });
}
const params = new URLSearchParams(location.search);
const tdk = location.pathname!=='/' || params.get('sequence_id')==='tdk_640';
updateNavigation(!tdk ? null : location.pathname==='/projection' ? 697 : Number(params.get('frame_id')) || 697);

// ---------- Active indicator: slides from the link that was clicked on the previous page ----------
const indicator = document.createElement('span');
indicator.className = 'nav-indicator';
indicator.setAttribute('aria-hidden', 'true');
nav.prepend(indicator);
function rectOf(link) {
  const a = link.getBoundingClientRect(), b = nav.getBoundingClientRect();
  return {x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height};
}
function place(r, instant) {
  indicator.classList.toggle('instant', !!instant);
  indicator.style.transform = `translate(${r.x}px, ${r.y}px)`;
  indicator.style.width = r.w + 'px';
  indicator.style.height = r.h + 'px';
  indicator.style.opacity = '1';
}
function settle(instant) {
  const active = links[current];
  if (!active || !active.offsetParent) { indicator.style.opacity = '0'; return; }
  place(rectOf(active), instant);
}
nav.addEventListener('click', e => {
  const link = e.target.closest('a');
  if (link && !reduced.matches) { link.classList.remove('pulse'); void link.offsetWidth; link.classList.add('pulse'); }
  if (!link || link === links[current]) return;
  try { sessionStorage.setItem('cv3d-nav-from', JSON.stringify(rectOf(links[current] || link))); } catch { /* ignore */ }
  if (links[current]) place(rectOf(link));
});
let from = null;
try { from = JSON.parse(sessionStorage.getItem('cv3d-nav-from')); sessionStorage.removeItem('cv3d-nav-from'); } catch { /* ignore */ }
if (from && !reduced.matches && links[current]) {
  place(from, true);
  requestAnimationFrame(() => requestAnimationFrame(() => settle(false)));
} else settle(true);
addEventListener('resize', () => settle(true));
document.fonts?.ready.then(() => settle(true));
// The header enters with a slight scale, so measurements taken during it are a little short: settle again once it ends.
header?.addEventListener('animationend', e => { if (e.target === header) settle(false); });

// ---------- Hover glow: one lens glides between links, mouse only ----------
const glow = document.createElement('span');
glow.className = 'nav-hover';
glow.setAttribute('aria-hidden', 'true');
nav.prepend(glow);
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  nav.addEventListener('pointerover', e => {
    const link = e.target.closest('a');
    if (!link || !nav.contains(link)) return;
    const r = rectOf(link), entering = !glow.classList.contains('on');
    glow.classList.toggle('instant', entering);
    glow.style.transform = `translate(${r.x}px, ${r.y}px)`;
    glow.style.width = r.w + 'px'; glow.style.height = r.h + 'px';
    if (entering) void glow.offsetWidth;
    glow.classList.remove('instant'); glow.classList.add('on');
  });
  nav.addEventListener('pointerleave', () => glow.classList.remove('on'));
}

// ---------- Theme ----------
const toggle = document.createElement('button');
toggle.type = 'button';
toggle.id = 'theme-toggle';
toggle.className = 'theme-toggle';
toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><mask id="theme-bite"><rect x="-4" y="-4" width="32" height="32" fill="#fff"/>'
  + '<circle class="bite" cx="17" cy="7" r="7" fill="#000"/></mask>'
  + '<circle class="core" cx="12" cy="12" r="5" fill="currentColor" mask="url(#theme-bite)"/>'
  + '<g class="rays" stroke="currentColor" stroke-width="2" stroke-linecap="round">'
  + '<path d="M12 1.5v2.2M12 20.3v2.2M1.5 12h2.2M20.3 12h2.2M4.6 4.6l1.5 1.5M17.9 17.9l1.5 1.5M4.6 19.4l1.5-1.5M17.9 6.1l1.5-1.5"/></g></svg>';
header?.insertBefore(toggle, menu || nav);
export function currentTheme() { return root.dataset.theme === 'dark' ? 'dark' : 'light'; }
function labelToggle() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  toggle.setAttribute('aria-label', 'Switch to ' + next + ' theme');
  toggle.title = 'Switch to ' + next + ' theme';
}
function apply(theme) {
  root.dataset.theme = theme;
  try { localStorage.setItem('cv3d-theme', theme); } catch { /* ignore */ }
  labelToggle();
  dispatchEvent(new CustomEvent('cv3d-theme', {detail: {theme}}));
}
labelToggle();
toggle.addEventListener('click', () => {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  if (!document.startViewTransition || reduced.matches) { apply(next); return; }
  // A rare action, so it may be expressive: the new theme grows out of the switch.
  const r = toggle.getBoundingClientRect(), x = r.left + r.width/2, y = r.top + r.height/2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add('theme-switching');
  const transition = document.startViewTransition(() => apply(next));
  transition.ready.then(() => root.animate(
    {clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`]},
    {duration: 520, easing: 'cubic-bezier(.77,0,.175,1)', pseudoElement: '::view-transition-new(root)'}));
  transition.finished.finally(() => root.classList.remove('theme-switching'));
});
// Follow the system only while the user has not chosen.
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
  let saved = null; try { saved = localStorage.getItem('cv3d-theme'); } catch { /* ignore */ }
  if (!saved) { root.dataset.theme = e.matches ? 'dark' : 'light'; labelToggle(); dispatchEvent(new CustomEvent('cv3d-theme', {detail: {theme: currentTheme()}})); }
});

// ---------- Menu ----------
function toggleMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  menu.textContent = open ? 'Close menu' : 'Menu';
  if (open) requestAnimationFrame(() => settle(true));
}
menu?.addEventListener('click', () => toggleMenu(menu.getAttribute('aria-expanded')!=='true'));
document.addEventListener('keydown', e => {
  if (e.key==='Escape' && menu?.getAttribute('aria-expanded')==='true') {
    toggleMenu(false);
    menu.focus();
  }
});
