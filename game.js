/* No Hesi : commandes (clavier, tactile, gyroscope), course, drift, caméras, boucle */
const G={mode:'menu',screen:'menu',stage:'road',time:0,paused:false,shake:0,kick:0,braking:false,view:0,steer:0,camYaw:0,
 orb:{yaw:.9,pitch:.16,dist:6.6,tyaw:.9,tpitch:.16,tdist:6.6,auto:true},rev:null};
let P=physState(0,0,0,0),PC=null,PCC=null,GC=null,R=null;P.s=0;P.d=LANES[1];P.y=0;
const K={l:0,r:0,g:0,b:0,h:0,n:0};
const angD=(a,b)=>{let d=(a-b)%(Math.PI*2);if(d>Math.PI)d-=Math.PI*2;if(d<-Math.PI)d+=Math.PI*2;return d};

/* ---------- Gyroscope ---------- */
const GY={on:false,ang:0,zero:0,last:0,
 h(e){if(e.beta==null||e.gamma==null)return;GY.last=performance.now();const b=e.beta*Math.PI/180,g=e.gamma*Math.PI/180,ux=-Math.cos(b)*Math.sin(g),uy=Math.sin(b);
  const a=screen.orientation&&screen.orientation.angle!=null?screen.orientation.angle:(window.orientation||0),th=a*Math.PI/180;
  const su=ux*Math.sin(th)+uy*Math.cos(th),sr=ux*Math.cos(th)-uy*Math.sin(th);if(Math.hypot(su,sr)<.2)return;GY.ang=Math.atan2(-sr,su)},
 blocked(){let fr=false;try{fr=window.top!==window.self}catch(e){fr=true}return fr?'Le navigateur bloque le capteur quand le jeu est affiché dans une autre page. Ouvre le jeu depuis son adresse GitHub Pages.':window.isSecureContext===false?'Le capteur demande une adresse en https.':''},
 start(cb){const fail=m=>{GY.on=false;toast('Gyroscope indisponible',m);cb&&cb(false)};
  const go=()=>{window.addEventListener('deviceorientation',GY.h,true);GY.last=0;setTimeout(()=>{if(GY.last){GY.on=true;GY.cal();cb&&cb(true)}else fail(GY.blocked()||'Le capteur ne répond pas. Les boutons restent actifs.')},1200)};
  const why=GY.blocked();
  try{if(window.DeviceOrientationEvent&&typeof DeviceOrientationEvent.requestPermission==='function')DeviceOrientationEvent.requestPermission().then(r=>r==='granted'?go():fail(why||'Autorisation refusée. Sur iPhone : quitte la page, rouvre-la et touche « Autoriser ».')).catch(()=>fail(why||'Cette page n\'a pas le droit de lire le capteur.'));
   else if(window.DeviceOrientationEvent)go();else fail('Pas de capteur de mouvement.')}catch(e){fail(why||'Pas de capteur de mouvement.')}},
 cal(){GY.zero=GY.ang},
 steer(){let a=GY.ang-GY.zero;if(a>Math.PI)a-=2*Math.PI;if(a<-Math.PI)a+=2*Math.PI;a*=S.set.inv?-1:1;const dz=.035,full=.38/S.set.sens,x=clamp((Math.abs(a)-dz)/(full-dz),0,1);return Math.sign(a)*Math.pow(x,1.25)}};
const useGyro=()=>S.set.ctrl==='gyro'&&GY.on;

/* ---------- Voiture du joueur ---------- */
function engKind(id){const k=cs(id).eng||byId[id].eng,e=ENG[k];return e.rot?'rotary':e.box?'boxer':/^V/.test(k)?'v':'inline'}
/* réglages de conduite du joueur : adhérence (x0,8 à x1,2) et glisse en drift (0 à 1) */
function tuneCar(){if(!PCC)return;const g=S.set.grip??1,d=S.set.slide??.5;PCC.mu=PCC.mu0*g;PCC.slide=.08+d*.28;PCC.hold=.5+d*.7}
function setCar(id){if(PC)scene.remove(PC.g);PC=buildCar(id,cs(id));PC.pf=perf(id);PCC=physCar(PC.pf,PC.D,PC.c);tuneCar();
 PC.g.add(pSpot,pSpotT);pSpot.position.set(0,.8,PC.D.z0);pSpotT.position.set(0,0,-30);pSpot.target=pSpotT;
 PC.pool=new THREE.Mesh(POOLG,POOLM);PC.pool.scale.set(5,1,18);PC.pool.position.set(0,.05,PC.D.z0-9.5);PC.pool.visible=NIGHT;PC.g.add(PC.pool);
 scene.add(PC.g);placeCar();
 PC.red=Math.round(7200*PC.pf.rev);AU.setEngine({cyl:PC.pf.cyl,kind:engKind(id),redline:PC.red,turbo:!!PC.pf.turbo})}
function placeCar(){PC.g.position.set(P.x,P.y||0,P.z);PC.g.rotation.y=-P.h}
function showGarageCar(id){if(GC)gTurn.remove(GC.g);GC=buildCar(id,cs(id));gTurn.add(GC.g)}
function mults(kmh){const c=1+Math.min(R.combo,40)*.075,sp=1+Math.max(0,kmh-120)/150,dg=1+R.danger*.5,n=R.nitroOn?1.5:1;return c*sp*dg*n*PC.pf.bonus}
function resetRoad(){pathReset();clearTraffic();clearChunks();const p=roadPos(0,LANES[1],{});P=physState(p.x,p.z,p.h,0);P.s=0;P.d=LANES[1];P.y=0;G.camYaw=p.h;initScenery(0);clearSkids()}
function startRun(){
 AU.init();ensureMissions();closeOpen(true);setStage('road');
 if(S.set.ctrl==='gyro'&&!GY.on)GY.start(ok=>{touchLayout();if(ok)toast('Gyroscope actif','Tiens le téléphone droit : c\'est le neutre.')});
 if(!TV.length)buildTrafficModels();
 resetRoad();setCar(S.sel);
 const amb=Math.random()<.4?'soir':Math.random()<.55?'nuit':'jour';setAmb(amb);
 R={time:-2.7,score:0,combo:0,comboT:0,maxC:0,nm:0,insane:0,splits:0,top:0,dist:0,nitro:.35,nitroOn:false,danger:0,hes:0,last:null,amb,mchk:0,crash:false,
  gas:0,lastGas:0,acc:0,drift:0,dOn:false,dT:0,dA:0,drifts:0,bestDrift:0,wallT:0};
 for(let i=0;i<10;i++)spawn(38+i*22+rnd(-5,5));
 show(null);$('#hud').hidden=false;$('#pops').textContent='';G.mode='run';G.paused=false;G.shake=0;setView(S.set.view,true);touchLayout();
 if(useGyro())GY.cal();AU.music('race');
 try{screen.orientation&&screen.orientation.lock&&screen.orientation.lock('landscape').catch(()=>{})}catch(e){}
}
function nearMiss(t,gap){
 const tier=gap<.4?2:gap<.9?1:0,kmh=Math.hypot(P.vx,P.vy)*3.6,rel=(P.vx-t.v)*3.6,M=mults(kmh);
 const pts=Math.round([250,600,1400][tier]*(.6+Math.max(0,rel)/200)*M);
 R.score+=pts;R.combo+=tier==2?2:1;R.maxC=Math.max(R.maxC,R.combo);R.comboT=4;R.nitro=Math.min(1,R.nitro+[.08,.12,.2][tier]);R.nm++;if(tier==2)R.insane++;
 const side=t.d>P.d?1:-1;
 if(R.last&&R.time-R.last.t<.45&&R.last.side!==side){const b=Math.round(2000*M);R.score+=b;R.splits++;pop('LANE SPLIT !','+'+fmt(b),'sp');AU.sfx('split')}
 else pop(['PROCHE','TRÈS PROCHE','INSANE !'][tier],'+'+fmt(pts),'t'+tier);
 AU.sfx('nearmiss',{tier,pan:side});if(R.combo>1&&R.combo%5===0)AU.sfx('combo',{n:R.combo});
 R.last={t:R.time,side};G.shake=Math.max(G.shake,.15+tier*.15);G.kick=1;
}
function bankDrift(){
 const pts=Math.round(R.drift);R.dOn=false;R.drift=0;if(pts<120)return;
 const tier=pts>9000?2:pts>3000?1:0;R.score+=pts;R.drifts++;R.bestDrift=Math.max(R.bestDrift,pts);R.combo+=1+tier;R.maxC=Math.max(R.maxC,R.combo);R.comboT=4;R.nitro=Math.min(1,R.nitro+.05+tier*.06);
 pop(['DRIFT','GROS DRIFT','DRIFT DE FOLIE'][tier],'+'+fmt(pts),'d'+tier);AU.sfx('driftScore',{tier})}
function failDrift(){if(R.dOn&&R.drift>300){pop('DRIFT RATÉ','','lost');AU.sfx('comboLost')}R.dOn=false;R.drift=0}
function crash(t){
 G.mode='crash';G.crashT=0;R.crash=true;AU.sfx('crash');G.shake=1.3;failDrift();
 const side=t.d>P.d?1:-1,s=Math.sin(P.h),c=Math.cos(P.h),sp=Math.hypot(P.vx,P.vy);
 P.wx=P.vx*s+P.vy*c;P.wz=-P.vx*c+P.vy*s;P.spin=-side*rnd(3,6);P.vyUp=4;
 const ts=Math.sin(t.h),tc=Math.cos(t.h),fw=t.v*.6+sp*.25;t.hit=true;t.hvx=ts*fw+tc*side*5;t.hvz=-tc*fw+ts*side*5;t.hspin=rnd(-3,3);
 pop('CRASH','','big');$('#warn').hidden=true;if(G.view>=2)setView(0,true);
}
let popN=0;
function pop(txt,sub,cls){const box=$('#pops');if(box.children.length>4)box.firstChild.remove();const d=document.createElement('div');d.className='pop '+cls;d.textContent=txt;
 if(sub){const s=document.createElement('small');s.textContent=sub;d.append(s)}d.style.top=((popN++%3)*-10)+'px';d.style.marginLeft=rnd(-40,40)+'px';box.append(d);setTimeout(()=>d.remove(),1150)}
function toast(t,s){const d=document.createElement('div');d.className='toast';const b=document.createElement('b');b.textContent=t;const p=document.createElement('span');p.textContent=s;d.append(b,p);$('#toasts').append(d);setTimeout(()=>d.remove(),3600)}

/* murs : la voiture rebondit sur les glissières */
function walls(){
 const pr=roadProject(P.x,P.z,P.s);P.s=pr.s;P.d=pr.d;P.rh=pr.h;const rel=angD(P.h,pr.h);P.rel=rel;
 const half=(PC.w*Math.abs(Math.cos(rel))+PC.l*Math.abs(Math.sin(rel)))/2,lim=EDGE-half;
 if(Math.abs(pr.d)<=lim)return 0;
 const sg=Math.sign(pr.d),push=Math.abs(pr.d)-lim,nx=Math.cos(pr.h),nz=Math.sin(pr.h);P.x-=nx*sg*push;P.z-=nz*sg*push;P.d-=sg*push;
 const s=Math.sin(P.h),c=Math.cos(P.h);let wx=P.vx*s+P.vy*c,wz=-P.vx*c+P.vy*s;const vn=(wx*nx+wz*nz)*sg;
 if(vn<=0)return .5;
 wx-=nx*sg*vn*1.3;wz-=nz*sg*vn*1.3;const f=1-Math.min(.35,.02+vn*.02);wx*=f;wz*=f;P.vx=wx*s-wz*c;P.vy=wx*c+wz*s;P.r*=.75;
 P.h+=clamp(angD(pr.h,P.h),-.05,.05);return vn+.5}

function runUpdate(dt){
 R.time+=dt;const counting=R.time<0;
 const st=useGyro()?GY.steer():(K.r?1:0)-(K.l?1:0);if(useGyro())G.steer+=(st-G.steer)*Math.min(1,dt*18);else{if(st&&G.steer*st<0)G.steer=0;G.steer+=clamp(st-G.steer,-dt*14,dt*14)}   // boutons : changer de côté repart de zéro tout de suite   // gyro lissé (tremblements de la main filtrés)
 R.gas=clamp(R.gas+(K.g?dt*8:-dt*10),0,1);const brk=K.b?1:0;G.braking=brk&&P.vx>.5;
 const nOn=!counting&&!!K.n&&R.nitro>.01&&R.gas>.2;if(nOn&&!R.nitroOn)AU.sfx('nitro');R.nitroOn=nOn;if(nOn)R.nitro=Math.max(0,R.nitro-dt*.3);
 if(R.gas<.3&&R.lastGas>=.3&&P.spool>.55&&PC.pf.turbo)AU.blowoff();R.lastGas=R.gas;
 const inp={steer:G.steer,gas:R.gas,brake:brk,hb:K.h?1:0,nitro:R.nitroOn,hold:counting};
 R.acc+=dt;let hit=0;while(R.acc>=PHY.dt){physStep(P,inp,PCC,PHY.dt);hit=Math.max(hit,walls());R.acc-=PHY.dt}
 if(P.shifted){AU.shift(P.shifted>0);P.shifted=0}
 const spd=Math.hypot(P.vx,P.vy),kmh=spd*3.6;P.v=P.vx;R.top=Math.max(R.top,kmh);R.dist+=spd*dt;
 if(hit>.6){G.shake=Math.max(G.shake,clamp(hit*.06,.15,.6));R.comboT-=dt*2;failDrift();if(R.wallT<=0){AU.sfx('scrape',{amount:clamp(hit/10,.15,1)});R.wallT=.18;sparks(Math.sign(P.d))}}
 R.wallT-=dt;
 // drift
 const ang=Math.abs(P.beta)*57.3,drifting=!counting&&ang>11&&kmh>35&&P.vx>2;
 if(drifting){if(!R.dOn){R.dOn=true;AU.sfx('driftStart')}R.dT=.7;R.dA=ang;R.drift+=Math.min(ang,70)*kmh*dt*.06*mults(kmh)}
 else if(R.dOn){R.dT-=dt;R.dA=lerp(R.dA,0,dt*6);if(R.dT<=0)bankDrift()}
 if(!counting){
  const dens=Math.round(9+Math.min(21,R.time*.2));let act=0;for(const t of TP)if(t.on)act++;
  if(act<dens){if(kmh<75&&Math.random()<.3)spawn(P.s-rnd(90,110));else spawn(P.s+rnd(215,290))}
  let cnt=0;for(const t of TP){if(!t.on)continue;const ds=t.s-P.s;if(ds>-5&&ds<70&&Math.abs(t.d-P.d)<7.5)cnt++}
  R.danger+=(clamp(cnt/6,0,1)*clamp((kmh-90)/150,0,1)-R.danger)*Math.min(1,dt*2);
  const M=mults(kmh);if(kmh>100)R.score+=(kmh-100)*.8*dt*M;
  const slow=kmh<100&&!R.dOn;R.hes=slow?R.hes+dt:0;
  if(R.combo>0){R.comboT-=dt*(1+(slow?1.5:0));if(R.comboT<=0){if(R.combo>=5){pop('COMBO PERDU','','lost');AU.sfx('comboLost')}R.combo=0}}
  R.mchk-=dt;if(R.mchk<=0){R.mchk=.5;missionProgress(runVals(false),false)}
 }
 updTraffic(counting?0:dt,!counting);
 if(G.mode!=='run')return;
 carVisual(dt,spd,brk);hud(kmh,counting);
}
function carVisual(dt,spd,brk){
 placeCar();
 {const B=G.bs||(G.bs={z:0,vz:0,x:0,vx:0}),h=Math.min(dt,1/30);   // caisse sur ressort : elle prend l'appui, puis se pose (petit dépassement)
  const tz=clamp(P.ay*.0011,-.026,.026),tx=clamp(P.ax*.0016,-.02,.02);
  B.vz+=((tz-B.z)*110-B.vz*9.5)*h;B.z+=B.vz*h;B.vx+=((tx-B.x)*90-B.vx*9)*h;B.x+=B.vx*h;
  PC.body.rotation.z=B.z;PC.body.rotation.x=B.x}
 for(const h of PC.fw)h.rotation.y=-P.steer;const wr=PC.D.wr;
 PC.wheels.forEach(w=>{const rear=!PC.fw.includes(w.parent.parent);w.rotation.x-=(Math.sign(P.vx)*spd+(rear?P.wspin*25:0))*dt/wr*(K.h&&rear&&spd>2?0:1)});
 PC.brakeM.color.setScalar(brk?1.7:.6);PC.flame.visible=!!(R&&R.nitroOn);if(PC.flame.visible)PC.flame.scale.set(1,1,rnd(.7,1.3));
 if(PC.sw)PC.sw.rotation.z=-P.steer*4;
 const slip=Math.max(Math.abs(P.slipR)*2.4-.25,P.wspin*1.5,K.h&&spd>4?.9:0,G.braking&&spd>8?.08:0);P.tslip=clamp(slip,0,1);
 if(P.tslip>.3&&spd>3)tireFx(P.tslip,spd)}
function crashUpdate(dt){
 G.crashT+=dt;const sd=G.crashT<.9?dt*.3:dt,sp=Math.hypot(P.wx,P.wz),ns=Math.max(0,sp-26*sd),k=sp>0?ns/sp:0;P.wx*=k;P.wz*=k;
 P.x+=P.wx*sd;P.z+=P.wz*sd;P.y=Math.max(0,P.y+P.vyUp*sd);P.vyUp-=16*sd;P.h+=P.spin*sd;P.spin*=.985;
 const pr=roadProject(P.x,P.z,P.s);P.s=pr.s;P.d=pr.d;if(Math.abs(pr.d)>EDGE-1){const sg=Math.sign(pr.d),push=Math.abs(pr.d)-(EDGE-1);P.x-=Math.cos(pr.h)*sg*push;P.z-=Math.sin(pr.h)*sg*push}
 placeCar();PC.body.rotation.z=lerp(PC.body.rotation.z,P.y>0?P.spin*.06:0,sd*4);
 updTraffic(sd,false);if(G.crashT>1.9)endRun();
}
/* menu : la voiture roule seule sur l'autoroute ; après la course : elle s'arrête */
function cruise(dt){
 if(G.mode==='after'){P.vx=lerp(P.vx,0,Math.min(1,dt*1.5));P.vy*=1-Math.min(1,dt*3);const s=Math.sin(P.h),c=Math.cos(P.h);P.x+=(P.vx*s+P.vy*c)*dt;P.z+=(-P.vx*c+P.vy*s)*dt;updTraffic(dt,false)}
 else{P.vx=lerp(P.vx,24,Math.min(1,dt*.8));P.vy=0;P.s+=P.vx*dt;P.d=lerp(P.d,LANES[1],Math.min(1,dt));const p=roadPos(P.s,P.d,{});P.x=p.x;P.z=p.z;P.h=P.h+angD(p.h,P.h)*Math.min(1,dt*5);P.y=0;P.steer=0;
  PC.body.rotation.z=lerp(PC.body.rotation.z,0,dt*2);PC.body.rotation.x=lerp(PC.body.rotation.x,0,dt*2)}
 P.v=P.vx;placeCar();for(const w of PC.wheels)w.rotation.x-=P.vx*dt/PC.D.wr;for(const h of PC.fw)h.rotation.y=lerp(h.rotation.y,0,dt*4);
 if(PC.flame)PC.flame.visible=false;PC.brakeM.color.setScalar(.6);G.braking=false;P.tslip=0;
}
const hc={};const setT=(id,v)=>{if(hc[id]!==v){hc[id]=v;$(id).textContent=v}};
function hud(kmh,counting){
 setT('#hScore',fmt(R.score));setT('#hMult','x'+mults(kmh).toFixed(1));setT('#hCombo',R.combo>0?'Combo '+R.combo:'');
 $('#hCbar').style.width=(R.combo>0?clamp(R.comboT/4,0,1)*100:0)+'%';setT('#hKmh',String(Math.round(kmh)));setT('#hGear',P.rev?'R':String(P.gear));
 $('#hRpm').style.width=P.rpm*100+'%';$('#hRpm').classList.toggle('red',P.rpm>.9);
 $('#hNit i').style.width=R.nitro*100+'%';$('#hNit').classList.toggle('on',R.nitroOn);$('#bNit').classList.toggle('empty',R.nitro<.02);
 const lv=Math.round(R.danger*4);if(hc.dl!==lv){hc.dl=lv;$$('#hDngBar i').forEach((e,i)=>e.classList.toggle('on',i<lv))}
 setT('#hDist',fx1(R.dist/1000)+' km');
 const dv=R.dOn&&R.drift>60;$('#hDrift').classList.toggle('on',dv);if(dv){setT('#hDriftPts',fmt(Math.round(R.drift)));setT('#hDriftAng',Math.round(R.dA)+'°')}
 $('#warn').hidden=!(R.hes>1.5&&!counting&&R.time>9);
 let c='';if(counting)c=R.time<-1.8?'3':R.time<-.9?'2':'1';else if(R.time<.7)c='GO !';
 if(hc.cnt!==c){hc.cnt=c;const el=$('#count');el.textContent=c;if(counting){AU.sfx('countdown',{n:+c});const s=document.createElement('small');s.textContent=AMB[R.amb].n+' · garde le gaz pour faire chauffer';el.append(s)}else if(c)AU.sfx('go')}
}

/* ---------- Fumée et traces de pneus ---------- */
const SMOKE=[],SMN=70;
for(let i=0;i<SMN;i++){const m=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW,color:0xe9e6f0,transparent:true,opacity:0,depthWrite:false}));m.visible=false;scene.add(m);SMOKE.push({m,l:0})}
let smI=0,smAcc=0;
function tireFx(k){smAcc+=k*.9;while(smAcc>=1){smAcc--;const p=SMOKE[smI++%SMN];const sx=Math.random()<.5?-1:1;PC.g.localToWorld(V.set(sx*PC.D.W*.42,.3,PC.D.rz));
  p.m.position.copy(V);p.l=1;p.max=rnd(.9,1.4);p.vx=rnd(-.6,.6);p.vz=rnd(-.6,.6);p.s=rnd(.7,1.1);p.m.visible=true}
 addSkid(k)}
function updSmoke(dt){for(const p of SMOKE){if(p.l<=0)continue;p.l-=dt/p.max;if(p.l<=0){p.m.visible=false;continue}const a=1-p.l;p.m.position.x+=p.vx*dt;p.m.position.z+=p.vz*dt;p.m.position.y+=dt*.9;
 const s=p.s*(1+a*3.6);p.m.scale.set(s,s,1);p.m.material.opacity=(NIGHT?.22:.42)*p.l*Math.min(1,a*6)}}
const SKN=500,skPos=new Float32Array(SKN*18),skCol=new Float32Array(SKN*24);
const skGeo=new THREE.BufferGeometry();skGeo.setAttribute('position',new THREE.BufferAttribute(skPos,3));skGeo.setAttribute('color',new THREE.BufferAttribute(skCol,4));
const SKID=new THREE.Mesh(skGeo,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));SKID.frustumCulled=false;scene.add(SKID);
let skI=0;const skLast=[null,null];
function clearSkids(){skPos.fill(0);skCol.fill(0);skGeo.attributes.position.needsUpdate=true;skGeo.attributes.color.needsUpdate=true;skLast[0]=skLast[1]=null}
function addSkid(k){[-1,1].forEach((sx,j)=>{PC.g.localToWorld(V.set(sx*PC.D.W*.4,0,PC.D.rz));const cur={x:V.x,z:V.z},prev=skLast[j];skLast[j]=cur;
 if(!prev)return;const dx=cur.x-prev.x,dz=cur.z-prev.z,l=Math.hypot(dx,dz);if(l>3||l<.05)return;
 const nx=-dz/l*.11,nz=dx/l*.11,y=.015,i0=skI++%SKN,o=i0*18,oc=i0*24,a=clamp(k,.2,.6);
 const q=[prev.x-nx,y,prev.z-nz,prev.x+nx,y,prev.z+nz,cur.x+nx,y,cur.z+nz,prev.x-nx,y,prev.z-nz,cur.x+nx,y,cur.z+nz,cur.x-nx,y,cur.z-nz];
 for(let i=0;i<18;i++)skPos[o+i]=q[i];for(let i=0;i<6;i++){skCol[oc+i*4]=.05;skCol[oc+i*4+1]=.05;skCol[oc+i*4+2]=.06;skCol[oc+i*4+3]=a}
 skGeo.attributes.position.needsUpdate=true;skGeo.attributes.color.needsUpdate=true})}
function skidGap(){skLast[0]=skLast[1]=null}

/* ---------- Cadrans du cockpit ---------- */
function drawGauges(){const g=PC.gauge;if(!g)return;const x=g.x,W=256,H=96,kmh=Math.hypot(P.vx,P.vy)*3.6,rpm=P.rpm,gear=P.rev?'R':P.gear;
 x.fillStyle='#0b0b0d';x.fillRect(0,0,W,H);
 if(g.style==='digital'||g.style==='mfd'){x.fillStyle='#14161c';x.fillRect(6,6,W-12,H-12);const n=24;for(let i=0;i<n;i++){x.fillStyle=i/n<rpm?(i>n*.82?'#ff3355':'#29e6ff'):'#262a33';x.fillRect(14+i*9.5,14,7,16)}
  x.fillStyle='#fff';x.font='bold 40px Arial';x.textAlign='left';x.fillText(Math.round(kmh),16,78);x.font='bold 14px Arial';x.fillStyle='#9aa0aa';x.fillText('km/h',102,78);
  x.textAlign='right';x.fillStyle='#ffcf3a';x.font='bold 46px Arial';x.fillText(gear,W-16,80)}
 else{const dial=(cx,v,max,lab,red)=>{x.strokeStyle='#e8e8e8';x.lineWidth=2;x.beginPath();x.arc(cx,52,38,Math.PI*.75,Math.PI*2.25);x.stroke();
   for(let i=0;i<=8;i++){const a=Math.PI*.75+i/8*Math.PI*1.5;x.strokeStyle=red&&i>=7?'#ff3355':'#ddd';x.beginPath();x.moveTo(cx+Math.cos(a)*30,52+Math.sin(a)*30);x.lineTo(cx+Math.cos(a)*37,52+Math.sin(a)*37);x.stroke()}
   const a=Math.PI*.75+clamp(v/max,0,1)*Math.PI*1.5;x.strokeStyle='#ff7a1a';x.lineWidth=3;x.beginPath();x.moveTo(cx,52);x.lineTo(cx+Math.cos(a)*33,52+Math.sin(a)*33);x.stroke();
   x.fillStyle='#aaa';x.font='bold 10px Arial';x.textAlign='center';x.fillText(lab,cx,82)};
  dial(64,rpm,1,'x1000 tr/min',true);dial(g.style==='analog3'?150:192,kmh,300,'km/h');if(g.style==='analog3'){x.fillStyle='#ffcf3a';x.font='bold 28px Arial';x.textAlign='center';x.fillText(gear,222,60)}}
 g.t.needsUpdate=true}

/* ---------- Caméras ---------- */
const LK=new THREE.Vector3(),CV=new THREE.Vector3();
function setView(v,quiet){G.view=v;const cock=v===3;if(PC){PC.outl.visible=!cock;if(PC.cock)PC.cock.visible=cock}if(!quiet&&G.mode==='run')toast('Vue : '+VIEWS[v],'Touche C pour changer')}
function camUpdate(dt){
 const W=innerWidth,H=innerHeight,narrow=W<=700||H<=500;
 if(G.stage==='garage'){const o=G.orb;if(o.auto&&!G.drag)o.tyaw+=dt*.12;o.yaw=lerp(o.yaw,o.tyaw,Math.min(1,dt*5));o.pitch=lerp(o.pitch,o.tpitch,Math.min(1,dt*5));o.dist=lerp(o.dist,o.tdist,Math.min(1,dt*5));
  const df=o.dist*clamp(1.5/cam.aspect,1,2.3)*(G.rev?1:W>H&&H<=500?1.12:1);cam.position.set(Math.sin(o.yaw)*Math.cos(o.pitch)*df,.55+Math.sin(o.pitch)*df,Math.cos(o.yaw)*Math.cos(o.pitch)*df);cam.lookAt(LK.set(0,.55,0));cam.fov=lerp(cam.fov,40,Math.min(1,dt*4));cam.near=.05}
 else if(G.mode==='run'||G.mode==='crash'){
  const spd=Math.hypot(P.vx,P.vy),kmh=spd*3.6,sf=clamp((kmh-100)/220,0,1),v=G.mode==='crash'?0:G.view,nit=R&&R.nitroOn?1:0;
  const tgt=P.h+(spd>3&&G.mode==='run'?clamp(P.beta,-1.1,1.1)*.85:0);G.camYaw+=angD(tgt,G.camYaw)*Math.min(1,dt*(G.mode==='crash'?1:12));   // caméra calée sur la trajectoire, sans flottement
  const fs=Math.sin(G.camYaw),fc=Math.cos(G.camYaw);
  if(v===0||v===1){const dist=v?10.2-sf:6.4-sf*.7,h=v?3.7-sf*.3:2.3-sf*.25,ahead=v?16:10;
   const tx=P.x-fs*dist,tz=P.z+fc*dist;if(G.mode==='crash')cam.position.lerp(V.set(tx,h+1,tz),Math.min(1,dt*1.5));else cam.position.set(tx,h,tz);
   cam.lookAt(LK.set(P.x+fs*ahead,1,P.z-fc*ahead));
   cam.fov=lerp(cam.fov,(v?58:62)+sf*(v?16:20)+nit*8+G.kick*4,Math.min(1,dt*4))}
  else{const D=PC.D,e=v===3?PC.eye:CV.set(0,D.hood+.32,D.zc-.2);PC.body.localToWorld(V.copy(e));cam.position.copy(V);
   PC.body.localToWorld(LK.set(e.x*.7,e.y-(v===3?.28:.45),e.z-12));cam.lookAt(LK);cam.fov=lerp(cam.fov,(v===3?72:66)+sf*14+nit*6,Math.min(1,dt*4))}
  cam.near=G.view===3?.03:.1}
 else{const a=G.time*.17+.8,rad=G.mode==='after'?9:7,h=G.mode==='after'?3:2;cam.position.set(P.x+Math.sin(a)*rad,h,P.z+Math.cos(a)*rad);cam.lookAt(LK.set(P.x,.6,P.z));cam.fov=lerp(cam.fov,48,Math.min(1,dt*3));cam.near=.1}
 if(G.shake>0){const k=G.view>=2&&G.mode==='run'?.35:1;cam.position.x+=(Math.random()-.5)*G.shake*.35*k;cam.position.y+=(Math.random()-.5)*G.shake*.25*k;G.shake=Math.max(0,G.shake-dt*2.2)}
 G.kick=Math.max(0,G.kick-dt*3);cam.updateProjectionMatrix();
 if(G.stage==='garage'&&G.rev)cam.setViewOffset(W,H,0,H*(H<=500?.2:.12),W,H);
 else if(G.stage==='garage'&&!G.rev){if(W>H)cam.setViewOffset(W,H,G.tab?W*.2:0,-H*.02,W,H);else cam.setViewOffset(W,H,0,H*.22,W,H)}
 else if(G.screen==='menu'&&G.stage==='road')cam.setViewOffset(W,H,narrow&&W<H?0:-W*.17,narrow&&W<H?H*.16:0,W,H);
 else cam.clearViewOffset();
}
function setStage(s){G.stage=s;$('#sky').hidden=s==='garage'}
function orbPreset(tab){const o=G.orb,p={cars:[.9,.16,6.6],engine:[.6,.32,5.6],turbo:[-.5,.35,5.6],chassis:[1.57,.05,7.2],body:[2.5,.2,6.2],paint:[.9,.2,6.4]}[tab]||[.9,.16,6.6];
 o.tyaw=o.yaw+(((p[0]-o.yaw)%(Math.PI*2))+Math.PI*3)%(Math.PI*2)-Math.PI;o.tpitch=p[1];o.tdist=p[2];o.auto=tab==='cars'}

/* ---------- Effets 2D ---------- */
const FX=$('#fx'),fx=FX.getContext('2d'),CF=$('#conf'),cf=CF.getContext('2d');
const SL=Array.from({length:46},()=>({a:Math.random()*6.283,r:Math.random(),s:rnd(.6,1.4)})),SP=[],CO=[];
function sparks(side){PC.g.localToWorld(V.set(side*PC.w/2,.3,0));V.project(cam);const x=(V.x+1)/2*FX.width,y=(1-V.y)/2*FX.height;for(let i=0;i<6;i++)SP.push({x,y,vx:rnd(-120,120)-side*60,vy:rnd(-300,-60),l:rnd(.25,.5)})}
function drawFx(dt){
 const W=FX.width,H=FX.height;fx.clearRect(0,0,W,H);
 if((G.mode==='run'||G.mode==='crash')&&R&&G.stage==='road'){
  const kmh=Math.hypot(P.vx,P.vy)*3.6,k=G.mode==='run'?clamp((kmh-170)/160,0,1)+(R.nitroOn?.45:0):0;
  if(k>0){const cx=W/2,cy=H*.44,D=Math.hypot(W,H)*.55;fx.strokeStyle=R.nitroOn?'#7ff0ff':'#ffffff';
   for(const l of SL){l.r+=dt*l.s*(1.1+k*2.2);if(l.r>1){l.r=.22+Math.random()*.1;l.a=Math.random()*6.283}
    const r0=D*l.r,r1=r0+D*.12*(.5+k),c=Math.cos(l.a),s=Math.sin(l.a);fx.globalAlpha=Math.min(1,k)*.45*l.r;fx.lineWidth=1.5+l.r*2.5;fx.beginPath();fx.moveTo(cx+c*r0,cy+s*r0);fx.lineTo(cx+c*r1,cy+s*r1);fx.stroke()}fx.globalAlpha=1}
  if(R.danger>.45){const g=fx.createRadialGradient(W/2,H/2,Math.min(W,H)*.35,W/2,H/2,Math.hypot(W,H)*.6);g.addColorStop(0,'rgba(255,46,136,0)');g.addColorStop(1,`rgba(255,46,136,${(R.danger-.45)*.5})`);fx.fillStyle=g;fx.fillRect(0,0,W,H)}}
 fx.strokeStyle='#ffb21f';fx.lineWidth=2.5;
 for(let i=SP.length-1;i>=0;i--){const p=SP[i];p.l-=dt;if(p.l<=0){SP.splice(i,1);continue}p.vy+=900*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;fx.beginPath();fx.moveTo(p.x,p.y);fx.lineTo(p.x-p.vx*.03,p.y-p.vy*.03);fx.stroke()}}
function confetti(n,r){const W=innerWidth,H=innerHeight,cols=['#ffcf3a','#ffffff','#ff2e88',['#9aa4b2','#29e6ff','#a24bff','#ffb000','#ff2e88'][r]];
 for(let i=0;i<n;i++)CO.push({x:W/2+rnd(-80,80),y:H*.4,vx:rnd(-560,560),vy:rnd(-1000,-300),a:Math.random()*6,va:rnd(-10,10),w:rnd(8,14),h:rnd(5,9),c:pick(cols),l:3})}
let cfOn=false;
function drawConf(dt){if(!CO.length){if(cfOn){cf.clearRect(0,0,CF.width,CF.height);cfOn=false}return}cfOn=true;cf.clearRect(0,0,CF.width,CF.height);
 for(let i=CO.length-1;i>=0;i--){const p=CO[i];p.l-=dt;p.vy+=1300*dt;p.vx*=.99;p.x+=p.vx*dt;p.y+=p.vy*dt;p.a+=p.va*dt;if(p.l<=0||p.y>CF.height+30){CO.splice(i,1);continue}
  cf.save();cf.translate(p.x,p.y);cf.rotate(p.a);cf.fillStyle=p.c;cf.fillRect(-p.w/2,-p.h/2,p.w,p.h*Math.abs(Math.cos(p.a*1.7)));cf.restore()}}

/* ---------- Boucle ---------- */
function resize(){const W=innerWidth,H=innerHeight;REN.setPixelRatio(Math.min(devicePixelRatio||1,S.set.gfx==='low'?1:1.75));REN.setSize(W,H,false);cam.aspect=W/H;FX.width=W;FX.height=H;CF.width=W;CF.height=H}
addEventListener('resize',resize);
let last=performance.now(),gf=0;
function frame(now){requestAnimationFrame(frame);let dt=Math.min(.05,(now-last)/1000);last=now;if(G.paused)dt=0;G.time+=dt;
 if(G.stage==='road'&&PC){if(G.mode==='run')runUpdate(dt);else if(G.mode==='crash')crashUpdate(dt);else cruise(dt);if(!(P.tslip>.3))skidGap();updSmoke(dt);updScenery();updGlow()}
 else garageUpdate(dt);
 camUpdate(dt);REN.render(G.stage==='garage'?gscene:scene,cam);drawFx(dt);drawConf(Math.min(.05,dt||.016));
 if(G.view===3&&G.stage==='road'&&G.mode==='run'&&(gf++&1))drawGauges();
 audioFrame()}
function audioFrame(){
 const road=G.stage==='road'&&PC,run=G.mode==='run'&&road,spd=road?Math.hypot(P.vx,P.vy):0,kmh=spd*3.6;
 const vol=G.paused||!road?0:run?1:G.mode==='crash'?.25:G.screen==='menu'?.18:.12;
 AU.engineUpdate((run?P.rpm:G.mode==='menu'?.32:.14)*(PC?PC.red:7200),run?R.gas:0,vol);
 AU.tires(run?P.tslip||0:0,kmh);AU.wind(road&&!G.paused?kmh:0);
 AU.turbo(run&&PC.pf.turbo?P.spool*R.gas:0,PC?PC.pf.boost:0);
 AU.musicIntensity(run&&R?clamp(R.danger*.7+(R.combo>0?.25:0)+(R.dOn?.3:0)+(R.nitroOn?.2:0),0,1):0)}
function garageUpdate(dt){
 if(!GC)return;for(const w of GC.wheels)w.rotation.x=0;
 const r=G.rev;if(r){r.t+=dt;const k=clamp(r.t/.55,0,1),y=k<1?4.5*(1-k)*(1-k):0;GC.g.position.y=y;if(k>=1&&!r.landed){r.landed=true;AU.sfx('land');G.shake=.4;confetti(r.car.r>=2?r.car.r*60:30,r.car.r)}
  gTurn.rotation.y+=dt*(r.landed?.5:2);gSpot.intensity=lerp(gSpot.intensity,2.5,dt*3)}else{gTurn.rotation.y=lerp(gTurn.rotation.y,0,dt*3);gSpot.intensity=lerp(gSpot.intensity,0,dt*3);GC.g.position.y=0}
}

/* ---------- Commandes ---------- */
const KM={arrowleft:'l',q:'l',a:'l',arrowright:'r',d:'r',arrowup:'g',z:'g',w:'g',arrowdown:'b',s:'b',' ':'h',shift:'n',n:'n'};
addEventListener('keydown',e=>{const k=e.key.toLowerCase();AU.init();
 if(KM[k]&&G.mode==='run'){K[KM[k]]=1;e.preventDefault()}
 if(e.repeat)return;
 if(k==='escape'){if(!$('#open').hidden){if(OP.phase==='done')closeOpen()}else if(!$('#settings').hidden)closeSettings();else if(G.mode==='run')togglePause();else if(G.screen&&G.screen!=='menu'&&G.screen!=='results')go('menu')}
 else if(k==='enter'&&G.screen==='menu'&&$('#open').hidden&&$('#settings').hidden){e.preventDefault();startRun()}
 else if((k==='enter'||k===' ')&&!$('#open').hidden&&OP.phase==='tap'){e.preventDefault();tapCrate()}
 else if(k==='r'&&G.screen==='results')startRun();
 else if(k==='c'&&G.mode==='run'){setView((G.view+1)%4);S.set.view=G.view;save()}
 else if(k==='m'){S.set.mute=!S.set.mute;AU.mute(S.set.mute);save();refreshTop()}});
addEventListener('keyup',e=>{const k=e.key.toLowerCase();if(KM[k])K[KM[k]]=0});
addEventListener('blur',()=>{for(const k in K)K[k]=0;if(G.mode==='run'&&!G.paused)togglePause()});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&G.mode==='run'&&!G.paused)togglePause();AU.mute(document.hidden||S.set.mute)});
addEventListener('pointerdown',()=>AU.init());
$$('.tb').forEach(b=>{const k=b.dataset.k,on=v=>e=>{e.preventDefault();K[k]=v;b.classList.toggle('on',!!v)};
 b.addEventListener('pointerdown',e=>{b.setPointerCapture&&b.setPointerCapture(e.pointerId);on(1)(e)});b.addEventListener('pointerup',on(0));b.addEventListener('pointercancel',on(0));b.addEventListener('lostpointercapture',on(0));b.addEventListener('contextmenu',e=>e.preventDefault())});
function touchLayout(){$('#touch').classList.toggle('gyro',useGyro())}
function togglePause(){if(G.mode!=='run')return;G.paused=!G.paused;$('#pause').hidden=!G.paused;for(const k in K)K[k]=0;$$('.tb').forEach(b=>b.classList.remove('on'))}
/* orbite du garage à la souris / au doigt */
{const ptr=new Map();let pd=0;const cv=$('#gl');
 cv.addEventListener('pointerdown',e=>{if(G.stage!=='garage')return;ptr.set(e.pointerId,[e.clientX,e.clientY]);G.drag=true;G.orb.auto=false;cv.setPointerCapture&&cv.setPointerCapture(e.pointerId)});
 cv.addEventListener('pointermove',e=>{if(!ptr.has(e.pointerId))return;const p=ptr.get(e.pointerId),dx=e.clientX-p[0],dy=e.clientY-p[1];p[0]=e.clientX;p[1]=e.clientY;
  if(ptr.size===1){G.orb.tyaw-=dx*.008;G.orb.tpitch=clamp(G.orb.tpitch+dy*.005,.01,1.1)}
  else{const a=[...ptr.values()],d=Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1]);if(pd)G.orb.tdist=clamp(G.orb.tdist*pd/d,3.4,11);pd=d}});
 const up=e=>{ptr.delete(e.pointerId);pd=0;if(!ptr.size)G.drag=false};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
 cv.addEventListener('wheel',e=>{if(G.stage!=='garage')return;e.preventDefault();G.orb.tdist=clamp(G.orb.tdist*(1+e.deltaY*.001),3.4,11)},{passive:false})}
