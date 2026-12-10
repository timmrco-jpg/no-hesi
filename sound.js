/* No Hesi : sons enregistrés par-dessus audio.js.
   - Moteur : deux vraies boucles enregistrées (bas régime / haut régime), jouées en boucle, pitchées selon le
     régime et fondues l'une dans l'autre ; le gaz ouvre un filtre (charge) ; rupteur à la zone rouge.
   - Turbo : souffle léger (bruit filtré), sans sifflement.
   - Interface et quelques effets de jeu : sons Kenney Interface Sounds (CC0).
   Crédits : boucle haut régime « Car Engine Loop » de qubodup (CC-BY 3.0, OpenGameArt) ; boucle bas régime
   « racing car engine sound loops » de domasx2 (CC0, OpenGameArt) ; interface : Kenney (CC0). */
(function(){
 const SFX_FILES=['click','hover','tab','back','toggle','slider','buy','error','equip','upgrade','mission','xpTick','combo','comboLost','driftScore','levelup','count','go','open','close'];
 const ALIAS={countdown:'count'};                 // nom utilisé par le jeu -> fichier
 const LAYER={levelup:1,mission:1,driftScore:1};  // on garde aussi le son généré en dessous
 const VOL={hover:.35,slider:.5,xpTick:.5,click:.8,tab:.8,combo:.75,comboLost:.8,count:.9,go:1};
 const buf={},eng={cfg:{kind:'inline',cyl:4,redline:7500,turbo:false},on:false};
 let ctx=null,N=null,loading=false;
 const orig={init:AU.init,sfx:AU.sfx,setEngine:AU.setEngine,engineUpdate:AU.engineUpdate,turbo:AU.turbo,blowoff:AU.blowoff};
 function load(){if(loading)return;loading=true;ctx=AU._ctx();N=AU._bus();if(!ctx||!N)return;
  const get=(name,url)=>fetch(url).then(r=>{if(!r.ok)throw new Error(url);return r.arrayBuffer()})
   .then(b=>new Promise((ok,ko)=>ctx.decodeAudioData(b,ok,ko))).then(d=>{buf[name]=d}).catch(e=>console.warn('son',url,e));
  Promise.all([...SFX_FILES.map(n=>get(n,'assets/sfx/'+n+'.mp3')),get('eLow','assets/engine/low.wav'),get('eHigh','assets/engine/high.wav')]).then(()=>{if(buf.eLow&&buf.eHigh)buildEngine()})}
 AU.init=function(){orig.init.apply(AU,arguments);if(!loading&&AU._ctx())load()};
 /* ---------- effets ---------- */
 AU.sfx=function(name,opt){opt=opt||{};const f=ALIAS[name]||name,b=buf[f];
  if(!b||!ctx){return orig.sfx.call(AU,name,opt)}
  if(LAYER[f])orig.sfx.call(AU,name,opt);
  try{const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=b;
   let rate=1+(Math.random()-.5)*.05;
   if(f==='upgrade')rate*=1+(opt.level||1)*.05;
   if(f==='xpTick')rate*=1+(opt.p||0)*.6;
   if(f==='combo')rate*=Math.pow(1.06,Math.min(12,(opt.n||1)-1));
   if(f==='count')rate*=1;
   s.playbackRate.value=rate;g.gain.value=VOL[f]||.9;s.connect(g);g.connect(N.sfx);s.start();s.onended=()=>{try{s.disconnect();g.disconnect()}catch(e){}}}catch(e){}};
 /* ---------- moteur ---------- */
 const LOW_RPM=1800,HIGH_RPM=7200;
 function buildEngine(){if(eng.on||!ctx)return;
  const mk=b=>{const s=ctx.createBufferSource();s.buffer=b;s.loop=true;const g=ctx.createGain();g.gain.value=0;s.connect(g);return{s,g}};
  eng.lo=mk(buf.eLow);eng.hi=mk(buf.eHigh);
  eng.lp=ctx.createBiquadFilter();eng.lp.type='lowpass';eng.lp.frequency.value=1800;eng.lp.Q.value=.7;
  eng.body=ctx.createBiquadFilter();eng.body.type='peaking';eng.body.frequency.value=180;eng.body.gain.value=4;eng.body.Q.value=.9;
  eng.out=ctx.createGain();eng.out.gain.value=0;
  eng.lo.g.connect(eng.lp);eng.hi.g.connect(eng.lp);eng.lp.connect(eng.body);eng.body.connect(eng.out);eng.out.connect(N.eng);
  const off=Math.random();eng.lo.s.start(0,off*buf.eLow.duration);eng.hi.s.start(0,off*buf.eHigh.duration);
  // turbo : souffle (bruit blanc filtré), très discret
  const nb=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),d=nb.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  eng.tn=ctx.createBufferSource();eng.tn.buffer=nb;eng.tn.loop=true;eng.tf=ctx.createBiquadFilter();eng.tf.type='bandpass';eng.tf.frequency.value=2200;eng.tf.Q.value=1.2;
  eng.tg=ctx.createGain();eng.tg.gain.value=0;eng.tn.connect(eng.tf);eng.tf.connect(eng.tg);eng.tg.connect(N.eng);eng.tn.start();
  eng.on=true;eng.last=0}
 AU.setEngine=function(c){c=c||{};eng.cfg={kind:c.kind||'inline',cyl:c.cyl||4,redline:c.redline||7500,turbo:!!c.turbo};
  if(!buf.eLow||!buf.eHigh)return orig.setEngine.call(AU,c)};   // tant que les boucles ne sont pas chargées : moteur généré
 const sm=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x)};
 AU.engineUpdate=function(rpm,thr,vol){
  if(!eng.on){return orig.engineUpdate.call(AU,rpm,thr,vol)}
  const t=ctx.currentTime,c=eng.cfg,red=c.redline||7500;rpm=Math.max(500,Math.min(red*1.05,rpm||900));thr=Math.max(0,Math.min(1,thr||0));vol=Math.max(0,Math.min(1,vol||0));
  // caractère par type de moteur : décale le pitch et la part des boucles
  const k=c.kind==='rotary'?{p:1.18,hi:1.25,lp:1.3}:c.kind==='v'?{p:c.cyl>=8?.78:.9,hi:.8,lp:.8}:c.kind==='boxer'?{p:.88,hi:.9,lp:.9}:c.cyl<=3?{p:1.08,hi:1,lp:1.1}:c.cyl>=6?{p:1.05,hi:1.1,lp:1.15}:{p:1,hi:1,lp:1};
  const r=rpm*k.p,x=sm(2300,5600,r)*Math.min(1,k.hi);
  const rl=Math.max(.5,Math.min(3,r/LOW_RPM)),rh=Math.max(.38,Math.min(1.4,r/HIGH_RPM));
  eng.lo.s.playbackRate.setTargetAtTime(rl,t,.03);eng.hi.s.playbackRate.setTargetAtTime(rh,t,.03);
  eng.lo.g.gain.setTargetAtTime(Math.cos(x*Math.PI/2)*.9,t,.05);eng.hi.g.gain.setTargetAtTime(Math.sin(x*Math.PI/2)*.75,t,.05);
  // charge : gaz = filtre ouvert et plus fort ; levé de pied = plus sourd
  eng.lp.frequency.setTargetAtTime((1100+thr*5200+rpm/red*2200)*k.lp,t,.06);
  let g=vol*(.32+.68*(.35+.65*thr))*(.75+.25*rpm/red);
  // rupteur
  if(rpm>red*.97&&thr>.5)g*=(Math.floor(t*22)%2)?1:.25;
  eng.out.gain.setTargetAtTime(g*.9,t,.03);eng.last=t};
 AU.turbo=function(spool,boost){if(!eng.on||!eng.cfg.turbo){if(eng.on)eng.tg.gain.setTargetAtTime(0,ctx.currentTime,.1);return}
  const t=ctx.currentTime,s=Math.max(0,Math.min(1,spool||0)),b=Math.max(0,Math.min(2.5,boost||0));
  eng.tf.frequency.setTargetAtTime(1600+s*2400,t,.08);eng.tg.gain.setTargetAtTime(s*s*(.25+.4*Math.min(1,b/1.4))*.035*(eng.out.gain.value>0?1:0),t,.08)};
 // si le jeu arrête d'appeler engineUpdate (menus en pause), on coupe
 setInterval(()=>{if(eng.on&&ctx&&ctx.currentTime-eng.last>.8){eng.out.gain.setTargetAtTime(0,ctx.currentTime,.1);eng.tg.gain.setTargetAtTime(0,ctx.currentTime,.1)}},500);
})();
