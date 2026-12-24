import * as T from './vendor/three/three.module.js';

const V=(...a)=>new T.Vector3(...a);
const tau=2*Math.PI;
const navy=0x142e47, steel=0x536879, orange=0xf4501b, white=0xf8f8f2;
const cube=new T.BoxGeometry(),cylinder=new T.CylinderGeometry(1,1,1,10);
const Y=V(0,1,0);
function batch(group){
  const parts=new Map();
  function add(shape,color,point,size,rotation){
    const id=shape.id+':'+color;
    if(!parts.has(id))parts.set(id,{shape,color,mats:[]});
    parts.get(id).mats.push(new T.Matrix4().compose(point,rotation||new T.Quaternion(),size));
  }
  function box(x,y,z,w,d,h,c){add(cube,c,V(x,y,z),V(w,d,h))}
  function bar(a,b,r,c,beam=false){
    const p=V(...a),q=V(...b),v=q.clone().sub(p);
    add(beam?cube:cylinder,c,p.lerp(q,.5),V(r,v.length(),r),new T.Quaternion().setFromUnitVectors(Y,v.normalize()));
  }
  function finish(){
    for(const {shape,color,mats} of parts.values()){
      const mat=new T.MeshStandardMaterial({color,roughness:.65,metalness:color===steel?.5:0});
      const m=new T.InstancedMesh(shape,mat,mats.length);
      mats.forEach((v,i)=>m.setMatrixAt(i,v));group.add(m);
    }
  }
  return {box,bar,finish};
}
function basket(){
  const rig=new T.Group(),{box,bar,finish}=batch(rig);
  // Portable padded counterweight, twin cantilever arms and tension braces.
  box(-2.14,0,.35,1.96,1.32,.62,navy);
  box(-1.32,0,1.09,.49,1.15,2.06,navy);
  box(-1.067,0,1.09,.025,1.07,1.98,0x244864);
  for(const s of [-1,1]){
    for(const x of [-2.84,-1.47])bar([x,s*.49,.125],[x,s*.7,.125],.12,0x192331);
    const y=s*.31;
    bar([-1.62,y,.46],[-.96,y,2.93],.145,steel,true);
    bar([-2.84,y,.65],[-1.02,y,2.73],.048,steel);
    bar([-.98,y,2.92],[1.14,y,3.2],.109,steel,true);
    bar([-1.02,y,2.55],[1.13,y,3.02],.073,steel,true);
    bar([-.51,y,2.98],[1.13,s*.72,3.88],.028,steel);
    bar([1.13,s*.78,3],[1.13,s*.78,3.92],.045,steel,true);
    box(1.13,y,3.16,.1,.18,.32,steel);
  }
  const glass=new T.Mesh(new T.BoxGeometry(.016,1.8,1.05),new T.MeshPhysicalMaterial({
    color:0xb8deea,roughness:.13,transparent:true,opacity:.22,depthWrite:false,clearcoat:1
  }));
  glass.position.set(1.192,0,3.425);rig.add(glass);
  for(const z of [2.91,3.94])box(1.192,0,z,.045,1.82,.036,steel);
  for(const z of [2.96,3.895])box(1.203,0,z,.004,1.72,.046,white);
  for(const z of [3.05,3.5])box(1.205,0,z,.005,.59,.048,white);
  for(const s of [-1,1]){
    box(1.19,s*.89,3.425,.044,.039,1.05,steel);
    box(1.203,s*.84,3.425,.004,.046,.97,white);
    box(1.205,s*.271,3.275,.005,.048,.45,white);
    box(1.19,s*.883,3.08,.105,.085,.38,navy);
  }
  box(1.19,0,2.915,.11,1.84,.086,navy);
  box(1.224,0,3.041,.046,.23,.17,orange);
  box(1.302,0,3.04,.17,.148,.037,orange);
  for(const s of [-1,1]){
    bar([1.235,s*.071,2.98],[1.43,s*.171,3.04],.012,orange);
    for(const z of [2.99,3.099])bar([1.244,s*.09,z],[1.26,s*.09,z],.011,steel);
  }
  const ring=new T.Mesh(new T.TorusGeometry(.235,.0095,12,96),new T.MeshStandardMaterial({color:orange,metalness:.28,roughness:.34}));
  ring.position.set(1.585,0,3.0405);rig.add(ring);
  const levels=[.233,.212,.176,.144,.127,.121,.126,.136];
  function knot(j,i){
    const a=tau*(i+.5*(j%2))/12,r=levels[j];
    return [1.585+r*Math.cos(a),r*Math.sin(a),3.028-.061*j];
  }
  for(let i=0;i<12;i++){
    const [x,y,z]=knot(0,i);bar([x,y,z+.014],[x,y,z-.012],.005,orange);
    for(let j=0;j<7;j++){
      for(const k of [i,i+(j%2?1:-1)])bar(knot(j,i),knot(j+1,k),j<3?.003:.0024,white);
    }
    bar(knot(7,i),knot(7,i+1),.0025,white);
  }
  finish();return rig;
}

export function gym(scene,length){
  const mid=length/2;
  for(const side of [0,1]){
    const rig=basket();rig.rotation.z=side*Math.PI;rig.name='basket';rig.position.set(side*length,7.5,0);scene.add(rig);
  }
  const hall=new T.Group();
  // Four sides, so the one between the viewer and the court can be left out.
  const side=name=>{const g=new T.Group();g.name=name;hall.add(g);return batch(g)};
  const apron=batch(scene);
  for(const s of [-1,1]){
    apron.box(mid+s*(mid+2.35),7.5,-.07,2.7,18,.14,0x18374c);
    apron.box(mid,7.5+s*8.75,-.07,length+2,.5,.14,0x18374c);
  }
  apron.box(mid,7.5,-.14,length+2,17,.03,0x18374c);
  apron.finish();
  const base=side('base');base.box(mid,7.5,-.105,37,24,.13,0x25445b);base.finish();
  for(const s of [-1,1]){
    const {box,bar,finish}=side(s<0?'near':'far'),end=side(s<0?'left':'right');
    const y=7.5+s*11.85;
    box(mid,y,4.2,37,.2,8.4,0x718598);
    for(let i=0;i<10;i++){
      const x=mid-16.2+i*3.6;
      box(x,y-s*.13,5.87,3.36,.06,2.54,0xc0d9e7);
      box(x,y-s*.2,5.87,.052,.065,2.54,steel);
      box(x,y-s*.2,5.87,3.36,.065,.052,steel);
      box(x-1.8,y-s*.2,4.18,.19,.3,8.36,0x364f62);
    }
    for(const x of [mid-10.6,mid,mid+10.6]){
      for(let j=0;j<4;j++){
        const z=.2+j*.39,cy=7.5+s*(8.8+j*.78);
        box(x,cy,z/2,9.12,.8,z,0x344c60);
        for(let i=-8;i<=8;i++){
          const color=(i+j)%5===0?0x517a95:0x1e486b;
          box(x+i*.53,cy,z+.19,.455,.45,.085,color);
          box(x+i*.53,cy+s*.21,z+.38,.455,.072,.44,color);
          box(x+i*.53,cy,z+.073,.18,.18,.15,steel);
        }
      }
      for(const t of [-1,1]){
        const a=x+t*4.62;
        for(const j of [0,3])bar([a,7.5+s*(8.8+j*.78),.2+j*.39],[a,7.5+s*(8.8+j*.78),1.2+j*.39],.024,steel);
        bar([a,7.5+s*8.8,1.2],[a,7.5+s*11.14,2.37],.026,steel);
      }
    }
    const x=mid+s*18.36;
    end.box(x,7.5,4.2,.22,23.7,8.4,0x919faa);
    for(let j=0;j<23;j++){
      end.box(x-s*.19,j-3.5,1.15,.18,.98,2.3,navy);
      end.box(x-s*.13,j-3.5,5.6,.06,.956,4.2,0x899aa7);
    }
    for(const z of [2.42,3.36,7.83])end.box(x-s*.16,7.5,z,.1,23.65,.085,0x324a5a);
    for(const j of [0,5,10,15])end.box(x-s*.27,j,4.2,.28,.26,8.4,0x374f62);
    end.box(x-s*.21,7.5,3.1,.035,23.7,.075,0xd18a50);
    finish();end.finish();
  }
  scene.add(hall);
  // Leave out every side the viewer at p stands behind.
  hall.openTowards=p=>{
    const dx=p.x-mid,dy=p.y-7.5,out={left:dx<-18,right:dx>18,near:dy<-11.6,far:dy>11.6};
    for(const g of hall.children)g.visible=!out[g.name];
  };
  return hall;
}
