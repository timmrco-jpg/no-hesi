/* No Hesi : données, sauvegarde, calcul des performances */
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const fmt=n=>Math.round(n).toLocaleString('fr-FR');
const fx1=n=>(+n).toFixed(1).replace('.',',');
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,rnd=(a,b)=>a+Math.random()*(b-a);
const pick=a=>a[Math.floor(Math.random()*a.length)];

const RAR=[{n:'Commun',b:1},{n:'Rare',b:1.1},{n:'Épique',b:1.25},{n:'Légendaire',b:1.45},{n:'Mythique',b:1.7}];

/* Moteurs : hp = puissance atmo de base (le turbo s'ajoute par-dessus) */
const ENG={
 'L3-07':{n:'3 cyl. 0,66 L',hp:96,cyl:3,kg:-25,price:1500,lvl:1},
 'L4-16':{n:'4 cyl. 1,6 L',hp:130,cyl:4,kg:0,price:2000,lvl:1},
 'L4-16R':{n:'4 cyl. 1,6 L haut régime',hp:168,cyl:4,kg:0,rev:1.25,price:5000,lvl:2},
 'L4-20':{n:'4 cyl. 2,0 L',hp:165,cyl:4,kg:20,price:6000,lvl:3},
 'BOX-20':{n:'4 cyl. à plat 2,0 L',hp:205,cyl:4,box:1,kg:25,price:10000,lvl:5},
 'L4-20R':{n:'4 cyl. 2,0 L rallye',hp:220,cyl:4,kg:30,price:11000,lvl:5},
 'ROT-13':{n:'Rotatif bi-rotor 1,3 L',hp:200,cyl:2,rot:1,kg:-30,rev:1.4,price:12000,lvl:6},
 'L6-25':{n:'6 en ligne 2,5 L',hp:200,cyl:6,kg:50,price:14000,lvl:7},
 'L6-26':{n:'6 en ligne 2,6 L',hp:240,cyl:6,kg:60,price:18000,lvl:8},
 'V6-30':{n:'V6 3,0 L',hp:290,cyl:6,kg:50,rev:1.15,price:22000,lvl:9},
 'L6-30':{n:'6 en ligne 3,0 L',hp:280,cyl:6,kg:70,price:26000,lvl:10},
 'V6-38':{n:'V6 3,8 L',hp:470,cyl:6,kg:80,price:36000,lvl:13},
 'V8-57':{n:'V8 5,7 L',hp:420,cyl:8,kg:90,rev:.8,price:40000,lvl:15},
};

/* Voitures inspirées des icônes du tuning japonais (noms inventés).
   s : silhouette (m, fractions de longueur depuis l'avant), d : détails, int : intérieur */
const CARS=[
{id:'hachi',n:'Hachiroku',r:0,kg:940,eng:'L4-16',hand:7.6,col:0xf4f4f0,panda:1,base:'hatchback-sports',L:4.2,roof:.95,
 d:{grille:0},int:{dash:0x2b2b2e,g:'analog2',w:'3s',seat:0x3a3a3f,line:0x5b5b60,cage:0}},
{id:'ek',n:'EK Hatch',r:0,kg:1050,eng:'L4-16R',hand:7.9,col:0xf2c81b,base:'hatchback-sports',L:4.1,roof:.92,w:1.02,
 d:{},int:{dash:0x232326,g:'analog2',w:'3s',seat:0xc8312b,line:0x4a4a4f,cage:0}},
{id:'kei',n:'Kei Works',r:0,kg:700,eng:'L3-07',turbo:1,hand:7.2,col:0xd62b2b,base:'hatchback-sports',L:3.5,roof:1.04,w:.92,
 d:{scoop:1},int:{dash:0x26262a,g:'analog2',w:'3s',seat:0x2c2c30,line:0x58585e,cage:0}},
{id:'s13',n:'S-Thirteen',r:1,kg:1200,eng:'L4-20',turbo:1,hand:8.3,col:0xb9bec6,base:'sedan-sports',L:4.47,roof:.94,
 d:{},int:{dash:0x29292d,g:'analog2',w:'3s',seat:0x3d3d44,line:0x55555c,cage:0}},
{id:'s180',n:'One-Eighty',r:1,kg:1220,eng:'L4-20',turbo:1,hand:8.3,col:0x2f6fd6,base:'sedan-sports',L:4.54,roof:.9,
 d:{wing:'kenney'},int:{dash:0x29292d,g:'analog2',w:'3s',seat:0x3d3d44,line:0x55555c,cage:0}},
{id:'jzx',n:'JZX Tourer',r:1,kg:1450,eng:'L6-25',turbo:1,hand:7.8,col:0xe9e9e4,base:'sedan',L:4.72,roof:.92,trim:1,
 d:{},int:{dash:0x3b3226,g:'analog3',w:'4s',seat:0x8a7a62,line:0xa39885,cage:0}},
{id:'taxi',n:'Kaigan Taxi',r:1,kg:1400,eng:'L6-25',hand:7.6,col:0xf2c81b,base:'taxi',L:4.6,roof:1,noPaint:1,
 d:{},int:{dash:0x2b2b2e,g:'analog2',w:'4s',seat:0x5a4a3a,line:0x6a6a70,cage:0}},
{id:'fd',n:'FD Rotary',r:2,kg:1280,eng:'ROT-13',turbo:1,hand:9,col:0xe33a1f,base:'sedan-sports',L:4.3,roof:.84,w:1.05,trim:1,
 d:{wing:'duck'},int:{dash:0x1f1f22,g:'analog3',w:'3s',seat:0x2a2a2e,line:0x3c3c42,cage:0}},
{id:'evo',n:'Rally Nine',r:2,kg:1400,eng:'L4-20R',turbo:1,awd:1,hand:8.6,col:0xf2f2f2,base:'sedan',L:4.49,roof:.98,trim:1,
 d:{wing:'rally',vents:1},int:{dash:0x1d1d20,g:'analog2',w:'3s',seat:0x1f3f8a,line:0x3a3a40,cage:1}},
{id:'gc',n:'Boxer GC',r:2,kg:1250,eng:'BOX-20',turbo:1,awd:1,hand:8.5,col:0x2443a8,rim:0xd4a017,base:'sedan',L:4.35,roof:1,
 d:{wing:'rally',scoop:1},int:{dash:0x232326,g:'analog3',w:'3s',seat:0x2a3c80,line:0x48484e,cage:1}},
{id:'r34',n:'R34 GT',r:3,kg:1560,eng:'L6-26',turbo:1,awd:1,hand:9,col:0x3a6fd8,base:'sedan',L:4.6,roof:.88,w:1.04,trim:1,
 d:{wing:'gt',vents:1},int:{dash:0x1d1d20,g:'mfd',w:'3s',seat:0x2d2d33,line:0x3e3e45,cage:0}},
{id:'mk4',n:'Mk IV Turbo',r:3,kg:1490,eng:'L6-30',turbo:1,hand:8.8,col:0xf06a1c,base:'sedan-sports',L:4.52,roof:.86,w:1.05,
 d:{wing:'hoop'},int:{dash:0x26262a,g:'analog3',w:'4s',seat:0x2c2c31,line:0x45454b,cage:0}},
{id:'cop',n:'Interceptor',r:3,kg:1700,eng:'V8-57',hand:8.4,col:0xf2f2f2,base:'police',L:4.85,roof:.96,noPaint:1,
 d:{},int:{dash:0x1b1b1e,g:'digital',w:'4s',seat:0x222226,line:0x333338,cage:0}},
{id:'nsx',n:'NA1 Midship',r:4,kg:1370,eng:'V6-30',hand:9.8,col:0xd11f2a,base:'sedan-sports',L:4.43,roof:.8,w:1.06,trim:1,
 d:{wing:'duck'},int:{dash:0x222225,g:'analog2',w:'4s',seat:0x1d1d20,line:0x3a3a3f,cage:0}},
{id:'r35',n:'R35 GT',r:4,kg:1740,eng:'V6-38',turbo:1,awd:1,hand:9.6,col:0x8f969e,base:'sedan',L:4.71,roof:.86,w:1.08,trim:1,
 d:{wing:'duck',vents:1},int:{dash:0x1b1b1e,g:'digital',w:'3s',seat:0x2a2a2f,line:0x3a3a40,cage:0}},
];
const byId=Object.fromEntries(CARS.map(c=>[c.id,c]));

const UPG=[
 {id:'int',n:'Internes moteur',d:'Pistons forgés, bielles renforcées'},
 {id:'cam',n:'Arbre à cames',d:'Plus de levée : ça respire en haut'},
 {id:'box',n:'Transmission',d:'Rapports courts, embrayage renforcé'},
 {id:'ecu',n:'ECU',d:'Cartographie, rupteur repoussé'},
];
const TUP=[
 {id:'dur',n:'Durites',d:'Silicone renforcé : tient plus de pression'},
 {id:'deb',n:'Débit',d:'Turbine plus grosse : plus de souffle, plus de lag'},
 {id:'ic',n:'Intercooler',d:'Air plus frais : chaque bar rapporte plus'},
 {id:'fil',n:'Filtre à air',d:'Admission libérée : le turbo répond plus vite'},
];
const UPCOST=[500,1100,2200,3800,6200];
const upCost=(c,l)=>Math.round(UPCOST[l]*(1+c.r*.25)/50)*50;
const TURBO_PRICE=7000;
const KITS=[
 {id:'wide',n:'Kit large',o:[['Origine',0],['Élargisseurs',2500],['Kit large complet',6000]]},
 {id:'wing',n:'Aileron',o:[['Origine',0],['Aucun',0],['Becquet',800],['Aileron GT',3000],['Col de cygne',5500]]},
 {id:'lip',n:'Lame avant',o:[['Aucune',0],['Lame',900],['Lame et canards',2200]]},
 {id:'diff',n:'Diffuseur',o:[['Aucun',0],['Diffuseur',1200],['Gros diffuseur',2800]]},
 {id:'skirt',n:'Bas de caisse',o:[['Origine',0],['Jupes',1000]]},
 {id:'hood',n:'Capot',o:[['Origine',0],['Ventilé',1500],['Carbone',3000]]},
 {id:'rim',n:'Jantes',o:[['Origine',0],['Racing',1500],['Noires',1200]]},
];
const PAINTS=[0xf4f4f0,0x1d1f26,0xb9bec6,0xd11f2a,0xf06a1c,0xf2c81b,0x3ccf6e,0x2f6fd6,0x2443a8,0x8a5cff,0xff7ad9,0x7fd6ff];
const RIMC=[0xcfd3da,0x2a2a2e,0xf2f2f2,0xd4a017,0xc0392b,0x35c6ff];
const CASES=[
 {id:'street',n:'Caisse Street',price:1200,odds:[70,24,5,.9,.1]},
 {id:'sport',n:'Caisse Sport',price:4000,odds:[35,42,18,4.5,.5]},
 {id:'legend',n:'Caisse Légende',price:12000,odds:[0,35,45,17,3]},
];
const CASEBY=Object.fromEntries(CASES.map(c=>[c.id,c]));
const MP={
 nm:{d:n=>`Fais ${n} frôlements en une course`,t:[12,25,40],k:'nm'},
 insane:{d:n=>`Réussis ${n} INSANE en une course`,t:[2,5,9],k:'insane'},
 top:{d:n=>`Atteins ${n} km/h`,t:[190,240,290],k:'top'},
 score:{d:n=>`Marque ${fmt(n)} points en une course`,t:[25000,70000,150000],k:'score'},
 split:{d:n=>`Réussis ${n} lane split${n>1?'s':''} en une course`,t:[1,2,4],k:'splits'},
 combo:{d:n=>`Monte un combo de ${n}`,t:[8,18,30],k:'maxC'},
 km:{d:n=>`Roule ${n} km au total`,t:[4,8,15],k:'km',cum:1},
 runs:{d:n=>`Termine ${n} courses`,t:[3,5,8],k:'runs',cum:1},
};
const LANES=[-5.4,-1.8,1.8,5.4];
const VIEWS=['Poursuite','Loin','Capot','Cockpit'];

/* ---------- Sauvegarde ---------- */
const KEY='nohesi-v2',OLD='nohesi-garage-v1';
const DEF=()=>({cr:3000,xp:0,lvl:1,cars:{},sel:'hachi',cases:{street:1,sport:0,legend:0},best:0,top:0,km:0,nmTot:0,runs:0,
 miss:{day:'',list:[]},set:{mute:false,ctrl:'btn',sens:1,inv:false,view:0,gfx:'high'}});
let S;
try{S=JSON.parse(localStorage.getItem(KEY)||'null')}catch(e){S=null}
if(!S){S=DEF();try{const o=JSON.parse(localStorage.getItem(OLD)||'null');
 if(o){for(const k of['cr','xp','lvl','best','top','km','nmTot','runs'])if(typeof o[k]==='number')S[k]=o[k];
  if(o.cases)S.cases=Object.assign(S.cases,o.cases);S.cases.street+=Math.max(0,Object.keys(o.cars||{}).length-1)}}catch(e){}}
S=Object.assign(DEF(),S);S.set=Object.assign(DEF().set,S.set);S.cases=Object.assign({street:0,sport:0,legend:0},S.cases);
for(const k of Object.keys(S.cars))if(!byId[k])delete S.cars[k];
function newCarState(id){const c=byId[id];return{st:0,eng:c.eng,up:{int:0,cam:0,box:0,ecu:0},turbo:!!c.turbo,tu:{dur:0,deb:0,ic:0,fil:0},boost:.6,
 ch:{h:0,cf:0,cr:0,tf:0,tr:0},kit:{wide:0,wing:0,lip:0,diff:0,skirt:0,hood:0,rim:0},bought:{},paint:-1,rimc:-1}}
function cs(id){const d=newCarState(id),o=S.cars[id];if(!o)return d;
 for(const k of['up','tu','ch','kit'])o[k]=Object.assign(d[k],o[k]);for(const k in d)if(o[k]===undefined)o[k]=d[k];return o}
if(!S.cars.hachi&&!Object.keys(S.cars).length)S.cars.hachi=newCarState('hachi');
if(!S.cars[S.sel])S.sel=Object.keys(S.cars)[0];
for(const k in S.cars){cs(k);rimFix(S.cars[k])}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}};
const need=l=>Math.round(600*Math.pow(l,1.4));
const paintOf=(id,o)=>{o=o||cs(id);return o.paint>=0?PAINTS[o.paint]:byId[id].col};
const rimOf=(id,o)=>{o=o||cs(id);return o.rimc>=0?RIMC[o.rimc]:(byId[id].rim||RIMC[0])};

/* ---------- Performances ---------- */
function wingType(c,o){const w=o.kit.wing;return w===0?(c.d.wing||null):[null,null,'duck','gt','swan'][w]}
function rimFix(o){if(o.kit.rim>2)o.kit.rim=0}
function perf(id,o){
 o=o||cs(id);const c=byId[id],e=ENG[o.eng]||ENG[c.eng],u=o.up,t=o.tu;
 let hp=e.hp*(1+u.int*.06+u.cam*.05+u.ecu*.04),boost=0,maxB=0,lag=0;
 if(o.turbo){maxB=+(.6+t.dur*.15+t.deb*.2).toFixed(2);boost=clamp(o.boost,.3,maxB);hp*=1+boost*(.3+t.ic*.02)+t.fil*.012;lag=Math.max(.12,.28+boost*.22+t.deb*.03-t.fil*.035)}
 hp*=1+o.st*.03;
 const kg=c.kg-ENG[c.eng].kg+e.kg+(o.turbo&&!c.turbo?15:0),pw=hp/kg;
 const acc=clamp((2+26*pw)*(1+u.box*.045+u.ecu*.015)*(c.awd?1.06:1),3,18);
 const wt=wingType(c,o),k=o.kit,ch=o.ch;
 const aero=1-({gt:.01,swan:.015,rally:.012,hoop:.006,duck:.002,kenney:.004}[wt]||0)-k.wide*.004;
 const vmax=Math.min(400,35.5*Math.cbrt(hp)*aero*(1+u.cam*.012+u.box*.006));
 const camb=v=>v<=3?v*.008:.024-(v-3)*.008;
 const grip=-ch.h*.006+camb(ch.cf)+camb(ch.cr)+(ch.tf+ch.tr)*.002+[0,.015,.03][k.wide]+({duck:.005,gt:.02,hoop:.012,rally:.025,swan:.03,kenney:.01}[wt]||0)+[0,.008,.015][k.lip]+[0,.008,.014][k.diff]+k.skirt*.004;
 const hand=c.hand*(1+grip)*(c.awd?1.04:1);
 const style=(k.wide>0)+(k.wing>=2)+(k.lip>0)+(k.diff>0)+(k.skirt>0)+(k.hood>0)+(k.rim>0);
 const bonus=RAR[c.r].b+o.st*.05+style*.02;
 let v=0,tt=0;while(v<27.8&&tt<30){v+=acc*Math.max(.05,1-Math.pow(v/(vmax/3.6),1.8))*(o.turbo?1-.25*Math.min(1,boost/1.2)*Math.exp(-tt/Math.max(.1,lag)):1)*.02;tt+=.02}
 return{hp,kg,acc,vmax,hand,bonus,boost,maxB,lag,eng:e,turbo:o.turbo,style,zero:tt,cyl:e.cyl,rot:!!e.rot,rev:e.rev||1}
}
