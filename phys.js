/* No Hesi : physique « assistée » façon jeux de drift mobiles.
   ADHÉRENCE (par défaut) : la voiture va là où pointent les roues.
   - Le volant fixe la courbe : plein braquage = virage le plus serré possible À CETTE VITESSE (rayon max selon la
     vitesse, jamais au-delà de ~92 % de l'adhérence : la voiture ne décroche pas toute seule).
   - Tourner coûte de la vitesse (frottement des pneus) : plein braquage à haute vitesse, la voiture ralentit jusqu'à
     la vitesse où elle passe. Freiner fait tourner plus court (on ralentit), et le freinage reste stable (ABS).
   - Le glissement latéral est effacé par les pneus en quelques dixièmes de seconde.
   DRIFT (frein à main en braquant, au-dessus de ~30 km/h) : un état piloté.
   - L'angle se règle au gaz (plus de gaz = plus d'angle) et au volant (vers l'intérieur = plus d'angle et virage plus
     serré, contre-braquer = moins) ; contre-braquage des roues automatique ; pas de tête-à-queue.
   - Lâcher le gaz (et le frein à main) : la voiture se redresse en ~0,4 s et raccroche.
   Repère voiture : x vers l'avant, y vers la droite, r > 0 = tourne à droite. Monde : avant = (sin h, -cos h),
   droite = (cos h, sin h). beta = atan2(vy, vx) ; drift à droite => beta < 0. */
const PHY={g:9.81,dt:1/120,GR:[.27,.42,.56,.7,.85,1.04]};
function physCar(pf,D,c){
 const m=pf.kg,wb=D&&D.wb?D.wb:2.5,Pw=pf.hp*745.7,vm=pf.vmax/3.6,roll=m*.13,awd=!!(c&&c.awd),fwd=!!(c&&c.fwd);
 const C_={m,wb,Pw,vm,roll,cd:Math.max(.05,(Pw/vm-roll)/(vm*vm)),
  mu:clamp(1.02+(pf.hand-8)*.04,.94,1.18),slide:.22,hold:.85,awd,fwd,turbo:!!pf.turbo,lag:pf.lag||.3,boost:pf.boost||0,
  trac:m*clamp(pf.acc*1.1,5,15),pw:clamp((pf.hp/pf.kg-.09)/.2,0,1)};C_.mu0=C_.mu;return C_}
function physState(x,z,h,v){return{x,z,h,vx:v||0,vy:0,r:0,steer:0,stIn:0,gear:1,rpm:.13,cut:0,spool:0,ax:0,ay:0,
 slipF:0,slipR:0,beta:0,wspin:0,shifted:0,rev:false,drift:0,side:0,vth:0}}
const wrapA=a=>{while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a};
const LOCK=.55;                                        // braquage max des roues (rad) à l'arrêt
/* inp : {steer -1..1, gas 0..1, brake 0..1, hb 0/1, nitro 0/1, hold (départ arrêté)} */
function physStep(P,inp,C,dt){
 const{m,wb}=C,g=PHY.g,GR=PHY.GR,muG=C.mu*g,brake=inp.brake||0;
 let v=Math.hypot(P.vx,P.vy);const fwd=P.vx>0?v:0;
 // ---------- moteur et boîte ----------
 const gas=inp.hold?0:inp.gas;
 const rev=brake>.5&&!inp.gas&&P.vx<.6&&!inp.hold;P.rev=rev;if(P.cut>0)P.cut-=dt;
 const gv=C.vm*GR[P.gear-1];
 if(!rev){if(fwd/gv>.95&&P.gear<6&&gas>.1){P.gear++;P.cut=.12;P.shifted=1}
  else if(P.gear>1&&fwd/(C.vm*GR[P.gear-2])<.64){P.gear--;P.shifted=-1}}
 else P.gear=1;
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
  const d=P.stIn*LOCK;P.steer+=(d-P.steer)*Math.min(1,dt*12);
  P.r=vx*Math.tan(P.steer)/wb;P.vx=vx;P.vy*=1-Math.min(1,dt*10);P.ax=0;P.ay=0;P.wspin=0;P.drift=0;P.side=0;
  move(P,dt);P.beta=0;P.slipR=0;P.slipF=0;return P}
 let beta=Math.atan2(P.vy,Math.max(P.vx,.5));
 // ---------- forces le long de la trajectoire ----------
 const sb=Math.sign(P.vx)||1;
 const brk=brake&&!rev?brake*Math.min(muG,1.1*g)*.95:0;                        // ABS : jamais de blocage
 const eb=gas<.1&&P.vx>1?(.7+2.2*clamp(P.rpm,0,1))*Math.sqrt(GR[0]/GR[P.gear-1]):0;   // frein moteur
 const drag=(C.cd*v*v+C.roll)/m;
 // ---------- déclenchement du drift ----------
 const hb=!!inp.hb;
 if(hb&&v>8&&P.drift<.5){
  const s=Math.abs(P.stIn)>.15?Math.sign(P.stIn):Math.abs(P.r)>.12?Math.sign(P.r):0;
  if(s){P.side=s;P.drift=1}}
 const keep=hb||(!C.fwd&&gas>.35-C.slide*.4);
 if(P.drift>0){
  if(v<5)P.drift=0;
  else if(keep)P.drift=1;
  else if(Math.abs(beta)<.07)P.drift=0;
  if(P.drift&&-P.stIn*(P.side||1)>.6&&Math.abs(beta)<.16)P.drift=0;   // contre-braquer franchement : on sort du drift
  else P.drift=.5}                                    // en train de raccrocher
 const side=P.side||1,into=Math.max(0,P.stIn*side),counter=Math.max(0,-P.stIn*side);
 let ax,ay,r;
 if(P.drift>0){
  // ---------- DRIFT ----------
  let ang=0;
  if(keep){
   ang=(.4+(.14+.1*C.pw)*gas+.14*into-.55*counter)*(.25+.9*C.hold);
   if(hb)ang=Math.max(ang,.75);
   if(inp.nitro)ang+=.05;if(C.awd)ang*=.78;
   ang=clamp(ang,.08,1.05)}
  const bt=-side*ang,kb=keep?(hb?5:4):3.6;
  const nb=beta+(bt-beta)*Math.min(1,dt*kb);
  // la trajectoire tourne vers l'intérieur : plus si on braque vers l'intérieur, moins si on contre-braque
  // le volant trace la ligne : neutre = la voiture tourne doucement du côté du drift, vers l'intérieur = serré,
  // contre-braquer = la ligne s'ouvre ; l'angle, lui, reste stable (réglé surtout au gaz)
  const rD=Math.min(v*Math.tan(LOCK)/wb,(1.35-.011*v)*C.mu/1.02);
  const om=rD*clamp(.3*side+.7*P.stIn,-.8,1)*(keep?1:.8),lat=Math.abs(om)*v;
  // vitesse : le moteur pousse (roues arrière qui patinent), la glisse freine
  const push=Math.min(Fd/m,muG*.9)*Math.cos(Math.abs(beta))*(C.fwd?.5:1);
  const scrub=g*C.mu*(.16+.5*Math.sin(Math.min(Math.abs(beta),1.2)))+(hb?g*.3:0);
  const along=push-scrub-drag-brk;
  const nv=Math.max(0,v+along*dt);
  const th=P.h+beta,nth=th+om*dt,nh=nth-nb;
  r=(nh-P.h)/dt;ax=along;ay=lat*side;
  P.vx=nv*Math.cos(nb);P.vy=nv*Math.sin(nb);
  P.wspin=keep&&!hb&&!C.fwd?.55+.45*gas:0;
  P.steer+=(clamp(nb*.9+P.stIn*.22,-.75,.75)-P.steer)*Math.min(1,dt*12);
  P.r=r;move(P,dt)}
 else{
  // ---------- ADHÉRENCE ----------
  // longitudinal : moteur, frein, frein moteur, frottements ; le patinage au départ limite la poussée
  const tracMax=muG*(C.awd?1:C.fwd?.62:.72);
  let acc=Fd/m;P.wspin=clamp((acc-tracMax)/(muG*.5),0,1)*(C.awd?.4:1);acc=Math.min(acc,tracMax+(acc-tracMax)*.25);
  let along=acc-(brk+eb+drag)*sb;
  if(hb)along-=g*.45*sb;                              // frein à main tout droit : ça freine
  // le volant fixe directement la vitesse de rotation : vive à toutes les vitesses (style arcade),
  // un peu moins à très haute vitesse ; à basse vitesse, limitée par la géométrie (empattement, braquage)
  const vv=Math.max(P.vx,0),rMax=Math.min(vv*Math.tan(LOCK)/wb,(1.35-.011*vv)*C.mu/1.02);
  const rWant=P.stIn*rMax;
  P.r+=(rWant-P.r)*Math.min(1,dt*18);
  // la trajectoire suit le nez (le glissement latéral disparaît en ~0,1 s)
  const alat=P.r*P.vx-(P.vy+.07*P.r*P.vx)*14;        // + une petite dérive naturelle en virage (~3-4°)
  // braquer fort coûte un peu de vitesse
  const scrub=g*.26*P.stIn*P.stIn*clamp(v/20,0,1);
  along-=scrub*sb;
  P.vx+=(along+P.r*P.vy)*dt;P.vy+=(alat-P.r*P.vx)*dt;
  if(P.vx<0&&!gas)P.vx=0;
  ax=along;ay=alat;
  const dl=clamp(Math.atan(wb*rWant/Math.max(vv,1)),-LOCK,LOCK)*.6+P.stIn*LOCK*.4;P.steer+=(dl-P.steer)*Math.min(1,dt*14);
  move(P,dt);P.side=0}
 P.ax+=(clamp(ax,-14,14)-P.ax)*Math.min(1,dt*8);P.ay=ay;
 P.beta=P.vx>.5?Math.atan2(P.vy,P.vx):0;
 // pour les effets (fumée, crissement) : rien en virage normal, sauf tout près de la limite
 const lim=P.drift>0?0:Math.abs(P.stIn)>.9&&v>22?.15:0;
 P.slipR=P.drift>0?-P.beta+(P.beta<0?-.12:.12)*(keep?1:.3):lim*Math.sign(ay||1);P.slipF=P.steer;P.vth=P.r;
 return P}
function move(P,dt){P.h+=P.r*dt;const s=Math.sin(P.h),c=Math.cos(P.h);P.x+=(P.vx*s+P.vy*c)*dt;P.z+=(-P.vx*c+P.vy*s)*dt}
if(typeof module!=='undefined')module.exports={PHY,physCar,physState,physStep};
