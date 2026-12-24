import * as T from './vendor/three/three.module.js';
import {gym} from './gym.js';
// `length` is the court length the page's data was built on: 26 m, or 28 m for older results.
export function court(scene,renderer,length=26){
  const mid=length/2;
  const c=document.createElement('canvas');c.width=4096;c.height=2304;
  const g=c.getContext('2d');g.scale(c.width/(length+2),c.height/17);
  let seed=19;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  g.fillStyle='#18374c';g.fillRect(0,0,length+2,17);g.translate(1,1);
  g.save();g.beginPath();g.rect(0,0,length,15);g.clip();
  for(let y=0;y<15;y+=.115){
    for(let x=-2*rand();x<length;){
      const w=1.2+rand()*1.7;
      g.fillStyle='hsl('+(31+rand()*5)+' 52% '+(64+rand()*11)+'%)';g.fillRect(x,y,w,.118);
      g.fillStyle='#59360c28';g.fillRect(x,y,w,.003);g.fillRect(x,y,.003,.115);
      for(let i=0;i<10;i++){
        g.fillStyle=rand()<.5?'#fff5ce26':'#59360c10';
        g.fillRect(x+rand()*w*.4,y+rand()*.11,rand()*w*.58,.004);
      }
      for(let i=0;i<32;i++){
        const dy=y+rand()*.115,dx=x+rand()*.33;
        g.beginPath();g.moveTo(dx,dy);
        g.bezierCurveTo(dx+.19,dy+rand()*.017,dx+.5,dy-.012,dx+rand()*(w-.34),dy+.004);
        g.lineWidth=.004;g.strokeStyle=rand()<.5?'#79421222':'#fff3ca29';g.stroke();
      }
      x+=w;
    }
  }
  g.restore();g.strokeStyle='#fffef5';g.lineWidth=.05;
  g.strokeRect(0,0,length,15);
  g.beginPath();g.moveTo(mid,0);g.lineTo(mid,15);g.stroke();
  g.beginPath();g.arc(mid,7.5,1.8,0,Math.PI*2);g.stroke();
  for(let side=0;side<2;side++){
    g.save();if(side){g.translate(length,0);g.scale(-1,1)}
    g.fillStyle='#274d65';g.fillRect(0,5.05,5.8,4.9);g.strokeRect(0,5.05,5.8,4.9);
    g.beginPath();g.arc(5.8,7.5,1.8,-Math.PI/2,Math.PI/2);g.stroke();
    for(const y of [5.05,9.95]){
      for(const x of [1.75,2.6,3.0,3.85,4.7,5.55]){g.fillStyle='#fffcf2';g.fillRect(x,y<7?y-.11:y,.045,.11)}
    }
    g.setLineDash([.34,.235]);g.beginPath();g.arc(5.8,7.5,1.8,Math.PI/2,1.5*Math.PI);g.stroke();g.setLineDash([]);
    g.beginPath();g.arc(1.575,7.5,1.3,-Math.PI/2,Math.PI/2);g.stroke();
    const a=Math.asin(6.6/6.75);
    g.beginPath();g.moveTo(0,.9);g.arc(1.575,7.5,6.75,-a,a);g.lineTo(0,14.1);g.stroke();g.restore();
  }
  // Printed centre mark and baseline lettering stay on the court surface.
  g.save();g.translate(mid,7.5);g.scale(.01,.01);
  g.fillStyle='#19384e';g.beginPath();g.arc(0,0,145,0,2*Math.PI);g.fill();
  g.lineWidth=3;g.strokeStyle='#e2b570';g.beginPath();g.arc(0,0,132,0,2*Math.PI);g.stroke();
  g.textAlign='center';g.fillStyle='#fff9eb';g.font='900 100px Arial';g.fillText('BME',0,24);
  g.font='bold 21px Arial';g.fillText('B A S K E T B A L L',0,61);g.restore();
  for(const s of [-1,1]){
    g.save();g.translate(mid+s*(mid+.37),7.5);g.rotate(-s*Math.PI/2);g.scale(.01,.01);
    g.font='bold 42px Arial';g.fillStyle='#e7e9e9';g.textAlign='center';g.fillText('B M E     B A S K E T B A L L',0,14);g.restore();
  }
  // Broad, soft strips of overhead gym light on the varnish.
  g.save();g.beginPath();g.rect(0,0,length,15);g.clip();
  for(let i=0;i<7;i++){
    const x=(i+.5)*length/7,light=g.createLinearGradient(x-1,0,x+1,0);
    for(const [t,col] of [[0,'#ffffff00'],[.38,'#fff8df18'],[.5,'#fffff53a'],[.62,'#fff8df18'],[1,'#ffffff00']])light.addColorStop(t,col);
    g.fillStyle=light;g.fillRect(x-1,0,2,15);
  }
  g.restore();
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const floor=new T.Mesh(new T.PlaneGeometry(length+2,17),new T.MeshStandardMaterial({map,roughness:.49}));
  floor.name='floor';floor.position.set(mid,7.5,0);floor.receiveShadow=true;scene.add(floor);
  return gym(scene,length);
}

// Theme: the scene background and the ambient light follow the page theme (`--scene-bg`).
// The court, players and camera are untouched; only the surroundings change.
export function cssColor(name,el=document.documentElement){
  return getComputedStyle(el).getPropertyValue(name).trim();
}
const ambient={light:[0xfffaf2,0xd4e0fa,1],dark:[0xfff2e2,0xc8b79f,.9]};
export function themeScene(scene,hemi,redraw){
  const base=hemi?.intensity;
  const apply=()=>{
    const theme=document.documentElement.dataset.theme==='dark'?'dark':'light';
    const bg=cssColor('--scene-bg')||(theme==='dark'?'#1e1a16':'#e6dfd4');
    if(scene.background?.isColor)scene.background.set(bg);else scene.background=new T.Color(bg);
    if(hemi){const [sky,ground,k]=ambient[theme];hemi.color.setHex(sky);hemi.groundColor.setHex(ground);hemi.intensity=base*k}
  };
  apply();
  addEventListener('cv3d-theme',()=>{apply();redraw?.()});
}
