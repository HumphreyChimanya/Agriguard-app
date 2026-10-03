// Drives the real front end (in jsdom) against the real backend and a mocked Open-Meteo and Mistral.
// Covers sign-up, onboarding, drone overview/video/close-up, history, sign-out. Run with: npm run test:ui
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {JSDOM} from 'jsdom';
const PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const mock=http.createServer((req,res)=>{let b='';req.on('data',c=>b+=c);req.on('end',()=>{res.setHeader('Content-Type','application/json');
 if(req.url.startsWith('/v1/forecast')){const t=Array.from({length:7},(_,i)=>`2026-10-0${1+i}`);return res.end(JSON.stringify({latitude:-15.4,longitude:28.3,timezone:'Africa/Lusaka',daily:{time:t,weather_code:t.map(()=>61),temperature_2m_max:t.map(()=>31),temperature_2m_min:t.map(()=>18),precipitation_sum:t.map(()=>6.5),et0_fao_evapotranspiration:t.map(()=>4.5)},hourly:{soil_moisture_3_to_9cm:Array(24).fill(0.2)}}))}
 const j=JSON.parse(b||'{}'),sys=String(j.messages?.[0]?.content||'');let content;
 if(sys.includes('aerial (drone) photo')){const bad=Math.random()<0.5;content=JSON.stringify({land_cover:'crop canopy',condition:bad?'patchy yellowing':'healthy',severity:bad?2:0,note:bad?'Yellow patch on the left':'Even green canopy',confidence:.7,low_quality:false})}
 else if(sys.includes('foot scouting')){const fl=JSON.parse(j.messages[1].content).flagged;content=JSON.stringify({overview:'Some areas look patchy.',priority_zones:fl.slice(0,2).map(z=>({zone:z.zone,what_to_check:'Walk the patch <script>bad()</script>'})),scouting_plan:['Walk the flagged zones.','Check 20 plants.'],limitations:'Aerial images cannot name the cause.'})}
 else if(sys.includes('plant-health')) content=JSON.stringify({is_plant:true,crop:'Maize',image_quality:'good',observations:['Ragged holes'],candidates:[{name:'Fall armyworm damage',type:'insect pest',confidence:.8}]});
 else if(sys.includes('advise smallholder')) content=JSON.stringify({summary:'Likely armyworm.',severity:'moderate',steps:['Scout 50 plants.'],when_to_get_help:'If it spreads.'});
 else content='Plant when rains are steady.';
 res.end(JSON.stringify({choices:[{message:{content}}]}))})});
if(!process.env.DATABASE_URL){console.error('DATABASE_URL is required to run the tests, e.g.\n  DATABASE_URL=postgres://postgres:postgres@localhost:5432/mbewu_test npm run test:ui\nSee docker-compose.yml for a local Postgres you can start with `docker compose up -d postgres`.');process.exit(1)}
await new Promise(r=>mock.listen(0,r));const mp=mock.address().port;
Object.assign(process.env,{WEATHER_BASE_URL:`http://127.0.0.1:${mp}/v1`,MISTRAL_BASE_URL:`http://127.0.0.1:${mp}/m`,MISTRAL_API_KEY:'k'});
const {app}=await import('../server.js');
const {db}=await import('../db.js');
await db.prepare('TRUNCATE users, sessions, fields, diagnoses, usage RESTART IDENTITY CASCADE').run();
const srv=app.listen(0);await new Promise(r=>srv.on('listening',r));const base=`http://127.0.0.1:${srv.address().port}/`;
const appJs=fs.readFileSync(path.join(import.meta.dirname,'..','public','js','app.js'),'utf8');
const html=fs.readFileSync(path.join(import.meta.dirname,'..','public','index.html'),'utf8')
	.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g,'')
	.replace('</body>',`<script>${appJs}</script></body>`);
const errs=[];let jar='';
const dom=new JSDOM(html,{runScripts:'dangerously',pretendToBeVisual:true,url:'about:blank',beforeParse(w){
 w.addEventListener('error',e=>errs.push(e.message));w.scrollTo=()=>{};
 w.fetch=async(u,o={})=>{const h={...(o.headers||{})};if(jar)h.Cookie=jar;const r=await fetch(new URL(u,base),{...o,headers:h});for(const c of (r.headers.getSetCookie?.()||[])){const kv=c.split(';')[0];if(kv.startsWith('mbewu_sid='))jar=kv.endsWith('=')?'':kv}return r};
 w.URL.createObjectURL=()=>'blob:x';w.URL.revokeObjectURL=()=>{};
 w.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','')};w.HTMLDialogElement.prototype.close=function(){this.removeAttribute('open')};
 w.HTMLCanvasElement.prototype.getContext=()=>({drawImage(){}});w.HTMLCanvasElement.prototype.toDataURL=()=>PNG;
 w.createImageBitmap=async()=>({width:900,height:600,close(){}});
 w.SVGElement.prototype.createSVGPoint=function(){return{x:0,y:0,matrixTransform(){return{x:0,y:0}}}};w.SVGElement.prototype.getScreenCTM=()=>({inverse:()=>({})});
}});
const w=dom.window,d=w.document,sleep=ms=>new Promise(r=>setTimeout(r,ms)),$=s=>d.querySelector(s);
const setFile=(sel,name)=>{const i=$(sel);Object.defineProperty(i,'files',{value:[{name,size:10}],configurable:true})};
const txt=s=>$(s).textContent.replace(/\s+/g,' ').trim();
let n=0;const ck=(ok,m)=>{console.log((ok?'ok ':'FAIL ')+(++n)+' - '+m);if(!ok)process.exitCode=1};
await sleep(700);
ck(txt('#acctBtn')==='Sign in','signed-out button says Sign in');
ck(d.querySelectorAll('#ftable tr').length===4,'guest sees the 4 sample fields');
// pest upload while signed out opens the dialog
d.querySelector('[data-nav=pest]').click();const inp=$('#upl');Object.defineProperty(inp,'files',{value:[{name:'l.jpg',size:5}],configurable:true});inp.dispatchEvent(new w.Event('change'));
ck($('#authDlg').hasAttribute('open'),'photo upload while signed out asks the user to sign in');
// sign up
$('#tabUp').click();$('#aName').value='Barry M';$('#aEmail').value='barry@farm.zm';$('#aPass').value='correct horse 42';$('#aLang').value='sw';$('#authGo').click();await sleep(700);
ck(!$('#authDlg').hasAttribute('open'),'dialog closes after signup');
ck(txt('#acctBtn').startsWith('Barry'),'account button shows the name');
ck(/No fields yet/.test(txt('#ftable')),'new account starts with no fields');
ck($('#acName')&&true,'account page exists');
// drone gate and onboarding
d.querySelector('[data-nav=drone]').click();
ck(!$('#droneOnb').hidden&&$('#droneMain').hidden,'first visit shows onboarding, hides analysis');
ck($('#onbDone').disabled,'Start button is disabled until all checks are ticked');
d.querySelectorAll('.onbchk').forEach(c=>{c.checked=true;c.dispatchEvent(new w.Event('change'))});
ck(!$('#onbDone').disabled,'Start button enables after 3 ticks');
$('#onbDone').click();await sleep(500);
ck($('#droneOnb').hidden&&!$('#droneMain').hidden,'onboarding completes and analysis opens');
// overview
setFile('#dFile','field.jpg');$('#dRun').click();await sleep(1800);
const cells=d.querySelectorAll('#dResult .cell');
ck(cells.length===9,'3x3 overview renders 9 zone cells ('+cells.length+')');
ck(/zones flagged/.test(txt('#dResult')),'overview reports flagged count: '+txt('#dResult').slice(0,70));
cells[0].click();ck(/A1:/.test(txt('#cellNote')),'clicking a zone shows its note: '+txt('#cellNote').slice(0,60));
ck(!$('#dResult').querySelector('script'),'model text is escaped in the result');
ck(/Left today: \d+ image/.test(txt('#dCost')),'cost line shows remaining allowance');
// video
d.querySelector('#dMode [data-m=video]').click();
w.grabFrames=async(f,n)=>Array.from({length:n},(_,i)=>({t:(i+.5)*3,image:PNG}));
setFile('#dFile','pass.mp4');$('#dRun').click();await sleep(1800);
ck(d.querySelectorAll('#dResult .frames figure').length===6,'video mode renders 6 frame cards');
// close-up
d.querySelector('#dMode [data-m=closeup]').click();setFile('#dFile','leaf.jpg');w.shrink=async()=>PNG;$('#dRun').click();await sleep(900);
ck(/Fall armyworm/.test(txt('#dResult')),'close-up mode shows a diagnosis');
// account page
d.querySelector('#acctBtn').click();await sleep(500);
ck(d.querySelectorAll('#histList .hist').length===3,'history lists the 3 analyses ('+d.querySelectorAll('#histList .hist').length+')');
ck(/Image analyses: \d+ of 60/.test(txt('#meters')),'usage meters shown: '+txt('#meters').slice(0,50));
// delete one history item
d.querySelector('#histList [data-del]').click();await sleep(400);
ck(d.querySelectorAll('#histList .hist').length===2,'history item can be deleted');
// logout
$('#acOut').click();await sleep(400);
ck(txt('#acctBtn')==='Sign in','sign out returns to guest');
d.querySelector('[data-nav=drone]').click();
ck(/Sign in to analyse drone imagery/.test(txt('#droneGate')),'drone tab asks guests to sign in');
ck(d.querySelectorAll('#ftable tr').length===4,'guest sample fields return after sign out');
// login again and fields persist check
$('#acctBtn').click();$('#aEmail').value='barry@farm.zm';$('#aPass').value='correct horse 42';$('#authGo').click();await sleep(600);
ck(txt('#acctBtn').startsWith('Barry'),'can sign back in');
ck(!$('#droneOnb').hidden===false||!$('#droneMain').hidden,'onboarding stays completed after sign-in');
console.log('errors:',errs);process.exit(process.exitCode||0);
