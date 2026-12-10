/* No Hesi : écrans, garage, caisses, réglages, missions, sons d'interface, démarrage */
const RARC=['#9aa4b2','#29b6ff','#a24bff','#ffb000','#ff2e88'];
const hex=h=>'#'+h.toString(16).padStart(6,'0');
if(S.set.mus==null)S.set.mus=.7;if(S.set.sfx==null)S.set.sfx=.9;
const vols=()=>AU.setVolumes({master:1,music:S.set.mus,sfx:S.set.sfx});

/* ---------- Fin de course, XP, missions ---------- */
function runVals(fin){return{nm:R.nm,insane:R.insane,top:Math.round(R.top),score:Math.round(R.score),splits:R.splits,maxC:R.maxC,km:R.dist/1000,runs:fin?1:0}}
function today(){const d=new Date();return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate()}
function ensureMissions(){const day=today();if(S.miss.day===day&&S.miss.list.length)return;let h=7;for(const ch of day)h=(h*31+ch.charCodeAt(0))>>>0;
 const r=()=>((h=(h*1664525+1013904223)>>>0)/4294967296),pool=Object.keys(MP),list=[],tier=S.lvl>=12?2:S.lvl>=5?1:0;
 while(list.length<3){const id=pool.splice(Math.floor(r()*pool.length),1)[0];list.push({id,tgt:MP[id].t[tier],p:0,done:false,cl:false})}S.miss={day,list};save()}
function missionProgress(rv,fin){for(const m of S.miss.list){if(m.done||!MP[m.id])continue;const d=MP[m.id],v=d.cum?m.p+(rv[d.k]||0):Math.max(m.p,rv[d.k]||0);
 if(v>=m.tgt){m.p=m.tgt;m.done=true;toast('Mission réussie',d.d(m.tgt));AU.sfx('mission')}else if(fin)m.p=v}}
function levelReward(l){const r={l,cr:250+50*l,c:l%10===0?'legend':l%5===0?'sport':'street'};S.cr+=r.cr;S.cases[r.c]++;return r}
function addXp(n){const ups=[];S.xp+=n;while(S.xp>=need(S.lvl)){S.xp-=need(S.lvl);S.lvl++;ups.push(levelReward(S.lvl))}return ups}
function endRun(){
 if(G.mode==='after'||!R)return;if(R.dOn)bankDrift();G.mode='after';G.paused=false;$('#pause').hidden=true;$('#hud').hidden=true;$('#warn').hidden=true;if(G.view>=2)setView(0,true);
 const sc=Math.round(R.score),cr=Math.round(sc/40),xp=Math.round(sc/20+R.nm*6+R.drifts*8),rec=sc>S.best&&sc>0;
 if(rec)S.best=sc;S.top=Math.max(S.top,Math.round(R.top));S.km+=R.dist/1000;S.nmTot+=R.nm;S.runs++;
 missionProgress(runVals(true),true);const oL=S.lvl,oX=S.xp;S.cr+=cr;const ups=addXp(xp);save();
 $('#rTitle').textContent=R.crash?'Crash':'Course terminée';$('#rRec').hidden=!rec;$('#rCr').textContent=fmt(cr);$('#rXpT').textContent='+'+fmt(xp)+' XP';$('#rUps').textContent='';
 const it=[['Frôlements',R.nm],['Drifts',R.drifts],['Meilleur drift',fmt(R.bestDrift)],['Lane splits',R.splits],['Vitesse max',Math.round(R.top)+' km/h'],['Distance',fx1(R.dist/1000)+' km'],['Insane',R.insane],['Meilleur combo',R.maxC]];
 $('#rStats').innerHTML=it.map(([a,b])=>`<div><b>${b}</b>${a}</div>`).join('');
 show('results');if(rec)setTimeout(()=>AU.sfx('levelup'),900);
 const t0=performance.now();let shownL=oL,tk=0;
 const step=now=>{const p=clamp((now-t0)/1100,0,1),e=1-Math.pow(1-p,3);$('#rScore').textContent=fmt(sc*e);
  const q=clamp((now-t0-500)/1500,0,1);let l=oL,x=oX+xp*q;while(x>=need(l)){x-=need(l);l++}
  if(q>0&&q<1&&now-tk>90){tk=now;AU.sfx('xpTick')}
  if(l!==shownL){shownL=l;const lb=$('#rLv');lb.classList.remove('pop');void lb.offsetWidth;lb.classList.add('pop');AU.sfx('levelup');const u=ups.find(u=>u.l===l);
   if(u){const c=document.createElement('span');c.textContent=`Niveau ${l} : +${fmt(u.cr)} cr + ${CASEBY[u.c].n}`;$('#rUps').append(c)}}
  $('#rLv').textContent=l;$('#rXp').style.width=x/need(l)*100+'%';if((p<1||q<1)&&G.screen==='results')requestAnimationFrame(step)};
 requestAnimationFrame(step)}

/* ---------- Navigation ---------- */
const MUS={menu:'menu',garage:'menu',cases:'menu',missions:'menu',results:'menu'};  // une seule musique dans tous les menus
function show(id){G.screen=id;$$('.screen').forEach(s=>s.classList.toggle('on',s.id===id));$('#top').hidden=!id;$('#bBack').hidden=!id||id==='menu'||id==='results';
 document.body.classList.toggle('nav',id==='menu');document.body.classList.toggle('gd',id==='garage'&&!!G.tab);$$('#nav [data-go]').forEach(b=>b.classList.toggle('on',b.dataset.go===id));
 if(id){refreshTop();AU.music(MUS[id]||'menu')}}
function toMenuMode(){G.mode='menu';R=null;resetRoad();setAmb('nuit');setCar(S.sel);setView(0,true);$('#hud').hidden=true;$('#pause').hidden=true;G.paused=false}
function go(id){if(G.screen===id&&id!=='menu')return;if(G.mode!=='menu')toMenuMode();else if(G.screen==='garage'&&id!=='garage')setCar(S.sel);
 show(id);setStage(id==='garage'?'garage':'road');
 if(id==='garage'){G.gsel=S.sel;G.tab=null;showGarageCar(G.gsel);orbPreset('cars');renderGarage()}if(id==='cases')renderCases();if(id==='missions'){ensureMissions();renderMissions()}}
function refreshTop(){
 $('#tLv').textContent=S.lvl;$('#tXp').style.width=clamp(S.xp/need(S.lvl),0,1)*100+'%';$('#tCr').textContent=fmt(S.cr);
 const nc=S.cases.street+S.cases.sport+S.cases.legend;$('#nCases').textContent=nc||'';$('#nCases2').textContent=nc||'';
 ensureMissions();const nm=S.miss.list.filter(m=>m.done&&!m.cl).length;$('#nMis').textContent=nm||'';
 const c=byId[S.sel],o=cs(S.sel),pf=perf(S.sel);$('#ctRar').className='rar r'+c.r;$('#ctRar').textContent=RAR[c.r].n;$('#ctName').textContent=c.n;
 $('#ctInfo').textContent=`${fmt(pf.hp)} ch · ${fmt(pf.vmax)} km/h · ${c.awd?'4 roues motrices':'propulsion'}`;$('#ctStars').innerHTML='★'.repeat(o.st)+'<i>'+'★'.repeat(5-o.st)+'</i>';
 $('#mBest').textContent=fmt(S.best);$('#bMute .wv').style.display=S.set.mute?'none':''}

/* ---------- Garage ---------- */
const ICO={cars:'<path d="M3 15v-3l2-5h14l2 5v3z"/><circle cx="7.5" cy="15.5" r="2"/><circle cx="16.5" cy="15.5" r="2"/>',
 engine:'<path d="M4 9h3l2-2h6v3h2l2-2h1v9h-1l-2-2h-2v3H8l-2-2H4z"/>',turbo:'<circle cx="12" cy="12" r="8"/><path d="M12 12c0-3 3-4 5-2M12 12c3 0 4 3 2 5M12 12c0 3-3 4-5 2M12 12c-3 0-4-3-2-5"/>',
 chassis:'<path d="M4 18h16M6 18v-5l3-6h6l3 6v5"/><path d="M9 13h6"/>',body:'<path d="M3 16h18M5 16l2-6h10l2 6M8 10V7h8v3"/>',paint:'<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>'};
const TABS=[['engine','Moteur'],['turbo','Turbo'],['chassis','Châssis'],['body','Kits'],['paint','Peinture']],TABN=Object.fromEntries(TABS);
$('#gTabs').innerHTML=TABS.map(([k,n])=>`<button class="btn" data-t="${k}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${ICO[k]}</svg>${n}</button>`).join('');
function pay(n){if(S.cr<n){toast('Pas assez de crédits',`Il manque ${fmt(n-S.cr)} crédits.`);AU.sfx('error');return false}S.cr-=n;AU.sfx('buy');return true}
function garageChanged(rebuild){save();if(rebuild)showGarageCar(G.gsel);renderGarage();refreshTop()}
function gstat(n,v,a,b,t,ghost){const w=clamp((v-a)/(b-a),.03,1)*100,g=ghost!=null?clamp((ghost-a)/(b-a),.03,1)*100:0;
 return`<div class="gs"><span>${n}</span><b>${t}</b><div class="bar">${g>w?`<i class="gh" style="width:${g}%"></i>`:''}<i style="width:${w}%"></i></div></div>`}
function renderStats(pf,ghost){
 $('#gStats').innerHTML=gstat('Puissance',pf.hp,60,800,fmt(pf.hp)+' ch',ghost&&ghost.hp)+gstat('Vitesse max',pf.vmax,140,400,fmt(pf.vmax)+' km/h',ghost&&ghost.vmax)+
  gstat('0 à 100',14-pf.zero,2,12,fx1(pf.zero)+' s',ghost&&14-ghost.zero)+gstat('Grip',pf.hand,6.5,11,fx1(pf.hand),ghost&&ghost.hand)}
function nextPf(id,o,f){const o2=JSON.parse(JSON.stringify(o));f(o2);return perf(id,o2)}
function renderGarage(){
 const id=G.gsel,c=byId[id],own=!!S.cars[id],o=cs(id),pf=perf(id,o),tab=G.tab;
 $$('#gTabs button').forEach(b=>b.classList.toggle('on',b.dataset.t===tab));document.body.classList.toggle('gd',!!tab);
 $('#gRar').className='rar r'+c.r;$('#gRar').textContent=RAR[c.r].n;$('#gName').textContent=c.n;$('#gStars').innerHTML=own?'★'.repeat(o.st)+'<i>'+'★'.repeat(5-o.st)+'</i>':'';
 $('#gCount').textContent=(CARS.indexOf(c)+1)+' / '+CARS.length;
 $('#gInfo').textContent=own?`${c.awd?'4 roues motrices':'Propulsion'} · ${ENG[o.eng||c.eng].n}`:`Pas encore à toi · elle sort des caisses`;
 const tk=$('#gTake');tk.disabled=own&&S.sel===id;tk.className='btn '+(own?'p':'');tk.textContent=!own?'Trouver en caisse':S.sel===id?'Au volant':'Prendre le volant';
 renderStats(pf);$('#gDrawer').hidden=!tab;if(!tab)return;$('#gDT').textContent=TABN[tab];
 let h='';
 if(!own)h+=`<p class="lockmsg">Gagne cette voiture dans une caisse (${RAR[c.r].n.toLowerCase()}) pour la préparer.</p>`;
 else if(tab==='cars'){h+=`<div class="gact">${own?(S.sel===id?'<button class="btn" disabled>Au volant</button>':'<button class="btn p" data-a="take">Prendre le volant</button>'):`<span class="mu">Pas encore à toi : elle sort des caisses.</span>`}<span class="mu" style="margin-left:auto;font-size:12px">${c.awd?'4 roues motrices':'Propulsion'} · ${ENG[o.eng||c.eng].n}</span></div>`+
   `<div class="grid">${CARS.map(k=>{const ow=S.cars[k.id];return`<button class="cc r${k.r}${ow?'':' lock'}${k.id===id?' sel':''}${k.id===S.sel?' cur':''}" data-c="${k.id}"><img src="${TH[k.id]||''}" alt="">${k.n}<small>${ow?'★'.repeat(ow.st):''}</small></button>`}).join('')}</div>`}
 else if(tab==='engine'){const e=pf.eng;
  h+=`<div class="card"><small>Moteur installé</small><b>${e.n}</b><span>${fmt(pf.hp)} ch au total · ${fmt(pf.kg)} kg</span></div>`+
   UPG.map(u=>{const l=o.up[u.id],cost=l<5?upCost(c,l):0,np=l<5?nextPf(id,o,x=>x.up[u.id]++):pf,g=Math.round(np.hp-pf.hp);
    return`<div class="up"><div><b>${u.n}</b><small>${u.d}</small><div class="pips">${[0,1,2,3,4].map(i=>`<i class="${i<l?'on':''}"></i>`).join('')}</div>${l<5?`<span class="gain">+${g} ch${np.zero<pf.zero-.04?' · '+fx1(pf.zero-np.zero)+' s au 0-100':''}</span>`:''}</div>${l<5?`<button class="btn sm ${S.cr>=cost?'c':''}" data-up="${u.id}">Niv. ${l+1} · ${fmt(cost)}</button>`:'<span class="max">MAX</span>'}</div>`}).join('')+
   `<h4>Swap moteur</h4>`+Object.entries(ENG).map(([k,e2])=>{const cur=k===o.eng,lock=S.lvl<e2.lvl;return`<div class="up sw${cur?' cur':''}"><div><b>${e2.n}</b><small>${e2.hp} ch de base${e2.rot?' · rotatif':''}${k===c.eng?' · d\'origine':''}</small></div>${cur?'<span class="max">Installé</span>':lock?`<span class="max">Niveau ${e2.lvl}</span>`:`<button class="btn sm" data-eng="${k}">${k===c.eng?'Remettre · 0':'Swap · '+fmt(e2.price)}</button>`}</div>`}).join('')}
 else if(tab==='turbo'){
  if(!o.turbo){const np=nextPf(id,o,x=>{x.turbo=true;x.boost=.6});h+=`<div class="card"><small>Pas de turbo</small><b>Kit turbo complet</b><span>Turbo, collecteur, wastegate et dump valve. +${Math.round(np.hp-pf.hp)} ch, puis tu règles la pression ici.</span><br><button class="btn c" data-a="turbo">Installer · ${fmt(TURBO_PRICE)} cr</button></div>`}
  else{h+=`<div class="card"><small>Pression du turbo</small><b id="bVal">${fx1(pf.boost)} bar</b><label class="sl" style="margin:4px 0"><input type="range" id="boost" min="0.3" max="${pf.maxB}" step="0.05" value="${pf.boost}" aria-label="Pression du turbo"></label>
    <span>Max ${fx1(pf.maxB)} bar (durites et débit). Plus de pression = plus de chevaux, mais le turbo souffle plus tard (${fx1(pf.lag)} s).</span></div>`+
   TUP.map(u=>{const l=o.tu[u.id],cost=l<5?upCost(c,l):0,np=l<5?nextPf(id,o,x=>x.tu[u.id]++):pf,g=Math.round(np.hp-pf.hp);
    return`<div class="up"><div><b>${u.n}</b><small>${u.d}</small><div class="pips">${[0,1,2,3,4].map(i=>`<i class="${i<l?'on':''}"></i>`).join('')}</div>${l<5?`<span class="gain">${g>0?'+'+g+' ch':np.maxB>pf.maxB?'+'+fx1(np.maxB-pf.maxB)+' bar max':np.lag<pf.lag?'turbo plus vif':''}</span>`:''}</div>${l<5?`<button class="btn sm ${S.cr>=cost?'c':''}" data-tu="${u.id}">Niv. ${l+1} · ${fmt(cost)}</button>`:'<span class="max">MAX</span>'}</div>`}).join('')}}
 else if(tab==='chassis'){const ch=o.ch,sl=(k,n,a,b,st,u)=>`<label class="sl"><span>${n}</span><b>${(ch[k]>0&&k==='h'?'+':'')+fx1(ch[k])} ${u}</b><input type="range" data-ch="${k}" min="${a}" max="${b}" step="${st}" value="${ch[k]}"></label>`;
  h+=sl('h','Hauteur de caisse',-7,4,.5,'cm')+sl('cf','Carrossage avant',0,8,.5,'°')+sl('cr','Carrossage arrière',0,8,.5,'°')+sl('tf','Écartement avant',0,8,.5,'cm')+sl('tr','Écartement arrière',0,8,.5,'cm')+
   `<p class="note">Rabaisser et un peu de carrossage (2 à 3°) donnent du grip ; trop de carrossage en enlève. L'écartement stabilise.</p><button class="btn sm" data-a="chreset">Remettre d'origine</button>`}
 else if(tab==='body'){h+=KITS.map(k=>`<h4>${k.n}</h4><div class="chips">${k.o.map(([n,pr],i)=>{const on=o.kit[k.id]===i,has=!pr||o.bought[k.id+i];return`<button class="chip2${on?' on':''}" data-kit="${k.id}" data-i="${i}">${n}${has?'':` <em>${fmt(pr)}</em>`}</button>`}).join('')}</div>`).join('')+
  `<p class="note">Chaque pièce posée ajoute +0,02 au bonus de score (style). Ailerons et lames ajoutent un peu de grip.</p>`}
 else if(tab==='paint'){h+=c.noPaint?`<p class="note">Livrée d'origine : cette voiture garde ses couleurs.</p>`:`<h4>Carrosserie</h4><div class="sws">${[-1,...PAINTS.keys()].map(i=>`<button class="sw${i===o.paint?' on':''}" data-p="${i}" aria-label="Peinture ${i+2}" style="background:${hex(i<0?c.col:PAINTS[i])}"></button>`).join('')}</div>`;
  h+=`<h4>Jantes</h4><div class="sws">${[-1,...RIMC.keys()].map(i=>`<button class="sw${i===o.rimc?' on':''}" data-rc="${i}" aria-label="Jantes ${i+2}" style="background:${hex(i<0?(c.rim||RIMC[0]):RIMC[i])}"></button>`).join('')}</div>`}
 const sc=$('#gBody').scrollTop;$('#gBody').innerHTML=h;$('#gBody').scrollTop=sc}
function setTab(t){G.tab=t;AU.sfx(t?'tab':'back');orbPreset(t||'cars');$('#gBody').scrollTop=0;renderGarage()}
$('#gTabs').onclick=e=>{const b=e.target.closest('[data-t]');if(b)setTab(b.dataset.t===G.tab?null:b.dataset.t)};
$('#gClose').onclick=()=>setTab(null);
function stepCar(d){const i=CARS.findIndex(c=>c.id===G.gsel),n=CARS[(i+d+CARS.length)%CARS.length];AU.sfx('click');G.gsel=n.id;showGarageCar(n.id);renderGarage()}
$('#gPrev').onclick=()=>stepCar(-1);$('#gNext').onclick=()=>stepCar(1);
$('#gTake').onclick=()=>{const id=G.gsel;if(!S.cars[id]){go('cases');return}if(S.sel!==id){S.sel=id;garageChanged();AU.sfx('equip')}};
$('#bBack').onclick=()=>go('menu');
addEventListener('keydown',e=>{if(G.screen!=='garage'||G.mode==='run'||!$('#open').hidden||!$('#settings').hidden||e.repeat)return;if(e.key==='ArrowLeft')stepCar(-1);else if(e.key==='ArrowRight')stepCar(1)});
$('#gBody').onclick=e=>{const t=e.target.closest('button');if(!t)return;const id=G.gsel,c=byId[id],o=S.cars[id];
 if(t.dataset.c){if(t.dataset.c===G.gsel)return;AU.sfx('click');G.gsel=t.dataset.c;showGarageCar(G.gsel);renderGarage();return}
 if(!o)return;
 if(t.dataset.a==='take'){S.sel=id;garageChanged();AU.sfx('equip');return}
 if(t.dataset.up){const k=t.dataset.up,l=o.up[k];if(l<5&&pay(upCost(c,l))){o.up[k]++;AU.sfx('upgrade',{level:o.up[k]});garageChanged()}return}
 if(t.dataset.tu){const k=t.dataset.tu,l=o.tu[k];if(l<5&&pay(upCost(c,l))){o.tu[k]++;AU.sfx('upgrade',{level:o.tu[k]});garageChanged()}return}
 if(t.dataset.eng){const k=t.dataset.eng,pr=k===c.eng?0:ENG[k].price;if(pay(pr)){o.eng=k;garageChanged();toast('Swap terminé',ENG[k].n+' installé')}return}
 if(t.dataset.a==='turbo'){if(pay(TURBO_PRICE)){o.turbo=true;o.boost=.6;AU.sfx('upgrade',{level:5});garageChanged()}return}
 if(t.dataset.a==='chreset'){AU.sfx('click');o.ch={h:0,cf:0,cr:0,tf:0,tr:0};garageChanged(1);return}
 if(t.dataset.kit){const k=t.dataset.kit,i=+t.dataset.i,pr=KITS.find(x=>x.id===k).o[i][1];if(pr&&!o.bought[k+i]){if(!pay(pr))return}else AU.sfx('equip');if(pr)o.bought[k+i]=1;o.kit[k]=i;garageChanged(1);return}
 if(t.dataset.p!=null){AU.sfx('toggle');o.paint=+t.dataset.p;garageChanged(1);return}
 if(t.dataset.rc!=null){AU.sfx('toggle');o.rimc=+t.dataset.rc;garageChanged(1)}};
let chT=0,slT=0;const slTick=()=>{const n=performance.now();if(n-slT>70){slT=n;AU.sfx('slider')}};
$('#gBody').oninput=e=>{const t=e.target,o=S.cars[G.gsel];if(!o)return;slTick();
 if(t.id==='boost'){o.boost=+t.value;const pf=perf(G.gsel,o);$('#bVal').textContent=fx1(pf.boost)+' bar';renderStats(pf);save();return}
 if(t.dataset.ch){o.ch[t.dataset.ch]=+t.value;t.previousElementSibling.textContent=(t.dataset.ch==='h'&&+t.value>0?'+':'')+fx1(t.value)+' '+(t.dataset.ch[0]==='c'?'°':'cm');renderStats(perf(G.gsel,o));save();clearTimeout(chT);chT=setTimeout(()=>showGarageCar(G.gsel),40)}};
$('#gBody').onchange=e=>{if(e.target.id==='boost'||e.target.dataset.ch)renderGarage()};

/* ---------- Caisses ---------- */
function renderCases(){
 $('#caseList').innerHTML=CASES.map(cs_=>{const own=S.cases[cs_.id],can=own>0||S.cr>=cs_.price;
  return`<div class="case c-${cs_.id}"><div class="box">?</div><h3>${cs_.n}</h3><ul class="odds">${cs_.odds.map((o,i)=>o?`<li class="r${i}"><i></i>${RAR[i].n}<b>${o.toLocaleString('fr-FR')} %</b></li>`:'').join('')}</ul>
  <div class="stock">${own?own+' offerte'+(own>1?'s':'')+' en stock':''}</div><button class="btn ${own?'g':can?'p':''}" data-open="${cs_.id}"${can?'':' disabled'}>${own?'Ouvrir (offerte)':'Ouvrir · '+fmt(cs_.price)+' cr'}</button></div>`}).join('')}
function rollCar(c_){let x=Math.random()*100,r=0;for(let i=0;i<5;i++){if((x-=c_.odds[i])<0){r=i;break}r=i}if(!c_.odds[r])r=c_.odds.findIndex(o=>o>0);let pool=CARS.filter(c=>c.r===r);while(!pool.length&&r>0)pool=CARS.filter(c=>c.r===--r);return pick(pool)}
function grant(c){if(!S.cars[c.id]){S.cars[c.id]=newCarState(c.id);return{k:'new'}}const o=S.cars[c.id];if(o.st<5){o.st++;return{k:'dup',st:o.st}}const cr=[300,800,2000,6000,15000][c.r];S.cr+=cr;return{k:'max',cr}}
const OP={phase:null};
function openCase(cid){
 const c_=CASEBY[cid];if(OP.phase==='tap'||OP.phase==='burst')return;if(S.cases[cid]>0)S.cases[cid]--;else if(S.cr>=c_.price)S.cr-=c_.price;else return;
 AU.init();const win=rollCar(c_),res=grant(win);save();refreshTop();if(G.screen==='cases')renderCases();
 const base=c_.odds.findIndex(o=>o>0),f=win.r,seq=[base,base+Math.floor((f-base)/2),f];
 Object.assign(OP,{phase:'tap',cs:c_,win,res,taps:0,seq,prevStage:G.stage});
 $('#open').hidden=false;$('#open').classList.remove('rv');$('#crateBox').hidden=false;$('#reveal').hidden=true;$('#oTitle').textContent=c_.n;
 const cr=$('#crate');cr.className='crate3 c-'+cid;cr.style.setProperty('--gc','transparent');$('#oHint').textContent='Tape 3 fois sur la caisse';
}
function tapCrate(){if(OP.phase!=='tap')return;OP.taps++;const n=OP.taps,tier=OP.seq[n-1],prev=n>1?OP.seq[n-2]:-1,cr=$('#crate');
 cr.classList.remove('hit');void cr.offsetWidth;cr.classList.add('hit','k'+n);cr.style.setProperty('--gc',RARC[tier]);
 AU.sfx('caseTap',{n});
 if(tier>prev&&n>1){cr.classList.remove('up');void cr.offsetWidth;cr.classList.add('up');AU.sfx('rarityUp',{tier});$('#oHint').textContent=RAR[tier].n+' !'}
 else $('#oHint').textContent=n<3?['','Encore deux fois','Une dernière'][n]:'';
 if(n>=3){OP.phase='burst';cr.classList.add('boom');AU.sfx('caseBurst');setTimeout(reveal,520)}}
function reveal(){
 const{win,res,cs:c_}=OP;OP.phase='done';document.body.classList.add('rvl');$('#crateBox').hidden=true;$('#open').classList.add('rv');$('#reveal').hidden=false;
 setStage('garage');showGarageCar(win.id);G.rev={car:win,t:0,landed:false};gSpot.color.set(RARC[win.r]);gSpot.intensity=0;G.orb.tyaw=G.orb.yaw+.6;G.orb.tpitch=.2;G.orb.tdist=7.2;G.orb.auto=true;
 $('#rvRar').className='rar r'+win.r;$('#rvRar').textContent=RAR[win.r].n;$('#rvName').textContent=win.n;const pf=perf(win.id);
 $('#rvInfo').textContent=(res.k==='new'?'Nouvelle voiture dans ton garage !':res.k==='dup'?`Doublon : étoile ${res.st} sur 5, perfs en hausse.`:`Déjà à 5 étoiles : revendue ${fmt(res.cr)} crédits.`)+` ${ENG[cs(win.id).eng].n}, ${fmt(pf.hp)} ch.`;
 $('#rvAgain').disabled=!(S.cases[c_.id]>0||S.cr>=c_.price);$('#rvAgain').textContent=S.cases[c_.id]>0?'Encore une (offerte)':'Encore une · '+fmt(c_.price)+' cr';
 AU.sfx('reveal',{rarity:win.r});refreshTop()}
function closeOpen(silent){document.body.classList.remove('rvl');if($('#open').hidden&&!G.rev)return;$('#open').hidden=true;OP.phase=null;G.rev=null;gSpot.intensity=0;
 if(silent)return;if(G.screen)AU.music(MUS[G.screen]||'menu');if(G.screen==='garage'){showGarageCar(G.gsel);renderGarage()}else{setStage('road');if(G.screen==='cases')renderCases()}}
$('#caseList').onclick=e=>{const b=e.target.closest('[data-open]');if(b&&!b.disabled)openCase(b.dataset.open)};
$('#crate').onclick=tapCrate;$('#oSkip').onclick=()=>{while(OP.phase==='tap')tapCrate()};
$('#rvClose').onclick=()=>closeOpen();$('#rvAgain').onclick=()=>{closeOpen(true);openCase(OP.cs.id)};
$('#rvEquip').onclick=()=>{S.sel=OP.win.id;save();const w=OP.win.id;closeOpen(true);AU.sfx('equip');if(G.mode!=='menu')toMenuMode();show('garage');setStage('garage');G.gsel=w;G.tab=null;showGarageCar(w);orbPreset('cars');renderGarage()};

/* ---------- Missions ---------- */
function renderMissions(){
 $('#mList').innerHTML=S.miss.list.map((m,i)=>{const d=MP[m.id];if(!d)return'';const p=d.k==='km'?fx1(m.p):fmt(m.p);
  return`<div class="mi${m.done?' done':''}${m.cl?' cl':''}"><div><p>${d.d(m.tgt)}</p><small>${p} / ${fmt(m.tgt)} · ${fmt(500+40*S.lvl)} cr et ${fmt(300+60*S.lvl)} XP</small></div>
  ${m.cl?'<b class="mu">Encaissée</b>':`<button class="btn sm ${m.done?'g':''}" data-m="${i}"${m.done?'':' disabled'}>Encaisser</button>`}<div class="bar" style="grid-column:1/-1"><i style="width:${clamp(m.p/m.tgt,0,1)*100}%"></i></div></div>`}).join('')+'<p class="note">Nouvelles missions chaque jour à minuit.</p>';
 $('#recs').innerHTML=[['Meilleur score',fmt(S.best)],['Vitesse max',S.top+' km/h'],['Distance totale',fx1(S.km)+' km'],['Frôlements',fmt(S.nmTot)],['Courses',fmt(S.runs)],['Collection',Object.keys(S.cars).length+' / '+CARS.length]].map(([a,b])=>`<div class="rec"><b>${b}</b>${a}</div>`).join('')}
$('#mList').onclick=e=>{const b=e.target.closest('[data-m]');if(!b)return;const m=S.miss.list[+b.dataset.m];if(!m||!m.done||m.cl)return;m.cl=true;
 S.cr+=500+40*S.lvl;const ups=addXp(300+60*S.lvl);save();AU.sfx('buy');for(const u of ups){AU.sfx('levelup');toast('Niveau '+u.l+' !',`+${fmt(u.cr)} crédits et une ${CASEBY[u.c].n}`)}renderMissions();refreshTop()};

/* ---------- Réglages ---------- */
function renderSettings(){const s=S.set,why=GY.blocked();
 $('#setBody').innerHTML=`<h4>Son</h4>
 <label class="sl"><span>Musique</span><b>${Math.round(s.mus*100)} %</b><input type="range" id="vMus" min="0" max="1" step="0.05" value="${s.mus}"></label>
 <label class="sl"><span>Moteur et effets</span><b>${Math.round(s.sfx*100)} %</b><input type="range" id="vSfx" min="0" max="1" step="0.05" value="${s.sfx}"></label>
 <div class="chips"><button class="chip2${s.mute?' on':''}" data-s="mute">${s.mute?'Son coupé':'Couper le son'}</button></div>
 <h4>Direction</h4><div class="chips"><button class="chip2${s.ctrl==='btn'?' on':''}" data-s="btn">Boutons / clavier</button><button class="chip2${s.ctrl==='gyro'?' on':''}" data-s="gyro">Gyroscope</button></div>
 <p class="note">${why?'⚠ '+why:'Gyroscope : tiens le téléphone en paysage et tourne-le comme un volant. Sur iPhone, Safari demande l\'autorisation : touche « Autoriser ».'} ${s.ctrl==='gyro'?(GY.on?'Capteur actif.':'Capteur inactif.'):''}</p>
 <label class="sl"><span>Sensibilité</span><b>${fx1(s.sens)}</b><input type="range" id="sens" min="0.5" max="2" step="0.1" value="${s.sens}"></label>
 <div class="chips"><button class="chip2${s.inv?' on':''}" data-s="inv">Inverser la direction</button><button class="chip2" data-s="cal">Recalibrer le neutre</button><button class="chip2${document.body.classList.contains('touch')?' on':''}" data-s="touch">Toujours afficher les pédales</button></div>
 <h4>Conduite</h4>
 <div class="chips"><button class="chip2${s.pm!=='cp'?' on':''}" data-s="pmA">Modèle v8 (accroche)</button><button class="chip2${s.pm==='cp'?' on':''}" data-s="pmB">Modèle carphysics2d</button></div>
 <p class="note">Deux physiques à comparer. v8 : accroche forte, drift au frein à main. carphysics2d : modèle open source (licence MIT) tiré de l'article « Car Physics for Games », plus glissant, l'arrière part dès qu'on braque fort.</p>
 <label class="sl"><span>Adhérence</span><b>${Math.round((s.grip??1)*100)} %</b><input type="range" id="grip" min="0.8" max="1.2" step="0.05" value="${s.grip??1}"></label>
 <label class="sl"><span>Glisse en drift</span><b>${Math.round((s.slide??.5)*100)} %</b><input type="range" id="slide" min="0" max="1" step="0.05" value="${s.slide??.5}"></label>
 <p class="note">La voiture accroche et va où tu tournes. Pour drifter : un coup de frein à main en braquant fait décrocher l'arrière, puis reste sur le gaz. Volant au neutre = l'angle se tient ; vers l'intérieur = plus d'angle ; contre-braquer = moins, jusqu'à basculer de l'autre côté. Lâche le gaz pour raccrocher. Plus d'adhérence = virages plus serrés ; plus de glisse = drift plus large et plus facile à tenir.</p>
 <h4>Vue de départ</h4><div class="chips">${VIEWS.map((v,i)=>`<button class="chip2${s.view===i?' on':''}" data-v="${i}">${v}</button>`).join('')}</div>
 <h4>Graphismes</h4><div class="chips"><button class="chip2${s.gfx==='high'?' on':''}" data-s="hi">Haute qualité</button><button class="chip2${s.gfx==='low'?' on':''}" data-s="lo">Économie de batterie</button></div>
 <h4>Mode dev</h4><p class="note">Pour tester les caisses, les voitures et les préparations.</p>
 <div class="chips"><button class="chip2" data-d="cr1">+10 000 cr</button><button class="chip2" data-d="cr2">+100 000 cr</button><button class="chip2" data-d="cases">+5 caisses de chaque</button><button class="chip2" data-d="lvl">+1 niveau</button><button class="chip2" data-d="all">Toutes les voitures</button><button class="chip2 danger" data-d="reset">${OP.rst?'Confirmer la remise à zéro':'Tout remettre à zéro'}</button></div>
 <h4>Crédits</h4><p class="note">Voitures : AE86 et RX-7 par IvOfficial, 180SX par Grzybek, hatchback par ReppenThe303, R34 par David Sirera (CC-BY 3.0, poly.pizza), modèles retouchés et sans logos ; autres voitures et trafic : Kenney Car Kit (CC0). Sons d'interface : Kenney (CC0). Moteur : boucles de qubodup (CC-BY 3.0) et domasx2 (CC0). Musique générée dans le jeu.</p>`}
function openSettings(){renderSettings();$('#settings').hidden=false}
function closeSettings(){$('#settings').hidden=true;OP.rst=false}
$('#bSet').onclick=openSettings;$('#setClose').onclick=closeSettings;$('#bPset').onclick=openSettings;
$('#setBody').onclick=e=>{const b=e.target.closest('button');if(!b)return;const s=S.set,a=b.dataset.s,d=b.dataset.d;AU.sfx('toggle');
 if(a==='mute'){s.mute=!s.mute;AU.init();AU.mute(s.mute)}
 else if(a==='btn'){s.ctrl='btn';touchLayout()}
 else if(a==='gyro'){s.ctrl='gyro';GY.start(ok=>{if(ok)toast('Gyroscope actif','Tourne le téléphone comme un volant.');touchLayout();renderSettings()})}
 else if(a==='inv')s.inv=!s.inv;else if(a==='cal'){GY.cal();toast('Neutre recalibré','Position actuelle = tout droit.')}
 else if(a==='pmA'||a==='pmB'){s.pm=a==='pmB'?'cp':'v8';if(typeof P!=='undefined'&&P){P.r=0;P.vy=0}toast('Physique : '+(s.pm==='cp'?'carphysics2d':'v8'),'Active tout de suite')}
 else if(a==='touch'){s.touch=!document.body.classList.contains('touch');document.body.classList.toggle('touch',s.touch)}
 else if(a==='hi'||a==='lo'){s.gfx=a==='hi'?'high':'low';resize()}
 else if(b.dataset.v!=null)s.view=+b.dataset.v;
 else if(d==='cr1'||d==='cr2'){S.cr+=d==='cr1'?10000:100000;AU.sfx('buy')}
 else if(d==='cases'){for(const k in S.cases)S.cases[k]+=5}
 else if(d==='lvl'){const u=levelReward(++S.lvl);S.xp=0;AU.sfx('levelup');toast('Niveau '+S.lvl,`+${fmt(u.cr)} crédits et une ${CASEBY[u.c].n}`)}
 else if(d==='all'){for(const c of CARS)if(!S.cars[c.id])S.cars[c.id]=newCarState(c.id);toast('Garage complet',`Les ${CARS.length} voitures sont à toi.`)}
 else if(d==='reset'){if(!OP.rst){OP.rst=true;renderSettings();return}OP.rst=false;S=DEF();S.cars.hachi=newCarState('hachi');S.set.mus=.7;S.set.sfx=.9;save();toMenuMode();show('menu');toast('Progression remise à zéro','')}
 save();renderSettings();refreshTop();if(G.screen==='garage')renderGarage();if(G.screen==='cases')renderCases();if(G.screen==='missions')renderMissions()};
$('#setBody').oninput=e=>{const t=e.target,s=S.set;slTick();
 if(t.id==='sens'){s.sens=+t.value;t.previousElementSibling.textContent=fx1(s.sens)}
 else if(t.id==='grip'||t.id==='slide'){s[t.id]=+t.value;t.previousElementSibling.textContent=Math.round(t.value*100)+' %';tuneCar()}
 else if(t.id==='vMus'||t.id==='vSfx'){s[t.id==='vMus'?'mus':'sfx']=+t.value;t.previousElementSibling.textContent=Math.round(t.value*100)+' %';vols()}save()};

/* ---------- Boutons ---------- */
$('#bPause').onclick=togglePause;$('#bResume').onclick=togglePause;$('#bQuit').onclick=()=>{G.paused=false;endRun()};
$('#bView').onclick=()=>{setView((G.view+1)%4);S.set.view=G.view;save()};
$('#bPlay').onclick=startRun;$('#bAgain').onclick=startRun;
$('#nav').onclick=e=>{const b=e.target.closest('[data-go]');if(b&&b.dataset.go!==G.screen){AU.sfx('tab');go(b.dataset.go)}};
$('#bResMenu').onclick=()=>go('menu');$('#bResCases').onclick=()=>go('cases');$('#bResGarage').onclick=()=>go('garage');
$('#bMute').onclick=()=>{S.set.mute=!S.set.mute;AU.init();AU.mute(S.set.mute);save();refreshTop()};
/* son des boutons : un clic par défaut, sauf ceux qui jouent leur propre son */
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.closest('#gBody,#gTabs,#nav,#setBody,#touch,#garage')||b.id==='crate')return;
 AU.sfx(b.id==='bPlay'||b.id==='bAgain'?'go':b.id==='setClose'||b.id==='rvClose'||b.id==='bResMenu'?'back':'click')},true);
document.addEventListener('pointerover',e=>{const b=e.target.closest&&e.target.closest('.btn,#nav button,.cc');if(b&&e.pointerType==='mouse'&&b!==G.hov){G.hov=b;AU.sfx('hover')}});

/* ---------- Vignettes et démarrage ---------- */
const TH={};
function thumbs(){try{const r=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});r.setPixelRatio(1);r.setSize(320,200,false);
 const sc=new THREE.Scene();sc.add(new THREE.HemisphereLight(0xffffff,0x777777,.85));const dl=new THREE.DirectionalLight(0xffffff,.8);dl.position.set(-1,1.5,-.6);sc.add(dl);
 const c=new THREE.PerspectiveCamera(28,320/200,.1,100);c.position.set(5.6,2.4,-7);c.lookAt(0,.55,0);
 for(const car of CARS){const m=buildCar(car.id,newCarState(car.id),{thumb:true});sc.add(m.g);r.render(sc,c);TH[car.id]=r.domElement.toDataURL('image/png');sc.remove(m.g)}
 r.dispose();r.forceContextLoss&&r.forceContextLoss()}catch(e){console.warn(e)}}
if(S.set.touch)document.body.classList.add('touch');
loadAssets(p=>{$('#loadBar').style.width=Math.round(p*100)+'%'}).then(()=>{
 buildTrafficModels();ensureMissions();resize();vols();AU.mute(!!S.set.mute);setAmb('nuit');resetRoad();setCar(S.sel);setView(0,true);show('menu');setStage('road');
 $('#load').hidden=true;requestAnimationFrame(frame)}).catch(e=>{$('#loadTxt').textContent='Impossible de charger les voitures ('+e.message+'). Recharge la page.';console.error(e)});
