// Overview: a basketball dial selects a workflow stage; each stage shows real project state.
import './navigation.js';
import { createDial } from './home-dial.js';

const $ = id => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const KEYFRAMES = [643, 657, 697];
const PELVIS = 17;
const fmt = {
  int: n => Math.round(n).toLocaleString('en-US'),
  px: n => n.toFixed(2),
};

async function getJSON(url) {
  const response = await fetch(url, {cache: 'no-store'});
  if (!response.ok) throw new Error(url + ' returned ' + response.status);
  return response.json();
}

// Numbers are written once, as they are: no count-up.
function setNum(el, value, format = fmt.int) {
  el.dataset.value = format(value);
  el.textContent = format(value);
}

// Each stage loads on its own; one failing endpoint never blanks the others.
async function load(region, message, failure, task) {
  const status = region.querySelector('.ov-status');
  region.setAttribute('aria-busy', 'true');
  region.removeAttribute('data-failed');
  status.dataset.state = 'loading';
  status.textContent = message;
  try {
    await task();
    status.dataset.state = 'ready';
    status.textContent = '';
  } catch (error) {
    console.error(error);
    region.dataset.failed = 'true';
    region.querySelectorAll('[data-skeleton]').forEach(el => { el.textContent = '–'; delete el.dataset.value; });
    status.dataset.state = 'error';
    status.textContent = failure;
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'button';
    retry.textContent = 'Retry';
    retry.addEventListener('click', () => {
      const heading = region.querySelector('h2');
      if (heading) { heading.tabIndex = -1; heading.focus(); }
      load(region, message, failure, task);
    });
    status.append(retry);
  } finally {
    region.setAttribute('aria-busy', 'false');
  }
}

// ---------- Sources ----------
const loadSources = () => load($('ov-sources'), 'Loading sources…', 'Sources could not be loaded.', async () => {
  const {sequences} = await getJSON('/api/sources');
  const frames = sequences.reduce((sum, s) => sum + (s.frame_count ?? s.frames.length), 0);
  setNum($('ov-sequences'), sequences.length);
  setNum($('ov-frames'), frames);
});

// ---------- Collect: line records of the three keyframes ----------
const loadLines = () => load($('stage-collect'), 'Loading lines…', 'Line records could not be loaded.', async () => {
  const states = await Promise.all(KEYFRAMES.map(f => getJSON('/api/lines/state?frame_id=' + f)));
  const labels = Object.fromEntries((states[0].keyframes || []).map(k => [k.frame_id, k.label]));
  const list = $('ov-keyframes');
  list.replaceChildren();
  let ready = 0;
  states.forEach((state, i) => {
    const frame = KEYFRAMES[i], record = state.record || {}, lines = record.lines || [];
    const marked = lines.filter(l => l.review_status === 'marked').length;
    const isReady = record.status === 'complete_for_review';
    if (isReady) ready += 1;
    const li = document.createElement('li');
    li.dataset.frame = frame;
    li.dataset.ready = String(isReady);
    li.setAttribute('aria-label', `Frame ${frame}, ${labels[frame] || 'keyframe'}: ${marked} of ${lines.length} lines marked, ${isReady ? 'ready for review' : 'in progress'}`);
    const slots = lines.map(l => `<i class="${l.review_status === 'marked' ? 'marked' : ''}"></i>`).join('');
    li.innerHTML = `<span class="kf-id">${frame}</span><span class="kf-label"></span>`
      + `<span class="kf-count">${marked} of ${lines.length} lines</span><span class="kf-slots" aria-hidden="true">${slots}</span>`;
    li.querySelector('.kf-label').textContent = labels[frame] || '';
    list.append(li);
  });
  $('ov-lines-total').textContent = String(KEYFRAMES.length);
  setNum($('ov-lines-done'), ready);
  $('ov-dial-collect').textContent = `${ready} of ${KEYFRAMES.length} keyframes`;
});

// ---------- Calibrate: held-out tracking error ----------
const loadRegistration = () => load($('stage-calibrate'), 'Loading tracking…', 'Tracking results could not be loaded.', async () => {
  const reg = await getJSON('/api/registration/state');
  const test = reg.evaluation.test, still = reg.evaluation.static;
  setNum($('ov-median'), test.median, fmt.px);
  $('ov-p90').textContent = fmt.px(test.p90);
  $('ov-bar-tracked-value').textContent = fmt.px(test.median);
  $('ov-static').textContent = still ? fmt.px(still.median) : '–';
  const ids = reg.frames.map(f => f.frame_id);
  $('ov-reg-frames').textContent = `${ids.length} (${Math.min(...ids)}–${Math.max(...ids)})`;
  const scale = still ? Math.max(still.median, test.median) : test.median;
  $('ov-bar-tracked').style.transform = `scaleX(${Math.max(test.median / scale, .012)})`;
  $('ov-bar-static').style.transform = `scaleX(${still ? still.median / scale : 0})`;
  $('ov-dial-calibrate').textContent = `${fmt.px(test.median)} px median`;
});

// ---------- Reconstruct: players found per keyframe ----------
const loadPlayers = () => load($('stage-reconstruct'), 'Loading players…', '3D players could not be loaded.', async () => {
  const scenes = await getJSON('/api/players3d/state');
  const list = $('ov-found');
  list.replaceChildren();
  for (const frame of scenes.frames) {
    const li = document.createElement('li');
    li.dataset.frame = frame.frame_id;
    li.setAttribute('aria-label', `Frame ${frame.frame_id}: ${frame.players.length} players`);
    // Bar height = estimated standing height on a 0 to 2.2 m scale.
    const bars = frame.players.map(p => `<i data-scale="${Math.min(1, (p.height_m ?? 0) / 2.2).toFixed(3)}"></i>`).join('');
    li.innerHTML = `<span class="ov-num"></span><span class="found-bars" aria-hidden="true">${bars}</span><span class="found-frame">Frame ${frame.frame_id}</span>`;
    list.append(li);
    setNum(li.querySelector('.ov-num'), frame.players.length);
  }
  list.querySelectorAll('.found-bars i').forEach(bar => { bar.style.transform = `scaleY(${bar.dataset.scale})`; });
  const counts = scenes.frames.map(f => f.players.length);
  const low = Math.min(...counts), high = Math.max(...counts);
  $('ov-dial-reconstruct').textContent = `${low === high ? high : low + '–' + high} players`;
});

// ---------- Replay: live top view of every pelvis path ----------
const canvas = $('ov-court'), ctx = canvas.getContext('2d');
const playButton = $('ov-play');
// The replay data's court: 26 by 15 m with a 5.80 m key and rings 1.575 m from the baselines.
const LENGTH = 26, KEY = 5.8, RING = 1.575;
const MARGIN = 1.5, WORLD = [LENGTH + 2 * MARGIN, 15 + 2 * MARGIN];
const TRAIL = 14, HOLD = 36;
const TEAM = {black: ['#161b21', '#f8fbff'], white: ['#ffffff', '#142330']};
let team = null, paths = [], frameIds = [], t = 0, playing = false, last = 0, colours = {}, scale = 1, ox = 0, oy = 0;

function readColours() {
  const css = getComputedStyle(canvas);
  colours = {
    floor: css.getPropertyValue('--court-floor').trim(), line: css.getPropertyValue('--court-line').trim(),
    paint: css.getPropertyValue('--court-paint').trim(), hoop: css.getPropertyValue('--court-hoop').trim(),
    path: css.getPropertyValue('--court-path').trim(), camera: css.getPropertyValue('--court-camera').trim(),
  };
}
function resize() {
  const ratio = Math.min(devicePixelRatio || 1, 2), width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  scale = Math.min(canvas.width / WORLD[0], canvas.height / WORLD[1]);
  ox = (canvas.width - WORLD[0] * scale) / 2;
  oy = (canvas.height - WORLD[1] * scale) / 2;
  draw();
}
const X = x => ox + (x + MARGIN) * scale, Y = y => oy + (y + MARGIN) * scale;

function drawCourt() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = colours.floor;
  ctx.fillRect(X(0), Y(0), LENGTH * scale, 15 * scale);
  ctx.fillStyle = colours.paint;
  ctx.fillRect(X(0), Y(5.05), KEY * scale, 4.9 * scale);
  ctx.fillRect(X(LENGTH - KEY), Y(5.05), KEY * scale, 4.9 * scale);
  ctx.strokeStyle = colours.line;
  ctx.lineWidth = Math.max(1, scale * .07);
  ctx.beginPath();
  ctx.rect(X(0), Y(0), LENGTH * scale, 15 * scale);
  ctx.moveTo(X(LENGTH / 2), Y(0)); ctx.lineTo(X(LENGTH / 2), Y(15));
  ctx.rect(X(0), Y(5.05), KEY * scale, 4.9 * scale);
  ctx.rect(X(LENGTH - KEY), Y(5.05), KEY * scale, 4.9 * scale);
  ctx.moveTo(X(LENGTH / 2) + 1.8 * scale, Y(7.5)); ctx.arc(X(LENGTH / 2), Y(7.5), 1.8 * scale, 0, Math.PI * 2);
  ctx.moveTo(X(KEY), Y(5.7)); ctx.arc(X(KEY), Y(7.5), 1.8 * scale, -Math.PI / 2, Math.PI / 2);
  ctx.moveTo(X(LENGTH - KEY), Y(5.7)); ctx.arc(X(LENGTH - KEY), Y(7.5), 1.8 * scale, -Math.PI / 2, Math.PI / 2, true);
  ctx.stroke();
  ctx.strokeStyle = colours.hoop;
  ctx.lineWidth = Math.max(1.2, scale * .09);
  ctx.beginPath();
  ctx.moveTo(X(RING) + .23 * scale, Y(7.5)); ctx.arc(X(RING), Y(7.5), .23 * scale, 0, Math.PI * 2);
  ctx.moveTo(X(LENGTH - RING) + .23 * scale, Y(7.5)); ctx.arc(X(LENGTH - RING), Y(7.5), .23 * scale, 0, Math.PI * 2);
  ctx.stroke();
  // The single broadcast camera, from the replay's first camera centre: a small wedge facing the court.
  const cam = team?.cameras?.[0]?.centre_m;
  if (cam) {
    const cx = X(cam[0]), cy = Y(Math.max(cam[1], 15) + .75), w = .38 * scale;
    ctx.fillStyle = colours.camera;
    ctx.beginPath(); ctx.moveTo(cx, cy - w * .9); ctx.lineTo(cx - w, cy + w * .5); ctx.lineTo(cx + w, cy + w * .5); ctx.closePath(); ctx.fill();
  }
}
function at(path, f) {
  f = Math.max(0, f);
  const i = Math.min(Math.floor(f), path.length - 1), j = Math.min(i + 1, path.length - 1), k = f - i;
  return [path[i][0] + (path[j][0] - path[i][0]) * k, path[i][1] + (path[j][1] - path[i][1]) * k];
}
function draw() {
  if (!colours.floor) readColours();
  drawCourt();
  if (!team) return;
  const end = frameIds.length - 1, f = Math.min(t, end);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // The whole path, faint, so a paused view still shows where everyone went.
  ctx.strokeStyle = colours.path;
  ctx.lineWidth = Math.max(1, scale * .05);
  for (const {xy} of paths) {
    ctx.beginPath();
    xy.forEach(([x, y], i) => i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)));
    ctx.stroke();
  }
  const radius = Math.max(4.5, scale * .3);
  ctx.lineCap = 'butt';
  for (const {xy, colour} of paths) {
    // Trails follow the head, then retract during the hold before the loop restarts.
    const from = Math.max(0, t - TRAIL);
    for (let s = Math.floor(from); s < f; s += 1) {
      const a = at(xy, Math.max(s, from)), b = at(xy, Math.min(s + 1, f));
      const alpha = 1 - (t - s) / TRAIL;
      ctx.globalAlpha = Math.max(0, alpha) * .9;
      const taper = .35 + .65 * Math.max(0, alpha);
      for (const [stroke, width] of [[colour[1], radius * .9 * taper], [colour[0], radius * .45 * taper]]) {
        ctx.strokeStyle = stroke; ctx.lineWidth = width;
        ctx.beginPath(); ctx.moveTo(X(a[0]), Y(a[1])); ctx.lineTo(X(b[0]), Y(b[1])); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  for (const {xy, colour} of paths) {
    const [x, y] = at(xy, f);
    ctx.beginPath(); ctx.arc(X(x), Y(y), radius, 0, Math.PI * 2);
    ctx.fillStyle = colour[0]; ctx.fill();
    ctx.lineWidth = Math.max(1.5, radius * .32); ctx.strokeStyle = colour[1]; ctx.stroke();
  }
  $('ov-frame').textContent = String(frameIds[Math.round(f)]);
  $('ov-progress').style.transform = `scaleX(${end ? f / end : 1})`;
}
function tick(now) {
  if (!playing) return;
  // rAF timestamps can precede the performance.now() taken when play started.
  const dt = Math.max(0, Math.min(.1, (now - last) / 1000));
  last = now;
  t += dt * (team.fps || 30);
  if (t > frameIds.length - 1 + HOLD) t = 0;
  draw();
  requestAnimationFrame(tick);
}
function setPlaying(on) {
  playing = on && !!team;
  playButton.textContent = playing ? 'Pause' : 'Play';
  playButton.setAttribute('aria-label', playing ? 'Pause the court replay' : 'Play the court replay');
  canvas.dataset.playing = String(playing);
  if (playing) {
    if (t >= frameIds.length - 1) t = 0;
    last = performance.now();
    requestAnimationFrame(tick);
  }
}
playButton.addEventListener('click', () => setPlaying(!playing));

const loadTeam = () => load($('stage-replay'), 'Loading the team…', 'The team replay could not be loaded.', async () => {
  team = null;
  const data = await getJSON('/assets/team-skeletons.json');
  frameIds = data.frames;
  paths = data.players.map(p => ({
    team: p.team, colour: TEAM[p.team] || TEAM.white,
    xy: p.frames.map(f => [f.xyz[PELVIS][0], f.xyz[PELVIS][1]]),
  }));
  team = data;
  const black = data.players.filter(p => p.team === 'black').length;
  setNum($('ov-players'), data.players.length);
  setNum($('ov-black'), black);
  setNum($('ov-white'), data.players.filter(p => p.team === 'white').length);
  $('ov-dial-replay').textContent = `${data.players.length} players, ${frameIds.length} frames`;
  playButton.disabled = false;
  // Reduced motion: no autoplay, the final positions with full paths.
  t = reduced.matches ? frameIds.length - 1 : 0;
  draw();
  setPlaying(!reduced.matches && shown === 3);
});

new ResizeObserver(resize).observe(canvas);
addEventListener('cv3d-theme', () => { readColours(); draw(); });
reduced.addEventListener('change', e => { if (e.matches) { setPlaying(false); t = frameIds.length - 1; draw(); } });

// ---------- Stage selection: the dial in front decides which panel is shown ----------
const STAGE_IDS = ['stage-collect', 'stage-calibrate', 'stage-reconstruct', 'stage-replay'];
const tabs = [...document.querySelectorAll('#ov-dial [role="tab"]')];
const stagebox = $('ov-stagebox');
let shown = -1;
function showStage(i) {
  if (i === shown) return;
  shown = i;
  tabs.forEach((tab, k) => {
    tab.setAttribute('aria-selected', String(k === i));
    tab.tabIndex = k === i ? 0 : -1;
  });
  STAGE_IDS.forEach((id, k) => { $(id).hidden = k !== i; });
  if (i === 3 && team) { resize(); setPlaying(!reduced.matches); } else if (i !== 3) setPlaying(false);
}
const column = document.querySelector('.ov-column');
const dial = createDial({
  box: stagebox, canvas: $('ov-ball'), tabs,
  region() {
    const box = stagebox.getBoundingClientRect();
    if (getComputedStyle(stagebox).position !== 'fixed') return {left: 0, top: 0, width: box.width, height: box.height};
    const header = document.querySelector('header.topbar').getBoundingClientRect();
    const left = column.getBoundingClientRect().right + 24, top = Math.max(0, header.bottom);
    return {left, top, width: Math.max(320, box.width - left), height: box.height - top};
  },
  onSettle: showStage,
});
if (!dial) stagebox.classList.add('static');
tabs.forEach((tab, i) => tab.addEventListener('click', () => dial ? dial.select(i) : showStage(i)));
$('ov-dial').addEventListener('keydown', e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  e.preventDefault();
  const dir = e.key === 'ArrowRight' ? 1 : -1;
  const next = dial ? dial.step(dir) : (shown + dir + 4) % 4;
  if (!dial) showStage(next);
  tabs[next].focus();
});
showStage(0);

readColours();
resize();
loadSources(); loadLines(); loadRegistration(); loadPlayers(); loadTeam();
