/* No Hesi : physique « modèle bicyclette » avec pneus et cercle d'adhérence (façon jeux de drift mobiles).
   - Deux essieux. Chaque pneu donne une force latérale selon son angle de dérive, plafonnée par l'adhérence
     (mu x charge) : à une vitesse donnée, le rayon de virage ne peut pas descendre sous v² / (mu g).
   - Braquer plus que ce que les pneus encaissent fait pousser l'avant (sous-virage) et freine la voiture.
   - Les pneus arrière partagent leur adhérence entre accélération et virage (cercle d'adhérence) : gros gaz en
     virage avec une voiture puissante = l'arrière décroche ; lâcher le gaz = il raccroche.
   - Frein à main = roues arrière bloquées : l'arrière glisse.
   - Aides : contre-braquage automatique, angle de braquage max qui baisse avec la vitesse, anti-tête-à-queue.
   Repère voiture : x vers l'avant, y vers la droite, r > 0 = tourne à droite. Monde : avant = (sin h, -cos h),
   droite = (cos h, sin h). beta = atan2(vy, vx) ; drift à droite => beta < 0. */
const PHY={g:9.81,dt:1/120,sub:3,GR:[.27,.42,.56,.7,.85,1.04]};
const TB=13,TC=1.45;                                   // courbe de pneu : pic vers 8-9°, ~80 % en pleine glisse
const tire=a=>Math.sin(TC*Math.atan(TB*a));
const A_PEAK=Math.tan(Math.PI/(2*TC))/TB;
function physCar(pf,D,c){
 const m=pf.kg,wb=D&&D.wb?D.wb:2.5,Pw=pf.hp*745.7,vm=pf.vmax/3.6,roll=m*.13,awd=!!(c&&c.awd),fwd=!!(c&&c.fwd);
 const a=wb*.46,b=wb*.54;                             // centre de gravité un peu en avant : stable à fond en courbe
 return{m,wb,a,b,Iz:m*a*b*1.05,hcg:.45,Pw,vm,roll,cd:Math.max(.05,(Pw/vm-roll)/(vm*vm)),
  mu:clamp(1.1+(pf.hand-8)*.04,.98,1.3),awd,fwd,turbo:!!pf.turbo,lag:pf.lag||.3,boost:pf.boost||0,
  trac:m*clamp(pf.acc*1.1,5,15),pw:clamp((pf.hp/pf.kg-.09)/.2,0,1)}}
function physState(x,z,h,v){return{x,z,h,vx:v||0,vy:0,r:0,steer:0,stIn:0,gear:1,rpm:.13,cut:0,spool:0,ax:0,ay:0,
 slipF:0,slipR:0,beta:0,wspin:0,shifted:0,rev:false,drift:0,side:0,vth:0}}
const wrapA=a=>{while(a>Math.PI)a-=2*Math.PI;while(a<-Math.PI)a+=2*Math.PI;return a};
/* force d'un essieu : Fx demandée (+ = pousse), slip latéral alpha ; renvoie [Fx, Fy, glisse 0..1] */
function axle(Fz,mu,Fxd,alpha,lock,vx,vyc){
 const max=mu*Fz;
 if(lock){                                            // roues bloquées : la force s'oppose à la glissade
  const sp=Math.hypot(vx,vyc)||1,k=max*.82/sp;return[-vx*k,-vyc*k,1]}
 // cercle d'adhérence : ce que le pneu donne en latéral réduit ce qu'il peut donner en traction, et inversement
 const ls=tire(alpha),kx=1.1,cap=max*kx*Math.sqrt(Math.max(.04,1-ls*ls*.8));
 let Fx=Fxd,spin=0;
 if(Math.abs(Fxd)>cap){spin=clamp((Math.abs(Fxd)-cap)/(.45*max),0,1);Fx=Math.sign(Fxd)*cap*(1-.12*spin)}
 const u=Fx/(max*kx),lat=Math.sqrt(Math.max(0,1-u*u))*(1-.5*spin);
 return[Fx,max*lat*ls,spin]}
/* inp : {steer -1..1, gas 0..1, brake 0..1, hb 0/1, nitro 0/1, hold (départ arrêté)} */
function physStep(P,inp,C,dt){
 if(inp.brake==null)inp.brake=0;const n=PHY.sub,h=dt/n;
 for(let i=0;i<n;i++)sub(P,inp,C,h,i===0);
 return P}
function sub(P,inp,C,dt,first){
 const{m,wb,a,b}=C,g=PHY.g,GR=PHY.GR,mu=C.mu;
 const v=Math.hypot(P.vx,P.vy),fwd=P.vx>0?v:0;        // la boîte suit la vitesse des roues, même en glisse
 // ---------- moteur et boîte ----------
 const gas=inp.hold?0:inp.gas;
 const rev=inp.brake>.5&&!inp.gas&&P.vx<.6&&!inp.hold;P.rev=rev;if(P.cut>0)P.cut-=dt;
 const gv=C.vm*GR[P.gear-1];
 if(first){
  if(!rev){if(fwd/gv>.95&&P.gear<6&&gas>.1&&P.wspin<.5){P.gear++;P.cut=.12;P.shifted=1}
   else if(P.gear>1&&fwd/(C.vm*GR[P.gear-2])<.64){P.gear--;P.shifted=-1}}
  else P.gear=1}
 const wr2=fwd/(C.vm*GR[P.gear-1]),launch=fwd<gv*.45?gas*(.5-wr2):0,free=inp.hold?.13+inp.gas*.86:0;
 let rpmT=Math.max(.13,wr2,launch,free);
 if(P.wspin>.05)rpmT=Math.min(1,rpmT+P.wspin*.45);
 P.rpm+=(rpmT-P.rpm)*Math.min(1,dt*(inp.hold?9:16));if(P.rpm>.985){P.rpm=.95;if(inp.hold)P.rpm=.9}
 const sh=C.turbo?1-1/(1+C.boost*.4):0;
 P.spool=C.turbo?clamp(P.spool+(gas>.5&&P.rpm>.32?dt/Math.max(.1,C.lag):-dt*3),0,1):1;
 const nit=inp.nitro?1.38:1,pc=.55+.45*Math.sin(clamp(wr2,0,1)*Math.PI*.55);
 let Fd=0;
 if(gas>0&&!rev&&P.cut<=0&&!(P.gear===6&&wr2>=1))Fd=gas*Math.min(C.trac*(inp.nitro?1.12:1),C.Pw*pc*(1-sh*(1-P.spool))*nit/Math.max(fwd,2.5));
 // ---------- marche arrière et très basse vitesse : cinématique ----------
 P.stIn+=clamp(inp.steer-P.stIn,-dt*6,dt*6);
 if(rev||P.vx<-.2||(v<2.5&&!Fd)){
  let vx=P.vx;
  if(rev)vx=Math.max(-6,vx-2.6*dt);
  else if(vx<-.2){vx+=(gas*12+inp.brake*8+.8)*dt;if(vx>-.2&&!gas)vx=0}
  else{vx=Math.max(0,vx-(inp.brake*8+.6+(inp.hb?3:0))*dt);if(!gas&&vx<.15)vx=0}
  const d=P.stIn*.55;P.steer+=(d-P.steer)*Math.min(1,dt*12);
  P.r=vx*Math.tan(P.steer)/wb;P.vx=vx;P.vy*=1-Math.min(1,dt*10);P.ax=0;P.ay=0;P.wspin=0;P.drift=0;
  move(P,dt);P.beta=0;P.slipR=0;P.slipF=0;return}
 // ---------- direction : angle max selon la vitesse + contre-braquage automatique ----------
 const vxs=Math.max(P.vx,1.5),beta=Math.atan2(P.vy,vxs);
 const dmax=clamp(wb*mu*g/(v*v+1)+A_PEAK*1.25,.2,.62);
 const cs=v>6?clamp((v-6)/6,0,1):0;                // contre-braquage : les roues suivent la trajectoire
 let delta=P.stIn*dmax+cs*Math.atan2(P.vy+a*P.r,vxs);   // les roues avant visent là où va l'essieu avant
 delta=clamp(delta,-.75,.75);P.steer+=(delta-P.steer)*Math.min(1,dt*14);
 // ---------- charges (transfert avant/arrière) ----------
 const dz=m*P.ax*C.hcg/wb;
 const Fzf=Math.max(m*g*b/wb-dz,m*g*.15),Fzr=Math.max(m*g*a/wb+dz,m*g*.15);
 // ---------- forces longitudinales demandées ----------
 const brk=inp.brake&&!rev?inp.brake*mu*m*g*.95:0,sb=Math.sign(P.vx)||1;
 let Fxf=0,Fxr=0;
 if(C.awd){Fxf=Fd*.38;Fxr=Fd*.62}else if(C.fwd)Fxf=Fd;else Fxr=Fd;
 Fxf-=sb*Math.min(brk*.62,mu*Fzf*.95);Fxr-=sb*Math.min(brk*.38,mu*Fzr*.95);
 // ---------- pneus ----------
 const vyf=P.vy+a*P.r,vyr=P.vy-b*P.r;
 const af=P.steer-Math.atan2(vyf,vxs),ar=-Math.atan2(vyr,vxs);
 const lockR=!!inp.hb&&v>2;
 // avant : force dans le repère de la roue
 const F=axle(Fzf,mu,Fxf,af,false,0,0),R=axle(Fzr,mu*1.08,lockR?0:Fxr,ar,lockR,P.vx,vyr);
 const cd=Math.cos(P.steer),sd=Math.sin(P.steer);
 const Ffx=F[0]*cd-F[1]*sd,Ffy=F[0]*sd+F[1]*cd;
 const drag=(C.cd*v*v+C.roll)*Math.sign(P.vx);
 const Fx=Ffx+R[0]-drag,Fy=Ffy+R[1];
 let Mz=a*Ffy-b*R[1];
 // anti-tête-à-queue : au-delà de ~60°, le nez est ramené vers la trajectoire
 const ab=Math.abs(beta);if(ab>1.05)Mz+=Math.sign(beta)*(ab-1.05)*C.Iz*30;
 Mz-=P.r*C.Iz*.6;                                     // amortissement léger du lacet
 // sortie de glisse : près de l'axe, la rotation en trop est freinée (pas d'effet pendule d'un côté à l'autre)
 if(ab<.26&&!lockR){const rg=clamp(v*Math.tan(P.stIn*dmax)/wb,-mu*g*1.1/v,mu*g*1.1/v);Mz-=(P.r-rg)*C.Iz*4.5*(1-ab/.26)}
 // ---------- intégration ----------
 const axb=Fx/m,ayb=Fy/m;
 P.vx+=(axb+P.r*P.vy)*dt;P.vy+=(ayb-P.r*P.vx)*dt;P.r+=Mz/C.Iz*dt;
 if(P.vx<0&&!rev&&!gas)P.vx=0;
 P.ax+=(clamp(axb,-14,14)-P.ax)*Math.min(1,dt*8);P.ay=ayb;
 P.wspin=Math.max(C.awd?R[2]*.5:R[2],C.fwd?F[2]:0)*(lockR?0:1);
 move(P,dt);
 P.beta=P.vx>.5?Math.atan2(P.vy,P.vx):0;
 const ang=Math.abs(P.beta);P.drift=clamp((ang-.12)/.3,0,1);P.side=P.drift>0?-Math.sign(P.beta):0;
 P.slipR=ar*(lockR?1.6:1)+Math.sign(ar||1)*P.wspin*.15;P.slipF=af;P.vth=P.r}
function move(P,dt){P.h+=P.r*dt;const s=Math.sin(P.h),c=Math.cos(P.h);P.x+=(P.vx*s+P.vy*c)*dt;P.z+=(-P.vx*c+P.vy*s)*dt}
if(typeof module!=='undefined')module.exports={PHY,physCar,physState,physStep};
