import { updateNavigation } from './navigation.js';
import { Viewport } from './viewport.js';
const $=id=>document.getElementById(id);
const canvas=$('reg-canvas'),ctx=canvas.getContext('2d');
const ROLE={anchor_fit:'Keyframe fit',development:'Development check',test:'Held-out test'};
let state=null,index=0,busy=true,fault=false,showLines=true,showPoints=true,view=null,width=1,height=1,pointer=null,fitted=true,timer=null;
const images=new Map();let image=null,token=0;
const frame=()=>state.frames[index];
function controls(){
  const off=busy||fault||!view;
  for(const id of ['reg-out','reg-in','reg-fit','reg-lines','reg-points','reg-prev','reg-next','reg-play','reg-slider'])$(id).disabled=off;
  $('reg-workspace').setAttribute('aria-busy',String(busy));
}
async function request(url){
  let response;
  try{response=await fetch(url,{cache:'no-store'});}
  catch{throw new Error('The local server is unavailable. Start it in the terminal, then reload.');}
  if(!response.ok){
    let text='The registration could not be loaded. Check the derived files, then reload.';
    try{const body=await response.json();if(typeof body.detail==='string')text=body.detail;}catch{/* English fallback */}
    throw new Error(text);
  }
  return response.json();
}
function fail(error){fault=true;stop();$('reg-error-text').textContent=error.message;$('reg-error').hidden=false;$('reg-status').textContent='The registration is not shown. Reload before continuing.';controls();}
function loadImage(fid){
  if(images.has(fid))return images.get(fid);
  const img=new Image();const ready=new Promise((resolve,reject)=>{img.onload=()=>resolve(img);img.onerror=()=>reject(new Error(`Frame ${fid} could not be loaded. Restore the prepared source files.`));});
  img.src=`/api/registration/frame?frame_id=${fid}`;images.set(fid,ready);ready.catch(()=>images.delete(fid));return ready;
}
function pt(uv){return view.toCanvas(uv[0],uv[1]);}
function path(points,color,w){ctx.beginPath();points.forEach((uv,i)=>{const [x,y]=pt(uv);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.strokeStyle=color;ctx.lineWidth=w;ctx.stroke();}
function marker(uv,color,square=false){const [x,y]=pt(uv);ctx.beginPath();if(square)ctx.rect(x-4.5,y-4.5,9,9);else ctx.arc(x,y,5,0,Math.PI*2);ctx.strokeStyle='white';ctx.lineWidth=4.5;ctx.stroke();ctx.strokeStyle=color;ctx.lineWidth=2.2;ctx.stroke();}
function label(uv,text){const [x,y]=pt(uv);ctx.font='600 12px "Source Sans 3", sans-serif';const w=ctx.measureText(text).width+6;ctx.fillStyle='#172b39';ctx.fillRect(x+8,y-22,w,17);ctx.fillStyle='white';ctx.fillText(text,x+11,y-9);}
function draw(){
  ctx.clearRect(0,0,width,height);
  if(!view||!image)return;
  ctx.drawImage(image,view.x,view.y,view.width*view.scale,view.height*view.scale);
  $('reg-zoom').textContent=`${Math.round(view.scale*100)}%`;
  ctx.save();ctx.beginPath();ctx.rect(view.x,view.y,view.width*view.scale,view.height*view.scale);ctx.clip();
  const f=frame();
  if(showLines)for(const line of f.lines)for(const part of line.parts){path(part,'#ffffff90',3.5);path(part,'#d23b2f',1.5);}
  if(showPoints){
    for(const p of f.points){path([p.observed_uv_px,p.predicted_uv_px],'#b3581d',2);marker(p.predicted_uv_px,'#b3581d',true);marker(p.observed_uv_px,'#147d75');}
    for(const p of f.points)label(p.observed_uv_px,p.id);
  }
  ctx.restore();
}
function panel(){
  const f=frame();
  $('reg-frame-label').textContent=String(f.frame_id);
  $('reg-frame-time').textContent=`${f.timestamp_s.toFixed(3)} s · ${index+1} of ${state.frames.length}`;
  $('reg-slider').value=String(index);$('reg-slider').setAttribute('aria-valuetext',`Frame ${f.frame_id}`);
  $('reg-source').textContent=f.kind==='anchor'?'Keyframe fitted to manual points and lines':`Tracked, ${f.steps_from_anchor} ${f.steps_from_anchor===1?'frame':'frames'} from the keyframe`;
  $('reg-anchor').textContent=String(f.anchor_frame);
  $('reg-inliers').textContent=f.inliers==null?'Not applicable':`${f.inliers} consistent floor features from the previous step`;
  const rows=f.points.map(p=>{const tr=document.createElement('tr');for(const v of [p.id,ROLE[p.role]||p.role,p.error_px.toFixed(1)]){const td=document.createElement('td');td.textContent=v;tr.append(td);}return tr;});
  $('reg-point-rows').replaceChildren(...rows);$('reg-points-table').hidden=!rows.length;$('reg-points-empty').hidden=Boolean(rows.length);
  for(const b of $('reg-jump-list').children)b.setAttribute('aria-current',String(Number(b.dataset.frame)===f.frame_id));
  const url=new URL(location.href);url.searchParams.set('frame_id',String(f.frame_id));history.replaceState(null,'',url);
  updateNavigation(f.frame_id);
}
async function show(i){
  index=Math.max(0,Math.min(state.frames.length-1,i));const mine=++token;panel();
  try{const img=await loadImage(frame().frame_id);if(mine!==token)return;image=img;draw();loadImage(state.frames[Math.min(state.frames.length-1,index+1)].frame_id).catch(()=>{});}
  catch(error){if(mine===token)fail(error);}
}
function stop(){if(timer){clearInterval(timer);timer=null;$('reg-play').textContent='Play';}}
function play(){
  if(timer){stop();return;}
  if(index>=state.frames.length-1)show(0);
  $('reg-play').textContent='Pause';
  timer=setInterval(()=>{if(index>=state.frames.length-1){stop();return;}show(index+1);},100);
}
function fit(){if(view){fitted=true;view.fit(width,height);draw();}}
function zoom(k,x=width/2,y=height/2){if(view){fitted=false;view.zoom(k,x,y);draw();}}
function resize(){
  const r=canvas.getBoundingClientRect(),ow=width,oh=height;width=r.width;height=r.height;
  const dpr=devicePixelRatio||1;canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
  if(view){if(fitted)view.fit(width,height);else{view.x+=(width-ow)/2;view.y+=(height-oh)/2;}}draw();
}
function summary(){
  const e=state.evaluation,t=e.test,s=e.static;
  const verdict={T1_usable:'usable',T2_partial:'partly usable',T3_not_usable:'not usable'}[e.test_outcome]||e.test_outcome;
  $('reg-eval-summary').textContent=`Result: ${verdict}. Median error ${t.median.toFixed(1)} px, 90th percentile ${t.p90.toFixed(1)} px over ${t.n} points. Without tracking (keyframe copied) the median would be ${s.median.toFixed(1)} px.`;
  $('reg-details').textContent=`${state.method}. Registration ${state.registration_sha256.slice(0,16)}. Template ${state.template_sha256.slice(0,16)}. Status: derived estimate, not ground truth.`;
  const buttons=state.frames.map((f,i)=>({f,i})).filter(({f})=>f.points.length).map(({f,i})=>{const b=document.createElement('button');b.type='button';b.className='button subtle';b.dataset.frame=String(f.frame_id);b.textContent=String(f.frame_id);b.title=`${f.points.length} points · ${[...new Set(f.points.map(p=>ROLE[p.role]))].join(', ')}`;b.addEventListener('click',()=>{stop();show(i);});return b;});
  $('reg-jump-list').replaceChildren(...buttons);
}
async function load(){
  busy=true;stop();controls();
  try{
    state=await request('/api/registration/state');
    view=new Viewport(...state.image_dimensions_wh);fitted=true;resize();
    $('reg-slider').max=String(state.frames.length-1);
    const wanted=Number(new URL(location.href).searchParams.get('frame_id'));
    const start=state.frames.findIndex(f=>f.frame_id===wanted);
    fault=false;$('reg-error').hidden=true;summary();
    $('reg-status').textContent=`${state.frames.length} registered frames loaded.`;
    busy=false;controls();await show(start>=0?start:0);
  }catch(error){busy=false;fail(error);}
}
$('reg-prev').addEventListener('click',()=>{stop();show(index-1);});
$('reg-next').addEventListener('click',()=>{stop();show(index+1);});
$('reg-play').addEventListener('click',play);
$('reg-slider').addEventListener('input',e=>{stop();show(Number(e.target.value));});
$('reg-lines').addEventListener('click',()=>{showLines=!showLines;$('reg-lines').setAttribute('aria-checked',String(showLines));draw();});
$('reg-points').addEventListener('click',()=>{showPoints=!showPoints;$('reg-points').setAttribute('aria-checked',String(showPoints));draw();});
$('reg-fit').addEventListener('click',fit);$('reg-in').addEventListener('click',()=>zoom(1.25));$('reg-out').addEventListener('click',()=>zoom(.8));$('reg-reload').addEventListener('click',load);
document.addEventListener('keydown',e=>{
  if(!state||busy||fault||e.target instanceof HTMLInputElement&&e.target.type!=='range'||e.target instanceof HTMLButtonElement&&e.key===' ')return;
  if(e.key==='ArrowRight'){e.preventDefault();stop();show(index+1);}
  else if(e.key==='ArrowLeft'){e.preventDefault();stop();show(index-1);}
  else if(e.key===' '){e.preventDefault();play();}
});
canvas.addEventListener('wheel',e=>{if(!view||fault)return;e.preventDefault();const r=canvas.getBoundingClientRect();zoom(e.deltaY<0?1.2:1/1.2,e.clientX-r.left,e.clientY-r.top);},{passive:false});
canvas.addEventListener('pointerdown',e=>{if(!view||fault)return;pointer={id:e.pointerId,x:e.clientX,y:e.clientY,vx:view.x,vy:view.y};canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener('pointermove',e=>{if(!pointer||pointer.id!==e.pointerId)return;fitted=false;view.x=pointer.vx+e.clientX-pointer.x;view.y=pointer.vy+e.clientY-pointer.y;draw();});
for(const ev of ['pointerup','pointercancel'])canvas.addEventListener(ev,()=>{pointer=null;});
new ResizeObserver(resize).observe($('reg-canvas-wrap'));document.fonts.ready.then(draw);load();
