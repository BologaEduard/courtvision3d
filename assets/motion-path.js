const el=id=>document.getElementById(id);
let frames,length,left,x0;
const labels={manual:'Reviewed support',estimated:'Estimated support',interpolated:'Interpolated position'};
const lightInks={manual:'#175da4',estimated:'#006855',interpolated:'#9a480e'};
// Same three categories, lightened so labels and dots keep contrast on the dark theme.
const darkInks={manual:'#86b8ec',estimated:'#5cc6ad',interpolated:'#e79c60'};
let inks=lightInks,chrome;
// Panel colours come from the page theme; the court drawing itself stays fixed.
function theme(){
  const css=getComputedStyle(document.documentElement),v=n=>css.getPropertyValue(n).trim();
  const dark=document.documentElement.dataset.theme==='dark';
  inks=dark?darkInks:lightInks;
  chrome={paper:v('--surface-sunk')||'#f6f4ee',ink:v('--ink')||'#213e50',grid:v('--line-strong')||'#cad2cf',
    future:dark?'#5d5247':'#b9ad9e',past:v('--ink')||'#24495b'};
}

export async function loadPath(motion,seek,refresh){
  try{
    const response=await fetch('/assets/foot-track.json',{cache:'no-store'});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(data.source_sha256!==motion.source_sha256 || data.track!==34 || !(data.court_m?.[0]>0) ||
       data.frames.length!==motion.frames.length ||
       data.frames.some((p,i)=>p.frame!==motion.frames[i].frame || !labels[p.source] ||
         !p.xy_m.every(Number.isFinite) || !p.left || !p.right))throw Error();
    // Court drawing: 22 px per metre, centred in the 720 px panel; the detail window shows 4 m by 2 m.
    length=data.court_m[0];left=360-11*length;
    const xs=data.frames.map(p=>p.xy_m[0]);
    x0=Math.round(Math.min(...xs)+Math.max(...xs))/2-2;
    frames=data.frames;
    el('courtPanel').hidden=el('footPanel').hidden=false;
    document.querySelector('.pictures').classList.add('with-path');
    el('shoes').onchange=refresh;
    for(const button of el('footJumps').querySelectorAll('button')){
      button.onclick=()=>seek(Number(button.dataset.frame)-frames[0].frame);
    }
  }catch{el('trackError').hidden=false;}
}

function court(row){
  const c=el('courtPath').getContext('2d');
  const dot=(x,y,r,color)=>{
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
  };
  const line=(x,y,u,v)=>{
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
  };
  if(!chrome)theme();
  const ink=inks[row.source];
  c.fillStyle=chrome.paper;c.fillRect(0,0,720,720);
  c.save();
  c.translate(left,21);c.scale(22,22);
  c.fillStyle='#ecdbbc';c.fillRect(0,0,length,15);
  c.strokeStyle='#685c48';c.lineWidth=.11;
  c.strokeRect(0,0,length,15);line(length/2,0,length/2,15);
  c.beginPath();c.arc(length/2,7.5,1.8,0,Math.PI*2);c.stroke();
  for(let i=0;i<2;i++){
    c.save();
    if(i){c.translate(length,0);c.scale(-1,1);}
    c.strokeRect(0,5.05,5.8,4.9);
    c.beginPath();c.arc(5.8,7.5,1.8,-Math.PI/2,Math.PI/2);c.stroke();
    line(1.2,6.6,1.2,8.4);dot(1.575,7.5,.23,'#83451b');
    c.restore();
  }
  c.strokeStyle='#1f405a';c.setLineDash([.2,.15]);
  c.strokeRect(x0,7.5,4,2);
  c.restore();
  const [x,y]=row.xy_m;
  dot(left+x*22,21+y*22,12,'white');dot(left+x*22,21+y*22,8,ink);
  c.fillStyle=chrome.ink;c.font='bold 27px system-ui';
  c.fillText('Path detail',52,394);
  c.font='24px system-ui';c.fillText('0.5 m grid',541,394);
  const zoom=([u,v])=>[68+(u-x0)*146,414+(v-7.5)*146];
  c.lineWidth=2;c.strokeStyle=chrome.grid;
  for(let i=0;i<=8;i++)line(68+i*73,414,68+i*73,706);
  for(let i=0;i<=4;i++)line(68,414+i*73,652,414+i*73);
  c.lineWidth=6;
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1],b=frames[i];
    c.strokeStyle=b.frame<=row.frame?chrome.past:chrome.future;
    const gap=[a,b].some(p=>p.source==='interpolated');
    if(!gap || i%2)line(...zoom(a.xy_m),...zoom(b.xy_m));
  }
  for(const p of frames.filter(p=>p.source==='manual')){
    const [u,v]=zoom(p.xy_m);
    dot(u,v,9,inks.manual);
    c.fillStyle=inks.manual;c.font='bold 24px system-ui';
    c.fillText(String(p.frame),u-21,v+(p.frame===657?-23:40));
  }
  dot(...zoom(row.xy_m),17,'white');dot(...zoom(row.xy_m),12,ink);
}

addEventListener('cv3d-theme',theme);

export function drawPath(index,ctx,colors){
  if(!frames)return;
  const row=frames[index];
  court(row);
  el('positionSource').textContent=labels[row.source];
  el('positionSource').style.color=inks[row.source];
  el('positionXY').textContent='X '+row.xy_m[0].toFixed(2)+' m   Y '+row.xy_m[1].toFixed(2)+' m';
  el('footWarning').textContent=row.uncertain?'Side uncertain':row.swapped?'Sides realigned to ankle track':'';
  for(const [j,side] of ['left','right'].entries()){
    const foot=row[side];
    const state=foot.review==='grounded'?'reviewed contact':foot.review==='raised'?'reviewed raised':
      foot.visibility<.5?'low visibility':foot.automatic?'possible contact':'unconfirmed';
    el(side+'Foot').textContent=(j?'Right foot: ':'Left foot: ')+state;
    if(!el('shoes').checked)continue;
    ctx.save();
    const [a,b]=[foot.heel,foot.forefoot].map(q=>q.map(v=>2*v+1));
    ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);
    ctx.lineWidth=8;ctx.strokeStyle='#18273b';ctx.stroke();
    ctx.strokeStyle=colors[j];ctx.lineWidth=4;ctx.stroke();
    for(const point of [a,b]){
      ctx.beginPath();ctx.arc(...point,6,0,Math.PI*2);
      ctx.fillStyle=colors[j];ctx.fill();ctx.strokeStyle='#18273b';ctx.lineWidth=2;ctx.stroke();
    }
    ctx.restore();
  }
}
