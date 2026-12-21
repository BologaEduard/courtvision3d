import * as T from './vendor/three/three.module.js';
import {court,themeScene} from './court-scene.js';
import {updateNavigation} from './navigation.js';

const $=id=>document.getElementById(id);
const atlas=new Image(), canvas=$('orbit'), ctx=$('source').getContext('2d');
const scene=new T.Scene(), camera=new T.PerspectiveCamera(35,1,.04,90);
camera.up.set(0,0,1);
const palettes={black:['#161b21','#f8fbff'],white:['#ffffff','#142330']};
let team='black',preset='reset';
const body=new T.MeshStandardMaterial({roughness:.5});
const outline=new T.MeshBasicMaterial({side:T.BackSide});
function teamMesh(geometry,scale){
  const mesh=new T.Mesh(geometry,body);
  const border=new T.Mesh(geometry,outline);
  border.scale.set(...scale);
  mesh.add(border);
  scene.add(mesh);
  return mesh;
}
function setTeam(value){
  team=value;
  body.color.set(palettes[value][0]);
  outline.color.set(palettes[value][1]);
  for(const id of Object.keys(palettes))$(id).setAttribute('aria-pressed',String(id===value));
  $('identity').textContent=(data.team==='black'?'Black':'White')+' team · #'+data.jersey+
    (value===data.team?'':' · Colour preview');
  $('status').hidden=value===data.team;
  $('status').textContent='Preview only. The original team assignment is unchanged.';
}
const edges=[[0,2],[1,3],[2,4],[3,5],[6,8],[7,9],[8,10],[9,11],
  [10,12],[11,13],[12,14],[13,15],[10,14],[11,15],[0,1],[6,7],[17,18],[18,16]];
const up=new T.Vector3(0,1,0), joints=[], bones=[];
let data, renderer, index=0, playing=false, last, elapsed=0, yaw=-.98, pitch=.31, zoom=1, drag;
function setup(){
  renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio));
  const hemi=new T.HemisphereLight(0xfffaf2,0xd4e0fa,1.4);scene.add(hemi);
  themeScene(scene,hemi,draw);
  const sun=new T.DirectionalLight(0xfff4e3,2);
  sun.position.set(6,5,9);scene.add(sun);
  court(scene,renderer);
  const sphere=new T.SphereGeometry(1,24,16),rod=new T.CylinderGeometry(1,1,1,20);
  setTeam(data.team);
  for(let i=0;i<19;i++){
    const factor=i===16?1.035:1.10;
    const obj=teamMesh(sphere,[factor,factor,factor]);
    obj.scale.setScalar(i===16?.102:i>=12&&i<16?.023:.042);
    if(i===16)obj.scale.z=.126;
    joints.push(obj);
  }
  for(const [a,b] of edges){
    bones.push(teamMesh(rod,[1.16,1,1.16]));
  }
  const shade=document.createElement('canvas');shade.width=shade.height=128;
  const g=shade.getContext('2d'),grad=g.createRadialGradient(64,64,0,64,64,64);
  grad.addColorStop(0,'#1b243990');grad.addColorStop(1,'#1b243900');
  g.fillStyle=grad;g.fillRect(0,0,128,128);
  for(const j of [10,11,17]){
    const s=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
      map:new T.CanvasTexture(shade),transparent:true,depthWrite:false}));
    scene.add(s);joints[j].userData.shade=s;
  }
}
function draw(){
  // Court frame (B01 origin, y toward the near side) is left-handed; the scene is
  // right-handed like court-scene.js, player.js and team.js: world = (x, 15 - y, z).
  const row=data.frames[index], pts=row.xyz.map(p=>new T.Vector3(p[0],15-p[1],p[2]));
  pts.forEach((v,i)=>{
    const obj=joints[i];obj.position.copy(v);
    if(i>=12&&i<16)obj.position.z=Math.max(.023,v.z);
    const shade=obj.userData.shade;
    if(shade){
      shade.position.set(v.x,v.y,.002);
      shade.scale.setScalar(i===17?1.05:.45);
      shade.material.opacity=i===17?.48:Math.max(0,1-v.z*2.7);
    }
  });
  edges.forEach(([a,b],i)=>{
    const p=joints[a].position,q=joints[b].position,v=q.clone().sub(p);
    const obj=bones[i],r=i>=8&&i<14?.014:i===16?.037:.023;
    obj.position.lerpVectors(p,q,.5);obj.scale.set(r,v.length(),r);
    obj.quaternion.setFromUnitVectors(up,v.normalize());
  });
  const follow=$('follow').checked;
  const aim=follow?pts[17].clone():new T.Vector3(7.5,6.95,.82);
  aim.z=.84;
  const d=(follow?3.55:5.25)*zoom/Math.min(1,camera.aspect);
  const [ink,rim]=palettes[team];
  camera.position.set(Math.cos(yaw)*Math.cos(pitch),Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch))
    .multiplyScalar(d).add(aim);
  camera.lookAt(aim);renderer.render(scene,camera);
  ctx.drawImage(atlas,index%11*336,Math.floor(index/11)*336,336,336,0,0,672,672);
  if($('overlay').checked){
    ctx.lineCap='round';
    for(const [a,b] of edges){
      if(a>=12||b>=12)continue;
      ctx.beginPath();ctx.moveTo(...row.uv[a].map(v=>2*v+1));ctx.lineTo(...row.uv[b].map(v=>2*v+1));
      ctx.lineWidth=9;ctx.strokeStyle=rim;ctx.stroke();
      ctx.lineWidth=5;ctx.strokeStyle=ink;ctx.stroke();
    }
    row.uv.forEach(([x,y],j)=>{
      ctx.beginPath();ctx.arc(2*x+1,2*y+1,6,0,Math.PI*2);ctx.fillStyle=ink;ctx.fill();
      ctx.lineWidth=2;ctx.strokeStyle=rim;ctx.stroke();
    });
  }
  $('stamp').textContent='Frame '+row.frame+' / 697  ·  '+(row.frame/data.fps).toFixed(3)+' s';
  $('scrub').value=row.frame;
  $('scrub').setAttribute('aria-valuetext','Frame '+row.frame);
  $('back').href='/motion?frame_id='+row.frame;
  $('team').href='team.html?frame_id='+row.frame+'&player=T34';
  for(const id of ['reset','side','top'])$(id).setAttribute('aria-pressed',String(id===preset));
  $('prev').disabled=index===0;$('next').disabled=index===54;
  for(const b of $('examples').querySelectorAll('button'))b.setAttribute('aria-pressed',String(+b.textContent===row.frame));
}
let raf;
function pause(){
  cancelAnimationFrame(raf);playing=false;$('play').textContent='Play';elapsed=0;
  const frame=data.frames[index].frame;
  updateNavigation(frame);
  if(location.search!=='?frame_id='+frame)history.replaceState(null,'','?frame_id='+frame);
}
function seek(i){index=Math.max(0,Math.min(54,i));pause();draw()}
function tick(now){
  if(!playing)return;
  elapsed+=(now-last)*data.fps*Number($('speed').value)/1000;last=now;
  if(elapsed>=1){
    const target=index+Math.floor(elapsed);
    if(target>=55&&!$('loop').checked){seek(54);return}
    index=target%55;elapsed%=1;draw();
  }
  raf=requestAnimationFrame(tick);
}
function rotate(dx,dy){
  preset=null;
  yaw+=dx;pitch=T.MathUtils.clamp(pitch+dy,.06,1.5);draw();
}
async function start(){
  const res=await fetch('skeleton.json',{cache:'no-store'});
  data=await res.json();
  atlas.src='/api/motion/atlas.png?v='+data.atlas;
  await atlas.decode();
  if(data.frames.length!==55||atlas.naturalWidth!==3696||atlas.naturalHeight!==1680)throw Error('Incorrect sequence');
  if(!Object.hasOwn(palettes,data.team))throw Error('Missing team');
  setup();
  index=data.frames.findIndex(r=>r.frame===Number(new URLSearchParams(location.search).get('frame_id')));
  if(index<0)index=0;
  updateNavigation(data.frames[index].frame);
  $('scrub').oninput=e=>seek(+e.target.value-643);
  $('prev').onclick=()=>seek(index-1);$('next').onclick=()=>seek(index+1);
  $('play').onclick=()=>{
    if(playing){pause();return}
    if(index===54&&!$('loop').checked){index=0;draw()}
    playing=true;$('play').textContent='Pause';last=performance.now();raf=requestAnimationFrame(tick);
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  $('overlay').onchange=$('follow').onchange=draw;
  for(const [id,angles] of Object.entries({reset:[-.98,.31],side:[-Math.PI/2,.12],top:[-Math.PI/2,Math.PI/2-.001]})){
    $(id).onclick=()=>{preset=id;[yaw,pitch]=angles;zoom=1;draw()};
  }
  for(const id of Object.keys(palettes))$(id).onclick=()=>{setTeam(id);draw()};
  function layout(solo){
    $('study').classList.toggle('solo',solo);
    $('film').hidden=$('overlayLabel').hidden=solo;
    $('compare').setAttribute('aria-pressed',String(!solo));
    $('solo').setAttribute('aria-pressed',String(solo));
    requestAnimationFrame(resize);
  }
  $('compare').onclick=()=>layout(false);
  $('solo').onclick=()=>layout(true);
  function expanded(){
    $('expand').textContent=document.fullscreenElement||$('study').classList.contains('expanded')?'Exit full screen':'Full screen';
    requestAnimationFrame(resize);
  }
  document.addEventListener('fullscreenchange',expanded);
  $('expand').onclick=async()=>{
    const study=$('study');
    if(document.fullscreenElement){await document.exitFullscreen();return}
    if(!study.classList.contains('expanded')&&document.fullscreenEnabled){
      try{await study.requestFullscreen();return}catch{/* Embedded webview fallback */}
    }
    study.classList.toggle('expanded');expanded();
  };
  function scale(factor){zoom=T.MathUtils.clamp(zoom*factor,.64,1.9);draw()}
  $('closer').onclick=()=>scale(.85);
  $('farther').onclick=()=>scale(1/.85);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&$('study').classList.contains('expanded')){$('expand').click();return}
    if(e.ctrlKey||e.altKey||e.metaKey||e.target.matches('select,textarea,input[type=checkbox]'))return;
    if(e.code==='Space'&&!e.target.matches('button,a')){e.preventDefault();if(!e.repeat)$('play').click()}
    if(e.target!==canvas&&e.target!==$('scrub')&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();seek(index+(e.key==='ArrowRight'?1:-1));
    }
  });
  for(const f of [643,657,676,684,687,697]){
    const b=document.createElement('button');b.textContent=f;b.className='button';
    b.onclick=()=>seek(f-643);$('examples').append(b);
  }
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=e};
  canvas.onlostpointercapture=()=>{drag=null};
  canvas.onpointermove=e=>{
    if(!drag)return;
    rotate((drag.clientX-e.clientX)*.01,(e.clientY-drag.clientY)*.008);drag=e;
  };
  canvas.onwheel=e=>{e.preventDefault();scale(Math.exp(e.deltaY*.001))};
  canvas.onkeydown=e=>{
    if(['+','=','-'].includes(e.key)){e.preventDefault();scale(e.key==='-'?1/.85:.85);return}
    const v={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,.09],ArrowDown:[0,-.09]}[e.key];
    if(v){e.preventDefault();rotate(...v)}
  };
  $('study').hidden=false;$('loading').hidden=true;
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);draw();
  }
  new ResizeObserver(resize).observe(canvas);resize();
}
start().catch(e=>{console.error(e);$('loading').hidden=false;$('loading').textContent='Cannot display this study. Check WebGL and the local motion files.'});
