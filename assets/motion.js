import {updateNavigation} from './navigation.js';
import {loadPath,drawPath} from './motion-path.js';
const $=id=>document.getElementById(id);
const source=$('source').getContext('2d'),ctx=$('pose').getContext('2d');
const atlas=new Image(),colors=['#ffe241','#47e7fe'];
const marks=new Map();
let data,index=0,playing=false,base=0,start=0,raf;
function draw(i){
  index=i;
  const r=data.frames[i];
  $('replay3d').href='/replay?frame_id='+r.frame+'&player=T34&view=focus';
  $('team3d').href='/replay?frame_id='+r.frame+'&player=T34&view=team';
  source.drawImage(atlas,i%11*336,Math.floor(i/11)*336,336,336,0,0,672,672);
  ctx.drawImage(source.canvas,0,0);
  const mark=$('reviewed').checked?marks.get(r.frame):null;
  const pts=r.uv.map((q,j)=>(mark?.joint===data.keys[j]?mark.image_uv_px:q).map(v=>2*v+1));
  $('mode').textContent=mark?'Reviewed 2D pose':'Raw 2D pose';
  ctx.lineCap='round';
  for(const [a,b] of data.edges){
    ctx.beginPath();ctx.moveTo(...pts[a]);ctx.lineTo(...pts[b]);
    ctx.strokeStyle='#122235';ctx.lineWidth=7;ctx.stroke();
    ctx.strokeStyle=a%2===b%2?colors[a%2]:'#fff';ctx.lineWidth=3;ctx.stroke();
  }
  pts.forEach((q,j)=>{
    ctx.beginPath();ctx.arc(...q,6,0,Math.PI*2);ctx.fillStyle=colors[j%2];ctx.fill();
    ctx.lineWidth=2;ctx.strokeStyle='#122235';ctx.stroke();
    if(mark?.joint===data.keys[j]){
      ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.strokeRect(q[0]-11,q[1]-11,22,22);
    }else if($('rings').checked&&r.flags[data.keys[j]]){
      ctx.beginPath();ctx.arc(...q,17,0,Math.PI*2);ctx.strokeStyle='#142333';ctx.lineWidth=6;ctx.stroke();
      ctx.strokeStyle='#ff9468';ctx.lineWidth=3;ctx.stroke();
    }
  });
  drawPath(i,ctx,colors);
  $('scrub').value=r.frame;
  $('frame').textContent='Frame '+r.frame+' / 697, '+r.time.toFixed(3)+' s';
  $('prev').disabled=i===0;$('next').disabled=i===data.frames.length-1;
  const messages=[];
  if(mark)messages.push(mark.joint.replace('_',' ')+' (manual mark)');
  for(const [key,reasons] of Object.entries(r.flags)){
    if(mark?.joint===key)continue;
    const j=data.keys.indexOf(key);
    const notes=reasons.map(t=>t==='box'?'crop shift '+r.spread[j].toFixed(2)+' px':
      t==='motion'?'motion gap '+r.gap[j].toFixed(2)+' px':'flow uncertain');
    messages.push(key.replace('_',' ')+' ('+notes.join(', ')+')');
  }
  $('details').textContent=messages.length?'Check '+messages.join('; '):'No warning on this frame.';
  for(const b of document.querySelectorAll('[data-frame]'))b.setAttribute('aria-pressed',String(Number(b.dataset.frame)===r.frame));
  if(!playing)updateNavigation(r.frame);
}
function pause(){
  cancelAnimationFrame(raf);playing=false;$('play').textContent='Play';
  updateNavigation(data.frames[index].frame);
}
function seek(i){pause();draw(Math.max(0,Math.min(data.frames.length-1,i)))}
function tick(t){
  const n=(base+Math.floor(Math.max(0,t-start)*data.fps*Number($('speed').value)/1000))%data.frames.length;
  if(n!==index)draw(n);
  raf=requestAnimationFrame(tick);
}
async function load(){
  const response=await fetch('/api/motion/preview.json');
  if(!response.ok)throw Error();
  data=await response.json();
  atlas.src='/api/motion/atlas.png?v='+data.atlas_sha256;
  await atlas.decode();
  if(atlas.naturalWidth!==3696||atlas.naturalHeight!==1680||data.frames.length!==55)throw Error();
  for(const reason of ['box','motion']){
    for(const [i,r] of data.frames.entries()){
      if(!Object.values(r.flags).some(flags=>flags.includes(reason)))continue;
      const b=document.createElement('button');b.className='button';b.textContent=r.frame;
      b.dataset.frame=r.frame;b.onclick=()=>seek(i);$(reason).append(b);
    }
  }
  $('play').onclick=()=>{
    if(playing)return pause();
    playing=true;base=index;start=performance.now();$('play').textContent='Pause';raf=requestAnimationFrame(tick);
  };
  $('speed').onchange=()=>{base=index;start=performance.now()};
  $('scrub').oninput=e=>seek(Number(e.target.value)-643);
  $('prev').onclick=()=>seek(index-1);$('next').onclick=()=>seek(index+1);
  $('rings').onchange=()=>draw(index);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  const params=new URLSearchParams(location.search);
  let f=Number(params.get('frame_id'));
  const note=$('reviewNote');
  try{
    const res=await fetch('/api/motion-review/state',{cache:'no-store'});
    if(!res.ok)throw Error();
    const review=await res.json();
    if(review.comparison){
      if(review.record.frame_context.selection_sha256!==data.source_sha256)throw Error();
      for(const p of review.record.observations)if(p.review_status==='marked')marks.set(p.frame,p);
      $('reviewOption').hidden=!marks.size;
      $('reviewed').checked=marks.size>0&&params.get('reviewed')==='1';
      $('reviewed').onchange=()=>{pause();draw(index)};
      note.hidden=false;note.textContent=marks.size?
        'Manual marks are available on frames '+[...marks.keys()].join(', ')+'. A white square indicates a mark in use.':
        'Both ankles were skipped. The raw pose is unchanged.';
      if(!f&&$('reviewed').checked)f=marks.keys().next().value;
    }
  }catch{note.hidden=false;note.textContent='Saved marks unavailable. Showing the raw pose.'}
  await loadPath(data,seek,()=>draw(index));
  draw(Math.max(0,data.frames.findIndex(r=>r.frame===f)));
  $('viewer').hidden=false;$('loading').hidden=true;
}
// The court-path panel and its labels follow the page theme without a reload.
addEventListener('cv3d-theme',()=>{if(data&&!$('viewer').hidden)draw(index)});
load().catch(()=>{$('loading').textContent='Motion data unavailable. Export the local preview and reload.'});
