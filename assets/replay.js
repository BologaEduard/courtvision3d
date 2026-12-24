import * as T from './vendor/three/three.module.js';
import {court, themeScene, cssColor} from './court-scene.js';
import {updateNavigation} from './navigation.js';
import {createTimeline} from './timeline.js';

// Replay: the nine fitted players, with #16 (T34) taken from the fit with hand-checked foot contacts, in an
// All players view (camera frame) or a Focus view (one player's crop, 3D follows them).
// Court data is left-handed (x right, y towards the camera, z up). The Three.js scene,
// like court-scene.js and player.js, is right-handed: world = (x, 15 - y, z).
const W = 960, H = 540, CROP = 672, REVIEWED = 'T34';
const REVIEW_FRAMES = [643, 657, 676, 684, 687, 697];
const $ = id => document.getElementById(id);
const canvas = $('orbit'), ctx = $('source').getContext('2d');
const scene = new T.Scene(), camera = new T.PerspectiveCamera(35, 1, .05, 140);
camera.up.set(0, 0, 1);
const palettes = {black: ['#161b21', '#f8fbff'], white: ['#ffffff', '#142330']};
const edges = [[0,2],[1,3],[2,4],[3,5],[6,8],[7,9],[8,10],[9,11],
  [10,12],[11,13],[12,14],[13,15],[10,14],[11,15],[0,1],[6,7],[17,18],[18,16]];
const statusText = {
  observed: 'Detected in this frame.',
  overlap: 'Detected, but another player overlaps, so the image counts half.',
  box_anomaly: 'Detected with a cut or merged box, so the image counts a quarter.',
  no_detection: 'Not detected in this frame. The position is bridged from the neighbouring frames.',
  reviewed: 'Fit with hand-checked foot contacts.'
};
const up = new T.Vector3(0, 1, 0), frames = [];
const atlas = new Image();
let data, reviewed, crop = null, view = 'team', renderer, index = 0, timeline;
let yaw = -1.25, pitch = .62, zoom = 1, preset = 'reset', drag, selected = 'T34', show = 'all';
const players = [];
let well = null, markInk = null, mark = null, hall;
addEventListener('cv3d-theme', () => { well = null; markInk = null; });

const world = p => new T.Vector3(p[0], 15-p[1], p[2]);

// #16 in every view comes from the reviewed fit; its frame list must match the team data.
function loadReviewed(team, single) {
  const p = team.players.find(q => q.identity === REVIEWED);
  if (!p || single.frames.length !== team.frames.length || single.frames.some((r, i) => r.frame !== team.frames[i])) {
    throw Error('Reviewed fit does not match the team frames');
  }
  p.frames = p.frames.map((row, i) => ({...row, xyz: single.frames[i].xyz, status: 'reviewed'}));
  p.reviewed = true;
}

// Court metres -> 960x540 pixel centres with this frame's camera: d = (X - C) R, u = f d0/d2 + cx.
function projectToFrame(xyz, cam) {
  const R = cam.R_cam_to_court, C = cam.centre_m, f = cam.focal_px, [cx, cy] = data.principal_px;
  return xyz.map(X => {
    const v = [X[0]-C[0], X[1]-C[1], X[2]-C[2]];
    const d = [0, 1, 2].map(k => v[0]*R[0][k]+v[1]*R[1][k]+v[2]*R[2][k]);
    return [f*d[0]/d[2]+cx, f*d[1]/d[2]+cy];
  });
}
const framePoints = (p, i) => p.reviewed ? projectToFrame(p.frames[i].xyz, data.cameras[i]) : p.frames[i].uv;

// Square crop around a player's image points, at least 120 px.
function cropBox(uv) {
  const xs = uv.map(q => q[0]), ys = uv.map(q => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const side = Math.max(120, Math.max(x1-x0, y1-y0)*1.35);
  return {x: (x0+x1)/2-side/2, y: (y0+y1)/2-side/2, side};
}

function label(p) {
  return (p.team === 'black' ? 'Black' : 'White')+' '+(p.jersey ? '#'+p.jersey : 'track '+p.track);
}

function build() {
  const sphere = new T.SphereGeometry(1, 20, 14), rod = new T.CylinderGeometry(1, 1, 1, 16);
  for (const p of data.players) {
    const [ink, rim] = palettes[p.team];
    const body = new T.MeshStandardMaterial({roughness: .5, color: ink, transparent: true});
    const outline = new T.MeshBasicMaterial({side: T.BackSide, color: rim, transparent: true});
    const group = new T.Group();
    const part = (geometry, scale) => {
      const mesh = new T.Mesh(geometry, body), border = new T.Mesh(geometry, outline);
      border.scale.set(...scale); mesh.add(border); group.add(mesh); return mesh;
    };
    const joints = [], bones = [];
    for (let i = 0; i < 19; i++) {
      const f = i === 16 ? 1.035 : 1.1, obj = part(sphere, [f, f, f]);
      obj.scale.setScalar(i === 16 ? .102 : i >= 12 && i < 16 ? .023 : .042);
      if (i === 16) obj.scale.z = .126;
      joints.push(obj);
    }
    for (let i = 0; i < edges.length; i++) bones.push(part(rod, [1.16, 1, 1.16]));
    const ring = new T.Mesh(new T.RingGeometry(.34, .42, 48),
      new T.MeshBasicMaterial({color: 0xeaaa52, transparent: true, opacity: .95, depthWrite: false}));
    ring.visible = false; scene.add(ring);
    scene.add(group);
    players.push({...p, group, joints, bones, body, outline, ring});
  }
}

// The recording camera as estimated frame by frame (R_cam_to_court columns: right, down, forward): a
// viewing pyramid 1 m deep with a tick on the image's top edge, and a dashed trail through all 55 centres.
// It is drawn in the 3D court and hidden in Camera view, which looks out of it.
const LENS = 1;
function buildCameraMark() {
  const lines = new T.LineBasicMaterial({transparent: true, opacity: .9});
  const glass = new T.MeshBasicMaterial({transparent: true, opacity: .16, side: T.DoubleSide, depthWrite: false});
  const trailInk = new T.LineDashedMaterial({dashSize: .06, gapSize: .05, transparent: true, opacity: .5});
  const buffer = n => new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(new Float32Array(n*3), 3));
  const pyramid = new T.LineSegments(buffer(20), lines), lens = new T.Mesh(buffer(6), glass);
  const trail = new T.Line(new T.BufferGeometry().setFromPoints(data.cameras.map(c => world(c.centre_m))), trailInk);
  trail.computeLineDistances();
  const group = new T.Group(); group.add(pyramid, lens, trail); scene.add(group);
  mark = {group, pyramid, lens, trail, materials: [lines, glass, trailInk]};
}

function placeCamera() {
  const on = $('camera-mark').checked, c = data.cameras[index], R = c.R_cam_to_court;
  mark.group.visible = on && preset !== 'match';
  $('camera-info').hidden = !on;
  $('camera-info').textContent = cameraText(index);
  if (!markInk) { markInk = cssColor('--ink') || '#14243a'; for (const m of mark.materials) m.color.set(markInk); }
  // Image pixel (u, v) at depth LENS -> scene point; the scene flips the court's y axis.
  const C = world(c.centre_m), f = c.focal_px, [cx, cy] = data.principal_px;
  const axis = i => new T.Vector3(R[0][i], -R[1][i], R[2][i]);
  const at = (u, v) => C.clone().addScaledVector(axis(0), (u-cx)/f*LENS).addScaledVector(axis(1), (v-cy)/f*LENS).addScaledVector(axis(2), LENS);
  const [a, b, d, e] = [at(-.5, -.5), at(W-.5, -.5), at(W-.5, H-.5), at(-.5, H-.5)];
  const top = [at(W*.4, -.5), at(W/2-.5, -.5-H*.18), at(W*.6, -.5)];
  const write = (mesh, pts) => { mesh.geometry.attributes.position.copyArray(pts.flatMap(p => [p.x, p.y, p.z])); mesh.geometry.attributes.position.needsUpdate = true; mesh.geometry.computeBoundingSphere(); };
  write(mark.pyramid, [C, a, C, b, C, d, C, e, a, b, b, d, d, e, e, a, top[0], top[1], top[1], top[2]]);
  write(mark.lens, [a, b, d, a, d, e]);
}

// The camera line under the status: height, pan (0 = square to the far sideline), tilt and field of view.
function cameraText(i) {
  const c = data.cameras[i], R = c.R_cam_to_court, f = c.focal_px, [cx, cy] = data.principal_px;
  const deg = r => r*180/Math.PI, fov = (p, q) => deg(Math.atan(p/f)+Math.atan(q/f)).toFixed(0);
  const pan = deg(Math.atan2(R[0][2], -R[1][2])), tilt = -deg(Math.asin(R[2][2]));
  const side = Math.abs(pan).toFixed(1) === '0.0' ? '' : pan > 0 ? ' right' : ' left';
  return 'Recording camera: '+c.centre_m[2].toFixed(2)+' m high, pan '+Math.abs(pan).toFixed(1)+'°'+side
    +', tilt '+tilt.toFixed(1)+'° down, field of view '+fov(cx+.5, W-.5-cx)+'° × '+fov(cy+.5, H-.5-cy)
    +'°. Estimated frame by frame from the tracked court, with no ground truth.';
}

function setup() {
  renderer = new T.WebGLRenderer({canvas, antialias: true});
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  const hemi = new T.HemisphereLight(0xfffaf2, 0xd4e0fa, 1.4); scene.add(hemi);
  themeScene(scene, hemi, draw);
  const sun = new T.DirectionalLight(0xfff4e3, 2);
  sun.position.set(6, 5, 9); scene.add(sun);
  hall = court(scene, renderer, data.court.size_m[0]);
  build();
  buildCameraMark();
}

function visible(p) { return show === 'all' || p.team === show; }

function pose(p) {
  const row = p.frames[index], faded = row.status === 'no_detection';
  p.group.visible = visible(p);
  p.body.opacity = p.outline.opacity = faded ? .38 : 1;
  const pts = row.xyz.map(world);
  pts.forEach((v, i) => {
    p.joints[i].position.copy(v);
    if (i >= 12 && i < 16) p.joints[i].position.z = Math.max(.023, v.z);
  });
  edges.forEach(([a, b], i) => {
    const s = p.joints[a].position, q = p.joints[b].position, v = q.clone().sub(s);
    const r = i >= 8 && i < 14 ? .014 : i === 16 ? .037 : .023;
    p.bones[i].position.lerpVectors(s, q, .5); p.bones[i].scale.set(r, v.length(), r);
    p.bones[i].quaternion.setFromUnitVectors(up, v.normalize());
  });
  p.ring.visible = p.identity === selected && visible(p);
  p.ring.position.set(pts[17].x, pts[17].y, .006);
  return pts;
}

function matchCamera() {
  const c = data.cameras[index], R = c.R_cam_to_court;
  camera.position.copy(world(c.centre_m));
  // Image right, image up, backward. The source camera uses right/down/forward.
  const axis = i => new T.Vector3(R[0][i], -R[1][i], R[2][i]);
  camera.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(axis(0), axis(1).negate(), axis(2).negate()));
  const n = camera.near, f = c.focal_px, [cx, cy] = data.principal_px;
  camera.projectionMatrix.makePerspective((-.5-cx)*n/f, (W-.5-cx)*n/f, (cy+.5)*n/f, (cy-H+.5)*n/f, n, camera.far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

function render() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, w, h);
  if (preset !== 'match') { renderer.render(scene, camera); return; }
  // Letterbox the recording camera's 16:9 view.
  const s = Math.min(w/W, h/H), vw = W*s, vh = H*s, vx = (w-vw)/2, vy = (h-vh)/2;
  // The letterbox matches the stage well around the camera frame and follows the theme.
  well ??= cssColor('--stage-well', $('study')) || '#1a1612';
  renderer.setClearColor(well); renderer.clear();
  renderer.setViewport(vx, vy, vw, vh); renderer.setScissor(vx, vy, vw, vh); renderer.setScissorTest(true);
  renderer.render(scene, camera);
  renderer.setScissorTest(false);
}

function focusView() {
  const p = players.find(q => q.identity === selected), row = p.frames[index];
  well ??= cssColor('--stage-well', $('study')) || '#1a1612';
  ctx.fillStyle = well; ctx.fillRect(0, 0, CROP, CROP);
  let uv;
  if (p.reviewed) {
    // The reviewed fit's own 336 px crop and its 12 image joints (2x, pixel centres).
    crop = null;
    ctx.drawImage(atlas, index%11*336, Math.floor(index/11)*336, 336, 336, 0, 0, CROP, CROP);
    uv = reviewed.frames[index].uv.map(q => q.map(v => 2*v+1));
  } else {
    crop = cropBox(row.uv);
    const k = CROP/crop.side;
    ctx.drawImage(frames[index], crop.x, crop.y, crop.side, crop.side, 0, 0, CROP, CROP);
    uv = row.uv.slice(0, 12).map(([u, v]) => [(u-crop.x)*k, (v-crop.y)*k]);
  }
  if (!$('overlay').checked) return;
  const [ink, rim] = palettes[p.team], faded = row.status === 'no_detection';
  ctx.lineCap = 'round'; ctx.globalAlpha = faded ? .55 : 1; ctx.setLineDash(faded ? [10, 10] : []);
  for (const [a, b] of edges) {
    if (a >= 12 || b >= 12) continue;
    ctx.beginPath(); ctx.moveTo(...uv[a]); ctx.lineTo(...uv[b]);
    ctx.lineWidth = 9; ctx.strokeStyle = rim; ctx.stroke();
    ctx.lineWidth = 5; ctx.strokeStyle = ink; ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const [x, y] of uv) {
    ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI*2); ctx.fillStyle = ink; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = rim; ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function overlay() {
  if (view === 'focus') { focusView(); return; }
  crop = null;
  ctx.drawImage(frames[index], 0, 0, W, H);
  if (!$('overlay').checked) return;
  ctx.lineCap = 'round';
  const order = players.filter(visible).sort((a, b) => (a.identity === selected) - (b.identity === selected));
  for (const p of order) {
    const row = p.frames[index], uv = framePoints(p, index), [ink, rim] = palettes[p.team], chosen = p.identity === selected;
    ctx.globalAlpha = row.status === 'no_detection' ? .5 : 1;
    ctx.setLineDash(row.status === 'no_detection' ? [5, 5] : []);
    for (const [a, b] of edges) {
      if (a >= 12 || b >= 12) continue;
      ctx.beginPath(); ctx.moveTo(...uv[a]); ctx.lineTo(...uv[b]);
      ctx.lineWidth = chosen ? 6 : 4.5; ctx.strokeStyle = chosen ? '#eaaa52' : rim; ctx.stroke();
      ctx.lineWidth = chosen ? 3 : 2.2; ctx.strokeStyle = ink; ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const [x, y] of uv.slice(0, 12)) {
      ctx.beginPath(); ctx.arc(x, y, chosen ? 3.4 : 2.6, 0, Math.PI*2);
      ctx.fillStyle = ink; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = chosen ? '#eaaa52' : rim; ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

function draw() {
  let aim = new T.Vector3(data.court.size_m[0]/2, 7.5, 0), sel = null;
  for (const p of players) {
    const pts = pose(p);
    if (p.identity === selected) sel = pts[17];
  }
  placeCamera();
  if (preset === 'match') matchCamera();
  else {
    const follow = $('follow').checked && sel && visible(players.find(p => p.identity === selected));
    if (follow) aim = sel.clone();
    aim.z = follow ? .84 : 0;
    const d = (follow ? 5.2 : 26)*zoom/Math.min(1, camera.aspect);
    camera.position.set(Math.cos(yaw)*Math.cos(pitch), Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch)).multiplyScalar(d).add(aim);
    camera.lookAt(aim);
    camera.updateProjectionMatrix();
  }
  hall.openTowards(camera.position);
  render();
  overlay();
  const frame = data.frames[index], p = players.find(q => q.identity === selected);
  $('motion-link').href = '/motion?frame_id='+frame;
  $('examples').hidden = !(view === 'focus' && p?.reviewed);
  for (const b of $('examples').querySelectorAll('button')) b.setAttribute('aria-pressed', String(+b.textContent === frame));
  for (const id of ['reset', 'side', 'top', 'match']) $(id).setAttribute('aria-pressed', String(id === preset));
  for (const id of ['all', 'black', 'white']) $(id).setAttribute('aria-pressed', String(id === show));
  for (const b of $('roster').querySelectorAll('button')) {
    const q = players.find(r => r.identity === b.dataset.id);
    b.setAttribute('aria-pressed', String(q.identity === selected));
    b.classList.toggle('faded', q.frames[index].status === 'no_detection');
    b.hidden = !visible(q);
  }
  $('status').textContent = !p ? '' : p.reviewed ? label(p)+'. '+statusText.reviewed
    : label(p)+', size factor '+data.size_factor[p.identity].toFixed(2)+'. '+statusText[p.frames[index].status];
}

// Playback stopped or a frame chosen: the address and the menu links follow it.
function settle(frame) {
  updateNavigation(frame);
  const query = '?frame_id='+frame+'&player='+selected+'&view='+view;
  if (location.search !== query) history.replaceState(null, '', query);
}
const pause = () => timeline.pause();
const seek = i => timeline.seek(i);
function rotate(dx, dy) {
  if (preset === 'match') preset = null;
  preset = null; yaw += dx; pitch = T.MathUtils.clamp(pitch+dy, .06, 1.5); draw();
}
function choose(id) { selected = id; pause(); draw(); }
function setView(next) {
  view = next;
  const focus = view === 'focus', source = $('source');
  $('study').classList.toggle('focus', focus);
  $('view-team').setAttribute('aria-pressed', String(!focus));
  $('view-focus').setAttribute('aria-pressed', String(focus));
  $('film-title').textContent = focus ? 'Player crop' : 'Camera frame';
  source.width = focus ? CROP : W; source.height = focus ? CROP : H;
  source.setAttribute('aria-label', focus ? 'Crop around the selected player with the projected skeleton.'
    : 'Camera frame with projected skeletons. Select a player to follow them.');
  if (focus) {
    $('follow').checked = true;
    // The recording camera cannot follow anyone: Focus starts from the default orbit.
    if (preset === 'match') { preset = 'reset'; yaw = -1.25; pitch = .62; zoom = 1; }
  }
  pause(); draw();
}

async function start() {
  const [res, single] = await Promise.all(['/assets/team-skeletons.json', '/assets/skeleton.json'].map(u => fetch(u, {cache: 'no-store'})));
  if (!res.ok || !single.ok) throw Error('Missing replay data');
  data = await res.json(); reviewed = await single.json();
  loadReviewed(data, reviewed);
  atlas.src = '/api/motion/atlas.png?v='+reviewed.atlas;
  await atlas.decode();
  if (atlas.naturalWidth !== 3696 || atlas.naturalHeight !== 1680) throw Error('Incorrect crop atlas');
  if (data.frames.length !== 55 || data.players.some(p => p.frames.length !== 55 || !palettes[p.team])) throw Error('Incorrect sequence');
  let loaded = 0;
  await Promise.all(data.frames.map(async (f, i) => {
    const img = new Image();
    img.src = '/api/registration/frame?frame_id='+f;
    await img.decode();
    if (img.naturalWidth !== W || img.naturalHeight !== H) throw Error('Incorrect frame size');
    frames[i] = img;
    $('loading').textContent = 'Loading 55 frames… '+(++loaded)+' / 55';
  }));
  setup();
  const params = new URLSearchParams(location.search);
  index = Math.max(0, data.frames.indexOf(Number(params.get('frame_id'))));
  if (players.some(p => p.identity === params.get('player'))) selected = params.get('player');
  timeline = createTimeline({frames: data.frames, fps: data.fps, start: index, onSettle: settle,
    onFrame: i => { index = i; draw(); }, ignoreKeys: target => target === canvas});
  for (const f of REVIEW_FRAMES) {
    const b = document.createElement('button');
    b.textContent = f; b.className = 'button'; b.onclick = () => seek(data.frames.indexOf(f));
    $('examples').append(b);
  }
  $('view-team').onclick = () => setView('team');
  $('view-focus').onclick = () => setView('focus');
  const black = players.filter(p => p.team === 'black').length;
  $('identity').textContent = players.length+' players: '+black+' black, '+(players.length-black)+' white';
  for (const p of [...players].sort((a, b) => a.team.localeCompare(b.team) || a.track-b.track)) {
    const b = document.createElement('button');
    b.textContent = p.jersey ? '#'+p.jersey : 'Track '+p.track;
    b.className = 'button '+p.team; b.dataset.id = p.identity;
    b.title = label(p); b.onclick = () => choose(p.identity);
    $('roster').append(b);
  }
  updateNavigation(data.frames[index]);
  $('overlay').onchange = $('follow').onchange = $('camera-mark').onchange = draw;
  for (const [id, angles] of Object.entries({reset: [-1.25, .62], side: [-Math.PI/2, .2], top: [-Math.PI/2, Math.PI/2-.001]})) {
    $(id).onclick = () => { preset = id; [yaw, pitch] = angles; zoom = 1; draw(); };
  }
  $('match').onclick = () => { preset = 'match'; draw(); };
  for (const id of ['all', 'black', 'white']) $(id).onclick = () => {
    show = id;
    if (id !== 'all' && players.find(p => p.identity === selected).team !== id) selected = players.find(p => p.team === id).identity;
    draw();
  };
  function layout(solo) {
    $('study').classList.toggle('solo', solo);
    $('film').hidden = $('overlayLabel').hidden = solo;
    $('compare').setAttribute('aria-pressed', String(!solo));
    $('solo').setAttribute('aria-pressed', String(solo));
    requestAnimationFrame(resize);
  }
  $('compare').onclick = () => layout(false);
  $('solo').onclick = () => layout(true);
  function expanded() {
    $('expand').textContent = document.fullscreenElement || $('study').classList.contains('expanded') ? 'Exit full screen' : 'Full screen';
    requestAnimationFrame(resize);
  }
  document.addEventListener('fullscreenchange', expanded);
  $('expand').onclick = async () => {
    const study = $('study');
    if (document.fullscreenElement) { await document.exitFullscreen(); return; }
    if (!study.classList.contains('expanded') && document.fullscreenEnabled) {
      try { await study.requestFullscreen(); return; } catch { /* Embedded webview fallback */ }
    }
    study.classList.toggle('expanded'); expanded();
  };
  function scale(factor) {
    if (preset === 'match') preset = null;
    zoom = T.MathUtils.clamp(zoom*factor, .3, 1.9); draw();
  }
  // Snapshot: the camera frame and the 3D view side by side, both 540 px high. The WebGL view is drawn
  // again just before it is copied, because its buffer is not kept between frames. Playback stops first,
  // so the file name matches the picture.
  $('snapshot').onclick = () => {
    pause();
    const frame = data.frames[index];
    const parts = [$('source'), canvas].map(c => [c, Math.round(c.width*H/c.height)]);
    const out = document.createElement('canvas');
    out.width = parts.reduce((s, [, w]) => s+w, 0); out.height = H;
    const g = out.getContext('2d');
    g.imageSmoothingQuality = 'high';
    render();
    let x = 0;
    for (const [c, w] of parts) { g.drawImage(c, x, 0, w, H); x += w; }
    out.toBlob(blob => {
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob); link.download = 'courtvision3d-frame-'+frame+'.png'; link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, 'image/png');
  };
  $('closer').onclick = () => scale(.85);
  $('farther').onclick = () => scale(1/.85);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && $('study').classList.contains('expanded')) $('expand').click();
  });
  $('source').onclick = e => {
    if (view === 'focus') return;
    const r = e.target.getBoundingClientRect(), s = Math.min(r.width/W, r.height/H);
    const x = (e.clientX-r.left-(r.width-W*s)/2)/s, y = (e.clientY-r.top-(r.height-H*s)/2)/s;
    let best = null;
    for (const p of players.filter(visible)) {
      const d = Math.min(...framePoints(p, index).slice(0, 16).map(([u, v]) => Math.hypot(u-x, v-y)));
      if (d < 28 && (!best || d < best[0])) best = [d, p.identity];
    }
    if (best) choose(best[1]);
  };
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); drag = e; };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onpointermove = e => {
    if (!drag) return;
    rotate((drag.clientX-e.clientX)*.01, (e.clientY-drag.clientY)*.008); drag = e;
  };
  canvas.onwheel = e => { e.preventDefault(); scale(Math.exp(e.deltaY*.001)); };
  canvas.onkeydown = e => {
    if (['+', '=', '-'].includes(e.key)) { e.preventDefault(); scale(e.key === '-' ? 1/.85 : .85); return; }
    const v = {ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, .09], ArrowDown: [0, -.09]}[e.key];
    if (v) { e.preventDefault(); rotate(...v); }
  };
  $('study').hidden = false; $('loading').hidden = true;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    camera.aspect = w/h; renderer.setSize(w, h, false); draw();
  }
  new ResizeObserver(resize).observe(canvas);
  setView(params.get('view') === 'focus' ? 'focus' : 'team');
  resize();
  // Read-only test hook: Camera view projection of one player in 960x540 pixel-centre coordinates.
  window.__replay = {
    project(id, i) {
      const keep = [index, preset]; index = i; preset = 'match'; draw();
      const p = players.find(q => q.identity === id);
      const out = p.joints.map(j => { const v = j.position.clone();
        if (j === p.joints[12] || j === p.joints[13] || j === p.joints[14] || j === p.joints[15]) v.z = p.frames[i].xyz[p.joints.indexOf(j)][2];
        v.project(camera); return [(v.x+1)/2*W-.5, (1-v.y)/2*H-.5]; });
      [index, preset] = keep; draw(); return out;
    },
    overlay: (id, i) => framePoints(players.find(q => q.identity === id), i),
    cameraMark() {
      const p = mark.pyramid.geometry.attributes.position.array, l = mark.lens.geometry.attributes.position.array;
      const apex = [p[0], p[1], p[2]], mid = [0, 1, 2].map(k => (l[k]+l[6+k])/2);
      const v = mid.map((m, k) => m-apex[k]), n = Math.hypot(...v);
      const t = mark.trail.geometry.attributes.position.array;
      return {visible: mark.group.visible, frame: data.frames[index], apex, forward: v.map(x => x/n),
        trail: Array.from({length: t.length/3}, (_, i) => [t[3*i], t[3*i+1], t[3*i+2]])};
    },
    court() {
      const all = name => scene.children.filter(o => o.name === name).map(o => o.position.toArray());
      const d = camera.getWorldDirection(new T.Vector3()), t = -camera.position.z/d.z;
      return {length: scene.children.find(o => o.name === 'floor').geometry.parameters.width-2, floor: all('floor')[0],
        baskets: all('basket').map(p => p[0]), aim: camera.position.clone().addScaledVector(d, t).toArray()};
    },
    // Sides of the hall left out of the view, and players with a drawn part of the hall in front of them.
    hall() {
      const parts = hall.children.filter(o => o.visible), ray = new T.Raycaster();
      const blocked = players.filter(visible).filter(p => {
        return p.joints.some(j => {
          const to = j.getWorldPosition(new T.Vector3()).sub(camera.position);
          ray.set(camera.position, to.clone().normalize()); ray.far = to.length();
          return ray.intersectObjects(parts, true).length > 0;
        });
      }).map(p => p.identity);
      return {blocked, open: hall.children.filter(o => !o.visible).map(o => o.name)};
    },
    state: () => ({index, selected, preset, show, view, frame: data.frames[index], crop})
  };
}
start().catch(e => { console.error(e); $('loading').hidden = false; $('loading').textContent = 'Cannot display this replay. Check WebGL and the local frame and motion files.'; });
