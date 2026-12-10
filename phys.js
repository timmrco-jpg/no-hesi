/* No Hesi : physique « vrai essieu arrière » façon jeux de drift mobiles.
   - Deux essieux avec des pneus (force latérale selon l'angle de dérive, plafonnée). L'accroche est volontairement
     très forte et grandit avec la vitesse (style arcade) : en virage normal la voiture va où pointe le nez, aussi vite
     que la v6.
   - Le volant règle l'angle de dérive des roues avant par rapport à leur trajectoire (contre-braquage automatique
     intégré) : braquer vers l'intérieur = la voiture tourne plus, braquer de l'autre côté = elle tourne de l'autre côté.
     Rien n'impose d'angle : en drift, contre-braquer fort fait pivoter la voiture et peut inverser le drift.
   - L'arrière décroche si on le provoque : frein à main tenu (roues arrière bloquées, l'accroche arrière s'effondre
     tant qu'on tient), ou gaz quand l'arrière glisse déjà (les roues patinent et l'arrière reste en glisse).
     Lâcher le gaz : l'arrière raccroche, la voiture se redresse.
   Repère voiture : x vers l'avant, y vers la droite, r > 0 = tourne à droite. Monde : avant = (sin h, -cos h),
   droite = (cos h, sin h). beta = atan2(vy, vx) ; drift à droite => beta < 0. */
const PHY={g:9.81,dt:1/120,sub:4,GR:[.27,.42,.56,.7,.85,1.04]};
const LOCK=.6,A0=.06;                                  // braquage max ; angle de dérive où le pneu donne ~76 % de sa force
const tire=a=>Math.tanh(a/A0);
function carA(pf,D,c){
 const m=pf.kg,wb=D&&D.wb?D.wb:2.5,Pw=pf.hp*745.7,vm=pf.vmax/3.6,roll=m*.13,awd=!!(c&&c.awd),fwd=!!(c&&c.fwd);
 const a=wb*.47,b=wb*.53;
 const C_={m,wb,a,b,Iz:m*a*b*.8,Pw,vm,roll,cd:Math.max(.05,(Pw/vm-roll)/(vm*vm)),
  mu:clamp(1.02+(pf.hand-8)*.04,.94,1.18),slide:.22,hold:.85,awd,fwd,turbo:!!pf.turbo,lag:pf.lag||.3,boost:pf.boost||0,
  trac:m*clamp(pf.acc*1.1,5,15),pw:clamp((pf.hp/pf.kg-.09)/.2,0,1)};C_.mu0=C_.mu;return C_}
function physState(x,z,h,v){return{x,z,h,vx:v||0,vy:0,r:0,steer:0,stIn:0,gear:1,rpm:.13,cut:0,spool:0,ax:0,ay:0,
 slipF:0,slipR:0,beta:0,wspin:0,shifted:0,rev:false,drift:0,side:0,vth:0,dl:0}}
const wrapA=a=>{while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a};
/* accroche latérale « arcade » selon la vitesse (en g) : donne une rotation d'environ 60°/s à 100 km/h */
const latMu=v=>clamp((1.35-.011*v)*v/(.9*9.81),1.5,4.6);
/* inp : {steer -1..1, gas 0..1, brake 0..1, hb 0/1, nitro 0/1, hold (départ arrêté)} */

function subA(P,inp,C,dt,first){
 const{m,wb,a,b}=C,g=PHY.g,GR=PHY.GR,brake=inp.brake||0;
 const v=Math.hypot(P.vx,P.vy),fwd=P.vx>0?v:0;
 // ---------- moteur et boîte ----------
 const gas=inp.hold?0:inp.gas;
 const rev=brake>.5&&!inp.gas&&P.vx<.6&&!inp.hold;P.rev=rev;if(P.cut>0)P.cut-=dt;
 const gv=C.vm*GR[P.gear-1];
 if(first){
  if(!rev){if(fwd/gv>.95&&P.gear<6&&gas>.1&&!P.dl){P.gear++;P.cut=.12;P.shifted=1}
   else if(P.gear>1&&fwd/(C.vm*GR[P.gear-2])<.64){P.gear--;P.shifted=-1}}
  else P.gear=1}
 const wr2=fwd/(C.vm*GR[P.gear-1]),launch=fwd<gv*.45?gas*(.5-wr2):0,free=inp.hold?.13+inp.gas*.86:0;
 let rpmT=Math.max(.13,wr2,launch,free);
 if(P.wspin>.05)rpmT=Math.min(1,rpmT+P.wspin*.4);
 P.rpm+=(rpmT-P.rpm)*Math.min(1,dt*(inp.hold?9:16));if(P.rpm>.985){P.rpm=.95;if(inp.hold)P.rpm=.9}
 const sh=C.turbo?1-1/(1+C.boost*.4):0;
 P.spool=C.turbo?clamp(P.spool+(gas>.5&&P.rpm>.32?dt/Math.max(.1,C.lag):-dt*3),0,1):1;
 const nit=inp.nitro?1.38:1,pc=.55+.45*Math.sin(clamp(wr2,0,1)*Math.PI*.55);
 let Fd=0;
 if(gas>0&&!rev&&P.cut<=0&&!(P.gear===6&&wr2>=1))Fd=gas*Math.min(C.trac*(inp.nitro?1.12:1),C.Pw*pc*(1-sh*(1-P.spool))*nit/Math.max(fwd,2.5));
 P.stIn+=clamp((inp.steer||0)-P.stIn,-dt*40,dt*40);
 // ---------- marche arrière et très basse vitesse : cinématique ----------
 if(rev||P.vx<-.2||(v<2.5&&!Fd)){
  let vx=P.vx;
  if(rev)vx=Math.max(-6,vx-2.6*dt);
  else if(vx<-.2){vx+=(gas*12+brake*8+.8)*dt;if(vx>-.2&&!gas)vx=0}
  else{vx=Math.max(0,vx-(brake*8+.6+(inp.hb?3:0))*dt);if(!gas&&vx<.15)vx=0}
  const d=P.stIn*LOCK*.9;P.steer+=(d-P.steer)*Math.min(1,dt*12);
  P.r=vx*Math.tan(P.steer)/wb;P.vx=vx;P.vy*=1-Math.min(1,dt*10);P.ax=0;P.ay=0;P.wspin=0;P.drift=0;P.dl=0;
  move(P,dt);P.beta=0;P.slipR=0;P.slipF=0;return}
 const vxs=Math.max(P.vx,4),beta=Math.atan2(P.vy,Math.max(P.vx,.5));
 // ---------- accroche ----------
 const muL=latMu(v)*C.mu/1.02,Fzf=m*g*b/wb,Fzr=m*g*a/wb;
 const vyf=P.vy+a*P.r,vyr=P.vy-b*P.r;
 const ar=-Math.atan2(vyr,vxs);                       // dérive de l'arrière
 const hb=!!inp.hb&&v>4;
 // l'arrière reste en glisse tant qu'on est sur le gaz (roues qui patinent) ; sinon il raccroche
 const powr=!C.fwd&&gas>.45;
 // (on ne relâche qu'après 0,25 s presque droit : un contre-braquage qui fait passer d'un côté à l'autre garde le drift)
 if(powr&&v>6&&(Math.abs(ar)>.2||hb)){P.dl=1;P.dlT=0}
 else if(P.dl){if(!powr||v<5)P.dl=0;else if(Math.abs(ar)<.05){P.dlT=(P.dlT||0)+dt;if(P.dlT>.25)P.dl=0}else P.dlT=0}
 let muR=muL*1.25;                                   // en temps normal l'arrière accroche plus que l'avant : stable
 if(hb)muR=muL*.7;                                   // roues arrière bloquées : glissent
 else if(P.dl)muR=muL*(.62-.14*gas*(.6+.4*C.hold))*(1.22-C.slide)*(C.awd?1.25:1);
 // ---------- direction : le volant règle la dérive de l'avant (contre-braquage automatique compris) ----------
 const fa=Math.atan2(vyf,vxs);                         // direction où va l'essieu avant
 const Fr=muR*Fzr*tire(ar),maxF=muL*Fzf;
 let at=P.stIn*A0*1.9;                                 // en adhérence : le volant = dérive voulue de l'avant
 const db=(beta-(P.pb??beta))/dt;P.pb=beta;
 const w=P.dl||hb?1:clamp((Math.abs(beta)-.06)/.1,0,1);
 if(w>0){
  // en glisse : volant au neutre = l'avant équilibre l'arrière (l'angle reste où il est) ; vers l'intérieur = l'angle
  // grandit ; contre-braquer = il diminue et peut passer de l'autre côté ; plus de gaz = un peu plus d'angle.
  // L'amortissement sur la variation d'angle évite l'effet pendule.
  const side=Math.sign(P.r)||Math.sign(P.stIn)||1;
  let Ft=b*Fr/a+C.Iz*(db*beta>0?9:3)*db/a+P.stIn*.36*maxF+(P.dl?(gas-.6)*.25*maxF*side:0);
  Ft=clamp(Ft,-maxF*.97,maxF*.97);
  at=lerp(at,A0*Math.atanh(Ft/maxF),w)}
 const lk=lerp(LOCK,1.05,w),delta=clamp(fa+at,-lk,lk);   // en glisse, braquage de drift (~60°) pour pouvoir contre-braquer
 P.steer+=(delta-P.steer)*Math.min(1,dt*30);
 const af=P.steer-fa;
 const Ff=maxF*tire(af);
 // ---------- longitudinal ----------
 const sb=Math.sign(P.vx)||1,muX=Math.min(C.mu,1.1);
 const brk=brake&&!rev?brake*muX*g*.95*m:0;
 const eb=gas<.1&&P.vx>1?m*(.7+2.2*clamp(P.rpm,0,1))*Math.sqrt(GR[0]/GR[P.gear-1]):0;
 const drag=C.cd*v*v+C.roll;
 const tracMax=m*muX*g*(C.awd?1:C.fwd?.62:.72);
 let Fx=Fd;P.wspin=P.dl?.55+.45*gas:clamp((Fd-tracMax)/(m*muX*g*.5),0,1)*(C.awd?.4:1);
 if(!P.dl)Fx=Math.min(Fd,tracMax+(Fd-tracMax)*.25);
 Fx-=(brk+eb+drag+(hb?m*g*.35:0))*sb;
 Fx-=g*m*.12*P.stIn*P.stIn*clamp(v/20,0,1)*sb;        // braquer fort coûte un peu de vitesse
 const cd=Math.cos(P.steer),sd=Math.sin(P.steer);
 const FX=Fx-Ff*sd,FY=Ff*cd+Fr;
 let Mz=a*Ff*cd-b*Fr;
 // ---------- garde-fous : pas de tête-à-queue, lacet un peu amorti ----------
 const ab=Math.abs(beta);
 if(ab>1.1)Mz+=Math.sign(beta)*(ab-1.1)*C.Iz*25-P.r*C.Iz*2;
 Mz-=P.r*C.Iz*.4;
 // ---------- intégration ----------
 const axb=FX/m,ayb=FY/m;
 P.vx+=(axb+P.r*P.vy)*dt;P.vy+=(ayb-P.r*P.vx)*dt;P.r+=Mz/C.Iz*dt;
 if(P.vx<0&&!rev&&!gas)P.vx=0;
 P.ax+=(clamp(axb,-14,14)-P.ax)*Math.min(1,dt*8);P.ay=ayb;
 move(P,dt);
 P.beta=P.vx>.5?Math.atan2(P.vy,P.vx):0;
 const ang=Math.abs(P.beta);P.drift=clamp((ang-.12)/.3,0,1);P.side=P.drift>0?-Math.sign(P.beta):0;
 P.slipR=ar*(hb?1.6:1)+Math.sign(ar||1)*(P.dl?.12:0);P.slipF=af;P.vth=P.r}
function move(P,dt){P.h+=P.r*dt;const s=Math.sin(P.h),c=Math.cos(P.h);P.x+=(P.vx*s+P.vy*c)*dt;P.z+=(-P.vx*c+P.vy*s)*dt}

/* ======================= Modèle B : carphysics2d ======================= */
/* No Hesi : physique de voiture reprise de « carphysics2d » (Mike Linkovich, licence MIT,
   http://www.spacejack.ca/projects/carphysics2d/), elle-même adaptée de l'article de référence
   « Car Physics for Games » de Marco Monster. Le cœur (doPhysics : poids sur les essieux, angles de dérive, pneus
   à raideur linéaire plafonnée, frein à main qui réduit l'accroche arrière, couple de lacet) est repris tel quel ;
   seuls changent : le moteur et la boîte (ceux du jeu), le repère (x avant, y droite), et un mode « très basse
   vitesse » pour la marche arrière.
   MIT License — Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
   associated documentation files, to deal in the Software without restriction, subject to the following condition:
   the above copyright notice and this permission notice shall be included in all copies or substantial portions.
   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
   Repère voiture : x vers l'avant, y vers la droite, r > 0 = tourne à droite. Monde : avant = (sin h, -cos h),
   droite = (cos h, sin h). beta = atan2(vy, vx) ; drift à droite => beta < 0. */
function carB(pf,D,c){
 const m=pf.kg,wb=D&&D.wb?D.wb:2.5,Pw=pf.hp*745.7,vm=pf.vmax/3.6,roll=m*.13,awd=!!(c&&c.awd),fwd=!!(c&&c.fwd);
 const C_={m,wb,a:wb/2,b:wb/2,Pw,vm,roll,cd:Math.max(.05,(Pw/vm-roll)/(vm*vm)),awd,fwd,turbo:!!pf.turbo,lag:pf.lag||.3,boost:pf.boost||0,
  trac:m*clamp(pf.acc*1.1,5,15),pw:clamp((pf.hp/pf.kg-.09)/.2,0,1),
  // réglages carphysics2d (valeurs par défaut de la bibliothèque)
  inertiaScale:1,cgHeight:.55,tireGrip:2,lockGrip:.7,weightTransfer:.2,maxSteer:.6,csF:5,csR:5.2,airResist:2.5,rollResist:8,
  mu:clamp(1.02+(pf.hand-8)*.04,.94,1.18),slide:.22,hold:.85};
 C_.mu0=C_.mu;return C_}
function subB(P,inp,C,dt,first){
 const{m,wb}=C,a=wb/2,b=wb/2,g=PHY.g,GR=PHY.GR,brake=inp.brake||0;
 const v=Math.hypot(P.vx,P.vy),fwd=P.vx>0?v:0;
 // ---------- moteur et boîte (ceux du jeu) ----------
 const gas=inp.hold?0:inp.gas;
 const rev=brake>.5&&!inp.gas&&P.vx<.6&&!inp.hold;P.rev=rev;if(P.cut>0)P.cut-=dt;
 const gv=C.vm*GR[P.gear-1];
 if(first){
  if(!rev){if(fwd/gv>.95&&P.gear<6&&gas>.1){P.gear++;P.cut=.12;P.shifted=1}
   else if(P.gear>1&&fwd/(C.vm*GR[P.gear-2])<.64){P.gear--;P.shifted=-1}}
  else P.gear=1}
 const wr2=fwd/(C.vm*GR[P.gear-1]),launch=fwd<gv*.45?gas*(.5-wr2):0,free=inp.hold?.13+inp.gas*.86:0;
 let rpmT=Math.max(.13,wr2,launch,free);
 if(P.wspin>.05)rpmT=Math.min(1,rpmT+P.wspin*.4);
 P.rpm+=(rpmT-P.rpm)*Math.min(1,dt*(inp.hold?9:16));if(P.rpm>.985){P.rpm=.95;if(inp.hold)P.rpm=.9}
 const sh=C.turbo?1-1/(1+C.boost*.4):0;
 P.spool=C.turbo?clamp(P.spool+(gas>.5&&P.rpm>.32?dt/Math.max(.1,C.lag):-dt*3),0,1):1;
 const nit=inp.nitro?1.38:1,pc=.55+.45*Math.sin(clamp(wr2,0,1)*Math.PI*.55);
 let Fd=0;
 if(gas>0&&!rev&&P.cut<=0&&!(P.gear===6&&wr2>=1))Fd=gas*Math.min(C.trac*(inp.nitro?1.12:1),C.Pw*pc*(1-sh*(1-P.spool))*nit/Math.max(fwd,2.5));
 P.stIn+=clamp((inp.steer||0)-P.stIn,-dt*40,dt*40);
 // ---------- marche arrière et très basse vitesse ----------
 if(rev||P.vx<-.2||(v<1.5&&!Fd)){
  let vx=P.vx;
  if(rev)vx=Math.max(-6,vx-2.6*dt);
  else if(vx<-.2){vx+=(gas*12+brake*8+.8)*dt;if(vx>-.2&&!gas)vx=0}
  else{vx=Math.max(0,vx-(brake*8+.6+(inp.hb?3:0))*dt);if(!gas&&vx<.15)vx=0}
  const d=P.stIn*C.maxSteer;P.steer+=(d-P.steer)*Math.min(1,dt*12);
  P.r=vx*Math.tan(P.steer)/wb;P.vx=vx;P.vy*=1-Math.min(1,dt*10);P.ax=0;P.ay=0;P.wspin=0;P.drift=0;
  move(P,dt);P.beta=0;P.slipR=0;P.slipF=0;return}
 // ---------- carphysics2d : doPhysics ----------
 const grip=C.tireGrip*C.mu/1.02;
 // direction « sûre » de la bibliothèque : l'angle max baisse avec la vitesse
 const safe=Math.min(1-Math.min(v,250)/280,3/(Math.max(v,1)*.6));   // + angle limité à haute vitesse (sinon la voiture part en toupie sur autoroute)
 P.steer=P.stIn*safe*C.maxSteer;
 // poids sur les essieux + transfert de charge à l'accélération/au freinage
 const Wf=m*((b/wb)*g-C.weightTransfer*P.ax*C.cgHeight/wb),Wr=m*((a/wb)*g+C.weightTransfer*P.ax*C.cgHeight/wb);
 // vitesse des roues due au lacet, angles de dérive
 const sf=Math.atan2(P.vy+a*P.r,Math.abs(P.vx))-Math.sign(P.vx)*P.steer;
 const sr=Math.atan2(P.vy-b*P.r,Math.abs(P.vx));
 const hb=inp.hb?1:0;
 const gripF=grip,gripR=grip*(1-hb*(1-C.lockGrip));
 const Ffy=clamp(-C.csF*sf,-gripF,gripF)*Wf,Fry=clamp(-C.csR*sr,-gripR,gripR)*Wr;
 // traction / frein (moteur du jeu) ; frein à main = frein arrière de la bibliothèque (brakeForce/2,5)
 const brkF=Math.min(brake*m*Math.min(C.mu,1.1)*g*.95+hb*m*g*.4,m*Math.min(C.mu,1.1)*g*.95);
 const eb=gas<.1&&P.vx>1?m*(.7+2.2*clamp(P.rpm,0,1))*Math.sqrt(GR[0]/GR[P.gear-1]):0;
 const Fx=Fd-(brkF+eb)*Math.sign(P.vx);
 const dragx=-C.rollResist*P.vx-C.airResist*P.vx*Math.abs(P.vx)-(C.cd*P.vx*Math.abs(P.vx)+C.roll*Math.sign(P.vx));
 const dragy=-C.rollResist*P.vy-C.airResist*P.vy*Math.abs(P.vy);
 const Tx=dragx+Fx,Ty=dragy+Math.cos(P.steer)*Ffy+Fry;
 const axc=Tx/m,ayc=Ty/m;
 // intégration en repère monde (comme la bibliothèque) puis retour au repère voiture
 const sn=Math.sin(P.h),cs=Math.cos(P.h);
 let wx=P.vx*sn+P.vy*cs,wz=-P.vx*cs+P.vy*sn;
 wx+=(axc*sn+ayc*cs)*dt;wz+=(-axc*cs+ayc*sn)*dt;
 const torque=Ffy*a-Fry*b;
 P.r+=torque/(m*C.inertiaScale)*dt;
 P.h+=P.r*dt;
 P.x+=wx*dt;P.z+=wz*dt;
 const s2=Math.sin(P.h),c2=Math.cos(P.h);
 P.vx=wx*s2-wz*c2;P.vy=wx*c2+wz*s2;
 if(P.vx<0&&!gas&&!rev){P.vx=0}
 P.ax=axc;P.ay=ayc;
 P.wspin=clamp((Fd-C.trac*.85)/(m*4),0,1)+(Math.abs(sr)>.2&&gas>.5&&!C.fwd?.6:0);
 P.beta=P.vx>.5?Math.atan2(P.vy,P.vx):0;
 const ang=Math.abs(P.beta);P.drift=clamp((ang-.12)/.3,0,1);P.side=P.drift>0?-Math.sign(P.beta):0;
 P.slipR=sr*(hb?1.6:1);P.slipF=sf;P.vth=P.r}

/* deux modèles au choix (Réglages > Conduite > Modèle) : « v8 » ou « cp » (carphysics2d) */
function physModel(){return typeof S!=='undefined'&&S.set&&S.set.pm==='cp'?'cp':(typeof PHYS_FORCE!=='undefined'?PHYS_FORCE:'v8')}
function physCar(pf,D,c){const ca=carA(pf,D,c),cb=carB(pf,D,c);return Object.assign(cb,ca)}
function physStep(P,inp,C,dt){const f=physModel()==='cp'?subB:subA,n=4,h=dt/n;for(let i=0;i<n;i++)f(P,inp,C,h,i===0);return P}
if(typeof module!=='undefined')module.exports={PHY,physCar,physState,physStep};
