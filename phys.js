/* No Hesi : physique v10 « propulsion » façon jeux de drift mobiles.
   - Transfert de poids : freiner charge l'avant et allège l'arrière (ça aide à tourner, ça peut lancer la glisse),
     accélérer charge l'arrière. Le poids met ~0,15 s à basculer.
   - Le gaz fait patiner les roues arrière selon le couple : plus elles patinent, moins l'arrière tient en latéral.
     C'est le gaz qui règle la glisse : on remet du gaz, l'arrière part ; on dose, l'angle se règle ; on lâche, ça
     raccroche. En 5e sur autoroute, pas assez de couple pour décrocher.
   - Le frein à main bloque l'arrière tant qu'on le tient : il lance ou prolonge une glisse.
   (ancienne description v8 ci-dessous)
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
const LOCK=.6,A0=.07;                                  // braquage max ; angle de dérive où le pneu donne ~76 % de sa force
const tire=a=>Math.tanh(a/A0);
function physCar(pf,D,c){
 const m=pf.kg,wb=D&&D.wb?D.wb:2.5,Pw=pf.hp*745.7,vm=pf.vmax/3.6,roll=m*.13,awd=!!(c&&c.awd),fwd=!!(c&&c.fwd);
 const a=wb*.47,b=wb*.53;
 const C_={m,wb,a,b,Iz:m*a*b*1.0,Pw,vm,roll,cd:Math.max(.05,(Pw/vm-roll)/(vm*vm)),
  mu:clamp(1.02+(pf.hand-8)*.04,.94,1.18),slide:.22,hold:.85,awd,fwd,turbo:!!pf.turbo,lag:pf.lag||.3,boost:pf.boost||0,
  trac:m*clamp(pf.acc*1.1,5,15),pw:clamp((pf.hp/pf.kg-.09)/.2,0,1)};C_.mu0=C_.mu;return C_}
function physState(x,z,h,v){return{x,z,h,vx:v||0,vy:0,r:0,steer:0,stIn:0,gear:1,rpm:.13,cut:0,spool:0,ax:0,ay:0,
 slipF:0,slipR:0,beta:0,wspin:0,shifted:0,rev:false,drift:0,side:0,vth:0,dl:0}}
const wrapA=a=>{while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a};
/* accroche latérale « arcade » selon la vitesse (en g) : donne une rotation d'environ 60°/s à 100 km/h */
const latMu=v=>clamp((1.35-.011*v)*v/(.9*9.81),1.5,4.6);
/* inp : {steer -1..1, gas 0..1, brake 0..1, hb 0/1, nitro 0/1, hold (départ arrêté)} */
function physStep(P,inp,C,dt){
 const n=PHY.sub,h=dt/n;for(let i=0;i<n;i++)sub(P,inp,C,h,i===0);return P}
function sub(P,inp,C,dt,first){
 const{m,wb,a,b}=C,g=PHY.g,GR=PHY.GR,brake=inp.brake||0;
 const v=Math.hypot(P.vx,P.vy),fwd=P.vx>0?v:0;
 // ---------- moteur et boîte ----------
 const gas=inp.hold?0:inp.gas;
 const rev=brake>.5&&!inp.gas&&P.vx<.6&&!inp.hold;P.rev=rev;if(P.cut>0)P.cut-=dt;
 const gv=C.vm*GR[P.gear-1];
 if(first){
  if(!rev){if(fwd/gv>.95&&P.gear<6&&gas>.1&&(P.wspin<.5||Math.abs(P.beta)<.15)){P.gear++;P.cut=.12;P.shifted=1}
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
 // ---------- poids sur les essieux : freiner charge l'avant et allège l'arrière, accélérer l'inverse ----------
 P.axs=(P.axs||0)+(P.ax-(P.axs||0))*Math.min(1,dt*6);           // le poids bascule en ~0,15 s
 const dz=m*clamp(P.axs,-12,10)*.3/wb;
 const Fzf=Math.max(m*g*b/wb-dz,m*g*.2),Fzr=Math.max(m*g*a/wb+dz,m*g*.2),Fzr0=m*g*a/wb;
 const muL=latMu(v)*C.mu/1.02,muX=Math.min(C.mu,1.1);
 const vyf=P.vy+a*P.r,vyr=P.vy-b*P.r;
 const ar=-Math.atan2(vyr,vxs);                       // dérive de l'arrière
 const hb=!!inp.hb&&v>4;
 // ---------- le gaz fait patiner l'arrière : plus il patine, moins il tient en latéral ----------
 // (couple aux roues comparé à ce que les pneus arrière encaissent : en 1re-2e-3e plein gaz une propulsion
 //  puissante patine, en 5e sur autoroute non)
 const Fdr=C.fwd?0:C.awd?Fd*.6:Fd;
 const sR=Fdr/(muX*Fzr*(1.39-C.slide));               // réglage « Glisse » : plus = l'arrière patine plus facilement                // > 1 : les roues arrière patinent
 const spin=clamp((sR-.62)/.6,0,1);
 let muR=muL*1.25*(1-.7*spin);                      // sans patinage, l'arrière tient plus que l'avant : stable
 if(hb)muR=Math.min(muR,muL*.5);                      // frein à main : roues arrière bloquées, elles glissent
 // ---------- direction : le volant règle la dérive de l'avant (contre-braquage automatique compris) ----------
 const fa=Math.atan2(vyf,vxs);                         // direction où va l'essieu avant
 const Fr=muR*Fzr*tire(ar),maxF=muL*Fzf;
 const db=(beta-(P.pb??beta))/dt;P.pb=beta;
 const w=clamp((Math.abs(beta)-.05)/.12,0,1);           // 0 = adhérence, 1 = glisse franche
 const at=P.stIn*A0*1.9;
 const lk=lerp(LOCK,1.05,w),delta=clamp(fa+at,-lk,lk);  // en glisse : braquage de drift (~60°) pour contre-braquer
 P.steer+=(delta-P.steer)*Math.min(1,dt*30);
 const af=P.steer-fa;
 const Ff=maxF*tire(af);
 // ---------- longitudinal ----------
 const sb=Math.sign(P.vx)||1;
 const brk=brake&&!rev?brake*muX*g*.95*m:0;
 const eb=gas<.1&&P.vx>1?m*(.7+2.2*clamp(P.rpm,0,1))*Math.sqrt(GR[0]/GR[P.gear-1]):0;
 const drag=C.cd*v*v+C.roll;
 const tracMax=m*muX*g*(C.awd?1:C.fwd?.62:.72);
 let Fx=Math.min(Fd,tracMax+(Fd-tracMax)*.35);P.wspin=Math.max(spin,clamp((Fd-tracMax)/(m*muX*g*.5),0,1))*(C.awd?.5:1);
 Fx-=(brk+eb+drag+(hb?m*g*.35:0))*sb;
 Fx-=g*m*.12*P.stIn*P.stIn*clamp(v/20,0,1)*sb;        // braquer fort coûte un peu de vitesse
 const cd=Math.cos(P.steer),sd=Math.sin(P.steer);
 const FX=Fx-Ff*sd,FY=Ff*cd+Fr;
 let Mz=a*Ff*cd-b*Fr;
 // ---------- garde-fous : pas de tête-à-queue, lacet un peu amorti ----------
 const ab=Math.abs(beta);
 if(ab>1.1)Mz+=Math.sign(beta)*(ab-1.1)*C.Iz*25-P.r*C.Iz*2;
 Mz-=P.r*C.Iz*.4;
 if(w>0)Mz+=C.Iz*3*db*w;                               // en glisse : amortit l'effet pendule (pas d'angle imposé)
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
if(typeof module!=='undefined')module.exports={PHY,physCar,physState,physStep};
