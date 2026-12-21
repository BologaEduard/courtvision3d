// Home dial: a procedural basketball on the centre circle. Turning the ball turns the stage labels.
import * as THREE from './vendor/three/three.module.js';

const QUARTER = Math.PI / 2;
const R_RING = 2.35, FLOOR = -1.13;

function environment(renderer) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 vP; void main(){ gl_FragColor = vec4(mix(vec3(.03,.028,.03), vec3(.16,.15,.14), smoothstep(-.5,.9,vP.y)), 1.); }',
  })));
  const box = (w, h, color, k, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
  };
  box(14, 10, '#fff6ea', 1.6, -7, 10, 7);   // large soft key, upper left
  box(3, 16, '#dfe8ff', 1.1, 13, 2, -4);    // cool rim
  box(18, 4, '#ffcf8a', .8, -2, -11, 4);    // warm floor bounce
  const pm = new THREE.PMREMGenerator(renderer);
  const texture = pm.fromScene(env, .03).texture;
  pm.dispose();
  return texture;
}

// Leather, pebbles and seams are computed per pixel on the unit sphere: two great circles
// and two curved seams bowing toward the centre, as on an eight-panel ball.
const HEAD = /* glsl */`
varying vec3 vObj;
uniform float uBump; uniform mat3 uNM; uniform float uSeamDepth;
vec3 cvH3(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float cvWorley(vec3 p){ vec3 i=floor(p), f=fract(p); float d=8.;
  for(int z=-1;z<=1;z++) for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){
    vec3 g=vec3(x,y,z); vec3 r=g+(cvH3(i+g)*.7+.15)-f; d=min(d,dot(r,r)); }
  return sqrt(d); }
float cvN(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  float a=cvH3(i).x, b=cvH3(i+vec3(1,0,0)).x, c=cvH3(i+vec3(0,1,0)).x, d=cvH3(i+vec3(1,1,0)).x;
  float e=cvH3(i+vec3(0,0,1)).x, g=cvH3(i+vec3(1,0,1)).x, k=cvH3(i+vec3(0,1,1)).x, l=cvH3(i+vec3(1,1,1)).x;
  return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y), mix(mix(e,g,f.x),mix(k,l,f.x),f.y), f.z); }
float cvCurve(vec3 p){ return abs(p.x) - (.64 - .27*p.z*p.z); }
float cvSeamInfo(vec3 p, out vec3 gd){
  vec2 e = vec2(.002, 0.);
  float c = cvCurve(p);
  vec3 g = vec3(cvCurve(p+e.xyy)-cvCurve(p-e.xyy), cvCurve(p+e.yxy)-cvCurve(p-e.yxy), cvCurve(p+e.yyx)-cvCurve(p-e.yyx))/(2.*e.x);
  g -= dot(g,p)*p;
  float gl = max(length(g), .2);
  float d = abs(p.x); gd = sign(p.x)*(vec3(1.,0.,0.) - p.x*p);
  if(abs(p.y) < d){ d = abs(p.y); gd = sign(p.y)*(vec3(0.,1.,0.) - p.y*p); }
  float dc = abs(c)/gl;
  if(dc < d){ d = dc; gd = sign(c)*g/gl; }
  gd = normalize(gd + 1e-6);
  return d; }
float cvSeamH(float d, float w){ float s = 1. - smoothstep(w*.6, w+.034, d); return -s*s; }
vec3 cvPerturb(vec3 sp, vec3 sn, vec2 dH, float fd){
  vec3 sx=normalize(dFdx(sp)), sy=normalize(dFdy(sp));
  vec3 r1=cross(sy,sn), r2=cross(sn,sx);
  float det=dot(sx,r1)*fd;
  vec3 g=sign(det)*(dH.x*r1+dH.y*r2);
  return normalize(abs(det)*sn-g); }
`;
const COLOR = /* glsl */`
vec3 cvP = normalize(vObj);
vec3 cvG; float cvD = cvSeamInfo(cvP, cvG);
float cvW = .019;
float cvAA = fwidth(cvD)*1.2;
float cvSeam = 1. - smoothstep(cvW-cvAA, cvW+cvAA, cvD);
float cvShoulder = 1. - smoothstep(cvW*.6, cvW+.034, cvD);
float cvWor = cvWorley(cvP*58.);
float cvDome = sqrt(clamp(1. - pow(cvWor/.52, 2.), 0., 1.));
float cvPebAmt = 1. - smoothstep(.35, .8, length(fwidth(cvP*58.)));
float cvH = cvDome*.5*cvPebAmt*(1.-cvShoulder*.7);
float cvSl = (cvSeamH(cvD+.0015, cvW) - cvSeamH(max(cvD-.0015, 0.), cvW)) / (cvD > .0015 ? .003 : cvD + .0015);
vec3 cvNo = normalize(cvP - cvSl*uSeamDepth*cvG);
float cvMott = cvN(cvP*3.1)*.55 + cvN(cvP*11.)*.3 + cvN(cvP*31.)*.15;
vec3 cvLeather = diffuseColor.rgb * (.86 + .24*cvMott);
cvLeather *= mix(.74, 1.06, cvDome*cvPebAmt + (1.-cvPebAmt)*.6);
cvLeather *= 1. - .22*cvShoulder;
diffuseColor.rgb = mix(cvLeather, vec3(.022,.018,.016), cvSeam);
`;

function makeBall() {
  const U = { uBump: { value: 1.15 }, uNM: { value: new THREE.Matrix3() }, uSeamDepth: { value: .012 } };
  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#c45a22'), roughness: .66, metalness: 0,
    clearcoat: .1, clearcoatRoughness: .45,
    sheen: .55, sheenRoughness: .45, sheenColor: new THREE.Color('#ffa36a'), specularIntensity: .6,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + COLOR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor - .12*cvDome*cvPebAmt, .78, cvSeam);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(uNM * cvNo);\nfloat cvNdv = abs(dot(normal, normalize(vViewPosition)));\nnormal = cvPerturb(-vViewPosition, normal, vec2(dFdx(cvH), dFdy(cvH))*uBump*smoothstep(.04, .35, cvNdv), faceDirection);')
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nclearcoatNormal = normal;');
  };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 192), material);
  const modelView = new THREE.Matrix4();
  mesh.onBeforeRender = (r, s, camera) => U.uNM.value.getNormalMatrix(modelView.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld));
  const group = new THREE.Group(), spin = new THREE.Group();
  group.add(spin); spin.add(mesh);
  return { group, spin };
}

function makeFloor() {
  const floor = new THREE.Group();
  floor.position.y = FLOOR;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uK: { value: .5 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vUv; uniform float uK; void main(){ float r=length(vUv-.5)*2.; gl_FragColor=vec4(0.,0.,0., exp(-r*r*5.)*uK + exp(-r*r*40.)*uK*.6); }',
  }));
  shadow.rotation.x = -Math.PI / 2;
  floor.add(shadow);
  const dialU = { uPsi: { value: 0 }, uGold: { value: new THREE.Color() }, uAlpha: { value: 1 }, uR: { value: R_RING } };
  // Centre circle as a dial: minor ticks every 6 degrees, a major tick per stage, the half-court line running out.
  const dial = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: dialU,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */`
      varying vec2 vP; uniform float uPsi; uniform vec3 uGold; uniform float uAlpha; uniform float uR;
      const float PI = 3.14159265;
      float line(float d, float w){ float aa = fwidth(d); return 1. - smoothstep(w-aa, w+aa, abs(d)); }
      void main(){
        vec2 xz = vec2(vP.x, -vP.y);
        float r = length(xz);
        float ang = atan(xz.y, xz.x);
        float local = ang + uPsi;
        float a = line(r - uR, .012);
        float minor = abs(fract(local / (PI/30.) + .5) - .5) * (PI/30.) * r;
        a = max(a, line(minor, .006) * step(uR-.09, r) * step(r, uR) * .55);
        float major = abs(fract(local / (PI/2.) + .5) - .5) * (PI/2.) * r;
        a = max(a, line(major, .016) * step(uR-.22, r) * step(r, uR+.02));
        a = max(a, line(r - uR*.56, .006) * .35);
        a = max(a, line(xz.y, .012) * step(uR, abs(xz.x)) * (1. - smoothstep(uR, uR + 1.9, abs(xz.x))) * .8);
        a *= .5 + .5*smoothstep(-.2, .9, cos(ang - PI/2.));
        gl_FragColor = vec4(uGold, a * uAlpha);
        #include <colorspace_fragment>
      }`,
  }));
  dial.rotation.x = -Math.PI / 2;
  dial.position.y = .001;
  floor.add(dial);
  return { floor, shadow, dialU };
}

/**
 * Builds the dial inside `box`. Returns null when WebGL is unavailable.
 * region(): the screen rectangle (relative to box) the dial should centre in.
 * onSettle(i): called whenever the stage in front changes.
 */
export function createDial({ box, canvas, tabs, region, onSettle }) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (error) {
    console.warn('WebGL unavailable, showing the stages as tabs.', error);
    return null;
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.environment = environment(renderer);
  const key = new THREE.DirectionalLight(0xfff2e2, 1.5);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 100);
  const CAM = new THREE.Vector3(0, 2.7, 9.2), LOOK = new THREE.Vector3(0, -.42, 0);
  camera.position.copy(CAM); camera.lookAt(LOOK);
  const ball = makeBall();
  scene.add(ball.group);
  const { floor, shadow, dialU } = makeFloor();
  scene.add(floor);
  const BASE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2)
    .premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), .5));

  // psi turns the ball and the ring together; a spring settles it on the nearest stage.
  let psi = 0, omega = 0, target = 0, dragging = false, last = null, lastT = 0, tiltX = 0, front = -1;
  const stopIndex = (p) => ((Math.round(-p / QUARTER) % 4) + 4) % 4;
  function select(i) {
    let d = ((i - stopIndex(target)) % 4 + 4) % 4; if (d === 3) d = -1;
    target = Math.round(target / QUARTER) * QUARTER - d * QUARTER;
    if (reduced.matches) psi = target;
  }
  function step(dir) {
    target = Math.round(target / QUARTER) * QUARTER - dir * QUARTER;
    if (reduced.matches) psi = target;
    return stopIndex(target);
  }

  // A short click on the ball (not a press, not a drag) makes it bounce a few times.
  let down = null, bounce = -1, bx = 0, by = 0, br = 0;
  canvas.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, t: e.timeStamp }; // event time, not handler time: a long frame must not look like a press
    dragging = true; last = [e.clientX, e.clientY]; lastT = performance.now(); omega = 0;
    canvas.setPointerCapture(e.pointerId); canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const now = performance.now(), dt = Math.max(8, now - lastT) / 1000;
    const dx = e.clientX - last[0], dy = e.clientY - last[1];
    psi += dx * .0075; omega = dx * .0075 / dt;
    tiltX = Math.max(-.35, Math.min(.35, tiltX + dy * .004));
    last = [e.clientX, e.clientY]; lastT = now;
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false; canvas.classList.remove('dragging');
    target = Math.round((psi + omega * .16) / QUARTER) * QUARTER;
    if (reduced.matches) psi = target;
  };
  canvas.addEventListener('pointerup', (e) => {
    if (down && !reduced.matches && e.timeStamp - down.t < 350 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) {
      const rect = canvas.getBoundingClientRect();
      if (Math.hypot(e.clientX - rect.left - bx, e.clientY - rect.top - by) < br) { bounce = 0; box.dataset.bouncing = ''; kick(); }
    }
    down = null;
    endDrag();
  });
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1);
  });
  // A wheel notch turns one stage, only while the pointer is over the dial.
  let wheelAcc = 0, wheelAt = 0;
  canvas.addEventListener('wheel', (e) => {
    if (getComputedStyle(box).position !== 'fixed') return;  // stacked layout: the wheel scrolls the page
    e.preventDefault();
    wheelAcc += e.deltaY;
    const now = performance.now();
    if (Math.abs(wheelAcc) > 40 && now - wheelAt > 260) { step(Math.sign(wheelAcc)); wheelAcc = 0; wheelAt = now; }
  }, { passive: false });
  const ptr = new THREE.Vector2(.5, .5), ptrS = new THREE.Vector2(.5, .5);
  addEventListener('pointermove', (e) => {
    ptr.set(e.clientX / innerWidth, 1 - e.clientY / innerHeight);
    document.body.style.setProperty('--px', (ptr.x * 2 - 1).toFixed(3));
    document.body.style.setProperty('--py', (1 - ptr.y * 2).toFixed(3));
  }, { passive: true });

  let W = 1, H = 1;
  function frame() {
    W = box.clientWidth; H = box.clientHeight;
    if (!W || !H) return;
    renderer.setSize(W, H, false);
    const r = region();
    const cx = r.left + r.width / 2, cy = r.top + r.height * (r.width < 700 ? .44 : .5);
    const dist = CAM.distanceTo(LOOK);
    const halfW = R_RING + (r.width < 700 ? 1.25 : 1.45);
    const halfVis = Math.max(2.05 * (r.width < 700 ? 1.2 : 1), halfW * H / r.width, 2.05 * H / r.height);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfVis / dist));
    camera.aspect = W / H;
    camera.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(frame).observe(box);
  addEventListener('resize', frame);
  frame();

  let visible = true, prev = performance.now(), t = 0, running = false;
  function kick() { if (running) return; running = true; prev = performance.now(); requestAnimationFrame(loop); }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) kick();
  }).observe(box);

  const v = new THREE.Vector3(), centre = new THREE.Vector3(), edge = new THREE.Vector3();
  const qYaw = new THREE.Quaternion(), qTilt = new THREE.Quaternion(), qLean = new THREE.Quaternion(), euler = new THREE.Euler();
  const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);

  // Bounce profile: a quick press down to the floor, three falling arcs, then back to the hover height.
  const CONTACT = -.11, G = 22, ARCS = [.62, .26, .09].map(h => Math.sqrt(8 * (h - CONTACT) / G));
  const PRESS = .08, SETTLE = .24, BOUNCE_END = PRESS + ARCS.reduce((a, b) => a + b, 0) + SETTLE;
  function bounceAt(s) {
    let y, squash = 0, edge = PRESS;
    if (s < PRESS) y = CONTACT * (s / PRESS) ** 2;
    else {
      y = null;
      for (const T of ARCS) {
        squash = Math.max(squash, .13 * Math.exp(-(((s - edge) / .035) ** 2)) * (T / ARCS[0]));
        if (y === null && s < edge + T) { const u = s - edge; y = CONTACT + G / 2 * u * (T - u); }
        edge += T;
      }
      squash = Math.max(squash, .06 * Math.exp(-(((s - edge) / .035) ** 2)));
      if (y === null) { const u = Math.min(1, (s - edge) / SETTLE); y = CONTACT * (1 - u) ** 3; }
    }
    return { y, squash };
  }

  function loop(now) {
    if (!visible || document.hidden) { running = false; return; }
    const dt = Math.min((now - prev) / 1000, .05); prev = now;
    const still = reduced.matches;
    t += still ? 0 : dt;
    ptrS.lerp(ptr, 1 - Math.exp(-dt * 4));
    if (!dragging && !still) {
      omega += (38 * (target - psi) - 10.5 * omega) * dt;
      psi += omega * dt;
      tiltX *= Math.exp(-dt * 5);
    } else if (!dragging) { psi = target; omega = 0; tiltX = 0; }
    const i = stopIndex(psi);
    if (i !== front) { front = i; onSettle(i); }

    qYaw.setFromAxisAngle(Y, psi + Math.sin(t * .7) * .035);
    qTilt.setFromAxisAngle(X, .32 + tiltX);
    ball.spin.quaternion.copy(qYaw).multiply(BASE);
    qLean.setFromEuler(euler.set((.5 - ptrS.y) * .12 * (still ? 0 : 1), (ptrS.x - .5) * .16 * (still ? 0 : 1), 0));
    ball.group.quaternion.copy(qLean).multiply(qTilt);
    let bob = Math.sin(t * 1.4) * .035, squash = 0;
    if (bounce >= 0) {
      bounce += dt;
      const b = bounceAt(bounce), fade = Math.min(1, bounce / PRESS);
      bob = bob * (1 - fade) + b.y; squash = b.squash;
      if (bounce >= BOUNCE_END) { bounce = -1; delete box.dataset.bouncing; }
    }
    ball.group.position.y = bob;
    ball.group.scale.set(1 + squash * .55, 1 - squash, 1 + squash * .55);
    // Higher ball, lighter and wider shadow; on the floor, a darker, tighter one.
    shadow.material.uniforms.uK.value = Math.min(.68, Math.max(.14, .5 - bob * (bob < 0 ? 1.6 : .65)));
    shadow.scale.setScalar(Math.max(.88, 1 + bob * .5));
    dialU.uPsi.value = psi;
    key.position.set(-4 + (ptrS.x - .5) * 8, 5 + (ptrS.y - .5) * 5, 5);
    const dark = document.documentElement.dataset.theme === 'dark';
    dialU.uGold.value.set(dark ? '#d3aa58' : '#a77a26');
    dialU.uAlpha.value = dark ? .75 : .9;

    // Labels ride the ring; the one behind the ball is hidden.
    centre.set(0, bob, 0).project(camera);
    edge.set(1, bob, 0).project(camera);
    bx = (centre.x + 1) / 2 * W; by = (1 - centre.y) / 2 * H; br = Math.abs((edge.x - centre.x) / 2 * W);
    canvas.__ball = { x: bx, y: by, r: br };   // read-only test hook, CSS px from the canvas corner
    const halfWidths = tabs.map(el => el.offsetWidth / 2);  // read before writing, one layout per frame
    tabs.forEach((el, k) => {
      const a = Math.PI / 2 - k * QUARTER - psi, s = Math.sin(a);
      v.set(Math.cos(a) * (R_RING + .62), FLOOR + .34 * (1 - Math.abs(s)), s * (R_RING + .62)).project(camera);
      const x = Math.min(Math.max((v.x + 1) / 2 * W, halfWidths[k] + 4), W - halfWidths[k] - 4), y = (1 - v.y) / 2 * H;
      const hidden = s < 0 && Math.hypot(x - bx, y - by) < br * 1.15;
      // Individual translate/scale, so a pressed button's transform never moves the label.
      el.style.translate = `calc(${x.toFixed(1)}px - 50%) calc(${y.toFixed(1)}px - 50%)`;
      el.style.scale = (.82 + .11 * (s + 1)).toFixed(3);
      el.style.opacity = hidden ? '0' : (.38 + .62 * Math.max(0, s) + .2 * Math.min(0, s)).toFixed(3);
      el.style.visibility = hidden ? 'hidden' : 'visible';
      el.style.zIndex = String(Math.round(s * 10) + 20);
    });
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
  kick();
  return { select, step, get index() { return stopIndex(target); } };
}
