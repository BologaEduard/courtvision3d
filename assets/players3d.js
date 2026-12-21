import { updateNavigation } from './navigation.js';
// Read-only 3D players viewer (S4.2.11). Small canvas renderer, no external library.
const $ = id => document.getElementById(id);
const scene = $('p3-scene'), sctx = scene.getContext('2d');
const imgCanvas = $('p3-image'), ictx = imgCanvas.getContext('2d');
const BG = [37, 59, 73], PLAYER = '#b3581d', SELECTED = '#f2e4c8', LINE = 'rgba(255,255,255,0.92)';
let state = null, frame = null, cloud = null, image = null, selected = 0, view = 'camera', showCloud = true, showLines = true, fault = false;
let orbit = { yaw: Math.PI + 0.28, pitch: 0.76, lift: 0.1, dist: 34, target: [14, 7.5, 0] };
const clouds = new Map(), images = new Map();
let token = 0, raf = 0;
let review = null, reasons = [], wrongDraft = false, marking = false, saving = false;
const WRONG = '#e2574c', MISSED = '#9fc3e6';
// Canvas chrome follows the page theme; data colours (players, verdicts, missed rings) do not.
const tone = { stage: '#253b49', chrome: '#9fc3e6', ink: '#ffffff' };
function readTheme() {
  const css = getComputedStyle(document.documentElement);
  const norm = (name, fallback) => {
    sctx.fillStyle = fallback; sctx.fillStyle = css.getPropertyValue(name).trim() || fallback;
    return /^#[0-9a-f]{6}$/i.test(sctx.fillStyle) ? sctx.fillStyle : fallback;
  };
  const bg = norm('--scene-bg', '#253b49');
  [1, 3, 5].forEach((k, i) => { BG[i] = parseInt(bg.slice(k, k + 2), 16); });
  tone.stage = norm('--stage', '#253b49');
  tone.chrome = norm('--muted', '#9fc3e6');
  tone.ink = norm('--ink', '#ffffff');
}
readTheme();
addEventListener('cv3d-theme', () => { readTheme(); requestDraw(); drawImage(); });
const verdictOf = idx => review ? (review.record.players.find(q => q.index === idx) || {}).verdict : 'unreviewed';

async function request(url, kind = 'json', options = {}) {
  let response;
  try { response = await fetch(url, { cache: 'no-store', ...options }); }
  catch { throw new Error('The local server is unavailable. Start it in the terminal, then reload.'); }
  if (!response.ok) {
    let text = 'The 3D scene could not be loaded. Check the derived files, then reload.';
    try { const body = await response.json(); if (typeof body.detail === 'string') text = body.detail; } catch { /* English fallback */ }
    throw new Error(text);
  }
  return kind === 'json' ? response.json() : response.arrayBuffer();
}
function fail(error) {
  fault = true; $('p3-error-text').textContent = error.message; $('p3-error').hidden = false;
  $('p3-status').textContent = 'The 3D scene is not shown. Reload before continuing.'; controls();
}
function controls() {
  const off = fault || !frame;
  document.querySelectorAll('[data-view], #p3-cloud, #p3-lines, #p3-heights, #p3-frames button').forEach(b => { b.disabled = off; });
  $('p3-workspace').setAttribute('aria-busy', String(!frame && !fault));
}

function loadCloud(f) {
  if (clouds.has(f.frame_id)) return clouds.get(f.frame_id);
  const p = request(`/api/players3d/points?frame_id=${f.frame_id}`, 'binary').then(buf => {
    const n = f.points.count;
    if (buf.byteLength !== n * 10) throw new Error(`The depth points of frame ${f.frame_id} are incomplete. Rebuild the derived scene files.`);
    return { n, xyz: new Int16Array(buf, 0, n * 3), rgb: new Uint8Array(buf, n * 6, n * 3), owner: new Uint8Array(buf, n * 9, n) };
  });
  clouds.set(f.frame_id, p); p.catch(() => clouds.delete(f.frame_id)); return p;
}
function loadImage(fid) {
  if (images.has(fid)) return images.get(fid);
  const img = new Image();
  const p = new Promise((resolve, reject) => { img.onload = () => resolve(img); img.onerror = () => reject(new Error(`Frame ${fid} could not be loaded. Restore the prepared source files.`)); });
  img.src = `/api/players3d/frame?frame_id=${fid}`; images.set(fid, p); p.catch(() => images.delete(fid)); return p;
}

// ---------- camera models ----------
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; }

function projector(w, h) {
  if (view === 'camera') {
    const c = frame.camera, R = c.R_cam_to_court;   // court = R * cam + C  ->  cam = R^T (p - C)
    const s = Math.min(w / 960, h / 540), ox = (w - 960 * s) / 2, oy = (h - 540 * s) / 2;
    const ax = [R[0][0], R[1][0], R[2][0]], ay = [R[0][1], R[1][1], R[2][1]], az = [R[0][2], R[1][2], R[2][2]];
    return { eye: c.centre_m, project(p) {
      const d = sub(p, c.centre_m), z = dot(d, az);
      if (z < 0.2) return null;
      return [ox + s * (c.fx * dot(d, ax) / z + c.cx - c.pixel_centre_offset), oy + s * (c.fy * dot(d, ay) / z + c.cy - c.pixel_centre_offset), z];
    }, unit: s * c.fx };
  }
  if (view === 'top') {
    const scale = Math.min(w / 31, h / 18);
    return { unit: scale * 30, project: ([x,y,z]) => [w/2 + (14-x)*scale, h/2 + (y-7.5)*scale, 30-z] };
  }
  if (view === 'overview') orbit.dist = Math.max(26, 6 + 37 * h/w);
  const { yaw, pitch, dist, target } = orbit;
  const eye = [target[0] + dist * Math.cos(pitch) * Math.cos(yaw - Math.PI / 2), target[1] + dist * Math.cos(pitch) * Math.sin(yaw - Math.PI / 2), target[2] + dist * Math.sin(pitch)];
  const fwd = norm(sub(target, eye));
  let right = cross(fwd, [0, 0, 1]); right = Math.hypot(...right) < 1e-6 ? [1, 0, 0] : norm(right);
  const up = cross(right, fwd), f = 0.5 * h / Math.tan(0.42);
  return { eye, project(p) {
    const d = sub(p, eye), z = dot(d, fwd);
    if (z < 0.2) return null;
    return [w / 2 + f * dot(d, right) / z, h * (0.5 - (orbit.lift || 0)) - f * dot(d, up) / z, z];
  }, unit: f };
}

// ---------- scene drawing ----------
function size(canvas) {
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return [w, h, dpr];
}
function drawScene() {
  raf = 0;
  const [w, h, dpr] = size(scene);
  if (!frame) return;
  const P = projector(w, h);
  const img = sctx.createImageData(w, h), px = img.data;
  for (let i = 0; i < px.length; i += 4) { px[i] = BG[0]; px[i + 1] = BG[1]; px[i + 2] = BG[2]; px[i + 3] = 255; }
  if (showCloud && cloud) {
    const depth = new Float32Array(w * h).fill(Infinity), cam = frame.camera, R = cam.R_cam_to_court, C = cam.centre_m;
    const spacing = state.point_cloud.stride_px / cam.fx, cap = Math.round(9 * dpr);
    const { n, xyz, rgb, owner } = cloud;
    for (let i = 0; i < n; i++) {
      const pw = [xyz[3 * i] / 100, xyz[3 * i + 1] / 100, xyz[3 * i + 2] / 100];
      // Keep stands and walls in the source camera, isolate the playing area in orbit.
      if (view !== 'camera' && !owner[i] && (pw[0]<0 || pw[0]>28 || pw[1]<0 || pw[1]>15 || Math.abs(pw[2])>0.3)) continue;
      const q = P.project(pw);
      if (!q) continue;
      // splat covers the sampling gap: neighbour distance in metres (stride at the source camera depth) seen from this view
      // oblique floor: row spacing on the surface grows with 1 / sin(grazing angle) of the source camera
      const dv = sub(pw, C), range = Math.hypot(...dv), grazing = Math.max(0.3, Math.abs(dv[2]) / range);
      const gap = spacing * range / grazing * P.unit / q[2];
      const r = Math.max(1, Math.min(cap, Math.ceil(0.55 * gap)));
      const x0 = Math.round(q[0]), y0 = Math.round(q[1]);
      if (x0 < -r || y0 < -r || x0 >= w + r || y0 >= h + r) continue;
      const own = owner[i], hi = own && own === selected;
      const cr = hi ? 242 : rgb[3 * i], cg = hi ? 228 : rgb[3 * i + 1], cb = hi ? 200 : rgb[3 * i + 2];
      for (let y = Math.max(0, y0 - r + 1); y <= Math.min(h - 1, y0 + r - 1); y++) {
        for (let x = Math.max(0, x0 - r + 1); x <= Math.min(w - 1, x0 + r - 1); x++) {
          const k = y * w + x;
          if (q[2] < depth[k]) { depth[k] = q[2]; const o = 4 * k; px[o] = cr; px[o + 1] = cg; px[o + 2] = cb; }
        }
      }
    }
  }
  sctx.putImageData(img, 0, 0);
  const seg = (a, b, color, width) => {
    const pa = P.project(a), pb = P.project(b);
    if (!pa || !pb) return;
    sctx.beginPath(); sctx.moveTo(pa[0], pa[1]); sctx.lineTo(pb[0], pb[1]); sctx.strokeStyle = color; sctx.lineWidth = width; sctx.stroke();
  };
  if (view !== 'camera' && (showLines || showCloud)) drawFloor(P, dpr);
  if (showLines) {
    // Without depth points the camera view shows bare background, so lines take the theme ink there.
    const lineColour = view === 'camera' && !showCloud ? tone.ink : LINE;
    for (const [a, b] of state.court.lines_m) {
      for (let t = 0; t < 12; t++) {
        const u = t / 12, v = (t + 1) / 12;
        seg([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, 0], [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, 0], lineColour, 1.4 * dpr);
      }
    }
  }
  if (view === 'orbit') drawCameraMarker(P, dpr, seg);
  const order = frame.players.map(p => ({ p, q: P.project([...p.position_m, 0]) })).filter(o => o.q).sort((a, b) => b.q[2] - a.q[2]);
  sctx.font = `600 ${Math.round(12 * dpr)}px "Source Sans 3", sans-serif`;
  for (const p of frame.players) p._hit = p._label = null;
  for (const { p } of order) drawPlayer(P, p, dpr);
  drawLabels(sctx, order.map(({p}) => p), dpr, false);
  drawMissed3D(P, dpr);
}
function missedFloor(uv) {
  const c = frame.camera, R = c.R_cam_to_court, d0 = [(uv[0] + 0.5 - c.cx) / c.fx, (uv[1] + 0.5 - c.cy) / c.fy, 1];
  const d = [0, 1, 2].map(i => R[i][0] * d0[0] + R[i][1] * d0[1] + R[i][2] * d0[2]);
  if (d[2] >= 0) return null;
  const lam = -c.centre_m[2] / d[2];
  return [c.centre_m[0] + lam * d[0], c.centre_m[1] + lam * d[1]];
}
function drawMissed3D(P, dpr) {
  if (!review) return;
  review.record.missed.forEach((m, i) => {
    const xy = missedFloor(m.foot_uv_px); if (!xy) return;
    const ring = [];
    for (let a = 0; a < 24; a++) { const q = P.project([xy[0] + 0.4 * Math.cos(a / 24 * 2 * Math.PI), xy[1] + 0.4 * Math.sin(a / 24 * 2 * Math.PI), 0]); if (q) ring.push(q); }
    if (ring.length < 3) return;
    sctx.setLineDash([5 * dpr, 4 * dpr]); sctx.beginPath(); ring.forEach((q, k) => k ? sctx.lineTo(q[0], q[1]) : sctx.moveTo(q[0], q[1])); sctx.closePath();
    sctx.strokeStyle = MISSED; sctx.lineWidth = 2 * dpr; sctx.stroke(); sctx.setLineDash([]);
    const c = P.project([xy[0], xy[1], 0]); if (c) { const t = `Missed ${i + 1}`, tw = sctx.measureText(t).width + 8 * dpr; sctx.fillStyle = '#172b39'; sctx.fillRect(c[0] + 8 * dpr, c[1] - 19 * dpr, tw, 17 * dpr); sctx.fillStyle = MISSED; sctx.fillText(t, c[0] + 12 * dpr, c[1] - 6 * dpr); }
  });
}
function drawCameraMarker(P, dpr, seg) {
  const c = frame.camera, R = c.R_cam_to_court, C = c.centre_m, d = 1.6;
  const corner = (u, v) => { const x = (u - c.cx) / c.fx * d, y = (v - c.cy) / c.fy * d; return [0, 1, 2].map(i => C[i] + R[i][0] * x + R[i][1] * y + R[i][2] * d); };
  const k = [corner(0, 0), corner(960, 0), corner(960, 540), corner(0, 540)];
  for (let i = 0; i < 4; i++) { seg(C, k[i], tone.chrome, 1.2 * dpr); seg(k[i], k[(i + 1) % 4], tone.chrome, 1.2 * dpr); }
}
function drawFloor(P, dpr) {
  const shape = points => {
    const path = new Path2D();
    for (const [x,y] of points) {
      const q = P.project([x,y,0]);
      if (!q) return null;
      path.lineTo(q[0],q[1]);
    }
    path.closePath();
    return path;
  };
  const rect = (x,y,w,h) => shape([[x,y],[x+w,y],[x+w,y+h],[x,y+h]]);
  const floor = rect(0,0,28,15);
  if (!floor) return;
  sctx.save();
  sctx.clip(floor);
  const tint = sctx.createLinearGradient(0,0,0,sctx.canvas.height);
  tint.addColorStop(0,showCloud ? '#54869dc9' : '#688fa1');
  tint.addColorStop(1,showCloud ? '#28526ac9' : '#376179');
  sctx.fillStyle = tint;
  sctx.fill(floor);
  if (showLines) {
    const key = state.court.lines_m[5][1][0];
    sctx.fillStyle = 'rgba(20,51,70,.46)';
    for (const x of [0,28-key]) sctx.fill(rect(x,5.05,key,4.9));
    sctx.strokeStyle = '#d4e4ea';
    sctx.lineWidth = dpr;
    for (const cx of [key,14,28-key]) {
      const circle = shape(Array.from({length:80},(_,i) => {
        const a = i*Math.PI/40;
        return [cx+1.8*Math.cos(a),7.5+1.8*Math.sin(a)];
      }));
      sctx.stroke(circle);
    }
  }
  sctx.restore();
}

function drawPlayer(P, p, dpr) {
  const [x,y] = p.position_m, foot = P.project([x,y,0]), head = P.project([x,y,p.height_m]);
  if (!foot || !head) return;
  p._hit = [foot,head];
  const on = p.index === selected, bad = verdictOf(p.index) === 'wrong';
  const color = bad ? WRONG : on ? '#ffcc75' : '#f3a761';
  const ctx = sctx;
  ctx.save();
  ctx.translate(foot[0],foot[1]);
  const dx = head[0]-foot[0], dy = head[1]-foot[1], height = Math.hypot(dx,dy);
  const radius = Math.max(4*dpr,Math.min(24*dpr,P.unit*.39/foot[2]));
  ctx.beginPath();
  ctx.ellipse(0,0,radius,radius*(view==='top'?1:.45),0,0,2*Math.PI);
  ctx.fillStyle = view==='top' ? color : '#102938aa'; ctx.fill();
  ctx.strokeStyle = on ? '#fff' : color; ctx.lineWidth = (on?2.5:1.4)*dpr; ctx.stroke();
  if (height > 6*dpr) {
    ctx.rotate(Math.atan2(dx,-dy));
    // Neutral height glyph anchored at the measured foot, not a pose estimate.
    const u = Math.min(height*.14,radius*.68);
    const torso = new Path2D();
    // Normalised silhouette, with a fixed stance and no inferred joint positions.
    const outline = [[-.42,.17],[-1,.23],[-1.28,.49],[-.98,.5],[-.71,.32],
      [-.63,.48],[-.8,.61],[-.64,1],[-.28,1],[0,.61],[.28,1],[.64,1],
      [.8,.61],[.63,.48],[.71,.32],[.98,.5],[1.28,.49],[1,.23],[.42,.17]];
    for (const [a,b] of outline) torso.lineTo(a*u,(b-1)*height);
    torso.closePath();
    torso.moveTo(.54*u,-height+.075*height);
    torso.ellipse(0,-height+.075*height,.54*u,.075*height,0,0,2*Math.PI);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#142e3f'; ctx.lineWidth = 2*dpr; ctx.stroke(torso);
    const shade = ctx.createLinearGradient(-u,0,u,0);
    shade.addColorStop(0,on?'#fff6d8':'#ffe0bf'); shade.addColorStop(.42,color);
    shade.addColorStop(1,bad?'#982426':'#a44b17');
    ctx.fillStyle = shade; ctx.fill(torso);
  }
  ctx.restore();
}

function drawLabels(ctx, players, dpr, photo) {
  const w = ctx.canvas.width, h = ctx.canvas.height, occupied = [];
  const anchors = players.map(p => photo ? p._photoAnchor : p._hit?.[1]).filter(Boolean);
  ctx.save();
  ctx.font = '650 '+Math.round(13*dpr)+'px "Source Sans 3", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const key = photo ? '_photoLabel' : '_label';
  for (const p of players.sort((a,b)=>Number(b.index===selected)-Number(a.index===selected))) {
    p[key] = null;
    const anchor = photo ? p._photoAnchor : p._hit?.[1];
    if (!anchor) continue;
    const [ax,ay] = anchor, on = p.index===selected, bad = verdictOf(p.index)==='wrong';
    const foot = photo ? anchor : p._hit[0];
    if (Math.max(ax,foot[0])<0 || Math.max(ay,foot[1])<0 || Math.min(ax,foot[0])>w || Math.min(ay,foot[1])>h) continue;
    const x = Math.max(0,Math.min(w,ax)), y = Math.max(0,Math.min(h,ay));
    const text = '#'+p.index + (on || (showHeights) ? '  '+p.height_m.toFixed(2)+' m' : '');
    const tw = ctx.measureText(text).width+12*dpr, th = 20*dpr;
    let box;
    for (let row=0; row<20 && !box; row++) {
      const level = row%10;
      for (const shift of [0,-1,1,-2,2]) {
        const left = Math.max(2*dpr,Math.min(w-tw-2*dpr,x-tw/2+shift*(tw+4*dpr)));
        const top = level%2 ? y+6*dpr+(level-1)/2*(th+3*dpr) : y-th-5*dpr-level/2*(th+3*dpr);
        if (row<10 && anchors.some(([u,v])=>u>left-4*dpr && u<left+tw+4*dpr && v>top-4*dpr && v<top+th+4*dpr)) continue;
        if (top<0 || top+th>h || occupied.some(([l,t,r,b])=>left<r+2*dpr && left+tw>l-2*dpr && top<b+2*dpr && top+th>t-2*dpr)) continue;
        box = [left,top,left+tw,top+th]; break;
      }
    }
    if (!box) continue;
    p[key] = box; occupied.push(box);
    const [l,t,r,b] = box;
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo((l+r)/2,y<t?t:b);
    ctx.strokeStyle='#172b39'; ctx.lineWidth=2*dpr; ctx.stroke();
    ctx.strokeStyle='#fff'; ctx.lineWidth=dpr; ctx.stroke();
    ctx.beginPath(); ctx.roundRect(l,t,tw,th,4*dpr);
    ctx.fillStyle=on?'#ffe2a9':bad?'#972f28':'#142d3e'; ctx.fill();
    ctx.strokeStyle=bad?'#ff857c':on?'#172b39':'#ffffff77'; ctx.stroke();
    ctx.fillStyle=on?'#142d3e':'#fff'; ctx.fillText(text,(l+r)/2,(t+b)/2);
  }
  ctx.restore();
}
let showHeights = false;
function labelHit(box,x,y) {
  return box && x>=box[0] && x<=box[2] && y>=box[1] && y<=box[3];
}
function requestDraw() { if (!raf) raf = requestAnimationFrame(drawScene); }

// ---------- camera image ----------
function drawImage() {
  const [w, h, dpr] = size(imgCanvas);
  ictx.fillStyle = tone.stage; ictx.fillRect(0, 0, w, h);
  if (!image || !frame) return;
  const s = Math.min(w / 960, h / 540), ox = (w - 960 * s) / 2, oy = (h - 540 * s) / 2;
  ictx.drawImage(image, ox, oy, 960 * s, 540 * s);
  ictx.font = `600 ${Math.round(12 * dpr)}px "Source Sans 3", sans-serif`;
  for (const p of frame.players) {
    const on = p.index === selected;
    p._path = new Path2D();
    for (const poly of p.contours_uv) { poly.forEach(([u, v], i) => i ? p._path.lineTo(ox + (u + 0.5) * s, oy + (v + 0.5) * s) : p._path.moveTo(ox + (u + 0.5) * s, oy + (v + 0.5) * s)); p._path.closePath(); }
    if (on) { ictx.fillStyle = 'rgba(242,228,200,0.35)'; ictx.fill(p._path); }
    ictx.strokeStyle = 'rgba(23,43,57,0.8)'; ictx.lineWidth = 3.5 * dpr; ictx.stroke(p._path);
    const bad = verdictOf(p.index) === 'wrong';
    if (bad) ictx.setLineDash([5 * dpr, 3 * dpr]);
    ictx.strokeStyle = on ? SELECTED : bad ? WRONG : PLAYER; ictx.lineWidth = 1.8 * dpr; ictx.stroke(p._path); ictx.setLineDash([]);
    p._photoAnchor = [ox+(p.top_uv[0]+.5)*s,oy+(p.top_uv[1]+.5)*s];
  }
  drawLabels(ictx,[...frame.players],dpr,true);
  if (review) review.record.missed.forEach((m, i) => {
    const x = ox + (m.foot_uv_px[0] + 0.5) * s, y = oy + (m.foot_uv_px[1] + 0.5) * s, r = 7 * dpr;
    ictx.beginPath(); ictx.arc(x, y, r, 0, 2 * Math.PI); ictx.moveTo(x - r * 1.6, y); ictx.lineTo(x + r * 1.6, y); ictx.moveTo(x, y - r * 1.6); ictx.lineTo(x, y + r * 1.6);
    ictx.strokeStyle = 'rgba(23,43,57,0.85)'; ictx.lineWidth = 4 * dpr; ictx.stroke(); ictx.strokeStyle = MISSED; ictx.lineWidth = 2 * dpr; ictx.stroke();
    const t = `Missed ${i + 1}`, tw = ictx.measureText(t).width + 8 * dpr;
    ictx.fillStyle = '#172b39'; ictx.fillRect(x + r + 4 * dpr, y - 9 * dpr, tw, 17 * dpr); ictx.fillStyle = MISSED; ictx.fillText(t, x + r + 8 * dpr, y + 4 * dpr);
  });
  imgGeom = { s, ox, oy, dpr };
}
let imgGeom = null;

// ---------- panel ----------
function rows() {
  const body = $('p3-rows'); body.replaceChildren();
  frame.players.forEach(p => {
    const tr = document.createElement('tr');
    tr.tabIndex = 0; tr.dataset.index = p.index; tr.setAttribute('aria-selected', String(p.index === selected));
    const cells = [`Player ${p.index}`, `${p.height_m.toFixed(2)} m`, `${p.position_m[0].toFixed(1)}, ${p.position_m[1].toFixed(1)} m`];
    cells.forEach((t, i) => { const td = document.createElement(i ? 'td' : 'th'); if (!i) td.scope = 'row'; td.textContent = t; tr.append(td); });
    const v = verdictOf(p.index) || 'unreviewed', vc = document.createElement('td');
    vc.className = `p3-verdict-${v}`; vc.textContent = { correct: 'Correct', wrong: 'Wrong', unreviewed: 'Not reviewed' }[v]; tr.append(vc);
    if (p.height_m < 1.5) tr.classList.add('short');
    tr.addEventListener('click', () => select(p.index === selected ? 0 : p.index));
    tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(p.index === selected ? 0 : p.index); } });
    body.append(tr);
  });
}
function select(index) {
  selected = index;
  document.querySelectorAll('#p3-rows tr').forEach(tr => tr.setAttribute('aria-selected', String(Number(tr.dataset.index) === selected)));
  const p = frame.players.find(q => q.index === selected);
  $('p3-status').textContent = p ? `Player ${p.index}: ${p.height_m.toFixed(2)} m tall, standing at x ${p.position_m[0].toFixed(1)} m, y ${p.position_m[1].toFixed(1)} m. Detector score ${p.score.toFixed(2)}.` : `${frame.players.length} players found on the court.`;
  wrongDraft = false; renderReview();
  requestDraw(); drawImage();
}
function setView(v) {
  view = v;
  if (v === 'overview') orbit = { yaw: Math.PI + 0.28, pitch: 0.76, lift: 0.1, dist: 34, target: [14, 7.5, 0] };
  if (v === 'top') orbit = { yaw: Math.PI, pitch: 1.55, dist: Math.max(20, 34.7 * scene.clientHeight / scene.clientWidth), target: [14, 7.5, 0] };
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
  requestDraw();
}
async function show(fid) {
  const f = state.frames.find(x => x.frame_id === fid) || state.frames[0];
  const my = ++token;
  frame = f; selected = 0; cloud = null; image = null;
  document.querySelectorAll('#p3-frames button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.frame) === f.frame_id)));
  $('p3-frame-label').textContent = f.frame_id;
  $('p3-count').textContent = `${f.players.length} players`;
  const url = new URL(location.href); url.searchParams.set('frame_id', f.frame_id); history.replaceState(null, '', url);
  updateNavigation(f.frame_id);
  rows(); select(0); controls();
  $('p3-details').textContent = '';
  try {
    review = null; renderReview();
    const [c, img, rv] = await Promise.all([loadCloud(f), loadImage(f.frame_id), request(`/api/players3d/review?frame_id=${f.frame_id}`)]);
    if (my !== token) return;
    cloud = c; image = img; applyReview(rv); requestDraw(); drawImage();
  } catch (e) { if (my === token) fail(e); }
}

// ---------- interaction ----------
let drag = null;
scene.addEventListener('pointerdown', e => {
  drag = { x: e.clientX, y: e.clientY, moved: false, pan: e.shiftKey || e.button === 2 };
  scene.setPointerCapture(e.pointerId); scene.classList.add('dragging');
});
scene.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 3) return;
  if (!drag.moved) toCustom();
  drag.moved = true; drag.x = e.clientX; drag.y = e.clientY;
  if (drag.pan) {
    const k = orbit.dist / 600, c = Math.cos(orbit.yaw), s = Math.sin(orbit.yaw);
    orbit.target = [orbit.target[0] - (dx * c - dy * s) * k, orbit.target[1] - (dx * s + dy * c) * k, 0];
  } else {
    orbit.yaw -= dx * 0.006; orbit.pitch = Math.max(0.05, Math.min(1.55, orbit.pitch + dy * 0.005));
  }
  requestDraw();
});
scene.addEventListener('pointerup', e => {
  scene.classList.remove('dragging');
  if (drag && !drag.moved) pickScene(e);
  drag = null;
});
scene.addEventListener('contextmenu', e => e.preventDefault());
scene.addEventListener('wheel', e => {
  e.preventDefault();
  toCustom();
  orbit.dist = Math.max(4, Math.min(90, orbit.dist * Math.exp(e.deltaY * 0.001))); requestDraw();
}, { passive: false });
scene.addEventListener('keydown', e => {
  const step = { ArrowLeft: [0.08, 0], ArrowRight: [-0.08, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key];
  if (step) { e.preventDefault(); toCustom(); orbit.yaw += step[0]; orbit.pitch = Math.max(0.05, Math.min(1.55, orbit.pitch + step[1])); requestDraw(); }
  if (e.key === '+' || e.key === '-') { toCustom(); orbit.dist *= e.key === '+' ? 0.9 : 1.1; requestDraw(); }
});
function toCustom() {
  if (view === 'camera') return orbitFromCamera();
  view = 'orbit';
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', 'false'));
}
function orbitFromCamera() {
  const C = frame.camera.centre_m, t = [14, 7.5, 0], d = sub(C, t), dist = Math.hypot(...d);
  orbit = { yaw: Math.atan2(d[1], d[0]) + Math.PI / 2, pitch: Math.asin(d[2] / dist), dist, target: t };
  view = 'orbit';
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', 'false'));
}
function pickScene(e) {
  const r = scene.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, x = (e.clientX - r.left) * dpr, y = (e.clientY - r.top) * dpr;
  const label = frame.players.find(p=>labelHit(p._label,x,y));
  if (label) return select(label.index===selected?0:label.index);
  let best = 0, bestD = 16 * dpr;
  for (const p of frame.players) {
    if (!p._hit) continue;
    const [a, b] = p._hit, vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1)));
    const d = Math.hypot(x - a[0] - t * vx, y - a[1] - t * vy);
    if (d < bestD) { bestD = d; best = p.index; }
  }
  select(best === selected ? 0 : best);
}
imgCanvas.addEventListener('click', e => {
  const r = imgCanvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, x = (e.clientX - r.left) * dpr, y = (e.clientY - r.top) * dpr;
  if (marking && imgGeom) {
    const u = (x - imgGeom.ox) / imgGeom.s - 0.5, v = (y - imgGeom.oy) / imgGeom.s - 0.5;
    if (u < 0 || v < 0 || u > 960 || v > 540) { saveStatus('Click inside the camera frame to mark the feet.', true); return; }
    setMarking(false); act('add_missed', { uv: [u, v] }, 'Missed player marked.'); return;
  }
  const hit = frame && (frame.players.find(p=>labelHit(p._photoLabel,x,y)) || frame.players.find(p => p._path && ictx.isPointInPath(p._path, x, y)));
  select(hit ? (hit.index === selected ? 0 : hit.index) : 0);
});
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
$('p3-heights').addEventListener('click', () => {
  showHeights = !showHeights;
  $('p3-heights').setAttribute('aria-checked',String(showHeights));
  requestDraw(); drawImage();
});
$('p3-cloud').addEventListener('click', () => { showCloud = !showCloud; $('p3-cloud').setAttribute('aria-checked', String(showCloud)); requestDraw(); });
$('p3-lines').addEventListener('click', () => { showLines = !showLines; $('p3-lines').setAttribute('aria-checked', String(showLines)); requestDraw(); });
$('p3-reload').addEventListener('click', () => location.reload());
new ResizeObserver(() => { requestDraw(); drawImage(); }).observe(scene);
new ResizeObserver(() => drawImage()).observe(imgCanvas);

// ---------- review (saved, versioned) ----------
function saveStatus(text, error = false) { const el = $('p3-save-status'); el.textContent = text; el.classList.toggle('error', error); }
function applyReview(rv) {
  review = rv; reasons = rv.reasons;
  for (const k of rv.keyframes) {
    const b = document.querySelector(`#p3-frames button[data-frame="${k.frame_id}"]`); if (!b) continue;
    const sm = k.summary, done = sm.status === 'complete_for_review';
    b.replaceChildren(document.createTextNode(String(k.frame_id)));
    if (done) { const sp = document.createElement('span'); sp.className = 'p3-done'; sp.textContent = '✓'; sp.setAttribute('aria-hidden', 'true'); b.append(sp); }
    b.setAttribute('aria-label', `Frame ${k.frame_id}, ${done ? 'review finished' : `${sm.reviewed} of ${sm.detected} players reviewed`}`);
  }
  const ex = `frame_id=${frame.frame_id}&document_id=${encodeURIComponent(rv.document_id)}`;
  $('p3-review-json').href = `/api/players3d/review/export/json?${ex}`; $('p3-review-csv').href = `/api/players3d/review/export/csv?${ex}`;
  $('p3-review-path').textContent = rv.record.revision ? `Saved in ${rv.save_directory}, revision ${rv.record.revision}.` : 'Nothing saved for this frame yet. Your first verdict creates the review.';
  document.querySelector('.p3-downloads').hidden = !rv.record.revision;
  rows(); renderReview(); requestDraw(); drawImage();
}
function renderReview() {
  const ready = !!review && !fault;
  const sm = review && review.summary;
  $('p3-review-progress').textContent = !review ? 'Loading your review…' :
    `${sm.reviewed} of ${sm.detected} players reviewed: ${sm.correct} correct, ${sm.wrong} wrong. ${sm.missed} missed ${sm.missed === 1 ? 'player' : 'players'} marked.${sm.status === 'complete_for_review' ? ' Review finished.' : ''}`;
  const p = ready && frame.players.find(q => q.index === selected);
  $('p3-review-player').hidden = !p; $('p3-review-empty').hidden = !!p;
  if (p) {
    const rec = review.record.players.find(q => q.index === p.index);
    const showWrong = rec.verdict === 'wrong' || wrongDraft;
    $('p3-review-question').textContent = `Is player ${p.index} (${p.height_m.toFixed(2)} m) detected correctly?`;
    document.querySelectorAll('[data-verdict]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.verdict === rec.verdict || (b.dataset.verdict === 'wrong' && wrongDraft))));
    $('p3-reasons').hidden = !showWrong;
    const list = $('p3-reason-list'); list.replaceChildren();
    for (const r of reasons) {
      const label = document.createElement('label'), box = document.createElement('input');
      box.type = 'checkbox'; box.value = r.id; box.checked = rec.reasons.includes(r.id); box.disabled = saving;
      box.addEventListener('change', onReason); label.append(box, document.createTextNode(r.label)); list.append(label);
    }
    if (document.activeElement !== $('p3-note')) $('p3-note').value = rec.note || '';
    $('p3-save-note').disabled = saving || rec.verdict === 'unreviewed';
    $('p3-clear').disabled = saving || (rec.verdict === 'unreviewed' && !wrongDraft);
    document.querySelectorAll('[data-verdict]').forEach(b => { b.disabled = saving; });
  }
  const ml = $('p3-missed-list'); ml.replaceChildren();
  if (review) review.record.missed.forEach((m, i) => {
    const li = document.createElement('li'), t = document.createElement('span'), del = document.createElement('button');
    t.textContent = `Missed ${i + 1}, feet at pixel ${Math.round(m.foot_uv_px[0])}, ${Math.round(m.foot_uv_px[1])}`;
    del.className = 'button subtle'; del.type = 'button'; del.textContent = 'Remove'; del.disabled = saving;
    del.setAttribute('aria-label', `Remove missed player ${i + 1}`);
    del.addEventListener('click', () => act('delete_missed', { missed_index: i }, `Missed player ${i + 1} removed.`)); li.append(t, del); ml.append(li);
  });
  $('p3-missed-mode').disabled = !ready || saving || (review && review.record.missed.length >= 30);
  $('p3-undo').disabled = !ready || saving || !review.can_undo;
  $('p3-finish').disabled = !ready || saving || sm.reviewed < sm.detected || sm.status === 'complete_for_review';
  $('p3-finish').textContent = sm && sm.status === 'complete_for_review' ? 'Review finished' : 'Finish review';
}
async function act(action, extra = {}, done = 'Saved.') {
  if (!review || saving) return;
  saving = true; renderReview(); saveStatus('Saving…');
  try {
    const rv = await request(`/api/players3d/review/action?frame_id=${frame.frame_id}`, 'json', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Annotation-Token': review.token },
      body: JSON.stringify({ action, document_id: review.document_id, expected_revision: review.record.revision, ...extra }) });
    saving = false; wrongDraft = false; applyReview(rv); saveStatus(`${done} Revision ${rv.record.revision}.`);
  } catch (e) { saving = false; renderReview(); saveStatus(e.message, true); }
}
function currentRecord() { return review.record.players.find(q => q.index === selected); }
function onReason() {
  const chosen = [...document.querySelectorAll('#p3-reason-list input:checked')].map(b => b.value);
  const note = $('p3-note').value.trim() || null;
  if (!chosen.length) { wrongDraft = true; act('clear', { index: selected }, 'No reason left, so the verdict was cleared.'); return; }
  act('verdict', { index: selected, verdict: 'wrong', reasons: chosen, note }, `Player ${selected} marked wrong.`);
}
document.querySelectorAll('[data-verdict]').forEach(b => b.addEventListener('click', () => {
  const rec = currentRecord(); if (!rec) return;
  if (b.dataset.verdict === 'correct') act('verdict', { index: selected, verdict: 'correct', note: $('p3-note').value.trim() || null }, `Player ${selected} marked correct.`);
  else if (rec.verdict !== 'wrong') { wrongDraft = true; renderReview(); saveStatus('Choose at least one reason to save this verdict.'); }
}));
$('p3-clear').addEventListener('click', () => { const rec = currentRecord(); if (rec.verdict === 'unreviewed') { wrongDraft = false; renderReview(); saveStatus(''); return; } act('clear', { index: selected }, `Verdict for player ${selected} cleared.`); });
$('p3-save-note').addEventListener('click', () => { const rec = currentRecord(); if (!rec || rec.verdict === 'unreviewed') return; act('verdict', { index: selected, verdict: rec.verdict, reasons: rec.reasons, note: $('p3-note').value.trim() || null }, 'Note saved.'); });
function setMarking(on) { marking = on; $('p3-missed-mode').setAttribute('aria-pressed', String(on)); imgCanvas.classList.toggle('marking', on); if (on) saveStatus('Click the feet of the missed player in the camera frame. Press Escape to cancel.'); }
$('p3-missed-mode').addEventListener('click', () => {
  setMarking(!marking);
  if (marking) imgCanvas.scrollIntoView({block:'center'});
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && marking) { setMarking(false); saveStatus('Marking cancelled.'); } });
$('p3-undo').addEventListener('click', () => act('undo', {}, 'Last change undone.'));
$('p3-finish').addEventListener('click', () => act('finish', {}, 'Review finished.'));

async function init() {
  try {
    state = await request('/api/players3d/state');
    const list = $('p3-frames');
    for (const f of state.frames) {
      const b = document.createElement('button'); b.className = 'button'; b.type = 'button'; b.dataset.frame = f.frame_id; b.textContent = f.frame_id;
      b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', () => show(f.frame_id)); list.append(b);
    }
    const v = state.basket_validation;
    $('p3-validation').textContent = `On two synthetic clips with known geometry, the same method missed the true height by ${v.atc_1.height_error_median_m.toFixed(2)} m and ${v.def_1.height_error_median_m.toFixed(2)} m (median), and the distance between two players by ${v.atc_1.pairwise_error_median_m.toFixed(2)} m and ${v.def_1.pairwise_error_median_m.toFixed(2)} m. The TDK frames have no ground truth, so their heights are checked only for plausibility.`;
    const want = Number(new URLSearchParams(location.search).get('frame_id'));
    await show(state.frames.some(f => f.frame_id === want) ? want : state.frames[state.frames.length - 1].frame_id);
  } catch (e) { fail(e); }
}
init();
