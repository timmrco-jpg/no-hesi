/* No Hesi : rendu, route, nuit, garage 3D, trafic */
const REN=new THREE.WebGLRenderer({canvas:$('#gl'),antialias:true,alpha:true,powerPreference:'high-performance'});
REN.setClearColor(0,0);
const scene=new THREE.Scene();scene.fog=new THREE.Fog(0xffcf9a,35,330);
const cam=new THREE.PerspectiveCamera(62,1,.05,2200);
const hemi=new THREE.HemisphereLight(0xffffff,0x444444,.8);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffffff,.85);sun.position.set(-.6,1,.35);scene.add(sun);
const pSpot=new THREE.SpotLight(0xfff1d0,0,95,.42,.55,1.1);const pSpotT=new THREE.Object3D();
const M4=new THREE.Matrix4(),Q=new THREE.Quaternion(),V=new THREE.Vector3(),V2=new THREE.Vector3(),SC=new THREE.Vector3();
function glowTex(w,h,stops){const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d'),g=x.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2);stops.forEach(([o,s])=>g.addColorStop(o,s));x.fillStyle=g;x.fillRect(0,0,w,h);return new THREE.CanvasTexture(c)}
const GLOW=glowTex(64,64,[[0,'rgba(255,255,255,1)'],[.25,'rgba(255,255,255,.7)'],[1,'rgba(255,255,255,0)']]);
const POOLM=new THREE.MeshBasicMaterial({map:glowTex(64,64,[[0,'rgba(255,240,200,.9)'],[.5,'rgba(255,230,180,.35)'],[1,'rgba(255,230,180,0)']]),transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,color:0xffe9b8,opacity:.55});
const POOLG=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);

let NIGHT=false;

/* ---------- Tracé de l'autoroute : courbure par morceaux (lignes droites, raccords, virages) ---------- */
const RW=17.6,RH=RW/2,EDGE=8.84;
const PATH={ds:2,pts:[],q:[],len:0,dir:1};
function pathReset(seed){PATH.pts=[{x:0,z:0,h:0,k:0}];PATH.q=[{len:260,k0:0,k1:0}];PATH.dir=Math.random()<.5?1:-1;PATH.len=0}
function pathPiece(){
 const R=rnd(320,820),k=PATH.dir/R;PATH.dir*=Math.random()<.78?-1:1;const ramp=rnd(70,110),hold=rnd(80,260),str=rnd(120,380);
 PATH.q.push({len:ramp,k0:0,k1:k},{len:hold,k0:k,k1:k},{len:ramp,k0:k,k1:0},{len:str,k0:0,k1:0})}
function pathEnsure(s){
 while(PATH.len<s){if(!PATH.q.length)pathPiece();const pc=PATH.q[0],ds=PATH.ds;pc.u=(pc.u||0)+ds;const t=Math.min(1,pc.u/pc.len),k=lerp(pc.k0,pc.k1,t);
  const p=PATH.pts[PATH.pts.length-1],h=p.h+k*ds;PATH.pts.push({x:p.x+Math.sin(h)*ds,z:p.z-Math.cos(h)*ds,h,k});PATH.len+=ds;if(pc.u>=pc.len)PATH.q.shift()}}
const PT={x:0,z:0,h:0,k:0};
function pathAt(s,o){o=o||PT;s=Math.max(0,s);pathEnsure(s+4);const f=s/PATH.ds,i=Math.floor(f),t=f-i,a=PATH.pts[i],b=PATH.pts[i+1]||a;
 o.x=lerp(a.x,b.x,t);o.z=lerp(a.z,b.z,t);o.h=lerp(a.h,b.h,t);o.k=lerp(a.k,b.k,t);return o}
/* position monde d'un point (s,d) de la route ; d>0 = à droite */
function roadPos(s,d,o){const p=pathAt(s,o);p.x+=Math.cos(p.h)*d;p.z+=Math.sin(p.h)*d;return p}
/* projette (x,z) sur la route en partant de s0 */
function roadProject(x,z,s0){let s=s0;const p={x:0,z:0,h:0,k:0};for(let i=0;i<4;i++){pathAt(s,p);s+=(x-p.x)*Math.sin(p.h)-(z-p.z)*Math.cos(p.h)}pathAt(s,p);return{s,d:(x-p.x)*Math.cos(p.h)+(z-p.z)*Math.sin(p.h),h:p.h,k:p.k}}

/* ---------- Revêtement ---------- */
const roadCan=document.createElement('canvas');roadCan.width=512;roadCan.height=1024;
{const x=roadCan.getContext('2d'),pm=512/RW,py=1024/24;x.fillStyle='#6f7077';x.fillRect(0,0,512,1024);x.fillStyle='#45474f';x.fillRect(1.6*pm,0,14.4*pm,1024);
 for(let i=0;i<1600;i++){x.fillStyle=Math.random()<.5?'rgba(0,0,0,.12)':'rgba(255,255,255,.06)';x.fillRect(Math.random()*512,Math.random()*1024,2,2)}
 x.fillStyle='rgba(0,0,0,.08)';for(const lx of LANES)for(const d of[-.85,.85])x.fillRect((lx+RH+d)*pm-9,0,18,1024);
 x.fillStyle='#f4f4f0';for(const ex of[1.6,16])x.fillRect(ex*pm-2.5,0,5,1024);
 for(const k of[1,2,3]){const lx=(1.6+3.6*k)*pm;x.fillRect(lx-2.5,0,5,6*py);x.fillRect(lx-2.5,12*py,5,6*py)}}
const roadTex=new THREE.CanvasTexture(roadCan);roadTex.wrapT=THREE.RepeatWrapping;roadTex.anisotropy=REN.capabilities.getMaxAnisotropy();
const roadM=new THREE.MeshToonMaterial({map:roadTex,gradientMap:gmap});
const grassM=new THREE.MeshToonMaterial({color:0x9fb455,gradientMap:gmap});
const ground=new THREE.Mesh(new THREE.PlaneGeometry(3000,3000).rotateX(-Math.PI/2),grassM);ground.position.y=-.03;scene.add(ground);
const lampM=new THREE.MeshBasicMaterial({color:0xfff0c0});
const signCan=document.createElement('canvas');signCan.width=512;signCan.height=176;
{const x=signCan.getContext('2d');x.fillStyle='#1f7a4a';x.fillRect(0,0,512,176);x.strokeStyle='#fff';x.lineWidth=8;x.strokeRect(10,10,492,156);x.fillStyle='#fff';x.font='bold 64px Arial, sans-serif';x.textAlign='center';x.fillText('SORTIE 4',256,82);x.font='bold 40px Arial, sans-serif';x.fillText('Kaigan  →',256,140)}
const signM=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(signCan)});

/* ---------- Tronçons de 100 m construits à la demande ---------- */
const CHL=100,CHUNKS=new Map();const chunkRoot=new THREE.Group();scene.add(chunkRoot);
const TREEK=(()=>{const a=mkK();part(a,new THREE.CylinderGeometry(.22,.3,1.4,5),0x7a4e2d,0,.7,0,0);part(a,new THREE.ConeGeometry(1.5,3.2,6),0x2f8f4e,0,2.7,0,.06);part(a,new THREE.ConeGeometry(1.05,2.4,6),0x3fa45c,0,4.1,0,.06);
 const b=mkK();part(b,new THREE.CylinderGeometry(.22,.3,1.8,5),0x7a4e2d,0,.9,0,0);part(b,new THREE.IcosahedronGeometry(1.7,0),0x5cb24a,0,3,0,.06);return[a,b]})();
const MT=new THREE.Matrix4(),QY=new THREE.Quaternion(),UPV=new THREE.Vector3(0,1,0);
function placeK(K,src,x,y,z,rot,s){MT.compose(V.set(x,y,z),QY.setFromAxisAngle(UPV,rot),SC.set(s,s,s));for(const key of['b','o'])for(const g of src[key]){const c=g.clone();c.applyMatrix4(MT);K[key].push(c)}}
function stripQuads(P,C,s0,s1,d,y0,y1,col){C3.set(col);const r=C3.r,g=C3.g,b=C3.b,A={},B={};for(let s=s0;s<s1-.01;s+=PATH.ds){roadPos(s,d,A);const a={x:A.x,z:A.z};roadPos(s+PATH.ds,d,B);
  P.push(a.x,y0,a.z,B.x,y0,B.z,B.x,y1,B.z,a.x,y0,a.z,B.x,y1,B.z,a.x,y1,a.z,a.x,y0,a.z,B.x,y1,B.z,B.x,y0,B.z,a.x,y0,a.z,a.x,y1,a.z,B.x,y1,B.z);for(let i=0;i<12;i++)C.push(r,g,b)}}
function railK(K,s0,s1,sx){const P=[],C=[],d=sx*8.95;for(const dd of[d-.06,d+.06])stripQuads(P,C,s0,s1,dd,.48,.76,0xd3d6dc);
 const T={},U={};for(let s=s0;s<s1-.01;s+=PATH.ds){roadPos(s,d-.06,T);const a={x:T.x,z:T.z};roadPos(s,d+.06,T);const b={x:T.x,z:T.z};roadPos(s+PATH.ds,d-.06,U);const c={x:U.x,z:U.z};roadPos(s+PATH.ds,d+.06,U);
  P.push(a.x,.76,a.z,U.x,.76,U.z,c.x,.76,c.z,a.x,.76,a.z,b.x,.76,b.z,U.x,.76,U.z);for(let i=0;i<6;i++)C.push(.86,.87,.89)}
 const g=rawGeo(P,C);K.b.push(g);K.o.push(inflate(new Float32Array(P),.03))}
function buildChunk(ci){
 const s0=ci*CHL,s1=s0+CHL;pathEnsure(s1+10);const grp=new THREE.Group(),K=mkK(),T={};
 // revêtement
 const P=[],UV=[];for(let s=s0;s<s1-.01;s+=PATH.ds){const a=roadPos(s,-RH,{}),b=roadPos(s,RH,{}),c=roadPos(s+PATH.ds,-RH,{}),d=roadPos(s+PATH.ds,RH,{}),v0=s/24,v1=(s+PATH.ds)/24;
  P.push(a.x,0,a.z,d.x,0,d.z,c.x,0,c.z,a.x,0,a.z,b.x,0,b.z,d.x,0,d.z);UV.push(0,v0,1,v1,0,v1,0,v0,1,v0,1,v1)}
 const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.Float32BufferAttribute(P,3));rg.setAttribute('uv',new THREE.Float32BufferAttribute(UV,2));rg.computeVertexNormals();
 const rm=new THREE.Mesh(rg,roadM);rm.position.y=.002;grp.add(rm);
 for(const sx of[-1,1])railK(K,s0,s1,sx);
 const post=mkK();part(post,BOX(.14,.75,.14),0x9aa0a8,0,.375,0,0);
 for(let s=s0;s<s1;s+=5)for(const sx of[-1,1]){roadPos(s,sx*8.95,T);placeK(K,post,T.x,0,T.z,-T.h,1)}
 // lampadaires
 const pole=[mkK(),mkK()],lamp=[];for(const[i,sx]of[[0,-1],[1,1]]){part(pole[i],new THREE.CylinderGeometry(.13,.17,8,6),0x8d939c,0,4,0,.03);part(pole[i],BOX(2.4,.14,.14),0x8d939c,-sx*1.15,8,0,.03)}
 const LK_=mkK(),pools=[];
 for(let s=s0+((ci*45)%45);s<s1;s+=45){const sx=(Math.floor(s/45)%2)?1:-1,i=sx>0?1:0;roadPos(s,sx*10.6,T);placeK(K,pole[i],T.x,0,T.z,-T.h,1);
  const hx=T.x-Math.cos(T.h)*sx*2.1,hz=T.z-Math.sin(T.h)*sx*2.1;const lg=BOX(.9,.16,.4);lg.rotateY(-T.h);lg.translate(hx,7.88,hz);LK_.l.push(paint(lg.toNonIndexed(),0xffffff));
  roadPos(s,sx*8.3,T);pools.push([T.x,T.z,T.h])}
 // arbres
 for(let i=0;i<24;i++){const s=rnd(s0,s1),sx=Math.random()<.5?-1:1,d=sx*rnd(13,72);roadPos(s,d,T);placeK(K,TREEK[Math.random()<.68?0:1],T.x,0,T.z,Math.random()*6.28,rnd(.7,1.7))}
 // portique ou pont de temps en temps
 if(ci>1&&ci%4===2){const s=s0+50;roadPos(s,0,T);const GK=mkK();for(const sx of[-1,1])part(GK,new THREE.CylinderGeometry(.2,.2,7.3,8),0x8d939c,sx*10.3,3.65,0,.03);part(GK,BOX(20.6,.38,.38),0x8d939c,0,7.1,0,.03);part(GK,BOX(6.8,2.4,.14),0x1f7a4a,3.6,6,0,.04);
  placeK(K,GK,T.x,0,T.z,-T.h,1);const tp=new THREE.Mesh(new THREE.PlaneGeometry(6.6,2.27),signM);tp.position.set(T.x+Math.cos(T.h)*3.6+Math.sin(T.h)*.08,6,T.z+Math.sin(T.h)*3.6-Math.cos(T.h)*.08);tp.rotation.y=-T.h;grp.add(tp)}
 if(ci>2&&ci%7===5){const s=s0+40;roadPos(s,0,T);const BK=mkK();part(BK,BOX(44,1.3,8),0xd8d2c4,0,6.8,0,.05);for(const sz of[-1,1])part(BK,BOX(44,.9,.35),0xc4bcaa,0,7.9,sz*3.85,.04);for(const sx of[-1,1])for(const px of[11.6,21])part(BK,BOX(1.5,6.3,1.5),0xc9c2b2,sx*px,3.1,0,.05);placeK(K,BK,T.x,0,T.z,-T.h,1)}
 const G_=geos(K);grp.add(new THREE.Mesh(G_.b,TOON),new THREE.Mesh(G_.o,OUT));if(LK_.l.length)grp.add(new THREE.Mesh(merge(LK_.l),lampM));
 const pm=new THREE.InstancedMesh(POOLG,POOLM,Math.max(1,pools.length));pools.forEach(([x,z,h],i)=>{M4.compose(V.set(x,.04,z),QY.setFromAxisAngle(UPV,-h),SC.set(9,1,11));pm.setMatrixAt(i,M4)});pm.count=pools.length;pm.visible=NIGHT;grp.add(pm);
 grp.userData.pools=pm;chunkRoot.add(grp);return grp}
function dropChunk(ci){const g=CHUNKS.get(ci);if(!g)return;chunkRoot.remove(g);g.traverse(o=>{if(o.geometry&&o.geometry!==POOLG)o.geometry.dispose()});CHUNKS.delete(ci)}
function clearChunks(){for(const k of[...CHUNKS.keys()])dropChunk(k)}
function updChunks(s,ahead){const a=Math.max(0,Math.floor((s-60)/CHL)),b=Math.floor((s+(ahead||480))/CHL);
 for(const k of[...CHUNKS.keys()])if(k<a||k>b)dropChunk(k);let built=0;for(let ci=a;ci<=b;ci++)if(!CHUNKS.has(ci)&&built<2){CHUNKS.set(ci,buildChunk(ci));built++}}
function setPoolsVisible(v){for(const g of CHUNKS.values())g.userData.pools.visible=v}
function initScenery(s){pathEnsure(s+700);clearChunks();for(let i=0;i<8;i++)updChunks(s,480)}
function updScenery(){ground.position.set(P.x,-.03,P.z);far.position.set(P.x,0,P.z);updChunks(P.s,480)}

/* ---------- Trafic (suit les voies) ---------- */
let TV=[],TWT=0;
function buildTrafficModels(){TV=[];TWT=0;for(const t of TRAF){const n=t.paint?3:1;for(let k=0;k<n;k++){const m=trafficModel(t,pick(TCOL));m.wt=t.wt/n;TV.push(m);TWT+=m.wt}}}
function pickV(){let x=Math.random()*TWT;for(const v of TV)if((x-=v.wt)<0)return v;return TV[0]}
const EMPTY=new THREE.BufferGeometry(),BLG=new THREE.BoxGeometry(.16,.14,.16);
const TP=[],NT=36;
for(let i=0;i<NT;i++){const g=new THREE.Group(),t={g,on:false,b:new THREE.Mesh(EMPTY,TOON),o:new THREE.Mesh(EMPTY,OUT),sh:new THREE.Mesh(SHG,SHM),pool:new THREE.Mesh(POOLG,POOLM),bl:[[],[]]};
 t.sh.position.y=.02;t.pool.visible=false;g.add(t.b,t.o,t.sh,t.pool);for(let s=0;s<2;s++)for(let k=0;k<2;k++){const m=new THREE.Mesh(BLG,BLINK);m.visible=false;g.add(m);t.bl[s].push(m)}
 g.visible=false;scene.add(g);TP.push(t)}
const GLOWN=NT*4+4,glowPos=new Float32Array(GLOWN*3),glowCol=new Float32Array(GLOWN*3);
const glowGeo=new THREE.BufferGeometry();glowGeo.setAttribute('position',new THREE.BufferAttribute(glowPos,3));glowGeo.setAttribute('color',new THREE.BufferAttribute(glowCol,3));
const GLOWP=new THREE.Points(glowGeo,new THREE.PointsMaterial({size:1.5,map:GLOW,vertexColors:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}));GLOWP.frustumCulled=false;GLOWP.visible=false;scene.add(GLOWP);
function updGlow(){if(!NIGHT)return;let n=0;const put=(x,y,z,r,g,b)=>{glowPos[n*3]=x;glowPos[n*3+1]=y;glowPos[n*3+2]=z;glowCol[n*3]=r;glowCol[n*3+1]=g;glowCol[n*3+2]=b;n++};
 for(const t of TP){if(!t.on){for(let k=0;k<4;k++)put(0,-50,0,0,0,0);continue}const v=t.v_;for(const sx of[-1,1]){t.g.localToWorld(V.set(sx*v.hl[0],v.hl[1],v.hl[2]));put(V.x,V.y,V.z,1,.9,.65);t.g.localToWorld(V.set(sx*v.tl[0],v.tl[1],v.tl[2]));put(V.x,V.y,V.z,1,.12,.1)}}
 if(PC&&PC.D){const D=PC.D,b=G.braking?1:.55;for(const sx of[-1,1]){PC.body.localToWorld(V.set(sx*D.W*.32,D.hood-.12,D.z0-.08));put(V.x,V.y,V.z,1,.9,.65);PC.body.localToWorld(V.set(sx*D.W*.3,D.deck-.13,D.z1+.08));put(V.x,V.y,V.z,b,.1*b,.08*b)}}
 while(n<GLOWN)put(0,-50,0,0,0,0);glowGeo.attributes.position.needsUpdate=true;glowGeo.attributes.color.needsUpdate=true}
function clearTraffic(){for(const t of TP){t.on=false;t.g.visible=false}}
function laneFree(nl,t){const ld=LANES[nl];for(const u of TP){if(!u.on||u===t)continue;if((u.lane===nl||Math.abs(u.d-ld)<2.2)&&Math.abs(u.s-t.s)<(u.len+t.len)/2+10)return false}
 if(G.mode==='run'){const ds=t.s-P.s;if(Math.abs(P.d-ld)<2.8&&ds>-32&&ds<7)return false}return true}
function spawn(s){const t=TP.find(t=>!t.on);if(!t||!TV.length)return false;const v=pickV();let lane=Math.floor(Math.random()*4);if(v.truck&&lane<2)lane+=2;
 let cnt=0;for(const u of TP){if(!u.on)continue;const ds=Math.abs(u.s-s);if(u.lane===lane&&ds<(v.len+u.len)/2+14)return false;if(ds<13)cnt++}if(cnt>=3)return false;
 Object.assign(t,{on:true,v_:v,lane,d:LANES[lane],s,w:v.w,len:v.len,truck:v.truck,passed:false,chg:false,blink:0,lcT:rnd(2,8),hit:false,hvx:0,hvz:0,hspin:0,hh:0});
 t.base=v.truck?rnd(14,19):15+(3-lane)*2.4+rnd(0,4);t.v=t.base;
 t.b.geometry=v.geo.b;t.o.geometry=v.geo.o;t.sh.scale.set(v.w*1.3,1,v.len*1.12);t.pool.scale.set(4.5,1,15);t.pool.position.set(0,.04,-v.len/2-8);t.pool.visible=NIGHT;
 for(let s_=0;s_<2;s_++)for(let k=0;k<2;k++)t.bl[s_][k].position.set((s_?1:-1)*(v.w/2-.02),v.truck?1:.72,(k?1:-1)*(v.len/2-.25));
 placeTraffic(t,0);t.g.visible=true;return true}
function placeTraffic(t,yaw){roadPos(t.s,t.d,T0);t.x=T0.x;t.z=T0.z;t.h=T0.h+yaw;t.g.position.set(t.x,0,t.z);t.g.rotation.set(0,-t.h,0)}
const T0={x:0,z:0,h:0,k:0};
function updTraffic(dt,collide){
 const kmh=Math.abs(P.v)*3.6,wreck=G.mode==='crash'||G.mode==='after';
 for(const t of TP){if(!t.on)continue;
  if(t.hit){t.x+=t.hvx*dt;t.z+=t.hvz*dt;t.hvx*=.97;t.hvz*=.97;t.hh+=t.hspin*dt;t.hspin*=.97;t.g.position.set(t.x,0,t.z);t.g.rotation.y=-t.h-t.hh;continue}
  let des=t.base;
  for(const u of TP){if(u===t||!u.on||u.hit)continue;if(Math.abs(u.d-t.d)<2.4){const gap=u.s-t.s-(t.len+u.len)/2;if(gap>0&&gap<16)des=Math.min(des,u.v*(gap<6?.85:1))}}
  if(Math.abs(P.d-t.d)<2.6){const gap=P.s-t.s-(t.len+PC.l)/2;if(gap>0&&gap<(wreck?22:12))des=Math.min(des,wreck?0:Math.max(0,P.v*.9))}
  t.v+=(des-t.v)*Math.min(1,dt*2);t.s+=t.v*dt;
  if(!t.chg){t.lcT-=dt;if(t.lcT<=0){t.lcT=rnd(3,9);if(Math.random()<.55){const nl=t.lane+(Math.random()<.5?-1:1);if(nl>=0&&nl<4&&!(t.truck&&nl<2)&&laneFree(nl,t)){t.chg=true;t.blink=1.1;t.lane=nl}}}}
  else if(t.blink>0)t.blink-=dt;
  else{const td=LANES[t.lane],dd=td-t.d,st=2.6*dt;if(Math.abs(dd)<=st){t.d=td;t.chg=false}else t.d+=Math.sign(dd)*st}
  const side=t.chg?Math.sign(LANES[t.lane]-t.d):0,on=t.chg&&(G.time*3.4%1<.5);
  for(let k=0;k<2;k++){t.bl[0][k].visible=on&&side<0;t.bl[1][k].visible=on&&side>0}
  placeTraffic(t,t.chg&&t.blink<=0?side*.05:0);
  if(t.s<P.s-45||t.s>P.s+420){t.on=false;t.g.visible=false;continue}
  if(collide&&!t.hit){
   if(obbHit(P.x,P.z,P.h,PC.l/2*.94,PC.w/2*.92,t.x,t.z,t.h,t.len/2*.94,t.w/2*.92)){crash(t);return}
   if(!t.passed&&t.s<P.s){t.passed=true;const ew=(PC.w*Math.abs(Math.cos(P.rel))+PC.l*Math.abs(Math.sin(P.rel)))/2,gap=Math.abs(t.d-P.d)-ew-t.w/2;if(gap<1.7&&kmh>90)nearMiss(t,gap)}
   if(t.passed&&t.s>P.s+2)t.passed=false}
 }}
function obbHit(ax,az,ah,al,aw,bx,bz,bh,bl,bw){const A=[[Math.sin(ah),-Math.cos(ah)],[Math.cos(ah),Math.sin(ah)]],B=[[Math.sin(bh),-Math.cos(bh)],[Math.cos(bh),Math.sin(bh)]],dx=bx-ax,dz=bz-az;
 for(const n of[A[0],A[1],B[0],B[1]]){const pr=(u,l)=>Math.abs(u[0]*n[0]+u[1]*n[1])*l;const ra=pr(A[0],al)+pr(A[1],aw),rb=pr(B[0],bl)+pr(B[1],bw);if(Math.abs(dx*n[0]+dz*n[1])>ra+rb)return false}return true}
const far=new THREE.Group();scene.add(far);
const mtnM=new THREE.MeshToonMaterial({color:0xc9788a,gradientMap:gmap,fog:false});
const snowM=new THREE.MeshToonMaterial({color:0xffffff,gradientMap:gmap,fog:false});
const sunM=new THREE.MeshBasicMaterial({color:0xfff1b8,fog:false});
{let sd=7;const r=()=>(sd=(sd*16807)%2147483647)/2147483647;
 for(let i=0;i<34;i++){const R=140+r()*160,h=80+r()*130,an=i/34*6.283+r()*.12,dd=820+r()*300,x=Math.cos(an)*dd,z=Math.sin(an)*dd;
  const m=new THREE.Mesh(new THREE.ConeGeometry(R,h,5+Math.floor(r()*3)),mtnM);m.position.set(x,h/2-4,z);m.rotation.y=r()*3;far.add(m);
  if(h>150){const s=new THREE.Mesh(new THREE.ConeGeometry(R*.3,h*.3,5),snowM);s.position.set(x,h*.85-4,z);s.rotation.y=m.rotation.y;far.add(s)}}
 const sd2=new THREE.Mesh(new THREE.CircleGeometry(40,24),sunM);sd2.position.set(-230,140,-1000);far.add(sd2);
 for(let i=0;i<10;i++){const K=mkK(),n=3+Math.floor(r()*3);for(let j=0;j<n;j++){const s=10+r()*14;part(K,new THREE.IcosahedronGeometry(s,0),0xffffff,j*15-n*7,r()*6,r()*8,0)}
  const m=new THREE.Mesh(geos(K).b,TOONF);m.position.set(-900+i*190+r()*80,110+r()*110,-600-r()*400);far.add(m)}}
const AMB={
 soir:{n:'Coucher de soleil',top:'#ff6a5b',bot:'#ffd9a0',fog:0xffcf9a,hs:0xffe3c4,hg:0x6a4a5a,hi:.8,dc:0xffc896,di:.8,gr:0x7a9444,mt:0xc9788a,sun:0xfff1b8,lamp:0xfff0c0},
 jour:{n:'Plein midi',top:'#2f9bff',bot:'#c9efff',fog:0xc9efff,hs:0xe6f6ff,hg:0x7a6a50,hi:.8,dc:0xffffff,di:.85,gr:0x78c25a,mt:0x8db3d6,sun:0xfffbe0,lamp:0xdddddd},
 nuit:{n:'Nuit',top:'#070b2a',bot:'#2a2f73',fog:0x1f2460,hs:0x6f7ae0,hg:0x141228,hi:.5,dc:0x8f9ff0,di:.22,gr:0x1d3a31,mt:0x1c2050,sun:0xf2f0ff,lamp:0xffe27a,night:1},
};
function setAmb(k){const a=AMB[k],ds=document.documentElement.style;ds.setProperty('--top',a.top);ds.setProperty('--bot',a.bot);scene.fog.color.setHex(a.fog);hemi.color.setHex(a.hs);hemi.groundColor.setHex(a.hg);hemi.intensity=a.hi;
 sun.color.setHex(a.dc);sun.intensity=a.di;grassM.color.setHex(a.gr);mtnM.color.setHex(a.mt);sunM.color.setHex(a.sun);lampM.color.setHex(a.lamp);
 NIGHT=!!a.night;pSpot.intensity=NIGHT?2.4:0;setPoolsVisible(NIGHT);GLOWP.visible=NIGHT;for(const t of TP)t.pool.visible=NIGHT;if(PC&&PC.pool)PC.pool.visible=NIGHT}
/* ---------- Garage 3D ---------- */
const gscene=new THREE.Scene();gscene.background=new THREE.Color(0x120f1a);gscene.fog=new THREE.Fog(0x120f1a,14,34);
gscene.add(new THREE.HemisphereLight(0xe8e0ff,0x2a2236,.75));
{const d=new THREE.DirectionalLight(0xffffff,.65);d.position.set(.4,1,.8);gscene.add(d)}
const gSpot=new THREE.SpotLight(0xffffff,0,30,.5,.5,1);gSpot.position.set(0,9,0);gscene.add(gSpot,gSpot.target);
{const c=document.createElement('canvas');c.width=c.height=512;const x=c.getContext('2d');x.fillStyle='#3b3946';x.fillRect(0,0,512,512);
 for(let i=0;i<2500;i++){x.fillStyle=Math.random()<.5?'rgba(0,0,0,.07)':'rgba(255,255,255,.05)';x.fillRect(Math.random()*512,Math.random()*512,3,3)}
 x.strokeStyle='rgba(0,0,0,.18)';x.lineWidth=3;for(let i=0;i<=512;i+=128){x.beginPath();x.moveTo(i,0);x.lineTo(i,512);x.stroke();x.beginPath();x.moveTo(0,i);x.lineTo(512,i);x.stroke()}
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(6,6);
 gscene.add(new THREE.Mesh(new THREE.PlaneGeometry(40,40).rotateX(-Math.PI/2),new THREE.MeshToonMaterial({map:t,gradientMap:gmap})))}
const gTurn=new THREE.Group();gscene.add(gTurn);
{const K=mkK();part(K,new THREE.CylinderGeometry(3.3,3.3,.08,40),0x3a3a42,0,.04,0,.03);part(K,new THREE.CylinderGeometry(3.05,3.05,.09,40),0x4a4a54,0,.045,0,0);
 for(const sx of[-1,1])part(K,BOX(.12,.012,7),0xffd400,sx*4.2,.01,0,0);const G_=geos(K);gTurn.add(new THREE.Mesh(G_.b,TOON),new THREE.Mesh(G_.o,OUT))}
{const K=mkK();
 part(K,BOX(30,9,.4),0x2b2636,0,4.5,-9,0);part(K,BOX(.4,9,30),0x26212f,-11,4.5,0,0);part(K,BOX(.4,9,30),0x26212f,11,4.5,0,0);
 part(K,BOX(30,.5,.5),0x3a3a40,0,8.6,-8.7,0);for(let i=0;i<5;i++)part(K,BOX(.4,.4,20),0x3a3a40,-8+i*4,8.7,1,0);
 for(let i=0;i<14;i++)part(K,BOX(.08,.08,9),0x3a3446,-10.75,.6+i*.6,-2,0);
 part(K,BOX(2.2,1.1,.8),0xc0392b,-7.5,.55,-8.3,.03);for(let i=0;i<3;i++)part(K,BOX(2,.04,.05),0x8a2a20,-7.5,.3+i*.3,-7.88,0);part(K,BOX(2.4,.08,.9),0x2a2a2e,-7.5,1.14,-8.3,.02);
 part(K,BOX(3.5,.12,1.2),0x8a6a4a,6.5,1,-8.2,.03);for(const sx of[-1,1])part(K,BOX(.12,1,1),0x55555c,6.5+sx*1.6,.5,-8.2,0);part(K,BOX(.4,.3,.3),0x2f6fd6,5.6,1.2,-8.2,.02);part(K,BOX(.6,.4,.4),0xd9b44a,7.4,1.26,-8.2,.02);
 for(let j=0;j<2;j++)for(let i=0;i<4;i++)part(K,new THREE.TorusGeometry(.42,.18,6,12).rotateX(Math.PI/2),0x1e1e22,-9.2+j*1.1,.18+i*.36,-5+j*.3,.02);
 part(K,new THREE.CylinderGeometry(.45,.45,1.2,12),0x2f6fd6,9.4,.6,-6,.03);part(K,new THREE.CylinderGeometry(.45,.45,1.2,12),0xc0392b,9.4,.6,-4.9,.03);
 for(let i=0;i<3;i++)part(K,BOX(4,.08,.8),0x6a6a72,-6,2.4+i*1.1,-8.5,0);for(let i=0;i<6;i++)part(K,BOX(.5,.45,.5),[0xc0392b,0x2f6fd6,0xd9b44a,0x3ccf6e][i%4],-7.6+i*.6,2.7+(i%3)*1.1,-8.5,.02);
 const G_=geos(K);gscene.add(new THREE.Mesh(G_.b,TOON),new THREE.Mesh(G_.o,OUT));
 const NK=mkK();lit(NK.l,BOX(14,.08,.08),0xff2e88,0,7.6,-8.75);lit(NK.l,BOX(14,.08,.08),0x29e6ff,0,3.2,-8.75);for(const sx of[-1,1]){lit(NK.l,BOX(.08,.08,14),sx<0?0xff2e88:0x29e6ff,sx*10.75,6.5,-1);lit(NK.l,BOX(3,.1,.3),0xf4eeff,sx*3,8.3,0)}
 gscene.add(new THREE.Mesh(merge(NK.l),LIT));for(const[c,x]of[[0xff2e88,-7],[0x29e6ff,7]]){const pl=new THREE.PointLight(c,.9,16);pl.position.set(x,4,-6);gscene.add(pl)}}
{const c=document.createElement('canvas');c.width=1024;c.height=256;const x=c.getContext('2d');x.fillStyle='#141414';x.fillRect(0,0,1024,256);x.font='italic 900 130px Unbounded, Rubik, Arial, sans-serif';x.textAlign='center';x.textBaseline='middle';
 x.shadowColor='#ff2e88';x.shadowBlur=36;x.fillStyle='#ffe3f1';x.fillText('NO HESI',512,138);
 const m=new THREE.Mesh(new THREE.PlaneGeometry(7,1.75),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c)}));m.position.set(0,5.6,-8.78);gscene.add(m);
 setTimeout(()=>{if(document.fonts)document.fonts.ready.then(()=>{x.fillStyle='#141414';x.fillRect(0,0,1024,256);x.fillStyle='#ffe3f1';x.fillText('NO HESI',512,138);m.material.map.needsUpdate=true})},50)}
