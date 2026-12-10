/* No Hesi : physique arcade de drift.
   La voiture accroche franchement (le cap suit le volant, la trajectoire suit le cap) ; le drift est un état piloté :
   - déclenché au frein à main en braquant, ou en remettant fort les gaz en virage (propulsion assez puissante,
     ou roues qui patinent en braquant) ;
   - pendant le drift, l'angle se règle au gaz (plus de gaz = plus d'angle) et au volant (braquer vers l'intérieur
     = plus d'angle, contre-braquer = moins) ; le contre-braquage des roues avant est automatique ;
   - lâcher le gaz fait reprendre l'adhérence : la voiture se redresse en ~0,5 s.
   Repère voiture : x vers l'avant, y vers la droite. Monde : avant = (sin h, -cos h), droite = (cos h, sin h).
   beta = angle de la trajectoire par rapport au nez (th = h + beta) ; drift à droite => beta < 0. */
const PHY={g:9.81,dt:1/120,GR:[.27,.42,.56,.7,.85,1.04]};
function physCar(pf,D,c){
 const m=pf.kg,wb=D&&D.wb?D.wb:2.5,Pw=pf.hp*745.7,vm=pf.vmax/3.6,roll=m*.13,awd=!!(c&&c.awd);
 return{m,wb,Pw,vm,roll,cd:Math.max(.05,(Pw/vm-roll)/(vm*vm)),
  mu:clamp(1.12+(pf.hand-8)*.035,1.0,1.3),awd,turbo:!!pf.turbo,lag:pf.lag||.3,boost:pf.boost||0,
  trac:m*clamp(pf.acc*1.1,5,15),
  pw:clamp((pf.hp/pf.kg-.09)/.2,0,1)}}   // 0 = petite voiture (≈130 ch / t) .. 1 = très puissante
function physState(x,z,h,v){return{x,z,h,vx:v||0,vy:0,r:0,steer:0,gear:1,rpm:.13,cut:0,spool:0,ax:0,ay:0,
 slipF:0,slipR:0,beta:0,wspin:0,shifted:0,rev:false,drift:0,side:0,hbT:0,vth:0}}
const wrapA=a=>{while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a};
/* inp : {steer -1..1, gas 0..1, brake 0..1, hb 0/1, nitro 0/1, hold (départ arrêté)} */
function physStep(P,inp,C,dt){
 const{m,wb}=C,g=PHY.g,GR=PHY.GR,muG=C.mu*g;
 let v=Math.hypot(P.vx,P.vy);const back=P.vx<-.2;
 let beta=v>.5&&!back?Math.atan2(P.vy,P.vx):0,th=P.h+beta;
 // ---------- moteur et boîte ----------
 const gas=inp.hold?0:inp.gas;let rev=false;
 if(inp.brake>.5&&!inp.gas&&P.vx<.6&&!inp.hold)rev=true;
 P.rev=rev;if(P.cut>0)P.cut-=dt;
 const gv=C.vm*GR[P.gear-1],wr=v/gv;
 if(!rev){if(wr>.95&&P.gear<6&&gas>.1){P.gear++;P.cut=.12;P.shifted=1}
  else if(P.gear>1&&v/(C.vm*GR[P.gear-2])<.64){P.gear--;P.shifted=-1}}
 else P.gear=1;
 const wr2=v/(C.vm*GR[P.gear-1]),launch=v<gv*.45?gas*(.5-wr2):0,free=inp.hold?.13+inp.gas*.86:0;
 let rpmT=Math.max(.13,wr2,launch,free);
 if(P.drift>.3&&gas>.3)rpmT=Math.min(.97,rpmT+.14*P.drift*gas);          // les roues arrière patinent en drift
 if(P.wspin>.15)rpmT=Math.min(1,rpmT+P.wspin*.4);
 P.rpm+=(rpmT-P.rpm)*Math.min(1,dt*(inp.hold?9:16));if(P.rpm>.985){P.rpm=.95;if(inp.hold)P.rpm=.9}
 const sh=C.turbo?1-1/(1+C.boost*.4):0;
 P.spool=C.turbo?clamp(P.spool+(gas>.5&&P.rpm>.32?dt/Math.max(.1,C.lag):-dt*3),0,1):1;
 const nit=inp.nitro?1.38:1,pc=.55+.45*Math.sin(clamp(wr2,0,1)*Math.PI*.55);
 let Fd=0;
 if(rev)Fd=-m*2.6;
 else if(gas>0&&P.cut<=0&&!(P.gear===6&&wr2>=1))Fd=gas*Math.min(C.trac*(inp.nitro?1.12:1),C.Pw*pc*(1-sh*(1-P.spool))*nit/Math.max(v,2.5));
 P.wspin=!rev&&Fd>0?clamp((Fd/m-muG*.55)/(muG*.4),0,1)*(C.awd?.3:1):0;
 // ---------- direction ----------
 const lock=.6/(1+v/16);
 P.steer+=clamp(inp.steer-P.steer,-dt*5,dt*5);
 const sIn=P.steer,yawWant=v*Math.tan(sIn*lock)/wb,latWant=Math.abs(yawWant)*v;
 // ---------- déclenchement du drift ----------
 if(!back&&!rev&&v>7){
  if(inp.hb&&P.drift<.5){const s=Math.abs(sIn)>.12?sIn:P.r;if(Math.abs(s)>.08){P.side=Math.sign(s);P.drift=Math.max(P.drift,.9)}}
  const power=!C.awd&&gas>.8&&Math.abs(sIn)>.6;
  if(power&&P.drift<.5&&(P.wspin>.3||(P.gear<=3&&C.pw>.3&&latWant>muG*1.3))){P.side=Math.sign(yawWant)||P.side||1;P.drift=Math.max(P.drift,.7)}
 }
 // ---------- maintien / sortie ----------
 const keep=gas>.3||inp.hb;
 if(P.drift>0){
  if(v<6||back)P.drift=Math.max(0,P.drift-dt*3);
  else if(keep)P.drift=Math.min(1,P.drift+dt*2);
  else P.drift=Math.max(0,P.drift-dt*(Math.abs(beta)<.12?4:1.6));
  if(P.drift<=0)P.side=0}
 const dr=P.drift;
 // ---------- lacet ----------
 let r=P.r;
 if(dr<.05){                             // adhérence : le cap suit le volant, limité par l'adhérence
  const cap=muG*1.05/Math.max(v,1);
  r+=(clamp(yawWant,-cap,cap)-r)*Math.min(1,dt*10);
 }else{                                  // drift : on vise un angle
  const side=P.side||(beta<0?1:-1),into=Math.max(0,sIn*side),counter=Math.max(0,-sIn*side);
  let bt=.3+(.28+.32*C.pw)*clamp(gas,0,1)+.34*into-.5*counter;
  if(inp.hb)bt=Math.max(bt,.85);
  if(inp.nitro)bt+=.06;
  if(C.awd)bt*=.75;
  bt=keep?clamp(bt,0,1.2)*Math.min(1,dr*1.3):0;
  const err=wrapA(-side*bt-beta);
  r+=((P.vth||0)-err*(keep?4.2:2.4)-r)*Math.min(1,dt*(keep?6:4));
 }
 // ---------- trajectoire ----------
 const kTh=dr<.05?14:lerp(3.2,1.3,dr),capP=muG*(dr<.05?1.1:.95)/Math.max(v,1);
 let dth=wrapA(P.h-th)*kTh;
 if(dr>=.05)dth+=(P.side||1)*Math.min(Math.abs(beta)*.9,.6)*.6*(gas>.3?1:.5);   // la glisse fait tourner la trajectoire vers l'intérieur
 dth=clamp(dth,-capP,capP);P.vth=dth;
 // ---------- vitesse ----------
 const ab=Math.abs(beta);
 const thrust=Fd*Math.cos(Math.min(ab,1.2));
 const brk=!rev&&inp.brake>0&&Math.abs(P.vx)>.3?inp.brake*muG*.95*m:0,hbF=inp.hb&&v>.3?m*2.2:0;
 const scrub=dr>.05?m*g*.38*Math.sin(Math.min(ab,1.3))*(gas>.3?.55:1):0;
 const drag=C.cd*v*v+(v>.1?C.roll:0);
 if(rev||back){
  // marche arrière : simple et cinématique
  let vx=P.vx;
  if(rev)vx=Math.max(-6,vx-2.6*dt);
  else{vx+=(gas*12+inp.brake*8+.8)*dt;if(vx>-.2&&!gas)vx=0}
  r+=(vx*Math.tan(sIn*.55)/wb-r)*Math.min(1,dt*10);
  P.vx=vx;P.vy*=1-Math.min(1,dt*8);P.r=r;P.drift=0;P.ax=0;P.ay=0;P.h+=r*dt;
 }else{
  const acc=(thrust-brk-hbF-scrub-drag)/m;
  P.ax+=(clamp(acc,-12,12)-P.ax)*Math.min(1,dt*8);P.ay=v*dth;
  v=Math.max(0,v+acc*dt);
  if(!gas&&v<.25&&(inp.brake||v<.08))v=0;
  if(v<4){const k=Math.min(1,dt*10*(1-v/4));r+=(v*Math.tan(sIn*lock)/wb-r)*k}
  P.r=r;P.h+=r*dt;th+=dth*dt;
  beta=wrapA(th-P.h);
  if(Math.abs(beta)>1.35){beta=Math.sign(beta)*1.35}
  P.vx=v*Math.cos(beta);P.vy=v*Math.sin(beta);
 }
 P.beta=P.vx>.5?Math.atan2(P.vy,P.vx):0;
 // indicateurs pour les effets (fumée, traces, son des pneus)
 P.slipR=dr>.05?P.beta*(.6+.4*dr):P.wspin*.15;
 P.slipF=P.beta*.3;
 const s=Math.sin(P.h),c=Math.cos(P.h);
 P.x+=(P.vx*s+P.vy*c)*dt;P.z+=(-P.vx*c+P.vy*s)*dt;
 return P}
if(typeof module!=='undefined')module.exports={PHY,physCar,physState,physStep};
