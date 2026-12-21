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
  ['/assets/skeleton.html', 'Player'],
  ['/assets/team.html', 'Team'],
];
const groups = [['Collect', [0]], ['Calibrate', [1]], ['Reconstruct', [2, 3]], ['Replay', [4, 5]]];
const owner = {
  '/collect': 0, '/collect.html': 0, '/registration': 1, '/registration.html': 1,
  '/players3d': 2, '/players3d.html': 2, '/motion': 3, '/motion.html': 3,
  '/assets/skeleton.html': 4, '/assets/team.html': 5,
};
const current = owner[location.pathname];

if (brand) { brand.href = '/'; brand.setAttribute('aria-label', 'CourtVision3D overview'); }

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
    '/motion?frame_id='+motion, '/assets/skeleton.html?frame_id='+motion, '/assets/team.html?frame_id='+motion];
  const notes = ['Points and lines', 'TDK 640–735', 'TDK keyframes', 'TDK 643–697', 'Black #16', '9 players'];
  links.forEach((link, i) => {
    link.href = hrefs[i];
    link.lastElementChild.textContent = notes[i];
    link.title = i===0 && frame==null ? 'Choose a source and frame' : pages[i][1]+' · '+notes[i];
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

// ---------- Entrance: one staggered settle per page, then nothing moves by itself ----------
const main = document.querySelector('main');
if (main) {
  let i = 0;
  for (const el of main.children) {
    if (el.matches('script, style, template, dialog')) continue;
    el.classList.add('reveal');
    el.style.setProperty('--i', i++);
  }
  main.querySelectorAll('[data-reveal]').forEach((el, j) => { el.classList.add('reveal'); el.style.setProperty('--i', j + 1); });
}
