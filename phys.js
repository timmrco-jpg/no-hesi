/* No Hesi : physique de la voiture — modèle « bicyclette », pneus Pacejka simplifiés,
   cercle de friction à l'arrière (survirage à la remise des gaz), frein à main, boîte auto 6 rapports.
   Repère voiture : x vers l'avant, y vers la droite. Monde : avant = (sin h, -cos h), droite = (cos h, sin h). */
const PHY={g:9.81,B:9.5,C:1.32,dt:1/120,GR:[.27,.42,.56,.7,.85,1.04],H:.45};
function physCar(pf,D,c){
 const m=pf.kg,wb=D&&D.wb?D.wb:2.5,Pw=pf.hp*745.7,vm=pf.vmax/3.6,roll=m*.13;
 return{m,wb,a:wb*.47,b:wb*.53,Iz:m*1.6,Pw,vm,roll,cd:Math.max(.05,(Pw/vm-roll)/(vm*vm)),
  mu:clamp(1+(pf.hand-8)*.04,.88,1.18),awd:!!(c&&c.awd),turbo:!!pf.turbo,lag:pf.lag||.3,boost:pf.boost||0,trac:m*clamp(pf.acc*1.1,5,15)}}
function physState(x,z,h,v){return{x,z,h,vx:v||0,vy:0,r:0,steer:0,gear:1,rpm:.13,cut:0,spool:0,ax:0,ay:0,slipF:0,slipR:0,beta:0,wspin:0,shifted:0,rev:false}}
const pac=a=>Math.sin(PHY.C*Math.atan(PHY.B*a));
/* inp : {steer -1..1, gas 0..1, brake 0..1, hb 0/1, nitro 0/1, hold (départ arrêté)} */
function physStep(P,inp,C,dt){
 const{m,a,b,wb}=C,g=PHY.g,GR=PHY.GR;let vx=P.vx,vy=P.vy,r=P.r;
 const avx=Math.abs(vx),dir=vx>=-.2?1:-1;
 // direction : verrou qui se réduit avec la vitesse + contre-braquage automatique
 const lock=.62/(1+avx/13),beta=avx>2?Math.atan2(vy,avx):0;P.beta=beta;
 const assist=clamp(beta*.8,-.6,.6)*clamp((avx-3)/6,0,1),into=inp.steer*beta<0?1/(1+Math.abs(beta)*1.1):1;
 const tgt=clamp(inp.steer*lock*into+assist,-.75,.75);P.steer+=clamp(tgt-P.steer,-dt*3.4,dt*3.4);const d=P.steer*dir;
 // charges (transfert de masse)
 const Nf=Math.max(m*g*.15,m*g*b/wb-m*P.ax*PHY.H/wb),Nr=Math.max(m*g*.15,m*g*a/wb+m*P.ax*PHY.H/wb);
 // moteur et boîte
 let gas=inp.hold?0:inp.gas,rev=false;
 if(inp.brake>.5&&!inp.gas&&vx<.6&&!inp.hold){rev=true}
 P.rev=rev;
 if(P.cut>0)P.cut-=dt;
 const spd=Math.hypot(vx,vy),gv=C.vm*GR[P.gear-1],wr=spd/gv;
 if(!rev){if(wr>.95&&P.gear<6&&gas>.1){P.gear++;P.cut=.14;P.shifted=1}
  else if(P.gear>1&&spd/(C.vm*GR[P.gear-2])<.64){P.gear--;P.shifted=-1}}
 else P.gear=1;
 const wr2=spd/(C.vm*GR[P.gear-1]),launch=vx<gv*.45?inp.gas*(.5-wr2):0,free=inp.hold?.13+inp.gas*.86:0;
 let rpmT=Math.max(.13,wr2,launch,free);if(P.wspin>.15)rpmT=Math.min(1,rpmT+P.wspin*.5);
 P.rpm+=(rpmT-P.rpm)*Math.min(1,dt*(inp.hold?9:18));if(P.rpm>.985){P.rpm=.95;if(inp.hold)P.rpm=.9}
 const sh=PHY.boostShare=C.turbo?1-1/(1+C.boost*.4):0;
 P.spool=C.turbo?clamp(P.spool+(gas>.5&&P.rpm>.32?dt/Math.max(.1,C.lag):-dt*3),0,1):1;
 const nit=inp.nitro?1.38:1,pc=.55+.45*Math.sin(clamp(wr2,0,1)*Math.PI*.55);
 let Fd=0;
 if(rev)Fd=vx>-6?-m*2.6:0;
 else if(gas>0&&P.cut<=0&&!(P.gear===6&&wr2>=1)){Fd=gas*Math.min(C.trac*(inp.nitro?1.12:1),C.Pw*pc*(1-sh*(1-P.spool))*nit/Math.max(avx,2.5))}
 // freins
 const brk=!rev&&inp.brake>0&&avx>.3?inp.brake*m*8.8:0,hb=inp.hb&&avx>.3?m*3.6:0;
 let Fxf=-dir*brk*.66+(C.awd?Fd*.4:0),Fxr=-dir*(brk*.34+hb)+Fd*(C.awd?.6:1);
 const muF=C.mu*Nf,muR=C.mu*(inp.hb?.5:1.1-.3*clamp((Math.abs(beta)-.08)/.25,0,1)*clamp(gas*1.4-.3,0,1))*Nr;
 Fxf=clamp(Fxf,-muF,muF);
 P.wspin=Math.max(0,(Math.abs(Fxr)-muR)/muR)*(Fd>0?1:0);Fxr=clamp(Fxr,-muR,muR);
 // pneus
 const vxa=Math.max(avx,3),af=Math.atan2(vy+a*r,vxa)-d,ar=Math.atan2(vy-b*r,vxa);
 P.slipF=af;P.slipR=ar;
 const ef=Math.sqrt(Math.max(.1,1-(Fxf/muF)**2)),er=Math.max(.45,Math.sqrt(Math.max(0,1-(.8*Fxr/muR)**2)));
 const low=clamp(avx/2.5,0,1);
 let Fyf=-muF*ef*pac(af)*low,Fyr=-muR*er*pac(ar)*low;
 // traînée
 const drag=C.cd*vx*avx+(avx>.1?C.roll*Math.sign(vx):0);
 const cd=Math.cos(d),sd=Math.sin(d);
 const Fx=Fxr+Fxf*cd-Fyf*sd-drag,Fy=Fyr+Fyf*cd+Fxf*sd,tq=a*(Fyf*cd+Fxf*sd)-b*Fyr;
 const ax=Fx/m,ay=Fy/m;P.ax+=(clamp(ax,-12,12)-P.ax)*Math.min(1,dt*8);P.ay=ay;
 vx+=(ax+vy*r)*dt;vy+=(ay-vx*r)*dt;r+=tq/C.Iz*dt;
 // à basse vitesse : comportement « cinématique » (on peut tourner sur place en roulant doucement)
 if(avx<4){const k=Math.min(1,dt*10*(1-avx/4));r+=(vx*Math.tan(d)/wb-r)*k;vy*=1-k}
 r*=1-dt*.35;
 // limiteur d'angle et maintien de la vitesse en glisse (arcade)
 const ab=Math.abs(beta);if(ab>.72&&avx>3)r+=(beta-Math.sign(beta)*.72)*dt*12;
 if(ab>.12&&avx>6&&!inp.hb){const k=m*(1.6+gas*2.6)*clamp((ab-.12)/.4,0,1)*dt/m;vx+=k*Math.cos(beta);vy+=k*Math.sin(beta)}
 if(!gas&&!rev&&Math.abs(vx)<.25&&(inp.brake||Math.abs(vx)<.08)){vx=0;vy*=.8;r*=.8}
 P.vx=vx;P.vy=vy;P.r=r;
 P.h+=r*dt;const s=Math.sin(P.h),c=Math.cos(P.h);P.x+=(vx*s+vy*c)*dt;P.z+=(-vx*c+vy*s)*dt;
 return P}
if(typeof module!=='undefined')module.exports={PHY,physCar,physState,physStep};
