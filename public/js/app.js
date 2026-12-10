const query=(s,r=document)=>r.querySelector(s),queryAll=(s,r=document)=>[...r.querySelectorAll(s)];
const store={get(k,d){try{const v=localStorage.getItem('mbewu:'+k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem('mbewu:'+k,JSON.stringify(v))}catch(e){}}};
const css=v=>getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const hash=s=>{let h=2166136261;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0};
const mulberry=a=>()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
let toastT,toastO={};function toast(m,o={}){const t=query('#toast'),prev=toastO;toastO=o;clearTimeout(toastT);if(prev.onTimeout&&!prev.done){prev.done=true;prev.onTimeout()}t.textContent=m;
  if(o.action){const b=document.createElement('button');b.type='button';b.textContent=o.action;b.onclick=()=>{clearTimeout(toastT);o.done=true;t.classList.remove('show');o.onAction&&o.onAction()};t.append(b)}
  t.classList.toggle('has-action',!!o.action);t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>{t.classList.remove('show');if(o.onTimeout&&!o.done){o.done=true;o.onTimeout()}},o.ms||3200)}

/* ---------- theme ---------- */
const prefersDark=()=>{try{return matchMedia('(prefers-color-scheme: dark)').matches}catch(e){return false}};
const prefersReducedMotion=()=>{try{return matchMedia('(prefers-reduced-motion: reduce)').matches}catch(e){return false}};
function applyTheme(t){
  if(t)document.documentElement.setAttribute('data-theme',t);else document.documentElement.removeAttribute('data-theme');
  const dark=t?t==='dark':prefersDark();
  query('#themeIcon').innerHTML=`<svg class="ico" viewBox="0 0 24 24">${dark?'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>':'<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>'}</svg>`;query('#themeLabel').textContent=dark?'Light':'Dark';
  query('#dealerMap').classList.toggle('map-dark',dark);
}
let theme=store.get('theme',null);applyTheme(theme);
query('#themeBtn').onclick=()=>{
  const dark=theme?theme==='dark':prefersDark();
  theme=dark?'light':'dark';store.set('theme',theme);applyTheme(theme);
};

const state={
  fields:[
    {name:'Kafue flats plot',crop:'Maize',ha:6.2,moisture:12,erosion:4.1},
    {name:'Ridge block',crop:'Groundnut',ha:3.8,moisture:10,erosion:18.5},
    {name:'Dambo garden',crop:'Tomato',ha:1.4,moisture:31,erosion:1.2},
    {name:'North slope',crop:'Soybean',ha:7.2,moisture:11,erosion:9.7}],
  packs:{}
};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const API={ai:false,models:null,wx:null,user:null,usage:null,signup:{open:true,inviteRequired:false},loc:{lat:-15.39,lon:28.32,name:'Lusaka'},
  map:{tileUrl:'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',attribution:'Tiles &copy; Esri'}};
const SAMPLE_FIELDS=JSON.parse(JSON.stringify(state.fields)),J={'Content-Type':'application/json'};
async function api(path,opt={}){
  const r=await fetch(path,{...opt,headers:{'X-Requested-With':'mbewu',...(opt.headers||{})},credentials:'same-origin'}),j=await r.json().catch(()=>({}));
  if(r.status===401&&!path.startsWith('/api/auth/')){setUser(null);const e=new Error('Please sign in to continue.');e.status=401;throw e}
  if(!r.ok){const e=new Error(j.error||('Request failed ('+r.status+')'));e.status=r.status;throw e}
  return j;
}
function setUsage(u){if(!u)return;API.usage=u;renderUsageMeters();updateCost()}
async function loadWeather(){
  API.wxLoading=true;renderDash();
  try{API.wx=await api(`/api/weather?lat=${API.loc.lat}&lon=${API.loc.lon}`);
    const d=API.wx.days.slice(0,5).map(x=>x.et0).filter(x=>typeof x==='number');
    if(d.length){const et=d.reduce((a,b)=>a+b,0)/d.length;if(et>=3&&et<=8){query('#pEt').value=Math.round(et*2)/2;}}
  }catch(e){API.wx=null}
  API.wxLoading=false;renderDash();
}
function updatePestBanner(){
  query('#pestBanner').innerHTML=API.ai?`<b>Live AI.</b> Photos you add are shrunk on your device, then sent to this app's server and analysed by ${esc(API.models.vision)} (image) and ${esc(API.models.text)} (advice).${API.user?'':' <b>Sign in</b> to use it.'} The five sample leaves are illustrations and still use demo results.`:`<b>Demo mode.</b> The AI backend is not configured, so results are simulated from a fixed set of five examples. Your photo stays in this browser and is not analyzed.`;
}
async function initApi(){
  try{const h=await api('/api/health');API.ai=!!h.ai;API.models=h.models;API.signup=h.signup||API.signup;if(h.map)API.map=h.map}catch(e){API.ai=false;API.models={vision:'n/a',text:'n/a'}}
  updatePestBanner();loadWeather();
  try{const m=await api('/api/auth/me');if(m.user)await afterAuth(m)}catch(e){}
  renderAcctBtn();
}
async function afterAuth(r){
  API.user=r.user;API.usage=r.usage;
  if(r.user.lang&&LANGS.some(l=>l[0]===r.user.lang)){lang=r.user.lang;store.set('lang',lang);renderAsk()}
  renderAcctBtn();updatePestBanner();
  try{state.fields=(await api('/api/fields')).fields}catch(e){}
  renderDash();
  if(!query('#v-drone').hidden)renderDrone();
  if(!query('#v-acct').hidden)renderAcct();
  if(!query('#v-market').hidden)loadMarket();
  if(MK.resume){const x=MK.resume;MK.resume=null;if(query('#v-market').hidden)go('market');x==='post'?openListing():openReport(x)}
}
function setUser(u){
  if(u)return;
  API.user=null;API.usage=null;state.fields=JSON.parse(JSON.stringify(SAMPLE_FIELDS));
  renderAcctBtn();updatePestBanner();renderDash();
  if(!query('#v-drone').hidden)renderDrone();
  if(!query('#v-acct').hidden)renderAcct();
  if(!query('#v-market').hidden)loadMarket();
}
const eroClass=a=>a<5?['low','Low']:a<15?['moderate','Moderate']:a<30?['high','High']:['severe','Severe'];
const pillE=a=>{if(a==null)return '–';const c=eroClass(a);return `<span class="pill ${c[0]}"><i></i>${c[1]} · ${a.toFixed(1)} t/ha/yr</span>`};

/* ---------- navigation ---------- */
const NAV=[['dash','Overview','Home'],['map','Field map','Map'],['dealers','Agrodealers','Partners'],['market','Marketplace','Market'],['pest','Pest and disease','Scan'],['drone','Drone imagery','Drone'],['plan','Yield and water','Plan'],['ask','Agronomist','Ask'],['sec','Security and models','Setup']];
const ICO={
  dash:'<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  map:'<path d="M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
  dealers:'<path d="M3 9.5 4.5 4h15L21 9.5"/><path d="M3 9.5a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8M10 20v-5h4v5"/>',
  market:'<path d="M5 8h14l-1.3 11.2a2 2 0 0 1-2 1.8H8.3a2 2 0 0 1-2-1.8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
  pest:'<path d="M11 20A7 7 0 0 1 4 13c0-5 4-9 16-10-1 12-5 16-10 16"/><path d="M4 21c3-5 6-8 10-10"/>',
  drone:'<circle cx="5.5" cy="5.5" r="2.5"/><circle cx="18.5" cy="5.5" r="2.5"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="m7.5 7.5 2 2M16.5 7.5l-2 2M7.5 16.5l2-2M16.5 16.5l-2-2"/>',
  plan:'<path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
  ask:'<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/>',
  sec:'<path d="M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6z"/><path d="m9 12 2 2 4-4"/>'};
const icon=(k,c='')=>`<svg class="ico ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICO[k]||k}</svg>`;
query('#nav').innerHTML=NAV.map(n=>`<button data-nav="${n[0]}">${icon(n[0])}<span class="long">${n[1]}</span><span class="short">${n[2]}</span></button>`).join('');
document.addEventListener('click',e=>{const b=e.target.closest('[data-goto]');if(!b)return;const[v,anchor]=b.dataset.goto.split('#');if(query('#v-'+v).hidden)go(v);if(anchor){const el=query('#'+anchor);el.scrollIntoView({behavior:prefersReducedMotion()?'auto':'smooth',block:'start'});el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash')}});
const VIEWS=[...NAV.map(n=>n[0]),'acct'];
queryAll('.vh').forEach(h=>h.insertAdjacentHTML('afterbegin','<p class="tag"></p>'));
function updateTags(){const{lat,lon}=API.loc,d=new Date().toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
  const t=`${API.loc.name==='Lusaka'?'Lusaka':'Your location'} · ${Math.abs(lat).toFixed(2)}° ${lat<0?'S':'N'}, ${Math.abs(lon).toFixed(2)}° ${lon<0?'W':'E'} · ${d}`;
  queryAll('.vh .tag').forEach(x=>x.textContent=t)}
function go(v){
  VIEWS.forEach(x=>{query('#v-'+x).hidden=x!==v});
  queryAll('#nav button').forEach(b=>b.getAttribute('data-nav')===v?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  window.scrollTo(0,0);
  const nb=query(`#nav [data-nav="${v}"]`);if(nb&&nb.scrollIntoView&&matchMedia('(max-width:860px)').matches)nb.scrollIntoView({inline:'center',block:'nearest'});
  if(v==='dash')renderDash();
  if(v==='plan')updatePlan();
  if(v==='dealers')loadDealers();
  if(v==='market')loadMarket();
  if(v==='sec')renderSec();
  if(v==='drone')renderDrone();
  if(v==='acct')renderAcct();
}
query('#nav').addEventListener('click',e=>{const b=e.target.closest('button');if(b)go(b.dataset.nav)});

/* ---------- 1 dashboard ---------- */
function seasonSVG(){
  const cw=(query('#season')&&query('#season').clientWidth)||760,W=Math.round(Math.max(340,Math.min(760,cw))),H=Math.round(Math.min(390,Math.max(280,W*.55))),L=36,R=8,top=64,base=H-40,names=['Oct','Nov','Dec','Jan','Feb','Mar','Apr'],len=[31,30,31,31,28,31,30],rain=[30,95,185,220,170,100,25],total=212,sc=(W-L-R)/total,max=250,yv=v=>base-v/max*(base-top);
  let s=`<svg viewBox="0 0 ${W} ${H}" aria-hidden="true" style="font-family:var(--fm)">`;
  [0,50,100,150,200,250].forEach(v=>{s+=`<line x1="${L}" x2="${W-R}" y1="${yv(v)}" y2="${yv(v)}" style="stroke:var(--line)" stroke-width="1" ${v?'stroke-dasharray="3 4"':''}/><text x="${L-8}" y="${yv(v)+4}" text-anchor="end" font-size="11" style="fill:var(--muted)">${v}</text>`});
  const b0=L+50*sc,b1=L+80*sc;
  s+=`<rect x="${b0}" y="${top-14}" width="${b1-b0}" height="${base-top+14}" rx="4" style="fill:var(--maize)" opacity=".14"/><rect x="${b0}" y="${top-14}" width="${b1-b0}" height="2" style="fill:var(--maize)"/>`;
  let c=0;
  names.forEach((n,i)=>{const x=L+c*sc,w=len[i]*sc,bw=Math.min(54,w*.62),bx=x+(w-bw)/2,y=yv(rain[i]);
    s+=`<path d="M${bx} ${base}V${y+4}q0-4 4-4h${bw-8}q4 0 4 4V${base}z" style="fill:var(--water)"/>`;
    s+=`<text x="${x+w/2}" y="${y-8}" text-anchor="middle" font-size="12" style="fill:var(--ink)">${rain[i]}</text>`;
    s+=`<text x="${x+w/2}" y="${base+22}" text-anchor="middle" font-size="12" style="fill:var(--muted);font-family:var(--fb)">${n}</text>`;c+=len[i]});
  const now=new Date(),m=now.getMonth();let y=m>=9?now.getFullYear():now.getFullYear()-1,off=Math.round((now-new Date(y,9,1))/864e5),lab='Today';
  if(m>=4&&m<=8){off=0;lab='Today, off-season'}off=Math.max(0,Math.min(total,off));
  const tx=L+off*sc,lw=lab.length*7.2+16,lx=Math.max(L,Math.min(W-R-lw,tx-lw/2));
  s+=`<line x1="${tx}" x2="${tx}" y1="${top+20}" y2="${base}" style="stroke:var(--ink)" stroke-width="1.5" stroke-dasharray="4 3"/><circle cx="${tx}" cy="${base}" r="4" style="fill:var(--ink)"/>`;
  s+=`<rect x="${lx}" y="${top+2}" width="${lw}" height="20" rx="4" style="fill:var(--ink)"/><text x="${lx+lw/2}" y="${top+16}" text-anchor="middle" font-size="11.5" font-weight="500" style="fill:var(--panel)">${lab}</text>`;
  s+=`<text x="${(b0+b1)/2}" y="${top-24}" text-anchor="middle" font-size="11.5" style="fill:var(--warn);font-family:var(--fb)">Maize planting window</text></svg>`;
  return s;
}
const WXI={sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  part:'<path d="M8 3v1.5M3.5 8H5M4.8 4.8l1 1M11.2 4.8l-1 1"/><path d="M5.6 11a3.5 3.5 0 1 1 6.2-3"/><path d="M17.5 20H9a4 4 0 1 1 .8-7.9A5 5 0 0 1 19.4 14 3 3 0 0 1 17.5 20z"/>',
  cloud:'<path d="M17.5 19H8a5 5 0 1 1 1.1-9.9A6 6 0 0 1 20.4 12 3.5 3.5 0 0 1 17.5 19z"/>',
  rain:'<path d="M17.5 15H8a5 5 0 1 1 1.1-9.9A6 6 0 0 1 20.4 8 3.5 3.5 0 0 1 17.5 15z"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
  haze:'<path d="M3 9h13a3 3 0 1 0-3-3M3 14h17M5 19h10M18 19h1"/>'};
const wxKind=l=>{l=String(l||'').toLowerCase();return /rain|drizzle|shower|storm|thunder/.test(l)?'rain':/partly/.test(l)?'part':/cloud|overcast/.test(l)?'cloud':/fog|haz|mist|dust/.test(l)?'haze':'sun'};
const ALI={bad:'<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',warn:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16h.01"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>'};
let seasonW=0;addEventListener('resize',()=>{const w=query('#season').clientWidth;if(w&&Math.abs(w-seasonW)>40&&!query('#v-dash').hidden){seasonW=w;query('#season').innerHTML=seasonSVG()}});
function renderDash(){
  query('#season').innerHTML=seasonSVG();
  updateTags();
  const f=state.fields,ha=f.reduce((a,x)=>a+x.ha,0),ms=f.filter(x=>x.moisture!=null),mo=ms.reduce((a,x)=>a+x.moisture,0)/(ms.length||1),risk=f.filter(x=>x.erosion>=15).length;
  const farmN=API.user&&API.user.farmName?API.user.farmName:API.user?'My farm':'Sample farm';query('.side-foot b').textContent=farmN;query('.farm-av').textContent=farmN.split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase();
  query('.side-foot small').textContent=`${API.user?'':'Lusaka · '}${f.length} field${f.length===1?'':'s'} · ${ha.toFixed(1)} ha`;
  const GOTO={fields:['dash#fieldsCard','View fields'],area:['map','Open field map'],drop:['plan','Plan irrigation'],warn:['map','Check erosion'],soil:['plan','Plan irrigation']};
  const kpi=(k,tone,v,unit,label,sub,bar)=>`<button type="button" class="kpi ${tone}" data-goto="${GOTO[k][0]}"><span class="kpi-l">${label}</span><span class="kpi-v">${v}${unit?`<small>${unit}</small>`:''}</span><span class="kpi-sub">${sub}</span><span class="kpi-go">${GOTO[k][1]}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></button>`;
  const crops=[...new Set(f.map(x=>x.crop))];
  query('#stats').innerHTML=kpi('fields','g',f.length,'','Fields',crops.length?`${crops.length} crop${crops.length>1?'s':''}: ${esc(crops.slice(0,3).join(', '))}`:'None mapped yet')
    +kpi('area','b',ha.toFixed(1),'ha','Total area',f.length?`Largest: ${esc(f.reduce((a,x)=>x.ha>a.ha?x:a).name)}`:'Map a field to begin')
    +kpi('drop',ms.length&&mo<20?'y':'b',ms.length?mo.toFixed(0):'–',ms.length?'%':'','Average soil moisture',ms.length?(mo<20?'Below 20%, topsoil is dry':'Enough for planting'):'No readings',ms.length?mo/40*100:null)
    +kpi('warn',risk?'r':'g',risk,'','High erosion risk',risk?'Over 15 t/ha/yr soil loss':'All fields within limits')
    +(API.wx&&API.wx.soilMoisturePct!=null?kpi('soil','b',API.wx.soilMoisturePct.toFixed(0),'%','Topsoil moisture','From the weather model',API.wx.soilMoisturePct):'');
  const sample=[[34,17,0,'Dry',null],[35,18,0,'Hazy',null],[35,18,0,'Dry',null],[33,19,2,'Cloud',null],[34,18,0,'Dry',null]];
  const live=API.wx&&API.wx.days&&API.wx.days.length>=5;
  query('.card-wx').setAttribute('aria-busy',API.wxLoading?'true':'false');query('.card-wx').classList.toggle('loading',!!API.wxLoading);
  const wx=live?API.wx.days.slice(0,5).map(x=>[Math.round(x.hi),Math.round(x.lo),Math.round((x.rain||0)*10)/10,x.label,x.date]):sample;
  query('#wxNote').innerHTML=API.wxLoading?`Loading the live forecast for ${esc(API.loc.name)}…`:live?`Live forecast for ${esc(API.loc.name)}. Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>${API.wx.stale?' (saved copy, service unreachable)':''}.`:'Sample forecast, not live data.';
  const tMin=Math.min(...wx.map(w=>w[1])),tMax=Math.max(...wx.map(w=>w[0])),span=Math.max(1,tMax-tMin);
  query('#days').innerHTML=wx.map((w,i)=>{const d=w[4]?new Date(w[4]+'T12:00:00'):(()=>{const t=new Date();t.setDate(t.getDate()+i);return t})(),k=wxKind(w[3]);
    if(!i)return `<div class="day today"><div class="today-l"><b>Today</b><div class="t">${w[0]}°<small>/ ${w[1]}°</small></div><div class="muted">${esc(w[3])} · ${w[2]} mm rain</div></div><svg class="wxi ${k}" viewBox="0 0 24 24" aria-hidden="true">${WXI[k]}</svg></div>`;
    return `<div class="day"><b>${d.toLocaleDateString('en-GB',{weekday:'short'})}</b><svg class="wxi ${k}" viewBox="0 0 24 24" aria-hidden="true">${WXI[k]}</svg><span class="muted cond">${esc(w[3])}</span><span class="r">${w[2]} mm</span><span class="trange"><span class="lo">${w[1]}°</span><span class="tbar"><i style="left:${(w[1]-tMin)/span*100}%;right:${(tMax-w[0])/span*100}%"></i></span><span class="hi">${w[0]}°</span></span></div>`}).join('');
  const rain5=wx.reduce((a,w)=>a+w[2],0);
  const al=[];
  f.filter(x=>x.erosion>=15).forEach(x=>al.push(['bad',`${esc(x.name)}: erosion risk is ${eroClass(x.erosion)[1].toLowerCase()}`,`About ${x.erosion.toFixed(1)} t/ha/yr. Test contour ridges on the field map before planting.`,'map','Open field map']));
  al.push(rain5<5?['warn','Little rain in the next five days',(live?'Forecast total is '+rain5.toFixed(1)+' mm. ':'')+'Keep seed dry and wait for the rains to establish before planting.']:['info','Rain in the next five days',`About ${rain5.toFixed(0)} mm forecast. Check that it is a steady pattern before planting, not a single early shower.`]);
  if(!Object.values(state.packs).some(Boolean))al.push(['info','No offline model saved','Save Ministral-3B so advice works without signal.','sec','Save a model']);
  al.push(['info','Scouting reminder','Check the dambo garden for whitefly and early blight before irrigating.','pest','Check a leaf']);
  query('#alerts').innerHTML=al.map(a=>`<li class="${a[0]}"><span class="al-i"><svg viewBox="0 0 24 24" aria-hidden="true">${ALI[a[0]]}</svg></span><span><b>${a[1]}</b>${a[2]}${a[3]?`<button type="button" class="al-act" data-goto="${a[3]}">${a[4]}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>`:''}</span></li>`).join('');
  const nb=al.filter(a=>a[0]!=='info').length;
  query('#alertCount').textContent=`${al.length} active${nb?` · ${nb} need${nb===1?'s':''} attention`:''}`;
  query('#ftable').innerHTML=!f.length?'<tr><td colspan="6"><div class="empty"><b>No fields yet</b><span class="muted">Draw a boundary on the field map, then choose Add to my fields.</span><button type="button" class="btn sm" data-goto="map">Map your first field</button></div></td></tr>':f.map(x=>`<tr><td><span class="fname">${esc(x.name)}</span></td><td><span class="crop">${esc(x.crop)}</span></td><td class="n">${x.ha.toFixed(1)}</td><td>${x.moisture==null?'–':`<span class="mbar${x.moisture<15?' dry':''}">${x.moisture}%</span>`}</td><td>${x.erosion==null?'–':`<span class="pill ${eroClass(x.erosion)[0]}"><i></i>${eroClass(x.erosion)[1]}</span><span class="ero-v">${x.erosion.toFixed(1)} t/ha/yr</span>`}</td><td class="n">${x.id?`<button class="btn ghost sm" data-rm="${x.id}" aria-label="Remove ${esc(x.name)}">Remove</button>`:''}</td></tr>`).join('');
}

/* ---------- 2 agrodealers ---------- */
const DEALER_UI={items:[],selected:null,location:null};
function dealerActions(d){
  const phone=d.phone?`<a class="btn ghost sm" href="tel:${esc(d.phone)}">Call dealer</a>`:'';
  const wa=d.whatsapp?`<a class="btn ghost sm" href="https://wa.me/${d.whatsapp.replace(/\D/g,'')}" target="_blank" rel="noopener">WhatsApp</a>`:'';
  const email=d.email?`<a class="btn ghost sm" href="mailto:${esc(d.email)}">Email</a>`:'';
  return `${phone}${wa}${email}<a class="btn ghost sm" href="${esc(d.directionsUrl)}" target="_blank" rel="noopener">Directions</a>`;
}
function dealerCard(d){
  const selected=DEALER_UI.selected===d.id?' selected':'';
  const products=d.products?.length?`<div class="chips">${d.products.map(x=>`<span class="chip">${esc(x)}</span>`).join('')}</div>`:'<p>Product range not listed.</p>';
  return `<article class="dealer-card${selected}" data-dealer-card="${esc(d.id)}"><h3>${esc(d.name)}</h3><p>${esc(d.address)} · ${d.distanceKm.toFixed(1)} km away</p><p>${esc(d.hours||'Opening hours not listed')}</p>${products}<div class="toolbar">${dealerActions(d)}</div>${d.demo?'<p class="small muted">Directory placeholder. Add a participating dealer to the server directory before publishing.</p>':''}</article>`;
}
let dmap=null,dLayer=null,dTileUrl=null,dMarkers={},dUserMarker=null;
function dealerIcon(label,cls){
  return L.divIcon({className:'',html:`<div class="dealer-pin-icon${cls?' '+cls:''}">${esc(label)}</div>`,iconSize:[28,28],iconAnchor:[14,14],popupAnchor:[0,-16]});
}
function ensureDealerMap(){
  if(dmap){if(dTileUrl!==API.map.tileUrl){dTileUrl=API.map.tileUrl;dLayer.setUrl(dTileUrl)}return dmap}
  dmap=L.map('dealerMap',{scrollWheelZoom:false}).setView([API.loc.lat,API.loc.lon],9);
  dTileUrl=API.map.tileUrl;
  dLayer=L.tileLayer(dTileUrl,{attribution:API.map.attribution,maxZoom:19}).addTo(dmap);
  query('#dealerMap').classList.toggle('map-dark',theme?theme==='dark':prefersDark());
  return dmap;
}
function renderDealerMap(){
  const ds=DEALER_UI.items,loc=DEALER_UI.location||API.loc,map=ensureDealerMap();
  map.invalidateSize();
  Object.values(dMarkers).forEach(m=>map.removeLayer(m));dMarkers={};
  if(dUserMarker)map.removeLayer(dUserMarker);
  dUserMarker=L.marker([loc.lat,loc.lon],{icon:dealerIcon('','you'),zIndexOffset:1000}).addTo(map).bindPopup('<b>You</b>');
  if(!ds.length){map.setView([loc.lat,loc.lon],9);return}
  const bounds=L.latLngBounds([[loc.lat,loc.lon]]);
  ds.forEach((d,i)=>{
    const selected=DEALER_UI.selected===d.id;
    const m=L.marker([d.lat,d.lon],{icon:dealerIcon(i+1,selected?'selected':'')})
      .addTo(map).bindPopup(`<b>${esc(d.name)}</b><br>${esc(d.address)} · ${d.distanceKm.toFixed(1)} km away`);
    m.on('click',()=>{DEALER_UI.selected=d.id;renderDealers();query(`[data-dealer-card="${CSS.escape(d.id)}"]`)?.scrollIntoView({block:'nearest'})});
    dMarkers[d.id]=m;bounds.extend([d.lat,d.lon]);
    if(selected)m.openPopup();
  });
  map.fitBounds(bounds.pad(0.25),{maxZoom:13});
}
function renderDealers(){
  const list=query('#dealerList');
  list.innerHTML=DEALER_UI.items.length?DEALER_UI.items.map(dealerCard).join(''):'<div class="dealer-empty">No participating agrodealers are listed nearby yet. Try a wider search radius or ask your extension officer to invite a local partner.</div>';
  renderDealerMap();
  const loc=DEALER_UI.location||API.loc;query('#dealerNote').textContent=`Showing ${DEALER_UI.items.length} participating partner${DEALER_UI.items.length===1?'':'s'} near ${loc.name||'your location'}. Contact details are supplied by each participating dealer.`;
}
async function loadDealers(){
  const radius=+query('#dealerRadius').value,loc=API.loc;DEALER_UI.location=loc;query('#dealerList').innerHTML='<p class="muted">Loading partner directory...</p>';
  try{const r=await api(`/api/dealers?lat=${loc.lat}&lon=${loc.lon}&radiusKm=${radius}`);DEALER_UI.items=r.dealers;renderDealers()}
  catch(e){query('#dealerList').innerHTML=`<div class="dealer-empty">Could not load the partner directory. ${esc(e.message)}</div>`}
}
query('#dealerRadius').onchange=loadDealers;
query('#dealerList').addEventListener('click',e=>{const card=e.target.closest('[data-dealer-card]');if(card&&!e.target.closest('a')){DEALER_UI.selected=card.dataset.dealerCard;renderDealers()}});
query('#dealerLocate').onclick=()=>{if(!navigator.geolocation){toast('Location is not available in this browser.');return}navigator.geolocation.getCurrentPosition(p=>{API.loc={lat:+p.coords.latitude.toFixed(4),lon:+p.coords.longitude.toFixed(4),name:'your location'};loadDealers();toast('Partner search updated for your location')},()=>toast('Location permission was not granted. Showing Lusaka.'),{timeout:10000})};

/* ---------- marketplace ---------- */
const MK={items:[],inactive:[],kind:'',cat:'',q:'',loading:false,error:'',pending:null,fkind:'sell',resume:null};
// Shown only while nobody has posted, so a first visitor can see what the board is for. Never contactable.
const MK_EXAMPLES=[
  {id:-1,kind:'sell',category:'produce',product:'Maize',qty:120,unit:'50 kg bag',price:285,location:'Chongwe',notes:'White maize, dried and bagged. Collect from the farm.'},
  {id:-2,kind:'sell',category:'produce',product:'Soybean',qty:2,unit:'tonne',price:10500,location:'Mumbwa',notes:'Clean, ready for collection.'},
  {id:-3,kind:'buy',category:'inputs',product:'D-Compound fertiliser',qty:10,unit:'50 kg bag',price:null,location:'Kafue',notes:'Needed before planting.'},
  {id:-4,kind:'sell',category:'equipment',product:'Knapsack sprayer',qty:1,unit:'item',price:650,location:'Lusaka',notes:'16 litre, used one season.'},
].map(l=>({...l,example:true,seller:'Example',createdAt:new Date().toISOString()}));
const mkSource=()=>MK.items.length?MK.items:MK_EXAMPLES;
const MK_CAT={produce:'Produce',inputs:'Seed and inputs',equipment:'Equipment',livestock:'Livestock'};
const MK_KG={kg:1,'50 kg bag':50,'90 kg bag':90,tonne:1000};
const kwacha=n=>'K\u202f'+(n>=100?Math.round(n).toLocaleString('en-GB'):n.toLocaleString('en-GB',{maximumFractionDigits:2}));
const qtyFmt=(q,u)=>`${q.toLocaleString('en-GB',{maximumFractionDigits:2})}${/^\d/.test(u)?' ×':''} ${q===1||u==='kg'||u==='head'?u:u+'s'}`;
function ago(iso){const d=(Date.now()-new Date(iso))/864e5;return d<1/24?'just now':d<1?`${Math.round(d*24)} h ago`:d<2?'yesterday':`${Math.floor(d)} days ago`}
function mkFiltered(){const q=MK.q.toLowerCase();return(MK.kind==='mine'?MK.items:mkSource()).filter(l=>(!MK.kind||(MK.kind==='mine'?l.mine:l.kind===MK.kind))&&(!MK.cat||l.category===MK.cat)&&(!q||(l.product+' '+l.location+' '+l.notes).toLowerCase().includes(q)))}
function mkContact(l){
  if(l.example)return '';
  if(l.mine)return `<button class="btn ghost sm" data-mk-sold="${l.id}">Mark as sold</button><button class="btn ghost sm" data-mk-rm="${l.id}">Remove</button>`;
  if(!API.user)return `<button class="btn ghost sm" data-mk-signin>Sign in to see contact</button>`;
  const tel=String(l.phone||'').replace(/[^\d+]/g,''),wa=tel.replace(/\D/g,'').replace(/^0/,'260');
  const msg=encodeURIComponent(`Hello, I saw your Agriguard listing: ${l.kind==='sell'?'':'wanted '}${l.product}, ${qtyFmt(l.qty,l.unit)}.`);
  return `<a class="btn ghost sm" href="tel:${esc(tel)}">Call</a><a class="btn ghost sm" href="https://wa.me/${wa}?text=${msg}" target="_blank" rel="noopener">WhatsApp</a>${API.user.role==='admin'?`<button class="btn ghost sm" data-mk-rm="${l.id}">Take down</button>`:''}`;
}
function mkRow(l){
  const price=l.price!=null?`<b class="mk-price">${kwacha(l.price)}</b><small>per ${esc(l.unit)}</small>`:`<b class="mk-price open">Open to offers</b>`;
  const report=l.example||l.mine||API.user?.role==='admin'?'':l.reported?`<span class="mk-rep done">Reported</span>`:`<button class="mk-rep" data-mk-report="${l.id}" aria-label="Report ${esc(l.product)} listing">Report</button>`;
  const who=l.example?'':l.mine?'You':esc(l.seller)+(l.sellerRole==='extension_officer'?' · extension officer':'');
  return `<article class="mk-item${l.example?' mk-ex':''}" data-mk="${l.id}">
    <div class="mk-main">
      <p class="mk-k ${l.kind}">${l.kind==='sell'?'For sale':'Wanted'} · ${esc(MK_CAT[l.category]||l.category)}${l.example?'<span class="mk-extag">Example</span>':''}</p>
      <h3>${esc(l.product)}</h3>
      <p class="mk-meta">${esc(qtyFmt(l.qty,l.unit))} · ${esc(l.location)}${l.example?'':` · ${who} · ${ago(l.createdAt)}`}</p>
      ${l.notes?`<p class="mk-notes">${esc(l.notes)}</p>`:''}
      <div class="toolbar">${mkContact(l)}</div>
    </div>
    <div class="mk-p">${price}${report}</div>
  </article>`;
}
function renderMarket(){
  if(MK.kind==='mine'&&!API.user)MK.kind='';
  query('#mkKind [data-k=mine]').hidden=!API.user;
  queryAll('#mkKind button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===MK.kind));
  const list=query('#mkList');list.setAttribute('aria-busy',MK.loading);
  if(MK.loading&&!MK.items.length)list.innerHTML='<p class="muted">Loading listings…</p>';
  else if(MK.error)list.innerHTML=`<div class="dealer-empty">Could not load the marketplace. ${esc(MK.error)} <button class="btn ghost sm" data-mk-retry style="margin-left:8px">Try again</button></div>`;
  else{
    const rows=mkFiltered(),ex=!MK.items.length&&MK.kind!=='mine';
    const intro=ex?`<div class="mk-intro"><div><b>Nobody has listed anything yet</b><span>These examples show what listings look like. Have something to sell? List it and buyers nearby can call you.</span></div><button class="btn" data-mk-new>List your product</button></div>`:'';
    list.innerHTML=MK.kind==='mine'&&!rows.length&&!MK.q&&!MK.cat
      ?`<div class="empty"><b>You have not listed anything yet</b><span class="muted small">List what you have to sell, or ask for what you need.</span><button class="btn" data-mk-new>List your product</button></div>`
      :rows.length?intro+rows.map(mkRow).join(''):mkSource().length
      ?`<div class="empty"><b>No listings match</b><span class="muted small">Try another word or category.</span><button class="btn ghost sm" data-mk-clear>Clear filters</button></div>`
      :`<div class="empty"><b>No listings yet</b><span class="muted small">Post what you have to sell or what you need, and nearby farmers can call you.</span><button class="btn" data-mk-new>Post the first listing</button></div>`;
  }
  renderMarketPrices();renderMarketMine();renderMarketReports();
}
function renderMarketPrices(){
  const g={};MK.items.forEach(l=>{if(l.kind!=='sell'||l.price==null||!MK_KG[l.unit])return;const k=l.product.trim().toLowerCase();(g[k]=g[k]||{name:l.product.trim(),v:[]}).v.push(l.price/MK_KG[l.unit])});
  const rows=Object.values(g).sort((a,b)=>b.v.length-a.v.length).slice(0,6);
  const box=query('#mkPrices');
  if(!rows.length){box.innerHTML='<p class="small muted mk-noprice">Prices show here once farmers post sale listings priced by weight.</p>';return}
  box.innerHTML=rows.map(r=>{const v=r.v.sort((a,b)=>a-b),lo=v[0],hi=v[v.length-1],md=v.length%2?v[(v.length-1)/2]:(v[v.length/2-1]+v[v.length/2])/2;
    // Each bar spans half to one and a half times its own median, so a narrow spread is still visible.
    const a=Math.min(lo,md*.5),z=Math.max(hi,md*1.5),pc=x=>((x-a)/(z-a)*100).toFixed(1);
    return `<div class="mk-pr"><div class="mk-pr-h"><span>${esc(r.name)}</span><b>${kwacha(md)}<small>/kg</small></b></div>
      <div class="mk-pr-t" role="img" aria-label="${esc(r.name)}: ${kwacha(lo)} to ${kwacha(hi)} per kg, median ${kwacha(md)}, ${v.length} listing${v.length===1?'':'s'}"><i style="left:${pc(lo)}%;width:max(4px,${(pc(hi)-pc(lo)).toFixed(1)}%)"></i><u style="left:${pc(md)}%"></u></div>
      <div class="mk-pr-f"><span>${kwacha(lo)}–${kwacha(hi)}</span><span>${v.length} listing${v.length===1?'':'s'}</span></div></div>`}).join('');
}
function renderMarketMine(){
  const box=query('#mkMine'),mine=MK.inactive;
  box.innerHTML=mine.length?`<h3 class="mk-mine-h">Your sold and expired listings</h3>${mine.map(l=>`<div class="mk-mine"><span><b>${esc(l.product)}</b><small>${l.status==='sold'?'Sold':l.status==='hidden'?'Hidden after reports, waiting for review':'Expired'} · ${esc(qtyFmt(l.qty,l.unit))}</small></span><span class="toolbar">${l.status==='hidden'?'':`<button class="btn ghost sm" data-mk-relist="${l.id}">Relist</button>`}<button class="btn ghost sm" data-mk-rm="${l.id}">Remove</button></span></div>`).join('')}`:'';
}
const MK_REASON={scam:'Looks like a scam',wrong:'Wrong price or details',sold:'Already sold or gone',offensive:'Offensive or not farm related',other:'Something else'};
MK.reports=[];
function renderMarketReports(){
  const box=query('#mkReports');if(!box)return;
  if(!API.user||API.user.role!=='admin'||!MK.reports.length){box.innerHTML='';return}
  box.innerHTML=`<h3 class="mk-mine-h">Reported listings <span class="mk-count">${MK.reports.length}</span></h3>${MK.reports.map(l=>{
    const why=Object.entries(l.reports.reduce((a,r)=>(a[r.reason]=(a[r.reason]||0)+1,a),{})).map(([k,n])=>`${esc(MK_REASON[k]||k)}${n>1?' ×'+n:''}`).join(', ');
    const notes=l.reports.filter(r=>r.note).map(r=>`<q>${esc(r.note)}</q> <small>${esc(r.by)}</small>`).join('<br>');
    return `<div class="mk-mine mk-repq"><span><b>${esc(l.product)} · ${esc(l.seller)}</b><small>${l.status==='hidden'?'Hidden · ':''}${l.reports.length} report${l.reports.length===1?'':'s'}: ${why}</small>${notes?`<small class="mk-repnotes">${notes}</small>`:''}</span><span class="toolbar"><button class="btn ghost sm" data-mk-keep="${l.id}">Keep</button><button class="btn ghost sm" data-mk-rm="${l.id}">Take down</button></span></div>`}).join('')}`;
}
async function loadMarketReports(){
  if(!API.user||API.user.role!=='admin'){MK.reports=[];return renderMarketReports()}
  try{MK.reports=(await api('/api/market/reports')).items}catch(e){MK.reports=[]}
  renderMarketReports();
}
async function loadMarket(){
  loadMarketReports();
  MK.loading=true;MK.error='';renderMarket();
  try{const r=await api('/api/market');MK.items=r.listings;MK.inactive=r.mineInactive||[]}
  catch(e){MK.error=e.message}
  MK.loading=false;if(MK.pending){const id=MK.pending.l.id;MK.items=MK.items.filter(l=>l.id!==id);MK.inactive=MK.inactive.filter(l=>l.id!==id)}renderMarket();
}
query('#mkKind').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;MK.kind=b.dataset.k;renderMarket()});
query('#mkCat').onchange=e=>{MK.cat=e.target.value;renderMarket()};
let mkQT;query('#mkQ').addEventListener('input',e=>{clearTimeout(mkQT);mkQT=setTimeout(()=>{MK.q=e.target.value.trim();renderMarket()},150)});

function mkCommitRm(){const p=MK.pending;if(!p)return;MK.pending=null;api('/api/market/'+p.l.id,{method:'DELETE'}).catch(err=>{toast('Could not remove '+p.l.product+': '+err.message);loadMarket()})}
addEventListener('pagehide',()=>{if(MK.pending){fetch('/api/market/'+MK.pending.l.id,{method:'DELETE',keepalive:true,credentials:'same-origin',headers:{'X-Requested-With':'mbewu'}});MK.pending=null}});
async function mkSetStatus(id,status,btn){
  btn.disabled=true;
  try{const r=await api('/api/market/'+id,{method:'PATCH',headers:J,body:JSON.stringify({status})});
    if(status==='sold'){MK.items=MK.items.filter(l=>l.id!==id);MK.inactive.unshift(r.listing);renderMarket();
      toast(`${r.listing.product} marked as sold`,{action:'Undo',ms:6000,onAction:()=>mkSetStatus(id,'active',{})})}
    else{MK.inactive=MK.inactive.filter(l=>l.id!==id);MK.items=[r.listing,...MK.items.filter(l=>l.id!==id)];renderMarket();toast(`${r.listing.product} is listed again for 30 days`)}
  }catch(e){toast(e.message);btn.disabled=false}
}
query('#v-market').addEventListener('click',e=>{
  const t=e.target.closest('button');if(!t)return;const d=t.dataset;
  if('mkNew' in d||t.id==='mkNew')return openListing();
  if('mkSignin' in d)return openAuth('Sign in to see phone numbers and contact sellers.');
  if('mkRetry' in d)return loadMarket();
  if('mkClear' in d){MK.kind='';MK.cat='';MK.q='';query('#mkCat').value='';query('#mkQ').value='';return renderMarket()}
  if(d.mkReport)return openReport(+d.mkReport);
  if(d.mkKeep){t.disabled=true;return api('/api/market/'+d.mkKeep+'/dismiss',{method:'POST'}).then(r=>{toast(r.restored?'Listing kept and back on the board':'Reports cleared');loadMarket()}).catch(e=>{t.disabled=false;toast(e.message)})}
  if(d.mkSold)return mkSetStatus(+d.mkSold,'sold',t);
  if(d.mkRelist)return mkSetStatus(+d.mkRelist,'active',t);
  if(d.mkRm){
    MK.reports=MK.reports.filter(x=>x.id!==+d.mkRm);
    const id=+d.mkRm,inA=MK.items.findIndex(l=>l.id===id),inI=MK.inactive.findIndex(l=>l.id===id),l=inA>=0?MK.items[inA]:MK.inactive[inI];
    if(MK.pending)mkCommitRm();
    if(!l){MK.pending&&mkCommitRm();MK.pending={l:{id,product:'Listing'}};renderMarket();return toast('Listing taken down',{action:'Undo',ms:6000,onAction:()=>{MK.pending=null;loadMarket()},onTimeout:mkCommitRm})}
    if(inA>=0)MK.items.splice(inA,1);else MK.inactive.splice(inI,1);MK.pending={l};renderMarket();
    toast(`${l.product} removed`,{action:'Undo',ms:6000,onAction:()=>{if(MK.pending&&MK.pending.l===l){MK.pending=null;(inA>=0?MK.items:MK.inactive).splice(Math.max(0,inA>=0?inA:inI),0,l);renderMarket();toast(`${l.product} restored`)}},onTimeout:mkCommitRm});
  }
});

let mkRepId=null;
function openReport(id){
  if(!API.user){MK.resume=id;openAuth('Sign in to report a listing, so admins can follow up with you.');return}
  const l=MK.items.find(x=>x.id===id);if(!l)return;mkRepId=id;
  query('#mkRepWhat').textContent=`${l.product} · ${qtyFmt(l.qty,l.unit)} · ${l.location} · ${l.seller}`;
  queryAll('#mkRepForm input[name=mkRepWhy]').forEach(r=>r.checked=false);query('#mkRepNote').value='';query('#mkRepErr').textContent='';
  query('#mkRepDlg').showModal();
}
query('#mkRepForm').addEventListener('change',()=>query('#mkRepErr').textContent='');
query('#mkRepCancel').onclick=()=>query('#mkRepDlg').close();
query('#mkRepForm').addEventListener('submit',async e=>{
  e.preventDefault();const why=query('#mkRepForm input[name=mkRepWhy]:checked');
  if(!why){query('#mkRepErr').textContent='Choose a reason.';return}
  const btn=query('#mkRepGo');btn.disabled=true;
  try{const r=await api('/api/market/'+mkRepId+'/report',{method:'POST',headers:J,body:JSON.stringify({reason:why.value,note:query('#mkRepNote').value})});
    query('#mkRepDlg').close();
    if(r.hidden){MK.items=MK.items.filter(l=>l.id!==mkRepId);toast('Thanks. This listing is now hidden until an admin reviews it')}
    else{const l=MK.items.find(x=>x.id===mkRepId);if(l)l.reported=true;toast('Thanks. An admin will review this listing')}
    renderMarket();loadMarketReports();
  }catch(err){query('#mkRepErr').textContent=err.message}finally{btn.disabled=false}
});
function mkSetFormKind(k){MK.fkind=k;queryAll('#mkFKind button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===k));
  query('#mkFPriceL').textContent=k==='sell'?'Asking price per unit (K)':'Price you will pay per unit (K, optional)';query('#mkFPriceHint').hidden=k==='sell';
  query('#mkTitle').textContent=k==='sell'?'Sell something':'Ask for something';query('#mkGo').textContent=k==='sell'?'Post listing':'Post request'}
function openListing(){
  if(!API.user){MK.resume='post';openAuth('Sign in or create a free account to list your product. Buyers see your name and number, so they know who they are dealing with.');return}
  query('#mkErr').textContent='';mkSetFormKind(MK.kind==='buy'?'buy':'sell');
  if(!query('#mkFLoc').value)query('#mkFLoc').value=API.loc.name&&API.loc.name!=='your location'?API.loc.name:'';
  query('#mkDlg').showModal();query('#mkFProd').focus();
}
query('#mkFKind').addEventListener('click',e=>{const b=e.target.closest('button');if(b)mkSetFormKind(b.dataset.k)});
query('#mkCancel').onclick=()=>query('#mkDlg').close();
query('#mkForm').addEventListener('submit',async e=>{
  e.preventDefault();const btn=query('#mkGo');btn.disabled=true;query('#mkErr').textContent='';
  const v=id=>query('#'+id).value.trim();
  try{
    const r=await api('/api/market',{method:'POST',headers:J,body:JSON.stringify({kind:MK.fkind,category:v('mkFCat'),product:v('mkFProd'),qty:v('mkFQty'),unit:v('mkFUnit'),price:v('mkFPrice'),location:v('mkFLoc'),phone:v('mkFPhone'),notes:v('mkFNotes')})});
    MK.items.unshift(r.listing);['mkFProd','mkFQty','mkFPrice','mkFNotes'].forEach(id=>query('#'+id).value='');
    query('#mkDlg').close();if(MK.kind&&MK.kind!=='mine'&&MK.kind!==r.listing.kind)MK.kind='';renderMarket();
    query(`[data-mk="${r.listing.id}"]`)?.classList.add('flash');toast(r.listing.kind==='sell'?'Listing posted':'Request posted');
  }catch(err){query('#mkErr').textContent=err.message}finally{btn.disabled=false}
});

/* ---------- 2 map ---------- */
const MAP={W:800,H:500,m:1.5,pts:[],closed:false};
const EROSION_RGB={low:[0.37,0.62,0.42],moderate:[0.85,0.64,0.12],high:[0.85,0.41,0.12],severe:[0.70,0.15,0.12]};
let T3=null,T3dirty=true;
const elev=(x,y)=>1180+38*Math.exp(-((x-230)**2+(y-170)**2)/(2*150**2))+26*Math.exp(-((x-610)**2+(y-360)**2)/(2*170**2))+12*Math.sin(x/90)*Math.cos(y/70)+x*0.012;
const TBL={1:['L','B'],2:['B','R'],3:['L','R'],4:['T','R'],5:['T','R','L','B'],6:['T','B'],7:['T','L'],8:['T','L'],9:['T','B'],10:['T','L','B','R'],11:['T','R'],12:['L','R'],13:['B','R'],14:['L','B']};
function contours(){
  const st=10,nx=MAP.W/st,ny=MAP.H/st,g=[];let mn=1e9,mx=-1e9;
  for(let j=0;j<=ny;j++){g[j]=[];for(let i=0;i<=nx;i++){const v=elev(i*st,j*st);g[j][i]=v;mn=Math.min(mn,v);mx=Math.max(mx,v)}}
  let minor='',major='';
  for(let l=Math.ceil(mn/4)*4;l<=mx;l+=4){let d='';
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const a=g[j][i],b=g[j][i+1],c=g[j+1][i+1],e=g[j+1][i],x0=i*st,y0=j*st,x1=x0+st,y1=y0+st;
      const k=(a>l?8:0)|(b>l?4:0)|(c>l?2:0)|(e>l?1:0);if(k===0||k===15)continue;
      const P={T:()=>[x0+(l-a)/(b-a)*st,y0],R:()=>[x1,y0+(l-b)/(c-b)*st],B:()=>[x0+(l-e)/(c-e)*st,y1],L:()=>[x0,y0+(l-a)/(e-a)*st]},t=TBL[k];
      for(let q=0;q<t.length;q+=2){const p=P[t[q]](),r=P[t[q+1]]();d+=`M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${r[0].toFixed(1)} ${r[1].toFixed(1)}`}}
    if(l%20===0)major+=d;else minor+=d}
  return{minor,major,mn,mx};
}
const SOILS={'Sandy loam':.02,'Loam':.03,'Clay loam':.028,'Clay':.022,'Silt loam':.045};
const COVER={'Maize, conventional tillage':.35,'Maize, mulched (conservation farming)':.12,'Groundnut':.3,'Soybean':.28,'Established pasture':.02,'Bare fallow':1};
const PRAC={'No practice':1,'Contour ridges':.6,'Contour ridges and grass strips':.4,'Terraces':.2};
function LS(s,L){const m=s<1?.2:s<3.5?.3:s<5?.4:.5,th=Math.atan(s/100),S=s<9?10.8*Math.sin(th)+.03:16.8*Math.sin(th)-.5;return Math.pow(L/22.13,m)*S}
function inPoly(x,y,p){let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++){if((p[i][1]>y)!==(p[j][1]>y)&&x<(p[j][0]-p[i][0])*(y-p[i][1])/(p[j][1]-p[i][1])+p[i][0])c=!c}return c}
const slopeAt=(x,y)=>{const m=MAP.m,gx=(elev(x+2,y)-elev(x-2,y))/(4*m),gy=(elev(x,y+2)-elev(x,y-2))/(4*m);return Math.hypot(gx,gy)*100};
function analyze(){
  const p=MAP.pts;if(!MAP.closed||p.length<3)return null;
  let A2=0,cx=0,cy=0;for(let i=0,j=p.length-1;i<p.length;j=i++){const f=p[j][0]*p[i][1]-p[i][0]*p[j][1];A2+=f;cx+=(p[j][0]+p[i][0])*f;cy+=(p[j][1]+p[i][1])*f}
  const areaPx=Math.abs(A2)/2,ha=areaPx*MAP.m*MAP.m/1e4;cx/=(3*A2);cy/=(3*A2);
  const xs=p.map(q=>q[0]),ys=p.map(q=>q[1]),cells=[];
  for(let y=Math.min(...ys)+5;y<Math.max(...ys);y+=10)for(let x=Math.min(...xs)+5;x<Math.max(...xs);x+=10)if(inPoly(x,y,p))cells.push({x,y,s:slopeAt(x,y),e:elev(x,y)});
  if(cells.length<2)return{tooSmall:true,ha};
  const ms=cells.reduce((a,c)=>a+c.s,0)/cells.length,es=cells.map(c=>c.e),relief=Math.max(...es)-Math.min(...es);
  const L=ms>0.3?Math.max(15,Math.min(150,relief/(ms/100))):150;
  const R=+query('#fR').value,K=SOILS[query('#fK').value],C=COVER[query('#fC').value],P=PRAC[query('#fP').value];
  cells.forEach(c=>c.a=R*K*LS(c.s,L)*C*P);
  const A=cells.reduce((a,c)=>a+c.a,0)/cells.length;
  return{ha,cells,ms,L,ls:LS(ms,L),A,cx,cy,relief,R,K,C,P};
}
function drawMap(){
  markTerrain3DDirty();
  const a=analyze(),p=MAP.pts;let s='';
  if(a&&!a.tooSmall)a.cells.forEach(c=>{s+=`<rect x="${c.x-5}" y="${c.y-5}" width="10" height="10" fill="${css('--c-'+({low:'low',moderate:'mod',high:'high',severe:'sev'})[eroClass(c.a)[0]])}" opacity=".6"/>`});
  if(p.length){s+=`<path d="M${p.map(q=>q.join(' ')).join('L')}${MAP.closed?'Z':''}" fill="${MAP.closed?'none':'none'}" style="stroke:var(--ink)" stroke-width="2.5" ${MAP.closed?'':'stroke-dasharray="6 4"'}/>`;
    p.forEach((q,i)=>s+=`<circle cx="${q[0]}" cy="${q[1]}" r="${i===0&&!MAP.closed&&p.length>=3?9:5}" style="fill:var(--maize);stroke:var(--ink)" stroke-width="2"/>`)}
  if(a&&!a.tooSmall)s+=`<text x="${a.cx}" y="${a.cy}" text-anchor="middle" font-size="15" font-weight="700" style="fill:var(--ink);paint-order:stroke;stroke:var(--panel);stroke-width:4px">${a.ha.toFixed(1)} ha</text>`;
  query('#overlay').innerHTML=s;
  query('#mClose').disabled=MAP.closed||p.length<3;
  query('#mHelp').textContent=MAP.closed?(a&&a.tooSmall?'That shape is too small to score. Clear it and draw a larger field.':'Field closed. Change the factors on the right to compare management options.'):(p.length<3?'Click at least 3 points. Click the first point, or use Close field, to finish.':'Click the first point or use Close field to finish the shape.');
  const fr=+query('#fR').value;query('#fRv').textContent=fr+' MJ·mm/(ha·h·yr)';
  if(!a||a.tooSmall){query('#mRes').innerHTML='<p class="muted" style="margin-top:16px">Draw and close a field boundary to see its erosion score.</p>';return}
  const c=eroClass(a.A),adv={low:'Soil loss is low. Keep residue on the surface and avoid leaving bare soil after harvest.',moderate:'Moderate loss. Contour ridges and mulch would cut it noticeably.',high:'High loss. Combine contour ridges with grass strips and keep the soil covered through the rains.',severe:'Severe loss. Consider terraces or moving crops off the steepest part and keeping it under permanent cover.'}[c[0]];
  query('#mRes').innerHTML=`<div style="margin-top:18px"><span class="pill ${c[0]}"><i></i>${c[1]} risk</span><div class="big">${a.A.toFixed(1)}<small style="font:500 15px var(--fb)"> t/ha/yr</small></div><p class="small muted">Soil loss per year. A tolerable loss is roughly 10 t/ha/yr, depending on soil depth.</p></div>
  <dl class="res"><div><dt>Area</dt><dd>${a.ha.toFixed(2)} ha</dd></div><div><dt>Mean slope</dt><dd>${a.ms.toFixed(1)}%</dd></div><div><dt>Slope length</dt><dd>${a.L.toFixed(0)} m</dd></div><div><dt>LS factor</dt><dd>${a.ls.toFixed(2)}</dd></div></dl>
  <p style="margin-top:14px">${adv}</p>
  <label for="mName">Save this field</label><input type="text" id="mName" placeholder="Field name"><div class="toolbar"><button class="btn" id="mSave">Add to my fields</button></div>`;
  query('#mSave').onclick=async()=>{
    const n=query('#mName').value.trim()||'New field '+(state.fields.length+1),f={name:n,crop:query('#fC').value.split(',')[0],ha:+a.ha.toFixed(1),moisture:null,erosion:+a.A.toFixed(1)};
    if(API.user){try{const r=await api('/api/fields',{method:'POST',headers:J,body:JSON.stringify(f)});state.fields.push(r.field)}catch(e){toast(e.message);return}}
    else state.fields.push(f);
    toast(n+(API.user?' saved to your account':' added. Sign in to keep it.'));renderDash();
  };
}
(function initMap(){
  const svg=query('#mapsvg'),c=contours();
  svg.innerHTML=`<path d="${c.minor}" fill="none" style="stroke:var(--muted)" stroke-width="1" opacity=".55"/><path d="${c.major}" fill="none" style="stroke:var(--muted)" stroke-width="2" opacity=".9"/><g id="overlay"></g><line x1="24" x2="${24+100/1.5}" y1="474" y2="474" style="stroke:var(--ink)" stroke-width="3"/><text x="24" y="464" font-size="13" font-weight="700" style="fill:var(--ink)">100 m</text><text x="764" y="34" font-size="16" font-weight="700" text-anchor="middle" style="fill:var(--ink)">N</text><path d="M764 42l-6 16h12z" style="fill:var(--ink)"/>`;
  query('#mLegend').textContent=`Contours every 4 m (heavier line every 20 m). Elevation runs from about ${Math.round(c.mn)} to ${Math.round(c.mx)} m. Sample terrain.`;
  query('#fK').innerHTML=Object.keys(SOILS).map((k,i)=>`<option${k==='Loam'?' selected':''}>${k}</option>`).join('');
  query('#fC').innerHTML=Object.keys(COVER).map(k=>`<option>${k}</option>`).join('');
  query('#fP').innerHTML=Object.keys(PRAC).map(k=>`<option>${k}</option>`).join('');
  const pt=ev=>{const p=svg.createSVGPoint();p.x=ev.clientX;p.y=ev.clientY;const q=p.matrixTransform(svg.getScreenCTM().inverse());return[Math.max(0,Math.min(800,Math.round(q.x))),Math.max(0,Math.min(500,Math.round(q.y)))]};
  svg.addEventListener('click',ev=>{if(MAP.closed)return;const q=pt(ev),f=MAP.pts[0];if(MAP.pts.length>=3&&Math.hypot(q[0]-f[0],q[1]-f[1])<14)MAP.closed=true;else MAP.pts.push(q);drawMap()});
  query('#mClose').onclick=()=>{MAP.closed=true;drawMap()};
  query('#mUndo').onclick=()=>{if(MAP.closed)MAP.closed=false;else MAP.pts.pop();drawMap()};
  query('#mClear').onclick=()=>{MAP.pts=[];MAP.closed=false;drawMap()};
  query('#mSample').onclick=()=>{MAP.pts=[[150,110],[300,95],[345,190],[260,255],[140,225]];MAP.closed=true;drawMap()};
  ['fR','fK','fC','fP'].forEach(id=>query('#'+id).addEventListener('input',drawMap));
  drawMap();
})();

/* ---------- 2 map: 3D terrain ---------- */
function markTerrain3DDirty(){T3dirty=true;if(T3&&!query('#map3dWrap').hidden)rebuildTerrain3D()}
function vertexColor(x,y,h,a){
  if(a&&!a.tooSmall&&inPoly(x,y,MAP.pts)){
    const sev=a.R*a.K*LS(slopeAt(x,y),a.L)*a.C*a.P;
    return EROSION_RGB[eroClass(sev)[0]];
  }
  const g=[0.32,0.56,0.35],t=[0.64,0.54,0.34];
  return [g[0]+(t[0]-g[0])*h,g[1]+(t[1]-g[1])*h,g[2]+(t[2]-g[2])*h];
}
function buildTerrainGeometry(){
  const seg=50,W=MAP.W,H=MAP.H,exag=120;
  const geo=new THREE.PlaneGeometry(W,H,seg,seg),pos=geo.attributes.position;
  const elevs=[];let mn=1e9,mx=-1e9;
  for(let i=0;i<pos.count;i++){const x=pos.getX(i)+W/2,y=H/2-pos.getY(i),e=elev(x,y);elevs.push(e);mn=Math.min(mn,e);mx=Math.max(mx,e)}
  const range=Math.max(1,mx-mn),a=analyze(),colors=new Float32Array(pos.count*3);
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i)+W/2,y=H/2-pos.getY(i),h=(elevs[i]-mn)/range;
    pos.setZ(i,h*exag);
    const [r,g,b]=vertexColor(x,y,h,a);
    colors[i*3]=r;colors[i*3+1]=g;colors[i*3+2]=b;
  }
  geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
  geo.computeVertexNormals();
  geo.userData={mn,range,exag};
  return geo;
}
function heightAt3D(x,y){const{mn,range,exag}=T3.mesh.geometry.userData;return(elev(x,y)-mn)/range*exag}
function updateBoundary3D(){
  T3.boundary.children.slice().forEach(c=>{T3.boundary.remove(c);c.geometry?.dispose();c.material?.dispose()});
  const p=MAP.pts;if(!p.length)return;
  const pts=p.map(([x,y])=>new THREE.Vector3(x-MAP.W/2,heightAt3D(x,y)+2,y-MAP.H/2));
  if(MAP.closed)pts.push(pts[0].clone());
  const lineGeo=new THREE.BufferGeometry().setFromPoints(pts);
  T3.boundary.add(new THREE.Line(lineGeo,new THREE.LineBasicMaterial({color:0x14291f,linewidth:2})));
  pts.forEach(v=>{const dot=new THREE.Mesh(new THREE.SphereGeometry(5,12,12),new THREE.MeshBasicMaterial({color:0xD9A21F}));dot.position.copy(v);T3.boundary.add(dot)});
}
function rebuildTerrain3D(){
  if(!T3)return;
  const geo=buildTerrainGeometry();
  T3.mesh.geometry.dispose();T3.mesh.geometry=geo;
  updateBoundary3D();
  T3dirty=false;
}
function resizeTerrain3D(){
  if(!T3)return;const el=T3.el,w=el.clientWidth||600,h=el.clientHeight||420;
  T3.camera.aspect=w/h;T3.camera.updateProjectionMatrix();T3.renderer.setSize(w,h);
}
function setCameraFromOrbit(){
  const{az,pol,dist}=T3,x=dist*Math.sin(pol)*Math.sin(az),y=dist*Math.cos(pol),z=dist*Math.sin(pol)*Math.cos(az);
  T3.camera.position.set(x,y,z);T3.camera.lookAt(0,45,0);
}
function bindOrbit(el){
  let sx=0,sy=0,saz=0,spol=0;
  const start=(x,y)=>{T3.dragging=true;sx=x;sy=y;saz=T3.az;spol=T3.pol;T3.lastInteract=performance.now()};
  const move=(x,y)=>{if(!T3.dragging)return;T3.az=saz-(x-sx)*0.008;T3.pol=Math.min(1.45,Math.max(0.25,spol-(y-sy)*0.008));T3.lastInteract=performance.now()};
  const end=()=>{T3.dragging=false};
  el.addEventListener('pointerdown',e=>{try{el.setPointerCapture(e.pointerId)}catch(err){}start(e.clientX,e.clientY)});
  el.addEventListener('pointermove',e=>move(e.clientX,e.clientY));
  el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
  el.addEventListener('wheel',e=>{e.preventDefault();T3.dist=Math.min(1400,Math.max(260,T3.dist+e.deltaY*0.6));T3.lastInteract=performance.now()},{passive:false});
}
function terrainRenderLoop(){
  if(!T3||T3.paused)return;
  const idle=performance.now()-T3.lastInteract>1500;
  if(idle&&!T3.dragging&&!prefersReducedMotion())T3.az+=0.0022;
  setCameraFromOrbit();
  T3.renderer.render(T3.scene,T3.camera);
  T3.raf=requestAnimationFrame(terrainRenderLoop);
}
function initTerrain3D(){
  const el=query('#map3d'),w=el.clientWidth||600,h=el.clientHeight||420;
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(css('--soft')||'#dce5d8');
  const camera=new THREE.PerspectiveCamera(42,w/h,1,4000);
  const renderer=new THREE.WebGLRenderer({antialias:true});
  renderer.setSize(w,h);renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
  el.innerHTML='';el.appendChild(renderer.domElement);
  scene.add(new THREE.AmbientLight(0xffffff,0.7));
  const sun=new THREE.DirectionalLight(0xffffff,0.85);sun.position.set(300,500,200);scene.add(sun);
  const mesh=new THREE.Mesh(buildTerrainGeometry(),new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.9}));
  mesh.rotation.x=-Math.PI/2;scene.add(mesh);
  const boundary=new THREE.Group();scene.add(boundary);
  T3={scene,camera,renderer,mesh,boundary,el,az:0.9,pol:1.0,dist:620,dragging:false,lastInteract:0,paused:false,raf:null};
  updateBoundary3D();T3dirty=false;
  bindOrbit(el);
  terrainRenderLoop();
  window.addEventListener('resize',resizeTerrain3D);
}
function setMapView3D(show){
  query('#mapsvg').style.display=show?'none':'block';
  query('#map3dWrap').hidden=!show;
  query('#m3dToggle').textContent=show?'View in 2D':'View in 3D';
  if(show){
    if(!T3)initTerrain3D();
    else{T3.paused=false;if(T3dirty)rebuildTerrain3D();resizeTerrain3D();terrainRenderLoop()}
  }else if(T3){T3.paused=true}
}
query('#m3dToggle').onclick=()=>setMapView3D(query('#map3dWrap').hidden);

/* ---------- 3 pest ---------- */
const LEAF='M12 62C60 6 150 4 192 62C150 120 60 118 12 62Z',BGL='#C9C2A8';
function scatter(n,seed,xa=30,xb=180,ya=26,yb=98){const r=mulberry(seed),o=[];for(let i=0;i<n;i++)o.push([xa+r()*(xb-xa),ya+r()*(yb-ya),r()]);return o}
function leaf(k){
  let d='';
  if(k==='fall'){scatter(9,11).forEach(p=>d+=`<ellipse cx="${p[0]}" cy="${p[1]}" rx="${3+p[2]*8}" ry="${2+p[2]*5}" fill="${BGL}" transform="rotate(${p[2]*120} ${p[0]} ${p[1]})"/>`);scatter(18,4,60,160,50,78).forEach(p=>d+=`<circle cx="${p[0]}" cy="${p[1]}" r="1.6" fill="#7A5A2E"/>`)}
  if(k==='streak'){for(let i=0;i<16;i++){const y=26+i*4.8;d+=`<path d="M${22+(i%3)*10} ${y}H${180-(i%4)*12}" stroke="#E8E58A" stroke-width="1.8" opacity=".9" stroke-dasharray="${10+i%5*4} 3"/>`}}
  if(k==='blight'){scatter(6,7).forEach(p=>{const r=5+p[2]*5;d+=`<circle cx="${p[0]}" cy="${p[1]}" r="${r+5}" fill="#C9BB4A" opacity=".55"/><circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="#7B4A22"/><circle cx="${p[0]}" cy="${p[1]}" r="${r*.62}" fill="none" stroke="#3A2312" stroke-width="1.4"/><circle cx="${p[0]}" cy="${p[1]}" r="${r*.25}" fill="#3A2312"/>`})}
  if(k==='cmd'){scatter(10,21).forEach(p=>d+=`<ellipse cx="${p[0]}" cy="${p[1]}" rx="${10+p[2]*14}" ry="${7+p[2]*9}" fill="#DCE27A" opacity=".85" transform="rotate(${p[2]*160} ${p[0]} ${p[1]})"/>`)}
  if(k==='spot'){scatter(26,9).forEach(p=>d+=`<circle cx="${p[0]}" cy="${p[1]}" r="6.5" fill="#D3C64A" opacity=".6"/><circle cx="${p[0]}" cy="${p[1]}" r="${2.2+p[2]*2}" fill="#3B2A20"/>`)}
  return `<svg viewBox="0 0 204 124" role="img" aria-label="Illustration of a leaf showing symptoms"><defs><clipPath id="cp"><path d="${LEAF}"/></clipPath></defs><rect width="204" height="124" fill="${BGL}"/><path d="${LEAF}" fill="#5E9B4A"/><g clip-path="url(#cp)">${d}</g><path d="M12 62H192" stroke="#3F7A35" stroke-width="2" fill="none"/></svg>`;
}
const DX={
  fall:{n:'Fall armyworm damage',sci:'Spodoptera frugiperda',crop:'Maize',type:'Insect pest',sev:'Moderate to high',seen:['Ragged holes and windowed patches on leaves','Sawdust-like droppings (frass) in the whorl'],tx:['Scout 50 plants in a W pattern and note how many show fresh damage.','Crush egg masses and small larvae by hand in the early morning.','Put dry ash or fine sand into the whorl of young plants.','If damage is widespread at the whorl stage, ask your extension officer about registered products, including biological options. Apply into the whorl in the late afternoon and follow the label.','Avoid staggered plantings next to older infested maize.']},
  streak:{n:'Maize streak virus',sci:'Spread by leafhoppers',crop:'Maize',type:'Virus',sev:'Moderate',seen:['Pale yellow streaks running along the veins','Streaks broken into dashes on young leaves'],tx:['There is no cure. Pull out badly affected plants early and bury or burn them.','Control weeds and grasses that host leafhoppers.','Plant early and keep planting dates close together across the farm.','Choose streak-tolerant varieties next season.']},
  blight:{n:'Early blight',sci:'Alternaria solani',crop:'Tomato',type:'Fungal disease',sev:'Moderate',seen:['Dark spots with target-like rings','Yellow halos around older lesions'],tx:['Remove and destroy the lowest infected leaves.','Mulch around plants and water at the base, not over the leaves.','Stake plants and widen spacing for airflow.','If it keeps spreading, ask your extension officer about a registered fungicide and follow the label.','Rotate away from tomato and potato for 2 to 3 seasons.']},
  cmd:{n:'Cassava mosaic disease',sci:'Spread by whiteflies and infected cuttings',crop:'Cassava',type:'Virus',sev:'Moderate to high',seen:['Patchy yellow and green mosaic on leaves'],tx:['Take cuttings only from healthy-looking plants.','Pull out infected plants early, especially in young fields.','Plant resistant or tolerant varieties.','Avoid moving cuttings from infected fields to clean ones.']},
  spot:{n:'Groundnut leaf spot',sci:'Cercospora species',crop:'Groundnut',type:'Fungal disease',sev:'Moderate',seen:['Many small dark spots with yellow halos'],tx:['Rotate groundnut with cereals.','Remove or bury crop residue after harvest.','Avoid very dense planting.','If it is severe before pod fill, ask your extension officer about a registered fungicide.','Harvest on time to limit losses.']}
};
const SAMPLES=[['fall','Maize leaf'],['streak','Maize leaf, yellow streaks'],['blight','Tomato leaf'],['cmd','Cassava leaf'],['spot','Groundnut leaf']];
query('#samples').innerHTML=SAMPLES.map(s=>`<button class="sample" data-k="${s[0]}" aria-pressed="false">${leaf(s[0])}<span>${s[1]}</span></button>`).join('');
const STEPS=[['Pixtral-12B','Reading the image: lesion colour, shape and spread'],['Ministral-3B','Matching symptoms to the crop knowledge base'],['Offline guide','Preparing treatment steps']];
let runId=0;
function runDx(k,view,seed){
  const id=++runId;query('#leafview').innerHTML=view;queryAll('.sample').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===k&&view.startsWith('<svg')?'true':'false'));
  query('#presult').innerHTML='<h2>2. Diagnosis</h2><p class="muted">Analysing…</p>';
  const ol=query('#psteps');ol.innerHTML=STEPS.map(s=>`<li><span><b>${s[0]}</b><br>${s[1]}</span></li>`).join('');
  const li=queryAll('li',ol);let i=0;
  (function tick(){if(id!==runId)return;if(i>0)li[i-1].className='done';if(i===3){showDx(k,seed);return}li[i].className='active';i++;setTimeout(tick,650)})();
}
function showDx(k,seed){
  const d=DX[k],r=mulberry(hash(seed)),top=.78+r()*.17,rest=1-top,others=Object.keys(DX).filter(x=>x!==k).sort((a,b)=>(DX[a].crop===d.crop?-1:0)-(DX[b].crop===d.crop?-1:0)||hash(a+seed)-hash(b+seed)).slice(0,2);
  const c2=rest*(.55+r()*.2),c3=(rest-c2)*(.5+r()*.3),off=state.packs.ministral;
  const bar=(n,v,alt)=>`<div class="bar${alt?' alt':''}"><span class="l">${n}</span><div class="tr"><i style="width:${(v*100).toFixed(0)}%"></i></div><b>${(v*100).toFixed(0)}%</b></div>`;
  query('#presult').innerHTML=`<h2>2. Diagnosis</h2><span class="pill ${top>.85?'ok':'warn'}"><i></i>${top>.85?'High':'Medium'} confidence</span>
  <h3 style="margin-top:12px;font-size:22px">${d.n}</h3><p class="muted small">${d.crop} · ${d.type} · ${d.sci}</p>
  ${bar(d.n,top)}${bar(DX[others[0]].n,c2,1)}${bar(DX[others[1]].n,c3,1)}
  <h3 style="margin-top:14px">What the model noticed</h3><ul style="margin:4px 0;padding-left:20px">${d.seen.map(x=>`<li>${x}</li>`).join('')}</ul>
  <p class="small"><b>Severity:</b> ${d.sev}</p><h3>Suggested steps</h3><ol class="tx">${d.tx.map(x=>`<li>${x}</li>`).join('')}</ol>
  <p class="small muted">Treatment steps from ${off?'the on-device Ministral-3B pack':'the built-in guide (save Ministral-3B offline in Security and models to use the on-device pack)'}. Always confirm with an extension officer before spraying.</p>`;
}
query('#samples').addEventListener('click',e=>{const b=e.target.closest('.sample');if(b)runDx(b.dataset.k,leaf(b.dataset.k),b.dataset.k)});
async function shrink(file,max=1024){let bmp;try{bmp=await createImageBitmap(file)}catch(e){throw new Error('This image format cannot be read by your browser. Use a JPEG or PNG photo.')}const s=Math.min(1,max/Math.max(bmp.width,bmp.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(bmp.width*s));c.height=Math.max(1,Math.round(bmp.height*s));c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.85)}
function showLive(o,tgt='#presult'){
  const m=o.models||{},as=o.assessment||{};
  if(o.not_plant){query(tgt).innerHTML=`<h2>2. Diagnosis</h2><h3>No clear plant problem found</h3><p>The model could not identify a plant issue in this photo${as.image_quality==='poor'?' (image quality looks poor)':''}. Take a close, well-lit photo of one affected leaf against a plain background and try again.</p>`;return}
  const c=as.candidates||[],top=c[0]||{confidence:0,name:'Unknown'},a=o.advice||{},bar=(n,v,alt)=>`<div class="bar${alt?' alt':''}"><span class="l">${esc(n)}</span><div class="tr"><i style="width:${Math.round(v*100)}%"></i></div><b>${Math.round(v*100)}%</b></div>`;
  query(tgt).innerHTML=`<h2>2. Diagnosis</h2><span class="pill ${top.confidence>=.8?'ok':'warn'}"><i></i>${top.confidence>=.8?'Higher':'Lower'} model confidence</span>
  <h3 style="margin-top:12px;font-size:22px">${esc(top.name)}</h3><p class="muted small">${esc([as.crop,top.type].filter(Boolean).join(' · '))}${as.image_quality==='poor'?' · photo quality is poor':''}</p>
  ${c.map((x,i)=>bar(x.name,x.confidence,i)).join('')}
  <p class="small muted">Confidence is the model's own estimate, not a measured accuracy.</p>
  ${as.observations&&as.observations.length?`<h3 style="margin-top:14px">What the model noticed</h3><ul style="margin:4px 0;padding-left:20px">${as.observations.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}
  ${a.summary?`<p>${esc(a.summary)}</p>`:''}${a.severity&&a.severity!=='unknown'?`<p class="small"><b>Severity:</b> ${esc(a.severity)}</p>`:''}
  ${a.steps&&a.steps.length?`<h3>Suggested steps</h3><ol class="tx">${a.steps.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:''}
  ${a.when_to_get_help?`<p><b>Get help if:</b> ${esc(a.when_to_get_help)}</p>`:''}
  <p class="small muted">AI estimate from a photo (${esc(m.vision)} for the image, ${esc(m.text)} for advice). It can be wrong. Confirm with an extension officer before spraying.${lang==='bem'||lang==='ny'?' Advice in Bemba or Nyanja is machine-written and may contain errors.':''}</p>`;
}
async function liveDx(f){
  const id=++runId,url=URL.createObjectURL(f);
  query('#leafview').innerHTML=`<img src="${url}" alt="Your uploaded leaf photo">`;queryAll('.sample').forEach(b=>b.setAttribute('aria-pressed','false'));
  query('#presult').innerHTML='<h2>2. Diagnosis</h2><p class="muted">Analysing…</p>';
  const ol=query('#psteps');ol.innerHTML=STEPS.map(s=>`<li><span><b>${s[0]}</b><br>${s[1]}</span></li>`).join('');const li=queryAll('li',ol);li[0].className='active';
  const t=setTimeout(()=>{if(id===runId){li[0].className='done';li[1].className='active'}},3500);
  try{
    const image=await shrink(f),out=await api('/api/diagnose',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image,lang})});
    clearTimeout(t);if(id!==runId)return;li.forEach(x=>x.className='done');setUsage(out.usage);showLive(out);
  }catch(err){
    clearTimeout(t);if(id!==runId)return;li.forEach(x=>x.className='');
    query('#presult').innerHTML=`<h2>2. Diagnosis</h2><p><b>Could not analyse this photo.</b> ${esc(err.message)}</p><p class="muted small">Check your connection and try again. The sample leaves still work without a connection.</p>`;
  }
}
query('#upl').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;
  if(API.ai){e.target.value='';if(!API.user){openAuth('Sign in to analyse your own photos with the AI models. The sample leaves work without an account.');return}return liveDx(f)}
  const url=URL.createObjectURL(f),keys=Object.keys(DX),k=keys[(f.size+f.name.length)%keys.length];runDx(k,`<img src="${url}" alt="Your uploaded leaf photo">`,f.name+f.size)});
query('#wxLoc').onclick=()=>{if(!navigator.geolocation){toast('Location is not available in this browser.');return}
  const b=query('#wxLoc'),lab=b.innerHTML,done=()=>{b.disabled=false;b.removeAttribute('aria-busy');b.innerHTML=lab};
  b.disabled=true;b.setAttribute('aria-busy','true');b.innerHTML='<span class="spin" aria-hidden="true"></span>Locating…';
  navigator.geolocation.getCurrentPosition(async p=>{API.loc={lat:+p.coords.latitude.toFixed(2),lon:+p.coords.longitude.toFixed(2),name:'your location'};b.innerHTML='<span class="spin" aria-hidden="true"></span>Loading forecast…';await loadWeather();done();toast(API.wx?'Forecast updated for your location':'Could not load the forecast. Try again shortly.')},()=>{done();toast('Location permission was not granted. Showing Lusaka.')},{timeout:10000})};

/* ---------- 4 plan ---------- */
const CROPS={maize:{n:'Maize',kc0:.35,kc1:1.15,ymax:8,p:.55,tgt:[3,8,5,.5]},soy:{n:'Soybean',kc0:.4,kc1:1.1,ymax:3.2,p:.5,tgt:[1.5,3.5,2.5,.1]},gnut:{n:'Groundnut',kc0:.4,kc1:1.05,ymax:2.8,p:.5,tgt:[1,3,2,.1]},tom:{n:'Tomato',kc0:.6,kc1:1.15,ymax:45,p:.4,tgt:[15,50,30,1]}};
query('#pCrop').innerHTML=Object.entries(CROPS).map(([k,c])=>`<option value="${k}">${c.n}</option>`).join('');
const PROD={D:{n:'D compound (10-20-10)',N:.1,P:.2,K:.1},U:{n:'Urea (46-0-0)',N:.46,P:0,K:0},CAN:{n:'CAN (26-0-0)',N:.26,P:0,K:0},SSP:{n:'Single super phosphate (0-20-0)',N:0,P:.2,K:0},MOP:{n:'Muriate of potash (0-0-60)',N:0,P:0,K:.6},GYP:{n:'Gypsum',N:0,P:0,K:0}};
const SCHED={maize:[['Basal','At planting or within 2 weeks','D',200],['First top-dress','Week 4 after emergence','U',100],['Second top-dress','Week 7, knee-high to tasseling','U',100]],
 soy:[['Basal','At planting','SSP',150],['Basal','At planting','MOP',50]],
 gnut:[['Basal','At planting','SSP',150],['Flowering','Weeks 4 to 5, first flowers','GYP',200]],
 tom:[['Basal','At transplanting','D',350],['First top-dress','Week 3 after transplanting','CAN',100],['Second top-dress','Week 6','CAN',100],['Fruiting','Week 7','MOP',75]]};
function simulate(irr,P){
  const rng=mulberry(P.seed),pr={normal:[.35,9],dry:[.12,6],wet:[.55,13]}[P.wx],rain=[];
  for(let d=0;d<30;d++)rain.push(rng()<pr[0]?Math.round(-pr[1]*Math.log(1-rng())*10)/10:0);
  const F=x=>1/(1+Math.exp(-(x-15)/5)),den=F(30)-F(0),TAW=P.taw,c=P.crop;
  let sw=P.sw0*TAW/100,cum=0,out={rain,irr:[],sw:[],idx:[],events:[],gross:0};
  for(let d=0;d<30;d++){
    let ir=0;
    if(irr&&sw<(1-c.p)*TAW&&rain[d]<10){ir=25;sw=Math.min(TAW,sw+25*P.eff);out.gross+=25;out.events.push([d+1,25])}
    const eff=rain[d]<5?rain[d]*.5:rain[d]*.85;sw=Math.min(TAW,sw+eff);
    sw=Math.max(0,sw-P.et*(c.kc0+(c.kc1-c.kc0)*d/29));
    const ks=Math.min(1,sw/((1-c.p)*TAW));cum+=(F(d+1)-F(d))/den*ks;
    out.irr.push(ir);out.sw.push(Math.round(sw/TAW*100));out.idx.push(+(cum*100).toFixed(1));
  }
  out.rel=cum;return out;
}
const charts={};
function updatePlan(){
  const key=query('#pCrop').value,c=CROPS[key],t=query('#nTgt');
  if(t.dataset.crop!==key){t.dataset.crop=key;t.min=c.tgt[0];t.max=c.tgt[1];t.step=c.tgt[3];t.value=c.tgt[2]}
  const P={crop:c,taw:+query('#pSoil').value,wx:query('#pWx').value,eff:+query('#pEff').value,area:+query('#pArea').value,sw0:+query('#pSw').value,et:+query('#pEt').value,seed:1234+hash(key)%50};
  query('#pAreav').textContent=P.area+' ha';query('#pSwv').textContent=P.sw0+'% full';query('#pEtv').textContent=P.et+' mm/day';query('#nTgtv').textContent=(+t.value).toFixed(c.tgt[3]<1?1:0)+' t/ha';
  const a=simulate(false,P),b=simulate(true,P),ya=c.ymax*a.rel,yb=c.ymax*b.rel,m3=b.gross*P.area*10;
  query('#pStats').innerHTML=`<div><dd>${ya.toFixed(1)}<small>t/ha</small></dd><dt>Yield outlook, rain only</dt></div><div><dd>${yb.toFixed(1)}<small>t/ha</small></dd><dt>Yield outlook, planned irrigation</dt></div><div><dd>${b.events.length}<small>events</small></dd><dt>Irrigations in 30 days</dt></div><div><dd>${Math.round(m3).toLocaleString()}<small>m³</small></dd><dt>Water needed for ${P.area} ha</dt></div>`;
  query('#pEvNote').textContent=b.events.length?`Irrigate when soil moisture drops to the stress point. Each event applies 25 mm gross. Total: ${b.gross} mm.`:'Rain alone keeps this crop out of water stress in this scenario. No irrigation is needed.';
  query('#pEv').innerHTML=b.events.map(e=>`<span class="chip ev">Day ${e[0]}: ${e[1]} mm</span>`).join('');
  const lab=Array.from({length:30},(_,i)=>i+1),F=x=>1/(1+Math.exp(-(x-15)/5)),pot=lab.map(d=>+((F(d)-F(0))/(F(30)-F(0))*100).toFixed(1));
  if(typeof Chart==='undefined'){queryAll('.chartbox').forEach(x=>x.innerHTML='<p class="muted">Charts need the Chart.js library, which did not load. Check your connection.</p>');}
  else{
    Chart.defaults.font.family=css('--fm')||'monospace';Chart.defaults.font.size=11;Chart.defaults.color=css('--muted');
    Chart.defaults.plugins.legend.labels.usePointStyle=true;Chart.defaults.plugins.legend.labels.pointStyle='line';Chart.defaults.plugins.legend.labels.font={family:css('--fb'),size:12};Chart.defaults.plugins.legend.labels.color=css('--ink2');
    const grid={color:css('--line')},tk={maxRotation:0,autoSkipPadding:12};
    charts.a&&charts.a.destroy();charts.b&&charts.b.destroy();
    charts.a=new Chart(query('#ch1'),{type:'line',data:{labels:lab,datasets:[
      {label:'Potential',data:pot,borderColor:css('--muted'),borderDash:[4,4],pointRadius:0,borderWidth:1.5},
      {label:'Rain only',data:a.idx,borderColor:css('--ink2'),pointRadius:0,borderWidth:2},
      {label:'Planned irrigation',data:b.idx,borderColor:css('--green'),pointRadius:0,borderWidth:2.5}]},
      options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'index',intersect:false},scales:{x:{title:{display:true,text:'Day'},grid:{display:false},ticks:tk},y:{min:0,max:100,title:{display:true,text:'% of potential growth'},grid,border:{display:false}}},plugins:{legend:{position:'bottom',align:'start'}}}});
    charts.b=new Chart(query('#ch2'),{data:{labels:lab,datasets:[
      {type:'bar',label:'Rain (mm)',data:a.rain,backgroundColor:css('--water'),borderRadius:2,pointStyle:'rect',stack:'w',yAxisID:'y'},
      {type:'bar',label:'Irrigation (mm)',data:b.irr,backgroundColor:css('--green'),borderRadius:2,pointStyle:'rect',stack:'w',yAxisID:'y'},
      {type:'line',label:'Soil moisture, rain only (%)',data:a.sw,borderColor:css('--ink2'),pointRadius:0,borderWidth:1.5,yAxisID:'y1'},
      {type:'line',label:'Soil moisture, planned (%)',data:b.sw,borderColor:css('--green'),pointRadius:0,borderWidth:1.5,borderDash:[4,3],yAxisID:'y1'}]},
      options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'index',intersect:false},scales:{x:{stacked:true,title:{display:true,text:'Day'},grid:{display:false},ticks:tk},y:{stacked:true,title:{display:true,text:'mm'},grid,border:{display:false}},y1:{position:'right',min:0,max:100,title:{display:true,text:'% full'},grid:{display:false},border:{display:false}}},plugins:{legend:{position:'bottom',align:'start'}}}});
  }
  const fert=+query('#nFert').value,f=Math.max(.5,Math.min(1.6,(+t.value/c.tgt[2])*fert));let tot={N:0,P:0,K:0,kg:0,bags:0};
  query('#nBody').innerHTML=SCHED[key].map(r=>{const p=PROD[r[2]],kg=Math.round(r[3]*f/5)*5,N=kg*p.N,Pp=kg*p.P,K=kg*p.K,bags=Math.ceil(kg*P.area/50);tot.N+=N;tot.P+=Pp;tot.K+=K;tot.kg+=kg;tot.bags+=bags;
    return `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${p.n}</td><td class="n">${kg}</td><td class="n">${N.toFixed(0)}</td><td class="n">${Pp.toFixed(0)}</td><td class="n">${K.toFixed(0)}</td><td class="n">${bags}</td></tr>`}).join('');
  query('#nFoot').innerHTML=`<tr><td colspan="3">Season total</td><td class="n">${tot.kg}</td><td class="n">${tot.N.toFixed(0)}</td><td class="n">${tot.P.toFixed(0)}</td><td class="n">${tot.K.toFixed(0)}</td><td class="n">${tot.bags}</td></tr>`;
}
['pCrop','pSoil','pWx','pEff','pArea','pSw','pEt','nFert','nTgt'].forEach(id=>query('#'+id).addEventListener('input',updatePlan));

/* ---------- 5 ask ---------- */
const LANGS=[['en','English'],['sw','Kiswahili'],['bem','Bemba'],['ny','Nyanja']];
const HI={en:'Hello. I can help with planting, pests, fertilizer and watering. Tap a suggestion or ask your own question.',sw:'Habari. Naweza kusaidia kuhusu kupanda, wadudu, mbolea na umwagiliaji. Chagua pendekezo au uliza swali lako.',ny:'Moni. Nditha kuthandiza pa kubzala, tizilombo, feteleza ndi kuthirira. Sankhani lingaliro kapena funsani funso lanu.',bem:'Mwapoleni. Ningamwafwa pa kubyala, ifipuna, fertilizer na ukusuka amenshi. Sala icipusho nelyo ipusha obe.'};
const PH={en:'Ask about planting, pests, fertilizer or watering',sw:'Uliza kuhusu kupanda, wadudu, mbolea au kumwagilia',ny:'Funsani za kubzala, tizilombo, feteleza kapena kuthirira',bem:'Ipusha pa kubyala, ifipuna, fertilizer nelyo ukusuka amenshi'};
const KB={
 plant:{kw:['plant','sow','panda','kupanda','bzal','byal','kubzal'],q:{en:'When should I plant maize?',sw:'Nipande mahindi lini?',ny:'Ndibzale chimanga liti?',bem:'Nshi nshita nafwile ukubyala ichimanga?'},a:{
  en:'Plant once the rains are established, usually after 25 to 40 mm has fallen over a few days. In central Zambia that is typically late November to mid-December. Do not plant after a single early shower.',
  sw:'Panda mahindi mvua zikishatulia, kwa kawaida baada ya mvua ya mm 25 hadi 40 kwa siku kadhaa. Katikati ya Zambia ni mwishoni mwa Novemba hadi katikati ya Desemba. Usipande baada ya manyunyu ya kwanza tu.',
  ny:'Bzalani chimanga mvula ikayamba bwino, nthawi zambiri pambuyo pa mvula ya 25 mpaka 40 mm m’masiku angapo. Pakati pa Zambia ndi kumapeto kwa Novembala mpaka pakati pa Disembala. Musabzale mvula yoyamba yokha itagwa.',
  bem:'Byalini ichimanga imfula nga yatendeka bwino, pa kwati imfula ya 25 ukufika 40 mm yaloba mu nshiku shimo. Pa pakati ka Zambia ni ku mpela ya Novemba ukufika pa pakati ka Disemba. Mwilabyala pa mfula ya kubalilapo fye.'}},
 pest:{kw:['armyworm','worm','pest','viwavi','wadudu','dudu','tizilombo','nyongolotsi','ifipuna','fipuna','holes','mabowo'],q:{en:'How do I control fall armyworm?',sw:'Nitadhibiti viwavi jeshi vipi?',ny:'Ndingalimbane bwanji ndi fall armyworm?',bem:'Ningalwisha shani fall armyworm?'},a:{
  en:'Scout two or three times a week from emergence. Look for ragged holes and droppings in the whorl. Crush egg masses by hand and put dry ash or sand in the whorl of young plants. If damage is widespread, ask your extension officer about registered products and follow the label.',
  sw:'Kagua shamba mara mbili hadi tatu kwa wiki tangu mimea ichipue. Tafuta matundu kwenye majani na kinyesi kwenye kilele cha mmea. Ponda makundi ya mayai kwa mkono na weka majivu makavu au mchanga kwenye kilele cha mimea michanga. Shambulio likiwa kubwa, muulize afisa ugani kuhusu dawa zilizosajiliwa na usome maelekezo ya lebo.',
  ny:'Yang’anani munda katatu pa sabata kuyambira pamene mbewu zatuluka. Yang’anani mabowo m’masamba ndi ndowe pamtima pa chomera. Pwanyani mazira ndi manja ndipo ikani phulusa louma kapena mchenga pamtima pa zomera zazing’ono. Ngati tizilombo tachuluka, funsani ofesala wa zaulimi za mankhwala olembetsedwa ndipo tsatirani malangizo.',
  bem:'Mwalebelenga ishamba imiku 2 nelyo 3 pa mulungu. Lekeni amabowo mu mabali na mishili mu mutima wa cimuti. Mwalepwanya amayai ku minwe. Nga ifipuna fyafula, mwipushe ba extension officer pa mafutu yakulwisha.'}},
 fert:{kw:['fertil','mbolea','feteleza','urea','compound'],q:{en:'Which fertilizer should I use?',sw:'Nitumie mbolea gani?',ny:'Ndiyike feteleza wanji?',bem:'Ni fertilizer nshi nkabika?'},a:{
  en:'For maize, apply basal fertilizer (D compound) at planting or within two weeks, then top-dress with urea at 4 to 7 weeks when the soil is moist. Use the planner for rates that match your soil fertility and yield target.',
  sw:'Kwa mahindi, weka mbolea ya kupandia (D compound) wakati wa kupanda au ndani ya wiki mbili, kisha mbolea ya kukuzia (urea) wiki ya 4 hadi 7 udongo ukiwa na unyevu. Tumia ukurasa wa mpango kupata kiasi kinachofaa udongo na lengo lako la mavuno.',
  ny:'Pa chimanga, ikani feteleza woyamba (D compound) pobzala kapena mkati mwa masabata awiri, kenako ikani urea pakadutsa masabata 4 mpaka 7 nthaka ikakhala yonyowa. Gwiritsani ntchito tsamba la ndondomeko kuti mupeze kuchuluka koyenera.',
  bem:'Pa ichimanga, mwalebika fertilizer wa ntanshi (D compound) pa kubyala nelyo mu mulungu wa 2, pa numa mwalebika urea pa mulungu wa 4 ukufika 7 nga ilya ya mushili ili no mwela. Mwabomfya ipeji ya Plan ukumona ukuti mwalebika shinga.'}},
 water:{kw:['water','irrigat','mwagil','umwagiliaji','thiril','kuthirira','suka','amenshi','madzi','maji'],q:{en:'When should I water?',sw:'Nimwagilie lini?',ny:'Ndithirire madzi liti?',bem:'Nshi nshita nkasuka amenshi?'},a:{
  en:'Water deeply but less often. The most sensitive stage for maize is tasseling and silking. Dig 10 cm down: if the soil will not hold together in a ball, it is time to irrigate.',
  sw:'Mwagilia kwa wingi lakini kwa vipindi virefu. Kipindi muhimu kwa mahindi ni wakati wa kutoa kishada na hariri. Chimba sentimita 10: udongo usipounga donge, ni wakati wa kumwagilia.',
  ny:'Thirirani madzi ambiri koma osati pafupipafupi. Nthawi yofunika kwambiri pa chimanga ndi pamene chikutulutsa maluwa. Kumbani masentimita 10: ngati dothi silipanga mtanda, thirirani.',
  bem:'Mwalesuka amenshi ayengi nomba mwilesuka cila bushiku. Inshita yayeba pa ichimanga ni ilyo cileafumya amaluba. Mwalebelenga mushili pa 10 cm: nga tawapange libumba, mwalesuka amenshi.'}}
};
let lang=store.get('lang','en');
function renderAsk(){
  query('#langs').innerHTML=LANGS.map(l=>`<button data-l="${l[0]}" aria-pressed="${l[0]===lang}">${l[1]}</button>`).join('');
  query('#askChips').innerHTML=Object.keys(KB).map(k=>`<button class="chip" data-t="${k}">${KB[k].q[lang]}</button>`).join('');
  query('#askIn').placeholder=PH[lang];
  query('#mic').disabled=!(lang==='en'||lang==='sw');query('#mic').title=query('#mic').disabled?'Voice input is not available for this language in most browsers. Type your question.':'';
  query('#langNote').textContent=(lang==='bem'||lang==='ny')?'Bemba and Nyanja text is a first draft. Please have a native speaker or extension officer review it before using it in the field.':(lang==='sw'?'Swahili text should be checked by a local speaker for regional wording.':'');
  query('#langNote').style.display=query('#langNote').textContent?'':'none';
}
function addMsg(t,who){const d=document.createElement('div');d.className='msg '+who;const s=document.createElement('span');s.textContent=t;d.appendChild(s);if(who==='bot'){const b=document.createElement('button');b.textContent='Read aloud';b.onclick=()=>speak(s.textContent,lang);d.appendChild(b)}query('#chat').appendChild(d);query('#chat').scrollTop=1e6;return s}
function answer(text){const q=text.toLowerCase();let best=null,bs=0;for(const k in KB){const s=KB[k].kw.filter(w=>q.includes(w)).length;if(s>bs){bs=s;best=k}}return best?KB[best].a[lang]:HI[lang]}
const chatHist=[];
async function ask(text,topic){
  text=text.trim();if(!text)return;addMsg(text,'me');
  if(!topic&&API.ai&&!API.user&&!ask.n){ask.n=1;toast('Sign in for live answers from the AI assistant. Showing a built-in answer.')}
  if(topic||!API.ai||!API.user){const a=topic?KB[topic].a[lang]:answer(text);setTimeout(()=>addMsg(a,'bot'),250);return}
  chatHist.push({role:'user',content:text});const s=addMsg('Thinking…','bot');
  try{const r=await api('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({lang,messages:chatHist.slice(-8)})});s.textContent=r.reply;setUsage(r.usage);chatHist.push({role:'assistant',content:r.reply})}
  catch(e){chatHist.pop();s.textContent=answer(text);toast(e.status===429?e.message:'Live assistant unavailable. Showing a built-in answer.')}
}
function speak(t,l){
  if(!('speechSynthesis' in window)){toast('Read aloud is not supported in this browser.');return}
  const code={en:'en-GB',sw:'sw-KE',ny:'ny',bem:'bem'}[l],v=speechSynthesis.getVoices().find(x=>x.lang.toLowerCase().startsWith(code.slice(0,2).toLowerCase()));
  if(!v&&(l==='ny'||l==='bem')){toast('No voice is installed for this language on your device.');return}
  const u=new SpeechSynthesisUtterance(t);u.lang=code;if(v)u.voice=v;speechSynthesis.cancel();speechSynthesis.speak(u);
}
query('#langs').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;lang=b.dataset.l;store.set('lang',lang);renderAsk();addMsg(HI[lang],'bot')});
query('#askChips').addEventListener('click',e=>{const b=e.target.closest('button');if(b)ask(b.textContent,b.dataset.t)});
query('#send').onclick=()=>{ask(query('#askIn').value);query('#askIn').value=''};
query('#askIn').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();query('#send').click()}});
query('#mic').onclick=()=>{
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){toast('Voice input is not supported in this browser. Type your question instead.');return}
  try{const r=new SR();r.lang={en:'en-GB',sw:'sw-KE'}[lang]||'en-GB';query('#mic').classList.add('on');
    r.onresult=e=>{query('#askIn').value=e.results[0][0].transcript;query('#send').click()};
    r.onerror=()=>toast('Could not hear that. Try again or type your question.');r.onend=()=>query('#mic').classList.remove('on');r.start()}catch(e){toast('Voice input could not start.');query('#mic').classList.remove('on')}
};
renderAsk();addMsg(HI[lang],'bot');

/* ---------- 6 security and models ---------- */
const PACKS=[{id:'ministral',n:'Ministral-3B',role:'Treatment advice and assistant',q:'4-bit (Q4)',gb:2.0},{id:'pixtral',n:'Pixtral-12B',role:'Leaf image analysis',q:'4-bit (Q4)',gb:7.2},{id:'kb',n:'Crop knowledge base',role:'Pests, diseases and treatments',q:'int8 embeddings',gb:.18},{id:'lang',n:'Language pack',role:'Swahili, Bemba and Nyanja phrases',q:'None',gb:.04}];
let dbMem={};
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open('mbewu',1);r.onupgradeneeded=()=>r.result.createObjectStore('packs');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
async function idbSet(k,v){try{const db=await idb();return await new Promise(res=>{const tx=db.transaction('packs','readwrite');v?tx.objectStore('packs').put(1,k):tx.objectStore('packs').delete(k);tx.oncomplete=()=>res(true);tx.onerror=()=>res(false)})}catch(e){dbMem[k]=v;return false}}
async function idbLoad(){try{const db=await idb();await new Promise(res=>{const q=db.transaction('packs').objectStore('packs').getAllKeys();q.onsuccess=()=>{q.result.forEach(k=>state.packs[k]=true);res()};q.onerror=()=>res()})}catch(e){}}
const ROLES=['Farmer','Extension officer','Cooperative admin','Analyst'],PERMS=['View fields','Edit boundaries','Run diagnostics','Approve advice','Manage models','Export data'];
let rbac=store.get('rbac',[[1,1,1,0,0,0],[1,1,1,1,0,1],[1,1,1,1,1,1],[1,0,0,0,0,1]]);
function renderSec(){
  const https=location.protocol==='https:';
  query('#secList').innerHTML=`<li><div>HTTPS connection<small>Read from your browser</small></div><span class="pill ${https?'ok':'warn'}"><i></i>${https?'Active':'Not secure here'}</span></li>
  <li><div>TLS 1.3 minimum<small>Gateway setting in a full deployment</small></div><span class="pill ok"><i></i>Target</span></li>
  <li><div>AES-256 at rest<small>Server and device storage in a full deployment</small></div><span class="pill ok"><i></i>Target</span></li>
  <li><div>Web Crypto available<small>Needed for on-device encryption</small></div><span class="pill ${window.crypto&&crypto.subtle?'ok':'bad'}"><i></i>${window.crypto&&crypto.subtle?'Yes':'No'}</span></li>
  <li><div>AI backend<small>${API.ai?esc(API.models.vision)+' and '+esc(API.models.text):'Not configured on this server'}</small></div><span class="pill ${API.ai?'ok':'warn'}"><i></i>${API.ai?'Connected':'Demo mode'}</span></li>
  <li><div>Live weather<small>Open-Meteo via this server</small></div><span class="pill ${API.wx?'ok':'warn'}"><i></i>${API.wx?'Connected':'Sample data'}</span></li>
  <li><div>IndexedDB available<small>Needed for offline packs</small></div><span class="pill ${window.indexedDB?'ok':'bad'}"><i></i>${window.indexedDB?'Yes':'No'}</span></li>`;
  query('#rbacHead').innerHTML=`<tr><th>Role</th>${PERMS.map(p=>`<th>${p}</th>`).join('')}</tr>`;
  query('#rbacBody').innerHTML=ROLES.map((r,i)=>`<tr><td>${r}</td>${PERMS.map((p,j)=>`<td><input type="checkbox" data-i="${i}" data-j="${j}" aria-label="${r}: ${p}" ${rbac[i][j]?'checked':''} ${(i===2&&j===4)?'disabled':''}></td>`).join('')}</tr>`).join('');
  renderPacks();
  query('#srvModels').textContent=API.ai?`Server models in use: ${API.models.vision} (vision) and ${API.models.text} (text). The table below tracks on-device packs.`:'The AI backend is not connected, so the diagnostic and assistant use built-in demo content.';
  query('#reg').innerHTML=PACKS.slice(0,2).map((p,i)=>`<tr><td>${p.n}</td><td>${p.role}</td><td>v${i?'0.4.2':'0.6.1'}</td><td>${p.q}</td><td><span class="pill ${state.packs[p.id]?'ok':'warn'}"><i></i>${state.packs[p.id]?'Saved on device':'Cloud only'}</span></td></tr>`).join('');
  if(navigator.storage&&navigator.storage.estimate)navigator.storage.estimate().then(e=>{query('#storeEst').textContent=`Browser storage in use: ${(e.usage/1048576).toFixed(1)} MB of about ${(e.quota/1073741824).toFixed(1)} GB available.`}).catch(()=>{});
}
function renderPacks(){
  const saved=PACKS.filter(p=>state.packs[p.id]).reduce((a,p)=>a+p.gb,0);
  query('#packs').innerHTML=PACKS.map(p=>`<div class="pack" data-id="${p.id}"><div class="row"><div><b>${p.n}</b> <span class="muted small">· ${p.role}</span><div class="small muted">${p.q} · about ${p.gb} GB</div></div><div><span class="pill ${state.packs[p.id]?'ok':'warn'}"><i></i>${state.packs[p.id]?'Saved offline':'Not saved'}</span> <button class="btn ghost sm" data-act="${state.packs[p.id]?'rm':'add'}">${state.packs[p.id]?'Remove':'Save offline'}</button></div></div><div class="prog" hidden><i></i></div></div>`).join('')+`<p class="small muted" style="margin-top:12px"><b style="color:var(--ink);font-family:var(--fm);font-weight:500">${saved.toFixed(2)} GB</b> of models marked as saved (demo)</p>`;
}
query('#packs').addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;const row=b.closest('.pack'),id=row.dataset.id;
  if(b.dataset.act==='rm'){state.packs[id]=false;await idbSet(id,false);renderPacks();toast('Removed from this device');return}
  b.disabled=true;const pr=query('.prog',row),bar=query('i',pr);pr.hidden=false;let w=0;
  const iv=setInterval(async()=>{w+=8+Math.random()*10;bar.style.width=Math.min(100,w)+'%';if(w>=100){clearInterval(iv);state.packs[id]=true;await idbSet(id,true);renderPacks();toast('Saved for offline use (demo marker)')}},140);
});
query('#rbacBody').addEventListener('change',e=>{const i=e.target.dataset.i,j=e.target.dataset.j;if(i==null)return;rbac[i][j]=e.target.checked?1:0;store.set('rbac',rbac)});
query('#aesBtn').onclick=async()=>{
  const o=query('#aesOut');
  try{const t0=performance.now(),key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']),iv=crypto.getRandomValues(new Uint8Array(12)),raw=JSON.stringify(state.fields),data=new TextEncoder().encode(raw),ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,data),pt=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,ct),ok=new TextDecoder().decode(pt)===raw;
    o.textContent=`AES-256-GCM: ${data.length} bytes of field data became ${ct.byteLength} bytes of ciphertext. Round trip ${ok?'passed':'failed'} in ${(performance.now()-t0).toFixed(1)} ms.`}
  catch(e){o.textContent='Encryption self-test is not available in this browser context.'}
};
query('#relCh').onchange=query('#wifi').onchange=()=>toast('Preference noted (demo)');


/* ---------- accounts ---------- */
let authMode='in';
function renderAcctBtn(){query('#acctBtn').textContent=API.user?`${API.user.name.split(' ')[0]} · Account`:'Sign in'}
function setAuthMode(m){
  authMode=m;query('#tabIn').setAttribute('aria-pressed',m==='in');query('#tabUp').setAttribute('aria-pressed',m==='up');
  query('#tabUp').hidden=!API.signup.open;
  query('#authTitle').textContent=m==='in'?'Sign in':'Create your account';query('#authGo').textContent=m==='in'?'Sign in':'Create account';
  query('#upOnly').hidden=m!=='up';query('#passHint').hidden=m!=='up';query('#inviteWrap').hidden=!(m==='up'&&API.signup.inviteRequired);
  query('#aPass').autocomplete=m==='in'?'current-password':'new-password';query('#authErr').textContent='';
}
function openAuth(why,mode='in'){
  query('#authWhy').textContent=why||'';query('#aLang').value=lang;setAuthMode(mode==='up'&&API.signup.open?'up':'in');
  const d=query('#authDlg');if(!d.open)d.showModal();
}
query('#tabIn').onclick=()=>setAuthMode('in');query('#tabUp').onclick=()=>setAuthMode('up');
query('#authDlg').addEventListener('close',()=>{if(!API.user)MK.resume=null});
query('#authCancel').onclick=()=>query('#authDlg').close();
query('#acctBtn').onclick=()=>API.user?go('acct'):openAuth('');
query('#acSignIn').onclick=()=>openAuth('');
query('#authGo').onclick=async()=>{
  const btn=query('#authGo');btn.disabled=true;query('#authErr').textContent='';
  try{
    const body={email:query('#aEmail').value,password:query('#aPass').value};
    if(authMode==='up')Object.assign(body,{name:query('#aName').value,lang:query('#aLang').value,farmName:query('#aFarm').value,inviteCode:query('#aInvite').value});
    const r=await api(authMode==='in'?'/api/auth/login':'/api/auth/signup',{method:'POST',headers:J,body:JSON.stringify(body)});
    const created=authMode==='up';query('#aPass').value='';query('#authDlg').close();await afterAuth(r);toast(created?'Account created':'Signed in');
  }catch(e){query('#authErr').textContent=e.message}finally{btn.disabled=false}
};
['aEmail','aPass'].forEach(id=>query('#'+id).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();query('#authGo').click()}}));

function renderUsageMeters(){
  const box=query('#meters'),us=API.usage;if(!us||!API.user){box.innerHTML='';return}
  const row=(n,x)=>`<div class="bar"><span class="l">${n}: ${x.used} of ${x.limit} used</span><div class="tr"><i style="width:${Math.min(100,x.used/x.limit*100)}%"></i></div><b>${Math.round(x.used/x.limit*100)}%</b></div>`;
  box.innerHTML=row('Image analyses',us.vision)+row('Text answers',us.text)+`<p class="small muted">Limits reset at midnight Zambia time. Role: ${esc(API.user.role.replace('_',' '))}.</p>`;
}
const KIND={photo:'Photo','drone-closeup':'Drone close-up','drone-overview':'Drone field overview','drone-video':'Drone video'};
async function loadHistory(){
  const box=query('#histList');box.innerHTML='<p class="muted small">Loading…</p>';
  try{const r=await api('/api/history');
    box.innerHTML=r.items.length?r.items.map(i=>`<div class="hist"><div><b>${esc(i.title)}</b><div class="small muted">${esc(new Date(i.createdAt).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'}))}${i.fieldName?' · '+esc(i.fieldName):''} · ${esc(KIND[i.kind]||i.kind)}</div>${i.summary?`<div class="small">${esc(i.summary)}</div>`:''}</div><button class="btn ghost sm" data-del="${i.id}">Delete</button></div>`).join(''):'<p class="muted">Nothing here yet. Analyses you run are saved here.</p>';
  }catch(e){box.innerHTML=`<p class="muted">${esc(e.message)}</p>`}
}
function renderAcct(){
  const u=API.user;query('#acctGuest').hidden=!!u;query('#acctMain').hidden=!u;
  query('#acctSub').textContent=u?u.email:'Sign in to save your fields, keep your analysis history and use the AI features.';
  if(!u)return;
  query('#acName').value=u.name;query('#acFarm').value=u.farmName;query('#acLang').value=u.lang;
  renderUsageMeters();loadHistory();
}
query('#histList').addEventListener('click',async e=>{const b=e.target.closest('[data-del]');if(!b)return;try{await api('/api/history/'+b.dataset.del,{method:'DELETE'});loadHistory()}catch(err){toast(err.message)}});
let pendingRm=null;
function commitRm(){const p=pendingRm;if(!p)return;pendingRm=null;api('/api/fields/'+p.field.id,{method:'DELETE'}).catch(err=>{state.fields.splice(Math.min(p.idx,state.fields.length),0,p.field);renderDash();toast('Could not remove '+p.field.name+': '+err.message)})}
query('#ftable').addEventListener('click',e=>{const b=e.target.closest('[data-rm]');if(!b)return;
  commitRm();const idx=state.fields.findIndex(f=>String(f.id)===b.dataset.rm);if(idx<0)return;
  const field=state.fields[idx];state.fields.splice(idx,1);pendingRm={field,idx};renderDash();
  toast(`${field.name} removed`,{action:'Undo',ms:6000,onAction:()=>{if(pendingRm&&pendingRm.field===field){pendingRm=null;state.fields.splice(Math.min(idx,state.fields.length),0,field);renderDash();toast(`${field.name} restored`)}},onTimeout:commitRm})});
addEventListener('pagehide',()=>{if(pendingRm){fetch('/api/fields/'+pendingRm.field.id,{method:'DELETE',keepalive:true,credentials:'same-origin',headers:{'X-Requested-With':'mbewu'}});pendingRm=null}});
query('#acSave').onclick=async()=>{try{const r=await api('/api/account',{method:'PATCH',headers:J,body:JSON.stringify({name:query('#acName').value,farmName:query('#acFarm').value,lang:query('#acLang').value})});await afterAuth(r);toast('Profile saved')}catch(e){toast(e.message)}};
query('#acPw').onclick=async()=>{query('#acPwErr').textContent='';try{await api('/api/account/password',{method:'POST',headers:J,body:JSON.stringify({current:query('#acCur').value,next:query('#acNew').value})});query('#acCur').value=query('#acNew').value='';toast('Password changed. Other devices were signed out.')}catch(e){query('#acPwErr').textContent=e.message}};
query('#acOut').onclick=async()=>{try{await api('/api/auth/logout',{method:'POST',headers:J,body:'{}'})}catch(e){}setUser(null);go('dash');toast('Signed out')};
query('#acDel').onclick=async()=>{
  query('#acDelErr').textContent='';if(!query('#acDelOk').checked){query('#acDelErr').textContent='Tick the box to confirm.';return}
  try{await api('/api/account',{method:'DELETE',headers:J,body:JSON.stringify({password:query('#acDelPw').value})});query('#acDelPw').value='';query('#acDelOk').checked=false;setUser(null);go('dash');toast('Your account and data were deleted')}catch(e){query('#acDelErr').textContent=e.message}
};

/* ---------- drone imagery ---------- */
const D={mode:'overview',busy:false};let onbReview=false;
const SEV=['None','Mild','Moderate','Severe'];
const HELP={overview:'A photo from above that shows part or all of a field. It is cut into zones and each zone is checked.',video:'One pass over the field. A few still frames are picked evenly through the video and checked. The video itself is not uploaded.',closeup:'A photo taken by a drone within a few metres of the crop, or any close photo of a leaf. It is checked like a photo in Pest and disease.'};
function renderDrone(){
  const gate=query('#droneGate'),u=API.user;gate.innerHTML='';
  if(!API.ai)gate.innerHTML+='<div class="panel"><h2>AI analysis is not switched on</h2><p>Drone analysis needs the server to be set up with an AI key. You can still read the flight checklist below.</p></div>';
  if(!u)gate.innerHTML+='<div class="panel"><h2>Sign in to analyse drone imagery</h2><p>Drone analysis uses your daily AI allowance and saves results to your account.</p><button class="btn" id="dGateBtn">Sign in or create an account</button></div>';
  const gb=query('#dGateBtn');if(gb)gb.onclick=()=>openAuth('Sign in to analyse drone photos and video.');
  const showOnb=!u||onbReview||!u.droneOnboarded;
  query('#droneOnb').hidden=!showOnb;query('#onbAct').hidden=!u;
  const done=!!(u&&u.droneOnboarded);queryAll('.onbchk').forEach(c=>c.checked=done);
  query('#onbDone').disabled=!done;query('#onbDone').textContent=done?'Back to drone analysis':'Start using drone imagery';
  query('#droneMain').hidden=!(u&&done&&!onbReview&&API.ai);
  if(!query('#droneMain').hidden)prepDrone();
}
queryAll('.onbchk').forEach(c=>c.onchange=()=>{query('#onbDone').disabled=!queryAll('.onbchk').every(x=>x.checked)});
query('#onbDone').onclick=async()=>{
  try{if(!API.user.droneOnboarded){const r=await api('/api/account',{method:'PATCH',headers:J,body:JSON.stringify({droneOnboarded:true})});API.user=r.user;toast('You are ready to analyse drone imagery')}onbReview=false;renderDrone()}catch(e){toast(e.message)}
};
query('#dOnbOpen').onclick=()=>{onbReview=true;renderDrone();window.scrollTo(0,0)};
function prepDrone(){
  query('#dField').innerHTML='<option value="">None</option>'+state.fields.filter(f=>f.id).map(f=>`<option value="${f.id}">${esc(f.name)}</option>`).join('');
  setMode(D.mode);
}
function setMode(m){
  D.mode=m;queryAll('#dMode button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));
  query('#dFile').accept=m==='video'?'video/*':'image/*';query('#dFile').value='';
  query('#dGridWrap').hidden=m!=='overview';query('#dFramesWrap').hidden=m!=='video';query('#dAltWrap').hidden=m==='closeup';
  query('#dModeHelp').textContent=HELP[m];updateCost();
}
query('#dMode').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setMode(b.dataset.m)});
['dGrid','dFrames'].forEach(id=>query('#'+id).addEventListener('change',updateCost));
function costNow(){const g=+query('#dGrid').value,f=+query('#dFrames').value;return D.mode==='overview'?{v:g*g,t:1}:D.mode==='video'?{v:f,t:1}:{v:1,t:1}}
function updateCost(){
  const c=costNow(),us=API.usage;let msg=`This run uses ${c.v} image ${c.v>1?'analyses':'analysis'} and ${c.t} text summary.`,low=false;
  if(us){const lv=us.vision.limit-us.vision.used,lt=us.text.limit-us.text.used;msg+=` Left today: ${lv} image, ${lt} text.`;low=lv<c.v||lt<c.t;if(low)msg+=' That is not enough for this run. Try a smaller grid or come back tomorrow.'}
  query('#dCost').textContent=msg;query('#dRun').disabled=D.busy||low;
}
async function pool(n,items,fn){let i=0;await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{while(i<items.length){const k=i++;await fn(items[k],k)}}))}
/* ---------- EXIF GPS extraction (client-side only; coordinates never reach the server) ---------- */
function readIFD(view,tiffStart,ifdOffset,little){
  const g16=o=>view.getUint16(o,little),g32=o=>view.getUint32(o,little);
  const count=g16(ifdOffset),out={},sizeOf={1:1,2:1,3:2,4:4,5:8,7:1,9:4,10:8};
  for(let i=0;i<count;i++){
    const entry=ifdOffset+2+i*12,tag=g16(entry),type=g16(entry+2),num=g32(entry+4),valField=entry+8;
    const total=(sizeOf[type]||1)*num,dataOffset=total<=4?valField:tiffStart+g32(valField);
    try{
      if(type===2){let s='';for(let k=0;k<num-1;k++)s+=String.fromCharCode(view.getUint8(dataOffset+k));out[tag]=s}
      else if(type===5){const vals=[];for(let k=0;k<num;k++){const n=g32(dataOffset+k*8),d=g32(dataOffset+k*8+4);vals.push(d?n/d:0)}out[tag]=num===1?vals[0]:vals}
      else if(type===3)out[tag]=g16(dataOffset);
      else if(type===4)out[tag]=g32(dataOffset);
    }catch(e){/* malformed tag, skip it */}
  }
  return out;
}
function parseTIFFForGPS(view,tiffStart){
  const little=view.getUint16(tiffStart)===0x4949;
  const ifd0=readIFD(view,tiffStart,tiffStart+view.getUint32(tiffStart+4,little),little);
  const gpsOffset=ifd0[0x8825];if(gpsOffset==null)return null;
  const gps=readIFD(view,tiffStart,tiffStart+gpsOffset,little);
  const latRef=gps[1],lat=gps[2],lonRef=gps[3],lon=gps[4];
  if(!Array.isArray(lat)||!Array.isArray(lon))return null;
  const toDeg=a=>a[0]+a[1]/60+a[2]/3600;
  let latitude=toDeg(lat),longitude=toDeg(lon);
  if(latRef==='S')latitude=-latitude;if(lonRef==='W')longitude=-longitude;
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||(latitude===0&&longitude===0))return null;
  return{lat:latitude,lon:longitude,heading:typeof gps[17]==='number'?gps[17]:null};
}
function readExifGPS(buf){
  try{
    const view=new DataView(buf);
    if(view.getUint16(0)!==0xFFD8)return null; // not a JPEG
    let offset=2;
    while(offset+4<=view.byteLength){
      if(view.getUint8(offset)!==0xFF)break;
      const marker=view.getUint8(offset+1);
      if(marker===0xD8||marker===0xD9||(marker>=0xD0&&marker<=0xD7)){offset+=2;continue}
      if(marker===0xDA)break; // start of scan: image data follows, EXIF is always before this
      const size=view.getUint16(offset+2);
      if(marker===0xE1){
        const start=offset+4;
        if(view.getUint32(start)===0x45786966&&view.getUint16(start+4)===0x0000)return parseTIFFForGPS(view,start+6);
      }
      offset+=2+size;
    }
  }catch(e){/* truncated or malformed file; treat as no GPS data */}
  return null;
}
async function extractGPS(file){
  try{return readExifGPS(await file.slice(0,262144).arrayBuffer())}catch(e){return null}
}

/* ---------- drone condition colours ---------- */
const CONDITION_COLOR={
  'healthy':'#2E6B46','patchy yellowing':'#D9A21F','wilting or water stress':'#2C6E91',
  'possible pest or disease pattern':'#B3261E','lodging or storm damage':'#7B3F9E',
  'bare patches':'#8A5A2E','weed pressure':'#6B7A1E','unclear':'#707070',
};
const conditionColor=c=>CONDITION_COLOR[c]||CONDITION_COLOR.unclear;
const hexToRgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
// Hue identifies the condition; opacity/strength reflects severity, so "what" and "how bad" both read at a glance.
function conditionCellStyle(z){
  const[r,g,b]=hexToRgb(conditionColor(z.condition)),strength=z.condition==='healthy'?.28:.35+z.severity*.21;
  return`background:rgba(${r},${g},${b},${strength})`;
}
function cropFootprintM(altM){const fovHalf=35*Math.PI/180;return 2*altM*Math.tan(fovHalf)} // ~70 deg horizontal FOV, a typical consumer drone camera
function zoneLatLon(base,offXm,offYm){ // offX east(+)/west(-) m, offY north(+)/south(-) m, from photo centre
  const heading=(base.heading||0)*Math.PI/180,cos=Math.cos(heading),sin=Math.sin(heading);
  const east=offXm*cos+offYm*sin,north=-offXm*sin+offYm*cos;
  const dLat=north/111320,dLon=east/(111320*Math.cos(base.lat*Math.PI/180));
  return{lat:base.lat+dLat,lon:base.lon+dLon};
}
function cropToJpeg(bmp,sx,sy,sw,sh,max=768,q=.82){const s=Math.min(1,max/Math.max(sw,sh)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(sw*s));c.height=Math.max(1,Math.round(sh*s));c.getContext('2d').drawImage(bmp,sx,sy,sw,sh,0,0,c.width,c.height);return c.toDataURL('image/jpeg',q)}
async function grabFrames(file,count){
  const url=URL.createObjectURL(file),v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';v.src=url;
  const bad='This video format cannot be opened in your browser. Export it as MP4 (H.264) or use still photos.';
  try{
    await new Promise((res,rej)=>{const t=setTimeout(()=>rej(new Error(bad)),20000);v.onloadedmetadata=()=>{clearTimeout(t);res()};v.onerror=()=>{clearTimeout(t);rej(new Error(bad))}});
    const d=v.duration;if(!isFinite(d)||d<1)throw new Error('Could not read the length of this video.');
    const out=[];
    for(let i=0;i<count;i++){
      const t=d*(i+.5)/count;
      await new Promise((res,rej)=>{const to=setTimeout(()=>rej(new Error('Could not read a frame from this video.')),15000);v.onseeked=()=>{clearTimeout(to);res()};v.onerror=()=>{clearTimeout(to);rej(new Error('Could not read a frame from this video.'))};v.currentTime=t});
      const w=v.videoWidth,h=v.videoHeight,s=Math.min(1,768/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));c.getContext('2d').drawImage(v,0,0,c.width,c.height);
      out.push({t,image:c.toDataURL('image/jpeg',.82)});
    }
    return out;
  }finally{URL.revokeObjectURL(url)}
}
const planHtml=s=>{
  const pz=(s.priority_zones||[]).map(p=>`<li><b>${esc(p.zone)}</b> ${esc(p.what_to_check)}</li>`).join(''),pl=(s.scouting_plan||[]).map(x=>`<li>${esc(x)}</li>`).join('');
  return `${pz?`<h3>Where to look first</h3><ul style="padding-left:20px;margin:4px 0">${pz}</ul>`:''}${pl?`<h3>Scouting plan</h3><ol class="tx">${pl}</ol>`:''}<p class="small muted">${esc(s.limitations||'Aerial images can flag patterns but cannot name the cause. Confirm on the ground.')} Confirm with an extension officer before spraying.</p>`;
};
const CONDITION_LABEL={'healthy':'Healthy','patchy yellowing':'Patchy yellowing','wilting or water stress':'Wilting or water stress','possible pest or disease pattern':'Possible pest or disease','lodging or storm damage':'Lodging or storm damage','bare patches':'Bare patches','weed pressure':'Weed pressure','unclear':'Unclear'};
const conditionLegend=()=>`<div class="legend">${Object.entries(CONDITION_LABEL).map(([k,v])=>`<span><i style="background:${conditionColor(k)}"></i>${esc(v)}</span>`).join('')}<span><i style="background:#555"></i>Not analysed</span></div>`;
function gridHtml(s,preview,g,failed,stopped,geo){
  const by={};s.zones.forEach(z=>by[z.zone]=z);let cells='';
  for(let r=0;r<g;r++)for(let c=0;c<g;c++){const L=String.fromCharCode(65+c)+(r+1),z=by[L];
    cells+=z?`<button class="cell" style="${conditionCellStyle(z)}" data-z="${L}" aria-label="${L}: ${esc(z.condition)}, ${SEV[z.severity].toLowerCase()}"><b>${L}</b><span>${z.severity||''}</span></button>`:`<button class="cell na" data-z="${L}" aria-label="${L}: not analysed"><b>${L}</b><span>?</span></button>`}
  const n=s.counts.flagged;
  return `<h2>Field overview</h2><p><b>${n} of ${s.counts.total}</b> zones flagged${s.counts.unclear?`, ${s.counts.unclear} unclear or low quality`:''}.</p>${s.summary.overview?`<p>${esc(s.summary.overview)}</p>`:''}
  <div class="droneimg"><img src="${preview}" alt="Your drone photo with a ${g} by ${g} grid of zones"><div class="gridov" style="grid-template-columns:repeat(${g},1fr);grid-template-rows:repeat(${g},1fr)">${cells}</div></div>
  ${conditionLegend()}
  <p class="cellnote" id="cellNote">Select a zone to see what the AI noticed.</p>
  ${failed?`<p class="note">${failed} zone${failed>1?'s were':' was'} not analysed${stopped?' because a limit was reached':''}.</p>`:''}
  ${n?'':'<p>No zones were flagged. That does not guarantee the field is healthy. Problems that are not visible from the air can still be present.</p>'}${planHtml(s.summary)}
  ${geoSectionHtml(geo)}
  <p class="small muted">Saved to your history. Analysed by ${esc(s.models.vision)} and ${esc(s.models.text)}. AI estimate from a photo, it can be wrong.</p>`;
}
function geoSectionHtml(geo){
  if(!geo)return'<p class="note">This photo has no location data, so it cannot be placed on a map. Most phones and drones can save location with each photo; check that setting if you\'d like this.</p>';
  if(!geo.perZone)return`<div class="panel" style="margin-top:14px"><h3>Flight location</h3><div id="dGeoMap" class="dealer-map" style="height:300px"></div><p class="small muted" style="margin-top:8px">This photo is geotagged, but the flight height was not set, so only the capture point is shown, not individual zones.</p></div>`;
  return`<div class="panel" style="margin-top:14px"><h3>Field location</h3><div id="dGeoMap" class="dealer-map"></div><p class="small muted" style="margin-top:8px">Zone positions are estimated from the photo's GPS tag, flight height and a typical camera angle of view, so treat them as approximate, not survey-accurate.</p></div>`;
}
function renderGeoMap(geo,zones){
  const el=query('#dGeoMap');if(!el||typeof L==='undefined')return;
  const map=L.map(el,{scrollWheelZoom:false});
  L.tileLayer(API.map.tileUrl,{attribution:API.map.attribution,maxZoom:19}).addTo(map);
  el.classList.toggle('map-dark',theme?theme==='dark':prefersDark());
  if(!geo.perZone||!zones){
    map.setView([geo.base.lat,geo.base.lon],18);
    L.marker([geo.base.lat,geo.base.lon]).addTo(map).bindPopup('<b>Flight location</b>').openPopup();
    return;
  }
  const bounds=[];
  zones.forEach(z=>{
    if(!z.latLon)return;
    L.circleMarker([z.latLon.lat,z.latLon.lon],{radius:10,color:'#14291f',weight:2,fillColor:conditionColor(z.condition),fillOpacity:.9}).addTo(map)
      .bindPopup(`<b>${esc(z.zone)}</b><br>${esc(CONDITION_LABEL[z.condition]||z.condition)}${z.severity?` · severity ${z.severity}`:''}`);
    bounds.push([z.latLon.lat,z.latLon.lon]);
  });
  if(bounds.length)map.fitBounds(bounds,{padding:[30,30],maxZoom:19});else map.setView([geo.base.lat,geo.base.lon],18);
}
function bindCells(s){
  const by={};s.zones.forEach(z=>by[z.zone]=z);
  query('#dResult').querySelectorAll('.cell').forEach(b=>b.onclick=()=>{const z=by[b.dataset.z];query('#cellNote').textContent=z?`${z.zone}: ${z.condition}, ${SEV[z.severity].toLowerCase()}. ${z.note||''}${z.low_quality?' The image quality here was low, so treat this with caution.':''}`:`${b.dataset.z}: this zone could not be analysed.`});
}
async function runOverview(f,crop,alt,fieldId){
  const g=+query('#dGrid').value,prog=query('#dProg'),res=query('#dResult');
  const gps=await extractGPS(f);
  let bmp;try{bmp=await createImageBitmap(f)}catch(e){throw new Error('This image format cannot be read by your browser. Use a JPEG or PNG photo.')}
  const imgW=bmp.width,imgH=bmp.height,tw=imgW/g,th=imgH/g,jobs=[];
  for(let r=0;r<g;r++)for(let c=0;c<g;c++)jobs.push({r,c,image:cropToJpeg(bmp,Math.round(c*tw),Math.round(r*th),Math.round(tw),Math.round(th))});
  const preview=cropToJpeg(bmp,0,0,imgW,imgH,900,.8);if(bmp.close)bmp.close();
  let done=0,stop=null;const ok=[];
  await pool(3,jobs,async j=>{
    if(stop)return;
    try{const o=await api('/api/drone/tile',{method:'POST',headers:J,body:JSON.stringify({image:j.image,altitudeM:alt,crop})});setUsage(o.usage);ok.push({r:j.r,c:j.c,...o.tile})}
    catch(e){if(e.status===429||e.status===401)stop=e}
    done++;prog.textContent=`Analysed ${done} of ${jobs.length} zones…`;
  });
  if(!ok.length)throw stop||new Error('No zones could be analysed. Check your connection and try again.');
  prog.textContent='Writing your scouting summary…';
  const s=await api('/api/drone/summary',{method:'POST',headers:J,body:JSON.stringify({mode:'grid',rows:g,cols:g,items:ok,crop,altitudeM:alt,lang,fieldId})});
  setUsage(s.usage);prog.textContent='';res.hidden=false;
  let geo=null;
  if(gps){
    geo={base:gps,perZone:Number.isFinite(alt)&&alt>0};
    if(geo.perZone){
      const fw=cropFootprintM(alt),fh=fw*(imgH/imgW),mppx=fw/imgW,mppy=fh/imgH;
      s.zones.forEach(z=>{
        const m=/^([A-Z])(\d+)$/.exec(z.zone);if(!m)return;
        const c=m[1].charCodeAt(0)-65,r=+m[2]-1,cx=(c+.5)*tw,cy=(r+.5)*th;
        z.latLon=zoneLatLon(gps,(cx-imgW/2)*mppx,-(cy-imgH/2)*mppy);
      });
    }
  }
  res.innerHTML=gridHtml(s,preview,g,jobs.length-ok.length,!!stop,geo);bindCells(s);
  if(geo)renderGeoMap(geo,s.zones);
}
async function runVideo(f,crop,alt,fieldId){
  const n=+query('#dFrames').value,prog=query('#dProg'),res=query('#dResult');
  prog.textContent='Reading the video…';const frames=await grabFrames(f,n);
  let done=0,stop=null;const ok=[];
  await pool(2,frames,async fr=>{
    if(stop)return;
    try{const o=await api('/api/drone/tile',{method:'POST',headers:J,body:JSON.stringify({image:fr.image,altitudeM:alt,crop})});setUsage(o.usage);ok.push({t:fr.t,image:fr.image,...o.tile})}
    catch(e){if(e.status===429||e.status===401)stop=e}
    done++;prog.textContent=`Checked ${done} of ${frames.length} frames…`;
  });
  if(!ok.length)throw stop||new Error('No frames could be analysed. Check your connection and try again.');
  ok.sort((a,b)=>a.t-b.t);prog.textContent='Writing your scouting summary…';
  const s=await api('/api/drone/summary',{method:'POST',headers:J,body:JSON.stringify({mode:'video',items:ok.map(({image,...rest})=>rest),crop,altitudeM:alt,lang,fieldId})});
  setUsage(s.usage);prog.textContent='';
  const by={};s.zones.forEach(z=>by[z.zone]=z);
  res.hidden=false;res.innerHTML=`<h2>Video check</h2><p><b>${s.counts.flagged} of ${s.counts.total}</b> frames flagged.</p>${s.summary.overview?`<p>${esc(s.summary.overview)}</p>`:''}
  <div class="frames">${ok.map(r=>{const z=by[r.t.toFixed(1)+'s']||r;return `<figure style="border-color:${conditionColor(z.condition)}"><img src="${r.image}" alt="Video frame at ${r.t.toFixed(1)} seconds"><figcaption><b>${r.t.toFixed(1)} s</b> · ${esc(CONDITION_LABEL[z.condition]||z.condition)} · ${SEV[z.severity].toLowerCase()}<br><span class="muted small">${esc(z.note||'')}</span></figcaption></figure>`}).join('')}</div>
  ${conditionLegend()}
  ${planHtml(s.summary)}<p class="small muted">The video was not uploaded, only these frames. Video has no location data, so it cannot be shown on a map. Saved to your history. Analysed by ${esc(s.models.vision)} and ${esc(s.models.text)}.</p>`;
  if(frames.length-ok.length)res.insertAdjacentHTML('beforeend',`<p class="note">${frames.length-ok.length} frame(s) could not be analysed.</p>`);
}
query('#dRun').onclick=async()=>{
  if(D.busy)return;const f=query('#dFile').files[0];if(!f){toast('Choose a photo or video first.');return}
  const crop=query('#dCrop').value,alt=query('#dAlt').value?+query('#dAlt').value:null,fieldId=query('#dField').value?+query('#dField').value:null,res=query('#dResult'),prog=query('#dProg');
  D.busy=true;updateCost();res.hidden=true;
  try{
    if(D.mode==='closeup'){
      prog.textContent='Analysing the photo…';const[gps,image]=[await extractGPS(f),await shrink(f)];
      const o=await api('/api/diagnose',{method:'POST',headers:J,body:JSON.stringify({image,lang,cropHint:crop,source:'drone',fieldId})});
      setUsage(o.usage);prog.textContent='';res.hidden=false;showLive(o,'#dResult');
      const geo=gps?{base:gps,perZone:false}:null;
      res.insertAdjacentHTML('beforeend',geoSectionHtml(geo));
      if(geo)renderGeoMap(geo);
    }else if(D.mode==='overview')await runOverview(f,crop,alt,fieldId);
    else await runVideo(f,crop,alt,fieldId);
  }catch(e){prog.textContent='';res.hidden=false;res.innerHTML=`<h2>Could not finish the analysis</h2><p>${esc(e.message)}</p>`}
  finally{D.busy=false;updateCost()}
};

idbLoad().then(()=>{renderDash();});
go('dash');
initApi();