/* No Hesi : modèles (voitures Kenney CC0 repeintes, kits, roues, intérieur) */
const C3=new THREE.Color();
const gmap=new THREE.DataTexture(new Uint8Array([95,95,95,255,175,175,175,255,255,255,255,255]),3,1,THREE.RGBAFormat);
gmap.minFilter=gmap.magFilter=THREE.NearestFilter;gmap.generateMipmaps=false;gmap.needsUpdate=true;
const TOON=new THREE.MeshToonMaterial({vertexColors:true,gradientMap:gmap});
const TOONF=new THREE.MeshToonMaterial({vertexColors:true,gradientMap:gmap,fog:false});
const OUT=new THREE.MeshBasicMaterial({color:0x141414,side:THREE.BackSide});
const LIT=new THREE.MeshBasicMaterial({vertexColors:true});
const FLAME=new THREE.MeshBasicMaterial({color:0x7fe3ff,transparent:true,opacity:.85,blending:THREE.AdditiveBlending,depthWrite:false});
const BLINK=new THREE.MeshBasicMaterial({color:0xffa31a});
const DARK=0x18181c,GLASSC=0x1f2d40;
const mkK=()=>({b:[],o:[],l:[],g:[],n:[],t:[]});
function paint(g,col){C3.set(col);const n=g.attributes.position.count,a=new Float32Array(n*3);for(let i=0;i<n;i++){a[i*3]=C3.r;a[i*3+1]=C3.g;a[i*3+2]=C3.b}g.setAttribute('color',new THREE.BufferAttribute(a,3));return g}
function part(K,geo,col,x,y,z,ol){
 const g=geo.index?geo.toNonIndexed():geo;g.computeBoundingBox();const c=new THREE.Vector3(),s=new THREE.Vector3();g.boundingBox.getCenter(c);g.boundingBox.getSize(s);
 g.translate(-c.x,-c.y,-c.z);
 if(ol){const o=g.clone();o.scale(1+2*ol/Math.max(s.x,.02),1+2*ol/Math.max(s.y,.02),1+2*ol/Math.max(s.z,.02));o.translate(c.x+x,c.y+y,c.z+z);K.o.push(o)}
 g.translate(c.x+x,c.y+y,c.z+z);K.b.push(paint(g,col))}
function lit(arr,geo,col,x,y,z){const g=geo.index?geo.toNonIndexed():geo;g.translate(x,y,z);arr.push(paint(g,col))}
function merge(arr,col){if(!arr.length)return null;let n=0;for(const g of arr)n+=g.attributes.position.count;
 const P=new Float32Array(n*3),N=new Float32Array(n*3),C=col!==false?new Float32Array(n*3):null;let o=0;
 for(const g of arr){P.set(g.attributes.position.array,o);N.set(g.attributes.normal.array,o);if(C)C.set(g.attributes.color.array,o);o+=g.attributes.position.count*3}
 const m=new THREE.BufferGeometry();m.setAttribute('position',new THREE.BufferAttribute(P,3));m.setAttribute('normal',new THREE.BufferAttribute(N,3));if(C)m.setAttribute('color',new THREE.BufferAttribute(C,3));m.computeBoundingSphere();return m}
const geos=K=>({b:merge(K.b),o:merge(K.o,false),l:merge(K.l),g:merge(K.g,false),n:merge(K.n),t:merge(K.t)});
const BOX=(x,y,z)=>new THREE.BoxGeometry(x,y,z);
const CYL=(r,h,n)=>new THREE.CylinderGeometry(r,r,h,n||10).rotateZ(Math.PI/2);
const CYLZ=(r,h,n)=>new THREE.CylinderGeometry(r,r,h,n||12).rotateX(Math.PI/2);
const shade=(h,f)=>{C3.set(h);C3.multiplyScalar(f);return C3.getHex()};
function rawGeo(pos,col){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));if(col)g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.computeVertexNormals();return g}
function beamGeo(a,b,th){const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),d=B.clone().sub(A),len=d.length();
 const g=BOX(th,th,len),q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),d.normalize());g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));g.translate((A.x+B.x)/2,(A.y+B.y)/2,(A.z+B.z)/2);return g}
function arcGeo(R,r,d,seg){seg=seg||10;const sh=new THREE.Shape();sh.moveTo(R,0);for(let i=1;i<=seg;i++){const a=Math.PI*i/seg;sh.lineTo(Math.cos(a)*R,Math.sin(a)*R)}
 if(r>0){sh.lineTo(-r,0);for(let i=seg-1;i>=0;i--){const a=Math.PI*i/seg;sh.lineTo(Math.cos(a)*r,Math.sin(a)*r)}}
 const g=new THREE.ExtrudeGeometry(sh,{depth:d,bevelEnabled:false});g.rotateY(Math.PI/2);return g}


/* ---------- Modèles Kenney Car Kit (CC0, kenney.nl) : lecture GLB sans bibliothèque ---------- */
const KN={tex:null,glb:{},raw:{},ready:false,jdm:null};
const K_FILES=['hatchback-sports','sedan-sports','sedan','police','taxi','suv','suv-luxury','van','delivery','truck','ambulance','garbage-truck','firetruck','wheel-racing','wheel-dark'];
function loadAssets(prog){
 let done=0;const tot=K_FILES.length+2,tick=()=>prog&&prog(++done/tot);
 const img=new Promise((ok,ko)=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);
  KN.tex={w:im.width,h:im.height,d:x.getImageData(0,0,im.width,im.height).data};tick();ok()};im.onerror=()=>ko(new Error('colormap'));im.src='assets/colormap.png'});
 const files=fetch('assets/kenney-cars.json').then(r=>{if(!r.ok)throw new Error('kenney-cars.json');return r.json()}).then(all=>{for(const n of K_FILES){const m=all[n],bs=atob(m.bin),u=new Uint8Array(bs.length);for(let i=0;i<bs.length;i++)u[i]=bs.charCodeAt(i);KN.glb[n]={j:m.j,bin:u.buffer};tick()}});
 const jdm=fetch('assets/cars-jdm.json').then(r=>{if(!r.ok)throw new Error('cars-jdm.json');return r.json()}).then(j=>{KN.jdm=j;tick()});
 return Promise.all([img,files,jdm]).then(()=>{KN.ready=true})}
function parseGLB(buf){const dv=new DataView(buf),jl=dv.getUint32(12,true),j=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,jl))),bo=20+jl,bl=dv.getUint32(bo,true);return{j,bin:buf.slice(bo+8,bo+8+bl)}}
function glbAcc(g,i){const a=g.j.accessors[i],v=g.j.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
 const C=a.componentType===5126?Float32Array:a.componentType===5125?Uint32Array:a.componentType===5123?Uint16Array:Uint8Array,bpe=C.BYTES_PER_ELEMENT,st=v.byteStride?v.byteStride/bpe:n,off=(v.byteOffset||0)+(a.byteOffset||0);
 const src=new C(g.bin,off,(a.count-1)*st+n);if(st===n)return src;const out=new C(a.count*n);for(let k=0;k<a.count;k++)for(let q=0;q<n;q++)out[k*n+q]=src[k*st+q];return out}
/* pièces d'un modèle : positions dépliées (repère du modèle), couleurs lues dans la palette, centre du nœud */
/* voitures détaillées (poly.pizza, CC-BY) préparées par bake_cars.py : positions int16, couleurs uint8, type de sommet */
function b64(s,T){const bs=atob(s),u=new Uint8Array(bs.length);for(let i=0;i<bs.length;i++)u[i]=bs.charCodeAt(i);return new T(u.buffer)}
function jParts(name){const m=KN.jdm[name],S=m.S/32767,deq=a=>{const o=new Float32Array(a.length);for(let i=0;i<a.length;i++)o[i]=a[i]*S;return o},cf=a=>{const o=new Float32Array(a.length);for(let i=0;i<a.length;i++)o[i]=a[i]/255;return o};
 const out=[{name:'body',pos:deq(b64(m.body.p,Int16Array)),col:cf(b64(m.body.c,Uint8Array)),kind:b64(m.body.k,Uint8Array),c:[0,0,0]}];
 m.wheels.forEach((w,i)=>{const p=deq(b64(w.p,Int16Array));for(let q=0;q<p.length;q+=3){p[q]+=w.c[0];p[q+1]+=w.c[1];p[q+2]+=w.c[2]}out.push({name:'wheel'+i,pos:p,col:cf(b64(w.c8,Uint8Array)),c:w.c,r:w.r,ws:1})});
 return out}
function kParts(name){
 if(KN.raw[name])return KN.raw[name];if(KN.jdm&&KN.jdm[name])return KN.raw[name]=jParts(name);const g=KN.glb[name],T=KN.tex,out=[],M=new THREE.Matrix4(),V3=new THREE.Vector3();
 const walk=(ni,pm)=>{const nd=g.j.nodes[ni],m=new THREE.Matrix4();
  if(nd.matrix)m.fromArray(nd.matrix);else m.compose(new THREE.Vector3(...(nd.translation||[0,0,0])),new THREE.Quaternion(...(nd.rotation||[0,0,0,1])),new THREE.Vector3(...(nd.scale||[1,1,1])));
  if(pm)m.premultiply(pm);
  if(nd.mesh!=null){const pos=[],col=[];for(const p of g.j.meshes[nd.mesh].primitives){const P=glbAcc(g,p.attributes.POSITION),U=glbAcc(g,p.attributes.TEXCOORD_0),I=p.indices!=null?glbAcc(g,p.indices):null,cnt=I?I.length:P.length/3;
    for(let k=0;k<cnt;k++){const i=I?I[k]:k;V3.set(P[i*3],P[i*3+1],P[i*3+2]).applyMatrix4(m);pos.push(V3.x,V3.y,V3.z);
     const x=Math.min(T.w-1,Math.max(0,Math.floor(U[i*2]*T.w))),y=Math.min(T.h-1,Math.max(0,Math.floor(U[i*2+1]*T.h))),o=(y*T.w+x)*4;col.push(T.d[o]/255,T.d[o+1]/255,T.d[o+2]/255)}}
   const c=new THREE.Vector3().setFromMatrixPosition(m);out.push({name:nd.name||'',pos:new Float32Array(pos),col:new Float32Array(col),c:[c.x,c.y,c.z]})}
  for(const ch of nd.children||[])walk(ch,m)};
 const roots=g.j.scenes?g.j.scenes[g.j.scene||0].nodes:g.j.nodes.map((n,i)=>i);for(const r of roots)walk(r,null);
 return KN.raw[name]=out}
function hsv(r,g,b){const mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;let h=0;if(d>1e-6){h=mx===r?((g-b)/d)%6:mx===g?(b-r)/d+2:(r-g)/d+4;h*=60;if(h<0)h+=360}return[h,mx?d/mx:0,mx]}
const lum=(r,g,b)=>.3*r+.59*g+.11*b;
const hueD=(a,b)=>{const d=Math.abs(a-b)%360;return d>180?360-d:d};
function isGlass(r,g,b){return b>=.85&&g>r+.003&&b>=g&&lum(r,g,b)>.78}
/* teinte dominante de la peinture d'origine */
function baseHue(parts){const cnt={};for(const p of parts){if(p.name.startsWith('wheel'))continue;for(let i=0;i<p.col.length;i+=3){const[h,s,v]=hsv(p.col[i],p.col[i+1],p.col[i+2]);if(s>.4&&v>.5){const k=Math.round(h/6);cnt[k]=(cnt[k]||0)+1}}}
 let best=null,bn=0;for(const k in cnt)if(cnt[k]>bn){bn=cnt[k];best=+k*6}return best}

/* Silhouettes : réglages de proportion par modèle de base (le jeu est en mètres, l'avant vers -z) */
const KBASE={
 'hatchback-sports':{L:4.15,sx:.86,sy:.82},'sedan-sports':{L:4.45,sx:.86,sy:.8},'sedan':{L:4.6,sx:.86,sy:.84},
 'police':{L:4.8,sx:.86,sy:.84},'taxi':{L:4.6,sx:.86,sy:.84},'suv':{L:4.7,sx:.86,sy:.9},'suv-luxury':{L:4.9,sx:.86,sy:.9},
 'van':{L:5.1,sx:.86,sy:.9},'delivery':{L:6.4,sx:.86,sy:.9},'truck':{L:5.3,sx:.86,sy:.9},'ambulance':{L:6.2,sx:.86,sy:.9},'garbage-truck':{L:8,sx:.86,sy:.9},'firetruck':{L:8.4,sx:.86,sy:.9}};
/* Carrosserie transformée : chop du toit, largeur, peinture, vitres teintées, bas de caisse */
function kBody(name,cfg){
 cfg=cfg||{};const parts=kParts(name),jd=!!(KN.jdm&&KN.jdm[name]),B=KBASE[name]||(jd?{L:4.4,sx:1,sy:1}:{L:4.5,sx:.86,sy:.85});
 const glassAt=(p,i)=>p.kind?p.kind[i/3]===2:isGlass(p.col[i],p.col[i+1],p.col[i+2]);
 let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9,gy=1e9,gyMax=-1e9;
 for(const p of parts){if(p.name.startsWith('wheel'))continue;for(let i=0;i<p.pos.length;i+=3){x0=Math.min(x0,p.pos[i]);x1=Math.max(x1,p.pos[i]);z0=Math.min(z0,p.pos[i+2]);z1=Math.max(z1,p.pos[i+2]);
  if(glassAt(p,i)){gy=Math.min(gy,p.pos[i+1]);gyMax=Math.max(gyMax,p.pos[i+1])}}}
 const L=cfg.L||B.L,k=L/(z1-z0),kx=k*B.sx*(cfg.w||1),ky=k*B.sy,belt=gy-.015*(jd?(z1-z0)/4.4:1),roof=jd?1:(cfg.roof||1),hue=cfg.paint!=null&&!jd?baseHue(parts):null;
 const isPaint=(p,i,h,s,v)=>p.kind?p.kind[i/3]===1:(s>.4&&v>.5&&hueD(h,hue)<9);
 const pc=cfg.paint!=null?new THREE.Color(cfg.paint):null,tint=cfg.tint!==false,panda=cfg.panda,pandaY=belt*.62;
 let pl=0,pn=0;if(pc){for(const p of parts){if(p.name.startsWith('wheel'))continue;for(let i=0;i<p.col.length;i+=3){const[h,s,v]=hsv(p.col[i],p.col[i+1],p.col[i+2]);if(isPaint(p,i,h,s,v)){pl+=lum(p.col[i],p.col[i+1],p.col[i+2]);pn++}}}}
 pl=pn?pl/pn:1;
 const body={pos:[],col:[]},spoiler={pos:[],col:[]},tail={pos:[],col:[]},wheels=[],zm=(z0+z1)/2;
 const tf=(x,y,z)=>{if(y>belt)y=belt+(y-belt)*roof;return[-x*kx,y*ky,-(z-zm)*k]};
 for(const p of parts){
  if(p.name.startsWith('wheel')){const c=p.c,ws=p.ws||.9,pos=new Float32Array(p.pos.length);for(let i=0;i<p.pos.length;i+=3){pos[i]=-(p.pos[i]-c[0])*k*ws;pos[i+1]=(p.pos[i+1]-c[1])*k*ws;pos[i+2]=-(p.pos[i+2]-c[2])*k*ws}
   wheels.push({c:[-c[0]*kx,c[1]*k*ws,-(c[2]-zm)*k],r:(p.r||.3)*k*ws,front:-(c[2]-zm)<0,pos,col:p.col});continue}
  const dst0=p.name==='spoiler'?spoiler:body;
  for(let i=0;i<p.pos.length;i+=3){const dst=p.kind&&p.kind[i/3]===4?tail:dst0,q=tf(p.pos[i],p.pos[i+1],p.pos[i+2]);dst.pos.push(q[0],q[1],q[2]);
   let r=p.col[i],g=p.col[i+1],b=p.col[i+2];const[h,s,v]=hsv(r,g,b);
   const kd=p.kind?p.kind[i/3]:-1;
   if(kd===3){r=1;g=.96;b=.84}else if(kd===4){r=.86;g=.06;b=.07}
   else if(tint&&glassAt(p,i)){const f=jd?1:lum(r,g,b)/.92;r=.1*f;g=.13*f;b=.19*f}
   else if(pc&&isPaint(p,i,h,s,v)){const f=lum(r,g,b)/pl;if(panda&&p.pos[i+1]<pandaY){r=.11*f;g=.11*f;b=.12*f}else{r=Math.min(1,pc.r*f);g=Math.min(1,pc.g*f);b=Math.min(1,pc.b*f)}}
   else if(cfg.trim&&s<.25&&v>.3&&v<.62){const f=v/.45;r=.16*f;g=.16*f;b=.18*f}
   dst.col.push(r,g,b)}}
 // dimensions finales
 let bx0=1e9,bx1=-1e9,bz0=1e9,bz1=-1e9,by0=1e9,by1=-1e9;const P=body.pos;
 for(let i=0;i<P.length;i+=3){bx0=Math.min(bx0,P[i]);bx1=Math.max(bx1,P[i]);by0=Math.min(by0,P[i+1]);by1=Math.max(by1,P[i+1]);bz0=Math.min(bz0,P[i+2]);bz1=Math.max(bz1,P[i+2])}
 const Lm=bz1-bz0;let hood=0,deck=0,zc=1e9,zr=-1e9;
 for(let i=0;i<P.length;i+=3){if(P[i+2]<bz0+Lm*.16)hood=Math.max(hood,P[i+1]);if(P[i+2]>bz1-Lm*.13)deck=Math.max(deck,P[i+1]);
  const c=body.col;if(c[i]<.2&&c[i+2]<.25&&c[i+2]>c[i]&&P[i+1]>belt*ky){zc=Math.min(zc,P[i+2]);zr=Math.max(zr,P[i+2])}}
 if(zc>1e8){zc=bz0+Lm*.36;zr=bz0+Lm*.75}
 const fw=wheels.filter(w=>w.front),rw=wheels.filter(w=>!w.front),wb=fw.length&&rw.length?Math.abs(rw[0].c[2]-fw[0].c[2]):Lm*.6;
 return{body,spoiler,tail,wheels,jd,D:{W:bx1-bx0,L:Lm,H:by1,z0:bz0,z1:bz1,clr:by0,roofY:by1,belt:belt*ky,hood,deck,zc,zr,wb,wr:wheels.length?wheels[0].r:.32,fz:fw.length?fw[0].c[2]:bz0+Lm*.2,rz:rw.length?rw[0].c[2]:bz1-Lm*.2}}}
function geoFrom(pos,col){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.computeVertexNormals();return g}
/* contour noir : coque gonflée le long des normales lissées */
function inflate(pos,t){const n=pos.length,acc=new Map(),key=i=>Math.round(pos[i]*500)+','+Math.round(pos[i+1]*500)+','+Math.round(pos[i+2]*500),A=new THREE.Vector3(),B=new THREE.Vector3(),C=new THREE.Vector3();
 const fn=[];for(let i=0;i<n;i+=9){A.set(pos[i],pos[i+1],pos[i+2]);B.set(pos[i+3],pos[i+4],pos[i+5]);C.set(pos[i+6],pos[i+7],pos[i+8]);B.sub(A);C.sub(A);B.cross(C);const ar=B.length();if(ar>0)B.divideScalar(ar);
  for(let v=0;v<3;v++){const k=key(i+v*3);let a=acc.get(k);if(!a){a=[0,0,0];acc.set(k,a)}a[0]+=B.x*ar;a[1]+=B.y*ar;a[2]+=B.z*ar}}
 const out=new Float32Array(n);for(let i=0;i<n;i+=3){const a=acc.get(key(i)),l=Math.hypot(a[0],a[1],a[2])||1;out[i]=pos[i]+a[0]/l*t;out[i+1]=pos[i+1]+a[1]/l*t;out[i+2]=pos[i+2]+a[2]/l*t}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(out,3));g.computeVertexNormals();return g}
/* roue : géométrie d'origine ou jante Kenney, jante recolorée */
function wheelGeoK(src,style,rc,r){
 let pos=src.pos,col=src.col,scale=1;
 if(style===1||style===2){const p=kParts(style===1?'wheel-racing':'wheel-dark')[0],kk=r/.3;pos=new Float32Array(p.pos.length);for(let i=0;i<p.pos.length;i+=3){pos[i]=-(p.pos[i]-p.c[0])*kk;pos[i+1]=(p.pos[i+1]-p.c[1])*kk;pos[i+2]=-(p.pos[i+2]-p.c[2])*kk}col=p.col}
 const c2=new Float32Array(col.length),R=rc!=null?new THREE.Color(rc):null;
 for(let i=0;i<col.length;i+=3){let r_=col[i],g=col[i+1],b=col[i+2];const[h,s,v]=hsv(r_,g,b);
  if(R&&(v>.42||(s>.5&&v>.5))){const f=clamp(v/.62,.6,1.3);r_=Math.min(1,R.r*f);g=Math.min(1,R.g*f);b=Math.min(1,R.b*f)}c2[i]=r_;c2[i+1]=g;c2[i+2]=b}
 const g=geoFrom(pos,c2);if(scale!==1)g.scale(scale,scale,scale);return g}

/* ---------- Voiture complète ---------- */
const KIT0={wide:0,wing:0,lip:0,diff:0,skirt:0,hood:0,rim:0},CH0={h:0,cf:0,cr:0,tf:0,tr:0};
const SHG=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
const shCan=document.createElement('canvas');shCan.width=shCan.height=64;{const x=shCan.getContext('2d'),gr=x.createRadialGradient(32,32,4,32,32,32);gr.addColorStop(0,'rgba(0,0,0,.55)');gr.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=gr;x.fillRect(0,0,64,64)}
const SHM=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shCan),transparent:true,depthWrite:false});
function kits(K,c,o,D,col){
 const k=o?o.kit:KIT0,W=D.W,W2=W/2,z0=D.z0,z1=D.z1,dk=0x16161a,cb=D.clr+.04;
 const wt=o?wingType(c,o):(c.d.wing||null),zt=z1-.3,y=D.deck;
 if(wt==='duck')part(K,BOX(W*.82,.05,.22),col,0,y+.02,z1-.12,.015);
 else if(wt==='gt'){for(const sx of[-1,1])part(K,BOX(.05,.24,.12),dk,sx*W*.3,y+.12,zt,0);part(K,BOX(W*.9,.04,.3),col,0,y+.26,zt,.02);for(const sx of[-1,1])part(K,BOX(.03,.14,.32),dk,sx*W*.455,y+.26,zt,0)}
 else if(wt==='hoop'){for(const sx of[-1,1])part(K,BOX(.08,.2,.12),col,sx*W*.42,y+.1,zt-.04,.015);part(K,BOX(W*.88,.05,.26),col,0,y+.22,zt,.02)}
 else if(wt==='rally'){for(const sx of[-1,1])part(K,BOX(.06,.26,.14),dk,sx*W*.3,y+.13,zt,0);part(K,BOX(W*.94,.05,.34),col,0,y+.28,zt,.02);for(const sx of[-1,1])part(K,BOX(.03,.2,.36),col,sx*W*.47,y+.26,zt,.015)}
 else if(wt==='swan'){for(const sx of[-1,1])part(K,BOX(.05,.48,.1),dk,sx*W*.28,y+.24,zt+.05,0);part(K,BOX(W*.98,.05,.36),dk,0,y+.4,zt+.02,.02);for(const sx of[-1,1])part(K,BOX(.03,.26,.42),dk,sx*W*.49,y+.38,zt+.02,0)}
 if(k.lip){part(K,BOX(W*.96,.03,.24),dk,0,cb,z0+.06,.015);if(k.lip===2)for(const sx of[-1,1])part(K,BOX(.16,.025,.12).rotateZ(sx*.35),dk,sx*W*.45,cb+.22,z0+.04,0)}
 if(k.diff){const n=k.diff===1?3:5,h=k.diff===1?.1:.18;part(K,BOX(W*.74,.03,.34),dk,0,cb,z1-.12,.015);for(let i=0;i<n;i++)part(K,BOX(.02,h,.32),dk,(i-(n-1)/2)*W*.15,cb+h/2,z1-.12,0)}
 const wo=[0,.05,.09][k.wide],wr=D.wr;
 if(k.wide)for(const z of[D.fz,D.rz])for(const sx of[-1,1]){const dd=k.wide===1?.08:.13;part(K,arcGeo(wr+(k.wide===1?.12:.16),wr+.03,dd,8),col,sx>0?W2-.04:-W2+.04-dd,wr,z,.02)}
 if(k.wide===2)for(const sx of[-1,1])part(K,BOX(.1,.13,Math.max(.4,D.wb-2*wr-.3)),col,sx*(W2+.03),cb+.1,(D.fz+D.rz)/2,.02);
 if(k.skirt)for(const sx of[-1,1])part(K,BOX(.07,.1,Math.max(.4,D.wb-2*wr-.2)),dk,sx*(W2+(k.wide===2?.08:.02)),cb+.02,(D.fz+D.rz)/2,.015);
 const zh=lerp(z0,D.zc,.5);
 if((c.d.vents&&k.hood!==2)||k.hood===1)for(const sx of[-1,1])part(K,BOX(.26,.014,.22),dk,sx*.26,D.hood+.004,zh,0);
 if(k.hood===2)part(K,BOX(W*.7,.012,Math.abs(D.zc-z0)*.75),0x26262b,0,D.hood+.006,lerp(z0,D.zc,.55),0);
 if(c.d.scoop){part(K,BOX(.5,.08,.3),k.hood===2?0x26262b:col,0,D.hood+.04,zh,.015);part(K,BOX(.42,.05,.02),dk,0,D.hood+.045,zh-.155,0)}
 return wo}
function buildCar(id,o,opt){
 opt=opt||{};const c=byId[id];o=o||cs(id);const col=paintOf(id,o),wt=wingType(c,o);
 const kb=kBody(c.base,{L:c.L,w:c.w,roof:c.roof,paint:c.noPaint?null:col,panda:c.panda&&o.paint<0,trim:c.trim,kspoiler:wt==='kenney'}),D=kb.D;
 const g=new THREE.Group(),body=new THREE.Group();g.add(body);body.position.y=o.ch.h/100;
 const bg=geoFrom(kb.body.pos,kb.body.col);body.add(new THREE.Mesh(bg,TOON));const outl=new THREE.Mesh(inflate(kb.body.pos,.022),OUT);body.add(outl);
 if(wt==='kenney'&&kb.spoiler.pos.length){body.add(new THREE.Mesh(geoFrom(kb.spoiler.pos,kb.spoiler.col),TOON),new THREE.Mesh(inflate(kb.spoiler.pos,.02),OUT))}
 const K=mkK(),wo=kits(K,c,o,D,col);
 if(!kb.jd)for(const sx of[-1,1])lit(K.t,BOX(D.W*.2,.07,.02),0xd81e2a,sx*D.W*.3,D.deck-.13,D.z1+.006);
 if(kb.tail.pos.length)K.t.push(geoFrom(kb.tail.pos,kb.tail.col));
 const G_=geos(K);if(G_.b)body.add(new THREE.Mesh(G_.b,TOON));if(G_.o)body.add(new THREE.Mesh(G_.o,OUT));
 const brakeM=new THREE.MeshBasicMaterial({vertexColors:true});brakeM.color.setScalar(.5);if(G_.t)body.add(new THREE.Mesh(G_.t,brakeM));
 const o_={g,body,outl,brakeM,wheels:[],fw:[],w:D.W+wo*2,l:D.L,D,id,c,glassM:{opacity:1}};
 if(!opt.thumb){const cp=cockpit(c,D),cg=geos(cp.K),cgrp=new THREE.Group();cgrp.add(new THREE.Mesh(cg.b,TOON));if(cg.l)cgrp.add(new THREE.Mesh(cg.l,LIT));cgrp.add(cp.swr,cp.gauge.m);cgrp.visible=false;body.add(cgrp);
  Object.assign(o_,{cock:cgrp,sw:cp.sw,gauge:cp.gauge,eye:cp.eye})}
 const rc=o.rimc>=0?RIMC[o.rimc]:(c.rim!=null?c.rim:null);
 for(const w of kb.wheels){const sx=w.c[0]>0?1:-1,f=w.front,wgeo=wheelGeoK(w,o.kit.rim,rc,w.r);
  const st_=new THREE.Group(),cb=new THREE.Group(),sp=new THREE.Group();st_.position.set(w.c[0]+sx*(wo+(f?o.ch.tf:o.ch.tr)/100),w.r,w.c[2]);cb.rotation.z=sx*(f?o.ch.cf:o.ch.cr)*Math.PI/180;
  sp.add(new THREE.Mesh(wgeo,TOON));if(!opt.thumb)sp.add(new THREE.Mesh(inflate(wgeo.attributes.position.array,.015),OUT));cb.add(sp);st_.add(cb);g.add(st_);o_.wheels.push(sp);if(f)o_.fw.push(st_)}
 const sh=new THREE.Mesh(SHG,SHM);sh.scale.set(D.W*1.45,1,D.L*1.15);sh.position.y=.02;g.add(sh);
 if(!opt.thumb){const fg=new THREE.ConeGeometry(.11,.8,7).rotateX(Math.PI/2).translate(0,0,.4);o_.flame=new THREE.Mesh(fg,FLAME);o_.flame.position.set(D.W*.3,D.clr+.1,D.z1+.05);o_.flame.visible=false;body.add(o_.flame)}
 return o_}

/* ---------- Intérieur (vue cockpit) ---------- */
function cockpit(c,D){
 const ic=c.int,K=mkK(),W=D.W,W2=W/2,bl=D.belt,roofY=D.roofY,zc=D.zc,dx=W2*.44,dk=0x141416,zrf=zc+.6;
 part(K,BOX(W*.9,.24,.55),ic.dash,0,bl-.1,zc+.26,0);
 part(K,BOX(W*.88,.05,.38),shade(ic.dash,.75),0,bl+.03,zc+.22,0);
 part(K,BOX(.44,.07,.16),ic.dash,dx,bl+.045,zc+.46,0);
 part(K,BOX(.26,.32,.85),shade(ic.dash,.9),0,bl-.34,zc+.92,0);
 part(K,new THREE.CylinderGeometry(.012,.012,.24,5),0x2a2a2a,0,bl-.1,zc+1.12,0);part(K,new THREE.SphereGeometry(.035,6,4),0x111111,0,bl+.03,zc+1.12,0);
 part(K,BOX(.24,.06,.03),dk,0,roofY-.16,zrf+.05,0);
 part(K,BOX(W*.86,.03,1.7),0xbdb7ab,0,roofY-.07,zc+1.3,0);
 for(const sx of[-1,1]){part(K,BOX(.07,.46,1.9),ic.line,sx*(W2-.1),bl-.2,zc+1.25,0);part(K,BOX(.12,.04,1.9),shade(ic.line,.8),sx*(W2-.12),bl+.02,zc+1.25,0);
  part(K,beamGeo([sx*W2*.9,bl,zc+.02],[sx*W2*.76,roofY-.07,zrf],.08),0x1d1d22,0,0,0,0);
  part(K,beamGeo([sx*W2*.8,roofY-.07,zrf+1.2],[sx*W2*.86,bl,zrf+1.45],.12),0x1d1d22,0,0,0,0);
  part(K,BOX(.5,.62,.12),ic.seat,sx*dx,bl+.04,zc+1.74,0);part(K,BOX(.08,.5,.3),ic.seat,sx*dx-.24,bl-.02,zc+1.64,0);part(K,BOX(.08,.5,.3),ic.seat,sx*dx+.24,bl-.02,zc+1.64,0)}
 if(ic.cage){const cc=0xc9ccd2;for(const sx of[-1,1]){part(K,beamGeo([sx*W2*.8,bl-.1,zc+.35],[sx*W2*.68,roofY-.12,zrf+.1],.04),cc,0,0,0,0);part(K,beamGeo([sx*W2*.68,roofY-.12,zrf+.1],[sx*W2*.68,roofY-.12,zrf+1.1],.04),cc,0,0,0,0)}
  part(K,beamGeo([-W2*.68,roofY-.12,zrf+.1],[W2*.68,roofY-.12,zrf+.1],.04),cc,0,0,0,0)}
 const sw=new THREE.Group(),SK=mkK();
 part(SK,new THREE.TorusGeometry(.18,.022,6,16),0x161618,0,0,0,0);
 const spokes=ic.w==='4s'?[0,Math.PI/2,Math.PI,Math.PI*1.5].map(a=>a+Math.PI/4):[0,Math.PI,Math.PI*1.5];
 for(const a of spokes){const g=BOX(.17,.035,.02);g.translate(.085,0,0);g.rotateZ(a);part(SK,g,0x2a2a2e,0,0,0,0)}
 part(SK,CYLZ(.05,.04,10),0x222226,0,0,0,0);lit(SK.l,CYLZ(.02,.045,8),0xd81e2a,0,0,0);
 const sg=geos(SK);sw.add(new THREE.Mesh(sg.b,TOON),new THREE.Mesh(sg.l,LIT));
 const swr=new THREE.Group();swr.position.set(dx,bl-.1,zc+.82);swr.rotation.x=-.32;swr.add(sw);
 const gc=document.createElement('canvas');gc.width=256;gc.height=96;const gt=new THREE.CanvasTexture(gc);
 const gp=new THREE.Mesh(new THREE.PlaneGeometry(.46,.172),new THREE.MeshBasicMaterial({map:gt}));gp.position.set(dx,bl+.045,zc+.541);gp.rotation.x=-.25;gp.scale.setScalar(.85);
 return{K,swr,sw,gauge:{c:gc,x:gc.getContext('2d'),t:gt,style:ic.g,m:gp},eye:new THREE.Vector3(dx,Math.min(bl+.36,roofY-.13),zc+1.36)}}

/* ---------- Trafic ---------- */
const TRAF=[{n:'sedan',wt:3,paint:1},{n:'suv',wt:1.6,paint:1},{n:'suv-luxury',wt:1,paint:1},{n:'van',wt:1.2,paint:1},{n:'taxi',wt:.8},{n:'truck',wt:1,paint:1},
 {n:'delivery',wt:1.1,heavy:1},{n:'garbage-truck',wt:.4,heavy:1},{n:'ambulance',wt:.3,heavy:1},{n:'police',wt:.25}];
const TCOL=[0xe8e3d9,0xc9ced6,0x8f9bb3,0x4a5568,0xb23a3a,0x2f5d8a,0xd9b44a,0x3c6e47,0xf7f7f7,0x2a2e36,0x9c6b4e];
function trafficModel(t,col){const kb=kBody(t.n,{paint:t.paint?col:null}),D=kb.D,K=mkK();
 const pos=[...kb.body.pos],cl=[...kb.body.col];
 for(const w of kb.wheels){for(let i=0;i<w.pos.length;i+=3){pos.push(w.pos[i]+w.c[0],w.pos[i+1]+w.r,w.pos[i+2]+w.c[2]);cl.push(w.col[i],w.col[i+1],w.col[i+2])}}
 const b=geoFrom(pos,cl),o=inflate(new Float32Array(pos),.025);
 return{geo:{b,o,l:null},w:D.W+.04,len:D.L,truck:!!t.heavy,hl:[D.W*.32,D.hood-.12,D.z0-.06],tl:[D.W*.32,Math.max(D.deck-.18,.6),D.z1+.06]}}
